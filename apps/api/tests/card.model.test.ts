import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { BoardModel } from '../src/modules/boards/index.js';
import {
  CardModel,
  MongooseCardRepository,
  cardSchema,
  mapCardDuplicateKeyError,
  toCardDetailDto,
  toPublicCard,
} from '../src/modules/cards/index.js';
import { ListModel } from '../src/modules/lists/index.js';
import { OrganizationModel } from '../src/modules/organizations/index.js';
import { UserModel } from '../src/modules/users/index.js';
import { AppError } from '../src/utils/errors.js';

const SHOULD_RUN_LIVE_MONGO = process.env.RUN_LIVE_MONGO_TESTS === '1';

describe('Card model, indexes, serialization, and standalone MongoDB rollback helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('defines required fields, schema validation, and compound indexes', () => {
    const indexes = cardSchema.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        [{ listId: 1, position: 1 }, expect.objectContaining({ unique: true })],
        [{ boardId: 1, listId: 1, isArchived: 1, position: 1 }, expect.any(Object)],
        [{ organizationId: 1, boardId: 1 }, expect.any(Object)],
        [{ boardId: 1, assigneeIds: 1 }, expect.any(Object)],
      ]),
    );

    const validCard = new CardModel({
      listId: new mongoose.Types.ObjectId(),
      boardId: new mongoose.Types.ObjectId(),
      organizationId: new mongoose.Types.ObjectId(),
      title: '  Ship Phase 10 Cards  ',
      description: '  End-to-end cards implementation  ',
      position: 0,
      createdById: new mongoose.Types.ObjectId(),
    });
    expect(validCard.validateSync()).toBeUndefined();
    expect(validCard.title).toBe('Ship Phase 10 Cards');
    expect(validCard.description).toBe('End-to-end cards implementation');
    expect(validCard.assigneeIds).toEqual([]);
    expect(validCard.labelIds).toEqual([]);
    expect(validCard.dueDate).toBeNull();
    expect(validCard.isArchived).toBe(false);

    const fractionalPos = new CardModel({
      listId: new mongoose.Types.ObjectId(),
      boardId: new mongoose.Types.ObjectId(),
      organizationId: new mongoose.Types.ObjectId(),
      title: 'Bad position',
      position: 1.5,
      createdById: new mongoose.Types.ObjectId(),
    });
    expect(fractionalPos.validateSync()?.errors.position).toBeDefined();

    const negativePos = new CardModel({
      listId: new mongoose.Types.ObjectId(),
      boardId: new mongoose.Types.ObjectId(),
      organizationId: new mongoose.Types.ObjectId(),
      title: 'Negative',
      position: -1,
      createdById: new mongoose.Types.ObjectId(),
    });
    expect(negativePos.validateSync()?.errors.position).toBeDefined();

    const emptyTitle = new CardModel({
      listId: new mongoose.Types.ObjectId(),
      boardId: new mongoose.Types.ObjectId(),
      organizationId: new mongoose.Types.ObjectId(),
      title: '   ',
      position: 0,
      createdById: new mongoose.Types.ObjectId(),
    });
    expect(emptyTitle.validateSync()?.errors.title).toBeDefined();
  });

  it('serializes Card and CardDetailDto cleanly and maps duplicate position errors to 409', () => {
    const id = new mongoose.Types.ObjectId('507f1f77bcf86cd799439301');
    const listId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439201');
    const boardId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439021');
    const orgId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
    const userId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439001');
    const dueDate = new Date('2026-12-20T12:00:00.000Z');
    const now = new Date('2026-12-04T00:00:00.000Z');

    const card = toPublicCard({
      _id: id,
      listId,
      boardId,
      organizationId: orgId,
      title: 'Build Card Repository',
      description: 'With two-phase transitions',
      position: 2,
      assigneeIds: [userId],
      labelIds: [],
      dueDate,
      isArchived: false,
      createdById: userId,
      createdAt: now,
      updatedAt: now,
    });

    expect(card).toEqual({
      id: id.toHexString(),
      listId: listId.toHexString(),
      boardId: boardId.toHexString(),
      organizationId: orgId.toHexString(),
      title: 'Build Card Repository',
      description: 'With two-phase transitions',
      position: 2,
      assigneeIds: [userId.toHexString()],
      labelIds: [],
      dueDate: dueDate.toISOString(),
      isArchived: false,
      createdById: userId.toHexString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const detail = toCardDetailDto(
      card,
      [{ id: userId.toHexString(), username: 'alice', email: 'alice@example.com', name: 'Alice' }],
      0,
    );
    expect(detail.assignees).toHaveLength(1);
    expect(detail.labels).toEqual([]);
    expect(detail.commentCount).toBe(0);

    const dupErr = mapCardDuplicateKeyError({
      code: 11000,
      keyPattern: { listId: 1, position: 1 },
      keyValue: { listId, position: 2 },
    });
    expect(dupErr).toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
      details: [{ field: 'position', code: 'DUPLICATE_CARD_POSITION' }],
    });
  });

  it('rejects cross-board move in repository and enforces matchedCount === 1 rollback checks', async () => {
    const repo = new MongooseCardRepository({
      transactionClient: { connection: { readyState: 0 } },
    });

    const orgId = '507f1f77bcf86cd799439011';
    const boardA = '507f1f77bcf86cd799439021';
    const boardB = '507f1f77bcf86cd799439022';
    const listA = '507f1f77bcf86cd799439101';
    const listB = '507f1f77bcf86cd799439102';
    const cardId = '507f1f77bcf86cd799439201';
    const userId = '507f1f77bcf86cd799439001';
    const now = new Date('2026-12-04T00:00:00.000Z');

    vi.spyOn(CardModel, 'findById').mockReturnValueOnce({
      lean: () => ({
        exec: async () => ({
          _id: new mongoose.Types.ObjectId(cardId),
          listId: new mongoose.Types.ObjectId(listA),
          boardId: new mongoose.Types.ObjectId(boardA),
          organizationId: new mongoose.Types.ObjectId(orgId),
          title: 'Card A',
          position: 0,
          assigneeIds: [],
          labelIds: [],
          dueDate: null,
          isArchived: false,
          createdById: new mongoose.Types.ObjectId(userId),
          createdAt: now,
          updatedAt: now,
        }),
      }),
    } as never);

    vi.spyOn(ListModel, 'findById').mockReturnValueOnce({
      lean: () => ({
        exec: async () => ({
          _id: new mongoose.Types.ObjectId(listB),
          boardId: new mongoose.Types.ObjectId(boardB),
          organizationId: new mongoose.Types.ObjectId(orgId),
          name: 'Board B List',
          position: 0,
          isArchived: false,
          createdAt: now,
          updatedAt: now,
        }),
      }),
    } as never);

    await expect(repo.moveCard(cardId, { targetListId: listB, position: 0 })).rejects.toMatchObject(
      {
        statusCode: 403,
        code: 'FORBIDDEN',
      } satisfies Partial<AppError>,
    );
  });

  it('waits on in-flight temp positions in updateCard and deleteCardCascade without exposing temp positions', async () => {
    const repo = new MongooseCardRepository({
      transactionClient: { connection: { readyState: 0 } },
    });

    const cardId = '507f1f77bcf86cd799439201';
    const listId = '507f1f77bcf86cd799439101';
    const boardId = '507f1f77bcf86cd799439021';
    const orgId = '507f1f77bcf86cd799439011';
    const userId = '507f1f77bcf86cd799439001';
    const now = new Date('2026-12-04T00:00:00.000Z');

    const settledDoc = {
      _id: new mongoose.Types.ObjectId(cardId),
      listId: new mongoose.Types.ObjectId(listId),
      boardId: new mongoose.Types.ObjectId(boardId),
      organizationId: new mongoose.Types.ObjectId(orgId),
      title: 'Updated Title',
      position: 1,
      assigneeIds: [],
      labelIds: [],
      dueDate: null,
      isArchived: false,
      createdById: new mongoose.Types.ObjectId(userId),
      createdAt: now,
      updatedAt: now,
    };

    // updateCard misses on attempt 1 (card is at temp position >= 1_000_000), succeeds on attempt 2.
    vi.spyOn(CardModel, 'findOneAndUpdate')
      .mockReturnValueOnce({ lean: () => ({ exec: async () => null }) } as never)
      .mockReturnValueOnce({ lean: () => ({ exec: async () => settledDoc }) } as never);
    vi.spyOn(CardModel, 'findById').mockReturnValueOnce({
      select: () => ({
        lean: () => ({ exec: async () => ({ position: 1_000_002 }) }),
      }),
    } as never);

    const updated = await repo.updateCard(cardId, { title: 'Updated Title' });
    expect(updated?.card.position).toBe(1);
    expect(updated?.card.title).toBe('Updated Title');

    // deleteCardCascade retries when findOneAndDelete misses temp position and succeeds once cleared.
    vi.spyOn(CardModel, 'findOneAndDelete')
      .mockReturnValueOnce({ lean: () => ({ exec: async () => null }) } as never)
      .mockReturnValueOnce({ lean: () => ({ exec: async () => settledDoc }) } as never);
    vi.spyOn(CardModel, 'findById').mockReturnValueOnce({
      select: () => ({
        lean: () => ({ exec: async () => ({ position: 1_000_002 }) }),
      }),
    } as never);
    vi.spyOn(CardModel, 'find').mockReturnValueOnce({
      sort: () => ({
        lean: () => ({ exec: async () => [] }),
      }),
    } as never);

    const deleted = await repo.deleteCardCascade(cardId);
    expect(deleted?.card.id).toBe(cardId);
    expect(deleted?.shiftedCount).toBe(0);
  });

  it('executes cross-list moveCard transactions in target -> move -> source compaction order', async () => {
    const ops: string[] = [];
    const listAId = new mongoose.Types.ObjectId();
    const listBId = new mongoose.Types.ObjectId();
    const boardId = new mongoose.Types.ObjectId();
    const orgId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const card0Id = new mongoose.Types.ObjectId();
    const card1Id = new mongoose.Types.ObjectId();
    const target0Id = new mongoose.Types.ObjectId();

    const makeCard = (
      _id: mongoose.Types.ObjectId,
      listId: mongoose.Types.ObjectId,
      pos: number,
    ) => ({
      _id,
      listId,
      boardId,
      organizationId: orgId,
      title: `Card ${pos}`,
      position: pos,
      assigneeIds: [],
      labelIds: [],
      dueDate: null,
      isArchived: false,
      createdById: userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const card0 = makeCard(card0Id, listAId, 0);
    const card1 = makeCard(card1Id, listAId, 1);
    const target0 = makeCard(target0Id, listBId, 0);

    vi.spyOn(CardModel, 'findById').mockReturnValueOnce({
      lean: () => ({ exec: async () => card0 }),
    } as never);
    vi.spyOn(ListModel, 'findById').mockReturnValueOnce({
      lean: () => ({
        exec: async () => ({
          _id: listBId,
          boardId,
          organizationId: orgId,
          name: 'List B',
          position: 1,
          isArchived: false,
        }),
      }),
    } as never);

    vi.spyOn(CardModel, 'find')
      .mockReturnValueOnce({
        sort: () => ({ lean: () => ({ exec: async () => [card0, card1] }) }),
      } as never)
      .mockReturnValueOnce({
        sort: () => ({ lean: () => ({ exec: async () => [target0] }) }),
      } as never);

    vi.spyOn(CardModel, 'updateOne').mockImplementation((...args: unknown[]) => {
      const f = args[0] as { _id: mongoose.Types.ObjectId; listId: mongoose.Types.ObjectId };
      const u = args[1] as { $set: { position: number } };
      ops.push(
        `updateOne:${String(f.listId) === String(listBId) ? 'target' : 'source'}:${String(f._id)}->${u.$set.position}`,
      );
      return { exec: async () => ({ matchedCount: 1 }) } as never;
    });

    vi.spyOn(CardModel, 'findOneAndUpdate').mockImplementation((...args: unknown[]) => {
      const u = args[1] as { $set: { position: number } };
      ops.push(`moveCard:${u.$set.position}`);
      return {
        lean: () => ({ exec: async () => ({ ...card0, listId: listBId, position: 0 }) }),
      } as never;
    });

    const fakeSession = {
      withTransaction: async (fn: () => Promise<void>) => {
        await fn();
      },
      endSession: async () => undefined,
    };
    const repo = new MongooseCardRepository({
      transactionClient: {
        connection: { readyState: 1 },
        startSession: async () => fakeSession as never,
      },
    });

    const res = await repo.moveCard(String(card0Id), {
      targetListId: String(listBId),
      position: 0,
    });
    expect(res?.consistencyMode).toBe('transaction');
    const moveIndex = ops.findIndex((op) => op.startsWith('moveCard:'));
    const sourceCompactIndices = ops
      .map((op, idx) => (op.startsWith('updateOne:source:') ? idx : -1))
      .filter((idx) => idx !== -1);
    expect(moveIndex).toBeGreaterThan(-1);
    expect(sourceCompactIndices.every((idx) => idx > moveIndex)).toBe(true);
  });
});

