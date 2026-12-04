import type { Card, CreateCardInput } from '../types';
export interface CreateCardFormProps {
    listId: string;
    isSubmitting: boolean;
    onCreateCard: (listId: string, input: CreateCardInput) => Promise<Card>;
    onCreated?: (card: Card) => void;
    onCancel?: () => void;
}
export declare function CreateCardForm({ listId, isSubmitting, onCreateCard, onCreated, onCancel, }: CreateCardFormProps): import("react").JSX.Element;
//# sourceMappingURL=CreateCardForm.d.ts.map