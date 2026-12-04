import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type { ActivityDto, PaginatedApiResponse } from '@trello/types';
import type {
  BoardIdParams,
  CardIdParams,
  ListActivityQuery,
  OrganizationIdParams,
} from '@trello/validation';
import type { ActivityService } from './activity.service.js';

export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  listByOrganization = async (
    req: Request,
    res: Response<PaginatedApiResponse<ActivityDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { organizationId } = req.params as unknown as OrganizationIdParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListActivityQuery;

      const result = await this.activityService.listOrganizationActivity(
        req.user,
        organizationId,
        query,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result.items,
        meta: result.meta,
      });
    } catch (error) {
      next(error);
    }
  };

  listByBoard = async (
    req: Request,
    res: Response<PaginatedApiResponse<ActivityDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { boardId } = req.params as unknown as BoardIdParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListActivityQuery;

      const result = await this.activityService.listBoardActivity(
        req.user,
        boardId,
        query,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result.items,
        meta: result.meta,
      });
    } catch (error) {
      next(error);
    }
  };

  listByCard = async (
    req: Request,
    res: Response<PaginatedApiResponse<ActivityDto>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { cardId } = req.params as unknown as CardIdParams;
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListActivityQuery;

      const result = await this.activityService.listCardActivity(
        req.user,
        cardId,
        query,
        req.authorization,
      );

      res.status(200).json({
        success: true,
        data: result.items,
        meta: result.meta,
      });
    } catch (error) {
      next(error);
    }
  };
}
