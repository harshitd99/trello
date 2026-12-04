import type { ActivityDto, PaginatedResult } from '@trello/types';
import type { ListActivityQuery } from '@trello/validation';
export type ActivityScope = 'organization' | 'board' | 'card';
export declare function getActivityQueryKey(scope: ActivityScope, targetId: string | undefined): readonly ["activity", ActivityScope, string];
export declare function listOrganizationActivityRequest(organizationId: string, query?: Partial<ListActivityQuery>): Promise<PaginatedResult<ActivityDto>>;
export declare function listBoardActivityRequest(boardId: string, query?: Partial<ListActivityQuery>): Promise<PaginatedResult<ActivityDto>>;
export declare function listCardActivityRequest(cardId: string, query?: Partial<ListActivityQuery>): Promise<PaginatedResult<ActivityDto>>;
//# sourceMappingURL=activityApi.d.ts.map