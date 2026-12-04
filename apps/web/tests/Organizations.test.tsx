import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrganizationSummary, PaginatedResult, PaginationMeta } from '@trello/types';
import { createQueryClient } from '../src/app/providers/queryClient';
import { AppRoutes } from '../src/app/router/AppRouter';
import { AuthProvider } from '../src/features/auth';
import * as authApi from '../src/features/auth/api/authApi';
import * as membersApi from '../src/features/members/api/membersApi';
import * as notificationsApi from '../src/features/notifications/api/notificationsApi';
import * as organizationsApi from '../src/features/organizations/api/organizationsApi';
import { tokenStore } from '../src/services/tokenStore';
import { ApiClientError } from '../src/utils/apiError';
import { mockUser } from './helpers/testFixtures';

const META_SINGLE: PaginationMeta = {
  page: 1,
  limit: 50,
  total: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};

const ownerOrg: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c101',
  name: 'Platform Core',
  slug: 'platform-core',
  description: 'Primary engineering workspace',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const adminOrg: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c102',
  name: 'Design Ops',
  slug: 'design-ops',
  description: 'Design systems',
  ownerId: '65f1a2b3c4d5e6f7a8b9c999',
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const viewerOrg: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c103',
  name: 'Finance ReadOnly',
  slug: 'finance-readonly',
  ownerId: '65f1a2b3c4d5e6f7a8b9c999',
  role: 'viewer',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

function makeListResult(items: OrganizationSummary[]): PaginatedResult<OrganizationSummary> {
  return {
    items,
    meta: {
      ...META_SINGLE,
      total: items.length,
      totalPages: items.length === 0 ? 0 : 1,
    },
  };
}

