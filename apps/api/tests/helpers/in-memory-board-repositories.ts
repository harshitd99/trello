import mongoose from 'mongoose';
import type {
  Board,
  BoardMemberDto,
  BoardMembership,
  BoardSummary,
  PaginatedResult,
  PaginationMeta,
  UserSummary,
} from '@trello/types';
import type { ListBoardMembersQuery, ListBoardsQuery } from '@trello/validation';
import {
  mapBoardMembershipDuplicateKeyError,
  type AddBoardMemberRecordInput,
  type BoardMembershipRepository,
  type BoardRepository,
  type CreateBoardWithAdminInput,
  type CreateBoardWithAdminResult,
  type DeleteBoardCascadeResult,
  type DeleteBoardsByOrganizationResult,
  type RemoveBoardMemberRecordInput,
  type UpdateBoardMemberRoleRecordInput,
  type UpdateBoardRecordInput,
} from '../../src/modules/boards/index.js';
import type { OrganizationMembershipRepository } from '../../src/modules/organizations/index.js';
import type { UserRepository } from '../../src/modules/users/index.js';
import { AppError } from '../../src/utils/errors.js';

function newId(): string {
  return new mongoose.Types.ObjectId().toHexString();
}

function buildMeta(page: number, limit: number, total: number): PaginationMeta {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPreviousPage: totalPages > 0 && page > 1,
  };
}

export interface InMemoryBoardMembershipStoreOptions {
  userRepository?: UserRepository;
  yieldBeforeWrite?: boolean;
}

export class InMemoryBoardMembershipStore implements BoardMembershipRepository {
  private readonly items = new Map<string, BoardMembership>();
  private readonly userRepository?: UserRepository;
  private readonly yieldBeforeWrite: boolean;

  constructor(options: InMemoryBoardMembershipStoreOptions = {}) {
    this.userRepository = options.userRepository;
    this.yieldBeforeWrite = options.yieldBeforeWrite ?? false;
  }

  seed(membership: BoardMembership): void {
    this.items.set(membership.id, { ...membership });
  }

  deleteByBoardId(boardId: string): number {
    let count = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.boardId === boardId) {
        this.items.delete(id);
        count += 1;
      }
    }
    return count;
  }

  deleteByOrganizationId(organizationId: string): number {
    let count = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.organizationId === organizationId) {
        this.items.delete(id);
        count += 1;
      }
    }
    return count;
  }

  async findById(membershipId: string): Promise<BoardMembership | null> {
    const item = this.items.get(membershipId);
    return item ? { ...item } : null;
  }

  async findDtoById(membershipId: string): Promise<BoardMemberDto | null> {
    const item = this.items.get(membershipId);
    if (!item) {
      return null;
    }
    return this.toDto(item);
  }

  async findByBoardAndUser(boardId: string, userId: string): Promise<BoardMembership | null> {
    for (const item of this.items.values()) {
      if (item.boardId === boardId && item.userId === userId) {
        return { ...item };
      }
    }
    return null;
  }

  async listByBoard(
    boardId: string,
    query: ListBoardMembersQuery,
  ): Promise<PaginatedResult<BoardMemberDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortOrder = query.sortOrder ?? 'desc';

    const matching = Array.from(this.items.values()).filter((item) => item.boardId === boardId);
    matching.sort((a, b) => {
      const cmp = a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
      return sortOrder === 'asc' ? cmp : -cmp;
    });

    const total = matching.length;
    const start = (page - 1) * limit;
    const slice = matching.slice(start, start + limit);
    const dtos = await Promise.all(slice.map((item) => this.toDto(item)));

    return {
      items: dtos.filter((item): item is BoardMemberDto => item !== null),
      meta: buildMeta(page, limit, total),
    };
  }

  async addMember(input: AddBoardMemberRecordInput): Promise<BoardMemberDto> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    for (const existing of this.items.values()) {
      if (existing.boardId === input.boardId && existing.userId === input.userId) {
        throw mapBoardMembershipDuplicateKeyError({
          code: 11000,
          keyPattern: { boardId: 1, userId: 1 },
        })!;
      }
    }

    const now = new Date().toISOString();
    const created: BoardMembership = {
      id: newId(),
      boardId: input.boardId,
      organizationId: input.organizationId,
      userId: input.userId,
      role: input.role,
      createdAt: now,
      updatedAt: now,
    };

    this.items.set(created.id, created);
    const dto = await this.toDto(created);
    if (!dto) {
      throw AppError.internal('Failed to load created board member');
    }
    return dto;
  }

  async updateMemberRole(input: UpdateBoardMemberRoleRecordInput): Promise<BoardMemberDto | null> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    const existing = this.items.get(input.memberId);
    if (
      !existing ||
      existing.boardId !== input.boardId ||
      existing.organizationId !== input.organizationId ||
      input.excludedUserIds.includes(existing.userId)
    ) {
      return null;
    }

    const updated: BoardMembership = {
      ...existing,
      role: input.role,
      updatedAt: new Date().toISOString(),
    };
    this.items.set(updated.id, updated);

    return this.toDto(updated);
  }

  async removeMember(input: RemoveBoardMemberRecordInput): Promise<BoardMemberDto | null> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    const existing = this.items.get(input.memberId);
    if (
      !existing ||
      existing.boardId !== input.boardId ||
      existing.organizationId !== input.organizationId ||
      input.excludedUserIds.includes(existing.userId)
    ) {
      return null;
    }

    this.items.delete(existing.id);
    return this.toDto(existing);
  }

  async removeByOrganizationAndUser(organizationId: string, userId: string): Promise<number> {
    let count = 0;
    for (const [id, item] of this.items.entries()) {
      if (item.organizationId === organizationId && item.userId === userId) {
        this.items.delete(id);
        count += 1;
      }
    }
    return count;
  }

  async listBoardIdsByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<string[]> {
    const boardIds = new Set<string>();
    for (const item of this.items.values()) {
      if (item.organizationId === organizationId && item.userId === userId) {
        boardIds.add(item.boardId);
      }
    }
    return Array.from(boardIds);
  }

  getAll(): BoardMembership[] {
    return Array.from(this.items.values()).map((item) => ({ ...item }));
  }

  private async toDto(membership: BoardMembership): Promise<BoardMemberDto | null> {
    let userSummary: UserSummary | null = null;
    if (this.userRepository) {
      const user = await this.userRepository.findById(membership.userId);
      if (!user) {
        return null;
      }
      userSummary = {
        id: user.id,
        username: user.username,
        email: user.email,
        name: user.name,
      };
    } else {
      userSummary = {
        id: membership.userId,
        username: `user_${membership.userId.slice(-6)}`,
        email: `user_${membership.userId.slice(-6)}@example.com`,
        name: 'Unknown User',
      };
    }

    return {
      ...membership,
      user: userSummary,
    };
  }
}

