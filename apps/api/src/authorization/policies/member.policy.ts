import type { Organization, OrganizationMembership, OrganizationRole } from '@trello/types';
import { hasOrganizationRolePermission, PERMISSIONS, type Permission } from '../permissions.js';
import { canManageOrganizationRole, isValidOrganizationRole } from '../roles.js';
import type { AuthorizationActor, AuthorizationDecision } from '../types.js';
import {
  allowDecision,
  denyDecision,
  validateActor,
  validateOrganizationBoundary,
} from './shared.js';

export type MemberPolicyPermission =
  | typeof PERMISSIONS.MEMBER_READ
  | typeof PERMISSIONS.MEMBER_ADD
  | typeof PERMISSIONS.MEMBER_UPDATE_ROLE
  | typeof PERMISSIONS.MEMBER_REMOVE;

export interface OrganizationMemberPolicyInput {
  actor: AuthorizationActor | null | undefined;
  organization: Organization | null | undefined;
  actorMembership: OrganizationMembership | null | undefined;
  permission: Permission;
  targetMembership?: OrganizationMembership | null;
  targetUserId?: string;
  requestedRole?: OrganizationRole;
}

const ALLOWED_MEMBER_POLICY_PERMISSIONS = new Set<Permission>([
  PERMISSIONS.MEMBER_READ,
  PERMISSIONS.MEMBER_ADD,
  PERMISSIONS.MEMBER_UPDATE_ROLE,
  PERMISSIONS.MEMBER_REMOVE,
]);

/**
 * Evaluates organization membership permissions while preventing privilege escalation,
 * self-promotion, and unauthorized modifications to organization ownership.
 */
export function evaluateOrganizationMemberPolicy(
  input: OrganizationMemberPolicyInput,
): AuthorizationDecision {
  const actorError = validateActor(input.actor, input.permission);
  if (actorError) {
    return actorError;
  }

  if (!ALLOWED_MEMBER_POLICY_PERMISSIONS.has(input.permission)) {
    return denyDecision(
      input.permission,
      'INVALID_CONTEXT',
      `Permission "${input.permission}" is not valid for member policy`,
    );
  }

  if (!input.organization) {
    return denyDecision(
      input.permission,
      'RESOURCE_NOT_FOUND',
      'Target organization was not found',
    );
  }

  const boundary = validateOrganizationBoundary({
    actor: input.actor,
    organizationId: input.organization.id,
    organization: input.organization,
    organizationMembership: input.actorMembership,
    permission: input.permission,
  });

  if (!boundary.ok) {
    return boundary.decision;
  }

  const { actor, organizationMembership } = boundary.value;

  if (!hasOrganizationRolePermission(organizationMembership.role, input.permission)) {
    return denyDecision(
      input.permission,
      'INSUFFICIENT_ROLE',
      `Organization role "${organizationMembership.role}" does not grant "${input.permission}"`,
    );
  }

  if (input.permission === PERMISSIONS.MEMBER_READ) {
    if (input.targetMembership && input.targetMembership.organizationId !== input.organization.id) {
      return denyDecision(
        input.permission,
        'RESOURCE_MISMATCH',
        'Target membership does not belong to the organization',
      );
    }

    return allowDecision({
      permission: input.permission,
      actorId: actor.id,
      organizationId: input.organization.id,
      organizationRole: organizationMembership.role,
    });
  }

  if (input.permission === PERMISSIONS.MEMBER_ADD) {
    if (!isValidOrganizationRole(input.requestedRole)) {
      return denyDecision(
        input.permission,
        'INVALID_CONTEXT',
        'A valid target organization role is required',
      );
    }

    if (input.targetUserId && input.targetUserId === actor.id) {
      return denyDecision(
        input.permission,
        'SELF_MODIFICATION_DENIED',
        'Users cannot add or modify their own organization membership',
      );
    }

    if (input.requestedRole === 'owner') {
      return denyDecision(
        input.permission,
        'PRIVILEGE_ESCALATION',
        'Ownership cannot be assigned through member management',
      );
    }

    if (!canManageOrganizationRole(organizationMembership.role, input.requestedRole)) {
      return denyDecision(
        input.permission,
        'PRIVILEGE_ESCALATION',
        `Role "${organizationMembership.role}" cannot assign role "${input.requestedRole}"`,
      );
    }

    return allowDecision({
      permission: input.permission,
      actorId: actor.id,
      organizationId: input.organization.id,
      organizationRole: organizationMembership.role,
    });
  }

  // member:update_role and member:remove both operate on an existing target membership.
  const target = input.targetMembership;
  if (!target) {
    return denyDecision(
      input.permission,
      'RESOURCE_NOT_FOUND',
      'Target organization membership was not found',
    );
  }

  if (target.organizationId !== input.organization.id) {
    return denyDecision(
      input.permission,
      'RESOURCE_MISMATCH',
      'Target membership does not belong to the organization',
    );
  }

  if (target.userId === actor.id) {
    return denyDecision(
      input.permission,
      'SELF_MODIFICATION_DENIED',
      'Members cannot modify or remove their own organization membership role',
    );
  }

  if (target.role === 'owner' || target.userId === input.organization.ownerId) {
    return denyDecision(
      input.permission,
      'PRIVILEGE_ESCALATION',
      'Organization owner membership cannot be modified or removed',
    );
  }

  if (!isValidOrganizationRole(target.role)) {
    return denyDecision(
      input.permission,
      'INVALID_CONTEXT',
      'Target organization membership has an unrecognized role',
    );
  }

  if (!canManageOrganizationRole(organizationMembership.role, target.role)) {
    return denyDecision(
      input.permission,
      'PRIVILEGE_ESCALATION',
      `Role "${organizationMembership.role}" cannot manage member with role "${target.role}"`,
    );
  }

  if (input.permission === PERMISSIONS.MEMBER_UPDATE_ROLE) {
    if (!isValidOrganizationRole(input.requestedRole)) {
      return denyDecision(
        input.permission,
        'INVALID_CONTEXT',
        'A valid new organization role is required',
      );
    }

    if (input.requestedRole === 'owner') {
      return denyDecision(
        input.permission,
        'PRIVILEGE_ESCALATION',
        'Ownership transfer is not permitted',
      );
    }

    if (!canManageOrganizationRole(organizationMembership.role, input.requestedRole)) {
      return denyDecision(
        input.permission,
        'PRIVILEGE_ESCALATION',
        `Role "${organizationMembership.role}" cannot promote a member to "${input.requestedRole}"`,
      );
    }
  }

  return allowDecision({
    permission: input.permission,
    actorId: actor.id,
    organizationId: input.organization.id,
    organizationRole: organizationMembership.role,
  });
}
