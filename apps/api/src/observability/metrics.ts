import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Router } from 'express';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';
import type { AppConfig } from '@trello/config';
import { AppError } from '../utils/errors.js';

export type ErrorSource = 'api' | 'socket' | 'process' | 'client';
export type RateLimiterKind = 'api' | 'auth' | 'telemetry' | 'socket';

export interface CreateAppMetricsOptions {
  collectDefault?: boolean;
  defaultLabels?: Record<string, string>;
}

export interface CreateMetricsRouterOptions {
  token?: string;
}

function toStatusClass(statusCode: number): string {
  if (statusCode >= 500) {
    return '5xx';
  }
  if (statusCode >= 400) {
    return '4xx';
  }
  if (statusCode >= 300) {
    return '3xx';
  }
  if (statusCode >= 200) {
    return '2xx';
  }
  return '1xx';
}

const KNOWN_ROUTE_SEGMENTS = new Set([
  'api',
  'v1',
  'auth',
  'organizations',
  'members',
  'activity',
  'boards',
  'lists',
  'cards',
  'labels',
  'comments',
  'notifications',
  'telemetry',
  'errors',
  'health',
  'ready',
  'metrics',
  'users',
]);

const ALLOWED_HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

function sanitizeBaseSegments(pathWithoutQuery: string, routeSegmentCount: number): string {
  const segments = pathWithoutQuery.split('/').filter((segment) => segment.length > 0);
  const baseCount = Math.max(0, segments.length - routeSegmentCount);
  const baseSegments = segments.slice(0, baseCount).map((segment) => {
    if (KNOWN_ROUTE_SEGMENTS.has(segment.toLowerCase())) {
      return segment.toLowerCase();
    }
    return ':id';
  });

  return baseSegments.length > 0 ? `/${baseSegments.join('/')}` : '';
}

/**
 * Normalizes Express route templates so dynamic IDs never create high-cardinality metric labels.
 */
export function normalizeHttpRoute(req: Request): string {
  const routeObj = req.route as { path?: unknown } | undefined;
  const routePath = typeof routeObj?.path === 'string' ? routeObj.path : undefined;

  if (routePath !== undefined) {
    const normalizedRoutePath = routePath === '/' ? '' : routePath;
    if (req.baseUrl) {
      return `${req.baseUrl}${normalizedRoutePath}` || '/';
    }

    // Express 5 resets req.baseUrl when an error unwinds out of a mounted sub-router;
    // recover the normalized mount prefix from originalUrl without keeping raw IDs.
    const originalPath = (req.originalUrl || req.path || '/').split('?')[0] ?? '/';
    const routeSegmentCount = routePath.split('/').filter((segment) => segment.length > 0).length;
    const recoveredBase = sanitizeBaseSegments(originalPath, routeSegmentCount);
    return `${recoveredBase}${normalizedRoutePath}` || '/';
  }

  const rawPath = req.path;
  if (rawPath === '/metrics' || rawPath === '/api/v1/metrics') {
    return rawPath;
  }

  return 'unmatched';
}

function tokensMatch(expected: string, candidate: string): boolean {
  const expectedDigest = createHash('sha256').update(expected).digest();
  const candidateDigest = createHash('sha256').update(candidate).digest();
  return timingSafeEqual(expectedDigest, candidateDigest);
}

/**
 * Isolated Prometheus metrics registry for HTTP, Socket.IO, database, and error telemetry.
 */
export class AppMetrics {
  readonly registry: Registry;
  private readonly httpRequestsTotal: Counter<'method' | 'route' | 'status_code'>;
  private readonly httpRequestDurationSeconds: Histogram<'method' | 'route' | 'status_class'>;
  private readonly socketConnectionsActive: Gauge;
  private readonly socketEventsTotal: Counter<'event' | 'outcome'>;
  private readonly dbReadyGauge: Gauge;
  private readonly appErrorsTotal: Counter<'code' | 'status_code' | 'operational' | 'source'>;
  private readonly rateLimitHitsTotal: Counter<'limiter'>;

