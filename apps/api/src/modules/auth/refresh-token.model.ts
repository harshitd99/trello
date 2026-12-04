import { createHash } from 'node:crypto';
import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';

export const REFRESH_TOKEN_REVOCATION_REASONS = [
  'rotated',
  'logout',
  'reuse_detected',
  'user_disabled',
] as const;

export type RefreshTokenRevocationReason = (typeof REFRESH_TOKEN_REVOCATION_REASONS)[number];

export interface RefreshTokenSchemaFields {
  userId: Types.ObjectId;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: RefreshTokenRevocationReason | null;
  replacedByTokenHash: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type RefreshTokenDocument = HydratedDocument<RefreshTokenSchemaFields>;

export interface RefreshTokenLeanDocument extends RefreshTokenSchemaFields {
  _id: Types.ObjectId | string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: RefreshTokenRevocationReason | null;
  replacedByTokenHash: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Produces a deterministic SHA-256 hex digest of a raw refresh token so raw tokens
 * are never stored in persistence.
 */
export function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function sanitizeRefreshTokenJson(
  _doc: unknown,
  ret: Record<string, unknown>,
): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  delete ret._id;
  delete ret.__v;
  delete ret.tokenHash;
  delete ret.replacedByTokenHash;
  return ret;
}

export const refreshTokenSchema = new Schema<RefreshTokenSchemaFields>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    tokenHash: {
      type: String,
      required: true,
    },
    familyId: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      enum: [...REFRESH_TOKEN_REVOCATION_REASONS, null],
      default: null,
    },
    replacedByTokenHash: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: null,
      maxlength: 512,
    },
    ipAddress: {
      type: String,
      default: null,
      maxlength: 128,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: false,
      transform: sanitizeRefreshTokenJson,
    },
    toObject: {
      virtuals: false,
      transform: sanitizeRefreshTokenJson,
    },
  },
);

refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });
refreshTokenSchema.index({ userId: 1, revokedAt: 1 });
refreshTokenSchema.index({ familyId: 1 });
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export function toRefreshTokenRecord(
  doc: RefreshTokenLeanDocument | RefreshTokenDocument,
): RefreshTokenRecord {
  return {
    id: String(doc._id),
    userId: String(doc.userId),
    tokenHash: doc.tokenHash,
    familyId: doc.familyId,
    expiresAt: doc.expiresAt,
    revokedAt: doc.revokedAt ?? null,
    revokedReason: doc.revokedReason ?? null,
    replacedByTokenHash: doc.replacedByTokenHash ?? null,
    userAgent: doc.userAgent ?? null,
    ipAddress: doc.ipAddress ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const RefreshTokenModel: Model<RefreshTokenSchemaFields> =
  (mongoose.models.RefreshToken as Model<RefreshTokenSchemaFields> | undefined) ??
  mongoose.model<RefreshTokenSchemaFields>('RefreshToken', refreshTokenSchema);
