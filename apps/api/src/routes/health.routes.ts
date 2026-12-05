import { Router, type Request, type Response } from 'express';
import type { ApiErrorResponse, ApiSuccessResponse } from '@trello/types';
import { checkDatabaseReadiness } from '../database/index.js';
import { getRequestId } from '../middleware/request-id.js';
import type { AppMetrics } from '../observability/metrics.js';
import { AppError, buildErrorResponse } from '../utils/errors.js';

export interface HealthCheckData {
  service: 'api';
  status: 'ok';
  uptime: number;
  timestamp: string;
}

export interface ReadinessCheckData {
  service: 'api';
  status: 'ready';
  checks: {
    database: 'up';
  };
  timestamp: string;
}

export interface HealthRouterOptions {
  checkDatabaseReadiness?: () => Promise<boolean>;
  metrics?: AppMetrics;
}

/**
 * Builds the health and readiness router without exposing internal infrastructure details.
 */
export function createHealthRouter(options: HealthRouterOptions = {}): Router {
  const router = Router();
  const isDatabaseReady = options.checkDatabaseReadiness ?? (() => checkDatabaseReadiness());

  router.get('/', (_req: Request, res: Response<ApiSuccessResponse<HealthCheckData>>) => {
    res.status(200).json({
      success: true,
      data: {
        service: 'api',
        status: 'ok',
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  });

  router.get(
    '/ready',
    async (
      req: Request,
      res: Response<ApiSuccessResponse<ReadinessCheckData> | ApiErrorResponse>,
    ) => {
      let ready = false;

      try {
        ready = await isDatabaseReady();
      } catch {
        ready = false;
      }

      options.metrics?.setDatabaseReady(ready);

      if (!ready) {
        const requestId = getRequestId(req, res);
        req.log?.warn({ requestId, check: 'database' }, 'Readiness check failed');

        const unavailableError = AppError.serviceUnavailable('Service is not ready', [
          {
            field: 'database',
            message: 'Database connection is unavailable',
            code: 'DATABASE_UNAVAILABLE',
          },
        ]);

        res.status(503).json(buildErrorResponse(unavailableError, requestId));
        return;
      }

      res.status(200).json({
        success: true,
        data: {
          service: 'api',
          status: 'ready',
          checks: {
            database: 'up',
          },
          timestamp: new Date().toISOString(),
        },
      });
    },
  );

  return router;
}
