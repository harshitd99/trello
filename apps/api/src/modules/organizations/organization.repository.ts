import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type {
  Organization,
  OrganizationMembership,
  OrganizationRole,
  OrganizationSummary,
  PaginatedResult,
  PaginationMeta,
} from '@trello/types';
import type { ListOrganizationsQuery } from '@trello/validation';
import type { OrganizationLookupRepository } from '../../authorization/types.js';
import { createSilentLogger } from '../../config/logger.js';
import {
  runWithOptionalTransaction,
  type TransactionExecutionMode,
  type TransactionSessionClient,
} from '../../database/index.js';
import { AppError } from '../../utils/errors.js';
import {
  mapOrganizationMembershipDuplicateKeyError,
  OrganizationMembershipModel,
  toOrganizationMembership,
  type OrganizationMembershipLeanDocument,
} from './organization-membership.model.js';
import {
  mapOrganizationDuplicateKeyError,
  normalizeOrganizationSlug,
  OrganizationModel,
  toPublicOrganization,
  type OrganizationLeanDocument,
} from './organization.model.js';

export interface CreateOrganizationWithOwnerInput {
  name: string;
  slug: string;
  description?: string;
  ownerId: string;
}

export interface CreateOrganizationWithOwnerResult {
  organization: Organization;
  membership: OrganizationMembership;
  consistencyMode: TransactionExecutionMode;
}

export interface UpdateOrganizationRecordInput {
  name?: string;
  slug?: string;
  description?: string;
}

export interface DeleteOrganizationCascadeResult {
  organization: Organization;
  deletedMembershipCount: number;
  consistencyMode: TransactionExecutionMode;
}

export interface OrganizationRepository extends OrganizationLookupRepository {
  findById(organizationId: string): Promise<Organization | null>;
  findBySlug(slug: string): Promise<Organization | null>;
  createWithOwner(
    input: CreateOrganizationWithOwnerInput,
  ): Promise<CreateOrganizationWithOwnerResult>;
  listForUser(
    userId: string,
    query: ListOrganizationsQuery,
  ): Promise<PaginatedResult<OrganizationSummary>>;
  updateById(
    organizationId: string,
    input: UpdateOrganizationRecordInput,
  ): Promise<Organization | null>;
  deleteByIdCascade(organizationId: string): Promise<DeleteOrganizationCascadeResult | null>;
}

export interface MongooseOrganizationRepositoryOptions {
  logger?: Logger;
  transactionClient?: TransactionSessionClient;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPreviousPage: totalPages > 0 && page > 1,
  };
}

