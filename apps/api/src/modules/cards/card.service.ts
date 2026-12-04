import type { Logger } from 'pino';
import type { Card, CardDetailDto, PaginatedResult } from '@trello/types';
import type {
  CreateCardInput,
  ListCardsQuery,
  ListListCardsQuery,
  MoveCardInput,
  UpdateCardInput,
} from '@trello/validation';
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
import type { LabelRepository } from '../labels/label.repository.js';
import type { ListRepository } from '../lists/list.repository.js';
import type { CardRepository } from './card.repository.js';

export interface CardServiceDependencies {
  cardRepository: CardRepository;
  listRepository?: ListRepository;
  labelRepository?: Pick<LabelRepository, 'findByIds'>;
  authorizationService: AuthorizationService;
  logger?: Logger;
  onCardMoved?: (cardId: string, targetListId: string) => Promise<unknown>;
  onCardDeleted?: (cardId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface DeleteCardResult {
  deleted: true;
  id: string;
  listId: string;
  boardId: string;
  organizationId: string;
}

/**
 * Encapsulates Card CRUD, assignment, filtering, and movement business logic while
 * delegating resource-level authorization checks to the Phase 5 AuthorizationService.
 */
export class CardService {
  private readonly cardRepository: CardRepository;
  private readonly listRepository?: ListRepository;
  private readonly labelRepository?: Pick<LabelRepository, 'findByIds'>;
  private readonly authorizationService: AuthorizationService;
  private readonly logger: Logger;
  private readonly onCardMoved?: (cardId: string, targetListId: string) => Promise<unknown>;
  private readonly onCardDeleted?: (cardId: string) => Promise<unknown>;
  private readonly onDomainEvent?: DomainEventHandler;

  constructor(deps: CardServiceDependencies) {
    this.cardRepository = deps.cardRepository;
    this.listRepository = deps.listRepository;
    this.labelRepository = deps.labelRepository;
    this.authorizationService = deps.authorizationService;
    this.logger = deps.logger ?? createSilentLogger();
    this.onCardMoved = deps.onCardMoved;
    this.onCardDeleted = deps.onCardDeleted;
    this.onDomainEvent = deps.onDomainEvent;
  }

  async listBoardCards(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    query: Partial<ListCardsQuery> = {},
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<Card>> {
    await this.resolveBoardContext(actor, boardId, PERMISSIONS.CARD_READ, authContext);

    if (query.listId && this.listRepository) {
      const targetList = await this.listRepository.findById(query.listId);
      if (targetList && targetList.boardId !== boardId) {
        this.logger.warn(
          {
            actorId: actor?.id,
            boardId,
            queryListId: query.listId,
            listBoardId: targetList.boardId,
          },
          'Authorization denied: cross-board listId filter rejected',
        );
        throw AppError.forbidden('Forbidden');
      }
    }

    return this.cardRepository.listByBoard(boardId, query);
  }

  async listListCards(
    actor: AuthorizationActor | null | undefined,
    listId: string,
    query: ListListCardsQuery = {},
    authContext?: AuthorizedContext,
  ): Promise<Card[]> {
    await this.resolveListContext(actor, listId, PERMISSIONS.LIST_READ, authContext);
    return this.cardRepository.listByList(listId, {
      includeArchived: Boolean(query.includeArchived),
    });
  }

  async getCard(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    authContext?: AuthorizedContext,
  ): Promise<CardDetailDto> {
    await this.resolveCardContext(actor, cardId, PERMISSIONS.CARD_READ, authContext);

    const detail = await this.cardRepository.findDetailById(cardId);
    if (!detail) {
      throw AppError.notFound('Card not found');
    }

    return detail;
  }

  async createCard(
    actor: AuthorizationActor | null | undefined,
    listId: string,
    input: CreateCardInput,
    authContext?: AuthorizedContext,
  ): Promise<Card> {
    const context = await this.resolveCreateCardContext(
      actor,
      listId,
      input.assigneeIds,
      authContext,
    );

    await this.assertLabelsBelongToBoard(context.actor.id, context.list!.boardId, input.labelIds);

    const created = await this.cardRepository.createCard({
      listId: context.list!.id,
      title: input.title,
      description: input.description,
      position: input.position,
      dueDate: input.dueDate,
      assigneeIds: input.assigneeIds,
      labelIds: input.labelIds,
      createdById: context.actor.id,
    });

    this.logger.info(
      {
        cardId: created.card.id,
        listId: created.card.listId,
        boardId: created.card.boardId,
        organizationId: created.card.organizationId,
        position: created.card.position,
        actorId: context.actor.id,
        consistencyMode: created.consistencyMode,
      },
      'Card created',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'card.created',
        actorId: context.actor.id,
        organizationId: created.card.organizationId,
        boardId: created.card.boardId,
        listId: created.card.listId,
        cardId: created.card.id,
        entityType: 'card',
        entityId: created.card.id,
        summary: `Created card "${created.card.title}"`,
        metadata: { title: created.card.title, position: created.card.position },
        realtime: {
          event: 'card:created',
          card: created.card,
        },
        notifications:
          created.card.assigneeIds.length > 0
            ? [
                {
                  recipientIds: created.card.assigneeIds,
                  type: 'card_assigned',
                  title: 'Assigned to card',
                  message: `You were assigned to card "${created.card.title}"`,
                },
              ]
            : undefined,
      });
    }

    return created.card;
  }

  async updateCard(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    input: UpdateCardInput,
    authContext?: AuthorizedContext,
  ): Promise<Card> {
    const context = await this.resolveCardContext(
      actor,
      cardId,
      PERMISSIONS.CARD_UPDATE,
      authContext,
      { assigneeIds: input.assigneeIds },
    );

    await this.assertLabelsBelongToBoard(context.actor.id, context.boardId!, input.labelIds);

    const updated = await this.cardRepository.updateCard(cardId, {
      title: input.title,
      description: input.description,
      dueDate: input.dueDate,
      assigneeIds: input.assigneeIds,
      labelIds: input.labelIds,
      isArchived: input.isArchived,
    });

    if (!updated) {
      throw AppError.notFound('Card not found');
    }

    this.logger.info(
      {
        cardId: updated.card.id,
        listId: updated.card.listId,
        boardId: updated.card.boardId,
        organizationId: updated.card.organizationId,
        actorId: context.actor.id,
        consistencyMode: updated.consistencyMode,
      },
      'Card updated',
    );

    if (this.onDomainEvent) {
      const previousAssignees = new Set(context.card?.assigneeIds ?? []);
      const addedAssignees = updated.card.assigneeIds.filter((id) => !previousAssignees.has(id));
      const assigneesEdited = input.assigneeIds !== undefined;

      await this.onDomainEvent({
        type: assigneesEdited ? 'card.assigned' : 'card.updated',
        actorId: context.actor.id,
        organizationId: updated.card.organizationId,
        boardId: updated.card.boardId,
        listId: updated.card.listId,
        cardId: updated.card.id,
        entityType: 'card',
        entityId: updated.card.id,
        summary: assigneesEdited
          ? `Updated assignees on card "${updated.card.title}"`
          : `Updated card "${updated.card.title}"`,
        metadata: {
          title: input.title,
          isArchived: input.isArchived,
          assigneeIds: assigneesEdited ? updated.card.assigneeIds : undefined,
        },
        realtime: {
          event: 'card:updated',
          card: updated.card,
        },
        notifications:
          addedAssignees.length > 0
            ? [
                {
                  recipientIds: addedAssignees,
                  type: 'card_assigned',
                  title: 'Assigned to card',
                  message: `You were assigned to card "${updated.card.title}"`,
                },
              ]
            : undefined,
      });
    }

    return updated.card;
  }

  async moveCard(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    input: MoveCardInput,
    authContext?: AuthorizedContext,
  ): Promise<Card> {
    const context = await this.resolveCardContext(
      actor,
      cardId,
      PERMISSIONS.CARD_MOVE,
      authContext,
      { targetListId: input.targetListId },
    );

    const moved = await this.cardRepository.moveCard(cardId, {
      targetListId: input.targetListId,
      position: input.position,
    });

    if (!moved) {
      throw AppError.notFound('Card not found');
    }

    if (this.onCardMoved) {
      try {
        await this.onCardMoved(moved.card.id, moved.card.listId);
      } catch (cleanupError) {
        this.logger.error(
          {
            err: cleanupError,
            cardId: moved.card.id,
            targetListId: moved.card.listId,
            boardId: moved.card.boardId,
            organizationId: moved.card.organizationId,
          },
          'Post-move card comment synchronization failed',
        );
        throw AppError.internal('Failed to complete card move cleanly', cleanupError);
      }
    }

    this.logger.info(
      {
        cardId: moved.card.id,
        listId: moved.card.listId,
        boardId: moved.card.boardId,
        organizationId: moved.card.organizationId,
        position: moved.card.position,
        actorId: context.actor.id,
        consistencyMode: moved.consistencyMode,
      },
      'Card moved',
    );

    if (this.onDomainEvent) {
      const fromListId = context.card?.listId ?? moved.card.listId;
      await this.onDomainEvent({
        type: 'card.moved',
        actorId: context.actor.id,
        organizationId: moved.card.organizationId,
        boardId: moved.card.boardId,
        listId: moved.card.listId,
        cardId: moved.card.id,
        entityType: 'card',
        entityId: moved.card.id,
        summary: `Moved card "${moved.card.title}"`,
        metadata: {
          fromListId,
          toListId: moved.card.listId,
          position: moved.card.position,
        },
        realtime: {
          event: 'card:moved',
          cardId: moved.card.id,
          fromListId,
          toListId: moved.card.listId,
          position: moved.card.position,
        },
        notifications:
          moved.card.assigneeIds.length > 0
            ? [
                {
                  recipientIds: moved.card.assigneeIds,
                  type: 'card_moved',
                  title: 'Card moved',
                  message: `Card "${moved.card.title}" was moved`,
                },
              ]
            : undefined,
      });
    }

    return moved.card;
  }

  async deleteCard(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    authContext?: AuthorizedContext,
  ): Promise<DeleteCardResult> {
    const context = await this.resolveCardContext(
      actor,
      cardId,
      PERMISSIONS.CARD_DELETE,
      authContext,
    );

    const deleted = await this.cardRepository.deleteCardCascade(cardId);
    if (!deleted) {
      throw AppError.notFound('Card not found');
    }

    if (this.onCardDeleted) {
      try {
        await this.onCardDeleted(cardId);
      } catch (cleanupError) {
        this.logger.error(
          {
            err: cleanupError,
            cardId,
            listId: deleted.card.listId,
            boardId: deleted.card.boardId,
            organizationId: deleted.card.organizationId,
          },
          'Card deletion cascade cleanup failed after card removal',
        );
        throw AppError.internal('Failed to complete card deletion cleanly', cleanupError);
      }
    }

    this.logger.info(
      {
        cardId: deleted.card.id,
        listId: deleted.card.listId,
        boardId: deleted.card.boardId,
        organizationId: deleted.card.organizationId,
        shiftedCount: deleted.shiftedCount,
        actorId: context.actor.id,
        consistencyMode: deleted.consistencyMode,
      },
      'Card deleted',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'card.deleted',
        actorId: context.actor.id,
        organizationId: deleted.card.organizationId,
        boardId: deleted.card.boardId,
        listId: deleted.card.listId,
        cardId: null,
        entityType: 'card',
        entityId: deleted.card.id,
        summary: `Deleted card "${deleted.card.title}"`,
        metadata: { title: deleted.card.title, listId: deleted.card.listId },
        realtime: {
          event: 'card:deleted',
          cardId: deleted.card.id,
          listId: deleted.card.listId,
        },
      });
    }

