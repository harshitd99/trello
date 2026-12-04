import type { Board, BoardMembership, BoardRole, OrganizationMembership } from '@trello/types';
import { PERMISSIONS, type Permission } from '../permissions.js';
import { isValidBoardRole } from '../roles.js';
import type { AuthorizationActor, AuthorizationDecision } from '../types.js';
import { buildBoardAllowDecision, denyDecision, validateBoardBoundary } from './shared.js';

export interface BoardPolicyInput {
  actor: AuthorizationActor | null | undefined;
  board: Board | null | undefined;
  expectedOrganizationId?: string;
  organizationMembership: OrganizationMembership | null | undefined;
  boardMembership: BoardMembership | null | undefined;
  permission: Permission;
}

const ALLOWED_BOARD_POLICY_PERMISSIONS = new Set<Permission>([
  PERMISSIONS.BOARD_READ,
  PERMISSIONS.BOARD_UPDATE,
  PERMISSIONS.BOARD_DELETE,
  PERMISSIONS.BOARD_MANAGE_MEMBERS,
  PERMISSIONS.LIST_CREATE,
  PERMISSIONS.LIST_READ,
  PERMISSIONS.LIST_UPDATE,
  PERMISSIONS.CARD_READ,
  PERMISSIONS.CARD_CREATE,
  PERMISSIONS.CARD_UPDATE,
  PERMISSIONS.CARD_DELETE,
]);

/**
 * Evaluates board-level operations. Enforces active organization membership
 * AND board membership on the target board.
 */
export function evaluateBoardPolicy(input: BoardPolicyInput): AuthorizationDecision {
  if (!ALLOWED_BOARD_POLICY_PERMISSIONS.has(input.permission)) {
    return denyDecision(
      input.permission,
      'INVALID_CONTEXT',
      `Permission "${input.permission}" is not valid for board policy`,
    );
  }

  const boundary = validateBoardBoundary({
    actor: input.actor,
    board: input.board,
    expectedOrganizationId: input.expectedOrganizationId,
    organizationMembership: input.organizationMembership,
    boardMembership: input.boardMembership,
    permission: input.permission,
  });

  if (!boundary.ok) {
    return boundary.decision;
  }

  return buildBoardAllowDecision(boundary.value, input.permission);
}

export type BoardMemberAction = 'add' | 'update_role' | 'remove';

export interface BoardMemberPolicyInput {
  actor: AuthorizationActor | null | undefined;
  board: Board | null | undefined;
  actorOrganizationMembership: OrganizationMembership | null | undefined;
  actorBoardMembership: BoardMembership | null | undefined;
  action: BoardMemberAction;
  targetUserId?: string;
  targetOrganizationMembership?: OrganizationMembership | null;
  targetBoardMembership?: BoardMembership | null;
  requestedRole?: BoardRole;
}

/**
 * Evaluates board membership management operations (add/update role/remove).
 * Guarantees that board members always possess active organization membership
 * in the board's parent organization.
 */
export function evaluateBoardMemberPolicy(input: BoardMemberPolicyInput): AuthorizationDecision {
  const permission = PERMISSIONS.BOARD_MANAGE_MEMBERS;
  const boundary = validateBoardBoundary({
    actor: input.actor,
    board: input.board,
    organizationMembership: input.actorOrganizationMembership,
    boardMembership: input.actorBoardMembership,
    permission,
  });

  if (!boundary.ok) {
    return boundary.decision;
  }

  const { actor, board } = boundary.value;

  if (input.action === 'add') {
    if (!isValidBoardRole(input.requestedRole)) {
      return denyDecision(permission, 'INVALID_CONTEXT', 'A valid board role is required');
    }

    if (input.targetUserId && input.targetUserId === actor.id) {
      return denyDecision(
        permission,
        'SELF_MODIFICATION_DENIED',
        'Users cannot modify their own board membership',
      );
    }

    const targetOrgMembership = input.targetOrganizationMembership;
    if (
      !targetOrgMembership ||
      targetOrgMembership.organizationId !== board.organizationId ||
      (input.targetUserId && targetOrgMembership.userId !== input.targetUserId)
    ) {
      return denyDecision(
        permission,
        'TARGET_NOT_ORGANIZATION_MEMBER',
        'Target user must be an active member of the board organization',
      );
    }

    if (targetOrgMembership.role === 'viewer' && input.requestedRole !== 'viewer') {
      return denyDecision(
        permission,
        'PRIVILEGE_ESCALATION',
        'Organization viewers cannot be assigned mutating board roles',
      );
    }

    return buildBoardAllowDecision(boundary.value, permission);
  }

  const targetBoardMembership = input.targetBoardMembership;
  if (!targetBoardMembership) {
    return denyDecision(permission, 'RESOURCE_NOT_FOUND', 'Target board membership was not found');
  }

  if (
    targetBoardMembership.boardId !== board.id ||
    targetBoardMembership.organizationId !== board.organizationId
  ) {
    return denyDecision(
      permission,
      'RESOURCE_MISMATCH',
      'Target board membership does not belong to this board or organization',
    );
  }

  if (targetBoardMembership.userId === actor.id) {
    return denyDecision(
      permission,
      'SELF_MODIFICATION_DENIED',
      'Board admins cannot modify or remove their own board membership',
    );
  }

  if (input.action === 'update_role') {
    if (!isValidBoardRole(input.requestedRole)) {
      return denyDecision(permission, 'INVALID_CONTEXT', 'A valid new board role is required');
    }

    if (
      input.targetOrganizationMembership &&
      input.targetOrganizationMembership.organizationId === board.organizationId &&
      input.targetOrganizationMembership.userId === targetBoardMembership.userId &&
      input.targetOrganizationMembership.role === 'viewer' &&
      input.requestedRole !== 'viewer'
    ) {
      return denyDecision(
        permission,
        'PRIVILEGE_ESCALATION',
        'Organization viewers cannot be elevated to mutating board roles',
      );
    }
  }

  return buildBoardAllowDecision(boundary.value, permission);
}
