import { isIP } from 'node:net';
import { z } from 'zod';
import { validateWebhookUrl } from './webhook-url.js';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type EnvSource = Record<string, string | undefined>;
export type TrustProxySetting = boolean | number | string;

export interface BuildMongoUriOptions {
  username: string;
  password: string;
  host: string;
  port?: number | string;
  database?: string;
  authSource?: string;
}

const DEFAULT_DEV_CORS_ORIGIN = 'http://localhost:5173';
const MONGODB_URI_REGEX = /^mongodb(?:\+srv)?:\/\/.+/i;
const JWT_EXPIRES_IN_REGEX = /^(?:\d+(?:ms|s|m|h|d|w|y)|\d+)$/;
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);
const PLACEHOLDER_SECRET_REGEX = /^(?:replace-with-|changeme|secret)/i;
const TRUSTED_PROXY_PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);
const MAX_TRUST_PROXY_HOPS = 10;
const MIN_PROD_MONGO_PASSWORD_LENGTH = 12;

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

/**
 * Constructs a MongoDB connection URI with percent-encoded credentials so
 * special characters in usernames or passwords never corrupt URI parsing.
 */
export function buildMongoUri(options: BuildMongoUriOptions): string {
  const encodedUser = encodeURIComponent(options.username);
  const encodedPassword = encodeURIComponent(options.password);
  const port = options.port ?? 27017;
  const database = options.database ?? 'trello';
  const authSource = options.authSource ?? 'admin';

  return `mongodb://${encodedUser}:${encodedPassword}@${options.host}:${port}/${encodeURIComponent(database)}?authSource=${encodeURIComponent(authSource)}`;
}

function hasPlaceholderMongoCredentials(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    const username = decodeURIComponent(parsed.username);
    const password = decodeURIComponent(parsed.password);
    return (
      (username.length > 0 && PLACEHOLDER_SECRET_REGEX.test(username)) ||
      (password.length > 0 && PLACEHOLDER_SECRET_REGEX.test(password))
    );
  } catch {
    return false;
  }
}

function isValidCidr(value: string): boolean {
  const slashIndex = value.indexOf('/');
  if (slashIndex <= 0 || slashIndex !== value.lastIndexOf('/')) {
    return false;
  }

  const address = value.slice(0, slashIndex);
  const prefixRaw = value.slice(slashIndex + 1);
  if (!/^\d+$/.test(prefixRaw)) {
    return false;
  }

  const ipVersion = isIP(address);
  if (ipVersion === 0) {
    return false;
  }

  const prefix = Number(prefixRaw);
  const maxPrefix = ipVersion === 4 ? 32 : 128;
  return prefix >= 0 && prefix <= maxPrefix;
}

/**
 * Parses and validates Express `trust proxy` settings without permitting wildcard trust.
 */
export function parseTrustProxy(
  raw: string | undefined,
  nodeEnv: NodeEnv,
): { valid: true; value: TrustProxySetting } | { valid: false; message: string } {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return { valid: true, value: nodeEnv === 'production' ? 1 : false };
  }

  const normalized = trimmed.toLowerCase();
  if (normalized === 'false' || trimmed === '0') {
    return { valid: true, value: false };
  }

  if (normalized === 'true') {
    return {
      valid: false,
      message:
        'TRUST_PROXY must not be "true" (use an explicit hop count like 1 or trusted subnet/IP list)',
    };
  }

  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (hops < 1 || hops > MAX_TRUST_PROXY_HOPS) {
      return {
        valid: false,
        message: `TRUST_PROXY hop count must be between 0 and ${MAX_TRUST_PROXY_HOPS}`,
      };
    }
    return { valid: true, value: hops };
  }

  const entries = trimmed
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) {
    return { valid: false, message: 'TRUST_PROXY must not be empty' };
  }

  const validEntries = entries.every((entry) => {
    const lower = entry.toLowerCase();
    return TRUSTED_PROXY_PRESETS.has(lower) || isIP(entry) !== 0 || isValidCidr(entry);
  });

  if (!validEntries) {
    return {
      valid: false,
      message:
        'TRUST_PROXY must be false, a hop count (0-10), or a comma-separated list of IP/CIDR/presets (loopback, linklocal, uniquelocal)',
    };
  }

  return {
    valid: true,
    value: entries
      .map((entry) =>
        TRUSTED_PROXY_PRESETS.has(entry.toLowerCase()) ? entry.toLowerCase() : entry,
      )
      .join(','),
  };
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

