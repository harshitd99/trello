import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type {
  Board,
  BoardMembership,
  BoardRole,
  BoardSummary,
  PaginatedResult,
} from '@trello/types';
import type { ListBoardsQuery } from '@trello/validation';
import type { BoardLookupRepository } from '../../authorization/types.js';
import { createSilentLogger } from '../../config/logger.js';
import {
  runWithOptionalTransaction,
  type TransactionExecutionMode,
  type TransactionSessionClient,
} from '../../database/index.js';
import { AppError, buildPaginationMeta } from '../../utils/index.js';
import {
  OrganizationMembershipModel,
  type OrganizationMembershipLeanDocument,
} from '../organizations/organization-membership.model.js';
import {
  BoardMembershipModel,
  mapBoardMembershipDuplicateKeyError,
  toBoardMembership,
  type BoardMembershipLeanDocument,
} from './board-membership.model.js';
import { BoardModel, toPublicBoard, type BoardLeanDocument } from './board.model.js';

export interface CreateBoardWithAdminInput {
  organizationId: string;
  name: string;
  description?: string;
  createdById: string;
}

export interface CreateBoardWithAdminResult {
  board: Board;
  membership: BoardMembership;
  consistencyMode: TransactionExecutionMode;
}

export interface UpdateBoardRecordInput {
  name?: string;
  description?: string;
  isArchived?: boolean;
}

export interface DeleteBoardCascadeResult {
  board: Board;
  deletedMembershipCount: number;
  consistencyMode: TransactionExecutionMode;
}

export interface DeleteBoardsByOrganizationResult {
  deletedBoardCount: number;
  deletedMembershipCount: number;
  consistencyMode: TransactionExecutionMode;
}

export interface BoardRepository extends BoardLookupRepository {
  findById(boardId: string): Promise<Board | null>;
  createWithCreatorAdmin(input: CreateBoardWithAdminInput): Promise<CreateBoardWithAdminResult>;
  listForUser(userId: string, query: ListBoardsQuery): Promise<PaginatedResult<BoardSummary>>;
  updateById(boardId: string, input: UpdateBoardRecordInput): Promise<Board | null>;
  deleteByIdCascade(boardId: string): Promise<DeleteBoardCascadeResult | null>;
  deleteByOrganizationCascade?(organizationId: string): Promise<DeleteBoardsByOrganizationResult>;
}

