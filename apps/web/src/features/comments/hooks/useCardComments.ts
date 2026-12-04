import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { CommentDto } from '@trello/types';
import type { CreateCommentInput, UpdateCommentInput } from '@trello/validation';
import { getCardDetailQueryKey } from '../../cards/api/cardsApi';
import {
  createCommentRequest,
  deleteCommentRequest,
  getCardCommentsQueryKey,
  listCardCommentsRequest,
  updateCommentRequest,
} from '../api/commentsApi';
import type { DeleteCommentPayload } from '../types';

export interface UseCardCommentsResult {
  comments: CommentDto[];
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetchComments: () => Promise<void>;
  createComment: (input: CreateCommentInput) => Promise<CommentDto>;
  updateComment: (commentId: string, input: UpdateCommentInput) => Promise<CommentDto>;
  deleteComment: (commentId: string) => Promise<DeleteCommentPayload>;
  isCreating: boolean;
  updatingCommentId: string | null;
  deletingCommentId: string | null;
}

export function useCardComments(cardId: string | undefined): UseCardCommentsResult {
  const queryClient = useQueryClient();
  const [updatingCommentId, setUpdatingCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: getCardCommentsQueryKey(cardId),
    queryFn: () => listCardCommentsRequest(cardId!, { page: 1, limit: 100, sortOrder: 'asc' }),
    enabled: Boolean(cardId),
  });

  const invalidateCardComments = async () => {
    await queryClient.invalidateQueries({ queryKey: getCardCommentsQueryKey(cardId) });
    await queryClient.invalidateQueries({ queryKey: getCardDetailQueryKey(cardId) });
  };

  const createMutation = useMutation({
    mutationFn: (input: CreateCommentInput) => createCommentRequest(cardId!, input),
    onSuccess: invalidateCardComments,
  });

  const updateMutation = useMutation({
    mutationFn: ({ commentId, input }: { commentId: string; input: UpdateCommentInput }) =>
      updateCommentRequest(commentId, input),
    onMutate: ({ commentId }) => {
      setUpdatingCommentId(commentId);
    },
    onSettled: () => {
      setUpdatingCommentId(null);
    },
    onSuccess: invalidateCardComments,
  });

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) => deleteCommentRequest(commentId),
    onMutate: (commentId) => {
      setDeletingCommentId(commentId);
    },
    onSettled: () => {
      setDeletingCommentId(null);
    },
    onSuccess: invalidateCardComments,
  });

  return {
    comments: query.data?.items ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ?? null,
    refetchComments: async () => {
      await query.refetch();
    },
    createComment: (input) => createMutation.mutateAsync(input),
    updateComment: (commentId, input) => updateMutation.mutateAsync({ commentId, input }),
    deleteComment: (commentId) => deleteMutation.mutateAsync(commentId),
    isCreating: createMutation.isPending,
    updatingCommentId,
    deletingCommentId,
  };
}
