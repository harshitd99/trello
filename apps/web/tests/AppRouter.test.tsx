import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import { AuthProvider, getSafeRedirectPath } from '../src/features/auth';
import * as authApi from '../src/features/auth/api/authApi';
import * as notificationsApi from '../src/features/notifications/api/notificationsApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockAuthSession, mockUser } from './helpers/testFixtures';

function renderAppAt(initialEntries: string[]) {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('AppRoutes authentication and route guards', () => {
  beforeEach(() => {
    tokenStore.clear();
    vi.restoreAllMocks();
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
  });

  it('waits for session restoration before deciding protected routes', async () => {
    let resolveRefresh!: (value: { accessToken: string; expiresIn: string }) => void;
    vi.spyOn(authApi, 'refreshRequest').mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValueOnce({ user: mockUser });

    renderAppAt(['/dashboard']);

    expect(screen.getByText('Restoring your session...')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Welcome back' })).not.toBeInTheDocument();

    resolveRefresh({ accessToken: 'restored-token', expiresIn: '15m' });

    expect(
      await screen.findByRole('heading', { name: `Welcome, ${mockUser.name}` }),
    ).toBeInTheDocument();
  });

  it('redirects unauthenticated users from /dashboard to /login and redirects back after login', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'refreshRequest').mockRejectedValueOnce(
      new ApiClientError({ status: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' }),
    );
    vi.spyOn(authApi, 'loginRequest').mockResolvedValueOnce(mockAuthSession);

    renderAppAt(['/dashboard']);

    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email address'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPassword123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { name: `Welcome, ${mockUser.name}` }),
    ).toBeInTheDocument();
    expect(screen.getByText(`@${mockUser.username}`)).toBeInTheDocument();
  });

  it('redirects authenticated users away from /login and /signup to /dashboard and supports logout', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'refreshRequest').mockResolvedValue({
      accessToken: 'restored-token',
      expiresIn: '15m',
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });
    vi.spyOn(authApi, 'logoutRequest').mockResolvedValueOnce({ loggedOut: true });

    const { unmount } = renderAppAt(['/login']);
    expect(
      await screen.findByRole('heading', { name: `Welcome, ${mockUser.name}` }),
    ).toBeInTheDocument();
    unmount();

    renderAppAt(['/signup']);
    expect(
      await screen.findByRole('heading', { name: `Welcome, ${mockUser.name}` }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    });
    expect(tokenStore.getAccessToken()).toBeNull();
  });

  it('prevents open redirects in redirect state', () => {
    expect(getSafeRedirectPath({ from: { pathname: '/dashboard', search: '?tab=1' } })).toBe(
      '/dashboard?tab=1',
    );
    expect(getSafeRedirectPath({ from: 'https://evil.example.com' })).toBe('/dashboard');
    expect(getSafeRedirectPath({ from: '//evil.example.com' })).toBe('/dashboard');
    expect(getSafeRedirectPath({ from: '/login' })).toBe('/dashboard');
    expect(getSafeRedirectPath({ from: '/signup' })).toBe('/dashboard');
  });
});
