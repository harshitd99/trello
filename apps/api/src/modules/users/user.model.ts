import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  GLOBAL_ROLES,
  USER_STATUSES,
  type GlobalRole,
  type User,
  type UserStatus,
  type UserSummary,
} from '@trello/types';
import { AppError } from '../../utils/errors.js';

const USERNAME_REGEX = /^[a-z0-9][a-z0-9_.-]{1,28}[a-z0-9]$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface UserSchemaFields {
  username: string;
  email: string;
  name: string;
  passwordHash: string;
  status: UserStatus;
  globalRole: GlobalRole;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<UserSchemaFields>;

export interface UserLeanDocument extends UserSchemaFields {
  _id: Types.ObjectId | string;
}

export interface UserWithPasswordHash {
  user: User;
  passwordHash: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  delete ret._id;
  delete ret.__v;
  delete ret.passwordHash;
  return ret;
}

export const userSchema = new Schema<UserSchemaFields>(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 30,
      match: USERNAME_REGEX,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: EMAIL_REGEX,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      default: 'active',
      required: true,
    },
    globalRole: {
      type: String,
      enum: GLOBAL_ROLES,
      default: 'user',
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

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ username: 1 }, { unique: true });
userSchema.index({ status: 1 });

userSchema.pre('validate', function normalizeUserFields(next) {
  if (typeof this.email === 'string') {
    this.email = normalizeEmail(this.email);
  }
  if (typeof this.username === 'string') {
    this.username = normalizeUsername(this.username);
  }
  if (typeof this.name === 'string') {
    this.name = this.name.trim();
  }
  next();
});

export function toPublicUser(doc: UserLeanDocument | UserDocument): User {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);

  return {
    id: String(doc._id),
    username: doc.username,
    email: doc.email,
    name: doc.name,
    status: doc.status,
    globalRole: doc.globalRole,
    createdAt,
    updatedAt,
  };
}

export function toUserSummary(user: Pick<User, 'id' | 'username' | 'email' | 'name'>): UserSummary {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
  };
}

interface MongoDuplicateErrorLike {
  code?: unknown;
  keyPattern?: Record<string, unknown>;
  keyValue?: Record<string, unknown>;
  message?: unknown;
}

export function isMongoDuplicateKeyError(error: unknown): error is MongoDuplicateErrorLike {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  return (error as MongoDuplicateErrorLike).code === 11000;
}

/**
 * Translates MongoDB duplicate-key errors on unique user indexes into 409 Conflict AppErrors.
 */
export function mapUserDuplicateKeyError(error: unknown): AppError | null {
  if (!isMongoDuplicateKeyError(error)) {
    return null;
  }

  const keys = new Set<string>([
    ...Object.keys(error.keyPattern ?? {}),
    ...Object.keys(error.keyValue ?? {}),
  ]);

  const message = typeof error.message === 'string' ? error.message : '';

  if (keys.has('email') || message.includes('email_1')) {
    return AppError.conflict('An account with this email already exists', [
      { field: 'email', message: 'Email is already registered', code: 'DUPLICATE_EMAIL' },
    ]);
  }

  if (keys.has('username') || message.includes('username_1')) {
    return AppError.conflict('This username is already taken', [
      { field: 'username', message: 'Username is already taken', code: 'DUPLICATE_USERNAME' },
    ]);
  }

  return AppError.conflict('An account with these details already exists');
}

export const UserModel: Model<UserSchemaFields> =
  (mongoose.models.User as Model<UserSchemaFields> | undefined) ??
  mongoose.model<UserSchemaFields>('User', userSchema);
