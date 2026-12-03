import cors from 'cors';
import type { RequestHandler } from 'express';
import type { CorsConfig } from '@trello/config';

/**
 * Creates CORS middleware restricted to validated configured origins.
 */
export function createCorsMiddleware(corsConfig: CorsConfig): RequestHandler {
  return cors({
    origin: corsConfig.origins.length > 0 ? [...corsConfig.origins] : false,
    credentials: corsConfig.credentials,
  });
}
