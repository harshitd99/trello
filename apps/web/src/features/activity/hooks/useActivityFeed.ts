import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ActivityDto } from '@trello/types';
import {
  getActivityQueryKey,
  listBoardActivityRequest,
  listCardActivityRequest,
  listOrganizationActivityRequest,
  type ActivityScope,
} from '../api/activityApi';

export interface UseActivityFeedResult {
  activities: ActivityDto[];
  total: number;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  limit: number;
  hasMore: boolean;
  loadMore: () => void;
  refetch: () => Promise<void>;
}

export function useActivityFeed(
  scope: ActivityScope,
  targetId: string | undefined,
  initialLimit = 25,
): UseActivityFeedResult {
  const [limit, setLimit] = useState(initialLimit);

  const query = useQuery({
    queryKey: [...getActivityQueryKey(scope, targetId), limit],
    queryFn: async () => {
      const params = { page: 1, limit, sortOrder: 'desc' as const };
      if (scope === 'organization') {
        return listOrganizationActivityRequest(targetId!, params);
      }
      if (scope === 'board') {
        return listBoardActivityRequest(targetId!, params);
      }
      return listCardActivityRequest(targetId!, params);
    },
    enabled: Boolean(targetId),
  });

  const items = query.data?.items ?? [];
  const total = query.data?.meta.total ?? items.length;

  return {
    activities: items,
    total,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ?? null,
    limit,
    hasMore: items.length < total,
    loadMore: () => setLimit((prev) => Math.min(prev + 25, 100)),
    refetch: async () => {
      await query.refetch();
    },
  };
}
