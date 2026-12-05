import type { Logger } from 'pino';
import type { AccessTokenPayload, AuthSession, User } from '@trello/types';
import { refreshTokenSchema, type LoginInput, type RegisterInput } from '@trello/validation';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import { normalizeEmail, normalizeUsername, type UserRepository } from '../users/index.js';
import type { JwtService } from './jwt.service.js';
import type { PasswordService } from './password.service.js';
import { hashRefreshToken } from './refresh-token.model.js';
import type { RefreshTokenRepository } from './refresh-token.repository.js';

export interface AuthRequestContext {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface AuthSessionResult {
  session: AuthSession;
  refreshToken: string;
}

export interface RefreshTokenRotationResult {
  accessTokenPayload: AccessTokenPayload;
  refreshToken: string;
}

export interface AuthServiceDependencies {
  userRepository: UserRepository;
  refreshTokenRepository: RefreshTokenRepository;
  passwordService: PasswordService;
  jwtService: JwtService;
  logger?: Logger;
}

/**
 * Encapsulates authentication business logic: registration, credential verification,
 * access/refresh token issuance, rotation, reuse detection, and logout revocation.
 */
export class AuthService {
  private readonly userRepository: UserRepository;
  private readonly refreshTokenRepository: RefreshTokenRepository;
  private readonly passwordService: PasswordService;
  private readonly jwtService: JwtService;
  private readonly logger: Logger;

  constructor(deps: AuthServiceDependencies) {
    this.userRepository = deps.userRepository;
    this.refreshTokenRepository = deps.refreshTokenRepository;
    this.passwordService = deps.passwordService;
    this.jwtService = deps.jwtService;
    this.logger = deps.logger ?? createSilentLogger();
  }

  async registerUser(
    input: RegisterInput,
    context: AuthRequestContext = {},
  ): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const username = normalizeUsername(input.username);

    const [existingByEmail, existingByUsername] = await Promise.all([
      this.userRepository.findByEmail(email),
      this.userRepository.findByUsername(username),
    ]);

    if (existingByEmail) {
      throw AppError.conflict('An account with this email already exists', [
        { field: 'email', message: 'Email is already registered', code: 'DUPLICATE_EMAIL' },
      ]);
    }

    if (existingByUsername) {
      throw AppError.conflict('This username is already taken', [
        { field: 'username', message: 'Username is already taken', code: 'DUPLICATE_USERNAME' },
      ]);
    }

    const passwordHash = await this.passwordService.hashPassword(input.password);
    const user = await this.userRepository.create({
      username,
      email,
      name: input.name.trim(),
      passwordHash,
      status: 'active',
      globalRole: 'user',
    });

    const issued = await this.issueSessionTokens(user.id, context);
    this.logger.info({ userId: user.id }, 'User registered');

    return {
      session: {
        user,
        accessToken: issued.accessToken,
        expiresIn: issued.expiresIn,
      },
      refreshToken: issued.refreshToken,
    };
  }

  async loginUser(input: LoginInput, context: AuthRequestContext = {}): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const authRecord = await this.userRepository.findByEmailForAuth(email);

    if (!authRecord) {
      await this.passwordService.dummyVerify();
      throw AppError.unauthorized('Invalid email or password');
    }

    const passwordMatches = await this.passwordService.verifyPassword(
      input.password,
      authRecord.passwordHash,
    );

    if (!passwordMatches) {
      throw AppError.unauthorized('Invalid email or password');
    }

    if (authRecord.user.status !== 'active') {
      throw AppError.unauthorized('Account is disabled');
    }

    const issued = await this.issueSessionTokens(authRecord.user.id, context);
    this.logger.info({ userId: authRecord.user.id }, 'User logged in');

