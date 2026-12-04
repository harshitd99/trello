import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { Board } from '@trello/types';

export interface BoardSchemaFields {
  organizationId: Types.ObjectId;
  name: string;
  description?: string;
  createdById: Types.ObjectId;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type BoardDocument = HydratedDocument<BoardSchemaFields>;

export interface BoardLeanDocument {
  _id: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  name: string;
  description?: string | null;
  createdById: Types.ObjectId | string;
  isArchived: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  if (ret.organizationId !== undefined) {
    ret.organizationId = String(ret.organizationId);
  }
  if (ret.createdById !== undefined) {
    ret.createdById = String(ret.createdById);
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const boardSchema = new Schema<BoardSchemaFields>(
  {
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
    description: {
      type: String,
      required: false,
      trim: true,
      maxlength: 1000,
    },
    createdById: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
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

boardSchema.index({ organizationId: 1, isArchived: 1, createdAt: -1, _id: -1 });
boardSchema.index({ organizationId: 1, name: 1 });
boardSchema.index({ createdById: 1 });

boardSchema.pre('validate', function normalizeBoardFields(next) {
  if (typeof this.name === 'string') {
    this.name = this.name.trim();
  }
  if (typeof this.description === 'string') {
    const trimmed = this.description.trim();
    this.description = trimmed.length > 0 ? trimmed : undefined;
  }
  next();
});

export function toPublicBoard(doc: BoardLeanDocument | BoardDocument): Board {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);

  const description =
    typeof doc.description === 'string' && doc.description.trim().length > 0
      ? doc.description.trim()
      : undefined;

  return {
    id: String(doc._id),
    organizationId: String(doc.organizationId),
    name: doc.name,
    ...(description !== undefined ? { description } : {}),
    createdById: String(doc.createdById),
    isArchived: Boolean(doc.isArchived),
    createdAt,
    updatedAt,
  };
}

export const BoardModel: Model<BoardSchemaFields> =
  (mongoose.models.Board as Model<BoardSchemaFields> | undefined) ??
  mongoose.model<BoardSchemaFields>('Board', boardSchema);
