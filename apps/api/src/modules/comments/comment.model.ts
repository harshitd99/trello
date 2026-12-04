import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { Comment, CommentDto, UserSummary } from '@trello/types';

export interface CommentSchemaFields {
  cardId: Types.ObjectId;
  listId: Types.ObjectId;
  boardId: Types.ObjectId;
  organizationId: Types.ObjectId;
  authorId: Types.ObjectId;
  content: string;
  editedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type CommentDocument = HydratedDocument<CommentSchemaFields>;

export interface CommentLeanDocument {
  _id: Types.ObjectId | string;
  cardId: Types.ObjectId | string;
  listId: Types.ObjectId | string;
  boardId: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  authorId: Types.ObjectId | string;
  content: string;
  editedAt?: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  for (const field of ['cardId', 'listId', 'boardId', 'organizationId', 'authorId']) {
    if (ret[field] !== undefined) {
      ret[field] = String(ret[field]);
    }
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const commentSchema = new Schema<CommentSchemaFields>(
  {
    cardId: {
      type: Schema.Types.ObjectId,
      ref: 'Card',
      required: true,
    },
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
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 2000,
    },
    editedAt: {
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

commentSchema.index({ cardId: 1, createdAt: 1, _id: 1 });
commentSchema.index({ boardId: 1, cardId: 1 });
commentSchema.index({ organizationId: 1, boardId: 1 });
commentSchema.index({ authorId: 1 });

commentSchema.pre('validate', function normalizeCommentContent(next) {
  if (typeof this.content === 'string') {
    this.content = this.content.trim();
  }
  next();
});

export function toPublicComment(doc: CommentLeanDocument | CommentDocument): Comment {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);
  const editedAt = doc.editedAt
    ? doc.editedAt instanceof Date
      ? doc.editedAt.toISOString()
      : String(doc.editedAt)
    : null;

  return {
    id: String(doc._id),
    cardId: String(doc.cardId),
    listId: String(doc.listId),
    boardId: String(doc.boardId),
    organizationId: String(doc.organizationId),
    authorId: String(doc.authorId),
    content: doc.content,
    editedAt,
    createdAt,
    updatedAt,
  };
}

export function toCommentDto(comment: Comment, author: UserSummary): CommentDto {
  return {
    ...comment,
    author,
  };
}

export const CommentModel: Model<CommentSchemaFields> =
  (mongoose.models.Comment as Model<CommentSchemaFields> | undefined) ??
  mongoose.model<CommentSchemaFields>('Comment', commentSchema);
