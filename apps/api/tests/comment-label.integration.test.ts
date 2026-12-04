import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { CardDetailDto, CommentDto, Label } from '@trello/types';
import { createApp } from '../src/app.js';
import {
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from './helpers/in-memory-auth-repositories.js';
import {
  InMemoryBoardMembershipStore,
  InMemoryBoardStore,
} from './helpers/in-memory-board-repositories.js';
import { InMemoryCardStore } from './helpers/in-memory-card-repositories.js';
import {
  InMemoryCommentStore,
  InMemoryLabelStore,
} from './helpers/in-memory-comment-label-repositories.js';
import { InMemoryListStore } from './helpers/in-memory-list-repositories.js';
import {
  InMemoryOrganizationMembershipStore,
  InMemoryOrganizationStore,
} from './helpers/in-memory-organization-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

function createCommentLabelTestApp() {
  const userStore = new InMemoryUserRepository();
  const refreshTokenStore = new InMemoryRefreshTokenRepository();
  const orgMemberStore = new InMemoryOrganizationMembershipStore({ userRepository: userStore });
  const orgStore = new InMemoryOrganizationStore(orgMemberStore);
  const boardMemberStore = new InMemoryBoardMembershipStore({ userRepository: userStore });
  const boardStore = new InMemoryBoardStore(boardMemberStore, orgMemberStore);
  const listStore = new InMemoryListStore();
  const cardStore = new InMemoryCardStore({ listStore, userStore });
  const commentStore = new InMemoryCommentStore({ cardStore, userStore });
  const labelStore = new InMemoryLabelStore({ boardStore });
  cardStore.attachStores({ labelStore, commentStore });

  const app = createApp({
    config: createTestConfig(),
    rateLimit: { windowMs: 60_000, limit: 1000 },
    authRateLimit: { windowMs: 60_000, limit: 1000 },
    auth: {
      userRepository: userStore,
      refreshTokenRepository: refreshTokenStore,
    },
    organizations: {
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
    },
    members: {
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
      userRepository: userStore,
    },
    boards: {
      boardRepository: boardStore,
      boardMembershipRepository: boardMemberStore,
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
      userRepository: userStore,
    },
    lists: {
      listRepository: listStore,
      boardRepository: boardStore,
      boardMembershipRepository: boardMemberStore,
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
    },
    cards: {
      cardRepository: cardStore,
      listRepository: listStore,
      labelRepository: labelStore,
      boardRepository: boardStore,
      boardMembershipRepository: boardMemberStore,
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
    },
    comments: {
      commentRepository: commentStore,
      cardRepository: cardStore,
      listRepository: listStore,
      boardRepository: boardStore,
      boardMembershipRepository: boardMemberStore,
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
    },
    labels: {
      labelRepository: labelStore,
      cardRepository: cardStore,
      listRepository: listStore,
      boardRepository: boardStore,
      boardMembershipRepository: boardMemberStore,
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
    },
  });

  return { app, userStore, commentStore, labelStore };
}

async function signup(
  app: ReturnType<typeof createApp>,
  email: string,
  username: string,
  name: string,
) {
  const res = await request(app).post('/api/v1/auth/register').send({
    email,
    username,
    name,
    password: 'Password123!',
  });
  expect(res.status).toBe(201);
  return {
    token: res.body.data.accessToken as string,
    id: res.body.data.user.id as string,
  };
}

describe('Comments and Labels API, authorization, IDOR, and cascades', () => {
  it('supports comment CRUD, editedAt updates, ownership/moderation rules, and viewer restrictions', async () => {
    const { app } = createCommentLabelTestApp();

    const owner = await signup(app, 'owner@example.com', 'owner_user', 'Owner User');
    const member = await signup(app, 'member@example.com', 'member_user', 'Member User');
    const otherMember = await signup(app, 'other@example.com', 'other_user', 'Other User');
    const viewer = await signup(app, 'viewer@example.com', 'viewer_user', 'Viewer User');
    const outsider = await signup(app, 'outsider@example.com', 'outsider_user', 'Outsider User');

    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Comments Org', slug: 'comments-org' });
    const orgId = orgRes.body.data.id as string;

    for (const [u, role] of [
      [member, 'member'],
      [otherMember, 'member'],
      [viewer, 'member'],
    ] as const) {
      await request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: u.id, role });
    }

    const boardRes = await request(app)
      .post('/api/v1/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ organizationId: orgId, name: 'Comments Board' });
    expect(boardRes.status).toBe(201);
    const boardId = boardRes.body.data.id as string;

    for (const [u, role] of [
      [member, 'member'],
      [otherMember, 'member'],
      [viewer, 'viewer'],
    ] as const) {
      await request(app)
        .post(`/api/v1/boards/${boardId}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: u.id, role });
    }

    const listRes = await request(app)
      .post(`/api/v1/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'To Do' });
    const listId = listRes.body.data.id as string;

    const cardRes = await request(app)
      .post(`/api/v1/lists/${listId}/cards`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Discuss API' });
    const cardId = cardRes.body.data.id as string;

    // Member creates comment
    const createRes = await request(app)
      .post(`/api/v1/cards/${cardId}/comments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ content: '  Initial comment content  ' });
    expect(createRes.status).toBe(201);
    const created = createRes.body.data as CommentDto;
    expect(created.content).toBe('Initial comment content');
    expect(created.editedAt).toBeNull();
    expect(created.author.username).toBe('member_user');

    // Viewer can list comments, cannot create
    const viewerListRes = await request(app)
      .get(`/api/v1/cards/${cardId}/comments`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(viewerListRes.status).toBe(200);
    expect(viewerListRes.body.data).toHaveLength(1);

    const viewerCreateRes = await request(app)
      .post(`/api/v1/cards/${cardId}/comments`)
      .set('Authorization', `Bearer ${viewer.token}`)
      .send({ content: 'Viewer attempt' });
    expect(viewerCreateRes.status).toBe(403);

    // Outsider cannot read
    const outsiderRes = await request(app)
      .get(`/api/v1/cards/${cardId}/comments`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderRes.status).toBe(403);

    // Another member cannot edit or delete author's comment; board admin also cannot edit another author's content
    expect(
      (
        await request(app)
          .patch(`/api/v1/comments/${created.id}`)
          .set('Authorization', `Bearer ${otherMember.token}`)
          .send({ content: 'Hijacked' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/comments/${created.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ content: 'Admin edit attempt' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/comments/${created.id}`)
          .set('Authorization', `Bearer ${otherMember.token}`)
      ).status,
    ).toBe(403);

    // Author can edit -> editedAt becomes non-null
    const editRes = await request(app)
      .patch(`/api/v1/comments/${created.id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ content: 'Updated comment text' });
    expect(editRes.status).toBe(200);
    expect((editRes.body.data as CommentDto).content).toBe('Updated comment text');
    expect((editRes.body.data as CommentDto).editedAt).not.toBeNull();

    // Card detail reflects commentCount = 1
    const cardDetailRes = await request(app)
      .get(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(cardDetailRes.status).toBe(200);
    expect((cardDetailRes.body.data as CardDetailDto).commentCount).toBe(1);

    // Board admin can delete comment for moderation
    const adminDeleteRes = await request(app)
      .delete(`/api/v1/comments/${created.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(adminDeleteRes.status).toBe(200);
    expect(adminDeleteRes.body.data.deleted).toBe(true);

    const afterDeleteDetail = await request(app)
      .get(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect((afterDeleteDetail.body.data as CardDetailDto).commentCount).toBe(0);
  });

  it('supports board label CRUD, case-insensitive uniqueness, card assignment, filtering, IDOR blocking, and cascades', async () => {
    const { app, commentStore, labelStore } = createCommentLabelTestApp();

    const owner = await signup(app, 'owner2@example.com', 'owner_two', 'Owner Two');
    const member = await signup(app, 'member2@example.com', 'member_two', 'Member Two');
    const viewer = await signup(app, 'viewer2@example.com', 'viewer_two', 'Viewer Two');

    const orgId = (
      await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Labels Org', slug: 'labels-org' })
    ).body.data.id as string;

    for (const u of [member, viewer]) {
      await request(app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ userId: u.id, role: 'member' });
    }

    const boardAId = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: orgId, name: 'Board A' })
    ).body.data.id as string;

    const boardBId = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ organizationId: orgId, name: 'Board B' })
    ).body.data.id as string;

    await request(app)
      .post(`/api/v1/boards/${boardAId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: member.id, role: 'member' });
    await request(app)
      .post(`/api/v1/boards/${boardAId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ userId: viewer.id, role: 'viewer' });

    const listA1Id = (
      await request(app)
        .post(`/api/v1/boards/${boardAId}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'List 1' })
    ).body.data.id as string;
    const listA2Id = (
      await request(app)
        .post(`/api/v1/boards/${boardAId}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'List 2' })
    ).body.data.id as string;

    const cardAId = (
      await request(app)
        .post(`/api/v1/lists/${listA1Id}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'Card Alpha' })
    ).body.data.id as string;

    // Member creates board label
    const createLabelRes = await request(app)
      .post(`/api/v1/boards/${boardAId}/labels`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ name: 'Bug', color: '#ef4444' });
    expect(createLabelRes.status).toBe(201);
    const labelBug = createLabelRes.body.data as Label;
    expect(labelBug.color).toBe('#EF4444');

    // Duplicate case-insensitive name returns 409
    const dupLabelRes = await request(app)
      .post(`/api/v1/boards/${boardAId}/labels`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'bug', color: '#3B82F6' });
    expect(dupLabelRes.status).toBe(409);

    // Label on Board B cannot be attached to card on Board A (cross-board IDOR -> 403)
    const boardBLabel = (
      await request(app)
        .post(`/api/v1/boards/${boardBId}/labels`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ name: 'Foreign', color: '#10B981' })
    ).body.data as Label;

    expect(
      (
        await request(app)
          .post(`/api/v1/cards/${cardAId}/labels/${boardBLabel.id}`)
          .set('Authorization', `Bearer ${owner.token}`)
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/v1/cards/${cardAId}`)
          .set('Authorization', `Bearer ${owner.token}`)
          .send({ labelIds: [boardBLabel.id] })
      ).status,
    ).toBe(403);

    // Viewer can read board labels, cannot create/update/delete/assign
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardAId}/labels`)
          .set('Authorization', `Bearer ${viewer.token}`)
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post(`/api/v1/boards/${boardAId}/labels`)
          .set('Authorization', `Bearer ${viewer.token}`)
          .send({ name: 'Blocked', color: '#111111' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/cards/${cardAId}/labels/${labelBug.id}`)
          .set('Authorization', `Bearer ${viewer.token}`)
      ).status,
    ).toBe(403);

    // Assign label to card (idempotent)
    const assignRes = await request(app)
      .post(`/api/v1/cards/${cardAId}/labels/${labelBug.id}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.labelIds).toEqual([labelBug.id]);

    // Update label name/color
    const patchLabelRes = await request(app)
      .patch(`/api/v1/labels/${labelBug.id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ name: 'Critical Bug', color: '#dc2626' });
    expect(patchLabelRes.status).toBe(200);
    expect((patchLabelRes.body.data as Label).name).toBe('Critical Bug');

    // CardDetailDto reflects updated label
    const detailRes = await request(app)
      .get(`/api/v1/cards/${cardAId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(detailRes.status).toBe(200);
    expect((detailRes.body.data as CardDetailDto).labels.map((l) => l.name)).toEqual([
      'Critical Bug',
    ]);

    // Filter board cards by labelId
    const filterRes = await request(app)
      .get(`/api/v1/boards/${boardAId}/cards?labelId=${labelBug.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(filterRes.status).toBe(200);
    expect(filterRes.body.data).toHaveLength(1);

    // Add comment, move card to List 2, then delete List 2 -> comment cascades with moved card!
    const commentOnCard = (
      await request(app)
        .post(`/api/v1/cards/${cardAId}/comments`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ content: 'Track across move' })
    ).body.data as CommentDto;

    await request(app)
      .patch(`/api/v1/cards/${cardAId}/move`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetListId: listA2Id, position: 0 });

    const movedComment = await commentStore.findById(commentOnCard.id);
    expect(movedComment?.listId).toBe(listA2Id);

    // Delete label -> detaches labelId from card
    const delLabelRes = await request(app)
      .delete(`/api/v1/labels/${labelBug.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delLabelRes.status).toBe(200);
    expect(await labelStore.findById(labelBug.id)).toBeNull();

    const cardAfterLabelDelete = (
      await request(app)
        .get(`/api/v1/cards/${cardAId}`)
        .set('Authorization', `Bearer ${owner.token}`)
    ).body.data as CardDetailDto;
    expect(cardAfterLabelDelete.labelIds).toEqual([]);
    expect(cardAfterLabelDelete.labels).toEqual([]);

    // Delete List 2 -> deletes moved card & its comment
    await request(app)
      .delete(`/api/v1/lists/${listA2Id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(await commentStore.findById(commentOnCard.id)).toBeNull();

    // Board deletion cascades remaining board labels
    await request(app)
      .delete(`/api/v1/boards/${boardBId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(await labelStore.findById(boardBLabel.id)).toBeNull();
  });
});
