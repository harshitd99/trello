import mongoose from 'mongoose';
import type { Comment, CommentDto, Label, PaginatedResult, UserSummary } from '@trello/types';
import type { ListCommentsQuery, ListLabelsQuery } from '@trello/validation';
import type {
  CommentRepository,
  CreateCommentRecordInput,
  DeleteCommentRecordResult,
} from '../../src/modules/comments/index.js';
import type {
  CreateLabelRecordInput,
  DeleteLabelCascadeResult,
  LabelRepository,
  UpdateLabelRecordInput,
} from '../../src/modules/labels/index.js';
import { AppError, buildPaginationMeta } from '../../src/utils/index.js';
import type { InMemoryUserRepository } from './in-memory-auth-repositories.js';
import type { InMemoryBoardStore } from './in-memory-board-repositories.js';
import type { InMemoryCardStore } from './in-memory-card-repositories.js';

function newId(): string {
  return new mongoose.Types.ObjectId().toHexString();
}

export class InMemoryCommentStore implements CommentRepository {
  private readonly items = new Map<string, Comment>();
  private readonly cardStore: InMemoryCardStore;
  private readonly userStore?: InMemoryUserRepository;

  constructor(options: { cardStore: InMemoryCardStore; userStore?: InMemoryUserRepository }) {
    this.cardStore = options.cardStore;
    this.userStore = options.userStore;
  }

  async findById(commentId: string): Promise<Comment | null> {
    const item = this.items.get(commentId);
    return item ? { ...item } : null;
  }

  async listByCard(
    cardId: string,
    query: Partial<ListCommentsQuery> = {},
  ): Promise<PaginatedResult<CommentDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const dir = query.sortOrder === 'desc' ? -1 : 1;

