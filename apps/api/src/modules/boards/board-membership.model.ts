import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  BOARD_ROLES,
  type BoardMemberDto,
  type BoardMembership,
  type BoardRole,
} from '@trello/types';
import { AppError } from '../../utils/errors.js';
import { isMongoDuplicateKeyError } from '../users/user.model.js';

export interface BoardMembershipSchemaFields {
  boardId: Types.ObjectId;
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  role: BoardRole;
  createdAt: Date;
  updatedAt: Date;
}

export type BoardMembershipDocument = HydratedDocument<BoardMembershipSchemaFields>;

export interface BoardMembershipLeanDocument {
  _id: Types.ObjectId | string;
  boardId: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  userId: Types.ObjectId | string;
  role: BoardRole;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface PopulatedBoardMemberUser {
  _id: Types.ObjectId | string;
  username: string;
  email: string;
  name: string;
}

export interface BoardMemberPopulatedLeanDocument {
  _id: Types.ObjectId | string;
  boardId: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  userId: PopulatedBoardMemberUser | null;
  role: BoardRole;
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
  if (ret.userId !== undefined) {
    ret.userId = String(ret.userId);
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const boardMembershipSchema = new Schema<BoardMembershipSchemaFields>(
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
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: BOARD_ROLES,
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

boardMembershipSchema.index({ boardId: 1, userId: 1 }, { unique: true });
boardMembershipSchema.index({ userId: 1, organizationId: 1, boardId: 1 });
boardMembershipSchema.index({ organizationId: 1, userId: 1 });
boardMembershipSchema.index({ boardId: 1, role: 1 });
boardMembershipSchema.index({ boardId: 1, createdAt: 1, _id: 1 });

export function toBoardMembership(
  doc: BoardMembershipLeanDocument | BoardMembershipDocument,
): BoardMembership {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);

  return {
    id: String(doc._id),
    boardId: String(doc.boardId),
    organizationId: String(doc.organizationId),
    userId: String(doc.userId),
    role: doc.role,
    createdAt,
    updatedAt,
  };
}

/**
 * Maps a populated BoardMembership document to a sanitized BoardMemberDto.
 * Returns null if the referenced user record is missing.
 */
export function toBoardMemberDto(doc: BoardMemberPopulatedLeanDocument): BoardMemberDto | null {
  if (!doc.userId || typeof doc.userId !== 'object' || !('_id' in doc.userId)) {
    return null;
  }

  const user = doc.userId;
  const userId = String(user._id);
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);

  return {
    id: String(doc._id),
    boardId: String(doc.boardId),
    organizationId: String(doc.organizationId),
    userId,
    role: doc.role,
    createdAt,
    updatedAt,
    user: {
      id: userId,
      username: user.username,
      email: user.email,
      name: user.name,
    },
  };
}

/**
 * Translates MongoDB duplicate-key errors on unique board-membership indexes into 409 Conflict AppErrors.
 */
export function mapBoardMembershipDuplicateKeyError(error: unknown): AppError | null {
  if (!isMongoDuplicateKeyError(error)) {
    return null;
  }

  const keys = new Set<string>([
    ...Object.keys(error.keyPattern ?? {}),
    ...Object.keys(error.keyValue ?? {}),
  ]);

  const message = typeof error.message === 'string' ? error.message : '';

  if ((keys.has('boardId') && keys.has('userId')) || message.includes('boardId_1_userId_1')) {
    return AppError.conflict('User is already a member of this board', [
      {
        field: 'userId',
        message: 'User already holds a membership on this board',
        code: 'DUPLICATE_BOARD_MEMBERSHIP',
      },
    ]);
  }

  return AppError.conflict('Board membership already exists');
}

export const BoardMembershipModel: Model<BoardMembershipSchemaFields> =
  (mongoose.models.BoardMembership as Model<BoardMembershipSchemaFields> | undefined) ??
  mongoose.model<BoardMembershipSchemaFields>('BoardMembership', boardMembershipSchema);
