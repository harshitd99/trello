export {
  NotificationModel,
  notificationSchema,
  toPublicNotification,
  type NotificationDocument,
  type NotificationLeanDocument,
  type NotificationSchemaFields,
} from './notification.model.js';
export {
  MongooseNotificationRepository,
  type CreateNotificationRecordInput,
  type NotificationRepository,
} from './notification.repository.js';
export {
  NotificationService,
  type NotificationServiceDependencies,
} from './notification.service.js';
export { NotificationController } from './notification.controller.js';
export {
  createNotificationModule,
  type CreateNotificationRouterOptions,
  type NotificationModuleOptions,
  type NotificationRouterBundle,
} from './notification.routes.js';
