import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  OrganizationMemberDto,
  OrganizationSummary,
  PaginatedResult,
  PaginationMeta,
} from '@trello/types';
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

const OWNER_ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c201',
  name: 'Platform Core',
  slug: 'platform-core',
  description: 'Primary engineering workspace',
  ownerId: mockUser.id,
  role: 'owner',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const ADMIN_ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c202',
  name: 'Design Ops',
  slug: 'design-ops',
  ownerId: '65f1a2b3c4d5e6f7a8b9c999',
  role: 'admin',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const VIEWER_ORG: OrganizationSummary = {
  id: '65f1a2b3c4d5e6f7a8b9c203',
  name: 'Finance ReadOnly',
  slug: 'finance-readonly',
  ownerId: '65f1a2b3c4d5e6f7a8b9c999',
  role: 'viewer',
  createdAt: '2026-12-04T00:00:00.000Z',
  updatedAt: '2026-12-04T00:00:00.000Z',
};

const ownerMember: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d001',
  organizationId: OWNER_ORG.id,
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

const bobMember: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d002',
  organizationId: OWNER_ORG.id,
  userId: '65f1a2b3c4d5e6f7a8b9c0d2',
  role: 'admin',
  createdAt: '2026-12-04T00:05:00.000Z',
  updatedAt: '2026-12-04T00:05:00.000Z',
  user: {
    id: '65f1a2b3c4d5e6f7a8b9c0d2',
    username: 'bob_admin',
    email: 'bob@example.com',
    name: 'Bob Admin',
  },
};

const carolMember: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d003',
  organizationId: OWNER_ORG.id,
  userId: '65f1a2b3c4d5e6f7a8b9c0d3',
  role: 'member',
  createdAt: '2026-12-04T00:10:00.000Z',
  updatedAt: '2026-12-04T00:10:00.000Z',
  user: {
    id: '65f1a2b3c4d5e6f7a8b9c0d3',
    username: 'carol_dev',
    email: 'carol@example.com',
    name: 'Carol Member',
  },
};

const daveMember: OrganizationMemberDto = {
  id: '65f1a2b3c4d5e6f7a8b9d004',
  organizationId: OWNER_ORG.id,
  userId: '65f1a2b3c4d5e6f7a8b9c0d4',
  role: 'viewer',
  createdAt: '2026-12-04T00:15:00.000Z',
  updatedAt: '2026-12-04T00:15:00.000Z',
  user: {
    id: '65f1a2b3c4d5e6f7a8b9c0d4',
    username: 'dave_view',
    email: 'dave@example.com',
    name: 'Dave Viewer',
  },
};

