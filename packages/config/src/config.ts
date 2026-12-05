import {
  parseCorsOrigins,
  parseEnv,
  type EnvConfig,
  type EnvSource,
  type LogLevel,
  type NodeEnv,
  type TrustProxySetting,
} from './env.js';

export interface ServerConfig {
  readonly host: string;
  readonly port: number;
  readonly trustProxy: TrustProxySetting;
  readonly hstsEnabled: boolean;
}

export interface DatabaseConfig {
  readonly uri: string;
  readonly maxPoolSize: number;
}

export interface RateLimitConfig {
  readonly windowMs: number;
  readonly max: number;
  readonly authWindowMs: number;
  readonly authMax: number;
}

export interface ObservabilityConfig {
  readonly metricsEnabled: boolean;
  readonly metricsToken?: string;
  readonly errorTrackingWebhookUrl?: string;
}

export interface JwtConfig {
  readonly accessSecret: string;
  readonly accessExpiresIn: string;
  readonly refreshSecret: string;
  readonly refreshExpiresIn: string;
  readonly issuer?: string;
  readonly audience?: string;
}

export interface AuthConfig {
  readonly bcryptSaltRounds: number;
}

export interface CorsConfig {
  readonly origins: readonly string[];
  readonly credentials: true;
}

export interface LoggingConfig {
  readonly level: LogLevel;
}

export interface AppConfig {
  readonly env: NodeEnv;
  readonly isDevelopment: boolean;
  readonly isTest: boolean;
  readonly isProduction: boolean;
  readonly server: ServerConfig;
  readonly database: DatabaseConfig;
  readonly jwt: JwtConfig;
  readonly auth: AuthConfig;
  readonly cors: CorsConfig;
  readonly logging: LoggingConfig;
  readonly rateLimit: RateLimitConfig;
  readonly observability: ObservabilityConfig;
}

export function buildConfig(env: EnvConfig): AppConfig {
  const origins = Object.freeze(parseCorsOrigins(env.CORS_ORIGIN));

  return Object.freeze({
    env: env.NODE_ENV,
    isDevelopment: env.NODE_ENV === 'development',
    isTest: env.NODE_ENV === 'test',
    isProduction: env.NODE_ENV === 'production',
    server: Object.freeze({
      host: env.HOST,
      port: env.PORT,
      trustProxy: env.TRUST_PROXY,
      hstsEnabled: env.ENABLE_HSTS,
    }),
    database: Object.freeze({
      uri: env.MONGODB_URI,
      maxPoolSize: env.MONGO_MAX_POOL_SIZE,
    }),
    jwt: Object.freeze({
      accessSecret: env.JWT_ACCESS_SECRET,
      accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshSecret: env.JWT_REFRESH_SECRET,
      refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
      ...(env.JWT_ISSUER ? { issuer: env.JWT_ISSUER } : {}),
      ...(env.JWT_AUDIENCE ? { audience: env.JWT_AUDIENCE } : {}),
    }),
    auth: Object.freeze({
      bcryptSaltRounds: env.BCRYPT_SALT_ROUNDS,
    }),
    cors: Object.freeze({
      origins,
      credentials: true as const,
    }),
    logging: Object.freeze({
      level: env.LOG_LEVEL,
    }),
    rateLimit: Object.freeze({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      max: env.RATE_LIMIT_MAX,
      authWindowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
      authMax: env.AUTH_RATE_LIMIT_MAX,
    }),
    observability: Object.freeze({
      metricsEnabled: env.METRICS_ENABLED,
      ...(env.METRICS_TOKEN ? { metricsToken: env.METRICS_TOKEN } : {}),
      ...(env.ERROR_TRACKING_WEBHOOK_URL
        ? { errorTrackingWebhookUrl: env.ERROR_TRACKING_WEBHOOK_URL }
        : {}),
    }),
  });
}

export function loadConfig(source: EnvSource = process.env): AppConfig {
  return buildConfig(parseEnv(source));
}

let cachedEnv: EnvConfig | undefined;
let cachedConfig: AppConfig | undefined;

export function getEnv(): EnvConfig {
  if (!cachedEnv) {
    cachedEnv = parseEnv();
  }
  return cachedEnv;
}

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = buildConfig(getEnv());
  }
  return cachedConfig;
}

export function resetConfigCache(): void {
  cachedEnv = undefined;
  cachedConfig = undefined;
}
