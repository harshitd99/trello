import type { Label, UserSummary } from '@trello/types';
import type { Card } from '../types';
export interface CardItemProps {
    card: Card;
    labelMap?: ReadonlyMap<string, Label>;
    memberMap?: ReadonlyMap<string, UserSummary>;
    canDrag?: boolean;
    onOpen: (card: Card) => void;
    onDragStartCard?: (cardId: string) => void;
    onDragEndCard?: () => void;
    onDropOnCard?: (targetCard: Card) => void;
}
export declare function CardItem({ card, labelMap, memberMap, canDrag, onOpen, onDragStartCard, onDragEndCard, onDropOnCard, }: CardItemProps): import("react").JSX.Element;
//# sourceMappingURL=CardItem.d.ts.map