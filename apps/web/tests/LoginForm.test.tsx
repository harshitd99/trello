import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AuthProvider, LoginForm } from '../src/features/auth';
import * as authApi from '../src/features/auth/api/authApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockAuthSession } from './helpers/testFixtures';

function renderLoginForm(onSuccess = vi.fn()) {
  const queryClient = createQueryClient();
  return {
    onSuccess,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRestore>
          <LoginForm onSuccess={onSuccess} />
        </AuthProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('LoginForm', () => {
  beforeEach(() => {
    tokenStore.clear();
    vi.restoreAllMocks();
  });

  it('validates email and password before submitting and toggles password visibility', async () => {
    const user = userEvent.setup();
    const loginSpy = vi.spyOn(authApi, 'loginRequest');
    renderLoginForm();

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(screen.getByText('Invalid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(loginSpy).not.toHaveBeenCalled();

    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleButton = screen.getByRole('button', { name: 'Show password' });
    await user.click(toggleButton);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('submits valid credentials, shows loading state, prevents duplicate submissions, and calls onSuccess', async () => {
    const user = userEvent.setup();
    let resolveLogin!: (value: typeof mockAuthSession) => void;
    const loginSpy = vi.spyOn(authApi, 'loginRequest').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        }),
    );

    const { onSuccess } = renderLoginForm();

    await user.type(screen.getByLabelText('Email address'), '  Alice@Example.com  ');
    await user.type(screen.getByLabelText('Password'), 'StrongPassword123!');

    const submitButton = screen.getByRole('button', { name: 'Sign in' });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    expect(screen.getByText('Signing in...')).toBeInTheDocument();

    // Attempting another click while in-flight must not trigger a second API call
    await user.click(submitButton);
    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(loginSpy).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });

    resolveLogin(mockAuthSession);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
    expect(tokenStore.getAccessToken()).toBe(mockAuthSession.accessToken);
  });

  it('displays invalid credentials and network/rate-limit error feedback', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'loginRequest')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Invalid email or password',
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: null,
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the server. Please check your connection and try again.',
          isNetworkError: true,
        }),
      );

    renderLoginForm();

    await user.type(screen.getByLabelText('Email address'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'WrongPassword!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');

    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Unable to reach the server. Please check your connection and try again.',
    );
  });
});
