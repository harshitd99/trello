import type { BoardSummary } from '../types';
export interface UseBoardsOptions {
    organizationId?: string | undefined;
    allowAllOrganizations?: boolean;
    includeArchived?: boolean;
    search?: string;
    limit?: number;
}
export declare function useBoards({ organizationId, allowAllOrganizations, includeArchived, search, limit, }: UseBoardsOptions): {
    boards: BoardSummary[];
    meta: import("@trello/types").PaginationMeta;
    page: number;
    setPage: import("react").Dispatch<import("react").SetStateAction<number>>;
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    refetchBoards: () => Promise<void>;
    createBoard: import("@tanstack/react-query").UseMutateAsyncFunction<BoardSummary, Error, {
        organizationId: string;
        name: string;
        description?: string | undefined;
    }, unknown>;
    isCreating: boolean;
};
//# sourceMappingURL=useBoards.d.ts.map