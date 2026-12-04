import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { Label } from '@trello/types';
import { AppError } from '../../utils/errors.js';
import { isMongoDuplicateKeyError } from '../users/user.model.js';

export interface LabelSchemaFields {
  boardId: Types.ObjectId;
  organizationId: Types.ObjectId;
  name: string;
  normalizedName: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
}

export type LabelDocument = HydratedDocument<LabelSchemaFields>;

export interface LabelLeanDocument {
  _id: Types.ObjectId | string;
  boardId: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  name: string;
  normalizedName: string;
  color: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  for (const field of ['boardId', 'organizationId']) {
    if (ret[field] !== undefined) {
      ret[field] = String(ret[field]);
    }
  }
  delete ret.normalizedName;
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const labelSchema = new Schema<LabelSchemaFields>(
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
      maxlength: 50,
    },
    normalizedName: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    color: {
      type: String,
      required: true,
      trim: true,
      match: [/^#[0-9a-fA-F]{6}$/, 'Color must be a valid 6-digit hex code'],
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

labelSchema.index({ boardId: 1, normalizedName: 1 }, { unique: true });
labelSchema.index({ organizationId: 1, boardId: 1 });

labelSchema.pre('validate', function normalizeLabelFields(next) {
  if (typeof this.name === 'string') {
    this.name = this.name.trim();
    this.normalizedName = this.name.toLowerCase();
  }
  if (typeof this.color === 'string') {
    this.color = this.color.trim().toUpperCase();
  }
  next();
});

export function toPublicLabel(doc: LabelLeanDocument | LabelDocument): Label {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);

  return {
    id: String(doc._id),
    boardId: String(doc.boardId),
    organizationId: String(doc.organizationId),
    name: doc.name,
    color: doc.color,
    createdAt,
    updatedAt,
  };
}

export function mapLabelDuplicateKeyError(error: unknown): AppError | null {
  if (!isMongoDuplicateKeyError(error)) {
    return null;
  }

  return AppError.conflict('A label with this name already exists on the board', [
    {
      field: 'name',
      message: 'A label with this name already exists on the board',
      code: 'DUPLICATE_LABEL_NAME',
    },
  ]);
}

export const LabelModel: Model<LabelSchemaFields> =
  (mongoose.models.Label as Model<LabelSchemaFields> | undefined) ??
  mongoose.model<LabelSchemaFields>('Label', labelSchema);
