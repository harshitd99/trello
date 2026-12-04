import {
  addBoardMemberBodySchema,
  createBoardBodySchema,
  updateBoardBodySchema,
  updateBoardMemberRoleBodySchema,
  type AddBoardMemberInput,
  type CreateBoardInput,
  type UpdateBoardInput,
  type UpdateBoardMemberRoleInput,
} from '@trello/validation';
import type {
  AddBoardMemberField,
  AddBoardMemberFormValues,
  BoardFieldErrors,
  BoardMemberDto,
  BoardRole,
  CreateBoardField,
  CreateBoardFormValues,
  OrganizationRole,
  UpdateBoardField,
  UpdateBoardFormValues,
} from '../types';

export type BoardValidationResult<TData, TField extends string> =
  | { valid: true; data: TData; errors: BoardFieldErrors<TField> }
  | { valid: false; errors: BoardFieldErrors<TField> };

/**
 * Presentation-only permission helpers; backend policies remain the authoritative security boundary.
 */
export function canCreateBoardInOrg(organizationRole: OrganizationRole | undefined): boolean {
  return (
    organizationRole === 'owner' || organizationRole === 'admin' || organizationRole === 'member'
  );
}

export function canUpdateBoard(params: {
  organizationRole?: OrganizationRole;
  boardRole?: BoardRole;
}): boolean {
  return params.organizationRole !== 'viewer' && params.boardRole === 'admin';
}

export function canDeleteBoard(params: {
  organizationRole?: OrganizationRole;
  boardRole?: BoardRole;
}): boolean {
  return params.organizationRole !== 'viewer' && params.boardRole === 'admin';
}

export function canManageBoardMembers(params: {
  organizationRole?: OrganizationRole;
  boardRole?: BoardRole;
}): boolean {
  return params.organizationRole !== 'viewer' && params.boardRole === 'admin';
}

export function getAssignableBoardRolesForTargetOrgRole(
  targetOrgRole: OrganizationRole | undefined,
): BoardRole[] {
  if (targetOrgRole === 'viewer') {
    return ['viewer'];
  }
  return ['admin', 'member', 'viewer'];
}

export function canManageBoardMemberRow(params: {
  actorOrgRole?: OrganizationRole;
  actorBoardRole?: BoardRole;
  actorUserId: string;
  targetMember: BoardMemberDto;
}): boolean {
  if (
    !canManageBoardMembers({
      organizationRole: params.actorOrgRole,
      boardRole: params.actorBoardRole,
    })
  ) {
    return false;
  }
  return params.targetMember.userId !== params.actorUserId;
}

export function validateCreateBoardForm(
  organizationId: string,
  values: CreateBoardFormValues,
): BoardValidationResult<CreateBoardInput, CreateBoardField> {
  const payload = {
    organizationId,
    name: values.name,
    ...(values.description.trim().length > 0 ? { description: values.description } : {}),
  };

  const parsed = createBoardBodySchema.safeParse(payload);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: BoardFieldErrors<CreateBoardField> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === 'name' || field === 'description') && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  if (Object.keys(errors).length === 0) {
    errors.name = parsed.error.issues[0]?.message ?? 'Please enter valid board details.';
  }

  return { valid: false, errors };
}

export function validateUpdateBoardForm(
  values: UpdateBoardFormValues,
): BoardValidationResult<UpdateBoardInput, UpdateBoardField> {
  const payload = {
    ...(values.name.trim().length > 0 ? { name: values.name } : {}),
    ...(values.description.trim().length > 0 ? { description: values.description } : {}),
  };

  const parsed = updateBoardBodySchema.safeParse(payload);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: BoardFieldErrors<UpdateBoardField> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === 'name' || field === 'description') && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  if (Object.keys(errors).length === 0) {
    errors.name = parsed.error.issues[0]?.message ?? 'Please enter updated board details.';
  }

  return { valid: false, errors };
}

export function validateAddBoardMemberForm(
  values: AddBoardMemberFormValues,
): BoardValidationResult<AddBoardMemberInput, AddBoardMemberField> {
  const parsed = addBoardMemberBodySchema.safeParse({
    userId: values.userId,
    role: values.role,
  });

  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: BoardFieldErrors<AddBoardMemberField> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === 'userId' || field === 'role') && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  if (Object.keys(errors).length === 0) {
    errors.userId = parsed.error.issues[0]?.message ?? 'Please select a valid member and role.';
  }

  return { valid: false, errors };
}

export function validateUpdateBoardMemberRole(
  role: BoardRole,
): BoardValidationResult<UpdateBoardMemberRoleInput, 'role'> {
  const parsed = updateBoardMemberRoleBodySchema.safeParse({ role });
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  return {
    valid: false,
    errors: {
      role: parsed.error.issues[0]?.message ?? 'Please select a valid board role.',
    },
  };
}
