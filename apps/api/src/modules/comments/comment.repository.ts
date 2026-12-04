import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { Comment, CommentDto, PaginatedResult, UserSummary } from '@trello/types';
import type { ListCommentsQuery } from '@trello/validation';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import { buildPaginationMeta } from '../../utils/pagination.js';
import { CardModel } from '../cards/card.model.js';
import { UserModel } from '../users/user.model.js';
import {
  CommentModel,
  toCommentDto,
  toPublicComment,
  type CommentLeanDocument,
} from './comment.model.js';

export interface CreateCommentRecordInput {
  cardId: string;
  listId?: string;
  boardId?: string;
  organizationId?: string;
  authorId: string;
  content: string;
}

export interface DeleteCommentRecordResult {
  deleted: true;
  comment: Comment;
}

export interface CommentRepository {
  findById(commentId: string): Promise<Comment | null>;
  listByCard(
    cardId: string,
    query?: Partial<ListCommentsQuery>,
  ): Promise<PaginatedResult<CommentDto>>;
  createComment(input: CreateCommentRecordInput): Promise<CommentDto>;
  updateComment(commentId: string, content: string): Promise<CommentDto | null>;
  deleteComment(commentId: string): Promise<DeleteCommentRecordResult | null>;
  countByCardId?(cardId: string): Promise<number>;
  updateListIdByCardId?(cardId: string, listId: string): Promise<number>;
  deleteByCardId?(cardId: string): Promise<number>;
  deleteByListId?(listId: string): Promise<number>;
  deleteByBoardId?(boardId: string): Promise<number>;
  deleteByOrganizationId?(organizationId: string): Promise<number>;
}

export interface MongooseCommentRepositoryOptions {
  logger?: Logger;
}

function buildFallbackAuthor(authorId: string): UserSummary {
  return {
    id: authorId,
    username: 'unknown',
    email: '',
    name: 'Unknown user',
  };
}

export class MongooseCommentRepository implements CommentRepository {
  private readonly logger: Logger;

  constructor(options: MongooseCommentRepositoryOptions = {}) {
    this.logger = options.logger ?? createSilentLogger();
  }

  async findById(commentId: string): Promise<Comment | null> {
    if (!mongoose.isValidObjectId(commentId)) {
      return null;
    }

    const doc = await CommentModel.findById(commentId).lean<CommentLeanDocument>().exec();
    return doc ? toPublicComment(doc) : null;
  }

  async listByCard(
    cardId: string,
    query: Partial<ListCommentsQuery> = {},
  ): Promise<PaginatedResult<CommentDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    if (!mongoose.isValidObjectId(cardId)) {
      return {
        items: [],
        meta: buildPaginationMeta(page, limit, 0),
      };
    }

    const cardObjectId = new mongoose.Types.ObjectId(cardId);
    const skip = (page - 1) * limit;
    const createdDirection = query.sortOrder === 'desc' ? -1 : 1;

    const [docs, total] = await Promise.all([
      CommentModel.find({ cardId: cardObjectId })
        .sort({ createdAt: createdDirection, _id: createdDirection })
        .skip(skip)
        .limit(limit)
        .lean<CommentLeanDocument[]>()
        .exec(),
      CommentModel.countDocuments({ cardId: cardObjectId }).exec(),
    ]);

    const comments = docs.map(toPublicComment);
    const authorMap = await this.loadAuthorsMap(comments.map((c) => c.authorId));

