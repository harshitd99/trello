import mongoose from 'mongoose';
import type { Card, CardDetailDto, Label, PaginatedResult, UserSummary } from '@trello/types';
import type { ListCardsQuery } from '@trello/validation';
import type {
  CardRepository,
  CreateCardRecordInput,
  CreateCardRecordResult,
  DeleteCardCascadeResult,
  MoveCardRecordInput,
  MoveCardRecordResult,
  UpdateCardRecordInput,
  UpdateCardRecordResult,
} from '../../src/modules/cards/index.js';
import type { CommentRepository } from '../../src/modules/comments/index.js';
import type { LabelRepository } from '../../src/modules/labels/index.js';
import { AppError, buildPaginationMeta } from '../../src/utils/index.js';
import type { InMemoryUserRepository } from './in-memory-auth-repositories.js';
import type { InMemoryListStore } from './in-memory-list-repositories.js';

function newId(): string {
  return new mongoose.Types.ObjectId().toHexString();
}

export interface InMemoryCardStoreOptions {
  listStore: InMemoryListStore;
  userStore?: InMemoryUserRepository;
  labelStore?: Pick<LabelRepository, 'findByIds'>;
  commentStore?: Pick<CommentRepository, 'countByCardId'>;
}

export class InMemoryCardStore implements CardRepository {
  private readonly items = new Map<string, Card>();
  private readonly listStore: InMemoryListStore;
  private readonly userStore?: InMemoryUserRepository;
  private labelStore?: Pick<LabelRepository, 'findByIds'>;
  private commentStore?: Pick<CommentRepository, 'countByCardId'>;

  constructor(options: InMemoryCardStoreOptions) {
    this.listStore = options.listStore;
    this.userStore = options.userStore;
    this.labelStore = options.labelStore;
    this.commentStore = options.commentStore;
  }

  attachStores(deps: {
    labelStore?: Pick<LabelRepository, 'findByIds'>;
    commentStore?: Pick<CommentRepository, 'countByCardId'>;
  }): void {
    this.labelStore = deps.labelStore ?? this.labelStore;
    this.commentStore = deps.commentStore ?? this.commentStore;
  }

  async findById(cardId: string): Promise<Card | null> {
    const item = this.items.get(cardId);
    return item
      ? { ...item, assigneeIds: [...item.assigneeIds], labelIds: [...item.labelIds] }
      : null;
  }

  async findDetailById(cardId: string): Promise<CardDetailDto | null> {
    const card = await this.findById(cardId);
    if (!card) {
      return null;
    }

    const assignees: UserSummary[] = [];
    if (this.userStore) {
      for (const userId of card.assigneeIds) {
        const user = await this.userStore.findById(userId);
        if (user) {
          assignees.push({
            id: user.id,
            username: user.username,
            email: user.email,
            name: user.name,
          });
        }
      }
    }

    const labels: Label[] = this.labelStore ? await this.labelStore.findByIds(card.labelIds) : [];
    const commentCount = this.commentStore?.countByCardId
      ? await this.commentStore.countByCardId(card.id)
      : 0;

    return {
      ...card,
      assignees,
      labels,
      commentCount,
    };
  }

  async listByBoard(
    boardId: string,
    query: Partial<ListCardsQuery> = {},
  ): Promise<PaginatedResult<Card>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim().toLowerCase();

    let filtered = Array.from(this.items.values()).filter((card) => card.boardId === boardId);

    if (query.listId) {
      filtered = filtered.filter((card) => card.listId === query.listId);
    }
    if (query.assigneeId) {
      filtered = filtered.filter((card) => card.assigneeIds.includes(query.assigneeId!));
    }
    if (query.labelId) {
      filtered = filtered.filter((card) => card.labelIds.includes(query.labelId!));
    }
    if (!query.includeArchived) {
      filtered = filtered.filter((card) => !card.isArchived);
    }
    if (search) {
      filtered = filtered.filter(
        (card) =>
          card.title.toLowerCase().includes(search) ||
          (card.description?.toLowerCase().includes(search) ?? false),
      );
    }

    const dir = query.sortOrder === 'desc' ? -1 : 1;
    filtered.sort(
      (a, b) =>
        a.listId.localeCompare(b.listId) ||
        (a.position - b.position) * dir ||
        a.id.localeCompare(b.id),
    );

