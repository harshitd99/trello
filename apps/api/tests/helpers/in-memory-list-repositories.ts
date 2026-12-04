import mongoose from 'mongoose';
import type { List } from '@trello/types';
import type {
  CreateListRecordInput,
  CreateListRecordResult,
  DeleteListCascadeResult,
  ListRepository,
  ReorderListsResult,
  UpdateListRecordInput,
  UpdateListRecordResult,
} from '../../src/modules/lists/index.js';
import { AppError } from '../../src/utils/errors.js';

function newId(): string {
  return new mongoose.Types.ObjectId().toHexString();
}

export interface InMemoryListStoreOptions {
  yieldBeforeWrite?: boolean;
}

export class InMemoryListStore implements ListRepository {
  private readonly items = new Map<string, List>();
  private readonly yieldBeforeWrite: boolean;

  constructor(options: InMemoryListStoreOptions = {}) {
    this.yieldBeforeWrite = options.yieldBeforeWrite ?? false;
  }

  seed(list: List): void {
    this.items.set(list.id, { ...list });
  }

  async findById(listId: string): Promise<List | null> {
    const item = this.items.get(listId);
    return item ? { ...item } : null;
  }

  async listByBoard(boardId: string, options: { includeArchived?: boolean } = {}): Promise<List[]> {
    return Array.from(this.items.values())
      .filter(
        (item) => item.boardId === boardId && (options.includeArchived ? true : !item.isArchived),
      )
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((item) => ({ ...item }));
  }

  async createList(input: CreateListRecordInput): Promise<CreateListRecordResult> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const existing = Array.from(this.items.values())
        .filter((item) => item.boardId === input.boardId)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

      if (this.yieldBeforeWrite) {
        await Promise.resolve();
      }

      const current = Array.from(this.items.values())
        .filter((item) => item.boardId === input.boardId)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

      const insertPosition =
        input.position === undefined
          ? existing.length > 0
            ? existing[existing.length - 1]!.position + 1
            : 0
          : Math.min(Math.max(0, Math.floor(input.position)), existing.length);

      if (input.position === undefined) {
        const occupied = current.some((item) => item.position === insertPosition);
        if (occupied) {
          continue;
        }
      } else {
        if (current.length !== existing.length) {
          continue;
        }
        for (const item of existing) {
          if (item.position >= insertPosition) {
            this.items.set(item.id, { ...item, position: item.position + 1 });
          }
        }
      }

      const now = new Date().toISOString();
      const created: List = {
        id: newId(),
        boardId: input.boardId,
        organizationId: input.organizationId,
        name: input.name.trim(),
        position: insertPosition,
        isArchived: false,
        createdAt: now,
        updatedAt: now,
      };

      this.items.set(created.id, created);

      return {
        list: { ...created },
        consistencyMode: 'compensating_fallback',
      };
    }

    throw AppError.conflict('List position conflict detected; please retry');
  }

  async updateList(
    listId: string,
    input: UpdateListRecordInput,
  ): Promise<UpdateListRecordResult | null> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    const existing = this.items.get(listId);
    if (!existing) {
      return null;
    }

    if (input.position !== undefined) {
      const boardLists = Array.from(this.items.values())
        .filter((item) => item.boardId === existing.boardId)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

      const others = boardLists.filter((item) => item.id !== listId);
      const targetIndex = Math.min(Math.max(0, Math.floor(input.position)), others.length);
      others.splice(targetIndex, 0, existing);

      const now = new Date().toISOString();
      others.forEach((item, index) => {
        this.items.set(item.id, {
          ...item,
          position: index,
          ...(item.id === listId && input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(item.id === listId && input.isArchived !== undefined
            ? { isArchived: input.isArchived }
            : {}),
          updatedAt: item.id === listId ? now : item.updatedAt,
        });
      });

      return {
        list: { ...this.items.get(listId)! },
        consistencyMode: 'compensating_fallback',
      };
    }

    const updated: List = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.items.set(listId, updated);

    return {
      list: { ...updated },
      consistencyMode: 'compensating_fallback',
    };
  }

  async reorderLists(
    boardId: string,
    orderedListIds: readonly string[],
  ): Promise<ReorderListsResult> {
    const snapshot = Array.from(this.items.values())
      .filter((item) => item.boardId === boardId)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    const currentBoardLists = Array.from(this.items.values()).filter(
      (item) => item.boardId === boardId,
    );
    const byId = new Map(currentBoardLists.map((item) => [item.id, item]));

    for (const id of orderedListIds) {
      if (!byId.has(id)) {
        const foreign = this.items.get(id);
        if (foreign) {
          throw AppError.forbidden('Forbidden');
        }
        throw AppError.notFound('One or more lists were not found');
      }
    }

    const supplied = new Set(orderedListIds);
    const missingActive = currentBoardLists.some(
      (item) => !item.isArchived && !supplied.has(item.id),
    );
    if (missingActive || snapshot.length !== currentBoardLists.length) {
      throw AppError.conflict('Board lists changed concurrently; please refresh and retry', [
        {
          field: 'listIds',
          message: 'Reorder payload must include all active lists on the board',
          code: 'LIST_REORDER_CONFLICT',
        },
      ]);
    }

    const trailingArchived = currentBoardLists
      .filter((item) => !supplied.has(item.id))
      .sort((a, b) => a.position - b.position)
      .map((item) => item.id);

    const sequence = [...orderedListIds, ...trailingArchived];
    const now = new Date().toISOString();
    sequence.forEach((id, index) => {
      const current = byId.get(id)!;
      if (current.position !== index) {
        this.items.set(id, { ...current, position: index, updatedAt: now });
      }
    });

    return {
      lists: await this.listByBoard(boardId, { includeArchived: false }),
      consistencyMode: 'compensating_fallback',
    };
  }

  async deleteListCascade(listId: string): Promise<DeleteListCascadeResult | null> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    const existing = this.items.get(listId);
    if (!existing) {
      return null;
    }

    this.items.delete(listId);

    const subsequent = Array.from(this.items.values())
      .filter((item) => item.boardId === existing.boardId && item.position > existing.position)
      .sort((a, b) => a.position - b.position);

    for (const item of subsequent) {
      this.items.set(item.id, { ...item, position: item.position - 1 });
    }

    return {
      list: { ...existing },
      shiftedCount: subsequent.length,
      consistencyMode: 'compensating_fallback',
    };
  }

  async deleteByBoardId(boardId: string): Promise<number> {
    let count = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.boardId === boardId) {
        this.items.delete(id);
        count += 1;
      }
    }
    return count;
  }

  async deleteByOrganizationId(organizationId: string): Promise<number> {
    let count = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.organizationId === organizationId) {
        this.items.delete(id);
        count += 1;
      }
    }
    return count;
  }
}
