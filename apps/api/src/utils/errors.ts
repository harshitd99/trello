import type { ApiError, ApiErrorCode, ApiErrorDetail, ApiErrorResponse } from '@trello/types';
import { ZodError } from 'zod';

export interface AppErrorOptions {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
  details?: ApiErrorDetail[];
  isOperational?: boolean;
  cause?: unknown;
}

/**
 * Operational application error aligned with the shared ApiError contract.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ApiErrorCode;
  readonly details?: ApiErrorDetail[];
  readonly isOperational: boolean;

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = 'AppError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
  }

  static badRequest(message = 'Bad request', details?: ApiErrorDetail[]): AppError {
    return new AppError({ statusCode: 400, code: 'BAD_REQUEST', message, details });
  }

  static validation(message = 'Validation failed', details?: ApiErrorDetail[]): AppError {
    return new AppError({ statusCode: 400, code: 'VALIDATION_ERROR', message, details });
  }

  static unauthorized(message = 'Unauthorized'): AppError {
    return new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message });
  }

  static forbidden(message = 'Forbidden'): AppError {
    return new AppError({ statusCode: 403, code: 'FORBIDDEN', message });
  }

  static notFound(message = 'Resource not found'): AppError {
    return new AppError({ statusCode: 404, code: 'NOT_FOUND', message });
  }

  static conflict(message = 'Conflict', details?: ApiErrorDetail[]): AppError {
    return new AppError({ statusCode: 409, code: 'CONFLICT', message, details });
  }

  static rateLimited(message = 'Too many requests, please try again later'): AppError {
    return new AppError({ statusCode: 429, code: 'RATE_LIMIT_EXCEEDED', message });
  }

  static serviceUnavailable(
    message = 'Service temporarily unavailable',
    details?: ApiErrorDetail[],
  ): AppError {
    return new AppError({ statusCode: 503, code: 'INTERNAL_ERROR', message, details });
  }

  static internal(message = 'Internal server error', cause?: unknown): AppError {
    return new AppError({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message,
      isOperational: false,
      cause,
    });
  }
}

export function mapZodIssues(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => {
    const field = issue.path.length > 0 ? issue.path.join('.') : undefined;
    return {
      ...(field ? { field } : {}),
      message: issue.message,
      code: issue.code,
    };
  });
}

function getErrorProp(error: unknown, key: string): unknown {
  if (typeof error === 'object' && error !== null && key in error) {
    return (error as Record<string, unknown>)[key];
  }
  return undefined;
}

function isJsonSyntaxError(error: unknown): boolean {
  if (!(error instanceof SyntaxError)) {
    return false;
  }
  const status = getErrorProp(error, 'status');
  const type = getErrorProp(error, 'type');
  return status === 400 || type === 'entity.parse.failed';
}

function isPayloadTooLargeError(error: unknown): boolean {
  const status = getErrorProp(error, 'status');
  const type = getErrorProp(error, 'type');
  return status === 413 || type === 'entity.too.large';
}

/**
 * Converts any thrown value into a safe, normalized AppError without leaking internal details.
 */
export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof ZodError) {
    return AppError.validation('Validation failed', mapZodIssues(error));
  }

  if (isJsonSyntaxError(error)) {
    return AppError.badRequest('Invalid JSON request body');
  }

  if (isPayloadTooLargeError(error)) {
    return new AppError({
      statusCode: 413,
      code: 'BAD_REQUEST',
      message: 'Request payload is too large',
    });
  }

  return AppError.internal('Internal server error', error);
}

/**
 * Formats an AppError into the shared @trello/types ApiErrorResponse envelope.
 */
export function buildErrorResponse(error: AppError, requestId?: string): ApiErrorResponse {
  const safeMessage =
    !error.isOperational && error.statusCode >= 500 ? 'Internal server error' : error.message;

  const apiError: ApiError = {
    code: error.code,
    message: safeMessage,
    ...(error.details && error.details.length > 0 ? { details: error.details } : {}),
    ...(requestId ? { requestId } : {}),
  };

  return {
    success: false,
    error: apiError,
  };
}
