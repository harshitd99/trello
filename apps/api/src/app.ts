import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import type { AuthorizationService } from './authorization/index.js';
import { createLogger, initializeConfig, type AppConfig } from './config/index.js';
import {
  createCorsMiddleware,
  createErrorHandlerMiddleware,
  createRateLimitMiddleware,
  createRequestIdMiddleware,
  createRequestLoggerMiddleware,
  notFoundMiddleware,
  type RateLimitMiddlewareOptions,
} from './middleware/index.js';
import type { ActivityModuleOptions } from './modules/activity/index.js';
import type { AuthModuleOptions } from './modules/auth/index.js';
import type { BoardModuleOptions } from './modules/boards/index.js';
import type { CardModuleOptions } from './modules/cards/index.js';
import type { CommentModuleOptions } from './modules/comments/index.js';
import type { LabelModuleOptions } from './modules/labels/index.js';
import type { ListModuleOptions } from './modules/lists/index.js';
import type { MemberModuleOptions } from './modules/members/index.js';
import type { NotificationModuleOptions } from './modules/notifications/index.js';
import type { OrganizationModuleOptions } from './modules/organizations/index.js';
import { registerRoutes } from './routes/index.js';

export interface CreateAppOptions {
  config?: AppConfig;
  logger?: Logger;
  checkDatabaseReadiness?: () => Promise<boolean>;
  rateLimit?: RateLimitMiddlewareOptions;
  authRateLimit?: RateLimitMiddlewareOptions;
  auth?: AuthModuleOptions;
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
  trustProxy?: boolean | number | string;
}

/**
 * Builds and configures the Express application without starting an HTTP listener.
 */
export function createApp(options: CreateAppOptions = {}): Express {
  const config = options.config ?? initializeConfig();
  const logger = options.logger ?? createLogger(config);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? (config.isProduction ? 1 : false));

  app.use(createRequestIdMiddleware());
  app.use(createRequestLoggerMiddleware(logger));
  app.use(helmet());
  app.use(createCorsMiddleware(config.cors));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(createRateLimitMiddleware(options.rateLimit));

  registerRoutes(app, {
    config,
    logger,
    checkDatabaseReadiness: options.checkDatabaseReadiness,
    auth: options.auth,
    authRateLimit: options.authRateLimit,
    organizations: options.organizations,
    members: options.members,
    boards: options.boards,
    lists: options.lists,
    cards: options.cards,
    comments: options.comments,
    labels: options.labels,
    activity: options.activity,
    notifications: options.notifications,
    authorizationService: options.authorizationService,
  });

  app.use(notFoundMiddleware);
  app.use(createErrorHandlerMiddleware(logger));

  return app;
}
