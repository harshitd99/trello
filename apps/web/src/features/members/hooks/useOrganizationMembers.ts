import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import {
  addOrganizationMemberRequest,
  getOrganizationMembersQueryKey,
  getOrganizationMembersScopeKey,
  listOrganizationMembersRequest,
  removeOrganizationMemberRequest,
  updateOrganizationMemberRoleRequest,
} from '../api/membersApi';
import type {
  AddOrganizationMemberInput,
  OrganizationMemberDto,
  PaginatedResult,
  RemoveOrganizationMemberPayload,
  UpdateOrganizationMemberRoleInput,
} from '../types';

export interface UseOrganizationMembersOptions {
  organizationId: string | undefined;
  limit?: number;
}

export function useOrganizationMembers({
  organizationId,
  limit = 10,
}: UseOrganizationMembersOptions) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [organizationId]);

  const queryParams = { page, limit, sortOrder: 'asc' as const };

  const membersQuery = useQuery<PaginatedResult<OrganizationMemberDto>, Error>({
    queryKey: getOrganizationMembersQueryKey(organizationId, queryParams),
    queryFn: () => listOrganizationMembersRequest(organizationId!, queryParams),
    enabled: Boolean(organizationId),
  });

  const totalPages = membersQuery.data?.meta.totalPages ?? 0;

  useEffect(() => {
    if (totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const addMutation = useMutation<OrganizationMemberDto, Error, AddOrganizationMemberInput>({
    mutationFn: (input) => addOrganizationMemberRequest(organizationId!, input),
    onSuccess: async () => {
      if (organizationId) {
        await queryClient.invalidateQueries({
          queryKey: getOrganizationMembersScopeKey(organizationId),
        });
      }
    },
  });

  const updateRoleMutation = useMutation<
    OrganizationMemberDto,
    Error,
    { memberId: string; input: UpdateOrganizationMemberRoleInput }
  >({
    mutationFn: ({ memberId, input }) =>
      updateOrganizationMemberRoleRequest(organizationId!, memberId, input),
    onSuccess: async () => {
      if (organizationId) {
        await queryClient.invalidateQueries({
          queryKey: getOrganizationMembersScopeKey(organizationId),
        });
      }
    },
  });

  const removeMutation = useMutation<RemoveOrganizationMemberPayload, Error, string>({
    mutationFn: (memberId) => removeOrganizationMemberRequest(organizationId!, memberId),
    onSuccess: async () => {
      if (organizationId) {
        await queryClient.invalidateQueries({
          queryKey: getOrganizationMembersScopeKey(organizationId),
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
    updateMemberRole: (memberId: string, input: UpdateOrganizationMemberRoleInput) =>
      updateRoleMutation.mutateAsync({ memberId, input }),
    removeMember: removeMutation.mutateAsync,
    isAdding: addMutation.isPending,
    isUpdatingRole: updateRoleMutation.isPending,
    isRemoving: removeMutation.isPending,
    updatingMemberId: updateRoleMutation.isPending ? updateRoleMutation.variables?.memberId : null,
    removingMemberId: removeMutation.isPending ? removeMutation.variables : null,
  };
}
