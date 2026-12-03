import type { Express } from 'express';
import { createHealthRouter } from './health.routes.js';

export {
  createHealthRouter,
  type HealthCheckData,
  type HealthRouterOptions,
  type ReadinessCheckData,
} from './health.routes.js';

export interface RegisterRoutesOptions {
  checkDatabaseReadiness?: () => Promise<boolean>;
}

/**
 * Registers HTTP routes on the Express application.
 */
export function registerRoutes(app: Express, options: RegisterRoutesOptions = {}): void {
  const healthRouter = createHealthRouter({
    checkDatabaseReadiness: options.checkDatabaseReadiness,
  });

  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);
}
