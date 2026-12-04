export type { Label } from '@trello/types';
export type { CreateLabelInput, ListLabelsQuery, UpdateLabelInput } from '@trello/validation';
export interface DeleteLabelPayload {
    deleted: true;
    id: string;
    boardId: string;
    organizationId: string;
    detachedCardsCount: number;
}
//# sourceMappingURL=types.d.ts.map