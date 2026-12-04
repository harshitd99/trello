import type { NextFunction, Request, RequestHandler, Response } from 'express';
import '../types/express.js';
import type { BoardRole, OrganizationRole } from '@trello/types';
import { AppError } from '../utils/errors.js';
import type {
  AuthorizationService,
  AuthorizeOrganizationMemberInput,
} from './permission.service.js';
import type { Permission } from './permissions.js';
import type { BoardMemberAction } from './policies/index.js';
import type { AuthorizedContext } from './types.js';

function getStringProp(source: unknown, key: string): string | undefined {
  if (typeof source !== 'object' || source === null) {
    return undefined;
  }
  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function getStringArrayProp(source: unknown, key: string): string[] | undefined {
  if (typeof source !== 'object' || source === null) {
    return undefined;
  }
  const value = (source as Record<string, unknown>)[key];
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function attachAuthorizationContext(req: Request, res: Response, context: AuthorizedContext): void {
  req.authorization = context;
  res.locals.authorization = context;
}

function ensureAuthenticatedUser(req: Request): NonNullable<Request['user']> {
  if (!req.user || !req.user.id) {
    throw AppError.unauthorized('Authentication required');
  }
  if (req.user.status !== 'active') {
    throw AppError.unauthorized('Account is disabled');
  }
  return req.user;
}

/**
 * Reusable Express middleware guard ensuring an authenticated active user is present.
 * Does not perform JWT parsing; authentication middleware remains responsible for `req.user`.
 */
export function requireAuthenticatedUser(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      ensureAuthenticatedUser(req);
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Generic authorization middleware factory wrapping an async context resolver.
 */
export function createAuthorizeMiddleware(
  resolveContext: (req: Request, actor: NonNullable<Request['user']>) => Promise<AuthorizedContext>,
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const actor = ensureAuthenticatedUser(req);
      const context = await resolveContext(req, actor);
      attachAuthorizationContext(req, res, context);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export interface OrganizationGuardOptions {
  getOrganizationId?: (req: Request) => string | undefined;
}

export function authorizeOrganization(
  authorizationService: AuthorizationService,
  permission: Permission,
  options: OrganizationGuardOptions = {},
): RequestHandler {
  return createAuthorizeMiddleware((req, actor) => {
    const organizationId =
      options.getOrganizationId?.(req) ??
      getStringProp(req.params, 'organizationId') ??
      getStringProp(req.body, 'organizationId') ??
      getStringProp(req.query, 'organizationId');

    if (!organizationId) {
      throw AppError.forbidden('Forbidden');
    }

    return authorizationService.authorizeOrganization(actor, {
      organizationId,
      permission,
    });
  });
}

export interface OrganizationMemberGuardOptions {
  getOrganizationId?: (req: Request) => string | undefined;
  getTargetMemberId?: (req: Request) => string | undefined;
  getTargetUserId?: (req: Request) => string | undefined;
  getRequestedRole?: (req: Request) => OrganizationRole | undefined;
}

export function authorizeOrganizationMember(
  authorizationService: AuthorizationService,
  permission: Permission,
  options: OrganizationMemberGuardOptions = {},
): RequestHandler {
  return createAuthorizeMiddleware((req, actor) => {
    const organizationId =
      options.getOrganizationId?.(req) ?? getStringProp(req.params, 'organizationId');

    if (!organizationId) {
      throw AppError.forbidden('Forbidden');
    }

    const input: AuthorizeOrganizationMemberInput = {
      organizationId,
      permission,
      targetMemberId: options.getTargetMemberId?.(req) ?? getStringProp(req.params, 'memberId'),
      targetUserId: options.getTargetUserId?.(req) ?? getStringProp(req.body, 'userId'),
      requestedRole:
        options.getRequestedRole?.(req) ??
        (getStringProp(req.body, 'role') as OrganizationRole | undefined),
    };

    return authorizationService.authorizeOrganizationMember(actor, input);
  });
}

export interface BoardGuardOptions {
  getBoardId?: (req: Request) => string | undefined;
  getExpectedOrganizationId?: (req: Request) => string | undefined;
}

export function authorizeBoard(
  authorizationService: AuthorizationService,
  permission: Permission,
  options: BoardGuardOptions = {},
): RequestHandler {
  return createAuthorizeMiddleware((req, actor) => {
    const boardId = options.getBoardId?.(req) ?? getStringProp(req.params, 'boardId');
    if (!boardId) {
      throw AppError.forbidden('Forbidden');
    }

    const expectedOrganizationId =
      options.getExpectedOrganizationId?.(req) ?? getStringProp(req.params, 'organizationId');

    return authorizationService.authorizeBoard(actor, {
      boardId,
      permission,
      expectedOrganizationId,
    });
  });
}

export interface BoardMemberGuardOptions {
  getBoardId?: (req: Request) => string | undefined;
  getTargetMemberId?: (req: Request) => string | undefined;
  getTargetUserId?: (req: Request) => string | undefined;
  getRequestedRole?: (req: Request) => BoardRole | undefined;
}

export function authorizeBoardMember(
  authorizationService: AuthorizationService,
  action: BoardMemberAction | 'read',
  options: BoardMemberGuardOptions = {},
): RequestHandler {
  return createAuthorizeMiddleware((req, actor) => {
    const boardId = options.getBoardId?.(req) ?? getStringProp(req.params, 'boardId');
    if (!boardId) {
      throw AppError.forbidden('Forbidden');
    }

    return authorizationService.authorizeBoardMember(actor, {
      boardId,
      action,
      targetMemberId: options.getTargetMemberId?.(req) ?? getStringProp(req.params, 'memberId'),
      targetUserId: options.getTargetUserId?.(req) ?? getStringProp(req.body, 'userId'),
      requestedRole:
        options.getRequestedRole?.(req) ??
        (getStringProp(req.body, 'role') as BoardRole | undefined),
    });
  });
}

export interface ListGuardOptions {
  getBoardId?: (req: Request) => string | undefined;
  getListId?: (req: Request) => string | undefined;
}

export function authorizeList(
  authorizationService: AuthorizationService,
  permission: Permission,
  options: ListGuardOptions = {},
): RequestHandler {
  return createAuthorizeMiddleware((req, actor) => {
    const boardId = options.getBoardId?.(req) ?? getStringProp(req.params, 'boardId');
    const listId = options.getListId?.(req) ?? getStringProp(req.params, 'listId');

    return authorizationService.authorizeList(actor, {
      permission,
      boardId,
      listId,
    });
  });
}

export interface CardGuardOptions {
  getListId?: (req: Request) => string | undefined;
  getCardId?: (req: Request) => string | undefined;
  getTargetListId?: (req: Request) => string | undefined;
  getAssigneeIds?: (req: Request) => readonly string[] | undefined;
}

export function authorizeCard(
  authorizationService: AuthorizationService,
  permission: Permission,
  options: CardGuardOptions = {},
): RequestHandler {
  return createAuthorizeMiddleware((req, actor) => {
    const listId = options.getListId?.(req) ?? getStringProp(req.params, 'listId');
    const cardId = options.getCardId?.(req) ?? getStringProp(req.params, 'cardId');
    const targetListId = options.getTargetListId?.(req) ?? getStringProp(req.body, 'targetListId');
    const assigneeIds =
      options.getAssigneeIds?.(req) ?? getStringArrayProp(req.body, 'assigneeIds');

    return authorizationService.authorizeCard(actor, {
      permission,
      listId,
      cardId,
      targetListId,
      assigneeIds,
    });
  });
}

export interface CommentGuardOptions {
  getCardId?: (req: Request) => string | undefined;
  getCommentId?: (req: Request) => string | undefined;
}

export function authorizeComment(
  authorizationService: AuthorizationService,
  permission: Permission,
  options: CommentGuardOptions = {},
): RequestHandler {
  return createAuthorizeMiddleware((req, actor) => {
    const cardId = options.getCardId?.(req) ?? getStringProp(req.params, 'cardId');
    const commentId = options.getCommentId?.(req) ?? getStringProp(req.params, 'commentId');

    return authorizationService.authorizeComment(actor, {
      permission,
      cardId,
      commentId,
    });
  });
}
