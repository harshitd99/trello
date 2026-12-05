import mongoose from 'mongoose';
import type { ActivityDto, Notification, PaginatedResult, UserSummary } from '@trello/types';
import type { ListActivityQuery, ListNotificationsQuery } from '@trello/validation';
import type {
  ActivityRepository,
  CreateActivityRecordInput,
  ListOrganizationActivityOptions,
} from '../../src/modules/activity/index.js';
import type {
  CreateNotificationRecordInput,
  NotificationRepository,
} from '../../src/modules/notifications/index.js';
import { buildPaginationMeta } from '../../src/utils/pagination.js';
import type { InMemoryUserRepository } from './in-memory-auth-repositories.js';

function newId(): string {
  return new mongoose.Types.ObjectId().toHexString();
}

export class InMemoryActivityStore implements ActivityRepository {
  private readonly items: Array<{
    id: string;
    organizationId: string;
    boardId: string | null;
    listId: string | null;
    cardId: string | null;
    actorId: string;
    type: ActivityDto['type'];
    entityType: ActivityDto['entityType'];
    entityId: string;
    summary: string;
    metadata: Record<string, unknown>;
    createdAt: string;
  }> = [];
  private readonly userStore?: InMemoryUserRepository;

  constructor(options: { userStore?: InMemoryUserRepository } = {}) {
    this.userStore = options.userStore;
  }

  async createActivity(input: CreateActivityRecordInput): Promise<ActivityDto> {
    const entry = {
      id: newId(),
      organizationId: input.organizationId,
      boardId: input.boardId ?? null,
      listId: input.listId ?? null,
      cardId: input.cardId ?? null,
      actorId: input.actorId,
      type: input.type,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      metadata: input.metadata ? { ...input.metadata } : {},
      createdAt: new Date(Date.now() + this.items.length).toISOString(),
    };
    this.items.push(entry);
    return this.hydrate(entry);
  }

  async listByOrganization(
    organizationId: string,
    query: Partial<ListActivityQuery> = {},
    options?: ListOrganizationActivityOptions,
  ): Promise<PaginatedResult<ActivityDto>> {
    const allowedBoardSet = options?.allowedBoardIds ? new Set(options.allowedBoardIds) : undefined;
    return this.filterList(
      (item) =>
        item.organizationId === organizationId &&
        (allowedBoardSet === undefined ||
          item.boardId === null ||
          allowedBoardSet.has(item.boardId)),
      query,
    );
  }

  async listByBoard(
    boardId: string,
    query: Partial<ListActivityQuery> = {},
  ): Promise<PaginatedResult<ActivityDto>> {
    return this.filterList((item) => item.boardId === boardId, query);
  }

  async listByCard(
    cardId: string,
    query: Partial<ListActivityQuery> = {},
  ): Promise<PaginatedResult<ActivityDto>> {
    return this.filterList((item) => item.cardId === cardId, query);
  }

  async deleteByCardId(cardId: string): Promise<number> {
    return this.removeWhere((item) => item.cardId === cardId);
  }

  async deleteByListId(listId: string): Promise<number> {
    return this.removeWhere((item) => item.listId === listId);
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    return this.removeWhere((item) => item.boardId === boardId);
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    return this.removeWhere((item) => item.organizationId === organizationId);
  }

  private removeWhere(predicate: (item: (typeof this.items)[number]) => boolean): number {
    const before = this.items.length;
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      if (predicate(this.items[i]!)) {
        this.items.splice(i, 1);
      }
    }
    return before - this.items.length;
  }

  private async filterList(
    predicate: (item: (typeof this.items)[number]) => boolean,
    query: Partial<ListActivityQuery>,
  ): Promise<PaginatedResult<ActivityDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const dir = query.sortOrder === 'asc' ? 1 : -1;

    const matching = this.items
      .filter(predicate)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) * dir);

    const total = matching.length;
    const start = (page - 1) * limit;
    const items = await Promise.all(
      matching.slice(start, start + limit).map((i) => this.hydrate(i)),
    );

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  private async hydrate(entry: (typeof this.items)[number]): Promise<ActivityDto> {
    let actor: UserSummary = {
      id: entry.actorId,
      username: 'unknown',
      email: '',
      name: 'Unknown user',
    };
    if (this.userStore) {
      const user = await this.userStore.findById(entry.actorId);
      if (user) {
        actor = { id: user.id, username: user.username, email: user.email, name: user.name };
      }
    }
    return { ...entry, actor };
  }
}

