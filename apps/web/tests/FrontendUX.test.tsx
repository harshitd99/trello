import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BoardSummary,
  Card,
  CardDetailDto,
  List,
  Notification,
  OrganizationMemberDto,
  OrganizationSummary,
  PaginatedResult,
} from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import { ToastProvider, useToast } from '../src/components';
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
import { SocketProvider } from '../src/features/realtime';
import type { TypedClientSocket } from '../src/services/socket';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockUser } from './helpers/testFixtures';

const ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c501',
  name: 'UX Org',
  slug: 'ux-org',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const BOARD: BoardSummary = {
  id: '65f1a2b3c4d5e6f7a8b9b501',
  organizationId: ORG.id,
  name: 'UX Board',
  createdById: mockUser.id,
  isArchived: false,
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const LIST_TODO: List = {
  id: '65f1a2b3c4d5e6f7a8b9a501',
  boardId: BOARD.id,
  organizationId: ORG.id,
  name: 'To Do',
  position: 0,
  isArchived: false,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const LIST_DONE: List = {
  id: '65f1a2b3c4d5e6f7a8b9a502',
  boardId: BOARD.id,
  organizationId: ORG.id,
  name: 'Done',
  position: 1,
  isArchived: false,
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const CARD_DRAG: Card = {
  id: '65f1a2b3c4d5e6f7a8b9c511',
  listId: LIST_TODO.id,
  boardId: BOARD.id,
  organizationId: ORG.id,
  title: 'Draggable UX Task',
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
  ...CARD_DRAG,
  assignees: [],
  labels: [],
  commentCount: 0,
};

const ORG_MEMBERS: OrganizationMemberDto[] = [
  {
    id: '65f1a2b3c4d5e6f7a8b9d501',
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

function ToastTriggerProbe() {
  const { showToast } = useToast();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          showToast({
            variant: 'success',
            title: 'Saved changes',
            message: 'Your card was updated',
          })
        }
      >
        Trigger toast
      </button>
    </div>
  );
}

describe('Phase 16 Frontend UX: toasts, Escape/outside-click a11y, card drag-and-drop, and optimistic rollback', () => {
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
    vi.spyOn(listsApi, 'listBoardListsRequest').mockResolvedValue([LIST_TODO, LIST_DONE]);
    vi.spyOn(labelsApi, 'listBoardLabelsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(commentsApi, 'listCardCommentsRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(activityApi, 'listCardActivityRequest').mockResolvedValue(makePaginated([]));
    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockResolvedValue(
      makePaginated(ORG_MEMBERS),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('displays, auto-dismisses, and manually dismisses ToastProvider notifications including realtime socket toasts', () => {
    vi.useFakeTimers();

    const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    const fakeSocket = {
      connected: false,
      auth: {},
      connect: vi.fn(),
      disconnect: vi.fn(),
      emit: vi.fn(),
      on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
        const set = listeners.get(event) ?? new Set();
        set.add(fn);
        listeners.set(event, set);
      }),
      off: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
        listeners.get(event)?.delete(fn);
      }),
      io: { on: vi.fn(), off: vi.fn() },
    };

    const queryClient = createQueryClient();
    render(
      <ToastProvider defaultDurationMs={3000}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider skipInitialRestore>
            <SocketProvider
              socketClient={fakeSocket as unknown as TypedClientSocket}
              autoConnect={false}
            >
              <ToastTriggerProbe />
            </SocketProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trigger toast' }));
    expect(screen.getByText('Saved changes')).toBeInTheDocument();
    expect(screen.getByText('Your card was updated')).toBeInTheDocument();

    // Auto-dismiss after timeout
    act(() => {
      vi.advanceTimersByTime(3100);
    });
    expect(screen.queryByText('Saved changes')).not.toBeInTheDocument();

    // Realtime incoming notification triggers toast & manual dismiss removes it
    const incomingNotification: Notification = {
      id: '65f1a2b3c4d5e6f7a8b9e501',
      recipientId: mockUser.id,
      actorId: '65f1a2b3c4d5e6f7a8b9c0d2',
      organizationId: ORG.id,
      boardId: BOARD.id,
      cardId: CARD_DRAG.id,
      type: 'card_assigned',
      title: 'Assigned to card',
      message: 'Alice assigned you to Draggable UX Task',
      isRead: false,
      readAt: null,
      createdAt: '2026-12-04T15:00:00.000Z',
      updatedAt: '2026-12-04T15:00:00.000Z',
    };

    act(() => {
      for (const fn of listeners.get('notification:created') ?? []) {
        fn({ notification: incomingNotification });
      }
    });

    expect(screen.getByText('Assigned to card')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss Assigned to card' }));
    expect(screen.queryByText('Assigned to card')).not.toBeInTheDocument();
  });

  it('closes NotificationBellMenu on Escape/outside-click, CardDetailModal on Escape, and rolls back optimistic notification failures', async () => {
    const user = userEvent.setup();
    const unreadNotification: Notification = {
      id: '65f1a2b3c4d5e6f7a8b9e502',
      recipientId: mockUser.id,
      actorId: '65f1a2b3c4d5e6f7a8b9c0d2',
      organizationId: ORG.id,
      boardId: BOARD.id,
      cardId: CARD_DRAG.id,
      type: 'card_commented',
      title: 'New comment',
      message: 'Ping on task',
      isRead: false,
      readAt: null,
      createdAt: '2026-12-04T15:00:00.000Z',
      updatedAt: '2026-12-04T15:00:00.000Z',
    };

    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 1 });
    vi.spyOn(notificationsApi, 'listNotificationsRequest').mockResolvedValue(
      makePaginated([unreadNotification]),
    );
    vi.spyOn(notificationsApi, 'markNotificationReadRequest').mockRejectedValueOnce(
      new ApiClientError({ status: 500, code: 'INTERNAL_ERROR', message: 'Failed to mark read' }),
    );
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockResolvedValue(makePaginated([CARD_DRAG]));
    vi.spyOn(cardsApi, 'getCardRequest').mockResolvedValue(CARD_DETAIL);

    const queryClient = createQueryClient();
    render(
      <ToastProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter initialEntries={[`/boards/${BOARD.id}`]}>
              <AppRoutes />
            </MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>
      </ToastProvider>,
    );

    // Open Notifications dropdown, press Mark read which rejects -> optimistic count restores to 1
    await user.click(await screen.findByRole('button', { name: 'Notifications (1 unread)' }));
    const notifDialog = await screen.findByRole('dialog', { name: 'Notification center' });
    expect(notifDialog).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark read' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Notifications (1 unread)' })).toBeInTheDocument();
    });

    // Escape closes Notification center
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Notification center' })).not.toBeInTheDocument();

    // Outside click closes Notification center
    await user.click(screen.getByRole('button', { name: 'Notifications (1 unread)' }));
    expect(await screen.findByRole('dialog', { name: 'Notification center' })).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Notification center' })).not.toBeInTheDocument();

    // Escape closes CardDetailModal
    await user.click(await screen.findByRole('button', { name: 'Open card Draggable UX Task' }));
    expect(await screen.findByRole('dialog', { name: 'Draggable UX Task' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Draggable UX Task' })).not.toBeInTheDocument();
  });

  it('supports HTML5 card drag-and-drop across lists and rolls back with error toast on API failure', async () => {
    let cardPool: Card[] = [{ ...CARD_DRAG }];

    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
    vi.spyOn(cardsApi, 'listBoardCardsRequest').mockImplementation(async () =>
      makePaginated(cardPool),
    );
    const moveSpy = vi
      .spyOn(cardsApi, 'moveCardRequest')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: 'CONFLICT',
          message: 'Concurrent move conflict',
        }),
      )
      .mockImplementationOnce(async (cardId, input) => {
        cardPool = cardPool.map((c) =>
          c.id === cardId ? { ...c, listId: input.targetListId, position: input.position } : c,
        );
        return cardPool[0];
      });

    const queryClient = createQueryClient();
    render(
      <ToastProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter initialEntries={[`/boards/${BOARD.id}`]}>
              <AppRoutes />
            </MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>
      </ToastProvider>,
    );

    const cardButton = await screen.findByRole('button', { name: 'Open card Draggable UX Task' });
    const doneList = screen
      .getByRole('region', { name: 'Board lists' })
      .querySelector('article[aria-label="List Done"]');
    expect(doneList).not.toBeNull();

    // First drop fails -> rolls back to To Do and shows error toast + inline alert
    fireEvent.dragStart(cardButton);
    fireEvent.dragOver(doneList as Element);
    fireEvent.drop(doneList as Element);

    expect(await screen.findByText('Card move failed')).toBeInTheDocument();
    expect(moveSpy).toHaveBeenCalledWith(CARD_DRAG.id, {
      targetListId: LIST_DONE.id,
      position: 0,
    });
    const todoList = screen
      .getByRole('region', { name: 'Board lists' })
      .querySelector('article[aria-label="List To Do"]');
    expect(todoList?.textContent).toContain('Draggable UX Task');

    // Second drop succeeds -> card moves to Done list
    fireEvent.dragStart(screen.getByRole('button', { name: 'Open card Draggable UX Task' }));
    fireEvent.dragOver(doneList as Element);
    fireEvent.drop(doneList as Element);

    await waitFor(() => {
      expect(doneList?.textContent).toContain('Draggable UX Task');
    });
  });
});
