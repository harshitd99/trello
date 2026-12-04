import type { NextFunction, Request, RequestHandler, Response } from 'express';
import '../../types/express.js';
import { AppError } from '../../utils/errors.js';
import type { AuthService } from './auth.service.js';

const BEARER_HEADER_REGEX = /^Bearer\s+(\S+)$/i;

/**
 * Extracts a Bearer token from an Authorization header value.
 */
export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }

  const match = BEARER_HEADER_REGEX.exec(authorizationHeader.trim());
  if (!match || !match[1]) {
    return null;
  }

  return match[1];
}

/**
 * Express middleware that authenticates requests using a Bearer JWT access token
 * and attaches the resolved active user to `req.user`.
 */
export function createAuthenticateMiddleware(authService: AuthService): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        throw AppError.unauthorized('Authentication required');
      }

      req.user = await authService.verifyAccessToken(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}
