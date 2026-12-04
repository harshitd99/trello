import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  boardLabelParamsSchema,
  cardLabelParamsSchema,
  createLabelBodySchema,
  labelIdParamsSchema,
  listLabelsQuerySchema,
  updateLabelBodySchema,
} from '@trello/validation';
import {
  authorizeBoard,
  authorizeCard,
  AuthorizationService,
  PERMISSIONS,
} from '../../authorization/index.js';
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
import { LabelController } from './label.controller.js';
import { MongooseLabelRepository, type LabelRepository } from './label.repository.js';
import { LabelService } from './label.service.js';

export interface LabelModuleOptions {
  labelRepository?: LabelRepository;
  cardRepository?: CardRepository;
  listRepository?: ListRepository;
  boardRepository?: BoardRepository;
  boardMembershipRepository?: BoardMembershipRepository;
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  authorizationService?: AuthorizationService;
  labelService?: LabelService;
  onLabelDeleted?: (boardId: string, labelId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface CreateLabelRouterOptions extends LabelModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface LabelRouterBundle {
  boardLabelsRouter: Router;
  labelsRouter: Router;
  cardLabelsRouter: Router;
  labelService: LabelService;
  labelRepository: LabelRepository;
  authorizationService: AuthorizationService;
}

/**
 * Wires board label persistence, card-label attachment endpoints, Phase 5 authorization,
 * and request validation under `/boards/:boardId/labels`, `/labels`, and `/cards/:cardId/labels`.
 */
export function createLabelModule(options: CreateLabelRouterOptions): LabelRouterBundle {
  const labelRepository =
    options.labelRepository ?? new MongooseLabelRepository({ logger: options.logger });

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
      logger: options.logger,
    });

  const labelService =
    options.labelService ??
    new LabelService({
      labelRepository,
      cardRepository,
      authorizationService,
      logger: options.logger,
      onLabelDeleted: options.onLabelDeleted,
      onDomainEvent: options.onDomainEvent,
    });

  const controller = new LabelController(labelService);
  const { authenticate } = options;

  const boardLabelsRouter = Router({ mergeParams: true });
  boardLabelsRouter.get(
    '/',
    authenticate,
    validateRequest({ params: boardLabelParamsSchema, query: listLabelsQuerySchema }),
    authorizeBoard(authorizationService, PERMISSIONS.BOARD_READ),
    controller.listByBoard,
  );
  boardLabelsRouter.post(
    '/',
    authenticate,
    validateRequest({ params: boardLabelParamsSchema, body: createLabelBodySchema }),
    authorizeBoard(authorizationService, PERMISSIONS.CARD_CREATE),
    controller.create,
  );

  const labelsRouter = Router();
  labelsRouter.patch(
    '/:labelId',
    authenticate,
    validateRequest({ params: labelIdParamsSchema, body: updateLabelBodySchema }),
    controller.update,
  );
  labelsRouter.delete(
    '/:labelId',
    authenticate,
    validateRequest({ params: labelIdParamsSchema }),
    controller.remove,
  );

  const cardLabelsRouter = Router({ mergeParams: true });
  cardLabelsRouter.post(
    '/:labelId',
    authenticate,
    validateRequest({ params: cardLabelParamsSchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_UPDATE),
    controller.assignToCard,
  );
  cardLabelsRouter.delete(
    '/:labelId',
    authenticate,
    validateRequest({ params: cardLabelParamsSchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_UPDATE),
    controller.removeFromCard,
  );

  return {
    boardLabelsRouter,
    labelsRouter,
    cardLabelsRouter,
    labelService,
    labelRepository,
    authorizationService,
  };
}
