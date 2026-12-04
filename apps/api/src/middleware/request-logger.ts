import type { IncomingMessage, IncomingHttpHeaders, ServerResponse } from 'node:http';
import type { RequestHandler } from 'express';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { serializeError } from '../config/logger.js';
import { resolveRequestId } from './request-id.js';

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'proxy-authorization',
]);

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'access_token',
  'refresh_token',
  'password',
  'secret',
  'api_key',
  'apikey',
  'jwt',
]);

/**
 * Redacts sensitive headers before request metadata reaches structured logs.
 */
export function sanitizeHeaders(headers: IncomingHttpHeaders): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(headers)) {
    if (SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Redacts sensitive query parameters from URLs before logging.
 */
export function sanitizeUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) {
    return rawUrl;
  }

  const queryIndex = rawUrl.indexOf('?');
  if (queryIndex === -1) {
    return rawUrl;
  }

  const path = rawUrl.slice(0, queryIndex);
  const searchParams = new URLSearchParams(rawUrl.slice(queryIndex + 1));

  for (const key of searchParams.keys()) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      searchParams.set(key, '[REDACTED]');
    }
  }

  const serializedQuery = searchParams.toString();
  return serializedQuery.length > 0 ? `${path}?${serializedQuery}` : path;
}

/**
 * Creates structured HTTP request logging middleware backed by Pino.
 */
export function createRequestLoggerMiddleware(logger: Logger): RequestHandler {
  const httpLogger = pinoHttp({
    logger,
    wrapSerializers: false,
    genReqId: (req: IncomingMessage) =>
      typeof req.id === 'string' && req.id.length > 0 ? req.id : resolveRequestId(req),
    customAttributeKeys: {
      reqId: 'requestId',
    },
    customProps: (req: IncomingMessage) => ({
      requestId: typeof req.id === 'string' ? req.id : undefined,
    }),
    customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) => {
      if (err || res.statusCode >= 500) {
        return 'error';
      }
      if (res.statusCode >= 400) {
        return 'warn';
      }
      return 'info';
    },
    serializers: {
      req: (req: IncomingMessage) => ({
        id: req.id,
        method: req.method,
        url: sanitizeUrl(req.url),
        remoteAddress: req.socket?.remoteAddress,
        headers: sanitizeHeaders(req.headers),
      }),
      res: (res: ServerResponse) => ({
        statusCode: res.statusCode,
      }),
      err: serializeError,
    },
  });

  return httpLogger as unknown as RequestHandler;
}
