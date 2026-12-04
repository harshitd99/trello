import type {
  ApiSuccessResponse,
  CommentDto,
  PaginatedApiResponse,
  PaginatedResult,
} from '@trello/types';
import type { CreateCommentInput, ListCommentsQuery, UpdateCommentInput } from '@trello/validation';
import { apiClient, unwrapApiResponse } from '../../../services/apiClient';
import type { DeleteCommentPayload } from '../types';

export function getCardCommentsQueryKey(cardId: string | undefined) {
  return ['card-comments', cardId ?? 'none'] as const;
}

export async function listCardCommentsRequest(
  cardId: string,
  query: Partial<ListCommentsQuery> = {},
): Promise<PaginatedResult<CommentDto>> {
  const response = await apiClient.get<PaginatedApiResponse<CommentDto>>(
    `/cards/${encodeURIComponent(cardId)}/comments`,
    { params: query },
  );
  return {
    items: unwrapApiResponse(response),
    meta: response.data.meta,
  };
}

export async function createCommentRequest(
  cardId: string,
  input: CreateCommentInput,
): Promise<CommentDto> {
  const response = await apiClient.post<ApiSuccessResponse<CommentDto>>(
    `/cards/${encodeURIComponent(cardId)}/comments`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function updateCommentRequest(
  commentId: string,
  input: UpdateCommentInput,
): Promise<CommentDto> {
  const response = await apiClient.patch<ApiSuccessResponse<CommentDto>>(
    `/comments/${encodeURIComponent(commentId)}`,
    input,
  );
  return unwrapApiResponse(response);
}

export async function deleteCommentRequest(commentId: string): Promise<DeleteCommentPayload> {
  const response = await apiClient.delete<ApiSuccessResponse<DeleteCommentPayload>>(
    `/comments/${encodeURIComponent(commentId)}`,
  );
  return unwrapApiResponse(response);
}
