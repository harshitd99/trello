import type { Logger } from 'pino';
import {
  ORGANIZATION_ROLES,
  type OrganizationMemberDto,
  type PaginatedResult,
} from '@trello/types';
import type {
  AddOrganizationMemberInput,
  ListOrganizationMembersQuery,
  UpdateOrganizationMemberRoleInput,
} from '@trello/validation';
import {
  assertAuthorizedContext,
  canManageOrganizationRole,
  PERMISSIONS,
  type AuthorizationActor,
  type AuthorizationService,
  type AuthorizedContext,
  type OrganizationMemberPolicyInput,
  type Permission,
} from '../../authorization/index.js';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type {
  AssignableOrganizationRole,
  OrganizationMembershipRepository,
} from '../organizations/organization-membership.repository.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import type { OrganizationRepository } from '../organizations/organization.repository.js';
import type { UserRepository } from '../users/user.repository.js';

export interface MemberServiceDependencies {
  organizationRepository: OrganizationRepository;
  organizationMembershipRepository: OrganizationMembershipRepository;
  userRepository: UserRepository;
  authorizationService: AuthorizationService;
  logger?: Logger;
  onMemberRemoved?: (organizationId: string, userId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface RemoveOrganizationMemberResult {
  deleted: true;
  id: string;
  organizationId: string;
  userId: string;
}

/**
 * Encapsulates organization membership management while enforcing Phase 5
 * role-hierarchy, ownership-protection, self-modification, and cross-organization policies.
 */
export class MemberService {
  private readonly organizationRepository: OrganizationRepository;
  private readonly organizationMembershipRepository: OrganizationMembershipRepository;
  private readonly userRepository: UserRepository;
  private readonly authorizationService: AuthorizationService;
  private readonly logger: Logger;
  private readonly onMemberRemoved?: (organizationId: string, userId: string) => Promise<unknown>;
  private readonly onDomainEvent?: DomainEventHandler;

  constructor(deps: MemberServiceDependencies) {
    this.organizationRepository = deps.organizationRepository;
    this.organizationMembershipRepository = deps.organizationMembershipRepository;
    this.userRepository = deps.userRepository;
    this.authorizationService = deps.authorizationService;
    this.logger = deps.logger ?? createSilentLogger();
    this.onMemberRemoved = deps.onMemberRemoved;
    this.onDomainEvent = deps.onDomainEvent;
  }

  async listMembers(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    query: ListOrganizationMembersQuery,
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<OrganizationMemberDto>> {
    await this.resolveMemberContext(actor, organizationId, PERMISSIONS.MEMBER_READ, authContext);
    return this.organizationMembershipRepository.listByOrganization(organizationId, query);
  }

  async getMember(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    memberId: string,
    authContext?: AuthorizedContext,
  ): Promise<OrganizationMemberDto> {
    const context = await this.resolveMemberContext(
      actor,
      organizationId,
      PERMISSIONS.MEMBER_READ,
      authContext,
      { targetMemberId: memberId },
    );

    const member = await this.organizationMembershipRepository.findDtoById(memberId);
    if (!member) {
      throw AppError.notFound('Organization member not found');
    }

    if (member.organizationId !== organizationId) {
      this.evaluateMemberPolicyOrThrow({
        actor,
        organization: context.organization,
        actorMembership: context.organizationMembership,
        permission: PERMISSIONS.MEMBER_READ,
        targetMembership: member,
      });
    }

    return member;
  }

  async addMember(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    input: AddOrganizationMemberInput,
    authContext?: AuthorizedContext,
  ): Promise<OrganizationMemberDto> {
    const requestedUserId = 'userId' in input ? input.userId : undefined;
    const context = await this.resolveMemberContext(
      actor,
      organizationId,
      PERMISSIONS.MEMBER_ADD,
      authContext,
      {
        targetUserId: requestedUserId,
        requestedRole: input.role,
      },
    );

    const targetUser =
      'userId' in input
        ? await this.userRepository.findById(input.userId)
        : await this.userRepository.findByEmail(input.email);

    if (!targetUser) {
      throw AppError.notFound('User not found');
    }

    if (targetUser.status !== 'active') {
      throw AppError.badRequest('Cannot add a disabled user to an organization');
    }

    // Re-evaluate policy after resolving the target user (critical for email-based invites
    // and direct service callers supplying a pre-minted AuthorizedContext).
    this.evaluateMemberPolicyOrThrow({
      actor,
      organization: context.organization,
      actorMembership: context.organizationMembership,
      permission: PERMISSIONS.MEMBER_ADD,
      targetUserId: targetUser.id,
      requestedRole: input.role,
    });

    const liveOrganization = await this.organizationRepository.findById(organizationId);
    if (!liveOrganization) {
      throw AppError.notFound('Organization not found');
    }

    const created = await this.organizationMembershipRepository.addMember({
      organizationId,
      userId: targetUser.id,
      role: input.role as AssignableOrganizationRole,
    });

    this.logger.info(
      {
        organizationId,
        memberId: created.id,
        targetUserId: targetUser.id,
        role: created.role,
        actorId: context.actor.id,
      },
      'Organization member added',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'member.added',
        actorId: context.actor.id,
        organizationId,
        entityType: 'member',
        entityId: created.id,
        summary: `Added ${targetUser.name} to organization ${liveOrganization.name}`,
        metadata: { targetUserId: targetUser.id, role: created.role },
        notifications: [
          {
            recipientIds: [targetUser.id],
            type: 'organization_member_added',
            title: 'Added to organization',
            message: `You were added to ${liveOrganization.name} as ${created.role}`,
          },
        ],
      });
    }

    return created;
  }

  async updateMemberRole(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    memberId: string,
    input: UpdateOrganizationMemberRoleInput,
    authContext?: AuthorizedContext,
  ): Promise<OrganizationMemberDto> {
    const context = await this.resolveMemberContext(
      actor,
      organizationId,
      PERMISSIONS.MEMBER_UPDATE_ROLE,
      authContext,
      {
        targetMemberId: memberId,
        requestedRole: input.role,
      },
    );

    const organization =
      context.organization ?? (await this.organizationRepository.findById(organizationId));
    if (!organization) {
      throw AppError.forbidden('Forbidden');
    }

    const targetMembership = await this.organizationMembershipRepository.findById(memberId);
    if (!targetMembership) {
      throw AppError.notFound('Organization member not found');
    }

    this.evaluateMemberPolicyOrThrow({
      actor,
      organization,
      actorMembership: context.organizationMembership,
      permission: PERMISSIONS.MEMBER_UPDATE_ROLE,
      targetMembership,
      requestedRole: input.role,
    });

    const allowedCurrentRoles = ORGANIZATION_ROLES.filter((role) =>
      canManageOrganizationRole(context.organizationRole, role),
    );
    const excludedUserIds = [context.actor.id, organization.ownerId];

    const updated = await this.organizationMembershipRepository.updateMemberRole({
      organizationId,
      memberId,
      role: input.role as AssignableOrganizationRole,
      allowedCurrentRoles,
      excludedUserIds,
    });

    if (!updated) {
      const latest = await this.organizationMembershipRepository.findById(memberId);
      if (!latest || latest.organizationId !== organizationId) {
        throw AppError.notFound('Organization member not found');
      }

      this.evaluateMemberPolicyOrThrow({
        actor,
        organization,
        actorMembership: context.organizationMembership,
        permission: PERMISSIONS.MEMBER_UPDATE_ROLE,
        targetMembership: latest,
        requestedRole: input.role,
      });

      throw AppError.forbidden('Forbidden');
    }

    this.logger.info(
      {
        organizationId,
        memberId: updated.id,
        targetUserId: updated.userId,
        role: updated.role,
        actorId: context.actor.id,
      },
      'Organization member role updated',
    );

    return updated;
  }

  async removeMember(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    memberId: string,
    authContext?: AuthorizedContext,
  ): Promise<RemoveOrganizationMemberResult> {
    const context = await this.resolveMemberContext(
      actor,
      organizationId,
      PERMISSIONS.MEMBER_REMOVE,
      authContext,
      { targetMemberId: memberId },
    );

    const organization =
      context.organization ?? (await this.organizationRepository.findById(organizationId));
    if (!organization) {
      throw AppError.forbidden('Forbidden');
    }

    const targetMembership = await this.organizationMembershipRepository.findById(memberId);
    if (!targetMembership) {
      throw AppError.notFound('Organization member not found');
    }

    this.evaluateMemberPolicyOrThrow({
      actor,
      organization,
      actorMembership: context.organizationMembership,
      permission: PERMISSIONS.MEMBER_REMOVE,
      targetMembership,
    });

    const allowedCurrentRoles = ORGANIZATION_ROLES.filter((role) =>
      canManageOrganizationRole(context.organizationRole, role),
    );
    const excludedUserIds = [context.actor.id, organization.ownerId];

    const removed = await this.organizationMembershipRepository.removeMember({
      organizationId,
      memberId,
      allowedCurrentRoles,
      excludedUserIds,
    });

    if (!removed) {
      const latest = await this.organizationMembershipRepository.findById(memberId);
      if (!latest || latest.organizationId !== organizationId) {
        throw AppError.notFound('Organization member not found');
      }

      this.evaluateMemberPolicyOrThrow({
        actor,
        organization,
        actorMembership: context.organizationMembership,
        permission: PERMISSIONS.MEMBER_REMOVE,
        targetMembership: latest,
      });

      throw AppError.forbidden('Forbidden');
    }

    if (this.onMemberRemoved) {
      await this.onMemberRemoved(removed.organizationId, removed.userId);
    }

    this.logger.info(
      {
        organizationId,
        memberId: removed.id,
        targetUserId: removed.userId,
        actorId: context.actor.id,
      },
      'Organization member removed',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'member.removed',
        actorId: context.actor.id,
        organizationId: removed.organizationId,
        entityType: 'member',
        entityId: removed.id,
        summary: 'Removed organization member',
        metadata: { targetUserId: removed.userId },
        realtime: {
          event: 'organization:member_removed',
          userId: removed.userId,
        },
      });
    }

