import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ACTIVITY_TYPES,
  type Activity,
  type ActivityDto,
  type ActivityEntityType,
  type ActivityType,
  type UserSummary,
} from '@trello/types';

export interface ActivitySchemaFields {
  organizationId: Types.ObjectId;
  boardId: Types.ObjectId | null;
  listId: Types.ObjectId | null;
  cardId: Types.ObjectId | null;
  actorId: Types.ObjectId;
  type: ActivityType;
  entityType: ActivityEntityType;
  entityId: Types.ObjectId;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export type ActivityDocument = HydratedDocument<ActivitySchemaFields>;

export interface ActivityLeanDocument {
  _id: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  boardId?: Types.ObjectId | string | null;
  listId?: Types.ObjectId | string | null;
  cardId?: Types.ObjectId | string | null;
  actorId: Types.ObjectId | string;
  type: ActivityType;
  entityType: ActivityEntityType;
  entityId: Types.ObjectId | string;
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: Date | string;
}

const ENTITY_TYPES: readonly ActivityEntityType[] = [
  'board',
  'list',
  'card',
  'comment',
  'label',
  'member',
  'board_member',
];

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  for (const field of ['organizationId', 'boardId', 'listId', 'cardId', 'actorId', 'entityId']) {
    if (ret[field] !== undefined && ret[field] !== null) {
      ret[field] = String(ret[field]);
    }
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const activitySchema = new Schema<ActivitySchemaFields>(
  {
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    boardId: {
      type: Schema.Types.ObjectId,
      ref: 'Board',
      default: null,
    },
    listId: {
      type: Schema.Types.ObjectId,
      ref: 'List',
      default: null,
    },
    cardId: {
      type: Schema.Types.ObjectId,
      ref: 'Card',
      default: null,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: ACTIVITY_TYPES,
      required: true,
    },
    entityType: {
      type: String,
      enum: ENTITY_TYPES,
      required: true,
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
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

activitySchema.index({ boardId: 1, createdAt: -1, _id: -1 });
activitySchema.index({ cardId: 1, createdAt: -1, _id: -1 });
activitySchema.index({ organizationId: 1, createdAt: -1, _id: -1 });

export function toPublicActivity(doc: ActivityLeanDocument | ActivityDocument): Activity {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);

  return {
    id: String(doc._id),
    organizationId: String(doc.organizationId),
    boardId: doc.boardId ? String(doc.boardId) : null,
    listId: doc.listId ? String(doc.listId) : null,
    cardId: doc.cardId ? String(doc.cardId) : null,
    actorId: String(doc.actorId),
    type: doc.type,
    entityType: doc.entityType,
    entityId: String(doc.entityId),
    summary: doc.summary,
    metadata: doc.metadata && typeof doc.metadata === 'object' ? { ...doc.metadata } : {},
    createdAt,
  };
}

export function toActivityDto(activity: Activity, actor: UserSummary): ActivityDto {
  return {
    ...activity,
    actor,
  };
}

export const ActivityModel: Model<ActivitySchemaFields> =
  (mongoose.models.Activity as Model<ActivitySchemaFields> | undefined) ??
  mongoose.model<ActivitySchemaFields>('Activity', activitySchema);
