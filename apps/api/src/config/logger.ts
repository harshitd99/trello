import {
  pino,
  stdSerializers,
  type DestinationStream,
  type Logger,
  type LoggerOptions,
} from 'pino';
import type { AppConfig, LogLevel } from '@trello/config';

export const REDACTED_LOG_PATHS = [
  'password',
  '*.password',
  '*.*.password',
  'passwordHash',
  '*.passwordHash',
  'currentPassword',
  '*.currentPassword',
  'newPassword',
  '*.newPassword',
  'token',
  '*.token',
  '*.*.token',
  'tokenHash',
  '*.tokenHash',
  'replacedByTokenHash',
  '*.replacedByTokenHash',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'secret',
  '*.secret',
  'jwt',
  '*.jwt',
  'cookie',
  '*.cookie',
  'cookies',
  '*.cookies',
  'authorization',
  '*.authorization',
  'apiKey',
  '*.apiKey',
  'headers.authorization',
  'headers.cookie',
  'headers["set-cookie"]',
  'headers["x-api-key"]',
  'headers["x-auth-token"]',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["set-cookie"]',
  'req.headers["x-api-key"]',
  'req.headers["x-auth-token"]',
  'res.headers["set-cookie"]',
] as const;

export interface CreateLoggerOptions {
  level?: LogLevel;
  stream?: DestinationStream;
}

/**
 * Resolves the effective Pino log level from validated application config.
 * Silences default 'info' logs during test runs unless a different level is configured.
 */
export function resolveLogLevel(config: AppConfig): LogLevel {
  if (config.isTest && config.logging.level === 'info') {
    return 'silent';
  }
  return config.logging.level;
}

/**
 * Serializes Error instances without leaking attached request/config metadata.
 */
export function serializeError(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) {
    return { message: String(error) };
  }

  const serialized = stdSerializers.err(error) as unknown as Record<string, unknown>;
  delete serialized.config;
  delete serialized.request;
  delete serialized.response;
  return serialized;
}

/**
 * Creates a centralized, environment-aware Pino logger with sensitive-field redaction.
 */
export function createLogger(config: AppConfig, options: CreateLoggerOptions = {}): Logger {
  const level = options.level ?? resolveLogLevel(config);

  const pinoOptions: LoggerOptions = {
    level,
    base: {
      service: 'api',
      env: config.env,
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: [...REDACTED_LOG_PATHS],
      censor: '[REDACTED]',
    },
    serializers: {
      err: serializeError,
    },
  };

  return options.stream ? pino(pinoOptions, options.stream) : pino(pinoOptions);
}

/**
 * Creates a silent Pino logger for isolated tests or fallback middleware defaults.
 */
export function createSilentLogger(): Logger {
  return pino({ level: 'silent' });
}
