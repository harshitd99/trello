import type { ID, ISODateString, Timestamps } from './common.js';
import type { Label } from './label.js';
import type { UserSummary } from './user.js';

export interface Card extends Timestamps {
  id: ID;
  listId: ID;
  boardId: ID;
  organizationId: ID;
  title: string;
  description?: string;
  position: number;
  assigneeIds: ID[];
  labelIds: ID[];
  dueDate: ISODateString | null;
  isArchived: boolean;
  createdById: ID;
}

export interface CardDetailDto extends Card {
  assignees: UserSummary[];
  labels: Label[];
  commentCount: number;
}
