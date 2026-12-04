import mongoose from 'mongoose';
import type {
  Organization,
  OrganizationMemberDto,
  OrganizationMembership,
  OrganizationRole,
  OrganizationSummary,
  PaginatedResult,
  PaginationMeta,
  UserSummary,
} from '@trello/types';
import type { ListOrganizationMembersQuery, ListOrganizationsQuery } from '@trello/validation';
import {
  mapOrganizationMembershipDuplicateKeyError,
  normalizeOrganizationSlug,
  type AddOrganizationMemberRecordInput,
  type CreateOrganizationWithOwnerInput,
  type CreateOrganizationWithOwnerResult,
  type DeleteOrganizationCascadeResult,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
  type RemoveOrganizationMemberRecordInput,
  type UpdateOrganizationMemberRoleRecordInput,
  type UpdateOrganizationRecordInput,
} from '../../src/modules/organizations/index.js';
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

export interface InMemoryOrganizationMembershipStoreOptions {
  userRepository?: UserRepository;
  yieldBeforeWrite?: boolean;
}

export class InMemoryOrganizationMembershipStore implements OrganizationMembershipRepository {
  private readonly items = new Map<string, OrganizationMembership>();
  private readonly userRepository?: UserRepository;
  private readonly yieldBeforeWrite: boolean;

  constructor(options: InMemoryOrganizationMembershipStoreOptions = {}) {
    this.userRepository = options.userRepository;
    this.yieldBeforeWrite = options.yieldBeforeWrite ?? false;
  }

  seed(membership: OrganizationMembership): void {
    this.items.set(membership.id, { ...membership });
  }

  upsert(membership: OrganizationMembership): void {
    this.items.set(membership.id, { ...membership });
  }

  deleteByOrganizationId(organizationId: string): number {
    let count = 0;
    for (const [id, membership] of this.items.entries()) {
      if (membership.organizationId === organizationId) {
        this.items.delete(id);
        count += 1;
      }
    }
    return count;
  }

  async findById(membershipId: string): Promise<OrganizationMembership | null> {
    const item = this.items.get(membershipId);
    return item ? { ...item } : null;
  }

  async findDtoById(membershipId: string): Promise<OrganizationMemberDto | null> {
    const item = this.items.get(membershipId);
    if (!item) {
      return null;
    }
    return this.toDto(item);
  }

  async findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembership | null> {
    for (const item of this.items.values()) {
      if (item.organizationId === organizationId && item.userId === userId) {
        return { ...item };
      }
    }
    return null;
  }

  async listByUserId(userId: string): Promise<OrganizationMembership[]> {
    const results: OrganizationMembership[] = [];
    for (const item of this.items.values()) {
      if (item.userId === userId) {
        results.push({ ...item });
      }
    }
    return results;
  }

  async listByOrganization(
    organizationId: string,
    query: ListOrganizationMembersQuery,
  ): Promise<PaginatedResult<OrganizationMemberDto>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortOrder = query.sortOrder ?? 'desc';

    const matching = Array.from(this.items.values()).filter(
      (item) => item.organizationId === organizationId,
    );

    matching.sort((a, b) => {
      const cmp = a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
      return sortOrder === 'asc' ? cmp : -cmp;
    });

    const total = matching.length;
    const start = (page - 1) * limit;
    const slice = matching.slice(start, start + limit);
    const dtos = await Promise.all(slice.map((item) => this.toDto(item)));

