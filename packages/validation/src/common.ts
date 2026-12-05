import { z } from 'zod';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const USERNAME_REGEX = /^[a-z0-9][a-z0-9_.-]{1,28}[a-z0-9]$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export function trimmedString(field: string, min: number, max: number) {
  return z
    .string()
    .trim()
    .min(min, `${field} must be at least ${min} character(s)`)
    .max(max, `${field} must be at most ${max} characters`);
}

export function atLeastOneField<T extends Record<string, unknown>>(value: T): boolean {
  return Object.values(value).some((entry) => entry !== undefined);
}

export const AT_LEAST_ONE_FIELD_MESSAGE = 'At least one field must be provided for update';

export const idSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, 'ID must be a 24-character hexadecimal string');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email must be at most 254 characters')
  .pipe(z.email('Invalid email address'));

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine((value) => value.trim().length > 0, {
    message: 'Password must not contain only whitespace',
  });

export const personNameSchema = trimmedString('Name', 1, 100);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(30, 'Username must be at most 30 characters')
  .regex(
    USERNAME_REGEX,
    'Username must contain only lowercase letters, numbers, dots, underscores, or hyphens and start/end with a letter or number',
  );

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Slug must be at least 2 characters')
  .max(64, 'Slug must be at most 64 characters')
  .regex(SLUG_REGEX, 'Slug must contain only lowercase letters, numbers, and hyphens');

export const hexColorSchema = z
  .string()
  .trim()
  .regex(HEX_COLOR_REGEX, 'Color must be a valid 6-digit hex code (e.g. #3B82F6)');

export const isoDateTimeSchema = z.iso.datetime({ message: 'Must be a valid ISO-8601 datetime' });

export const sortOrderSchema = z.enum(['asc', 'desc']);

export const booleanQuerySchema = z.preprocess((value) => {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true') {
      return true;
    }
    if (normalized === 'false') {
      return false;
    }
  }
  return value;
}, z.boolean());

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortOrder: sortOrderSchema.optional(),
});

/** @deprecated Prefer `paginationQuerySchema` for new code. */
export const paginationSchema = paginationQuerySchema;

export type PaginationInput = z.infer<typeof paginationQuerySchema>;
