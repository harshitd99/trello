import type { BoardRole, OrganizationRole } from '@trello/types';

/**
 * Explicit permission constants grouped by domain resource and operation.
 */
export const PERMISSIONS = Object.freeze({
  ORGANIZATION_READ: 'organization:read',
  ORGANIZATION_UPDATE: 'organization:update',
  ORGANIZATION_DELETE: 'organization:delete',

  MEMBER_READ: 'member:read',
  MEMBER_ADD: 'member:add',
  MEMBER_UPDATE_ROLE: 'member:update_role',
  MEMBER_REMOVE: 'member:remove',

  BOARD_CREATE: 'board:create',
  BOARD_READ: 'board:read',
  BOARD_UPDATE: 'board:update',
  BOARD_DELETE: 'board:delete',
  BOARD_MANAGE_MEMBERS: 'board:manage_members',

  LIST_READ: 'list:read',
  LIST_CREATE: 'list:create',
  LIST_UPDATE: 'list:update',
  LIST_DELETE: 'list:delete',

  CARD_READ: 'card:read',
  CARD_CREATE: 'card:create',
  CARD_UPDATE: 'card:update',
  CARD_DELETE: 'card:delete',
  CARD_MOVE: 'card:move',
  CARD_ASSIGN: 'card:assign',

  COMMENT_READ: 'comment:read',
  COMMENT_CREATE: 'comment:create',
  COMMENT_UPDATE: 'comment:update',
  COMMENT_DELETE: 'comment:delete',
} as const);

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.freeze(Object.values(PERMISSIONS));

export type OrganizationPermission =
  | typeof PERMISSIONS.ORGANIZATION_READ
  | typeof PERMISSIONS.ORGANIZATION_UPDATE
  | typeof PERMISSIONS.ORGANIZATION_DELETE;

export type MemberPermission =
  | typeof PERMISSIONS.MEMBER_READ
  | typeof PERMISSIONS.MEMBER_ADD
  | typeof PERMISSIONS.MEMBER_UPDATE_ROLE
  | typeof PERMISSIONS.MEMBER_REMOVE;

export type OrganizationScopedPermission =
  OrganizationPermission | MemberPermission | typeof PERMISSIONS.BOARD_CREATE;

export type BoardPermission =
  | typeof PERMISSIONS.BOARD_READ
  | typeof PERMISSIONS.BOARD_UPDATE
  | typeof PERMISSIONS.BOARD_DELETE
  | typeof PERMISSIONS.BOARD_MANAGE_MEMBERS;

export type ListPermission =
  | typeof PERMISSIONS.LIST_READ
  | typeof PERMISSIONS.LIST_CREATE
  | typeof PERMISSIONS.LIST_UPDATE
  | typeof PERMISSIONS.LIST_DELETE;

export type CardPermission =
  | typeof PERMISSIONS.CARD_READ
  | typeof PERMISSIONS.CARD_CREATE
  | typeof PERMISSIONS.CARD_UPDATE
  | typeof PERMISSIONS.CARD_DELETE
  | typeof PERMISSIONS.CARD_MOVE
  | typeof PERMISSIONS.CARD_ASSIGN;

export type CommentPermission =
  | typeof PERMISSIONS.COMMENT_READ
  | typeof PERMISSIONS.COMMENT_CREATE
  | typeof PERMISSIONS.COMMENT_UPDATE
  | typeof PERMISSIONS.COMMENT_DELETE;

export type BoardScopedPermission =
  BoardPermission | ListPermission | CardPermission | CommentPermission;

export const READ_ONLY_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  PERMISSIONS.ORGANIZATION_READ,
  PERMISSIONS.MEMBER_READ,
  PERMISSIONS.BOARD_READ,
  PERMISSIONS.LIST_READ,
  PERMISSIONS.CARD_READ,
  PERMISSIONS.COMMENT_READ,
]);

/**
 * Role-to-permission matrix for organization-scoped operations.
 */
export const ORGANIZATION_ROLE_PERMISSIONS: Readonly<
  Record<OrganizationRole, ReadonlySet<OrganizationScopedPermission>>
