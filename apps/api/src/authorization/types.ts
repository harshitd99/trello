import type {
  Board,
  BoardMembership,
  BoardRole,
  Card,
  Comment,
  List,
  Organization,
  OrganizationMembership,
  OrganizationRole,
  User,
} from '@trello/types';
import type { Permission } from './permissions.js';

export type AuthorizationActor = Pick<User, 'id' | 'status' | 'globalRole'>;

export type AuthorizationDenialCode =
  | 'UNAUTHENTICATED'
  | 'INACTIVE_USER'
  | 'INVALID_CONTEXT'
  | 'RESOURCE_NOT_FOUND'
  | 'NOT_ORGANIZATION_MEMBER'
  | 'NOT_BOARD_MEMBER'
  | 'INSUFFICIENT_ROLE'
  | 'OWNERSHIP_REQUIRED'
  | 'PRIVILEGE_ESCALATION'
  | 'SELF_MODIFICATION_DENIED'
  | 'RESOURCE_MISMATCH'
  | 'TARGET_NOT_ORGANIZATION_MEMBER';

export interface AuthorizationAllowDecision {
  allowed: true;
  permission: Permission;
  actorId: string;
  organizationId: string;
  organizationRole: OrganizationRole;
  boardId?: string;
  boardRole?: BoardRole;
}

export interface AuthorizationDenyDecision {
  allowed: false;
  permission: Permission;
  code: AuthorizationDenialCode;
  reason: string;
  httpStatus: 401 | 403;
}

export type AuthorizationDecision = AuthorizationAllowDecision | AuthorizationDenyDecision;

export interface OrganizationLookupRepository {
  findById(organizationId: string): Promise<Organization | null>;
}

export interface OrganizationMembershipLookupRepository {
  findById?(membershipId: string): Promise<OrganizationMembership | null>;
  findByOrganizationAndUser(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMembership | null>;
}

export interface BoardLookupRepository {
  findById(boardId: string): Promise<Board | null>;
}

export interface BoardMembershipLookupRepository {
  findById?(membershipId: string): Promise<BoardMembership | null>;
  findByBoardAndUser(boardId: string, userId: string): Promise<BoardMembership | null>;
}

export interface ListLookupRepository {
  findById(listId: string): Promise<List | null>;
}

export interface CardLookupRepository {
  findById(cardId: string): Promise<Card | null>;
}

export interface CommentLookupRepository {
  findById(commentId: string): Promise<Comment | null>;
}

export interface AuthorizationRepositories {
  organizationRepository?: OrganizationLookupRepository;
  organizationMembershipRepository?: OrganizationMembershipLookupRepository;
  boardRepository?: BoardLookupRepository;
  boardMembershipRepository?: BoardMembershipLookupRepository;
  listRepository?: ListLookupRepository;
  cardRepository?: CardLookupRepository;
  commentRepository?: CommentLookupRepository;
}

/**
 * Trusted server-side authorization context returned after policy evaluation
 * and optionally attached to `req.authorization` for reuse in controllers/services.
 */
export interface AuthorizedContext {
  readonly trusted: true;
  readonly actor: AuthorizationActor;
  readonly permission: Permission;
  readonly organizationId: string;
  readonly organizationRole: OrganizationRole;
  readonly organizationMembership: OrganizationMembership;
  readonly organization?: Organization;
  readonly boardId?: string;
  readonly boardRole?: BoardRole;
  readonly boardMembership?: BoardMembership;
  readonly board?: Board;
  readonly list?: List;
  readonly card?: Card;
  readonly comment?: Comment;
}
