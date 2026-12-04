import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { Label, PaginatedResult } from '@trello/types';
import type { ListLabelsQuery } from '@trello/validation';
import { createSilentLogger } from '../../config/logger.js';
import {
  runWithOptionalTransaction,
  type TransactionExecutionMode,
  type TransactionSessionClient,
} from '../../database/transaction.js';
import { AppError } from '../../utils/errors.js';
import { buildPaginationMeta } from '../../utils/pagination.js';
import { BoardModel } from '../boards/board.model.js';
import { CardModel } from '../cards/card.model.js';
import {
  LabelModel,
  mapLabelDuplicateKeyError,
  toPublicLabel,
  type LabelLeanDocument,
} from './label.model.js';

export interface CreateLabelRecordInput {
  boardId: string;
  organizationId?: string;
  name: string;
  color: string;
}

export interface UpdateLabelRecordInput {
  name?: string;
  color?: string;
}

export interface DeleteLabelCascadeResult {
  label: Label;
  detachedCardsCount: number;
  consistencyMode: TransactionExecutionMode;
}

export interface LabelRepository {
  findById(labelId: string): Promise<Label | null>;
  findByIds(labelIds: readonly string[]): Promise<Label[]>;
  listByBoard(boardId: string, query?: Partial<ListLabelsQuery>): Promise<PaginatedResult<Label>>;
  createLabel(input: CreateLabelRecordInput): Promise<Label>;
  updateLabel(labelId: string, input: UpdateLabelRecordInput): Promise<Label | null>;
  deleteLabelCascade(labelId: string): Promise<DeleteLabelCascadeResult | null>;
  deleteByBoardId?(boardId: string): Promise<number>;
  deleteByOrganizationId?(organizationId: string): Promise<number>;
}

export interface MongooseLabelRepositoryOptions {
  logger?: Logger;
  transactionClient?: TransactionSessionClient;
}

export class MongooseLabelRepository implements LabelRepository {
  private readonly logger: Logger;
  private readonly transactionClient?: TransactionSessionClient;

  constructor(options: MongooseLabelRepositoryOptions = {}) {
    this.logger = options.logger ?? createSilentLogger();
    this.transactionClient = options.transactionClient;
  }

  async findById(labelId: string): Promise<Label | null> {
    if (!mongoose.isValidObjectId(labelId)) {
      return null;
    }

    const doc = await LabelModel.findById(labelId).lean<LabelLeanDocument>().exec();
    return doc ? toPublicLabel(doc) : null;
  }

  async findByIds(labelIds: readonly string[]): Promise<Label[]> {
    const validIds = Array.from(new Set(labelIds)).filter((id) => mongoose.isValidObjectId(id));
    if (validIds.length === 0) {
      return [];
    }

    const docs = await LabelModel.find({ _id: { $in: validIds } })
      .sort({ name: 1, _id: 1 })
      .lean<LabelLeanDocument[]>()
      .exec();

    return docs.map(toPublicLabel);
  }

