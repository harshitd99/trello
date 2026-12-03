import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../../auth';
import {
  createOrganizationRequest,
  deleteOrganizationRequest,
  getOrganizationsQueryKey,
  listOrganizationsRequest,
  updateOrganizationRequest,
} from '../api/organizationsApi';
import { OrganizationContext } from '../context/OrganizationContext';
import type {
  CreateOrganizationInput,
  DeleteOrganizationPayload,
  OrganizationContextValue,
  OrganizationSummary,
  PaginatedResult,
  UpdateOrganizationInput,
} from '../types';

export interface OrganizationProviderProps {
  children: ReactNode;
}

const STORAGE_KEY_PREFIX = 'trello:selectedOrganizationId:';

function getStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

function readStoredOrganizationId(userId: string): string | null {
  try {
    const value = window.localStorage.getItem(getStorageKey(userId));
    return value && value.trim().length > 0 ? value.trim() : null;
  } catch {
    return null;
  }
}

function writeStoredOrganizationId(userId: string, organizationId: string | null): void {
  try {
    const key = getStorageKey(userId);
    if (organizationId) {
      window.localStorage.setItem(key, organizationId);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
}

export function OrganizationProvider({ children }: OrganizationProviderProps) {
  const { user, status } = useAuth();
  const queryClient = useQueryClient();
  const userId = status === 'authenticated' && user ? user.id : undefined;

  const [selectedOrganizationId, setSelectedOrganizationId] = useState<string | null>(() =>
    userId ? readStoredOrganizationId(userId) : null,
  );
  const [staleSelectionNotice, setStaleSelectionNotice] = useState<string | null>(null);

  // Reset or reload user-scoped organization selection whenever the authenticated user changes.
  useEffect(() => {
    setStaleSelectionNotice(null);
    if (!userId) {
      setSelectedOrganizationId(null);
      return;
    }
    setSelectedOrganizationId(readStoredOrganizationId(userId));
  }, [userId]);

  const organizationsQuery = useQuery<PaginatedResult<OrganizationSummary>, Error>({
    queryKey: getOrganizationsQueryKey(userId),
    queryFn: () => listOrganizationsRequest({ page: 1, limit: 50 }),
    enabled: Boolean(userId),
  });

  const organizations = useMemo(
    () => organizationsQuery.data?.items ?? [],
    [organizationsQuery.data],
  );

  // Reconcile selected organization against authoritative server membership list.
  useEffect(() => {
    if (!userId || !organizationsQuery.isSuccess) {
      return;
    }

    if (organizations.length === 0) {
      if (selectedOrganizationId !== null) {
        setSelectedOrganizationId(null);
        writeStoredOrganizationId(userId, null);
        setStaleSelectionNotice('Your previously selected organization is no longer available.');
      }
      return;
    }

    const stillMember =
      selectedOrganizationId !== null &&
      organizations.some((org) => org.id === selectedOrganizationId);

    if (!stillMember) {
      const hadStaleSelection = selectedOrganizationId !== null;
      const fallbackId = organizations[0]?.id ?? null;
      setSelectedOrganizationId(fallbackId);
      writeStoredOrganizationId(userId, fallbackId);
      if (hadStaleSelection) {
        setStaleSelectionNotice(
          'Your previously selected organization is no longer available. Switched to an active workspace.',
        );
      }
    }
  }, [organizations, organizationsQuery.isSuccess, selectedOrganizationId, userId]);

  const selectOrganization = useCallback(
    (organizationId: string | null) => {
      setStaleSelectionNotice(null);
      if (!userId) {
        setSelectedOrganizationId(null);
        return;
      }

      if (organizationId === null) {
        setSelectedOrganizationId(null);
        writeStoredOrganizationId(userId, null);
        return;
      }

      const exists = organizations.some((org) => org.id === organizationId);
      if (!exists) {
        setStaleSelectionNotice('Selected organization is not in your active workspaces.');
        return;
      }

      setSelectedOrganizationId(organizationId);
      writeStoredOrganizationId(userId, organizationId);
    },
    [organizations, userId],
  );

  const createMutation = useMutation<OrganizationSummary, Error, CreateOrganizationInput>({
    mutationFn: (input) => createOrganizationRequest(input),
    onSuccess: async (created) => {
      setStaleSelectionNotice(null);
      if (userId) {
        queryClient.setQueryData<PaginatedResult<OrganizationSummary>>(
          getOrganizationsQueryKey(userId),
          (previous) => {
            if (!previous) {
              return {
                items: [created],
                meta: {
                  page: 1,
                  limit: 50,
                  total: 1,
                  totalPages: 1,
                  hasNextPage: false,
                  hasPreviousPage: false,
                },
              };
            }
            const deduped = previous.items.filter((item) => item.id !== created.id);
            return {
              ...previous,
              items: [created, ...deduped],
              meta: {
                ...previous.meta,
                total: deduped.length + 1,
              },
            };
          },
        );
        setSelectedOrganizationId(created.id);
        writeStoredOrganizationId(userId, created.id);
        await queryClient.invalidateQueries({ queryKey: getOrganizationsQueryKey(userId) });
      }
    },
  });

  const updateMutation = useMutation<
    OrganizationSummary,
    Error,
    { organizationId: string; input: UpdateOrganizationInput }
  >({
    mutationFn: ({ organizationId, input }) => updateOrganizationRequest(organizationId, input),
    onSuccess: async (updated) => {
      if (userId) {
        queryClient.setQueryData<PaginatedResult<OrganizationSummary>>(
          getOrganizationsQueryKey(userId),
          (previous) => {
            if (!previous) {
              return previous;
            }
            return {
              ...previous,
              items: previous.items.map((item) => (item.id === updated.id ? updated : item)),
            };
          },
        );
        await queryClient.invalidateQueries({ queryKey: getOrganizationsQueryKey(userId) });
      }
    },
  });

  const deleteMutation = useMutation<DeleteOrganizationPayload, Error, string>({
    mutationFn: (organizationId) => deleteOrganizationRequest(organizationId),
    onSuccess: async (deleted) => {
      if (userId) {
        let nextSelectedId: string | null = selectedOrganizationId;
        queryClient.setQueryData<PaginatedResult<OrganizationSummary>>(
          getOrganizationsQueryKey(userId),
          (previous) => {
            if (!previous) {
              return previous;
            }
            const remaining = previous.items.filter((item) => item.id !== deleted.id);
            if (selectedOrganizationId === deleted.id) {
              nextSelectedId = remaining[0]?.id ?? null;
            }
            return {
              ...previous,
              items: remaining,
              meta: {
                ...previous.meta,
                total: remaining.length,
              },
            };
          },
        );
        if (selectedOrganizationId === deleted.id) {
          setSelectedOrganizationId(nextSelectedId);
          writeStoredOrganizationId(userId, nextSelectedId);
        }
        await queryClient.invalidateQueries({ queryKey: getOrganizationsQueryKey(userId) });
      }
    },
  });

  const selectedOrganization = useMemo(
    () => organizations.find((org) => org.id === selectedOrganizationId) ?? null,
    [organizations, selectedOrganizationId],
  );

  const refetchOrganizations = useCallback(async () => {
    await organizationsQuery.refetch();
  }, [organizationsQuery]);

  const dismissStaleSelectionNotice = useCallback(() => {
    setStaleSelectionNotice(null);
  }, []);

  const value = useMemo<OrganizationContextValue>(
    () => ({
      organizations,
      selectedOrganization,
      selectedOrganizationId: selectedOrganization?.id ?? null,
      isLoading: organizationsQuery.isLoading,
      isFetching: organizationsQuery.isFetching,
      isError: organizationsQuery.isError,
      error: organizationsQuery.error,
      staleSelectionNotice,
      dismissStaleSelectionNotice,
      selectOrganization,
      refetchOrganizations,
      createOrganization: (input) => createMutation.mutateAsync(input),
      updateOrganization: (organizationId, input) =>
        updateMutation.mutateAsync({ organizationId, input }),
      deleteOrganization: (organizationId) => deleteMutation.mutateAsync(organizationId),
      isCreating: createMutation.isPending,
      isUpdating: updateMutation.isPending,
      isDeleting: deleteMutation.isPending,
    }),
    [
      organizations,
      selectedOrganization,
      organizationsQuery.isLoading,
      organizationsQuery.isFetching,
      organizationsQuery.isError,
      organizationsQuery.error,
      staleSelectionNotice,
      dismissStaleSelectionNotice,
      selectOrganization,
      refetchOrganizations,
      createMutation,
      updateMutation,
      deleteMutation,
    ],
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}
