import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '@trello/types';
import {
  assertAuthorizedContext,
  authorizeBoard,
  authorizeBoardMember,
  authorizeCard,
  authorizeComment,
  authorizeList,
  authorizeOrganization,
  authorizeOrganizationMember,
  AuthorizationService,
  PERMISSIONS,
  requireAuthenticatedUser,
  type AuthorizedContext,
} from '../src/authorization/index.js';
import {
  createErrorHandlerMiddleware,
  createRequestIdMiddleware,
  notFoundMiddleware,
} from '../src/middleware/index.js';
import { createAuthenticateMiddleware, JwtService } from '../src/modules/auth/index.js';
import { AppError } from '../src/utils/errors.js';
import { InMemoryUserRepository } from './helpers/in-memory-auth-repositories.js';
import { createAuthorizationTestFixture } from './helpers/in-memory-authorization-repositories.js';
import { createTestConfig } from './helpers/test-config.js';

function createHttpAuthzHarness() {
  const fx = createAuthorizationTestFixture();
  const config = createTestConfig();
  const jwtService = new JwtService(config.jwt);
  const userRepository = new InMemoryUserRepository();

  // Seed test users directly into UserRepository-compatible map via internal store helper.
  const userById = new Map<string, User>(Object.values(fx.users).map((u) => [u.id, u]));
  const lookupUserRepo = {
    create: userRepository.create.bind(userRepository),
    findById: async (id: string) => userById.get(id) ?? null,
    findByEmail: async (email: string) =>
      Array.from(userById.values()).find((u) => u.email === email) ?? null,
    findByUsername: async (username: string) =>
      Array.from(userById.values()).find((u) => u.username === username) ?? null,
    findByEmailForAuth: userRepository.findByEmailForAuth.bind(userRepository),
  };

  const authServiceStub = {
    verifyAccessToken: async (token: string) => {
      const claims = jwtService.verifyAccessToken(token);
      const user = await lookupUserRepo.findById(claims.sub);
      if (!user) {
        throw AppError.unauthorized('Invalid authentication token');
      }
      if (user.status !== 'active') {
        throw AppError.unauthorized('Account is disabled');
      }
      return user;
    },
  };

  const authenticate = createAuthenticateMiddleware(
    authServiceStub as Parameters<typeof createAuthenticateMiddleware>[0],
  );
  const authorizationService = new AuthorizationService(fx.repositories);

  const app = express();
  app.use(createRequestIdMiddleware());
  app.use(express.json());

  app.get('/api/v1/auth-only', requireAuthenticatedUser(), (_req, res) => {
    res.status(200).json({ success: true });
  });

  app.get(
    '/api/v1/organizations/:organizationId',
    authenticate,
    authorizeOrganization(authorizationService, PERMISSIONS.ORGANIZATION_READ),
    (req, res) => {
      res.status(200).json({
        success: true,
        data: {
          organizationId: req.authorization?.organizationId,
          role: req.authorization?.organizationRole,
        },
      });
    },
  );

  app.patch(
    '/api/v1/organizations/:organizationId',
    authenticate,
    authorizeOrganization(authorizationService, PERMISSIONS.ORGANIZATION_UPDATE),
    (req, res) => {
      res.status(200).json({ success: true, data: { updated: req.authorization?.organizationId } });
    },
  );

  app.delete(
    '/api/v1/organizations/:organizationId',
    authenticate,
    authorizeOrganization(authorizationService, PERMISSIONS.ORGANIZATION_DELETE),
    (req, res) => {
      res.status(200).json({ success: true, data: { deleted: req.authorization?.organizationId } });
    },
  );

  app.post(
    '/api/v1/organizations/:organizationId/members',
    authenticate,
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_ADD),
    (_req, res) => {
      res.status(201).json({ success: true });
    },
  );

  app.patch(
    '/api/v1/organizations/:organizationId/members/:memberId',
    authenticate,
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_UPDATE_ROLE),
    (_req, res) => {
      res.status(200).json({ success: true });
    },
  );

  app.delete(
    '/api/v1/organizations/:organizationId/members/:memberId',
    authenticate,
    authorizeOrganizationMember(authorizationService, PERMISSIONS.MEMBER_REMOVE),
    (_req, res) => {
      res.status(200).json({ success: true });
    },
  );

  app.post(
    '/api/v1/boards',
    authenticate,
    authorizeOrganization(authorizationService, PERMISSIONS.BOARD_CREATE),
    (req, res) => {
      res.status(201).json({ success: true, data: { orgId: req.authorization?.organizationId } });
    },
  );

  app.get(
    '/api/v1/boards/:boardId',
    authenticate,
    authorizeBoard(authorizationService, PERMISSIONS.BOARD_READ),
    (req, res) => {
      res.status(200).json({
        success: true,
        data: {
          boardId: req.authorization?.boardId,
          boardRole: req.authorization?.boardRole,
        },
      });
    },
  );

  app.patch(
    '/api/v1/boards/:boardId',
    authenticate,
    authorizeBoard(authorizationService, PERMISSIONS.BOARD_UPDATE),
    (req, res) => {
      res.status(200).json({ success: true, data: { boardId: req.authorization?.boardId } });
    },
  );

  app.post(
    '/api/v1/boards/:boardId/members',
    authenticate,
    authorizeBoardMember(authorizationService, 'add'),
    (_req, res) => {
      res.status(201).json({ success: true });
    },
  );

  app.post(
    '/api/v1/boards/:boardId/lists',
    authenticate,
    authorizeList(authorizationService, PERMISSIONS.LIST_CREATE),
    (_req, res) => {
      res.status(201).json({ success: true });
    },
  );

  app.patch(
    '/api/v1/lists/:listId',
    authenticate,
    authorizeList(authorizationService, PERMISSIONS.LIST_UPDATE),
    (req, res) => {
      res.status(200).json({ success: true, data: { listId: req.authorization?.list?.id } });
    },
  );

  app.post(
    '/api/v1/lists/:listId/cards',
    authenticate,
    authorizeCard(authorizationService, PERMISSIONS.CARD_CREATE),
    (_req, res) => {
      res.status(201).json({ success: true });
    },
  );

  app.patch(
    '/api/v1/cards/:cardId',
    authenticate,
    authorizeCard(authorizationService, PERMISSIONS.CARD_UPDATE),
    (_req, res) => {
      res.status(200).json({ success: true });
    },
  );

  app.patch(
    '/api/v1/cards/:cardId/move',
    authenticate,
    authorizeCard(authorizationService, PERMISSIONS.CARD_MOVE),
    (_req, res) => {
      res.status(200).json({ success: true });
    },
  );

  app.patch(
    '/api/v1/comments/:commentId',
    authenticate,
    authorizeComment(authorizationService, PERMISSIONS.COMMENT_UPDATE),
    (_req, res) => {
      res.status(200).json({ success: true });
    },
  );

  app.delete(
    '/api/v1/comments/:commentId',
    authenticate,
    authorizeComment(authorizationService, PERMISSIONS.COMMENT_DELETE),
    (_req, res) => {
      res.status(200).json({ success: true });
    },
  );

  app.use(notFoundMiddleware);
  app.use(createErrorHandlerMiddleware());

  const tokenFor = (user: User) => jwtService.signAccessToken(user.id).token;

  return { app, fx, authorizationService, tokenFor };
}

