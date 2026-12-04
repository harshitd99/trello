/**
 * System-level roles. Kept strictly separate from organization and board
 * membership roles so tenant authorization remains scoped to resources.
 */
export const GLOBAL_ROLES = ['user'] as const;

export type GlobalRole = (typeof GLOBAL_ROLES)[number];

export const ORGANIZATION_ROLES = ['owner', 'admin', 'member', 'viewer'] as const;

export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

export const BOARD_ROLES = ['admin', 'member', 'viewer'] as const;

export type BoardRole = (typeof BOARD_ROLES)[number];
