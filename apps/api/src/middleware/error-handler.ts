import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { createSilentLogger } from '../config/logger.js';
import { buildErrorResponse, normalizeError } from '../utils/errors.js';
import { getRequestId, RESPONSE_REQUEST_ID_HEADER } from './request-id.js';

/**
 * Centralized Express error handler returning sanitized @trello/types ApiErrorResponse payloads.
 */
export function createErrorHandlerMiddleware(
  fallbackLogger: Logger = createSilentLogger(),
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

    // When pino-http is not mounted (e.g. isolated middleware tests), log via fallback logger.
    if (!req.log) {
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
    }

    res.status(appError.statusCode).json(buildErrorResponse(appError, requestId));
  };
}
