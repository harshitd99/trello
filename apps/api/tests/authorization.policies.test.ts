import { describe, expect, it } from 'vitest';
import type { BoardMembership, OrganizationMembership } from '@trello/types';
import {
  evaluateBoardMemberPolicy,
  evaluateBoardPolicy,
  evaluateCardPolicy,
  evaluateCommentPolicy,
  evaluateListPolicy,
  evaluateOrganizationMemberPolicy,
  evaluateOrganizationPolicy,
  PERMISSIONS,
} from '../src/authorization/index.js';
import { createAuthorizationTestFixture } from './helpers/in-memory-authorization-repositories.js';

describe('Authorization resource-level policies', () => {
  describe('Organization policy', () => {
    it('enforces read, update, delete, and board creation permissions with ownership checks', () => {
      const fx = createAuthorizationTestFixture();

      expect(
        evaluateOrganizationPolicy({
          actor: fx.users.frank,
          organization: fx.orgs.orgA,
          organizationMembership: fx.orgMemberships.frankOrgA,
          permission: PERMISSIONS.ORGANIZATION_READ,
        }).allowed,
      ).toBe(true);

      expect(
        evaluateOrganizationPolicy({
          actor: fx.users.bob,
          organization: fx.orgs.orgA,
          organizationMembership: fx.orgMemberships.bobOrgA,
          permission: PERMISSIONS.ORGANIZATION_UPDATE,
        }).allowed,
      ).toBe(true);

      const carolUpdate = evaluateOrganizationPolicy({
        actor: fx.users.carol,
        organization: fx.orgs.orgA,
        organizationMembership: fx.orgMemberships.carolOrgA,
        permission: PERMISSIONS.ORGANIZATION_UPDATE,
      });
      expect(carolUpdate).toMatchObject({
        allowed: false,
        code: 'INSUFFICIENT_ROLE',
        httpStatus: 403,
      });

      const adminDelete = evaluateOrganizationPolicy({
        actor: fx.users.bob,
        organization: fx.orgs.orgA,
        organizationMembership: fx.orgMemberships.bobOrgA,
        permission: PERMISSIONS.ORGANIZATION_DELETE,
      });
      expect(adminDelete).toMatchObject({
        allowed: false,
        code: 'INSUFFICIENT_ROLE',
        httpStatus: 403,
      });

      const ownerDelete = evaluateOrganizationPolicy({
        actor: fx.users.alice,
        organization: fx.orgs.orgA,
        organizationMembership: fx.orgMemberships.aliceOrgA,
        permission: PERMISSIONS.ORGANIZATION_DELETE,
      });
      expect(ownerDelete.allowed).toBe(true);

      // Even if a tampered membership claims 'owner', mismatched organization.ownerId must deny deletion.
      const mismatchedOwnerDelete = evaluateOrganizationPolicy({
        actor: fx.users.bob,
        organization: fx.orgs.orgA,
        organizationMembership: {
          ...fx.orgMemberships.bobOrgA,
          role: 'owner',
        },
        permission: PERMISSIONS.ORGANIZATION_DELETE,
      });
      expect(mismatchedOwnerDelete).toMatchObject({
        allowed: false,
        code: 'OWNERSHIP_REQUIRED',
        httpStatus: 403,
      });

      // Board creation allowed for member, denied for viewer.
      expect(
        evaluateOrganizationPolicy({
          actor: fx.users.carol,
          organization: fx.orgs.orgA,
          organizationMembership: fx.orgMemberships.carolOrgA,
          permission: PERMISSIONS.BOARD_CREATE,
        }).allowed,
      ).toBe(true);

      expect(
        evaluateOrganizationPolicy({
          actor: fx.users.frank,
          organization: fx.orgs.orgA,
          organizationMembership: fx.orgMemberships.frankOrgA,
          permission: PERMISSIONS.BOARD_CREATE,
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });
    });

    it('denies unauthenticated, disabled, and cross-organization access', () => {
      const fx = createAuthorizationTestFixture();

      expect(
        evaluateOrganizationPolicy({
          actor: null,
          organization: fx.orgs.orgA,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          permission: PERMISSIONS.ORGANIZATION_READ,
        }),
      ).toMatchObject({ allowed: false, code: 'UNAUTHENTICATED', httpStatus: 401 });

      expect(
        evaluateOrganizationPolicy({
          actor: fx.users.disabled,
          organization: fx.orgs.orgA,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          permission: PERMISSIONS.ORGANIZATION_READ,
        }),
      ).toMatchObject({ allowed: false, code: 'INACTIVE_USER', httpStatus: 401 });

      // Org B owner using their orgB membership against orgA must fail.
      expect(
        evaluateOrganizationPolicy({
          actor: fx.users.dave,
          organization: fx.orgs.orgA,
          organizationMembership: fx.orgMemberships.daveOrgB,
          permission: PERMISSIONS.ORGANIZATION_READ,
        }),
      ).toMatchObject({ allowed: false, code: 'RESOURCE_MISMATCH', httpStatus: 403 });

      expect(
        evaluateOrganizationPolicy({
          actor: fx.users.dave,
          organization: fx.orgs.orgA,
          organizationMembership: null,
          permission: PERMISSIONS.ORGANIZATION_READ,
        }),
      ).toMatchObject({ allowed: false, code: 'NOT_ORGANIZATION_MEMBER', httpStatus: 403 });
    });
  });

  describe('Organization member policy (privilege escalation and self-modification protection)', () => {
    it('allows owner to manage admin/member/viewer and admin to manage member/viewer only', () => {
      const fx = createAuthorizationTestFixture();

      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.alice,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.aliceOrgA,
          permission: PERMISSIONS.MEMBER_ADD,
          targetUserId: fx.users.dave.id,
          requestedRole: 'admin',
        }).allowed,
      ).toBe(true);

      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.alice,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.aliceOrgA,
          permission: PERMISSIONS.MEMBER_UPDATE_ROLE,
          targetMembership: fx.orgMemberships.carolOrgA,
          requestedRole: 'admin',
        }).allowed,
      ).toBe(true);

      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.bob,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.bobOrgA,
          permission: PERMISSIONS.MEMBER_ADD,
          targetUserId: fx.users.dave.id,
          requestedRole: 'member',
        }).allowed,
      ).toBe(true);

      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.bob,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.bobOrgA,
          permission: PERMISSIONS.MEMBER_REMOVE,
          targetMembership: fx.orgMemberships.frankOrgA,
        }).allowed,
      ).toBe(true);
    });

    it('blocks privilege escalation, ownership transfer, and self-promotion', () => {
      const fx = createAuthorizationTestFixture();

      // Nobody (even owner) can assign owner role via member management.
      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.alice,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.aliceOrgA,
          permission: PERMISSIONS.MEMBER_ADD,
          targetUserId: fx.users.dave.id,
          requestedRole: 'owner',
        }),
      ).toMatchObject({ allowed: false, code: 'PRIVILEGE_ESCALATION', httpStatus: 403 });

      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.alice,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.aliceOrgA,
          permission: PERMISSIONS.MEMBER_UPDATE_ROLE,
          targetMembership: fx.orgMemberships.bobOrgA,
          requestedRole: 'owner',
        }),
      ).toMatchObject({ allowed: false, code: 'PRIVILEGE_ESCALATION', httpStatus: 403 });

      // Admin cannot promote a member to admin or owner, nor add an admin.
      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.bob,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.bobOrgA,
          permission: PERMISSIONS.MEMBER_UPDATE_ROLE,
          targetMembership: fx.orgMemberships.carolOrgA,
          requestedRole: 'admin',
        }),
      ).toMatchObject({ allowed: false, code: 'PRIVILEGE_ESCALATION', httpStatus: 403 });

      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.bob,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.bobOrgA,
          permission: PERMISSIONS.MEMBER_ADD,
          targetUserId: fx.users.dave.id,
          requestedRole: 'admin',
        }),
      ).toMatchObject({ allowed: false, code: 'PRIVILEGE_ESCALATION', httpStatus: 403 });

      // Admin cannot modify or remove owner or another admin.
      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.bob,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.bobOrgA,
          permission: PERMISSIONS.MEMBER_REMOVE,
          targetMembership: fx.orgMemberships.aliceOrgA,
        }),
      ).toMatchObject({ allowed: false, code: 'PRIVILEGE_ESCALATION', httpStatus: 403 });

      // Self-promotion / self-modification denied for admin, member, and owner.
      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.bob,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.bobOrgA,
          permission: PERMISSIONS.MEMBER_UPDATE_ROLE,
          targetMembership: fx.orgMemberships.bobOrgA,
          requestedRole: 'owner',
        }),
      ).toMatchObject({ allowed: false, code: 'SELF_MODIFICATION_DENIED', httpStatus: 403 });

      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.carol,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.carolOrgA,
          permission: PERMISSIONS.MEMBER_UPDATE_ROLE,
          targetMembership: fx.orgMemberships.carolOrgA,
          requestedRole: 'admin',
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });

      // Cross-org target membership rejected.
      expect(
        evaluateOrganizationMemberPolicy({
          actor: fx.users.alice,
          organization: fx.orgs.orgA,
          actorMembership: fx.orgMemberships.aliceOrgA,
          permission: PERMISSIONS.MEMBER_REMOVE,
          targetMembership: fx.orgMemberships.daveOrgB,
        }),
      ).toMatchObject({ allowed: false, code: 'RESOURCE_MISMATCH', httpStatus: 403 });
    });
  });

  describe('Board and board member policies', () => {
    it('requires BOTH active organization membership and board membership', () => {
      const fx = createAuthorizationTestFixture();

      // Valid org + board member succeeds.
      expect(
        evaluateBoardPolicy({
          actor: fx.users.carol,
          board: fx.boards.boardA1,
          organizationMembership: fx.orgMemberships.carolOrgA,
          boardMembership: fx.boardMemberships.carolBoardA1,
          permission: PERMISSIONS.BOARD_READ,
        }).allowed,
      ).toBe(true);

      // Org member Eve (not a member of boardA1) is denied boardA1 access.
      expect(
        evaluateBoardPolicy({
          actor: fx.users.eve,
          board: fx.boards.boardA1,
          organizationMembership: fx.orgMemberships.eveOrgA,
          boardMembership: null,
          permission: PERMISSIONS.BOARD_READ,
        }),
      ).toMatchObject({ allowed: false, code: 'NOT_BOARD_MEMBER', httpStatus: 403 });

      // Stale board membership without active org membership is denied.
      const staleBoardMembership: BoardMembership = {
        ...fx.boardMemberships.bobBoardA1,
        userId: fx.users.dave.id,
      };
      expect(
        evaluateBoardPolicy({
          actor: fx.users.dave,
          board: fx.boards.boardA1,
          organizationMembership: null,
          boardMembership: staleBoardMembership,
          permission: PERMISSIONS.BOARD_READ,
        }),
      ).toMatchObject({ allowed: false, code: 'NOT_ORGANIZATION_MEMBER', httpStatus: 403 });

      // Organization viewer cannot mutate board even if board membership were misconfigured as admin.
      const misconfiguredViewerBoardAdmin: BoardMembership = {
        ...fx.boardMemberships.frankBoardA1,
        role: 'admin',
      };
      expect(
        evaluateBoardPolicy({
          actor: fx.users.frank,
          board: fx.boards.boardA1,
          organizationMembership: fx.orgMemberships.frankOrgA,
          boardMembership: misconfiguredViewerBoardAdmin,
          permission: PERMISSIONS.BOARD_UPDATE,
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });

      // Board viewer cannot update or delete board.
      expect(
        evaluateBoardPolicy({
          actor: fx.users.carol,
          board: fx.boards.boardA1,
          organizationMembership: fx.orgMemberships.carolOrgA,
          boardMembership: fx.boardMemberships.carolBoardA1,
          permission: PERMISSIONS.BOARD_UPDATE,
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });

      // Board member cannot delete board; board admin can.
      expect(
        evaluateBoardPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          permission: PERMISSIONS.BOARD_DELETE,
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });

      expect(
        evaluateBoardPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          boardMembership: fx.boardMemberships.aliceBoardA1,
          permission: PERMISSIONS.BOARD_DELETE,
        }).allowed,
      ).toBe(true);
    });

    it('enforces organization membership requirement when managing board members', () => {
      const fx = createAuthorizationTestFixture();

      // Board admin can add active org member Eve to boardA1.
      expect(
        evaluateBoardMemberPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          actorOrganizationMembership: fx.orgMemberships.aliceOrgA,
          actorBoardMembership: fx.boardMemberships.aliceBoardA1,
          action: 'add',
          targetUserId: fx.users.eve.id,
          targetOrganizationMembership: fx.orgMemberships.eveOrgA,
          requestedRole: 'member',
        }).allowed,
      ).toBe(true);

      // Cannot add non-organization member Dave (from orgB) to boardA1.
      expect(
        evaluateBoardMemberPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          actorOrganizationMembership: fx.orgMemberships.aliceOrgA,
          actorBoardMembership: fx.boardMemberships.aliceBoardA1,
          action: 'add',
          targetUserId: fx.users.dave.id,
          targetOrganizationMembership: fx.orgMemberships.daveOrgB,
          requestedRole: 'member',
        }),
      ).toMatchObject({
        allowed: false,
        code: 'TARGET_NOT_ORGANIZATION_MEMBER',
        httpStatus: 403,
      });

      // Cannot add org viewer Frank with mutating board role.
      expect(
        evaluateBoardMemberPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          actorOrganizationMembership: fx.orgMemberships.aliceOrgA,
          actorBoardMembership: fx.boardMemberships.aliceBoardA1,
          action: 'add',
          targetUserId: fx.users.frank.id,
          targetOrganizationMembership: fx.orgMemberships.frankOrgA,
          requestedRole: 'member',
        }),
      ).toMatchObject({ allowed: false, code: 'PRIVILEGE_ESCALATION', httpStatus: 403 });

      // Board admin cannot modify their own board role.
      expect(
        evaluateBoardMemberPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          actorOrganizationMembership: fx.orgMemberships.aliceOrgA,
          actorBoardMembership: fx.boardMemberships.aliceBoardA1,
          action: 'update_role',
          targetBoardMembership: fx.boardMemberships.aliceBoardA1,
          requestedRole: 'member',
        }),
      ).toMatchObject({ allowed: false, code: 'SELF_MODIFICATION_DENIED', httpStatus: 403 });
    });
  });

  describe('List, Card, and Comment policies', () => {
    it('enforces list hierarchy integrity and board role permissions', () => {
      const fx = createAuthorizationTestFixture();

      expect(
        evaluateListPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          list: fx.lists.listA1,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          permission: PERMISSIONS.LIST_UPDATE,
        }).allowed,
      ).toBe(true);

      // Viewer cannot create/update/delete lists.
      expect(
        evaluateListPolicy({
          actor: fx.users.carol,
          board: fx.boards.boardA1,
          organizationMembership: fx.orgMemberships.carolOrgA,
          boardMembership: fx.boardMemberships.carolBoardA1,
          permission: PERMISSIONS.LIST_CREATE,
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });

      // Cross-board list ID mismatch is denied.
      expect(
        evaluateListPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          list: fx.lists.listA2,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          boardMembership: fx.boardMemberships.aliceBoardA1,
          permission: PERMISSIONS.LIST_UPDATE,
        }),
      ).toMatchObject({ allowed: false, code: 'RESOURCE_MISMATCH', httpStatus: 403 });
    });

    it('prevents cross-board card moves and cross-organization card assignments', () => {
      const fx = createAuthorizationTestFixture();

      // Same-board move succeeds for board member.
      expect(
        evaluateCardPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          targetList: fx.lists.listA1Target,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          permission: PERMISSIONS.CARD_MOVE,
        }).allowed,
      ).toBe(true);

      // Moving card to list in another board in the same org is denied.
      expect(
        evaluateCardPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          targetList: fx.lists.listA2,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          boardMembership: fx.boardMemberships.aliceBoardA1,
          permission: PERMISSIONS.CARD_MOVE,
        }),
      ).toMatchObject({ allowed: false, code: 'RESOURCE_MISMATCH', httpStatus: 403 });

      // Moving card to list in another org is denied.
      expect(
        evaluateCardPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          targetList: fx.lists.listB1,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          boardMembership: fx.boardMemberships.aliceBoardA1,
          permission: PERMISSIONS.CARD_MOVE,
        }),
      ).toMatchObject({ allowed: false, code: 'RESOURCE_MISMATCH', httpStatus: 403 });

      // Assigning card to user outside organization is denied.
      const assigneeOrgMemberships: OrganizationMembership[] = [fx.orgMemberships.daveOrgB];
      expect(
        evaluateCardPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          assigneeIds: [fx.users.dave.id],
          assigneeOrganizationMemberships: assigneeOrgMemberships,
          permission: PERMISSIONS.CARD_ASSIGN,
        }),
      ).toMatchObject({
        allowed: false,
        code: 'TARGET_NOT_ORGANIZATION_MEMBER',
        httpStatus: 403,
      });

      // Viewer cannot create/assign/move/delete cards.
      expect(
        evaluateCardPolicy({
          actor: fx.users.carol,
          board: fx.boards.boardA1,
          list: fx.lists.listA1,
          organizationMembership: fx.orgMemberships.carolOrgA,
          boardMembership: fx.boardMemberships.carolBoardA1,
          permission: PERMISSIONS.CARD_CREATE,
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });
    });

    it('enforces comment author ownership for updates and author-or-board-admin for deletions', () => {
      const fx = createAuthorizationTestFixture();

      // Author Bob can edit and delete his own comment.
      expect(
        evaluateCommentPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          comment: fx.comments.commentByBob,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          permission: PERMISSIONS.COMMENT_UPDATE,
        }).allowed,
      ).toBe(true);

      expect(
        evaluateCommentPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          comment: fx.comments.commentByBob,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          permission: PERMISSIONS.COMMENT_DELETE,
        }).allowed,
      ).toBe(true);

      // Member Bob cannot edit or delete Alice's comment.
      expect(
        evaluateCommentPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          comment: fx.comments.commentByAlice,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          permission: PERMISSIONS.COMMENT_UPDATE,
        }),
      ).toMatchObject({ allowed: false, code: 'OWNERSHIP_REQUIRED', httpStatus: 403 });

      expect(
        evaluateCommentPolicy({
          actor: fx.users.bob,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          comment: fx.comments.commentByAlice,
          organizationMembership: fx.orgMemberships.bobOrgA,
          boardMembership: fx.boardMemberships.bobBoardA1,
          permission: PERMISSIONS.COMMENT_DELETE,
        }),
      ).toMatchObject({ allowed: false, code: 'OWNERSHIP_REQUIRED', httpStatus: 403 });

      // Board admin Alice cannot edit Bob's comment text, but CAN delete Bob's comment for moderation.
      expect(
        evaluateCommentPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          comment: fx.comments.commentByBob,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          boardMembership: fx.boardMemberships.aliceBoardA1,
          permission: PERMISSIONS.COMMENT_UPDATE,
        }),
      ).toMatchObject({ allowed: false, code: 'OWNERSHIP_REQUIRED', httpStatus: 403 });

      expect(
        evaluateCommentPolicy({
          actor: fx.users.alice,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          comment: fx.comments.commentByBob,
          organizationMembership: fx.orgMemberships.aliceOrgA,
          boardMembership: fx.boardMemberships.aliceBoardA1,
          permission: PERMISSIONS.COMMENT_DELETE,
        }).allowed,
      ).toBe(true);

      // Viewer cannot create comments.
      expect(
        evaluateCommentPolicy({
          actor: fx.users.carol,
          board: fx.boards.boardA1,
          card: fx.cards.cardA1,
          organizationMembership: fx.orgMemberships.carolOrgA,
          boardMembership: fx.boardMemberships.carolBoardA1,
          permission: PERMISSIONS.COMMENT_CREATE,
        }),
      ).toMatchObject({ allowed: false, code: 'INSUFFICIENT_ROLE', httpStatus: 403 });
    });
  });
});
