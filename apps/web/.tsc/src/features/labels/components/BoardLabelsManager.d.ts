import type { CreateLabelInput, Label, UpdateLabelInput } from '../types';
export interface BoardLabelsManagerProps {
    labels: readonly Label[];
    canMutate: boolean;
    isCreating: boolean;
    updatingLabelId: string | null;
    deletingLabelId: string | null;
    selectedLabelFilterId: string;
    onSelectLabelFilter: (labelId: string) => void;
    onCreateLabel: (input: CreateLabelInput) => Promise<Label>;
    onUpdateLabel: (labelId: string, input: UpdateLabelInput) => Promise<Label>;
    onDeleteLabel: (labelId: string) => Promise<unknown>;
}
export declare function BoardLabelsManager({ labels, canMutate, isCreating, updatingLabelId, deletingLabelId, selectedLabelFilterId, onSelectLabelFilter, onCreateLabel, onUpdateLabel, onDeleteLabel, }: BoardLabelsManagerProps): import("react").JSX.Element;
//# sourceMappingURL=BoardLabelsManager.d.ts.map