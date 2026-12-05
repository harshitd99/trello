import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { ActivityDto, Notification } from '@trello/types';
import { createApp } from '../src/app.js';
import {
  InMemoryActivityStore,
  InMemoryNotificationStore,
} from './helpers/in-memory-activity-notification-repositories.js';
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

function createActivityNotificationTestApp() {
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
  const activityStore = new InMemoryActivityStore({ userStore });
  const notificationStore = new InMemoryNotificationStore();

  const app = createApp({
    config: createTestConfig(),
    rateLimit: { windowMs: 60_000, limit: 1000 },
    authRateLimit: { windowMs: 60_000, limit: 1000 },
    auth: { userRepository: userStore, refreshTokenRepository: refreshTokenStore },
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
    activity: {
      activityRepository: activityStore,
      organizationRepository: orgStore,
      organizationMembershipRepository: orgMemberStore,
      boardRepository: boardStore,
      boardMembershipRepository: boardMemberStore,
      listRepository: listStore,
      cardRepository: cardStore,
    },
    notifications: {
      notificationRepository: notificationStore,
    },
  });

  return { app };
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

describe('Activity feeds and Notifications API, authorization, IDOR, and cascades', () => {
  it('records full domain activity across org, board, and card feeds and dispatches notifications with strict ownership enforcement', async () => {
    const { app } = createActivityNotificationTestApp();

    const alice = await signup(app, 'alice@an.test', 'alice_an', 'Alice Admin');
    const bob = await signup(app, 'bob@an.test', 'bob_an', 'Bob Member');
    const charlie = await signup(app, 'charlie@an.test', 'charlie_an', 'Charlie Viewer');
    const outsider = await signup(app, 'outsider@an.test', 'outsider_an', 'Outsider');

    const orgRes = await request(app)
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Activity Org', slug: 'activity-org' });
    const orgId = orgRes.body.data.id as string;

    // Adding Bob + Charlie records member.added & notifies them
    await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ userId: bob.id, role: 'member' });
    await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ userId: charlie.id, role: 'viewer' });

    const boardId = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ organizationId: orgId, name: 'Activity Board' })
    ).body.data.id as string;

    await request(app)
      .patch(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Activity Board v2' });

    await request(app)
      .post(`/api/v1/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ userId: bob.id, role: 'member' });

    const list1Id = (
      await request(app)
        .post(`/api/v1/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'To Do' })
    ).body.data.id as string;
    const list2Id = (
      await request(app)
        .post(`/api/v1/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Doing' })
    ).body.data.id as string;

    await request(app)
      .patch(`/api/v1/boards/${boardId}/lists/reorder`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ listIds: [list2Id, list1Id] });

    const labelId = (
      await request(app)
        .post(`/api/v1/boards/${boardId}/labels`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Core', color: '#3B82F6' })
    ).body.data.id as string;

    // Create card, assign Bob -> notifies Bob; move card -> notifies Bob; comment as Alice -> notifies Bob
    const cardId = (
      await request(app)
        .post(`/api/v1/lists/${list1Id}/cards`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Audit Task' })
    ).body.data.id as string;

    await request(app)
      .patch(`/api/v1/cards/${cardId}`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ assigneeIds: [bob.id] });

    await request(app)
      .post(`/api/v1/cards/${cardId}/labels/${labelId}`)
      .set('Authorization', `Bearer ${alice.token}`);

    await request(app)
      .patch(`/api/v1/cards/${cardId}/move`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ targetListId: list2Id, position: 0 });

    await request(app)
      .post(`/api/v1/cards/${cardId}/comments`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ content: 'Please review @bob' });

    // Card activity feed includes card lifecycle events and excludes board-only events
    const cardActRes = await request(app)
      .get(`/api/v1/cards/${cardId}/activity?limit=50`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(cardActRes.status).toBe(200);
    const cardActTypes = (cardActRes.body.data as ActivityDto[]).map((a) => a.type);
    expect(cardActTypes).toEqual(
      expect.arrayContaining([
        'card.created',
        'card.assigned',
        'card.label_added',
        'card.moved',
        'comment.created',
      ]),
    );
    expect(cardActTypes).not.toContain('board.created');

    // Board activity feed includes board, list, card, comment, label, board_member events
    const boardActRes = await request(app)
      .get(`/api/v1/boards/${boardId}/activity?limit=50`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(boardActRes.status).toBe(200);
    const boardActTypes = (boardActRes.body.data as ActivityDto[]).map((a) => a.type);
    expect(boardActTypes).toEqual(
      expect.arrayContaining([
        'board.created',
        'board.updated',
        'board_member.added',
        'list.created',
        'list.reordered',
        'label.created',
        'card.created',
        'card.assigned',
        'card.moved',
        'comment.created',
      ]),
    );

    // Organization activity includes org-level member.added, while hiding board activity
    // for boards Charlie does not belong to.
    const orgActRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/activity?limit=50`)
      .set('Authorization', `Bearer ${charlie.token}`);
    expect(orgActRes.status).toBe(200);
    const charlieOrgAct = orgActRes.body.data as ActivityDto[];
    expect(charlieOrgAct.some((a) => a.type === 'member.added')).toBe(true);
    expect(charlieOrgAct.some((a) => a.boardId === boardId)).toBe(false);

    // Board member Bob sees his board's activity inside the organization activity feed.
    const bobOrgActRes = await request(app)
      .get(`/api/v1/organizations/${orgId}/activity?limit=50`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobOrgActRes.status).toBe(200);
    expect((bobOrgActRes.body.data as ActivityDto[]).some((a) => a.boardId === boardId)).toBe(true);

    // Outsider denied org/board/card activity (403); non-board-member Charlie denied board activity (403)
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${orgId}/activity`)
          .set('Authorization', `Bearer ${outsider.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/boards/${boardId}/activity`)
          .set('Authorization', `Bearer ${charlie.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/cards/${cardId}/activity`)
          .set('Authorization', `Bearer ${outsider.token}`)
      ).status,
    ).toBe(403);

    // Notifications: Alice has 0 self-notifications; Bob received member_added, board_member_added, card_assigned, card_moved, card_commented
    const aliceUnread = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${alice.token}`);
    expect(aliceUnread.status).toBe(200);
    expect(aliceUnread.body.data.unreadCount).toBe(0);

    const bobNotifsRes = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobNotifsRes.status).toBe(200);
    const bobNotifs = bobNotifsRes.body.data as Notification[];
    expect(bobNotifs.map((n) => n.type)).toEqual(
      expect.arrayContaining([
        'organization_member_added',
        'board_member_added',
        'card_assigned',
        'card_moved',
        'card_commented',
      ]),
    );

    const bobFirstNotif = bobNotifs[0]!;

    // IDOR guard: Alice cannot mark Bob's notification read or delete it -> 403
    expect(
      (
        await request(app)
          .patch(`/api/v1/notifications/${bobFirstNotif.id}/read`)
          .set('Authorization', `Bearer ${alice.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/notifications/${bobFirstNotif.id}`)
          .set('Authorization', `Bearer ${alice.token}`)
      ).status,
    ).toBe(403);

    // Bob marks one read -> unread count decrements
    const initialCount = bobNotifs.length;
    const markOneRes = await request(app)
      .patch(`/api/v1/notifications/${bobFirstNotif.id}/read`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(markOneRes.status).toBe(200);
    expect((markOneRes.body.data as Notification).isRead).toBe(true);

    const unreadAfterOne = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(unreadAfterOne.body.data.unreadCount).toBe(initialCount - 1);

    // Bob marks all read -> unread count 0
    const markAllRes = await request(app)
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(markAllRes.status).toBe(200);
    expect(
      (
        await request(app)
          .get('/api/v1/notifications/unread-count')
          .set('Authorization', `Bearer ${bob.token}`)
      ).body.data.unreadCount,
    ).toBe(0);

    // Bob deletes one notification -> deleted: true, missing ID returns 404
    const delRes = await request(app)
      .delete(`/api/v1/notifications/${bobFirstNotif.id}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);
    expect(
      (
        await request(app)
          .delete(`/api/v1/notifications/${bobFirstNotif.id}`)
          .set('Authorization', `Bearer ${bob.token}`)
      ).status,
    ).toBe(404);
  });

  it('removes board assignees and board notifications when a member is removed from a board', async () => {
    const { app } = createActivityNotificationTestApp();

    const alice = await signup(app, 'alice-rem@an.test', 'alice_rem', 'Alice Owner');
    const bob = await signup(app, 'bob-rem@an.test', 'bob_rem', 'Bob Target');

    const orgId = (
      await request(app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Removal Org', slug: 'removal-org' })
    ).body.data.id as string;

    await request(app)
      .post(`/api/v1/organizations/${orgId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ userId: bob.id, role: 'member' });

    const boardId = (
      await request(app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ organizationId: orgId, name: 'Private Board' })
    ).body.data.id as string;

    const addBoardMemRes = await request(app)
      .post(`/api/v1/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ userId: bob.id, role: 'member' });
    expect(addBoardMemRes.status).toBe(201);
    const boardMemberId = addBoardMemRes.body.data.id as string;

    const list1Id = (
      await request(app)
        .post(`/api/v1/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Backlog' })
    ).body.data.id as string;

    const createdCardId = (
      await request(app)
        .post(`/api/v1/lists/${list1Id}/cards`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Confidential Card', assigneeIds: [bob.id] })
    ).body.data.id as string;

    // Clear Bob's unread notifications before board removal
    await request(app)
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${bob.token}`);

    const removeRes = await request(app)
      .delete(`/api/v1/boards/${boardId}/members/${boardMemberId}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(removeRes.status).toBe(200);

    // Card assignee should be stripped immediately
    const cardDetailRes = await request(app)
      .get(`/api/v1/cards/${createdCardId}`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(cardDetailRes.status).toBe(200);
    expect(cardDetailRes.body.data.assigneeIds).not.toContain(bob.id);

    // Subsequent comments on the card must NOT notify removed member Bob
    const commentRes = await request(app)
      .post(`/api/v1/cards/${createdCardId}/comments`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ content: 'Post-removal update' });
    expect(commentRes.status).toBe(201);

    const bobNotifsAfter = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobNotifsAfter.status).toBe(200);
    expect((bobNotifsAfter.body.data as Notification[]).some((n) => n.boardId === boardId)).toBe(
      false,
    );
  });
});
