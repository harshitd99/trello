import type { BoardMemberDto, RemoveBoardMemberPayload, UpdateBoardMemberRoleInput } from '../types';
export interface UseBoardMembersOptions {
    boardId: string | undefined;
    limit?: number;
}
export declare function useBoardMembers({ boardId, limit }: UseBoardMembersOptions): {
    members: BoardMemberDto[];
    meta: import("@trello/types").PaginationMeta;
    page: number;
    setPage: import("react").Dispatch<import("react").SetStateAction<number>>;
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    refetchMembers: () => Promise<void>;
    addMember: import("@tanstack/react-query").UseMutateAsyncFunction<BoardMemberDto, Error, {
        userId: string;
        role: "admin" | "member" | "viewer";
    }, unknown>;
    updateMemberRole: (memberId: string, input: UpdateBoardMemberRoleInput) => Promise<BoardMemberDto>;
    removeMember: import("@tanstack/react-query").UseMutateAsyncFunction<RemoveBoardMemberPayload, Error, string, unknown>;
    isAdding: boolean;
    isUpdatingRole: boolean;
    isRemoving: boolean;
    updatingMemberId: string | null;
    removingMemberId: string | null;
};
//# sourceMappingURL=useBoardMembers.d.ts.map