import type { ID, ISODateString, Timestamps } from './common.js';

export const NOTIFICATION_TYPES = [
  'card_assigned',
  'card_commented',
  'card_moved',
  'board_member_added',
  'organization_member_added',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface Notification extends Timestamps {
  id: ID;
  recipientId: ID;
  actorId: ID | null;
  organizationId: ID | null;
  boardId: ID | null;
  cardId: ID | null;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  readAt: ISODateString | null;
}

export interface NotificationUnreadCount {
  unreadCount: number;
}
