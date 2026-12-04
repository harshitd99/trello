import { randomUUID } from 'node:crypto';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import type { JwtConfig } from '@trello/config';
import type { JwtTokenPurpose } from '@trello/types';
import { AppError } from '../../utils/errors.js';

const DURATION_UNITS_MS = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
  y: 365 * 24 * 60 * 60 * 1000,
} as const;

const DURATION_REGEX = /^(\d+)(ms|s|m|h|d|w|y)?$/;

export interface BaseTokenClaims {
  sub: string;
  type: JwtTokenPurpose;
  jti: string;
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string | string[];
}

export interface AccessTokenClaims extends BaseTokenClaims {
  type: 'access';
}

export interface RefreshTokenClaims extends BaseTokenClaims {
  type: 'refresh';
  familyId: string;
}

export interface SignedAccessToken {
  token: string;
  expiresIn: string;
  jti: string;
}

export interface SignedRefreshToken {
  token: string;
  expiresIn: string;
  jti: string;
  familyId: string;
  expiresAt: Date;
}

/**
 * Parses JWT duration strings (e.g. "15m", "7d", or numeric seconds) into milliseconds.
 */
export function parseDurationToMs(duration: string): number {
  const match = DURATION_REGEX.exec(duration.trim());
  if (!match) {
    throw new Error(`Invalid duration format: ${duration}`);
  }

  const amount = Number(match[1]);
  const unit = (match[2] as keyof typeof DURATION_UNITS_MS | undefined) ?? 's';
  return amount * DURATION_UNITS_MS[unit];
}

function toJwtExpiresIn(duration: string): SignOptions['expiresIn'] {
  if (/^\d+$/.test(duration.trim())) {
    return Number(duration.trim());
  }
  return duration.trim() as SignOptions['expiresIn'];
}

export class JwtService {
  private readonly config: JwtConfig;

  constructor(config: JwtConfig) {
    this.config = config;
  }

  signAccessToken(userId: string): SignedAccessToken {
    if (!userId || userId.trim().length === 0) {
      throw new Error('Cannot sign access token without a valid user ID');
    }

    const jti = randomUUID();
    const payload: Omit<AccessTokenClaims, 'iat' | 'exp' | 'iss' | 'aud'> = {
      sub: userId,
      type: 'access',
      jti,
    };

    const options: SignOptions = {
      algorithm: 'HS256',
      expiresIn: toJwtExpiresIn(this.config.accessExpiresIn),
      ...(this.config.issuer ? { issuer: this.config.issuer } : {}),
      ...(this.config.audience ? { audience: this.config.audience } : {}),
    };

    const token = jwt.sign(payload, this.config.accessSecret, options);
    return {
      token,
      expiresIn: this.config.accessExpiresIn,
      jti,
    };
  }

  signRefreshToken(userId: string, familyId: string = randomUUID()): SignedRefreshToken {
    if (!userId || userId.trim().length === 0) {
      throw new Error('Cannot sign refresh token without a valid user ID');
    }

    const jti = randomUUID();
    const payload: Omit<RefreshTokenClaims, 'iat' | 'exp' | 'iss' | 'aud'> = {
      sub: userId,
      type: 'refresh',
      jti,
      familyId,
    };

    const options: SignOptions = {
      algorithm: 'HS256',
      expiresIn: toJwtExpiresIn(this.config.refreshExpiresIn),
      ...(this.config.issuer ? { issuer: this.config.issuer } : {}),
      ...(this.config.audience ? { audience: this.config.audience } : {}),
    };

    const token = jwt.sign(payload, this.config.refreshSecret, options);
    const expiresAt = new Date(Date.now() + parseDurationToMs(this.config.refreshExpiresIn));

    return {
      token,
      expiresIn: this.config.refreshExpiresIn,
      jti,
      familyId,
      expiresAt,
    };
  }

  verifyAccessToken(token: string): AccessTokenClaims {
    const decoded = this.verifyWithSecret(token, this.config.accessSecret);

    if (
      decoded.type !== 'access' ||
      typeof decoded.sub !== 'string' ||
      decoded.sub.length === 0 ||
      typeof decoded.jti !== 'string' ||
      decoded.jti.length === 0
    ) {
      throw AppError.unauthorized('Invalid or expired access token');
    }

    return {
      sub: decoded.sub,
      type: 'access',
      jti: decoded.jti,
      ...(typeof decoded.iat === 'number' ? { iat: decoded.iat } : {}),
      ...(typeof decoded.exp === 'number' ? { exp: decoded.exp } : {}),
      ...(typeof decoded.iss === 'string' ? { iss: decoded.iss } : {}),
      ...(decoded.aud !== undefined ? { aud: decoded.aud } : {}),
    };
  }

  verifyRefreshToken(token: string): RefreshTokenClaims {
    const decoded = this.verifyWithSecret(token, this.config.refreshSecret);

    if (
      decoded.type !== 'refresh' ||
      typeof decoded.sub !== 'string' ||
      decoded.sub.length === 0 ||
      typeof decoded.jti !== 'string' ||
      decoded.jti.length === 0 ||
      typeof decoded.familyId !== 'string' ||
      decoded.familyId.length === 0
    ) {
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    return {
      sub: decoded.sub,
      type: 'refresh',
      jti: decoded.jti,
      familyId: decoded.familyId,
      ...(typeof decoded.iat === 'number' ? { iat: decoded.iat } : {}),
      ...(typeof decoded.exp === 'number' ? { exp: decoded.exp } : {}),
      ...(typeof decoded.iss === 'string' ? { iss: decoded.iss } : {}),
      ...(decoded.aud !== undefined ? { aud: decoded.aud } : {}),
    };
  }

  private verifyWithSecret(token: string, secret: string): JwtPayload & Record<string, unknown> {
    if (!token || token.trim().length === 0) {
      throw AppError.unauthorized('Authentication token is required');
    }

    try {
      const verified = jwt.verify(token, secret, {
        algorithms: ['HS256'],
        ...(this.config.issuer ? { issuer: this.config.issuer } : {}),
        ...(this.config.audience ? { audience: this.config.audience } : {}),
      });

      if (typeof verified !== 'object' || verified === null) {
        throw AppError.unauthorized('Invalid authentication token');
      }

      return verified as JwtPayload & Record<string, unknown>;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw AppError.unauthorized('Invalid or expired token');
    }
  }
}
