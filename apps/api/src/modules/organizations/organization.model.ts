import mongoose, { Schema, type HydratedDocument, type Model, type Types } from 'mongoose';
import type { Organization } from '@trello/types';
import { AppError } from '../../utils/errors.js';
import { isMongoDuplicateKeyError } from '../users/user.model.js';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SLUG_LENGTH = 64;
const MIN_SLUG_LENGTH = 2;

export interface OrganizationSchemaFields {
  name: string;
  slug: string;
  description?: string;
  ownerId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export type OrganizationDocument = HydratedDocument<OrganizationSchemaFields>;

export interface OrganizationLeanDocument {
  _id: Types.ObjectId | string;
  name: string;
  slug: string;
  description?: string | null;
  ownerId: Types.ObjectId | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export function normalizeOrganizationSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

/**
 * Generates a normalized URL-safe base slug from an organization name.
 * Falls back to "org" when the name contains fewer than 2 ASCII alphanumeric characters.
 */
export function slugifyOrganizationName(name: string): string {
  const normalized = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');

  const trimmed = normalized.slice(0, MAX_SLUG_LENGTH).replace(/-+$/g, '');
  if (trimmed.length < MIN_SLUG_LENGTH) {
    return 'org';
  }

  return trimmed;
}

/**
 * Appends a short suffix to a base slug while staying within the 64-character limit
 * and preserving the valid slug pattern.
 */
export function buildSuffixedSlug(baseSlug: string, suffix: string): string {
  const cleanSuffix = normalizeOrganizationSlug(suffix).replace(/[^a-z0-9]+/g, '');
  if (!cleanSuffix) {
    return baseSlug.slice(0, MAX_SLUG_LENGTH);
  }

  const maxBaseLength = Math.max(1, MAX_SLUG_LENGTH - cleanSuffix.length - 1);
  const clippedBase = baseSlug.slice(0, maxBaseLength).replace(/-+$/g, '') || 'org';
  return `${clippedBase}-${cleanSuffix}`;
}

function sanitizeJsonOutput(_doc: unknown, ret: Record<string, unknown>): Record<string, unknown> {
  if (ret._id !== undefined) {
    ret.id = String(ret._id);
  }
  if (ret.ownerId !== undefined) {
    ret.ownerId = String(ret.ownerId);
  }
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const organizationSchema = new Schema<OrganizationSchemaFields>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      minlength: MIN_SLUG_LENGTH,
      maxlength: MAX_SLUG_LENGTH,
      match: SLUG_REGEX,
    },
    description: {
      type: String,
      required: false,
      trim: true,
      maxlength: 500,
    },
    ownerId: {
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

organizationSchema.index({ slug: 1 }, { unique: true });
organizationSchema.index({ ownerId: 1 });
organizationSchema.index({ name: 1 });

organizationSchema.pre('validate', function normalizeOrganizationFields(next) {
  if (typeof this.name === 'string') {
    this.name = this.name.trim();
  }
  if (typeof this.slug === 'string') {
    this.slug = normalizeOrganizationSlug(this.slug);
  }
  if (typeof this.description === 'string') {
    const trimmed = this.description.trim();
    this.description = trimmed.length > 0 ? trimmed : undefined;
  }
  next();
});

export function toPublicOrganization(
  doc: OrganizationLeanDocument | OrganizationDocument,
): Organization {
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
    name: doc.name,
    slug: doc.slug,
    ...(description !== undefined ? { description } : {}),
    ownerId: String(doc.ownerId),
    createdAt,
    updatedAt,
  };
}

/**
 * Translates MongoDB duplicate-key errors on unique organization indexes into 409 Conflict AppErrors.
 */
export function mapOrganizationDuplicateKeyError(error: unknown): AppError | null {
  if (!isMongoDuplicateKeyError(error)) {
    return null;
  }

  const keys = new Set<string>([
    ...Object.keys(error.keyPattern ?? {}),
    ...Object.keys(error.keyValue ?? {}),
  ]);

  const message = typeof error.message === 'string' ? error.message : '';

  if (keys.has('slug') || message.includes('slug_1')) {
    return AppError.conflict('An organization with this slug already exists', [
      { field: 'slug', message: 'Organization slug is already taken', code: 'DUPLICATE_SLUG' },
    ]);
  }

  return AppError.conflict('An organization with these details already exists');
}

export const OrganizationModel: Model<OrganizationSchemaFields> =
  (mongoose.models.Organization as Model<OrganizationSchemaFields> | undefined) ??
  mongoose.model<OrganizationSchemaFields>('Organization', organizationSchema);
