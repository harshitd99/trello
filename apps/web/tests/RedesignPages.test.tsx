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
} from '@trello/types';
import { ThemeProvider } from '../src/app/providers/ThemeProvider';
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
import { mockUser } from './helpers/testFixtures';

const ORG_OWNER: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c701',
  name: 'Startup Workspace',
  slug: 'startup-workspace',
  description: 'Build something amazing together',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const ORG_VIEWER: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c702',
  name: 'Audit Workspace',
  slug: 'audit-workspace',
  ownerId: '65f1a2b3c4d5e6f7a8b9c999',
  role: 'viewer',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const BOARD_1: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9b701',
  organizationId: ORG_OWNER.id,
  name: 'Website Redesign',
  description: 'Frontend refresh milestones',
  createdById: mockUser.id,
  isArchived: false,
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
};

const BOARD_2: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9b702',
  organizationId: ORG_VIEWER.id,
  name: 'Compliance Audit',
  createdById: '65f1a2b3c4d5e6f7a8b9c999',
  isArchived: false,
  role: 'viewer',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-05T09:00:00.000Z',
};

const LIST_TODO: List = {
  id: '65f1a2b3c4d5e6f7a8b9a701',
  boardId: BOARD_1.id,
  organizationId: ORG_OWNER.id,
  name: 'To Do',
  position: 0,
  isArchived: false,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const MEMBER_BOB: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d702',
  organizationId: ORG_OWNER.id,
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
};

const MEMBER_ALICE: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d701',
  organizationId: ORG_OWNER.id,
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
};

