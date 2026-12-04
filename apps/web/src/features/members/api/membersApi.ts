import type {
  ApiSuccessResponse,
  OrganizationMemberDto,
  PaginatedApiResponse,
  PaginatedResult,
} from '@trello/types';
import type {
  AddOrganizationMemberInput,
  ListOrganizationMembersQuery,
  UpdateOrganizationMemberRoleInput,
} from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';
import { ApiClientError } from '../../../utils/apiError';
import type { RemoveOrganizationMemberPayload } from '../types';

export function getOrganizationMembersQueryKey(
  organizationId: string | undefined,
  query: Partial<ListOrganizationMembersQuery> = {},
) {
  return [
    'organization-members',
    organizationId ?? 'none',
    query.page ?? 1,
    query.limit ?? 10,
    query.sortOrder ?? 'desc',
  ] as const;
}

export function getOrganizationMembersScopeKey(organizationId: string | undefined) {
  return ['organization-members', organizationId ?? 'none'] as const;
}

export async function listOrganizationMembersRequest(
  organizationId: string,
  query: Partial<ListOrganizationMembersQuery> = {},
): Promise<PaginatedResult<OrganizationMemberDto>> {
  const response = await apiClient.get<PaginatedApiResponse<OrganizationMemberDto>>(
    `/organizations/${encodeURIComponent(organizationId)}/members`,
    { params: query },
  );

  if (!response.data || response.data.success !== true || !Array.isArray(response.data.data)) {
    throw new ApiClientError({
      status: response.status,
      code: 'UNKNOWN_ERROR',
      message: 'Unexpected response format from server.',
    });
  }

  return {
    items: response.data.data,
    meta: response.data.meta,
  };
}

export async function getOrganizationMemberRequest(
  organizationId: string,
  memberId: string,
): Promise<OrganizationMemberDto> {
  const response = await apiClient.get<ApiSuccessResponse<OrganizationMemberDto>>(
    `/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(memberId)}`,
  );
  return unwrapApiResponse(response);
}

export async function addOrganizationMemberRequest(
  organizationId: string,
  input: AddOrganizationMemberInput,
): Promise<OrganizationMemberDto> {
  const response = await apiClient.post<ApiSuccessResponse<OrganizationMemberDto>>(
    `/organizations/${encodeURIComponent(organizationId)}/members`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function updateOrganizationMemberRoleRequest(
  organizationId: string,
  memberId: string,
  input: UpdateOrganizationMemberRoleInput,
): Promise<OrganizationMemberDto> {
  const response = await apiClient.patch<ApiSuccessResponse<OrganizationMemberDto>>(
    `/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(memberId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function removeOrganizationMemberRequest(
  organizationId: string,
  memberId: string,
): Promise<RemoveOrganizationMemberPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<RemoveOrganizationMemberPayload>>(
    `/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(memberId)}`,
  );
  return unwrapApiResponse(response);
}