    return {
      session: {
        user: authRecord.user,
        accessToken: issued.accessToken,
        expiresIn: issued.expiresIn,
      },
      refreshToken: issued.refreshToken,
    };
  }

  async refreshTokens(
    rawRefreshToken: string | undefined,
    context: AuthRequestContext = {},
  ): Promise<RefreshTokenRotationResult> {
    const parsedToken = refreshTokenSchema.safeParse(rawRefreshToken);
    if (!parsedToken.success) {
      throw AppError.unauthorized('Refresh token is required');
    }

    const tokenValue = parsedToken.data;
    this.jwtService.verifyRefreshToken(tokenValue);

    const tokenHash = hashRefreshToken(tokenValue);
    const existingRecord = await this.refreshTokenRepository.findByTokenHash(tokenHash);

    if (!existingRecord) {
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    if (existingRecord.revokedAt !== null) {
      await this.refreshTokenRepository.revokeFamily(existingRecord.familyId, 'reuse_detected');
      this.logger.warn(
        { userId: existingRecord.userId, familyId: existingRecord.familyId },
        'Refresh token reuse detected; revoked token family',
      );
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    const now = new Date();
    if (existingRecord.expiresAt.getTime() <= now.getTime()) {
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    const user = await this.userRepository.findById(existingRecord.userId);
    if (!user || user.status !== 'active') {
      await this.refreshTokenRepository.revokeFamily(existingRecord.familyId, 'user_disabled');
      throw AppError.unauthorized(
        !user ? 'Invalid or expired refresh token' : 'Account is disabled',
      );
    }

    const nextAccess = this.jwtService.signAccessToken(user.id);
    const nextRefresh = this.jwtService.signRefreshToken(user.id, existingRecord.familyId);
    const nextTokenHash = hashRefreshToken(nextRefresh.token);

    const rotated = await this.refreshTokenRepository.rotateToken(
      tokenHash,
      {
        userId: user.id,
        tokenHash: nextTokenHash,
        familyId: existingRecord.familyId,
        expiresAt: nextRefresh.expiresAt,
        userAgent: context.userAgent ?? null,
        ipAddress: context.ipAddress ?? null,
      },
      now,
    );

    if (!rotated) {
      await this.refreshTokenRepository.revokeFamily(existingRecord.familyId, 'reuse_detected');
      this.logger.warn(
        { userId: existingRecord.userId, familyId: existingRecord.familyId },
        'Concurrent refresh token reuse detected; revoked token family',
      );
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    return {
      accessTokenPayload: {
        accessToken: nextAccess.token,
        expiresIn: nextAccess.expiresIn,
      },
      refreshToken: nextRefresh.token,
    };
  }

  async logoutUser(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }

    const parsedToken = refreshTokenSchema.safeParse(rawRefreshToken);
    if (!parsedToken.success) {
      return;
    }

    const tokenHash = hashRefreshToken(parsedToken.data);
    const existing = await this.refreshTokenRepository.findByTokenHash(tokenHash);
    if (existing) {
      await this.refreshTokenRepository.revokeFamily(existing.familyId, 'logout');
      return;
    }
    await this.refreshTokenRepository.revokeByTokenHash(tokenHash, 'logout');
  }

  async verifyAccessToken(token: string): Promise<User> {
    const claims = this.jwtService.verifyAccessToken(token);
    const user = await this.userRepository.findById(claims.sub);

    if (!user) {
      throw AppError.unauthorized('Invalid authentication token');
    }

    if (user.status !== 'active') {
      throw AppError.unauthorized('Account is disabled');
    }

    return user;
  }

  private async issueSessionTokens(
    userId: string,
    context: AuthRequestContext,
  ): Promise<{ accessToken: string; expiresIn: string; refreshToken: string }> {
    const access = this.jwtService.signAccessToken(userId);
    const refresh = this.jwtService.signRefreshToken(userId);

    await this.refreshTokenRepository.create({
      userId,
      tokenHash: hashRefreshToken(refresh.token),
      familyId: refresh.familyId,
      expiresAt: refresh.expiresAt,
      userAgent: context.userAgent ?? null,
      ipAddress: context.ipAddress ?? null,
    });

    return {
      accessToken: access.token,
      expiresIn: access.expiresIn,
      refreshToken: refresh.token,
    };
  }
}
