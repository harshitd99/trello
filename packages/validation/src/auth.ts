import { z } from 'zod';
import { emailSchema, passwordSchema, personNameSchema, usernameSchema } from './common.js';

export const registerBodySchema = z.object({
  username: usernameSchema,
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const loginBodySchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, 'Password is required')
    .max(128, 'Password must be at most 128 characters'),
});

export const refreshTokenSchema = z
  .string()
  .trim()
  .min(1, 'Refresh token is required')
  .max(4096, 'Refresh token is invalid');

export const refreshBodySchema = z.preprocess(
  (value) => (value === undefined ? {} : value),
  z
    .object({
      refreshToken: refreshTokenSchema.optional(),
    })
    .strict(),
);

export const logoutBodySchema = z.preprocess(
  (value) => (value === undefined ? {} : value),
  z
    .object({
      refreshToken: refreshTokenSchema.optional(),
    })
    .strict(),
);

export type RegisterInput = z.infer<typeof registerBodySchema>;
export type LoginInput = z.infer<typeof loginBodySchema>;
export type RefreshInput = z.infer<typeof refreshBodySchema>;
export type LogoutInput = z.infer<typeof logoutBodySchema>;
