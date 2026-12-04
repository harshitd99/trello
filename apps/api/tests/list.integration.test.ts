import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { BoardSummary, List, OrganizationSummary, User } from '@trello/types';
import { createApp } from '../src/app.js';
import { AuthorizationService, PERMISSIONS } from '../src/authorization/index.js';
import { ListService, MongooseListRepository } from '../src/modules/lists/index.js';
import {
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from './helpers/in-memory-auth-repositories.js';
import {
  InMemoryBoardMembershipStore,
  InMemoryBoardStore,
} from './helpers/in-memory-board-repositories.js';
import { InMemoryListStore } from './helpers/in-memory-list-repositories.js';
import {
  InMemoryOrganizationMembershipStore,
  InMemoryOrganizationStore,
} from './helpers/in-memory-organization-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

interface TestActor {
  user: User;
  token: string;
}

function createListTestHarness(options: { yieldBeforeWrite?: boolean } = {}) {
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
  const listRepository = new InMemoryListStore({
    yieldBeforeWrite: options.yieldBeforeWrite,
  });

  const authorizationService = new AuthorizationService({
    organizationRepository,
    organizationMembershipRepository: orgMembershipRepository,
    boardRepository,
    boardMembershipRepository,
    listRepository,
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
      onOrganizationDeleted: async (orgId) => {
        await boardRepository.deleteByOrganizationCascade(orgId);
        await listRepository.deleteByOrganizationId(orgId);
      },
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
      onBoardDeleted: (boardId) => listRepository.deleteByBoardId(boardId),
    },
    lists: {
      listRepository,
      boardRepository,
      boardMembershipRepository,
      organizationRepository,
      organizationMembershipRepository: orgMembershipRepository,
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

  async function createOrg(actor: TestActor, name: string): Promise<OrganizationSummary> {
    const res = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ name });
    if (res.status !== 201) {
      throw new Error(`Failed to create org: ${res.status}`);
    }
    return res.body.data as OrganizationSummary;
  }

  async function addOrgMember(
    actor: TestActor,
    orgId: string,
    userId: string,
    role: 'admin' | 'member' | 'viewer',
  ) {
    const res = await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ userId, role });
    if (res.status !== 201) {
      throw new Error(`Failed to add org member: ${res.status}`);
    }
    return res.body.data as { id: string };
  }

  async function createBoard(
    actor: TestActor,
    organizationId: string,
    name: string,
  ): Promise<BoardSummary> {
    const res = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ organizationId, name });
    if (res.status !== 201) {
      throw new Error(`Failed to create board: ${res.status}`);
    }
    return res.body.data as BoardSummary;
  }

  async function addBoardMember(
    actor: TestActor,
    boardId: string,
    userId: string,
    role: 'admin' | 'member' | 'viewer',
  ) {
    const res = await request(app)
      .post(`/api/v1/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${actor.token}`)
      .send({ userId, role });
    if (res.status !== 201) {
      throw new Error(`Failed to add board member: ${res.status}`);
    }
    return res.body.data as { id: string };
  }

  return {
    app,
    boardRepository,
    orgMembershipRepository,
    boardMembershipRepository,
    listRepository,
    authorizationService,
    registerActor,
    createOrg,
    addOrgMember,
    createBoard,
    addBoardMember,
  };
}

