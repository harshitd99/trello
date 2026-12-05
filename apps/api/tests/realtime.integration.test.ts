import { createServer } from 'node:http';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import type {
  ActivityDto,
  ClientToServerEvents,
  Notification,
  ServerToClientEvents,
  SocketAck,
} from '@trello/types';
import { createAppWithRuntime } from '../src/app.js';
import {
  createRealtimeGateway,
  createRealtimeServer,
  type SocketEventRateLimitOptions,
} from '../src/realtime/index.js';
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

type TypedClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<K extends keyof ServerToClientEvents>(
  socket: TypedClientSocket,
  eventName: K,
  predicate?: (payload: Parameters<ServerToClientEvents[K]>[0]) => boolean,
  timeoutMs = 3000,
): Promise<Parameters<ServerToClientEvents[K]>[0]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler as never);
      reject(new Error(`Timed out waiting for socket event "${String(eventName)}"`));
    }, timeoutMs);

    const handler = (payload: Parameters<ServerToClientEvents[K]>[0]) => {
      if (predicate && !predicate(payload)) {
        return;
      }
      clearTimeout(timer);
      socket.off(eventName, handler as never);
      resolve(payload);
    };

    socket.on(eventName, handler as never);
  });
}

async function createRealtimeTestHarness(options?: {
  eventRateLimit?: SocketEventRateLimitOptions;
}) {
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
  const realtimeGateway = createRealtimeGateway();

  const config = createTestConfig({ HOST: '127.0.0.1' });

  const { app, authService, authorizationService, metrics } = createAppWithRuntime({
    config,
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
      cardRepository: cardStore,
    },
    notifications: {
      notificationRepository: notificationStore,
    },
    realtimeGateway,
  });

  const httpServer = createServer(app);
  const realtime = createRealtimeServer({
    server: httpServer,
    config,
    authService,
    authorizationService,
    realtimeGateway,
    metrics,
    eventRateLimit: options?.eventRateLimit,
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve());
  });

  const address = httpServer.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  const clients: TypedClientSocket[] = [];

  const connectSocket = (token?: string): Promise<TypedClientSocket> =>
    new Promise((resolve, reject) => {
      const socket: TypedClientSocket = ioClient(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
        auth: token ? { token } : undefined,
      });
      clients.push(socket);

      const onConnect = () => {
        socket.off('connect_error', onError);
        resolve(socket);
      };
      const onError = (error: Error) => {
        socket.off('connect', onConnect);
        reject(error);
      };

      socket.once('connect', onConnect);
      socket.once('connect_error', onError);
    });

  const registerUser = async (name: string, username: string, email: string) => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name,
      username,
      email,
      password: 'StrongPassword123!',
    });
    expect(res.status).toBe(201);
    return {
      userId: res.body.data.user.id as string,
      token: res.body.data.accessToken as string,
    };
  };

  const cleanup = async () => {
    for (const client of clients) {
      client.disconnect();
    }
    await realtime.close();
  };

  return { app, realtime, registerUser, connectSocket, cleanup };
}

