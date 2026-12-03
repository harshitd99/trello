import type { Board, BoardMembership, Card, List, OrganizationMembership } from '@trello/types';
import { PERMISSIONS, type Permission } from '../permissions.js';
import type { AuthorizationActor, AuthorizationDecision } from '../types.js';
import {
  buildBoardAllowDecision,
  denyDecision,
  validateActor,
  validateBoardBoundary,
} from './shared.js';

export interface CardPolicyInput {
  actor: AuthorizationActor | null | undefined;
  board: Board | null | undefined;
  list?: List | null;
  targetList?: List | null;
  card?: Card | null;
  organizationMembership: OrganizationMembership | null | undefined;
  boardMembership: BoardMembership | null | undefined;
  assigneeIds?: readonly string[];
  assigneeOrganizationMemberships?: readonly OrganizationMembership[];
  permission: Permission;
}

const ALLOWED_CARD_POLICY_PERMISSIONS = new Set<Permission>([
  PERMISSIONS.CARD_READ,
  PERMISSIONS.CARD_CREATE,
  PERMISSIONS.CARD_UPDATE,
  PERMISSIONS.CARD_DELETE,
  PERMISSIONS.CARD_MOVE,
  PERMISSIONS.CARD_ASSIGN,
]);

/**
 * Evaluates card operations while validating list/board/organization hierarchy
 * and preventing cross-board moves or cross-organization assignments.
 */
export function evaluateCardPolicy(input: CardPolicyInput): AuthorizationDecision {
  const actorError = validateActor(input.actor, input.permission);
  if (actorError) {
    return actorError;
  }

  if (!ALLOWED_CARD_POLICY_PERMISSIONS.has(input.permission)) {
    return denyDecision(
      input.permission,
      'INVALID_CONTEXT',
      `Permission "${input.permission}" is not valid for card policy`,
    );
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

  const { board } = boundary.value;

  if (input.list) {
    if (input.list.boardId !== board.id || input.list.organizationId !== board.organizationId) {
      return denyDecision(
        input.permission,
        'RESOURCE_MISMATCH',
        'List does not belong to the target board or organization',
      );
    }
  }

  if (input.permission === PERMISSIONS.CARD_CREATE) {
    if (!input.list) {
      return denyDecision(
        input.permission,
        'RESOURCE_NOT_FOUND',
        'Target list is required for card creation',
      );
    }
  } else {
    if (!input.card) {
      return denyDecision(input.permission, 'RESOURCE_NOT_FOUND', 'Target card was not found');
    }

    if (
      input.card.boardId !== board.id ||
      input.card.organizationId !== board.organizationId ||
      (input.list && input.card.listId !== input.list.id)
    ) {
      return denyDecision(
        input.permission,
        'RESOURCE_MISMATCH',
        'Card does not belong to the target list, board, or organization',
      );
    }
  }

  if (input.permission === PERMISSIONS.CARD_MOVE && input.targetList) {
    if (
      input.targetList.boardId !== board.id ||
      input.targetList.organizationId !== board.organizationId
    ) {
      return denyDecision(
        input.permission,
        'RESOURCE_MISMATCH',
        'Cards cannot be moved to a list in another board or organization',
      );
    }
  }

  if (input.assigneeIds && input.assigneeIds.length > 0 && input.assigneeOrganizationMemberships) {
    const validOrgMemberIds = new Set(
      input.assigneeOrganizationMemberships
        .filter((membership) => membership.organizationId === board.organizationId)
        .map((membership) => membership.userId),
    );

    const hasInvalidAssignee = input.assigneeIds.some(
      (assigneeId) => !validOrgMemberIds.has(assigneeId),
    );
    if (hasInvalidAssignee) {
      return denyDecision(
        input.permission,
        'TARGET_NOT_ORGANIZATION_MEMBER',
        'Card assignees must belong to the card organization',
      );
    }
  }

  return buildBoardAllowDecision(boundary.value, input.permission);
}
