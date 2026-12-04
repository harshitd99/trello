import type { Label } from '../types';
export interface CardLabelPickerProps {
    cardId: string;
    selectedLabelIds: readonly string[];
    boardLabels: readonly Label[];
    canMutate: boolean;
    togglingLabelId: string | null;
    onAssignLabel: (cardId: string, labelId: string) => Promise<unknown>;
    onRemoveLabel: (cardId: string, labelId: string) => Promise<unknown>;
    onAfterChange?: () => Promise<void>;
}
export declare function CardLabelPicker({ cardId, selectedLabelIds, boardLabels, canMutate, togglingLabelId, onAssignLabel, onRemoveLabel, onAfterChange, }: CardLabelPickerProps): import("react").JSX.Element;
//# sourceMappingURL=CardLabelPicker.d.ts.map