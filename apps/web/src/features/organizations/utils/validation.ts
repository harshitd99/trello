import {
  createOrganizationBodySchema,
  updateOrganizationBodySchema,
  type CreateOrganizationInput,
  type UpdateOrganizationInput,
} from '@trello/validation';
import type {
  CreateOrganizationField,
  CreateOrganizationFormValues,
  FieldErrors,
  UpdateOrganizationField,
  UpdateOrganizationFormValues,
} from '../types';

export type OrganizationValidationResult<TData, TField extends string> =
  | { valid: true; data: TData; errors: FieldErrors<TField> }
  | { valid: false; errors: FieldErrors<TField> };

export function validateCreateOrganizationForm(
  values: CreateOrganizationFormValues,
): OrganizationValidationResult<CreateOrganizationInput, CreateOrganizationField> {
  const payload = {
    name: values.name,
    ...(values.slug.trim().length > 0 ? { slug: values.slug } : {}),
    ...(values.description.trim().length > 0 ? { description: values.description } : {}),
  };

  const parsed = createOrganizationBodySchema.safeParse(payload);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: FieldErrors<CreateOrganizationField> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === 'name' || field === 'slug' || field === 'description') && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  return { valid: false, errors };
}

export function validateUpdateOrganizationForm(
  values: UpdateOrganizationFormValues,
): OrganizationValidationResult<UpdateOrganizationInput, UpdateOrganizationField> {
  const payload = {
    ...(values.name.trim().length > 0 ? { name: values.name } : {}),
    ...(values.slug.trim().length > 0 ? { slug: values.slug } : {}),
    ...(values.description.trim().length > 0 ? { description: values.description } : {}),
  };

  const parsed = updateOrganizationBodySchema.safeParse(payload);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: FieldErrors<UpdateOrganizationField> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === 'name' || field === 'slug' || field === 'description') && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  if (Object.keys(errors).length === 0) {
    errors.name = parsed.error.issues[0]?.message ?? 'Please enter updated organization details.';
  }

  return { valid: false, errors };
}