  async listByBoard(
    boardId: string,
    query: Partial<ListLabelsQuery> = {},
  ): Promise<PaginatedResult<Label>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    if (!mongoose.isValidObjectId(boardId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const boardObjectId = new mongoose.Types.ObjectId(boardId);
    const skip = (page - 1) * limit;
    const nameDirection = query.sortOrder === 'desc' ? -1 : 1;

    const [docs, total] = await Promise.all([
      LabelModel.find({ boardId: boardObjectId })
        .sort({ normalizedName: nameDirection, _id: nameDirection })
        .skip(skip)
        .limit(limit)
        .lean<LabelLeanDocument[]>()
        .exec(),
      LabelModel.countDocuments({ boardId: boardObjectId }).exec(),
    ]);

    return {
      items: docs.map(toPublicLabel),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async createLabel(input: CreateLabelRecordInput): Promise<Label> {
    if (!mongoose.isValidObjectId(input.boardId)) {
      throw AppError.badRequest('Invalid board ID');
    }

    let organizationId = input.organizationId;
    if (!organizationId) {
      const board = await BoardModel.findById(input.boardId)
        .select('organizationId')
        .lean<{ organizationId: mongoose.Types.ObjectId }>()
        .exec();

      if (!board) {
        throw AppError.notFound('Board not found');
      }

      organizationId = String(board.organizationId);
    }

    const trimmedName = input.name.trim();
    const normalizedColor = input.color.trim().toUpperCase();

    try {
      const created = await LabelModel.create({
        boardId: new mongoose.Types.ObjectId(input.boardId),
        organizationId: new mongoose.Types.ObjectId(organizationId),
        name: trimmedName,
        normalizedName: trimmedName.toLowerCase(),
        color: normalizedColor,
      });

      return toPublicLabel(created);
    } catch (error) {
      const duplicateError = mapLabelDuplicateKeyError(error);
      if (duplicateError) {
        throw duplicateError;
      }
      throw error;
    }
  }

  async updateLabel(labelId: string, input: UpdateLabelRecordInput): Promise<Label | null> {
    if (!mongoose.isValidObjectId(labelId)) {
      return null;
    }

    const updateSet: Record<string, unknown> = {};
    if (input.name !== undefined) {
      const trimmedName = input.name.trim();
      updateSet.name = trimmedName;
      updateSet.normalizedName = trimmedName.toLowerCase();
    }
    if (input.color !== undefined) {
      updateSet.color = input.color.trim().toUpperCase();
    }

    try {
      const updated = await LabelModel.findByIdAndUpdate(
        labelId,
        { $set: updateSet },
        { new: true, runValidators: true },
      )
        .lean<LabelLeanDocument>()
        .exec();

      return updated ? toPublicLabel(updated) : null;
    } catch (error) {
      const duplicateError = mapLabelDuplicateKeyError(error);
      if (duplicateError) {
        throw duplicateError;
      }
      throw error;
    }
  }

  async deleteLabelCascade(labelId: string): Promise<DeleteLabelCascadeResult | null> {
    if (!mongoose.isValidObjectId(labelId)) {
      return null;
    }

    const labelObjectId = new mongoose.Types.ObjectId(labelId);

    const { result, mode } = await runWithOptionalTransaction({
      client: this.transactionClient,
      logger: this.logger,
      operationName: 'label:deleteLabelCascade',
      runTransactional: async (session) => {
        const deleted = await LabelModel.findByIdAndDelete(labelObjectId, { session })
          .lean<LabelLeanDocument>()
          .exec();

        if (!deleted) {
          return null;
        }

        const pullResult = await CardModel.updateMany(
          { boardId: deleted.boardId, labelIds: labelObjectId },
          { $pull: { labelIds: labelObjectId } },
          { session },
        ).exec();

        return {
          label: toPublicLabel(deleted),
          detachedCardsCount: pullResult.modifiedCount ?? 0,
        };
      },
      runCompensating: async () => {
        const deleted = await LabelModel.findByIdAndDelete(labelObjectId)
          .lean<LabelLeanDocument>()
          .exec();

        if (!deleted) {
          return null;
        }

        try {
          const pullResult = await CardModel.updateMany(
            { boardId: deleted.boardId, labelIds: labelObjectId },
            { $pull: { labelIds: labelObjectId } },
          ).exec();

          return {
            label: toPublicLabel(deleted),
            detachedCardsCount: pullResult.modifiedCount ?? 0,
          };
        } catch (cleanupError) {
          this.logger.error(
            {
              err: cleanupError,
              labelId,
              boardId: String(deleted.boardId),
            },
            'Failed to detach deleted label from board cards',
          );
          throw AppError.internal('Failed to complete label deletion cleanly', cleanupError);
        }
      },
    });

    if (!result) {
      return null;
    }

    return {
      label: result.label,
      detachedCardsCount: result.detachedCardsCount,
      consistencyMode: mode,
    };
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId)) {
      return 0;
    }

    const res = await LabelModel.deleteMany({
      boardId: new mongoose.Types.ObjectId(boardId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return 0;
    }

    const res = await LabelModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
    }).exec();
    return res.deletedCount ?? 0;
  }
}
