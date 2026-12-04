import mongoose from 'mongoose';
import type {
  OrganizationMemberDto,
  OrganizationMembership,
  OrganizationRole,
  PaginatedResult,
} from '@trello/types';
import type { ListOrganizationMembersQuery } from '@trello/validation';
import type { OrganizationMembershipLookupRepository } from '../../authorization/types.js';
import { AppError, buildPaginationMeta } from '../../utils/index.js';
import {
  mapOrganizationMembershipDuplicateKeyError,
  OrganizationMembershipModel,
  toOrganizationMemberDto,
  toOrganizationMembership,
  type OrganizationMemberPopulatedLeanDocument,
  type OrganizationMembershipLeanDocument,
  type PopulatedOrganizationMemberUser,
} from './organization-membership.model.js';

export type AssignableOrganizationRole = Exclude<OrganizationRole, 'owner'>;

export interface AddOrganizationMemberRecordInput {
  organizationId: string;
  userId: string;
  role: AssignableOrganizationRole;
}

export interface UpdateOrganizationMemberRoleRecordInput {
  organizationId: string;
  memberId: string;
  role: AssignableOrganizationRole;
  allowedCurrentRoles: readonly OrganizationRole[];
  excludedUserIds: readonly string[];
}

export interface RemoveOrganizationMemberRecordInput {
  organizationId: string;
  memberId: string;
  allowedCurrentRoles: readonly OrganizationRole[];
  excludedUserIds: readonly string[];
}

export interface OrganizationMembershipRepository extends OrganizationMembershipLookupRepository {
  findById(membershipId: string): Promise<OrganizationMembership | null>;
  findDtoById(membershipId: string): Promise<OrganizationMemberDto | null>;
  findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembership | null>;
  listByUserId(userId: string): Promise<OrganizationMembership[]>;
  listByOrganization(
    organizationId: string,
    query: ListOrganizationMembersQuery,
  ): Promise<PaginatedResult<OrganizationMemberDto>>;
  addMember(input: AddOrganizationMemberRecordInput): Promise<OrganizationMemberDto>;
  updateMemberRole(
    input: UpdateOrganizationMemberRoleRecordInput,
  ): Promise<OrganizationMemberDto | null>;
  removeMember(input: RemoveOrganizationMemberRecordInput): Promise<OrganizationMemberDto | null>;
}

const POPULATED_USER_FIELDS = '_id username email name';

function toValidObjectIds(ids: readonly string[]): mongoose.Types.ObjectId[] {
  return ids
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
}

function sanitizeAllowedRoles(roles: readonly OrganizationRole[]): OrganizationRole[] {
  return roles.filter((role) => role !== 'owner');
}

/**
 * Mongoose-backed persistence adapter for organization memberships.
 * Implements Phase 5 OrganizationMembershipLookupRepository directly so authorization
 * queries use live MongoDB membership records without duplicating lookup logic.
 */
export class MongooseOrganizationMembershipRepository implements OrganizationMembershipRepository {
  async findById(membershipId: string): Promise<OrganizationMembership | null> {
    if (!mongoose.isValidObjectId(membershipId)) {
      return null;
    }

    const doc = await OrganizationMembershipModel.findById(membershipId)
      .lean<OrganizationMembershipLeanDocument>()
      .exec();

    return doc ? toOrganizationMembership(doc) : null;
  }

  async findDtoById(membershipId: string): Promise<OrganizationMemberDto | null> {
    if (!mongoose.isValidObjectId(membershipId)) {
      return null;
    }

    const doc = await OrganizationMembershipModel.findById(membershipId)
      .populate<{ userId: PopulatedOrganizationMemberUser | null }>('userId', POPULATED_USER_FIELDS)
      .lean<OrganizationMemberPopulatedLeanDocument>()
      .exec();

    return doc ? toOrganizationMemberDto(doc) : null;
  }

  async findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembership | null> {
    if (!mongoose.isValidObjectId(organizationId) || !mongoose.isValidObjectId(userId)) {
      return null;
    }

    const doc = await OrganizationMembershipModel.findOne({
      organizationId: new mongoose.Types.ObjectId(organizationId),
      userId: new mongoose.Types.ObjectId(userId),
    })
      .lean<OrganizationMembershipLeanDocument>()
      .exec();

    return doc ? toOrganizationMembership(doc) : null;
  }

  async listByUserId(userId: string): Promise<OrganizationMembership[]> {
    if (!mongoose.isValidObjectId(userId)) {
      return [];
    }

    const docs = await OrganizationMembershipModel.find({
      userId: new mongoose.Types.ObjectId(userId),
    })
      .lean<OrganizationMembershipLeanDocument[]>()
      .exec();

    return docs.map(toOrganizationMembership);
  }

