import type { Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { AppMetrics, RateLimiterKind } from '../observability/metrics.js';
import { AppError, buildErrorResponse } from '../utils/errors.js';
import { getRequestId } from './request-id.js';

export interface RateLimitMiddlewareOptions {
  windowMs?: number;
  limit?: number;
  skip?: (req: Request) => boolean;
  metrics?: AppMetrics;
  limiterName?: RateLimiterKind;
}

const DEFAULT_WINDOW_MS = 60 * 1000;
const DEFAULT_LIMIT = 100;
const DEFAULT_AUTH_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_AUTH_LIMIT = 20;
const HEALTH_PATHS = new Set([
  '/health',
  '/health/ready',
  '/api/v1/health',
  '/api/v1/health/ready',
  '/metrics',
  '/api/v1/metrics',
]);

/**
 * Creates API rate limiting middleware returning standardized ApiErrorResponse payloads.
 */
export function createRateLimitMiddleware(
  options: RateLimitMiddlewareOptions = {},
): RequestHandler {
  const limiterName: RateLimiterKind = options.limiterName ?? 'api';

  return rateLimit({
    windowMs: options.windowMs ?? DEFAULT_WINDOW_MS,
    limit: options.limit ?? DEFAULT_LIMIT,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: options.skip ?? ((req: Request) => HEALTH_PATHS.has(req.path)),
    handler: (req: Request, res: Response) => {
      const requestId = getRequestId(req, res);
      options.metrics?.recordRateLimitHit(limiterName);
      req.log?.warn(
        { requestId, limiter: limiterName, path: req.path, method: req.method },
        'API rate limit exceeded',
      );
      res.status(429).json(buildErrorResponse(AppError.rateLimited(), requestId));
    },
  });
}

/**
 * Creates stricter rate limiting middleware for authentication endpoints
 * (registration, login, token refresh).
 */
export function createAuthRateLimitMiddleware(
  options: RateLimitMiddlewareOptions = {},
): RequestHandler {
  const limiterName: RateLimiterKind = options.limiterName ?? 'auth';

  return rateLimit({
    windowMs: options.windowMs ?? DEFAULT_AUTH_WINDOW_MS,
    limit: options.limit ?? DEFAULT_AUTH_LIMIT,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(options.skip ? { skip: options.skip } : {}),
    handler: (req: Request, res: Response) => {
      const requestId = getRequestId(req, res);
      options.metrics?.recordRateLimitHit(limiterName);
      req.log?.warn(
        { requestId, limiter: limiterName, path: req.path, method: req.method },
        'Authentication rate limit exceeded',
      );
      res
        .status(429)
        .json(
          buildErrorResponse(
            AppError.rateLimited('Too many authentication attempts, please try again later'),
            requestId,
          ),
        );
    },
  });
}
