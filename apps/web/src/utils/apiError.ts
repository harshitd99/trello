import { isAxiosError } from 'axios';
import type { ApiErrorCode, ApiErrorDetail, ApiErrorResponse } from '@trello/types';

export type NormalizedErrorCode =
  ApiErrorCode | 'UNPROCESSABLE_ENTITY' | 'NETWORK_ERROR' | 'TIMEOUT_ERROR' | 'UNKNOWN_ERROR';

export interface ApiClientErrorOptions {
  status: number | null;
  code: NormalizedErrorCode;
  message: string;
  details?: ApiErrorDetail[];
  requestId?: string;
  isNetworkError?: boolean;
  cause?: unknown;
}

const SAFE_STATUS_MESSAGES: Record<number, string> = {
  400: 'Please check your input and try again.',
  401: 'Your session is invalid or has expired. Please sign in again.',
  403: 'You do not have permission to perform this action.',
  404: 'The requested resource could not be found.',
  409: 'This record conflicts with an existing account or resource.',
  422: 'The submitted data could not be processed. Please review the highlighted fields.',
  429: 'Too many requests. Please wait a moment and try again.',
};

const INTERNAL_SERVER_ERROR_MESSAGE =
  'Something went wrong on our end. Please try again in a moment.';
const NETWORK_UNAVAILABLE_MESSAGE =
  'Unable to reach the server. Please check your connection and try again.';
const TIMEOUT_MESSAGE = 'The request timed out. Please try again.';
const UNKNOWN_ERROR_MESSAGE = 'An unexpected error occurred. Please try again.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseApiErrorResponse(data: unknown): ApiErrorResponse['error'] | null {
  if (!isRecord(data) || data.success !== false || !isRecord(data.error)) {
    return null;
  }

  const rawError = data.error;
  if (typeof rawError.code !== 'string' || typeof rawError.message !== 'string') {
    return null;
  }

  const details: ApiErrorDetail[] = [];
  if (Array.isArray(rawError.details)) {
    for (const item of rawError.details) {
      if (isRecord(item) && typeof item.message === 'string') {
        details.push({
          ...(typeof item.field === 'string' ? { field: item.field } : {}),
          message: item.message,
          ...(typeof item.code === 'string' ? { code: item.code } : {}),
        });
      }
    }
  }

  return {
    code: rawError.code as ApiErrorCode,
    message: rawError.message,
    ...(details.length > 0 ? { details } : {}),
    ...(typeof rawError.requestId === 'string' ? { requestId: rawError.requestId } : {}),
  };
}

function defaultCodeForStatus(status: number): NormalizedErrorCode {
  switch (status) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 422:
      return 'UNPROCESSABLE_ENTITY';
    case 429:
      return 'RATE_LIMIT_EXCEEDED';
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN_ERROR';
  }
}

export function buildFieldErrorMap(details: readonly ApiErrorDetail[]): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const detail of details) {
    if (detail.field && !(detail.field in fieldErrors)) {
      fieldErrors[detail.field] = detail.message;
    }
  }
  return fieldErrors;
}

/**
 * Normalized frontend representation of API and network errors.
 * Never surfaces raw server stack traces, database errors, or internal 5xx details.
 */
export class ApiClientError extends Error {
  readonly status: number | null;
  readonly code: NormalizedErrorCode;
  readonly details: readonly ApiErrorDetail[];
  readonly fieldErrors: Readonly<Record<string, string>>;
  readonly requestId?: string;
  readonly isNetworkError: boolean;

  constructor(options: ApiClientErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = 'ApiClientError';
    this.status = options.status;
    this.code = options.code;
    this.details = options.details ?? [];
    this.fieldErrors = buildFieldErrorMap(this.details);
    this.requestId = options.requestId;
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function normalizeApiError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }

  if (isAxiosError(error)) {
    const status = error.response?.status ?? null;

    if (status === null) {
      const isTimeout =
        error.code === 'ECONNABORTED' ||
        error.code === 'ETIMEDOUT' ||
        error.message.toLowerCase().includes('timeout');

      return new ApiClientError({
        status: null,
        code: isTimeout ? 'TIMEOUT_ERROR' : 'NETWORK_ERROR',
        message: isTimeout ? TIMEOUT_MESSAGE : NETWORK_UNAVAILABLE_MESSAGE,
        isNetworkError: true,
        cause: error,
      });
    }

    const parsedError = parseApiErrorResponse(error.response?.data);
    const isServerError = status >= 500;

    if (isServerError) {
      return new ApiClientError({
        status,
        code: 'INTERNAL_ERROR',
        message: INTERNAL_SERVER_ERROR_MESSAGE,
        requestId: parsedError?.requestId,
        cause: error,
      });
    }

    const fallbackMessage = SAFE_STATUS_MESSAGES[status] ?? UNKNOWN_ERROR_MESSAGE;
    const safeMessage =
      parsedError && parsedError.message.trim().length > 0 ? parsedError.message : fallbackMessage;

    return new ApiClientError({
      status,
      code: parsedError?.code ?? defaultCodeForStatus(status),
      message: safeMessage,
      details: parsedError?.details,
      requestId: parsedError?.requestId,
      cause: error,
    });
  }

  return new ApiClientError({
    status: null,
    code: 'UNKNOWN_ERROR',
    message: UNKNOWN_ERROR_MESSAGE,
    cause: error,
  });
}
