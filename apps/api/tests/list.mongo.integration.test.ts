import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardSummary, List, OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { RefreshTokenModel } from '../src/modules/auth/index.js';
import { BoardMembershipModel, BoardModel } from '../src/modules/boards/index.js';
import { ListModel, MongooseListRepository } from '../src/modules/lists/index.js';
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

      // Org viewer can read lists but is denied mutations against live MongoDB.
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${viewerToken}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${viewerToken}`)
            .send({ name: 'Blocked' })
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
  },
);