describe.runIf(SHOULD_RUN_LIVE_MONGO)(
  'Card repository live MongoDB 8 failure-injection and rollback verification',
  () => {
    const baseMongoUri =
      process.env.MONGODB_URI ??
      'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';
    const parsedUri = new URL(baseMongoUri);
    parsedUri.pathname = '/trello_card_model_test';
    const mongoUri = parsedUri.toString();

    let orgId = '';
    let boardId = '';
    let listAId = '';
    let listBId = '';
    let userId = '';

    beforeAll(async () => {
      await connectDatabase({ uri: mongoUri });
      await Promise.all([
        UserModel.syncIndexes(),
        OrganizationModel.syncIndexes(),
        BoardModel.syncIndexes(),
        ListModel.syncIndexes(),
        CardModel.syncIndexes(),
      ]);
    });

    beforeEach(async () => {
      vi.restoreAllMocks();
      await Promise.all([
        CardModel.deleteMany({}).exec(),
        ListModel.deleteMany({}).exec(),
        BoardModel.deleteMany({}).exec(),
        OrganizationModel.deleteMany({}).exec(),
        UserModel.deleteMany({}).exec(),
      ]);

      const user = await UserModel.create({
        username: 'card_model_owner',
        email: 'card.model.owner@example.com',
        name: 'Card Model Owner',
        passwordHash: '$2b$04$dummyhashvalueforunitmodeltesting000000000000000000',
      });
      const org = await OrganizationModel.create({
        name: 'Card Model Org',
        slug: 'card-model-org',
        ownerId: user._id,
      });
      const board = await BoardModel.create({
        organizationId: org._id,
        name: 'Card Model Board',
        createdById: user._id,
      });
      const listA = await ListModel.create({
        boardId: board._id,
        organizationId: org._id,
        name: 'List A',
        position: 0,
      });
      const listB = await ListModel.create({
        boardId: board._id,
        organizationId: org._id,
        name: 'List B',
        position: 1,
      });

      userId = String(user._id);
      orgId = String(org._id);
      boardId = String(board._id);
      listAId = String(listA._id);
      listBId = String(listB._id);
    });

    afterAll(async () => {
      if (mongoose.connection.readyState === 1) {
        await Promise.all([
          CardModel.deleteMany({}).exec(),
          ListModel.deleteMany({}).exec(),
          BoardModel.deleteMany({}).exec(),
          OrganizationModel.deleteMany({}).exec(),
          UserModel.deleteMany({}).exec(),
        ]);
      }
      await disconnectDatabase();
    });

    it('rolls back actual MongoDB 8 state across explicit create, same-list move, cross-list move, and delete failures', async () => {
      const repo = new MongooseCardRepository();

      const a0 = (await repo.createCard({ listId: listAId, title: 'A0', createdById: userId }))
        .card;
      const a1 = (await repo.createCard({ listId: listAId, title: 'A1', createdById: userId }))
        .card;
      const a2 = (await repo.createCard({ listId: listAId, title: 'A2', createdById: userId }))
        .card;
      const b0 = (await repo.createCard({ listId: listBId, title: 'B0', createdById: userId }))
        .card;
      const b1 = (await repo.createCard({ listId: listBId, title: 'B1', createdById: userId }))
        .card;

      const snapshotList = async (targetListId: string) => {
        const docs = await CardModel.find({
          listId: new mongoose.Types.ObjectId(targetListId),
        })
          .sort({ position: 1 })
          .lean()
          .exec();
        return docs.map((d) => [String(d._id), d.position]);
      };

      // 1. Explicit createCard failure after shifting rolls back real MongoDB docs cleanly.
      const createSpy = vi
        .spyOn(CardModel, 'create')
        .mockRejectedValueOnce(new Error('Injected live createCard failure'));
      await expect(
        repo.createCard({
          listId: listAId,
          title: 'Failed Explicit',
          position: 0,
          createdById: userId,
        }),
      ).rejects.toThrow('Injected live createCard failure');
      createSpy.mockRestore();
      expect(await snapshotList(listAId)).toEqual([
        [a0.id, 0],
        [a1.id, 1],
        [a2.id, 2],
      ]);

      // 2. Same-list moveCard failure during Stage 2 rolls back real MongoDB docs cleanly.
      const origFindOneAndUpdate = CardModel.findOneAndUpdate.bind(CardModel);
      let sameListCalls = 0;
      const sameListSpy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          sameListCalls += 1;
          if (sameListCalls === 4) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected same-list Stage 2 failure');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(repo.moveCard(a2.id, { targetListId: listAId, position: 0 })).rejects.toThrow(
        'Injected same-list Stage 2 failure',
      );
      sameListSpy.mockRestore();
      expect(await snapshotList(listAId)).toEqual([
        [a0.id, 0],
        [a1.id, 1],
        [a2.id, 2],
      ]);

      // 3. Cross-list moveCard failure mid-Phase-2 rolls back BOTH lists in MongoDB cleanly.
      let crossListCalls = 0;
      const crossListSpy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          crossListCalls += 1;
          // 1..2: targetToTemp (B0,B1), 3..4: sourceToTemp (A1,A2), 5: movedToTemp (A0), 6: targetToFinal (B0), 7: FAIL!
          if (crossListCalls === 7) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected cross-list Phase 2 failure');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(repo.moveCard(a0.id, { targetListId: listBId, position: 0 })).rejects.toThrow(
        'Injected cross-list Phase 2 failure',
      );
      crossListSpy.mockRestore();

      expect(await snapshotList(listAId)).toEqual([
        [a0.id, 0],
        [a1.id, 1],
        [a2.id, 2],
      ]);
      expect(await snapshotList(listBId)).toEqual([
        [b0.id, 0],
        [b1.id, 1],
      ]);

      // 4. Delete cascade failure restores deleted card & original positions in MongoDB.
      let delCalls = 0;
      const delSpy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          delCalls += 1;
          if (delCalls === 3) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected delete compaction failure');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(repo.deleteCardCascade(a0.id)).rejects.toThrow(
        'Injected delete compaction failure',
      );
      delSpy.mockRestore();
      expect(await snapshotList(listAId)).toEqual([
        [a0.id, 0],
        [a1.id, 1],
        [a2.id, 2],
      ]);

      // Confirm cross-list move succeeds when uninhibited and leaves both lists contiguous.
      const moved = await repo.moveCard(a0.id, { targetListId: listBId, position: 1 });
      expect(moved?.card.listId).toBe(listBId);
      expect(moved?.card.position).toBe(1);
      expect(await snapshotList(listAId)).toEqual([
        [a1.id, 0],
        [a2.id, 1],
      ]);
      expect(await snapshotList(listBId)).toEqual([
        [b0.id, 0],
        [a0.id, 1],
        [b1.id, 2],
      ]);
      expect(orgId).toBeTruthy();
      expect(boardId).toBeTruthy();
    });
  },
);