function renderAuthenticatedDashboard() {
  const queryClient = createQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/dashboard']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Organizations dashboard UI, selection, validation, and session safety', () => {
  beforeEach(() => {
    tokenStore.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'refreshRequest').mockResolvedValue({
      accessToken: 'access-token-valid',
      expiresIn: '15m',
    });
    vi.spyOn(authApi, 'getMeRequest').mockResolvedValue({ user: mockUser });
    vi.spyOn(notificationsApi, 'getUnreadCountRequest').mockResolvedValue({ unreadCount: 0 });
    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockResolvedValue({
      items: [],
      meta: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    });
  });

  it('displays empty state, validates creation inputs, creates an organization, and surfaces API duplicate slug conflicts', async () => {
    const user = userEvent.setup();
    const createdOrg: OrganizationSummary = {
      id: '65f1a2b3c4d5e6f7a8b9c104',
      name: 'Acme Launch',
      slug: 'acme-launch',
      description: 'New launch workspace',
      ownerId: mockUser.id,
      role: 'owner',
      createdAt: '2026-12-04T01:00:00.000Z',
      updatedAt: '2026-12-04T01:00:00.000Z',
    };

    const listSpy = vi
      .spyOn(organizationsApi, 'listOrganizationsRequest')
      .mockResolvedValueOnce(makeListResult([]))
      .mockResolvedValue(makeListResult([createdOrg]));

    const createSpy = vi
      .spyOn(organizationsApi, 'createOrganizationRequest')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: 'CONFLICT',
          message: 'An organization with this slug already exists',
          details: [
            {
              field: 'slug',
              message: 'Organization slug is already taken',
              code: 'DUPLICATE_SLUG',
            },
          ],
        }),
      )
      .mockResolvedValueOnce(createdOrg);

    renderAuthenticatedDashboard();

    expect(await screen.findByText('No organizations yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'New organization' }));

    // Client-side Zod validation rejects short name and invalid slug.
    await user.type(screen.getByLabelText('Organization name'), 'A');
    await user.type(screen.getByLabelText('Workspace slug (optional)'), 'Invalid Slug!');
    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    expect(
      await screen.findByText('Organization name must be at least 2 character(s)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Slug must contain only lowercase letters, numbers, and hyphens'),
    ).toBeInTheDocument();
    expect(createSpy).not.toHaveBeenCalled();

    // Valid submission hits API; first call returns 409 Conflict, second succeeds.
    await user.clear(screen.getByLabelText('Organization name'));
    await user.type(screen.getByLabelText('Organization name'), 'Acme Launch');
    await user.clear(screen.getByLabelText('Workspace slug (optional)'));
    await user.type(screen.getByLabelText('Workspace slug (optional)'), 'acme-launch');
    await user.type(screen.getByLabelText('Description (optional)'), 'New launch workspace');

    await user.click(screen.getByRole('button', { name: 'Create organization' }));
    expect(await screen.findByText('Organization slug is already taken')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Create organization' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Acme Launch' })).toBeInTheDocument();
    });
    expect(listSpy).toHaveBeenCalled();
  });

  it('lists organizations, supports list & header switching, and gates edit/delete UI by role', async () => {
    const user = userEvent.setup();
    const updatedOwnerOrg: OrganizationSummary = {
      ...ownerOrg,
      name: 'Platform Core v2',
    };

    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makeListResult([ownerOrg, adminOrg, viewerOrg]),
    );
    const updateSpy = vi
      .spyOn(organizationsApi, 'updateOrganizationRequest')
      .mockResolvedValueOnce(updatedOwnerOrg);
    const deleteSpy = vi
      .spyOn(organizationsApi, 'deleteOrganizationRequest')
      .mockResolvedValueOnce({ deleted: true, id: ownerOrg.id });

    renderAuthenticatedDashboard();

    const activeSection = await screen.findByRole('region', { name: 'Platform Core' });
    expect(
      within(activeSection).getByRole('button', { name: 'Edit workspace' }),
    ).toBeInTheDocument();
    expect(
      within(activeSection).getByRole('button', { name: 'Delete workspace' }),
    ).toBeInTheDocument();

    // Switch via list to adminOrg: Edit is shown, Delete is hidden.
    const orgList = screen.getByRole('list', { name: 'Your organizations' });
    await user.click(within(orgList).getByRole('button', { name: /Design Ops/ }));

    const adminSection = await screen.findByRole('region', { name: 'Design Ops' });
    expect(
      within(adminSection).getByRole('button', { name: 'Edit workspace' }),
    ).toBeInTheDocument();
    expect(
      within(adminSection).queryByRole('button', { name: 'Delete workspace' }),
    ).not.toBeInTheDocument();

    // Switch via header OrganizationSwitcher to viewerOrg: neither Edit nor Delete is shown.
    await user.selectOptions(screen.getByLabelText('Active organization'), viewerOrg.id);

    const viewerSection = await screen.findByRole('region', { name: 'Finance ReadOnly' });
    expect(
      within(viewerSection).queryByRole('button', { name: 'Edit workspace' }),
    ).not.toBeInTheDocument();
    expect(
      within(viewerSection).queryByRole('button', { name: 'Delete workspace' }),
    ).not.toBeInTheDocument();

    // Switch back to ownerOrg, edit it, and delete it.
    await user.selectOptions(screen.getByLabelText('Active organization'), ownerOrg.id);
    await user.click(screen.getByRole('button', { name: 'Edit workspace' }));
    await user.clear(screen.getByLabelText('Organization name'));
    await user.type(screen.getByLabelText('Organization name'), 'Platform Core v2');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(ownerOrg.id, {
        name: 'Platform Core v2',
        slug: 'platform-core',
        description: 'Primary engineering workspace',
      });
    });

    await user.click(screen.getByRole('button', { name: 'Delete workspace' }));
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith(ownerOrg.id);
    });
  });

  it('recovers cleanly from stale stored organization selections and clears state on logout', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      `trello:selectedOrganizationId:${mockUser.id}`,
      '65f1a2b3c4d5e6f7a8b9ffff',
    );

    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makeListResult([adminOrg]),
    );
    vi.spyOn(authApi, 'logoutRequest').mockResolvedValueOnce({ loggedOut: true });

    renderAuthenticatedDashboard();

    expect(
      await screen.findByText(/previously selected organization is no longer available/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Design Ops' })).toBeInTheDocument();
    expect(window.localStorage.getItem(`trello:selectedOrganizationId:${mockUser.id}`)).toBe(
      adminOrg.id,
    );

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });
});
