import type { BoardSummary, DeleteBoardPayload } from '../types';
export declare function useBoard(boardId: string | undefined): {
    board: BoardSummary | null;
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    refetchBoard: () => Promise<void>;
    updateBoard: import("@tanstack/react-query").UseMutateAsyncFunction<BoardSummary, Error, {
        name?: string | undefined;
        description?: string | undefined;
        isArchived?: boolean | undefined;
    }, unknown>;
    deleteBoard: import("@tanstack/react-query").UseMutateAsyncFunction<DeleteBoardPayload, Error, void, unknown>;
    isUpdating: boolean;
    isDeleting: boolean;
};
//# sourceMappingURL=useBoard.d.ts.map