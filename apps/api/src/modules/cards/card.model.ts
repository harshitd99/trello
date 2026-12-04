import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { Card, CardDetailDto, Label, UserSummary } from '@trello/types';
import { AppError } from '../../utils/errors.js';
import { isMongoDuplicateKeyError } from '../users/user.model.js';

export interface CardSchemaFields {
  listId: Types.ObjectId;
  boardId: Types.ObjectId;
  organizationId: Types.ObjectId;
  title: string;
  description?: string;
  position: number;
  assigneeIds: Types.ObjectId[];
  labelIds: Types.ObjectId[];
  dueDate: Date | null;
  isArchived: boolean;
  createdById: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type CardDocument = HydratedDocument<CardSchemaFields>;

export interface CardLeanDocument {
  _id: Types.ObjectId | string;
  listId: Types.ObjectId | string;
  boardId: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  title: string;
  description?: string | null;
  position: number;
  assigneeIds?: Array<Types.ObjectId | string>;
  labelIds?: Array<Types.ObjectId | string>;
  dueDate?: Date | string | null;
  isArchived: boolean;
  createdById: Types.ObjectId | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  for (const field of ['listId', 'boardId', 'organizationId', 'createdById']) {
    if (ret[field] !== undefined) {
      ret[field] = String(ret[field]);
    }
  }
  if (Array.isArray(ret.assigneeIds)) {
    ret.assigneeIds = ret.assigneeIds.map((id) => String(id));
  }
  if (Array.isArray(ret.labelIds)) {
    ret.labelIds = ret.labelIds.map((id) => String(id));
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const cardSchema = new Schema<CardSchemaFields>(
  {
    listId: {
      type: Schema.Types.ObjectId,
      ref: 'List',
      required: true,
    },
    boardId: {
      type: Schema.Types.ObjectId,
      ref: 'Board',
      required: true,
    },
    organizationId: {
      type: Schema.Types.ObjectId,
      ref: 'Organization',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 5000,
    },
    position: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 0,
        message: 'Card position must be a non-negative integer',
      },
    },
    assigneeIds: {
      type: [Schema.Types.ObjectId],
      ref: 'User',
      required: true,
      default: [],
    },
    labelIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Label',
      required: true,
      default: [],
    },
    dueDate: {
      type: Date,
      default: null,
    },
    isArchived: {
      type: Boolean,
      required: true,
      default: false,
    },
    createdById: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

cardSchema.index({ listId: 1, position: 1 }, { unique: true });
cardSchema.index({ boardId: 1, listId: 1, isArchived: 1, position: 1 });
cardSchema.index({ organizationId: 1, boardId: 1 });
cardSchema.index({ boardId: 1, assigneeIds: 1 });

cardSchema.pre('validate', function normalizeCardFields(next) {
  if (typeof this.title === 'string') {
    this.title = this.title.trim();
  }
  if (typeof this.description === 'string') {
    const trimmed = this.description.trim();
    this.description = trimmed.length > 0 ? trimmed : undefined;
  }
  next();
});

export function toPublicCard(doc: CardLeanDocument | CardDocument): Card {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);
  const dueDate =
    doc.dueDate === null || doc.dueDate === undefined
      ? null
      : doc.dueDate instanceof Date
        ? doc.dueDate.toISOString()
        : String(doc.dueDate);

  return {
    id: String(doc._id),
    listId: String(doc.listId),
    boardId: String(doc.boardId),
    organizationId: String(doc.organizationId),
    title: doc.title,
    ...(typeof doc.description === 'string' && doc.description.length > 0
      ? { description: doc.description }
      : {}),
    position: doc.position,
    assigneeIds: (doc.assigneeIds ?? []).map((id) => String(id)),
    labelIds: (doc.labelIds ?? []).map((id) => String(id)),
    dueDate,
    isArchived: Boolean(doc.isArchived),
    createdById: String(doc.createdById),
    createdAt,
    updatedAt,
  };
}

export function toCardDetailDto(
  card: Card,
  assignees: UserSummary[],
  commentCount = 0,
  labels: Label[] = [],
): CardDetailDto {
  return {
    ...card,
    assignees,
    labels,
    commentCount,
  };
}

/**
 * Translates MongoDB duplicate-key errors on unique `{ listId: 1, position: 1 }`
 * index into a 409 Conflict AppError.
 */
export function mapCardDuplicateKeyError(error: unknown): AppError | null {
  if (!isMongoDuplicateKeyError(error)) {
    return null;
  }

  const keys = new Set<string>([
    ...Object.keys(error.keyPattern ?? {}),
    ...Object.keys(error.keyValue ?? {}),
  ]);
  const message = typeof error.message === 'string' ? error.message : '';

  if ((keys.has('listId') && keys.has('position')) || message.includes('listId_1_position_1')) {
    return AppError.conflict('Card position conflict detected; please retry', [
      {
        field: 'position',
        message: 'Another card already occupies this position in this list',
        code: 'DUPLICATE_CARD_POSITION',
      },
    ]);
  }

  return AppError.conflict('Card conflict detected');
}

export const CardModel: Model<CardSchemaFields> =
  (mongoose.models.Card as Model<CardSchemaFields> | undefined) ??
  mongoose.model<CardSchemaFields>('Card', cardSchema);
