import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import { NOTIFICATION_TYPES, type Notification, type NotificationType } from '@trello/types';

export interface NotificationSchemaFields {
  recipientId: Types.ObjectId;
  actorId: Types.ObjectId | null;
  organizationId: Types.ObjectId | null;
  boardId: Types.ObjectId | null;
  cardId: Types.ObjectId | null;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NotificationDocument = HydratedDocument<NotificationSchemaFields>;

export interface NotificationLeanDocument {
  _id: Types.ObjectId | string;
  recipientId: Types.ObjectId | string;
  actorId?: Types.ObjectId | string | null;
  organizationId?: Types.ObjectId | string | null;
  boardId?: Types.ObjectId | string | null;
  cardId?: Types.ObjectId | string | null;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  readAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  for (const field of ['recipientId', 'actorId', 'organizationId', 'boardId', 'cardId']) {
    if (ret[field] !== undefined && ret[field] !== null) {
      ret[field] = String(ret[field]);
    }
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const notificationSchema = new Schema<NotificationSchemaFields>(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      default: null,
    },
    boardId: {
      type: Schema.Types.ObjectId,
      ref: 'Board',
      default: null,
    },
    cardId: {
      type: Schema.Types.ObjectId,
      ref: 'Card',
      default: null,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    isRead: {
      type: Boolean,
      required: true,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: false,
      transform: sanitizeJsonOutput,
    },
    toObject: {
      virtuals: false,
      transform: sanitizeJsonOutput,
    },
  },
);

notificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ recipientId: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ organizationId: 1, boardId: 1 });
notificationSchema.index({ cardId: 1 });

export function toPublicNotification(
  doc: NotificationLeanDocument | NotificationDocument,
): Notification {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);
  const readAt = doc.readAt
    ? doc.readAt instanceof Date
      ? doc.readAt.toISOString()
      : String(doc.readAt)
    : null;

  return {
    id: String(doc._id),
    recipientId: String(doc.recipientId),
    actorId: doc.actorId ? String(doc.actorId) : null,
    organizationId: doc.organizationId ? String(doc.organizationId) : null,
    boardId: doc.boardId ? String(doc.boardId) : null,
    cardId: doc.cardId ? String(doc.cardId) : null,
    type: doc.type,
    title: doc.title,
    message: doc.message,
    isRead: Boolean(doc.isRead),
    readAt,
    createdAt,
    updatedAt,
  };
}

export const NotificationModel: Model<NotificationSchemaFields> =
  (mongoose.models.Notification as Model<NotificationSchemaFields> | undefined) ??
  mongoose.model<NotificationSchemaFields>('Notification', notificationSchema);
