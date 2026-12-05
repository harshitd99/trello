import type { Server as HttpServer } from 'node:http';
import type { Logger } from 'pino';
import { Server, type DefaultEventsMap, type Socket } from 'socket.io';
import type {
  ApiError,
  BoardRoom,
  ClientToServerEvents,
  OrganizationRoom,
  ServerToClientEvents,
  SocketAck,
  SocketBoardEventMeta,
  User,
  UserRoom,
  UserSummary,
} from '@trello/types';
import {
  joinBoardSocketPayloadSchema,
  joinOrganizationSocketPayloadSchema,
  presenceUpdateSocketPayloadSchema,
} from '@trello/validation';
import { PERMISSIONS, type AuthorizationService } from '../authorization/index.js';
import { initializeConfig, type AppConfig } from '../config/index.js';
import { createSilentLogger } from '../config/logger.js';
import { resolveRequestId } from '../middleware/request-id.js';
import type { AuthService } from '../modules/auth/auth.service.js';
import { extractBearerToken } from '../modules/auth/auth.middleware.js';
import type { AppMetrics, ErrorTracker } from '../observability/index.js';
import { AppError } from '../utils/errors.js';
import { BoardPresenceRegistry } from './presence.store.js';
import type { RealtimeDispatchPacket, RealtimeGateway } from './realtime.gateway.js';

export interface SocketData {
  user: User;
  boardOrgs: Map<string, string>;
  requestId: string;
}

export type TypedSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  SocketData
>;

export type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  SocketData
>;

export interface SocketEventRateLimitOptions {
  windowMs?: number;
  maxEvents?: number;
}

export interface CreateRealtimeServerOptions {
  server: HttpServer;
  config?: AppConfig;
  logger?: Logger;
  authService: AuthService;
  authorizationService: AuthorizationService;
  realtimeGateway?: RealtimeGateway;
  metrics?: AppMetrics;
  errorTracker?: ErrorTracker;
  eventRateLimit?: SocketEventRateLimitOptions;
}

const DEFAULT_SOCKET_EVENT_WINDOW_MS = 10_000;
const DEFAULT_SOCKET_MAX_EVENTS = 60;
const SOCKET_MAX_HTTP_BUFFER_SIZE = 64 * 1024;

function createSocketEventLimiter(windowMs: number, maxEvents: number): () => boolean {
  let windowStart = Date.now();
  let count = 0;

  return () => {
    const now = Date.now();
    if (now - windowStart >= windowMs) {
      windowStart = now;
      count = 1;
      return true;
    }

    if (count >= maxEvents) {
      return false;
    }

    count += 1;
    return true;
  };
}

export interface RealtimeServerHandle {
  io: TypedSocketServer;
  presenceRegistry: BoardPresenceRegistry;
  close: () => Promise<void>;
}

export function boardRoom(boardId: string): BoardRoom {
  return `board:${boardId}`;
}

export function organizationRoom(organizationId: string): OrganizationRoom {
  return `organization:${organizationId}`;
}

export function userRoom(userId: string): UserRoom {
  return `user:${userId}`;
}

function toUserSummary(user: User): UserSummary {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
  };
}

function toSocketApiError(error: unknown): ApiError {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.message,
      ...(Array.isArray(error.details) ? { details: error.details } : {}),
    };
  }

  return {
    code: 'INTERNAL_ERROR',
    message: 'Realtime operation failed',
  };
}

function extractSocketToken(socket: TypedSocket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim().length > 0) {
    return authToken.trim().replace(/^Bearer\s+/i, '');
  }

  const headerValue = socket.handshake.headers.authorization;
  if (typeof headerValue === 'string') {
    return extractBearerToken(headerValue);
  }

  return null;
}

function ackFailure<T>(
  socket: TypedSocket,
  error: ApiError,
  ack?: (response: SocketAck<T>) => void,
): void {
  socket.emit('socket:error', error);
  ack?.({ ok: false, error });
}

