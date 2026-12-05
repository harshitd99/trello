import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  boardIdParamsSchema,
  cardIdParamsSchema,
  listActivityQuerySchema,
  organizationIdParamsSchema,
} from '@trello/validation';
import {
  authorizeBoard,
  authorizeCard,
  authorizeOrganization,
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
import { MongooseCardRepository, type CardRepository } from '../cards/index.js';
import { MongooseListRepository, type ListRepository } from '../lists/index.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
} from '../organizations/index.js';
import { ActivityController } from './activity.controller.js';
import { MongooseActivityRepository, type ActivityRepository } from './activity.repository.js';
import { ActivityService } from './activity.service.js';

export interface ActivityModuleOptions {
  activityRepository?: ActivityRepository;
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  boardRepository?: BoardRepository;
  boardMembershipRepository?: BoardMembershipRepository;
  listRepository?: ListRepository;
  cardRepository?: CardRepository;
  authorizationService?: AuthorizationService;
  activityService?: ActivityService;
}

export interface CreateActivityRouterOptions extends ActivityModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface ActivityRouterBundle {
  organizationActivityRouter: Router;
  boardActivityRouter: Router;
  cardActivityRouter: Router;
  activityService: ActivityService;
  activityRepository: ActivityRepository;
  authorizationService: AuthorizationService;
}

export function createActivityModule(options: CreateActivityRouterOptions): ActivityRouterBundle {
  const activityRepository =
    options.activityRepository ?? new MongooseActivityRepository({ logger: options.logger });

  const organizationRepository =
    options.organizationRepository ??
    new MongooseOrganizationRepository({ logger: options.logger });

  const organizationMembershipRepository =
    options.organizationMembershipRepository ?? new MongooseOrganizationMembershipRepository();

  const boardRepository =
    options.boardRepository ?? new MongooseBoardRepository({ logger: options.logger });

  const boardMembershipRepository =
    options.boardMembershipRepository ?? new MongooseBoardMembershipRepository();

  const listRepository =
    options.listRepository ?? new MongooseListRepository({ logger: options.logger });

  const cardRepository =
    options.cardRepository ?? new MongooseCardRepository({ logger: options.logger });

  const authorizationService =
    options.authorizationService ??
    new AuthorizationService({
      organizationRepository,
      organizationMembershipRepository,
      boardRepository,
      boardMembershipRepository,
      listRepository,
      cardRepository,
      logger: options.logger,
    });

  const activityService =
    options.activityService ??
    new ActivityService({
      activityRepository,
      authorizationService,
      boardMembershipRepository,
      logger: options.logger,
    });

  const controller = new ActivityController(activityService);
  const { authenticate } = options;

  const organizationActivityRouter = Router({ mergeParams: true });
  organizationActivityRouter.get(
    '/',
    authenticate,
    validateRequest({ params: organizationIdParamsSchema, query: listActivityQuerySchema }),
    authorizeOrganization(authorizationService, PERMISSIONS.ORGANIZATION_READ),
    controller.listByOrganization,
  );

  const boardActivityRouter = Router({ mergeParams: true });
  boardActivityRouter.get(
    '/',
    authenticate,
    validateRequest({ params: boardIdParamsSchema, query: listActivityQuerySchema }),
    authorizeBoard(authorizationService, PERMISSIONS.BOARD_READ),
    controller.listByBoard,
  );

  const cardActivityRouter = Router({ mergeParams: true });
  cardActivityRouter.get(
    '/',
    authenticate,
    validateRequest({ params: cardIdParamsSchema, query: listActivityQuerySchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_READ),
    controller.listByCard,
  );

  return {
    organizationActivityRouter,
    boardActivityRouter,
    cardActivityRouter,
    activityService,
    activityRepository,
    authorizationService,
  };
}
