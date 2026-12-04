import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BoardMemberDto,
  BoardSummary,
  OrganizationMemberDto,
  OrganizationSummary,
  PaginatedResult,
  PaginationMeta,
} from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import { AuthProvider } from '../src/features/auth';
import * as authApi from '../src/features/auth/api/authApi';
import * as boardsApi from '../src/features/boards/api/boardsApi';
import * as cardsApi from '../src/features/cards/api/cardsApi';
import * as labelsApi from '../src/features/labels/api/labelsApi';
import * as membersApi from '../src/features/members/api/membersApi';
import * as notificationsApi from '../src/features/notifications/api/notificationsApi';
import * as organizationsApi from '../src/features/organizations/api/organizationsApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockUser } from './helpers/testFixtures';

const OWNER_ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c301',
  name: 'Platform Core',
  slug: 'platform-core',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const VIEWER_ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c302',
  name: 'ReadOnly Org',
  slug: 'readonly-org',
  ownerId: '65f1a2b3c4d5e6f7a8b9c999',
  role: 'viewer',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const ADMIN_BOARD: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9e001',
  organizationId: OWNER_ORG.id,
  name: 'Product Roadmap',
  description: 'Quarterly delivery plan',
  createdById: mockUser.id,
  isArchived: false,
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const SECOND_BOARD: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9e002',
  organizationId: OWNER_ORG.id,
  name: 'Engineering Ops',
  createdById: mockUser.id,
  isArchived: false,
  role: 'member',
  createdAt: '2026-12-04T00:05:00.000Z',
  updatedAt: '2026-12-04T00:05:00.000Z',
};

const ARCHIVED_BOARD: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9e003',
  organizationId: OWNER_ORG.id,
  name: 'Legacy Archive',
  createdById: mockUser.id,
  isArchived: true,
  role: 'admin',
  createdAt: '2026-12-04T00:10:00.000Z',
  updatedAt: '2026-12-04T00:10:00.000Z',
};

const orgBob: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d102',
  organizationId: OWNER_ORG.id,
  userId: '65f1a2b3c4d5e6f7a8b9c0d2',
  role: 'member',
  createdAt: '2026-12-04T00:05:00.000Z',
  updatedAt: '2026-12-04T00:05:00.000Z',
  user: {
    id: '65f1a2b3c4d5e6f7a8b9c0d2',
    username: 'bob_dev',
    email: 'bob@example.com',
    name: 'Bob Developer',
  },
};

const orgCarolViewer: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d103',
  organizationId: OWNER_ORG.id,
  userId: '65f1a2b3c4d5e6f7a8b9c0d3',
  role: 'viewer',
  createdAt: '2026-12-04T00:10:00.000Z',
  updatedAt: '2026-12-04T00:10:00.000Z',
  user: {
    id: '65f1a2b3c4d5e6f7a8b9c0d3',
    username: 'carol_view',
    email: 'carol@example.com',
    name: 'Carol Viewer',
  },
};

const selfBoardMember: BoardMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9f001',
  boardId: ADMIN_BOARD.id,
  organizationId: OWNER_ORG.id,
  userId: mockUser.id,
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
  user: {
    id: mockUser.id,
    username: mockUser.username,
    email: mockUser.email,
    name: mockUser.name,
  },
};

const bobBoardMember: BoardMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9f002',
  boardId: ADMIN_BOARD.id,
  organizationId: OWNER_ORG.id,
  userId: orgBob.userId,
  role: 'member',
  createdAt: '2026-12-04T00:05:00.000Z',
  updatedAt: '2026-12-04T00:05:00.000Z',
  user: orgBob.user,
};

function makePaginated<T>(
  items: T[],
  metaOverride: Partial<PaginationMeta> = {},
): PaginatedResult<T> {
  return {
    items,
    meta: {
      page: 1,
      limit: 20,
      total: items.length,
      totalPages: items.length === 0 ? 0 : 1,
      hasNextPage: false,
      hasPreviousPage: false,
      ...metaOverride,
    },
  };
}

