import type { Express } from 'express';
import type { Logger } from 'pino';
import { AuthorizationService } from '../authorization/index.js';
import { initializeConfig, type AppConfig } from '../config/index.js';
import type { RateLimitMiddlewareOptions } from '../middleware/index.js';
import { createAuthModule, type AuthModuleOptions } from '../modules/auth/index.js';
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
    new MongooseOrganizationRepository({ logger: options.logger });

  const organizationMembershipRepository =
    options.organizations?.organizationMembershipRepository ??
    options.members?.organizationMembershipRepository ??
    new MongooseOrganizationMembershipRepository();

  const userRepository =
    options.members?.userRepository ?? options.auth?.userRepository ?? authModule.userRepository;

  const authorizationService =
    options.authorizationService ??
    options.organizations?.authorizationService ??
    options.members?.authorizationService ??
    new AuthorizationService({
      organizationRepository,
      organizationMembershipRepository,
      logger: options.logger,
    });

  const organizationModule = createOrganizationModule({
    ...options.organizations,
    authenticate: authModule.authenticate,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
    logger: options.logger,
  });

  const memberModule = createMemberModule({
    ...options.members,
    authenticate: authModule.authenticate,
    organizationRepository,
    organizationMembershipRepository,
    userRepository,
    authorizationService,
    logger: options.logger,
  });

  app.use('/health', healthRouter);
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authModule.router);
  app.use('/api/v1/organizations', organizationModule.router);
  app.use('/api/v1/organizations/:organizationId/members', memberModule.router);
}
