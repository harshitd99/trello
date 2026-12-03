import { z } from 'zod';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type EnvSource = Record<string, string | undefined>;

const DEFAULT_DEV_CORS_ORIGIN = 'http://localhost:5173';
const MONGODB_URI_REGEX = /^mongodb(?:\+srv)?:\/\/.+/i;
const JWT_EXPIRES_IN_REGEX = /^(?:\d+(?:ms|s|m|h|d|w|y)|\d+)$/;
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);
const PLACEHOLDER_SECRET_REGEX = /^(?:replace-with-|changeme|secret)/i;

export class EnvValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(
      `Invalid environment configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

export function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function validateOriginUrl(
  origin: string,
): { valid: true; normalized: string; hostname: string } | { valid: false } {
  if (origin === '*') {
    return { valid: false };
  }

  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false };
    }
    if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
      return { valid: false };
    }
    return { valid: true, normalized: parsed.origin, hostname: parsed.hostname.toLowerCase() };
  } catch {
    return { valid: false };
  }
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(NODE_ENVS).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().trim().min(1).default('0.0.0.0'),
    MONGODB_URI: z
      .string()
      .trim()
      .min(1, 'MONGODB_URI is required')
      .regex(MONGODB_URI_REGEX, 'MONGODB_URI must start with mongodb:// or mongodb+srv://'),
    JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters long'),
    JWT_ACCESS_EXPIRES_IN: z
      .string()
      .trim()
      .regex(
        JWT_EXPIRES_IN_REGEX,
        'JWT_ACCESS_EXPIRES_IN must be a valid duration (e.g. 15m, 1h, 7d)',
      )
      .default('15m'),
    JWT_REFRESH_SECRET: z
      .string()
      .min(16, 'JWT_REFRESH_SECRET must be at least 16 characters long'),
    JWT_REFRESH_EXPIRES_IN: z
      .string()
      .trim()
      .regex(
        JWT_EXPIRES_IN_REGEX,
        'JWT_REFRESH_EXPIRES_IN must be a valid duration (e.g. 15m, 1h, 7d)',
      )
      .default('7d'),
    JWT_ISSUER: z.string().trim().min(1, 'JWT_ISSUER must not be empty').optional(),
    JWT_AUDIENCE: z.string().trim().min(1, 'JWT_AUDIENCE must not be empty').optional(),
    BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    CORS_ORIGIN: z.string().trim().min(1).optional(),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must be different from JWT_ACCESS_SECRET',
      });
    }

    if (data.NODE_ENV === 'production') {
      if (data.JWT_ACCESS_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET must be at least 32 characters in production',
        });
      }
      if (PLACEHOLDER_SECRET_REGEX.test(data.JWT_ACCESS_SECRET)) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_ACCESS_SECRET'],
          message: 'JWT_ACCESS_SECRET must not use a placeholder value in production',
        });
      }

      if (data.JWT_REFRESH_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be at least 32 characters in production',
        });
      }
      if (PLACEHOLDER_SECRET_REGEX.test(data.JWT_REFRESH_SECRET)) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must not use a placeholder value in production',
        });
      }

      if (data.BCRYPT_SALT_ROUNDS < 10) {
        ctx.addIssue({
          code: 'custom',
          path: ['BCRYPT_SALT_ROUNDS'],
          message: 'BCRYPT_SALT_ROUNDS must be at least 10 in production',
        });
      }

      if (!data.CORS_ORIGIN) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN must be explicitly configured in production',
        });
        return;
      }
    }

    const rawCors = data.CORS_ORIGIN ?? DEFAULT_DEV_CORS_ORIGIN;
    const origins = parseCorsOrigins(rawCors);
    if (origins.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN must contain at least one valid origin',
      });
      return;
    }

    for (const origin of origins) {
      if (origin === '*') {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN must not use wildcard "*" when credentials are enabled',
        });
        continue;
      }

      const checked = validateOriginUrl(origin);
      if (!checked.valid) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN entries must be valid http:// or https:// origins without paths',
        });
        continue;
      }

      if (data.NODE_ENV === 'production' && LOCAL_HOSTNAMES.has(checked.hostname)) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN must not point to localhost or loopback addresses in production',
        });
      }
    }
  })
  .transform((data) => {
    const rawCors = data.CORS_ORIGIN ?? DEFAULT_DEV_CORS_ORIGIN;
    const normalizedOrigins = parseCorsOrigins(rawCors).map((origin) => {
      const checked = validateOriginUrl(origin);
      return checked.valid ? checked.normalized : origin;
    });

    return {
      ...data,
      CORS_ORIGIN: normalizedOrigins.join(','),
    };
  });

export type EnvConfig = z.output<typeof envSchema>;

export function parseEnv(source: EnvSource = process.env): EnvConfig {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    // Only surface field paths and validation messages; never include raw env values.
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'env';
      return `${path}: ${issue.message}`;
    });
    throw new EnvValidationError(issues);
  }

  return result.data;
}
