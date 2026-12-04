import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { BoardMemberDto, BoardSummary, OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { AuthorizationService, PERMISSIONS } from '../src/authorization/index.js';
import {
  BoardService,
  MongooseBoardMembershipRepository,
  MongooseBoardRepository,
} from '../src/modules/boards/index.js';
import {
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from './helpers/in-memory-auth-repositories.js';
import {
  InMemoryBoardMembershipStore,
  InMemoryBoardStore,
} from './helpers/in-memory-board-repositories.js';
import {
  InMemoryOrganizationMembershipStore,
  InMemoryOrganizationStore,
} from './helpers/in-memory-organization-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

interface TestActor {
  user: User;
  token: string;
}

function createBoardTestHarness(options: { yieldBeforeWrite?: boolean } = {}) {
  const config = createTestConfig({
    BCRYPT_SALT_ROUNDS: '4',
    JWT_ISSUER: 'trello-api',
    JWT_AUDIENCE: 'trello-web',
  });

  const userRepository = new InMemoryUserRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();
  const orgMembershipRepository = new InMemoryOrganizationMembershipStore({
    userRepository,
    yieldBeforeWrite: options.yieldBeforeWrite,
  });
  const organizationRepository = new InMemoryOrganizationStore(orgMembershipRepository);
  const boardMembershipRepository = new InMemoryBoardMembershipStore({
    userRepository,
    yieldBeforeWrite: options.yieldBeforeWrite,
  });
  const boardRepository = new InMemoryBoardStore(
    boardMembershipRepository,
    orgMembershipRepository,
  );

  const authorizationService = new AuthorizationService({
    organizationRepository,
    organizationMembershipRepository: orgMembershipRepository,
    boardRepository,
    boardMembershipRepository,
  });

  const app = createApp({
    config,
    authRateLimit: { windowMs: 60_000, limit: 200 },
    auth: {
      userRepository,
      refreshTokenRepository,
    },
    organizations: {
      organizationRepository,
      organizationMembershipRepository: orgMembershipRepository,
      authorizationService,
      onOrganizationDeleted: (orgId) => boardRepository.deleteByOrganizationCascade(orgId),
    },
    members: {
      organizationRepository,
      organizationMembershipRepository: orgMembershipRepository,
      userRepository,
      authorizationService,
      onMemberRemoved: (orgId, userId) =>
        boardMembershipRepository.removeByOrganizationAndUser(orgId, userId),
    },
    boards: {
      boardRepository,
      boardMembershipRepository,
      organizationRepository,
      organizationMembershipRepository: orgMembershipRepository,
      userRepository,
      authorizationService,
    },
    authorizationService,
  });

  async function registerActor(username: string, email: string, name: string): Promise<TestActor> {
    const res = await request(app).post('/api/v1/auth/register').send({
      username,
      email,
      name,
      password: 'StrongPassword123!',
    });

    if (res.status !== 201) {
      throw new Error(`Failed to register ${username}: ${res.status}`);
    }

    return {
      user: res.body.data.user as User,
      token: res.body.data.accessToken as string,
    };
  }

  async function createOrg(
    actor: TestActor,
    name: string,
    slug?: string,
  ): Promise<OrganizationSummary> {
    const res = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ name, ...(slug ? { slug } : {}) });

    if (res.status !== 201) {
      throw new Error(`Failed to create organization ${name}: ${res.status}`);
    }
    return res.body.data as OrganizationSummary;
  }

  async function addOrgMember(
    actor: TestActor,
    organizationId: string,
    userId: string,
    role: 'admin' | 'member' | 'viewer',
  ) {
    const res = await request(app)
      .post(`/api/v1/organizations/${organizationId}/members`)
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ userId, role });

    if (res.status !== 201) {
      throw new Error(`Failed to add org member ${userId}: ${res.status}`);
    }
    return res.body.data as { id: string };
  }

  return {
    app,
    userRepository,
    organizationRepository,
    orgMembershipRepository,
    boardRepository,
    boardMembershipRepository,
    authorizationService,
    registerActor,
    createOrg,
    addOrgMember,
  };
}

