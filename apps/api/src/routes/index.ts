import type { Express } from 'express';
import type { Logger } from 'pino';
import { AuthorizationService } from '../authorization/index.js';
import { initializeConfig, type AppConfig } from '../config/index.js';
import type { RateLimitMiddlewareOptions } from '../middleware/index.js';
import {
  createActivityModule,
  MongooseActivityRepository,
  type ActivityModuleOptions,
} from '../modules/activity/index.js';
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
  createCommentModule,
  MongooseCommentRepository,
  type CommentModuleOptions,
} from '../modules/comments/index.js';
import {
  createLabelModule,
  MongooseLabelRepository,
  type LabelModuleOptions,
} from '../modules/labels/index.js';
import {
  createListModule,
  MongooseListRepository,
  type ListModuleOptions,
} from '../modules/lists/index.js';
import { createMemberModule, type MemberModuleOptions } from '../modules/members/index.js';
import {
  createNotificationModule,
  MongooseNotificationRepository,
  type NotificationModuleOptions,
} from '../modules/notifications/index.js';
import {
  createOrganizationModule,
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationModuleOptions,
} from '../modules/organizations/index.js';
import { createDomainEventHandler } from './domain-events.js';
import type { RealtimeGateway } from '../realtime/index.js';
import type { AuthService } from '../modules/auth/auth.service.js';
import { createMetricsRouter, type AppMetrics, type ErrorTracker } from '../observability/index.js';
import { createHealthRouter } from './health.routes.js';
import { createTelemetryRouter } from './telemetry.routes.js';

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
  comments?: CommentModuleOptions;
  labels?: LabelModuleOptions;
  activity?: ActivityModuleOptions;
  notifications?: NotificationModuleOptions;
  authorizationService?: AuthorizationService;
  realtimeGateway?: RealtimeGateway;
  metrics?: AppMetrics;
  errorTracker?: ErrorTracker;
}

export interface RegisteredRoutesRuntime {
  authService: AuthService;
  authorizationService: AuthorizationService;
}

/**
 * Registers HTTP routes on the Express application.
 */
