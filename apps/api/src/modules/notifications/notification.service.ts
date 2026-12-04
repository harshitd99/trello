import type { Logger } from 'pino';
import type { Notification, NotificationUnreadCount, PaginatedResult } from '@trello/types';
import type { ListNotificationsQuery } from '@trello/validation';
import type { AuthorizationActor } from '../../authorization/index.js';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type {
  CreateNotificationRecordInput,
  NotificationRepository,
} from './notification.repository.js';

export interface NotificationServiceDependencies {
  notificationRepository: NotificationRepository;
  logger?: Logger;
}

function assertActor(actor: AuthorizationActor | null | undefined): AuthorizationActor {
  if (!actor || !actor.id || actor.status !== 'active') {
    throw AppError.unauthorized('Authentication required');
  }
  return actor;
}

export class NotificationService {
  private readonly notificationRepository: NotificationRepository;
  private readonly logger: Logger;

  constructor(deps: NotificationServiceDependencies) {
    this.notificationRepository = deps.notificationRepository;
    this.logger = deps.logger ?? createSilentLogger();
  }

  async dispatchNotifications(
    inputs: readonly CreateNotificationRecordInput[],
  ): Promise<Notification[]> {
    const seen = new Set<string>();
    const filtered: CreateNotificationRecordInput[] = [];

    for (const input of inputs) {
      if (!input.recipientId || input.recipientId === input.actorId) {
        continue;
      }
      const dedupeKey = `${input.recipientId}:${input.type}:${input.cardId ?? input.boardId ?? input.organizationId ?? ''}`;
      if (seen.has(dedupeKey)) {
        continue;
      }
      seen.add(dedupeKey);
      filtered.push(input);
    }

    if (filtered.length === 0) {
      return [];
    }

    try {
      return await this.notificationRepository.createNotifications(filtered);
    } catch (error) {
      this.logger.warn(
        {
          err: error,
          count: filtered.length,
        },
        'Failed to dispatch user notifications',
      );
      return [];
    }
  }

  async listMyNotifications(
    actor: AuthorizationActor | null | undefined,
    query: Partial<ListNotificationsQuery> = {},
  ): Promise<PaginatedResult<Notification>> {
    const activeActor = assertActor(actor);
    return this.notificationRepository.listByRecipient(activeActor.id, query);
  }

  async getUnreadCount(
    actor: AuthorizationActor | null | undefined,
  ): Promise<NotificationUnreadCount> {
    const activeActor = assertActor(actor);
    const unreadCount = await this.notificationRepository.countUnread(activeActor.id);
    return { unreadCount };
  }

  async markAsRead(
    actor: AuthorizationActor | null | undefined,
    notificationId: string,
  ): Promise<Notification> {
    const activeActor = assertActor(actor);
    const existing = await this.notificationRepository.findById(notificationId);
    if (!existing) {
      throw AppError.notFound('Notification not found');
    }

    if (existing.recipientId !== activeActor.id) {
      this.logger.warn(
        { actorId: activeActor.id, recipientId: existing.recipientId, notificationId },
        'Authorization denied: cannot mark another user notification as read',
      );
      throw AppError.forbidden('Forbidden');
    }

    if (existing.isRead) {
      return existing;
    }

    const updated = await this.notificationRepository.markAsRead(notificationId, activeActor.id);
    if (!updated) {
      throw AppError.notFound('Notification not found');
    }

    return updated;
  }

  async markAllAsRead(
    actor: AuthorizationActor | null | undefined,
  ): Promise<{ modifiedCount: number }> {
    const activeActor = assertActor(actor);
    const modifiedCount = await this.notificationRepository.markAllAsRead(activeActor.id);
    return { modifiedCount };
  }

  async deleteNotification(
    actor: AuthorizationActor | null | undefined,
    notificationId: string,
  ): Promise<{ deleted: true; id: string }> {
    const activeActor = assertActor(actor);
    const existing = await this.notificationRepository.findById(notificationId);
    if (!existing) {
      throw AppError.notFound('Notification not found');
    }

    if (existing.recipientId !== activeActor.id) {
      this.logger.warn(
        { actorId: activeActor.id, recipientId: existing.recipientId, notificationId },
        'Authorization denied: cannot delete another user notification',
      );
      throw AppError.forbidden('Forbidden');
    }

    const deleted = await this.notificationRepository.deleteNotification(
      notificationId,
      activeActor.id,
    );
    if (!deleted) {
      throw AppError.notFound('Notification not found');
    }

    return { deleted: true, id: notificationId };
  }
}
