import type { Express } from 'express';
import type { Logger } from 'pino';
import { AuthorizationService } from '../authorization/index.js';
import { initializeConfig, type AppConfig } from '../config/index.js';
import type { RateLimitMiddlewareOptions } from '../middleware/index.js';
import { createAuthModule, type AuthModuleOptions } from '../modules/auth/index.js';
import {
  createBoardModule,
  MongooseBoardMembershipRepository,
  MongooseBoardRepository,
  type BoardModuleOptions,
} from '../modules/boards/index.js';
import {
  createCardModule,
  MongooseCardRepository,
  type CardModuleOptions,
} from '../modules/cards/index.js';
import {
  createListModule,
  MongooseListRepository,
  type ListModuleOptions,
} from '../modules/lists/index.js';
import { createMemberModule, type MemberModuleOptions } from '../modules/members/index.js';
import {
  createOrganizationModule,
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationModuleOptions,
} from '../modules/organizations/index.js';
import { createHealthRouter } from './health.routes.js';

export {
  createHealthRouter,
  type HealthCheckData,
  type HealthRouterOptions,
  type ReadinessCheckData,
} from './health.routes.js';

export interface RegisterRoutesOptions {
  config?: AppConfig;
  logger?: Logger;
  checkDatabaseReadiness?: () => Promise<boolean>;
  auth?: AuthModuleOptions;
  authRateLimit?: RateLimitMiddlewareOptions;
  organizations?: OrganizationModuleOptions;
  members?: MemberModuleOptions;
  boards?: BoardModuleOptions;
  lists?: ListModuleOptions;
  cards?: CardModuleOptions;
  authorizationService?: AuthorizationService;
}

/**
 * Registers HTTP routes on the Express application.
 */
