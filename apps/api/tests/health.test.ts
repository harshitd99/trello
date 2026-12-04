import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestConfig } from './helpers/test-config.js';

describe('Health endpoints', () => {
  it('GET /health and GET /api/v1/health return standardized health status', async () => {
    const app = createApp({ config: createTestConfig() });

    for (const path of ['/health', '/api/v1/health']) {
      const response = await request(app).get(path);

      expect(response.status).toBe(200);
      expect(response.headers['x-request-id']).toBeDefined();
      expect(response.body).toEqual({
        success: true,
        data: {
          service: 'api',
          status: 'ok',
          uptime: expect.any(Number),
          timestamp: expect.any(String),
        },
      });
      expect(Number.isNaN(Date.parse(response.body.data.timestamp))).toBe(false);
    }
  });

  it('GET /health/ready and GET /api/v1/health/ready return 200 when database is ready', async () => {
    const app = createApp({
      config: createTestConfig(),
      checkDatabaseReadiness: async () => true,
    });

    for (const path of ['/health/ready', '/api/v1/health/ready']) {
      const response = await request(app).get(path);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        success: true,
        data: {
          service: 'api',
          status: 'ready',
          checks: {
            database: 'up',
          },
          timestamp: expect.any(String),
        },
      });
    }
  });

  it('GET /health/ready returns 503 when database is unavailable', async () => {
    const app = createApp({
      config: createTestConfig(),
      checkDatabaseReadiness: async () => false,
    });

    const response = await request(app).get('/health/ready').set('X-Request-Id', 'ready-check-1');

    expect(response.status).toBe(503);
    expect(response.headers['x-request-id']).toBe('ready-check-1');
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Service is not ready',
        details: [
          {
            field: 'database',
            message: 'Database connection is unavailable',
            code: 'DATABASE_UNAVAILABLE',
          },
        ],
        requestId: 'ready-check-1',
      },
    });
  });

  it('GET /health/ready sanitizes thrown database readiness errors and omits credentials or stack traces', async () => {
    const leakedSecret = 'mongodb://admin:supersecret@db.internal:27017/trello';
    const app = createApp({
      config: createTestConfig(),
      checkDatabaseReadiness: async () => {
        throw new Error(`Connection failed for ${leakedSecret}`);
      },
    });

    const response = await request(app).get('/health/ready');
    const serialized = JSON.stringify(response.body);

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(serialized).not.toContain('supersecret');
    expect(serialized).not.toContain('db.internal');
    expect(serialized).not.toContain('stack');
  });
});