    return {
      deleted: true,
      id: deleted.card.id,
      listId: deleted.card.listId,
      boardId: deleted.card.boardId,
      organizationId: deleted.card.organizationId,
    };
  }

  private async assertLabelsBelongToBoard(
    actorId: string,
    boardId: string,
    labelIds?: readonly string[],
  ): Promise<void> {
    if (!labelIds || labelIds.length === 0 || !this.labelRepository) {
      return;
    }

    const uniqueIds = Array.from(new Set(labelIds));
    const labels = await this.labelRepository.findByIds(uniqueIds);
    const allValidOnBoard =
      labels.length === uniqueIds.length && labels.every((label) => label.boardId === boardId);

    if (!allValidOnBoard) {
      this.logger.warn(
        {
          actorId,
          boardId,
          requestedLabelIds: uniqueIds,
        },
        'Authorization denied: cross-board or invalid labelIds supplied on card',
      );
      throw AppError.forbidden('Forbidden');
    }
  }

  private async resolveBoardContext(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    permission: Permission,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission,
        boardId,
      });
    }

    return this.authorizationService.authorizeBoard(actor, {
      boardId,
      permission,
    });
  }

  private async resolveListContext(
    actor: AuthorizationActor | null | undefined,
    listId: string,
    permission: Permission,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission,
        listId,
      });
    }

    return this.authorizationService.authorizeList(actor, {
      permission,
      listId,
    });
  }

  private async resolveCreateCardContext(
    actor: AuthorizationActor | null | undefined,
    listId: string,
    assigneeIds: readonly string[] | undefined,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      const verified = assertAuthorizedContext(authContext, {
        actor,
        permission: PERMISSIONS.CARD_CREATE,
        listId,
      });
      if (assigneeIds && assigneeIds.length > 0) {
        return this.authorizationService.authorizeCard(actor, {
          permission: PERMISSIONS.CARD_CREATE,
          listId,
          assigneeIds,
        });
      }
      return verified;
    }

    return this.authorizationService.authorizeCard(actor, {
      permission: PERMISSIONS.CARD_CREATE,
      listId,
      assigneeIds,
    });
  }

  private async resolveCardContext(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    permission: Permission,
    authContext?: AuthorizedContext,
    extra: { targetListId?: string; assigneeIds?: readonly string[] } = {},
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      const verified = assertAuthorizedContext(authContext, {
        actor,
        permission,
        cardId,
      });
      if (
        permission === PERMISSIONS.CARD_MOVE ||
        (permission === PERMISSIONS.CARD_UPDATE &&
          extra.assigneeIds !== undefined &&
          extra.assigneeIds.length > 0)
      ) {
        return this.authorizationService.authorizeCard(actor, {
          permission,
          cardId,
          targetListId: extra.targetListId,
          assigneeIds: extra.assigneeIds,
        });
      }
      return verified;
    }

    return this.authorizationService.authorizeCard(actor, {
      permission,
      cardId,
      targetListId: extra.targetListId,
      assigneeIds: extra.assigneeIds,
    });
  }
}
