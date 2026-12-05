import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardPresenceUser, Notification } from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import * as authApi from '../src/features/auth/api/authApi';
import { AuthProvider } from '../src/features/auth';
import { BoardPresenceBar, SocketProvider, useBoardRealtime } from '../src/features/realtime';
import type { TypedClientSocket } from '../src/services/socket';
import { tokenStore } from '../src/services/tokenStore';
import { mockAuthSession, mockUser } from './helpers/testFixtures';

function createFakeSocket() {
  const socketListeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const managerListeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const emitted: Array<{ event: string; payload: unknown }> = [];

  const fakeSocket = {
    connected: false,
    auth: {},
    connect: vi.fn(() => {
      fakeSocket.connected = true;
      for (const fn of socketListeners.get('connect') ?? []) {
        fn();
      }
    }),
    disconnect: vi.fn(() => {
      fakeSocket.connected = false;
      for (const fn of socketListeners.get('disconnect') ?? []) {
        fn('io client disconnect');
      }
    }),
    emit: vi.fn((event: string, payload: unknown) => {
      emitted.push({ event, payload });
      return fakeSocket;
    }),
    on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      const set = socketListeners.get(event) ?? new Set();
      set.add(fn);
      socketListeners.set(event, set);
      return fakeSocket;
    }),
    off: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      socketListeners.get(event)?.delete(fn);
      return fakeSocket;
    }),
    io: {
      on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
        const set = managerListeners.get(event) ?? new Set();
        set.add(fn);
        managerListeners.set(event, set);
      }),
      off: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
        managerListeners.get(event)?.delete(fn);
      }),
    },
    trigger(event: string, payload: unknown) {
      for (const fn of socketListeners.get(event) ?? []) {
        fn(payload);
      }
    },
    triggerManager(event: string, payload?: unknown) {
      for (const fn of managerListeners.get(event) ?? []) {
        fn(payload);
      }
    },
    getListenerCount(event: string) {
      return socketListeners.get(event)?.size ?? 0;
    },
  };

  return {
    socket: fakeSocket as unknown as TypedClientSocket,
    fake: fakeSocket,
    emitted,
  };
}

function RealtimeBoardProbe({
  boardId,
  organizationId,
}: {
  boardId: string;
  organizationId: string;
}) {
  const [mounted, setMounted] = useState(true);

  if (!mounted) {
    return <div>Left board</div>;
  }

  return (
    <div>
      <BoardRoomView boardId={boardId} organizationId={organizationId} />
      <button type="button" onClick={() => setMounted(false)}>
        Leave room
      </button>
    </div>
  );
}

function BoardRoomView({ boardId, organizationId }: { boardId: string; organizationId: string }) {
  const { connectionStatus, onlineUsers } = useBoardRealtime(boardId, organizationId);
  return <BoardPresenceBar connectionStatus={connectionStatus} users={onlineUsers} />;
}

