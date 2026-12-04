import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import {
  addOrganizationMemberBodySchema,
  listOrganizationMembersQuerySchema,
  organizationIdParamsSchema,
  organizationMemberParamsSchema,
  updateOrganizationMemberRoleBodySchema,
} from '@trello/validation';
import {
  authorizeOrganizationMember,
  AuthorizationService,
  PERMISSIONS,
} from '../../authorization/index.js';
import { validateRequest } from '../../middleware/index.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import {
  MongooseOrganizationMembershipRepository,
  MongooseOrganizationRepository,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
} from '../organizations/index.js';
import { MongooseUserRepository, type UserRepository } from '../users/index.js';
import { MemberController } from './member.controller.js';
import { MemberService } from './member.service.js';

export interface MemberModuleOptions {
  organizationRepository?: OrganizationRepository;
  organizationMembershipRepository?: OrganizationMembershipRepository;
  userRepository?: UserRepository;
  authorizationService?: AuthorizationService;
  memberService?: MemberService;
  onMemberRemoved?: (organizationId: string, userId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface CreateMemberRouterOptions extends MemberModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface MemberRouterBundle {
  router: Router;
  memberService: MemberService;
  organizationRepository: OrganizationRepository;
  organizationMembershipRepository: OrganizationMembershipRepository;
  userRepository: UserRepository;
  authorizationService: AuthorizationService;
}

/**
 * Wires organization membership management, Phase 5 authorization middleware,
 * request validation, and versioned REST endpoints under `/organizations/:organizationId/members`.
 */
export function createMemberModule(options: CreateMemberRouterOptions): MemberRouterBundle {
  const organizationRepository =
    options.organizationRepository ??
    new MongooseOrganizationRepository({ logger: options.logger });

  const organizationMembershipRepository =
    options.organizationMembershipRepository ?? new MongooseOrganizationMembershipRepository();

  const userRepository = options.userRepository ?? new MongooseUserRepository();

  const authorizationService =
    options.authorizationService ??
    new AuthorizationService({
      organizationRepository,
      organizationMembershipRepository,
      logger: options.logger,
    });

  const memberService =
    options.memberService ??
    new MemberService({
      organizationRepository,
      organizationMembershipRepository,
      userRepository,
      authorizationService,
      logger: options.logger,
      onMemberRemoved: options.onMemberRemoved,
      onDomainEvent: options.onDomainEvent,
    });

  const controller = new MemberController(memberService);
  const { authenticate } = options;

  const router = Router({ mergeParams: true });

  router.get(
    '/',
    authenticate,
    validateRequest({
      params: organizationIdParamsSchema,
      query: listOrganizationMembersQuerySchema,
    }),
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_READ),
    controller.list,
  );

  router.post(
    '/',
    authenticate,
    validateRequest({
      params: organizationIdParamsSchema,
      body: addOrganizationMemberBodySchema,
    }),
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_ADD),
    controller.add,
  );

  router.get(
    '/:memberId',
    authenticate,
    validateRequest({ params: organizationMemberParamsSchema }),
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_READ),
    controller.getById,
  );

  router.patch(
    '/:memberId',
    authenticate,
    validateRequest({
      params: organizationMemberParamsSchema,
      body: updateOrganizationMemberRoleBodySchema,
    }),
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_UPDATE_ROLE),
    controller.updateRole,
  );

  router.delete(
    '/:memberId',
    authenticate,
    validateRequest({ params: organizationMemberParamsSchema }),
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_REMOVE),
    controller.remove,
  );

  return {
    router,
    memberService,
    organizationRepository,
    organizationMembershipRepository,
    userRepository,
    authorizationService,
  };
}

export function createMemberRouter(options: CreateMemberRouterOptions): Router {
  return createMemberModule(options).router;
}