const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim().length === 0 ? undefined : value;

export const envSchema = z
  .object({
    NODE_ENV: z.enum(NODE_ENVS).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    HOST: z.string().trim().min(1).default('0.0.0.0'),
    TRUST_PROXY: z.string().trim().optional(),
    ENABLE_HSTS: z.enum(['true', 'false']).optional(),
    MONGODB_URI: z.preprocess(emptyToUndefined, z.string().trim().optional()),
    MONGO_HOST: z.preprocess(emptyToUndefined, z.string().trim().min(1).optional()),
    MONGO_PORT: z.coerce.number().int().min(1).max(65535).default(27017),
    MONGO_DB: z.string().trim().min(1).default('trello'),
    MONGO_AUTH_SOURCE: z.string().trim().min(1).default('admin'),
    MONGO_ROOT_USERNAME: z.string().trim().optional(),
    MONGO_ROOT_PASSWORD: z.string().optional(),
    MONGO_MAX_POOL_SIZE: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(100).default(10),
    ),
    HTTP_RATE_LIMIT_WINDOW_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1000).max(3_600_000).optional(),
    ),
    HTTP_RATE_LIMIT_MAX: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(10_000).optional(),
    ),
    RATE_LIMIT_WINDOW_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1000).max(3_600_000).optional(),
    ),
    RATE_LIMIT_MAX: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(10_000).optional(),
    ),
    AUTH_RATE_LIMIT_WINDOW_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1000).max(3_600_000).default(900_000),
    ),
    AUTH_RATE_LIMIT_MAX: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(1000).default(20),
    ),
    METRICS_ENABLED: z.preprocess(emptyToUndefined, z.enum(['true', 'false']).default('true')),
    METRICS_TOKEN: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(16, 'METRICS_TOKEN must be at least 16 characters long').optional(),
    ),
    ERROR_TRACKING_WEBHOOK_URL: z.preprocess(emptyToUndefined, z.string().trim().optional()),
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
    const hasMongoUri = Boolean(data.MONGODB_URI && data.MONGODB_URI.length > 0);
    const hasMongoHost = Boolean(data.MONGO_HOST && data.MONGO_HOST.length > 0);
    const hasMongoCredentials = Boolean(
      data.MONGO_ROOT_USERNAME &&
      data.MONGO_ROOT_USERNAME.length > 0 &&
      data.MONGO_ROOT_PASSWORD &&
      data.MONGO_ROOT_PASSWORD.length > 0,
    );

    if (hasMongoUri && !MONGODB_URI_REGEX.test(data.MONGODB_URI!)) {
      ctx.addIssue({
        code: 'custom',
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://',
      });
    }

    if (hasMongoHost && !hasMongoCredentials && !hasMongoUri) {
      ctx.addIssue({
        code: 'custom',
        path: ['MONGO_ROOT_PASSWORD'],
        message:
          'MONGO_ROOT_USERNAME and MONGO_ROOT_PASSWORD are required when MONGO_HOST is set without MONGODB_URI',
      });
    }

    if (!hasMongoHost && !hasMongoUri) {
      ctx.addIssue({
        code: 'custom',
        path: ['MONGODB_URI'],
        message:
          'MONGODB_URI is required (or set MONGO_HOST with MONGO_ROOT_USERNAME and MONGO_ROOT_PASSWORD)',
      });
    }

    if (data.NODE_ENV === 'production') {
      if (hasMongoHost && hasMongoCredentials) {
        if (PLACEHOLDER_SECRET_REGEX.test(data.MONGO_ROOT_USERNAME!)) {
          ctx.addIssue({
            code: 'custom',
            path: ['MONGO_ROOT_USERNAME'],
            message: 'MONGO_ROOT_USERNAME must not use a placeholder value in production',
          });
        }
        if (PLACEHOLDER_SECRET_REGEX.test(data.MONGO_ROOT_PASSWORD!)) {
          ctx.addIssue({
            code: 'custom',
            path: ['MONGO_ROOT_PASSWORD'],
            message: 'MONGO_ROOT_PASSWORD must not use a placeholder value in production',
          });
        }
        if (data.MONGO_ROOT_PASSWORD!.length < MIN_PROD_MONGO_PASSWORD_LENGTH) {
          ctx.addIssue({
            code: 'custom',
            path: ['MONGO_ROOT_PASSWORD'],
            message: `MONGO_ROOT_PASSWORD must be at least ${MIN_PROD_MONGO_PASSWORD_LENGTH} characters in production`,
          });
        }
      } else if (hasMongoUri && hasPlaceholderMongoCredentials(data.MONGODB_URI!)) {
        ctx.addIssue({
          code: 'custom',
          path: ['MONGODB_URI'],
          message: 'MONGODB_URI must not contain placeholder credentials in production',
        });
      }
    }

    const trustProxyResult = parseTrustProxy(data.TRUST_PROXY, data.NODE_ENV);
    if (!trustProxyResult.valid) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: trustProxyResult.message,
      });
    }

    if (data.ERROR_TRACKING_WEBHOOK_URL) {
      const webhookResult = validateWebhookUrl(data.ERROR_TRACKING_WEBHOOK_URL, {
        requireHttps: data.NODE_ENV === 'production',
      });
      if (!webhookResult.valid) {
        ctx.addIssue({
          code: 'custom',
          path: ['ERROR_TRACKING_WEBHOOK_URL'],
          message: webhookResult.message,
        });
      }
    }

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

    const resolvedMongoUri =
      data.MONGO_HOST &&
      data.MONGO_ROOT_USERNAME &&
      data.MONGO_ROOT_PASSWORD &&
      data.MONGO_ROOT_PASSWORD.length > 0
        ? buildMongoUri({
            username: data.MONGO_ROOT_USERNAME,
            password: data.MONGO_ROOT_PASSWORD,
            host: data.MONGO_HOST,
            port: data.MONGO_PORT,
            database: data.MONGO_DB,
            authSource: data.MONGO_AUTH_SOURCE,
          })
        : data.MONGODB_URI!;

    const trustProxyResult = parseTrustProxy(data.TRUST_PROXY, data.NODE_ENV);
    const trustProxy = trustProxyResult.valid
      ? trustProxyResult.value
      : data.NODE_ENV === 'production'
        ? 1
        : false;

    const resolvedHttpRateLimitWindowMs =
      data.HTTP_RATE_LIMIT_WINDOW_MS ?? data.RATE_LIMIT_WINDOW_MS ?? 60_000;
    const resolvedHttpRateLimitMax = data.HTTP_RATE_LIMIT_MAX ?? data.RATE_LIMIT_MAX ?? 100;

    return {
      ...data,
      MONGODB_URI: resolvedMongoUri,
      TRUST_PROXY: trustProxy,
      ENABLE_HSTS: data.ENABLE_HSTS === 'true',
      METRICS_ENABLED: data.METRICS_ENABLED === 'true',
      RATE_LIMIT_WINDOW_MS: resolvedHttpRateLimitWindowMs,
      RATE_LIMIT_MAX: resolvedHttpRateLimitMax,
      HTTP_RATE_LIMIT_WINDOW_MS: resolvedHttpRateLimitWindowMs,
      HTTP_RATE_LIMIT_MAX: resolvedHttpRateLimitMax,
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
