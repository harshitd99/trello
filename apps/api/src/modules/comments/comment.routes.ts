import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  cardCommentParamsSchema,
  commentIdParamsSchema,
  createCommentBodySchema,
  listCommentsQuerySchema,
  updateCommentBodySchema,
} from '@trello/validation';
import { authorizeComment, AuthorizationService, PERMISSIONS } from '../../authorization/index.js';
import { validateRequest } from '../../middleware/index.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import {
  MongooseBoardMembershipRepository,
  MongooseBoardRepository,
  type BoardMembershipRepository,
  type BoardRepository,
} from '../boards/index.js';
import { MongooseCardRepository, type CardRepository } from '../cards/index.js';
import { MongooseListRepository, type ListRepository } from '../lists/index.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
} from '../organizations/index.js';
import { CommentController } from './comment.controller.js';
import { MongooseCommentRepository, type CommentRepository } from './comment.repository.js';
import { CommentService } from './comment.service.js';

export interface CommentModuleOptions {
  commentRepository?: CommentRepository;
  cardRepository?: CardRepository;
  listRepository?: ListRepository;
  boardRepository?: BoardRepository;
  boardMembershipRepository?: BoardMembershipRepository;
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  authorizationService?: AuthorizationService;
  commentService?: CommentService;
  onDomainEvent?: DomainEventHandler;
}

export interface CreateCommentRouterOptions extends CommentModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface CommentRouterBundle {
  cardCommentsRouter: Router;
  commentsRouter: Router;
  commentService: CommentService;
  commentRepository: CommentRepository;
  authorizationService: AuthorizationService;
}

/**
 * Wires comment persistence, Phase 5 authorization middleware, request validation,
 * and versioned REST endpoints under `/cards/:cardId/comments` and `/comments`.
 */
export function createCommentModule(options: CreateCommentRouterOptions): CommentRouterBundle {
  const commentRepository =
    options.commentRepository ?? new MongooseCommentRepository({ logger: options.logger });

  const cardRepository =
    options.cardRepository ?? new MongooseCardRepository({ logger: options.logger });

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
      cardRepository,
      commentRepository,
      logger: options.logger,
    });

  const commentService =
    options.commentService ??
    new CommentService({
      commentRepository,
      authorizationService,
      logger: options.logger,
      onDomainEvent: options.onDomainEvent,
    });

  const controller = new CommentController(commentService);
  const { authenticate } = options;

  const cardCommentsRouter = Router({ mergeParams: true });
  cardCommentsRouter.get(
    '/',
    authenticate,
    validateRequest({ params: cardCommentParamsSchema, query: listCommentsQuerySchema }),
    authorizeComment(authorizationService, PERMISSIONS.COMMENT_READ),
    controller.listByCard,
  );
  cardCommentsRouter.post(
    '/',
    authenticate,
    validateRequest({ params: cardCommentParamsSchema, body: createCommentBodySchema }),
    authorizeComment(authorizationService, PERMISSIONS.COMMENT_CREATE),
    controller.create,
  );

  const commentsRouter = Router();
  commentsRouter.patch(
    '/:commentId',
    authenticate,
    validateRequest({ params: commentIdParamsSchema, body: updateCommentBodySchema }),
    authorizeComment(authorizationService, PERMISSIONS.COMMENT_UPDATE),
    controller.update,
  );
  commentsRouter.delete(
    '/:commentId',
    authenticate,
    validateRequest({ params: commentIdParamsSchema }),
    authorizeComment(authorizationService, PERMISSIONS.COMMENT_DELETE),
    controller.remove,
  );

  return {
    cardCommentsRouter,
    commentsRouter,
    commentService,
    commentRepository,
    authorizationService,
  };
}