const CARD_ALICE: Card = {
  id: '65f1a2b3c4d5e6f7a8b9c711',
  listId: LIST_TODO.id,
  boardId: BOARD_1.id,
  organizationId: ORG_OWNER.id,
  title: 'Implement authentication',
  description: 'JWT auth flow',
  position: 0,
  assigneeIds: [mockUser.id],
  labelIds: [],
  dueDate: '2026-12-18T00:00:00.000Z',
  isArchived: false,
  createdById: mockUser.id,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const CARD_BOB: Card = {
  id: '65f1a2b3c4d5e6f7a8b9c712',
  listId: LIST_TODO.id,
  boardId: BOARD_1.id,
  organizationId: ORG_OWNER.id,
  title: 'Design system tokens',
  position: 1,
  assigneeIds: [MEMBER_BOB.userId],
  labelIds: [],
  dueDate: null,
  isArchived: false,
  createdById: mockUser.id,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const CARD_ALICE_DETAIL: CardDetailDto = {
  ...CARD_ALICE,
  assignees: [MEMBER_ALICE.user],
  labels: [],
  commentCount: 2,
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

function renderAppAt(path: string) {
  const queryClient = createQueryClient();
  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[path]}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

describe('Redesigned SaaS navigation, pages, dark theme, search, and board filters', () => {
  beforeEach(() => {
    tokenStore.clear();
    window.localStorage.clear();
    document.documentElement.dataset.theme = 'light';
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'refreshRequest').mockResolvedValue({
      accessToken: 'access-token-valid',
      expiresIn: '15m',
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });
    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makePaginated([ORG_OWNER, ORG_VIEWER]),
    );
    vi.spyOn(boardsApi, 'listBoardsRequest').mockImplementation(async (query) => {
      const pool = query?.organizationId
        ? [BOARD_1, BOARD_2].filter((b) => b.organizationId === query.organizationId)
        : [BOARD_1, BOARD_2];
      const filtered = query?.search
        ? pool.filter((b) => b.name.toLowerCase().includes(query.search!.toLowerCase()))
        : pool;
      return makePaginated(filtered);
    });
    vi.spyOn(boardsApi, 'getBoardRequest').mockResolvedValue(BOARD_1);
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValue([LIST_TODO]);
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockImplementation(async (_id, query) => {
      const pool = [CARD_ALICE, CARD_BOB];
      const filtered = query?.search
        ? pool.filter((c) => c.title.toLowerCase().includes(query.search!.toLowerCase()))
        : pool;
      return makePaginated(filtered);
    });
    vi.spyOn(cardsApi, 'getCardRequest').mockResolvedValue(CARD_ALICE_DETAIL);
    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(commentsApi, 'listCardCommentsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(activityApi, 'listCardActivityRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockResolvedValue(
      makePaginated([MEMBER_ALICE, MEMBER_BOB]),
    );
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 1 });
  });

  it('supports sidebar navigation, desktop collapse, mobile drawer, and dark theme switching on SettingsPage', async () => {
    const user = userEvent.setup();
    renderAppAt('/settings');

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByText(mockUser.email)).toBeInTheDocument();

    // Switch to Appearance and enable Dark theme
    await user.click(screen.getByRole('button', { name: 'Appearance' }));
    const themeGroup = screen.getByRole('group', { name: 'Theme mode selection' });
    await user.click(within(themeGroup).getByRole('button', { name: /^Dark/i }));

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('trello:theme')).toBe('dark');

    // Desktop sidebar collapse toggle
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(window.localStorage.getItem('trello:sidebar-collapsed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();

    // Mobile drawer opens and closes cleanly
    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    expect(await screen.findByRole('dialog', { name: 'Mobile navigation' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Mobile navigation' })).not.toBeInTheDocument();
  });

  it('renders WorkspacePage with tabs and gates Settings tab for viewers', async () => {
    const user = userEvent.setup();
    vi.spyOn(activityApi, 'listOrganizationActivityRequest').mockResolvedValue(makePaginated([]));

    const firstRender = renderAppAt(`/workspaces/${ORG_OWNER.id}`);
    expect(await screen.findByRole('heading', { name: 'Startup Workspace' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Settings/ })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Boards/ }));
    expect(await screen.findByRole('region', { name: 'Boards' })).toBeInTheDocument();
    firstRender.unmount();

    // Viewer workspace hides Settings tab
    renderAppAt(`/workspaces/${ORG_VIEWER.id}`);
    expect(await screen.findByRole('heading', { name: 'Audit Workspace' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Settings/ })).not.toBeInTheDocument();
  });

  it('renders cross-workspace BoardsDirectoryPage and filters by workspace and search', async () => {
    const user = userEvent.setup();
    renderAppAt('/boards');

    expect(await screen.findByText('Website Redesign')).toBeInTheDocument();
    expect(screen.getByText('Compliance Audit')).toBeInTheDocument();

    // Filter to active workspace only
    await user.click(screen.getByRole('button', { name: 'Startup Workspace' }));
    await waitFor(() => {
      expect(screen.queryByText('Compliance Audit')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Website Redesign')).toBeInTheDocument();

    // Search filters boards
    await user.click(screen.getByRole('button', { name: 'All workspaces' }));
    await user.type(screen.getByLabelText('Search boards'), 'Compliance');
    await waitFor(() => {
      expect(screen.queryByText('Website Redesign')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Compliance Audit')).toBeInTheDocument();
  });

  it('supports BoardListsCanvas search & assignee filtering and ?cardId= deep-linking', async () => {
    const user = userEvent.setup();
    renderAppAt(`/boards/${BOARD_1.id}?cardId=${CARD_ALICE.id}`);

    // Deep-linked CardDetailModal opens automatically
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Implement authentication' }),
    ).toBeInTheDocument();
    expect(await within(dialog).findByText('2 comments')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Close card dialog' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Filter by assignee Bob Developer
    await user.selectOptions(screen.getByLabelText('Filter by assignee'), MEMBER_BOB.userId);
    expect(
      screen.queryByRole('button', { name: 'Open card Implement authentication' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open card Design system tokens' }),
    ).toBeInTheDocument();

    // Clear filters then search by card title
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(
      screen.getByRole('button', { name: 'Open card Implement authentication' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('Filter cards'), 'authentication');
    expect(
      screen.queryByRole('button', { name: 'Open card Design system tokens' }),
    ).not.toBeInTheDocument();
  });

  it('renders NotificationsPage, ActivityPage timeline groups, SearchPage, and MembersPage filters', async () => {
    const user = userEvent.setup();
    const todayIso = new Date().toISOString();
    const yesterdayIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const notif: Notification = {
      id: '65f1a2b3c4d5e6f7a8b9e701',
      recipientId: mockUser.id,
      actorId: MEMBER_BOB.userId,
      organizationId: ORG_OWNER.id,
      boardId: BOARD_1.id,
      cardId: CARD_ALICE.id,
      type: 'card_assigned',
      title: 'Card assigned to you',
      message: 'Bob assigned you to Implement authentication',
      isRead: false,
      readAt: null,
      createdAt: todayIso,
      updatedAt: todayIso,
    };

    vi.spyOn(notificationsApi, 'listNotificationsRequest').mockResolvedValue(
      makePaginated([notif]),
    );

    const notifRender = renderAppAt('/notifications');
    expect(await screen.findByText('Card assigned to you')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open card' })).toHaveAttribute(
      'href',
      `/boards/${BOARD_1.id}?cardId=${CARD_ALICE.id}`,
    );
    notifRender.unmount();

    const activities: ActivityDto[] = [
      {
        id: '65f1a2b3c4d5e6f7a8b9f701',
        organizationId: ORG_OWNER.id,
        boardId: BOARD_1.id,
        listId: LIST_TODO.id,
        cardId: CARD_ALICE.id,
        actorId: MEMBER_BOB.userId,
        type: 'card.created',
        entityType: 'card',
        entityId: CARD_ALICE.id,
        summary: 'created "Implement authentication"',
        metadata: {},
        createdAt: todayIso,
        actor: MEMBER_BOB.user,
      },
      {
        id: '65f1a2b3c4d5e6f7a8b9f702',
        organizationId: ORG_OWNER.id,
        boardId: BOARD_1.id,
        listId: null,
        cardId: null,
        actorId: mockUser.id,
        type: 'board.created',
        entityType: 'board',
        entityId: BOARD_1.id,
        summary: 'created "Website Redesign"',
        metadata: {},
        createdAt: yesterdayIso,
        actor: MEMBER_ALICE.user,
      },
    ];
    vi.spyOn(activityApi, 'listOrganizationActivityRequest').mockResolvedValue(
      makePaginated(activities),
    );

    const actRender = renderAppAt('/activity');
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Yesterday' })).toBeInTheDocument();
    actRender.unmount();

    const searchRender = renderAppAt('/search?q=auth');
    expect(await screen.findByText('Implement authentication')).toBeInTheDocument();
    searchRender.unmount();

    renderAppAt('/members');
    const membersRegion = await screen.findByRole('region', { name: 'Organization Members' });
    expect(await within(membersRegion).findByText('Bob Developer')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search members'), 'Bob');
    expect(within(membersRegion).queryByText(mockUser.name)).not.toBeInTheDocument();
    expect(within(membersRegion).getByText('Bob Developer')).toBeInTheDocument();
  });
});
