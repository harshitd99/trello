import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createAppWithRuntime } from '../src/app.js';
import { computeErrorFingerprint, createErrorTracker } from '../src/observability/index.js';
import { createTestConfig } from './helpers/test-config.js';

describe('Phase 22 Observability (Metrics & Error Tracking)', () => {
  it('records normalized HTTP metrics, readiness gauge, rate limits, and exposes /metrics in Prometheus format', async () => {
    const config = createTestConfig();
    const { app, metrics } = createAppWithRuntime({
      config,
      checkDatabaseReadiness: async () => true,
      rateLimit: {
        windowMs: 60_000,
        limit: 2,
        skip: (req) => req.path.startsWith('/health') || req.path === '/metrics',
      },
    });

    const readyRes = await request(app).get('/health/ready');
    expect(readyRes.status).toBe(200);

    // Hit unmatched path twice to trigger rate limit without exposing raw path in metric labels
    const res1 = await request(app).get('/api/v1/boards/65f1a2b3c4d5e6f7a8b9b401');
    expect(res1.status).toBe(401);
    const res2 = await request(app).get('/api/v1/boards/65f1a2b3c4d5e6f7a8b9b402');
    expect(res2.status).toBe(401);
    const res3 = await request(app).get('/api/v1/boards/65f1a2b3c4d5e6f7a8b9b403');
    expect(res3.status).toBe(429);

    const metricsRes = await request(app).get('/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.headers['content-type']).toContain('text/plain');
    expect(metricsRes.headers['cache-control']).toBe('no-store');

    const body = metricsRes.text;
    expect(body).toContain('trello_http_requests_total');
    expect(body).toContain('trello_http_request_duration_seconds');
    expect(body).toContain('trello_db_ready{service="api",env="test"} 1');
    expect(body).toContain(
      'trello_rate_limit_hits_total{limiter="api",service="api",env="test"} 1',
    );
    // Parameterized route should appear as :boardId, never with raw ObjectIds
    expect(body).toContain('route="/api/v1/boards/:boardId"');
    expect(body).not.toContain('65f1a2b3c4d5e6f7a8b9b401');
    expect(metrics).toBeDefined();
  });

  it('protects /api/v1/metrics with Bearer METRICS_TOKEN and respects METRICS_ENABLED=false', async () => {
    const defaultApp = createAppWithRuntime({ config: createTestConfig() }).app;
    const unconfiguredPublicMetricsRes = await request(defaultApp).get('/api/v1/metrics');
    expect(unconfiguredPublicMetricsRes.status).toBe(404);
    const tokenConfig = createTestConfig({
      METRICS_ENABLED: 'true',
      METRICS_TOKEN: 'super-secret-scrape-token-1234',
    });
    const { app: tokenApp } = createAppWithRuntime({ config: tokenConfig });

    const unauthorized = await request(tokenApp).get('/api/v1/metrics');
    expect(unauthorized.status).toBe(401);

    const wrongToken = await request(tokenApp)
      .get('/api/v1/metrics')
      .set('Authorization', 'Bearer wrong-token');
    expect(wrongToken.status).toBe(401);

    const authorized = await request(tokenApp)
      .get('/api/v1/metrics')
      .set('Authorization', 'Bearer super-secret-scrape-token-1234');
    expect(authorized.status).toBe(200);
    expect(authorized.text).toContain('trello_http_requests_total');

    const disabledConfig = createTestConfig({ METRICS_ENABLED: 'false' });
    const { app: disabledApp } = createAppWithRuntime({ config: disabledConfig });
    const disabledRes = await request(disabledApp).get('/metrics');
    expect(disabledRes.status).toBe(404);
  });

  it('tracks client telemetry errors, normalizes error fingerprints, and dispatches optional webhooks', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
    const config = createTestConfig({
      ERROR_TRACKING_WEBHOOK_URL: 'https://errors.example.com/hook',
    });

    const { app, metrics, errorTracker } = createAppWithRuntime({
      config,
      errorTracker: createErrorTracker({
        env: 'test',
        webhookUrl: 'https://errors.example.com/hook',
        fetchImpl: fetchMock as unknown as typeof fetch,
        dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      }),
    });

    const telemetryRes = await request(app).post('/api/v1/telemetry/errors').send({
      name: 'TypeError',
      message: 'Cannot read properties of undefined on card 65f1a2b3c4d5e6f7a8b9b401',
      route: '/boards/65f1a2b3c4d5e6f7a8b9b401',
      source: 'error-boundary',
    });

    expect(telemetryRes.status).toBe(202);
    expect(telemetryRes.body).toEqual({
      success: true,
      data: {
        accepted: true,
        fingerprint: expect.any(String),
      },
    });
    expect(errorTracker.getSummary().totalCaptured).toBe(1);
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://errors.example.com/hook',
      expect.objectContaining({
        method: 'POST',
        redirect: 'error',
      }),
    );

    const fp1 = computeErrorFingerprint({
      name: 'Error',
      code: 'INTERNAL_ERROR',
      route: '/api/v1/cards/:cardId',
      message: 'Card 65f1a2b3c4d5e6f7a8b9b401 failed',
    });
    const fp2 = computeErrorFingerprint({
      name: 'Error',
      code: 'INTERNAL_ERROR',
      route: '/api/v1/cards/:cardId',
      message: 'Card 65f1a2b3c4d5e6f7a8b9b999 failed',
    });
    expect(fp1).toBe(fp2);

    // Invalid telemetry body fails Zod validation cleanly
    const invalidRes = await request(app).post('/api/v1/telemetry/errors').send({
      message: '',
      source: 'unknown-source',
    });
    expect(invalidRes.status).toBe(400);
    expect(metrics).toBeDefined();
  });

  it('blocks SSRF webhook destinations (private DNS, metadata, loopback, redirects) without crashing', async () => {
    const blockedFetch = vi.fn(async () => new Response(null, { status: 202 }));

    // 1. Hostname resolving via DNS to private / metadata IP (DNS rebinding guard)
    for (const badIp of ['127.0.0.1', '169.254.169.254', '10.0.0.42', 'fd00:ec2::254']) {
      const tracker = createErrorTracker({
        env: 'production',
        webhookUrl: 'https://rebind.example.com/hook',
        fetchImpl: blockedFetch as unknown as typeof fetch,
        dnsLookup: async () => [{ address: badIp, family: badIp.includes(':') ? 6 : 4 }],
      });

      const fp = tracker.captureException(new Error('DB glitch'), { source: 'api' });
      expect(fp).toHaveLength(16);
    }

    // 2. Literal loopback/private URL & non-HTTPS in production blocked even if passed directly
    for (const badUrl of [
      'http://127.0.0.1/hook',
      'http://errors.example.com/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://internal.service.local/hook',
    ]) {
      const tracker = createErrorTracker({
        env: 'production',
        webhookUrl: badUrl,
        fetchImpl: blockedFetch as unknown as typeof fetch,
        dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      });
      tracker.captureException(new Error('Blocked destination test'), { source: 'api' });
    }

    await new Promise((r) => setTimeout(r, 30));
    expect(blockedFetch).not.toHaveBeenCalled();

    // 3. Redirect rejection (redirect: 'error' throws TypeError; must never crash caller)
    const redirectFetch = vi.fn(async () => {
      throw new TypeError('redirect mode is set to error');
    });
    const redirectTracker = createErrorTracker({
      env: 'production',
      webhookUrl: 'https://errors.example.com/hook',
      fetchImpl: redirectFetch as unknown as typeof fetch,
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    expect(() => redirectTracker.captureMessage('Redirect test')).not.toThrow();
    await vi.waitFor(() => {
      expect(redirectFetch).toHaveBeenCalledTimes(1);
    });
  });

  it('rejects oversized telemetry payloads (>16KB) and scrubs secrets before logging or webhook dispatch', async () => {
    const webhookBodies: string[] = [];
    const loggedRecords: string[] = [];
    const { Writable } = await import('node:stream');
    const { createLogger } = await import('../src/config/logger.js');

    const logStream = new Writable({
      write(chunk, _enc, cb) {
        loggedRecords.push(chunk.toString('utf8'));
        cb();
      },
    });
    const config = createTestConfig({ LOG_LEVEL: 'info' });
    const logger = createLogger(config, { level: 'info', stream: logStream });

    const tracker = createErrorTracker({
      logger,
      env: 'test',
      webhookUrl: 'https://errors.example.com/hook',
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      fetchImpl: (async (_url, init) => {
        webhookBodies.push(String(init?.body ?? ''));
        return new Response(null, { status: 202 });
      }) as typeof fetch,
    });

    const { app } = createAppWithRuntime({ config, logger, errorTracker: tracker });

    // Oversized > 16KB telemetry payload rejected with 413
    const oversizedRes = await request(app)
      .post('/api/v1/telemetry/errors')
      .send({
        message: 'Crash with huge payload',
        componentStack: 'x'.repeat(20 * 1024),
        source: 'error-boundary',
      });
    expect(oversizedRes.status).toBe(413);
    expect(tracker.getSummary().totalCaptured).toBe(0);

    // Sensitive tokens/URIs/headers are scrubbed before logging & webhook dispatch
    const leakedJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTYifQ.signature123';
    const leakedMongo = 'mongodb+srv://produser:SuperSecretPass!@cluster.example.com/trello';
    const sanitizedRes = await request(app)
      .post('/api/v1/telemetry/errors')
      .send({
        name: 'AuthError',
        message: `Failed with Bearer secretTokenValue99 and ${leakedJwt} on ${leakedMongo}`,
        route: '/boards/65f1a2b3c4d5e6f7a8b9b401',
        componentStack: 'at BoardPage x-api-key=mySecretKey123',
        source: 'error-boundary',
      });
    expect(sanitizedRes.status).toBe(202);

    await vi.waitFor(() => {
      expect(webhookBodies).toHaveLength(1);
    });

    const combinedLogs = loggedRecords.join('\n');
    const combinedWebhook = webhookBodies.join('\n');
    for (const secret of ['secretTokenValue99', leakedJwt, 'SuperSecretPass!', 'mySecretKey123']) {
      expect(combinedLogs).not.toContain(secret);
      expect(combinedWebhook).not.toContain(secret);
    }
    expect(combinedLogs).toContain('[REDACTED_JWT]');
    expect(combinedLogs).toContain('mongodb+srv://***:***@');
    expect(combinedWebhook).toContain('[REDACTED]');
  });

  it('normalizes unbounded methods/routes, caps uppercase/urlencoded telemetry, and throttles client webhooks', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 202 }));
    const config = createTestConfig({
      ERROR_TRACKING_WEBHOOK_URL: 'https://errors.example.com/hook',
    });

    const tracker = createErrorTracker({
      env: 'test',
      webhookUrl: 'https://errors.example.com/hook',
      dnsLookup: async () => [{ address: '93.184.216.34', family: 4 }],
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const { app, metrics } = createAppWithRuntime({
      config,
      errorTracker: tracker,
      rateLimit: { windowMs: 60_000, limit: 200 },
    });

    // Subrouter validation error with non-hex param must normalize base segment to :id
    const invalidListRes = await request(app).get('/api/v1/boards/bad-board-xyz/lists');
    expect(invalidListRes.status).toBe(401);

    // Non-standard method collapses to method="OTHER"
    const oddMethodRes = await request(app).mkcol('/health');
    expect(oddMethodRes.status).toBe(404);

    // Uppercase telemetry path & form-urlencoded payloads enforce the 16KB cap (not 1MB)
    const upperBigRes = await request(app)
      .post('/API/V1/telemetry/errors')
      .send({
        message: 'Too large',
        componentStack: 'y'.repeat(20 * 1024),
        source: 'window-error',
      });
    expect(upperBigRes.status).toBe(413);

    const urlencodedBigRes = await request(app)
      .post('/api/v1/telemetry/errors')
      .type('form')
      .send({ message: 'x'.repeat(20 * 1024), source: 'window-error' });
    expect(urlencodedBigRes.status).toBe(413);

    // HTTP credentials and snake_case metadata keys are redacted
    tracker.captureException(
      new Error('Call failed to https://alice:SecretPass!@api.example.com'),
      {
        source: 'api',
        metadata: { access_token: 'tok-raw-1', api_key: 'key-raw-2' },
      },
    );
    const summaryBeforeBurst = tracker.getSummary();
    expect(summaryBeforeBurst.totalCaptured).toBe(1);

    // Client telemetry webhook dispatch is capped to 10 per 60s window
    for (let i = 0; i < 12; i += 1) {
      const res = await request(app)
        .post('/api/v1/telemetry/errors')
        .send({ message: `Client failure #${i}`, source: 'error-boundary' });
      expect(res.status).toBe(202);
    }

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(11); // 1 API + 10 capped client webhooks
    });

    const metricsRes = await request(app).get('/metrics');
    expect(metricsRes.text).toContain('method="OTHER"');
    expect(metricsRes.text).not.toContain('method="MKCOL"');
    expect(metricsRes.text).not.toContain('bad-board-xyz');
    expect(metrics).toBeDefined();
  });
});