export function registerRoutes(
  app: Express,
  options: RegisterRoutesOptions = {},
): RegisteredRoutesRuntime {
  const config = options.config ?? initializeConfig();
  const healthRouter = createHealthRouter({
    checkDatabaseReadiness: options.checkDatabaseReadiness,
    metrics: options.metrics,
  });
  const authModule = createAuthModule({
    config,
    logger: options.logger,
    authRateLimit: {
      windowMs: config.rateLimit.authWindowMs,
      limit: config.rateLimit.authMax,
      limiterName: 'auth',
      metrics: options.metrics,
      ...options.authRateLimit,
    },
    ...options.auth,
  });

  const organizationRepository =
    options.organizations?.organizationRepository ??
    options.members?.organizationRepository ??
    options.boards?.organizationRepository ??
    options.lists?.organizationRepository ??
    options.cards?.organizationRepository ??
    options.comments?.organizationRepository ??
    options.labels?.organizationRepository ??
    new MongooseOrganizationRepository({ logger: options.logger });

  const organizationMembershipRepository =
    options.organizations?.organizationMembershipRepository ??
    options.members?.organizationMembershipRepository ??
    options.boards?.organizationMembershipRepository ??
    options.lists?.organizationMembershipRepository ??
    options.cards?.organizationMembershipRepository ??
    options.comments?.organizationMembershipRepository ??
    options.labels?.organizationMembershipRepository ??
    new MongooseOrganizationMembershipRepository();

  const boardRepository =
    options.boards?.boardRepository ??
    options.lists?.boardRepository ??
    options.cards?.boardRepository ??
    options.comments?.boardRepository ??
    options.labels?.boardRepository ??
    new MongooseBoardRepository({ logger: options.logger });

  const boardMembershipRepository =
    options.boards?.boardMembershipRepository ??
    options.lists?.boardMembershipRepository ??
    options.cards?.boardMembershipRepository ??
    options.comments?.boardMembershipRepository ??
    options.labels?.boardMembershipRepository ??
    new MongooseBoardMembershipRepository();

  const listRepository =
    options.lists?.listRepository ??
    options.cards?.listRepository ??
    options.comments?.listRepository ??
    options.labels?.listRepository ??
    new MongooseListRepository({ logger: options.logger });

  const cardRepository =
    options.cards?.cardRepository ??
    options.comments?.cardRepository ??
    options.labels?.cardRepository ??
    new MongooseCardRepository({ logger: options.logger });

  const commentRepository =
    options.comments?.commentRepository ??
    new MongooseCommentRepository({ logger: options.logger });

  const labelRepository =
    options.labels?.labelRepository ?? new MongooseLabelRepository({ logger: options.logger });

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
    options.comments?.authorizationService ??
    options.labels?.authorizationService ??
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
  const hasCustomCardStore = Boolean(options.cards?.cardRepository);
  const hasCustomCommentStore = Boolean(options.comments?.commentRepository);
  const hasCustomLabelStore = Boolean(options.labels?.labelRepository);

  const usesOnlyCustomStores =
    hasCustomOrgStore ||
    hasCustomBoardStore ||
    hasCustomListStore ||
    hasCustomCardStore ||
    hasCustomCommentStore ||
    hasCustomLabelStore;

  const activityRepository =
    options.activity?.activityRepository ??
    new MongooseActivityRepository({ logger: options.logger });

  const notificationRepository =
    options.notifications?.notificationRepository ?? new MongooseNotificationRepository();

  const canCascadeOrganizationBoards =
    Boolean(options.boards?.boardRepository) || !hasCustomOrgStore;
  const canCleanupBoardMemberships =
    Boolean(options.boards?.boardMembershipRepository) || !hasCustomOrgStore;
  const canCascadeLists =
    Boolean(options.lists?.listRepository) || (!hasCustomOrgStore && !hasCustomBoardStore);
  const canCascadeCards =
    Boolean(options.cards?.cardRepository) ||
    (!hasCustomOrgStore && !hasCustomBoardStore && !hasCustomListStore);
  const canCascadeLabels =
    Boolean(options.labels?.labelRepository) || (!hasCustomOrgStore && !hasCustomBoardStore);
  const canCascadeComments =
    Boolean(options.comments?.commentRepository) ||
    (!hasCustomOrgStore && !hasCustomBoardStore && !hasCustomListStore && !hasCustomCardStore);
  const canTrackActivity =
    Boolean(options.activity?.activityRepository || options.activity?.activityService) ||
    !usesOnlyCustomStores;
  const canTrackNotifications =
    Boolean(
      options.notifications?.notificationRepository || options.notifications?.notificationService,
    ) || !usesOnlyCustomStores;

  const activityModule = createActivityModule({
    ...options.activity,
    authenticate: authModule.authenticate,
    activityRepository,
    organizationRepository,
    organizationMembershipRepository,
    boardRepository,
    boardMembershipRepository,
    listRepository,
    cardRepository,
    authorizationService,
    logger: options.logger,
  });

  const notificationModule = createNotificationModule({
    ...options.notifications,
    authenticate: authModule.authenticate,
    notificationRepository,
    logger: options.logger,
  });

  const onDomainEvent =
    canTrackActivity || canTrackNotifications || Boolean(options.realtimeGateway)
      ? createDomainEventHandler({
          activityService: canTrackActivity ? activityModule.activityService : undefined,
          notificationService: canTrackNotifications
            ? notificationModule.notificationService
            : undefined,
          realtimeGateway: options.realtimeGateway,
          logger: options.logger,
        })
      : undefined;

  const organizationModule = createOrganizationModule({
    ...options.organizations,
    authenticate: authModule.authenticate,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
    onOrganizationDeleted:
      options.organizations?.onOrganizationDeleted ??
      (canCascadeOrganizationBoards ||
      canCascadeLists ||
      canCascadeCards ||
      canCascadeLabels ||
      canCascadeComments ||
      canTrackActivity ||
      canTrackNotifications ||
      Boolean(options.realtimeGateway)
        ? async (organizationId, actorId) => {
            if (canTrackNotifications && notificationRepository.deleteByOrganizationId) {
              await notificationRepository.deleteByOrganizationId(organizationId);
            }
            if (canTrackActivity && activityRepository.deleteByOrganizationId) {
              await activityRepository.deleteByOrganizationId(organizationId);
            }
            if (canCascadeComments && commentRepository.deleteByOrganizationId) {
              await commentRepository.deleteByOrganizationId(organizationId);
            }
            if (canCascadeLabels && labelRepository.deleteByOrganizationId) {
              await labelRepository.deleteByOrganizationId(organizationId);
            }
            if (canCascadeCards && cardRepository.deleteByOrganizationId) {
              await cardRepository.deleteByOrganizationId(organizationId);
            }
            if (canCascadeLists && listRepository.deleteByOrganizationId) {
              await listRepository.deleteByOrganizationId(organizationId);
            }
            if (canCascadeOrganizationBoards && boardRepository.deleteByOrganizationCascade) {
              await boardRepository.deleteByOrganizationCascade(organizationId);
            }
            options.realtimeGateway?.publish({
              actorId: actorId ?? organizationId,
              organizationId,
              boardId: null,
              timestamp: new Date().toISOString(),
              detail: { event: 'organization:deleted' },
              activity: null,
              notifications: [],
            });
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
    onDomainEvent,
    onMemberRemoved:
      options.members?.onMemberRemoved ??
      ((canCleanupBoardMemberships && boardMembershipRepository.removeByOrganizationAndUser) ||
      (canCascadeCards && cardRepository.removeAssigneeByOrganization) ||
      (canTrackNotifications && notificationRepository.deleteByOrganizationAndUser)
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
            if (canTrackNotifications && notificationRepository.deleteByOrganizationAndUser) {
              await notificationRepository.deleteByOrganizationAndUser(organizationId, userId);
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
    onDomainEvent,
    onBoardMemberRemoved:
      options.boards?.onBoardMemberRemoved ??
      ((canCascadeCards && cardRepository.removeAssigneeByBoard) ||
      (canTrackNotifications && notificationRepository.deleteByBoardAndUser)
        ? async (boardId, userId) => {
            if (canCascadeCards && cardRepository.removeAssigneeByBoard) {
              await cardRepository.removeAssigneeByBoard(boardId, userId);
            }
            if (canTrackNotifications && notificationRepository.deleteByBoardAndUser) {
              await notificationRepository.deleteByBoardAndUser(boardId, userId);
            }
          }
        : undefined),
    onBoardDeleted:
      options.boards?.onBoardDeleted ??
      (canCascadeLists ||
      canCascadeCards ||
      canCascadeLabels ||
      canCascadeComments ||
      canTrackActivity ||
      canTrackNotifications
        ? async (boardId) => {
            if (canTrackNotifications && notificationRepository.deleteByBoardId) {
              await notificationRepository.deleteByBoardId(boardId);
            }
            if (canTrackActivity && activityRepository.deleteByBoardId) {
              await activityRepository.deleteByBoardId(boardId);
            }
            if (canCascadeComments && commentRepository.deleteByBoardId) {
              await commentRepository.deleteByBoardId(boardId);
            }
            if (canCascadeLabels && labelRepository.deleteByBoardId) {
              await labelRepository.deleteByBoardId(boardId);
            }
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
    onDomainEvent,
    onListDeleted:
      options.lists?.onListDeleted ??
      (canCascadeCards || canCascadeComments || canTrackActivity
        ? async (listId) => {
            if (canTrackActivity && activityRepository.deleteByListId) {
              await activityRepository.deleteByListId(listId);
            }
            if (canCascadeComments && commentRepository.deleteByListId) {
              await commentRepository.deleteByListId(listId);
            }
            if (canCascadeCards && cardRepository.deleteByListId) {
              await cardRepository.deleteByListId(listId);
            }
          }
        : undefined),
  });

  const cardModule = createCardModule({
    ...options.cards,
    authenticate: authModule.authenticate,
    cardRepository,
    listRepository,
    labelRepository:
      options.cards?.labelRepository ?? (canCascadeLabels ? labelRepository : undefined),
    boardRepository,
    boardMembershipRepository,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
    onDomainEvent,
    onCardMoved:
      options.cards?.onCardMoved ??
      (canCascadeComments && commentRepository.updateListIdByCardId
        ? (cardId, targetListId) => commentRepository.updateListIdByCardId!(cardId, targetListId)
        : undefined),
    onCardDeleted:
      options.cards?.onCardDeleted ??
      (canCascadeComments || canTrackNotifications || canTrackActivity
        ? async (cardId) => {
            if (canTrackNotifications && notificationRepository.deleteByCardId) {
              await notificationRepository.deleteByCardId(cardId);
            }
            if (canTrackActivity && activityRepository.deleteByCardId) {
              await activityRepository.deleteByCardId(cardId);
            }
            if (canCascadeComments && commentRepository.deleteByCardId) {
              await commentRepository.deleteByCardId(cardId);
            }
          }
        : undefined),
  });

  const commentModule = createCommentModule({
    ...options.comments,
    authenticate: authModule.authenticate,
    commentRepository,
    cardRepository,
    listRepository,
    boardRepository,
    boardMembershipRepository,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
    onDomainEvent,
  });

  const labelModule = createLabelModule({
    ...options.labels,
    authenticate: authModule.authenticate,
    labelRepository,
    cardRepository,
    listRepository,
    boardRepository,
    boardMembershipRepository,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
    onDomainEvent,
    onLabelDeleted:
      options.labels?.onLabelDeleted ??
      (canCascadeCards && cardRepository.removeLabelFromCards
        ? (boardId, labelId) => cardRepository.removeLabelFromCards!(boardId, labelId)
        : undefined),
  });

  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);
  if (options.metrics && config.observability.metricsEnabled) {
    app.use('/metrics', createMetricsRouter(options.metrics));
    if (config.observability.metricsToken) {
      app.use(
        '/api/v1/metrics',
        createMetricsRouter(options.metrics, { token: config.observability.metricsToken }),
      );
    }
  }
  if (options.errorTracker) {
    app.use(
      '/api/v1/telemetry',
      createTelemetryRouter({
        errorTracker: options.errorTracker,
        metrics: options.metrics,
      }),
    );
  }
  app.use('/api/v1/auth', authModule.router);
  app.use('/api/v1/organizations', organizationModule.router);
  app.use('/api/v1/organizations/:organizationId/members', memberModule.router);
  app.use(
    '/api/v1/organizations/:organizationId/activity',
    activityModule.organizationActivityRouter,
  );
  app.use('/api/v1/boards/:boardId/lists', listModule.boardListsRouter);
  app.use('/api/v1/boards/:boardId/cards', cardModule.boardCardsRouter);
  app.use('/api/v1/boards/:boardId/labels', labelModule.boardLabelsRouter);
  app.use('/api/v1/boards/:boardId/activity', activityModule.boardActivityRouter);
  app.use('/api/v1/boards', boardModule.router);
  app.use('/api/v1/lists/:listId/cards', cardModule.listCardsRouter);
  app.use('/api/v1/lists', listModule.listsRouter);
  app.use('/api/v1/cards/:cardId/comments', commentModule.cardCommentsRouter);
  app.use('/api/v1/cards/:cardId/labels', labelModule.cardLabelsRouter);
  app.use('/api/v1/cards/:cardId/activity', activityModule.cardActivityRouter);
  app.use('/api/v1/cards', cardModule.cardsRouter);
  app.use('/api/v1/comments', commentModule.commentsRouter);
  app.use('/api/v1/labels', labelModule.labelsRouter);
  app.use('/api/v1/notifications', notificationModule.router);

  return {
    authService: authModule.authService,
    authorizationService,
  };
}
