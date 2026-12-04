import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AuthProvider, useAuth } from '../src/features/auth';
import * as authApi from '../src/features/auth/api/authApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockAuthSession, mockUser } from './helpers/testFixtures';

function AuthTestHarness() {
  const { user, status, isAuthenticated, login, logout } = useAuth();

  return (
    <div>
      <span data-testid="auth-status">{status}</span>
      <span data-testid="auth-flag">{String(isAuthenticated)}</span>
      <span data-testid="auth-user">{user ? user.email : 'none'}</span>
      <button
        type="button"
        onClick={() => {
          void login({ email: 'alice@example.com', password: 'StrongPassword123!' }).catch(
            () => undefined,
          );
        }}
      >
        Trigger Login
      </button>
      <button type="button" onClick={() => void logout()}>
        Trigger Logout
      </button>
    </div>
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    tokenStore.clear();
    vi.restoreAllMocks();
  });

  it('starts in loading state and transitions to unauthenticated when initial session restoration fails', async () => {
    vi.spyOn(authApi, 'refreshRequest').mockRejectedValueOnce(
      new ApiClientError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Refresh token is required',
      }),
    );

    const queryClient = createQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AuthTestHarness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    });
    expect(screen.getByTestId('auth-flag')).toHaveTextContent('false');
    expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
    expect(tokenStore.getAccessToken()).toBeNull();
  });

  it('restores an active session on mount by refreshing and loading /auth/me', async () => {
    vi.spyOn(authApi, 'refreshRequest').mockImplementationOnce(async () => {
      tokenStore.setAccessToken('restored-access-token');
      return { accessToken: 'restored-access-token', expiresIn: '15m' };
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValueOnce({ user: mockUser });

    const queryClient = createQueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AuthTestHarness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('auth-flag')).toHaveTextContent('true');
    expect(screen.getByTestId('auth-user')).toHaveTextContent(mockUser.email);
    expect(tokenStore.getAccessToken()).toBe('restored-access-token');
  });

  it('handles login success, login failure, and logout with query cache cleanup', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'refreshRequest').mockRejectedValueOnce(
      new ApiClientError({ status: 401, code: 'UNAUTHORIZED', message: 'No session' }),
    );
    const loginSpy = vi
      .spyOn(authApi, 'loginRequest')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid email or password',
        }),
      )
      .mockResolvedValueOnce(mockAuthSession);
    const logoutSpy = vi.spyOn(authApi, 'logoutRequest').mockResolvedValueOnce({ loggedOut: true });

    const queryClient = createQueryClient();
    const clearCacheSpy = vi.spyOn(queryClient, 'clear');

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AuthTestHarness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    });

    // Failed login keeps user unauthenticated
    await user.click(screen.getByRole('button', { name: 'Trigger Login' }));
    await waitFor(() => {
      expect(loginSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    expect(tokenStore.getAccessToken()).toBeNull();

    // Successful login stores token in memory and sets authenticated user
    await user.click(screen.getByRole('button', { name: 'Trigger Login' }));
    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });
    expect(screen.getByTestId('auth-user')).toHaveTextContent(mockUser.email);
    expect(tokenStore.getAccessToken()).toBe(mockAuthSession.accessToken);

    // Logout clears token, user state, and React Query cache
    await user.click(screen.getByRole('button', { name: 'Trigger Logout' }));
    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    });
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(tokenStore.getAccessToken()).toBeNull();
    expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
    expect(clearCacheSpy).toHaveBeenCalled();
  });

  it('still clears local session state and query cache if logout endpoint fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'refreshRequest').mockImplementationOnce(async () => {
      tokenStore.setAccessToken('restored-token');
      return { accessToken: 'restored-token', expiresIn: '15m' };
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValueOnce({ user: mockUser });
    vi.spyOn(authApi, 'logoutRequest').mockRejectedValueOnce(
      new ApiClientError({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on our end. Please try again in a moment.',
      }),
    );

    const queryClient = createQueryClient();
    const clearCacheSpy = vi.spyOn(queryClient, 'clear');

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AuthTestHarness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });

    await user.click(screen.getByRole('button', { name: 'Trigger Logout' }));
    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    });
    expect(tokenStore.getAccessToken()).toBeNull();
    expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
    expect(clearCacheSpy).toHaveBeenCalled();
  });

  it('clears authentication state and query cache when session expires mid-session', async () => {
    const apiClientModule = await import('../src/services/apiClient');
    let registeredCallback: (() => void) | null = null;
    vi.spyOn(apiClientModule, 'setOnSessionExpired').mockImplementation((handler) => {
      registeredCallback = handler;
    });

    vi.spyOn(authApi, 'refreshRequest').mockImplementationOnce(async () => {
      tokenStore.setAccessToken('restored-token');
      return { accessToken: 'restored-token', expiresIn: '15m' };
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValueOnce({ user: mockUser });

    const queryClient = createQueryClient();
    const clearCacheSpy = vi.spyOn(queryClient, 'clear');

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AuthTestHarness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated');
    });

    act(() => {
      registeredCallback?.();
    });

    expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('auth-user')).toHaveTextContent('none');
    expect(tokenStore.getAccessToken()).toBeNull();
    expect(clearCacheSpy).toHaveBeenCalled();
  });
});