function renderAt(initialPath = '/dashboard') {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Boards dashboard, workspace, settings, members, and permission-aware UI', () => {
  beforeEach(() => {
    tokenStore.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'refreshRequest').mockResolvedValue({
      accessToken: 'access-token-valid',
      expiresIn: '15m',
    });
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });
    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockResolvedValue(
      makePaginated<OrganizationMemberDto>([orgBob, orgCarolViewer]),
    );
  });

  it('renders board dashboard, validates and creates a board, filters archived/search, and gates creation for org viewers', async () => {
    const user = userEvent.setup();

    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makePaginated([OWNER_ORG, VIEWER_ORG], { limit: 50 }),
    );

    const listBoardsSpy = vi
      .spyOn(boardsApi, 'listBoardsRequest')
      .mockImplementation(async (query) => {
        if (query?.organizationId === VIEWER_ORG.id) {
          return makePaginated<BoardSummary>([]);
        }
        const pool = query?.includeArchived ? [ADMIN_BOARD, ARCHIVED_BOARD] : [ADMIN_BOARD];
        const filtered = query?.search
          ? pool.filter((b) => b.name.toLowerCase().includes(query.search!.toLowerCase()))
          : pool;
        return makePaginated(filtered);
      });

    const createSpy = vi.spyOn(boardsApi, 'createBoardRequest').mockResolvedValueOnce({
      ...SECOND_BOARD,
      name: 'Launch Board',
      role: 'admin',
    });

    renderAt('/dashboard');

    const boardsSection = await screen.findByRole('region', { name: 'Boards' });
    expect(await within(boardsSection).findByText('Product Roadmap')).toBeInTheDocument();
    expect(within(boardsSection).queryByText('Legacy Archive')).not.toBeInTheDocument();

    // Toggle "Show archived boards".
    await user.click(within(boardsSection).getByLabelText('Show archived boards'));
    expect(await within(boardsSection).findByText('Legacy Archive')).toBeInTheDocument();

    // Search filters boards.
    await user.type(within(boardsSection).getByLabelText('Search boards'), 'Archive');
    await waitFor(() => {
      expect(within(boardsSection).queryByText('Product Roadmap')).not.toBeInTheDocument();
    });
    expect(within(boardsSection).getByText('Legacy Archive')).toBeInTheDocument();

    // Open New board form, test client-side Zod validation, then create board.
    await user.click(within(boardsSection).getByRole('button', { name: 'New board' }));
    await user.click(within(boardsSection).getByRole('button', { name: 'Create board' }));
    expect(
      await within(boardsSection).findByText('Board name must be at least 1 character(s)'),
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    await user.type(within(boardsSection).getByLabelText('Board name'), 'Launch Board');
    await user.type(
      within(boardsSection).getByLabelText('Description (optional)'),
      'Release tracking',
    );
    await user.click(within(boardsSection).getByRole('button', { name: 'Create board' }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        organizationId: OWNER_ORG.id,
        name: 'Launch Board',
        description: 'Release tracking',
      });
    });
    expect(listBoardsSpy).toHaveBeenCalled();

    // Switch to VIEWER_ORG: "New board" action is hidden.
    await user.selectOptions(screen.getByLabelText('Active organization'), VIEWER_ORG.id);
    await waitFor(() => {
      expect(
        within(boardsSection).queryByRole('button', { name: 'New board' }),
      ).not.toBeInTheDocument();
    });
  });

  it('navigates to /boards/:boardId, switches via sidebar, updates/archives/deletes in board settings', async () => {
    const user = userEvent.setup();

    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makePaginated([OWNER_ORG], { limit: 50 }),
    );
    vi.spyOn(boardsApi, 'listBoardsRequest').mockResolvedValue(
      makePaginated([ADMIN_BOARD, SECOND_BOARD]),
    );
    vi.spyOn(boardsApi, 'getBoardRequest').mockImplementation(async (boardId) =>
      boardId === SECOND_BOARD.id ? SECOND_BOARD : ADMIN_BOARD,
    );
    const updateSpy = vi
      .spyOn(boardsApi, 'updateBoardRequest')
      .mockResolvedValueOnce({ ...ADMIN_BOARD, name: 'Product Roadmap V2' })
      .mockResolvedValueOnce({ ...ADMIN_BOARD, name: 'Product Roadmap V2', isArchived: true });
    const deleteSpy = vi
      .spyOn(boardsApi, 'deleteBoardRequest')
      .mockResolvedValueOnce({ deleted: true, id: ADMIN_BOARD.id });

    renderAt(`/boards/${ADMIN_BOARD.id}`);

    const header = await screen.findByRole('banner', { name: 'Board header' });
    expect(within(header).getByRole('heading', { name: 'Product Roadmap' })).toBeInTheDocument();

    const sidebar = screen.getByRole('complementary', { name: 'Board sidebar' });
    expect(within(sidebar).getByRole('link', { name: /Product Roadmap/ })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // Open Board settings tab (visible for board admin).
    await user.click(within(header).getByRole('button', { name: 'Board settings' }));
    const settingsSection = await screen.findByRole('region', { name: 'Board Settings' });

    const nameInput = within(settingsSection).getByLabelText('Board name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Product Roadmap V2');
    await user.click(within(settingsSection).getByRole('button', { name: 'Save board settings' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(ADMIN_BOARD.id, {
        name: 'Product Roadmap V2',
        description: 'Quarterly delivery plan',
      });
    });
    expect(await within(settingsSection).findByText('Board settings updated.')).toBeInTheDocument();

    // Archive board.
    await user.click(within(settingsSection).getByRole('button', { name: 'Archive board' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenLastCalledWith(ADMIN_BOARD.id, { isArchived: true });
    });

    // Delete board with confirmation navigates back to dashboard.
    await user.click(within(settingsSection).getByRole('button', { name: 'Delete board' }));
    await user.click(within(settingsSection).getByRole('button', { name: 'Confirm delete board' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(ADMIN_BOARD.id);
    });
    expect(
      await screen.findByRole('heading', { name: `Welcome, ${mockUser.name}` }),
    ).toBeInTheDocument();
  });

  it('manages board members with org-viewer role restriction and gates settings/members for non-admins', async () => {
    const user = userEvent.setup();

    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makePaginated([OWNER_ORG], { limit: 50 }),
    );
    vi.spyOn(boardsApi, 'listBoardsRequest').mockResolvedValue(
      makePaginated([ADMIN_BOARD, SECOND_BOARD]),
    );
    vi.spyOn(boardsApi, 'getBoardRequest').mockImplementation(async (boardId) =>
      boardId === SECOND_BOARD.id ? SECOND_BOARD : ADMIN_BOARD,
    );
    vi.spyOn(boardsApi, 'listBoardMembersRequest').mockImplementation(async (boardId) => {
      if (boardId === SECOND_BOARD.id) {
        return makePaginated([
          { ...selfBoardMember, boardId: SECOND_BOARD.id, role: 'member' },
          { ...bobBoardMember, boardId: SECOND_BOARD.id, role: 'admin' },
        ]);
      }
      return makePaginated([selfBoardMember, bobBoardMember]);
    });

    const carolBoardMember: BoardMemberDto = {
      id: '65f1a2b3c4d5e6f7a8b9f003',
      boardId: ADMIN_BOARD.id,
      organizationId: OWNER_ORG.id,
      userId: orgCarolViewer.userId,
      role: 'viewer',
      createdAt: '2026-12-04T00:10:00.000Z',
      updatedAt: '2026-12-04T00:10:00.000Z',
      user: orgCarolViewer.user,
    };

    const addMemberSpy = vi
      .spyOn(boardsApi, 'addBoardMemberRequest')
      .mockResolvedValueOnce(carolBoardMember);
    const updateRoleSpy = vi
      .spyOn(boardsApi, 'updateBoardMemberRoleRequest')
      .mockResolvedValueOnce({ ...bobBoardMember, role: 'admin' });
    const removeMemberSpy = vi.spyOn(boardsApi, 'removeBoardMemberRequest').mockResolvedValueOnce({
      deleted: true,
      id: bobBoardMember.id,
      boardId: ADMIN_BOARD.id,
      organizationId: OWNER_ORG.id,
      userId: bobBoardMember.userId,
    });

    renderAt(`/boards/${ADMIN_BOARD.id}`);

    const header = await screen.findByRole('banner', { name: 'Board header' });
    await user.click(within(header).getByRole('button', { name: 'Board members' }));

    const membersSection = await screen.findByRole('region', { name: 'Board Members' });
    expect(await within(membersSection).findByText('Bob Developer')).toBeInTheDocument();

    // Self row has no management controls.
    expect(
      within(membersSection).queryByLabelText(`Board role for ${mockUser.name}`),
    ).not.toBeInTheDocument();

    // Add Carol (org viewer): role select restricts options to 'viewer' only.
    await user.click(within(membersSection).getByRole('button', { name: 'Add board member' }));
    const roleSelect = await within(membersSection).findByLabelText('Board role');
    const roleOptions = within(roleSelect)
      .getAllByRole('option')
      .map((opt) => (opt as HTMLOptionElement).value);
    expect(roleOptions).toEqual(['viewer']);

    await user.click(within(membersSection).getByRole('button', { name: 'Add to board' }));
    await waitFor(() => {
      expect(addMemberSpy).toHaveBeenCalledWith(ADMIN_BOARD.id, {
        userId: orgCarolViewer.userId,
        role: 'viewer',
      });
    });

    // Update Bob's board role to admin.
    await user.selectOptions(
      within(membersSection).getByLabelText('Board role for Bob Developer'),
      'admin',
    );
    const bobRow = within(membersSection).getByText('Bob Developer').closest('li')!;
    await user.click(within(bobRow).getByRole('button', { name: 'Update role' }));
    await waitFor(() => {
      expect(updateRoleSpy).toHaveBeenCalledWith(ADMIN_BOARD.id, bobBoardMember.id, {
        role: 'admin',
      });
    });

    // Remove Bob with confirmation.
    await user.click(within(bobRow).getByRole('button', { name: 'Remove' }));
    await user.click(within(bobRow).getByRole('button', { name: 'Confirm remove' }));
    await waitFor(() => {
      expect(removeMemberSpy).toHaveBeenCalledWith(ADMIN_BOARD.id, bobBoardMember.id);
    });

    // Switch via sidebar to SECOND_BOARD where actor role is 'member':
    // Board settings tab and board-member management controls are hidden.
    const sidebar = screen.getByRole('complementary', { name: 'Board sidebar' });
    await user.click(within(sidebar).getByRole('link', { name: /Engineering Ops/ }));

    expect(await screen.findByRole('heading', { name: 'Engineering Ops' })).toBeInTheDocument();
    const secondHeader = screen.getByRole('banner', { name: 'Board header' });
    expect(
      within(secondHeader).queryByRole('button', { name: 'Board settings' }),
    ).not.toBeInTheDocument();

    await user.click(within(secondHeader).getByRole('button', { name: 'Board members' }));
    const readOnlyMembersSection = await screen.findByRole('region', { name: 'Board Members' });
    expect(
      within(readOnlyMembersSection).queryByRole('button', { name: 'Add board member' }),
    ).not.toBeInTheDocument();
    expect(
      within(readOnlyMembersSection).queryByRole('button', { name: 'Remove' }),
    ).not.toBeInTheDocument();
  });

  it('renders board unavailable state when board access is denied', async () => {
    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makePaginated([OWNER_ORG], { limit: 50 }),
    );
    vi.spyOn(boardsApi, 'getBoardRequest').mockRejectedValueOnce(
      new ApiClientError({ status: 403, code: 'FORBIDDEN', message: 'Forbidden' }),
    );

    renderAt(`/boards/${ADMIN_BOARD.id}`);

    expect(await screen.findByRole('heading', { name: 'Board unavailable' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });
});
