import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ActivityDto,
  BoardSummary,
  Card,
  CardDetailDto,
  List,
  Notification,
  OrganizationMemberDto,
  OrganizationSummary,
  PaginatedResult,
  PaginationMeta,
} from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import * as activityApi from '../src/features/activity/api/activityApi';
import { AuthProvider } from '../src/features/auth';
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

const ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c401',
  name: 'Engineering Org',
  slug: 'engineering-org',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const BOARD: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9b401',
  organizationId: ORG.id,
  name: 'Sprint Board',
  description: 'Delivery tracking board',
  createdById: mockUser.id,
  isArchived: false,
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const LIST_TODO: List = {
  id: '65f1a2b3c4d5e6f7a8b9a401',
  boardId: BOARD.id,
  organizationId: ORG.id,
  name: 'To Do',
  position: 0,
  isArchived: false,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const CARD_ONE: Card = {
  id: '65f1a2b3c4d5e6f7a8b9c001',
  listId: LIST_TODO.id,
  boardId: BOARD.id,
  organizationId: ORG.id,
  title: 'Ship Sprint B notifications',
  position: 0,
  assigneeIds: [],
  labelIds: [],
  dueDate: null,
  isArchived: false,
  createdById: mockUser.id,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const CARD_DETAIL: CardDetailDto = {
  ...CARD_ONE,
  assignees: [],
  labels: [],
  commentCount: 0,
};

const ORG_MEMBERS: OrganizationMemberDto[] = [
  {
    id: '65f1a2b3c4d5e6f7a8b9d001',
    organizationId: ORG.id,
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
];

function makePaginated<T>(
  items: T[],
  metaOverride: Partial<PaginationMeta> = {},
): PaginatedResult<T> {
  return {
    items,
    meta: {
      page: 1,
      limit: 30,
      total: items.length,
      totalPages: items.length === 0 ? 0 : 1,
      hasNextPage: false,
      hasPreviousPage: false,
      ...metaOverride,
    },
  };
}

function renderAt(path: string) {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Activity Feeds and Notification Center UI', () => {
  beforeEach(() => {
    tokenStore.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'refreshRequest').mockResolvedValue({
      accessToken: 'access-token-valid',
      expiresIn: '15m',
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });
    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(makePaginated([ORG]));
    vi.spyOn(boardsApi, 'listBoardsRequest').mockResolvedValue(makePaginated([BOARD]));
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValue(BOARD);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValue([LIST_TODO]);
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockResolvedValue(makePaginated([CARD_ONE]));
    vi.spyOn(cardsApi, 'getCardRequest').mockResolvedValue(CARD_DETAIL);
    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(commentsApi, 'listCardCommentsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockResolvedValue(
      makePaginated(ORG_MEMBERS),
    );
  });

  it('supports NotificationBellMenu unread badge, unread-only filtering, mark read, mark all read, delete, empty and error states', async () => {
    const user = userEvent.setup();

    let pool: Notification[] = [
      {
        id: '65f1a2b3c4d5e6f7a8b9e001',
        recipientId: mockUser.id,
        actorId: '65f1a2b3c4d5e6f7a8b9c0d2',
        organizationId: ORG.id,
        boardId: BOARD.id,
        cardId: CARD_ONE.id,
        type: 'card_assigned',
        title: 'Assigned to a card',
        message: 'Bob assigned you to "Ship Sprint B notifications"',
        isRead: false,
        readAt: null,
        createdAt: '2026-12-04T12:00:00.000Z',
        updatedAt: '2026-12-04T12:00:00.000Z',
      },
      {
        id: '65f1a2b3c4d5e6f7a8b9e002',
        recipientId: mockUser.id,
        actorId: '65f1a2b3c4d5e6f7a8b9c0d2',
        organizationId: ORG.id,
        boardId: BOARD.id,
        cardId: CARD_ONE.id,
        type: 'card_commented',
        title: 'New comment on card',
        message: 'Bob commented on "Ship Sprint B notifications"',
        isRead: false,
        readAt: null,
        createdAt: '2026-12-04T12:05:00.000Z',
        updatedAt: '2026-12-04T12:05:00.000Z',
      },
    ];

    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockImplementation(async () => ({
      unreadCount: pool.filter((n) => !n.isRead).length,
    }));

    vi.spyOn(notificationsApi, 'listNotificationsRequest').mockImplementation(async (query) => {
      const filtered = query?.unreadOnly ? pool.filter((n) => !n.isRead) : pool;
      return makePaginated(filtered);
    });

    vi.spyOn(notificationsApi, 'markNotificationReadRequest').mockImplementation(async (id) => {
      pool = pool.map((n) =>
        n.id === id ? { ...n, isRead: true, readAt: '2026-12-04T12:10:00.000Z' } : n,
      );
      const updated = pool.find((n) => n.id === id);
      if (!updated) {
        throw new Error('Missing notification');
      }
      return updated;
    });

    vi.spyOn(notificationsApi, 'markAllNotificationsReadRequest').mockImplementation(async () => {
      let modified = 0;
      pool = pool.map((n) => {
        if (!n.isRead) {
          modified += 1;
          return { ...n, isRead: true, readAt: '2026-12-04T12:15:00.000Z' };
        }
        return n;
      });
      return { modifiedCount: modified };
    });

    vi.spyOn(notificationsApi, 'deleteNotificationRequest').mockImplementation(async (id) => {
      pool = pool.filter((n) => n.id !== id);
      return { deleted: true, id };
    });

    renderAt('/dashboard');

    const bellButton = await screen.findByRole('button', { name: 'Notifications (2 unread)' });
    await user.click(bellButton);

    const dialog = await screen.findByRole('dialog', { name: 'Notification center' });
    expect(within(dialog).getByText('Assigned to a card')).toBeInTheDocument();
    expect(within(dialog).getByText('New comment on card')).toBeInTheDocument();

    // Mark first notification read -> badge decrements from 2 to 1
    const firstItem = within(dialog).getByText('Assigned to a card').closest('li');
    expect(firstItem).not.toBeNull();
    await user.click(within(firstItem as HTMLElement).getByRole('button', { name: 'Mark read' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Notifications (1 unread)' })).toBeInTheDocument();
    });

    // Toggle Unread only -> hides the read item, keeps the unread item
    await user.click(within(dialog).getByLabelText('Unread only'));
    await waitFor(() => {
      expect(within(dialog).queryByText('Assigned to a card')).not.toBeInTheDocument();
      expect(within(dialog).getByText('New comment on card')).toBeInTheDocument();
    });

    // Mark all read while filtered to Unread only -> shows empty unread state and badge disappears
    await user.click(within(dialog).getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => {
      expect(within(dialog).getByText('No unread notifications.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    });

    // Uncheck Unread only, delete both notifications -> "You are all caught up."
    await user.click(within(dialog).getByLabelText('Unread only'));
    await waitFor(() => {
      expect(within(dialog).getByText('Assigned to a card')).toBeInTheDocument();
    });

    const deleteButtons = within(dialog).getAllByRole('button', { name: 'Delete' });
    await user.click(deleteButtons[0]);
    await waitFor(() => {
      expect(within(dialog).queryByText('Assigned to a card')).not.toBeInTheDocument();
    });

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(within(dialog).getByText('You are all caught up.')).toBeInTheDocument();
    });
  });

  it('displays error alert when loading notifications fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
    vi.spyOn(notificationsApi, 'listNotificationsRequest').mockRejectedValueOnce(
      new ApiClientError({
        status: 403,
        code: 'FORBIDDEN',
        message: 'Notifications temporarily unavailable',
      }),
    );

    renderAt('/dashboard');

    await user.click(await screen.findByRole('button', { name: 'Notifications' }));
    expect(await screen.findByText('Notifications temporarily unavailable')).toBeInTheDocument();
  });

  it('loads Board activity tab with Load more pagination, empty/error states, and CardDetailModal card activity', async () => {
    const user = userEvent.setup();

    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });

    const page1Activities: ActivityDto[] = [
      {
        id: '65f1a2b3c4d5e6f7a8b9f001',
        organizationId: ORG.id,
        boardId: BOARD.id,
        listId: LIST_TODO.id,
        cardId: CARD_ONE.id,
        actorId: mockUser.id,
        type: 'card.created',
        entityType: 'card',
        entityId: CARD_ONE.id,
        summary: 'Created card "Ship Sprint B notifications"',
        metadata: {},
        createdAt: '2026-12-04T11:00:00.000Z',
        actor: {
          id: mockUser.id,
          username: mockUser.username,
          email: mockUser.email,
          name: mockUser.name,
        },
      },
    ];

    const page2Activities: ActivityDto[] = [
      {
        id: '65f1a2b3c4d5e6f7a8b9f002',
        organizationId: ORG.id,
        boardId: BOARD.id,
        listId: LIST_TODO.id,
        cardId: null,
        actorId: mockUser.id,
        type: 'list.created',
        entityType: 'list',
        entityId: LIST_TODO.id,
        summary: 'Created list "To Do"',
        metadata: {},
        createdAt: '2026-12-04T10:30:00.000Z',
        actor: {
          id: mockUser.id,
          username: mockUser.username,
          email: mockUser.email,
          name: mockUser.name,
        },
      },
    ];

    const listBoardActivitySpy = vi
      .spyOn(activityApi, 'listBoardActivityRequest')
      .mockResolvedValueOnce(
        makePaginated(page1Activities, {
          page: 1,
          limit: 30,
          total: 2,
          totalPages: 2,
          hasNextPage: true,
        }),
      )
      .mockResolvedValueOnce(
        makePaginated(page2Activities, {
          page: 2,
          limit: 30,
          total: 2,
          totalPages: 2,
          hasNextPage: false,
          hasPreviousPage: true,
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 403,
          code: 'FORBIDDEN',
          message: 'Board activity failed to refresh',
        }),
      )
      .mockResolvedValueOnce(makePaginated([]));

    vi.spyOn(activityApi, 'listCardActivityRequest').mockResolvedValue(
      makePaginated(page1Activities),
    );

    renderAt(`/boards/${BOARD.id}`);

    // Open CardDetailModal and verify Card activity section
    await user.click(await screen.findByText('Ship Sprint B notifications'));
    const cardActivitySection = await screen.findByRole('region', { name: 'Card activity' });
    expect(
      await within(cardActivitySection).findByText(/Created card "Ship Sprint B notifications"/),
    ).toBeInTheDocument();

    // Close modal before switching tabs
    await user.click(screen.getByRole('button', { name: 'Close card dialog' }));

    // Open Board activity tab and test Load more pagination
    await user.click(screen.getByRole('button', { name: 'Board activity' }));
    const boardActivitySection = await screen.findByRole('region', { name: 'Board activity' });
    expect(
      await within(boardActivitySection).findByText(/Created card "Ship Sprint B notifications"/),
    ).toBeInTheDocument();

    await user.click(within(boardActivitySection).getByRole('button', { name: 'Load more' }));
    expect(
      await within(boardActivitySection).findByText(/Created list "To Do"/),
    ).toBeInTheDocument();
    expect(listBoardActivitySpy).toHaveBeenCalledTimes(2);

    // Refresh triggers error state, second Refresh shows empty state
    await user.click(within(boardActivitySection).getByRole('button', { name: 'Refresh' }));
    expect(
      await within(boardActivitySection).findByText('Board activity failed to refresh'),
    ).toBeInTheDocument();

    await user.click(within(boardActivitySection).getByRole('button', { name: 'Refresh' }));
    expect(
      await within(boardActivitySection).findByText('No activity recorded yet.'),
    ).toBeInTheDocument();
  });

  it('toggles Workspace activity feed on DashboardPage', async () => {
    const user = userEvent.setup();

    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
    const orgActivitySpy = vi
      .spyOn(activityApi, 'listOrganizationActivityRequest')
      .mockResolvedValue(
        makePaginated<ActivityDto>([
          {
            id: '65f1a2b3c4d5e6f7a8b9f010',
            organizationId: ORG.id,
            boardId: BOARD.id,
            listId: null,
            cardId: null,
            actorId: mockUser.id,
            type: 'board.created',
            entityType: 'board',
            entityId: BOARD.id,
            summary: 'Created board "Sprint Board"',
            metadata: {},
            createdAt: '2026-12-04T09:00:00.000Z',
            actor: {
              id: mockUser.id,
              username: mockUser.username,
              email: mockUser.email,
              name: mockUser.name,
            },
          },
        ]),
      );

    renderAt('/dashboard');

    const toggleButton = await screen.findByRole('button', { name: 'View workspace activity' });
    await user.click(toggleButton);

    const workspaceActivitySection = await screen.findByRole('region', {
      name: 'Workspace activity',
    });
    expect(
      await within(workspaceActivitySection).findByText(/Created board "Sprint Board"/),
    ).toBeInTheDocument();
    expect(orgActivitySpy).toHaveBeenCalledWith(ORG.id, {
      page: 1,
      limit: 30,
      sortOrder: 'desc',
    });

    await user.click(screen.getByRole('button', { name: 'Hide workspace activity' }));
    expect(screen.queryByRole('region', { name: 'Workspace activity' })).not.toBeInTheDocument();
  });
});
