import type { ID, ISODateString } from './common.js';
import type { UserSummary } from './user.js';

export const ACTIVITY_TYPES = [
  'board.created',
  'board.updated',
  'board_member.added',
  'board_member.removed',
  'member.added',
  'member.removed',
  'list.created',
  'list.updated',
  'list.reordered',
  'list.deleted',
  'card.created',
  'card.updated',
  'card.moved',
  'card.assigned',
  'card.deleted',
  'card.label_added',
  'card.label_removed',
  'comment.created',
  'comment.updated',
  'comment.deleted',
  'label.created',
  'label.updated',
  'label.deleted',
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type ActivityEntityType =
  'board' | 'list' | 'card' | 'comment' | 'label' | 'member' | 'board_member';

export interface Activity {
  id: ID;
  organizationId: ID;
  boardId: ID | null;
  listId: ID | null;
  cardId: ID | null;
  actorId: ID;
  type: ActivityType;
  entityType: ActivityEntityType;
  entityId: ID;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: ISODateString;
}

export interface ActivityDto extends Activity {
  actor: UserSummary;
}
