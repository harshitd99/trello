import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  buildMongoUri,
  EnvValidationError,
  initializeConfig,
  resetConfigCache,
} from '../src/config/index.js';
import { startServer } from '../src/server.js';
import { BASE_TEST_ENV, createTestConfig } from './helpers/test-config.js';

describe('Configuration initialization and server lifecycle', () => {
  it('validates configuration safely via @trello/config without leaking secret values', () => {
    resetConfigCache();

    try {
      initializeConfig({
        NODE_ENV: 'development',
        MONGODB_URI: 'invalid-uri',
        JWT_ACCESS_SECRET: 'leaked-secret-value-12345',
        JWT_REFRESH_SECRET: 'leaked-secret-value-12345',
      });
      expect.fail('Expected initializeConfig to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as Error).message).not.toContain('leaked-secret-value-12345');
    }
  });

  it('starts HTTP server with injected dependencies and shuts down gracefully', async () => {
    const connectDb = vi.fn(async () => undefined);
    const disconnectDb = vi.fn(async () => undefined);
    const baseConfig = createTestConfig({ HOST: '127.0.0.1' });

    const started = await startServer({
      config: {
        ...baseConfig,
        server: { ...baseConfig.server, host: '127.0.0.1', port: 0 },
      },
      connectDb,
      disconnectDb,
      checkDatabaseReadiness: async () => true,
    });

    try {
      expect(connectDb).toHaveBeenCalledTimes(1);
      expect(started.server.listening).toBe(true);

      const address = started.server.address();
      expect(address).not.toBeNull();
      const port = typeof address === 'object' && address ? address.port : 0;

      const response = await request(`http://127.0.0.1:${port}`).get('/health/ready');
      expect(response.status).toBe(200);
      expect(response.body.data.status).toBe('ready');
    } finally {
      await started.shutdown('SIGTERM');
    }

    expect(started.server.listening).toBe(false);
    expect(disconnectDb).toHaveBeenCalledTimes(1);

    // Calling shutdown again is idempotent.
    await started.shutdown('SIGTERM');
    expect(disconnectDb).toHaveBeenCalledTimes(1);
  });

  it('aborts startup without binding HTTP port when database connection fails', async () => {
    const connectDb = vi.fn(async () => {
      throw new Error('MongoDB unreachable');
    });
    const disconnectDb = vi.fn(async () => undefined);
    const baseConfig = createTestConfig({ HOST: '127.0.0.1' });

    await expect(
      startServer({
        config: {
          ...baseConfig,
          server: { ...baseConfig.server, host: '127.0.0.1', port: 0 },
        },
        connectDb,
        disconnectDb,
      }),
    ).rejects.toThrow('MongoDB unreachable');

    expect(disconnectDb).not.toHaveBeenCalled();
  });

  it('percent-encodes special characters in MongoDB credentials and resolves Docker MONGO_HOST URI', () => {
    const uri = buildMongoUri({
      username: 'admin@org',
      password: 'p@ss:w/rd#1?%&',
      host: 'mongo',
      port: 27017,
      database: 'trello',
      authSource: 'admin',
    });

    expect(uri).toBe(
      'mongodb://admin%40org:p%40ss%3Aw%2Frd%231%3F%25%26@mongo:27017/trello?authSource=admin',
    );

    const parsed = new URL(uri);
    expect(parsed.hostname).toBe('mongo');
    expect(decodeURIComponent(parsed.username)).toBe('admin@org');
    expect(decodeURIComponent(parsed.password)).toBe('p@ss:w/rd#1?%&');

    const dockerConfig = initializeConfig({
      ...BASE_TEST_ENV,
      MONGO_HOST: 'mongo',
      MONGO_PORT: '27017',
      MONGO_DB: 'trello',
      MONGO_AUTH_SOURCE: 'admin',
      MONGO_ROOT_USERNAME: 'trello_user',
      MONGO_ROOT_PASSWORD: 'p@ss:w/rd#1',
    });

    expect(dockerConfig.database.uri).toBe(
      'mongodb://trello_user:p%40ss%3Aw%2Frd%231@mongo:27017/trello?authSource=admin',
    );
  });
});
