import {
  BOARD_ROLES,
  ORGANIZATION_ROLES,
  type BoardRole,
  type OrganizationRole,
} from '@trello/types';

export { BOARD_ROLES, ORGANIZATION_ROLES, type BoardRole, type OrganizationRole };

/**
 * Numeric precedence for organization roles.
 * Higher values represent broader administrative privileges.
 */
export const ORGANIZATION_ROLE_HIERARCHY: Readonly<Record<OrganizationRole, number>> =
  Object.freeze({
    viewer: 1,
    member: 2,
    admin: 3,
    owner: 4,
  });

/**
 * Numeric precedence for board roles.
 * Higher values represent broader board-level privileges.
 */
export const BOARD_ROLE_HIERARCHY: Readonly<Record<BoardRole, number>> = Object.freeze({
  viewer: 1,
  member: 2,
  admin: 3,
});

export function isValidOrganizationRole(role: unknown): role is OrganizationRole {
  return typeof role === 'string' && (ORGANIZATION_ROLES as readonly string[]).includes(role);
}

export function isValidBoardRole(role: unknown): role is BoardRole {
  return typeof role === 'string' && (BOARD_ROLES as readonly string[]).includes(role);
}

export function getOrganizationRoleRank(role: OrganizationRole): number {
  return ORGANIZATION_ROLE_HIERARCHY[role];
}

export function getBoardRoleRank(role: BoardRole): number {
  return BOARD_ROLE_HIERARCHY[role];
}

/**
 * Checks whether an actor's organization role meets or exceeds the minimum required role.
 */
export function isOrganizationRoleAtLeast(
  actorRole: OrganizationRole,
  requiredRole: OrganizationRole,
): boolean {
  return getOrganizationRoleRank(actorRole) >= getOrganizationRoleRank(requiredRole);
}

/**
 * Checks whether an actor's board role meets or exceeds the minimum required role.
 */
export function isBoardRoleAtLeast(actorRole: BoardRole, requiredRole: BoardRole): boolean {
  return getBoardRoleRank(actorRole) >= getBoardRoleRank(requiredRole);
}

/**
 * Checks whether an actor's organization role can manage a target role.
 * Only administrative roles (owner, admin) may manage members, and only roles
 * strictly below their own non-owner rank.
 */
export function canManageOrganizationRole(
  actorRole: OrganizationRole,
  targetRole: OrganizationRole,
): boolean {
  if (!isOrganizationRoleAtLeast(actorRole, 'admin') || targetRole === 'owner') {
    return false;
  }
  return getOrganizationRoleRank(actorRole) > getOrganizationRoleRank(targetRole);
}

/**
 * Checks whether an actor's board role strictly outranks or administers a target board role.
 * Board admins can manage all board roles (admin, member, viewer) except modifying their own role.
 */
export function canManageBoardRole(actorRole: BoardRole): boolean {
  return actorRole === 'admin';
}