> = Object.freeze({
  owner: new Set<OrganizationScopedPermission>([
    PERMISSIONS.ORGANIZATION_READ,
    PERMISSIONS.ORGANIZATION_UPDATE,
    PERMISSIONS.ORGANIZATION_DELETE,
    PERMISSIONS.MEMBER_READ,
    PERMISSIONS.MEMBER_ADD,
    PERMISSIONS.MEMBER_UPDATE_ROLE,
    PERMISSIONS.MEMBER_REMOVE,
    PERMISSIONS.BOARD_CREATE,
  ]),
  admin: new Set<OrganizationScopedPermission>([
    PERMISSIONS.ORGANIZATION_READ,
    PERMISSIONS.ORGANIZATION_UPDATE,
    PERMISSIONS.MEMBER_READ,
    PERMISSIONS.MEMBER_ADD,
    PERMISSIONS.MEMBER_UPDATE_ROLE,
    PERMISSIONS.MEMBER_REMOVE,
    PERMISSIONS.BOARD_CREATE,
  ]),
  member: new Set<OrganizationScopedPermission>([
    PERMISSIONS.ORGANIZATION_READ,
    PERMISSIONS.MEMBER_READ,
    PERMISSIONS.BOARD_CREATE,
  ]),
  viewer: new Set<OrganizationScopedPermission>([
    PERMISSIONS.ORGANIZATION_READ,
    PERMISSIONS.MEMBER_READ,
  ]),
});

/**
 * Role-to-permission matrix for board-scoped operations.
 * Note: Comment update/delete also enforce author ownership in the comment policy.
 */
export const BOARD_ROLE_PERMISSIONS: Readonly<
  Record<BoardRole, ReadonlySet<BoardScopedPermission>>
> = Object.freeze({
  admin: new Set<BoardScopedPermission>([
    PERMISSIONS.BOARD_READ,
    PERMISSIONS.BOARD_UPDATE,
    PERMISSIONS.BOARD_DELETE,
    PERMISSIONS.BOARD_MANAGE_MEMBERS,
    PERMISSIONS.LIST_READ,
    PERMISSIONS.LIST_CREATE,
    PERMISSIONS.LIST_UPDATE,
    PERMISSIONS.LIST_DELETE,
    PERMISSIONS.CARD_READ,
    PERMISSIONS.CARD_CREATE,
    PERMISSIONS.CARD_UPDATE,
    PERMISSIONS.CARD_DELETE,
    PERMISSIONS.CARD_MOVE,
    PERMISSIONS.CARD_ASSIGN,
    PERMISSIONS.COMMENT_READ,
    PERMISSIONS.COMMENT_CREATE,
    PERMISSIONS.COMMENT_UPDATE,
    PERMISSIONS.COMMENT_DELETE,
  ]),
  member: new Set<BoardScopedPermission>([
    PERMISSIONS.BOARD_READ,
    PERMISSIONS.LIST_READ,
    PERMISSIONS.LIST_CREATE,
    PERMISSIONS.LIST_UPDATE,
    PERMISSIONS.LIST_DELETE,
    PERMISSIONS.CARD_READ,
    PERMISSIONS.CARD_CREATE,
    PERMISSIONS.CARD_UPDATE,
    PERMISSIONS.CARD_DELETE,
    PERMISSIONS.CARD_MOVE,
    PERMISSIONS.CARD_ASSIGN,
    PERMISSIONS.COMMENT_READ,
    PERMISSIONS.COMMENT_CREATE,
    PERMISSIONS.COMMENT_UPDATE,
    PERMISSIONS.COMMENT_DELETE,
  ]),
  viewer: new Set<BoardScopedPermission>([
    PERMISSIONS.BOARD_READ,
    PERMISSIONS.LIST_READ,
    PERMISSIONS.CARD_READ,
    PERMISSIONS.COMMENT_READ,
  ]),
});

export function isReadOnlyPermission(permission: Permission): boolean {
  return READ_ONLY_PERMISSIONS.has(permission);
}

export function hasOrganizationRolePermission(
  role: OrganizationRole,
  permission: Permission,
): boolean {
  const allowed = ORGANIZATION_ROLE_PERMISSIONS[role];
  return Boolean(allowed && allowed.has(permission as OrganizationScopedPermission));
}

export function hasBoardRolePermission(role: BoardRole, permission: Permission): boolean {
  const allowed = BOARD_ROLE_PERMISSIONS[role];
  return Boolean(allowed && allowed.has(permission as BoardScopedPermission));
}

export function getOrganizationRolePermissions(
  role: OrganizationRole,
): readonly OrganizationScopedPermission[] {
  return Array.from(ORGANIZATION_ROLE_PERMISSIONS[role] ?? []);
}

export function getBoardRolePermissions(role: BoardRole): readonly BoardScopedPermission[] {
  return Array.from(BOARD_ROLE_PERMISSIONS[role] ?? []);
}
