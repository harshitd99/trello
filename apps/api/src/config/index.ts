import {
  buildMongoUri,
  EnvValidationError,
  getConfig,
  isBlockedWebhookIpAddress,
  loadConfig,
  resetConfigCache,
  validateWebhookUrl,
  type AppConfig,
  type AuthConfig,
  type BuildMongoUriOptions,
  type CorsConfig,
  type DatabaseConfig,
  type EnvSource,
  type JwtConfig,
  type LogLevel,
  type LoggingConfig,
  type NodeEnv,
  type ObservabilityConfig,
  type RateLimitConfig,
  type ServerConfig,
  type TrustProxySetting,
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
  buildMongoUri,
  EnvValidationError,
  getConfig,
  isBlockedWebhookIpAddress,
  loadConfig,
  resetConfigCache,
  validateWebhookUrl,
  type AppConfig,
  type AuthConfig,
  type BuildMongoUriOptions,
  type CorsConfig,
  type DatabaseConfig,
  type EnvSource,
  type JwtConfig,
  type LogLevel,
  type LoggingConfig,
  type NodeEnv,
  type ObservabilityConfig,
  type RateLimitConfig,
  type ServerConfig,
  type TrustProxySetting,
};

/**
 * Safely initializes and validates application configuration using @trello/config.
 * Supports both MONGODB_URI and Docker Compose MONGO_HOST + root credential builds consistently.
 */
export function initializeConfig(source?: EnvSource): AppConfig {
  return source ? loadConfig(source) : getConfig();
}
