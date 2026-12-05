import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardSummary, Card, List, OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { ActivityModel } from '../src/modules/activity/index.js';
import { RefreshTokenModel } from '../src/modules/auth/index.js';
import { BoardMembershipModel, BoardModel } from '../src/modules/boards/index.js';
import { CardModel, MongooseCardRepository } from '../src/modules/cards/index.js';
import { ListModel } from '../src/modules/lists/index.js';
import { NotificationModel } from '../src/modules/notifications/index.js';
import {
  OrganizationMembershipModel,
  OrganizationModel,
} from '../src/modules/organizations/index.js';
import { UserModel } from '../src/modules/users/index.js';
import { createTestConfig } from './helpers/test-config.js';

const SHOULD_RUN_LIVE_MONGO = process.env.RUN_LIVE_MONGO_TESTS === '1';

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe.runIf(SHOULD_RUN_LIVE_MONGO)(
  'Cards live MongoDB 8 integration, concurrency barriers, rollback, and cascades',
  () => {
    const baseMongoUri =
      process.env.MONGODB_URI ??
      'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';
    const parsedUri = new URL(baseMongoUri);
    parsedUri.pathname = '/trello_cards_test';
    const mongoUri = parsedUri.toString();

    const config = createTestConfig({
      MONGODB_URI: mongoUri,
      BCRYPT_SALT_ROUNDS: '4',
      JWT_ISSUER: 'trello-api',
      JWT_AUDIENCE: 'trello-web',
    });

    const app = createApp({
      config,
      rateLimit: { windowMs: 60_000, limit: 1000 },
      authRateLimit: { windowMs: 60_000, limit: 1000 },
    });

    beforeAll(async () => {
      await connectDatabase({ uri: mongoUri });
      await Promise.all([
        UserModel.syncIndexes(),
        RefreshTokenModel.syncIndexes(),
        OrganizationModel.syncIndexes(),
        OrganizationMembershipModel.syncIndexes(),
        BoardModel.syncIndexes(),
        BoardMembershipModel.syncIndexes(),
        ListModel.syncIndexes(),
        CardModel.syncIndexes(),
      ]);
    });

    beforeEach(async () => {
      vi.restoreAllMocks();
      await Promise.all([
        NotificationModel.deleteMany({}).exec(),
        ActivityModel.deleteMany({}).exec(),
        CardModel.deleteMany({}).exec(),
        ListModel.deleteMany({}).exec(),
        BoardMembershipModel.deleteMany({}).exec(),
        BoardModel.deleteMany({}).exec(),
        OrganizationMembershipModel.deleteMany({}).exec(),
        OrganizationModel.deleteMany({}).exec(),
        RefreshTokenModel.deleteMany({}).exec(),
        UserModel.deleteMany({}).exec(),
      ]);
    });

    afterAll(async () => {
      if (mongoose.connection.readyState === 1) {
        await Promise.all([
          NotificationModel.deleteMany({}).exec(),
          ActivityModel.deleteMany({}).exec(),
          CardModel.deleteMany({}).exec(),
          ListModel.deleteMany({}).exec(),
          BoardMembershipModel.deleteMany({}).exec(),
          BoardModel.deleteMany({}).exec(),
          OrganizationMembershipModel.deleteMany({}).exec(),
          OrganizationModel.deleteMany({}).exec(),
          RefreshTokenModel.deleteMany({}).exec(),
          UserModel.deleteMany({}).exec(),
        ]);
      }
      await disconnectDatabase();
    });

    async function assertListIntegrity(listId: string, expectedCount?: number) {
      const docs = await CardModel.find({ listId: new mongoose.Types.ObjectId(listId) })
        .sort({ position: 1, _id: 1 })
        .lean()
        .exec();

      for (const doc of docs) {
        expect(doc.position).toBeGreaterThanOrEqual(0);
        expect(doc.position).toBeLessThan(1_000_000);
      }
      expect(docs.map((d) => d.position)).toEqual(docs.map((_, idx) => idx));
      if (expectedCount !== undefined) {
        expect(docs).toHaveLength(expectedCount);
      }
      return docs;
    }

    async function setupWorkspace() {
      const regOwner = await request(app).post('/api/v1/auth/register').send({
        username: 'live_card_owner',
        email: 'live.card.owner@example.com',
        name: 'Live Card Owner',
        password: 'StrongPassword123!',
      });
      const owner = regOwner.body.data.user as User;
      const ownerToken = regOwner.body.data.accessToken as string;

      const regMember = await request(app).post('/api/v1/auth/register').send({
        username: 'live_card_member',
        email: 'live.card.member@example.com',
        name: 'Live Card Member',
        password: 'StrongPassword123!',
      });
      const member = regMember.body.data.user as User;
      const memberToken = regMember.body.data.accessToken as string;

      const regOutsider = await request(app).post('/api/v1/auth/register').send({
        username: 'live_card_outsider',
        email: 'live.card.outsider@example.com',
        name: 'Live Card Outsider',
        password: 'StrongPassword123!',
      });
      const outsider = regOutsider.body.data.user as User;
      const outsiderToken = regOutsider.body.data.accessToken as string;

      const org = (
        await request(app)
          .post('/api/v1/organizations')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Live Cards Org', slug: 'live-cards-org' })
      ).body.data as OrganizationSummary;

      await request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: member.id, role: 'member' });

      const board1 = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ organizationId: org.id, name: 'Board 1' })
      ).body.data as BoardSummary;

      const board2 = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ organizationId: org.id, name: 'Board 2' })
      ).body.data as BoardSummary;

      await request(app)
        .post(`/api/v1/boards/${board1.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: member.id, role: 'member' });

      const orgOther = (
        await request(app)
          .post('/api/v1/organizations')
          .set('Authorization', `Bearer ${outsiderToken}`)
          .send({ name: 'Other Org', slug: 'other-org' })
      ).body.data as OrganizationSummary;
      const boardOther = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${outsiderToken}`)
          .send({ organizationId: orgOther.id, name: 'Other Board' })
      ).body.data as BoardSummary;

      const listA = (
        await request(app)
          .post(`/api/v1/boards/${board1.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'List A' })
      ).body.data as List;
      const listB = (
        await request(app)
          .post(`/api/v1/boards/${board1.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'List B' })
      ).body.data as List;
      const listOtherBoard = (
        await request(app)
          .post(`/api/v1/boards/${board2.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'List Board 2' })
      ).body.data as List;
      const listOtherOrg = (
        await request(app)
          .post(`/api/v1/boards/${boardOther.id}/lists`)
          .set('Authorization', `Bearer ${outsiderToken}`)
          .send({ name: 'List Other Org' })
      ).body.data as List;

      return {
        owner,
        ownerToken,
        member,
        memberToken,
        outsider,
        outsiderToken,
        org,
        board1,
        board2,
        orgOther,
        boardOther,
        listA,
        listB,
        listOtherBoard,
        listOtherOrg,
      };
    }

    it('enforces unique { listId, position }, CRUD, cross-list/same-list movement, cross-board/org/assignee rejections, and deletion cascades on live MongoDB 8', async () => {
      const ws = await setupWorkspace();

      // 1. Unique { listId, position } index rejects raw duplicate write directly at MongoDB level.
      const c0 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listA.id}/cards`)
          .set('Authorization', `Bearer ${ws.memberToken}`)
          .send({ title: 'Card 0', assigneeIds: [ws.member.id] })
      ).body.data as Card;
      expect(c0.position).toBe(0);

      await expect(
        CardModel.create({
          listId: new mongoose.Types.ObjectId(ws.listA.id),
          boardId: new mongoose.Types.ObjectId(ws.board1.id),
          organizationId: new mongoose.Types.ObjectId(ws.org.id),
          title: 'Raw Dup',
          position: 0,
          createdById: new mongoose.Types.ObjectId(ws.owner.id),
        }),
      ).rejects.toMatchObject({ code: 11000 });

      // 2. Auto-position and explicit-position creation.
      const c1 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listA.id}/cards`)
          .set('Authorization', `Bearer ${ws.memberToken}`)
          .send({ title: 'Card 1' })
      ).body.data as Card;
      const cInserted = (
        await request(app)
          .post(`/api/v1/lists/${ws.listA.id}/cards`)
          .set('Authorization', `Bearer ${ws.memberToken}`)
          .send({ title: 'Inserted At 1', position: 1 })
      ).body.data as Card;
      expect(cInserted.position).toBe(1);
      await assertListIntegrity(ws.listA.id, 3);

      // 3. Same-list reorder.
      const sameMove = await request(app)
        .patch(`/api/v1/cards/${c1.id}/move`)
        .set('Authorization', `Bearer ${ws.memberToken}`)
        .send({ targetListId: ws.listA.id, position: 0 });
      expect(sameMove.status).toBe(200);
      const afterSame = await assertListIntegrity(ws.listA.id, 3);
      expect(afterSame.map((d) => String(d._id))).toEqual([c1.id, c0.id, cInserted.id]);

      // 4. Cross-list movement: source compaction + target insertion.
      const b0 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listB.id}/cards`)
          .set('Authorization', `Bearer ${ws.memberToken}`)
          .send({ title: 'B0' })
      ).body.data as Card;
      const b1 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listB.id}/cards`)
          .set('Authorization', `Bearer ${ws.memberToken}`)
          .send({ title: 'B1' })
      ).body.data as Card;

      const crossMove = await request(app)
        .patch(`/api/v1/cards/${c0.id}/move`)
        .set('Authorization', `Bearer ${ws.memberToken}`)
        .send({ targetListId: ws.listB.id, position: 1 });
      expect(crossMove.status).toBe(200);
      expect(crossMove.body.data.listId).toBe(ws.listB.id);
      expect(crossMove.body.data.position).toBe(1);

      const afterSourceCompact = await assertListIntegrity(ws.listA.id, 2);
      expect(afterSourceCompact.map((d) => String(d._id))).toEqual([c1.id, cInserted.id]);
      const afterTargetInsert = await assertListIntegrity(ws.listB.id, 3);
      expect(afterTargetInsert.map((d) => String(d._id))).toEqual([b0.id, c0.id, b1.id]);

      // 5. Cross-board, cross-organization, and non-org assignee rejections.
      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${c0.id}/move`)
            .set('Authorization', `Bearer ${ws.ownerToken}`)
            .send({ targetListId: ws.listOtherBoard.id, position: 0 })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${c0.id}/move`)
            .set('Authorization', `Bearer ${ws.ownerToken}`)
            .send({ targetListId: ws.listOtherOrg.id, position: 0 })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/lists/${ws.listA.id}/cards`)
            .set('Authorization', `Bearer ${ws.ownerToken}`)
            .send({ title: 'Bad Assignee', assigneeIds: [ws.outsider.id] })
        ).status,
      ).toBe(403);

      // 6. List, Board, and Organization deletion cascades leave zero orphaned cards in MongoDB.
      expect(
        (
          await request(app)
            .delete(`/api/v1/lists/${ws.listA.id}`)
            .set('Authorization', `Bearer ${ws.ownerToken}`)
        ).status,
      ).toBe(200);
      expect(
        await CardModel.countDocuments({
          listId: new mongoose.Types.ObjectId(ws.listA.id),
        }).exec(),
      ).toBe(0);

      expect(
        (
          await request(app)
            .delete(`/api/v1/boards/${ws.board1.id}`)
            .set('Authorization', `Bearer ${ws.ownerToken}`)
        ).status,
      ).toBe(200);
      expect(
        await CardModel.countDocuments({
          boardId: new mongoose.Types.ObjectId(ws.board1.id),
        }).exec(),
      ).toBe(0);

      // Seed a card in board2 before deleting org
      const b2Card = (
        await request(app)
          .post(`/api/v1/lists/${ws.listOtherBoard.id}/cards`)
          .set('Authorization', `Bearer ${ws.ownerToken}`)
          .send({ title: 'Board 2 Card' })
      ).body.data as Card;
      expect(b2Card.boardId).toBe(ws.board2.id);

      expect(
        (
          await request(app)
            .delete(`/api/v1/organizations/${ws.org.id}`)
            .set('Authorization', `Bearer ${ws.ownerToken}`)
        ).status,
      ).toBe(200);
      expect(
        await CardModel.countDocuments({
          organizationId: new mongoose.Types.ObjectId(ws.org.id),
        }).exec(),
      ).toBe(0);
    });

    it('verifies Stage 1 failure, Stage 2 failure, and failed compensation internal error against real MongoDB 8 state', async () => {
      const ws = await setupWorkspace();
      const repo = new MongooseCardRepository();

      const a0 = (
        await repo.createCard({ listId: ws.listA.id, title: 'A0', createdById: ws.owner.id })
      ).card;
      const a1 = (
        await repo.createCard({ listId: ws.listA.id, title: 'A1', createdById: ws.owner.id })
      ).card;
      const a2 = (
        await repo.createCard({ listId: ws.listA.id, title: 'A2', createdById: ws.owner.id })
      ).card;
      const b0 = (
        await repo.createCard({ listId: ws.listB.id, title: 'B0', createdById: ws.owner.id })
      ).card;
      const b1 = (
        await repo.createCard({ listId: ws.listB.id, title: 'B1', createdById: ws.owner.id })
      ).card;

      const origFindOneAndUpdate = CardModel.findOneAndUpdate.bind(CardModel);

      // 1. Injected Stage 1 failure during same-list move rolls back real MongoDB state.
      let stage1Call = 0;
      const stage1Spy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          stage1Call += 1;
          if (stage1Call === 2) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected Stage 1 failure');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(
        repo.moveCard(a2.id, { targetListId: ws.listA.id, position: 0 }),
      ).rejects.toThrow('Injected Stage 1 failure');
      stage1Spy.mockRestore();
      const afterStage1 = await assertListIntegrity(ws.listA.id, 3);
      expect(afterStage1.map((d) => String(d._id))).toEqual([a0.id, a1.id, a2.id]);

      // 2. Injected Stage 2 failure during cross-list move rolls back BOTH lists cleanly.
      let stage2Call = 0;
      const stage2Spy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          stage2Call += 1;
          if (stage2Call === 7) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected Stage 2 failure');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(
        repo.moveCard(a0.id, { targetListId: ws.listB.id, position: 0 }),
      ).rejects.toThrow('Injected Stage 2 failure');
      stage2Spy.mockRestore();

      expect((await assertListIntegrity(ws.listA.id, 3)).map((d) => String(d._id))).toEqual([
        a0.id,
        a1.id,
        a2.id,
      ]);
      expect((await assertListIntegrity(ws.listB.id, 2)).map((d) => String(d._id))).toEqual([
        b0.id,
        b1.id,
      ]);

      // 3. Failed compensation surfaces 500 INTERNAL_ERROR instead of silently succeeding.
      let compStage2Call = 0;
      let compFailureArmed = false;
      const compStageSpy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          compStage2Call += 1;
          if (compStage2Call === 4) {
            compFailureArmed = true;
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected Stage 2 failure before compensation');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });
      const origUpdateOne = CardModel.updateOne.bind(CardModel);
      const compUpdateSpy = vi
        .spyOn(CardModel, 'updateOne')
        .mockImplementation((...args: unknown[]) => {
          if (compFailureArmed) {
            return {
              exec: vi.fn().mockRejectedValue(new Error('Injected rollback write failure')),
            } as never;
          }
          return (origUpdateOne as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(
        repo.moveCard(a2.id, { targetListId: ws.listA.id, position: 0 }),
      ).rejects.toMatchObject({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Failed to complete card move cleanly',
      });
      compStageSpy.mockRestore();
      compUpdateSpy.mockRestore();
    });

    it('Barrier 1: handles concurrent auto-position card creation in one list on live MongoDB 8', async () => {
      const ws = await setupWorkspace();
      await request(app)
        .post(`/api/v1/lists/${ws.listA.id}/cards`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ title: 'A0' });
      await request(app)
        .post(`/api/v1/lists/${ws.listA.id}/cards`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ title: 'A1' });

      const origCreate = CardModel.create.bind(CardModel);
      const createEntered1 = createDeferred();
      const createEntered2 = createDeferred();
      const releaseCreates = createDeferred();
      let createCallCount = 0;

      const createBarrierSpy = vi.spyOn(CardModel, 'create').mockImplementation((async (
        ...args: unknown[]
      ) => {
        createCallCount += 1;
        if (createCallCount === 1) {
          createEntered1.resolve();
          await releaseCreates.promise;
        } else if (createCallCount === 2) {
          createEntered2.resolve();
          await releaseCreates.promise;
        }
        return (origCreate as (...a: unknown[]) => Promise<unknown>)(...args);
      }) as never);

      const pCreate1 = request(app)
        .post(`/api/v1/lists/${ws.listA.id}/cards`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ title: 'Race C1' })
        .then((res) => res);
      const pCreate2 = request(app)
        .post(`/api/v1/lists/${ws.listA.id}/cards`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ title: 'Race C2' })
        .then((res) => res);

      await Promise.all([createEntered1.promise, createEntered2.promise]);
      releaseCreates.resolve();

      const [resC1, resC2] = await Promise.all([pCreate1, pCreate2]);
      createBarrierSpy.mockRestore();

      expect(resC1.status).toBe(201);
      expect(resC2.status).toBe(201);
      expect([resC1.body.data.position, resC2.body.data.position].sort()).toEqual([2, 3]);
      await assertListIntegrity(ws.listA.id, 4);
    });

    it('Barrier 2: handles concurrent cross-list moves cleanly on live MongoDB 8', async () => {
      const ws = await setupWorkspace();
      const a0 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listA.id}/cards`)
          .set('Authorization', `Bearer ${ws.ownerToken}`)
          .send({ title: 'A0' })
      ).body.data as Card;
      await request(app)
        .post(`/api/v1/lists/${ws.listA.id}/cards`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ title: 'A1' });
      const b0 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listB.id}/cards`)
          .set('Authorization', `Bearer ${ws.ownerToken}`)
          .send({ title: 'B0' })
      ).body.data as Card;

      const origFindOneAndUpdate = CardModel.findOneAndUpdate.bind(CardModel);
      const moveAEnteredTemp = createDeferred();
      const releaseMoveA = createDeferred();
      let moveUpdateCount = 0;
      let moveASawPause = false;

      const moveBarrierSpy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          const queryOptions = args[2] as { session?: unknown } | undefined;
          if (!queryOptions?.session) {
            moveUpdateCount += 1;
            if (!moveASawPause && moveUpdateCount === 2) {
              moveASawPause = true;
              return {
                lean: () => ({
                  exec: async () => {
                    const res = await (
                      origFindOneAndUpdate as (...a: unknown[]) => {
                        lean: () => { exec: () => Promise<unknown> };
                      }
                    )(...args)
                      .lean()
                      .exec();
                    moveAEnteredTemp.resolve();
                    await releaseMoveA.promise;
                    return res;
                  },
                }),
              } as never;
            }
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      const pMoveA = request(app)
        .patch(`/api/v1/cards/${a0.id}/move`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ targetListId: ws.listB.id, position: 0 })
        .then((res) => res);

      await moveAEnteredTemp.promise;

      const pMoveB = request(app)
        .patch(`/api/v1/cards/${b0.id}/move`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ targetListId: ws.listA.id, position: 0 })
        .then((res) => res);

      await new Promise((resolve) => setTimeout(resolve, 25));
      releaseMoveA.resolve();

      const [resMoveA, resMoveB] = await Promise.all([pMoveA, pMoveB]);
      moveBarrierSpy.mockRestore();

      expect(resMoveA.status).toBe(200);
      expect(resMoveB.status).toBe(200);
      const listAAfterMoves = await assertListIntegrity(ws.listA.id, 2);
      const listBAfterMoves = await assertListIntegrity(ws.listB.id, 1);
      expect(listAAfterMoves.some((d) => String(d._id) === b0.id)).toBe(true);
      expect(listBAfterMoves.some((d) => String(d._id) === a0.id)).toBe(true);
    });

    it('Barrier 3: handles concurrent move and delete on the same card cleanly on live MongoDB 8', async () => {
      const ws = await setupWorkspace();
      const a0 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listA.id}/cards`)
          .set('Authorization', `Bearer ${ws.ownerToken}`)
          .send({ title: 'A0' })
      ).body.data as Card;
      await request(app)
        .post(`/api/v1/lists/${ws.listA.id}/cards`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ title: 'A1' });

      const origFindOneAndUpdate = CardModel.findOneAndUpdate.bind(CardModel);
      const moveDeleteEntered = createDeferred();
      const releaseMoveForDelete = createDeferred();
      let armedMoveDelete = false;

      const moveDeleteSpy = vi
        .spyOn(CardModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          const update = args[1] as { $set?: { listId?: unknown; position?: number } } | undefined;
          const queryOptions = args[2] as { session?: unknown } | undefined;
          if (
            !queryOptions?.session &&
            !armedMoveDelete &&
            update?.$set?.listId &&
            typeof update.$set.position === 'number' &&
            update.$set.position >= 1_000_000
          ) {
            armedMoveDelete = true;
            return {
              lean: () => ({
                exec: async () => {
                  const res = await (
                    origFindOneAndUpdate as (...a: unknown[]) => {
                      lean: () => { exec: () => Promise<unknown> };
                    }
                  )(...args)
                    .lean()
                    .exec();
                  moveDeleteEntered.resolve();
                  await releaseMoveForDelete.promise;
                  return res;
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      const pMoveTarget = request(app)
        .patch(`/api/v1/cards/${a0.id}/move`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ targetListId: ws.listB.id, position: 0 })
        .then((res) => res);

      await moveDeleteEntered.promise;

      const pDeleteTarget = request(app)
        .delete(`/api/v1/cards/${a0.id}`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .then((res) => res);

      await new Promise((resolve) => setTimeout(resolve, 25));
      releaseMoveForDelete.resolve();

      const [resMoveTarget, resDeleteTarget] = await Promise.all([pMoveTarget, pDeleteTarget]);
      moveDeleteSpy.mockRestore();

      expect(resMoveTarget.status).toBe(200);
      expect(resDeleteTarget.status).toBe(200);
      expect(await CardModel.findById(a0.id).exec()).toBeNull();
      await assertListIntegrity(ws.listA.id, 1);
      await assertListIntegrity(ws.listB.id, 0);
    });

    it('Barrier 4: handles concurrent delete operations on the same list cleanly on live MongoDB 8', async () => {
      const ws = await setupWorkspace();
      const a0 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listA.id}/cards`)
          .set('Authorization', `Bearer ${ws.ownerToken}`)
          .send({ title: 'A0' })
      ).body.data as Card;
      const a1 = (
        await request(app)
          .post(`/api/v1/lists/${ws.listA.id}/cards`)
          .set('Authorization', `Bearer ${ws.ownerToken}`)
          .send({ title: 'A1' })
      ).body.data as Card;
      await request(app)
        .post(`/api/v1/lists/${ws.listA.id}/cards`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ title: 'A2' });

      const origFindOneAndDelete = CardModel.findOneAndDelete.bind(CardModel);
      const del1Deleted = createDeferred();
      const releaseDel1 = createDeferred();
      let armedDoubleDel = false;

      const doubleDelSpy = vi
        .spyOn(CardModel, 'findOneAndDelete')
        .mockImplementation((...args: unknown[]) => {
          const queryOptions = args[1] as { session?: unknown } | undefined;
          if (!armedDoubleDel && !queryOptions?.session) {
            armedDoubleDel = true;
            return {
              lean: () => ({
                exec: async () => {
                  const deleted = await (
                    origFindOneAndDelete as (...a: unknown[]) => {
                      lean: () => { exec: () => Promise<unknown> };
                    }
                  )(...args)
                    .lean()
                    .exec();
                  del1Deleted.resolve();
                  await releaseDel1.promise;
                  return deleted;
                },
              }),
            } as never;
          }
          return (origFindOneAndDelete as (...a: unknown[]) => unknown)(...args) as never;
        });

      const pDel1 = request(app)
        .delete(`/api/v1/cards/${a0.id}`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .then((res) => res);
      await del1Deleted.promise;

      const pDel2 = request(app)
        .delete(`/api/v1/cards/${a1.id}`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .then((res) => res);

      await new Promise((resolve) => setTimeout(resolve, 25));
      releaseDel1.resolve();

      const [resDel1, resDel2] = await Promise.all([pDel1, pDel2]);
      doubleDelSpy.mockRestore();

      expect([200, 409]).toContain(resDel1.status);
      expect([200, 409]).toContain(resDel2.status);
      expect(resDel1.status === 200 || resDel2.status === 200).toBe(true);
      await assertListIntegrity(ws.listA.id);
    });
  },
);
