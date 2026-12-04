import type { List } from '@trello/types';
import type { CreateListInput, ListListsQuery, ReorderListsInput, UpdateListInput } from '@trello/validation';
import type { DeleteListPayload } from '../types';
export declare function getBoardListsScopeKey(boardId: string | undefined): readonly ["board-lists", string];
export declare function getBoardListsQueryKey(boardId: string | undefined, includeArchived?: boolean): readonly ["board-lists", string, boolean];
export declare function listBoardListsRequest(boardId: string, query?: ListListsQuery): Promise<List[]>;
export declare function createListRequest(boardId: string, input: CreateListInput): Promise<List>;
export declare function updateListRequest(listId: string, input: UpdateListInput): Promise<List>;
export declare function reorderListsRequest(boardId: string, input: ReorderListsInput): Promise<List[]>;
export declare function deleteListRequest(listId: string): Promise<DeleteListPayload>;
//# sourceMappingURL=listsApi.d.ts.map