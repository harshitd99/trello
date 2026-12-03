import mongoose, { type ClientSession } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isTransactionUnsupportedError,
  runWithOptionalTransaction,
  type TransactionSessionClient,
} from '../src/database/index.js';
import {
  buildSuffixedSlug,
  mapOrganizationDuplicateKeyError,
  mapOrganizationMembershipDuplicateKeyError,
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  normalizeOrganizationSlug,
  OrganizationMembershipModel,
  organizationMembershipSchema,
  OrganizationModel,
  organizationSchema,
  slugifyOrganizationName,
  toOrganizationMemberDto,
  toOrganizationMembership,
  toPublicOrganization,
} from '../src/modules/organizations/index.js';
import { AppError } from '../src/utils/errors.js';

describe('Organization models, indexes, and MongoDB consistency helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes organization fields and validates schema constraints', async () => {
    const ownerId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const doc = new OrganizationModel({
      name: '  Acme Engineering  ',
      slug: '  ACME-Engineering  ',
      description: '  Core platform team  ',
      ownerId,
    });

    await doc.validate();

    expect(doc.name).toBe('Acme Engineering');
    expect(doc.slug).toBe('acme-engineering');
    expect(doc.description).toBe('Core platform team');
    expect(normalizeOrganizationSlug('  My-Org  ')).toBe('my-org');
    expect(slugifyOrganizationName('  Café & Engineering Ops!  ')).toBe('cafe-engineering-ops');
    expect(slugifyOrganizationName('!!!')).toBe('org');
    expect(buildSuffixedSlug('acme-corp', 'A1B2C3')).toBe('acme-corp-a1b2c3');
    expect(buildSuffixedSlug('a'.repeat(64), 'deadbeef')).toHaveLength(64);

    const invalidOrg = new OrganizationModel({
      name: 'A',
      slug: 'Invalid Slug!',
      ownerId,
    });
    await expect(invalidOrg.validate()).rejects.toThrow();
  });

  it('defines required unique and query indexes on Organization and OrganizationMembership', () => {
    const orgIndexes = organizationSchema.indexes();
    expect(orgIndexes).toContainEqual([{ slug: 1 }, expect.objectContaining({ unique: true })]);
    expect(orgIndexes).toContainEqual([{ ownerId: 1 }, expect.any(Object)]);
    expect(orgIndexes).toContainEqual([{ name: 1 }, expect.any(Object)]);

    const membershipIndexes = organizationMembershipSchema.indexes();
    expect(membershipIndexes).toContainEqual([
      { organizationId: 1, userId: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(membershipIndexes).toContainEqual([
      { userId: 1, organizationId: 1 },
      expect.any(Object),
    ]);
    expect(membershipIndexes).toContainEqual([{ organizationId: 1, role: 1 }, expect.any(Object)]);
    expect(membershipIndexes).toContainEqual([
      { organizationId: 1, createdAt: 1, _id: 1 },
      expect.any(Object),
    ]);
  });

  it('serializes Organization and OrganizationMembership cleanly without Mongoose internals', () => {
    const now = new Date('2026-12-04T00:00:00.000Z');
    const orgDoc = new OrganizationModel({
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
      name: 'Platform',
      slug: 'platform',
      ownerId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439012'),
      createdAt: now,
      updatedAt: now,
    });

    const orgJson = orgDoc.toJSON() as Record<string, unknown>;
    expect(orgJson).not.toHaveProperty('_id');
    expect(orgJson).not.toHaveProperty('__v');
    expect(orgJson.id).toBe('507f1f77bcf86cd799439011');
    expect(orgJson.ownerId).toBe('507f1f77bcf86cd799439012');

    expect(toPublicOrganization(orgDoc)).toEqual({
      id: '507f1f77bcf86cd799439011',
      name: 'Platform',
      slug: 'platform',
      ownerId: '507f1f77bcf86cd799439012',
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    });

    const membershipDoc = new OrganizationMembershipModel({
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439013'),
      organizationId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
      userId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439012'),
      role: 'owner',
      createdAt: now,
      updatedAt: now,
    });

    expect(toOrganizationMembership(membershipDoc)).toEqual({
      id: '507f1f77bcf86cd799439013',
      organizationId: '507f1f77bcf86cd799439011',
      userId: '507f1f77bcf86cd799439012',
      role: 'owner',
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    });
  });

  it('maps MongoDB duplicate slug and duplicate membership errors to 409 Conflict', () => {
    const slugConflict = mapOrganizationDuplicateKeyError({
      code: 11000,
      keyPattern: { slug: 1 },
      keyValue: { slug: 'acme' },
    });
    expect(slugConflict).toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      details: [expect.objectContaining({ field: 'slug', code: 'DUPLICATE_SLUG' })],
    } satisfies Partial<AppError>);

    const memberConflict = mapOrganizationMembershipDuplicateKeyError({
      code: 11000,
      keyPattern: { organizationId: 1, userId: 1 },
    });
    expect(memberConflict).toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      details: [expect.objectContaining({ field: 'userId', code: 'DUPLICATE_MEMBERSHIP' })],
    } satisfies Partial<AppError>);
  });

  it('uses ACID transaction when supported and falls back to compensating handler only on standalone topology errors', async () => {
    expect(
      isTransactionUnsupportedError({
        code: 20,
        codeName: 'IllegalOperation',
        message: 'Transaction numbers are only allowed on a replica set member or mongos',
      }),
    ).toBe(true);
    expect(isTransactionUnsupportedError({ code: 11000, message: 'E11000 duplicate key' })).toBe(
      false,
    );

    const endSession = vi.fn().mockResolvedValue(undefined);
    const fakeSession = {
      withTransaction: vi.fn(async (fn: () => Promise<void>) => {
        await fn();
      }),
      endSession,
    } as unknown as ClientSession;

    const txClient: TransactionSessionClient = {
      connection: { readyState: 1 },
      startSession: vi.fn().mockResolvedValue(fakeSession),
    };

    const compensatingSpy = vi.fn();
    const txOutcome = await runWithOptionalTransaction({
      client: txClient,
      runTransactional: async () => 'tx-ok',
      runCompensating: compensatingSpy,
    });

    expect(txOutcome).toEqual({ result: 'tx-ok', mode: 'transaction' });
    expect(compensatingSpy).not.toHaveBeenCalled();
    expect(endSession).toHaveBeenCalledTimes(1);

    const unsupportedSession = {
      withTransaction: vi.fn(async () => {
        throw {
          code: 20,
          codeName: 'IllegalOperation',
          message: 'Transaction numbers are only allowed on a replica set member or mongos',
        };
      }),
      endSession: vi.fn().mockResolvedValue(undefined),
    } as unknown as ClientSession;

    const fallbackOutcome = await runWithOptionalTransaction({
      client: {
        connection: { readyState: 1 },
        startSession: vi.fn().mockResolvedValue(unsupportedSession),
      },
      runTransactional: async () => 'never',
      runCompensating: async () => 'fallback-ok',
    });

    expect(fallbackOutcome).toEqual({ result: 'fallback-ok', mode: 'compensating_fallback' });

    const conflictSession = {
      withTransaction: vi.fn(async () => {
        throw AppError.conflict('Duplicate slug');
      }),
      endSession: vi.fn().mockResolvedValue(undefined),
    } as unknown as ClientSession;

    const neverFallback = vi.fn();
    await expect(
      runWithOptionalTransaction({
        client: {
          connection: { readyState: 1 },
          startSession: vi.fn().mockResolvedValue(conflictSession),
        },
        runTransactional: async () => 'never',
        runCompensating: neverFallback,
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
    expect(neverFallback).not.toHaveBeenCalled();
  });

  it('rolls back organization creation on standalone failure and surfaces rollback/partial failures safely', async () => {
    const repo = new MongooseOrganizationRepository({
      transactionClient: { connection: { readyState: 0 } },
    });
    const orgObjectId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439021');
    const ownerId = '507f1f77bcf86cd799439011';
    const now = new Date('2026-12-04T00:00:00.000Z');

    vi.spyOn(OrganizationModel, 'create').mockResolvedValueOnce({
      _id: orgObjectId,
      name: 'Acme',
      slug: 'acme',
      ownerId: new mongoose.Types.ObjectId(ownerId),
      createdAt: now,
      updatedAt: now,
    } as never);
    vi.spyOn(OrganizationMembershipModel, 'create').mockRejectedValueOnce(
      new Error('Membership write failed'),
    );
    const deleteOneSpy = vi
      .spyOn(OrganizationModel, 'deleteOne')
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue({ deletedCount: 1 }) } as never);

    await expect(repo.createWithOwner({ name: 'Acme', slug: 'acme', ownerId })).rejects.toThrow(
      'Membership write failed',
    );
    expect(deleteOneSpy).toHaveBeenCalledWith({ _id: orgObjectId });

    // If compensating rollback also fails, surface sanitized AppError.internal.
    vi.spyOn(OrganizationModel, 'create').mockResolvedValueOnce({
      _id: orgObjectId,
      name: 'Acme',
      slug: 'acme',
      ownerId: new mongoose.Types.ObjectId(ownerId),
      createdAt: now,
      updatedAt: now,
    } as never);
    vi.spyOn(OrganizationMembershipModel, 'create').mockRejectedValueOnce(
      new Error('Membership write failed'),
    );
    vi.spyOn(OrganizationModel, 'deleteOne').mockReturnValueOnce({
      exec: vi.fn().mockRejectedValue(new Error('Rollback failed')),
    } as never);

    await expect(
      repo.createWithOwner({ name: 'Acme', slug: 'acme', ownerId }),
    ).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Failed to complete organization creation cleanly',
    } satisfies Partial<AppError>);

    // Partial failure during standalone deleteByIdCascade surfaces sanitized AppError.internal.
    vi.spyOn(OrganizationModel, 'findOneAndDelete').mockReturnValueOnce({
      lean: () => ({
        exec: vi.fn().mockResolvedValue({
          _id: orgObjectId,
          name: 'Acme',
          slug: 'acme',
          ownerId: new mongoose.Types.ObjectId(ownerId),
          createdAt: now,
          updatedAt: now,
        }),
      }),
    } as never);
    vi.spyOn(OrganizationMembershipModel, 'deleteMany').mockReturnValueOnce({
      exec: vi.fn().mockRejectedValue(new Error('Membership cleanup timeout')),
    } as never);

    await expect(repo.deleteByIdCascade(String(orgObjectId))).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Failed to complete organization deletion cleanly',
    } satisfies Partial<AppError>);
  });

  it('serializes populated OrganizationMemberDto safely and enforces MongooseOrganizationMembershipRepository guards', async () => {
    const now = new Date('2026-12-04T00:00:00.000Z');
    const orgId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const userId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439012');
    const memberId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439013');

    expect(
      toOrganizationMemberDto({
        _id: memberId,
        organizationId: orgId,
        userId: {
          _id: userId,
          username: 'alice',
          email: 'alice@example.com',
          name: 'Alice',
        },
        role: 'admin',
        createdAt: now,
        updatedAt: now,
      }),
    ).toEqual({
      id: '507f1f77bcf86cd799439013',
      organizationId: '507f1f77bcf86cd799439011',
      userId: '507f1f77bcf86cd799439012',
      role: 'admin',
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
      user: {
        id: '507f1f77bcf86cd799439012',
        username: 'alice',
        email: 'alice@example.com',
        name: 'Alice',
      },
    });

    expect(
      toOrganizationMemberDto({
        _id: memberId,
        organizationId: orgId,
        userId: null,
        role: 'member',
        createdAt: now,
        updatedAt: now,
      }),
    ).toBeNull();

    const memberRepo = new MongooseOrganizationMembershipRepository();
    await expect(
      memberRepo.addMember({
        organizationId: String(orgId),
        userId: String(userId),
        role: 'owner' as never,
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    await expect(
      memberRepo.updateMemberRole({
        organizationId: String(orgId),
        memberId: String(memberId),
        role: 'owner' as never,
        allowedCurrentRoles: ['member'],
        excludedUserIds: [],
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    expect(
      await memberRepo.updateMemberRole({
        organizationId: String(orgId),
        memberId: String(memberId),
        role: 'member',
        allowedCurrentRoles: ['owner'],
        excludedUserIds: [],
      }),
    ).toBeNull();

    expect(
      await memberRepo.removeMember({
        organizationId: String(orgId),
        memberId: String(memberId),
        allowedCurrentRoles: ['owner'],
        excludedUserIds: [],
      }),
    ).toBeNull();
  });
});
