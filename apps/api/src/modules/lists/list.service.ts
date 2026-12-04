import type { Logger } from 'pino';
import type { List } from '@trello/types';
import type {
  CreateListInput,
  ListListsQuery,
  ReorderListsInput,
  UpdateListInput,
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
import type { ListRepository } from './list.repository.js';

export interface ListServiceDependencies {
  listRepository: ListRepository;
  authorizationService: AuthorizationService;
  logger?: Logger;
  onListDeleted?: (listId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface DeleteListResult {
  deleted: true;
  id: string;
  boardId: string;
  organizationId: string;
}

/**
 * Encapsulates List CRUD and ordering business logic while delegating all
 * resource-level authorization checks to the Phase 5 AuthorizationService.
 */
export class ListService {
  private readonly listRepository: ListRepository;
  private readonly authorizationService: AuthorizationService;
  private readonly logger: Logger;
  private readonly onListDeleted?: (listId: string) => Promise<unknown>;
  private readonly onDomainEvent?: DomainEventHandler;

  constructor(deps: ListServiceDependencies) {
    this.listRepository = deps.listRepository;
    this.authorizationService = deps.authorizationService;
    this.logger = deps.logger ?? createSilentLogger();
    this.onListDeleted = deps.onListDeleted;
    this.onDomainEvent = deps.onDomainEvent;
  }

  async listBoardLists(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    query: ListListsQuery = {},
    authContext?: AuthorizedContext,
  ): Promise<List[]> {
    await this.resolveBoardContext(actor, boardId, PERMISSIONS.LIST_READ, authContext);
    return this.listRepository.listByBoard(boardId, {
      includeArchived: Boolean(query.includeArchived),
    });
  }

  async getList(
    actor: AuthorizationActor | null | undefined,
    listId: string,
    authContext?: AuthorizedContext,
  ): Promise<List> {
    const context = await this.resolveListContext(
      actor,
      listId,
      PERMISSIONS.LIST_READ,
      authContext,
    );

    const list = context.list ?? (await this.listRepository.findById(listId));
    if (!list) {
      throw AppError.notFound('List not found');
    }

    return list;
  }

  async createList(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    input: CreateListInput,
    authContext?: AuthorizedContext,
  ): Promise<List> {
    const context = await this.resolveCreateListContext(actor, boardId, authContext);

    const created = await this.listRepository.createList({
      boardId: context.boardId!,
      organizationId: context.organizationId,
      name: input.name,
      position: input.position,
    });

    this.logger.info(
      {
        listId: created.list.id,
        boardId: created.list.boardId,
        organizationId: created.list.organizationId,
        position: created.list.position,
        actorId: context.actor.id,
        consistencyMode: created.consistencyMode,
      },
      'List created',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'list.created',
        actorId: context.actor.id,
        organizationId: created.list.organizationId,
        boardId: created.list.boardId,
        listId: created.list.id,
        entityType: 'list',
        entityId: created.list.id,
        summary: `Created list "${created.list.name}"`,
        metadata: { name: created.list.name, position: created.list.position },
        realtime: {
          event: 'list:created',
          list: created.list,
        },
      });
    }

    return created.list;
  }

  async updateList(
    actor: AuthorizationActor | null | undefined,
    listId: string,
    input: UpdateListInput,
    authContext?: AuthorizedContext,
  ): Promise<List> {
    const context = await this.resolveListContext(
      actor,
      listId,
      PERMISSIONS.LIST_UPDATE,
      authContext,
    );

    const updated = await this.listRepository.updateList(listId, {
      name: input.name,
      position: input.position,
      isArchived: input.isArchived,
    });

    if (!updated) {
      throw AppError.notFound('List not found');
    }

    this.logger.info(
      {
        listId: updated.list.id,
        boardId: updated.list.boardId,
        organizationId: updated.list.organizationId,
        actorId: context.actor.id,
        consistencyMode: updated.consistencyMode,
      },
      'List updated',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'list.updated',
        actorId: context.actor.id,
        organizationId: updated.list.organizationId,
        boardId: updated.list.boardId,
        listId: updated.list.id,
        entityType: 'list',
        entityId: updated.list.id,
        summary: `Updated list "${updated.list.name}"`,
        metadata: {
          name: input.name,
          position: input.position,
          isArchived: input.isArchived,
        },
        realtime: {
          event: 'list:updated',
          list: updated.list,
        },
      });
    }

    return updated.list;
  }

  async reorderLists(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    input: ReorderListsInput,
    authContext?: AuthorizedContext,
  ): Promise<List[]> {
    const context = await this.resolveBoardContext(
      actor,
      boardId,
      PERMISSIONS.LIST_UPDATE,
      authContext,
    );

    if (new Set(input.listIds).size !== input.listIds.length) {
      throw AppError.badRequest('Duplicate list IDs are not allowed');
    }

    await this.authorizationService.assertBoardListIds(context.actor, {
      boardId: context.boardId!,
      permission: PERMISSIONS.LIST_UPDATE,
      listIds: input.listIds,
    });

    const result = await this.listRepository.reorderLists(context.boardId!, input.listIds);

    this.logger.info(
      {
        boardId: context.boardId,
        organizationId: context.organizationId,
        listCount: result.lists.length,
        actorId: context.actor.id,
        consistencyMode: result.consistencyMode,
      },
      'Board lists reordered',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'list.reordered',
        actorId: context.actor.id,
        organizationId: context.organizationId,
        boardId: context.boardId!,
        entityType: 'board',
        entityId: context.boardId!,
        summary: `Reordered ${result.lists.length} lists`,
        metadata: { listIds: input.listIds },
        realtime: {
          event: 'list:reordered',
          listIds: input.listIds,
        },
      });
    }

    return result.lists;
  }

  async deleteList(
    actor: AuthorizationActor | null | undefined,
    listId: string,
    authContext?: AuthorizedContext,
  ): Promise<DeleteListResult> {
    const context = await this.resolveListContext(
      actor,
      listId,
      PERMISSIONS.LIST_DELETE,
      authContext,
    );

    const deleted = await this.listRepository.deleteListCascade(listId);
    if (!deleted) {
      throw AppError.notFound('List not found');
    }

    if (this.onListDeleted) {
      try {
        await this.onListDeleted(listId);
      } catch (cleanupError) {
        this.logger.error(
          {
            err: cleanupError,
            listId: deleted.list.id,
            boardId: deleted.list.boardId,
            organizationId: deleted.list.organizationId,
            actorId: context.actor.id,
          },
          'Post-delete list cleanup failed after list deletion',
        );
        throw AppError.internal('Failed to complete list deletion cleanly', cleanupError);
      }
    }

    this.logger.info(
      {
        listId: deleted.list.id,
        boardId: deleted.list.boardId,
        organizationId: deleted.list.organizationId,
        shiftedCount: deleted.shiftedCount,
        actorId: context.actor.id,
        consistencyMode: deleted.consistencyMode,
      },
      'List deleted',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'list.deleted',
        actorId: context.actor.id,
        organizationId: deleted.list.organizationId,
        boardId: deleted.list.boardId,
        entityType: 'list',
        entityId: deleted.list.id,
        summary: `Deleted list "${deleted.list.name}"`,
        metadata: { name: deleted.list.name },
        realtime: {
          event: 'list:deleted',
          listId: deleted.list.id,
        },
      });
    }

    return {
      deleted: true,
      id: deleted.list.id,
      boardId: deleted.list.boardId,
      organizationId: deleted.list.organizationId,
    };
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

  private async resolveCreateListContext(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission: PERMISSIONS.LIST_CREATE,
        boardId,
      });
    }

    return this.authorizationService.authorizeList(actor, {
      permission: PERMISSIONS.LIST_CREATE,
      boardId,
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
}
