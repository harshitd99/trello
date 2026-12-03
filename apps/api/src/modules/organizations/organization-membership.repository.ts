import mongoose from 'mongoose';
import type { OrganizationMembership } from '@trello/types';
import type { OrganizationMembershipLookupRepository } from '../../authorization/types.js';
import {
  OrganizationMembershipModel,
  toOrganizationMembership,
  type OrganizationMembershipLeanDocument,
} from './organization-membership.model.js';

export interface OrganizationMembershipRepository extends OrganizationMembershipLookupRepository {
  findById(membershipId: string): Promise<OrganizationMembership | null>;
  findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembership | null>;
  listByUserId(userId: string): Promise<OrganizationMembership[]>;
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
}
