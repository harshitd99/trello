import {
  createListBodySchema,
  updateListBodySchema,
  type CreateListInput,
  type UpdateListInput,
} from '@trello/validation';
import type {
  BoardRole,
  ListField,
  ListFieldErrors,
  ListFormValues,
  OrganizationRole,
} from '../types';

export type ListValidationResult<TData> =
  { valid: true; data: TData; errors: ListFieldErrors } | { valid: false; errors: ListFieldErrors };

/**
 * Presentation-only check for list mutations (create, rename, archive, reorder, delete).
 * Authoritative authorization is enforced by Phase 5 backend policies.
 */
export function canMutateLists(params: {
  organizationRole?: OrganizationRole;
  boardRole?: BoardRole;
}): boolean {
  if (params.organizationRole === 'viewer') {
    return false;
  }
  return params.boardRole === 'admin' || params.boardRole === 'member';
}

export function validateCreateListForm(
  values: ListFormValues,
): ListValidationResult<CreateListInput> {
  const parsed = createListBodySchema.safeParse({ name: values.name });
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: ListFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as ListField | undefined;
    if (field === 'name' && !errors.name) {
      errors.name = issue.message;
    }
  }
  if (!errors.name) {
    errors.name = parsed.error.issues[0]?.message ?? 'Please enter a valid list name.';
  }

  return { valid: false, errors };
}

export function validateUpdateListNameForm(
  values: ListFormValues,
): ListValidationResult<UpdateListInput> {
  const parsed = updateListBodySchema.safeParse({ name: values.name });
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: ListFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as ListField | undefined;
    if (field === 'name' && !errors.name) {
      errors.name = issue.message;
    }
  }
  if (!errors.name) {
    errors.name = parsed.error.issues[0]?.message ?? 'Please enter a valid list name.';
  }

  return { valid: false, errors };
}
