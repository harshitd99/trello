import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { BoardMemberDto, BoardSummary, OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { ActivityModel } from '../src/modules/activity/index.js';
import { RefreshTokenModel } from '../src/modules/auth/index.js';
import { BoardMembershipModel, BoardModel } from '../src/modules/boards/index.js';
import { NotificationModel } from '../src/modules/notifications/index.js';
import {
  OrganizationMembershipModel,
  OrganizationModel,
} from '../src/modules/organizations/index.js';
import { UserModel } from '../src/modules/users/index.js';
import { createTestConfig } from './helpers/test-config.js';

const SHOULD_RUN_LIVE_MONGO = process.env.RUN_LIVE_MONGO_TESTS === '1';

describe.runIf(SHOULD_RUN_LIVE_MONGO)('Boards live MongoDB 8 integration', () => {
  const baseMongoUri =
    process.env.MONGODB_URI ??
    'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';
  const parsedUri = new URL(baseMongoUri);
  parsedUri.pathname = '/trello_boards_test';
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
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      NotificationModel.deleteMany({}).exec(),
      ActivityModel.deleteMany({}).exec(),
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

  it('persists boards and memberships, enforces unique board-member index under concurrency, and cleans up cascades', async () => {
    const regOwner = await request(app).post('/api/v1/auth/register').send({
      username: 'live_b_owner',
      email: 'live.b.owner@example.com',
      name: 'Live Board Owner',
      password: 'StrongPassword123!',
    });
    const regAdmin2 = await request(app).post('/api/v1/auth/register').send({
      username: 'live_b_admin2',
      email: 'live.b.admin2@example.com',
      name: 'Live Board Admin 2',
      password: 'StrongPassword123!',
    });
    const regMember = await request(app).post('/api/v1/auth/register').send({
      username: 'live_b_member',
      email: 'live.b.member@example.com',
      name: 'Live Board Member',
      password: 'StrongPassword123!',
    });

    const owner = regOwner.body.data.user as User;
    const ownerToken = regOwner.body.data.accessToken as string;
    const admin2 = regAdmin2.body.data.user as User;
    const admin2Token = regAdmin2.body.data.accessToken as string;
    const member = regMember.body.data.user as User;
    const memberToken = regMember.body.data.accessToken as string;

    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Live Boards Org', slug: 'live-boards-org' });
    expect(orgRes.status).toBe(201);
    const org = orgRes.body.data as OrganizationSummary;

    await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: admin2.id, role: 'member' });
    const orgMemberRes = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: member.id, role: 'member' });
    const orgMemberId = orgMemberRes.body.data.id as string;

    const boardRes = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ organizationId: org.id, name: 'Live Roadmap', description: 'Mongo backed' });
    expect(boardRes.status).toBe(201);
    const board = boardRes.body.data as BoardSummary;
    expect(board.role).toBe('admin');

    const secondBoardRes = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ organizationId: org.id, name: 'Archived Sprint' });
    const secondBoard = secondBoardRes.body.data as BoardSummary;
    await request(app)
      .patch(`/api/v1/boards/${secondBoard.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ isArchived: true });

    // Add admin2 to board.
    const addAdmin2Res = await request(app)
      .post(`/api/v1/boards/${board.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: admin2.id, role: 'admin' });
    expect(addAdmin2Res.status).toBe(201);

    // Concurrent duplicate add enforced by MongoDB { boardId: 1, userId: 1 } unique index.
    const concurrentAdds = await Promise.all([
      request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ userId: member.id, role: 'member' }),
      request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${admin2Token}`)
        .send({ userId: member.id, role: 'viewer' }),
    ]);

    expect(concurrentAdds.map((r) => r.status).sort()).toEqual([201, 409]);
    const addedMember = concurrentAdds.find((r) => r.status === 201)!.body.data as BoardMemberDto;

    // Archive filter & search against live MongoDB.
    const activeOnly = await request(app)
      .get(`/api/v1/boards?organizationId=${org.id}&includeArchived=false`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(activeOnly.status).toBe(200);
    expect((activeOnly.body.data as BoardSummary[]).map((b) => b.id)).toEqual([board.id]);

    const withArchived = await request(app)
      .get(`/api/v1/boards?organizationId=${org.id}&includeArchived=true&search=Sprint`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(withArchived.status).toBe(200);
    expect((withArchived.body.data as BoardSummary[]).map((b) => b.id)).toEqual([secondBoard.id]);

    // Update role & concurrent removal against live MongoDB.
    const roleUpdated = await request(app)
      .patch(`/api/v1/boards/${board.id}/members/${addedMember.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ role: 'viewer' });
    expect(roleUpdated.status).toBe(200);
    expect(roleUpdated.body.data.role).toBe('viewer');

    const concurrentDeletes = await Promise.all([
      request(app)
        .delete(`/api/v1/boards/${board.id}/members/${addedMember.id}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .delete(`/api/v1/boards/${board.id}/members/${addedMember.id}`)
        .set('Authorization', `Bearer ${admin2Token}`),
    ]);
    const deleteStatuses = concurrentDeletes.map((r) => r.status).sort();
    expect(deleteStatuses[0]).toBe(200);
    expect([403, 404]).toContain(deleteStatuses[1]);

    // Immediate access revocation verified against live MongoDB.
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${board.id}`)
          .set('Authorization', `Bearer ${memberToken}`)
      ).status,
    ).toBe(403);

    // Re-add member, then remove them from the organization and verify board membership cleanup.
    await request(app)
      .post(`/api/v1/boards/${board.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ userId: member.id, role: 'member' });

    const removeOrgMember = await request(app)
      .delete(`/api/v1/organizations/${org.id}/members/${orgMemberId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(removeOrgMember.status).toBe(200);
    expect(
      await BoardMembershipModel.findOne({
        boardId: new mongoose.Types.ObjectId(board.id),
        userId: new mongoose.Types.ObjectId(member.id),
      })
        .lean()
        .exec(),
    ).toBeNull();

    // Delete board cascades board memberships in MongoDB.
    const deleteBoard = await request(app)
      .delete(`/api/v1/boards/${board.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deleteBoard.status).toBe(200);
    expect(await BoardModel.findById(board.id).lean().exec()).toBeNull();
    expect(
      await BoardMembershipModel.countDocuments({
        boardId: new mongoose.Types.ObjectId(board.id),
      }).exec(),
    ).toBe(0);

    // Delete organization cleans up remaining boards (secondBoard).
    const deleteOrg = await request(app)
      .delete(`/api/v1/organizations/${org.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(deleteOrg.status).toBe(200);
    expect(
      await BoardModel.countDocuments({
        organizationId: new mongoose.Types.ObjectId(org.id),
      }).exec(),
    ).toBe(0);
    expect(
      await BoardMembershipModel.countDocuments({
        organizationId: new mongoose.Types.ObjectId(org.id),
      }).exec(),
    ).toBe(0);

    // Ensure owner id is unused-clean.
    expect(owner.id).toBeTruthy();
  });
});
