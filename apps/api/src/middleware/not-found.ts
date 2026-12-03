import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../utils/errors.js';

/**
 * Forwards unmatched routes as standardized 404 NOT_FOUND errors.
 */
export const notFoundMiddleware: RequestHandler = (
  _req: Request,
  _res: Response,
  next: NextFunction,
) => {
  next(AppError.notFound('Route not found'));
};
