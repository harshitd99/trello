import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  createOrganizationBodySchema,
  listOrganizationsQuerySchema,
  organizationIdParamsSchema,
  updateOrganizationBodySchema,
} from '@trello/validation';
import {
  authorizeOrganization,
  AuthorizationService,
  PERMISSIONS,
  requireAuthenticatedUser,
} from '../../authorization/index.js';
import { validateRequest } from '../../middleware/index.js';
import {
  MongooseOrganizationMembershipRepository,
  type OrganizationMembershipRepository,
} from './organization-membership.repository.js';
import { OrganizationController } from './organization.controller.js';
import {
  MongooseOrganizationRepository,
  type OrganizationRepository,
} from './organization.repository.js';
import { OrganizationService } from './organization.service.js';

export interface OrganizationModuleOptions {
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  authorizationService?: AuthorizationService;
  organizationService?: OrganizationService;
  generateSlugSuffix?: () => string;
  onOrganizationDeleted?: (organizationId: string, actorId?: string) => Promise<unknown>;
}

export interface CreateOrganizationRouterOptions extends OrganizationModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface OrganizationRouterBundle {
  router: Router;
  organizationService: OrganizationService;
  organizationRepository: OrganizationRepository;
  organizationMembershipRepository: OrganizationMembershipRepository;
  authorizationService: AuthorizationService;
}

/**
 * Wires organization persistence, Phase 5 authorization middleware, validation,
 * and versioned REST endpoints.
 */
export function createOrganizationModule(
  options: CreateOrganizationRouterOptions,
): OrganizationRouterBundle {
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
      logger: options.logger,
    });

  const organizationService =
    options.organizationService ??
    new OrganizationService({
      organizationRepository,
      authorizationService,
      logger: options.logger,
      generateSlugSuffix: options.generateSlugSuffix,
      onOrganizationDeleted: options.onOrganizationDeleted,
    });

  const controller = new OrganizationController(organizationService);
  const { authenticate } = options;

  const router = Router();

  router.get(
    '/',
    authenticate,
    requireAuthenticatedUser(),
    validateRequest({ query: listOrganizationsQuerySchema }),
    controller.list,
  );

  router.post(
    '/',
    authenticate,
    requireAuthenticatedUser(),
    validateRequest({ body: createOrganizationBodySchema }),
    controller.create,
  );

  router.get(
    '/:organizationId',
    authenticate,
    validateRequest({ params: organizationIdParamsSchema }),
    authorizeOrganization(authorizationService, PERMISSIONS.ORGANIZATION_READ),
    controller.getById,
  );

  router.patch(
    '/:organizationId',
    authenticate,
    validateRequest({ params: organizationIdParamsSchema, body: updateOrganizationBodySchema }),
    authorizeOrganization(authorizationService, PERMISSIONS.ORGANIZATION_UPDATE),
    controller.update,
  );

  router.delete(
    '/:organizationId',
    authenticate,
    validateRequest({ params: organizationIdParamsSchema }),
    authorizeOrganization(authorizationService, PERMISSIONS.ORGANIZATION_DELETE),
    controller.remove,
  );

  return {
    router,
    organizationService,
    organizationRepository,
    organizationMembershipRepository,
    authorizationService,
  };
}

export function createOrganizationRouter(options: CreateOrganizationRouterOptions): Router {
  return createOrganizationModule(options).router;
}
