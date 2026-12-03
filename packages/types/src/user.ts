import type { ID, Timestamps } from './common.js';
import type { GlobalRole } from './roles.js';

/**
 * Public user domain contract. Sensitive persistence fields such as password
 * hashes and refresh-token hashes are intentionally excluded.
 */
export interface User extends Timestamps {
  id: ID;
  email: string;
  name: string;
  globalRole: GlobalRole;
}

/**
 * Lightweight user projection embedded in member, author, and assignee DTOs.
 */
export interface UserSummary {
  id: ID;
  email: string;
  name: string;
}