  constructor(options: CreateAppMetricsOptions = {}) {
    this.registry = new Registry();

    if (options.defaultLabels) {
      this.registry.setDefaultLabels(options.defaultLabels);
    }

    if (options.collectDefault) {
      collectDefaultMetrics({
        register: this.registry,
        prefix: 'trello_',
      });
    }

    this.httpRequestsTotal = new Counter({
      name: 'trello_http_requests_total',
      help: 'Total HTTP requests processed',
      labelNames: ['method', 'route', 'status_code'],
      registers: [this.registry],
    });

    this.httpRequestDurationSeconds = new Histogram({
      name: 'trello_http_request_duration_seconds',
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status_class'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers: [this.registry],
    });

    this.socketConnectionsActive = new Gauge({
      name: 'trello_socket_connections_active',
      help: 'Current active Socket.IO connections',
      registers: [this.registry],
    });

    this.socketEventsTotal = new Counter({
      name: 'trello_socket_events_total',
      help: 'Total Socket.IO events handled',
      labelNames: ['event', 'outcome'],
      registers: [this.registry],
    });

    this.dbReadyGauge = new Gauge({
      name: 'trello_db_ready',
      help: 'Database readiness status (1 = ready, 0 = unavailable)',
      registers: [this.registry],
    });

    this.appErrorsTotal = new Counter({
      name: 'trello_app_errors_total',
      help: 'Total application and client errors tracked',
      labelNames: ['code', 'status_code', 'operational', 'source'],
      registers: [this.registry],
    });

    this.rateLimitHitsTotal = new Counter({
      name: 'trello_rate_limit_hits_total',
      help: 'Total rate limit rejections',
      labelNames: ['limiter'],
      registers: [this.registry],
    });
  }

  recordHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void {
    const upperMethod = method.toUpperCase();
    const normalizedMethod = ALLOWED_HTTP_METHODS.has(upperMethod) ? upperMethod : 'OTHER';
    this.httpRequestsTotal.inc({
      method: normalizedMethod,
      route,
      status_code: String(statusCode),
    });
    this.httpRequestDurationSeconds.observe(
      {
        method: normalizedMethod,
        route,
        status_class: toStatusClass(statusCode),
      },
      durationSeconds,
    );
  }

  incrementSocketConnections(): void {
    this.socketConnectionsActive.inc();
  }

  decrementSocketConnections(): void {
    this.socketConnectionsActive.dec();
  }

  recordSocketEvent(event: string, outcome: 'ok' | 'error' | 'rate_limited'): void {
    this.socketEventsTotal.inc({ event, outcome });
  }

  setDatabaseReady(ready: boolean): void {
    this.dbReadyGauge.set(ready ? 1 : 0);
  }

  recordError(params: {
    code: string;
    statusCode: number;
    operational: boolean;
    source: ErrorSource;
  }): void {
    this.appErrorsTotal.inc({
      code: params.code,
      status_code: String(params.statusCode),
      operational: String(params.operational),
      source: params.source,
    });
  }

  recordRateLimitHit(limiter: RateLimiterKind): void {
    this.rateLimitHitsTotal.inc({ limiter });
  }

  async renderPrometheusMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  get contentType(): string {
    return this.registry.contentType;
  }
}

export function createAppMetrics(
  config?: AppConfig,
  options: CreateAppMetricsOptions = {},
): AppMetrics {
  return new AppMetrics({
    collectDefault: options.collectDefault ?? (config ? !config.isTest : false),
    defaultLabels: options.defaultLabels ?? {
      service: 'api',
      env: config?.env ?? 'development',
    },
  });
}

/**
 * Records per-route HTTP throughput and latency histograms using normalized route templates.
 */
export function createMetricsMiddleware(metrics: AppMetrics): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const startNs = process.hrtime.bigint();

    res.on('finish', () => {
      const route = normalizeHttpRoute(req);
      if (route === '/metrics' || route === '/api/v1/metrics') {
        return;
      }

      const elapsedSeconds = Number(process.hrtime.bigint() - startNs) / 1_000_000_000;
      metrics.recordHttpRequest(req.method, route, res.statusCode, elapsedSeconds);
    });

    next();
  };
}

/**
 * Exposes Prometheus-compatible metrics on an internal or bearer-token-protected endpoint.
 */
export function createMetricsRouter(
  metrics: AppMetrics,
  options: CreateMetricsRouterOptions = {},
): Router {
  const router = Router();

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (options.token) {
        const authHeader = req.headers.authorization;
        const bearerToken =
          typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader)
            ? authHeader.replace(/^Bearer\s+/i, '').trim()
            : '';

        if (!bearerToken || !tokensMatch(options.token, bearerToken)) {
          next(AppError.unauthorized('Valid metrics bearer token is required'));
          return;
        }
      }

      const payload = await metrics.renderPrometheusMetrics();
      res.setHeader('Content-Type', metrics.contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).send(payload);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
