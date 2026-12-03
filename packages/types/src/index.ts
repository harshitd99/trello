export type ID = string;

export type GlobalRole = 'user';

export type OrganizationRole = 'owner' | 'admin' | 'member' | 'viewer';

export type BoardRole = 'admin' | 'member' | 'viewer';

export interface User {
  id: ID;
  email: string;
  name: string;
  globalRole: GlobalRole;
}

export interface Organization {
  id: ID;
  name: string;
  slug: string;
  ownerId: ID;
}

export interface OrganizationMembership {
  id: ID;
  organizationId: ID;
  userId: ID;
  role: OrganizationRole;
}

export interface Board {
  id: ID;
  organizationId: ID;
  name: string;
}

/**
 * Board membership requires active organization membership, which must be
 * enforced at runtime by backend services, authorization policies, and DB constraints.
 */
export interface BoardMembership {
  id: ID;
  boardId: ID;
  organizationId: ID;
  userId: ID;
  role: BoardRole;
}
