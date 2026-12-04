import type {
  ApiSuccessResponse,
  BoardMemberDto,
  BoardSummary,
  PaginatedApiResponse,
  PaginatedResult,
} from '@trello/types';
import type {
  AddBoardMemberInput,
  CreateBoardInput,
  ListBoardMembersQuery,
  ListBoardsQuery,
  UpdateBoardInput,
  UpdateBoardMemberRoleInput,
} from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';
import { ApiClientError } from '../../../utils/apiError';
import type { DeleteBoardPayload, RemoveBoardMemberPayload } from '../types';

export function getBoardsScopeKey(organizationId: string | undefined) {
  return ['boards', organizationId ?? 'all'] as const;
}

export function getBoardsQueryKey(
  organizationId: string | undefined,
  query: Partial<ListBoardsQuery> = {},
) {
  return [
    'boards',
    organizationId ?? 'all',
    query.page ?? 1,
    query.limit ?? 20,
    query.includeArchived ?? false,
    query.search ?? '',
    query.sortOrder ?? 'desc',
  ] as const;
}

export function getBoardDetailQueryKey(boardId: string | undefined) {
  return ['board', boardId ?? 'none'] as const;
}

export function getBoardMembersScopeKey(boardId: string | undefined) {
  return ['board-members', boardId ?? 'none'] as const;
}

export function getBoardMembersQueryKey(
  boardId: string | undefined,
  query: Partial<ListBoardMembersQuery> = {},
) {
  return [
    'board-members',
    boardId ?? 'none',
    query.page ?? 1,
    query.limit ?? 10,
    query.sortOrder ?? 'asc',
  ] as const;
}

export async function listBoardsRequest(
  query: Partial<ListBoardsQuery> = {},
): Promise<PaginatedResult<BoardSummary>> {
  const response = await apiClient.get<PaginatedApiResponse<BoardSummary>>('/boards', {
    params: query,
  });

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

export async function createBoardRequest(input: CreateBoardInput): Promise<BoardSummary> {
  const response = await apiClient.post<ApiSuccessResponse<BoardSummary>>('/boards', input);
  return unwrapApiResponse(response);
}

export async function getBoardRequest(boardId: string): Promise<BoardSummary> {
  const response = await apiClient.get<ApiSuccessResponse<BoardSummary>>(
    `/boards/${encodeURIComponent(boardId)}`,
  );
  return unwrapApiResponse(response);
}

export async function updateBoardRequest(
  boardId: string,
  input: UpdateBoardInput,
): Promise<BoardSummary> {
  const response = await apiClient.patch<ApiSuccessResponse<BoardSummary>>(
    `/boards/${encodeURIComponent(boardId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function deleteBoardRequest(boardId: string): Promise<DeleteBoardPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<DeleteBoardPayload>>(
    `/boards/${encodeURIComponent(boardId)}`,
  );
  return unwrapApiResponse(response);
}

export async function listBoardMembersRequest(
  boardId: string,
  query: Partial<ListBoardMembersQuery> = {},
): Promise<PaginatedResult<BoardMemberDto>> {
  const response = await apiClient.get<PaginatedApiResponse<BoardMemberDto>>(
    `/boards/${encodeURIComponent(boardId)}/members`,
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

export async function addBoardMemberRequest(
  boardId: string,
  input: AddBoardMemberInput,
): Promise<BoardMemberDto> {
  const response = await apiClient.post<ApiSuccessResponse<BoardMemberDto>>(
    `/boards/${encodeURIComponent(boardId)}/members`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function updateBoardMemberRoleRequest(
  boardId: string,
  memberId: string,
  input: UpdateBoardMemberRoleInput,
): Promise<BoardMemberDto> {
  const response = await apiClient.patch<ApiSuccessResponse<BoardMemberDto>>(
    `/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(memberId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function removeBoardMemberRequest(
  boardId: string,
  memberId: string,
): Promise<RemoveBoardMemberPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<RemoveBoardMemberPayload>>(
    `/boards/${encodeURIComponent(boardId)}/members/${encodeURIComponent(memberId)}`,
  );
  return unwrapApiResponse(response);
}
