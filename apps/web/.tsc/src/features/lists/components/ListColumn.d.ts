import type { Label, UserSummary } from '@trello/types';
import { type Card, type CreateCardInput } from '../../cards';
import type { DeleteListPayload, List, UpdateListInput } from '../types';
export interface ListColumnProps {
    list: List;
    cards?: readonly Card[];
    labelMap?: ReadonlyMap<string, Label>;
    memberMap?: ReadonlyMap<string, UserSummary>;
    isLoadingCards?: boolean;
    isCreatingCard?: boolean;
    activeIndex: number;
    activeCount: number;
    canMutate: boolean;
    isUpdating: boolean;
    isDeleting: boolean;
    isReordering: boolean;
    onUpdateList: (listId: string, input: UpdateListInput) => Promise<List>;
    onDeleteList: (listId: string) => Promise<DeleteListPayload>;
    onCreateCard?: (listId: string, input: CreateCardInput) => Promise<Card>;
    onOpenCard?: (card: Card) => void;
    onMoveLeft?: () => void;
    onMoveRight?: () => void;
    onDragStartList?: (listId: string) => void;
    onDropOnList?: (targetListId: string) => void;
    onDragStartCard?: (cardId: string) => void;
    onDragEndCard?: () => void;
    onDropOnCard?: (targetCard: Card) => void;
}
export declare function ListColumn({ list, cards, labelMap, memberMap, isLoadingCards, isCreatingCard, activeIndex, activeCount, canMutate, isUpdating, isDeleting, isReordering, onUpdateList, onDeleteList, onCreateCard, onOpenCard, onMoveLeft, onMoveRight, onDragStartList, onDropOnList, onDragStartCard, onDragEndCard, onDropOnCard, }: ListColumnProps): import("react").JSX.Element;
//# sourceMappingURL=ListColumn.d.ts.map