export function registerRoutes(app: Express, options: RegisterRoutesOptions = {}): void {
  const config = options.config ?? initializeConfig();
  const healthRouter = createHealthRouter({
    checkDatabaseReadiness: options.checkDatabaseReadiness,
  });
  const authModule = createAuthModule({
    config,
    logger: options.logger,
    authRateLimit: options.authRateLimit,
    ...options.auth,
  });

  const organizationRepository =
    options.organizations?.organizationRepository ??
    options.members?.organizationRepository ??
    options.boards?.organizationRepository ??
    options.lists?.organizationRepository ??
    options.cards?.organizationRepository ??
    new MongooseOrganizationRepository({ logger: options.logger });

  const organizationMembershipRepository =
    options.organizations?.organizationMembershipRepository ??
    options.members?.organizationMembershipRepository ??
    options.boards?.organizationMembershipRepository ??
    options.lists?.organizationMembershipRepository ??
    options.cards?.organizationMembershipRepository ??
    new MongooseOrganizationMembershipRepository();

  const boardRepository =
    options.boards?.boardRepository ??
    options.lists?.boardRepository ??
    options.cards?.boardRepository ??
    new MongooseBoardRepository({ logger: options.logger });

  const boardMembershipRepository =
    options.boards?.boardMembershipRepository ??
    options.lists?.boardMembershipRepository ??
    options.cards?.boardMembershipRepository ??
    new MongooseBoardMembershipRepository();

  const listRepository =
    options.lists?.listRepository ??
    options.cards?.listRepository ??
    new MongooseListRepository({ logger: options.logger });

  const cardRepository =
    options.cards?.cardRepository ?? new MongooseCardRepository({ logger: options.logger });

  const userRepository =
    options.boards?.userRepository ??
    options.members?.userRepository ??
    options.auth?.userRepository ??
    authModule.userRepository;

  const authorizationService =
    options.authorizationService ??
    options.organizations?.authorizationService ??
    options.members?.authorizationService ??
    options.boards?.authorizationService ??
    options.lists?.authorizationService ??
    options.cards?.authorizationService ??
    new AuthorizationService({
      organizationRepository,
      organizationMembershipRepository,
      boardRepository,
      boardMembershipRepository,
      listRepository,
      cardRepository,
      logger: options.logger,
    });

  const hasCustomOrgStore = Boolean(
    options.organizations?.organizationRepository ||
    options.organizations?.organizationMembershipRepository ||
    options.members?.organizationRepository ||
    options.members?.organizationMembershipRepository,
  );
  const hasCustomBoardStore = Boolean(
    options.boards?.boardRepository || options.boards?.boardMembershipRepository,
  );
  const hasCustomListStore = Boolean(options.lists?.listRepository);

  const canCascadeOrganizationBoards =
    Boolean(options.boards?.boardRepository) || !hasCustomOrgStore;
  const canCleanupBoardMemberships =
    Boolean(options.boards?.boardMembershipRepository) || !hasCustomOrgStore;
  const canCascadeLists =
    Boolean(options.lists?.listRepository) || (!hasCustomOrgStore && !hasCustomBoardStore);
  const canCascadeCards =
    Boolean(options.cards?.cardRepository) ||
    (!hasCustomOrgStore && !hasCustomBoardStore && !hasCustomListStore);

  const organizationModule = createOrganizationModule({
    ...options.organizations,
    authenticate: authModule.authenticate,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
    onOrganizationDeleted:
      options.organizations?.onOrganizationDeleted ??
      (canCascadeOrganizationBoards || canCascadeLists || canCascadeCards
        ? async (organizationId) => {
            if (canCascadeCards && cardRepository.deleteByOrganizationId) {
              await cardRepository.deleteByOrganizationId(organizationId);
            }
            if (canCascadeLists && listRepository.deleteByOrganizationId) {
              await listRepository.deleteByOrganizationId(organizationId);
            }
            if (canCascadeOrganizationBoards && boardRepository.deleteByOrganizationCascade) {
              await boardRepository.deleteByOrganizationCascade(organizationId);
            }
          }
        : undefined),
  });

  const memberModule = createMemberModule({
    ...options.members,
    authenticate: authModule.authenticate,
    organizationRepository,
    organizationMembershipRepository,
    userRepository,
    authorizationService,
    logger: options.logger,
    onMemberRemoved:
      options.members?.onMemberRemoved ??
      ((canCleanupBoardMemberships && boardMembershipRepository.removeByOrganizationAndUser) ||
      (canCascadeCards && cardRepository.removeAssigneeByOrganization)
        ? async (organizationId, userId) => {
            if (
              canCleanupBoardMemberships &&
              boardMembershipRepository.removeByOrganizationAndUser
            ) {
              await boardMembershipRepository.removeByOrganizationAndUser(organizationId, userId);
            }
            if (canCascadeCards && cardRepository.removeAssigneeByOrganization) {
              await cardRepository.removeAssigneeByOrganization(organizationId, userId);
            }
          }
        : undefined),
  });

  const boardModule = createBoardModule({
    ...options.boards,
    authenticate: authModule.authenticate,
    boardRepository,
    boardMembershipRepository,
    organizationRepository,
    organizationMembershipRepository,
    userRepository,
    authorizationService,
    logger: options.logger,
    onBoardDeleted:
      options.boards?.onBoardDeleted ??
      (canCascadeLists || canCascadeCards
        ? async (boardId) => {
            if (canCascadeCards && cardRepository.deleteByBoardId) {
              await cardRepository.deleteByBoardId(boardId);
            }
            if (canCascadeLists && listRepository.deleteByBoardId) {
              await listRepository.deleteByBoardId(boardId);
            }
          }
        : undefined),
  });

  const listModule = createListModule({
    ...options.lists,
    authenticate: authModule.authenticate,
    listRepository,
    boardRepository,
    boardMembershipRepository,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
    onListDeleted:
      options.lists?.onListDeleted ??
      (canCascadeCards && cardRepository.deleteByListId
        ? (listId) => cardRepository.deleteByListId!(listId)
        : undefined),
  });

  const cardModule = createCardModule({
    ...options.cards,
    authenticate: authModule.authenticate,
    cardRepository,
    listRepository,
    boardRepository,
    boardMembershipRepository,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
  });

  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authModule.router);
  app.use('/api/v1/organizations', organizationModule.router);
  app.use('/api/v1/organizations/:organizationId/members', memberModule.router);
  app.use('/api/v1/boards/:boardId/lists', listModule.boardListsRouter);
  app.use('/api/v1/boards/:boardId/cards', cardModule.boardCardsRouter);
  app.use('/api/v1/boards', boardModule.router);
  app.use('/api/v1/lists/:listId/cards', cardModule.listCardsRouter);
  app.use('/api/v1/lists', listModule.listsRouter);
  app.use('/api/v1/cards', cardModule.cardsRouter);
}
