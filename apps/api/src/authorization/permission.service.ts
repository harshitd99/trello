import type { Logger } from 'pino';
import type {
  BoardMembership,
  BoardRole,
  Card,
  Comment,
  List,
  OrganizationMembership,
  OrganizationRole,
} from '@trello/types';
import { createSilentLogger } from '../config/logger.js';
import { AppError } from '../utils/errors.js';
import {
  hasBoardRolePermission,
  hasOrganizationRolePermission,
  PERMISSIONS,
  type Permission,
} from './permissions.js';
import {
  evaluateBoardMemberPolicy,
  evaluateBoardPolicy,
  evaluateCardPolicy,
  evaluateCommentPolicy,
  evaluateListPolicy,
  evaluateOrganizationMemberPolicy,
  evaluateOrganizationPolicy,
  type BoardMemberAction,
  type BoardMemberPolicyInput,
  type BoardPolicyInput,
  type CardPolicyInput,
  type CommentPolicyInput,
  type ListPolicyInput,
  type OrganizationMemberPolicyInput,
  type OrganizationPolicyInput,
} from './policies/index.js';
import type {
  AuthorizationActor,
  AuthorizationDecision,
  AuthorizationRepositories,
  AuthorizedContext,
} from './types.js';

const TRUSTED_AUTHORIZATION_CONTEXTS = new WeakSet<AuthorizedContext>();

export interface AuthorizationServiceOptions extends AuthorizationRepositories {
  logger?: Logger;
}

export interface AuthorizeOrganizationInput {
  organizationId: string;
  permission: Permission;
}

export interface AuthorizeOrganizationMemberInput {
  organizationId: string;
  permission: Permission;
  targetMemberId?: string;
  targetUserId?: string;
  requestedRole?: OrganizationRole;
}

export interface AuthorizeBoardInput {
  boardId: string;
  permission: Permission;
  expectedOrganizationId?: string;
}

export interface AuthorizeBoardMemberInput {
  boardId: string;
  action: BoardMemberAction | 'read';
  targetMemberId?: string;
  targetUserId?: string;
  requestedRole?: BoardRole;
}

export interface AuthorizeListInput {
  permission: Permission;
  boardId?: string;
  listId?: string;
}

export interface AuthorizeCardInput {
  permission: Permission;
  listId?: string;
  cardId?: string;
  targetListId?: string;
  assigneeIds?: readonly string[];
}

export interface AuthorizeCommentInput {
  permission: Permission;
  cardId?: string;
  commentId?: string;
}

export interface AssertAuthorizedContextOptions {
  actor: AuthorizationActor | null | undefined;
  permission: Permission | readonly Permission[];
  organizationId?: string;
  boardId?: string;
  listId?: string;
  cardId?: string;
  commentId?: string;
}

function assertRepo<T>(repo: T | undefined, name: string): T {
  if (!repo) {
    throw AppError.internal(`Authorization dependency "${name}" is not configured`);
  }
  return repo;
}

function assertActorAuthenticated(
  actor: AuthorizationActor | null | undefined,
): asserts actor is AuthorizationActor {
  if (!actor || !actor.id || actor.id.trim().length === 0) {
    throw AppError.unauthorized('Authentication required');
  }
  if (actor.status !== 'active') {
    throw AppError.unauthorized('Account is disabled');
  }
}

function freezeTrustedContext(context: Omit<AuthorizedContext, 'trusted'>): AuthorizedContext {
  const frozen: AuthorizedContext = Object.freeze({
    ...context,
    trusted: true as const,
  });
  TRUSTED_AUTHORIZATION_CONTEXTS.add(frozen);
  return frozen;
}

/**
 * Verifies that a supplied AuthorizedContext was minted by AuthorizationService,
 * belongs to the active actor, grants the required permission, and matches target IDs.
 * Prevents direct service callers from forging or reusing contexts across resources.
 */
