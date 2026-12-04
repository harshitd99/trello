import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MongooseUserRepository,
  normalizeEmail,
  normalizeUsername,
  toPublicUser,
  UserModel,
  userSchema,
} from '../src/modules/users/index.js';
import { AppError } from '../src/utils/errors.js';

describe('User model and Mongoose repository', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes email and username and enforces schema defaults and validation', async () => {
    const doc = new UserModel({
      username: '  Alice_Dev  ',
      email: '  Alice.Smith@Example.COM ',
      name: '  Alice Smith  ',
      passwordHash: '$2b$12$hashedpasswordvalue12345678901234567890',
    });

    await doc.validate();

    expect(doc.username).toBe('alice_dev');
    expect(doc.email).toBe('alice.smith@example.com');
    expect(doc.name).toBe('Alice Smith');
    expect(doc.status).toBe('active');
    expect(doc.globalRole).toBe('user');
    expect(normalizeEmail('  TEST@Example.COM  ')).toBe('test@example.com');
    expect(normalizeUsername('  Test.User-1  ')).toBe('test.user-1');

    const invalidUser = new UserModel({
      username: 'x',
      email: 'not-an-email',
      name: '',
      passwordHash: 'hash',
    });
    await expect(invalidUser.validate()).rejects.toThrow();
  });

  it('defines unique indexes for email and username and excludes passwordHash by default', () => {
    const indexes = userSchema.indexes();
    expect(indexes).toContainEqual([{ email: 1 }, expect.objectContaining({ unique: true })]);
    expect(indexes).toContainEqual([{ username: 1 }, expect.objectContaining({ unique: true })]);
    expect(indexes).toContainEqual([{ status: 1 }, expect.any(Object)]);

    const passwordPath = userSchema.path('passwordHash') as { options?: { select?: boolean } };
    expect(passwordPath.options?.select).toBe(false);
  });

  it('never exposes passwordHash in JSON serialization or public user projections', () => {
    const now = new Date('2026-12-03T12:00:00.000Z');
    const doc = new UserModel({
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
      username: 'alice',
      email: 'alice@example.com',
      name: 'Alice',
      passwordHash: '$2b$12$supersecrethash',
      status: 'active',
      globalRole: 'user',
      createdAt: now,
      updatedAt: now,
    });

    const json = doc.toJSON() as Record<string, unknown>;
    expect(json).not.toHaveProperty('passwordHash');
    expect(json).not.toHaveProperty('_id');
    expect(json).not.toHaveProperty('__v');
    expect(json.id).toBe('507f1f77bcf86cd799439011');

    const publicUser = toPublicUser(doc);
    expect(publicUser).toEqual({
      id: '507f1f77bcf86cd799439011',
      username: 'alice',
      email: 'alice@example.com',
      name: 'Alice',
      status: 'active',
      globalRole: 'user',
      createdAt: '2026-12-03T12:00:00.000Z',
      updatedAt: '2026-12-03T12:00:00.000Z',
    });
    expect(publicUser as unknown as Record<string, unknown>).not.toHaveProperty('passwordHash');
  });

  it('maps MongoDB duplicate email and duplicate username errors to 409 Conflict', async () => {
    const repo = new MongooseUserRepository();

    vi.spyOn(UserModel, 'create').mockRejectedValueOnce({
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'alice@example.com' },
    });

    await expect(
      repo.create({
        username: 'alice',
        email: 'Alice@Example.com',
        name: 'Alice',
        passwordHash: 'hash',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      details: [expect.objectContaining({ field: 'email', code: 'DUPLICATE_EMAIL' })],
    } satisfies Partial<AppError>);

    vi.spyOn(UserModel, 'create').mockRejectedValueOnce({
      code: 11000,
      keyPattern: { username: 1 },
      keyValue: { username: 'alice' },
    });

    await expect(
      repo.create({
        username: 'Alice',
        email: 'alice2@example.com',
        name: 'Alice',
        passwordHash: 'hash',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      details: [expect.objectContaining({ field: 'username', code: 'DUPLICATE_USERNAME' })],
    } satisfies Partial<AppError>);
  });
});
