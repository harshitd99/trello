import type { ID, Timestamps } from './common.js';
import type { BoardRole } from './roles.js';
import type { UserSummary } from './user.js';

export interface Board extends Timestamps {
  id: ID;
  organizationId: ID;
  name: string;
  description?: string;
  createdById: ID;
  isArchived: boolean;
}

export interface BoardSummary extends Board {
  role: BoardRole;
}

/**
 * Board membership requires active organization membership, which must be
 * enforced at runtime by backend services, authorization policies, and DB constraints.
 */
export interface BoardMembership extends Timestamps {
  id: ID;
  boardId: ID;
  organizationId: ID;
  userId: ID;
  role: BoardRole;
}

export interface BoardMemberDto extends BoardMembership {
  user: UserSummary;
}
