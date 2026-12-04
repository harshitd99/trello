import type {
  ApiSuccessResponse,
  Card,
  Label,
  PaginatedApiResponse,
  PaginatedResult,
} from '@trello/types';
import type { CreateLabelInput, ListLabelsQuery, UpdateLabelInput } from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';
import type { DeleteLabelPayload } from '../types';

export function getBoardLabelsQueryKey(boardId: string | undefined) {
  return ['board-labels', boardId ?? 'none'] as const;
}

export async function listBoardLabelsRequest(
  boardId: string,
  query: Partial<ListLabelsQuery> = {},
): Promise<PaginatedResult<Label>> {
  const response = await apiClient.get<PaginatedApiResponse<Label>>(
    `/boards/${encodeURIComponent(boardId)}/labels`,
    { params: query },
  );
  return {
    items: unwrapApiResponse(response),
    meta: response.data.meta,
  };
}

export async function createLabelRequest(boardId: string, input: CreateLabelInput): Promise<Label> {
  const response = await apiClient.post<ApiSuccessResponse<Label>>(
    `/boards/${encodeURIComponent(boardId)}/labels`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function updateLabelRequest(labelId: string, input: UpdateLabelInput): Promise<Label> {
  const response = await apiClient.patch<ApiSuccessResponse<Label>>(
    `/labels/${encodeURIComponent(labelId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function deleteLabelRequest(labelId: string): Promise<DeleteLabelPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<DeleteLabelPayload>>(
    `/labels/${encodeURIComponent(labelId)}`,
  );
  return unwrapApiResponse(response);
}

export async function assignLabelToCardRequest(cardId: string, labelId: string): Promise<Card> {
  const response = await apiClient.post<ApiSuccessResponse<Card>>(
    `/cards/${encodeURIComponent(cardId)}/labels/${encodeURIComponent(labelId)}`,
  );
  return unwrapApiResponse(response);
}

export async function removeLabelFromCardRequest(cardId: string, labelId: string): Promise<Card> {
  const response = await apiClient.delete<ApiSuccessResponse<Card>>(
    `/cards/${encodeURIComponent(cardId)}/labels/${encodeURIComponent(labelId)}`,
  );
  return unwrapApiResponse(response);
}
