import { Writable } from 'node:stream';
import jwt from 'jsonwebtoken';
import request, { type Response } from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/index.js';
import {
  hashRefreshToken,
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
} from '../src/modules/auth/index.js';
import { parseCookieHeader } from '../src/utils/index.js';
import {
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from './helpers/in-memory-auth-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

function getSetCookieHeaders(response: Response): string[] {
  const raw = response.headers['set-cookie'];
  if (!raw) {
    return [];
  }
  return Array.isArray(raw) ? raw : [raw];
}

function findRefreshCookieHeader(response: Response): string {
  const header = getSetCookieHeaders(response).find((entry) =>
    entry.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`),
  );
  if (!header) {
    throw new Error(`Expected Set-Cookie header for ${REFRESH_TOKEN_COOKIE_NAME}`);
  }
  return header;
}

function extractRefreshCookieValue(response: Response): string {
  const header = findRefreshCookieHeader(response);
  const firstSegment = header.split(';')[0] ?? '';
  const parsed = parseCookieHeader(firstSegment);
  const token = parsed[REFRESH_TOKEN_COOKIE_NAME];
  if (!token) {
    throw new Error('Refresh token cookie value is empty');
  }
  return token;
}

function createAuthTestHarness(
  options: {
    envOverrides?: Parameters<typeof createTestConfig>[0];
    authRateLimit?: { windowMs?: number; limit?: number };
    captureLogs?: boolean;
  } = {},
) {
  const config = createTestConfig({
    BCRYPT_SALT_ROUNDS: '4',
    JWT_ISSUER: 'trello-api',
    JWT_AUDIENCE: 'trello-web',
    ...options.envOverrides,
  });

  const userRepository = new InMemoryUserRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();

  const logChunks: string[] = [];
  const logger = options.captureLogs
    ? createLogger(
        {
          ...config,
          logging: { level: 'debug' },
        },
        {
          level: 'debug',
          stream: new Writable({
            write(chunk, _encoding, callback) {
              logChunks.push(chunk.toString());
              callback();
            },
          }),
        },
      )
    : undefined;

  const app = createApp({
    config,
    logger,
    authRateLimit: options.authRateLimit ?? { windowMs: 60_000, limit: 100 },
    auth: {
      userRepository,
      refreshTokenRepository,
    },
  });

  return {
    app,
    config,
    userRepository,
    refreshTokenRepository,
    getLogs: () => logChunks.join(''),
  };
}

describe('Authentication API and security integration', () => {
  describe('POST /api/v1/auth/register', () => {
    it('registers a user, normalizes email/username, sets HttpOnly refresh cookie, and hides sensitive fields', async () => {
      const { app, refreshTokenRepository } = createAuthTestHarness();

      const res = await request(app).post('/api/v1/auth/register').send({
        username: '  Alice_Dev  ',
        name: '  Alice Developer  ',
        email: '  Alice.Dev@Example.COM  ',
        password: 'StrongPassword123!',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.accessToken).toEqual(expect.any(String));
      expect(res.body.data.expiresIn).toBe('15m');
      expect(res.body.data.user).toEqual({
        id: expect.any(String),
        username: 'alice_dev',
        email: 'alice.dev@example.com',
        name: 'Alice Developer',
        status: 'active',
        globalRole: 'user',
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });

      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain('passwordHash');
      expect(serialized).not.toContain('StrongPassword123!');
      expect(serialized).not.toContain('refreshToken');

      const cookieHeader = findRefreshCookieHeader(res);
      expect(cookieHeader).toContain('HttpOnly');
      expect(cookieHeader).toContain('SameSite=Lax');
      expect(cookieHeader).toContain(`Path=${REFRESH_TOKEN_COOKIE_PATH}`);

      const rawRefreshToken = extractRefreshCookieValue(res);
      const records = refreshTokenRepository.getAllRecords();
      expect(records).toHaveLength(1);
      expect(records[0]?.tokenHash).toBe(hashRefreshToken(rawRefreshToken));
      expect(records[0]?.tokenHash).not.toBe(rawRefreshToken);
    });

    it('rejects duplicate email and duplicate username registration with 409 Conflict', async () => {
      const { app } = createAuthTestHarness();

      const first = await request(app).post('/api/v1/auth/register').send({
        username: 'alice_dev',
        name: 'Alice',
        email: 'alice@example.com',
        password: 'StrongPassword123!',
      });
      expect(first.status).toBe(201);

      const duplicateEmail = await request(app).post('/api/v1/auth/register').send({
        username: 'alice_other',
        name: 'Alice 2',
        email: '  ALICE@Example.COM ',
        password: 'StrongPassword123!',
      });
      expect(duplicateEmail.status).toBe(409);
      expect(duplicateEmail.body.success).toBe(false);
      expect(duplicateEmail.body.error.code).toBe('CONFLICT');

      const duplicateUsername = await request(app).post('/api/v1/auth/register').send({
        username: 'ALICE_DEV',
        name: 'Alice 3',
        email: 'alice3@example.com',
        password: 'StrongPassword123!',
      });
      expect(duplicateUsername.status).toBe(409);
      expect(duplicateUsername.body.success).toBe(false);
      expect(duplicateUsername.body.error.code).toBe('CONFLICT');
    });

    it('rejects invalid registration data with 400 VALIDATION_ERROR', async () => {
      const { app } = createAuthTestHarness();

      const res = await request(app).post('/api/v1/auth/register').send({
        username: 'a',
        name: '   ',
        email: 'not-an-email',
        password: 'short',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('authenticates valid credentials and rejects wrong password or nonexistent user generically', async () => {
      const { app } = createAuthTestHarness();

      await request(app).post('/api/v1/auth/register').send({
        username: 'bob_dev',
        name: 'Bob',
        email: 'bob@example.com',
        password: 'StrongPassword123!',
      });

      const loginSuccess = await request(app).post('/api/v1/auth/login').send({
        email: '  BOB@Example.COM ',
        password: 'StrongPassword123!',
      });

      expect(loginSuccess.status).toBe(200);
      expect(loginSuccess.body.success).toBe(true);
      expect(loginSuccess.body.data.user.email).toBe('bob@example.com');
      expect(loginSuccess.body.data.accessToken).toEqual(expect.any(String));
      expect(JSON.stringify(loginSuccess.body)).not.toContain('passwordHash');
      expect(JSON.stringify(loginSuccess.body)).not.toContain('refreshToken');
      expect(findRefreshCookieHeader(loginSuccess)).toContain('HttpOnly');

      const wrongPassword = await request(app).post('/api/v1/auth/login').send({
        email: 'bob@example.com',
        password: 'WrongPassword123!',
      });
      expect(wrongPassword.status).toBe(401);
      expect(wrongPassword.body.error.code).toBe('UNAUTHORIZED');
      expect(wrongPassword.body.error.message).toBe('Invalid email or password');

      const nonexistentUser = await request(app).post('/api/v1/auth/login').send({
        email: 'nobody@example.com',
        password: 'StrongPassword123!',
      });
      expect(nonexistentUser.status).toBe(401);
      expect(nonexistentUser.body.error.code).toBe('UNAUTHORIZED');
      expect(nonexistentUser.body.error.message).toBe('Invalid email or password');
    });

    it('rejects disabled users during login', async () => {
      const { app, userRepository } = createAuthTestHarness();

      const registered = await request(app).post('/api/v1/auth/register').send({
        username: 'disabled_user',
        name: 'Disabled User',
        email: 'disabled@example.com',
        password: 'StrongPassword123!',
      });

      userRepository.setStatus(registered.body.data.user.id, 'disabled');

      const loginAttempt = await request(app).post('/api/v1/auth/login').send({
        email: 'disabled@example.com',
        password: 'StrongPassword123!',
      });

      expect(loginAttempt.status).toBe(401);
      expect(loginAttempt.body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('rotates refresh tokens, rejects reused tokens, and revokes the entire token family on reuse', async () => {
      const { app, refreshTokenRepository } = createAuthTestHarness();

      const registerRes = await request(app).post('/api/v1/auth/register').send({
        username: 'rotator',
        name: 'Rotator',
        email: 'rotator@example.com',
        password: 'StrongPassword123!',
      });
      const initialRefreshToken = extractRefreshCookieValue(registerRes);

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${initialRefreshToken}`);

      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.success).toBe(true);
      expect(refreshRes.body.data.accessToken).toEqual(expect.any(String));
      expect(refreshRes.body.data.expiresIn).toBe('15m');
      expect(JSON.stringify(refreshRes.body)).not.toContain('refreshToken');
      expect(JSON.stringify(refreshRes.body)).not.toContain('tokenHash');

      const rotatedRefreshToken = extractRefreshCookieValue(refreshRes);
      expect(rotatedRefreshToken).not.toBe(initialRefreshToken);

      // Replaying the old (already rotated) refresh token must fail AND revoke the family!
      const replayRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${initialRefreshToken}`);

      expect(replayRes.status).toBe(401);
      expect(replayRes.body.error.code).toBe('UNAUTHORIZED');

      // Because reuse was detected, the rotated child token must now also be revoked.
      const childAfterReuseRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${rotatedRefreshToken}`);

      expect(childAfterReuseRes.status).toBe(401);
      expect(childAfterReuseRes.body.error.code).toBe('UNAUTHORIZED');

      const records = refreshTokenRepository.getAllRecords();
      expect(records.every((record) => record.revokedAt !== null)).toBe(true);
    });

    it('rejects missing, expired, revoked, malformed, or wrong-purpose refresh tokens', async () => {
      const { app, config, refreshTokenRepository } = createAuthTestHarness();

      const missingRes = await request(app).post('/api/v1/auth/refresh');
      expect(missingRes.status).toBe(401);

      const malformedRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=not.a.jwt`);
      expect(malformedRes.status).toBe(401);

      const registerRes = await request(app).post('/api/v1/auth/register').send({
        username: 'token_tester',
        name: 'Token Tester',
        email: 'tokentester@example.com',
        password: 'StrongPassword123!',
      });
      const accessToken = registerRes.body.data.accessToken as string;
      const validRefreshToken = extractRefreshCookieValue(registerRes);

      // Access token cannot be used on refresh endpoint.
      const wrongPurposeRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${accessToken}`);
      expect(wrongPurposeRes.status).toBe(401);

      // Expired JWT refresh token is rejected.
      const expiredJwt = jwt.sign(
        {
          sub: registerRes.body.data.user.id,
          type: 'refresh',
          jti: 'expired-jti',
          familyId: 'fam-expired',
        },
        config.jwt.refreshSecret,
        {
          algorithm: 'HS256',
          expiresIn: -5,
          issuer: config.jwt.issuer,
          audience: config.jwt.audience,
        },
      );
      const expiredJwtRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${expiredJwt}`);
      expect(expiredJwtRes.status).toBe(401);

      // Expired persisted token record is rejected even if JWT exp hasn't elapsed yet.
      refreshTokenRepository.expireToken(hashRefreshToken(validRefreshToken));
      const expiredRecordRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${validRefreshToken}`);
      expect(expiredRecordRes.status).toBe(401);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('revokes the refresh session, clears the cookie, and rejects subsequent refresh attempts', async () => {
      const { app } = createAuthTestHarness();

      const registerRes = await request(app).post('/api/v1/auth/register').send({
        username: 'logout_user',
        name: 'Logout User',
        email: 'logout@example.com',
        password: 'StrongPassword123!',
      });
      const refreshToken = extractRefreshCookieValue(registerRes);

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${refreshToken}`);

      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body).toEqual({
        success: true,
        data: { loggedOut: true },
        message: 'Logged out successfully',
      });

      const clearedCookieHeader = findRefreshCookieHeader(logoutRes);
      expect(clearedCookieHeader).toContain(`${REFRESH_TOKEN_COOKIE_NAME}=;`);
      expect(clearedCookieHeader).toContain('Expires=Thu, 01 Jan 1970');

      const refreshAfterLogout = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${refreshToken}`);

      expect(refreshAfterLogout.status).toBe(401);
      expect(refreshAfterLogout.body.error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('returns the authenticated user for valid access tokens and rejects unauthenticated or invalid tokens', async () => {
      const { app, userRepository } = createAuthTestHarness();

      const unauthenticated = await request(app).get('/api/v1/auth/me');
      expect(unauthenticated.status).toBe(401);
      expect(unauthenticated.body.error.code).toBe('UNAUTHORIZED');

      const registerRes = await request(app).post('/api/v1/auth/register').send({
        username: 'me_user',
        name: 'Me User',
        email: 'me@example.com',
        password: 'StrongPassword123!',
      });
      const accessToken = registerRes.body.data.accessToken as string;
      const refreshToken = extractRefreshCookieValue(registerRes);
      const userId = registerRes.body.data.user.id as string;

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body).toEqual({
        success: true,
        data: {
          user: registerRes.body.data.user,
        },
      });
      expect(JSON.stringify(meRes.body)).not.toContain('passwordHash');

      // Refresh token must not authenticate /me.
      const refreshAsBearer = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${refreshToken}`);
      expect(refreshAsBearer.status).toBe(401);

      // Tampered token must not authenticate /me.
      const invalidToken = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(invalidToken.status).toBe(401);

      // Disabled user must be rejected even with an unexpired access token.
      userRepository.setStatus(userId, 'disabled');
      const disabledMe = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(disabledMe.status).toBe(401);
    });
  });

  describe('Security controls: cookies, log redaction, and auth rate limiting', () => {
    it('sets Secure flag on refresh cookies in production and never logs secrets or password hashes', async () => {
      const { app, getLogs } = createAuthTestHarness({
        envOverrides: {
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: 'prod-access-secret-at-least-32-characters-long',
          JWT_REFRESH_SECRET: 'prod-refresh-secret-at-least-32-characters-long',
          CORS_ORIGIN: 'https://app.example.com',
          BCRYPT_SALT_ROUNDS: '10',
        },
        captureLogs: true,
      });

      const registerRes = await request(app).post('/api/v1/auth/register').send({
        username: 'sec_user',
        name: 'Security User',
        email: 'sec@example.com',
        password: 'SuperSecretPassword!99',
      });

      expect(registerRes.status).toBe(201);
      const cookieHeader = findRefreshCookieHeader(registerRes);
      expect(cookieHeader).toContain('HttpOnly');
      expect(cookieHeader).toContain('Secure');
      expect(cookieHeader).toContain('SameSite=Lax');

      const accessToken = registerRes.body.data.accessToken as string;
      const refreshToken = extractRefreshCookieValue(registerRes);

      await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);

      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${refreshToken}`);

      const logs = getLogs();
      expect(logs).not.toContain('SuperSecretPassword!99');
      expect(logs).not.toContain(accessToken);
      expect(logs).not.toContain(refreshToken);
      expect(logs).not.toContain(hashRefreshToken(refreshToken));
    });

    it('enforces stricter rate limiting on authentication endpoints', async () => {
      const { app } = createAuthTestHarness({
        authRateLimit: { windowMs: 60_000, limit: 2 },
      });

      const r1 = await request(app).post('/api/v1/auth/login').send({
        email: 'one@example.com',
        password: 'password123',
      });
      const r2 = await request(app).post('/api/v1/auth/login').send({
        email: 'two@example.com',
        password: 'password123',
      });
      const r3 = await request(app)
        .post('/api/v1/auth/login')
        .set('X-Request-Id', 'auth-rl-1')
        .send({
          email: 'three@example.com',
          password: 'password123',
        });

      expect(r1.status).toBe(401);
      expect(r2.status).toBe(401);
      expect(r3.status).toBe(429);
      expect(r3.body).toEqual({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many authentication attempts, please try again later',
          requestId: 'auth-rl-1',
        },
      });
    });

    it('rate-limits /logout and revokes the full refresh token family on logout', async () => {
      const { app, refreshTokenRepository } = createAuthTestHarness({
        authRateLimit: { windowMs: 60_000, limit: 3 },
      });

      const registerRes = await request(app).post('/api/v1/auth/register').send({
        name: 'Logout Family',
        username: 'logout_family',
        email: 'logout-family@example.com',
        password: 'Password123!',
      });
      expect(registerRes.status).toBe(201);
      const token1 = extractRefreshCookieValue(registerRes);

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${token1}`);
      expect(refreshRes.status).toBe(200);
      const token2 = extractRefreshCookieValue(refreshRes);

      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', `${REFRESH_TOKEN_COOKIE_NAME}=${token2}`);
      expect(logoutRes.status).toBe(200);
      const storedAfterLogout = await refreshTokenRepository.findByTokenHash(
        hashRefreshToken(token2),
      );
      expect(storedAfterLogout?.revokedAt).not.toBeNull();

      // 4th auth-endpoint request hits authRateLimit (register + refresh + logout = 3)
      const rateLimitedLogout = await request(app).post('/api/v1/auth/logout').send({});
      expect(rateLimitedLogout.status).toBe(429);
    });
  });
});
