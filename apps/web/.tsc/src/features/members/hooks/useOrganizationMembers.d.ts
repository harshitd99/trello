import type { OrganizationMemberDto, RemoveOrganizationMemberPayload, UpdateOrganizationMemberRoleInput } from '../types';
export interface UseOrganizationMembersOptions {
    organizationId: string | undefined;
    limit?: number;
}
export declare function useOrganizationMembers({ organizationId, limit, }: UseOrganizationMembersOptions): {
    members: OrganizationMemberDto[];
    meta: import("@trello/types").PaginationMeta;
    page: number;
    setPage: import("react").Dispatch<import("react").SetStateAction<number>>;
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    refetchMembers: () => Promise<void>;
    addMember: import("@tanstack/react-query").UseMutateAsyncFunction<OrganizationMemberDto, Error, {
        email: string;
        role: "admin" | "member" | "viewer" | "owner";
    } | {
        userId: string;
        role: "admin" | "member" | "viewer" | "owner";
    }, unknown>;
    updateMemberRole: (memberId: string, input: UpdateOrganizationMemberRoleInput) => Promise<OrganizationMemberDto>;
    removeMember: import("@tanstack/react-query").UseMutateAsyncFunction<RemoveOrganizationMemberPayload, Error, string, unknown>;
    isAdding: boolean;
    isUpdatingRole: boolean;
    isRemoving: boolean;
    updatingMemberId: string | null;
    removingMemberId: string | null;
};
//# sourceMappingURL=useOrganizationMembers.d.ts.map