    return {
      items: comments.map((comment) =>
        toCommentDto(
          comment,
          authorMap.get(comment.authorId) ?? buildFallbackAuthor(comment.authorId),
        ),
      ),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async createComment(input: CreateCommentRecordInput): Promise<CommentDto> {
    if (!mongoose.isValidObjectId(input.cardId) || !mongoose.isValidObjectId(input.authorId)) {
      throw AppError.badRequest('Invalid card or author ID');
    }

    let listId = input.listId;
    let boardId = input.boardId;
    let organizationId = input.organizationId;

    if (!listId || !boardId || !organizationId) {
      const targetCard = await CardModel.findById(input.cardId)
        .select('listId boardId organizationId')
        .lean<{
          listId: mongoose.Types.ObjectId;
          boardId: mongoose.Types.ObjectId;
          organizationId: mongoose.Types.ObjectId;
        }>()
        .exec();

      if (!targetCard) {
        throw AppError.notFound('Target card not found');
      }

      listId = String(targetCard.listId);
      boardId = String(targetCard.boardId);
      organizationId = String(targetCard.organizationId);
    }

    const created = await CommentModel.create({
      cardId: new mongoose.Types.ObjectId(input.cardId),
      listId: new mongoose.Types.ObjectId(listId),
      boardId: new mongoose.Types.ObjectId(boardId),
      organizationId: new mongoose.Types.ObjectId(organizationId),
      authorId: new mongoose.Types.ObjectId(input.authorId),
      content: input.content.trim(),
      editedAt: null,
    });

    const comment = toPublicComment(created);
    const authorMap = await this.loadAuthorsMap([comment.authorId]);
    return toCommentDto(
      comment,
      authorMap.get(comment.authorId) ?? buildFallbackAuthor(comment.authorId),
    );
  }

  async updateComment(commentId: string, content: string): Promise<CommentDto | null> {
    if (!mongoose.isValidObjectId(commentId)) {
      return null;
    }

    const updated = await CommentModel.findByIdAndUpdate(
      commentId,
      {
        $set: {
          content: content.trim(),
          editedAt: new Date(),
        },
      },
      { new: true, runValidators: true },
    )
      .lean<CommentLeanDocument>()
      .exec();

    if (!updated) {
      return null;
    }

    const comment = toPublicComment(updated);
    const authorMap = await this.loadAuthorsMap([comment.authorId]);
    return toCommentDto(
      comment,
      authorMap.get(comment.authorId) ?? buildFallbackAuthor(comment.authorId),
    );
  }

  async deleteComment(commentId: string): Promise<DeleteCommentRecordResult | null> {
    if (!mongoose.isValidObjectId(commentId)) {
      return null;
    }

    const deleted = await CommentModel.findByIdAndDelete(commentId)
      .lean<CommentLeanDocument>()
      .exec();

    if (!deleted) {
      return null;
    }

    return {
      deleted: true,
      comment: toPublicComment(deleted),
    };
  }

  async countByCardId(cardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(cardId)) {
      return 0;
    }

    return CommentModel.countDocuments({ cardId: new mongoose.Types.ObjectId(cardId) }).exec();
  }

  async updateListIdByCardId(cardId: string, listId: string): Promise<number> {
    if (!mongoose.isValidObjectId(cardId) || !mongoose.isValidObjectId(listId)) {
      return 0;
    }

    const res = await CommentModel.updateMany(
      { cardId: new mongoose.Types.ObjectId(cardId) },
      { $set: { listId: new mongoose.Types.ObjectId(listId) } },
    ).exec();

    return res.modifiedCount ?? 0;
  }

  async deleteByCardId(cardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(cardId)) {
      return 0;
    }

    const res = await CommentModel.deleteMany({
      cardId: new mongoose.Types.ObjectId(cardId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByListId(listId: string): Promise<number> {
    if (!mongoose.isValidObjectId(listId)) {
      return 0;
    }

    const res = await CommentModel.deleteMany({
      listId: new mongoose.Types.ObjectId(listId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    if (!mongoose.isValidObjectId(boardId)) {
      return 0;
    }

    const res = await CommentModel.deleteMany({
      boardId: new mongoose.Types.ObjectId(boardId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    if (!mongoose.isValidObjectId(organizationId)) {
      return 0;
    }

    const res = await CommentModel.deleteMany({
      organizationId: new mongoose.Types.ObjectId(organizationId),
    }).exec();
    return res.deletedCount ?? 0;
  }

  private async loadAuthorsMap(authorIds: readonly string[]): Promise<Map<string, UserSummary>> {
    const validIds = Array.from(new Set(authorIds)).filter((id) => mongoose.isValidObjectId(id));
    const map = new Map<string, UserSummary>();
    if (validIds.length === 0) {
      return map;
    }

    const users = await UserModel.find({ _id: { $in: validIds } })
      .select('username email name')
      .lean<
        Array<{ _id: mongoose.Types.ObjectId; username: string; email: string; name: string }>
      >()
      .exec();

    for (const user of users) {
      const id = String(user._id);
      map.set(id, {
        id,
        username: user.username,
        email: user.email,
        name: user.name,
      });
    }

    this.logger.debug?.(
      { requested: validIds.length, found: users.length },
      'Loaded comment authors',
    );
    return map;
  }
}
