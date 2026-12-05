import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  addBoardMemberBodySchema,
  boardIdParamsSchema,
  boardMemberParamsSchema,
  createBoardBodySchema,
  listBoardMembersQuerySchema,
  listBoardsQuerySchema,
  updateBoardBodySchema,
  updateBoardMemberRoleBodySchema,
} from '@trello/validation';
import {
  authorizeBoard,
  authorizeBoardMember,
  authorizeOrganization,
  AuthorizationService,
  PERMISSIONS,
  requireAuthenticatedUser,
} from '../../authorization/index.js';
import { validateRequest } from '../../middleware/index.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
} from '../organizations/index.js';
import { MongooseUserRepository, type UserRepository } from '../users/index.js';
import {
  MongooseBoardMembershipRepository,
  type BoardMembershipRepository,
} from './board-membership.repository.js';
import { BoardController } from './board.controller.js';
import { MongooseBoardRepository, type BoardRepository } from './board.repository.js';
import { BoardService } from './board.service.js';

export interface BoardModuleOptions {
  boardRepository?: BoardRepository;
  boardMembershipRepository?: BoardMembershipRepository;
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  userRepository?: UserRepository;
  authorizationService?: AuthorizationService;
  boardService?: BoardService;
  onBoardDeleted?: (boardId: string) => Promise<unknown>;
  onBoardMemberRemoved?: (boardId: string, userId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface CreateBoardRouterOptions extends BoardModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface BoardRouterBundle {
  router: Router;
  boardService: BoardService;
  boardRepository: BoardRepository;
  boardMembershipRepository: BoardMembershipRepository;
  authorizationService: AuthorizationService;
}

/**
 * Wires board and board-membership persistence, Phase 5 authorization middleware,
 * request validation, and versioned REST endpoints under `/boards`.
 */
export function createBoardModule(options: CreateBoardRouterOptions): BoardRouterBundle {
  const boardRepository =
    options.boardRepository ?? new MongooseBoardRepository({ logger: options.logger });

  const boardMembershipRepository =
    options.boardMembershipRepository ?? new MongooseBoardMembershipRepository();

  const organizationRepository =
    options.organizationRepository ??
    new MongooseOrganizationRepository({ logger: options.logger });

  const organizationMembershipRepository =
    options.organizationMembershipRepository ?? new MongooseOrganizationMembershipRepository();

  const userRepository = options.userRepository ?? new MongooseUserRepository();

  const authorizationService =
    options.authorizationService ??
    new AuthorizationService({
      organizationRepository,
      organizationMembershipRepository,
      boardRepository,
      boardMembershipRepository,
      logger: options.logger,
    });

  const boardService =
    options.boardService ??
    new BoardService({
      boardRepository,
      boardMembershipRepository,
      organizationRepository,
      organizationMembershipRepository,
      userRepository,
      authorizationService,
      logger: options.logger,
      onBoardDeleted: options.onBoardDeleted,
      onBoardMemberRemoved: options.onBoardMemberRemoved,
      onDomainEvent: options.onDomainEvent,
    });

  const controller = new BoardController(boardService);
  const { authenticate } = options;

  const router = Router();

  router.get(
    '/',
    authenticate,
    requireAuthenticatedUser(),
    validateRequest({ query: listBoardsQuerySchema }),
    controller.list,
  );

  router.post(
    '/',
    authenticate,
    requireAuthenticatedUser(),
    validateRequest({ body: createBoardBodySchema }),
    authorizeOrganization(authorizationService, PERMISSIONS.BOARD_CREATE),
    controller.create,
  );

  router.get(
    '/:boardId',
    authenticate,
    validateRequest({ params: boardIdParamsSchema }),
    authorizeBoard(authorizationService, PERMISSIONS.BOARD_READ),
    controller.getById,
  );

  router.patch(
    '/:boardId',
    authenticate,
    validateRequest({ params: boardIdParamsSchema, body: updateBoardBodySchema }),
    authorizeBoard(authorizationService, PERMISSIONS.BOARD_UPDATE),
    controller.update,
  );

  router.delete(
    '/:boardId',
    authenticate,
    validateRequest({ params: boardIdParamsSchema }),
    authorizeBoard(authorizationService, PERMISSIONS.BOARD_DELETE),
    controller.remove,
  );

  router.get(
    '/:boardId/members',
    authenticate,
    validateRequest({ params: boardIdParamsSchema, query: listBoardMembersQuerySchema }),
    authorizeBoardMember(authorizationService, 'read'),
    controller.listMembers,
  );

  router.post(
    '/:boardId/members',
    authenticate,
    validateRequest({ params: boardIdParamsSchema, body: addBoardMemberBodySchema }),
    authorizeBoardMember(authorizationService, 'add'),
    controller.addMember,
  );

  router.get(
    '/:boardId/members/:memberId',
    authenticate,
    validateRequest({ params: boardMemberParamsSchema }),
    authorizeBoardMember(authorizationService, 'read'),
    controller.getMember,
  );

  router.patch(
    '/:boardId/members/:memberId',
    authenticate,
    validateRequest({ params: boardMemberParamsSchema, body: updateBoardMemberRoleBodySchema }),
    authorizeBoardMember(authorizationService, 'update_role'),
    controller.updateMemberRole,
  );

  router.delete(
    '/:boardId/members/:memberId',
    authenticate,
    validateRequest({ params: boardMemberParamsSchema }),
    authorizeBoardMember(authorizationService, 'remove'),
    controller.removeMember,
  );

  return {
    router,
    boardService,
    boardRepository,
    boardMembershipRepository,
    authorizationService,
  };
}

export function createBoardRouter(options: CreateBoardRouterOptions): Router {
  return createBoardModule(options).router;
}
