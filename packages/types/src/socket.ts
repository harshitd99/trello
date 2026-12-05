import type { ActivityDto } from './activity.js';
import type { ApiError } from './api.js';
import type { Board, BoardMemberDto } from './board.js';
import type { Card } from './card.js';
import type { CommentDto } from './comment.js';
import type { ID, ISODateString } from './common.js';
import type { Label } from './label.js';
import type { List } from './list.js';
import type { Notification } from './notification.js';
import type { UserSummary } from './user.js';

export type BoardRoom = `board:${ID}`;
export type OrganizationRoom = `organization:${ID}`;
export type UserRoom = `user:${ID}`;

export type SocketAck<T = void> = { ok: true; data: T } | { ok: false; error: ApiError };

export type PresenceStatus = 'online' | 'away';

export interface BoardPresenceUser {
  user: UserSummary;
  status: PresenceStatus;
  lastSeenAt: ISODateString;
}

export interface SocketBoardEventMeta {
  boardId: ID;
  organizationId: ID;
  actorId: ID;
  timestamp: ISODateString;
}

export interface ClientToServerEvents {
  'board:join': (payload: { boardId: ID }, ack?: (res: SocketAck<{ boardId: ID }>) => void) => void;
  'board:leave': (payload: { boardId: ID }) => void;
  'organization:join': (
    payload: { organizationId: ID },
    ack?: (res: SocketAck<{ organizationId: ID }>) => void,
  ) => void;
  'organization:leave': (payload: { organizationId: ID }) => void;
  'presence:update': (payload: { boardId: ID; status: PresenceStatus }) => void;
}

export interface ServerToClientEvents {
  'board:updated': (payload: SocketBoardEventMeta & { board: Board }) => void;
  'board:deleted': (payload: SocketBoardEventMeta) => void;

  'board:member_added': (payload: SocketBoardEventMeta & { member: BoardMemberDto }) => void;
  'board:member_updated': (payload: SocketBoardEventMeta & { member: BoardMemberDto }) => void;
  'board:member_removed': (payload: SocketBoardEventMeta & { memberId: ID; userId: ID }) => void;

  'list:created': (payload: SocketBoardEventMeta & { list: List }) => void;
  'list:updated': (payload: SocketBoardEventMeta & { list: List }) => void;
  'list:reordered': (payload: SocketBoardEventMeta & { listIds: ID[] }) => void;
  'list:deleted': (payload: SocketBoardEventMeta & { listId: ID }) => void;

  'card:created': (payload: SocketBoardEventMeta & { card: Card }) => void;
  'card:updated': (payload: SocketBoardEventMeta & { card: Card }) => void;
  'card:moved': (
    payload: SocketBoardEventMeta & {
      cardId: ID;
      fromListId: ID;
      toListId: ID;
      position: number;
    },
  ) => void;
  'card:deleted': (payload: SocketBoardEventMeta & { cardId: ID; listId: ID }) => void;
  'card:label_added': (payload: SocketBoardEventMeta & { cardId: ID; labelId: ID }) => void;
  'card:label_removed': (payload: SocketBoardEventMeta & { cardId: ID; labelId: ID }) => void;

  'comment:created': (payload: SocketBoardEventMeta & { comment: CommentDto }) => void;
  'comment:updated': (payload: SocketBoardEventMeta & { comment: CommentDto }) => void;
  'comment:deleted': (payload: SocketBoardEventMeta & { commentId: ID; cardId: ID }) => void;

  'label:created': (payload: SocketBoardEventMeta & { label: Label }) => void;
  'label:updated': (payload: SocketBoardEventMeta & { label: Label }) => void;
  'label:deleted': (payload: SocketBoardEventMeta & { labelId: ID }) => void;

  'presence:state': (payload: { boardId: ID; users: BoardPresenceUser[] }) => void;
  'presence:joined': (payload: { boardId: ID; user: BoardPresenceUser }) => void;
  'presence:left': (payload: { boardId: ID; userId: ID }) => void;

  'activity:created': (payload: { activity: ActivityDto }) => void;
  'notification:created': (payload: { notification: Notification }) => void;
  'organization:member_removed': (payload: {
    organizationId: ID;
    userId: ID;
    actorId: ID;
    timestamp: ISODateString;
  }) => void;
  'organization:deleted': (payload: {
    organizationId: ID;
    actorId: ID;
    timestamp: ISODateString;
  }) => void;

  'socket:error': (payload: ApiError) => void;
}
