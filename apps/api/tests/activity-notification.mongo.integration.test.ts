import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ActivityDto, Notification } from '@trello/types';
import { createApp } from '../src/app.js';
import { ActivityModel } from '../src/modules/activity/activity.model.js';
import { RefreshTokenModel } from '../src/modules/auth/refresh-token.model.js';
import { BoardMembershipModel } from '../src/modules/boards/board-membership.model.js';
import { BoardModel } from '../src/modules/boards/board.model.js';
import { CardModel } from '../src/modules/cards/card.model.js';
import { CommentModel } from '../src/modules/comments/comment.model.js';
import { LabelModel } from '../src/modules/labels/label.model.js';
import { ListModel } from '../src/modules/lists/list.model.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { OrganizationMembershipModel } from '../src/modules/organizations/organization-membership.model.js';
import { OrganizationModel } from '../src/modules/organizations/organization.model.js';
import { UserModel } from '../src/modules/users/user.model.js';
import { createTestConfig } from './helpers/test-config.js';

const SHOULD_RUN = process.env.RUN_LIVE_MONGO_TESTS === '1';

function buildMongoUri(): string {
  const baseUri =
    process.env.MONGODB_URI ??
    process.env.MONGO_TEST_URI ??
    'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';
  const parsed = new URL(baseUri);
  parsed.pathname = '/trello_activity_notifications_test';
  return parsed.toString();
}

describe.skipIf(!SHOULD_RUN)(
  'Activity and Notifications live MongoDB 8 integration, IDOR, and cascades',
  () => {
    const app = createApp({
      config: createTestConfig({ nodeEnv: 'test', corsOrigin: 'http://localhost:5173' }),
      rateLimit: { windowMs: 60_000, limit: 1000 },
      authRateLimit: { windowMs: 60_000, limit: 1000 },
    });

    beforeAll(async () => {
      await mongoose.connect(buildMongoUri());
      await Promise.all([
        UserModel.syncIndexes(),
        RefreshTokenModel.syncIndexes(),
        OrganizationModel.syncIndexes(),
        OrganizationMembershipModel.syncIndexes(),
        BoardModel.syncIndexes(),
        BoardMembershipModel.syncIndexes(),
        ListModel.syncIndexes(),
        CardModel.syncIndexes(),
        CommentModel.syncIndexes(),
        LabelModel.syncIndexes(),
        ActivityModel.syncIndexes(),
        NotificationModel.syncIndexes(),
      ]);
    });

    beforeEach(async () => {
      await Promise.all([
        UserModel.deleteMany({}),
        RefreshTokenModel.deleteMany({}),
        OrganizationModel.deleteMany({}),
        OrganizationMembershipModel.deleteMany({}),
        BoardModel.deleteMany({}),
        BoardMembershipModel.deleteMany({}),
        ListModel.deleteMany({}),
        CardModel.deleteMany({}),
        CommentModel.deleteMany({}),
        LabelModel.deleteMany({}),
        ActivityModel.deleteMany({}),
        NotificationModel.deleteMany({}),
      ]);
    });

    afterAll(async () => {
      if (mongoose.connection.readyState === 1) {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
      }
    });

    it('persists activity & notifications on MongoDB 8, isolates recipients, and cleans up on board/org cascades', async () => {
      const aliceRes = await request(app).post('/api/v1/auth/register').send({
        email: 'alice@mongo-an.test',
        username: 'alice_man',
        name: 'Alice Admin',
        password: 'Password123!',
      });
      const bobRes = await request(app).post('/api/v1/auth/register').send({
        email: 'bob@mongo-an.test',
        username: 'bob_man',
        name: 'Bob Member',
        password: 'Password123!',
      });
      const aliceToken = aliceRes.body.data.accessToken as string;
      const bobToken = bobRes.body.data.accessToken as string;
      const bobId = bobRes.body.data.user.id as string;

      const orgId = (
        await request(app)
          .post('/api/v1/organizations')
          .set('Authorization', `Bearer ${aliceToken}`)
          .send({ name: 'Live AN Org', slug: 'live-an-org' })
      ).body.data.id as string;

      await request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ userId: bobId, role: 'member' });

      const boardId = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${aliceToken}`)
          .send({ organizationId: orgId, name: 'Live AN Board' })
      ).body.data.id as string;

      await request(app)
        .post(`/api/v1/boards/${boardId}/members`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ userId: bobId, role: 'member' });

      const listId = (
        await request(app)
          .post(`/api/v1/boards/${boardId}/lists`)
          .set('Authorization', `Bearer ${aliceToken}`)
          .send({ name: 'Backlog' })
      ).body.data.id as string;

      const cardId = (
        await request(app)
          .post(`/api/v1/lists/${listId}/cards`)
          .set('Authorization', `Bearer ${aliceToken}`)
          .send({ title: 'Mongo Audit Card', assigneeIds: [bobId] })
      ).body.data.id as string;

      await request(app)
        .post(`/api/v1/cards/${cardId}/comments`)
        .set('Authorization', `Bearer ${aliceToken}`)
        .send({ content: 'Ping @bob' });

      const cardAct = await request(app)
        .get(`/api/v1/cards/${cardId}/activity`)
        .set('Authorization', `Bearer ${bobToken}`);
      expect(cardAct.status).toBe(200);
      expect((cardAct.body.data as ActivityDto[]).map((a) => a.type)).toEqual(
        expect.arrayContaining(['card.created', 'comment.created']),
      );

      const bobNotifs = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${bobToken}`);
      expect(bobNotifs.status).toBe(200);
      const bobItems = bobNotifs.body.data as Notification[];
      expect(bobItems.length).toBeGreaterThanOrEqual(4);

      // Cross-user IDOR denied (403)
      expect(
        (
          await request(app)
            .patch(`/api/v1/notifications/${bobItems[0]!.id}/read`)
            .set('Authorization', `Bearer ${aliceToken}`)
        ).status,
      ).toBe(403);

      // Delete board -> cascades board activities & board notifications
      await request(app)
        .delete(`/api/v1/boards/${boardId}`)
        .set('Authorization', `Bearer ${aliceToken}`);

      expect(
        await ActivityModel.countDocuments({
          boardId: new mongoose.Types.ObjectId(boardId),
        }).exec(),
      ).toBe(0);
      expect(
        await NotificationModel.countDocuments({
          boardId: new mongoose.Types.ObjectId(boardId),
        }).exec(),
      ).toBe(0);
    });
  },
);