    const total = filtered.length;
    const start = (page - 1) * limit;
    const items = filtered.slice(start, start + limit).map((card) => ({
      ...card,
      assigneeIds: [...card.assigneeIds],
      labelIds: [...card.labelIds],
    }));

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async listByList(listId: string, options: { includeArchived?: boolean } = {}): Promise<Card[]> {
    return Array.from(this.items.values())
      .filter(
        (card) => card.listId === listId && (options.includeArchived ? true : !card.isArchived),
      )
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((card) => ({
        ...card,
        assigneeIds: [...card.assigneeIds],
        labelIds: [...card.labelIds],
      }));
  }

  async createCard(input: CreateCardRecordInput): Promise<CreateCardRecordResult> {
    const targetList = await this.listStore.findById(input.listId);
    if (!targetList) {
      throw AppError.notFound('Target list not found');
    }

    const existing = Array.from(this.items.values())
      .filter((item) => item.listId === input.listId)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

    const insertPosition =
      input.position === undefined
        ? existing.length > 0
          ? existing[existing.length - 1]!.position + 1
          : 0
        : Math.min(Math.max(0, Math.floor(input.position)), existing.length);

    if (input.position !== undefined) {
      for (const item of existing) {
        if (item.position >= insertPosition) {
          this.items.set(item.id, { ...item, position: item.position + 1 });
        }
      }
    }

    const now = new Date().toISOString();
    const created: Card = {
      id: newId(),
      listId: targetList.id,
      boardId: targetList.boardId,
      organizationId: targetList.organizationId,
      title: input.title.trim(),
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      position: insertPosition,
      assigneeIds: Array.from(new Set(input.assigneeIds ?? [])),
      labelIds: Array.from(new Set(input.labelIds ?? [])),
      dueDate: input.dueDate ?? null,
      isArchived: false,
      createdById: input.createdById,
      createdAt: now,
      updatedAt: now,
    };

    this.items.set(created.id, created);
    return {
      card: { ...created, assigneeIds: [...created.assigneeIds], labelIds: [...created.labelIds] },
      consistencyMode: 'compensating_fallback',
    };
  }

  async updateCard(
    cardId: string,
    input: UpdateCardRecordInput,
  ): Promise<UpdateCardRecordResult | null> {
    const existing = this.items.get(cardId);
    if (!existing) {
      return null;
    }

    const next: Card = {
      ...existing,
      ...(input.title !== undefined ? { title: input.title.trim() } : {}),
      ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
      ...(input.assigneeIds !== undefined
        ? { assigneeIds: Array.from(new Set(input.assigneeIds)) }
        : {}),
      ...(input.labelIds !== undefined ? { labelIds: Array.from(new Set(input.labelIds)) } : {}),
      ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      updatedAt: new Date().toISOString(),
    };

    if (input.description === null) {
      delete next.description;
    } else if (input.description !== undefined) {
      const trimmed = input.description.trim();
      if (trimmed.length === 0) {
        delete next.description;
      } else {
        next.description = trimmed;
      }
    }

    this.items.set(cardId, next);
    return {
      card: { ...next, assigneeIds: [...next.assigneeIds], labelIds: [...next.labelIds] },
      consistencyMode: 'compensating_fallback',
    };
  }