describe('AuthorizationService, service-level enforcement, and HTTP middleware', () => {
  describe('Service-level enforcement and trusted context validation', () => {
    it('prevents direct service bypass, forged contexts, and cross-resource context reuse', async () => {
      const fx = createAuthorizationTestFixture();
      const authorizationService = new AuthorizationService(fx.repositories);

      // Example protected domain service method requiring a trusted AuthorizationContext.
      const updateBoardTitleService = (
        actor: User,
        boardId: string,
        newName: string,
        authContext?: AuthorizedContext,
      ) => {
        const verified = assertAuthorizedContext(authContext, {
          actor,
          permission: PERMISSIONS.BOARD_UPDATE,
          boardId,
        });
        return {
          id: verified.board!.id,
          name: newName,
          organizationId: verified.organizationId,
        };
      };

      // 1. Direct call without context is denied.
      expect(() =>
        updateBoardTitleService(fx.users.alice, fx.boards.boardA1.id, 'Hacked'),
      ).toThrowError(AppError);

      // 2. Direct call with forged plain object claiming trusted: true is denied.
      const forgedContext = {
        trusted: true,
        actor: fx.users.alice,
        permission: PERMISSIONS.BOARD_UPDATE,
        organizationId: fx.orgs.orgA.id,
        organizationRole: 'owner',
        organizationMembership: fx.orgMemberships.aliceOrgA,
        boardId: fx.boards.boardA1.id,
        boardRole: 'admin',
        boardMembership: fx.boardMemberships.aliceBoardA1,
        board: fx.boards.boardA1,
      } as unknown as AuthorizedContext;

      expect(() =>
        updateBoardTitleService(fx.users.alice, fx.boards.boardA1.id, 'Forged', forgedContext),
      ).toThrowError('Forbidden');

      // 3. Genuine context minted by AuthorizationService works for matching board & permission.
      const trustedContext = await authorizationService.authorizeBoard(fx.users.alice, {
        boardId: fx.boards.boardA1.id,
        permission: PERMISSIONS.BOARD_UPDATE,
      });

      expect(
        updateBoardTitleService(fx.users.alice, fx.boards.boardA1.id, 'Renamed', trustedContext),
      ).toEqual({
        id: fx.boards.boardA1.id,
        name: 'Renamed',
        organizationId: fx.orgs.orgA.id,
      });

      // 4. Reusing Alice's boardA1 context to mutate boardA2 or as Bob is denied.
      expect(() =>
        updateBoardTitleService(fx.users.alice, fx.boards.boardA2.id, 'CrossBoard', trustedContext),
      ).toThrowError('Forbidden');

      expect(() =>
        updateBoardTitleService(fx.users.bob, fx.boards.boardA1.id, 'WrongActor', trustedContext),
      ).toThrowError('Forbidden');

      // 5. Reusing BOARD_READ context for BOARD_UPDATE is denied.
      const readContext = await authorizationService.authorizeBoard(fx.users.carol, {
        boardId: fx.boards.boardA1.id,
        permission: PERMISSIONS.BOARD_READ,
      });
      expect(() =>
        updateBoardTitleService(fx.users.carol, fx.boards.boardA1.id, 'Escalated', readContext),
      ).toThrowError('Forbidden');
    });

    it('avoids redundant membership queries when board lookup fails or memberships run in parallel', async () => {
      const fx = createAuthorizationTestFixture();
      const orgMemberSpy = vi.spyOn(
        fx.repositories.organizationMembershipRepository,
        'findByOrganizationAndUser',
      );
      const boardMemberSpy = vi.spyOn(
        fx.repositories.boardMembershipRepository,
        'findByBoardAndUser',
      );

      const authorizationService = new AuthorizationService(fx.repositories);

      // Nonexistent board exits after board lookup without membership queries.
      await expect(
        authorizationService.authorizeBoard(fx.users.alice, {
          boardId: '507f1f77bcf86cd799439999',
          permission: PERMISSIONS.BOARD_READ,
        }),
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN', message: 'Forbidden' });

      expect(orgMemberSpy).not.toHaveBeenCalled();
      expect(boardMemberSpy).not.toHaveBeenCalled();

      // Valid board performs exactly one org-membership lookup and one board-membership lookup.
      await authorizationService.authorizeBoard(fx.users.alice, {
        boardId: fx.boards.boardA1.id,
        permission: PERMISSIONS.BOARD_READ,
      });

      expect(orgMemberSpy).toHaveBeenCalledTimes(1);
      expect(boardMemberSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('Express HTTP authorization middleware integration', () => {
    it('returns 401 when unauthenticated or when user account is disabled', async () => {
      const { app, fx, tokenFor } = createHttpAuthzHarness();

      const noAuth = await request(app).get('/api/v1/auth-only');
      expect(noAuth.status).toBe(401);
      expect(noAuth.body.error.code).toBe('UNAUTHORIZED');

      const unauthBoard = await request(app).get(`/api/v1/boards/${fx.boards.boardA1.id}`);
      expect(unauthBoard.status).toBe(401);
      expect(unauthBoard.body.error.code).toBe('UNAUTHORIZED');

      const disabledRes = await request(app)
        .get(`/api/v1/organizations/${fx.orgs.orgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.disabled)}`);
      expect(disabledRes.status).toBe(401);
      expect(disabledRes.body.error.code).toBe('UNAUTHORIZED');
    });

    it('enforces organization boundaries, role checks, and generic 403 responses', async () => {
      const { app, fx, tokenFor } = createHttpAuthzHarness();

      const memberRead = await request(app)
        .get(`/api/v1/organizations/${fx.orgs.orgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.carol)}`);
      expect(memberRead.status).toBe(200);
      expect(memberRead.body.data).toEqual({
        organizationId: fx.orgs.orgA.id,
        role: 'member',
      });

      // Cross-org access denied with generic 403 and no leaked details.
      const crossOrgRead = await request(app)
        .get(`/api/v1/organizations/${fx.orgs.orgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.dave)}`);
      expect(crossOrgRead.status).toBe(403);
      expect(crossOrgRead.body.error).toEqual({
        code: 'FORBIDDEN',
        message: 'Forbidden',
        requestId: expect.any(String),
      });

      // Nonexistent org ID also returns 403 to prevent ID probing.
      const unknownOrgRead = await request(app)
        .get('/api/v1/organizations/507f1f77bcf86cd799439999')
        .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`);
      expect(unknownOrgRead.status).toBe(403);

      // Admin can update org, cannot delete org; only owner can delete org.
      const adminUpdate = await request(app)
        .patch(`/api/v1/organizations/${fx.orgs.orgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`)
        .send({ name: 'New Org Name' });
      expect(adminUpdate.status).toBe(200);

      const adminDelete = await request(app)
        .delete(`/api/v1/organizations/${fx.orgs.orgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`);
      expect(adminDelete.status).toBe(403);

      const ownerDelete = await request(app)
        .delete(`/api/v1/organizations/${fx.orgs.orgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`);
      expect(ownerDelete.status).toBe(200);
    });

    it('blocks privilege escalation, self-promotion, and frontend-supplied role spoofing', async () => {
      const { app, fx, tokenFor } = createHttpAuthzHarness();

      // Carol (org member) trying to self-promote or add herself as owner is denied even with spoofed headers/body.
      const selfPromote = await request(app)
        .patch(`/api/v1/organizations/${fx.orgs.orgA.id}/members/${fx.orgMemberships.carolOrgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.carol)}`)
        .set('X-Organization-Role', 'owner')
        .send({ role: 'owner', actorRole: 'owner' });
      expect(selfPromote.status).toBe(403);

      // Admin Bob trying to promote Carol to admin or owner is denied.
      const adminEscalate = await request(app)
        .patch(`/api/v1/organizations/${fx.orgs.orgA.id}/members/${fx.orgMemberships.carolOrgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`)
        .send({ role: 'admin' });
      expect(adminEscalate.status).toBe(403);

      // Admin Bob trying to remove Owner Alice is denied.
      const adminRemoveOwner = await request(app)
        .delete(
          `/api/v1/organizations/${fx.orgs.orgA.id}/members/${fx.orgMemberships.aliceOrgA.id}`,
        )
        .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`);
      expect(adminRemoveOwner.status).toBe(403);

      // Owner Alice adding Dave as owner is denied (no silent ownership transfer).
      const assignOwner = await request(app)
        .post(`/api/v1/organizations/${fx.orgs.orgA.id}/members`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`)
        .send({ userId: fx.users.dave.id, role: 'owner' });
      expect(assignOwner.status).toBe(403);

      // Owner Alice promoting Carol to admin succeeds.
      const promoteToAdmin = await request(app)
        .patch(`/api/v1/organizations/${fx.orgs.orgA.id}/members/${fx.orgMemberships.carolOrgA.id}`)
        .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`)
        .send({ role: 'admin' });
      expect(promoteToAdmin.status).toBe(200);
    });

    it('enforces board, list, card, and comment authorization across org and board boundaries', async () => {
      const { app, fx, tokenFor } = createHttpAuthzHarness();

      // Org viewer Frank cannot create boards; org member Carol can.
      expect(
        (
          await request(app)
            .post('/api/v1/boards')
            .set('Authorization', `Bearer ${tokenFor(fx.users.frank)}`)
            .send({ organizationId: fx.orgs.orgA.id, name: 'Nope' })
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .post('/api/v1/boards')
            .set('Authorization', `Bearer ${tokenFor(fx.users.carol)}`)
            .send({ organizationId: fx.orgs.orgA.id, name: 'Carol Board' })
        ).status,
      ).toBe(201);

      // Org member Eve (not a member of boardA1) cannot read boardA1.
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${fx.boards.boardA1.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.eve)}`)
        ).status,
      ).toBe(403);

      // Org B owner Dave cannot read boardA1.
      expect(
        (
          await request(app)
            .get(`/api/v1/boards/${fx.boards.boardA1.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.dave)}`)
        ).status,
      ).toBe(403);

      // Board admin Alice cannot add non-org-member Dave to boardA1.
      expect(
        (
          await request(app)
            .post(`/api/v1/boards/${fx.boards.boardA1.id}/members`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`)
            .send({ userId: fx.users.dave.id, role: 'member' })
        ).status,
      ).toBe(403);

      // Board member Bob can update list & move card within boardA1, but NOT to boardA2.
      expect(
        (
          await request(app)
            .patch(`/api/v1/lists/${fx.lists.listA1.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`)
            .send({ name: 'Updated' })
        ).status,
      ).toBe(200);

      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${fx.cards.cardA1.id}/move`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`)
            .send({ targetListId: fx.lists.listA1Target.id, position: 0 })
        ).status,
      ).toBe(200);

      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${fx.cards.cardA1.id}/move`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`)
            .send({ targetListId: fx.lists.listA2.id, position: 0 })
        ).status,
      ).toBe(403);

      // Assigning card to cross-org user Dave via PATCH /cards/:cardId is denied.
      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${fx.cards.cardA1.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`)
            .send({ assigneeIds: [fx.users.dave.id] })
        ).status,
      ).toBe(403);

      // Assigning card to org member Carol succeeds.
      expect(
        (
          await request(app)
            .patch(`/api/v1/cards/${fx.cards.cardA1.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`)
            .send({ assigneeIds: [fx.users.carol.id] })
        ).status,
      ).toBe(200);

      // Comment author Bob can edit own comment; Alice (board admin) cannot edit Bob's comment, can delete it.
      expect(
        (
          await request(app)
            .patch(`/api/v1/comments/${fx.comments.commentByBob.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.bob)}`)
            .send({ content: 'Edited' })
        ).status,
      ).toBe(200);

      expect(
        (
          await request(app)
            .patch(`/api/v1/comments/${fx.comments.commentByBob.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`)
            .send({ content: 'Admin edit attempt' })
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .delete(`/api/v1/comments/${fx.comments.commentByBob.id}`)
            .set('Authorization', `Bearer ${tokenFor(fx.users.alice)}`)
        ).status,
      ).toBe(200);
    });
  });
});
