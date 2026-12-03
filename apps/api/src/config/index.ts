import {
  EnvValidationError,
  getConfig,
  loadConfig,
  resetConfigCache,
  type AppConfig,
  type CorsConfig,
  type DatabaseConfig,
  type EnvSource,
  type JwtConfig,
  type LogLevel,
  type LoggingConfig,
  type NodeEnv,
  type ServerConfig,
} from '@trello/config';

export {
  createLogger,
  createSilentLogger,
  REDACTED_LOG_PATHS,
  resolveLogLevel,
  serializeError,
  type CreateLoggerOptions,
} from './logger.js';

export {
  EnvValidationError,
  getConfig,
  loadConfig,
  resetConfigCache,
  type AppConfig,
  type CorsConfig,
  type DatabaseConfig,
  type EnvSource,
  type JwtConfig,
  type LogLevel,
  type LoggingConfig,
  type NodeEnv,
  type ServerConfig,
};

/**
 * Safely initializes and validates application configuration using @trello/config.
 * When an explicit env source is provided, parses it without mutating the global cache.
 */
export function initializeConfig(source?: EnvSource): AppConfig {
  return source ? loadConfig(source) : getConfig();
}
