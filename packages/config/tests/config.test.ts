import { afterEach, describe, expect, it } from 'vitest';
import {
  EnvValidationError,
  getConfig,
  getEnv,
  loadConfig,
  parseEnv,
  resetConfigCache,
  type EnvSource,
} from '../src/index.js';

const DEV_ENV: EnvSource = {
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://localhost:27017/trello',
  JWT_ACCESS_SECRET: 'dev-access-secret-123456',
  JWT_REFRESH_SECRET: 'dev-refresh-secret-654321',
};

const PROD_ENV: EnvSource = {
  NODE_ENV: 'production',
  PORT: '4000',
  HOST: '0.0.0.0',
  MONGODB_URI: 'mongodb+srv://cluster.example.com/trello',
  JWT_ACCESS_SECRET: 'prod-access-secret-with-at-least-32-chars!',
  JWT_ACCESS_EXPIRES_IN: '15m',
  JWT_REFRESH_SECRET: 'prod-refresh-secret-with-at-least-32-chars!',
  JWT_REFRESH_EXPIRES_IN: '7d',
  CORS_ORIGIN: 'https://app.example.com, https://admin.example.com/',
  LOG_LEVEL: 'warn',
};

describe('@trello/config', () => {
  afterEach(() => {
    resetConfigCache();
  });

  it('parses development defaults and produces frozen grouped AppConfig', () => {
    const config = loadConfig(DEV_ENV);

    expect(config.env).toBe('development');
    expect(config.isDevelopment).toBe(true);
    expect(config.isTest).toBe(false);
    expect(config.isProduction).toBe(false);
    expect(config.server).toEqual({
      host: '0.0.0.0',
      port: 4000,
      trustProxy: false,
      hstsEnabled: false,
    });
    expect(config.database).toEqual({ uri: 'mongodb://localhost:27017/trello' });
    expect(config.jwt).toEqual({
      accessSecret: 'dev-access-secret-123456',
      accessExpiresIn: '15m',
      refreshSecret: 'dev-refresh-secret-654321',
      refreshExpiresIn: '7d',
    });
    expect(config.cors).toEqual({
      origins: ['http://localhost:5173'],
      credentials: true,
    });
    expect(config.logging).toEqual({ level: 'info' });
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.cors.origins)).toBe(true);
  });

  it('normalizes multi-origin CORS_ORIGIN in production', () => {
    const config = loadConfig(PROD_ENV);

    expect(config.isProduction).toBe(true);
    expect(config.cors.origins).toEqual(['https://app.example.com', 'https://admin.example.com']);
    expect(config.logging.level).toBe('warn');
  });

  it('rejects missing required secrets and never leaks secret values in error messages', () => {
    const secretLeak = 'super-secret-leak-value-999999';

    try {
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'invalid-uri',
        JWT_ACCESS_SECRET: secretLeak,
        JWT_REFRESH_SECRET: secretLeak,
      });
      expect.fail('Expected parseEnv to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      const err = error as EnvValidationError;
      expect(err.message).toContain('MONGODB_URI');
      expect(err.message).toContain('JWT_REFRESH_SECRET');
      expect(err.message).not.toContain(secretLeak);
    }
  });

  it('validates port range, mongodb scheme, jwt expiration format, and log level', () => {
    expect(() =>
      parseEnv({
        ...DEV_ENV,
        PORT: '65536',
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      parseEnv({
        ...DEV_ENV,
        PORT: '0',
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      parseEnv({
        ...DEV_ENV,
        MONGODB_URI: 'postgres://localhost:5432/trello',
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      parseEnv({
        ...DEV_ENV,
        JWT_ACCESS_EXPIRES_IN: '15minutes',
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      parseEnv({
        ...DEV_ENV,
        LOG_LEVEL: 'verbose',
      }),
    ).toThrow(EnvValidationError);
  });

  it('enforces strict production requirements for secrets and CORS origins', () => {
    expect(() =>
      parseEnv({
        ...PROD_ENV,
        CORS_ORIGIN: undefined,
      }),
    ).toThrow(/CORS_ORIGIN must be explicitly configured in production/);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        CORS_ORIGIN: '*',
      }),
    ).toThrow(/wildcard/);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        CORS_ORIGIN: 'https://app.example.com,http://127.0.0.1:5173',
      }),
    ).toThrow(/localhost or loopback/);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        CORS_ORIGIN: 'https://app.example.com/some-path',
      }),
    ).toThrow(/without paths/);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        JWT_ACCESS_SECRET: 'short-prod-secret-123',
      }),
    ).toThrow(/at least 32 characters in production/);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        JWT_REFRESH_SECRET: 'replace-with-at-least-32-char-refresh-secret',
      }),
    ).toThrow(/placeholder value in production/);
  });

  it('caches runtime config and resets cleanly with resetConfigCache', () => {
    const originalEnv = { ...process.env };
    try {
      Object.assign(process.env, DEV_ENV);
      const firstEnv = getEnv();
      const firstConfig = getConfig();

      process.env.PORT = '5050';
      expect(getEnv()).toBe(firstEnv);
      expect(getConfig()).toBe(firstConfig);
      expect(getConfig().server.port).toBe(4000);

      resetConfigCache();
      expect(getConfig().server.port).toBe(5050);
    } finally {
      process.env = originalEnv;
    }
  });

  it('validates optional JWT issuer/audience and bcrypt salt round constraints', () => {
    const config = loadConfig({
      ...DEV_ENV,
      JWT_ISSUER: 'trello-api',
      JWT_AUDIENCE: 'trello-web',
      BCRYPT_SALT_ROUNDS: '10',
    });

    expect(config.jwt.issuer).toBe('trello-api');
    expect(config.jwt.audience).toBe('trello-web');
    expect(config.auth.bcryptSaltRounds).toBe(10);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        BCRYPT_SALT_ROUNDS: '8',
      }),
    ).toThrow(/at least 10 in production/);
  });

  it('resolves MongoDB URI from MONGO_HOST without requiring MONGODB_URI and enforces prod credential rules', () => {
    const dockerConfig = loadConfig({
      NODE_ENV: 'production',
      MONGO_HOST: 'mongo',
      MONGO_PORT: '27017',
      MONGO_DB: 'trello',
      MONGO_AUTH_SOURCE: 'admin',
      MONGO_ROOT_USERNAME: 'trello_admin',
      MONGO_ROOT_PASSWORD: 'StrongMongoPass#2026!',
      JWT_ACCESS_SECRET: PROD_ENV.JWT_ACCESS_SECRET,
      JWT_REFRESH_SECRET: PROD_ENV.JWT_REFRESH_SECRET,
      CORS_ORIGIN: 'https://app.example.com',
    });

    expect(dockerConfig.database.uri).toBe(
      'mongodb://trello_admin:StrongMongoPass%232026!@mongo:27017/trello?authSource=admin',
    );
    expect(dockerConfig.server.trustProxy).toBe(1);
    expect(dockerConfig.server.hstsEnabled).toBe(false);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        JWT_ACCESS_SECRET: DEV_ENV.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: DEV_ENV.JWT_REFRESH_SECRET,
      }),
    ).toThrow(/MONGODB_URI is required/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGO_HOST: 'mongo',
        JWT_ACCESS_SECRET: DEV_ENV.JWT_ACCESS_SECRET,
        JWT_REFRESH_SECRET: DEV_ENV.JWT_REFRESH_SECRET,
      }),
    ).toThrow(/MONGO_ROOT_USERNAME and MONGO_ROOT_PASSWORD are required/);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        MONGODB_URI: undefined,
        MONGO_HOST: 'mongo',
        MONGO_ROOT_USERNAME: 'replace-with-user',
        MONGO_ROOT_PASSWORD: 'StrongMongoPass#2026!',
      }),
    ).toThrow(/placeholder value in production/);

    expect(() =>
      parseEnv({
        ...PROD_ENV,
        MONGODB_URI: undefined,
        MONGO_HOST: 'mongo',
        MONGO_ROOT_USERNAME: 'trello_admin',
        MONGO_ROOT_PASSWORD: 'short',
      }),
    ).toThrow(/at least 12 characters in production/);
  });

  it('validates TRUST_PROXY and ENABLE_HSTS safely', () => {
    expect(loadConfig({ ...DEV_ENV, TRUST_PROXY: '1' }).server.trustProxy).toBe(1);
    expect(loadConfig({ ...DEV_ENV, TRUST_PROXY: '0' }).server.trustProxy).toBe(false);
    expect(loadConfig({ ...PROD_ENV, TRUST_PROXY: 'loopback, 10.0.0.0/8' }).server.trustProxy).toBe(
      'loopback,10.0.0.0/8',
    );
    expect(loadConfig({ ...PROD_ENV, ENABLE_HSTS: 'true' }).server.hstsEnabled).toBe(true);

    expect(() => parseEnv({ ...DEV_ENV, TRUST_PROXY: 'true' })).toThrow(/must not be "true"/);
    expect(() => parseEnv({ ...DEV_ENV, TRUST_PROXY: '99' })).toThrow(/between 0 and 10/);
    expect(() => parseEnv({ ...DEV_ENV, TRUST_PROXY: 'invalid-proxy' })).toThrow(/TRUST_PROXY/);
  });
});
