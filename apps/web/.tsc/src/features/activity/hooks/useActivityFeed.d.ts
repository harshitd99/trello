import type { ActivityDto } from '@trello/types';
import { type ActivityScope } from '../api/activityApi';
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
export declare function useActivityFeed(scope: ActivityScope, targetId: string | undefined, initialLimit?: number): UseActivityFeedResult;
//# sourceMappingURL=useActivityFeed.d.ts.map