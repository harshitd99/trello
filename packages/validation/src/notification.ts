import { z } from 'zod';
import { booleanQuerySchema, idSchema, paginationQuerySchema } from './common.js';

export const notificationIdParamsSchema = z.object({
  notificationId: idSchema,
});

export const listNotificationsQuerySchema = paginationQuerySchema.extend({
  unreadOnly: booleanQuerySchema.optional(),
});

export type NotificationIdParams = z.infer<typeof notificationIdParamsSchema>;
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