describe('Frontend SocketProvider, presence bar, query invalidation, and cleanup', () => {
  beforeEach(() => {
    tokenStore.clear();
    vi.restoreAllMocks();
  });

  it('connects with JWT token, joins/leaves rooms, updates presence, invalidates queries on events, and cleans up listeners', async () => {
    const BOARD_ID = '65f1a2b3c4d5e6f7a8b9b401';
    const ORG_ID = '65f1a2b3c4d5e6f7a8b9c401';

    vi.spyOn(authApi, 'refreshRequest').mockImplementation(async () => {
      tokenStore.setAccessToken(mockAuthSession.accessToken);
      return { accessToken: mockAuthSession.accessToken, expiresIn: '15m' };
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });

    const { socket, fake, emitted } = createFakeSocket();
    const queryClient = createQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SocketProvider socketClient={socket} autoConnect>
            <RealtimeBoardProbe boardId={BOARD_ID} organizationId={ORG_ID} />
          </SocketProvider>
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(fake.connect).toHaveBeenCalledTimes(1);
    });
    expect(fake.auth).toEqual({ token: mockAuthSession.accessToken });
    expect(screen.getByText('Live sync on')).toBeInTheDocument();

    expect(emitted).toContainEqual({ event: 'board:join', payload: { boardId: BOARD_ID } });
    expect(emitted).toContainEqual({
      event: 'organization:join',
      payload: { organizationId: ORG_ID },
    });

    // Presence state -> joined -> left
    const alicePresence: BoardPresenceUser = {
      user: {
        id: mockUser.id,
        name: mockUser.name,
        username: mockUser.username,
        email: mockUser.email,
      },
      status: 'online',
      lastSeenAt: '2026-12-04T15:00:00.000Z',
    };
    const bobPresence: BoardPresenceUser = {
      user: {
        id: '65f1a2b3c4d5e6f7a8b9c0d2',
        name: 'Bob Member',
        username: 'bob_m',
        email: 'bob@example.com',
      },
      status: 'online',
      lastSeenAt: '2026-12-04T15:01:00.000Z',
    };

    act(() => {
      fake.trigger('presence:state', { boardId: BOARD_ID, users: [alicePresence] });
      fake.trigger('presence:joined', { boardId: BOARD_ID, user: bobPresence });
    });

    const list = await screen.findByRole('list', { name: 'Active collaborators' });
    expect(within(list).getByLabelText('Bob Member (online)')).toBeInTheDocument();

    act(() => {
      fake.trigger('presence:left', { boardId: BOARD_ID, userId: bobPresence.user.id });
    });
    await waitFor(() => {
      expect(within(list).queryByLabelText('Bob Member (online)')).not.toBeInTheDocument();
    });

    // Incoming events trigger targeted React Query invalidations
    const notification: Notification = {
      id: '65f1a2b3c4d5e6f7a8b9e099',
      recipientId: mockUser.id,
      actorId: bobPresence.user.id,
      organizationId: ORG_ID,
      boardId: BOARD_ID,
      cardId: null,
      type: 'board_member_added',
      title: 'Added to board',
      message: 'Welcome',
      isRead: false,
      readAt: null,
      createdAt: '2026-12-04T15:02:00.000Z',
      updatedAt: '2026-12-04T15:02:00.000Z',
    };

    act(() => {
      fake.trigger('list:created', { boardId: BOARD_ID });
      fake.trigger('card:created', { boardId: BOARD_ID, card: { id: 'card-1' } });
      fake.trigger('notification:created', { notification });
      fake.trigger('activity:created', {
        activity: {
          id: 'act-1',
          organizationId: ORG_ID,
          boardId: BOARD_ID,
          listId: null,
          cardId: 'card-1',
        },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['board-lists', BOARD_ID] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['board-cards', BOARD_ID] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['card-detail', 'card-1'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['notifications'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['activity', 'board', BOARD_ID] });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['activity', 'organization', ORG_ID],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['activity', 'card', 'card-1'] });

    // Reconnection indicator transitions cleanly
    act(() => {
      fake.triggerManager('reconnect_attempt');
    });
    expect(screen.getByText('Connecting...')).toBeInTheDocument();
    act(() => {
      fake.triggerManager('reconnect');
    });
    expect(screen.getByText('Live sync on')).toBeInTheDocument();

    // Leaving room emits board:leave and organization:leave
    act(() => {
      screen.getByRole('button', { name: 'Leave room' }).click();
    });
    expect(emitted).toContainEqual({ event: 'board:leave', payload: { boardId: BOARD_ID } });
    expect(emitted).toContainEqual({
      event: 'organization:leave',
      payload: { organizationId: ORG_ID },
    });

    unmount();
    expect(fake.disconnect).toHaveBeenCalled();
    expect(fake.getListenerCount('list:created')).toBe(0);
    expect(fake.getListenerCount('notification:created')).toBe(0);
  });

  it('refreshes expired JWT token on auth connect_error and reconnects cleanly', async () => {
    const freshToken = 'fresh-jwt-access-token-after-expiry';
    const refreshSpy = vi.spyOn(authApi, 'refreshRequest').mockImplementation(async () => {
      tokenStore.setAccessToken(mockAuthSession.accessToken);
      return { accessToken: mockAuthSession.accessToken, expiresIn: '15m' };
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });

    const { socket, fake } = createFakeSocket();
    const queryClient = createQueryClient();

    // Prevent fake.connect from auto-succeeding on second call before we verify auth update,
    // or let it succeed and verify connect count + updated token.
    const apiClientModule = await import('../src/services/apiClient');
    const refreshSessionSpy = vi
      .spyOn(apiClientModule, 'refreshSessionToken')
      .mockImplementation(async () => {
        tokenStore.setAccessToken(freshToken);
        return { accessToken: freshToken, expiresIn: '15m' };
      });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SocketProvider socketClient={socket} autoConnect>
            <BoardRoomView
              boardId="65f1a2b3c4d5e6f7a8b9b401"
              organizationId="65f1a2b3c4d5e6f7a8b9c401"
            />
          </SocketProvider>
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(fake.connect).toHaveBeenCalledTimes(1);
    });
    expect(refreshSpy).toHaveBeenCalledTimes(1);

    // Simulate expired token rejection during reconnect
    fake.connected = false;
    act(() => {
      const authError = Object.assign(new Error('Invalid authentication token'), {
        data: { statusCode: 401, code: 'UNAUTHORIZED' },
      });
      fake.trigger('connect_error', authError);
    });

    await waitFor(() => {
      expect(refreshSessionSpy).toHaveBeenCalledTimes(1);
      expect(fake.connect).toHaveBeenCalledTimes(2);
    });
    expect(fake.auth).toEqual({ token: freshToken });
  });
});
