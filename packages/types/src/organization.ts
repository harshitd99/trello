import type { ID, Timestamps } from './common.js';
import type { OrganizationRole } from './roles.js';
import type { UserSummary } from './user.js';

export interface Organization extends Timestamps {
  id: ID;
  name: string;
  slug: string;
  description?: string;
  ownerId: ID;
}

export interface OrganizationSummary extends Organization {
  role: OrganizationRole;
}

export interface OrganizationMembership extends Timestamps {
  id: ID;
  organizationId: ID;
  userId: ID;
  role: OrganizationRole;
}

export interface OrganizationMemberDto extends OrganizationMembership {
  user: UserSummary;
}
