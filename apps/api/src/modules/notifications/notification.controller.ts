import type { NextFunction, Request, Response } from 'express';
import '../../types/express.js';
import type {
  ApiSuccessResponse,
  Notification,
  NotificationUnreadCount,
  PaginatedApiResponse,
} from '@trello/types';
import type { ListNotificationsQuery, NotificationIdParams } from '@trello/validation';
import type { NotificationService } from './notification.service.js';

export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  listMine = async (
    req: Request,
    res: Response<PaginatedApiResponse<Notification>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const query = (res.locals.validated?.query ?? {
        page: 1,
        limit: 20,
      }) as ListNotificationsQuery;

      const result = await this.notificationService.listMyNotifications(req.user, query);

      res.status(200).json({
        success: true,
        data: result.items,
        meta: result.meta,
      });
    } catch (error) {
      next(error);
    }
  };

  unreadCount = async (
    req: Request,
    res: Response<ApiSuccessResponse<NotificationUnreadCount>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.notificationService.getUnreadCount(req.user);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  markAsRead = async (
    req: Request,
    res: Response<ApiSuccessResponse<Notification>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { notificationId } = req.params as unknown as NotificationIdParams;
      const result = await this.notificationService.markAsRead(req.user, notificationId);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  markAllAsRead = async (
    req: Request,
    res: Response<ApiSuccessResponse<{ modifiedCount: number }>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const result = await this.notificationService.markAllAsRead(req.user);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };

  remove = async (
    req: Request,
    res: Response<ApiSuccessResponse<{ deleted: true; id: string }>>,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { notificationId } = req.params as unknown as NotificationIdParams;
      const result = await this.notificationService.deleteNotification(req.user, notificationId);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      next(error);
    }
  };
}
