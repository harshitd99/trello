import { getBoardListsQueryKey } from '../api/listsApi';
import type { DeleteListPayload, List, UpdateListInput } from '../types';
export interface UseBoardListsOptions {
    boardId: string | undefined;
    includeArchived?: boolean;
}
export declare function useBoardLists({ boardId, includeArchived }: UseBoardListsOptions): {
    lists: List[];
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    refetchLists: () => Promise<void>;
    createList: import("@tanstack/react-query").UseMutateAsyncFunction<List, Error, {
        name: string;
        position?: number | undefined;
    }, unknown>;
    updateList: (listId: string, input: UpdateListInput) => Promise<List>;
    reorderLists: import("@tanstack/react-query").UseMutateAsyncFunction<List[], Error, {
        listIds: string[];
    }, {
        previousLists: List[] | undefined;
        queryKey: ReturnType<typeof getBoardListsQueryKey>;
    }>;
    deleteList: import("@tanstack/react-query").UseMutateAsyncFunction<DeleteListPayload, Error, string, unknown>;
    isCreating: boolean;
    isReordering: boolean;
    updatingListId: string | null;
    deletingListId: string | null;
};
//# sourceMappingURL=useBoardLists.d.ts.map