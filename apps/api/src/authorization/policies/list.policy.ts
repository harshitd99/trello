import type { Board, BoardMembership, List, OrganizationMembership } from '@trello/types';
import { PERMISSIONS, type Permission } from '../permissions.js';
import type { AuthorizationActor, AuthorizationDecision } from '../types.js';
import {
  buildBoardAllowDecision,
  denyDecision,
  validateActor,
  validateBoardBoundary,
} from './shared.js';

export interface ListPolicyInput {
  actor: AuthorizationActor | null | undefined;
  board: Board | null | undefined;
  list?: List | null;
  organizationMembership: OrganizationMembership | null | undefined;
  boardMembership: BoardMembership | null | undefined;
  permission: Permission;
}

const ALLOWED_LIST_POLICY_PERMISSIONS = new Set<Permission>([
  PERMISSIONS.LIST_READ,
  PERMISSIONS.LIST_CREATE,
  PERMISSIONS.LIST_UPDATE,
  PERMISSIONS.LIST_DELETE,
]);

/**
 * Evaluates list operations within a board and organization boundary.
 */
export function evaluateListPolicy(input: ListPolicyInput): AuthorizationDecision {
  const actorError = validateActor(input.actor, input.permission);
  if (actorError) {
    return actorError;
  }

  if (!ALLOWED_LIST_POLICY_PERMISSIONS.has(input.permission)) {
    return denyDecision(
      input.permission,
      'INVALID_CONTEXT',
      `Permission "${input.permission}" is not valid for list policy`,
    );
  }

  if (input.permission !== PERMISSIONS.LIST_CREATE) {
    if (!input.list) {
      return denyDecision(input.permission, 'RESOURCE_NOT_FOUND', 'Target list was not found');
    }

    if (
      input.board &&
      (input.list.boardId !== input.board.id ||
        input.list.organizationId !== input.board.organizationId)
    ) {
      return denyDecision(
        input.permission,
        'RESOURCE_MISMATCH',
        'List does not belong to the target board or organization',
      );
    }
  }

  const boundary = validateBoardBoundary({
    actor: input.actor,
    board: input.board,
    organizationMembership: input.organizationMembership,
    boardMembership: input.boardMembership,
    permission: input.permission,
  });

  if (!boundary.ok) {
    return boundary.decision;
  }

  return buildBoardAllowDecision(boundary.value, input.permission);
}