    return {
      deleted: true,
      id: removed.id,
      organizationId: removed.organizationId,
      userId: removed.userId,
    };
  }

  private async resolveMemberContext(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    permission: Permission,
    authContext?: AuthorizedContext,
    extra: {
      targetMemberId?: string;
      targetUserId?: string;
      requestedRole?: OrganizationMemberPolicyInput['requestedRole'];
    } = {},
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission,
        organizationId,
      });
    }

    return this.authorizationService.authorizeOrganizationMember(actor, {
      organizationId,
      permission,
      targetMemberId: extra.targetMemberId,
      targetUserId: extra.targetUserId,
      requestedRole: extra.requestedRole,
    });
  }

  private evaluateMemberPolicyOrThrow(input: OrganizationMemberPolicyInput): void {
    const decision = this.authorizationService.evaluateOrganizationMember(input);
    if (decision.allowed) {
      return;
    }

    this.logger.warn(
      {
        actorId: input.actor?.id,
        organizationId: input.organization?.id,
        permission: input.permission,
        code: decision.code,
        targetMemberId: input.targetMembership?.id,
        targetUserId: input.targetUserId,
      },
      `Authorization denied: ${decision.reason}`,
    );

    if (decision.httpStatus === 401) {
      throw AppError.unauthorized('Authentication required');
    }

    throw AppError.forbidden('Forbidden');
  }
}
