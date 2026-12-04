import { describe, expect, it } from 'vitest';
import {
  addBoardMemberBodySchema,
  addOrganizationMemberBodySchema,
  boardIdParamsSchema,
  boardMemberParamsSchema,
  createBoardBodySchema,
  createOrganizationBodySchema,
  listBoardsQuerySchema,
  organizationIdParamsSchema,
  organizationMemberParamsSchema,
  updateBoardBodySchema,
  updateBoardMemberRoleBodySchema,
  updateOrganizationBodySchema,
  updateOrganizationMemberRoleBodySchema,
} from '../src/index.js';

const ORG_ID = '507f1f77bcf86cd799439011';
const BOARD_ID = '507f1f77bcf86cd799439012';
const USER_ID = '507f1f77bcf86cd799439013';

describe('@trello/validation organization and board schemas', () => {
  it('validates organization create, update, params, and membership schemas', () => {
    expect(organizationIdParamsSchema.parse({ organizationId: ORG_ID })).toEqual({
      organizationId: ORG_ID,
    });
    expect(
      organizationMemberParamsSchema.parse({ organizationId: ORG_ID, memberId: USER_ID }),
    ).toEqual({ organizationId: ORG_ID, memberId: USER_ID });

    expect(
      createOrganizationBodySchema.parse({
        name: '  Engineering  ',
        slug: 'Engineering-Core',
      }),
    ).toEqual({
      name: 'Engineering',
      slug: 'engineering-core',
    });

    expect(() => updateOrganizationBodySchema.parse({})).toThrow(
      /At least one field must be provided/,
    );
    expect(updateOrganizationBodySchema.parse({ name: 'Platform' })).toEqual({ name: 'Platform' });

    expect(
      addOrganizationMemberBodySchema.parse({ email: 'Dev@Example.com', role: 'admin' }),
    ).toEqual({ email: 'dev@example.com', role: 'admin' });
    expect(addOrganizationMemberBodySchema.parse({ userId: USER_ID, role: 'viewer' })).toEqual({
      userId: USER_ID,
      role: 'viewer',
    });
    expect(() =>
      addOrganizationMemberBodySchema.parse({ email: 'dev@example.com', role: 'superadmin' }),
    ).toThrow();

    expect(updateOrganizationMemberRoleBodySchema.parse({ role: 'member' })).toEqual({
      role: 'member',
    });
  });

  it('validates board create, update, query, params, and membership schemas', () => {
    expect(boardIdParamsSchema.parse({ boardId: BOARD_ID })).toEqual({ boardId: BOARD_ID });
    expect(boardMemberParamsSchema.parse({ boardId: BOARD_ID, memberId: USER_ID })).toEqual({
      boardId: BOARD_ID,
      memberId: USER_ID,
    });

    expect(
      createBoardBodySchema.parse({
        organizationId: ORG_ID,
        name: '  Product Roadmap  ',
        description: '  Q4 deliverables  ',
      }),
    ).toEqual({
      organizationId: ORG_ID,
      name: 'Product Roadmap',
      description: 'Q4 deliverables',
    });

    expect(() => updateBoardBodySchema.parse({})).toThrow(/At least one field must be provided/);
    expect(updateBoardBodySchema.parse({ isArchived: true })).toEqual({ isArchived: true });

    expect(
      listBoardsQuerySchema.parse({
        organizationId: ORG_ID,
        includeArchived: 'true',
        search: '  Roadmap  ',
        page: '2',
      }),
    ).toEqual({
      organizationId: ORG_ID,
      includeArchived: true,
      search: 'Roadmap',
      page: 2,
      limit: 20,
    });

    expect(
      listBoardsQuerySchema.parse({
        includeArchived: 'false',
      }),
    ).toEqual({
      includeArchived: false,
      page: 1,
      limit: 20,
    });

    expect(() =>
      listBoardsQuerySchema.parse({
        includeArchived: 'not-a-bool',
      }),
    ).toThrow();

    expect(addBoardMemberBodySchema.parse({ userId: USER_ID, role: 'member' })).toEqual({
      userId: USER_ID,
      role: 'member',
    });
    expect(() => addBoardMemberBodySchema.parse({ userId: USER_ID, role: 'owner' })).toThrow();
    expect(updateBoardMemberRoleBodySchema.parse({ role: 'admin' })).toEqual({ role: 'admin' });
  });
});
