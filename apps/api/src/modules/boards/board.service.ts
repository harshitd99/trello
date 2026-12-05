import type { Logger } from 'pino';
import type { BoardMemberDto, BoardSummary, PaginatedResult } from '@trello/types';
import type {
  AddBoardMemberInput,
  CreateBoardInput,
  ListBoardMembersQuery,
  ListBoardsQuery,
  UpdateBoardInput,
  UpdateBoardMemberRoleInput,
} from '@trello/validation';
import {
  assertAuthorizedContext,
  PERMISSIONS,
  type AuthorizationActor,
  type AuthorizationService,
  type AuthorizedContext,
  type BoardMemberAction,
  type BoardMemberPolicyInput,
  type Permission,
} from '../../authorization/index.js';
import { createSilentLogger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type { DomainEventHandler } from '../../routes/domain-events.js';
import type { OrganizationMembershipRepository } from '../organizations/organization-membership.repository.js';
import type { OrganizationRepository } from '../organizations/organization.repository.js';
import type { UserRepository } from '../users/user.repository.js';
import type { BoardMembershipRepository } from './board-membership.repository.js';
import type { BoardRepository } from './board.repository.js';

export interface BoardServiceDependencies {
  boardRepository: BoardRepository;
  boardMembershipRepository: BoardMembershipRepository;
  organizationRepository: OrganizationRepository;
  organizationMembershipRepository: OrganizationMembershipRepository;
  userRepository: UserRepository;
  authorizationService: AuthorizationService;
  logger?: Logger;
  onBoardDeleted?: (boardId: string) => Promise<unknown>;
  onBoardMemberRemoved?: (boardId: string, userId: string) => Promise<unknown>;
  onDomainEvent?: DomainEventHandler;
}

export interface DeleteBoardResult {
  deleted: true;
  id: string;
}

export interface RemoveBoardMemberResult {
  deleted: true;
  id: string;
  boardId: string;
  organizationId: string;
  userId: string;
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

/**
 * Encapsulates Board and Board Membership business logic while delegating all
 * resource-level authorization checks to the Phase 5 AuthorizationService.
 */
export class BoardService {
  private readonly boardRepository: BoardRepository;
  private readonly boardMembershipRepository: BoardMembershipRepository;
  private readonly organizationRepository: OrganizationRepository;
  private readonly organizationMembershipRepository: OrganizationMembershipRepository;
  private readonly userRepository: UserRepository;
  private readonly authorizationService: AuthorizationService;
  private readonly logger: Logger;
  private readonly onBoardDeleted?: (boardId: string) => Promise<unknown>;
  private readonly onBoardMemberRemoved?: (boardId: string, userId: string) => Promise<unknown>;
  private readonly onDomainEvent?: DomainEventHandler;

  constructor(deps: BoardServiceDependencies) {
    this.boardRepository = deps.boardRepository;
    this.boardMembershipRepository = deps.boardMembershipRepository;
    this.organizationRepository = deps.organizationRepository;
    this.organizationMembershipRepository = deps.organizationMembershipRepository;
    this.userRepository = deps.userRepository;
    this.authorizationService = deps.authorizationService;
    this.logger = deps.logger ?? createSilentLogger();
    this.onBoardDeleted = deps.onBoardDeleted;
    this.onBoardMemberRemoved = deps.onBoardMemberRemoved;
    this.onDomainEvent = deps.onDomainEvent;
  }

  async createBoard(
    actor: AuthorizationActor | null | undefined,
    input: CreateBoardInput,
    authContext?: AuthorizedContext,
  ): Promise<BoardSummary> {
    const context = await this.resolveOrganizationContext(
      actor,
      input.organizationId,
      PERMISSIONS.BOARD_CREATE,
      authContext,
    );

    const organization =
      context.organization ?? (await this.organizationRepository.findById(input.organizationId));
    if (!organization) {
      throw AppError.notFound('Organization not found');
    }

    const created = await this.boardRepository.createWithCreatorAdmin({
      organizationId: organization.id,
      name: input.name,
      description: input.description,
      createdById: context.actor.id,
    });

    this.logger.info(
      {
        boardId: created.board.id,
        organizationId: created.board.organizationId,
        createdById: context.actor.id,
        consistencyMode: created.consistencyMode,
      },
      'Board created with creator admin membership',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'board.created',
        actorId: context.actor.id,
        organizationId: created.board.organizationId,
        boardId: created.board.id,
        entityType: 'board',
        entityId: created.board.id,
        summary: `Created board "${created.board.name}"`,
        metadata: { name: created.board.name },
      });
    }

    return {
      ...created.board,
      role: created.membership.role,
    };
  }

  async listBoards(
    actor: AuthorizationActor | null | undefined,
    query: ListBoardsQuery,
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<BoardSummary>> {
    assertActiveActor(actor);

    if (query.organizationId) {
      await this.resolveOrganizationContext(
        actor,
        query.organizationId,
        PERMISSIONS.ORGANIZATION_READ,
        authContext,
      );
    }

    return this.boardRepository.listForUser(actor.id, query);
  }

  async getBoard(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    authContext?: AuthorizedContext,
  ): Promise<BoardSummary> {
    const context = await this.resolveBoardContext(
      actor,
      boardId,
      PERMISSIONS.BOARD_READ,
      authContext,
    );

    const board = context.board ?? (await this.boardRepository.findById(boardId));
    if (!board || !context.boardRole) {
      throw AppError.forbidden('Forbidden');
    }

    return {
      ...board,
      role: context.boardRole,
    };
  }

  async updateBoard(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    input: UpdateBoardInput,
    authContext?: AuthorizedContext,
  ): Promise<BoardSummary> {
    const context = await this.resolveBoardContext(
      actor,
      boardId,
      PERMISSIONS.BOARD_UPDATE,
      authContext,
    );

    const updated = await this.boardRepository.updateById(boardId, {
      name: input.name,
      description: input.description,
      isArchived: input.isArchived,
    });

    if (!updated) {
      throw AppError.notFound('Board not found');
    }

    this.logger.info(
      {
        boardId: updated.id,
        organizationId: updated.organizationId,
        actorId: context.actor.id,
      },
      'Board updated',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'board.updated',
        actorId: context.actor.id,
        organizationId: updated.organizationId,
        boardId: updated.id,
        entityType: 'board',
        entityId: updated.id,
        summary: `Updated board "${updated.name}"`,
        metadata: {
          name: input.name,
          isArchived: input.isArchived,
        },
        realtime: {
          event: 'board:updated',
          board: updated,
        },
      });
    }

    return {
      ...updated,
      role: context.boardRole!,
    };
  }

  async deleteBoard(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    authContext?: AuthorizedContext,
  ): Promise<DeleteBoardResult> {
    const context = await this.resolveBoardContext(
      actor,
      boardId,
      PERMISSIONS.BOARD_DELETE,
      authContext,
    );

    const deleted = await this.boardRepository.deleteByIdCascade(boardId);
    if (!deleted) {
      throw AppError.notFound('Board not found');
    }

    if (this.onBoardDeleted) {
      try {
        await this.onBoardDeleted(boardId);
      } catch (cleanupError) {
        this.logger.error(
          {
            err: cleanupError,
            boardId: deleted.board.id,
            organizationId: deleted.board.organizationId,
            actorId: context.actor.id,
          },
          'Post-delete board cleanup failed after board deletion',
        );
        throw AppError.internal('Failed to complete board deletion cleanly', cleanupError);
      }
    }

    this.logger.info(
      {
        boardId: deleted.board.id,
        organizationId: deleted.board.organizationId,
        actorId: context.actor.id,
        deletedMembershipCount: deleted.deletedMembershipCount,
        consistencyMode: deleted.consistencyMode,
      },
      'Board deleted',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'board.updated',
        skipActivity: true,
        actorId: context.actor.id,
        organizationId: deleted.board.organizationId,
        boardId: deleted.board.id,
        entityType: 'board',
        entityId: deleted.board.id,
        summary: `Deleted board "${deleted.board.name}"`,
        realtime: { event: 'board:deleted' },
      });
    }

    return {
      deleted: true,
      id: deleted.board.id,
    };
  }

  async listBoardMembers(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    query: ListBoardMembersQuery,
    authContext?: AuthorizedContext,
  ): Promise<PaginatedResult<BoardMemberDto>> {
    await this.resolveBoardContext(actor, boardId, PERMISSIONS.BOARD_READ, authContext);
    return this.boardMembershipRepository.listByBoard(boardId, query);
  }

  async getBoardMember(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    memberId: string,
    authContext?: AuthorizedContext,
  ): Promise<BoardMemberDto> {
    const context = await this.resolveBoardContext(
      actor,
      boardId,
      PERMISSIONS.BOARD_READ,
      authContext,
    );

    const member = await this.boardMembershipRepository.findDtoById(memberId);
    if (!member) {
      throw AppError.notFound('Board member not found');
    }

    if (member.boardId !== boardId || member.organizationId !== context.organizationId) {
      this.logger.warn(
        {
          actorId: context.actor.id,
          boardId,
          memberId,
          memberBoardId: member.boardId,
        },
        'Authorization denied: cross-board member lookup rejected',
      );
      throw AppError.forbidden('Forbidden');
    }

    return member;
  }

  async addBoardMember(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    input: AddBoardMemberInput,
    authContext?: AuthorizedContext,
  ): Promise<BoardMemberDto> {
    const context = await this.resolveBoardMemberContext(actor, boardId, 'add', authContext, {
      targetUserId: input.userId,
      requestedRole: input.role,
    });

    const board = context.board ?? (await this.boardRepository.findById(boardId));
    if (!board) {
      throw AppError.notFound('Board not found');
    }

    const [targetUser, targetOrgMembership] = await Promise.all([
      this.userRepository.findById(input.userId),
      this.organizationMembershipRepository.findByOrganizationAndUser(
        board.organizationId,
        input.userId,
      ),
    ]);

    if (!targetUser) {
      throw AppError.notFound('User not found');
    }

    if (targetUser.status !== 'active') {
      throw AppError.badRequest('Cannot add a disabled user to a board');
    }

    this.evaluateBoardMemberPolicyOrThrow({
      actor,
      board,
      actorOrganizationMembership: context.organizationMembership,
      actorBoardMembership: context.boardMembership,
      action: 'add',
      targetUserId: targetUser.id,
      targetOrganizationMembership: targetOrgMembership,
      requestedRole: input.role,
    });

    const created = await this.boardMembershipRepository.addMember({
      boardId: board.id,
      organizationId: board.organizationId,
      userId: targetUser.id,
      role: input.role,
    });

    this.logger.info(
      {
        boardId: board.id,
        organizationId: board.organizationId,
        memberId: created.id,
        targetUserId: targetUser.id,
        role: created.role,
        actorId: context.actor.id,
      },
      'Board member added',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'board_member.added',
        actorId: context.actor.id,
        organizationId: board.organizationId,
        boardId: board.id,
        entityType: 'board_member',
        entityId: created.id,
        summary: `Added ${targetUser.name} to board "${board.name}"`,
        metadata: { targetUserId: targetUser.id, role: created.role },
        realtime: {
          event: 'board:member_added',
          member: created,
        },
        notifications: [
          {
            recipientIds: [targetUser.id],
            type: 'board_member_added',
            title: 'Added to board',
            message: `You were added to board "${board.name}" as ${created.role}`,
          },
        ],
      });
    }

    return created;
  }

  async updateBoardMemberRole(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    memberId: string,
    input: UpdateBoardMemberRoleInput,
    authContext?: AuthorizedContext,
  ): Promise<BoardMemberDto> {
    const context = await this.resolveBoardMemberContext(
      actor,
      boardId,
      'update_role',
      authContext,
      {
        targetMemberId: memberId,
        requestedRole: input.role,
      },
    );

    const board = context.board ?? (await this.boardRepository.findById(boardId));
    if (!board) {
      throw AppError.notFound('Board not found');
    }

    const targetMembership = await this.boardMembershipRepository.findById(memberId);
    if (!targetMembership) {
      throw AppError.notFound('Board member not found');
    }

    const targetOrgMembership =
      await this.organizationMembershipRepository.findByOrganizationAndUser(
        board.organizationId,
        targetMembership.userId,
      );

    this.evaluateBoardMemberPolicyOrThrow({
      actor,
      board,
      actorOrganizationMembership: context.organizationMembership,
      actorBoardMembership: context.boardMembership,
      action: 'update_role',
      targetBoardMembership: targetMembership,
      targetOrganizationMembership: targetOrgMembership,
      requestedRole: input.role,
    });

    if (!targetOrgMembership || targetOrgMembership.organizationId !== board.organizationId) {
      throw AppError.forbidden('Forbidden');
    }

    const updated = await this.boardMembershipRepository.updateMemberRole({
      boardId: board.id,
      organizationId: board.organizationId,
      memberId,
      role: input.role,
      excludedUserIds: [context.actor.id],
    });

    if (!updated) {
      const latest = await this.boardMembershipRepository.findById(memberId);
      if (!latest || latest.boardId !== board.id) {
        throw AppError.notFound('Board member not found');
      }

      const latestTargetOrgMembership =
        await this.organizationMembershipRepository.findByOrganizationAndUser(
          board.organizationId,
          latest.userId,
        );

      this.evaluateBoardMemberPolicyOrThrow({
        actor,
        board,
        actorOrganizationMembership: context.organizationMembership,
        actorBoardMembership: context.boardMembership,
        action: 'update_role',
        targetBoardMembership: latest,
        targetOrganizationMembership: latestTargetOrgMembership,
        requestedRole: input.role,
      });

      throw AppError.forbidden('Forbidden');
    }

    this.logger.info(
      {
        boardId: board.id,
        organizationId: board.organizationId,
        memberId: updated.id,
        targetUserId: updated.userId,
        role: updated.role,
        actorId: context.actor.id,
      },
      'Board member role updated',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'board_member.added',
        skipActivity: true,
        actorId: context.actor.id,
        organizationId: board.organizationId,
        boardId: board.id,
        entityType: 'board_member',
        entityId: updated.id,
        summary: `Updated member role on board "${board.name}"`,
        realtime: {
          event: 'board:member_updated',
          member: updated,
        },
      });
    }

    return updated;
  }

  async removeBoardMember(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    memberId: string,
    authContext?: AuthorizedContext,
  ): Promise<RemoveBoardMemberResult> {
    const context = await this.resolveBoardMemberContext(actor, boardId, 'remove', authContext, {
      targetMemberId: memberId,
    });

    const board = context.board ?? (await this.boardRepository.findById(boardId));
    if (!board) {
      throw AppError.notFound('Board not found');
    }

    const targetMembership = await this.boardMembershipRepository.findById(memberId);
    if (!targetMembership) {
      throw AppError.notFound('Board member not found');
    }

    this.evaluateBoardMemberPolicyOrThrow({
      actor,
      board,
      actorOrganizationMembership: context.organizationMembership,
      actorBoardMembership: context.boardMembership,
      action: 'remove',
      targetBoardMembership: targetMembership,
    });

    const removed = await this.boardMembershipRepository.removeMember({
      boardId: board.id,
      organizationId: board.organizationId,
      memberId,
      excludedUserIds: [context.actor.id],
    });

    if (!removed) {
      const latest = await this.boardMembershipRepository.findById(memberId);
      if (!latest || latest.boardId !== board.id) {
        throw AppError.notFound('Board member not found');
      }

      this.evaluateBoardMemberPolicyOrThrow({
        actor,
        board,
        actorOrganizationMembership: context.organizationMembership,
        actorBoardMembership: context.boardMembership,
        action: 'remove',
        targetBoardMembership: latest,
      });

      throw AppError.forbidden('Forbidden');
    }

    if (this.onBoardMemberRemoved) {
      await this.onBoardMemberRemoved(removed.boardId, removed.userId);
    }

    this.logger.info(
      {
        boardId: board.id,
        organizationId: board.organizationId,
        memberId: removed.id,
        targetUserId: removed.userId,
        actorId: context.actor.id,
      },
      'Board member removed',
    );

    if (this.onDomainEvent) {
      await this.onDomainEvent({
        type: 'board_member.removed',
        actorId: context.actor.id,
        organizationId: removed.organizationId,
        boardId: removed.boardId,
        entityType: 'board_member',
        entityId: removed.id,
        summary: `Removed member from board "${board.name}"`,
        metadata: { targetUserId: removed.userId },
        realtime: {
          event: 'board:member_removed',
          memberId: removed.id,
          userId: removed.userId,
        },
      });
    }

    return {
      deleted: true,
      id: removed.id,
      boardId: removed.boardId,
      organizationId: removed.organizationId,
      userId: removed.userId,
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

  private async resolveBoardContext(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    permission: Permission,
    authContext?: AuthorizedContext,
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission,
        boardId,
      });
    }

    return this.authorizationService.authorizeBoard(actor, {
      boardId,
      permission,
    });
  }

  private async resolveBoardMemberContext(
    actor: AuthorizationActor | null | undefined,
    boardId: string,
    action: BoardMemberAction,
    authContext?: AuthorizedContext,
    extra: {
      targetMemberId?: string;
      targetUserId?: string;
      requestedRole?: BoardMemberPolicyInput['requestedRole'];
    } = {},
  ): Promise<AuthorizedContext> {
    if (authContext !== undefined) {
      return assertAuthorizedContext(authContext, {
        actor,
        permission: PERMISSIONS.BOARD_MANAGE_MEMBERS,
        boardId,
      });
    }

    return this.authorizationService.authorizeBoardMember(actor, {
      boardId,
      action,
      targetMemberId: extra.targetMemberId,
      targetUserId: extra.targetUserId,
      requestedRole: extra.requestedRole,
    });
  }

  private evaluateBoardMemberPolicyOrThrow(input: BoardMemberPolicyInput): void {
    const decision = this.authorizationService.evaluateBoardMember(input);
    if (decision.allowed) {
      return;
    }

    this.logger.warn(
      {
        actorId: input.actor?.id,
        boardId: input.board?.id,
        organizationId: input.board?.organizationId,
        action: input.action,
        code: decision.code,
        targetMemberId: input.targetBoardMembership?.id,
        targetUserId: input.targetUserId,
      },
      `Authorization denied: ${decision.reason}`,
    );

    if (decision.httpStatus === 401) {
      throw AppError.unauthorized('Authentication required');
    }

    throw AppError.forbidden('Forbidden');
  }
}
