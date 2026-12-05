import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { createSilentLogger } from '../config/logger.js';
import type { ErrorTracker } from '../observability/error-tracker.js';
import { buildErrorResponse, normalizeError } from '../utils/errors.js';
import { getRequestId, RESPONSE_REQUEST_ID_HEADER } from './request-id.js';

/**
 * Centralized Express error handler returning sanitized @trello/types ApiErrorResponse payloads.
 */
export function createErrorHandlerMiddleware(
  fallbackLogger: Logger = createSilentLogger(),
  errorTracker?: ErrorTracker,
): ErrorRequestHandler {
  return (err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const appError = normalizeError(err);
    const requestId = getRequestId(req, res);

    if (requestId && !res.getHeader(RESPONSE_REQUEST_ID_HEADER)) {
      res.setHeader(RESPONSE_REQUEST_ID_HEADER, requestId);
    }

    const errorForLog = err instanceof Error ? err : appError;
    res.err = errorForLog;
    res.locals.errorCode = appError.code;

    const routeObj = req.route as { path?: unknown } | undefined;
    const normalizedRoute =
      typeof routeObj?.path === 'string'
        ? `${req.baseUrl || ''}${routeObj.path === '/' && req.baseUrl ? '' : routeObj.path}`
        : req.path;

    if (errorTracker && (appError.statusCode >= 500 || !appError.isOperational)) {
      errorTracker.captureException(errorForLog, {
        requestId,
        route: normalizedRoute,
        method: req.method,
        userId: req.user?.id,
        statusCode: appError.statusCode,
        code: appError.code,
        isOperational: appError.isOperational,
        source: 'api',
      });
    } else if (!req.log) {
      // When pino-http is not mounted (e.g. isolated middleware tests), log via fallback logger.
      if (appError.statusCode >= 500) {
        fallbackLogger.error(
          { err: errorForLog, requestId, statusCode: appError.statusCode, code: appError.code },
          'Unhandled server error',
        );
      } else {
        fallbackLogger.warn(
          { requestId, statusCode: appError.statusCode, code: appError.code },
          appError.message,
        );
      }
    } else if (appError.statusCode >= 500) {
      req.log.error(
        { err: errorForLog, requestId, statusCode: appError.statusCode, code: appError.code },
        'Unhandled server error',
      );
    }

    res.status(appError.statusCode).json(buildErrorResponse(appError, requestId));
  };
}