function mapCreateError(error: unknown): Error {
  const orgConflict = mapOrganizationDuplicateKeyError(error);
  if (orgConflict) {
    return orgConflict;
  }

  const membershipConflict = mapOrganizationMembershipDuplicateKeyError(error);
  if (membershipConflict) {
    return membershipConflict;
  }

  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Mongoose-backed persistence adapter for organizations.
 * Uses MongoDB multi-document transactions when supported by the server topology
 * and falls back to explicit ordered compensating operations on standalone servers.
 */
export class MongooseOrganizationRepository implements OrganizationRepository {
  private readonly logger: Logger;
  private readonly transactionClient?: TransactionSessionClient;

  constructor(options: MongooseOrganizationRepositoryOptions = {}) {
    this.logger = options.logger ?? createSilentLogger();
    this.transactionClient = options.transactionClient;
  }

  async findById(organizationId: string): Promise<Organization | null> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return null;
    }

    const doc = await OrganizationModel.findById(organizationId)
      .lean<OrganizationLeanDocument>()
      .exec();

    return doc ? toPublicOrganization(doc) : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const normalized = normalizeOrganizationSlug(slug);
    const doc = await OrganizationModel.findOne({ slug: normalized })
      .lean<OrganizationLeanDocument>()
      .exec();

    return doc ? toPublicOrganization(doc) : null;
  }

  async createWithOwner(
    input: CreateOrganizationWithOwnerInput,
  ): Promise<CreateOrganizationWithOwnerResult> {
    const ownerObjectId = new mongoose.Types.ObjectId(input.ownerId);
    const normalizedSlug = normalizeOrganizationSlug(input.slug);
    const trimmedName = input.name.trim();
    const trimmedDescription =
      typeof input.description === 'string' && input.description.trim().length > 0
        ? input.description.trim()
        : undefined;

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'organization:createWithOwner',
      runTransactional: async (session) => {
        try {
          const [createdOrg] = await OrganizationModel.create(
            [
              {
                name: trimmedName,
                slug: normalizedSlug,
                ...(trimmedDescription !== undefined ? { description: trimmedDescription } : {}),
                ownerId: ownerObjectId,
              },
            ],
            { session },
          );

          const [createdMembership] = await OrganizationMembershipModel.create(
            [
              {
                organizationId: createdOrg!._id,
                userId: ownerObjectId,
                role: 'owner',
              },
            ],
            { session },
          );

          return {
            organization: toPublicOrganization(createdOrg!),
            membership: toOrganizationMembership(createdMembership!),
          };
        } catch (error) {
          throw mapCreateError(error);
        }
      },
      runCompensating: async () => {
        let createdOrgDocId: mongoose.Types.ObjectId | undefined;

        try {
          const createdOrg = await OrganizationModel.create({
            name: trimmedName,
            slug: normalizedSlug,
            ...(trimmedDescription !== undefined ? { description: trimmedDescription } : {}),
            ownerId: ownerObjectId,
          });
          createdOrgDocId = createdOrg._id;

          const createdMembership = await OrganizationMembershipModel.create({
            organizationId: createdOrg._id,
            userId: ownerObjectId,
            role: 'owner',
          });

          return {
            organization: toPublicOrganization(createdOrg),
            membership: toOrganizationMembership(createdMembership),
          };
        } catch (error) {
          if (createdOrgDocId) {
            try {
              await OrganizationModel.deleteOne({ _id: createdOrgDocId }).exec();
            } catch (rollbackError) {
              this.logger.error(
                {
                  err: rollbackError,
                  originalError: error,
                  organizationId: String(createdOrgDocId),
                  ownerId: input.ownerId,
                },
                'Compensating rollback failed after owner membership creation failure',
              );
              throw AppError.internal(
                'Failed to complete organization creation cleanly',
                rollbackError,
              );
            }
          }

          throw mapCreateError(error);
        }
      },
    });

    return {
      ...result,
      consistencyMode: mode,
    };
  }

  async listForUser(
    userId: string,
    query: ListOrganizationsQuery,
  ): Promise<PaginatedResult<OrganizationSummary>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;

    if (!mongoose.isValidObjectId(userId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const memberships = await OrganizationMembershipModel.find({
      userId: new mongoose.Types.ObjectId(userId),
    })
      .lean<OrganizationMembershipLeanDocument[]>()
      .exec();

    if (memberships.length === 0) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const roleByOrganizationId = new Map<string, OrganizationRole>();
    const organizationObjectIds: mongoose.Types.ObjectId[] = [];

    for (const membership of memberships) {
      const orgId = String(membership.organizationId);
      roleByOrganizationId.set(orgId, membership.role);
      if (mongoose.isValidObjectId(orgId)) {
        organizationObjectIds.push(new mongoose.Types.ObjectId(orgId));
      }
    }

    if (organizationObjectIds.length === 0) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const filter: Record<string, unknown> = {
      _id: { $in: organizationObjectIds },
    };

    if (query.search && query.search.trim().length > 0) {
      const searchRegex = new RegExp(escapeRegExp(query.search.trim()), 'i');
      filter.$or = [{ name: searchRegex }, { slug: searchRegex }];
    }

    const [total, orgDocs] = await Promise.all([
      OrganizationModel.countDocuments(filter).exec(),
      OrganizationModel.find(filter)
        .sort({ createdAt: sortDirection, _id: sortDirection })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<OrganizationLeanDocument[]>()
        .exec(),
    ]);

    const items: OrganizationSummary[] = [];
    for (const orgDoc of orgDocs) {
      const org = toPublicOrganization(orgDoc);
      const role = roleByOrganizationId.get(org.id);
      if (role) {
        items.push({ ...org, role });
      }
    }

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async updateById(
    organizationId: string,
    input: UpdateOrganizationRecordInput,
  ): Promise<Organization | null> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (input.name !== undefined) {
      updateSet.name = input.name.trim();
    }
    if (input.slug !== undefined) {
      updateSet.slug = normalizeOrganizationSlug(input.slug);
    }
    if (input.description !== undefined) {
      updateSet.description = input.description.trim();
    }

    try {
      const updated = await OrganizationModel.findByIdAndUpdate(
        organizationId,
        { $set: updateSet },
        { new: true, runValidators: true },
      )
        .lean<OrganizationLeanDocument>()
        .exec();

      return updated ? toPublicOrganization(updated) : null;
    } catch (error) {
      const conflictError = mapOrganizationDuplicateKeyError(error);
      if (conflictError) {
        throw conflictError;
      }
      throw error;
    }
  }

  /**
   * Deletes an organization and its organization memberships.
   * Note: Phase 6 intentionally scopes deletion to Organization + OrganizationMembership
   * without inventing cascades for unimplemented Phase 8+ entities. If future resources
   * reference a deleted organizationId, Phase 5 policies still deny all access because
   * the parent Organization and memberships no longer exist.
   */
  async deleteByIdCascade(organizationId: string): Promise<DeleteOrganizationCascadeResult | null> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return null;
    }

    const orgObjectId = new mongoose.Types.ObjectId(organizationId);

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'organization:deleteByIdCascade',
      runTransactional: async (session) => {
        const deletedOrg = await OrganizationModel.findOneAndDelete(
          { _id: orgObjectId },
          { session },
        )
          .lean<OrganizationLeanDocument>()
          .exec();

        if (!deletedOrg) {
          return null;
        }

        const membershipDelete = await OrganizationMembershipModel.deleteMany(
          { organizationId: orgObjectId },
          { session },
        ).exec();

        return {
          organization: toPublicOrganization(deletedOrg),
          deletedMembershipCount: membershipDelete.deletedCount ?? 0,
        };
      },
      runCompensating: async () => {
        // Delete the Organization document first so that even if membership cleanup fails,
        // OrganizationPolicy denies all access (RESOURCE_NOT_FOUND) and no dangling access exists.
        const deletedOrg = await OrganizationModel.findOneAndDelete({ _id: orgObjectId })
          .lean<OrganizationLeanDocument>()
          .exec();

        if (!deletedOrg) {
          return null;
        }

        try {
          const membershipDelete = await OrganizationMembershipModel.deleteMany({
            organizationId: orgObjectId,
          }).exec();

          return {
            organization: toPublicOrganization(deletedOrg),
            deletedMembershipCount: membershipDelete.deletedCount ?? 0,
          };
        } catch (membershipError) {
          this.logger.error(
            {
              err: membershipError,
              organizationId,
            },
            'Partial failure during standalone organization deletion: organization deleted, membership cleanup failed',
          );
          throw AppError.internal(
            'Failed to complete organization deletion cleanly',
            membershipError,
          );
        }
      },
    });

    if (!result) {
      return null;
    }

    return {
      ...result,
      consistencyMode: mode,
    };
  }
}
