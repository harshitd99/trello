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
import type { AuthService } from './modules/auth/auth.service.js';
import type { BoardModuleOptions } from './modules/boards/index.js';
import type { CardModuleOptions } from './modules/cards/index.js';
import type { CommentModuleOptions } from './modules/comments/index.js';
import type { LabelModuleOptions } from './modules/labels/index.js';
import type { ListModuleOptions } from './modules/lists/index.js';
import type { MemberModuleOptions } from './modules/members/index.js';
import type { NotificationModuleOptions } from './modules/notifications/index.js';
import type { OrganizationModuleOptions } from './modules/organizations/index.js';
import type { RealtimeGateway } from './realtime/index.js';
import {
  createAppMetrics,
  createErrorTracker,
  createMetricsMiddleware,
  type AppMetrics,
  type ErrorTracker,
} from './observability/index.js';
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
  realtimeGateway?: RealtimeGateway;
  metrics?: AppMetrics;
  errorTracker?: ErrorTracker;
  trustProxy?: boolean | number | string;
}

export interface AppRuntime {
  app: Express;
  authService: AuthService;
  authorizationService: AuthorizationService;
  metrics: AppMetrics;
  errorTracker: ErrorTracker;
}

/**
 * Builds and configures the Express application along with runtime auth/authz services.
 */
export function createAppWithRuntime(options: CreateAppOptions = {}): AppRuntime {
  const config = options.config ?? initializeConfig();
  const logger = options.logger ?? createLogger(config);
  const metrics = options.metrics ?? createAppMetrics(config);
  const errorTracker =
    options.errorTracker ??
    createErrorTracker({
      logger,
      metrics,
      env: config.env,
      webhookUrl: config.observability.errorTrackingWebhookUrl,
    });
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? config.server.trustProxy);

  app.use(createRequestIdMiddleware());
  app.use(createMetricsMiddleware(metrics));
  app.use(createRequestLoggerMiddleware(logger));
  app.use(
    helmet({
      hsts: config.server.hstsEnabled
        ? {
            maxAge: 31536000,
            includeSubDomains: true,
          }
        : false,
    }),
  );
  app.use(createCorsMiddleware(config.cors));
  const defaultJsonParser = express.json({ limit: '1mb' });
  const defaultUrlencodedParser = express.urlencoded({ extended: true, limit: '1mb' });
  const isTelemetryPath = (requestPath: string) =>
    requestPath.toLowerCase().startsWith('/api/v1/telemetry');

  app.use((req, res, next) => {
    if (isTelemetryPath(req.path)) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use((req, res, next) => {
    if (isTelemetryPath(req.path)) {
      next();
      return;
    }
    defaultUrlencodedParser(req, res, next);
  });
  app.use(
    createRateLimitMiddleware({
      windowMs: config.rateLimit.windowMs,
      limit: config.rateLimit.max,
      limiterName: 'api',
      metrics,
      ...options.rateLimit,
    }),
  );

  const runtime = registerRoutes(app, {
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
    realtimeGateway: options.realtimeGateway,
    metrics,
    errorTracker,
  });

  app.use(notFoundMiddleware);
  app.use(createErrorHandlerMiddleware(logger, errorTracker));

  return {
    app,
    authService: runtime.authService,
    authorizationService: runtime.authorizationService,
    metrics,
    errorTracker,
  };
}

/**
 * Builds and configures the Express application without starting an HTTP listener.
 */
export function createApp(options: CreateAppOptions = {}): Express {
  return createAppWithRuntime(options).app;
}
