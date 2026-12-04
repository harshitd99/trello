import {
  loginBodySchema,
  registerBodySchema,
  type LoginInput,
  type RegisterInput,
} from '@trello/validation';
import type { FieldErrors, LoginField, SignupField, SignupFormValues } from '../types';

export type ValidationResult<TData, TField extends string> =
  | { valid: true; data: TData; errors: FieldErrors<TField> }
  | { valid: false; errors: FieldErrors<TField> };

export function validateLoginForm(values: LoginInput): ValidationResult<LoginInput, LoginField> {
  const parsed = loginBodySchema.safeParse(values);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: {} };
  }

  const errors: FieldErrors<LoginField> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0];
    if ((field === 'email' || field === 'password') && !errors[field]) {
      errors[field] = issue.message;
    }
  }

  return { valid: false, errors };
}

export function validateSignupForm(
  values: SignupFormValues,
): ValidationResult<RegisterInput, SignupField> {
  const errors: FieldErrors<SignupField> = {};

  const parsed = registerBodySchema.safeParse({
    name: values.name,
    username: values.username,
    email: values.email,
    password: values.password,
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (
        (field === 'name' || field === 'username' || field === 'email' || field === 'password') &&
        !errors[field]
      ) {
        errors[field] = issue.message;
      }
    }
  }

  if (values.confirmPassword.length === 0) {
    errors.confirmPassword = 'Please confirm your password';
  } else if (values.password !== values.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match';
  }

  if (!parsed.success || Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, data: parsed.data, errors: {} };
}

interface LocationLike {
  pathname?: unknown;
  search?: unknown;
  hash?: unknown;
}

const AUTH_ROUTE_PATHS = new Set(['/login', '/signup']);

/**
 * Extracts a safe relative redirect target from router location state.
 * Prevents open-redirect vulnerabilities by rejecting external URLs and protocol-relative paths.
 */
export function getSafeRedirectPath(locationState: unknown, fallback = '/dashboard'): string {
  if (typeof locationState !== 'object' || locationState === null || !('from' in locationState)) {
    return fallback;
  }

  const from = (locationState as { from?: unknown }).from;
  if (typeof from === 'string') {
    if (from.startsWith('/') && !from.startsWith('//') && !AUTH_ROUTE_PATHS.has(from)) {
      return from;
    }
    return fallback;
  }

  if (typeof from === 'object' && from !== null) {
    const candidate = from as LocationLike;
    if (
      typeof candidate.pathname === 'string' &&
      candidate.pathname.startsWith('/') &&
      !candidate.pathname.startsWith('//') &&
      !AUTH_ROUTE_PATHS.has(candidate.pathname)
    ) {
      const search = typeof candidate.search === 'string' ? candidate.search : '';
      const hash = typeof candidate.hash === 'string' ? candidate.hash : '';
      return `${candidate.pathname}${search}${hash}`;
    }
  }

  return fallback;
}
