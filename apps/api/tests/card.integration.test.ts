import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type {
  BoardSummary,
  Card,
  CardDetailDto,
  List,
  OrganizationSummary,
  User,
} from '@trello/types';
import { createApp } from '../src/app.js';
import { AuthorizationService, PERMISSIONS } from '../src/authorization/index.js';
import { CardService } from '../src/modules/cards/index.js';
import {
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from './helpers/in-memory-auth-repositories.js';
import {
  InMemoryBoardMembershipStore,
  InMemoryBoardStore,
} from './helpers/in-memory-board-repositories.js';
import { InMemoryCardStore } from './helpers/in-memory-card-repositories.js';
import { InMemoryListStore } from './helpers/in-memory-list-repositories.js';
import {
  InMemoryOrganizationMembershipStore,
  InMemoryOrganizationStore,
} from './helpers/in-memory-organization-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

function createCardTestHarness(
  options: {
    onListDeletedOverride?: (listId: string) => Promise<unknown>;
    onBoardDeletedOverride?: (boardId: string) => Promise<unknown>;
    onOrganizationDeletedOverride?: (orgId: string) => Promise<unknown>;
  } = {},
) {
  const userRepository = new InMemoryUserRepository();
  const refreshTokenRepository = new InMemoryRefreshTokenRepository();
  const organizationMembershipRepository = new InMemoryOrganizationMembershipStore({
    userRepository,
  });
  const organizationRepository = new InMemoryOrganizationStore(organizationMembershipRepository);
  const boardMembershipRepository = new InMemoryBoardMembershipStore({
    userRepository,
  });
  const boardRepository = new InMemoryBoardStore(
    boardMembershipRepository,
    organizationMembershipRepository,
  );
  const listRepository = new InMemoryListStore();
  const cardRepository = new InMemoryCardStore({
    listStore: listRepository,
    userStore: userRepository,
  });

  const authorizationService = new AuthorizationService({
    organizationRepository,
    organizationMembershipRepository,
    boardRepository,
    boardMembershipRepository,
    listRepository,
    cardRepository,
  });

  const config = createTestConfig({
    BCRYPT_SALT_ROUNDS: '4',
    JWT_ISSUER: 'trello-api',
    JWT_AUDIENCE: 'trello-web',
  });
  const app = createApp({
    config,
    authRateLimit: { windowMs: 60_000, limit: 300 },
    authorizationService,
    auth: { userRepository, refreshTokenRepository },
    organizations: {
      organizationRepository,
      organizationMembershipRepository,
      authorizationService,
      onOrganizationDeleted: options.onOrganizationDeletedOverride,
    },
    members: {
      organizationRepository,
      organizationMembershipRepository,
      userRepository,
      authorizationService,
    },
    boards: {
      boardRepository,
      boardMembershipRepository,
      organizationRepository,
      organizationMembershipRepository,
      userRepository,
      authorizationService,
      onBoardDeleted: options.onBoardDeletedOverride,
    },
    lists: {
      listRepository,
      boardRepository,
      boardMembershipRepository,
      organizationRepository,
      organizationMembershipRepository,
      authorizationService,
      onListDeleted: options.onListDeletedOverride,
    },
    cards: {
      cardRepository,
      listRepository,
      boardRepository,
      boardMembershipRepository,
      organizationRepository,
      organizationMembershipRepository,
      authorizationService,
    },
  });

  return {
    app,
    organizationRepository,
    organizationMembershipRepository,
    boardRepository,
    boardMembershipRepository,
    listRepository,
    cardRepository,
    authorizationService,
  };
}

interface AuthUser {
  user: User;
  token: string;
}

async function registerUser(
  app: ReturnType<typeof createApp>,
  input: { username: string; email: string; name: string },
): Promise<AuthUser> {
  const res = await request(app).post('/api/v1/auth/register').send({
    username: input.username,
    email: input.email,
    name: input.name,
    password: 'StrongPassword123!',
  });
  expect(res.status).toBe(201);
  return {
    user: res.body.data.user as User,
    token: res.body.data.accessToken as string,
  };
}

describe('Cards API, filtering, movement, authorization, and cascades', () => {
  it('supports Card CRUD, explicit/auto positioning, filtering, search, same-list & cross-list move, archive/restore, and delete compaction', async () => {
    const { app } = createCardTestHarness();
    const owner = await registerUser(app, {
      username: 'card_owner',
      email: 'card.owner@example.com',
      name: 'Card Owner',
    });
    const member = await registerUser(app, {
      username: 'card_member',
      email: 'card.member@example.com',
      name: 'Card Member',
    });

    const org = (
      await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Cards Org' })
    ).body.data as OrganizationSummary;

    await request(app)
      .post(`/api/v1/organizations/${org.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: member.user.id, role: 'member' });

    const board = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: org.id, name: 'Cards Board' })
    ).body.data as BoardSummary;

    const listTodo = (
      await request(app)
        .post(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'To Do' })
    ).body.data as List;

    const listDoing = (
      await request(app)
        .post(`/api/v1/boards/${board.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Doing' })
    ).body.data as List;

    // Create cards with auto and explicit positions; client-supplied boardId/organizationId ignored.
    const c1 = (
      await request(app)
        .post(`/api/v1/lists/${listTodo.id}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          title: '  First Task  ',
          description: 'Initial details',
          assigneeIds: [member.user.id],
          dueDate: '2026-12-20T10:00:00.000Z',
          boardId: '507f1f77bcf86cd799439099',
        })
    ).body.data as Card;
    expect(c1.position).toBe(0);
    expect(c1.boardId).toBe(board.id);
    expect(c1.organizationId).toBe(org.id);
    expect(c1.title).toBe('First Task');
    expect(c1.assigneeIds).toEqual([member.user.id]);

    const c2 = (
      await request(app)
        .post(`/api/v1/lists/${listTodo.id}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'Second Task' })
    ).body.data as Card;
    expect(c2.position).toBe(1);

    const c0 = (
      await request(app)
        .post(`/api/v1/lists/${listTodo.id}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'Urgent Zero', position: 0 })
    ).body.data as Card;
    expect(c0.position).toBe(0);

    // List cards in listTodo
    const listCardsRes = await request(app)
      .get(`/api/v1/lists/${listTodo.id}/cards`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(listCardsRes.status).toBe(200);
    expect(listCardsRes.body.data.map((c: Card) => [c.id, c.position])).toEqual([
      [c0.id, 0],
      [c1.id, 1],
      [c2.id, 2],
    ]);

    // Get card detail DTO with populated assignees
    const detailRes = await request(app)
      .get(`/api/v1/cards/${c1.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(detailRes.status).toBe(200);
    const detail = detailRes.body.data as CardDetailDto;
    expect(detail.assignees).toHaveLength(1);
    expect(detail.assignees[0]?.id).toBe(member.user.id);
    expect(detail.commentCount).toBe(0);

    // Update card & clear description with null
    const patchRes = await request(app)
      .patch(`/api/v1/cards/${c1.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Updated First', description: null, dueDate: null });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.title).toBe('Updated First');
    expect(patchRes.body.data.description).toBeUndefined();
    expect(patchRes.body.data.dueDate).toBeNull();

    // Same-list move: c2 (pos 2) -> pos 0
    const sameMoveRes = await request(app)
      .patch(`/api/v1/cards/${c2.id}/move`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetListId: listTodo.id, position: 0 });
    expect(sameMoveRes.status).toBe(200);
    expect(sameMoveRes.body.data.position).toBe(0);

    // Cross-list move: c1 (now pos 2 in listTodo) -> pos 0 in listDoing
    const crossMoveRes = await request(app)
      .patch(`/api/v1/cards/${c1.id}/move`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetListId: listDoing.id, position: 0 });
    expect(crossMoveRes.status).toBe(200);
    expect(crossMoveRes.body.data.listId).toBe(listDoing.id);
    expect(crossMoveRes.body.data.position).toBe(0);

    // Archive c0 and verify ?includeArchived=false vs ?includeArchived=true
    await request(app)
      .patch(`/api/v1/cards/${c0.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ isArchived: true });

    const activeBoardCards = await request(app)
      .get(`/api/v1/boards/${board.id}/cards`)
      .query({ includeArchived: 'false' })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(activeBoardCards.status).toBe(200);
    expect(activeBoardCards.body.data.map((c: Card) => c.id).sort()).toEqual([c1.id, c2.id].sort());

    const allBoardCards = await request(app)
      .get(`/api/v1/boards/${board.id}/cards`)
      .query({ includeArchived: 'true', assigneeId: member.user.id, search: 'Updated' })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(allBoardCards.status).toBe(200);
    expect(allBoardCards.body.data.map((c: Card) => c.id)).toEqual([c1.id]);

    // Delete c2 and verify compaction in listTodo (c0 moves from 1 to 0)
    const delRes = await request(app)
      .delete(`/api/v1/cards/${c2.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.status).toBe(200);
    const todoAfterDel = await request(app)
      .get(`/api/v1/lists/${listTodo.id}/cards`)
      .query({ includeArchived: 'true' })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(todoAfterDel.body.data.map((c: Card) => [c.id, c.position])).toEqual([[c0.id, 0]]);
  });

  it('enforces RBAC, viewer restrictions, assignee org membership, cross-board/org isolation, and forged AuthorizedContext rejection', async () => {
    const harness = createCardTestHarness();
    const { app, authorizationService, cardRepository } = harness;

    const owner = await registerUser(app, {
      username: 'auth_owner',
      email: 'auth.owner@example.com',
      name: 'Owner',
    });
    const member = await registerUser(app, {
      username: 'auth_member',
      email: 'auth.member@example.com',
      name: 'Member',
    });
    const boardViewer = await registerUser(app, {
      username: 'auth_bviewer',
      email: 'auth.bviewer@example.com',
      name: 'Board Viewer',
    });
    const orgViewer = await registerUser(app, {
      username: 'auth_oviewer',
      email: 'auth.oviewer@example.com',
      name: 'Org Viewer',
    });
    const orgOnly = await registerUser(app, {
      username: 'auth_orgonly',
      email: 'auth.orgonly@example.com',
      name: 'Org Only',
    });
    const outsider = await registerUser(app, {
      username: 'auth_outsider',
      email: 'auth.outsider@example.com',
      name: 'Outsider',
    });

    const orgA = (
      await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Org A' })
    ).body.data as OrganizationSummary;
    const orgB = (
      await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ name: 'Org B' })
    ).body.data as OrganizationSummary;

    const memberOrgDto = (
      await request(app)
        .post(`/api/v1/organizations/${orgA.id}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: member.user.id, role: 'member' })
    ).body.data as { id: string };
    await request(app)
      .post(`/api/v1/organizations/${orgA.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: boardViewer.user.id, role: 'member' });
    await request(app)
      .post(`/api/v1/organizations/${orgA.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgViewer.user.id, role: 'viewer' });
    await request(app)
      .post(`/api/v1/organizations/${orgA.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgOnly.user.id, role: 'member' });

    const boardA1 = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: orgA.id, name: 'Board A1' })
    ).body.data as BoardSummary;
    const boardA2 = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: orgA.id, name: 'Board A2' })
    ).body.data as BoardSummary;
    const boardB1 = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ organizationId: orgB.id, name: 'Board B1' })
    ).body.data as BoardSummary;

    await request(app)
      .post(`/api/v1/boards/${boardA1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: member.user.id, role: 'member' });
    await request(app)
      .post(`/api/v1/boards/${boardA1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: boardViewer.user.id, role: 'viewer' });
    await request(app)
      .post(`/api/v1/boards/${boardA1.id}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: orgViewer.user.id, role: 'viewer' });

    const listA1 = (
      await request(app)
        .post(`/api/v1/boards/${boardA1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'List A1' })
    ).body.data as List;
    const listA2 = (
      await request(app)
        .post(`/api/v1/boards/${boardA2.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'List A2' })
    ).body.data as List;
    const listB1 = (
      await request(app)
        .post(`/api/v1/boards/${boardB1.id}/lists`)
        .set('Authorization', `Bearer ${outsider.token}`)
        .send({ name: 'List B1' })
    ).body.data as List;

    // Board member can create card
    const cardRes = await request(app)
      .post(`/api/v1/lists/${listA1.id}/cards`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ title: 'Member Card', assigneeIds: [member.user.id] });
    expect(cardRes.status).toBe(201);
    const cardA1 = cardRes.body.data as Card;

    // Unauthenticated rejected
    expect((await request(app).get(`/api/v1/cards/${cardA1.id}`)).status).toBe(401);

    // Viewers can read but cannot create, update, move, assign, or delete
    for (const viewerToken of [boardViewer.token, orgViewer.token]) {
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${boardA1.id}/cards`)
            .set('Authorization', `Bearer ${viewerToken}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .get(`/api/v1/cards/${cardA1.id}`)
            .set('Authorization', `Bearer ${viewerToken}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/v1/lists/${listA1.id}/cards`)
            .set('Authorization', `Bearer ${viewerToken}`)
            .send({ title: 'Blocked' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${cardA1.id}`)
            .set('Authorization', `Bearer ${viewerToken}`)
            .send({ title: 'Blocked' })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${cardA1.id}/move`)
            .set('Authorization', `Bearer ${viewerToken}`)
            .send({ targetListId: listA1.id, position: 0 })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/v1/cards/${cardA1.id}`)
            .set('Authorization', `Bearer ${viewerToken}`)
        ).status,
      ).toBe(403);
    }

    // Org-only member (not board member) and outsider denied all access
    for (const deniedToken of [orgOnly.token, outsider.token]) {
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${boardA1.id}/cards`)
            .set('Authorization', `Bearer ${deniedToken}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/v1/cards/${cardA1.id}`)
            .set('Authorization', `Bearer ${deniedToken}`)
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .post(`/api/v1/lists/${listA1.id}/cards`)
            .set('Authorization', `Bearer ${deniedToken}`)
            .send({ title: 'Denied' })
        ).status,
      ).toBe(403);
    }

    // Cross-board & cross-org move rejected (403)
    expect(
      (
        await request(app)
          .patch(`/api/v1/cards/${cardA1.id}/move`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ targetListId: listA2.id, position: 0 })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/cards/${cardA1.id}/move`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ targetListId: listB1.id, position: 0 })
      ).status,
    ).toBe(403);

    // Cross-board listId filter on GET /boards/:boardId/cards rejected (403)
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardA1.id}/cards`)
          .query({ listId: listA2.id })
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(403);

    // Assignee outside organization rejected (403) on create and update
    expect(
      (
        await request(app)
          .post(`/api/v1/lists/${listA1.id}/cards`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ title: 'Bad Assignee', assigneeIds: [outsider.user.id] })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/cards/${cardA1.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ assigneeIds: [outsider.user.id] })
      ).status,
    ).toBe(403);

    // Removing org member pulls them from Card.assigneeIds and revokes access
    await request(app)
      .delete(`/api/v1/organizations/${orgA.id}/members/${memberOrgDto.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    const afterMemberRemoval = await cardRepository.findById(cardA1.id);
    expect(afterMemberRemoval?.assigneeIds).toEqual([]);
    expect(
      (
        await request(app)
          .get(`/api/v1/cards/${cardA1.id}`)
          .set('Authorization', `Bearer ${member.token}`)
      ).status,
    ).toBe(403);

    // Direct CardService forged/reused AuthorizedContext checks
    const cardService = new CardService({
      cardRepository,
      listRepository: harness.listRepository,
      authorizationService,
    });
    const ctxMove = await authorizationService.authorizeCard(owner.user, {
      permission: PERMISSIONS.CARD_MOVE,
      cardId: cardA1.id,
      targetListId: listA1.id,
    });
    const forged = JSON.parse(JSON.stringify(ctxMove)) as typeof ctxMove;
    await expect(
      cardService.moveCard(owner.user, cardA1.id, { targetListId: listA1.id, position: 0 }, forged),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    // Valid move context cannot bypass cross-board targetListId check in CardService
    await expect(
      cardService.moveCard(
        owner.user,
        cardA1.id,
        { targetListId: listA2.id, position: 0 },
        ctxMove,
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
  });

  it('executes list, board, and organization deletion cascades and surfaces cleanup failures', async () => {
    const { app, cardRepository } = createCardTestHarness();
    const owner = await registerUser(app, {
      username: 'cascade_owner',
      email: 'cascade.owner@example.com',
      name: 'Cascade Owner',
    });

    const org = (
      await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Cascade Org' })
    ).body.data as OrganizationSummary;
    const board1 = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: org.id, name: 'B1' })
    ).body.data as BoardSummary;
    const board2 = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: org.id, name: 'B2' })
    ).body.data as BoardSummary;
    const list1 = (
      await request(app)
        .post(`/api/v1/boards/${board1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'L1' })
    ).body.data as List;
    const list2 = (
      await request(app)
        .post(`/api/v1/boards/${board1.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'L2' })
    ).body.data as List;
    const list3 = (
      await request(app)
        .post(`/api/v1/boards/${board2.id}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'L3' })
    ).body.data as List;

    const card1 = (
      await request(app)
        .post(`/api/v1/lists/${list1.id}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'C1' })
    ).body.data as Card;
    const card2 = (
      await request(app)
        .post(`/api/v1/lists/${list2.id}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'C2' })
    ).body.data as Card;
    const card3 = (
      await request(app)
        .post(`/api/v1/lists/${list3.id}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'C3' })
    ).body.data as Card;

    // List deletion deletes list1's cards
    expect(
      (
        await request(app)
          .delete(`/api/v1/lists/${list1.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(200);
    expect(await cardRepository.findById(card1.id)).toBeNull();
    expect(await cardRepository.findById(card2.id)).not.toBeNull();

    // Board deletion deletes board1's cards
    expect(
      (
        await request(app)
          .delete(`/api/v1/boards/${board1.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(200);
    expect(await cardRepository.findById(card2.id)).toBeNull();
    expect(await cardRepository.findById(card3.id)).not.toBeNull();

    // Organization deletion deletes remaining cards
    expect(
      (
        await request(app)
          .delete(`/api/v1/organizations/${org.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(200);
    expect(await cardRepository.findById(card3.id)).toBeNull();

    // Failing child cleanup on list deletion and organization deletion surfaces 500 (never 200)
    const failingHarness = createCardTestHarness({
      onListDeletedOverride: vi.fn().mockRejectedValue(new Error('List card cleanup failed')),
      onOrganizationDeletedOverride: vi
        .fn()
        .mockRejectedValue(new Error('Org child cleanup failed')),
    });
    const owner2 = await registerUser(failingHarness.app, {
      username: 'fail_owner',
      email: 'fail.owner@example.com',
      name: 'Fail Owner',
    });
    const orgFail = (
      await request(failingHarness.app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${owner2.token}`)
        .send({ name: 'Fail Org' })
    ).body.data as OrganizationSummary;
    const boardFail = (
      await request(failingHarness.app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner2.token}`)
        .send({ organizationId: orgFail.id, name: 'Fail Board' })
    ).body.data as BoardSummary;
    const listFail = (
      await request(failingHarness.app)
        .post(`/api/v1/boards/${boardFail.id}/lists`)
        .set('Authorization', `Bearer ${owner2.token}`)
        .send({ name: 'Fail List' })
    ).body.data as List;

    const delListFail = await request(failingHarness.app)
      .delete(`/api/v1/lists/${listFail.id}`)
      .set('Authorization', `Bearer ${owner2.token}`);
    expect(delListFail.status).toBe(500);

    const delOrgFail = await request(failingHarness.app)
      .delete(`/api/v1/organizations/${orgFail.id}`)
      .set('Authorization', `Bearer ${owner2.token}`);
    expect(delOrgFail.status).toBe(500);
  });
});
