import type { Card, Label } from '@trello/types';
import type { CreateLabelInput, UpdateLabelInput } from '@trello/validation';
import type { DeleteLabelPayload } from '../types';
export interface UseBoardLabelsResult {
    labels: Label[];
    labelMap: ReadonlyMap<string, Label>;
    isLoading: boolean;
    isError: boolean;
    error: Error | null;
    refetchLabels: () => Promise<void>;
    createLabel: (input: CreateLabelInput) => Promise<Label>;
    updateLabel: (labelId: string, input: UpdateLabelInput) => Promise<Label>;
    deleteLabel: (labelId: string) => Promise<DeleteLabelPayload>;
    assignLabelToCard: (cardId: string, labelId: string) => Promise<Card>;
    removeLabelFromCard: (cardId: string, labelId: string) => Promise<Card>;
    isCreating: boolean;
    updatingLabelId: string | null;
    deletingLabelId: string | null;
    togglingCardLabelId: string | null;
}
export declare function useBoardLabels(boardId: string | undefined): UseBoardLabelsResult;
//# sourceMappingURL=useBoardLabels.d.ts.map