function makeOrgListResult(items: OrganizationSummary[]): PaginatedResult<OrganizationSummary> {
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

function makeMembersResult(
  items: OrganizationMemberDto[],
  metaOverride: Partial<PaginationMeta> = {},
): PaginatedResult<OrganizationMemberDto> {
  return {
    items,
    meta: {
      page: 1,
      limit: 10,
      total: items.length,
      totalPages: items.length === 0 ? 0 : 1,
      hasNextPage: false,
      hasPreviousPage: false,
      ...metaOverride,
    },
  };
}

function renderDashboard() {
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

describe('OrganizationMembersPanel UI, validation, pagination, and permission gating', () => {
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
  });

  it('lists members with pagination and validates/adds members with 404 and 409 error handling', async () => {
    const user = userEvent.setup();
    const addedMember: OrganizationMemberDto = {
      id: '65f1a2b3c4d5e6f7a8b9d005',
      organizationId: OWNER_ORG.id,
      userId: '65f1a2b3c4d5e6f7a8b9c0d5',
      role: 'member',
      createdAt: '2026-12-04T00:20:00.000Z',
      updatedAt: '2026-12-04T00:20:00.000Z',
      user: {
        id: '65f1a2b3c4d5e6f7a8b9c0d5',
        username: 'frank_new',
        email: 'frank@example.com',
        name: 'Frank New',
      },
    };

    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makeOrgListResult([OWNER_ORG]),
    );

    const listMembersSpy = vi
      .spyOn(membersApi, 'listOrganizationMembersRequest')
      .mockImplementation(async (_orgId, query) => {
        if (query?.page === 2) {
          return makeMembersResult([daveMember], {
            page: 2,
            limit: 10,
            total: 4,
            totalPages: 2,
            hasNextPage: false,
            hasPreviousPage: true,
          });
        }
        return makeMembersResult([ownerMember, bobMember, carolMember], {
          page: 1,
          limit: 10,
          total: 4,
          totalPages: 2,
          hasNextPage: true,
          hasPreviousPage: false,
        });
      });

    const addSpy = vi
      .spyOn(membersApi, 'addOrganizationMemberRequest')
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 404,
          code: 'NOT_FOUND',
          message: 'User not found',
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 409,
          code: 'CONFLICT',
          message: 'User is already a member of this organization',
        }),
      )
      .mockResolvedValueOnce(addedMember);

    renderDashboard();

    const membersSection = await screen.findByRole('region', { name: 'Organization Members' });
    expect(await within(membersSection).findByText('Bob Admin')).toBeInTheDocument();
    expect(within(membersSection).getByText('Carol Member')).toBeInTheDocument();
    expect(within(membersSection).getByText('Page 1 of 2 (4 total)')).toBeInTheDocument();

    // Navigate to page 2 and back to page 1.
    await user.click(within(membersSection).getByRole('button', { name: 'Next' }));
    expect(await within(membersSection).findByText('Dave Viewer')).toBeInTheDocument();
    expect(within(membersSection).getByText('Page 2 of 2 (4 total)')).toBeInTheDocument();

    await user.click(within(membersSection).getByRole('button', { name: 'Previous' }));
    expect(await within(membersSection).findByText('Bob Admin')).toBeInTheDocument();

    // Open Add member form; verify owner cannot assign 'owner' role.
    await user.click(within(membersSection).getByRole('button', { name: 'Add member' }));
    const roleSelect = within(membersSection).getByLabelText('Role');
    const roleOptions = within(roleSelect)
      .getAllByRole('option')
      .map((opt) => (opt as HTMLOptionElement).value);
    expect(roleOptions).toEqual(['admin', 'member', 'viewer']);

    // Client-side Zod validation blocks invalid email.
    await user.type(within(membersSection).getByLabelText('User email'), 'not-an-email');
    await user.click(within(membersSection).getByRole('button', { name: 'Add to organization' }));
    expect(await within(membersSection).findByText('Invalid email address')).toBeInTheDocument();
    expect(addSpy).not.toHaveBeenCalled();

    // API 404 (User not found), 409 (Duplicate membership), and 201 success.
    await user.clear(within(membersSection).getByLabelText('User email'));
    await user.type(within(membersSection).getByLabelText('User email'), 'missing@example.com');
    await user.click(within(membersSection).getByRole('button', { name: 'Add to organization' }));
    expect(await within(membersSection).findByText('User not found')).toBeInTheDocument();

    await user.clear(within(membersSection).getByLabelText('User email'));
    await user.type(within(membersSection).getByLabelText('User email'), 'carol@example.com');
    await user.click(within(membersSection).getByRole('button', { name: 'Add to organization' }));
    expect(
      await within(membersSection).findByText('User is already a member of this organization'),
    ).toBeInTheDocument();

    await user.clear(within(membersSection).getByLabelText('User email'));
    await user.type(within(membersSection).getByLabelText('User email'), 'frank@example.com');
    await user.click(within(membersSection).getByRole('button', { name: 'Add to organization' }));

    await waitFor(() => {
      expect(addSpy).toHaveBeenLastCalledWith(OWNER_ORG.id, {
        email: 'frank@example.com',
        role: 'member',
      });
    });
    expect(
      await within(membersSection).findByText('Added Frank New as member.'),
    ).toBeInTheDocument();
    expect(listMembersSpy).toHaveBeenCalled();
  });

  it('supports updating member roles, removing members with confirmation, and gating actions by role hierarchy', async () => {
    const user = userEvent.setup();

    vi.spyOn(organizationsApi, 'listOrganizationsRequest').mockResolvedValue(
      makeOrgListResult([OWNER_ORG, ADMIN_ORG, VIEWER_ORG]),
    );

    const adminOrgOwner: OrganizationMemberDto = {
      ...ownerMember,
      id: '65f1a2b3c4d5e6f7a8b9d101',
      organizationId: ADMIN_ORG.id,
      userId: ADMIN_ORG.ownerId,
      role: 'owner',
      user: {
        id: ADMIN_ORG.ownerId,
        username: 'org_owner',
        email: 'org.owner@example.com',
        name: 'Org Owner',
      },
    };
    const adminOrgSelf: OrganizationMemberDto = {
      ...ownerMember,
      id: '65f1a2b3c4d5e6f7a8b9d102',
      organizationId: ADMIN_ORG.id,
      userId: mockUser.id,
      role: 'admin',
    };
    const adminOrgPeerAdmin: OrganizationMemberDto = {
      ...bobMember,
      id: '65f1a2b3c4d5e6f7a8b9d103',
      organizationId: ADMIN_ORG.id,
      role: 'admin',
    };
    const adminOrgMember: OrganizationMemberDto = {
      ...carolMember,
      id: '65f1a2b3c4d5e6f7a8b9d104',
      organizationId: ADMIN_ORG.id,
      role: 'member',
    };

    const viewerOrgMembers: OrganizationMemberDto[] = [
      { ...adminOrgOwner, organizationId: VIEWER_ORG.id },
      { ...adminOrgSelf, organizationId: VIEWER_ORG.id, role: 'viewer' },
    ];

    vi.spyOn(membersApi, 'listOrganizationMembersRequest').mockImplementation(async (orgId) => {
      if (orgId === OWNER_ORG.id) {
        return makeMembersResult([ownerMember, bobMember, carolMember]);
      }
      if (orgId === ADMIN_ORG.id) {
        return makeMembersResult([adminOrgOwner, adminOrgSelf, adminOrgPeerAdmin, adminOrgMember]);
      }
      return makeMembersResult(viewerOrgMembers);
    });

    const updateRoleSpy = vi
      .spyOn(membersApi, 'updateOrganizationMemberRoleRequest')
      .mockResolvedValueOnce({ ...carolMember, role: 'admin' });
    const removeSpy = vi
      .spyOn(membersApi, 'removeOrganizationMemberRequest')
      .mockResolvedValueOnce({
        deleted: true,
        id: bobMember.id,
        organizationId: OWNER_ORG.id,
        userId: bobMember.userId,
      });

    renderDashboard();

    const membersSection = await screen.findByRole('region', { name: 'Organization Members' });
    expect(await within(membersSection).findByText('Carol Member')).toBeInTheDocument();

    // Owner cannot manage own row, CAN manage Bob (admin) and Carol (member).
    expect(
      within(membersSection).queryByLabelText(`Role for ${ownerMember.user.name}`),
    ).not.toBeInTheDocument();
    expect(
      within(membersSection).getByLabelText(`Role for ${bobMember.user.name}`),
    ).toBeInTheDocument();

    // Update Carol's role to admin.
    await user.selectOptions(
      within(membersSection).getByLabelText(`Role for ${carolMember.user.name}`),
      'admin',
    );
    const carolRow = within(membersSection).getByText('Carol Member').closest('li')!;
    await user.click(within(carolRow).getByRole('button', { name: 'Update role' }));

    await waitFor(() => {
      expect(updateRoleSpy).toHaveBeenCalledWith(OWNER_ORG.id, carolMember.id, { role: 'admin' });
    });
    expect(
      await within(membersSection).findByText('Updated Carol Member to admin.'),
    ).toBeInTheDocument();

    // Remove Bob with confirmation.
    const bobRow = within(membersSection).getByText('Bob Admin').closest('li')!;
    await user.click(within(bobRow).getByRole('button', { name: 'Remove' }));
    await user.click(within(bobRow).getByRole('button', { name: 'Confirm remove' }));

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith(OWNER_ORG.id, bobMember.id);
    });

    // Switch to ADMIN_ORG: admin can only assign member/viewer, and cannot manage owner, self, or peer admin.
    await user.selectOptions(screen.getByLabelText('Active organization'), ADMIN_ORG.id);
    expect(await within(membersSection).findByText('Org Owner')).toBeInTheDocument();

    expect(within(membersSection).queryByLabelText('Role for Org Owner')).not.toBeInTheDocument();
    expect(
      within(membersSection).queryByLabelText(`Role for ${mockUser.name}`),
    ).not.toBeInTheDocument();
    expect(within(membersSection).queryByLabelText('Role for Bob Admin')).not.toBeInTheDocument();
    expect(within(membersSection).getByLabelText('Role for Carol Member')).toBeInTheDocument();

    await user.click(within(membersSection).getByRole('button', { name: 'Add member' }));
    const adminAddOptions = within(within(membersSection).getByLabelText('Role'))
      .getAllByRole('option')
      .map((opt) => (opt as HTMLOptionElement).value);
    expect(adminAddOptions).toEqual(['member', 'viewer']);

    // Switch to VIEWER_ORG: Add member button and all row controls are hidden.
    await user.selectOptions(screen.getByLabelText('Active organization'), VIEWER_ORG.id);
    await waitFor(() => {
      expect(
        within(membersSection).queryByRole('button', { name: 'Add member' }),
      ).not.toBeInTheDocument();
    });
    expect(
      within(membersSection).queryByRole('button', { name: 'Remove' }),
    ).not.toBeInTheDocument();
  });
});
