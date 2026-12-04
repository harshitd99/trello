import type { ApiSuccessResponse, List } from '@trello/types';
import type {
  CreateListInput,
  ListListsQuery,
  ReorderListsInput,
  UpdateListInput,
} from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';
import type { DeleteListPayload } from '../types';

export function getBoardListsScopeKey(boardId: string | undefined) {
  return ['board-lists', boardId ?? 'none'] as const;
}

export function getBoardListsQueryKey(boardId: string | undefined, includeArchived = false) {
  return ['board-lists', boardId ?? 'none', includeArchived] as const;
}

export async function listBoardListsRequest(
  boardId: string,
  query: ListListsQuery = {},
): Promise<List[]> {
  const response = await apiClient.get<ApiSuccessResponse<List[]>>(
    `/boards/${encodeURIComponent(boardId)}/lists`,
    { params: query },
  );
  return unwrapApiResponse(response);
}

export async function createListRequest(boardId: string, input: CreateListInput): Promise<List> {
  const response = await apiClient.post<ApiSuccessResponse<List>>(
    `/boards/${encodeURIComponent(boardId)}/lists`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function updateListRequest(listId: string, input: UpdateListInput): Promise<List> {
  const response = await apiClient.patch<ApiSuccessResponse<List>>(
    `/lists/${encodeURIComponent(listId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function reorderListsRequest(
  boardId: string,
  input: ReorderListsInput,
): Promise<List[]> {
  const response = await apiClient.patch<ApiSuccessResponse<List[]>>(
    `/boards/${encodeURIComponent(boardId)}/lists/reorder`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function deleteListRequest(listId: string): Promise<DeleteListPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<DeleteListPayload>>(
    `/lists/${encodeURIComponent(listId)}`,
  );
  return unwrapApiResponse(response);
}
