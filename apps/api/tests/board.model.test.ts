import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BoardMembershipModel,
  boardMembershipSchema,
  BoardModel,
  boardSchema,
  mapBoardMembershipDuplicateKeyError,
  MongooseBoardRepository,
  toBoardMemberDto,
  toBoardMembership,
  toPublicBoard,
} from '../src/modules/boards/index.js';
import { AppError } from '../src/utils/errors.js';

describe('Board models, indexes, and MongoDB consistency helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes board fields, applies defaults, and validates schema constraints', async () => {
    const orgId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const createdById = new mongoose.Types.ObjectId('507f1f77bcf86cd799439012');

    const doc = new BoardModel({
      organizationId: orgId,
      name: '  Product Roadmap  ',
      description: '  Q4 deliverables  ',
      createdById,
    });

    await doc.validate();

    expect(doc.name).toBe('Product Roadmap');
    expect(doc.description).toBe('Q4 deliverables');
    expect(doc.isArchived).toBe(false);

    const blankDescDoc = new BoardModel({
      organizationId: orgId,
      name: 'Sprint Board',
      description: '   ',
      createdById,
    });
    await blankDescDoc.validate();
    expect(blankDescDoc.description).toBeUndefined();

    const invalidBoard = new BoardModel({
      organizationId: orgId,
      name: '   ',
      createdById,
    });
    await expect(invalidBoard.validate()).rejects.toThrow();

    const invalidMembership = new BoardMembershipModel({
      boardId: doc._id,
      organizationId: orgId,
      userId: createdById,
      role: 'owner',
    });
    await expect(invalidMembership.validate()).rejects.toThrow();
  });

  it('defines required unique and query indexes on Board and BoardMembership', () => {
    const boardIndexes = boardSchema.indexes();
    expect(boardIndexes).toContainEqual([
      { organizationId: 1, isArchived: 1, createdAt: -1, _id: -1 },
      expect.any(Object),
    ]);
    expect(boardIndexes).toContainEqual([{ organizationId: 1, name: 1 }, expect.any(Object)]);
    expect(boardIndexes).toContainEqual([{ createdById: 1 }, expect.any(Object)]);

    const membershipIndexes = boardMembershipSchema.indexes();
    expect(membershipIndexes).toContainEqual([
      { boardId: 1, userId: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(membershipIndexes).toContainEqual([
      { userId: 1, organizationId: 1, boardId: 1 },
      expect.any(Object),
    ]);
    expect(membershipIndexes).toContainEqual([
      { organizationId: 1, userId: 1 },
      expect.any(Object),
    ]);
    expect(membershipIndexes).toContainEqual([{ boardId: 1, role: 1 }, expect.any(Object)]);
    expect(membershipIndexes).toContainEqual([
      { boardId: 1, createdAt: 1, _id: 1 },
      expect.any(Object),
    ]);
  });

  it('serializes Board, BoardMembership, and BoardMemberDto cleanly without Mongoose internals', () => {
    const now = new Date('2026-12-04T00:00:00.000Z');
    const boardId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439021');
    const orgId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const userId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439012');
    const memberId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439031');

    const boardDoc = new BoardModel({
      _id: boardId,
      organizationId: orgId,
      name: 'Platform Board',
      createdById: userId,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });

    const boardJson = boardDoc.toJSON() as Record<string, unknown>;
    expect(boardJson).not.toHaveProperty('_id');
    expect(boardJson).not.toHaveProperty('__v');
    expect(boardJson.id).toBe(String(boardId));
    expect(boardJson.organizationId).toBe(String(orgId));
    expect(boardJson.createdById).toBe(String(userId));

    expect(toPublicBoard(boardDoc)).toEqual({
      id: String(boardId),
      organizationId: String(orgId),
      name: 'Platform Board',
      createdById: String(userId),
      isArchived: false,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    });

    const membershipDoc = new BoardMembershipModel({
      _id: memberId,
      boardId,
      organizationId: orgId,
      userId,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    });

    expect(toBoardMembership(membershipDoc)).toEqual({
      id: String(memberId),
      boardId: String(boardId),
      organizationId: String(orgId),
      userId: String(userId),
      role: 'admin',
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    });

    expect(
      toBoardMemberDto({
        _id: memberId,
        boardId,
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
      id: String(memberId),
      boardId: String(boardId),
      organizationId: String(orgId),
      userId: String(userId),
      role: 'admin',
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
      user: {
        id: String(userId),
        username: 'alice',
        email: 'alice@example.com',
        name: 'Alice',
      },
    });

    expect(
      toBoardMemberDto({
        _id: memberId,
        boardId,
        organizationId: orgId,
        userId: null,
        role: 'member',
        createdAt: now,
        updatedAt: now,
      }),
    ).toBeNull();
  });

  it('maps duplicate board membership errors to 409 Conflict and handles standalone rollbacks', async () => {
    const conflict = mapBoardMembershipDuplicateKeyError({
      code: 11000,
      keyPattern: { boardId: 1, userId: 1 },
    });
    expect(conflict).toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      details: [expect.objectContaining({ field: 'userId', code: 'DUPLICATE_BOARD_MEMBERSHIP' })],
    } satisfies Partial<AppError>);

    const repo = new MongooseBoardRepository({
      transactionClient: { connection: { readyState: 0 } },
    });
    const boardObjectId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439021');
    const orgId = '507f1f77bcf86cd799439011';
    const createdById = '507f1f77bcf86cd799439012';
    const now = new Date('2026-12-04T00:00:00.000Z');

    vi.spyOn(BoardModel, 'create').mockResolvedValueOnce({
      _id: boardObjectId,
      organizationId: new mongoose.Types.ObjectId(orgId),
      name: 'Board One',
      createdById: new mongoose.Types.ObjectId(createdById),
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    } as never);
    vi.spyOn(BoardMembershipModel, 'create').mockRejectedValueOnce(
      new Error('Board membership write failed'),
    );
    const deleteOneSpy = vi
      .spyOn(BoardModel, 'deleteOne')
      .mockReturnValueOnce({ exec: vi.fn().mockResolvedValue({ deletedCount: 1 }) } as never);

    await expect(
      repo.createWithCreatorAdmin({
        organizationId: orgId,
        name: 'Board One',
        createdById,
      }),
    ).rejects.toThrow('Board membership write failed');
    expect(deleteOneSpy).toHaveBeenCalledWith({ _id: boardObjectId });

    // Partial failure during standalone deleteByIdCascade surfaces sanitized AppError.internal.
    vi.spyOn(BoardModel, 'findOneAndDelete').mockReturnValueOnce({
      lean: () => ({
        exec: vi.fn().mockResolvedValue({
          _id: boardObjectId,
          organizationId: new mongoose.Types.ObjectId(orgId),
          name: 'Board One',
          createdById: new mongoose.Types.ObjectId(createdById),
          isArchived: false,
          createdAt: now,
          updatedAt: now,
        }),
      }),
    } as never);
    vi.spyOn(BoardMembershipModel, 'deleteMany').mockReturnValueOnce({
      exec: vi.fn().mockRejectedValue(new Error('Membership cleanup timeout')),
    } as never);

    await expect(repo.deleteByIdCascade(String(boardObjectId))).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Failed to complete board deletion cleanly',
    } satisfies Partial<AppError>);
  });
});