    return {
      items: dtos.filter((item): item is OrganizationMemberDto => item !== null),
      meta: buildMeta(page, limit, total),
    };
  }

  async addMember(input: AddOrganizationMemberRecordInput): Promise<OrganizationMemberDto> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    if ((input.role as OrganizationRole) === 'owner') {
      throw AppError.forbidden('Forbidden');
    }

    for (const existing of this.items.values()) {
      if (existing.organizationId === input.organizationId && existing.userId === input.userId) {
        throw mapOrganizationMembershipDuplicateKeyError({
          code: 11000,
          keyPattern: { organizationId: 1, userId: 1 },
        })!;
      }
    }

    const now = new Date().toISOString();
    const created: OrganizationMembership = {
      id: newId(),
      organizationId: input.organizationId,
      userId: input.userId,
      role: input.role,
      createdAt: now,
      updatedAt: now,
    };

    this.items.set(created.id, created);
    const dto = await this.toDto(created);
    if (!dto) {
      throw AppError.internal('Failed to load created organization member');
    }
    return dto;
  }

  async updateMemberRole(
    input: UpdateOrganizationMemberRoleRecordInput,
  ): Promise<OrganizationMemberDto | null> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    if ((input.role as OrganizationRole) === 'owner') {
      throw AppError.forbidden('Forbidden');
    }

    const existing = this.items.get(input.memberId);
    const safeAllowed: readonly OrganizationRole[] = input.allowedCurrentRoles.filter(
      (role) => role !== 'owner',
    );

    if (
      !existing ||
      existing.organizationId !== input.organizationId ||
      !safeAllowed.includes(existing.role) ||
      input.excludedUserIds.includes(existing.userId)
    ) {
      return null;
    }

    const updated: OrganizationMembership = {
      ...existing,
      role: input.role,
      updatedAt: new Date().toISOString(),
    };
    this.items.set(updated.id, updated);

    return this.toDto(updated);
  }

  async removeMember(
    input: RemoveOrganizationMemberRecordInput,
  ): Promise<OrganizationMemberDto | null> {
    if (this.yieldBeforeWrite) {
      await Promise.resolve();
    }

    const existing = this.items.get(input.memberId);
    const safeAllowed: readonly OrganizationRole[] = input.allowedCurrentRoles.filter(
      (role) => role !== 'owner',
    );

    if (
      !existing ||
      existing.organizationId !== input.organizationId ||
      !safeAllowed.includes(existing.role) ||
      input.excludedUserIds.includes(existing.userId)
    ) {
      return null;
    }

    this.items.delete(existing.id);
    return this.toDto(existing);
  }

  getAll(): OrganizationMembership[] {
    return Array.from(this.items.values()).map((item) => ({ ...item }));
  }

  private async toDto(membership: OrganizationMembership): Promise<OrganizationMemberDto | null> {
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

export class InMemoryOrganizationStore implements OrganizationRepository {
  private readonly items = new Map<string, Organization>();
  private readonly memberships: InMemoryOrganizationMembershipStore;
  private readonly yieldBeforeInsert: boolean;

  constructor(
    memberships: InMemoryOrganizationMembershipStore = new InMemoryOrganizationMembershipStore(),
    options: { yieldBeforeInsert?: boolean } = {},
  ) {
    this.memberships = memberships;
    this.yieldBeforeInsert = options.yieldBeforeInsert ?? false;
  }

  getMembershipStore(): InMemoryOrganizationMembershipStore {
    return this.memberships;
  }

  seed(organization: Organization): void {
    this.items.set(organization.id, { ...organization });
  }

  async findById(organizationId: string): Promise<Organization | null> {
    const item = this.items.get(organizationId);
    return item ? { ...item } : null;
  }

  async findBySlug(slug: string): Promise<Organization | null> {
    const normalized = normalizeOrganizationSlug(slug);
    for (const item of this.items.values()) {
      if (item.slug === normalized) {
        return { ...item };
      }
    }
    return null;
  }

  async createWithOwner(
    input: CreateOrganizationWithOwnerInput,
  ): Promise<CreateOrganizationWithOwnerResult> {
    if (this.yieldBeforeInsert) {
      await Promise.resolve();
    }

    const normalizedSlug = normalizeOrganizationSlug(input.slug);
    for (const existing of this.items.values()) {
      if (existing.slug === normalizedSlug) {
        throw AppError.conflict('An organization with this slug already exists', [
          { field: 'slug', message: 'Organization slug is already taken', code: 'DUPLICATE_SLUG' },
        ]);
      }
    }

    const now = new Date().toISOString();
    const org: Organization = {
      id: newId(),
      name: input.name.trim(),
      slug: normalizedSlug,
      ...(input.description && input.description.trim().length > 0
        ? { description: input.description.trim() }
        : {}),
      ownerId: input.ownerId,
      createdAt: now,
      updatedAt: now,
    };

    const membership: OrganizationMembership = {
      id: newId(),
      organizationId: org.id,
      userId: input.ownerId,
      role: 'owner',
      createdAt: now,
      updatedAt: now,
    };

    this.items.set(org.id, org);
    this.memberships.upsert(membership);

    return {
      organization: { ...org },
      membership: { ...membership },
      consistencyMode: 'transaction',
    };
  }

  async listForUser(
    userId: string,
    query: ListOrganizationsQuery,
  ): Promise<PaginatedResult<OrganizationSummary>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const sortOrder = query.sortOrder ?? 'desc';
    const userMemberships = await this.memberships.listByUserId(userId);
    const roleByOrg = new Map<string, OrganizationRole>(
      userMemberships.map((m) => [m.organizationId, m.role]),
    );

    const search = query.search?.trim().toLowerCase();
    const matched: OrganizationSummary[] = [];

    for (const org of this.items.values()) {
      const role = roleByOrg.get(org.id);
      if (!role) {
        continue;
      }
      if (
        search &&
        !org.name.toLowerCase().includes(search) &&
        !org.slug.toLowerCase().includes(search)
      ) {
        continue;
      }
      matched.push({ ...org, role });
    }

    matched.sort((a, b) => {
      const cmp = a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
      return sortOrder === 'asc' ? cmp : -cmp;
    });

    const total = matched.length;
    const start = (page - 1) * limit;
    const items = matched.slice(start, start + limit);

    return {
      items,
      meta: buildMeta(page, limit, total),
    };
  }

  async updateById(
    organizationId: string,
    input: UpdateOrganizationRecordInput,
  ): Promise<Organization | null> {
    const existing = this.items.get(organizationId);
    if (!existing) {
      return null;
    }

    const nextSlug =
      input.slug !== undefined ? normalizeOrganizationSlug(input.slug) : existing.slug;
    if (nextSlug !== existing.slug) {
      for (const candidate of this.items.values()) {
        if (candidate.id !== organizationId && candidate.slug === nextSlug) {
          throw AppError.conflict('An organization with this slug already exists', [
            {
              field: 'slug',
              message: 'Organization slug is already taken',
              code: 'DUPLICATE_SLUG',
            },
          ]);
        }
      }
    }

    const updated: Organization = {
      ...existing,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      slug: nextSlug,
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };

    this.items.set(organizationId, updated);
    return { ...updated };
  }

  async deleteByIdCascade(organizationId: string): Promise<DeleteOrganizationCascadeResult | null> {
    const existing = this.items.get(organizationId);
    if (!existing) {
      return null;
    }

    this.items.delete(organizationId);
    const deletedMembershipCount = this.memberships.deleteByOrganizationId(organizationId);

    return {
      organization: { ...existing },
      deletedMembershipCount,
      consistencyMode: 'transaction',
    };
  }
}
