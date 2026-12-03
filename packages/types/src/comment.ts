import type { ID, ISODateString, Timestamps } from './common.js';
import type { UserSummary } from './user.js';

export interface Comment extends Timestamps {
  id: ID;
  cardId: ID;
  listId: ID;
  boardId: ID;
  organizationId: ID;
  authorId: ID;
  content: string;
  editedAt: ISODateString | null;
}

export interface CommentDto extends Comment {
  author: UserSummary;
}
