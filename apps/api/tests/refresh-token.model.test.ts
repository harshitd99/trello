import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  extractBearerToken,
  hashRefreshToken,
  RefreshTokenModel,
  refreshTokenSchema,
} from '../src/modules/auth/index.js';
import { parseCookieHeader } from '../src/utils/index.js';

describe('Refresh token model, cookie parser, and bearer extraction', () => {
  it('defines expected indexes including unique tokenHash and TTL expiresAt', () => {
    const indexes = refreshTokenSchema.indexes();
    expect(indexes).toContainEqual([{ tokenHash: 1 }, expect.objectContaining({ unique: true })]);
    expect(indexes).toContainEqual([{ userId: 1, revokedAt: 1 }, expect.any(Object)]);
    expect(indexes).toContainEqual([{ familyId: 1 }, expect.any(Object)]);
    expect(indexes).toContainEqual([
      { expiresAt: 1 },
      expect.objectContaining({ expireAfterSeconds: 0 }),
    ]);
  });

  it('hashes refresh tokens deterministically and strips token hashes from JSON output', () => {
    const rawToken = 'header.payload.signature';
    const hashA = hashRefreshToken(rawToken);
    const hashB = hashRefreshToken(rawToken);

    expect(hashA).toBe(hashB);
    expect(hashA).toHaveLength(64);
    expect(hashA).not.toBe(rawToken);

    const now = new Date('2026-12-03T12:00:00.000Z');
    const doc = new RefreshTokenModel({
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439012'),
      userId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
      tokenHash: hashA,
      familyId: 'family-1',
      expiresAt: new Date('2026-12-10T12:00:00.000Z'),
      replacedByTokenHash: 'next-hash-secret',
      createdAt: now,
      updatedAt: now,
    });

    const json = doc.toJSON() as Record<string, unknown>;
    expect(json).not.toHaveProperty('tokenHash');
    expect(json).not.toHaveProperty('replacedByTokenHash');
    expect(json).not.toHaveProperty('_id');
    expect(json).not.toHaveProperty('__v');
    expect(json.id).toBe('507f1f77bcf86cd799439012');
  });

  it('parses HTTP Cookie headers safely', () => {
    expect(parseCookieHeader(undefined)).toEqual({});
    expect(parseCookieHeader('')).toEqual({});
    expect(parseCookieHeader('refreshToken=abc.def.ghi; theme=dark')).toEqual({
      refreshToken: 'abc.def.ghi',
      theme: 'dark',
    });
    expect(parseCookieHeader('encoded=hello%20world; bad=%E0%A4%A')).toEqual({
      encoded: 'hello world',
      bad: '%E0%A4%A',
    });
  });

  it('extracts Bearer tokens strictly from Authorization headers', () => {
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken('')).toBeNull();
    expect(extractBearerToken('Basic abc123')).toBeNull();
    expect(extractBearerToken('Bearer')).toBeNull();
    expect(extractBearerToken('Bearer   ')).toBeNull();
    expect(extractBearerToken('Bearer token-1 extra')).toBeNull();
    expect(extractBearerToken('Bearer my.jwt.token')).toBe('my.jwt.token');
    expect(extractBearerToken('bearer my.jwt.token')).toBe('my.jwt.token');
  });
});
