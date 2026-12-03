import type { Express } from 'express';
import type { Logger } from 'pino';
import { initializeConfig, type AppConfig } from '../config/index.js';
import type { RateLimitMiddlewareOptions } from '../middleware/index.js';
import { createAuthModule, type AuthModuleOptions } from '../modules/auth/index.js';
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

  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authModule.router);
}