export function assertAuthorizedContext(
  context: AuthorizedContext | null | undefined,
  options: AssertAuthorizedContextOptions,
): AuthorizedContext {
  assertActorAuthenticated(options.actor);

  if (!context || context.trusted !== true || !TRUSTED_AUTHORIZATION_CONTEXTS.has(context)) {
    throw AppError.forbidden('Forbidden');
  }

  if (context.actor.id !== options.actor.id || context.actor.status !== 'active') {
    throw AppError.forbidden('Forbidden');
  }

  const allowedPermissions = Array.isArray(options.permission)
    ? options.permission
    : [options.permission];
  if (!allowedPermissions.includes(context.permission)) {
    throw AppError.forbidden('Forbidden');
  }

  if (options.organizationId && context.organizationId !== options.organizationId) {
    throw AppError.forbidden('Forbidden');
  }

  if (options.boardId && context.boardId !== options.boardId) {
    throw AppError.forbidden('Forbidden');
  }

  if (options.listId && context.list?.id !== options.listId) {
    throw AppError.forbidden('Forbidden');
  }

  if (options.cardId && context.card?.id !== options.cardId) {
    throw AppError.forbidden('Forbidden');
  }

  if (options.commentId && context.comment?.id !== options.commentId) {
    throw AppError.forbidden('Forbidden');
  }

  return context;
}

/**
 * Centralized authorization service coordinating role/permission checks,
 * resource-level policy evaluation, repository context loading, and deny-by-default enforcement.
 */
export class AuthorizationService {
  private readonly repos: AuthorizationRepositories;
  private readonly logger: Logger;

  constructor(options: AuthorizationServiceOptions = {}) {
    this.repos = options;
    this.logger = options.logger ?? createSilentLogger();
  }

  canOrganizationRole(role: OrganizationRole, permission: Permission): boolean {
    return hasOrganizationRolePermission(role, permission);
  }

  canBoardRole(role: BoardRole, permission: Permission): boolean {
    return hasBoardRolePermission(role, permission);
  }

  evaluateOrganization(input: OrganizationPolicyInput): AuthorizationDecision {
    return evaluateOrganizationPolicy(input);
  }

  evaluateOrganizationMember(input: OrganizationMemberPolicyInput): AuthorizationDecision {
    return evaluateOrganizationMemberPolicy(input);
  }

  evaluateBoard(input: BoardPolicyInput): AuthorizationDecision {
    return evaluateBoardPolicy(input);
  }

  evaluateBoardMember(input: BoardMemberPolicyInput): AuthorizationDecision {
    return evaluateBoardMemberPolicy(input);
  }

  evaluateList(input: ListPolicyInput): AuthorizationDecision {
    return evaluateListPolicy(input);
  }

  evaluateCard(input: CardPolicyInput): AuthorizationDecision {
    return evaluateCardPolicy(input);
  }

  evaluateComment(input: CommentPolicyInput): AuthorizationDecision {
    return evaluateCommentPolicy(input);
  }

  async authorizeOrganization(
    actor: AuthorizationActor | null | undefined,
    input: AuthorizeOrganizationInput,
  ): Promise<AuthorizedContext> {
    assertActorAuthenticated(actor);

    const orgRepo = assertRepo(this.repos.organizationRepository, 'organizationRepository');
    const orgMemberRepo = assertRepo(
      this.repos.organizationMembershipRepository,
      'organizationMembershipRepository',
    );

    const [organization, organizationMembership] = await Promise.all([
      orgRepo.findById(input.organizationId),
      orgMemberRepo.findByOrganizationAndUser(input.organizationId, actor.id),
    ]);

    const decision = evaluateOrganizationPolicy({
      actor,
      organization,
      organizationMembership,
      permission: input.permission,
    });

    this.enforceDecision(decision, actor.id, { organizationId: input.organizationId });

    return freezeTrustedContext({
      actor,
      permission: input.permission,
      organizationId: organization!.id,
      organizationRole: organizationMembership!.role,
      organizationMembership: organizationMembership!,
      organization: organization!,
    });
  }

  async authorizeOrganizationMember(
    actor: AuthorizationActor | null | undefined,
    input: AuthorizeOrganizationMemberInput,
  ): Promise<AuthorizedContext> {
    assertActorAuthenticated(actor);

    const orgRepo = assertRepo(this.repos.organizationRepository, 'organizationRepository');
    const orgMemberRepo = assertRepo(
      this.repos.organizationMembershipRepository,
      'organizationMembershipRepository',
    );

    const needsTargetMembership =
      input.permission === PERMISSIONS.MEMBER_UPDATE_ROLE ||
      input.permission === PERMISSIONS.MEMBER_REMOVE;

    const [organization, actorMembership, targetMembership] = await Promise.all([
      orgRepo.findById(input.organizationId),
      orgMemberRepo.findByOrganizationAndUser(input.organizationId, actor.id),
      needsTargetMembership && input.targetMemberId && orgMemberRepo.findById
        ? orgMemberRepo.findById(input.targetMemberId)
        : Promise.resolve(null),
    ]);

    const decision = evaluateOrganizationMemberPolicy({
      actor,
      organization,
      actorMembership,
      permission: input.permission,
      targetMembership,
      targetUserId: input.targetUserId,
      requestedRole: input.requestedRole,
    });

    this.enforceDecision(decision, actor.id, {
      organizationId: input.organizationId,
      targetMemberId: input.targetMemberId,
    });

    return freezeTrustedContext({
      actor,
      permission: input.permission,
      organizationId: organization!.id,
      organizationRole: actorMembership!.role,
      organizationMembership: actorMembership!,
      organization: organization!,
    });
  }

