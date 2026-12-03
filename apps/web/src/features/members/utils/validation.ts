import {
  addOrganizationMemberBodySchema,
  updateOrganizationMemberRoleBodySchema,
  type AddOrganizationMemberInput,
  type UpdateOrganizationMemberRoleInput,
} from '@trello/validation';
import type {
  AddMemberField,
  AddMemberFormValues,
  AssignableOrganizationRole,
  MemberFieldErrors,
  OrganizationMemberDto,
  OrganizationRole,
} from '../types';

export type MemberValidationResult<TData, TField extends string> =
  | { valid: true; data: TData; errors: MemberFieldErrors<TField> }
  | { valid: false; errors: MemberFieldErrors<TField> };

const ROLE_RANK: Readonly<Record<OrganizationRole, number>> = {
  viewer: 1,
  member: 2,
  admin: 3,
  owner: 4,
};

/**
 * Presentation-only helper returning roles the current actor may assign in UI forms.
 * Authoritative role validation and privilege escalation checks are enforced on the backend.
 */
export function getAssignableMemberRoles(
  actorRole: OrganizationRole,
): AssignableOrganizationRole[] {
  if (actorRole === 'owner') {
    return ['admin', 'member', 'viewer'];
  }
  if (actorRole === 'admin') {
    return ['member', 'viewer'];
  }
  return [];
}

/**
 * Presentation-only check for whether the UI should render management controls for a target member.
 * Mirrors backend Phase 5 MemberPolicy constraints.
 */
export function canManageOrganizationMember(params: {
  actorRole: OrganizationRole;
  actorUserId: string;
  organizationOwnerId: string;
  targetMember: OrganizationMemberDto;
}): boolean {
  const { actorRole, actorUserId, organizationOwnerId, targetMember } = params;

  if (actorRole !== 'owner' && actorRole !== 'admin') {
    return false;
  }

  if (targetMember.userId === actorUserId) {
    return false;
  }

  if (targetMember.role === 'owner' || targetMember.userId === organizationOwnerId) {
    return false;
  }

  return ROLE_RANK[actorRole] > ROLE_RANK[targetMember.role];
}

export function validateAddMemberForm(
  values: AddMemberFormValues,
): MemberValidationResult<AddOrganizationMemberInput, AddMemberField> {
  const payload =
    values.mode === 'email'
      ? { email: values.email, role: values.role }
      : { userId: values.userId, role: values.role };

  const parsed = addOrganizationMemberBodySchema.safeParse(payload);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: MemberFieldErrors<AddMemberField> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === 'email' || field === 'userId' || field === 'role') && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  if (Object.keys(errors).length === 0) {
    const fallbackField: AddMemberField = values.mode === 'email' ? 'email' : 'userId';
    errors[fallbackField] =
      parsed.error.issues[0]?.message ?? 'Please enter a valid user and role.';
  }

  return { valid: false, errors };
}

export function validateUpdateMemberRole(
  role: OrganizationRole,
): MemberValidationResult<UpdateOrganizationMemberRoleInput, 'role'> {
  const parsed = updateOrganizationMemberRoleBodySchema.safeParse({ role });
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  return {
    valid: false,
    errors: {
      role: parsed.error.issues[0]?.message ?? 'Please choose a valid member role.',
    },
  };
}
