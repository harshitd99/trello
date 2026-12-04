import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  createListRequest,
  deleteListRequest,
  getBoardListsQueryKey,
  getBoardListsScopeKey,
  listBoardListsRequest,
  reorderListsRequest,
  updateListRequest,
} from '../api/listsApi';
import type {
  CreateListInput,
  DeleteListPayload,
  List,
  ReorderListsInput,
  UpdateListInput,
} from '../types';

export interface UseBoardListsOptions {
  boardId: string | undefined;
  includeArchived?: boolean;
}

export function useBoardLists({ boardId, includeArchived = false }: UseBoardListsOptions) {
  const queryClient = useQueryClient();

  const listsQuery = useQuery<List[], Error>({
    queryKey: getBoardListsQueryKey(boardId, includeArchived),
    queryFn: () => listBoardListsRequest(boardId!, { includeArchived }),
    enabled: Boolean(boardId),
  });

  const createMutation = useMutation<List, Error, CreateListInput>({
    mutationFn: (input) => createListRequest(boardId!, input),
    onSuccess: async () => {
      if (boardId) {
        await queryClient.invalidateQueries({ queryKey: getBoardListsScopeKey(boardId) });
      }
    },
  });

  const updateMutation = useMutation<List, Error, { listId: string; input: UpdateListInput }>({
    mutationFn: ({ listId, input }) => updateListRequest(listId, input),
    onSuccess: async () => {
      if (boardId) {
        await queryClient.invalidateQueries({ queryKey: getBoardListsScopeKey(boardId) });
      }
    },
  });

  const reorderMutation = useMutation<
    List[],
    Error,
    ReorderListsInput,
    { previousLists: List[] | undefined; queryKey: ReturnType<typeof getBoardListsQueryKey> }
  >({
    mutationFn: (input) => reorderListsRequest(boardId!, input),
    onMutate: async (input) => {
      const queryKey = getBoardListsQueryKey(boardId, includeArchived);
      await queryClient.cancelQueries({ queryKey: getBoardListsScopeKey(boardId) });
      const previousLists = queryClient.getQueryData<List[]>(queryKey);
      if (previousLists) {
        const positionById = new Map(input.listIds.map((id, idx) => [id, idx]));
        const optimistic = [...previousLists].sort((a, b) => {
          const posA = positionById.get(a.id) ?? Number.MAX_SAFE_INTEGER;
          const posB = positionById.get(b.id) ?? Number.MAX_SAFE_INTEGER;
          return posA - posB;
        });
        queryClient.setQueryData<List[]>(queryKey, optimistic);
      }
      return { previousLists, queryKey };
    },
    onError: (_error, _variables, context) => {
      if (context?.previousLists) {
        queryClient.setQueryData<List[]>(context.queryKey, context.previousLists);
      }
    },
    onSuccess: async (reordered) => {
      if (boardId) {
        queryClient.setQueryData<List[]>(getBoardListsQueryKey(boardId, false), reordered);
        await queryClient.invalidateQueries({ queryKey: getBoardListsScopeKey(boardId) });
      }
    },
  });

  const deleteMutation = useMutation<DeleteListPayload, Error, string>({
    mutationFn: (listId) => deleteListRequest(listId),
    onSuccess: async () => {
      if (boardId) {
        await queryClient.invalidateQueries({ queryKey: getBoardListsScopeKey(boardId) });
      }
    },
  });

  const refetchLists = useCallback(async () => {
    await listsQuery.refetch();
  }, [listsQuery]);

  return {
    lists: listsQuery.data ?? [],
    isLoading: listsQuery.isLoading,
    isFetching: listsQuery.isFetching,
    isError: listsQuery.isError,
    error: listsQuery.error ?? null,
    refetchLists,
    createList: createMutation.mutateAsync,
    updateList: (listId: string, input: UpdateListInput) =>
      updateMutation.mutateAsync({ listId, input }),
    reorderLists: reorderMutation.mutateAsync,
    deleteList: deleteMutation.mutateAsync,
    isCreating: createMutation.isPending,
    isReordering: reorderMutation.isPending,
    updatingListId: updateMutation.isPending ? updateMutation.variables?.listId : null,
    deletingListId: deleteMutation.isPending ? deleteMutation.variables : null,
  };
}
