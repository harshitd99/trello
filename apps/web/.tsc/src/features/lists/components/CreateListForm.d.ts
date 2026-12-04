import type { CreateListInput, List } from '../types';
export interface CreateListFormProps {
    isSubmitting: boolean;
    onCreateList: (input: CreateListInput) => Promise<List>;
    onCreated?: (list: List) => void;
    onCancel?: () => void;
}
export declare function CreateListForm({ isSubmitting, onCreateList, onCreated, onCancel, }: CreateListFormProps): import("react").JSX.Element;
//# sourceMappingURL=CreateListForm.d.ts.map