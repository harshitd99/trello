import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import {
  createBoardRequest,
  getBoardDetailQueryKey,
  getBoardsQueryKey,
  getBoardsScopeKey,
  listBoardsRequest,
} from '../api/boardsApi';
import type { BoardSummary, CreateBoardInput, PaginatedResult } from '../types';

export interface UseBoardsOptions {
  organizationId?: string | undefined;
  allowAllOrganizations?: boolean;
  includeArchived?: boolean;
  search?: string;
  limit?: number;
}

export function useBoards({
  organizationId,
  allowAllOrganizations = false,
  includeArchived = false,
  search = '',
  limit = 20,
}: UseBoardsOptions) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [organizationId, includeArchived, search]);

  const trimmedSearch = search.trim();
  const queryParams = {
    ...(organizationId ? { organizationId } : {}),
    includeArchived,
    ...(trimmedSearch.length > 0 ? { search: trimmedSearch } : {}),
    page,
    limit,
    sortOrder: 'desc' as const,
  };

  const boardsQuery = useQuery<PaginatedResult<BoardSummary>, Error>({
    queryKey: getBoardsQueryKey(organizationId, queryParams),
    queryFn: () => listBoardsRequest(queryParams),
    enabled: allowAllOrganizations || Boolean(organizationId),
  });

  const totalPages = boardsQuery.data?.meta.totalPages ?? 0;

  useEffect(() => {
    if (totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const createMutation = useMutation<BoardSummary, Error, CreateBoardInput>({
    mutationFn: (input) => createBoardRequest(input),
    onSuccess: async (created) => {
      queryClient.setQueryData<BoardSummary>(getBoardDetailQueryKey(created.id), created);
      await queryClient.invalidateQueries({
        queryKey: getBoardsScopeKey(created.organizationId),
      });
      await queryClient.invalidateQueries({
        queryKey: getBoardsScopeKey(undefined),
      });
    },
  });

  const refetchBoards = useCallback(async () => {
    await boardsQuery.refetch();
  }, [boardsQuery]);

  return {
    boards: boardsQuery.data?.items ?? [],
    meta: boardsQuery.data?.meta ?? {
      page,
      limit,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
    page,
    setPage,
    isLoading: boardsQuery.isLoading,
    isFetching: boardsQuery.isFetching,
    isError: boardsQuery.isError,
    error: boardsQuery.error ?? null,
    refetchBoards,
    createBoard: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
  };
}
