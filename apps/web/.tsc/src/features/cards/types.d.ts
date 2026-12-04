import type { BoardRole, Card, CardDetailDto, OrganizationMemberDto, OrganizationRole, PaginatedResult, UserSummary } from '@trello/types';
import type { CreateCardInput, ListCardsQuery, MoveCardInput, UpdateCardInput } from '@trello/validation';
export type { BoardRole, Card, CardDetailDto, CreateCardInput, ListCardsQuery, MoveCardInput, OrganizationMemberDto, OrganizationRole, PaginatedResult, UpdateCardInput, UserSummary, };
export interface DeleteCardPayload {
    deleted: true;
    id: string;
    listId: string;
    boardId: string;
    organizationId: string;
}
export interface CreateCardFormValues {
    title: string;
}
export type CreateCardField = keyof CreateCardFormValues;
export type CreateCardFieldErrors = Partial<Record<CreateCardField, string>>;
export interface EditCardFormValues {
    title: string;
    description: string;
    dueDate: string;
}
export type EditCardField = keyof EditCardFormValues;
export type EditCardFieldErrors = Partial<Record<EditCardField, string>>;
//# sourceMappingURL=types.d.ts.map