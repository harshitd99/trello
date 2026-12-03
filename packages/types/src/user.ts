import type { ID, Timestamps } from './common.js';
import type { GlobalRole } from './roles.js';

export const USER_STATUSES = ['active', 'disabled'] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * Public user domain contract. Sensitive persistence fields such as password
 * hashes and refresh-token hashes are intentionally excluded.
 */
export interface User extends Timestamps {
  id: ID;
  username: string;
  email: string;
  name: string;
  status: UserStatus;
  globalRole: GlobalRole;
}

/**
 * Lightweight user projection embedded in member, author, and assignee DTOs.
 */
export interface UserSummary {
  id: ID;
  username: string;
  email: string;
  name: string;
}
