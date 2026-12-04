import type { Logger } from 'pino';
import type { Card, Label, PaginatedResult } from '@trello/types';
import type { CreateLabelInput, ListLabelsQuery, UpdateLabelInput } from '@trello/validation';
import {
  PERMISSIONS,
  type AuthorizationActor,
  type AuthorizationService,
  type AuthorizedContext,
  assertAuthorizedContext,
} from '../../authorization/index.js';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import type { CardRepository } from '../cards/card.repository.js';
import type { LabelRepository } from './label.repository.js';

export interface LabelServiceDependencies {
  labelRepository: LabelRepository;
  cardRepository: Pick<
    CardRepository,
    'findById' | 'addLabelToCard' | 'removeLabelFromCard' | 'removeLabelFromCards'
  >;
  authorizationService: AuthorizationService;
  logger?: Logger;
  onLabelDeleted?: (boardId: string, labelId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface DeleteLabelResult {
  deleted: true;
  id: string;
  boardId: string;
  organizationId: string;
  detachedCardsCount: number;
}

/**
 * Encapsulates board Label CRUD and Card label assignment/removal rules,
 * enforcing Phase 5 board/card authorization and cross-board IDOR isolation.
 */
export class LabelService {
  private readonly labelRepository: LabelRepository;
  private readonly cardRepository: LabelServiceDependencies['cardRepository'];
  private readonly authorizationService: AuthorizationService;
  private readonly logger: Logger;
  private readonly onLabelDeleted?: (boardId: string, labelId: string) => Promise<unknown>;
  private readonly onDomainEvent?: DomainEventHandler;

  constructor(deps: LabelServiceDependencies) {
    this.labelRepository = deps.labelRepository;
    this.cardRepository = deps.cardRepository;
    this.authorizationService = deps.authorizationService;
    this.logger = deps.logger ?? createSilentLogger();
    this.onLabelDeleted = deps.onLabelDeleted;
    this.onDomainEvent = deps.onDomainEvent;
  }

  async listBoardLabels(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    query: Partial<ListLabelsQuery> = {},
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<Label>> {
    await this.resolveBoardContext(actor, boardId, PERMISSIONS.BOARD_READ, authContext);
    return this.labelRepository.listByBoard(boardId, query);
  }

  async createLabel(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    input: CreateLabelInput,
    authContext?: AuthorizedContext,
  ): Promise<Label> {
    const context = await this.resolveBoardContext(
      actor,
      boardId,
      PERMISSIONS.CARD_CREATE,
      authContext,
    );

    const created = await this.labelRepository.createLabel({
      boardId: context.board!.id,
      organizationId: context.board!.organizationId,
      name: input.name,
      color: input.color,
    });

    this.logger.info(
      {
        labelId: created.id,
        boardId: created.boardId,
        organizationId: created.organizationId,
        actorId: context.actor.id,
      },
      'Label created',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'label.created',
        actorId: context.actor.id,
        organizationId: created.organizationId,
        boardId: created.boardId,
        entityType: 'label',
        entityId: created.id,
        summary: `Created label "${created.name}"`,
        metadata: { name: created.name, color: created.color },
        realtime: {
          event: 'label:created',
          label: created,
        },
      });
    }

    return created;
  }

  async updateLabel(
    actor: AuthorizationActor | null | undefined,
    labelId: string,
    input: UpdateLabelInput,
  ): Promise<Label> {
    const label = await this.labelRepository.findById(labelId);
    if (!label) {
      this.logger.warn(
        { actorId: actor?.id, labelId, permission: PERMISSIONS.CARD_UPDATE },
        'Authorization denied: label was not found',
      );
      throw AppError.forbidden('Forbidden');
    }

    const context = await this.authorizationService.authorizeBoard(actor, {
      boardId: label.boardId,
      permission: PERMISSIONS.CARD_UPDATE,
    });

    const updated = await this.labelRepository.updateLabel(labelId, {
      name: input.name,
      color: input.color,
    });

    if (!updated) {
      throw AppError.notFound('Label not found');
    }

    this.logger.info(
      {
        labelId: updated.id,
        boardId: updated.boardId,
        organizationId: updated.organizationId,
        actorId: context.actor.id,
      },
      'Label updated',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'label.updated',
        actorId: context.actor.id,
        organizationId: updated.organizationId,
        boardId: updated.boardId,
        entityType: 'label',
        entityId: updated.id,
        summary: `Updated label "${updated.name}"`,
        metadata: { name: updated.name, color: updated.color },
        realtime: {
          event: 'label:updated',
          label: updated,
        },
      });
    }