  async authorizeBoard(
    actor: AuthorizationActor | null | undefined,
    input: AuthorizeBoardInput,
  ): Promise<AuthorizedContext> {
    assertActorAuthenticated(actor);

    const boardRepo = assertRepo(this.repos.boardRepository, 'boardRepository');
    const board = await boardRepo.findById(input.boardId);

    if (!board) {
      this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'Board was not found', {
        boardId: input.boardId,
      });
    }

    const { orgMembership, boardMembership } = await this.loadBoardMemberships(
      board.organizationId,
      board.id,
      actor.id,
    );

    const decision = evaluateBoardPolicy({
      actor,
      board,
      expectedOrganizationId: input.expectedOrganizationId,
      organizationMembership: orgMembership,
      boardMembership,
      permission: input.permission,
    });

    this.enforceDecision(decision, actor.id, {
      organizationId: board.organizationId,
      boardId: board.id,
    });

    return freezeTrustedContext({
      actor,
      permission: input.permission,
      organizationId: board.organizationId,
      organizationRole: orgMembership!.role,
      organizationMembership: orgMembership!,
      boardId: board.id,
      boardRole: boardMembership!.role,
      boardMembership: boardMembership!,
      board,
    });
  }

  async authorizeBoardMember(
    actor: AuthorizationActor | null | undefined,
    input: AuthorizeBoardMemberInput,
  ): Promise<AuthorizedContext> {
    assertActorAuthenticated(actor);

    if (input.action === 'read') {
      return this.authorizeBoard(actor, {
        boardId: input.boardId,
        permission: PERMISSIONS.BOARD_READ,
      });
    }

    const boardRepo = assertRepo(this.repos.boardRepository, 'boardRepository');
    const orgMemberRepo = assertRepo(
      this.repos.organizationMembershipRepository,
      'organizationMembershipRepository',
    );
    const boardMemberRepo = assertRepo(
      this.repos.boardMembershipRepository,
      'boardMembershipRepository',
    );

    const board = await boardRepo.findById(input.boardId);
    if (!board) {
      this.denyAndLog(
        actor.id,
        PERMISSIONS.BOARD_MANAGE_MEMBERS,
        'RESOURCE_NOT_FOUND',
        'Board was not found',
        { boardId: input.boardId },
      );
    }

    const [
      actorOrganizationMembership,
      actorBoardMembership,
      targetBoardMembership,
      targetOrgMembershipForAdd,
    ] = await Promise.all([
      orgMemberRepo.findByOrganizationAndUser(board.organizationId, actor.id),
      boardMemberRepo.findByBoardAndUser(board.id, actor.id),
      input.targetMemberId && boardMemberRepo.findById
        ? boardMemberRepo.findById(input.targetMemberId)
        : Promise.resolve(null),
      input.action === 'add' && input.targetUserId
        ? orgMemberRepo.findByOrganizationAndUser(board.organizationId, input.targetUserId)
        : Promise.resolve(null),
    ]);

    const targetOrganizationMembership =
      input.action === 'add'
        ? targetOrgMembershipForAdd
        : targetBoardMembership
          ? await orgMemberRepo.findByOrganizationAndUser(
              board.organizationId,
              targetBoardMembership.userId,
            )
          : null;

    const decision = evaluateBoardMemberPolicy({
      actor,
      board,
      actorOrganizationMembership,
      actorBoardMembership,
      action: input.action,
      targetUserId: input.targetUserId,
      targetOrganizationMembership,
      targetBoardMembership,
      requestedRole: input.requestedRole,
    });

    this.enforceDecision(decision, actor.id, {
      organizationId: board.organizationId,
      boardId: board.id,
      targetMemberId: input.targetMemberId,
    });

    return freezeTrustedContext({
      actor,
      permission: PERMISSIONS.BOARD_MANAGE_MEMBERS,
      organizationId: board.organizationId,
      organizationRole: actorOrganizationMembership!.role,
      organizationMembership: actorOrganizationMembership!,
      boardId: board.id,
      boardRole: actorBoardMembership!.role,
      boardMembership: actorBoardMembership!,
      board,
    });
  }

  async authorizeList(
    actor: AuthorizationActor | null | undefined,
    input: AuthorizeListInput,
  ): Promise<AuthorizedContext> {
    assertActorAuthenticated(actor);

    const boardRepo = assertRepo(this.repos.boardRepository, 'boardRepository');

    if (input.permission === PERMISSIONS.LIST_CREATE) {
      if (!input.boardId) {
        this.denyAndLog(actor.id, input.permission, 'INVALID_CONTEXT', 'Board ID is required');
      }

      const board = await boardRepo.findById(input.boardId);
      if (!board) {
        this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'Board was not found', {
          boardId: input.boardId,
        });
      }

      const { orgMembership, boardMembership } = await this.loadBoardMemberships(
        board.organizationId,
        board.id,
        actor.id,
      );

      const decision = evaluateListPolicy({
        actor,
        board,
        organizationMembership: orgMembership,
        boardMembership,
        permission: input.permission,
      });

      this.enforceDecision(decision, actor.id, {
        organizationId: board.organizationId,
        boardId: board.id,
      });

      return freezeTrustedContext({
        actor,
        permission: input.permission,
        organizationId: board.organizationId,
        organizationRole: orgMembership!.role,
        organizationMembership: orgMembership!,
        boardId: board.id,
        boardRole: boardMembership!.role,
        boardMembership: boardMembership!,
        board,
      });
    }

    if (!input.listId) {
      this.denyAndLog(actor.id, input.permission, 'INVALID_CONTEXT', 'List ID is required');
    }

    const listRepo = assertRepo(this.repos.listRepository, 'listRepository');
    const list = await listRepo.findById(input.listId);
    if (!list) {
      this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'List was not found', {
        listId: input.listId,
      });
    }

    if (input.boardId && list.boardId !== input.boardId) {
      this.denyAndLog(
        actor.id,
        input.permission,
        'RESOURCE_MISMATCH',
        'List does not belong to the target board',
        {
          organizationId: list.organizationId,
          boardId: input.boardId,
          listId: list.id,
          listBoardId: list.boardId,
        },
      );
    }

    const [board, memberships] = await Promise.all([
      boardRepo.findById(list.boardId),
      this.loadBoardMemberships(list.organizationId, list.boardId, actor.id),
    ]);

    const decision = evaluateListPolicy({
      actor,
      board,
      list,
      organizationMembership: memberships.orgMembership,
      boardMembership: memberships.boardMembership,
      permission: input.permission,
    });

    this.enforceDecision(decision, actor.id, {
      organizationId: list.organizationId,
      boardId: list.boardId,
      listId: list.id,
    });

    return freezeTrustedContext({
      actor,
      permission: input.permission,
      organizationId: board!.organizationId,
      organizationRole: memberships.orgMembership!.role,
      organizationMembership: memberships.orgMembership!,
      boardId: board!.id,
      boardRole: memberships.boardMembership!.role,
      boardMembership: memberships.boardMembership!,
      board: board!,
      list,
    });
  }

  /**
   * Verifies that every existing list ID in a board-scoped batch operation
   * (such as reorder) belongs to the authorized target board.
   */
  async assertBoardListIds(
    actor: AuthorizationActor | null | undefined,
    input: { boardId: string; permission: Permission; listIds: readonly string[] },
  ): Promise<void> {
    assertActorAuthenticated(actor);
    const listRepo = assertRepo(this.repos.listRepository, 'listRepository');
    const uniqueListIds = Array.from(new Set(input.listIds));
    const lists = await Promise.all(uniqueListIds.map((listId) => listRepo.findById(listId)));

    for (const list of lists) {
      if (!list) {
        continue;
      }
      if (list.boardId !== input.boardId) {
        this.denyAndLog(
          actor.id,
          input.permission,
          'RESOURCE_MISMATCH',
          'List does not belong to the target board',
          {
            organizationId: list.organizationId,
            boardId: input.boardId,
            listId: list.id,
            listBoardId: list.boardId,
          },
        );
      }
    }
  }

  async authorizeCard(
    actor: AuthorizationActor | null | undefined,
    input: AuthorizeCardInput,
  ): Promise<AuthorizedContext> {
    assertActorAuthenticated(actor);

    const boardRepo = assertRepo(this.repos.boardRepository, 'boardRepository');
    const listRepo = assertRepo(this.repos.listRepository, 'listRepository');

    let card: Card | null = null;
    let list: List | null = null;
    let boardId: string;
    let organizationId: string;

    if (input.permission === PERMISSIONS.CARD_CREATE) {
      if (!input.listId) {
        this.denyAndLog(actor.id, input.permission, 'INVALID_CONTEXT', 'List ID is required');
      }

      list = await listRepo.findById(input.listId);
      if (!list) {
        this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'List was not found', {
          listId: input.listId,
        });
      }

      boardId = list.boardId;
      organizationId = list.organizationId;
    } else {
      if (!input.cardId) {
        this.denyAndLog(actor.id, input.permission, 'INVALID_CONTEXT', 'Card ID is required');
      }

      const cardRepo = assertRepo(this.repos.cardRepository, 'cardRepository');
      card = await cardRepo.findById(input.cardId);
      if (!card) {
        this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'Card was not found', {
          cardId: input.cardId,
        });
      }

      boardId = card.boardId;
      organizationId = card.organizationId;
    }

    const [board, memberships, targetList, assigneeOrganizationMemberships] = await Promise.all([
      boardRepo.findById(boardId),
      this.loadBoardMemberships(organizationId, boardId, actor.id),
      input.targetListId ? listRepo.findById(input.targetListId) : Promise.resolve(null),
      this.loadAssigneeMemberships(organizationId, input.assigneeIds),
    ]);

    if (input.permission === PERMISSIONS.CARD_MOVE && !input.targetListId) {
      this.denyAndLog(actor.id, input.permission, 'INVALID_CONTEXT', 'Target list ID is required');
    }

    if (input.permission === PERMISSIONS.CARD_MOVE && input.targetListId && !targetList) {
      this.denyAndLog(
        actor.id,
        input.permission,
        'RESOURCE_NOT_FOUND',
        'Target list was not found',
        { targetListId: input.targetListId },
      );
    }

    const decision = evaluateCardPolicy({
      actor,
      board,
      list,
      targetList,
      card,
      organizationMembership: memberships.orgMembership,
      boardMembership: memberships.boardMembership,
      assigneeIds: input.assigneeIds,
      assigneeOrganizationMemberships,
      permission: input.permission,
    });

    this.enforceDecision(decision, actor.id, {
      organizationId,
      boardId,
      cardId: card?.id,
    });

    if (
      input.permission === PERMISSIONS.CARD_UPDATE &&
      input.assigneeIds !== undefined &&
      input.assigneeIds.length > 0
    ) {
      const assignDecision = evaluateCardPolicy({
        actor,
        board,
        list,
        card,
        organizationMembership: memberships.orgMembership,
        boardMembership: memberships.boardMembership,
        assigneeIds: input.assigneeIds,
        assigneeOrganizationMemberships,
        permission: PERMISSIONS.CARD_ASSIGN,
      });

      this.enforceDecision(assignDecision, actor.id, {
        organizationId,
        boardId,
        cardId: card?.id,
      });
    }

    return freezeTrustedContext({
      actor,
      permission: input.permission,
      organizationId: board!.organizationId,
      organizationRole: memberships.orgMembership!.role,
      organizationMembership: memberships.orgMembership!,
      boardId: board!.id,
      boardRole: memberships.boardMembership!.role,
      boardMembership: memberships.boardMembership!,
      board: board!,
      ...(list ? { list } : {}),
      ...(card ? { card } : {}),
    });
  }

  async authorizeComment(
    actor: AuthorizationActor | null | undefined,
    input: AuthorizeCommentInput,
  ): Promise<AuthorizedContext> {
    assertActorAuthenticated(actor);

    const boardRepo = assertRepo(this.repos.boardRepository, 'boardRepository');
    const cardRepo = assertRepo(this.repos.cardRepository, 'cardRepository');

    let comment: Comment | null = null;
    let card: Card | null = null;

    if (
      input.permission === PERMISSIONS.COMMENT_READ ||
      input.permission === PERMISSIONS.COMMENT_CREATE
    ) {
      if (!input.cardId) {
        this.denyAndLog(actor.id, input.permission, 'INVALID_CONTEXT', 'Card ID is required');
      }
      card = await cardRepo.findById(input.cardId);
      if (!card) {
        this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'Card was not found', {
          cardId: input.cardId,
        });
      }
    } else {
      if (!input.commentId) {
        this.denyAndLog(actor.id, input.permission, 'INVALID_CONTEXT', 'Comment ID is required');
      }
      const commentRepo = assertRepo(this.repos.commentRepository, 'commentRepository');
      comment = await commentRepo.findById(input.commentId);
      if (!comment) {
        this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'Comment was not found', {
          commentId: input.commentId,
        });
      }

      card = await cardRepo.findById(comment.cardId);
      if (!card) {
        this.denyAndLog(actor.id, input.permission, 'RESOURCE_NOT_FOUND', 'Card was not found', {
          cardId: comment.cardId,
        });
      }
    }

    const [board, memberships] = await Promise.all([
      boardRepo.findById(card.boardId),
      this.loadBoardMemberships(card.organizationId, card.boardId, actor.id),
    ]);

    const decision = evaluateCommentPolicy({
      actor,
      board,
      card,
      comment,
      organizationMembership: memberships.orgMembership,
      boardMembership: memberships.boardMembership,
      permission: input.permission,
    });

    this.enforceDecision(decision, actor.id, {
      organizationId: card.organizationId,
      boardId: card.boardId,
      cardId: card.id,
      commentId: comment?.id,
    });

    return freezeTrustedContext({
      actor,
      permission: input.permission,
      organizationId: board!.organizationId,
      organizationRole: memberships.orgMembership!.role,
      organizationMembership: memberships.orgMembership!,
      boardId: board!.id,
      boardRole: memberships.boardMembership!.role,
      boardMembership: memberships.boardMembership!,
      board: board!,
      card,
      ...(comment ? { comment } : {}),
    });
  }

  private async loadBoardMemberships(
    organizationId: string,
    boardId: string,
    userId: string,
  ): Promise<{
    orgMembership: OrganizationMembership | null;
    boardMembership: BoardMembership | null;
  }> {
    const orgMemberRepo = assertRepo(
      this.repos.organizationMembershipRepository,
      'organizationMembershipRepository',
    );
    const boardMemberRepo = assertRepo(
      this.repos.boardMembershipRepository,
      'boardMembershipRepository',
    );

    const [orgMembership, boardMembership] = await Promise.all([
      orgMemberRepo.findByOrganizationAndUser(organizationId, userId),
      boardMemberRepo.findByBoardAndUser(boardId, userId),
    ]);

    return { orgMembership, boardMembership };
  }

  private async loadAssigneeMemberships(
    organizationId: string,
    assigneeIds: readonly string[] | undefined,
  ): Promise<OrganizationMembership[] | undefined> {
    if (!assigneeIds || assigneeIds.length === 0) {
      return undefined;
    }

    const orgMemberRepo = assertRepo(
      this.repos.organizationMembershipRepository,
      'organizationMembershipRepository',
    );

    const uniqueIds = Array.from(new Set(assigneeIds));
    const results = await Promise.all(
      uniqueIds.map((userId) => orgMemberRepo.findByOrganizationAndUser(organizationId, userId)),
    );

    return results.filter((entry): entry is OrganizationMembership => entry !== null);
  }

  private enforceDecision(
    decision: AuthorizationDecision,
    actorId: string,
    meta: Record<string, unknown>,
  ): void {
    if (decision.allowed) {
      return;
    }

    this.logger.warn(
      {
        actorId,
        permission: decision.permission,
        code: decision.code,
        ...meta,
      },
      `Authorization denied: ${decision.reason}`,
    );

    if (decision.httpStatus === 401) {
      throw AppError.unauthorized('Authentication required');
    }

    throw AppError.forbidden('Forbidden');
  }

  private denyAndLog(
    actorId: string,
    permission: Permission,
    code: string,
    reason: string,
    meta: Record<string, unknown> = {},
  ): never {
    this.logger.warn(
      {
        actorId,
        permission,
        code,
        ...meta,
      },
      `Authorization denied: ${reason}`,
    );

    throw AppError.forbidden('Forbidden');
  }
}

export { AuthorizationService as PermissionService };
