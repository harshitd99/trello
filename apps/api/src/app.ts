import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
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
import type { AuthModuleOptions } from './modules/auth/index.js';
import { registerRoutes } from './routes/index.js';

export interface CreateAppOptions {
  config?: AppConfig;
  logger?: Logger;
  checkDatabaseReadiness?: () => Promise<boolean>;
  rateLimit?: RateLimitMiddlewareOptions;
  authRateLimit?: RateLimitMiddlewareOptions;
  auth?: AuthModuleOptions;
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
  });

  app.use(notFoundMiddleware);
  app.use(createErrorHandlerMiddleware(logger));

  return app;
}