describe('Boards API, board membership, authorization, and concurrency', () => {
  it('wires default Mongoose board repositories with required CRUD and lookup methods', () => {
    const boardRepo = new MongooseBoardRepository();
    const boardMemberRepo = new MongooseBoardMembershipRepository();

    expect(typeof boardRepo.createWithCreatorAdmin).toBe('function');
    expect(typeof boardRepo.listForUser).toBe('function');
    expect(typeof boardRepo.updateById).toBe('function');
    expect(typeof boardRepo.deleteByIdCascade).toBe('function');
    expect(typeof boardMemberRepo.listByBoard).toBe('function');
    expect(typeof boardMemberRepo.addMember).toBe('function');
    expect(typeof boardMemberRepo.updateMemberRole).toBe('function');
    expect(typeof boardMemberRepo.removeMember).toBe('function');
  });

  it('rejects unauthenticated requests with 401 and invalid params/body/query with 400', async () => {
    const { app, registerActor, createOrg } = createBoardTestHarness();
    const boardId = new mongoose.Types.ObjectId().toHexString();
    const memberId = new mongoose.Types.ObjectId().toHexString();
    const orgId = new mongoose.Types.ObjectId().toHexString();

    const unauthResponses = await Promise.all([
      request(app).get('/api/v1/boards'),
      request(app).post('/api/v1/boards').send({ organizationId: orgId, name: 'Test' }),
      request(app).get(`/api/v1/boards/${boardId}`),
      request(app).patch(`/api/v1/boards/${boardId}`).send({ name: 'Updated' }),
      request(app).delete(`/api/v1/boards/${boardId}`),
      request(app).get(`/api/v1/boards/${boardId}/members`),
      request(app)
        .post(`/api/v1/boards/${boardId}/members`)
        .send({ userId: memberId, role: 'member' }),
      request(app).get(`/api/v1/boards/${boardId}/members/${memberId}`),
      request(app).patch(`/api/v1/boards/${boardId}/members/${memberId}`).send({ role: 'viewer' }),
      request(app).delete(`/api/v1/boards/${boardId}/members/${memberId}`),
    ]);

    for (const res of unauthResponses) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }

    const owner = await registerActor('bval_owner', 'bval.owner@example.com', 'BVal Owner');
    const org = await createOrg(owner, 'Validation Org');

    const badCreate = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ organizationId: 'not-an-objectid', name: '   ' });
    expect(badCreate.status).toBe(400);
    expect(badCreate.body.error.code).toBe('VALIDATION_ERROR');

    const createdBoard = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: org.id, name: 'Valid Board' })
    ).body.data as BoardSummary;

    const badBoardParam = await request(app)
      .get('/api/v1/boards/invalid-id')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badBoardParam.status).toBe(400);

    const emptyUpdate = await request(app)
      .patch(`/api/v1/boards/${createdBoard.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({});
    expect(emptyUpdate.status).toBe(400);

    const badQuery = await request(app)
      .get('/api/v1/boards?includeArchived=maybe')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(badQuery.status).toBe(400);

    const badMemberRole = await request(app)
      .post(`/api/v1/boards/${createdBoard.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: owner.user.id, role: 'owner' });
    expect(badMemberRole.status).toBe(400);

    const badMemberIdParam = await request(app)
      .patch(`/api/v1/boards/${createdBoard.id}/members/invalid-member-id`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'viewer' });
    expect(badMemberIdParam.status).toBe(400);
  });

  it('supports board CRUD, archive filtering, search, pagination, and cascade deletion', async () => {
    const { app, registerActor, createOrg, addOrgMember, boardMembershipRepository } =
      createBoardTestHarness();

    const owner = await registerActor('alice_b', 'alice.b@example.com', 'Alice B');
    const member = await registerActor('bob_b', 'bob.b@example.com', 'Bob B');
    const viewer = await registerActor('carol_b', 'carol.b@example.com', 'Carol B');
    const outsider = await registerActor('eve_b', 'eve.b@example.com', 'Eve B');

    const orgA = await createOrg(owner, 'Org Alpha');
    const orgB = await createOrg(outsider, 'Org Beta');

    await addOrgMember(owner, orgA.id, member.user.id, 'member');
    await addOrgMember(owner, orgA.id, viewer.user.id, 'viewer');

    // Org viewer cannot create a board (403); org member and owner can (201).
    const viewerCreate = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ organizationId: orgA.id, name: 'Viewer Attempt' });
    expect(viewerCreate.status).toBe(403);

    const outsiderCreate = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ organizationId: orgA.id, name: 'Outsider Attempt' });
    expect(outsiderCreate.status).toBe(403);

    const b1Res = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        organizationId: orgA.id,
        name: '  Engineering Roadmap  ',
        description: '  Core milestones  ',
      });
    expect(b1Res.status).toBe(201);
    const board1 = b1Res.body.data as BoardSummary;
    expect(board1).toMatchObject({
      organizationId: orgA.id,
      name: 'Engineering Roadmap',
      description: 'Core milestones',
      createdById: owner.user.id,
      isArchived: false,
      role: 'admin',
    });

    const b2Res = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ organizationId: orgA.id, name: 'Design Sprint' });
    expect(b2Res.status).toBe(201);
    const board2 = b2Res.body.data as BoardSummary;
    expect(board2.role).toBe('admin');

    const b3Res = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ organizationId: orgA.id, name: 'Release Archive' });
    expect(b3Res.status).toBe(201);
    const board3 = b3Res.body.data as BoardSummary;

    await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ organizationId: orgB.id, name: 'Beta Secret Board' });

    // Archive board3.
    const archiveRes = await request(app)
      .patch(`/api/v1/boards/${board3.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ isArchived: true });
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.isArchived).toBe(true);

    // Owner sees only boards they are a member of (board1 and board3, not board2 created by Bob).
    const ownerActive = await request(app)
      .get(`/api/v1/boards?organizationId=${orgA.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerActive.status).toBe(200);
    expect((ownerActive.body.data as BoardSummary[]).map((b) => b.id)).toEqual([board1.id]);

    // includeArchived=true reveals board3; search filters by name.
    const ownerWithArchived = await request(app)
      .get(`/api/v1/boards?organizationId=${orgA.id}&includeArchived=true&sortOrder=asc`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerWithArchived.status).toBe(200);
    expect((ownerWithArchived.body.data as BoardSummary[]).map((b) => b.id)).toEqual([
      board1.id,
      board3.id,
    ]);

    const searchArchived = await request(app)
      .get(`/api/v1/boards?organizationId=${orgA.id}&includeArchived=true&search=Archive`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(searchArchived.status).toBe(200);
    expect((searchArchived.body.data as BoardSummary[]).map((b) => b.id)).toEqual([board3.id]);

    // Outsider cannot filter by orgA.
    const outsiderListOrgA = await request(app)
      .get(`/api/v1/boards?organizationId=${orgA.id}`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderListOrgA.status).toBe(403);

    // Bob (org member, not board1 member) cannot read board1 directly.
    const nonBoardMemberRead = await request(app)
      .get(`/api/v1/boards/${board1.id}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(nonBoardMemberRead.status).toBe(403);

    // Owner updates board1 name and description.
    const updateRes = await request(app)
      .patch(`/api/v1/boards/${board1.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Platform Roadmap V2', description: 'Updated scope' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data).toMatchObject({
      id: board1.id,
      name: 'Platform Roadmap V2',
      description: 'Updated scope',
      role: 'admin',
    });

    // Delete board1 cascades board memberships.
    const deleteRes = await request(app)
      .delete(`/api/v1/boards/${board1.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data).toEqual({ deleted: true, id: board1.id });
    expect(await boardMembershipRepository.findByBoardAndUser(board1.id, owner.user.id)).toBeNull();

    const afterDeleteRead = await request(app)
      .get(`/api/v1/boards/${board1.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(afterDeleteRead.status).toBe(403);
  });

  it('enforces board membership management, org-membership prerequisite, viewer caps, anti-self-modification, and revocation', async () => {
    const {
      app,
      registerActor,
      createOrg,
      addOrgMember,
      boardMembershipRepository,
      userRepository,
    } = createBoardTestHarness();

    const owner = await registerActor('bm_owner', 'bm.owner@example.com', 'BM Owner');
    const orgMemberA = await registerActor('bm_member', 'bm.member@example.com', 'BM Member');
    const orgMemberB = await registerActor('bm_member2', 'bm.member2@example.com', 'BM Member 2');
    const orgViewer = await registerActor('bm_viewer', 'bm.viewer@example.com', 'BM Viewer');
    const outsider = await registerActor('bm_outsider', 'bm.outsider@example.com', 'BM Outsider');
    const disabledUser = await registerActor(
      'bm_disabled',
      'bm.disabled@example.com',
      'BM Disabled',
    );

    const orgA = await createOrg(owner, 'Board Membership Org');
    await createOrg(outsider, 'Other Org');

    const orgMemberAMembership = await addOrgMember(owner, orgA.id, orgMemberA.user.id, 'member');
    await addOrgMember(owner, orgA.id, orgMemberB.user.id, 'member');
    await addOrgMember(owner, orgA.id, orgViewer.user.id, 'viewer');
    await addOrgMember(owner, orgA.id, disabledUser.user.id, 'member');
    userRepository.setStatus(disabledUser.user.id, 'disabled');

    const board1 = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: orgA.id, name: 'Main Board' })
    ).body.data as BoardSummary;

    const board2 = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: orgA.id, name: 'Secondary Board' })
    ).body.data as BoardSummary;

    // 1. Cannot add user outside organization (403) or self (403) or disabled user (400).
    const addOutsider = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: outsider.user.id, role: 'member' });
    expect(addOutsider.status).toBe(403);

    const addSelf = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: owner.user.id, role: 'admin' });
    expect(addSelf.status).toBe(403);

    const addDisabled = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: disabledUser.user.id, role: 'member' });
    expect(addDisabled.status).toBe(400);

    // 2. Org viewer cannot be added with mutating board role (403), CAN be added as board viewer (201).
    const addViewerAsMember = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgViewer.user.id, role: 'member' });
    expect(addViewerAsMember.status).toBe(403);

    const addViewerAsViewer = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgViewer.user.id, role: 'viewer' });
    expect(addViewerAsViewer.status).toBe(201);
    const viewerBoardMember = addViewerAsViewer.body.data as BoardMemberDto;

    // Cannot elevate org viewer on board (403).
    const elevateOrgViewer = await request(app)
      .patch(`/api/v1/boards/${board1.id}/members/${viewerBoardMember.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'admin' });
    expect(elevateOrgViewer.status).toBe(403);

    // 3. Add orgMemberA as board member and orgMemberB as board admin.
    const addMemberA = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgMemberA.user.id, role: 'member' });
    expect(addMemberA.status).toBe(201);
    const memberAMembership = addMemberA.body.data as BoardMemberDto;
    expect(memberAMembership.user).not.toHaveProperty('passwordHash');

    // Duplicate board add returns 409.
    const dupAdd = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgMemberA.user.id, role: 'viewer' });
    expect(dupAdd.status).toBe(409);
    expect(dupAdd.body.error.details).toEqual([
      expect.objectContaining({ field: 'userId', code: 'DUPLICATE_BOARD_MEMBERSHIP' }),
    ]);

    const addMemberB = await request(app)
      .post(`/api/v1/boards/${board1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgMemberB.user.id, role: 'admin' });
    expect(addMemberB.status).toBe(201);
    const memberBMembership = addMemberB.body.data as BoardMemberDto;

    // 4. Paginated listing + get single member + cross-board isolation.
    const page1 = await request(app)
      .get(`/api/v1/boards/${board1.id}/members?page=1&limit=2&sortOrder=asc`)
      .set('Authorization', `Bearer ${orgMemberA.token}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta.total).toBe(4);
    expect(page1.body.meta.hasNextPage).toBe(true);

    const getSingle = await request(app)
      .get(`/api/v1/boards/${board1.id}/members/${memberAMembership.id}`)
      .set('Authorization', `Bearer ${orgViewer.token}`);
    expect(getSingle.status).toBe(200);
    expect(getSingle.body.data.id).toBe(memberAMembership.id);

    const getMissing = await request(app)
      .get(`/api/v1/boards/${board1.id}/members/${new mongoose.Types.ObjectId().toHexString()}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(getMissing.status).toBe(404);

    // Cross-board memberId lookup returns 403.
    const board2OwnerMembership = (await boardMembershipRepository.findByBoardAndUser(
      board2.id,
      owner.user.id,
    ))!;
    const crossBoardMemberGet = await request(app)
      .get(`/api/v1/boards/${board1.id}/members/${board2OwnerMembership.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(crossBoardMemberGet.status).toBe(403);

    // 5. Board member (non-admin) and viewer cannot update/delete board or manage members.
    expect(
      (
        await request(app)
          .patch(`/api/v1/boards/${board1.id}`)
          .set('Authorization', `Bearer ${orgMemberA.token}`)
          .send({ name: 'Hijack' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/boards/${board1.id}`)
          .set('Authorization', `Bearer ${orgMemberA.token}`)
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/api/v1/boards/${board1.id}/members`)
          .set('Authorization', `Bearer ${orgMemberA.token}`)
          .send({ userId: outsider.user.id, role: 'viewer' })
      ).status,
    ).toBe(403);

    // Board admin cannot modify/remove own board membership.
    const ownerBoardMembership = (await boardMembershipRepository.findByBoardAndUser(
      board1.id,
      owner.user.id,
    ))!;
    expect(
      (
        await request(app)
          .patch(`/api/v1/boards/${board1.id}/members/${ownerBoardMembership.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ role: 'member' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .delete(`/api/v1/boards/${board1.id}/members/${ownerBoardMembership.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(403);

    // 6. Board admin B updates board settings and demotes/removes via board management.
    const updateByAdminB = await request(app)
      .patch(`/api/v1/boards/${board1.id}`)
      .set('Authorization', `Bearer ${orgMemberB.token}`)
      .send({ name: 'Updated By Admin B' });
    expect(updateByAdminB.status).toBe(200);
    expect(updateByAdminB.body.data.name).toBe('Updated By Admin B');

    const updateRoleRes = await request(app)
      .patch(`/api/v1/boards/${board1.id}/members/${memberBMembership.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'member' });
    expect(updateRoleRes.status).toBe(200);
    expect(updateRoleRes.body.data.role).toBe('member');

    // Demoted member B can no longer update board.
    expect(
      (
        await request(app)
          .patch(`/api/v1/boards/${board1.id}`)
          .set('Authorization', `Bearer ${orgMemberB.token}`)
          .send({ name: 'Should Fail' })
      ).status,
    ).toBe(403);

    // Remove member B from board -> immediately loses read access.
    const removeMemberB = await request(app)
      .delete(`/api/v1/boards/${board1.id}/members/${memberBMembership.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removeMemberB.status).toBe(200);
    expect(removeMemberB.body.data).toMatchObject({
      deleted: true,
      id: memberBMembership.id,
      boardId: board1.id,
      userId: orgMemberB.user.id,
    });

    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${board1.id}`)
          .set('Authorization', `Bearer ${orgMemberB.token}`)
      ).status,
    ).toBe(403);

    // 7. Removing orgMemberA from organization cleans up their board memberships and revokes board access.
    const removeFromOrg = await request(app)
      .delete(`/api/v1/organizations/${orgA.id}/members/${orgMemberAMembership.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removeFromOrg.status).toBe(200);

    expect(
      await boardMembershipRepository.findByBoardAndUser(board1.id, orgMemberA.user.id),
    ).toBeNull();
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${board1.id}`)
          .set('Authorization', `Bearer ${orgMemberA.token}`)
      ).status,
    ).toBe(403);

    // 8. Deleting organization cascades deletion to its boards and board memberships.
    const delOrgRes = await request(app)
      .delete(`/api/v1/organizations/${orgA.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delOrgRes.status).toBe(200);
    expect(await boardMembershipRepository.findByBoardAndUser(board1.id, owner.user.id)).toBeNull();
  });

  it('prevents forged or mismatched AuthorizedContext bypasses in direct BoardService calls', async () => {
    const harness = createBoardTestHarness();
    const service = new BoardService({
      boardRepository: harness.boardRepository,
      boardMembershipRepository: harness.boardMembershipRepository,
      organizationRepository: harness.organizationRepository,
      organizationMembershipRepository: harness.orgMembershipRepository,
      userRepository: harness.userRepository,
      authorizationService: harness.authorizationService,
    });

    const owner = await harness.registerActor('svc_owner', 'svc.owner@example.com', 'Svc Owner');
    const org = await harness.createOrg(owner, 'Service Org');
    const board1 = await service.createBoard(owner.user, {
      organizationId: org.id,
      name: 'Board 1',
    });
    const board2 = await service.createBoard(owner.user, {
      organizationId: org.id,
      name: 'Board 2',
    });

    const ctxBoard1Read = await harness.authorizationService.authorizeBoard(owner.user, {
      boardId: board1.id,
      permission: PERMISSIONS.BOARD_READ,
    });

    // Cross-board context reuse is rejected.
    await expect(service.getBoard(owner.user, board2.id, ctxBoard1Read)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });

    // Cross-permission context reuse is rejected.
    await expect(
      service.updateBoard(owner.user, board1.id, { name: 'Hacked' }, ctxBoard1Read),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Forged context object is rejected.
    const forged = { ...ctxBoard1Read };
    await expect(service.getBoard(owner.user, board1.id, forged)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  });

  it('handles concurrent board member additions and removals deterministically without duplicates', async () => {
    const { app, registerActor, createOrg, addOrgMember } = createBoardTestHarness({
      yieldBeforeWrite: true,
    });

    const owner = await registerActor('conc_b_owner', 'conc.b.owner@example.com', 'Conc Owner');
    const admin2 = await registerActor('conc_b_admin2', 'conc.b.admin2@example.com', 'Conc Admin2');
    const target = await registerActor('conc_b_target', 'conc.b.target@example.com', 'Conc Target');

    const org = await createOrg(owner, 'Concurrency Org');
    await addOrgMember(owner, org.id, admin2.user.id, 'member');
    await addOrgMember(owner, org.id, target.user.id, 'member');

    const board = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: org.id, name: 'Race Board' })
    ).body.data as BoardSummary;

    await request(app)
      .post(`/api/v1/boards/${board.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: admin2.user.id, role: 'admin' });

    const concurrentAdds = await Promise.all([
      request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: target.user.id, role: 'member' }),
      request(app)
        .post(`/api/v1/boards/${board.id}/members`)
        .set('Authorization', `Bearer ${admin2.token}`)
        .send({ userId: target.user.id, role: 'viewer' }),
    ]);

    expect(concurrentAdds.map((r) => r.status).sort()).toEqual([201, 409]);
    const addedTarget = concurrentAdds.find((r) => r.status === 201)!.body.data as BoardMemberDto;

    const concurrentDeletes = await Promise.all([
      request(app)
        .delete(`/api/v1/boards/${board.id}/members/${addedTarget.id}`)
        .set('Authorization', `Bearer ${owner.token}`),
      request(app)
        .delete(`/api/v1/boards/${board.id}/members/${addedTarget.id}`)
        .set('Authorization', `Bearer ${admin2.token}`),
    ]);

    const deleteStatuses = concurrentDeletes.map((r) => r.status).sort();
    expect(deleteStatuses[0]).toBe(200);
    expect([403, 404]).toContain(deleteStatuses[1]);
  });
});
