import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BoardSummary,
  Card,
  CardDetailDto,
  List,
  OrganizationMemberDto,
  OrganizationSummary,
  PaginatedResult,
} from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import { AuthProvider } from '../src/features/auth';
import * as activityApi from '../src/features/activity/api/activityApi';
import * as authApi from '../src/features/auth/api/authApi';
import * as boardsApi from '../src/features/boards/api/boardsApi';
import * as cardsApi from '../src/features/cards/api/cardsApi';
import * as commentsApi from '../src/features/comments/api/commentsApi';
import * as labelsApi from '../src/features/labels/api/labelsApi';
import * as listsApi from '../src/features/lists/api/listsApi';
import * as membersApi from '../src/features/members/api/membersApi';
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

const ORG_MEMBERS: OrganizationMemberDto[] = [
  {
    id: '65f1a2b3c4d5e6f7a8b9m001',
    organizationId: MEMBER_ORG.id,
    userId: mockUser.id,
    role: 'owner',
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
    user: {
      id: mockUser.id,
      username: mockUser.username,
      email: mockUser.email,
      name: mockUser.name,
    },
  },
  {
    id: '65f1a2b3c4d5e6f7a8b9m002',
    organizationId: MEMBER_ORG.id,
    userId: '65f1a2b3c4d5e6f7a8b90099',
    role: 'member',
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
    user: {
      id: '65f1a2b3c4d5e6f7a8b90099',
      username: 'bob_dev',
      email: 'bob@example.com',
      name: 'Bob Developer',
    },
  },
];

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

