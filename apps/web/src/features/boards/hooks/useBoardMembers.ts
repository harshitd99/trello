import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import {
  addBoardMemberRequest,
  getBoardMembersQueryKey,
  getBoardMembersScopeKey,
  listBoardMembersRequest,
  removeBoardMemberRequest,
  updateBoardMemberRoleRequest,
} from '../api/boardsApi';
import type {
  AddBoardMemberInput,
  BoardMemberDto,
  PaginatedResult,
  RemoveBoardMemberPayload,
  UpdateBoardMemberRoleInput,
} from '../types';

export interface UseBoardMembersOptions {
  boardId: string | undefined;
  limit?: number;
}

export function useBoardMembers({ boardId, limit = 10 }: UseBoardMembersOptions) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [boardId]);

  const queryParams = { page, limit, sortOrder: 'asc' as const };

  const membersQuery = useQuery<PaginatedResult<BoardMemberDto>, Error>({
    queryKey: getBoardMembersQueryKey(boardId, queryParams),
    queryFn: () => listBoardMembersRequest(boardId!, queryParams),
    enabled: Boolean(boardId),
  });

  const totalPages = membersQuery.data?.meta.totalPages ?? 0;

  useEffect(() => {
    if (totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const addMutation = useMutation<BoardMemberDto, Error, AddBoardMemberInput>({
    mutationFn: (input) => addBoardMemberRequest(boardId!, input),
    onSuccess: async () => {
      if (boardId) {
        await queryClient.invalidateQueries({
          queryKey: getBoardMembersScopeKey(boardId),
        });
      }
    },
  });

  const updateRoleMutation = useMutation<
    BoardMemberDto,
    Error,
    { memberId: string; input: UpdateBoardMemberRoleInput }
  >({
    mutationFn: ({ memberId, input }) => updateBoardMemberRoleRequest(boardId!, memberId, input),
    onSuccess: async () => {
      if (boardId) {
        await queryClient.invalidateQueries({
          queryKey: getBoardMembersScopeKey(boardId),
        });
      }
    },
  });

  const removeMutation = useMutation<RemoveBoardMemberPayload, Error, string>({
    mutationFn: (memberId) => removeBoardMemberRequest(boardId!, memberId),
    onSuccess: async () => {
      if (boardId) {
        await queryClient.invalidateQueries({
          queryKey: getBoardMembersScopeKey(boardId),
        });
      }
    },
  });

  const refetchMembers = useCallback(async () => {
    await membersQuery.refetch();
  }, [membersQuery]);

  return {
    members: membersQuery.data?.items ?? [],
    meta: membersQuery.data?.meta ?? {
      page,
      limit,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
    page,
    setPage,
    isLoading: membersQuery.isLoading,
    isFetching: membersQuery.isFetching,
    isError: membersQuery.isError,
    error: membersQuery.error ?? null,
    refetchMembers,
    addMember: addMutation.mutateAsync,
    updateMemberRole: (memberId: string, input: UpdateBoardMemberRoleInput) =>
      updateRoleMutation.mutateAsync({ memberId, input }),
    removeMember: removeMutation.mutateAsync,
    isAdding: addMutation.isPending,
    isUpdatingRole: updateRoleMutation.isPending,
    isRemoving: removeMutation.isPending,
    updatingMemberId: updateRoleMutation.isPending ? updateRoleMutation.variables?.memberId : null,
    removingMemberId: removeMutation.isPending ? removeMutation.variables : null,
  };
}
