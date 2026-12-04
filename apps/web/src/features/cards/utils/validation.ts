import {
  createCardBodySchema,
  updateCardBodySchema,
  type CreateCardInput,
  type UpdateCardInput,
} from '@trello/validation';
import type {
  BoardRole,
  CreateCardField,
  CreateCardFieldErrors,
  CreateCardFormValues,
  EditCardField,
  EditCardFieldErrors,
  EditCardFormValues,
  OrganizationRole,
} from '../types';

export type CardValidationResult<TData, TErrors> =
  { valid: true; data: TData; errors: TErrors } | { valid: false; errors: TErrors };

/**
 * Presentation-only check for card mutations (create, edit, move, assign, archive, delete).
 * Authoritative authorization is enforced by Phase 5 backend policies.
 */
export function canMutateCards(params: {
  organizationRole?: OrganizationRole;
  boardRole?: BoardRole;
}): boolean {
  if (params.organizationRole === 'viewer') {
    return false;
  }
  return params.boardRole === 'admin' || params.boardRole === 'member';
}

export function validateCreateCardForm(
  values: CreateCardFormValues,
): CardValidationResult<CreateCardInput, CreateCardFieldErrors> {
  const parsed = createCardBodySchema.safeParse({ title: values.title });
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: CreateCardFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as CreateCardField | undefined;
    if (field === 'title' && !errors.title) {
      errors.title = issue.message;
    }
  }
  if (!errors.title) {
    errors.title = parsed.error.issues[0]?.message ?? 'Please enter a valid card title.';
  }

  return { valid: false, errors };
}

export function validateEditCardForm(
  values: EditCardFormValues,
): CardValidationResult<UpdateCardInput, EditCardFieldErrors> {
  const trimmedDescription = values.description.trim();
  const dueDateIso =
    values.dueDate.trim().length > 0 ? `${values.dueDate.trim()}T00:00:00.000Z` : null;

  const payload: Record<string, unknown> = {
    title: values.title,
    description: trimmedDescription.length > 0 ? trimmedDescription : null,
    dueDate: dueDateIso,
  };

  const parsed = updateCardBodySchema.safeParse(payload);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: EditCardFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as EditCardField | undefined;
    if (field && !errors[field]) {
      errors[field] = issue.message;
    }
  }
  if (Object.keys(errors).length === 0) {
    errors.title = parsed.error.issues[0]?.message ?? 'Please check your card changes.';
  }

  return { valid: false, errors };
}
