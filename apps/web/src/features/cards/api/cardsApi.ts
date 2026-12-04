import type {
  ApiSuccessResponse,
  Card,
  CardDetailDto,
  PaginatedApiResponse,
  PaginatedResult,
} from '@trello/types';
import type {
  CreateCardInput,
  ListCardsQuery,
  MoveCardInput,
  UpdateCardInput,
} from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';
import type { DeleteCardPayload } from '../types';

export function getBoardCardsScopeKey(boardId: string | undefined) {
  return ['board-cards', boardId ?? 'none'] as const;
}

export function getBoardCardsQueryKey(boardId: string | undefined, includeArchived = false) {
  return ['board-cards', boardId ?? 'none', includeArchived] as const;
}

export function getCardDetailQueryKey(cardId: string | undefined) {
  return ['card-detail', cardId ?? 'none'] as const;
}

export async function listBoardCardsRequest(
  boardId: string,
  query: Partial<ListCardsQuery> = {},
): Promise<PaginatedResult<Card>> {
  const response = await apiClient.get<PaginatedApiResponse<Card>>(
    `/boards/${encodeURIComponent(boardId)}/cards`,
    { params: query },
  );
  return {
    items: unwrapApiResponse(response),
    meta: response.data.meta,
  };
}

export async function getCardRequest(cardId: string): Promise<CardDetailDto> {
  const response = await apiClient.get<ApiSuccessResponse<CardDetailDto>>(
    `/cards/${encodeURIComponent(cardId)}`,
  );
  return unwrapApiResponse(response);
}

export async function createCardRequest(listId: string, input: CreateCardInput): Promise<Card> {
  const response = await apiClient.post<ApiSuccessResponse<Card>>(
    `/lists/${encodeURIComponent(listId)}/cards`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function updateCardRequest(cardId: string, input: UpdateCardInput): Promise<Card> {
  const response = await apiClient.patch<ApiSuccessResponse<Card>>(
    `/cards/${encodeURIComponent(cardId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function moveCardRequest(cardId: string, input: MoveCardInput): Promise<Card> {
  const response = await apiClient.patch<ApiSuccessResponse<Card>>(
    `/cards/${encodeURIComponent(cardId)}/move`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function deleteCardRequest(cardId: string): Promise<DeleteCardPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<DeleteCardPayload>>(
    `/cards/${encodeURIComponent(cardId)}`,
  );
  return unwrapApiResponse(response);
}
