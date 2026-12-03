import {
  EnvValidationError,
  getConfig,
  loadConfig,
  resetConfigCache,
  type AppConfig,
  type AuthConfig,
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
  type AuthConfig,
  type CorsConfig,
  type DatabaseConfig,
  type EnvSource,
  type JwtConfig,
  type LogLevel,
  type LoggingConfig,
  type NodeEnv,
  type ServerConfig,
};

export interface BuildMongoUriOptions {
  username: string;
  password: string;
  host: string;
  port?: number | string;
  database?: string;
  authSource?: string;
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

/**
 * Safely initializes and validates application configuration using @trello/config.
 * When running inside Docker Compose (MONGO_HOST is set with root credentials),
 * constructs the container-network MongoDB URI with URL-encoded credentials.
 */
export function initializeConfig(source?: EnvSource): AppConfig {
  const envSource = source ?? process.env;
  const baseConfig = source ? loadConfig(envSource) : getConfig();
  const dockerHost = envSource.MONGO_HOST?.trim();

  if (!dockerHost) {
    return baseConfig;
  }

  const username = envSource.MONGO_ROOT_USERNAME?.trim();
  const password = envSource.MONGO_ROOT_PASSWORD;

  if (username && password !== undefined && password.length > 0) {
    const uri = buildMongoUri({
      username,
      password,
      host: dockerHost,
      port: envSource.MONGO_PORT?.trim() || '27017',
      database: envSource.MONGO_DB?.trim() || 'trello',
      authSource: envSource.MONGO_AUTH_SOURCE?.trim() || 'admin',
    });

    return Object.freeze({
      ...baseConfig,
      database: Object.freeze({ uri }),
    });
  }

  return baseConfig;
}
