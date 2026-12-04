import { Writable } from 'node:stream';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLogger, resolveLogLevel } from '../src/config/index.js';
import {
  createRequestIdMiddleware,
  createRequestLoggerMiddleware,
} from '../src/middleware/index.js';
import { createTestConfig } from './helpers/test-config.js';

function createMemoryStream(): { stream: Writable; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });

  return {
    stream,
    lines: () =>
      chunks
        .join('')
        .trim()
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('Logger and structured request logging', () => {
  it('resolves environment-aware log levels', () => {
    expect(resolveLogLevel(createTestConfig({ NODE_ENV: 'test', LOG_LEVEL: 'info' }))).toBe(
      'silent',
    );
    expect(resolveLogLevel(createTestConfig({ NODE_ENV: 'test', LOG_LEVEL: 'debug' }))).toBe(
      'debug',
    );
    expect(resolveLogLevel(createTestConfig({ NODE_ENV: 'development', LOG_LEVEL: 'info' }))).toBe(
      'info',
    );
    expect(
      resolveLogLevel(
        createTestConfig({
          NODE_ENV: 'production',
          JWT_ACCESS_SECRET: 'prod-access-secret-with-at-least-32-chars!',
          JWT_REFRESH_SECRET: 'prod-refresh-secret-with-at-least-32-chars!',
          CORS_ORIGIN: 'https://app.example.com',
          LOG_LEVEL: 'warn',
        }),
      ),
    ).toBe('warn');
  });

  it('redacts passwords, tokens, cookies, and authorization headers in direct logs', () => {
    const { stream, lines } = createMemoryStream();
    const logger = createLogger(createTestConfig({ LOG_LEVEL: 'debug' }), { stream });

    logger.info(
      {
        password: 'plain-password-1',
        user: { passwordHash: 'hash-1', token: 'jwt-secret-1' },
        authorization: 'Bearer secret-jwt',
        cookie: 'refreshToken=abc',
        headers: {
          authorization: 'Bearer header-jwt',
          cookie: 'sid=xyz',
        },
        safeField: 'visible',
      },
      'auth audit test',
    );

    const output = JSON.stringify(lines());
    expect(output).toContain('visible');
    expect(output).not.toContain('plain-password-1');
    expect(output).not.toContain('hash-1');
    expect(output).not.toContain('jwt-secret-1');
    expect(output).not.toContain('secret-jwt');
    expect(output).not.toContain('refreshToken=abc');
    expect(output).not.toContain('header-jwt');
    expect(output).not.toContain('sid=xyz');
    expect(output).toContain('[REDACTED]');
  });

  it('logs structured HTTP requests without sensitive headers or query tokens', async () => {
    const { stream, lines } = createMemoryStream();
    const logger = createLogger(createTestConfig({ LOG_LEVEL: 'debug' }), { stream });

    const app = express();
    app.use(createRequestIdMiddleware());
    app.use(createRequestLoggerMiddleware(logger));
    app.get('/ping', (_req, res) => {
      res.setHeader('Set-Cookie', 'session=secret-cookie-value');
      res.status(200).json({ ok: true });
    });

    await request(app)
      .get('/ping?token=secret-query-jwt&page=1')
      .set('X-Request-Id', 'log-req-1')
      .set('Authorization', 'Bearer super-secret-bearer')
      .set('Cookie', 'refresh=super-secret-cookie')
      .set('X-Api-Key', 'super-secret-api-key');

    const entries = lines();
    expect(entries.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(entries);
    expect(serialized).toContain('log-req-1');
    expect(serialized).toContain('page=1');
    expect(serialized).not.toContain('super-secret-bearer');
    expect(serialized).not.toContain('super-secret-cookie');
    expect(serialized).not.toContain('super-secret-api-key');
    expect(serialized).not.toContain('secret-query-jwt');
    expect(serialized).not.toContain('secret-cookie-value');
  });
});
