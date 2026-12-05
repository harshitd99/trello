import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardSummary, List, OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { ActivityModel } from '../src/modules/activity/index.js';
import { RefreshTokenModel } from '../src/modules/auth/index.js';
import { BoardMembershipModel, BoardModel } from '../src/modules/boards/index.js';
import { ListModel, MongooseListRepository } from '../src/modules/lists/index.js';
import { NotificationModel } from '../src/modules/notifications/index.js';
import {
  OrganizationMembershipModel,
  OrganizationModel,
} from '../src/modules/organizations/index.js';
import { UserModel } from '../src/modules/users/index.js';
import { createTestConfig } from './helpers/test-config.js';

const SHOULD_RUN_LIVE_MONGO = process.env.RUN_LIVE_MONGO_TESTS === '1';

describe.runIf(SHOULD_RUN_LIVE_MONGO)(
  'Lists live MongoDB 8 integration and standalone rollback',
  () => {
    const baseMongoUri =
      process.env.MONGODB_URI ??
      'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';
    const parsedUri = new URL(baseMongoUri);
    parsedUri.pathname = '/trello_lists_test';
    const mongoUri = parsedUri.toString();

    const config = createTestConfig({
      MONGODB_URI: mongoUri,
      BCRYPT_SALT_ROUNDS: '4',
      JWT_ISSUER: 'trello-api',
      JWT_AUDIENCE: 'trello-web',
    });

    const app = createApp({
      config,
      authRateLimit: { windowMs: 60_000, limit: 200 },
    });

    beforeAll(async () => {
      await connectDatabase({ uri: mongoUri });
      await Promise.all([
        UserModel.syncIndexes(),
        OrganizationModel.syncIndexes(),
        OrganizationMembershipModel.syncIndexes(),
        BoardModel.syncIndexes(),
        BoardMembershipModel.syncIndexes(),
        ListModel.syncIndexes(),
      ]);
    });

    beforeEach(async () => {
      vi.restoreAllMocks();
      await Promise.all([
        NotificationModel.deleteMany({}).exec(),
        ActivityModel.deleteMany({}).exec(),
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
      vi.restoreAllMocks();
      if (mongoose.connection.readyState === 1) {
        await Promise.all([
          NotificationModel.deleteMany({}).exec(),
          ActivityModel.deleteMany({}).exec(),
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

    it('persists lists, handles concurrent creation and reorder, enforces isolation/revocation, and rolls back cleanly on standalone MongoDB failures', async () => {
      const regOwner = await request(app).post('/api/v1/auth/register').send({
        username: 'live_l_owner',
        email: 'live.l.owner@example.com',
        name: 'Live List Owner',
        password: 'StrongPassword123!',
      });
      const regMember = await request(app).post('/api/v1/auth/register').send({
        username: 'live_l_member',
        email: 'live.l.member@example.com',
        name: 'Live List Member',
        password: 'StrongPassword123!',
      });
      const regViewer = await request(app).post('/api/v1/auth/register').send({
        username: 'live_l_viewer',
        email: 'live.l.viewer@example.com',
        name: 'Live List Viewer',
        password: 'StrongPassword123!',
      });

      const owner = regOwner.body.data.user as User;
      const ownerToken = regOwner.body.data.accessToken as string;
      const member = regMember.body.data.user as User;
      const memberToken = regMember.body.data.accessToken as string;
      const viewer = regViewer.body.data.user as User;
      const viewerToken = regViewer.body.data.accessToken as string;

      const org = (
        await request(app)
          .post('/api/v1/organizations')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Live Lists Org', slug: 'live-lists-org' })
      ).body.data as OrganizationSummary;

      const orgMemberRes = await request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: member.id, role: 'member' });
      const orgMemberId = orgMemberRes.body.data.id as string;

      await request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: viewer.id, role: 'viewer' });

      const board = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ organizationId: org.id, name: 'Live Kanban' })
      ).body.data as BoardSummary;

      await request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: member.id, role: 'member' });
      await request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: viewer.id, role: 'viewer' });

      // Concurrent list creation against live MongoDB unique { boardId: 1, position: 1 } index.
      const concurrentCreates = await Promise.all([
        request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Backlog' }),
        request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${memberToken}`)
          .send({ name: 'In Progress' }),
        request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Done' }),
      ]);

      expect(concurrentCreates.every((r) => r.status === 201)).toBe(true);
      const dbListsAfterCreate = await ListModel.find({
        boardId: new mongoose.Types.ObjectId(board.id),
      })
        .sort({ position: 1 })
        .lean()
        .exec();
      expect(dbListsAfterCreate.map((l) => l.position)).toEqual([0, 1, 2]);

      const orderedIds = dbListsAfterCreate.map((l) => String(l._id));

      // Org viewer and board viewer can read lists but are denied all mutations against live MongoDB.
      for (const readOnlyToken of [viewerToken]) {
        expect(
          (
            await request(app)
              .get(`/api/v1/boards/${board.id}/lists`)
              .set('Authorization', `Bearer ${readOnlyToken}`)
          ).status,
        ).toBe(200);
        expect(
          (
            await request(app)
              .post(`/api/v1/boards/${board.id}/lists`)
              .set('Authorization', `Bearer ${readOnlyToken}`)
              .send({ name: 'Blocked' })
          ).status,
        ).toBe(403);
        expect(
          (
            await request(app)
              .patch(`/api/v1/lists/${orderedIds[0]!}`)
              .set('Authorization', `Bearer ${readOnlyToken}`)
              .send({ name: 'Blocked Rename' })
          ).status,
        ).toBe(403);
        expect(
          (
            await request(app)
              .patch(`/api/v1/boards/${board.id}/lists/reorder`)
              .set('Authorization', `Bearer ${readOnlyToken}`)
              .send({ listIds: [...orderedIds].reverse() })
          ).status,
        ).toBe(403);
        expect(
          (
            await request(app)
              .delete(`/api/v1/lists/${orderedIds[0]!}`)
              .set('Authorization', `Bearer ${readOnlyToken}`)
          ).status,
        ).toBe(403);
      }

      // Board viewer (org member + board viewer) can read but is denied all mutations on live MongoDB.
      const regBoardViewer = await request(app).post('/api/v1/auth/register').send({
        username: 'live_l_bviewer',
        email: 'live.l.bviewer@example.com',
        name: 'Live List Board Viewer',
        password: 'StrongPassword123!',
      });
      const boardViewerUser = regBoardViewer.body.data.user as User;
      const boardViewerToken = regBoardViewer.body.data.accessToken as string;
      await request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: boardViewerUser.id, role: 'member' });
      await request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: boardViewerUser.id, role: 'viewer' });

      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${boardViewerToken}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${boardViewerToken}`)
            .send({ name: 'Board Viewer Blocked' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/lists/${orderedIds[0]!}`)
            .set('Authorization', `Bearer ${boardViewerToken}`)
            .send({ name: 'Board Viewer Blocked' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/boards/${board.id}/lists/reorder`)
            .set('Authorization', `Bearer ${boardViewerToken}`)
            .send({ listIds: [...orderedIds].reverse() })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/v1/lists/${orderedIds[0]!}`)
            .set('Authorization', `Bearer ${boardViewerToken}`)
        ).status,
      ).toBe(403);

      // Reorder via API against live MongoDB.
      const reversed = [...orderedIds].reverse();
      const reorderRes = await request(app)
        .patch(`/api/v1/boards/${board.id}/lists/reorder`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ listIds: reversed });
      expect(reorderRes.status).toBe(200);
      expect((reorderRes.body.data as List[]).map((l) => l.id)).toEqual(reversed);

      // Real standalone MongoDB rollback test on reorderLists (injecting failure on Stage 2 write).
      const standaloneRepo = new MongooseListRepository();
      const originalFindOneAndUpdate = ListModel.findOneAndUpdate.bind(ListModel);
      let stageCall = 0;
      const spy = vi
        .spyOn(ListModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          stageCall += 1;
          if (stageCall === 4) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected Stage 2 failure against live MongoDB');
                },
              }),
            } as never;
          }
          return (originalFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(standaloneRepo.reorderLists(board.id, orderedIds)).rejects.toThrow(
        'Injected Stage 2 failure against live MongoDB',
      );
      spy.mockRestore();

      // Verify real MongoDB state was restored back to `reversed`!
      const dbAfterReorderRollback = await ListModel.find({
        boardId: new mongoose.Types.ObjectId(board.id),
      })
        .sort({ position: 1 })
        .lean()
        .exec();
      expect(dbAfterReorderRollback.map((l) => String(l._id))).toEqual(reversed);
      expect(dbAfterReorderRollback.map((l) => l.position)).toEqual([0, 1, 2]);

      // Real standalone MongoDB rollback test on deleteListCascade (injecting failure during compaction).
      let deleteShiftCall = 0;
      const spyDel = vi
        .spyOn(ListModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          deleteShiftCall += 1;
          if (deleteShiftCall === 2) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected compaction failure against live MongoDB');
                },
              }),
            } as never;
          }
          return (originalFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(standaloneRepo.deleteListCascade(reversed[0]!)).rejects.toThrow(
        'Injected compaction failure against live MongoDB',
      );
      spyDel.mockRestore();

      // Verify deleted list and all positions are intact in real MongoDB!
      const dbAfterDeleteRollback = await ListModel.find({
        boardId: new mongoose.Types.ObjectId(board.id),
      })
        .sort({ position: 1 })
        .lean()
        .exec();
      expect(dbAfterDeleteRollback.map((l) => String(l._id))).toEqual(reversed);
      expect(dbAfterDeleteRollback.map((l) => l.position)).toEqual([0, 1, 2]);

      // Stale BoardMembershipModel row after direct org membership deletion still denies access on live MongoDB.
      await OrganizationMembershipModel.deleteOne({
        organizationId: new mongoose.Types.ObjectId(org.id),
        userId: new mongoose.Types.ObjectId(boardViewerUser.id),
      }).exec();
      const staleBoardMembership = await BoardMembershipModel.findOne({
        boardId: new mongoose.Types.ObjectId(board.id),
        userId: new mongoose.Types.ObjectId(boardViewerUser.id),
      })
        .lean()
        .exec();
      expect(staleBoardMembership).not.toBeNull();
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${boardViewerToken}`)
        ).status,
      ).toBe(403);

      // Remove member from organization -> immediately revokes list access.
      await request(app)
        .delete(`/api/v1/organizations/${org.id}/members/${orgMemberId}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${memberToken}`)
        ).status,
      ).toBe(403);

      // Delete board cleans up all its lists in MongoDB.
      await request(app)
        .delete(`/api/v1/boards/${board.id}`)
        .set('Authorization', `Bearer ${ownerToken}`);
      expect(
        await ListModel.countDocuments({ boardId: new mongoose.Types.ObjectId(board.id) }).exec(),
      ).toBe(0);
      expect(owner.id).toBeTruthy();
    });

    it('rolls back explicit-position createList, reorderLists Stage 1, updateList({ position }), and surfaces compensation failures against live standalone MongoDB 8', async () => {
      const regOwner = await request(app).post('/api/v1/auth/register').send({
        username: 'live_rb_owner',
        email: 'live.rb.owner@example.com',
        name: 'Live Rollback Owner',
        password: 'StrongPassword123!',
      });
      const ownerToken = regOwner.body.data.accessToken as string;

      const org = (
        await request(app)
          .post('/api/v1/organizations')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Live Rollback Org', slug: 'live-rollback-org' })
      ).body.data as OrganizationSummary;

      const board = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ organizationId: org.id, name: 'Live Rollback Board' })
      ).body.data as BoardSummary;

      const lA = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'A' })
      ).body.data as List;
      const lB = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'B' })
      ).body.data as List;
      const lC = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'C' })
      ).body.data as List;

      const standaloneRepo = new MongooseListRepository();
      const boardObjectId = new mongoose.Types.ObjectId(board.id);

      const snapshotOrder = async () => {
        const docs = await ListModel.find({ boardId: boardObjectId })
          .sort({ position: 1 })
          .lean()
          .exec();
        return docs.map((d) => [String(d._id), d.position]);
      };

      // 1. Explicit-position createList failure after shifting rolls back on live MongoDB.
      const createSpy = vi
        .spyOn(ListModel, 'create')
        .mockRejectedValueOnce(new Error('Injected live create failure'));
      await expect(
        standaloneRepo.createList({
          boardId: board.id,
          organizationId: org.id,
          name: 'Should Rollback',
          position: 0,
        }),
      ).rejects.toThrow('Injected live create failure');
      createSpy.mockRestore();
      expect(await snapshotOrder()).toEqual([
        [lA.id, 0],
        [lB.id, 1],
        [lC.id, 2],
      ]);

      // 2. reorderLists Stage 1 failure rolls back shifted tempPosition docs on live MongoDB.
      const origFindOneAndUpdate = ListModel.findOneAndUpdate.bind(ListModel);
      let stage1Calls = 0;
      const stage1Spy = vi
        .spyOn(ListModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          stage1Calls += 1;
          if (stage1Calls === 2) {
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected Stage 1 failure against live MongoDB');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(standaloneRepo.reorderLists(board.id, [lC.id, lA.id, lB.id])).rejects.toThrow(
        'Injected Stage 1 failure against live MongoDB',
      );
      stage1Spy.mockRestore();
      expect(await snapshotOrder()).toEqual([
        [lA.id, 0],
        [lB.id, 1],
        [lC.id, 2],
      ]);

      // 3. PATCH /lists/:id with ONLY { position: 0 } succeeds against live MongoDB 8 (no $set: {} error).
      const moveRes = await request(app)
        .patch(`/api/v1/lists/${lC.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ position: 0 });
      expect(moveRes.status).toBe(200);
      expect(moveRes.body.data.position).toBe(0);
      expect(await snapshotOrder()).toEqual([
        [lC.id, 0],
        [lA.id, 1],
        [lB.id, 2],
      ]);

      // 4. updateList({ position }) failure after transitions rolls back on live MongoDB.
      const origFindOne = ListModel.findOne.bind(ListModel);
      const findOneSpy = vi.spyOn(ListModel, 'findOne').mockImplementation((...args: unknown[]) => {
        const filter = args[0] as Record<string, unknown> | undefined;
        if (filter && '_id' in filter) {
          return {
            lean: () => ({
              exec: async () => {
                throw new Error('Injected post-reorder lookup failure');
              },
            }),
          } as never;
        }
        return (origFindOne as (...a: unknown[]) => unknown)(...args) as never;
      });

      await expect(standaloneRepo.updateList(lB.id, { position: 0 })).rejects.toThrow(
        'Injected post-reorder lookup failure',
      );
      findOneSpy.mockRestore();
      expect(await snapshotOrder()).toEqual([
        [lC.id, 0],
        [lA.id, 1],
        [lB.id, 2],
      ]);

      // 5. Compensation write failure during rollback surfaces 500 INTERNAL_ERROR on live MongoDB.
      let stage2Calls = 0;
      let stage2Injected = false;
      const stage2Spy = vi
        .spyOn(ListModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          stage2Calls += 1;
          if (stage2Calls === 4) {
            stage2Injected = true;
            return {
              lean: () => ({
                exec: async () => {
                  throw new Error('Injected Stage 2 failure before compensation failure');
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });
      const origUpdateOne = ListModel.updateOne.bind(ListModel);
      const compUpdateSpy = vi
        .spyOn(ListModel, 'updateOne')
        .mockImplementation((...args: unknown[]) => {
          if (stage2Injected) {
            return {
              exec: vi.fn().mockRejectedValue(new Error('Injected rollback updateOne failure')),
            } as never;
          }
          return (origUpdateOne as (...a: unknown[]) => unknown)(...args) as never;
        });

      await expect(
        standaloneRepo.reorderLists(board.id, [lB.id, lC.id, lA.id]),
      ).rejects.toMatchObject({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Failed to complete list reorder cleanly',
      });
      stage2Spy.mockRestore();
      compUpdateSpy.mockRestore();
    });

    it('handles live MongoDB 8 concurrency: simultaneous reorder, explicit-position creates, create during Stage 1 tempPosition, updateList({ position }), and delete races', async () => {
      const regOwner = await request(app).post('/api/v1/auth/register').send({
        username: 'live_cc_owner',
        email: 'live.cc.owner@example.com',
        name: 'Live Concurrency Owner',
        password: 'StrongPassword123!',
      });
      const ownerToken = regOwner.body.data.accessToken as string;

      const org = (
        await request(app)
          .post('/api/v1/organizations')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Live Concurrency Org', slug: 'live-concurrency-org' })
      ).body.data as OrganizationSummary;

      const board = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ organizationId: org.id, name: 'Live Concurrency Board' })
      ).body.data as BoardSummary;

      const boardObjectId = new mongoose.Types.ObjectId(board.id);
      const l0 = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'L0' })
      ).body.data as List;
      const l1 = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'L1' })
      ).body.data as List;
      const l2 = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'L2' })
      ).body.data as List;

      const assertContiguousPositions = async () => {
        const docs = await ListModel.find({ boardId: boardObjectId })
          .sort({ position: 1 })
          .lean()
          .exec();
        expect(docs.map((d) => d.position)).toEqual(docs.map((_, i) => i));
        return docs;
      };

      // 1. Simultaneous reorderLists vs reorderLists against live MongoDB 8.
      const [r1, r2] = await Promise.all([
        request(app)
          .patch(`/api/v1/boards/${board.id}/lists/reorder`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ listIds: [l2.id, l1.id, l0.id] }),
        request(app)
          .patch(`/api/v1/boards/${board.id}/lists/reorder`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ listIds: [l1.id, l2.id, l0.id] }),
      ]);
      expect([200, 409]).toContain(r1.status);
      expect([200, 409]).toContain(r2.status);
      expect(r1.status === 200 || r2.status === 200).toBe(true);
      const afterConcurrentReorders = await assertContiguousPositions();

      // 2. Concurrent auto-position createList while reorderLists is paused in Stage 1 (tempPosition >= 1_000_000).
      const origFindOneAndUpdate = ListModel.findOneAndUpdate.bind(ListModel);
      let stage1Entered!: () => void;
      const stage1EnteredPromise = new Promise<void>((resolve) => {
        stage1Entered = resolve;
      });
      let releaseStage2!: () => void;
      const releaseStage2Promise = new Promise<void>((resolve) => {
        releaseStage2 = resolve;
      });
      let reorderWriteCount = 0;
      const stage1PauseSpy = vi
        .spyOn(ListModel, 'findOneAndUpdate')
        .mockImplementation((...args: unknown[]) => {
          reorderWriteCount += 1;
          if (reorderWriteCount === 4) {
            return {
              lean: () => ({
                exec: async () => {
                  stage1Entered();
                  await releaseStage2Promise;
                  return (
                    origFindOneAndUpdate as (...a: unknown[]) => {
                      lean: () => { exec: () => Promise<unknown> };
                    }
                  )(...args)
                    .lean()
                    .exec();
                },
              }),
            } as never;
          }
          return (origFindOneAndUpdate as (...a: unknown[]) => unknown)(...args) as never;
        });

      const currentOrder = afterConcurrentReorders.map((d) => String(d._id));
      const reversedOrder = [...currentOrder].reverse();
      const inFlightReorderPromise = request(app)
        .patch(`/api/v1/boards/${board.id}/lists/reorder`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ listIds: reversedOrder })
        .then((res) => res);

      await stage1EnteredPromise;

      const concurrentCreatePromise = request(app)
        .post(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'During Stage 1' })
        .then((res) => res);

      await new Promise((resolve) => setTimeout(resolve, 25));
      releaseStage2();

      const [inFlightReorderRes, concurrentCreateRes] = await Promise.all([
        inFlightReorderPromise,
        concurrentCreatePromise,
      ]);
      stage1PauseSpy.mockRestore();

      expect(inFlightReorderRes.status).toBe(200);
      expect(concurrentCreateRes.status).toBe(201);
      expect(concurrentCreateRes.body.data.position).toBe(3);
      const afterStage1Race = await assertContiguousPositions();
      expect(afterStage1Race).toHaveLength(4);

      // 3. Simultaneous explicit-position createList races on live MongoDB 8.
      const [exp1, exp2] = await Promise.all([
        request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Explicit A', position: 0 }),
        request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ name: 'Explicit B', position: 0 }),
      ]);
      expect([201, 409]).toContain(exp1.status);
      expect([201, 409]).toContain(exp2.status);
      const afterExplicitRaces = await assertContiguousPositions();

      // 4. Simultaneous updateList({ position }) vs reorderLists on live MongoDB 8.
      const idsBeforeUpdateRace = afterExplicitRaces.map((d) => String(d._id));
      const [updPosRes, reordRaceRes] = await Promise.all([
        request(app)
          .patch(`/api/v1/lists/${idsBeforeUpdateRace[idsBeforeUpdateRace.length - 1]!}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ position: 0 }),
        request(app)
          .patch(`/api/v1/boards/${board.id}/lists/reorder`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ listIds: [...idsBeforeUpdateRace].reverse() }),
      ]);
      expect([200, 409]).toContain(updPosRes.status);
      expect([200, 409]).toContain(reordRaceRes.status);
      const afterUpdateRace = await assertContiguousPositions();

      // 5. Simultaneous deleteList vs reorderLists and deleteList vs deleteList on live MongoDB 8.
      const idsForDeleteRaces = afterUpdateRace.map((d) => String(d._id));
      const [delRaceRes, reorderDelRes] = await Promise.all([
        request(app)
          .delete(`/api/v1/lists/${idsForDeleteRaces[0]!}`)
          .set('Authorization', `Bearer ${ownerToken}`),
        request(app)
          .patch(`/api/v1/boards/${board.id}/lists/reorder`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ listIds: [...idsForDeleteRaces].reverse() }),
      ]);
      expect([200, 409]).toContain(delRaceRes.status);
      expect([200, 404, 409]).toContain(reorderDelRes.status);
      const afterDelReorder = await assertContiguousPositions();

      const idsForDoubleDel = afterDelReorder.map((d) => String(d._id));
      const [delA, delB] = await Promise.all([
        request(app)
          .delete(`/api/v1/lists/${idsForDoubleDel[0]!}`)
          .set('Authorization', `Bearer ${ownerToken}`),
        request(app)
          .delete(`/api/v1/lists/${idsForDoubleDel[1]!}`)
          .set('Authorization', `Bearer ${ownerToken}`),
      ]);
      expect([200, 409]).toContain(delA.status);
      expect([200, 409]).toContain(delB.status);
      await assertContiguousPositions();
    });
  },
);
