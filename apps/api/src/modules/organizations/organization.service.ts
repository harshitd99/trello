import { randomBytes } from 'node:crypto';
import type { Logger } from 'pino';
import type { OrganizationSummary, PaginatedResult } from '@trello/types';
import type {
  CreateOrganizationInput,
  ListOrganizationsQuery,
  UpdateOrganizationInput,
} from '@trello/validation';
import {
  assertAuthorizedContext,
  PERMISSIONS,
  type AuthorizationActor,
  type AuthorizationService,
  type AuthorizedContext,
  type Permission,
} from '../../authorization/index.js';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import {
  buildSuffixedSlug,
  normalizeOrganizationSlug,
  slugifyOrganizationName,
} from './organization.model.js';
import type { OrganizationRepository } from './organization.repository.js';

const MAX_AUTO_SLUG_ATTEMPTS = 6;

export interface OrganizationServiceDependencies {
  organizationRepository: OrganizationRepository;
  authorizationService: AuthorizationService;
  logger?: Logger;
  generateSlugSuffix?: () => string;
  onOrganizationDeleted?: (organizationId: string, actorId?: string) => Promise<unknown>;
}

export interface DeleteOrganizationResult {
  deleted: true;
  id: string;
}

function assertActiveActor(
  actor: AuthorizationActor | null | undefined,
): asserts actor is AuthorizationActor {
  if (!actor || !actor.id || actor.id.trim().length === 0) {
    throw AppError.unauthorized('Authentication required');
  }
  if (actor.status !== 'active') {
    throw AppError.unauthorized('Account is disabled');
  }
}

function isDuplicateSlugConflict(error: unknown): boolean {
  if (!(error instanceof AppError) || error.code !== 'CONFLICT') {
    return false;
  }

  return Boolean(error.details?.some((detail) => detail.code === 'DUPLICATE_SLUG'));
}

function defaultSlugSuffix(): string {
  return randomBytes(3).toString('hex');
}

/**
 * Encapsulates Organization business logic while delegating all resource-level
 * authorization checks to the Phase 5 AuthorizationService.
 */
export class OrganizationService {
  private readonly organizationRepository: OrganizationRepository;
  private readonly authorizationService: AuthorizationService;
  private readonly logger: Logger;
  private readonly generateSlugSuffix: () => string;
  private readonly onOrganizationDeleted?: (
    organizationId: string,
    actorId?: string,
  ) => Promise<unknown>;

  constructor(deps: OrganizationServiceDependencies) {
    this.organizationRepository = deps.organizationRepository;
    this.authorizationService = deps.authorizationService;
    this.logger = deps.logger ?? createSilentLogger();
    this.generateSlugSuffix = deps.generateSlugSuffix ?? defaultSlugSuffix;
    this.onOrganizationDeleted = deps.onOrganizationDeleted;
  }

  async createOrganization(
    actor: AuthorizationActor | null | undefined,
    input: CreateOrganizationInput,
  ): Promise<OrganizationSummary> {
    assertActiveActor(actor);

    const hasExplicitSlug = input.slug !== undefined;
    const baseSlug = hasExplicitSlug
      ? normalizeOrganizationSlug(input.slug!)
      : slugifyOrganizationName(input.name);

    const maxAttempts = hasExplicitSlug ? 1 : MAX_AUTO_SLUG_ATTEMPTS;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const candidateSlug =
        attempt === 0 ? baseSlug : buildSuffixedSlug(baseSlug, this.generateSlugSuffix());

      try {
        const created = await this.organizationRepository.createWithOwner({
          name: input.name,
          slug: candidateSlug,
          description: input.description,
          ownerId: actor.id,
        });

        this.logger.info(
          {
            organizationId: created.organization.id,
            ownerId: actor.id,
            consistencyMode: created.consistencyMode,
          },
          'Organization created with owner membership',
        );

        return {
          ...created.organization,
          role: created.membership.role,
        };
      } catch (error) {
        if (!hasExplicitSlug && isDuplicateSlugConflict(error) && attempt < maxAttempts - 1) {
          continue;
        }
        throw error;
      }
    }

    throw AppError.conflict('An organization with this slug already exists', [
      { field: 'slug', message: 'Organization slug is already taken', code: 'DUPLICATE_SLUG' },
    ]);
  }

  async listOrganizations(
    actor: AuthorizationActor | null | undefined,
    query: ListOrganizationsQuery,
  ): Promise<PaginatedResult<OrganizationSummary>> {
    assertActiveActor(actor);
    return this.organizationRepository.listForUser(actor.id, query);
  }

  async getOrganization(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    authContext?: AuthorizedContext,
  ): Promise<OrganizationSummary> {
    const context = await this.resolveOrganizationContext(
      actor,
      organizationId,
      PERMISSIONS.ORGANIZATION_READ,
      authContext,
    );

    const organization =
      context.organization ?? (await this.organizationRepository.findById(organizationId));

    if (!organization) {
      throw AppError.forbidden('Forbidden');
    }

    return {
      ...organization,
      role: context.organizationRole,
    };
  }

  async updateOrganization(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    input: UpdateOrganizationInput,
    authContext?: AuthorizedContext,
  ): Promise<OrganizationSummary> {
    const context = await this.resolveOrganizationContext(
      actor,
      organizationId,
      PERMISSIONS.ORGANIZATION_UPDATE,
      authContext,
    );

    const updated = await this.organizationRepository.updateById(organizationId, {
      name: input.name,
      slug: input.slug,
      description: input.description,
    });

    if (!updated) {
      throw AppError.notFound('Organization not found');
    }

    this.logger.info({ organizationId, actorId: actor!.id }, 'Organization updated');

    return {
      ...updated,
      role: context.organizationRole,
    };
  }

  async deleteOrganization(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    authContext?: AuthorizedContext,
  ): Promise<DeleteOrganizationResult> {
    await this.resolveOrganizationContext(
      actor,
      organizationId,
      PERMISSIONS.ORGANIZATION_DELETE,
      authContext,
    );

    const deleted = await this.organizationRepository.deleteByIdCascade(organizationId);
    if (!deleted) {
      throw AppError.notFound('Organization not found');
    }

    if (this.onOrganizationDeleted) {
      try {
        await this.onOrganizationDeleted(organizationId, actor!.id);
      } catch (cleanupError) {
        this.logger.error(
          {
            err: cleanupError,
            organizationId,
            actorId: actor!.id,
          },
          'Post-delete organization cleanup failed after organization deletion',
        );
        throw AppError.internal('Failed to complete organization deletion cleanly', cleanupError);
      }
    }

    this.logger.info(
      {
        organizationId,
        actorId: actor!.id,
        deletedMembershipCount: deleted.deletedMembershipCount,
        consistencyMode: deleted.consistencyMode,
      },
      'Organization deleted',
    );

    return {
      deleted: true,
      id: deleted.organization.id,
    };
  }

  private async resolveOrganizationContext(
    actor: AuthorizationActor | null | undefined,
    organizationId: string,
    permission: Permission,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission,
        organizationId,
      });
    }

    return this.authorizationService.authorizeOrganization(actor, {
      organizationId,
      permission,
    });
  }
}
