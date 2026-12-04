import type { ActivityDto, PaginatedApiResponse, PaginatedResult } from '@trello/types';
import type { ListActivityQuery } from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';

export type ActivityScope = 'organization' | 'board' | 'card';

export function getActivityQueryKey(scope: ActivityScope, targetId: string | undefined) {
  return ['activity', scope, targetId ?? 'none'] as const;
}

export async function listOrganizationActivityRequest(
  organizationId: string,
  query: Partial<ListActivityQuery> = {},
): Promise<PaginatedResult<ActivityDto>> {
  const response = await apiClient.get<PaginatedApiResponse<ActivityDto>>(
    `/organizations/${encodeURIComponent(organizationId)}/activity`,
    { params: query },
  );
  return {
    items: unwrapApiResponse(response),
    meta: response.data.meta,
  };
}

export async function listBoardActivityRequest(
  boardId: string,
  query: Partial<ListActivityQuery> = {},
): Promise<PaginatedResult<ActivityDto>> {
  const response = await apiClient.get<PaginatedApiResponse<ActivityDto>>(
    `/boards/${encodeURIComponent(boardId)}/activity`,
    { params: query },
  );
  return {
    items: unwrapApiResponse(response),
    meta: response.data.meta,
  };
}

export async function listCardActivityRequest(
  cardId: string,
  query: Partial<ListActivityQuery> = {},
): Promise<PaginatedResult<ActivityDto>> {
  const response = await apiClient.get<PaginatedApiResponse<ActivityDto>>(
    `/cards/${encodeURIComponent(cardId)}/activity`,
    { params: query },
  );
  return {
    items: unwrapApiResponse(response),
    meta: response.data.meta,
  };
}
