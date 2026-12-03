import type {
  ApiSuccessResponse,
  OrganizationSummary,
  PaginatedApiResponse,
  PaginatedResult,
} from '@trello/types';
import type {
  CreateOrganizationInput,
  ListOrganizationsQuery,
  UpdateOrganizationInput,
} from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';
import { ApiClientError } from '../../../utils/apiError';
import type { DeleteOrganizationPayload } from '../types';

export function getOrganizationsQueryKey(userId: string | undefined) {
  return ['organizations', userId ?? 'anonymous'] as const;
}

export async function listOrganizationsRequest(
  query: Partial<ListOrganizationsQuery> = {},
): Promise<PaginatedResult<OrganizationSummary>> {
  const response = await apiClient.get<PaginatedApiResponse<OrganizationSummary>>(
    '/organizations',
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

export async function createOrganizationRequest(
  input: CreateOrganizationInput,
): Promise<OrganizationSummary> {
  const response = await apiClient.post<ApiSuccessResponse<OrganizationSummary>>(
    '/organizations',
    input,
  );
  return unwrapApiResponse(response);
}

export async function getOrganizationRequest(organizationId: string): Promise<OrganizationSummary> {
  const response = await apiClient.get<ApiSuccessResponse<OrganizationSummary>>(
    `/organizations/${encodeURIComponent(organizationId)}`,
  );
  return unwrapApiResponse(response);
}

export async function updateOrganizationRequest(
  organizationId: string,
  input: UpdateOrganizationInput,
): Promise<OrganizationSummary> {
  const response = await apiClient.patch<ApiSuccessResponse<OrganizationSummary>>(
    `/organizations/${encodeURIComponent(organizationId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function deleteOrganizationRequest(
  organizationId: string,
): Promise<DeleteOrganizationPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<DeleteOrganizationPayload>>(
    `/organizations/${encodeURIComponent(organizationId)}`,
  );
  return unwrapApiResponse(response);
}
