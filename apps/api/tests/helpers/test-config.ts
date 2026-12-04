import { loadConfig, type AppConfig, type EnvSource } from '../../src/config/index.js';

export const BASE_TEST_ENV: EnvSource = {
  NODE_ENV: 'test',
  PORT: '4000',
  HOST: '127.0.0.1',
  MONGODB_URI: 'mongodb://localhost:27017/trello-test',
  JWT_ACCESS_SECRET: 'test-access-secret-123456',
  JWT_REFRESH_SECRET: 'test-refresh-secret-654321',
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'info',
};

export function createTestConfig(overrides: Partial<EnvSource> = {}): AppConfig {
  return loadConfig({
    ...BASE_TEST_ENV,
    ...overrides,
  });
}