  async listByOrganization(
    organizationId: string,
    query: ListOrganizationMembersQuery,
  ): Promise<PaginatedResult<OrganizationMemberDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;

    if (!mongoose.isValidObjectId(organizationId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const orgObjectId = new mongoose.Types.ObjectId(organizationId);
    const filter = { organizationId: orgObjectId };

    const [total, docs] = await Promise.all([
      OrganizationMembershipModel.countDocuments(filter).exec(),
      OrganizationMembershipModel.find(filter)
        .sort({ createdAt: sortDirection, _id: sortDirection })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate<{ userId: PopulatedOrganizationMemberUser | null }>(
          'userId',
          POPULATED_USER_FIELDS,
        )
        .lean<OrganizationMemberPopulatedLeanDocument[]>()
        .exec(),
    ]);

    const items = docs
      .map(toOrganizationMemberDto)
      .filter((member): member is OrganizationMemberDto => member !== null);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async addMember(input: AddOrganizationMemberRecordInput): Promise<OrganizationMemberDto> {
    if (
      !mongoose.isValidObjectId(input.organizationId) ||
      !mongoose.isValidObjectId(input.userId)
    ) {
      throw AppError.badRequest('Invalid organization or user identifier');
    }

    if ((input.role as OrganizationRole) === 'owner') {
      throw AppError.forbidden('Forbidden');
    }

    try {
      const created = await OrganizationMembershipModel.create({
        organizationId: new mongoose.Types.ObjectId(input.organizationId),
        userId: new mongoose.Types.ObjectId(input.userId),
        role: input.role,
      });

      const dto = await this.findDtoById(String(created._id));
      if (!dto) {
        throw AppError.internal('Failed to load created organization member');
      }
      return dto;
    } catch (error) {
      const conflictError = mapOrganizationMembershipDuplicateKeyError(error);
      if (conflictError) {
        throw conflictError;
      }
      throw error;
    }
  }

  async updateMemberRole(
    input: UpdateOrganizationMemberRoleRecordInput,
  ): Promise<OrganizationMemberDto | null> {
    if (
      !mongoose.isValidObjectId(input.organizationId) ||
      !mongoose.isValidObjectId(input.memberId)
    ) {
      return null;
    }

    if ((input.role as OrganizationRole) === 'owner') {
      throw AppError.forbidden('Forbidden');
    }

    const safeAllowedRoles = sanitizeAllowedRoles(input.allowedCurrentRoles);
    if (safeAllowedRoles.length === 0) {
      return null;
    }

    const excludedObjectIds = toValidObjectIds(input.excludedUserIds);

    const updated = await OrganizationMembershipModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(input.memberId),
        organizationId: new mongoose.Types.ObjectId(input.organizationId),
        role: { $in: safeAllowedRoles },
        ...(excludedObjectIds.length > 0 ? { userId: { $nin: excludedObjectIds } } : {}),
      },
      { $set: { role: input.role } },
      { new: true, runValidators: true },
    )
      .populate<{ userId: PopulatedOrganizationMemberUser | null }>('userId', POPULATED_USER_FIELDS)
      .lean<OrganizationMemberPopulatedLeanDocument>()
      .exec();

    return updated ? toOrganizationMemberDto(updated) : null;
  }

  async removeMember(
    input: RemoveOrganizationMemberRecordInput,
  ): Promise<OrganizationMemberDto | null> {
    if (
      !mongoose.isValidObjectId(input.organizationId) ||
      !mongoose.isValidObjectId(input.memberId)
    ) {
      return null;
    }

    const safeAllowedRoles = sanitizeAllowedRoles(input.allowedCurrentRoles);
    if (safeAllowedRoles.length === 0) {
      return null;
    }

    const excludedObjectIds = toValidObjectIds(input.excludedUserIds);

    const deleted = await OrganizationMembershipModel.findOneAndDelete({
      _id: new mongoose.Types.ObjectId(input.memberId),
      organizationId: new mongoose.Types.ObjectId(input.organizationId),
      role: { $in: safeAllowedRoles },
      ...(excludedObjectIds.length > 0 ? { userId: { $nin: excludedObjectIds } } : {}),
    })
      .populate<{ userId: PopulatedOrganizationMemberUser | null }>('userId', POPULATED_USER_FIELDS)
      .lean<OrganizationMemberPopulatedLeanDocument>()
      .exec();

    return deleted ? toOrganizationMemberDto(deleted) : null;
  }
}
