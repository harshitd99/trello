import type { Logger } from 'pino';
import type { CommentDto, PaginatedResult } from '@trello/types';
import type { CreateCommentInput, ListCommentsQuery, UpdateCommentInput } from '@trello/validation';
import {
  assertAuthorizedContext,
  PERMISSIONS,
  type AuthorizationActor,
  type AuthorizationService,
  type AuthorizedContext,
  type Permission,
} from '../../authorization/index.js';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import type { CommentRepository } from './comment.repository.js';

export interface CommentServiceDependencies {
  commentRepository: CommentRepository;
  authorizationService: AuthorizationService;
  logger?: Logger;
  onDomainEvent?: DomainEventHandler;
}

export interface DeleteCommentResult {
  deleted: true;
  id: string;
  cardId: string;
  boardId: string;
  organizationId: string;
}

/**
 * Encapsulates Comment CRUD business rules and Phase 5 authorization checks
 * (including author ownership for updates and author/board-admin checks for deletion).
 */
export class CommentService {
  private readonly commentRepository: CommentRepository;
  private readonly authorizationService: AuthorizationService;
  private readonly logger: Logger;
  private readonly onDomainEvent?: DomainEventHandler;

  constructor(deps: CommentServiceDependencies) {
    this.commentRepository = deps.commentRepository;
    this.authorizationService = deps.authorizationService;
    this.logger = deps.logger ?? createSilentLogger();
    this.onDomainEvent = deps.onDomainEvent;
  }

  async listComments(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    query: Partial<ListCommentsQuery> = {},
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<CommentDto>> {
    await this.resolveCardCommentContext(actor, cardId, PERMISSIONS.COMMENT_READ, authContext);
    return this.commentRepository.listByCard(cardId, query);
  }

  async createComment(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    input: CreateCommentInput,
    authContext?: AuthorizedContext,
  ): Promise<CommentDto> {
    const context = await this.resolveCardCommentContext(
      actor,
      cardId,
      PERMISSIONS.COMMENT_CREATE,
      authContext,
    );

    const card = context.card!;
    const created = await this.commentRepository.createComment({
      cardId: card.id,
      listId: card.listId,
      boardId: card.boardId,
      organizationId: card.organizationId,
      authorId: context.actor.id,
      content: input.content,
    });

    this.logger.info(
      {
        commentId: created.id,
        cardId: created.cardId,
        boardId: created.boardId,
        organizationId: created.organizationId,
        actorId: context.actor.id,
      },
      'Comment created',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'comment.created',
        actorId: context.actor.id,
        organizationId: created.organizationId,
        boardId: created.boardId,
        listId: created.listId,
        cardId: created.cardId,
        entityType: 'comment',
        entityId: created.id,
        summary: `Commented on card "${card.title}"`,
        metadata: { cardTitle: card.title },
        realtime: {
          event: 'comment:created',
          comment: created,
        },
        notifications:
          card.assigneeIds.length > 0
            ? [
                {
                  recipientIds: card.assigneeIds,
                  type: 'card_commented',
                  title: 'New comment on card',
                  message: `New comment on card "${card.title}"`,
                },
              ]
            : undefined,
      });
    }

    return created;
  }

  async updateComment(
    actor: AuthorizationActor | null | undefined,
    commentId: string,
    input: UpdateCommentInput,
    authContext?: AuthorizedContext,
  ): Promise<CommentDto> {
    const context = await this.resolveCommentContext(
      actor,
      commentId,
      PERMISSIONS.COMMENT_UPDATE,
      authContext,
    );

    const updated = await this.commentRepository.updateComment(commentId, input.content);
    if (!updated) {
      throw AppError.notFound('Comment not found');
    }

    this.logger.info(
      {
        commentId: updated.id,
        cardId: updated.cardId,
        boardId: updated.boardId,
        organizationId: updated.organizationId,
        actorId: context.actor.id,
      },
      'Comment updated',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'comment.updated',
        actorId: context.actor.id,
        organizationId: updated.organizationId,
        boardId: updated.boardId,
        listId: updated.listId,
        cardId: updated.cardId,
        entityType: 'comment',
        entityId: updated.id,
        summary: 'Edited a comment',
        realtime: {
          event: 'comment:updated',
          comment: updated,
        },
      });
    }

    return updated;
  }

  async deleteComment(
    actor: AuthorizationActor | null | undefined,
    commentId: string,
    authContext?: AuthorizedContext,
  ): Promise<DeleteCommentResult> {
    const context = await this.resolveCommentContext(
      actor,
      commentId,
      PERMISSIONS.COMMENT_DELETE,
      authContext,
    );

    const deleted = await this.commentRepository.deleteComment(commentId);
    if (!deleted) {
      throw AppError.notFound('Comment not found');
    }

    this.logger.info(
      {
        commentId: deleted.comment.id,
        cardId: deleted.comment.cardId,
        boardId: deleted.comment.boardId,
        organizationId: deleted.comment.organizationId,
        actorId: context.actor.id,
      },
      'Comment deleted',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'comment.deleted',
        actorId: context.actor.id,
        organizationId: deleted.comment.organizationId,
        boardId: deleted.comment.boardId,
        listId: deleted.comment.listId,
        cardId: deleted.comment.cardId,
        entityType: 'comment',
        entityId: deleted.comment.id,
        summary: 'Deleted a comment',
        realtime: {
          event: 'comment:deleted',
          commentId: deleted.comment.id,
          cardId: deleted.comment.cardId,
        },
      });
    }

    return {
      deleted: true,
      id: deleted.comment.id,
      cardId: deleted.comment.cardId,
      boardId: deleted.comment.boardId,
      organizationId: deleted.comment.organizationId,
    };
  }

  private async resolveCardCommentContext(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    permission: typeof PERMISSIONS.COMMENT_READ | typeof PERMISSIONS.COMMENT_CREATE,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission,
        cardId,
      });
    }

    return this.authorizationService.authorizeComment(actor, {
      permission,
      cardId,
    });
  }

  private async resolveCommentContext(
    actor: AuthorizationActor | null | undefined,
    commentId: string,
    permission: Permission,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission,
        commentId,
      });
    }

    return this.authorizationService.authorizeComment(actor, {
      permission,
      commentId,
    });
  }
}
