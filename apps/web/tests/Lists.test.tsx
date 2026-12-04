import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardSummary, List, OrganizationSummary, PaginatedResult } from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import { AuthProvider } from '../src/features/auth';
import * as authApi from '../src/features/auth/api/authApi';
import * as boardsApi from '../src/features/boards/api/boardsApi';
import * as cardsApi from '../src/features/cards/api/cardsApi';
import * as labelsApi from '../src/features/labels/api/labelsApi';
import * as listsApi from '../src/features/lists/api/listsApi';
import * as notificationsApi from '../src/features/notifications/api/notificationsApi';
import * as organizationsApi from '../src/features/organizations/api/organizationsApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockUser } from './helpers/testFixtures';

const MEMBER_ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c401',
  name: 'Engineering Org',
  slug: 'engineering-org',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const VIEWER_ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c402',
  name: 'Audit Org',
  slug: 'audit-org',
  ownerId: '65f1a2b3c4d5e6f7a8b9c999',
  role: 'viewer',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const BOARD_MEMBER: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9e101',
  organizationId: MEMBER_ORG.id,
  name: 'Sprint Board',
  createdById: mockUser.id,
  isArchived: false,
  role: 'member',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const BOARD_VIEWER: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9e102',
  organizationId: MEMBER_ORG.id,
  name: 'ReadOnly Board',
  createdById: '65f1a2b3c4d5e6f7a8b9c999',
  isArchived: false,
  role: 'viewer',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const ORG_VIEWER_BOARD: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9e103',
  organizationId: VIEWER_ORG.id,
  name: 'Org Viewer Board',
  createdById: '65f1a2b3c4d5e6f7a8b9c999',
  isArchived: false,
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const LIST_TODO: List = {
  id: '65f1a2b3c4d5e6f7a8b9a001',
  boardId: BOARD_MEMBER.id,
  organizationId: MEMBER_ORG.id,
  name: 'To Do',
  position: 0,
  isArchived: false,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const LIST_DOING: List = {
  id: '65f1a2b3c4d5e6f7a8b9a002',
  boardId: BOARD_MEMBER.id,
  organizationId: MEMBER_ORG.id,
  name: 'In Progress',
  position: 1,
  isArchived: false,
  createdAt: '2026-12-04T00:05:00.000Z',
  updatedAt: '2026-12-04T00:05:00.000Z',
};

const LIST_ARCHIVED: List = {
  id: '65f1a2b3c4d5e6f7a8b9a003',
  boardId: BOARD_MEMBER.id,
  organizationId: MEMBER_ORG.id,
  name: 'Old Backlog',
  position: 2,
  isArchived: true,
  createdAt: '2026-12-04T00:10:00.000Z',
  updatedAt: '2026-12-04T00:10:00.000Z',
};

function makePaginated<T>(items: T[]): PaginatedResult<T> {
  return {
    items,
    meta: {
      page: 1,
      limit: 50,
      total: items.length,
      totalPages: items.length === 0 ? 0 : 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  };
}

function renderBoard(boardId: string) {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[`/boards/${boardId}`]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('BoardListsCanvas UI, CRUD, ordering, error handling, and permission gating', () => {
  beforeEach(() => {
    tokenStore.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'refreshRequest').mockResolvedValue({
      accessToken: 'access-token-valid',
      expiresIn: '15m',
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });
    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makePaginated([MEMBER_ORG, VIEWER_ORG]),
    );
    vi.spyOn(boardsApi, 'listBoardsRequest').mockResolvedValue(
      makePaginated([BOARD_MEMBER, BOARD_VIEWER]),
    );
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
  });

  it('handles error + retry, empty state, validation, and create/edit/archive/reorder/delete workflows', async () => {
    const user = userEvent.setup();

    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValue(BOARD_MEMBER);

    let activePool: List[] = [];
    const loadFailure = new ApiClientError({
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Temporary list load failure',
    });
    const listSpy = vi
      .spyOn(listsApi, 'listBoardListsRequest')
      .mockRejectedValueOnce(loadFailure)
      .mockRejectedValueOnce(loadFailure)
      .mockImplementation(async (_boardId, query) => {
        if (query?.includeArchived) {
          return [...activePool, LIST_ARCHIVED];
        }
        return activePool;
      });

    const createSpy = vi
      .spyOn(listsApi, 'createListRequest')
      .mockImplementation(async (_boardId, input) => {
        const created: List = {
          ...(activePool.length === 0 ? LIST_TODO : LIST_DOING),
          name: input.name,
          position: activePool.length,
        };
        activePool = [...activePool, created];
        return created;
      });

    const updateSpy = vi
      .spyOn(listsApi, 'updateListRequest')
      .mockImplementation(async (listId, input) => {
        const updated = activePool.find((l) => l.id === listId)!;
        const next: List = {
          ...updated,
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
        };
        activePool = activePool.map((l) => (l.id === listId ? next : l));
        return next;
      });

    const reorderSpy = vi
      .spyOn(listsApi, 'reorderListsRequest')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: 'CONFLICT',
          message: 'Board lists changed concurrently; please refresh and retry',
        }),
      )
      .mockImplementation(async (_boardId, input) => {
        activePool = input.listIds.map((id, idx) => ({
          ...activePool.find((l) => l.id === id)!,
          position: idx,
        }));
        return activePool;
      });

    const deleteSpy = vi.spyOn(listsApi, 'deleteListRequest').mockImplementation(async (listId) => {
      activePool = activePool.filter((l) => l.id !== listId);
      return {
        deleted: true,
        id: listId,
        boardId: BOARD_MEMBER.id,
        organizationId: MEMBER_ORG.id,
      };
    });

    renderBoard(BOARD_MEMBER.id);

    const listsSection = await screen.findByRole('region', { name: 'Lists' });
    expect(
      await within(listsSection).findByText('Temporary list load failure'),
    ).toBeInTheDocument();

    // Retry loads empty state.
    await user.click(within(listsSection).getByRole('button', { name: 'Try again' }));
    expect(await within(listsSection).findByText('No lists yet')).toBeInTheDocument();

    // Client-side validation rejects empty list name.
    await user.click(within(listsSection).getByRole('button', { name: 'Add list' }));
    await user.click(within(listsSection).getByRole('button', { name: 'Create list' }));
    expect(
      await within(listsSection).findByText('List name must be at least 1 character(s)'),
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // Create two lists: "To Do" and "In Progress".
    await user.type(within(listsSection).getByLabelText('List name'), 'To Do');
    await user.click(within(listsSection).getByRole('button', { name: 'Create list' }));
    expect(await within(listsSection).findByRole('heading', { name: 'To Do' })).toBeInTheDocument();

    await user.click(within(listsSection).getByRole('button', { name: 'Add list' }));
    await user.type(within(listsSection).getByLabelText('List name'), 'In Progress');
    await user.click(within(listsSection).getByRole('button', { name: 'Create list' }));
    expect(
      await within(listsSection).findByRole('heading', { name: 'In Progress' }),
    ).toBeInTheDocument();

    // Rename "To Do" -> "Backlog".
    const todoCol = within(listsSection).getByRole('article', { name: 'List To Do' });
    await user.click(within(todoCol).getByRole('button', { name: 'Edit' }));
    const editInput = within(todoCol).getByLabelText('List name for To Do');
    await user.clear(editInput);
    await user.type(editInput, 'Backlog');
    await user.click(within(todoCol).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(LIST_TODO.id, { name: 'Backlog' });
    });
    expect(
      await within(listsSection).findByRole('heading', { name: 'Backlog' }),
    ).toBeInTheDocument();

    // Reorder: first call returns 409 error alert, second succeeds.
    const backlogCol = within(listsSection).getByRole('article', { name: 'List Backlog' });
    await user.click(within(backlogCol).getByRole('button', { name: 'Move Backlog right' }));
    expect(
      await within(listsSection).findByText(
        'Board lists changed concurrently; please refresh and retry',
      ),
    ).toBeInTheDocument();

    await user.click(within(backlogCol).getByRole('button', { name: 'Move Backlog right' }));
    await waitFor(() => {
      expect(reorderSpy).toHaveBeenLastCalledWith(BOARD_MEMBER.id, {
        listIds: [LIST_DOING.id, LIST_TODO.id],
      });
    });

    // Show archived lists reveals Old Backlog.
    await user.click(within(listsSection).getByLabelText('Show archived lists'));
    expect(
      await within(listsSection).findByRole('heading', { name: 'Old Backlog' }),
    ).toBeInTheDocument();

    // Delete In Progress with confirmation.
    const doingCol = within(listsSection).getByRole('article', { name: 'List In Progress' });
    await user.click(within(doingCol).getByRole('button', { name: 'Delete' }));
    await user.click(within(doingCol).getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(LIST_DOING.id);
    });
    expect(listSpy).toHaveBeenCalled();
  });

  it('hides all list mutation controls for board viewers and organization viewers', async () => {
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValueOnce(BOARD_VIEWER);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValue([LIST_TODO, LIST_DOING]);

    const { unmount } = renderBoard(BOARD_VIEWER.id);
    const viewerSection = await screen.findByRole('region', { name: 'Lists' });
    expect(
      await within(viewerSection).findByRole('heading', { name: 'To Do' }),
    ).toBeInTheDocument();

    expect(
      within(viewerSection).queryByRole('button', { name: 'Add list' }),
    ).not.toBeInTheDocument();
    expect(within(viewerSection).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(viewerSection).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(within(viewerSection).queryByRole('button', { name: /Move/ })).not.toBeInTheDocument();
    unmount();

    // Organization viewer on ORG_VIEWER_BOARD (even with boardRole: 'admin') is also read-only.
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValueOnce(ORG_VIEWER_BOARD);
    renderBoard(ORG_VIEWER_BOARD.id);
    const orgViewerSection = await screen.findByRole('region', { name: 'Lists' });
    expect(
      await within(orgViewerSection).findByRole('heading', { name: 'To Do' }),
    ).toBeInTheDocument();

    expect(
      within(orgViewerSection).queryByRole('button', { name: 'Add list' }),
    ).not.toBeInTheDocument();
    expect(
      within(orgViewerSection).queryByRole('button', { name: 'Edit' }),
    ).not.toBeInTheDocument();
  });
});
