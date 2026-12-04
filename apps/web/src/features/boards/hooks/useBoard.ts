import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  deleteBoardRequest,
  getBoardDetailQueryKey,
  getBoardRequest,
  getBoardsScopeKey,
  updateBoardRequest,
} from '../api/boardsApi';
import type { BoardSummary, DeleteBoardPayload, UpdateBoardInput } from '../types';

export function useBoard(boardId: string | undefined) {
  const queryClient = useQueryClient();

  const boardQuery = useQuery<BoardSummary, Error>({
    queryKey: getBoardDetailQueryKey(boardId),
    queryFn: () => getBoardRequest(boardId!),
    enabled: Boolean(boardId),
  });

  const updateMutation = useMutation<BoardSummary, Error, UpdateBoardInput>({
    mutationFn: (input) => updateBoardRequest(boardId!, input),
    onSuccess: async (updated) => {
      queryClient.setQueryData<BoardSummary>(getBoardDetailQueryKey(updated.id), updated);
      await queryClient.invalidateQueries({
        queryKey: getBoardsScopeKey(updated.organizationId),
      });
    },
  });

  const deleteMutation = useMutation<DeleteBoardPayload, Error, void>({
    mutationFn: () => deleteBoardRequest(boardId!),
    onSuccess: async () => {
      const existing = queryClient.getQueryData<BoardSummary>(getBoardDetailQueryKey(boardId));
      queryClient.removeQueries({ queryKey: getBoardDetailQueryKey(boardId) });
      if (existing?.organizationId) {
        await queryClient.invalidateQueries({
          queryKey: getBoardsScopeKey(existing.organizationId),
        });
      } else {
        await queryClient.invalidateQueries({ queryKey: ['boards'] });
      }
    },
  });

  const refetchBoard = useCallback(async () => {
    await boardQuery.refetch();
  }, [boardQuery]);

  return {
    board: boardQuery.data ?? null,
    isLoading: boardQuery.isLoading,
    isFetching: boardQuery.isFetching,
    isError: boardQuery.isError,
    error: boardQuery.error ?? null,
    refetchBoard,
    updateBoard: updateMutation.mutateAsync,
    deleteBoard: deleteMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
}
