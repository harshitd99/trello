import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardDetailDto, CommentDto, Label } from '@trello/types';
import { createApp } from '../src/app.js';
import { RefreshTokenModel } from '../src/modules/auth/refresh-token.model.js';
import { BoardMembershipModel } from '../src/modules/boards/board-membership.model.js';
import { BoardModel } from '../src/modules/boards/board.model.js';
import { CardModel } from '../src/modules/cards/card.model.js';
import { CommentModel } from '../src/modules/comments/comment.model.js';
import { LabelModel } from '../src/modules/labels/label.model.js';
import { ListModel } from '../src/modules/lists/list.model.js';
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
  parsed.pathname = '/trello_comments_labels_test';
  return parsed.toString();
}

describe.skipIf(!SHOULD_RUN)(
  'Comments and Labels live MongoDB 8 integration, concurrency, IDOR, and cascades',
  () => {
    const app = createApp({
      config: createTestConfig({
        nodeEnv: 'test',
        corsOrigin: 'http://localhost:5173',
      }),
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
      ]);
    });

    beforeEach(async () => {
      vi.restoreAllMocks();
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
      ]);
    });

    afterAll(async () => {
      if (mongoose.connection.readyState === 1) {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
      }
    });

    async function setupWorkspace() {
      const ownerRes = await request(app).post('/api/v1/auth/register').send({
        email: 'owner@mongo.test',
        username: 'owner_cl',
        name: 'Owner CL',
        password: 'Password123!',
      });
      const memberRes = await request(app).post('/api/v1/auth/register').send({
        email: 'member@mongo.test',
        username: 'member_cl',
        name: 'Member CL',
        password: 'Password123!',
      });
      const ownerToken = ownerRes.body.data.accessToken as string;
      const memberToken = memberRes.body.data.accessToken as string;
      const memberId = memberRes.body.data.user.id as string;

      const orgRes = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Mongo CL Org', slug: 'mongo-cl-org' });
      const orgId = orgRes.body.data.id as string;

      await request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: memberId, role: 'member' });

      const boardRes = await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ organizationId: orgId, name: 'Mongo CL Board' });
      expect(boardRes.status).toBe(201);
      const boardId = boardRes.body.data.id as string;

      await request(app)
        .post(`/api/v1/boards/${boardId}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: memberId, role: 'member' });

      const listARes = await request(app)
        .post(`/api/v1/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'List A' });
      const listBRes = await request(app)
        .post(`/api/v1/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'List B' });

      const cardRes = await request(app)
        .post(`/api/v1/lists/${listARes.body.data.id as string}/cards`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ title: 'Mongo Card' });

      return {
        ownerToken,
        memberToken,
        orgId,
        boardId,
        listAId: listARes.body.data.id as string,
        listBId: listBRes.body.data.id as string,
        cardId: cardRes.body.data.id as string,
      };
    }

    it('persists comments & labels, hydrates CardDetailDto, enforces concurrent unique label names, and runs cascades cleanly', async () => {
      const ws = await setupWorkspace();

      // Concurrent duplicate label creation -> exactly one 201 and one 409
      const [l1, l2] = await Promise.all([
        request(app)
          .post(`/api/v1/boards/${ws.boardId}/labels`)
          .set('Authorization', `Bearer ${ws.ownerToken}`)
          .send({ name: 'Urgent', color: '#ef4444' }),
        request(app)
          .post(`/api/v1/boards/${ws.boardId}/labels`)
          .set('Authorization', `Bearer ${ws.memberToken}`)
          .send({ name: 'urgent', color: '#3b82f6' }),
      ]);
      const statuses = [l1.status, l2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const urgentLabel = (l1.status === 201 ? l1.body.data : l2.body.data) as Label;

      // Attach label & add two comments
      const attachRes = await request(app)
        .post(`/api/v1/cards/${ws.cardId}/labels/${urgentLabel.id}`)
        .set('Authorization', `Bearer ${ws.memberToken}`);
      expect(attachRes.status).toBe(200);

      const commentRes = await request(app)
        .post(`/api/v1/cards/${ws.cardId}/comments`)
        .set('Authorization', `Bearer ${ws.memberToken}`)
        .send({ content: 'Mongo live comment' });
      expect(commentRes.status).toBe(201);
      const comment = commentRes.body.data as CommentDto;

      const patchCommentRes = await request(app)
        .patch(`/api/v1/comments/${comment.id}`)
        .set('Authorization', `Bearer ${ws.memberToken}`)
        .send({ content: 'Mongo live comment edited' });
      expect(patchCommentRes.status).toBe(200);
      expect((patchCommentRes.body.data as CommentDto).editedAt).not.toBeNull();

      // CardDetailDto hydrates labels + commentCount on MongoDB 8
      const detailRes = await request(app)
        .get(`/api/v1/cards/${ws.cardId}`)
        .set('Authorization', `Bearer ${ws.ownerToken}`);
      expect(detailRes.status).toBe(200);
      const detail = detailRes.body.data as CardDetailDto;
      expect(detail.commentCount).toBe(1);
      expect(detail.labels.map((l) => l.id)).toEqual([urgentLabel.id]);

      // Deleting label detaches labelIds via $pull
      const delLabelRes = await request(app)
        .delete(`/api/v1/labels/${urgentLabel.id}`)
        .set('Authorization', `Bearer ${ws.ownerToken}`);
      expect(delLabelRes.status).toBe(200);

      const dbCardAfterLabelDel = await CardModel.findById(ws.cardId).lean().exec();
      expect(dbCardAfterLabelDel?.labelIds).toEqual([]);

      // Moving card syncs CommentModel.listId, deleting card cascades comments
      await request(app)
        .patch(`/api/v1/cards/${ws.cardId}/move`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ targetListId: ws.listBId, position: 0 });

      const dbComment = await CommentModel.findById(comment.id).lean().exec();
      expect(String(dbComment?.listId)).toBe(ws.listBId);

      const delCardRes = await request(app)
        .delete(`/api/v1/cards/${ws.cardId}`)
        .set('Authorization', `Bearer ${ws.ownerToken}`);
      expect(delCardRes.status).toBe(200);
      expect(await CommentModel.findById(comment.id).exec()).toBeNull();
    });

    it('fails loudly with 500 when label detach cleanup throws on standalone MongoDB', async () => {
      const ws = await setupWorkspace();

      const labelRes = await request(app)
        .post(`/api/v1/boards/${ws.boardId}/labels`)
        .set('Authorization', `Bearer ${ws.ownerToken}`)
        .send({ name: 'FailClean', color: '#22c55e' });
      const labelId = labelRes.body.data.id as string;

      vi.spyOn(CardModel, 'updateMany').mockImplementationOnce(() => {
        throw new Error('Injected $pull failure');
      });

      const delRes = await request(app)
        .delete(`/api/v1/labels/${labelId}`)
        .set('Authorization', `Bearer ${ws.ownerToken}`);
      expect(delRes.status).toBe(500);
      expect(delRes.body.error.code).toBe('INTERNAL_ERROR');
    });
  },
);
