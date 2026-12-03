import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Request, RequestHandler, Response } from 'express';

export const REQUEST_ID_HEADER = 'x-request-id';
export const RESPONSE_REQUEST_ID_HEADER = 'X-Request-Id';

const VALID_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,128}$/;

/**
 * Extracts a validated incoming request ID or generates a fresh UUIDv4.
 */
export function resolveRequestId(req: IncomingMessage): string {
  const rawHeader = req.headers[REQUEST_ID_HEADER];
  const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

  if (typeof candidate === 'string' && VALID_REQUEST_ID_REGEX.test(candidate)) {
    return candidate;
  }

  return randomUUID();
}

/**
 * Retrieves the active request ID from response locals or the request object.
 */
export function getRequestId(req: IncomingMessage, res?: Response): string | undefined {
  const localId: unknown = res?.locals?.requestId;
  if (typeof localId === 'string' && localId.length > 0) {
    return localId;
  }

  if (typeof req.id === 'string' && req.id.length > 0) {
    return req.id;
  }

  return undefined;
}

/**
 * Assigns a deterministic/traceable request ID to each request and echoes it in X-Request-Id.
 */
export function createRequestIdMiddleware(): RequestHandler {
  return (req: Request, res: Response, next) => {
    const requestId = resolveRequestId(req);
    req.id = requestId;
    res.locals.requestId = requestId;
    res.setHeader(RESPONSE_REQUEST_ID_HEADER, requestId);
    next();
  };
}
