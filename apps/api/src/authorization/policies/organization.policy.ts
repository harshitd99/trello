import type { Organization, OrganizationMembership } from '@trello/types';
import { hasOrganizationRolePermission, PERMISSIONS, type Permission } from '../permissions.js';
import type { AuthorizationActor, AuthorizationDecision } from '../types.js';
import {
  allowDecision,
  denyDecision,
  validateActor,
  validateOrganizationBoundary,
} from './shared.js';

export type OrganizationPolicyPermission =
  | typeof PERMISSIONS.ORGANIZATION_READ
  | typeof PERMISSIONS.ORGANIZATION_UPDATE
  | typeof PERMISSIONS.ORGANIZATION_DELETE
  | typeof PERMISSIONS.BOARD_CREATE;

export interface OrganizationPolicyInput {
  actor: AuthorizationActor | null | undefined;
  organization: Organization | null | undefined;
  organizationMembership: OrganizationMembership | null | undefined;
  permission: Permission;
}

const ALLOWED_ORGANIZATION_POLICY_PERMISSIONS = new Set<Permission>([
  PERMISSIONS.ORGANIZATION_READ,
  PERMISSIONS.ORGANIZATION_UPDATE,
  PERMISSIONS.ORGANIZATION_DELETE,
  PERMISSIONS.BOARD_CREATE,
]);

/**
 * Evaluates organization-level permissions (read, update, delete, board creation).
 */
export function evaluateOrganizationPolicy(input: OrganizationPolicyInput): AuthorizationDecision {
  const actorError = validateActor(input.actor, input.permission);
  if (actorError) {
    return actorError;
  }

  if (!ALLOWED_ORGANIZATION_POLICY_PERMISSIONS.has(input.permission)) {
    return denyDecision(
      input.permission,
      'INVALID_CONTEXT',
      `Permission "${input.permission}" is not valid for organization policy`,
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
    organizationMembership: input.organizationMembership,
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

  if (
    input.permission === PERMISSIONS.ORGANIZATION_DELETE &&
    (organizationMembership.role !== 'owner' || input.organization.ownerId !== actor.id)
  ) {
    return denyDecision(
      input.permission,
      'OWNERSHIP_REQUIRED',
      'Only the organization owner can delete the organization',
    );
  }

  return allowDecision({
    permission: input.permission,
    actorId: actor.id,
    organizationId: input.organization.id,
    organizationRole: organizationMembership.role,
  });
}