    const filtered = Array.from(this.items.values())
      .filter((comment) => comment.cardId === cardId)
      .sort((a, b) => (a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)) * dir);

    const total = filtered.length;
    const start = (page - 1) * limit;
    const slice = filtered.slice(start, start + limit);
    const items = await Promise.all(slice.map((comment) => this.hydrateDto(comment)));

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async createComment(input: CreateCommentRecordInput): Promise<CommentDto> {
    const card = await this.cardStore.findById(input.cardId);
    if (!card) {
      throw AppError.notFound('Target card not found');
    }

    const now = new Date().toISOString();
    const comment: Comment = {
      id: newId(),
      cardId: card.id,
      listId: input.listId ?? card.listId,
      boardId: input.boardId ?? card.boardId,
      organizationId: input.organizationId ?? card.organizationId,
      authorId: input.authorId,
      content: input.content.trim(),
      editedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.items.set(comment.id, comment);
    return this.hydrateDto(comment);
  }

  async updateComment(commentId: string, content: string): Promise<CommentDto | null> {
    const existing = this.items.get(commentId);
    if (!existing) {
      return null;
    }

    const now = new Date().toISOString();
    const updated: Comment = {
      ...existing,
      content: content.trim(),
      editedAt: now,
      updatedAt: now,
    };
    this.items.set(commentId, updated);
    return this.hydrateDto(updated);
  }

  async deleteComment(commentId: string): Promise<DeleteCommentRecordResult | null> {
    const existing = this.items.get(commentId);
    if (!existing) {
      return null;
    }

    this.items.delete(commentId);
    return {
      deleted: true,
      comment: { ...existing },
    };
  }

  async countByCardId(cardId: string): Promise<number> {
    let count = 0;
    for (const comment of this.items.values()) {
      if (comment.cardId === cardId) {
        count += 1;
      }
    }
    return count;
  }

  async updateListIdByCardId(cardId: string, listId: string): Promise<number> {
    let updated = 0;
    for (const [id, comment] of this.items.entries()) {
      if (comment.cardId === cardId) {
        this.items.set(id, { ...comment, listId });
        updated += 1;
      }
    }
    return updated;
  }

  async deleteByCardId(cardId: string): Promise<number> {
    return this.deleteByPredicate((c) => c.cardId === cardId);
  }

  async deleteByListId(listId: string): Promise<number> {
    return this.deleteByPredicate((c) => c.listId === listId);
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    return this.deleteByPredicate((c) => c.boardId === boardId);
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    return this.deleteByPredicate((c) => c.organizationId === organizationId);
  }

  private deleteByPredicate(predicate: (comment: Comment) => boolean): number {
    let deleted = 0;
    for (const [id, comment] of this.items.entries()) {
      if (predicate(comment)) {
        this.items.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  private async hydrateDto(comment: Comment): Promise<CommentDto> {
    let author: UserSummary = {
      id: comment.authorId,
      username: 'unknown',
      email: '',
      name: 'Unknown user',
    };

    if (this.userStore) {
      const user = await this.userStore.findById(comment.authorId);
      if (user) {
        author = {
          id: user.id,
          username: user.username,
          email: user.email,
          name: user.name,
        };
      }
    }

    return {
      ...comment,
      author,
    };
  }
}

export class InMemoryLabelStore implements LabelRepository {
  private readonly items = new Map<string, Label>();
  private readonly boardStore: InMemoryBoardStore;

  constructor(options: { boardStore: InMemoryBoardStore }) {
    this.boardStore = options.boardStore;
  }

  async findById(labelId: string): Promise<Label | null> {
    const item = this.items.get(labelId);
    return item ? { ...item } : null;
  }

  async findByIds(labelIds: readonly string[]): Promise<Label[]> {
    return labelIds
      .map((id) => this.items.get(id))
      .filter((item): item is Label => item !== undefined)
      .map((item) => ({ ...item }));
  }

  async listByBoard(
    boardId: string,
    query: Partial<ListLabelsQuery> = {},
  ): Promise<PaginatedResult<Label>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const dir = query.sortOrder === 'desc' ? -1 : 1;

    const filtered = Array.from(this.items.values())
      .filter((label) => label.boardId === boardId)
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) * dir);

    const total = filtered.length;
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit).map((label) => ({ ...label })),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async createLabel(input: CreateLabelRecordInput): Promise<Label> {
    const board = await this.boardStore.findById(input.boardId);
    if (!board) {
      throw AppError.notFound('Board not found');
    }

    const name = input.name.trim();
    const normalized = name.toLowerCase();
    for (const existing of this.items.values()) {
      if (existing.boardId === input.boardId && existing.name.toLowerCase() === normalized) {
        throw AppError.conflict('A label with this name already exists on the board', [
          {
            field: 'name',
            message: 'A label with this name already exists on the board',
            code: 'DUPLICATE_LABEL_NAME',
          },
        ]);
      }
    }

    const now = new Date().toISOString();
    const label: Label = {
      id: newId(),
      boardId: board.id,
      organizationId: input.organizationId ?? board.organizationId,
      name,
      color: input.color.trim().toUpperCase(),
      createdAt: now,
      updatedAt: now,
    };
    this.items.set(label.id, label);
    return { ...label };
  }

  async updateLabel(labelId: string, input: UpdateLabelRecordInput): Promise<Label | null> {
    const existing = this.items.get(labelId);
    if (!existing) {
      return null;
    }

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    const normalized = nextName.toLowerCase();
    for (const other of this.items.values()) {
      if (
        other.id !== labelId &&
        other.boardId === existing.boardId &&
        other.name.toLowerCase() === normalized
      ) {
        throw AppError.conflict('A label with this name already exists on the board', [
          {
            field: 'name',
            message: 'A label with this name already exists on the board',
            code: 'DUPLICATE_LABEL_NAME',
          },
        ]);
      }
    }

    const updated: Label = {
      ...existing,
      name: nextName,
      color: input.color !== undefined ? input.color.trim().toUpperCase() : existing.color,
      updatedAt: new Date().toISOString(),
    };
    this.items.set(labelId, updated);
    return { ...updated };
  }

  async deleteLabelCascade(labelId: string): Promise<DeleteLabelCascadeResult | null> {
    const existing = this.items.get(labelId);
    if (!existing) {
      return null;
    }

    this.items.delete(labelId);
    return {
      label: { ...existing },
      detachedCardsCount: 0,
      consistencyMode: 'compensating_fallback',
    };
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    let deleted = 0;
    for (const [id, label] of this.items.entries()) {
      if (label.boardId === boardId) {
        this.items.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    let deleted = 0;
    for (const [id, label] of this.items.entries()) {
      if (label.organizationId === organizationId) {
        this.items.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }
}