export interface MongooseBoardRepositoryOptions {
  logger?: Logger;
  transactionClient?: TransactionSessionClient;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mapCreateError(error: unknown): Error {
  const membershipConflict = mapBoardMembershipDuplicateKeyError(error);
  if (membershipConflict) {
    return membershipConflict;
  }
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Mongoose-backed persistence adapter for boards.
 * Uses MongoDB multi-document transactions when supported by the server topology
 * and falls back to explicit ordered compensating operations on standalone servers.
 */
export class MongooseBoardRepository implements BoardRepository {
  private readonly logger: Logger;
  private readonly transactionClient?: TransactionSessionClient;

  constructor(options: MongooseBoardRepositoryOptions = {}) {
    this.logger = options.logger ?? createSilentLogger();
    this.transactionClient = options.transactionClient;
  }

  async findById(boardId: string): Promise<Board | null> {
    if (!mongoose.isValidObjectId(boardId)) {
      return null;
    }

    const doc = await BoardModel.findById(boardId).lean<BoardLeanDocument>().exec();
    return doc ? toPublicBoard(doc) : null;
  }

  async createWithCreatorAdmin(
    input: CreateBoardWithAdminInput,
  ): Promise<CreateBoardWithAdminResult> {
    if (
      !mongoose.isValidObjectId(input.organizationId) ||
      !mongoose.isValidObjectId(input.createdById)
    ) {
      throw AppError.badRequest('Invalid organization or user identifier');
    }

    const orgObjectId = new mongoose.Types.ObjectId(input.organizationId);
    const creatorObjectId = new mongoose.Types.ObjectId(input.createdById);
    const trimmedName = input.name.trim();
    const trimmedDescription =
      typeof input.description === 'string' && input.description.trim().length > 0
        ? input.description.trim()
        : undefined;

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'board:createWithCreatorAdmin',
      runTransactional: async (session) => {
        try {
          const [createdBoard] = await BoardModel.create(
            [
              {
                organizationId: orgObjectId,
                name: trimmedName,
                ...(trimmedDescription !== undefined ? { description: trimmedDescription } : {}),
                createdById: creatorObjectId,
                isArchived: false,
              },
            ],
            { session },
          );

          const [createdMembership] = await BoardMembershipModel.create(
            [
              {
                boardId: createdBoard!._id,
                organizationId: orgObjectId,
                userId: creatorObjectId,
                role: 'admin',
              },
            ],
            { session },
          );

          return {
            board: toPublicBoard(createdBoard!),
            membership: toBoardMembership(createdMembership!),
          };
        } catch (error) {
          throw mapCreateError(error);
        }
      },
      runCompensating: async () => {
        let createdBoardDocId: mongoose.Types.ObjectId | undefined;

        try {
          const createdBoard = await BoardModel.create({
            organizationId: orgObjectId,
            name: trimmedName,
            ...(trimmedDescription !== undefined ? { description: trimmedDescription } : {}),
            createdById: creatorObjectId,
            isArchived: false,
          });
          createdBoardDocId = createdBoard._id;

          const createdMembership = await BoardMembershipModel.create({
            boardId: createdBoard._id,
            organizationId: orgObjectId,
            userId: creatorObjectId,
            role: 'admin',
          });

          return {
            board: toPublicBoard(createdBoard),
            membership: toBoardMembership(createdMembership),
          };
        } catch (error) {
          if (createdBoardDocId) {
            try {
              await BoardModel.deleteOne({ _id: createdBoardDocId }).exec();
            } catch (rollbackError) {
              this.logger.error(
                {
                  err: rollbackError,
                  originalError: error,
                  boardId: String(createdBoardDocId),
                  organizationId: input.organizationId,
                  createdById: input.createdById,
                },
                'Compensating rollback failed after board admin membership creation failure',
              );
              throw AppError.internal('Failed to complete board creation cleanly', rollbackError);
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
    query: ListBoardsQuery,
  ): Promise<PaginatedResult<BoardSummary>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;

    if (!mongoose.isValidObjectId(userId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    if (query.organizationId && !mongoose.isValidObjectId(query.organizationId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);
    const orgMembershipFilter: Record<string, unknown> = { userId: userObjectId };
    if (query.organizationId) {
      orgMembershipFilter.organizationId = new mongoose.Types.ObjectId(query.organizationId);
    }

    // Board visibility requires BOTH an active OrganizationMembership and a BoardMembership.
    const orgMemberships = await OrganizationMembershipModel.find(orgMembershipFilter)
      .lean<OrganizationMembershipLeanDocument[]>()
      .exec();

    const activeOrgObjectIds: mongoose.Types.ObjectId[] = [];
    for (const orgMembership of orgMemberships) {
      const orgId = String(orgMembership.organizationId);
      if (mongoose.isValidObjectId(orgId)) {
        activeOrgObjectIds.push(new mongoose.Types.ObjectId(orgId));
      }
    }

    if (activeOrgObjectIds.length === 0) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const boardMemberships = await BoardMembershipModel.find({
      userId: userObjectId,
      organizationId: { $in: activeOrgObjectIds },
    })
      .lean<BoardMembershipLeanDocument[]>()
      .exec();

    if (boardMemberships.length === 0) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const roleByBoardId = new Map<string, BoardRole>();
    const boardObjectIds: mongoose.Types.ObjectId[] = [];

    for (const membership of boardMemberships) {
      const boardId = String(membership.boardId);
      roleByBoardId.set(boardId, membership.role);
      if (mongoose.isValidObjectId(boardId)) {
        boardObjectIds.push(new mongoose.Types.ObjectId(boardId));
      }
    }

    if (boardObjectIds.length === 0) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const filter: Record<string, unknown> = {
      _id: { $in: boardObjectIds },
      organizationId: { $in: activeOrgObjectIds },
    };

    if (!query.includeArchived) {
      filter.isArchived = false;
    }

    if (query.search && query.search.trim().length > 0) {
      filter.name = new RegExp(escapeRegExp(query.search.trim()), 'i');
    }

    const [total, boardDocs] = await Promise.all([
      BoardModel.countDocuments(filter).exec(),
      BoardModel.find(filter)
        .sort({ createdAt: sortDirection, _id: sortDirection })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<BoardLeanDocument[]>()
        .exec(),
    ]);

    const items: BoardSummary[] = [];
    for (const boardDoc of boardDocs) {
      const board = toPublicBoard(boardDoc);
      const role = roleByBoardId.get(board.id);
      if (role) {
        items.push({ ...board, role });
      }
    }

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async updateById(boardId: string, input: UpdateBoardRecordInput): Promise<Board | null> {
    if (!mongoose.isValidObjectId(boardId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (input.name !== undefined) {
      updateSet.name = input.name.trim();
    }
    if (input.description !== undefined) {
      updateSet.description = input.description.trim();
    }
    if (input.isArchived !== undefined) {
      updateSet.isArchived = input.isArchived;
    }

    const updated = await BoardModel.findByIdAndUpdate(
      boardId,
      { $set: updateSet },
      { new: true, runValidators: true },
    )
      .lean<BoardLeanDocument>()
      .exec();

    return updated ? toPublicBoard(updated) : null;
  }

  async deleteByIdCascade(boardId: string): Promise<DeleteBoardCascadeResult | null> {
    if (!mongoose.isValidObjectId(boardId)) {
      return null;
    }

    const boardObjectId = new mongoose.Types.ObjectId(boardId);

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'board:deleteByIdCascade',
      runTransactional: async (session) => {
        const deletedBoard = await BoardModel.findOneAndDelete({ _id: boardObjectId }, { session })
          .lean<BoardLeanDocument>()
          .exec();

        if (!deletedBoard) {
          return null;
        }

        const membershipDelete = await BoardMembershipModel.deleteMany(
          { boardId: boardObjectId },
          { session },
        ).exec();

        return {
          board: toPublicBoard(deletedBoard),
          deletedMembershipCount: membershipDelete.deletedCount ?? 0,
        };
      },
      runCompensating: async () => {
        // Delete Board first so Phase 5 policies deny all access immediately even if cleanup fails.
        const deletedBoard = await BoardModel.findOneAndDelete({ _id: boardObjectId })
          .lean<BoardLeanDocument>()
          .exec();

        if (!deletedBoard) {
          return null;
        }

        try {
          const membershipDelete = await BoardMembershipModel.deleteMany({
            boardId: boardObjectId,
          }).exec();

          return {
            board: toPublicBoard(deletedBoard),
            deletedMembershipCount: membershipDelete.deletedCount ?? 0,
          };
        } catch (membershipError) {
          this.logger.error(
            {
              err: membershipError,
              boardId,
            },
            'Partial failure during standalone board deletion: board deleted, membership cleanup failed',
          );
          throw AppError.internal('Failed to complete board deletion cleanly', membershipError);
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

  async deleteByOrganizationCascade(
    organizationId: string,
  ): Promise<DeleteBoardsByOrganizationResult> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return {
        deletedBoardCount: 0,
        deletedMembershipCount: 0,
        consistencyMode: 'compensating_fallback',
      };
    }

    const orgObjectId = new mongoose.Types.ObjectId(organizationId);

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'board:deleteByOrganizationCascade',
      runTransactional: async (session) => {
        const boardDelete = await BoardModel.deleteMany(
          { organizationId: orgObjectId },
          { session },
        ).exec();
        const membershipDelete = await BoardMembershipModel.deleteMany(
          { organizationId: orgObjectId },
          { session },
        ).exec();

        return {
          deletedBoardCount: boardDelete.deletedCount ?? 0,
          deletedMembershipCount: membershipDelete.deletedCount ?? 0,
        };
      },
      runCompensating: async () => {
        const boardDelete = await BoardModel.deleteMany({ organizationId: orgObjectId }).exec();
        const membershipDelete = await BoardMembershipModel.deleteMany({
          organizationId: orgObjectId,
        }).exec();

        return {
          deletedBoardCount: boardDelete.deletedCount ?? 0,
          deletedMembershipCount: membershipDelete.deletedCount ?? 0,
        };
      },
    });

    return {
      ...result,
      consistencyMode: mode,
    };
  }
}