describe('Lists API, ordering, authorization, concurrency, and Phase 8/9 security edge cases', () => {
  it('wires default MongooseListRepository with CRUD, ordering, and cascade methods', () => {
    const repo = new MongooseListRepository();
    expect(typeof repo.findById).toBe('function');
    expect(typeof repo.listByBoard).toBe('function');
    expect(typeof repo.createList).toBe('function');
    expect(typeof repo.updateList).toBe('function');
    expect(typeof repo.reorderLists).toBe('function');
    expect(typeof repo.deleteListCascade).toBe('function');
  });

  it('rejects unauthenticated requests with 401 and invalid payloads/params with 400', async () => {
    const { app, registerActor, createOrg, createBoard } = createListTestHarness();
    const boardId = new mongoose.Types.ObjectId().toHexString();
    const listId = new mongoose.Types.ObjectId().toHexString();

    const unauth = await Promise.all([
      request(app).get(`/api/v1/boards/${boardId}/lists`),
      request(app).post(`/api/v1/boards/${boardId}/lists`).send({ name: 'To Do' }),
      request(app)
        .patch(`/api/v1/boards/${boardId}/lists/reorder`)
        .send({ listIds: [listId] }),
      request(app).get(`/api/v1/lists/${listId}`),
      request(app).patch(`/api/v1/lists/${listId}`).send({ name: 'Updated' }),
      request(app).delete(`/api/v1/lists/${listId}`),
    ]);

    for (const res of unauth) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    }

    const owner = await registerActor('lval_owner', 'lval.owner@example.com', 'LVal Owner');
    const org = await createOrg(owner, 'List Validation Org');
    const board = await createBoard(owner, org.id, 'Board');

    expect(
      (
        await request(app)
          .get('/api/v1/boards/not-an-id/lists')
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ name: '   ' })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/api/v1/boards/${board.id}/lists`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ name: 'Bad Pos', position: -2 })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .patch(`/api/v1/boards/${board.id}/lists/reorder`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ listIds: [listId, listId] })
      ).status,
    ).toBe(400);

    const created = (
      await request(app)
        .post(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Valid' })
    ).body.data as List;

    expect(
      (
        await request(app)
          .patch(`/api/v1/lists/${created.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({})
      ).status,
    ).toBe(400);
  });

  it('supports list CRUD, explicit position insertion, reorder, archive filter, delete compaction, and cascades', async () => {
    const { app, registerActor, createOrg, createBoard, listRepository } = createListTestHarness();
    const owner = await registerActor('list_owner', 'list.owner@example.com', 'List Owner');
    const org = await createOrg(owner, 'Lists Org');
    const board1 = await createBoard(owner, org.id, 'Board One');
    const board2 = await createBoard(owner, org.id, 'Board Two');

    // Create 3 lists; 3rd list inserted at explicit position 1.
    const l0 = (
      await request(app)
        .post(`/api/v1/boards/${board1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          name: '  To Do  ',
          boardId: board2.id,
          organizationId: new mongoose.Types.ObjectId().toHexString(),
        })
    ).body.data as List;
    expect(l0).toMatchObject({
      boardId: board1.id,
      organizationId: org.id,
      name: 'To Do',
      position: 0,
      isArchived: false,
    });

    const l1 = (
      await request(app)
        .post(`/api/v1/boards/${board1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Done' })
    ).body.data as List;
    expect(l1.position).toBe(1);

    const lMid = (
      await request(app)
        .post(`/api/v1/boards/${board1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'In Progress', position: 1 })
    ).body.data as List;
    expect(lMid.position).toBe(1);

    // Retrieve lists ordered by position.
    const listRes = await request(app)
      .get(`/api/v1/boards/${board1.id}/lists`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(listRes.status).toBe(200);
    expect((listRes.body.data as List[]).map((l) => [l.name, l.position])).toEqual([
      ['To Do', 0],
      ['In Progress', 1],
      ['Done', 2],
    ]);

    // Get single list.
    const singleRes = await request(app)
      .get(`/api/v1/lists/${lMid.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(singleRes.status).toBe(200);
    expect(singleRes.body.data.id).toBe(lMid.id);

    // Update name and reposition via PATCH /lists/:listId.
    const patchRes = await request(app)
      .patch(`/api/v1/lists/${l1.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Completed', position: 0 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data).toMatchObject({ name: 'Completed', position: 0 });

    // Reorder via PATCH /boards/:boardId/lists/reorder.
    const reorderRes = await request(app)
      .patch(`/api/v1/boards/${board1.id}/lists/reorder`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ listIds: [l0.id, lMid.id, l1.id] });
    expect(reorderRes.status).toBe(200);
    expect((reorderRes.body.data as List[]).map((l) => [l.id, l.position])).toEqual([
      [l0.id, 0],
      [lMid.id, 1],
      [l1.id, 2],
    ]);

    // Archive lMid; default GET hides archived, includeArchived=true shows it.
    await request(app)
      .patch(`/api/v1/lists/${lMid.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ isArchived: true });

    const activeOnly = await request(app)
      .get(`/api/v1/boards/${board1.id}/lists?includeArchived=false`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect((activeOnly.body.data as List[]).map((l) => l.id)).toEqual([l0.id, l1.id]);

    const withArchived = await request(app)
      .get(`/api/v1/boards/${board1.id}/lists?includeArchived=true`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(withArchived.body.data).toHaveLength(3);

    // Delete l0 compacts remaining positions.
    const delRes = await request(app)
      .delete(`/api/v1/lists/${l0.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({
      deleted: true,
      id: l0.id,
      boardId: board1.id,
      organizationId: org.id,
    });

    const afterDel = await request(app)
      .get(`/api/v1/boards/${board1.id}/lists?includeArchived=true`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect((afterDel.body.data as List[]).map((l) => [l.id, l.position])).toEqual([
      [lMid.id, 0],
      [l1.id, 1],
    ]);

    // Deleting board1 cleans up its lists.
    await request(app)
      .delete(`/api/v1/boards/${board1.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(await listRepository.findById(l1.id)).toBeNull();

    // Create list on board2, then delete organization cleans up board2 lists.
    const b2List = (
      await request(app)
        .post(`/api/v1/boards/${board2.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'B2 List' })
    ).body.data as List;
    await request(app)
      .delete(`/api/v1/organizations/${org.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(await listRepository.findById(b2List.id)).toBeNull();
  });

  it('enforces list authorization, cross-board IDOR protection, org-viewer blocks, and membership removal revocation', async () => {
    const {
      app,
      orgMembershipRepository,
      boardMembershipRepository,
      registerActor,
      createOrg,
      addOrgMember,
      createBoard,
      addBoardMember,
    } = createListTestHarness();

    const owner = await registerActor('lsec_owner', 'lsec.owner@example.com', 'LSec Owner');
    const boardMember = await registerActor(
      'lsec_member',
      'lsec.member@example.com',
      'LSec Member',
    );
    const boardViewer = await registerActor('lsec_bview', 'lsec.bview@example.com', 'LSec BView');
    const orgViewer = await registerActor('lsec_oview', 'lsec.oview@example.com', 'LSec OView');
    const nonBoardMember = await registerActor(
      'lsec_nonboard',
      'lsec.nonboard@example.com',
      'LSec NonBoard',
    );
    const outsider = await registerActor('lsec_out', 'lsec.out@example.com', 'LSec Outsider');

    const orgA = await createOrg(owner, 'Sec Org A');
    const orgB = await createOrg(outsider, 'Sec Org B');

    const bmOrgMembership = await addOrgMember(owner, orgA.id, boardMember.user.id, 'member');
    await addOrgMember(owner, orgA.id, boardViewer.user.id, 'member');
    await addOrgMember(owner, orgA.id, orgViewer.user.id, 'viewer');
    await addOrgMember(owner, orgA.id, nonBoardMember.user.id, 'member');

    const boardA1 = await createBoard(owner, orgA.id, 'Board A1');
    const boardA2 = await createBoard(owner, orgA.id, 'Board A2');
    const boardB1 = await createBoard(outsider, orgB.id, 'Board B1');

    const boardMemberRecord = await addBoardMember(
      owner,
      boardA1.id,
      boardMember.user.id,
      'member',
    );
    await addBoardMember(owner, boardA1.id, boardViewer.user.id, 'viewer');
    await addBoardMember(owner, boardA1.id, orgViewer.user.id, 'viewer');

    // Also simulate a misconfigured stale/elevated boardMembership for orgViewer to verify policy defense-in-depth!
    const orgViewerBm = (await boardMembershipRepository.findByBoardAndUser(
      boardA1.id,
      orgViewer.user.id,
    ))!;
    boardMembershipRepository.seed({ ...orgViewerBm, role: 'admin' });

    const listA1 = (
      await request(app)
        .post(`/api/v1/boards/${boardA1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'A1 List 1' })
    ).body.data as List;
    const listA1Second = (
      await request(app)
        .post(`/api/v1/boards/${boardA1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'A1 List 2' })
    ).body.data as List;
    const listA2 = (
      await request(app)
        .post(`/api/v1/boards/${boardA2.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'A2 List' })
    ).body.data as List;
    const listB1 = (
      await request(app)
        .post(`/api/v1/boards/${boardB1.id}/lists`)
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ name: 'B1 List' })
    ).body.data as List;

    // 1. Board member can read, create, update, reorder, and delete on boardA1.
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardA1.id}/lists`)
          .set('Authorization', `Bearer ${boardMember.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/v1/lists/${listA1.id}`)
          .set('Authorization', `Bearer ${boardMember.token}`)
          .send({ name: 'Renamed by Member' })
      ).status,
    ).toBe(200);

    // 2. Board viewer can read, cannot create/update/reorder/delete (403).
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardA1.id}/lists`)
          .set('Authorization', `Bearer ${boardViewer.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/v1/boards/${boardA1.id}/lists`)
          .set('Authorization', `Bearer ${boardViewer.token}`)
          .send({ name: 'Denied' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/lists/${listA1.id}`)
          .set('Authorization', `Bearer ${boardViewer.token}`)
          .send({ name: 'Denied' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/boards/${boardA1.id}/lists/reorder`)
          .set('Authorization', `Bearer ${boardViewer.token}`)
          .send({ listIds: [listA1Second.id, listA1.id] })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/lists/${listA1.id}`)
          .set('Authorization', `Bearer ${boardViewer.token}`)
      ).status,
    ).toBe(403);

    // 3. Org viewer (even with misconfigured admin board membership) cannot mutate any list (403).
    expect(
      (
        await request(app)
          .get(`/api/v1/lists/${listA1.id}`)
          .set('Authorization', `Bearer ${orgViewer.token}`)
      ).status,
    ).toBe(200);
    for (const mutReq of [
      request(app)
        .post(`/api/v1/boards/${boardA1.id}/lists`)
        .set('Authorization', `Bearer ${orgViewer.token}`)
        .send({ name: 'Viewer Create' }),
      request(app)
        .patch(`/api/v1/lists/${listA1.id}`)
        .set('Authorization', `Bearer ${orgViewer.token}`)
        .send({ name: 'Viewer Update' }),
      request(app)
        .patch(`/api/v1/boards/${boardA1.id}/lists/reorder`)
        .set('Authorization', `Bearer ${orgViewer.token}`)
        .send({ listIds: [listA1Second.id, listA1.id] }),
      request(app)
        .delete(`/api/v1/lists/${listA1.id}`)
        .set('Authorization', `Bearer ${orgViewer.token}`),
    ]) {
      expect((await mutReq).status).toBe(403);
    }

    // 4. Org member NOT on boardA1 and outsider from orgB are denied all list operations (403).
    for (const token of [nonBoardMember.token, outsider.token]) {
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${boardA1.id}/lists`)
            .set('Authorization', `Bearer ${token}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/boards/${boardA1.id}/lists`)
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Denied Create' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/boards/${boardA1.id}/lists/reorder`)
            .set('Authorization', `Bearer ${token}`)
            .send({ listIds: [listA1Second.id, listA1.id] })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/lists/${listA1.id}`)
            .set('Authorization', `Bearer ${token}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/lists/${listA1.id}`)
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Denied Patch' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/v1/lists/${listA1.id}`)
            .set('Authorization', `Bearer ${token}`)
        ).status,
      ).toBe(403);
    }

    // 5. Cross-board IDOR in reorder: supplying listA2 or listB1 for boardA1 is rejected (403) inside AuthorizationService.
    expect(
      (
        await request(app)
          .patch(`/api/v1/boards/${boardA1.id}/lists/reorder`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ listIds: [listA1.id, listA2.id] })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/boards/${boardA1.id}/lists/reorder`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ listIds: [listA1.id, listB1.id] })
      ).status,
    ).toBe(403);

    // 5b. Board-level demotion to viewer & board membership removal immediately revoke List mutations.
    const demoteRes = await request(app)
      .patch(`/api/v1/boards/${boardA1.id}/members/${boardMemberRecord.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ role: 'viewer' });
    expect(demoteRes.status).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardA1.id}/lists`)
          .set('Authorization', `Bearer ${boardMember.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/v1/boards/${boardA1.id}/lists`)
          .set('Authorization', `Bearer ${boardMember.token}`)
          .send({ name: 'Denied After Board Demotion' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/lists/${listA1.id}`)
          .set('Authorization', `Bearer ${boardMember.token}`)
          .send({ name: 'Denied After Board Demotion' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/lists/${listA1.id}`)
          .set('Authorization', `Bearer ${boardMember.token}`)
      ).status,
    ).toBe(403);

    const removeBoardMemberRes = await request(app)
      .delete(`/api/v1/boards/${boardA1.id}/members/${boardMemberRecord.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(removeBoardMemberRes.status).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardA1.id}/lists`)
          .set('Authorization', `Bearer ${boardMember.token}`)
      ).status,
    ).toBe(403);

    // Re-add boardMember before testing stale BoardMembership after org membership removal.
    const restoredBoardMemberRecord = await addBoardMember(
      owner,
      boardA1.id,
      boardMember.user.id,
      'member',
    );

    // 6. Stale BoardMembership without OrganizationMembership cannot access lists!
    await orgMembershipRepository.removeMember({
      organizationId: orgA.id,
      memberId: bmOrgMembership.id,
      allowedCurrentRoles: ['member'],
      excludedUserIds: [],
    });
    // Even if restoredBoardMemberRecord still existed in boardMembershipRepository:
    expect(await boardMembershipRepository.findById(restoredBoardMemberRecord.id)).not.toBeNull();
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardA1.id}/lists`)
          .set('Authorization', `Bearer ${boardMember.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/lists/${listA1.id}`)
          .set('Authorization', `Bearer ${boardMember.token}`)
          .send({ name: 'Bypass' })
      ).status,
    ).toBe(403);
  });

  it('handles simultaneous list creation, reorder, deletion races, and simultaneous membership revocation cleanly', async () => {
    const { app, registerActor, createOrg, addOrgMember, createBoard, addBoardMember } =
      createListTestHarness({ yieldBeforeWrite: true });

    const owner = await registerActor('lrace_owner', 'lrace.owner@example.com', 'LRace Owner');
    const member = await registerActor('lrace_member', 'lrace.member@example.com', 'LRace Member');
    const org = await createOrg(owner, 'Race Org');
    await addOrgMember(owner, org.id, member.user.id, 'member');
    const board = await createBoard(owner, org.id, 'Race Board');
    await addBoardMember(owner, board.id, member.user.id, 'member');

    // 1. Concurrent list creations produce unique contiguous positions.
    const creates = await Promise.all([
      request(app)
        .post(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'List A' }),
      request(app)
        .post(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ name: 'List B' }),
      request(app)
        .post(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'List C' }),
    ]);

    expect(creates.every((r) => r.status === 201)).toBe(true);
    const createdLists = creates.map((r) => r.body.data as List);
    const positions = createdLists.map((l) => l.position).sort((a, b) => a - b);
    expect(positions).toEqual([0, 1, 2]);

    // 2. Concurrent reorder vs delete of a list: reorder fails with 404/409 or succeeds cleanly without corruption.
    const [delRes, reorderRes] = await Promise.all([
      request(app)
        .delete(`/api/v1/lists/${createdLists[0]!.id}`)
        .set('Authorization', `Bearer ${owner.token}`),
      request(app)
        .patch(`/api/v1/boards/${board.id}/lists/reorder`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ listIds: [createdLists[2]!.id, createdLists[1]!.id, createdLists[0]!.id] }),
    ]);

    expect(delRes.status).toBe(200);
    expect([200, 404, 409]).toContain(reorderRes.status);

    const remaining = (
      await request(app)
        .get(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
    ).body.data as List[];
    expect(remaining.map((l) => l.position)).toEqual([0, 1]);

    // 3. Deterministic barrier-based concurrent org role downgrade and membership removal during in-flight List operations.
    const {
      app: raceApp,
      listRepository: raceListRepo,
      orgMembershipRepository: raceOrgMemRepo,
      registerActor: raceRegister,
      createOrg: raceCreateOrg,
      addOrgMember: raceAddOrgMember,
      createBoard: raceCreateBoard,
      addBoardMember: raceAddBoardMember,
    } = createListTestHarness({ yieldBeforeWrite: true });

    const rOwner = await raceRegister('b_owner', 'b.owner@example.com', 'B Owner');
    const rMember = await raceRegister('b_member', 'b.member@example.com', 'B Member');
    const rMember2 = await raceRegister('b_member2', 'b.member2@example.com', 'B Member 2');
    const rOrg = await raceCreateOrg(rOwner, 'Barrier Org');
    const rOrgMem1 = await raceAddOrgMember(rOwner, rOrg.id, rMember.user.id, 'member');
    const rOrgMem2 = await raceAddOrgMember(rOwner, rOrg.id, rMember2.user.id, 'member');
    const rBoard = await raceCreateBoard(rOwner, rOrg.id, 'Barrier Board');
    const rBoardMem1 = await raceAddBoardMember(rOwner, rBoard.id, rMember.user.id, 'member');
    await raceAddBoardMember(rOwner, rBoard.id, rMember2.user.id, 'member');

    const seededList = (
      await request(raceApp)
        .post(`/api/v1/boards/${rBoard.id}/lists`)
        .set('Authorization', `Bearer ${rOwner.token}`)
        .send({ name: 'Existing' })
    ).body.data as List;

    // 3a. Pause rMember's in-flight POST /lists before authorization loads org membership,
    // downgrade org role to viewer, then resume -> deterministically 403.
    const origOrgLookup = raceOrgMemRepo.findByOrganizationAndUser.bind(raceOrgMemRepo);
    let pauseDowngrade = true;
    let enteredDowngrade!: () => void;
    const downgradeEnteredPromise = new Promise<void>((resolve) => {
      enteredDowngrade = resolve;
    });
    let releaseDowngrade!: () => void;
    const downgradeReleasePromise = new Promise<void>((resolve) => {
      releaseDowngrade = resolve;
    });

    raceOrgMemRepo.findByOrganizationAndUser = async (organizationId, userId) => {
      if (pauseDowngrade && userId === rMember.user.id) {
        pauseDowngrade = false;
        enteredDowngrade();
        await downgradeReleasePromise;
      }
      return origOrgLookup(organizationId, userId);
    };

    const inFlightCreatePromise = request(raceApp)
      .post(`/api/v1/boards/${rBoard.id}/lists`)
      .set('Authorization', `Bearer ${rMember.token}`)
      .send({ name: 'Blocked Mid-Flight' })
      .then((res) => res);

    await downgradeEnteredPromise;
    const downgradeRes = await request(raceApp)
      .patch(`/api/v1/organizations/${rOrg.id}/members/${rOrgMem1.id}`)
      .set('Authorization', `Bearer ${rOwner.token}`)
      .send({ role: 'viewer' });
    expect(downgradeRes.status).toBe(200);
    releaseDowngrade();

    const inFlightCreateRes = await inFlightCreatePromise;
    expect(inFlightCreateRes.status).toBe(403);

    // 3b. Pause rMember2's in-flight PATCH /lists/:id at list lookup before membership checks,
    // remove org membership completely, then resume -> deterministically 403.
    const origListFindById = raceListRepo.findById.bind(raceListRepo);
    let pauseRemoval = true;
    let enteredRemoval!: () => void;
    const removalEnteredPromise = new Promise<void>((resolve) => {
      enteredRemoval = resolve;
    });
    let releaseRemoval!: () => void;
    const removalReleasePromise = new Promise<void>((resolve) => {
      releaseRemoval = resolve;
    });

    raceListRepo.findById = async (listId) => {
      if (pauseRemoval) {
        pauseRemoval = false;
        enteredRemoval();
        await removalReleasePromise;
      }
      return origListFindById(listId);
    };

    const inFlightPatchPromise = request(raceApp)
      .patch(`/api/v1/lists/${seededList.id}`)
      .set('Authorization', `Bearer ${rMember2.token}`)
      .send({ name: 'Removed Mid-Flight' })
      .then((res) => res);

    await removalEnteredPromise;
    const orgRemoveRes = await request(raceApp)
      .delete(`/api/v1/organizations/${rOrg.id}/members/${rOrgMem2.id}`)
      .set('Authorization', `Bearer ${rOwner.token}`);
    expect(orgRemoveRes.status).toBe(200);
    releaseRemoval();

    const inFlightPatchRes = await inFlightPatchPromise;
    expect(inFlightPatchRes.status).toBe(403);

    // 3c. Also verify board-member removal revokes an in-flight GET /lists/:id deterministically.
    await request(raceApp)
      .patch(`/api/v1/organizations/${rOrg.id}/members/${rOrgMem1.id}`)
      .set('Authorization', `Bearer ${rOwner.token}`)
      .send({ role: 'member' });
    pauseRemoval = true;
    let enteredBoardRemoval!: () => void;
    const boardRemovalEnteredPromise = new Promise<void>((resolve) => {
      enteredBoardRemoval = resolve;
    });
    let releaseBoardRemoval!: () => void;
    const boardRemovalReleasePromise = new Promise<void>((resolve) => {
      releaseBoardRemoval = resolve;
    });
    raceListRepo.findById = async (listId) => {
      if (pauseRemoval) {
        pauseRemoval = false;
        enteredBoardRemoval();
        await boardRemovalReleasePromise;
      }
      return origListFindById(listId);
    };

    const inFlightGetPromise = request(raceApp)
      .get(`/api/v1/lists/${seededList.id}`)
      .set('Authorization', `Bearer ${rMember.token}`)
      .then((res) => res);

    await boardRemovalEnteredPromise;
    const boardRemoveRes = await request(raceApp)
      .delete(`/api/v1/boards/${rBoard.id}/members/${rBoardMem1.id}`)
      .set('Authorization', `Bearer ${rOwner.token}`);
    expect(boardRemoveRes.status).toBe(200);
    releaseBoardRemoval();

    const inFlightGetRes = await inFlightGetPromise;
    expect(inFlightGetRes.status).toBe(403);
  });

  it('rejects forged or mismatched AuthorizedContext in direct ListService calls across all methods', async () => {
    const harness = createListTestHarness();
    const service = new ListService({
      listRepository: harness.listRepository,
      authorizationService: harness.authorizationService,
    });

    const owner = await harness.registerActor('lsvc_owner', 'lsvc.owner@example.com', 'LSvc Owner');
    const other = await harness.registerActor('lsvc_other', 'lsvc.other@example.com', 'LSvc Other');
    const org = await harness.createOrg(owner, 'Service Org');
    await harness.addOrgMember(owner, org.id, other.user.id, 'admin');
    const board1 = await harness.createBoard(owner, org.id, 'Board 1');
    const board2 = await harness.createBoard(owner, org.id, 'Board 2');
    await harness.addBoardMember(owner, board1.id, other.user.id, 'admin');

    const list1 = await service.createList(owner.user, board1.id, { name: 'L1' });
    const list2 = await service.createList(owner.user, board2.id, { name: 'L2' });

    const ctxBoard1Read = await harness.authorizationService.authorizeBoard(owner.user, {
      boardId: board1.id,
      permission: PERMISSIONS.LIST_READ,
    });
    const ctxBoard1Update = await harness.authorizationService.authorizeBoard(owner.user, {
      boardId: board1.id,
      permission: PERMISSIONS.LIST_UPDATE,
    });
    const ctxList1Read = await harness.authorizationService.authorizeList(owner.user, {
      permission: PERMISSIONS.LIST_READ,
      listId: list1.id,
    });
    const ctxList1Delete = await harness.authorizationService.authorizeList(owner.user, {
      permission: PERMISSIONS.LIST_DELETE,
      listId: list1.id,
    });
    const forgedUnminted = JSON.parse(JSON.stringify(ctxBoard1Read)) as typeof ctxBoard1Read;

    // listBoardLists
    await expect(
      service.listBoardLists(owner.user, board2.id, {}, ctxBoard1Read),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.listBoardLists(owner.user, board1.id, {}, ctxBoard1Update),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.listBoardLists(other.user, board1.id, {}, ctxBoard1Read),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.listBoardLists(owner.user, board1.id, {}, forgedUnminted),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // getList
    await expect(service.getList(owner.user, list2.id, ctxList1Read)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    await expect(service.getList(other.user, list1.id, ctxList1Read)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    await expect(service.getList(owner.user, list1.id, { ...ctxList1Read })).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });

    // createList
    await expect(
      service.createList(owner.user, board2.id, { name: 'Bad' }, ctxBoard1Read),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.createList(owner.user, board1.id, { name: 'Bad' }, ctxBoard1Read),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.createList(other.user, board1.id, { name: 'Bad' }, ctxBoard1Update),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.createList(owner.user, board1.id, { name: 'Bad' }, forgedUnminted),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // updateList
    await expect(
      service.updateList(owner.user, list1.id, { name: 'Hacked' }, ctxList1Read),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.updateList(owner.user, list2.id, { name: 'Hacked' }, ctxList1Delete),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.updateList(other.user, list1.id, { name: 'Hacked' }, ctxList1Delete),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // reorderLists
    await expect(
      service.reorderLists(owner.user, board2.id, { listIds: [list2.id] }, ctxBoard1Update),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.reorderLists(owner.user, board1.id, { listIds: [list1.id] }, ctxBoard1Read),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.reorderLists(other.user, board1.id, { listIds: [list1.id] }, ctxBoard1Update),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    await expect(
      service.reorderLists(owner.user, board1.id, { listIds: [list1.id] }, { ...ctxBoard1Update }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    // Cross-board listId supplied with valid board1 context is rejected by AuthorizationService.
    await expect(
      service.reorderLists(
        owner.user,
        board1.id,
        { listIds: [list1.id, list2.id] },
        ctxBoard1Update,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // deleteList
    await expect(service.deleteList(owner.user, list2.id, ctxList1Delete)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    await expect(service.deleteList(owner.user, list1.id, ctxList1Read)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    await expect(service.deleteList(other.user, list1.id, ctxList1Delete)).rejects.toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
    await expect(
      service.deleteList(owner.user, list1.id, { ...ctxList1Delete }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });
});
