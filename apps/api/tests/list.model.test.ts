import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ListModel,
  listSchema,
  mapListDuplicateKeyError,
  MongooseListRepository,
  toPublicList,
} from '../src/modules/lists/index.js';
import { AppError } from '../src/utils/errors.js';

describe('List model, indexes, serialization, and standalone MongoDB rollback helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes list fields, enforces non-negative integer positions, and defines required indexes', async () => {
    const boardId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439021');
    const orgId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');

    const validDoc = new ListModel({
      boardId,
      organizationId: orgId,
      name: '  To Do  ',
      position: 0,
    });
    await validDoc.validate();
    expect(validDoc.name).toBe('To Do');
    expect(validDoc.isArchived).toBe(false);

    const fractionalDoc = new ListModel({
      boardId,
      organizationId: orgId,
      name: 'Fractional',
      position: 1.5,
    });
    await expect(fractionalDoc.validate()).rejects.toThrow(/non-negative integer/);

    const negativeDoc = new ListModel({
      boardId,
      organizationId: orgId,
      name: 'Negative',
      position: -1,
    });
    await expect(negativeDoc.validate()).rejects.toThrow();

    const indexes = listSchema.indexes();
    expect(indexes).toContainEqual([
      { boardId: 1, position: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    expect(indexes).toContainEqual([
      { boardId: 1, isArchived: 1, position: 1 },
      expect.any(Object),
    ]);
    expect(indexes).toContainEqual([{ organizationId: 1, boardId: 1 }, expect.any(Object)]);
  });

  it('serializes List cleanly without Mongoose internals and maps duplicate position errors to 409', () => {
    const now = new Date('2026-12-04T00:00:00.000Z');
    const listId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439031');
    const boardId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439021');
    const orgId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');

    const doc = new ListModel({
      _id: listId,
      boardId,
      organizationId: orgId,
      name: 'Backlog',
      position: 2,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    });

    const json = doc.toJSON() as Record<string, unknown>;
    expect(json).not.toHaveProperty('_id');
    expect(json).not.toHaveProperty('__v');
    expect(json.id).toBe(String(listId));
    expect(json.boardId).toBe(String(boardId));
    expect(json.organizationId).toBe(String(orgId));

    expect(toPublicList(doc)).toEqual({
      id: String(listId),
      boardId: String(boardId),
      organizationId: String(orgId),
      name: 'Backlog',
      position: 2,
      isArchived: false,
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    });

    const conflict = mapListDuplicateKeyError({
      code: 11000,
      keyPattern: { boardId: 1, position: 1 },
    });
    expect(conflict).toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      details: [expect.objectContaining({ field: 'position', code: 'DUPLICATE_LIST_POSITION' })],
    } satisfies Partial<AppError>);
  });

  it('rolls back shifted lists in standalone fallback when explicit-position creation fails or rollback fails', async () => {
    const repo = new MongooseListRepository({
      transactionClient: { connection: { readyState: 0 } },
    });

    const boardId = '507f1f77bcf86cd799439021';
    const orgId = '507f1f77bcf86cd799439011';
    const l0Id = new mongoose.Types.ObjectId('507f1f77bcf86cd799439100');
    const l1Id = new mongoose.Types.ObjectId('507f1f77bcf86cd799439101');
    const now = new Date('2026-12-04T00:00:00.000Z');

    const rows = [
      {
        _id: l0Id,
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'First',
        position: 0,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: l1Id,
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'Second',
        position: 1,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    vi.spyOn(ListModel, 'find').mockImplementation((() => ({
      sort: () => ({
        lean: () => ({
          exec: async () => rows.map((r) => ({ ...r })),
        }),
      }),
    })) as never);

    vi.spyOn(ListModel, 'findOneAndUpdate').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        const set = update.$set as { position: number };
        target.position = set.position;
      }
      return {
        lean: () => ({
          exec: async () => (target ? { ...target } : null),
        }),
      };
    }) as never);

    const updateOneSpy = vi.spyOn(ListModel, 'updateOne').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        const set = update.$set as { position: number };
        target.position = set.position;
      }
      return {
        exec: async () => ({ matchedCount: target ? 1 : 0 }),
      };
    }) as never);

    vi.spyOn(ListModel, 'create').mockRejectedValueOnce(new Error('Disk write failed'));

    await expect(
      repo.createList({
        boardId,
        organizationId: orgId,
        name: 'Inserted',
        position: 0,
      }),
    ).rejects.toThrow('Disk write failed');

    expect(rows.map((r) => ({ id: String(r._id), position: r.position }))).toEqual([
      { id: String(l0Id), position: 0 },
      { id: String(l1Id), position: 1 },
    ]);
    expect(updateOneSpy).toHaveBeenCalledTimes(2);

    vi.spyOn(ListModel, 'create').mockRejectedValueOnce(new Error('Disk write failed'));
    vi.spyOn(ListModel, 'updateOne').mockReturnValueOnce({
      exec: vi.fn().mockRejectedValue(new Error('Rollback connection lost')),
    } as never);

    await expect(
      repo.createList({
        boardId,
        organizationId: orgId,
        name: 'Inserted',
        position: 0,
      }),
    ).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Failed to complete list creation cleanly',
    } satisfies Partial<AppError>);
  });

  it('rolls back two-phase reorderLists at both Stage 1 and Stage 2 in standalone mode and surfaces rollback failures', async () => {
    const repo = new MongooseListRepository({
      transactionClient: { connection: { readyState: 0 } },
    });

    const boardId = '507f1f77bcf86cd799439021';
    const orgId = '507f1f77bcf86cd799439011';
    const l0Id = '507f1f77bcf86cd799439100';
    const l1Id = '507f1f77bcf86cd799439101';
    const l2Id = '507f1f77bcf86cd799439102';
    const now = new Date('2026-12-04T00:00:00.000Z');

    const rows = [
      {
        _id: new mongoose.Types.ObjectId(l0Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'A',
        position: 0,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new mongoose.Types.ObjectId(l1Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'B',
        position: 1,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new mongoose.Types.ObjectId(l2Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'C',
        position: 2,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    vi.spyOn(ListModel, 'find').mockImplementation((() => ({
      sort: () => ({
        lean: () => ({
          exec: async () => rows.map((r) => ({ ...r })),
        }),
      }),
    })) as never);

    vi.spyOn(ListModel, 'updateOne').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        const set = update.$set as { position: number };
        target.position = set.position;
      }
      return {
        exec: async () => ({ matchedCount: target ? 1 : 0 }),
      };
    }) as never);

    let callCount = 0;
    vi.spyOn(ListModel, 'findOneAndUpdate').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      callCount += 1;
      if (callCount === 2) {
        return {
          lean: () => ({
            exec: async () => {
              throw new Error('Stage 1 mid-flight failure');
            },
          }),
        };
      }
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        const set = update.$set as { position: number };
        target.position = set.position;
      }
      return {
        lean: () => ({
          exec: async () => (target ? { ...target } : null),
        }),
      };
    }) as never);

    await expect(repo.reorderLists(boardId, [l2Id, l0Id, l1Id])).rejects.toThrow(
      'Stage 1 mid-flight failure',
    );
    expect(rows.map((r) => r.position)).toEqual([0, 1, 2]);

    callCount = 0;
    vi.spyOn(ListModel, 'findOneAndUpdate').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      callCount += 1;
      if (callCount === 5) {
        return {
          lean: () => ({
            exec: async () => {
              throw new Error('Stage 2 mid-flight failure');
            },
          }),
        };
      }
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        const set = update.$set as { position: number };
        target.position = set.position;
      }
      return {
        lean: () => ({
          exec: async () => (target ? { ...target } : null),
        }),
      };
    }) as never);

    await expect(repo.reorderLists(boardId, [l2Id, l0Id, l1Id])).rejects.toThrow(
      'Stage 2 mid-flight failure',
    );
    expect(rows.map((r) => r.position)).toEqual([0, 1, 2]);

    callCount = 0;
    vi.spyOn(ListModel, 'updateOne').mockReturnValueOnce({
      exec: vi.fn().mockRejectedValue(new Error('Rollback write failed')),
    } as never);

    await expect(repo.reorderLists(boardId, [l2Id, l0Id, l1Id])).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Failed to complete list reorder cleanly',
    } satisfies Partial<AppError>);
  });

  it('restores deleted list and compacted positions in standalone deleteListCascade on failure', async () => {
    const repo = new MongooseListRepository({
      transactionClient: { connection: { readyState: 0 } },
    });

    const boardId = '507f1f77bcf86cd799439021';
    const orgId = '507f1f77bcf86cd799439011';
    const l0Id = '507f1f77bcf86cd799439100';
    const l1Id = '507f1f77bcf86cd799439101';
    const l2Id = '507f1f77bcf86cd799439102';
    const now = new Date('2026-12-04T00:00:00.000Z');

    let rows = [
      {
        _id: new mongoose.Types.ObjectId(l0Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'L0',
        position: 0,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new mongoose.Types.ObjectId(l1Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'L1',
        position: 1,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new mongoose.Types.ObjectId(l2Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'L2',
        position: 2,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    vi.spyOn(ListModel, 'findOneAndDelete').mockImplementation(((
      filter: Record<string, unknown>,
    ) => {
      const idx = rows.findIndex((r) => String(r._id) === String(filter._id));
      const deleted = idx >= 0 ? rows[idx]! : null;
      if (idx >= 0) {
        rows = rows.filter((_, i) => i !== idx);
      }
      return {
        lean: () => ({
          exec: async () => (deleted ? { ...deleted } : null),
        }),
      };
    }) as never);

    vi.spyOn(ListModel, 'find').mockImplementation((() => ({
      sort: () => ({
        lean: () => ({
          exec: async () => rows.filter((r) => r.position > 0).map((r) => ({ ...r })),
        }),
      }),
    })) as never);

    let shiftCall = 0;
    vi.spyOn(ListModel, 'findOneAndUpdate').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      shiftCall += 1;
      if (shiftCall === 2) {
        return {
          lean: () => ({
            exec: async () => {
              throw new Error('Compaction write failed');
            },
          }),
        };
      }
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        target.position = (update.$set as { position: number }).position;
      }
      return {
        lean: () => ({
          exec: async () => (target ? { ...target } : null),
        }),
      };
    }) as never);

    vi.spyOn(ListModel, 'updateOne').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        target.position = (update.$set as { position: number }).position;
      }
      return {
        exec: async () => ({ matchedCount: target ? 1 : 0 }),
      };
    }) as never);

    vi.spyOn(ListModel, 'create').mockImplementation((async (doc: Record<string, unknown>) => {
      rows.push({ ...(doc as (typeof rows)[0]) });
      return doc;
    }) as never);

    await expect(repo.deleteListCascade(l0Id)).rejects.toThrow('Compaction write failed');

    const sorted = [...rows].sort((a, b) => a.position - b.position);
    expect(sorted.map((r) => ({ id: String(r._id), position: r.position }))).toEqual([
      { id: l0Id, position: 0 },
      { id: l1Id, position: 1 },
      { id: l2Id, position: 2 },
    ]);

    shiftCall = 0;
    vi.spyOn(ListModel, 'updateOne').mockReturnValueOnce({
      exec: vi.fn().mockRejectedValue(new Error('Rollback update failed')),
    } as never);

    await expect(repo.deleteListCascade(l0Id)).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Failed to complete list deletion cleanly',
    } satisfies Partial<AppError>);
  });

  it('rolls back updateList({ position }) in standalone mode, handles empty field updates, and fails cleanly on matchedCount drift', async () => {
    const repo = new MongooseListRepository({
      transactionClient: { connection: { readyState: 0 } },
    });

    const boardId = '507f1f77bcf86cd799439021';
    const orgId = '507f1f77bcf86cd799439011';
    const l0Id = '507f1f77bcf86cd799439100';
    const l1Id = '507f1f77bcf86cd799439101';
    const l2Id = '507f1f77bcf86cd799439102';
    const now = new Date('2026-12-04T00:00:00.000Z');

    const rows = [
      {
        _id: new mongoose.Types.ObjectId(l0Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'L0',
        position: 0,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new mongoose.Types.ObjectId(l1Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'L1',
        position: 1,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new mongoose.Types.ObjectId(l2Id),
        boardId: new mongoose.Types.ObjectId(boardId),
        organizationId: new mongoose.Types.ObjectId(orgId),
        name: 'L2',
        position: 2,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      },
    ];

    vi.spyOn(ListModel, 'findById').mockImplementation(((id: string) => ({
      lean: () => ({
        exec: async () => {
          const found = rows.find((r) => String(r._id) === id);
          return found ? { ...found } : null;
        },
      }),
    })) as never);

    vi.spyOn(ListModel, 'find').mockImplementation((() => ({
      sort: () => ({
        lean: () => ({
          exec: async () =>
            [...rows].sort((a, b) => a.position - b.position).map((r) => ({ ...r })),
        }),
      }),
    })) as never);

    vi.spyOn(ListModel, 'findOneAndUpdate').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      if (filter.position === undefined) {
        return {
          lean: () => ({
            exec: async () => {
              throw new Error('Final update failed after reorder');
            },
          }),
        };
      }
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        target.position = (update.$set as { position: number }).position;
      }
      return {
        lean: () => ({
          exec: async () => (target ? { ...target } : null),
        }),
      };
    }) as never);

    vi.spyOn(ListModel, 'updateOne').mockImplementation(((
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) => {
      const target = rows.find(
        (r) => String(r._id) === String(filter._id) && r.position === filter.position,
      );
      if (target) {
        target.position = (update.$set as { position: number }).position;
      }
      return {
        exec: async () => ({ matchedCount: target ? 1 : 0 }),
      };
    }) as never);

    // 1. updateList with name + position rolls back transitions cleanly when final field write fails.
    await expect(repo.updateList(l2Id, { name: 'Moved L2', position: 0 })).rejects.toThrow(
      'Final update failed after reorder',
    );
    expect(rows.map((r) => [String(r._id), r.position])).toEqual([
      [l0Id, 0],
      [l1Id, 1],
      [l2Id, 2],
    ]);

    // 2. updateList with position ONLY uses findOne (never $set: {}) and rolls back when findOne returns null.
    vi.spyOn(ListModel, 'findOne').mockReturnValueOnce({
      lean: () => ({
        exec: async () => null,
      }),
    } as never);
    await expect(repo.updateList(l2Id, { position: 0 })).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
    expect(rows.map((r) => [String(r._id), r.position])).toEqual([
      [l0Id, 0],
      [l1Id, 1],
      [l2Id, 2],
    ]);

    // 3. matchedCount === 0 during rollback raises AppError.internal instead of silently succeeding.
    vi.spyOn(ListModel, 'updateOne').mockResolvedValueOnce({ matchedCount: 0 } as never);
    await expect(repo.updateList(l2Id, { name: 'Drift', position: 0 })).rejects.toMatchObject({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Failed to complete list reorder cleanly',
    } satisfies Partial<AppError>);
  });

  it('isolates auto-position createList and deleteListCascade from in-flight Stage 1 temp positions', async () => {
    const repo = new MongooseListRepository({
      transactionClient: { connection: { readyState: 0 } },
    });

    const boardId = '507f1f77bcf86cd799439021';
    const orgId = '507f1f77bcf86cd799439011';
    const now = new Date('2026-12-04T00:00:00.000Z');

    // First findOne sees tempPosition >= 1_000_000, second sees normal max position = 2.
    let findOneCalls = 0;
    vi.spyOn(ListModel, 'findOne').mockImplementation((() => ({
      sort: () => ({
        select: () => ({
          lean: () => ({
            exec: async () => {
              findOneCalls += 1;
              return { position: findOneCalls === 1 ? 1_000_002 : 2 };
            },
          }),
        }),
      }),
    })) as never);

    vi.spyOn(ListModel, 'create').mockImplementation((async (doc: Record<string, unknown>) => ({
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439199'),
      ...doc,
      createdAt: now,
      updatedAt: now,
    })) as never);

    const created = await repo.createList({
      boardId,
      organizationId: orgId,
      name: 'After Stage 2',
    });
    expect(created.list.position).toBe(3);

    // If temp positions never clear across retries, auto-position createList throws 409 LIST_REORDER_CONFLICT.
    vi.spyOn(ListModel, 'findOne').mockImplementation((() => ({
      sort: () => ({
        select: () => ({
          lean: () => ({
            exec: async () => ({ position: 1_000_005 }),
          }),
        }),
      }),
    })) as never);

    await expect(
      repo.createList({
        boardId,
        organizationId: orgId,
        name: 'Stuck Reorder',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });

    // deleteListCascade seeing a deleted temp-position doc restores it and throws 409 LIST_REORDER_CONFLICT.
    const tempDoc = {
      _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439155'),
      boardId: new mongoose.Types.ObjectId(boardId),
      organizationId: new mongoose.Types.ObjectId(orgId),
      name: 'In Flight',
      position: 1_000_001,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };
    vi.spyOn(ListModel, 'findOneAndDelete').mockReturnValueOnce({
      lean: () => ({ exec: async () => tempDoc }),
    } as never);
    const restoreSpy = vi.spyOn(ListModel, 'create').mockResolvedValueOnce(tempDoc as never);

    await expect(repo.deleteListCascade('507f1f77bcf86cd799439155')).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
    expect(restoreSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: tempDoc._id,
        position: 1_000_001,
      }),
    );

    // deleteListCascade retries when findOneAndDelete misses an in-flight temp-position doc and succeeds once cleared.
    const clearedDoc = {
      ...tempDoc,
      position: 0,
    };
    vi.spyOn(ListModel, 'findOneAndDelete')
      .mockReturnValueOnce({ lean: () => ({ exec: async () => null }) } as never)
      .mockReturnValueOnce({ lean: () => ({ exec: async () => clearedDoc }) } as never);
    vi.spyOn(ListModel, 'findById').mockReturnValueOnce({
      select: () => ({
        lean: () => ({ exec: async () => ({ position: 1_000_001 }) }),
      }),
    } as never);
    vi.spyOn(ListModel, 'find').mockReturnValueOnce({
      sort: () => ({
        lean: () => ({ exec: async () => [] }),
      }),
    } as never);

    const deletedAfterRetry = await repo.deleteListCascade('507f1f77bcf86cd799439155');
    expect(deletedAfterRetry?.list.id).toBe('507f1f77bcf86cd799439155');
    expect(deletedAfterRetry?.shiftedCount).toBe(0);

    // updateList({ position }) returns null without shifting other lists if the target list disappears during wait.
    vi.spyOn(ListModel, 'findById').mockReturnValueOnce({
      lean: () => ({ exec: async () => clearedDoc }),
    } as never);
    vi.spyOn(ListModel, 'find').mockReturnValueOnce({
      sort: () => ({
        lean: () => ({
          exec: async () => [
            {
              ...clearedDoc,
              _id: new mongoose.Types.ObjectId('507f1f77bcf86cd799439156'),
              position: 0,
            },
          ],
        }),
      }),
    } as never);
    const updateOneSpy = vi.spyOn(ListModel, 'updateOne');
    const findOneAndUpdateSpy = vi.spyOn(ListModel, 'findOneAndUpdate');

    const missingResult = await repo.updateList('507f1f77bcf86cd799439155', { position: 0 });
    expect(missingResult).toBeNull();
    expect(updateOneSpy).not.toHaveBeenCalled();
    expect(findOneAndUpdateSpy).not.toHaveBeenCalled();
  });
});
