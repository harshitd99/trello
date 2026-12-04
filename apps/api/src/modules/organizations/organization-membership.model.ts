import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import {
  ORGANIZATION_ROLES,
  type OrganizationMemberDto,
  type OrganizationMembership,
  type OrganizationRole,
} from '@trello/types';
import { AppError } from '../../utils/errors.js';
import { isMongoDuplicateKeyError } from '../users/user.model.js';

export interface OrganizationMembershipSchemaFields {
  organizationId: Types.ObjectId;
  userId: Types.ObjectId;
  role: OrganizationRole;
  createdAt: Date;
  updatedAt: Date;
}

export type OrganizationMembershipDocument = HydratedDocument<OrganizationMembershipSchemaFields>;

export interface OrganizationMembershipLeanDocument {
  _id: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  userId: Types.ObjectId | string;
  role: OrganizationRole;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface PopulatedOrganizationMemberUser {
  _id: Types.ObjectId | string;
  username: string;
  email: string;
  name: string;
}

export interface OrganizationMemberPopulatedLeanDocument {
  _id: Types.ObjectId | string;
  organizationId: Types.ObjectId | string;
  userId: PopulatedOrganizationMemberUser | null;
  role: OrganizationRole;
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
  if (ret.userId !== undefined) {
    ret.userId = String(ret.userId);
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const organizationMembershipSchema = new Schema<OrganizationMembershipSchemaFields>(
  {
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
      enum: ORGANIZATION_ROLES,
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

organizationMembershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });
organizationMembershipSchema.index({ userId: 1, organizationId: 1 });
organizationMembershipSchema.index({ organizationId: 1, role: 1 });
organizationMembershipSchema.index({ organizationId: 1, createdAt: 1, _id: 1 });

export function toOrganizationMembership(
  doc: OrganizationMembershipLeanDocument | OrganizationMembershipDocument,
): OrganizationMembership {
  const createdAt =
    doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt);
  const updatedAt =
    doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt);

  return {
    id: String(doc._id),
    organizationId: String(doc.organizationId),
    userId: String(doc.userId),
    role: doc.role,
    createdAt,
    updatedAt,
  };
}

/**
 * Maps a populated OrganizationMembership document to a sanitized OrganizationMemberDto.
 * Returns null if the referenced user record is missing.
 */
export function toOrganizationMemberDto(
  doc: OrganizationMemberPopulatedLeanDocument,
): OrganizationMemberDto | null {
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
 * Translates MongoDB duplicate-key errors on unique organization-membership indexes into 409 Conflict AppErrors.
 */
export function mapOrganizationMembershipDuplicateKeyError(error: unknown): AppError | null {
  if (!isMongoDuplicateKeyError(error)) {
    return null;
  }

  const keys = new Set<string>([
    ...Object.keys(error.keyPattern ?? {}),
    ...Object.keys(error.keyValue ?? {}),
  ]);

  const message = typeof error.message === 'string' ? error.message : '';

  if (
    (keys.has('organizationId') && keys.has('userId')) ||
    message.includes('organizationId_1_userId_1')
  ) {
    return AppError.conflict('User is already a member of this organization', [
      {
        field: 'userId',
        message: 'User already holds a membership in this organization',
        code: 'DUPLICATE_MEMBERSHIP',
      },
    ]);
  }

  return AppError.conflict('Organization membership already exists');
}

export const OrganizationMembershipModel: Model<OrganizationMembershipSchemaFields> =
  (mongoose.models.OrganizationMembership as
    Model<OrganizationMembershipSchemaFields> | undefined) ??
  mongoose.model<OrganizationMembershipSchemaFields>(
    'OrganizationMembership',
    organizationMembershipSchema,
  );
