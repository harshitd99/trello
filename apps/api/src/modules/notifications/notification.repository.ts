import mongoose from 'mongoose';
import type { Notification, NotificationType, PaginatedResult } from '@trello/types';
import type { ListNotificationsQuery } from '@trello/validation';
import { buildPaginationMeta } from '../../utils/pagination.js';
import {
  NotificationModel,
  toPublicNotification,
  type NotificationLeanDocument,
} from './notification.model.js';

export interface CreateNotificationRecordInput {
  recipientId: string;
  actorId?: string | null;
  organizationId?: string | null;
  boardId?: string | null;
  cardId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
}

export interface NotificationRepository {
  findById(notificationId: string): Promise<Notification | null>;
  createNotifications(inputs: readonly CreateNotificationRecordInput[]): Promise<Notification[]>;
  listByRecipient(
    recipientId: string,
    query?: Partial<ListNotificationsQuery>,
  ): Promise<PaginatedResult<Notification>>;
  countUnread(recipientId: string): Promise<number>;
  markAsRead(notificationId: string, recipientId: string): Promise<Notification | null>;
  markAllAsRead(recipientId: string): Promise<number>;
  deleteNotification(notificationId: string, recipientId: string): Promise<boolean>;
  deleteByCardId?(cardId: string): Promise<number>;
  deleteByBoardId?(boardId: string): Promise<number>;
  deleteByOrganizationId?(organizationId: string): Promise<number>;
  deleteByOrganizationAndUser?(organizationId: string, userId: string): Promise<number>;
  deleteByBoardAndUser?(boardId: string, userId: string): Promise<number>;
}

export class MongooseNotificationRepository implements NotificationRepository {
  async findById(notificationId: string): Promise<Notification | null> {
    if (!mongoose.isValidObjectId(notificationId)) {
      return null;
    }

    const doc = await NotificationModel.findById(notificationId)
      .lean<NotificationLeanDocument>()
      .exec();
    return doc ? toPublicNotification(doc) : null;
  }

  async createNotifications(
    inputs: readonly CreateNotificationRecordInput[],
  ): Promise<Notification[]> {
    const docs = inputs
      .filter((input) => mongoose.isValidObjectId(input.recipientId))
      .map((input) => ({
        recipientId: new mongoose.Types.ObjectId(input.recipientId),
        actorId:
          input.actorId && mongoose.isValidObjectId(input.actorId)
            ? new mongoose.Types.ObjectId(input.actorId)
            : null,
        organizationId:
          input.organizationId && mongoose.isValidObjectId(input.organizationId)
            ? new mongoose.Types.ObjectId(input.organizationId)
            : null,
        boardId:
          input.boardId && mongoose.isValidObjectId(input.boardId)
            ? new mongoose.Types.ObjectId(input.boardId)
            : null,
        cardId:
          input.cardId && mongoose.isValidObjectId(input.cardId)
            ? new mongoose.Types.ObjectId(input.cardId)
            : null,
        type: input.type,
        title: input.title.trim().slice(0, 140),
        message: input.message.trim().slice(0, 500),
        isRead: false,
        readAt: null,
      }));

    if (docs.length === 0) {
      return [];
    }

    const inserted = await NotificationModel.insertMany(docs);
    return inserted.map((doc) => toPublicNotification(doc));
  }

  async listByRecipient(
    recipientId: string,
    query: Partial<ListNotificationsQuery> = {},
  ): Promise<PaginatedResult<Notification>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    if (!mongoose.isValidObjectId(recipientId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const filter: Record<string, unknown> = {
      recipientId: new mongoose.Types.ObjectId(recipientId),
    };
    if (query.unreadOnly) {
      filter.isRead = false;
    }

    const skip = (page - 1) * limit;
    const dir = query.sortOrder === 'asc' ? 1 : -1;

    const [docs, total] = await Promise.all([
      NotificationModel.find(filter)
        .sort({ createdAt: dir, _id: dir })
        .skip(skip)
        .limit(limit)
        .lean<NotificationLeanDocument[]>()
        .exec(),
      NotificationModel.countDocuments(filter).exec(),
    ]);

    return {
      items: docs.map(toPublicNotification),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async countUnread(recipientId: string): Promise<number> {
    if (!mongoose.isValidObjectId(recipientId)) {
      return 0;
    }

    return NotificationModel.countDocuments({
      recipientId: new mongoose.Types.ObjectId(recipientId),
      isRead: false,
    }).exec();
  }

  async markAsRead(notificationId: string, recipientId: string): Promise<Notification | null> {
    if (!mongoose.isValidObjectId(notificationId) || !mongoose.isValidObjectId(recipientId)) {
      return null;
    }

    const updated = await NotificationModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(notificationId),
        recipientId: new mongoose.Types.ObjectId(recipientId),
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      },
      { new: true },
    )
      .lean<NotificationLeanDocument>()
      .exec();

    return updated ? toPublicNotification(updated) : null;
  }

  async markAllAsRead(recipientId: string): Promise<number> {
    if (!mongoose.isValidObjectId(recipientId)) {
      return 0;
    }

    const res = await NotificationModel.updateMany(
      {
        recipientId: new mongoose.Types.ObjectId(recipientId),
        isRead: false,
      },
      {
        $set: {
          isRead: true,
          readAt: new Date(),
        },
      },
    ).exec();

    return res.modifiedCount ?? 0;
  }

  async deleteNotification(notificationId: string, recipientId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(notificationId) || !mongoose.isValidObjectId(recipientId)) {
      return false;
    }

    const deleted = await NotificationModel.findOneAndDelete({
      _id: new mongoose.Types.ObjectId(notificationId),
      recipientId: new mongoose.Types.ObjectId(recipientId),
    })
      .lean<NotificationLeanDocument>()
      .exec();

    return Boolean(deleted);
  }

  async deleteByCardId(cardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(cardId)) {
      return 0;
    }
    const res = await NotificationModel.deleteMany({
      cardId: new mongoose.Types.ObjectId(cardId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId)) {
      return 0;
    }
    const res = await NotificationModel.deleteMany({
      boardId: new mongoose.Types.ObjectId(boardId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return 0;
    }
    const res = await NotificationModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByOrganizationAndUser(organizationId: string, userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId) || !mongoose.isValidObjectId(userId)) {
      return 0;
    }
    const res = await NotificationModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
      recipientId: new mongoose.Types.ObjectId(userId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByBoardAndUser(boardId: string, userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId) || !mongoose.isValidObjectId(userId)) {
      return 0;
    }
    const res = await NotificationModel.deleteMany({
      boardId: new mongoose.Types.ObjectId(boardId),
      recipientId: new mongoose.Types.ObjectId(userId),
    }).exec();
    return res.deletedCount ?? 0;
  }
}
