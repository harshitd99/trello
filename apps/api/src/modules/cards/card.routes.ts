import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  boardIdParamsSchema,
  cardIdParamsSchema,
  createCardBodySchema,
  listCardParamsSchema,
  listCardsQuerySchema,
  listListCardsQuerySchema,
  moveCardBodySchema,
  updateCardBodySchema,
} from '@trello/validation';
import {
  authorizeBoard,
  authorizeCard,
  authorizeList,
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
import type { LabelRepository } from '../labels/label.repository.js';
import { MongooseListRepository, type ListRepository } from '../lists/index.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
} from '../organizations/index.js';
import { CardController } from './card.controller.js';
import { MongooseCardRepository, type CardRepository } from './card.repository.js';
import { CardService } from './card.service.js';

export interface CardModuleOptions {
  cardRepository?: CardRepository;
  listRepository?: ListRepository;
  labelRepository?: Pick<LabelRepository, 'findByIds'>;
  boardRepository?: BoardRepository;
  boardMembershipRepository?: BoardMembershipRepository;
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  authorizationService?: AuthorizationService;
  cardService?: CardService;
  onCardMoved?: (cardId: string, targetListId: string) => Promise<unknown>;
  onCardDeleted?: (cardId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface CreateCardRouterOptions extends CardModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface CardRouterBundle {
  boardCardsRouter: Router;
  listCardsRouter: Router;
  cardsRouter: Router;
  cardService: CardService;
  cardRepository: CardRepository;
  authorizationService: AuthorizationService;
}

/**
 * Wires card persistence, Phase 5 authorization middleware, request validation,
 * and versioned REST endpoints under `/boards/:boardId/cards`, `/lists/:listId/cards`,
 * and `/cards`.
 */
export function createCardModule(options: CreateCardRouterOptions): CardRouterBundle {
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

  const cardService =
    options.cardService ??
    new CardService({
      cardRepository,
      listRepository,
      labelRepository: options.labelRepository,
      authorizationService,
      logger: options.logger,
      onCardMoved: options.onCardMoved,
      onCardDeleted: options.onCardDeleted,
      onDomainEvent: options.onDomainEvent,
    });

  const controller = new CardController(cardService);
  const { authenticate } = options;

  const boardCardsRouter = Router({ mergeParams: true });
  boardCardsRouter.get(
    '/',
    authenticate,
    validateRequest({ params: boardIdParamsSchema, query: listCardsQuerySchema }),
    authorizeBoard(authorizationService, PERMISSIONS.CARD_READ),
    controller.listByBoard,
  );

  const listCardsRouter = Router({ mergeParams: true });
  listCardsRouter.get(
    '/',
    authenticate,
    validateRequest({ params: listCardParamsSchema, query: listListCardsQuerySchema }),
    authorizeList(authorizationService, PERMISSIONS.LIST_READ),
    controller.listByList,
  );
  listCardsRouter.post(
    '/',
    authenticate,
    validateRequest({ params: listCardParamsSchema, body: createCardBodySchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_CREATE),
    controller.create,
  );

  const cardsRouter = Router();
  cardsRouter.get(
    '/:cardId',
    authenticate,
    validateRequest({ params: cardIdParamsSchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_READ),
    controller.getById,
  );
  cardsRouter.patch(
    '/:cardId',
    authenticate,
    validateRequest({ params: cardIdParamsSchema, body: updateCardBodySchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_UPDATE),
    controller.update,
  );
  cardsRouter.patch(
    '/:cardId/move',
    authenticate,
    validateRequest({ params: cardIdParamsSchema, body: moveCardBodySchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_MOVE),
    controller.move,
  );
  cardsRouter.delete(
    '/:cardId',
    authenticate,
    validateRequest({ params: cardIdParamsSchema }),
    authorizeCard(authorizationService, PERMISSIONS.CARD_DELETE),
    controller.remove,
  );

  return {
    boardCardsRouter,
    listCardsRouter,
    cardsRouter,
    cardService,
    cardRepository,
    authorizationService,
  };
}