  async moveCard(cardId: string, input: MoveCardRecordInput): Promise<MoveCardRecordResult | null> {
    const existing = this.items.get(cardId);
    if (!existing) {
      return null;
    }

    const targetList = await this.listStore.findById(input.targetListId);
    if (!targetList) {
      throw AppError.notFound('Target list not found');
    }

    if (
      targetList.boardId !== existing.boardId ||
      targetList.organizationId !== existing.organizationId
    ) {
      throw AppError.forbidden('Forbidden');
    }

    const now = new Date().toISOString();

    if (existing.listId === input.targetListId) {
      const listCards = Array.from(this.items.values())
        .filter((item) => item.listId === existing.listId)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      const others = listCards.filter((item) => item.id !== cardId);
      const targetIndex = Math.min(Math.max(0, Math.floor(input.position)), others.length);
      others.splice(targetIndex, 0, existing);
      others.forEach((item, index) => {
        this.items.set(item.id, {
          ...item,
          position: index,
          updatedAt: item.id === cardId ? now : item.updatedAt,
        });
      });
    } else {
      const sourceSubsequent = Array.from(this.items.values())
        .filter((item) => item.listId === existing.listId && item.position > existing.position)
        .sort((a, b) => a.position - b.position);
      for (const item of sourceSubsequent) {
        this.items.set(item.id, { ...item, position: item.position - 1 });
      }

      const targetCards = Array.from(this.items.values())
        .filter((item) => item.listId === input.targetListId)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      const insertPos = Math.min(Math.max(0, Math.floor(input.position)), targetCards.length);
      for (const item of targetCards) {
        if (item.position >= insertPos) {
          this.items.set(item.id, { ...item, position: item.position + 1 });
        }
      }

      this.items.set(cardId, {
        ...existing,
        listId: input.targetListId,
        position: insertPos,
        updatedAt: now,
      });
    }

    const moved = this.items.get(cardId)!;
    return {
      card: { ...moved, assigneeIds: [...moved.assigneeIds], labelIds: [...moved.labelIds] },
      consistencyMode: 'compensating_fallback',
    };
  }

  async deleteCardCascade(cardId: string): Promise<DeleteCardCascadeResult | null> {
    const existing = this.items.get(cardId);
    if (!existing) {
      return null;
    }

    this.items.delete(cardId);
    const subsequent = Array.from(this.items.values())
      .filter((item) => item.listId === existing.listId && item.position > existing.position)
      .sort((a, b) => a.position - b.position);

    for (const item of subsequent) {
      this.items.set(item.id, { ...item, position: item.position - 1 });
    }

    return {
      card: {
        ...existing,
        assigneeIds: [...existing.assigneeIds],
        labelIds: [...existing.labelIds],
      },
      shiftedCount: subsequent.length,
      consistencyMode: 'compensating_fallback',
    };
  }

  async deleteByListId(listId: string): Promise<number> {
    let deleted = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.listId === listId) {
        this.items.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    let deleted = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.boardId === boardId) {
        this.items.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    let deleted = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.organizationId === organizationId) {
        this.items.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  async removeAssigneeByOrganization(organizationId: string, userId: string): Promise<number> {
    let updated = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.organizationId === organizationId && item.assigneeIds.includes(userId)) {
        this.items.set(id, {
          ...item,
          assigneeIds: item.assigneeIds.filter((assigneeId) => assigneeId !== userId),
        });
        updated += 1;
      }
    }
    return updated;
  }

  async removeAssigneeByBoard(boardId: string, userId: string): Promise<number> {
    let updated = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.boardId === boardId && item.assigneeIds.includes(userId)) {
        this.items.set(id, {
          ...item,
          assigneeIds: item.assigneeIds.filter((assigneeId) => assigneeId !== userId),
        });
        updated += 1;
      }
    }
    return updated;
  }

  async addLabelToCard(cardId: string, labelId: string): Promise<Card | null> {
    const existing = this.items.get(cardId);
    if (!existing) {
      return null;
    }

    const labelIds = existing.labelIds.includes(labelId)
      ? [...existing.labelIds]
      : [...existing.labelIds, labelId];

    const updated: Card = {
      ...existing,
      labelIds,
      updatedAt: new Date().toISOString(),
    };
    this.items.set(cardId, updated);
    return { ...updated, assigneeIds: [...updated.assigneeIds], labelIds: [...updated.labelIds] };
  }

  async removeLabelFromCard(cardId: string, labelId: string): Promise<Card | null> {
    const existing = this.items.get(cardId);
    if (!existing) {
      return null;
    }

    const updated: Card = {
      ...existing,
      labelIds: existing.labelIds.filter((id) => id !== labelId),
      updatedAt: new Date().toISOString(),
    };
    this.items.set(cardId, updated);
    return { ...updated, assigneeIds: [...updated.assigneeIds], labelIds: [...updated.labelIds] };
  }

  async removeLabelFromCards(boardId: string, labelId: string): Promise<number> {
    let updated = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.boardId === boardId && item.labelIds.includes(labelId)) {
        this.items.set(id, {
          ...item,
          labelIds: item.labelIds.filter((currentId) => currentId !== labelId),
        });
        updated += 1;
      }
    }
    return updated;
  }
}
