import type { Board, BoardMembership, Card, Comment, OrganizationMembership } from '@trello/types';
import { PERMISSIONS, type Permission } from '../permissions.js';
import type { AuthorizationActor, AuthorizationDecision } from '../types.js';
import {
  buildBoardAllowDecision,
  denyDecision,
  validateActor,
  validateBoardBoundary,
} from './shared.js';

export interface CommentPolicyInput {
  actor: AuthorizationActor | null | undefined;
  board: Board | null | undefined;
  card: Card | null | undefined;
  comment?: Comment | null;
  organizationMembership: OrganizationMembership | null | undefined;
  boardMembership: BoardMembership | null | undefined;
  permission: Permission;
}

const ALLOWED_COMMENT_POLICY_PERMISSIONS = new Set<Permission>([
  PERMISSIONS.COMMENT_READ,
  PERMISSIONS.COMMENT_CREATE,
  PERMISSIONS.COMMENT_UPDATE,
  PERMISSIONS.COMMENT_DELETE,
]);

/**
 * Evaluates comment operations.
 * Enforces board/organization hierarchy and author ownership for comment edits/deletions
 * (board admins may delete comments for moderation, while only authors may edit content).
 */
export function evaluateCommentPolicy(input: CommentPolicyInput): AuthorizationDecision {
  const actorError = validateActor(input.actor, input.permission);
  if (actorError) {
    return actorError;
  }

  if (!ALLOWED_COMMENT_POLICY_PERMISSIONS.has(input.permission)) {
    return denyDecision(
      input.permission,
      'INVALID_CONTEXT',
      `Permission "${input.permission}" is not valid for comment policy`,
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

  const { actor, board, boardMembership } = boundary.value;

  if (!input.card) {
    return denyDecision(input.permission, 'RESOURCE_NOT_FOUND', 'Target card was not found');
  }

  if (input.card.boardId !== board.id || input.card.organizationId !== board.organizationId) {
    return denyDecision(
      input.permission,
      'RESOURCE_MISMATCH',
      'Card does not belong to the target board or organization',
    );
  }

  if (
    input.permission === PERMISSIONS.COMMENT_READ ||
    input.permission === PERMISSIONS.COMMENT_CREATE
  ) {
    if (
      input.comment &&
      (input.comment.cardId !== input.card.id ||
        input.comment.boardId !== board.id ||
        input.comment.organizationId !== board.organizationId)
    ) {
      return denyDecision(
        input.permission,
        'RESOURCE_MISMATCH',
        'Comment does not belong to the target card, board, or organization',
      );
    }

    return buildBoardAllowDecision(boundary.value, input.permission);
  }

  if (!input.comment) {
    return denyDecision(input.permission, 'RESOURCE_NOT_FOUND', 'Target comment was not found');
  }

  if (
    input.comment.cardId !== input.card.id ||
    input.comment.boardId !== board.id ||
    input.comment.organizationId !== board.organizationId
  ) {
    return denyDecision(
      input.permission,
      'RESOURCE_MISMATCH',
      'Comment does not belong to the target card, board, or organization',
    );
  }

  const isAuthor = input.comment.authorId === actor.id;

  if (input.permission === PERMISSIONS.COMMENT_UPDATE && !isAuthor) {
    return denyDecision(
      input.permission,
      'OWNERSHIP_REQUIRED',
      'Only the comment author can edit a comment',
    );
  }

  if (
    input.permission === PERMISSIONS.COMMENT_DELETE &&
    !isAuthor &&
    boardMembership.role !== 'admin'
  ) {
    return denyDecision(
      input.permission,
      'OWNERSHIP_REQUIRED',
      'Only the comment author or a board admin can delete a comment',
    );
  }

  return buildBoardAllowDecision(boundary.value, input.permission);
}
