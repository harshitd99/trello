import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BoardSummary,
  List,
  OrganizationMemberDto,
  OrganizationSummary,
  User,
} from '@trello/types';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/database/index.js';
import { ActivityModel } from '../src/modules/activity/index.js';
import { RefreshTokenModel } from '../src/modules/auth/index.js';
import { BoardMembershipModel, BoardModel } from '../src/modules/boards/index.js';
import { ListModel } from '../src/modules/lists/index.js';
import { NotificationModel } from '../src/modules/notifications/index.js';
import {
  OrganizationMembershipModel,
  OrganizationModel,
} from '../src/modules/organizations/index.js';
import { UserModel } from '../src/modules/users/index.js';
import { createTestConfig } from './helpers/test-config.js';

const SHOULD_RUN_LIVE_MONGO = process.env.RUN_LIVE_MONGO_TESTS === '1';

describe.runIf(SHOULD_RUN_LIVE_MONGO)(
  'Cross-phase integration (Auth, Organizations, Members, Boards, Lists) on live MongoDB 8',
  () => {
    const baseMongoUri =
      process.env.MONGODB_URI ??
      'mongodb://trello_admin:a27324b188ba494ca7e6fbf1e791d13d76a0275f91c4d9cc@127.0.0.1:27017/trello?authSource=admin';
    const parsedUri = new URL(baseMongoUri);
    parsedUri.pathname = '/trello_cross_phase_test';
    const mongoUri = parsedUri.toString();

    const config = createTestConfig({
      MONGODB_URI: mongoUri,
      BCRYPT_SALT_ROUNDS: '4',
      JWT_ISSUER: 'trello-api',
      JWT_AUDIENCE: 'trello-web',
    });

    const buildApp = () =>
      createApp({
        config,
        authRateLimit: { windowMs: 60_000, limit: 500 },
      });

    let app = buildApp();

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
      ]);
    });

    beforeEach(async () => {
      vi.restoreAllMocks();
      app = buildApp();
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

    async function registerActor(input: { username: string; email: string; name: string }) {
      const res = await request(app).post('/api/v1/auth/register').send({
        username: input.username,
        email: input.email,
        name: input.name,
        password: 'StrongPassword123!',
      });
      expect(res.status).toBe(201);
      return {
        user: res.body.data.user as User,
        accessToken: res.body.data.accessToken as string,
        refreshToken: res.body.data.refreshToken as string,
      };
    }

    it('Scenario 1: enforces authentication lifecycle, token validation, and refresh invalidation on logout', async () => {
      const alice = await registerActor({
        username: 'cp_alice_auth',
        email: 'cp.alice.auth@example.com',
        name: 'Alice Auth',
      });

      // Duplicate email rejection without leaking sensitive data
      const dupEmail = await request(app).post('/api/v1/auth/register').send({
        username: 'cp_alice_auth_2',
        email: 'cp.alice.auth@example.com',
        name: 'Alice Duplicate',
        password: 'StrongPassword123!',
      });
      expect(dupEmail.status).toBe(409);
      expect(JSON.stringify(dupEmail.body)).not.toContain('passwordHash');

      // Valid login
      const loginOk = await request(app).post('/api/v1/auth/login').send({
        email: 'cp.alice.auth@example.com',
        password: 'StrongPassword123!',
      });
      expect(loginOk.status).toBe(200);
      expect(loginOk.body.data.user.id).toBe(alice.user.id);
      const loginRefreshToken = loginOk.body.data.refreshToken as string;

      // Invalid login
      const loginBad = await request(app).post('/api/v1/auth/login').send({
        email: 'cp.alice.auth@example.com',
        password: 'WrongPassword999!',
      });
      expect(loginBad.status).toBe(401);
      expect(loginBad.body.error.code).toBe('UNAUTHORIZED');

      // Protected route without token and with invalid token
      expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
      expect(
        (await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer invalid.jwt.token'))
          .status,
      ).toBe(401);
      expect((await request(app).get('/api/v1/organizations')).status).toBe(401);

      // Authenticated identity matches verified JWT context
      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${alice.accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.id).toBe(alice.user.id);
      expect(meRes.body.data.user.passwordHash).toBeUndefined();

      // Logout revokes refresh token
      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .send({ refreshToken: loginRefreshToken });
      expect(logoutRes.status).toBe(200);

      const refreshAfterLogout = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: loginRefreshToken });
      expect(refreshAfterLogout.status).toBe(401);
    });

    it('Scenarios 2-6: validates organization, board, list lifecycles, cross-feature authz matrix, IDOR, revocation, persistence across API restart, and cleanup', async () => {
      // Actors: Alice (org owner & board admin), Bob (org member & board member),
      // Charlie (org member, not board member), David (outsider).
      const [alice, bob, charlie, david] = await Promise.all([
        registerActor({
          username: 'cp_alice',
          email: 'cp.alice@example.com',
          name: 'Alice Owner',
        }),
        registerActor({
          username: 'cp_bob',
          email: 'cp.bob@example.com',
          name: 'Bob Member',
        }),
        registerActor({
          username: 'cp_charlie',
          email: 'cp.charlie@example.com',
          name: 'Charlie OrgOnly',
        }),
        registerActor({
          username: 'cp_david',
          email: 'cp.david@example.com',
          name: 'David Outsider',
        }),
      ]);

      // Scenario 2: Organization lifecycle
      const orgRes = await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ name: 'Cross Phase Org', slug: 'cross-phase-org' });
      expect(orgRes.status).toBe(201);
      const org = orgRes.body.data as OrganizationSummary;
      expect(org.role).toBe('owner');

      const getOrgRes = await request(app)
        .get(`/api/v1/organizations/${org.id}`)
        .set('Authorization', `Bearer ${alice.accessToken}`);
      expect(getOrgRes.status).toBe(200);

      // Add Bob (member) and Charlie (member)
      const addBobOrg = await request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ userId: bob.user.id, role: 'member' });
      expect(addBobOrg.status).toBe(201);
      const bobOrgMember = addBobOrg.body.data as OrganizationMemberDto;

      const addCharlieOrg = await request(app)
        .post(`/api/v1/organizations/${org.id}/members`)
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ userId: charlie.user.id, role: 'member' });
      expect(addCharlieOrg.status).toBe(201);

      // Non-member David cannot access org
      expect(
        (
          await request(app)
            .get(`/api/v1/organizations/${org.id}`)
            .set('Authorization', `Bearer ${david.accessToken}`)
        ).status,
      ).toBe(403);

      // Bob can read org & change Bob org role -> viewer -> member
      expect(
        (
          await request(app)
            .get(`/api/v1/organizations/${org.id}`)
            .set('Authorization', `Bearer ${bob.accessToken}`)
        ).status,
      ).toBe(200);

      // Scenario 3: Board lifecycle
      const boardRes = await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ organizationId: org.id, name: 'Cross Phase Board', description: 'Main board' });
      expect(boardRes.status).toBe(201);
      const board = boardRes.body.data as BoardSummary;
      expect(board.organizationId).toBe(org.id);
      expect(board.role).toBe('admin');

      // Secondary org & board for cross-org / cross-board IDOR tests
      const org2 = (
        await request(app)
          .post('/api/v1/organizations')
          .set('Authorization', `Bearer ${david.accessToken}`)
          .send({ name: 'David Org', slug: 'david-org' })
      ).body.data as OrganizationSummary;
      const board2 = (
        await request(app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${david.accessToken}`)
          .send({ organizationId: org2.id, name: 'David Board' })
      ).body.data as BoardSummary;
      const listInBoard2 = (
        await request(app)
          .post(`/api/v1/boards/${board2.id}/lists`)
          .set('Authorization', `Bearer ${david.accessToken}`)
          .send({ name: 'Foreign List' })
      ).body.data as List;

      // Outsider David cannot be added as a board member (must be active org member)
      expect(
        (
          await request(app)
            .post(`/api/v1/boards/${board.id}/members`)
            .set('Authorization', `Bearer ${alice.accessToken}`)
            .send({ userId: david.user.id, role: 'member' })
        ).status,
      ).toBe(403);

      // Add Bob as board member
      const addBobBoard = await request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ userId: bob.user.id, role: 'member' });
      expect(addBobBoard.status).toBe(201);
      const bobBoardMemberId = addBobBoard.body.data.id as string;

      // List org boards as Alice (1), Bob (1), Charlie (0 - org member but not board member)
      const aliceBoards = await request(app)
        .get('/api/v1/boards')
        .query({ organizationId: org.id })
        .set('Authorization', `Bearer ${alice.accessToken}`);
      expect(aliceBoards.status).toBe(200);
      expect(aliceBoards.body.data).toHaveLength(1);

      const charlieBoards = await request(app)
        .get('/api/v1/boards')
        .query({ organizationId: org.id })
        .set('Authorization', `Bearer ${charlie.accessToken}`);
      expect(charlieBoards.status).toBe(200);
      expect(charlieBoards.body.data).toHaveLength(0);

      // Scenario 4: Lists lifecycle using Bob (board member)
      const todo = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${bob.accessToken}`)
          .send({ name: 'To Do' })
      ).body.data as List;
      const doing = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${bob.accessToken}`)
          .send({ name: 'Doing' })
      ).body.data as List;
      const done = (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${bob.accessToken}`)
          .send({ name: 'Done' })
      ).body.data as List;
      expect([todo.position, doing.position, done.position]).toEqual([0, 1, 2]);

      // Rename list
      const renameRes = await request(app)
        .patch(`/api/v1/lists/${todo.id}`)
        .set('Authorization', `Bearer ${bob.accessToken}`)
        .send({ name: 'Backlog' });
      expect(renameRes.status).toBe(200);
      expect(renameRes.body.data.name).toBe('Backlog');

      // Reorder lists
      const reorderRes = await request(app)
        .patch(`/api/v1/boards/${board.id}/lists/reorder`)
        .set('Authorization', `Bearer ${bob.accessToken}`)
        .send({ listIds: [done.id, todo.id, doing.id] });
      expect(reorderRes.status).toBe(200);
      expect(reorderRes.body.data.map((l: List) => l.id)).toEqual([done.id, todo.id, doing.id]);

      // Update single list position
      const moveRes = await request(app)
        .patch(`/api/v1/lists/${doing.id}`)
        .set('Authorization', `Bearer ${bob.accessToken}`)
        .send({ position: 0 });
      expect(moveRes.status).toBe(200);
      expect(moveRes.body.data.position).toBe(0);

      // Archive and restore
      const archiveRes = await request(app)
        .patch(`/api/v1/lists/${done.id}`)
        .set('Authorization', `Bearer ${bob.accessToken}`)
        .send({ isArchived: true });
      expect(archiveRes.status).toBe(200);
      expect(archiveRes.body.data.isArchived).toBe(true);

      const activeOnly = await request(app)
        .get(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${bob.accessToken}`);
      expect(activeOnly.body.data.map((l: List) => l.id)).toEqual([doing.id, todo.id]);

      const withArchived = await request(app)
        .get(`/api/v1/boards/${board.id}/lists`)
        .query({ includeArchived: true })
        .set('Authorization', `Bearer ${bob.accessToken}`);
      expect(withArchived.body.data).toHaveLength(3);

      const restoreRes = await request(app)
        .patch(`/api/v1/lists/${done.id}`)
        .set('Authorization', `Bearer ${bob.accessToken}`)
        .send({ isArchived: false });
      expect(restoreRes.status).toBe(200);
      expect(restoreRes.body.data.isArchived).toBe(false);

      // Scenario 5: Cross-feature authorization matrix
      // Organization view: Alice(200), Bob(200), Charlie(200), David(403)
      for (const [actor, expected] of [
        [alice, 200],
        [bob, 200],
        [charlie, 200],
        [david, 403],
      ] as const) {
        expect(
          (
            await request(app)
              .get(`/api/v1/organizations/${org.id}`)
              .set('Authorization', `Bearer ${actor.accessToken}`)
          ).status,
        ).toBe(expected);
      }

      // Create board: Alice/Bob/Charlie (org owner/member -> allowed per ORGANIZATION_ROLE_PERMISSIONS), David (403)
      expect(
        (
          await request(app)
            .post('/api/v1/boards')
            .set('Authorization', `Bearer ${david.accessToken}`)
            .send({ organizationId: org.id, name: 'Denied Outsider Board' })
        ).status,
      ).toBe(403);

      const charlieBoardRes = await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${charlie.accessToken}`)
        .send({ organizationId: org.id, name: 'Charlie Own Board' });
      expect(charlieBoardRes.status).toBe(201);

      // View board, create list, rename list, reorder lists, delete list on `board`:
      // Alice (200/201), Bob (200/201), Charlie (403 - not board member), David (403)
      for (const deniedActor of [charlie, david]) {
        expect(
          (
            await request(app)
              .get(`/api/v1/boards/${board.id}`)
              .set('Authorization', `Bearer ${deniedActor.accessToken}`)
          ).status,
        ).toBe(403);
        expect(
          (
            await request(app)
              .post(`/api/v1/boards/${board.id}/lists`)
              .set('Authorization', `Bearer ${deniedActor.accessToken}`)
              .send({ name: 'Denied' })
          ).status,
        ).toBe(403);
        expect(
          (
            await request(app)
              .patch(`/api/v1/lists/${todo.id}`)
              .set('Authorization', `Bearer ${deniedActor.accessToken}`)
              .send({ name: 'Denied' })
          ).status,
        ).toBe(403);
        expect(
          (
            await request(app)
              .patch(`/api/v1/boards/${board.id}/lists/reorder`)
              .set('Authorization', `Bearer ${deniedActor.accessToken}`)
              .send({ listIds: [doing.id, todo.id, done.id] })
          ).status,
        ).toBe(403);
        expect(
          (
            await request(app)
              .delete(`/api/v1/lists/${done.id}`)
              .set('Authorization', `Bearer ${deniedActor.accessToken}`)
          ).status,
        ).toBe(403);
      }

      // Cross-board / cross-org IDOR checks
      expect(
        (
          await request(app)
            .patch(`/api/v1/boards/${board.id}/lists/reorder`)
            .set('Authorization', `Bearer ${alice.accessToken}`)
            .send({ listIds: [doing.id, listInBoard2.id] })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/lists/${listInBoard2.id}`)
            .set('Authorization', `Bearer ${alice.accessToken}`)
        ).status,
      ).toBe(403);

      // Board-role demotion (Bob -> viewer): read allowed, mutations denied (403)
      expect(
        (
          await request(app)
            .patch(`/api/v1/boards/${board.id}/members/${bobBoardMemberId}`)
            .set('Authorization', `Bearer ${alice.accessToken}`)
            .send({ role: 'viewer' })
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${bob.accessToken}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${bob.accessToken}`)
            .send({ name: 'Blocked Viewer' })
        ).status,
      ).toBe(403);

      // Restore Bob to board member, then demote Bob at organization level to viewer -> mutations denied
      await request(app)
        .patch(`/api/v1/boards/${board.id}/members/${bobBoardMemberId}`)
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ role: 'member' });
      const demoteBobOrg = await request(app)
        .patch(`/api/v1/organizations/${org.id}/members/${bobOrgMember.id}`)
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ role: 'viewer' });
      expect(demoteBobOrg.status).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/v1/boards/${board.id}/lists`)
            .set('Authorization', `Bearer ${bob.accessToken}`)
            .send({ name: 'Blocked Org Viewer' })
        ).status,
      ).toBe(403);

      // Remove Bob from organization -> cascades board membership removal & denies board/list access
      const removeBobOrg = await request(app)
        .delete(`/api/v1/organizations/${org.id}/members/${bobOrgMember.id}`)
        .set('Authorization', `Bearer ${alice.accessToken}`);
      expect(removeBobOrg.status).toBe(200);
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${board.id}`)
            .set('Authorization', `Bearer ${bob.accessToken}`)
        ).status,
      ).toBe(403);

      // Delete one list and verify remaining contiguous positions
      const delDone = await request(app)
        .delete(`/api/v1/lists/${done.id}`)
        .set('Authorization', `Bearer ${alice.accessToken}`);
      expect(delDone.status).toBe(200);
      expect(await ListModel.findById(done.id).exec()).toBeNull();
      // Phase 5 anti-enumeration returns 403 when authorizeList cannot find the target list
      expect(
        (
          await request(app)
            .get(`/api/v1/lists/${done.id}`)
            .set('Authorization', `Bearer ${alice.accessToken}`)
        ).status,
      ).toBe(403);

      // Failed mutation (invalid reorder payload with foreign ID / missing list) leaves MongoDB state intact
      const failedReorder = await request(app)
        .patch(`/api/v1/boards/${board.id}/lists/reorder`)
        .set('Authorization', `Bearer ${alice.accessToken}`)
        .send({ listIds: [todo.id] });
      expect(failedReorder.status).toBe(409);

      // Scenario 6: Persistence across API instance restart (re-create Express app against same MongoDB)
      app = buildApp();
      const afterRestartLists = await request(app)
        .get(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${alice.accessToken}`);
      expect(afterRestartLists.status).toBe(200);
      expect(afterRestartLists.body.data.map((l: List) => [l.id, l.name, l.position])).toEqual([
        [doing.id, 'Doing', 0],
        [todo.id, 'Backlog', 1],
      ]);

      // Board deletion cleans up lists & denies subsequent access
      const delBoard = await request(app)
        .delete(`/api/v1/boards/${board.id}`)
        .set('Authorization', `Bearer ${alice.accessToken}`);
      expect(delBoard.status).toBe(200);
      expect(await BoardModel.findById(board.id).exec()).toBeNull();
      expect(
        await ListModel.countDocuments({ boardId: new mongoose.Types.ObjectId(board.id) }).exec(),
      ).toBe(0);
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${board.id}`)
            .set('Authorization', `Bearer ${alice.accessToken}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/lists/${doing.id}`)
            .set('Authorization', `Bearer ${alice.accessToken}`)
        ).status,
      ).toBe(403);
    }, 20_000);
  },
);
