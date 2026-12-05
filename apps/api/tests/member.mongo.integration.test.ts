import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  Board,
  BoardMembership,
  OrganizationMemberDto,
  OrganizationSummary,
  User,
} from '@trello/types';
import { createApp } from '../src/app.js';
import { AuthorizationService, PERMISSIONS } from '../src/authorization/index.js';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { ActivityModel } from '../src/modules/activity/index.js';
import { RefreshTokenModel } from '../src/modules/auth/index.js';
import { NotificationModel } from '../src/modules/notifications/index.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  OrganizationMembershipModel,
  OrganizationModel,
} from '../src/modules/organizations/index.js';
import { UserModel } from '../src/modules/users/index.js';
import {
  InMemoryBoardMembershipRepository,
  InMemoryBoardRepository,
} from './helpers/in-memory-authorization-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

const SHOULD_RUN_LIVE_MONGO = process.env.RUN_LIVE_MONGO_TESTS === '1';

describe.runIf(SHOULD_RUN_LIVE_MONGO)('Organization members live MongoDB 8 integration', () => {
  const baseMongoUri =
    process.env.MONGODB_URI ??
    'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';
  const parsedUri = new URL(baseMongoUri);
  parsedUri.pathname = '/trello_members_test';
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
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      NotificationModel.deleteMany({}).exec(),
      ActivityModel.deleteMany({}).exec(),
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
        OrganizationMembershipModel.deleteMany({}).exec(),
        OrganizationModel.deleteMany({}).exec(),
        RefreshTokenModel.deleteMany({}).exec(),
        UserModel.deleteMany({}).exec(),
      ]);
    }
    await disconnectDatabase();
  });

  it('persists members, enforces unique compound index under concurrency, updates roles, and revokes access on removal', async () => {
    const regOwner = await request(app).post('/api/v1/auth/register').send({
      username: 'live_m_owner',
      email: 'live.m.owner@example.com',
      name: 'Live Owner',
      password: 'StrongPassword123!',
    });
    const regAdmin = await request(app).post('/api/v1/auth/register').send({
      username: 'live_m_admin',
      email: 'live.m.admin@example.com',
      name: 'Live Admin',
      password: 'StrongPassword123!',
    });
    const regMember = await request(app).post('/api/v1/auth/register').send({
      username: 'live_m_member',
      email: 'live.m.member@example.com',
      name: 'Live Member',
      password: 'StrongPassword123!',
    });

    const owner = regOwner.body.data.user as User;
    const ownerToken = regOwner.body.data.accessToken as string;
    const admin = regAdmin.body.data.user as User;
    const adminToken = regAdmin.body.data.accessToken as string;
    const member = regMember.body.data.user as User;
    const memberToken = regMember.body.data.accessToken as string;

    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Live Members Org', slug: 'live-members-org' });
    expect(orgRes.status).toBe(201);
    const org = orgRes.body.data as OrganizationSummary;

    const addAdminRes = await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: admin.email, role: 'admin' });
    expect(addAdminRes.status).toBe(201);

    // Concurrent duplicate add enforced by MongoDB { organizationId: 1, userId: 1 } unique index.
    const concurrentAdds = await Promise.all([
      request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ email: member.email, role: 'member' }),
      request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ userId: member.id, role: 'viewer' }),
    ]);

    expect(concurrentAdds.map((r) => r.status).sort()).toEqual([201, 409]);
    const addedMember = concurrentAdds.find((r) => r.status === 201)!.body
      .data as OrganizationMemberDto;

    // Paginated listing against MongoDB.
    const page1 = await request(app)
      .get(`/api/v1/organizations/${org.id}/members?page=1&limit=2&sortOrder=asc`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta.total).toBe(3);
    expect(page1.body.meta.hasNextPage).toBe(true);

    // Admin cannot remove owner or promote member to admin.
    const ownerMembership = await OrganizationMembershipModel.findOne({
      organizationId: new mongoose.Types.ObjectId(org.id),
      userId: new mongoose.Types.ObjectId(owner.id),
    })
      .lean()
      .exec();
    expect(ownerMembership).not.toBeNull();

    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${org.id}/members/${String(ownerMembership!._id)}`)
          .set('Authorization', `Bearer ${adminToken}`)
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/organizations/${org.id}/members/${addedMember.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ role: 'admin' })
      ).status,
    ).toBe(403);

    // Owner updates member role to viewer; board access via live MongoDB membership repo is checked.
    const roleUpdated = await request(app)
      .patch(`/api/v1/organizations/${org.id}/members/${addedMember.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ role: 'viewer' });
    expect(roleUpdated.status).toBe(200);
    expect(roleUpdated.body.data.role).toBe('viewer');

    const boardId = new mongoose.Types.ObjectId().toHexString();
    const liveAuthz = new AuthorizationService({
      organizationRepository: new MongooseOrganizationRepository(),
      organizationMembershipRepository: new MongooseOrganizationMembershipRepository(),
      boardRepository: (() => {
        const boards = new InMemoryBoardRepository();
        const b: Board = {
          id: boardId,
          organizationId: org.id,
          name: 'Live Authz Board',
          createdById: owner.id,
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        boards.seed(b);
        return boards;
      })(),
      boardMembershipRepository: (() => {
        const boardMembers = new InMemoryBoardMembershipRepository();
        const bm: BoardMembership = {
          id: new mongoose.Types.ObjectId().toHexString(),
          boardId,
          organizationId: org.id,
          userId: member.id,
          role: 'admin',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        boardMembers.seed(bm);
        return boardMembers;
      })(),
    });

    // Concurrent deletion of the same membership against MongoDB: exactly one 200, loser gets 403 or 404.
    const concurrentDeletes = await Promise.all([
      request(app)
        .delete(`/api/v1/organizations/${org.id}/members/${addedMember.id}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .delete(`/api/v1/organizations/${org.id}/members/${addedMember.id}`)
        .set('Authorization', `Bearer ${adminToken}`),
    ]);
    const deleteStatuses = concurrentDeletes.map((r) => r.status).sort();
    expect(deleteStatuses[0]).toBe(200);
    expect([403, 404]).toContain(deleteStatuses[1]);

    // Verify immediate access revocation against live MongoDB (org + board).
    const afterRemoveRead = await request(app)
      .get(`/api/v1/organizations/${org.id}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(afterRemoveRead.status).toBe(403);

    await expect(
      liveAuthz.authorizeOrganization(member, {
        organizationId: org.id,
        permission: PERMISSIONS.BOARD_CREATE,
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    await expect(
      liveAuthz.authorizeBoard(member, {
        boardId,
        permission: PERMISSIONS.BOARD_READ,
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    const remainingCount = await OrganizationMembershipModel.countDocuments({
      organizationId: new mongoose.Types.ObjectId(org.id),
    }).exec();
    expect(remainingCount).toBe(2);
  });
});
