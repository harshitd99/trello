import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  boardListParamsSchema,
  createListBodySchema,
  listIdParamsSchema,
  listListsQuerySchema,
  reorderListsBodySchema,
  updateListBodySchema,
} from '@trello/validation';
import {
  authorizeBoard,
  authorizeList,
  AuthorizationService,
  PERMISSIONS,
} from '../../authorization/index.js';
import { validateRequest } from '../../middleware/index.js';
import {
  MongooseBoardMembershipRepository,
  MongooseBoardRepository,
  type BoardMembershipRepository,
  type BoardRepository,
} from '../boards/index.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
} from '../organizations/index.js';
import { ListController } from './list.controller.js';
import { MongooseListRepository, type ListRepository } from './list.repository.js';
import { ListService } from './list.service.js';

export interface ListModuleOptions {
  listRepository?: ListRepository;
  boardRepository?: BoardRepository;
  boardMembershipRepository?: BoardMembershipRepository;
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  authorizationService?: AuthorizationService;
  listService?: ListService;
  onListDeleted?: (listId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface CreateListRouterOptions extends ListModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface ListRouterBundle {
  boardListsRouter: Router;
  listsRouter: Router;
  listService: ListService;
  listRepository: ListRepository;
  authorizationService: AuthorizationService;
}

/**
 * Wires list persistence, Phase 5 authorization middleware, request validation,
 * and versioned REST endpoints under `/boards/:boardId/lists` and `/lists`.
 */
export function createListModule(options: CreateListRouterOptions): ListRouterBundle {
  const listRepository =
    options.listRepository ?? new MongooseListRepository({ logger: options.logger });

  const boardRepository =
    options.boardRepository ?? new MongooseBoardRepository({ logger: options.logger });

  const boardMembershipRepository =
    options.boardMembershipRepository ?? new MongooseBoardMembershipRepository();

  const organizationRepository =
    options.organizationRepository ??
    new MongooseOrganizationRepository({ logger: options.logger });

  const organizationMembershipRepository =
    options.organizationMembershipRepository ?? new MongooseOrganizationMembershipRepository();

  const authorizationService =
    options.authorizationService ??
    new AuthorizationService({
      organizationRepository,
      organizationMembershipRepository,
      boardRepository,
      boardMembershipRepository,
      listRepository,
      logger: options.logger,
    });

  const listService =
    options.listService ??
    new ListService({
      listRepository,
      authorizationService,
      logger: options.logger,
      onListDeleted: options.onListDeleted,
      onDomainEvent: options.onDomainEvent,
    });

  const controller = new ListController(listService);
  const { authenticate } = options;

  const boardListsRouter = Router({ mergeParams: true });

  boardListsRouter.get(
    '/',
    authenticate,
    validateRequest({ params: boardListParamsSchema, query: listListsQuerySchema }),
    authorizeBoard(authorizationService, PERMISSIONS.LIST_READ),
    controller.listByBoard,
  );

  boardListsRouter.post(
    '/',
    authenticate,
    validateRequest({ params: boardListParamsSchema, body: createListBodySchema }),
    authorizeList(authorizationService, PERMISSIONS.LIST_CREATE),
    controller.create,
  );

  boardListsRouter.patch(
    '/reorder',
    authenticate,
    validateRequest({ params: boardListParamsSchema, body: reorderListsBodySchema }),
    authorizeBoard(authorizationService, PERMISSIONS.LIST_UPDATE),
    controller.reorder,
  );

  const listsRouter = Router();

  listsRouter.get(
    '/:listId',
    authenticate,
    validateRequest({ params: listIdParamsSchema }),
    authorizeList(authorizationService, PERMISSIONS.LIST_READ),
    controller.getById,
  );

  listsRouter.patch(
    '/:listId',
    authenticate,
    validateRequest({ params: listIdParamsSchema, body: updateListBodySchema }),
    authorizeList(authorizationService, PERMISSIONS.LIST_UPDATE),
    controller.update,
  );

  listsRouter.delete(
    '/:listId',
    authenticate,
    validateRequest({ params: listIdParamsSchema }),
    authorizeList(authorizationService, PERMISSIONS.LIST_DELETE),
    controller.remove,
  );

  return {
    boardListsRouter,
    listsRouter,
    listService,
    listRepository,
    authorizationService,
  };
}
