import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { JwtService, parseDurationToMs } from '../src/modules/auth/index.js';
import { AppError } from '../src/utils/errors.js';

const BASE_JWT_CONFIG = {
  accessSecret: 'test-access-secret-with-strong-length',
  accessExpiresIn: '15m',
  refreshSecret: 'test-refresh-secret-with-strong-length',
  refreshExpiresIn: '7d',
  issuer: 'trello-api',
  audience: 'trello-web',
};

describe('JWT infrastructure service', () => {
  it('signs and verifies access and refresh tokens with minimal identity claims', () => {
    const service = new JwtService(BASE_JWT_CONFIG);

    const access = service.signAccessToken('507f1f77bcf86cd799439011');
    const verifiedAccess = service.verifyAccessToken(access.token);

    expect(verifiedAccess.sub).toBe('507f1f77bcf86cd799439011');
    expect(verifiedAccess.type).toBe('access');
    expect(verifiedAccess.jti).toBe(access.jti);
    expect(verifiedAccess.iss).toBe('trello-api');
    expect(verifiedAccess.aud).toBe('trello-web');
    expect(Object.keys(verifiedAccess)).not.toContain('password');
    expect(Object.keys(verifiedAccess)).not.toContain('email');
    expect(Object.keys(verifiedAccess)).not.toContain('permissions');

    const refresh = service.signRefreshToken('507f1f77bcf86cd799439011');
    const verifiedRefresh = service.verifyRefreshToken(refresh.token);

    expect(verifiedRefresh.sub).toBe('507f1f77bcf86cd799439011');
    expect(verifiedRefresh.type).toBe('refresh');
    expect(verifiedRefresh.jti).toBe(refresh.jti);
    expect(verifiedRefresh.familyId).toBe(refresh.familyId);
    expect(refresh.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('rejects expired access and refresh tokens', () => {
    const service = new JwtService(BASE_JWT_CONFIG);

    const expiredAccess = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', type: 'access', jti: 'jti-1' },
      BASE_JWT_CONFIG.accessSecret,
      {
        algorithm: 'HS256',
        expiresIn: -10,
        issuer: BASE_JWT_CONFIG.issuer,
        audience: BASE_JWT_CONFIG.audience,
      },
    );

    const expiredRefresh = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', type: 'refresh', jti: 'jti-2', familyId: 'fam-1' },
      BASE_JWT_CONFIG.refreshSecret,
      {
        algorithm: 'HS256',
        expiresIn: -10,
        issuer: BASE_JWT_CONFIG.issuer,
        audience: BASE_JWT_CONFIG.audience,
      },
    );

    expect(() => service.verifyAccessToken(expiredAccess)).toThrow(AppError);
    expect(() => service.verifyRefreshToken(expiredRefresh)).toThrow(AppError);
  });

  it('rejects tokens with invalid signature or wrong secret', () => {
    const service = new JwtService(BASE_JWT_CONFIG);
    const access = service.signAccessToken('507f1f77bcf86cd799439011');
    const parts = access.token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.tampered_signature`;

    expect(() => service.verifyAccessToken(tampered)).toThrow(AppError);

    const wrongSecretToken = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', type: 'access', jti: 'jti-3' },
      'wrong-secret-value-123456',
      {
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: BASE_JWT_CONFIG.issuer,
        audience: BASE_JWT_CONFIG.audience,
      },
    );
    expect(() => service.verifyAccessToken(wrongSecretToken)).toThrow(AppError);
  });

  it('enforces explicit token purpose separation between access and refresh tokens', () => {
    const service = new JwtService(BASE_JWT_CONFIG);
    const access = service.signAccessToken('507f1f77bcf86cd799439011');
    const refresh = service.signRefreshToken('507f1f77bcf86cd799439011');

    expect(() => service.verifyAccessToken(refresh.token)).toThrow(AppError);
    expect(() => service.verifyRefreshToken(access.token)).toThrow(AppError);

    // Even if signed with accessSecret, wrong `type` claim must be rejected.
    const wrongTypeAccess = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', type: 'refresh', jti: 'jti-4', familyId: 'fam-1' },
      BASE_JWT_CONFIG.accessSecret,
      {
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: BASE_JWT_CONFIG.issuer,
        audience: BASE_JWT_CONFIG.audience,
      },
    );
    expect(() => service.verifyAccessToken(wrongTypeAccess)).toThrow(AppError);
  });

  it('rejects invalid issuer, audience, or missing required claims', () => {
    const service = new JwtService(BASE_JWT_CONFIG);

    const badIssuer = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', type: 'access', jti: 'jti-5' },
      BASE_JWT_CONFIG.accessSecret,
      {
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: 'evil-issuer',
        audience: BASE_JWT_CONFIG.audience,
      },
    );
    expect(() => service.verifyAccessToken(badIssuer)).toThrow(AppError);

    const badAudience = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', type: 'access', jti: 'jti-6' },
      BASE_JWT_CONFIG.accessSecret,
      {
        algorithm: 'HS256',
        expiresIn: '15m',
        issuer: BASE_JWT_CONFIG.issuer,
        audience: 'wrong-audience',
      },
    );
    expect(() => service.verifyAccessToken(badAudience)).toThrow(AppError);

    const missingSub = jwt.sign({ type: 'access', jti: 'jti-7' }, BASE_JWT_CONFIG.accessSecret, {
      algorithm: 'HS256',
      expiresIn: '15m',
      issuer: BASE_JWT_CONFIG.issuer,
      audience: BASE_JWT_CONFIG.audience,
    });
    expect(() => service.verifyAccessToken(missingSub)).toThrow(AppError);
  });

  it('parses JWT duration strings accurately', () => {
    expect(parseDurationToMs('15m')).toBe(15 * 60 * 1000);
    expect(parseDurationToMs('7d')).toBe(7 * 24 * 60 * 60 * 1000);
    expect(parseDurationToMs('2h')).toBe(2 * 60 * 60 * 1000);
    expect(parseDurationToMs('30s')).toBe(30 * 1000);
    expect(parseDurationToMs('60')).toBe(60 * 1000);
    expect(() => parseDurationToMs('invalid')).toThrow();
  });
});
