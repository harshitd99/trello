import mongoose from 'mongoose';
import type { User } from '@trello/types';
import type {
  CreateRefreshTokenInput,
  RefreshTokenRecord,
  RefreshTokenRepository,
  RefreshTokenRevocationReason,
} from '../../src/modules/auth/index.js';
import {
  mapUserDuplicateKeyError,
  normalizeEmail,
  normalizeUsername,
  type CreateUserRecordInput,
  type UserRepository,
  type UserWithPasswordHash,
} from '../../src/modules/users/index.js';

interface StoredUser {
  id: string;
  username: string;
  email: string;
  name: string;
  passwordHash: string;
  status: User['status'];
  globalRole: User['globalRole'];
  createdAt: string;
  updatedAt: string;
}

function toPublic(record: StoredUser): User {
  return {
    id: record.id,
    username: record.username,
    email: record.email,
    name: record.name,
    status: record.status,
    globalRole: record.globalRole,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/**
 * Isolated in-memory UserRepository preserving MongoDB uniqueness and normalization rules
 * for integration tests without requiring a live MongoDB server.
 */
export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, StoredUser>();

  async create(input: CreateUserRecordInput): Promise<User> {
    const email = normalizeEmail(input.email);
    const username = normalizeUsername(input.username);

    for (const existing of this.users.values()) {
      if (existing.email === email) {
        throw mapUserDuplicateKeyError({ code: 11000, keyPattern: { email: 1 } })!;
      }
      if (existing.username === username) {
        throw mapUserDuplicateKeyError({ code: 11000, keyPattern: { username: 1 } })!;
      }
    }

    const now = new Date().toISOString();
    const id = new mongoose.Types.ObjectId().toHexString();
    const stored: StoredUser = {
      id,
      username,
      email,
      name: input.name.trim(),
      passwordHash: input.passwordHash,
      status: input.status ?? 'active',
      globalRole: input.globalRole ?? 'user',
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(id, stored);
    return toPublic(stored);
  }

  async findById(id: string): Promise<User | null> {
    const stored = this.users.get(id);
    return stored ? toPublic(stored) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const normalized = normalizeEmail(email);
    for (const stored of this.users.values()) {
      if (stored.email === normalized) {
        return toPublic(stored);
      }
    }
    return null;
  }

  async findByUsername(username: string): Promise<User | null> {
    const normalized = normalizeUsername(username);
    for (const stored of this.users.values()) {
      if (stored.username === normalized) {
        return toPublic(stored);
      }
    }
    return null;
  }

  async findByEmailForAuth(email: string): Promise<UserWithPasswordHash | null> {
    const normalized = normalizeEmail(email);
    for (const stored of this.users.values()) {
      if (stored.email === normalized) {
        return {
          user: toPublic(stored),
          passwordHash: stored.passwordHash,
        };
      }
    }
    return null;
  }

  setStatus(userId: string, status: User['status']): void {
    const stored = this.users.get(userId);
    if (stored) {
      stored.status = status;
      stored.updatedAt = new Date().toISOString();
    }
  }
}

/**
 * Isolated in-memory RefreshTokenRepository preserving hashed-token storage,
 * atomic rotation, and family revocation semantics for tests.
 */
export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  private readonly tokensByHash = new Map<string, RefreshTokenRecord>();

  async create(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    if (this.tokensByHash.has(input.tokenHash)) {
      throw new Error('Duplicate tokenHash');
    }

    const now = new Date();
    const record: RefreshTokenRecord = {
      id: new mongoose.Types.ObjectId().toHexString(),
      userId: input.userId,
      tokenHash: input.tokenHash,
      familyId: input.familyId,
      expiresAt: input.expiresAt,
      revokedAt: null,
      revokedReason: null,
      replacedByTokenHash: null,
      userAgent: input.userAgent ?? null,
      ipAddress: input.ipAddress ?? null,
      createdAt: now,
      updatedAt: now,
    };

    this.tokensByHash.set(input.tokenHash, record);
    return { ...record };
  }

  async findByTokenHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const record = this.tokensByHash.get(tokenHash);
    return record ? { ...record } : null;
  }

  async rotateToken(
    currentTokenHash: string,
    nextToken: CreateRefreshTokenInput,
    now: Date = new Date(),
  ): Promise<RefreshTokenRecord | null> {
    const existing = this.tokensByHash.get(currentTokenHash);
    if (!existing || existing.revokedAt !== null || existing.expiresAt.getTime() <= now.getTime()) {
      return null;
    }

    existing.revokedAt = now;
    existing.revokedReason = 'rotated';
    existing.replacedByTokenHash = nextToken.tokenHash;
    existing.updatedAt = now;

    return this.create(nextToken);
  }

  async revokeByTokenHash(
    tokenHash: string,
    reason: RefreshTokenRevocationReason,
    now: Date = new Date(),
  ): Promise<boolean> {
    const existing = this.tokensByHash.get(tokenHash);
    if (!existing || existing.revokedAt !== null) {
      return false;
    }

    existing.revokedAt = now;
    existing.revokedReason = reason;
    existing.updatedAt = now;
    return true;
  }

  async revokeFamily(
    familyId: string,
    reason: RefreshTokenRevocationReason,
    now: Date = new Date(),
  ): Promise<number> {
    let count = 0;
    for (const record of this.tokensByHash.values()) {
      if (record.familyId === familyId && record.revokedAt === null) {
        record.revokedAt = now;
        record.revokedReason = reason;
        record.updatedAt = now;
        count += 1;
      }
    }
    return count;
  }

  async revokeAllForUser(
    userId: string,
    reason: RefreshTokenRevocationReason,
    now: Date = new Date(),
  ): Promise<number> {
    let count = 0;
    for (const record of this.tokensByHash.values()) {
      if (record.userId === userId && record.revokedAt === null) {
        record.revokedAt = now;
        record.revokedReason = reason;
        record.updatedAt = now;
        count += 1;
      }
    }
    return count;
  }

  getAllRecords(): RefreshTokenRecord[] {
    return Array.from(this.tokensByHash.values()).map((record) => ({ ...record }));
  }

  expireToken(tokenHash: string): void {
    const record = this.tokensByHash.get(tokenHash);
    if (record) {
      record.expiresAt = new Date(Date.now() - 1000);
    }
  }
}
