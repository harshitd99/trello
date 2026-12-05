import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { idSchema, paginationQuerySchema } from '@trello/validation';
import { createApp } from '../src/app.js';
import {
  createErrorHandlerMiddleware,
  createRateLimitMiddleware,
  createRequestIdMiddleware,
  notFoundMiddleware,
  validateRequest,
} from '../src/middleware/index.js';
import { AppError } from '../src/utils/errors.js';
import { createTestConfig } from './helpers/test-config.js';

describe('Middleware and error handling', () => {
  it('applies helmet security headers, disables x-powered-by, and emits HSTS only when enabled', async () => {
    const httpApp = createApp({ config: createTestConfig() });

    const httpResponse = await request(httpApp).get('/health');

    expect(httpResponse.status).toBe(200);
    expect(httpResponse.headers['x-powered-by']).toBeUndefined();
    expect(httpResponse.headers['x-content-type-options']).toBe('nosniff');
    expect(httpResponse.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(httpResponse.headers['strict-transport-security']).toBeUndefined();

    const httpsApp = createApp({
      config: createTestConfig({ ENABLE_HSTS: 'true' }),
    });
    const httpsResponse = await request(httpsApp).get('/health');
    expect(httpsResponse.headers['strict-transport-security']).toContain('max-age=31536000');
  });

  it('honors configured trustProxy hops for client IP resolution and rate-limit keying', async () => {
    const untrustedApp = createApp({
      config: createTestConfig({ TRUST_PROXY: 'false' }),
      rateLimit: { windowMs: 60_000, limit: 1 },
    });
    expect(untrustedApp.get('trust proxy')).toBe(false);

    // Without trust proxy, different X-Forwarded-For headers share the socket IP bucket.
    const untrustedFirst = await request(untrustedApp)
      .get('/api/v1/unknown')
      .set('X-Forwarded-For', '203.0.113.10');
    const untrustedSecond = await request(untrustedApp)
      .get('/api/v1/unknown')
      .set('X-Forwarded-For', '203.0.113.11');
    expect(untrustedFirst.status).toBe(404);
    expect(untrustedSecond.status).toBe(429);

    const trustedApp = createApp({
      config: createTestConfig({ TRUST_PROXY: '1' }),
      rateLimit: { windowMs: 60_000, limit: 1 },
    });
    expect(trustedApp.get('trust proxy')).toBe(1);

    // With 1 trusted proxy hop, distinct X-Forwarded-For client IPs receive separate buckets.
    const trustedFirst = await request(trustedApp)
      .get('/api/v1/unknown')
      .set('X-Forwarded-For', '203.0.113.10');
    const trustedSecond = await request(trustedApp)
      .get('/api/v1/unknown')
      .set('X-Forwarded-For', '203.0.113.11');
    expect(trustedFirst.status).toBe(404);
    expect(trustedSecond.status).toBe(404);
  });

  it('enforces configured CORS origins', async () => {
    const app = createApp({
      config: createTestConfig({
        CORS_ORIGIN: 'https://app.example.com, https://admin.example.com',
      }),
    });

    const allowedResponse = await request(app)
      .get('/health')
      .set('Origin', 'https://admin.example.com');

    expect(allowedResponse.headers['access-control-allow-origin']).toBe(
      'https://admin.example.com',
    );
    expect(allowedResponse.headers['access-control-allow-credentials']).toBe('true');

    const disallowedResponse = await request(app)
      .get('/health')
      .set('Origin', 'https://evil.example.com');

    expect(disallowedResponse.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('handles Request ID generation, valid propagation, and unsafe header rejection', async () => {
    const app = createApp({ config: createTestConfig() });

    const generated = await request(app).get('/health');
    expect(generated.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    const propagated = await request(app).get('/health').set('X-Request-Id', 'trace_abc-123.45');
    expect(propagated.headers['x-request-id']).toBe('trace_abc-123.45');

    const sanitized = await request(app)
      .get('/health')
      .set('X-Request-Id', 'invalid id with spaces');
    expect(sanitized.headers['x-request-id']).not.toBe('invalid id with spaces');
    expect(sanitized.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('returns standardized 404 NOT_FOUND response for unknown routes', async () => {
    const app = createApp({ config: createTestConfig() });

    const response = await request(app)
      .get('/api/v1/nonexistent')
      .set('X-Request-Id', 'missing-route-1');

    expect(response.status).toBe(404);
    expect(response.headers['x-request-id']).toBe('missing-route-1');
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
        requestId: 'missing-route-1',
      },
    });
  });

  it('returns standardized 400 BAD_REQUEST on malformed JSON payloads', async () => {
    const app = createApp({ config: createTestConfig() });

    const response = await request(app)
      .post('/api/v1/echo')
      .set('Content-Type', 'application/json')
      .set('X-Request-Id', 'bad-json-1')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'BAD_REQUEST',
        message: 'Invalid JSON request body',
        requestId: 'bad-json-1',
      },
    });
  });

  it('handles AppError, Zod validation errors via @trello/validation, and unexpected 500 errors safely', async () => {
    const miniApp = express();
    miniApp.use(createRequestIdMiddleware());
    miniApp.use(express.json());

    miniApp.get(
      '/items/:id',
      validateRequest({
        params: z.object({ id: idSchema }),
        query: paginationQuerySchema,
      }),
      (_req, res) => {
        res.status(200).json({
          success: true,
          data: res.locals.validated,
        });
      },
    );

    miniApp.get('/conflict', (_req, _res, next) => {
      next(AppError.conflict('Resource already exists'));
    });

    miniApp.get('/crash', () => {
      throw new Error('Sensitive DB password=secret123 stack leak');
    });

    miniApp.get('/internal-app-err', () => {
      throw AppError.internal('Internal DB pool configuration leaked');
    });

    miniApp.use(notFoundMiddleware);
    miniApp.use(createErrorHandlerMiddleware());

    const validRes = await request(miniApp).get('/items/507f1f77bcf86cd799439011?page=2&limit=10');
    expect(validRes.status).toBe(200);
    expect(validRes.body.data.params).toEqual({ id: '507f1f77bcf86cd799439011' });
    expect(validRes.body.data.query).toEqual({ page: 2, limit: 10 });

    const invalidRes = await request(miniApp)
      .get('/items/bad-id?limit=999')
      .set('X-Request-Id', 'zod-err-1');
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.success).toBe(false);
    expect(invalidRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidRes.body.error.requestId).toBe('zod-err-1');
    expect(invalidRes.body.error.details.length).toBeGreaterThan(0);

    const conflictRes = await request(miniApp).get('/conflict');
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('CONFLICT');
    expect(conflictRes.body.error.message).toBe('Resource already exists');

    const crashRes = await request(miniApp).get('/crash').set('X-Request-Id', 'crash-1');
    expect(crashRes.status).toBe(500);
    expect(crashRes.body).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
        requestId: 'crash-1',
      },
    });
    expect(JSON.stringify(crashRes.body)).not.toContain('secret123');
    expect(JSON.stringify(crashRes.body)).not.toContain('stack');

    const internalAppErrRes = await request(miniApp).get('/internal-app-err');
    expect(internalAppErrRes.status).toBe(500);
    expect(internalAppErrRes.body.error.message).toBe('Internal server error');
    expect(JSON.stringify(internalAppErrRes.body)).not.toContain('Internal DB pool');
  });

  it('returns standardized 429 RATE_LIMIT_EXCEEDED and exempts health routes', async () => {
    const app = createApp({
      config: createTestConfig(),
      rateLimit: {
        windowMs: 60_000,
        limit: 2,
      },
    });

    const res1 = await request(app).get('/api/v1/unknown-1');
    const res2 = await request(app).get('/api/v1/unknown-2');
    const res3 = await request(app).get('/api/v1/unknown-3').set('X-Request-Id', 'rate-limit-1');

    expect(res1.status).toBe(404);
    expect(res2.status).toBe(404);
    expect(res3.status).toBe(429);
    expect(res3.body).toEqual({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests, please try again later',
        requestId: 'rate-limit-1',
      },
    });

    // Health checks remain accessible even when API routes are rate-limited.
    const healthRes = await request(app).get('/health');
    expect(healthRes.status).toBe(200);
  });

  it('supports standalone rate limiter middleware testing', async () => {
    const miniApp = express();
    miniApp.use(createRequestIdMiddleware());
    miniApp.use(createRateLimitMiddleware({ windowMs: 60_000, limit: 1 }));
    miniApp.get('/ping', (_req, res) => {
      res.status(200).json({ ok: true });
    });

    expect((await request(miniApp).get('/ping')).status).toBe(200);
    expect((await request(miniApp).get('/ping')).status).toBe(429);
  });
});
