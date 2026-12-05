import express, { Router, type NextFunction, type Request, type Response } from 'express';
import type { ApiSuccessResponse } from '@trello/types';
import { clientErrorReportSchema, type ClientErrorReportInput } from '@trello/validation';
import {
  createRateLimitMiddleware,
  validateRequest,
  type RateLimitMiddlewareOptions,
} from '../middleware/index.js';
import { getRequestId } from '../middleware/request-id.js';
import {
  sanitizeTelemetryText,
  type AppMetrics,
  type ErrorTracker,
} from '../observability/index.js';
import { AppError } from '../utils/errors.js';

export interface TelemetryAcceptedData {
  accepted: true;
  fingerprint: string;
}

export interface CreateTelemetryRouterOptions {
  errorTracker: ErrorTracker;
  metrics?: AppMetrics;
  rateLimit?: RateLimitMiddlewareOptions;
}

const TELEMETRY_WINDOW_MS = 60_000;
const TELEMETRY_LIMIT = 30;
const TELEMETRY_MAX_BYTES = 16 * 1024;

/**
 * Receives sanitized client-side runtime errors (ErrorBoundary / window.onerror)
 * with a strict 16 KB body limit, schema validation, and tighter per-IP rate limiting.
 */
export function createTelemetryRouter(options: CreateTelemetryRouterOptions): Router {
  const router = Router();
  const telemetryJsonParser = express.json({ limit: TELEMETRY_MAX_BYTES });
  const telemetryLimiter = createRateLimitMiddleware({
    windowMs: TELEMETRY_WINDOW_MS,
    limit: TELEMETRY_LIMIT,
    limiterName: 'telemetry',
    metrics: options.metrics,
    ...options.rateLimit,
  });

  router.post(
    '/errors',
    telemetryLimiter,
    (req: Request, _res: Response, next: NextFunction) => {
      const rawLength = req.headers['content-length'];
      const contentLength = typeof rawLength === 'string' ? Number(rawLength) : NaN;
      if (Number.isFinite(contentLength) && contentLength > TELEMETRY_MAX_BYTES) {
        next(
          new AppError({
            statusCode: 413,
            code: 'BAD_REQUEST',
            message: 'Request payload is too large',
          }),
        );
        return;
      }
      next();
    },
    telemetryJsonParser,
    (req: Request, _res: Response, next: NextFunction) => {
      if (
        req.body !== undefined &&
        Buffer.byteLength(JSON.stringify(req.body), 'utf8') > TELEMETRY_MAX_BYTES
      ) {
        next(
          new AppError({
            statusCode: 413,
            code: 'BAD_REQUEST',
            message: 'Request payload is too large',
          }),
        );
        return;
      }
      next();
    },
    validateRequest({ body: clientErrorReportSchema }),
    (
      req: Request,
      res: Response<ApiSuccessResponse<TelemetryAcceptedData>>,
      next: NextFunction,
    ) => {
      try {
        const body = req.body as ClientErrorReportInput;
        const requestId = getRequestId(req, res);

        const sanitizedMessage = sanitizeTelemetryText(body.message);
        const sanitizedName = sanitizeTelemetryText(body.name ?? 'ClientRuntimeError').slice(
          0,
          120,
        );
        const sanitizedRoute = body.route
          ? sanitizeTelemetryText(body.route).slice(0, 256)
          : 'unknown';
        const sanitizedStack = body.componentStack
          ? sanitizeTelemetryText(body.componentStack).slice(0, 2000)
          : undefined;

        const clientError = new Error(sanitizedMessage);
        clientError.name = sanitizedName;

        const fingerprint = options.errorTracker.captureException(clientError, {
          requestId,
          route: sanitizedRoute,
          method: 'CLIENT',
          statusCode: 500,
          code: 'CLIENT_RUNTIME_ERROR',
          isOperational: false,
          source: 'client',
          metadata: {
            clientSource: body.source,
            ...(body.release ? { release: sanitizeTelemetryText(body.release).slice(0, 64) } : {}),
            ...(sanitizedStack ? { componentStack: sanitizedStack } : {}),
          },
        });

        res.status(202).json({
          success: true,
          data: {
            accepted: true,
            fingerprint,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
