import type { BoardRole, List, OrganizationRole } from '@trello/types';
import type { CreateListInput, ListListsQuery, ReorderListsInput, UpdateListInput } from '@trello/validation';
export type { BoardRole, CreateListInput, List, ListListsQuery, OrganizationRole, ReorderListsInput, UpdateListInput, };
export interface DeleteListPayload {
    deleted: true;
    id: string;
    boardId: string;
    organizationId: string;
}
export interface ListFormValues {
    name: string;
}
export type ListField = keyof ListFormValues;
export type ListFieldErrors = Partial<Record<ListField, string>>;
//# sourceMappingURL=types.d.ts.map