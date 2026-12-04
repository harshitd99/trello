import type {
  Board,
  BoardMembership,
  BoardRole,
  Organization,
  OrganizationMembership,
  OrganizationRole,
} from '@trello/types';
import { hasBoardRolePermission, isReadOnlyPermission, type Permission } from '../permissions.js';
import { isValidBoardRole, isValidOrganizationRole } from '../roles.js';
import type {
  AuthorizationActor,
  AuthorizationAllowDecision,
  AuthorizationDecision,
  AuthorizationDenialCode,
  AuthorizationDenyDecision,
} from '../types.js';

export function allowDecision(params: {
  permission: Permission;
  actorId: string;
  organizationId: string;
  organizationRole: OrganizationRole;
  boardId?: string;
  boardRole?: BoardRole;
}): AuthorizationAllowDecision {
  return {
    allowed: true,
    permission: params.permission,
    actorId: params.actorId,
    organizationId: params.organizationId,
    organizationRole: params.organizationRole,
    ...(params.boardId !== undefined ? { boardId: params.boardId } : {}),
    ...(params.boardRole !== undefined ? { boardRole: params.boardRole } : {}),
  };
}

export function denyDecision(
  permission: Permission,
  code: AuthorizationDenialCode,
  reason: string,
  httpStatus: 401 | 403 = 403,
): AuthorizationDenyDecision {
  return {
    allowed: false,
    permission,
    code,
    reason,
    httpStatus,
  };
}

export function validateActor(
  actor: AuthorizationActor | null | undefined,
  permission: Permission,
): AuthorizationDenyDecision | null {
  if (!actor || !actor.id || actor.id.trim().length === 0) {
    return denyDecision(permission, 'UNAUTHENTICATED', 'Authenticated user is required', 401);
  }

  if (actor.status !== 'active') {
    return denyDecision(permission, 'INACTIVE_USER', 'User account is not active', 401);
  }

  return null;
}

export interface ValidatedOrganizationBoundary {
  actor: AuthorizationActor;
  organizationId: string;
  organizationMembership: OrganizationMembership;
}

export function validateOrganizationBoundary(params: {
  actor: AuthorizationActor | null | undefined;
  organizationId: string | null | undefined;
  organization?: Organization | null;
  organizationMembership: OrganizationMembership | null | undefined;
  permission: Permission;
}):
  | { ok: true; value: ValidatedOrganizationBoundary }
  | { ok: false; decision: AuthorizationDenyDecision } {
  const actorError = validateActor(params.actor, params.permission);
  if (actorError) {
    return { ok: false, decision: actorError };
  }

  const actor = params.actor!;
  const orgId = params.organizationId?.trim();
  if (!orgId) {
    return {
      ok: false,
      decision: denyDecision(params.permission, 'INVALID_CONTEXT', 'Organization ID is required'),
    };
  }

  if (params.organization && params.organization.id !== orgId) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'RESOURCE_MISMATCH',
        'Organization context does not match target organization ID',
      ),
    };
  }

  const membership = params.organizationMembership;
  if (!membership) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'NOT_ORGANIZATION_MEMBER',
        'User is not a member of the target organization',
      ),
    };
  }

  if (membership.userId !== actor.id || membership.organizationId !== orgId) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'RESOURCE_MISMATCH',
        'Organization membership does not match actor or organization',
      ),
    };
  }

  if (!isValidOrganizationRole(membership.role)) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'INVALID_CONTEXT',
        'Organization membership has an unrecognized role',
      ),
    };
  }

  return {
    ok: true,
    value: {
      actor,
      organizationId: orgId,
      organizationMembership: membership,
    },
  };
}

export interface ValidatedBoardBoundary {
  actor: AuthorizationActor;
  organizationMembership: OrganizationMembership;
  board: Board;
  boardMembership: BoardMembership;
}

export function validateBoardBoundary(params: {
  actor: AuthorizationActor | null | undefined;
  board: Board | null | undefined;
  expectedOrganizationId?: string;
  organizationMembership: OrganizationMembership | null | undefined;
  boardMembership: BoardMembership | null | undefined;
  permission: Permission;
}):
  { ok: true; value: ValidatedBoardBoundary } | { ok: false; decision: AuthorizationDenyDecision } {
  if (!params.board) {
    const actorError = validateActor(params.actor, params.permission);
    if (actorError) {
      return { ok: false, decision: actorError };
    }
    return {
      ok: false,
      decision: denyDecision(params.permission, 'RESOURCE_NOT_FOUND', 'Board was not found'),
    };
  }

  const { board } = params;
  if (params.expectedOrganizationId && board.organizationId !== params.expectedOrganizationId) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'RESOURCE_MISMATCH',
        'Board does not belong to the expected organization',
      ),
    };
  }

  const orgCheck = validateOrganizationBoundary({
    actor: params.actor,
    organizationId: board.organizationId,
    organizationMembership: params.organizationMembership,
    permission: params.permission,
  });

  if (!orgCheck.ok) {
    return orgCheck;
  }

  const { actor, organizationMembership } = orgCheck.value;
  const boardMembership = params.boardMembership;

  if (!boardMembership) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'NOT_BOARD_MEMBER',
        'User is not a member of the target board',
      ),
    };
  }

  if (
    boardMembership.userId !== actor.id ||
    boardMembership.boardId !== board.id ||
    boardMembership.organizationId !== board.organizationId
  ) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'RESOURCE_MISMATCH',
        'Board membership does not match actor, board, or organization',
      ),
    };
  }

  if (!isValidBoardRole(boardMembership.role)) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'INVALID_CONTEXT',
        'Board membership has an unrecognized role',
      ),
    };
  }

  // Organization-level viewers remain strictly read-only across all organization boards.
  if (organizationMembership.role === 'viewer' && !isReadOnlyPermission(params.permission)) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'INSUFFICIENT_ROLE',
        'Organization viewers cannot perform mutating board operations',
      ),
    };
  }

  if (!hasBoardRolePermission(boardMembership.role, params.permission)) {
    return {
      ok: false,
      decision: denyDecision(
        params.permission,
        'INSUFFICIENT_ROLE',
        `Board role "${boardMembership.role}" does not grant "${params.permission}"`,
      ),
    };
  }

  return {
    ok: true,
    value: {
      actor,
      organizationMembership,
      board,
      boardMembership,
    },
  };
}

export function buildBoardAllowDecision(
  boundary: ValidatedBoardBoundary,
  permission: Permission,
): AuthorizationDecision {
  return allowDecision({
    permission,
    actorId: boundary.actor.id,
    organizationId: boundary.board.organizationId,
    organizationRole: boundary.organizationMembership.role,
    boardId: boundary.board.id,
    boardRole: boundary.boardMembership.role,
  });
}
