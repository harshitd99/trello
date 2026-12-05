import mongoose from 'mongoose';
import type { BoardMemberDto, BoardMembership, BoardRole, PaginatedResult } from '@trello/types';
import type { ListBoardMembersQuery } from '@trello/validation';
import type { BoardMembershipLookupRepository } from '../../authorization/types.js';
import { AppError, buildPaginationMeta } from '../../utils/index.js';
import {
  BoardMembershipModel,
  mapBoardMembershipDuplicateKeyError,
  toBoardMemberDto,
  toBoardMembership,
  type BoardMemberPopulatedLeanDocument,
  type BoardMembershipLeanDocument,
  type PopulatedBoardMemberUser,
} from './board-membership.model.js';

export interface AddBoardMemberRecordInput {
  boardId: string;
  organizationId: string;
  userId: string;
  role: BoardRole;
}

export interface UpdateBoardMemberRoleRecordInput {
  boardId: string;
  organizationId: string;
  memberId: string;
  role: BoardRole;
  excludedUserIds: readonly string[];
}

export interface RemoveBoardMemberRecordInput {
  boardId: string;
  organizationId: string;
  memberId: string;
  excludedUserIds: readonly string[];
}

export interface BoardMembershipRepository extends BoardMembershipLookupRepository {
  findById(membershipId: string): Promise<BoardMembership | null>;
  findDtoById(membershipId: string): Promise<BoardMemberDto | null>;
  findByBoardAndUser(boardId: string, userId: string): Promise<BoardMembership | null>;
  listBoardIdsByOrganizationAndUser?(organizationId: string, userId: string): Promise<string[]>;
  listByBoard(
    boardId: string,
    query: ListBoardMembersQuery,
  ): Promise<PaginatedResult<BoardMemberDto>>;
  addMember(input: AddBoardMemberRecordInput): Promise<BoardMemberDto>;
  updateMemberRole(input: UpdateBoardMemberRoleRecordInput): Promise<BoardMemberDto | null>;
  removeMember(input: RemoveBoardMemberRecordInput): Promise<BoardMemberDto | null>;
  removeByOrganizationAndUser?(organizationId: string, userId: string): Promise<number>;
}

const POPULATED_USER_FIELDS = '_id username email name';

function toValidObjectIds(ids: readonly string[]): mongoose.Types.ObjectId[] {
  return ids
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
}

/**
 * Mongoose-backed persistence adapter for board memberships.
 * Implements Phase 5 BoardMembershipLookupRepository directly so authorization
 * queries use live MongoDB membership records without duplicating lookup logic.
 */
export class MongooseBoardMembershipRepository implements BoardMembershipRepository {
  async findById(membershipId: string): Promise<BoardMembership | null> {
    if (!mongoose.isValidObjectId(membershipId)) {
      return null;
    }

    const doc = await BoardMembershipModel.findById(membershipId)
      .lean<BoardMembershipLeanDocument>()
      .exec();

    return doc ? toBoardMembership(doc) : null;
  }

  async findDtoById(membershipId: string): Promise<BoardMemberDto | null> {
    if (!mongoose.isValidObjectId(membershipId)) {
      return null;
    }

    const doc = await BoardMembershipModel.findById(membershipId)
      .populate<{ userId: PopulatedBoardMemberUser | null }>('userId', POPULATED_USER_FIELDS)
      .lean<BoardMemberPopulatedLeanDocument>()
      .exec();

    return doc ? toBoardMemberDto(doc) : null;
  }

  async findByBoardAndUser(boardId: string, userId: string): Promise<BoardMembership | null> {
    if (!mongoose.isValidObjectId(boardId) || !mongoose.isValidObjectId(userId)) {
      return null;
    }

    const doc = await BoardMembershipModel.findOne({
      boardId: new mongoose.Types.ObjectId(boardId),
      userId: new mongoose.Types.ObjectId(userId),
    })
      .lean<BoardMembershipLeanDocument>()
      .exec();

    return doc ? toBoardMembership(doc) : null;
  }

  async listByBoard(
    boardId: string,
    query: ListBoardMembersQuery,
  ): Promise<PaginatedResult<BoardMemberDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;