    return updated;
  }

  async deleteLabel(
    actor: AuthorizationActor | null | undefined,
    labelId: string,
  ): Promise<DeleteLabelResult> {
    const label = await this.labelRepository.findById(labelId);
    if (!label) {
      this.logger.warn(
        { actorId: actor?.id, labelId, permission: PERMISSIONS.CARD_DELETE },
        'Authorization denied: label was not found',
      );
      throw AppError.forbidden('Forbidden');
    }

    const context = await this.authorizationService.authorizeBoard(actor, {
      boardId: label.boardId,
      permission: PERMISSIONS.CARD_DELETE,
    });

    const deleted = await this.labelRepository.deleteLabelCascade(labelId);
    if (!deleted) {
      throw AppError.notFound('Label not found');
    }

    if (this.onLabelDeleted) {
      try {
        await this.onLabelDeleted(deleted.label.boardId, deleted.label.id);
      } catch (cleanupError) {
        this.logger.error(
          {
            err: cleanupError,
            labelId: deleted.label.id,
            boardId: deleted.label.boardId,
            organizationId: deleted.label.organizationId,
          },
          'Label deletion cleanup failed after label removal',
        );
        throw AppError.internal('Failed to complete label deletion cleanly', cleanupError);
      }
    }

    this.logger.info(
      {
        labelId: deleted.label.id,
        boardId: deleted.label.boardId,
        organizationId: deleted.label.organizationId,
        detachedCardsCount: deleted.detachedCardsCount,
        consistencyMode: deleted.consistencyMode,
        actorId: context.actor.id,
      },
      'Label deleted',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'label.deleted',
        actorId: context.actor.id,
        organizationId: deleted.label.organizationId,
        boardId: deleted.label.boardId,
        entityType: 'label',
        entityId: deleted.label.id,
        summary: `Deleted label "${deleted.label.name}"`,
        metadata: { name: deleted.label.name },
        realtime: {
          event: 'label:deleted',
          labelId: deleted.label.id,
        },
      });
    }

    return {
      deleted: true,
      id: deleted.label.id,
      boardId: deleted.label.boardId,
      organizationId: deleted.label.organizationId,
      detachedCardsCount: deleted.detachedCardsCount,
    };
  }

  async assignLabelToCard(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    labelId: string,
    authContext?: AuthorizedContext,
  ): Promise<Card> {
    const context = await this.resolveCardContext(actor, cardId, authContext);

    const label = await this.labelRepository.findById(labelId);
    if (
      !label ||
      label.boardId !== context.boardId ||
      label.organizationId !== context.organizationId
    ) {
      this.logger.warn(
        {
          actorId: context.actor.id,
          cardId,
          cardBoardId: context.boardId,
          labelId,
          labelBoardId: label?.boardId,
        },
        'Authorization denied: label missing or belongs to another board',
      );
      throw AppError.forbidden('Forbidden');
    }

    const updated = await this.cardRepository.addLabelToCard(cardId, labelId);
    if (!updated) {
      throw AppError.notFound('Card not found');
    }

    this.logger.info(
      {
        cardId: updated.id,
        labelId,
        boardId: updated.boardId,
        organizationId: updated.organizationId,
        actorId: context.actor.id,
      },
      'Label assigned to card',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'card.label_added',
        actorId: context.actor.id,
        organizationId: updated.organizationId,
        boardId: updated.boardId,
        listId: updated.listId,
        cardId: updated.id,
        entityType: 'card',
        entityId: updated.id,
        summary: `Added label "${label.name}" to card "${updated.title}"`,
        metadata: { labelId: label.id, labelName: label.name },
        realtime: {
          event: 'card:label_added',
          cardId: updated.id,
          labelId: label.id,
        },
      });
    }

    return updated;
  }

  async removeLabelFromCard(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    labelId: string,
    authContext?: AuthorizedContext,
  ): Promise<Card> {
    const context = await this.resolveCardContext(actor, cardId, authContext);

    const label = await this.labelRepository.findById(labelId);
    if (
      label &&
      (label.boardId !== context.boardId || label.organizationId !== context.organizationId)
    ) {
      this.logger.warn(
        {
          actorId: context.actor.id,
          cardId,
          cardBoardId: context.boardId,
          labelId,
          labelBoardId: label.boardId,
        },
        'Authorization denied: cross-board label removal rejected',
      );
      throw AppError.forbidden('Forbidden');
    }

    const updated = await this.cardRepository.removeLabelFromCard(cardId, labelId);
    if (!updated) {
      throw AppError.notFound('Card not found');
    }

    this.logger.info(
      {
        cardId: updated.id,
        labelId,
        boardId: updated.boardId,
        organizationId: updated.organizationId,
        actorId: context.actor.id,
      },
      'Label removed from card',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'card.label_removed',
        actorId: context.actor.id,
        organizationId: updated.organizationId,
        boardId: updated.boardId,
        listId: updated.listId,
        cardId: updated.id,
        entityType: 'card',
        entityId: updated.id,
        summary: `Removed label${label ? ` "${label.name}"` : ''} from card "${updated.title}"`,
        metadata: { labelId },
        realtime: {
          event: 'card:label_removed',
          cardId: updated.id,
          labelId,
        },
      });
    }

    return updated;
  }

  private async resolveBoardContext(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    permission: typeof PERMISSIONS.BOARD_READ | typeof PERMISSIONS.CARD_CREATE,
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

  private async resolveCardContext(
    actor: AuthorizationActor | null | undefined,
    cardId: string,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission: PERMISSIONS.CARD_UPDATE,
        cardId,
      });
    }

    return this.authorizationService.authorizeCard(actor, {
      permission: PERMISSIONS.CARD_UPDATE,
      cardId,
    });
  }
}
