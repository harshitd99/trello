import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { List } from '@trello/types';
import { AppError } from '../../utils/errors.js';
import { isMongoDuplicateKeyError } from '../users/user.model.js';

export interface ListSchemaFields {
  boardId: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  position: number;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type ListDocument = HydratedDocument<ListSchemaFields>;

export interface ListLeanDocument {
  _id: Types.ObjectId | string;
  boardId: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  name: string;
  position: number;
  isArchived: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  if (ret.boardId !== undefined) {
    ret.boardId = String(ret.boardId);
  }
  if (ret.organizationId !== undefined) {
    ret.organizationId = String(ret.organizationId);
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const listSchema = new Schema<ListSchemaFields>(
  {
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
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    position: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 0,
        message: 'List position must be a non-negative integer',
      },
    },
    isArchived: {
      type: Boolean,
      required: true,
      default: false,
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

listSchema.index({ boardId: 1, position: 1 }, { unique: true });
listSchema.index({ boardId: 1, isArchived: 1, position: 1 });
listSchema.index({ organizationId: 1, boardId: 1 });

listSchema.pre('validate', function normalizeListFields(next) {
  if (typeof this.name === 'string') {
    this.name = this.name.trim();
  }
  next();
});

export function toPublicList(doc: ListLeanDocument | ListDocument): List {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);

  return {
    id: String(doc._id),
    boardId: String(doc.boardId),
    organizationId: String(doc.organizationId),
    name: doc.name,
    position: doc.position,
    isArchived: Boolean(doc.isArchived),
    createdAt,
    updatedAt,
  };
}

/**
 * Translates MongoDB duplicate-key errors on unique `{ boardId: 1, position: 1 }`
 * index into a 409 Conflict AppError.
 */
export function mapListDuplicateKeyError(error: unknown): AppError | null {
  if (!isMongoDuplicateKeyError(error)) {
    return null;
  }

  const keys = new Set<string>([
    ...Object.keys(error.keyPattern ?? {}),
    ...Object.keys(error.keyValue ?? {}),
  ]);
  const message = typeof error.message === 'string' ? error.message : '';

  if ((keys.has('boardId') && keys.has('position')) || message.includes('boardId_1_position_1')) {
    return AppError.conflict('List position conflict detected; please retry', [
      {
        field: 'position',
        message: 'Another list already occupies this position',
        code: 'DUPLICATE_LIST_POSITION',
      },
    ]);
  }

  return AppError.conflict('List conflict detected');
}

export const ListModel: Model<ListSchemaFields> =
  (mongoose.models.List as Model<ListSchemaFields> | undefined) ??
  mongoose.model<ListSchemaFields>('List', listSchema);
