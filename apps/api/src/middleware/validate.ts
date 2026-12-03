import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

export interface ValidationSchemas<TBody = unknown, TQuery = unknown, TParams = unknown> {
  body?: ZodType<TBody>;
  query?: ZodType<TQuery>;
  params?: ZodType<TParams>;
}

/**
 * Validates incoming request parts against Zod schemas (e.g. @trello/validation).
 * Forwards ZodError instances to the centralized error handler.
 */
export function validateRequest<TBody = unknown, TQuery = unknown, TParams = unknown>(
  schemas: ValidationSchemas<TBody, TQuery, TParams>,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const validated: {
        body?: TBody;
        query?: TQuery;
        params?: TParams;
      } = {};

      if (schemas.body) {
        const parsedBody = schemas.body.parse(req.body);
        req.body = parsedBody;
        validated.body = parsedBody;
      }

      if (schemas.params) {
        const parsedParams = schemas.params.parse(req.params);
        req.params = parsedParams as Request['params'];
        validated.params = parsedParams;
      }

      if (schemas.query) {
        // Express 5 defines req.query as a getter-only property; store coerced output on res.locals.
        validated.query = schemas.query.parse(req.query);
      }

      res.locals.validated = validated;
      next();
    } catch (error) {
      next(error);
    }
  };
}