export class InMemoryBoardStore implements BoardRepository {
  private readonly items = new Map<string, Board>();
  private readonly boardMemberships: InMemoryBoardMembershipStore;
  private readonly organizationMemberships?: OrganizationMembershipRepository;

  constructor(
    boardMemberships: InMemoryBoardMembershipStore = new InMemoryBoardMembershipStore(),
    organizationMemberships?: OrganizationMembershipRepository,
  ) {
    this.boardMemberships = boardMemberships;
    this.organizationMemberships = organizationMemberships;
  }

  seed(board: Board): void {
    this.items.set(board.id, { ...board });
  }

  async findById(boardId: string): Promise<Board | null> {
    const item = this.items.get(boardId);
    return item ? { ...item } : null;
  }

  async createWithCreatorAdmin(
    input: CreateBoardWithAdminInput,
  ): Promise<CreateBoardWithAdminResult> {
    const now = new Date().toISOString();
    const board: Board = {
      id: newId(),
      organizationId: input.organizationId,
      name: input.name.trim(),
      ...(input.description && input.description.trim().length > 0
        ? { description: input.description.trim() }
        : {}),
      createdById: input.createdById,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
    };

    this.items.set(board.id, board);

    const membership: BoardMembership = {
      id: newId(),
      boardId: board.id,
      organizationId: board.organizationId,
      userId: input.createdById,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    };
    this.boardMemberships.seed(membership);

    return {
      board: { ...board },
      membership: { ...membership },
      consistencyMode: 'compensating_fallback',
    };
  }

  async listForUser(
    userId: string,
    query: ListBoardsQuery,
  ): Promise<PaginatedResult<BoardSummary>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortOrder = query.sortOrder ?? 'desc';
    const search = query.search?.trim().toLowerCase();

    const activeOrgIds = new Set<string>();
    if (this.organizationMemberships) {
      const orgMemberships = await this.organizationMemberships.listByUserId(userId);
      for (const om of orgMemberships) {
        if (!query.organizationId || om.organizationId === query.organizationId) {
          activeOrgIds.add(om.organizationId);
        }
      }
    }

    const userBoardMemberships = this.boardMemberships
      .getAll()
      .filter((bm) => bm.userId === userId);

    const matching: BoardSummary[] = [];
    for (const bm of userBoardMemberships) {
      if (query.organizationId && bm.organizationId !== query.organizationId) {
        continue;
      }
      if (this.organizationMemberships && !activeOrgIds.has(bm.organizationId)) {
        continue;
      }

      const board = this.items.get(bm.boardId);
      if (!board) {
        continue;
      }
      if (!query.includeArchived && board.isArchived) {
        continue;
      }
      if (search && !board.name.toLowerCase().includes(search)) {
        continue;
      }

      matching.push({ ...board, role: bm.role });
    }

    matching.sort((a, b) => {
      const cmp = a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
      return sortOrder === 'asc' ? cmp : -cmp;
    });

    const total = matching.length;
    const start = (page - 1) * limit;

    return {
      items: matching.slice(start, start + limit),
      meta: buildMeta(page, limit, total),
    };
  }

  async updateById(boardId: string, input: UpdateBoardRecordInput): Promise<Board | null> {
    const existing = this.items.get(boardId);
    if (!existing) {
      return null;
    }

    const updated: Board = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined
        ? {
            description: input.description.trim().length > 0 ? input.description.trim() : undefined,
          }
        : {}),
      ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      updatedAt: new Date().toISOString(),
    };

    this.items.set(boardId, updated);
    return { ...updated };
  }

  async deleteByIdCascade(boardId: string): Promise<DeleteBoardCascadeResult | null> {
    const existing = this.items.get(boardId);
    if (!existing) {
      return null;
    }

    this.items.delete(boardId);
    const deletedMembershipCount = this.boardMemberships.deleteByBoardId(boardId);

    return {
      board: { ...existing },
      deletedMembershipCount,
      consistencyMode: 'compensating_fallback',
    };
  }

  async deleteByOrganizationCascade(
    organizationId: string,
  ): Promise<DeleteBoardsByOrganizationResult> {
    let deletedBoardCount = 0;
    for (const [id, board] of this.items.entries()) {
      if (board.organizationId === organizationId) {
        this.items.delete(id);
        deletedBoardCount += 1;
      }
    }
    const deletedMembershipCount = this.boardMemberships.deleteByOrganizationId(organizationId);

    return {
      deletedBoardCount,
      deletedMembershipCount,
      consistencyMode: 'compensating_fallback',
    };
  }

  getAll(): Board[] {
    return Array.from(this.items.values()).map((item) => ({ ...item }));
  }
}