    if (!mongoose.isValidObjectId(boardId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const boardObjectId = new mongoose.Types.ObjectId(boardId);
    const filter = { boardId: boardObjectId };

    const [total, docs] = await Promise.all([
      BoardMembershipModel.countDocuments(filter).exec(),
      BoardMembershipModel.find(filter)
        .sort({ createdAt: sortDirection, _id: sortDirection })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate<{ userId: PopulatedBoardMemberUser | null }>('userId', POPULATED_USER_FIELDS)
        .lean<BoardMemberPopulatedLeanDocument[]>()
        .exec(),
    ]);

    const items = docs
      .map(toBoardMemberDto)
      .filter((member): member is BoardMemberDto => member !== null);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async addMember(input: AddBoardMemberRecordInput): Promise<BoardMemberDto> {
    if (
      !mongoose.isValidObjectId(input.boardId) ||
      !mongoose.isValidObjectId(input.organizationId) ||
      !mongoose.isValidObjectId(input.userId)
    ) {
      throw AppError.badRequest('Invalid board, organization, or user identifier');
    }

    try {
      const created = await BoardMembershipModel.create({
        boardId: new mongoose.Types.ObjectId(input.boardId),
        organizationId: new mongoose.Types.ObjectId(input.organizationId),
        userId: new mongoose.Types.ObjectId(input.userId),
        role: input.role,
      });

      const dto = await this.findDtoById(String(created._id));
      if (!dto) {
        throw AppError.internal('Failed to load created board member');
      }
      return dto;
    } catch (error) {
      const conflictError = mapBoardMembershipDuplicateKeyError(error);
      if (conflictError) {
        throw conflictError;
      }
      throw error;
    }
  }

  async updateMemberRole(input: UpdateBoardMemberRoleRecordInput): Promise<BoardMemberDto | null> {
    if (
      !mongoose.isValidObjectId(input.boardId) ||
      !mongoose.isValidObjectId(input.organizationId) ||
      !mongoose.isValidObjectId(input.memberId)
    ) {
      return null;
    }

    const excludedObjectIds = toValidObjectIds(input.excludedUserIds);

    const updated = await BoardMembershipModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(input.memberId),
        boardId: new mongoose.Types.ObjectId(input.boardId),
        organizationId: new mongoose.Types.ObjectId(input.organizationId),
        ...(excludedObjectIds.length > 0 ? { userId: { $nin: excludedObjectIds } } : {}),
      },
      { $set: { role: input.role } },
      { new: true, runValidators: true },
    )
      .populate<{ userId: PopulatedBoardMemberUser | null }>('userId', POPULATED_USER_FIELDS)
      .lean<BoardMemberPopulatedLeanDocument>()
      .exec();

    return updated ? toBoardMemberDto(updated) : null;
  }

  async removeMember(input: RemoveBoardMemberRecordInput): Promise<BoardMemberDto | null> {
    if (
      !mongoose.isValidObjectId(input.boardId) ||
      !mongoose.isValidObjectId(input.organizationId) ||
      !mongoose.isValidObjectId(input.memberId)
    ) {
      return null;
    }

    const excludedObjectIds = toValidObjectIds(input.excludedUserIds);

    const deleted = await BoardMembershipModel.findOneAndDelete({
      _id: new mongoose.Types.ObjectId(input.memberId),
      boardId: new mongoose.Types.ObjectId(input.boardId),
      organizationId: new mongoose.Types.ObjectId(input.organizationId),
      ...(excludedObjectIds.length > 0 ? { userId: { $nin: excludedObjectIds } } : {}),
    })
      .populate<{ userId: PopulatedBoardMemberUser | null }>('userId', POPULATED_USER_FIELDS)
      .lean<BoardMemberPopulatedLeanDocument>()
      .exec();

    return deleted ? toBoardMemberDto(deleted) : null;
  }

  async removeByOrganizationAndUser(organizationId: string, userId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId) || !mongoose.isValidObjectId(userId)) {
      return 0;
    }

    const result = await BoardMembershipModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
      userId: new mongoose.Types.ObjectId(userId),
    }).exec();

    return result.deletedCount ?? 0;
  }

  async listBoardIdsByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<string[]> {
    if (!mongoose.isValidObjectId(organizationId) || !mongoose.isValidObjectId(userId)) {
      return [];
    }

    const boardIds = await BoardMembershipModel.distinct('boardId', {
      organizationId: new mongoose.Types.ObjectId(organizationId),
      userId: new mongoose.Types.ObjectId(userId),
    }).exec();

    return boardIds.map((id) => String(id));
  }
}
