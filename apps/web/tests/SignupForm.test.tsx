import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AuthProvider, SignupForm } from '../src/features/auth';
import * as authApi from '../src/features/auth/api/authApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockAuthSession } from './helpers/testFixtures';

function renderSignupForm(onSuccess = vi.fn()) {
  const queryClient = createQueryClient();
  return {
    onSuccess,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider skipInitialRestore>
          <SignupForm onSuccess={onSuccess} />
        </AuthProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('SignupForm', () => {
  beforeEach(() => {
    tokenStore.clear();
    vi.restoreAllMocks();
  });

  it('validates required fields, email format, password length, and password confirmation', async () => {
    const user = userEvent.setup();
    const registerSpy = vi.spyOn(authApi, 'registerRequest');
    renderSignupForm();

    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Name must be at least 1 character(s)')).toBeInTheDocument();
    expect(screen.getByText('Username must be at least 3 characters')).toBeInTheDocument();
    expect(screen.getByText('Invalid email address')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(screen.getByText('Please confirm your password')).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Full name'), 'Alice Developer');
    await user.type(screen.getByLabelText('Username'), 'alice_dev');
    await user.type(screen.getByLabelText('Email address'), 'not-an-email');
    await user.type(screen.getByLabelText('Password'), 'StrongPassword123!');
    await user.type(screen.getByLabelText('Confirm password'), 'DifferentPassword123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Invalid email address')).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(registerSpy).not.toHaveBeenCalled();
  });

  it('submits valid registration payload matching backend contract and sets session', async () => {
    const user = userEvent.setup();
    const registerSpy = vi.spyOn(authApi, 'registerRequest').mockResolvedValueOnce(mockAuthSession);
    const { onSuccess } = renderSignupForm();

    await user.type(screen.getByLabelText('Full name'), '  Alice Developer  ');
    await user.type(screen.getByLabelText('Username'), '  Alice_Dev  ');
    await user.type(screen.getByLabelText('Email address'), '  ALICE@Example.com  ');
    await user.type(screen.getByLabelText('Password'), 'StrongPassword123!');
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPassword123!');

    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(registerSpy).toHaveBeenCalledWith({
      name: 'Alice Developer',
      username: 'alice_dev',
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });
    expect(tokenStore.getAccessToken()).toBe(mockAuthSession.accessToken);
  });

  it('maps 409 duplicate email/username responses to field and alert feedback', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'registerRequest').mockRejectedValueOnce(
      new ApiClientError({
        status: 409,
        code: 'CONFLICT',
        message: 'An account with this email already exists',
        details: [
          { field: 'email', message: 'Email is already registered', code: 'DUPLICATE_EMAIL' },
        ],
      }),
    );

    renderSignupForm();

    await user.type(screen.getByLabelText('Full name'), 'Alice Developer');
    await user.type(screen.getByLabelText('Username'), 'alice_dev');
    await user.type(screen.getByLabelText('Email address'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongPassword123!');
    await user.type(screen.getByLabelText('Confirm password'), 'StrongPassword123!');

    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByText('An account with this email already exists'),
    ).toBeInTheDocument();
    expect(screen.getByText('Email is already registered')).toBeInTheDocument();
  });
});