describe('Cards UI, modal editing, assignees, movement, errors, and permission gating', () => {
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
    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockResolvedValue(
      makePaginated(ORG_MEMBERS),
    );
    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(commentsApi, 'listCardCommentsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(activityApi, 'listCardActivityRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
  });

  function setupMutableCardMocks(
    initialCards: Card[] = [],
    options: { failFirstUpdate?: boolean; failFirstMove?: boolean } = {},
  ) {
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValue(BOARD_MEMBER);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValue([LIST_TODO, LIST_DOING]);

    let cardPool: Card[] = [...initialCards];

    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockImplementation(async (_boardId, query) => {
      const filtered = query?.includeArchived ? cardPool : cardPool.filter((c) => !c.isArchived);
      return makePaginated(filtered);
    });

    const createSpy = vi
      .spyOn(cardsApi, 'createCardRequest')
      .mockImplementation(async (listId, input) => {
        const created: Card = {
          id: '65f1a2b3c4d5e6f7a8b9c001',
          listId,
          boardId: BOARD_MEMBER.id,
          organizationId: MEMBER_ORG.id,
          title: input.title,
          position: cardPool.filter((c) => c.listId === listId).length,
          assigneeIds: input.assigneeIds ?? [],
          labelIds: [],
          dueDate: input.dueDate ?? null,
          isArchived: false,
          createdById: mockUser.id,
          createdAt: '2026-12-04T00:00:00.000Z',
          updatedAt: '2026-12-04T00:00:00.000Z',
        };
        cardPool = [...cardPool, created];
        return created;
      });

    vi.spyOn(cardsApi, 'getCardRequest').mockImplementation(async (cardId) => {
      const card = cardPool.find((c) => c.id === cardId)!;
      const detail: CardDetailDto = {
        ...card,
        assignees: ORG_MEMBERS.filter((m) => card.assigneeIds.includes(m.userId)).map(
          (m) => m.user,
        ),
        labels: [],
        commentCount: 0,
      };
      return detail;
    });

    const updateSpy = vi.spyOn(cardsApi, 'updateCardRequest');
    if (options.failFirstUpdate) {
      updateSpy.mockRejectedValueOnce(
        new ApiClientError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: 'Title validation failed',
          details: [{ field: 'title', message: 'Title already flagged by server' }],
        }),
      );
    }
    updateSpy.mockImplementation(async (cardId, input) => {
      const current = cardPool.find((c) => c.id === cardId)!;
      const next: Card = {
        ...current,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.assigneeIds !== undefined ? { assigneeIds: input.assigneeIds } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      };
      if (input.description === null) {
        delete next.description;
      } else if (input.description !== undefined) {
        next.description = input.description;
      }
      cardPool = cardPool.map((c) => (c.id === cardId ? next : c));
      return next;
    });

    const moveSpy = vi.spyOn(cardsApi, 'moveCardRequest');
    if (options.failFirstMove) {
      moveSpy.mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: 'CONFLICT',
          message: 'List cards changed concurrently; please refresh and retry',
        }),
      );
    }
    moveSpy.mockImplementation(async (cardId, input) => {
      const current = cardPool.find((c) => c.id === cardId)!;
      const next: Card = {
        ...current,
        listId: input.targetListId,
        position: input.position,
      };
      cardPool = cardPool.map((c) => (c.id === cardId ? next : c));
      return next;
    });

    const deleteSpy = vi.spyOn(cardsApi, 'deleteCardRequest').mockImplementation(async (cardId) => {
      cardPool = cardPool.filter((c) => c.id !== cardId);
      return {
        deleted: true,
        id: cardId,
        listId: LIST_DOING.id,
        boardId: BOARD_MEMBER.id,
        organizationId: MEMBER_ORG.id,
      };
    });

    return { createSpy, updateSpy, moveSpy, deleteSpy };
  }

  it('supports card creation, client/server validation, modal editing, and assignee selection', async () => {
    const user = userEvent.setup();
    const { createSpy, updateSpy } = setupMutableCardMocks([], { failFirstUpdate: true });

    renderBoard(BOARD_MEMBER.id);

    const todoColumn = await screen.findByRole('article', { name: 'List To Do' });
    expect(within(todoColumn).getByText('No cards in this list.')).toBeInTheDocument();

    // Client-side validation rejects empty title
    await user.click(within(todoColumn).getByRole('button', { name: '+ Add card' }));
    await user.click(within(todoColumn).getByRole('button', { name: 'Add card' }));
    expect(
      await within(todoColumn).findByText('Card title must be at least 1 character(s)'),
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // Create card in To Do
    await user.type(within(todoColumn).getByLabelText('Card title'), 'Build Cards Feature');
    await user.click(within(todoColumn).getByRole('button', { name: 'Add card' }));

    const cardButton = await within(todoColumn).findByRole('button', {
      name: 'Open card Build Cards Feature',
    });
    expect(cardButton).toBeInTheDocument();

    // Open CardDetailModal
    await user.click(cardButton);
    const dialog = await screen.findByRole('dialog');

    // First save hits 400 API validation error
    await user.clear(within(dialog).getByLabelText('Title'));
    await user.type(within(dialog).getByLabelText('Title'), 'Build Cards v2');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByText('Title validation failed')).toBeInTheDocument();
    expect(await within(dialog).findByText('Title already flagged by server')).toBeInTheDocument();

    // Edit description, due date, and select assignee Bob Developer, then save
    await user.type(within(dialog).getByLabelText('Description'), 'Implement full Phase 10');
    await user.type(within(dialog).getByLabelText('Due date'), '2026-12-24');
    await user.click(within(dialog).getByRole('checkbox', { name: /Bob Developer/i }));
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(updateSpy).toHaveBeenCalledTimes(2));
    expect(updateSpy).toHaveBeenLastCalledWith('65f1a2b3c4d5e6f7a8b9c001', {
      title: 'Build Cards v2',
      description: 'Implement full Phase 10',
      dueDate: '2026-12-24T00:00:00.000Z',
      assigneeIds: ['65f1a2b3c4d5e6f7a8b90099'],
    });
  });

  it('supports cross-list move, 409 conflict display, archive/restore, and delete confirmation', async () => {
    const user = userEvent.setup();
    const { moveSpy, deleteSpy } = setupMutableCardMocks(
      [
        {
          id: '65f1a2b3c4d5e6f7a8b9c001',
          listId: LIST_TODO.id,
          boardId: BOARD_MEMBER.id,
          organizationId: MEMBER_ORG.id,
          title: 'Build Cards v2',
          position: 0,
          assigneeIds: ['65f1a2b3c4d5e6f7a8b90099'],
          labelIds: [],
          dueDate: '2026-12-24T00:00:00.000Z',
          isArchived: false,
          createdById: mockUser.id,
          createdAt: '2026-12-04T00:00:00.000Z',
          updatedAt: '2026-12-04T00:00:00.000Z',
        },
      ],
      { failFirstMove: true },
    );

    renderBoard(BOARD_MEMBER.id);

    const todoColumn = await screen.findByRole('article', { name: 'List To Do' });
    const doingColumn = await screen.findByRole('article', { name: 'List In Progress' });

    const cardButton = await within(todoColumn).findByRole('button', {
      name: 'Open card Build Cards v2',
    });
    await user.click(cardButton);
    const dialog = await screen.findByRole('dialog');

    // Move card to In Progress: first attempt hits 409 conflict with Refresh cards button, second succeeds
    await user.selectOptions(within(dialog).getByLabelText('Target list'), LIST_DOING.id);
    await user.click(within(dialog).getByRole('button', { name: 'Move card' }));
    expect(
      await within(dialog).findByText('List cards changed concurrently; please refresh and retry'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Refresh cards' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Move card' }));
    await waitFor(() => expect(moveSpy).toHaveBeenCalledTimes(2));

    expect(
      await within(doingColumn).findByRole('button', { name: 'Open card Build Cards v2' }),
    ).toBeInTheDocument();

    // Archive and restore card
    await user.click(within(dialog).getByRole('button', { name: 'Archive card' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Restore card' })).toBeInTheDocument(),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Restore card' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Archive card' })).toBeInTheDocument(),
    );

    // Delete confirmation
    await user.click(within(dialog).getByRole('button', { name: 'Delete card' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm delete' }));
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledWith('65f1a2b3c4d5e6f7a8b9c001'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('hides card creation and modal mutation controls for board viewers and org viewers', async () => {
    const user = userEvent.setup();

    const viewerCard: Card = {
      id: '65f1a2b3c4d5e6f7a8b9c010',
      listId: LIST_TODO.id,
      boardId: BOARD_VIEWER.id,
      organizationId: MEMBER_ORG.id,
      title: 'ReadOnly Card',
      position: 0,
      assigneeIds: [],
      labelIds: [],
      dueDate: null,
      isArchived: false,
      createdById: '65f1a2b3c4d5e6f7a8b9c999',
      createdAt: '2026-12-04T00:00:00.000Z',
      updatedAt: '2026-12-04T00:00:00.000Z',
    };

    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValueOnce(BOARD_VIEWER);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValueOnce([
      { ...LIST_TODO, boardId: BOARD_VIEWER.id },
    ]);
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockResolvedValueOnce(makePaginated([viewerCard]));
    vi.spyOn(cardsApi, 'getCardRequest').mockResolvedValueOnce({
      ...viewerCard,
      assignees: [],
      labels: [],
      commentCount: 0,
    });

    renderBoard(BOARD_VIEWER.id);

    const col = await screen.findByRole('article', { name: 'List To Do' });
    expect(within(col).queryByRole('button', { name: '+ Add card' })).not.toBeInTheDocument();

    await user.click(within(col).getByRole('button', { name: 'Open card ReadOnly Card' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Move card' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Archive card' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Delete card' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Title')).toBeDisabled();

    // Org viewer on a board where board.role === 'admin' is also read-only
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValueOnce(ORG_VIEWER_BOARD);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValueOnce([
      { ...LIST_TODO, boardId: ORG_VIEWER_BOARD.id, organizationId: VIEWER_ORG.id },
    ]);
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockResolvedValueOnce(makePaginated([]));

    renderBoard(ORG_VIEWER_BOARD.id);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '+ Add card' })).not.toBeInTheDocument(),
    );
  });
});