export function createRealtimeServer(options: CreateRealtimeServerOptions): RealtimeServerHandle {
  const config = options.config ?? initializeConfig();
  const logger = options.logger ?? createSilentLogger();
  const { authService, authorizationService, realtimeGateway, metrics, errorTracker } = options;
  const eventWindowMs = options.eventRateLimit?.windowMs ?? DEFAULT_SOCKET_EVENT_WINDOW_MS;
  const maxEventsPerWindow = options.eventRateLimit?.maxEvents ?? DEFAULT_SOCKET_MAX_EVENTS;
  const presenceRegistry = new BoardPresenceRegistry();

  const io: TypedSocketServer = new Server(options.server, {
    cors: {
      origin: [...config.cors.origins],
      credentials: config.cors.credentials,
    },
    maxHttpBufferSize: SOCKET_MAX_HTTP_BUFFER_SIZE,
    pingTimeout: 20_000,
    pingInterval: 25_000,
  });

  io.use(async (socket, next) => {
    const requestId = resolveRequestId(socket.request);
    const token = extractSocketToken(socket);
    if (!token) {
      logger.warn(
        { socketId: socket.id, requestId },
        'Socket authentication rejected: missing token',
      );
      const err = new Error('Authentication required') as Error & { data?: unknown };
      err.data = { statusCode: 401, code: 'UNAUTHORIZED', message: 'Authentication required' };
      next(err);
      return;
    }

    try {
      const user = await authService.verifyAccessToken(token);
      socket.data.user = user;
      socket.data.boardOrgs = new Map();
      socket.data.requestId = requestId;
      next();
    } catch (error) {
      const apiError =
        error instanceof AppError
          ? toSocketApiError(error)
          : { statusCode: 401, code: 'UNAUTHORIZED', message: 'Invalid authentication token' };
      logger.warn(
        { socketId: socket.id, requestId, code: apiError.code },
        'Socket authentication rejected',
      );
      const err = new Error(apiError.message) as Error & { data?: unknown };
      err.data = apiError;
      next(err);
    }
  });

  const emitBoardPresenceLeft = (boardId: string, removedUserIds: readonly string[]) => {
    for (const userId of removedUserIds) {
      io.to(boardRoom(boardId)).emit('presence:left', {
        boardId,
        userId,
      });
    }
  };

  io.on('connection', (socket) => {
    const user = socket.data.user;
    const requestId = socket.data.requestId;
    const allowSocketEvent = createSocketEventLimiter(eventWindowMs, maxEventsPerWindow);
    void socket.join(userRoom(user.id));
    metrics?.incrementSocketConnections();

    logger.debug({ socketId: socket.id, userId: user.id, requestId }, 'Socket connected');

    const enforceRateLimit = <T>(
      eventName: string,
      ack?: (response: SocketAck<T>) => void,
    ): boolean => {
      if (allowSocketEvent()) {
        return true;
      }
      metrics?.recordRateLimitHit('socket');
      metrics?.recordSocketEvent(eventName, 'rate_limited');
      logger.warn(
        { socketId: socket.id, userId: user.id, requestId, event: eventName },
        'Socket event rate limit exceeded',
      );
      ackFailure(
        socket,
        {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many realtime requests, please slow down',
        },
        ack,
      );
      return false;
    };

    socket.on('board:join', async (payload, ack) => {
      if (!enforceRateLimit('board:join', ack)) {
        return;
      }

      const parsed = joinBoardSocketPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        metrics?.recordSocketEvent('board:join', 'error');
        ackFailure(
          socket,
          {
            code: 'VALIDATION_ERROR',
            message: 'Invalid board join payload',
            details: parsed.error.issues.map((issue) => ({
              field: issue.path.join('.'),
              message: issue.message,
              code: issue.code,
            })),
          },
          ack,
        );
        return;
      }

      const { boardId } = parsed.data;

      try {
        const context = await authorizationService.authorizeBoard(user, {
          boardId,
          permission: PERMISSIONS.BOARD_READ,
        });

        await socket.join(boardRoom(boardId));
        socket.data.boardOrgs.set(boardId, context.organizationId);

        const presence = presenceRegistry.joinBoard(boardId, socket.id, toUserSummary(user));
        socket.emit('presence:state', {
          boardId,
          users: presence.users,
        });
        socket.to(boardRoom(boardId)).emit('presence:joined', {
          boardId,
          user: presence.joinedUser,
        });

        metrics?.recordSocketEvent('board:join', 'ok');
        ack?.({ ok: true, data: { boardId } });
      } catch (error) {
        const apiError = toSocketApiError(error);
        metrics?.recordSocketEvent('board:join', 'error');
        if (!(error instanceof AppError) || !error.isOperational) {
          errorTracker?.captureException(error, {
            source: 'socket',
            requestId,
            userId: user.id,
            route: 'socket:board:join',
            code: apiError.code,
            statusCode: 500,
            isOperational: false,
          });
        }
        logger.warn(
          { socketId: socket.id, userId: user.id, boardId, requestId, code: apiError.code },
          'Socket board:join authorization failed',
        );
        ackFailure(socket, apiError, ack);
      }
    });

    socket.on('board:leave', (payload) => {
      if (!enforceRateLimit('board:leave')) {
        return;
      }

      const parsed = joinBoardSocketPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        metrics?.recordSocketEvent('board:leave', 'error');
        return;
      }

      const { boardId } = parsed.data;
      void socket.leave(boardRoom(boardId));
      socket.data.boardOrgs.delete(boardId);
      const { removedUserId } = presenceRegistry.leaveBoard(boardId, socket.id, user.id);
      if (removedUserId) {
        emitBoardPresenceLeft(boardId, [removedUserId]);
      }
      metrics?.recordSocketEvent('board:leave', 'ok');
    });

    socket.on('organization:join', async (payload, ack) => {
      if (!enforceRateLimit('organization:join', ack)) {
        return;
      }

      const parsed = joinOrganizationSocketPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        metrics?.recordSocketEvent('organization:join', 'error');
        ackFailure(
          socket,
          {
            code: 'VALIDATION_ERROR',
            message: 'Invalid organization join payload',
            details: parsed.error.issues.map((issue) => ({
              field: issue.path.join('.'),
              message: issue.message,
              code: issue.code,
            })),
          },
          ack,
        );
        return;
      }

      const { organizationId } = parsed.data;

      try {
        await authorizationService.authorizeOrganization(user, {
          organizationId,
          permission: PERMISSIONS.ORGANIZATION_READ,
        });

        await socket.join(organizationRoom(organizationId));
        metrics?.recordSocketEvent('organization:join', 'ok');
        ack?.({ ok: true, data: { organizationId } });
      } catch (error) {
        const apiError = toSocketApiError(error);
        metrics?.recordSocketEvent('organization:join', 'error');
        if (!(error instanceof AppError) || !error.isOperational) {
          errorTracker?.captureException(error, {
            source: 'socket',
            requestId,
            userId: user.id,
            route: 'socket:organization:join',
            code: apiError.code,
            statusCode: 500,
            isOperational: false,
          });
        }
        logger.warn(
          { socketId: socket.id, userId: user.id, organizationId, requestId, code: apiError.code },
          'Socket organization:join authorization failed',
        );
        ackFailure(socket, apiError, ack);
      }
    });

    socket.on('organization:leave', (payload) => {
      if (!enforceRateLimit('organization:leave')) {
        return;
      }

      const parsed = joinOrganizationSocketPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        metrics?.recordSocketEvent('organization:leave', 'error');
        return;
      }

      void socket.leave(organizationRoom(parsed.data.organizationId));
      metrics?.recordSocketEvent('organization:leave', 'ok');
    });

    socket.on('presence:update', (payload) => {
      if (!enforceRateLimit('presence:update')) {
        return;
      }

      const parsed = presenceUpdateSocketPayloadSchema.safeParse(payload);
      if (!parsed.success) {
        metrics?.recordSocketEvent('presence:update', 'error');
        return;
      }

      const { boardId, status } = parsed.data;
      if (!socket.rooms.has(boardRoom(boardId))) {
        metrics?.recordSocketEvent('presence:update', 'error');
        socket.emit('socket:error', {
          code: 'FORBIDDEN',
          message: 'Join the board room before updating presence',
        });
        return;
      }

      const updatedUser = presenceRegistry.updateStatus(boardId, user.id, status);
      if (updatedUser) {
        io.to(boardRoom(boardId)).emit('presence:joined', {
          boardId,
          user: updatedUser,
        });
      }
      metrics?.recordSocketEvent('presence:update', 'ok');
    });

    socket.on('disconnecting', () => {
      const removedBoards = presenceRegistry.removeSocket(socket.id, user.id);
      for (const boardId of removedBoards) {
        emitBoardPresenceLeft(boardId, [user.id]);
      }
      socket.data.boardOrgs.clear();
    });

    socket.on('disconnect', () => {
      metrics?.decrementSocketConnections();
    });
  });

  const evictUserFromBoard = async (boardId: string, targetUserId: string) => {
    const sockets = await io.in(userRoom(targetUserId)).fetchSockets();
    const roomName = boardRoom(boardId);
    for (const remoteSocket of sockets) {
      await remoteSocket.leave(roomName);
      remoteSocket.data.boardOrgs.delete(boardId);
      const { removedUserId } = presenceRegistry.leaveBoard(boardId, remoteSocket.id, targetUserId);
      if (removedUserId) {
        emitBoardPresenceLeft(boardId, [removedUserId]);
      }
    }
  };

  const evictBoardRoom = async (boardId: string) => {
    const roomName = boardRoom(boardId);
    const sockets = await io.in(roomName).fetchSockets();
    for (const remoteSocket of sockets) {
      await remoteSocket.leave(roomName);
      remoteSocket.data.boardOrgs.delete(boardId);
      presenceRegistry.leaveBoard(boardId, remoteSocket.id, remoteSocket.data.user.id);
    }
  };

  const evictUserFromOrganization = async (organizationId: string, targetUserId: string) => {
    const sockets = await io.in(userRoom(targetUserId)).fetchSockets();
    const orgRoomName = organizationRoom(organizationId);
    for (const remoteSocket of sockets) {
      await remoteSocket.leave(orgRoomName);
      for (const [joinedBoardId, joinedOrgId] of remoteSocket.data.boardOrgs.entries()) {
        if (joinedOrgId === organizationId) {
          await remoteSocket.leave(boardRoom(joinedBoardId));
          remoteSocket.data.boardOrgs.delete(joinedBoardId);
          const { removedUserId } = presenceRegistry.leaveBoard(
            joinedBoardId,
            remoteSocket.id,
            targetUserId,
          );
          if (removedUserId) {
            emitBoardPresenceLeft(joinedBoardId, [removedUserId]);
          }
        }
      }
    }
  };

  const evictOrganizationRoom = async (organizationId: string) => {
    const orgRoomName = organizationRoom(organizationId);
    const sockets = await io.in(orgRoomName).fetchSockets();
    for (const remoteSocket of sockets) {
      await remoteSocket.leave(orgRoomName);
      for (const [joinedBoardId, joinedOrgId] of remoteSocket.data.boardOrgs.entries()) {
        if (joinedOrgId === organizationId) {
          await remoteSocket.leave(boardRoom(joinedBoardId));
          remoteSocket.data.boardOrgs.delete(joinedBoardId);
          presenceRegistry.leaveBoard(joinedBoardId, remoteSocket.id, remoteSocket.data.user.id);
        }
      }
    }

    // Also clear any sockets joined only to child board rooms under the deleted organization.
    const allSockets = await io.fetchSockets();
    for (const remoteSocket of allSockets) {
      for (const [joinedBoardId, joinedOrgId] of remoteSocket.data.boardOrgs.entries()) {
        if (joinedOrgId === organizationId) {
          await remoteSocket.leave(boardRoom(joinedBoardId));
          remoteSocket.data.boardOrgs.delete(joinedBoardId);
          presenceRegistry.leaveBoard(joinedBoardId, remoteSocket.id, remoteSocket.data.user.id);
        }
      }
    }
  };

  const runBackgroundEviction = (context: string, task: Promise<void>) => {
    void task.catch((error) => {
      logger.warn({ err: error, context }, 'Background socket room eviction failed');
    });
  };

  const broadcastPacket = (packet: RealtimeDispatchPacket) => {
    if (packet.activity) {
      // Board-scoped activity is delivered only to joined members of that board to avoid
      // leaking private board metadata to non-member organization viewers/members.
      const roomTarget = packet.activity.boardId
        ? boardRoom(packet.activity.boardId)
        : organizationRoom(packet.activity.organizationId);
      io.to(roomTarget).emit('activity:created', { activity: packet.activity });
    }

    for (const notification of packet.notifications) {
      io.to(userRoom(notification.recipientId)).emit('notification:created', { notification });
    }

    const detail = packet.detail;
    if (!detail) {
      return;
    }

    if (detail.event === 'organization:member_removed') {
      io.to([organizationRoom(packet.organizationId), userRoom(detail.userId)]).emit(
        'organization:member_removed',
        {
          organizationId: packet.organizationId,
          userId: detail.userId,
          actorId: packet.actorId,
          timestamp: packet.timestamp,
        },
      );
      runBackgroundEviction(
        'organization:member_removed',
        evictUserFromOrganization(packet.organizationId, detail.userId),
      );
      return;
    }

    if (detail.event === 'organization:deleted') {
      io.to(organizationRoom(packet.organizationId)).emit('organization:deleted', {
        organizationId: packet.organizationId,
        actorId: packet.actorId,
        timestamp: packet.timestamp,
      });
      runBackgroundEviction('organization:deleted', evictOrganizationRoom(packet.organizationId));
      return;
    }

    if (!packet.boardId) {
      return;
    }

    const meta: SocketBoardEventMeta = {
      boardId: packet.boardId,
      organizationId: packet.organizationId,
      actorId: packet.actorId,
      timestamp: packet.timestamp,
    };
    const bRoom = boardRoom(packet.boardId);

    switch (detail.event) {
      case 'board:updated':
        io.to(bRoom).emit('board:updated', {
          ...meta,
          board: detail.board,
        });
        break;
      case 'board:deleted':
        io.to(bRoom).emit('board:deleted', meta);
        runBackgroundEviction('board:deleted', evictBoardRoom(packet.boardId));
        break;
      case 'board:member_added':
        io.to([bRoom, userRoom(detail.member.userId)]).emit('board:member_added', {
          ...meta,
          member: detail.member,
        });
        break;
      case 'board:member_updated':
        io.to([bRoom, userRoom(detail.member.userId)]).emit('board:member_updated', {
          ...meta,
          member: detail.member,
        });
        break;
      case 'board:member_removed':
        io.to([bRoom, userRoom(detail.userId)]).emit('board:member_removed', {
          ...meta,
          memberId: detail.memberId,
          userId: detail.userId,
        });
        runBackgroundEviction(
          'board:member_removed',
          evictUserFromBoard(packet.boardId, detail.userId),
        );
        break;
      case 'list:created':
        io.to(bRoom).emit('list:created', { ...meta, list: detail.list });
        break;
      case 'list:updated':
        io.to(bRoom).emit('list:updated', { ...meta, list: detail.list });
        break;
      case 'list:reordered':
        io.to(bRoom).emit('list:reordered', { ...meta, listIds: detail.listIds });
        break;
      case 'list:deleted':
        io.to(bRoom).emit('list:deleted', { ...meta, listId: detail.listId });
        break;
      case 'card:created':
        io.to(bRoom).emit('card:created', { ...meta, card: detail.card });
        break;
      case 'card:updated':
        io.to(bRoom).emit('card:updated', { ...meta, card: detail.card });
        break;
      case 'card:moved':
        io.to(bRoom).emit('card:moved', {
          ...meta,
          cardId: detail.cardId,
          fromListId: detail.fromListId,
          toListId: detail.toListId,
          position: detail.position,
        });
        break;
      case 'card:deleted':
        io.to(bRoom).emit('card:deleted', {
          ...meta,
          cardId: detail.cardId,
          listId: detail.listId,
        });
        break;
      case 'card:label_added':
        io.to(bRoom).emit('card:label_added', {
          ...meta,
          cardId: detail.cardId,
          labelId: detail.labelId,
        });
        break;
      case 'card:label_removed':
        io.to(bRoom).emit('card:label_removed', {
          ...meta,
          cardId: detail.cardId,
          labelId: detail.labelId,
        });
        break;
      case 'comment:created':
        io.to(bRoom).emit('comment:created', { ...meta, comment: detail.comment });
        break;
      case 'comment:updated':
        io.to(bRoom).emit('comment:updated', { ...meta, comment: detail.comment });
        break;
      case 'comment:deleted':
        io.to(bRoom).emit('comment:deleted', {
          ...meta,
          commentId: detail.commentId,
          cardId: detail.cardId,
        });
        break;
      case 'label:created':
        io.to(bRoom).emit('label:created', { ...meta, label: detail.label });
        break;
      case 'label:updated':
        io.to(bRoom).emit('label:updated', { ...meta, label: detail.label });
        break;
      case 'label:deleted':
        io.to(bRoom).emit('label:deleted', { ...meta, labelId: detail.labelId });
        break;
    }
  };

  const unsubscribe = realtimeGateway?.subscribe(broadcastPacket);

  const close = async (): Promise<void> => {
    unsubscribe?.();
    await new Promise<void>((resolve) => {
      io.close(() => {
        resolve();
      });
    });
  };

  return {
    io,
    presenceRegistry,
    close,
  };
}
