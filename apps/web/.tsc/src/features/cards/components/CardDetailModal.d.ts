import type { BoardRole, Label, List } from '@trello/types';
import type { Card, DeleteCardPayload, MoveCardInput, UpdateCardInput } from '../types';
export interface CardDetailModalProps {
    card: Card;
    lists: readonly List[];
    cardsByList: ReadonlyMap<string, readonly Card[]>;
    boardLabels?: readonly Label[];
    boardRole?: BoardRole;
    organizationId: string | undefined;
    canMutate: boolean;
    isUpdating: boolean;
    isMoving: boolean;
    isDeleting: boolean;
    togglingLabelId?: string | null;
    onUpdateCard: (cardId: string, input: UpdateCardInput) => Promise<Card>;
    onMoveCard: (cardId: string, input: MoveCardInput) => Promise<Card>;
    onDeleteCard: (cardId: string) => Promise<DeleteCardPayload>;
    onAssignLabel?: (cardId: string, labelId: string) => Promise<Card>;
    onRemoveLabel?: (cardId: string, labelId: string) => Promise<Card>;
    onRefetchBoardCards?: () => Promise<void>;
    onClose: () => void;
}
export declare function CardDetailModal({ card, lists, cardsByList, boardLabels, boardRole, organizationId, canMutate, isUpdating, isMoving, isDeleting, togglingLabelId, onUpdateCard, onMoveCard, onDeleteCard, onAssignLabel, onRemoveLabel, onRefetchBoardCards, onClose, }: CardDetailModalProps): import("react").JSX.Element;
//# sourceMappingURL=CardDetailModal.d.ts.map