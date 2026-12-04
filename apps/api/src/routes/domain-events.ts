import type { Logger } from 'pino';
import type { ActivityEntityType, ActivityType, NotificationType } from '@trello/types';
import type { ActivityService } from '../modules/activity/activity.service.js';
import type { CreateNotificationRecordInput } from '../modules/notifications/notification.repository.js';
import type { NotificationService } from '../modules/notifications/notification.service.js';

export interface DomainEventNotificationIntent {
  recipientIds: readonly string[];
  type: NotificationType;
  title: string;
  message: string;
}

export interface DomainEventPayload {
  type: ActivityType;
  actorId: string;
  organizationId: string;
  boardId?: string | null;
  listId?: string | null;
  cardId?: string | null;
  entityType: ActivityEntityType;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  notifications?: readonly DomainEventNotificationIntent[];
}

export type DomainEventHandler = (event: DomainEventPayload) => Promise<void>;

export interface CreateDomainEventHandlerOptions {
  activityService?: ActivityService;
  notificationService?: NotificationService;
  logger?: Logger;
}

export function createDomainEventHandler(
  options: CreateDomainEventHandlerOptions,
): DomainEventHandler {
  const { activityService, notificationService, logger } = options;

  return async (event: DomainEventPayload): Promise<void> => {
    if (activityService) {
      await activityService.recordActivity({
        organizationId: event.organizationId,
        boardId: event.boardId ?? null,
        listId: event.listId ?? null,
        cardId: event.cardId ?? null,
        actorId: event.actorId,
        type: event.type,
        entityType: event.entityType,
        entityId: event.entityId,
        summary: event.summary,
        metadata: event.metadata,
      });
    }

    if (notificationService && event.notifications && event.notifications.length > 0) {
      const inputs: CreateNotificationRecordInput[] = [];
      for (const intent of event.notifications) {
        for (const recipientId of intent.recipientIds) {
          inputs.push({
            recipientId,
            actorId: event.actorId,
            organizationId: event.organizationId,
            boardId: event.boardId ?? null,
            cardId: event.cardId ?? null,
            type: intent.type,
            title: intent.title,
            message: intent.message,
          });
        }
      }

      if (inputs.length > 0) {
        try {
          await notificationService.dispatchNotifications(inputs);
        } catch (error) {
          logger?.warn({ err: error, type: event.type }, 'Domain notification dispatch failed');
        }
      }
    }
  };
}
