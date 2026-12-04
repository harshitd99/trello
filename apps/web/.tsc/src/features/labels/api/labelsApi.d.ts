import type { Card, Label, PaginatedResult } from '@trello/types';
import type { CreateLabelInput, ListLabelsQuery, UpdateLabelInput } from '@trello/validation';
import type { DeleteLabelPayload } from '../types';
export declare function getBoardLabelsQueryKey(boardId: string | undefined): readonly ["board-labels", string];
export declare function listBoardLabelsRequest(boardId: string, query?: Partial<ListLabelsQuery>): Promise<PaginatedResult<Label>>;
export declare function createLabelRequest(boardId: string, input: CreateLabelInput): Promise<Label>;
export declare function updateLabelRequest(labelId: string, input: UpdateLabelInput): Promise<Label>;
export declare function deleteLabelRequest(labelId: string): Promise<DeleteLabelPayload>;
export declare function assignLabelToCardRequest(cardId: string, labelId: string): Promise<Card>;
export declare function removeLabelFromCardRequest(cardId: string, labelId: string): Promise<Card>;
//# sourceMappingURL=labelsApi.d.ts.map