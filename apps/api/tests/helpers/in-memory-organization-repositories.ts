import mongoose from 'mongoose';
import type {
  Organization,
  OrganizationMembership,
  OrganizationRole,
  OrganizationSummary,
  PaginatedResult,
  PaginationMeta,
} from '@trello/types';
import type { ListOrganizationsQuery } from '@trello/validation';
import {
  normalizeOrganizationSlug,
  type CreateOrganizationWithOwnerInput,
  type CreateOrganizationWithOwnerResult,
  type DeleteOrganizationCascadeResult,
  type OrganizationMembershipRepository,
  type OrganizationRepository,
  type UpdateOrganizationRecordInput,
} from '../../src/modules/organizations/index.js';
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

export class InMemoryOrganizationMembershipStore implements OrganizationMembershipRepository {
  private readonly items = new Map<string, OrganizationMembership>();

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

  getAll(): OrganizationMembership[] {
    return Array.from(this.items.values()).map((item) => ({ ...item }));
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