export class InMemoryNotificationStore implements NotificationRepository {
  private readonly items: Notification[] = [];

  async findById(notificationId: string): Promise<Notification | null> {
    const found = this.items.find((item) => item.id === notificationId);
    return found ? { ...found } : null;
  }

  async createNotifications(
    inputs: readonly CreateNotificationRecordInput[],
  ): Promise<Notification[]> {
    const created: Notification[] = [];
    for (const input of inputs) {
      const now = new Date(Date.now() + this.items.length).toISOString();
      const item: Notification = {
        id: newId(),
        recipientId: input.recipientId,
        actorId: input.actorId ?? null,
        organizationId: input.organizationId ?? null,
        boardId: input.boardId ?? null,
        cardId: input.cardId ?? null,
        type: input.type,
        title: input.title,
        message: input.message,
        isRead: false,
        readAt: null,
        createdAt: now,
        updatedAt: now,
      };
      this.items.push(item);
      created.push({ ...item });
    }
    return created;
  }

  async listByRecipient(
    recipientId: string,
    query: Partial<ListNotificationsQuery> = {},
  ): Promise<PaginatedResult<Notification>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const dir = query.sortOrder === 'asc' ? 1 : -1;

    const filtered = this.items
      .filter(
        (item) => item.recipientId === recipientId && (query.unreadOnly ? !item.isRead : true),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) * dir);

    const total = filtered.length;
    const start = (page - 1) * limit;
    return {
      items: filtered.slice(start, start + limit).map((i) => ({ ...i })),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async countUnread(recipientId: string): Promise<number> {
    return this.items.filter((item) => item.recipientId === recipientId && !item.isRead).length;
  }

  async markAsRead(notificationId: string, recipientId: string): Promise<Notification | null> {
    const idx = this.items.findIndex(
      (item) => item.id === notificationId && item.recipientId === recipientId,
    );
    if (idx < 0) {
      return null;
    }
    const now = new Date().toISOString();
    const updated: Notification = {
      ...this.items[idx]!,
      isRead: true,
      readAt: now,
      updatedAt: now,
    };
    this.items[idx] = updated;
    return { ...updated };
  }

  async markAllAsRead(recipientId: string): Promise<number> {
    const now = new Date().toISOString();
    let count = 0;
    for (let i = 0; i < this.items.length; i += 1) {
      if (this.items[i]!.recipientId === recipientId && !this.items[i]!.isRead) {
        this.items[i] = { ...this.items[i]!, isRead: true, readAt: now, updatedAt: now };
        count += 1;
      }
    }
    return count;
  }

  async deleteNotification(notificationId: string, recipientId: string): Promise<boolean> {
    const idx = this.items.findIndex(
      (item) => item.id === notificationId && item.recipientId === recipientId,
    );
    if (idx < 0) {
      return false;
    }
    this.items.splice(idx, 1);
    return true;
  }

  async deleteByCardId(cardId: string): Promise<number> {
    return this.removeWhere((item) => item.cardId === cardId);
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    return this.removeWhere((item) => item.boardId === boardId);
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    return this.removeWhere((item) => item.organizationId === organizationId);
  }

  async deleteByOrganizationAndUser(organizationId: string, userId: string): Promise<number> {
    return this.removeWhere(
      (item) => item.organizationId === organizationId && item.recipientId === userId,
    );
  }

  async deleteByBoardAndUser(boardId: string, userId: string): Promise<number> {
    return this.removeWhere((item) => item.boardId === boardId && item.recipientId === userId);
  }

  private removeWhere(predicate: (item: Notification) => boolean): number {
    const before = this.items.length;
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      if (predicate(this.items[i]!)) {
        this.items.splice(i, 1);
      }
    }
    return before - this.items.length;
  }
}
