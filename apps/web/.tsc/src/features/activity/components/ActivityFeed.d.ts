import type { ActivityScope } from '../api/activityApi';
export interface ActivityFeedProps {
    scope: ActivityScope;
    targetId: string | undefined;
    title?: string;
    compact?: boolean;
}
export declare function ActivityFeed({ scope, targetId, title, compact, }: ActivityFeedProps): import("react").JSX.Element;
//# sourceMappingURL=ActivityFeed.d.ts.map