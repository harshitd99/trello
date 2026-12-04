import { Router, type RequestHandler } from 'express';
import type { Logger } from 'pino';
import { listNotificationsQuerySchema, notificationIdParamsSchema } from '@trello/validation';
import { validateRequest } from '../../middleware/index.js';
import { NotificationController } from './notification.controller.js';
import {
  MongooseNotificationRepository,
  type NotificationRepository,
} from './notification.repository.js';
import { NotificationService } from './notification.service.js';

export interface NotificationModuleOptions {
  notificationRepository?: NotificationRepository;
  notificationService?: NotificationService;
}

export interface CreateNotificationRouterOptions extends NotificationModuleOptions {
  authenticate: RequestHandler;
  logger?: Logger;
}

export interface NotificationRouterBundle {
  router: Router;
  notificationService: NotificationService;
  notificationRepository: NotificationRepository;
}

export function createNotificationModule(
  options: CreateNotificationRouterOptions,
): NotificationRouterBundle {
  const notificationRepository =
    options.notificationRepository ?? new MongooseNotificationRepository();

  const notificationService =
    options.notificationService ??
    new NotificationService({
      notificationRepository,
      logger: options.logger,
    });

  const controller = new NotificationController(notificationService);
  const { authenticate } = options;

  const router = Router();
  router.get(
    '/',
    authenticate,
    validateRequest({ query: listNotificationsQuerySchema }),
    controller.listMine,
  );
  router.get('/unread-count', authenticate, controller.unreadCount);
  router.patch('/read-all', authenticate, controller.markAllAsRead);
  router.patch(
    '/:notificationId/read',
    authenticate,
    validateRequest({ params: notificationIdParamsSchema }),
    controller.markAsRead,
  );
  router.delete(
    '/:notificationId',
    authenticate,
    validateRequest({ params: notificationIdParamsSchema }),
    controller.remove,
  );

  return {
    router,
    notificationService,
    notificationRepository,
  };
}
