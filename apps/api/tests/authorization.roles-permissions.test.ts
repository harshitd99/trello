import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  BOARD_ROLE_HIERARCHY,
  BOARD_ROLE_PERMISSIONS,
  BOARD_ROLES,
  canManageBoardRole,
  canManageOrganizationRole,
  getBoardRolePermissions,
  getBoardRoleRank,
  getOrganizationRolePermissions,
  getOrganizationRoleRank,
  hasBoardRolePermission,
  hasOrganizationRolePermission,
  isBoardRoleAtLeast,
  isOrganizationRoleAtLeast,
  isReadOnlyPermission,
  isValidBoardRole,
  isValidOrganizationRole,
  ORGANIZATION_ROLE_HIERARCHY,
  ORGANIZATION_ROLE_PERMISSIONS,
  ORGANIZATION_ROLES,
  PERMISSIONS,
  type BoardRole,
  type OrganizationRole,
  type Permission,
} from '../src/authorization/index.js';

describe('Authorization roles and permission matrices', () => {
  describe('Role validation and hierarchy', () => {
    it('validates organization and board roles strictly', () => {
      for (const role of ORGANIZATION_ROLES) {
        expect(isValidOrganizationRole(role)).toBe(true);
      }
      expect(isValidOrganizationRole('superadmin')).toBe(false);
      expect(isValidOrganizationRole('')).toBe(false);
      expect(isValidOrganizationRole(null)).toBe(false);

      for (const role of BOARD_ROLES) {
        expect(isValidBoardRole(role)).toBe(true);
      }
      expect(isValidBoardRole('owner')).toBe(false);
      expect(isValidBoardRole(undefined)).toBe(false);
    });

    it('enforces organization role precedence: owner > admin > member > viewer', () => {
      expect(ORGANIZATION_ROLE_HIERARCHY.owner).toBeGreaterThan(ORGANIZATION_ROLE_HIERARCHY.admin);
      expect(ORGANIZATION_ROLE_HIERARCHY.admin).toBeGreaterThan(ORGANIZATION_ROLE_HIERARCHY.member);
      expect(ORGANIZATION_ROLE_HIERARCHY.member).toBeGreaterThan(
        ORGANIZATION_ROLE_HIERARCHY.viewer,
      );

      expect(getOrganizationRoleRank('owner')).toBe(4);
      expect(getOrganizationRoleRank('viewer')).toBe(1);

      expect(isOrganizationRoleAtLeast('owner', 'admin')).toBe(true);
      expect(isOrganizationRoleAtLeast('admin', 'admin')).toBe(true);
      expect(isOrganizationRoleAtLeast('member', 'admin')).toBe(false);
      expect(isOrganizationRoleAtLeast('viewer', 'member')).toBe(false);
    });

    it('enforces board role precedence: admin > member > viewer', () => {
      expect(BOARD_ROLE_HIERARCHY.admin).toBeGreaterThan(BOARD_ROLE_HIERARCHY.member);
      expect(BOARD_ROLE_HIERARCHY.member).toBeGreaterThan(BOARD_ROLE_HIERARCHY.viewer);

      expect(getBoardRoleRank('admin')).toBe(3);
      expect(getBoardRoleRank('viewer')).toBe(1);

      expect(isBoardRoleAtLeast('admin', 'member')).toBe(true);
      expect(isBoardRoleAtLeast('member', 'member')).toBe(true);
      expect(isBoardRoleAtLeast('viewer', 'member')).toBe(false);
    });

    it('restricts organization role management to strictly lower non-owner roles', () => {
      expect(canManageOrganizationRole('owner', 'owner')).toBe(false);
      expect(canManageOrganizationRole('owner', 'admin')).toBe(true);
      expect(canManageOrganizationRole('owner', 'member')).toBe(true);
      expect(canManageOrganizationRole('owner', 'viewer')).toBe(true);

      expect(canManageOrganizationRole('admin', 'owner')).toBe(false);
      expect(canManageOrganizationRole('admin', 'admin')).toBe(false);
      expect(canManageOrganizationRole('admin', 'member')).toBe(true);
      expect(canManageOrganizationRole('admin', 'viewer')).toBe(true);

      expect(canManageOrganizationRole('member', 'viewer')).toBe(false);
      expect(canManageOrganizationRole('viewer', 'viewer')).toBe(false);

      expect(canManageBoardRole('admin')).toBe(true);
      expect(canManageBoardRole('member')).toBe(false);
      expect(canManageBoardRole('viewer')).toBe(false);
    });
  });

  describe('Organization role-to-permission matrix', () => {
    it('matches the defined permission matrix for owner, admin, member, and viewer', () => {
      const expected: Record<OrganizationRole, Permission[]> = {
        owner: [
          PERMISSIONS.ORGANIZATION_READ,
          PERMISSIONS.ORGANIZATION_UPDATE,
          PERMISSIONS.ORGANIZATION_DELETE,
          PERMISSIONS.MEMBER_READ,
          PERMISSIONS.MEMBER_ADD,
          PERMISSIONS.MEMBER_UPDATE_ROLE,
          PERMISSIONS.MEMBER_REMOVE,
          PERMISSIONS.BOARD_CREATE,
        ],
        admin: [
          PERMISSIONS.ORGANIZATION_READ,
          PERMISSIONS.ORGANIZATION_UPDATE,
          PERMISSIONS.MEMBER_READ,
          PERMISSIONS.MEMBER_ADD,
          PERMISSIONS.MEMBER_UPDATE_ROLE,
          PERMISSIONS.MEMBER_REMOVE,
          PERMISSIONS.BOARD_CREATE,
        ],
        member: [PERMISSIONS.ORGANIZATION_READ, PERMISSIONS.MEMBER_READ, PERMISSIONS.BOARD_CREATE],
        viewer: [PERMISSIONS.ORGANIZATION_READ, PERMISSIONS.MEMBER_READ],
      };

      for (const role of ORGANIZATION_ROLES) {
        const expectedSet = new Set(expected[role]);
        expect(getOrganizationRolePermissions(role)).toHaveLength(expectedSet.size);

        for (const permission of ALL_PERMISSIONS) {
          expect(hasOrganizationRolePermission(role, permission)).toBe(expectedSet.has(permission));
        }
      }

      // Deny-by-default for invalid role strings or unknown permissions.
      expect(
        hasOrganizationRolePermission('unknown' as OrganizationRole, PERMISSIONS.ORGANIZATION_READ),
      ).toBe(false);
      expect(hasOrganizationRolePermission('owner', 'organization:super' as Permission)).toBe(
        false,
      );
      expect(ORGANIZATION_ROLE_PERMISSIONS.viewer.size).toBe(2);
    });
  });

  describe('Board role-to-permission matrix', () => {
    it('matches the defined permission matrix for admin, member, and viewer', () => {
      const expected: Record<BoardRole, Permission[]> = {
        admin: [
          PERMISSIONS.BOARD_READ,
          PERMISSIONS.BOARD_UPDATE,
          PERMISSIONS.BOARD_DELETE,
          PERMISSIONS.BOARD_MANAGE_MEMBERS,
          PERMISSIONS.LIST_READ,
          PERMISSIONS.LIST_CREATE,
          PERMISSIONS.LIST_UPDATE,
          PERMISSIONS.LIST_DELETE,
          PERMISSIONS.CARD_READ,
          PERMISSIONS.CARD_CREATE,
          PERMISSIONS.CARD_UPDATE,
          PERMISSIONS.CARD_DELETE,
          PERMISSIONS.CARD_MOVE,
          PERMISSIONS.CARD_ASSIGN,
          PERMISSIONS.COMMENT_READ,
          PERMISSIONS.COMMENT_CREATE,
          PERMISSIONS.COMMENT_UPDATE,
          PERMISSIONS.COMMENT_DELETE,
        ],
        member: [
          PERMISSIONS.BOARD_READ,
          PERMISSIONS.LIST_READ,
          PERMISSIONS.LIST_CREATE,
          PERMISSIONS.LIST_UPDATE,
          PERMISSIONS.LIST_DELETE,
          PERMISSIONS.CARD_READ,
          PERMISSIONS.CARD_CREATE,
          PERMISSIONS.CARD_UPDATE,
          PERMISSIONS.CARD_DELETE,
          PERMISSIONS.CARD_MOVE,
          PERMISSIONS.CARD_ASSIGN,
          PERMISSIONS.COMMENT_READ,
          PERMISSIONS.COMMENT_CREATE,
          PERMISSIONS.COMMENT_UPDATE,
          PERMISSIONS.COMMENT_DELETE,
        ],
        viewer: [
          PERMISSIONS.BOARD_READ,
          PERMISSIONS.LIST_READ,
          PERMISSIONS.CARD_READ,
          PERMISSIONS.COMMENT_READ,
        ],
      };

      for (const role of BOARD_ROLES) {
        const expectedSet = new Set(expected[role]);
        expect(getBoardRolePermissions(role)).toHaveLength(expectedSet.size);

        for (const permission of ALL_PERMISSIONS) {
          expect(hasBoardRolePermission(role, permission)).toBe(expectedSet.has(permission));
        }
      }

      expect(hasBoardRolePermission('unknown' as BoardRole, PERMISSIONS.BOARD_READ)).toBe(false);
      expect(BOARD_ROLE_PERMISSIONS.viewer.size).toBe(4);
    });

    it('accurately classifies read-only permissions', () => {
      expect(isReadOnlyPermission(PERMISSIONS.ORGANIZATION_READ)).toBe(true);
      expect(isReadOnlyPermission(PERMISSIONS.MEMBER_READ)).toBe(true);
      expect(isReadOnlyPermission(PERMISSIONS.BOARD_READ)).toBe(true);
      expect(isReadOnlyPermission(PERMISSIONS.LIST_READ)).toBe(true);
      expect(isReadOnlyPermission(PERMISSIONS.CARD_READ)).toBe(true);
      expect(isReadOnlyPermission(PERMISSIONS.COMMENT_READ)).toBe(true);

      expect(isReadOnlyPermission(PERMISSIONS.BOARD_UPDATE)).toBe(false);
      expect(isReadOnlyPermission(PERMISSIONS.CARD_MOVE)).toBe(false);
      expect(isReadOnlyPermission(PERMISSIONS.COMMENT_CREATE)).toBe(false);
    });
  });
});
