import type { BoardMemberDto, BoardSummary, PaginatedResult } from '@trello/types';
import type { AddBoardMemberInput, CreateBoardInput, ListBoardMembersQuery, ListBoardsQuery, UpdateBoardInput, UpdateBoardMemberRoleInput } from '@trello/validation';
import type { DeleteBoardPayload, RemoveBoardMemberPayload } from '../types';
export declare function getBoardsScopeKey(organizationId: string | undefined): readonly ["boards", string];
export declare function getBoardsQueryKey(organizationId: string | undefined, query?: Partial<ListBoardsQuery>): readonly ["boards", string, number, number, boolean, string, "asc" | "desc"];
export declare function getBoardDetailQueryKey(boardId: string | undefined): readonly ["board", string];
export declare function getBoardMembersScopeKey(boardId: string | undefined): readonly ["board-members", string];
export declare function getBoardMembersQueryKey(boardId: string | undefined, query?: Partial<ListBoardMembersQuery>): readonly ["board-members", string, number, number, "asc" | "desc"];
export declare function listBoardsRequest(query?: Partial<ListBoardsQuery>): Promise<PaginatedResult<BoardSummary>>;
export declare function createBoardRequest(input: CreateBoardInput): Promise<BoardSummary>;
export declare function getBoardRequest(boardId: string): Promise<BoardSummary>;
export declare function updateBoardRequest(boardId: string, input: UpdateBoardInput): Promise<BoardSummary>;
export declare function deleteBoardRequest(boardId: string): Promise<DeleteBoardPayload>;
export declare function listBoardMembersRequest(boardId: string, query?: Partial<ListBoardMembersQuery>): Promise<PaginatedResult<BoardMemberDto>>;
export declare function addBoardMemberRequest(boardId: string, input: AddBoardMemberInput): Promise<BoardMemberDto>;
export declare function updateBoardMemberRoleRequest(boardId: string, memberId: string, input: UpdateBoardMemberRoleInput): Promise<BoardMemberDto>;
export declare function removeBoardMemberRequest(boardId: string, memberId: string): Promise<RemoveBoardMemberPayload>;
//# sourceMappingURL=boardsApi.d.ts.map