describe('Phase 15 Socket.IO authentication, room authorization, realtime broadcasts, presence, and eviction', () => {
  it('enforces handshake JWT auth, room authorization, live board/activity/notification broadcasts, presence lifecycle, and revocation eviction', async () => {
    const harness = await createRealtimeTestHarness();
    try {
      const alice = await harness.registerUser('Alice Owner', 'alice_rt', 'alice-rt@example.com');
      const bob = await harness.registerUser('Bob Member', 'bob_rt', 'bob-rt@example.com');
      const charlie = await harness.registerUser(
        'Charlie Outsider',
        'charlie_rt',
        'charlie-rt@example.com',
      );

      // 1. Handshake auth rejections (missing & invalid JWT)
      await expect(harness.connectSocket()).rejects.toThrow(/Authentication required/);
      await expect(harness.connectSocket('invalid.jwt.token')).rejects.toThrow();

      // Connect authenticated sockets
      const aliceSocket = await harness.connectSocket(alice.token);
      const bobSocket = await harness.connectSocket(bob.token);
      const charlieSocket = await harness.connectSocket(charlie.token);

      // Setup org + board via REST as Alice
      const orgRes = await request(harness.app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Realtime Org', slug: 'realtime-org' });
      expect(orgRes.status).toBe(201);
      const orgId = orgRes.body.data.id as string;

      // Add Bob to organization -> Bob receives realtime notification:created
      const bobOrgNotifPromise = waitForEvent(
        bobSocket,
        'notification:created',
        (p) => p.notification.type === 'organization_member_added',
      );
      const addOrgMemberRes = await request(harness.app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ email: 'bob-rt@example.com', role: 'member' });
      expect(addOrgMemberRes.status).toBe(201);
      const orgMemberId = addOrgMemberRes.body.data.id as string;
      const bobOrgNotif = await bobOrgNotifPromise;
      expect(bobOrgNotif.notification.title).toBe('Added to organization');

      const boardRes = await request(harness.app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ organizationId: orgId, name: 'Realtime Board' });
      expect(boardRes.status).toBe(201);
      const boardId = boardRes.body.data.id as string;

      // 2. Room authorization & validation checks
      const invalidAck = await new Promise<SocketAck<{ boardId: string }>>((resolve) => {
        aliceSocket.emit('board:join', { boardId: 'not-an-id' }, resolve);
      });
      expect(invalidAck.ok).toBe(false);
      if (!invalidAck.ok) {
        expect(invalidAck.error.code).toBe('VALIDATION_ERROR');
      }

      const forbiddenBoardAck = await new Promise<SocketAck<{ boardId: string }>>((resolve) => {
        charlieSocket.emit('board:join', { boardId }, resolve);
      });
      expect(forbiddenBoardAck.ok).toBe(false);
      if (!forbiddenBoardAck.ok) {
        expect(forbiddenBoardAck.error.code).toBe('FORBIDDEN');
      }

      const forbiddenOrgAck = await new Promise<SocketAck<{ organizationId: string }>>(
        (resolve) => {
          charlieSocket.emit('organization:join', { organizationId: orgId }, resolve);
        },
      );
      expect(forbiddenOrgAck.ok).toBe(false);

      // Updating presence on unjoined board emits socket:error
      const unjoinedPresenceErrPromise = waitForEvent(bobSocket, 'socket:error');
      bobSocket.emit('presence:update', { boardId, status: 'away' });
      const unjoinedPresenceErr = await unjoinedPresenceErrPromise;
      expect(unjoinedPresenceErr.code).toBe('FORBIDDEN');

      // Add Bob to board and join rooms
      const addBoardMemberRes = await request(harness.app)
        .post(`/api/v1/boards/${boardId}/members`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ userId: bob.userId, role: 'member' });
      expect(addBoardMemberRes.status).toBe(201);
      const boardMemberId = addBoardMemberRes.body.data.id as string;

      const alicePresenceStatePromise = waitForEvent(aliceSocket, 'presence:state');
      const aliceJoinAck = await new Promise<SocketAck<{ boardId: string }>>((resolve) => {
        aliceSocket.emit('board:join', { boardId }, resolve);
      });
      expect(aliceJoinAck).toEqual({ ok: true, data: { boardId } });
      const aliceInitialPresence = await alicePresenceStatePromise;
      expect(aliceInitialPresence.users.map((u) => u.user.id)).toEqual([alice.userId]);

      const peerJoinedPromise = waitForEvent(
        aliceSocket,
        'presence:joined',
        (p) => p.user.user.id === bob.userId,
      );
      const bobPresenceStatePromise = waitForEvent(bobSocket, 'presence:state');
      const bobJoinAck = await new Promise<SocketAck<{ boardId: string }>>((resolve) => {
        bobSocket.emit('board:join', { boardId }, resolve);
      });
      expect(bobJoinAck).toEqual({ ok: true, data: { boardId } });

      const peerJoined = await peerJoinedPromise;
      expect(peerJoined.user.status).toBe('online');
      const bobInitialPresence = await bobPresenceStatePromise;
      expect(bobInitialPresence.users).toHaveLength(2);

      // Away presence broadcast
      const bobAwayPromise = waitForEvent(
        aliceSocket,
        'presence:joined',
        (p) => p.user.user.id === bob.userId && p.user.status === 'away',
      );
      bobSocket.emit('presence:update', { boardId, status: 'away' });
      const bobAway = await bobAwayPromise;
      expect(bobAway.user.status).toBe('away');

      // 3. Domain realtime broadcasts + outsider isolation
      let charlieLeaked = false;
      charlieSocket.on('list:created', () => {
        charlieLeaked = true;
      });
      charlieSocket.on('card:created', () => {
        charlieLeaked = true;
      });
      charlieSocket.on('notification:created', () => {
        charlieLeaked = true;
      });

      const listCreatedPromise = waitForEvent(bobSocket, 'list:created');
      const activityCreatedPromise = waitForEvent(bobSocket, 'activity:created');
      const todoRes = await request(harness.app)
        .post(`/api/v1/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'To Do' });
      expect(todoRes.status).toBe(201);
      const listId = todoRes.body.data.id as string;

      const listCreatedPayload = await listCreatedPromise;
      expect(listCreatedPayload.list.name).toBe('To Do');
      const activityPayload: { activity: ActivityDto } = await activityCreatedPromise;
      expect(activityPayload.activity.type).toBe('list.created');

      // Card assigned -> Bob gets card:created + notification:created
      const cardCreatedPromise = waitForEvent(bobSocket, 'card:created');
      const bobCardNotifPromise = waitForEvent(
        bobSocket,
        'notification:created',
        (p) => p.notification.type === 'card_assigned',
      );
      const cardRes = await request(harness.app)
        .post(`/api/v1/lists/${listId}/cards`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ title: 'Realtime Sync Task', assigneeIds: [bob.userId] });
      expect(cardRes.status).toBe(201);
      const cardId = cardRes.body.data.id as string;

      expect((await cardCreatedPromise).card.title).toBe('Realtime Sync Task');
      const bobCardNotif: { notification: Notification } = await bobCardNotifPromise;
      expect(bobCardNotif.notification.cardId).toBe(cardId);

      // Label + comment broadcasts
      const labelCreatedPromise = waitForEvent(bobSocket, 'label:created');
      const labelRes = await request(harness.app)
        .post(`/api/v1/boards/${boardId}/labels`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Urgent', color: '#EF4444' });
      expect(labelRes.status).toBe(201);
      const labelId = labelRes.body.data.id as string;
      expect((await labelCreatedPromise).label.name).toBe('Urgent');

      const cardLabelPromise = waitForEvent(bobSocket, 'card:label_added');
      const attachLabelRes = await request(harness.app)
        .post(`/api/v1/cards/${cardId}/labels/${labelId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(attachLabelRes.status).toBe(200);
      expect((await cardLabelPromise).labelId).toBe(labelId);

      const commentCreatedPromise = waitForEvent(bobSocket, 'comment:created');
      const commentRes = await request(harness.app)
        .post(`/api/v1/cards/${cardId}/comments`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ content: 'Ping over socket' });
      expect(commentRes.status).toBe(201);
      expect((await commentCreatedPromise).comment.content).toBe('Ping over socket');

      // 4. Membership revocation immediately evicts Bob from board room
      const bobRemovedEventPromise = waitForEvent(bobSocket, 'board:member_removed');
      const aliceLeftPromise = waitForEvent(
        aliceSocket,
        'presence:left',
        (p) => p.userId === bob.userId,
      );
      const removeBoardMemberRes = await request(harness.app)
        .delete(`/api/v1/boards/${boardId}/members/${boardMemberId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(removeBoardMemberRes.status).toBe(200);

      expect((await bobRemovedEventPromise).userId).toBe(bob.userId);
      expect((await aliceLeftPromise).userId).toBe(bob.userId);

      let bobReceivedAfterBoardRemoval = false;
      bobSocket.on('list:created', () => {
        bobReceivedAfterBoardRemoval = true;
      });
      const doingRes = await request(harness.app)
        .post(`/api/v1/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Doing' });
      expect(doingRes.status).toBe(201);

      // 5. Organization join & organization revocation eviction
      const bobOrgJoinAck = await new Promise<SocketAck<{ organizationId: string }>>((resolve) => {
        bobSocket.emit('organization:join', { organizationId: orgId }, resolve);
      });
      expect(bobOrgJoinAck).toEqual({ ok: true, data: { organizationId: orgId } });

      const orgRemovedPromise = waitForEvent(bobSocket, 'organization:member_removed');
      const removeOrgMemberRes = await request(harness.app)
        .delete(`/api/v1/organizations/${orgId}/members/${orgMemberId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(removeOrgMemberRes.status).toBe(200);
      expect((await orgRemovedPromise).userId).toBe(bob.userId);

      // Small tick to ensure any leaked event would have flushed
      await new Promise((r) => setTimeout(r, 80));
      expect(bobReceivedAfterBoardRemoval).toBe(false);
      expect(charlieLeaked).toBe(false);
    } finally {
      await harness.cleanup();
    }
  });

  it('enforces per-socket event rate limits and evicts board rooms on board deletion', async () => {
    const harness = await createRealtimeTestHarness({
      eventRateLimit: { windowMs: 60_000, maxEvents: 2 },
    });

    try {
      const registerUser = async (email: string, username: string) => {
        const res = await request(harness.app).post('/api/v1/auth/register').send({
          name: username,
          username,
          email,
          password: 'Password123!',
        });
        expect(res.status).toBe(201);
        return {
          token: res.body.data.accessToken as string,
        };
      };

      const alice = await registerUser('alice-rl@example.com', 'alice_rl');
      const orgRes = await request(harness.app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Rate Limit Org' });
      expect(orgRes.status).toBe(201);
      const orgId = orgRes.body.data.id as string;

      const boardRes = await request(harness.app)
        .post('/api/v1/boards')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ organizationId: orgId, name: 'Ephemeral Board' });
      expect(boardRes.status).toBe(201);
      const boardId = boardRes.body.data.id as string;

      const aliceSocket = await harness.connectSocket(alice.token);

      const joinAck1 = await new Promise<SocketAck<{ boardId: string }>>((resolve) => {
        aliceSocket.emit('board:join', { boardId }, resolve);
      });
      expect(joinAck1).toEqual({ ok: true, data: { boardId } });

      // Delete board -> board:deleted broadcast + automatic room & presence eviction
      const boardDeletedPromise = waitForEvent(aliceSocket, 'board:deleted');
      const deleteBoardRes = await request(harness.app)
        .delete(`/api/v1/boards/${boardId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(deleteBoardRes.status).toBe(200);
      expect((await boardDeletedPromise).boardId).toBe(boardId);

      // Wait briefly for async room eviction
      await new Promise((r) => setTimeout(r, 50));
      const boardRoomSockets = await harness.realtime.io.in(`board:${boardId}`).fetchSockets();
      expect(boardRoomSockets).toHaveLength(0);

      // Second event succeeds (within maxEvents=2), third event is rate-limited
      const joinAck2 = await new Promise<SocketAck<{ organizationId: string }>>((resolve) => {
        aliceSocket.emit('organization:join', { organizationId: orgId }, resolve);
      });
      expect(joinAck2).toEqual({ ok: true, data: { organizationId: orgId } });

      const rateLimitedAck = await new Promise<SocketAck<{ organizationId: string }>>((resolve) => {
        aliceSocket.emit('organization:join', { organizationId: orgId }, resolve);
      });
      expect(rateLimitedAck.ok).toBe(false);
      if (!rateLimitedAck.ok) {
        expect(rateLimitedAck.error.code).toBe('RATE_LIMIT_EXCEEDED');
      }

      const metricsRes = await request(harness.app).get('/metrics');
      expect(metricsRes.status).toBe(200);
      expect(metricsRes.text).toContain(
        'trello_rate_limit_hits_total{limiter="socket",service="api",env="test"} 1',
      );
      expect(metricsRes.text).toContain(
        'trello_socket_connections_active{service="api",env="test"} 1',
      );
    } finally {
      await harness.cleanup();
    }
  });

  it('prevents cross-board org-room leaks and evicts rooms on organization deletion', async () => {
    const harness = await createRealtimeTestHarness();

    try {
      const registerUser = async (email: string, username: string) => {
        const res = await request(harness.app).post('/api/v1/auth/register').send({
          name: username,
          username,
          email,
          password: 'Password123!',
        });
        expect(res.status).toBe(201);
        return {
          token: res.body.data.accessToken as string,
          userId: res.body.data.user.id as string,
        };
      };

      const alice = await registerUser('alice-org-sec@example.com', 'alice_org_sec');
      const bob = await registerUser('bob-org-sec@example.com', 'bob_org_sec');

      const orgRes = await request(harness.app)
        .post('/api/v1/organizations')
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Org Security Scope' });
      expect(orgRes.status).toBe(201);
      const orgId = orgRes.body.data.id as string;

      await request(harness.app)
        .post(`/api/v1/organizations/${orgId}/members`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ userId: bob.userId, role: 'member' });

      // Private board with ONLY Alice (Bob is NOT a board member)
      const privateBoardId = (
        await request(harness.app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${alice.token}`)
          .send({ organizationId: orgId, name: 'Executive Only Board' })
      ).body.data.id as string;

      // Shared board where Bob IS a member (to test child board eviction on org delete)
      const sharedBoardId = (
        await request(harness.app)
          .post('/api/v1/boards')
          .set('Authorization', `Bearer ${alice.token}`)
          .send({ organizationId: orgId, name: 'Shared Board' })
      ).body.data.id as string;
      await request(harness.app)
        .post(`/api/v1/boards/${sharedBoardId}/members`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ userId: bob.userId, role: 'member' });

      const bobSocket = await harness.connectSocket(bob.token);
      expect(
        await new Promise<SocketAck<{ organizationId: string }>>((resolve) => {
          bobSocket.emit('organization:join', { organizationId: orgId }, resolve);
        }),
      ).toEqual({ ok: true, data: { organizationId: orgId } });
      expect(
        await new Promise<SocketAck<{ boardId: string }>>((resolve) => {
          bobSocket.emit('board:join', { boardId: sharedBoardId }, resolve);
        }),
      ).toEqual({ ok: true, data: { boardId: sharedBoardId } });

      let leakedPrivateBoardEvent = false;
      bobSocket.on('board:updated', ({ boardId }) => {
        if (boardId === privateBoardId) leakedPrivateBoardEvent = true;
      });
      bobSocket.on('board:deleted', ({ boardId }) => {
        if (boardId === privateBoardId) leakedPrivateBoardEvent = true;
      });
      bobSocket.on('activity:created', ({ activity }) => {
        if (activity.boardId === privateBoardId) leakedPrivateBoardEvent = true;
      });

      await request(harness.app)
        .patch(`/api/v1/boards/${privateBoardId}`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ name: 'Renamed Secret Board' });
      await request(harness.app)
        .delete(`/api/v1/boards/${privateBoardId}`)
        .set('Authorization', `Bearer ${alice.token}`);

      // Deleting the organization emits organization:deleted and evicts both org & child board rooms
      const orgDeletedPromise = waitForEvent(bobSocket, 'organization:deleted');
      const deleteOrgRes = await request(harness.app)
        .delete(`/api/v1/organizations/${orgId}`)
        .set('Authorization', `Bearer ${alice.token}`);
      expect(deleteOrgRes.status).toBe(200);
      expect((await orgDeletedPromise).organizationId).toBe(orgId);

      await new Promise((r) => setTimeout(r, 80));
      expect(leakedPrivateBoardEvent).toBe(false);
      expect(await harness.realtime.io.in(`organization:${orgId}`).fetchSockets()).toHaveLength(0);
      expect(await harness.realtime.io.in(`board:${sharedBoardId}`).fetchSockets()).toHaveLength(0);
    } finally {
      await harness.cleanup();
    }
  });
});
