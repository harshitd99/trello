import type { Card, CreateCardInput, DeleteCardPayload, MoveCardInput, UpdateCardInput } from '../types';
export interface UseBoardCardsOptions {
    boardId: string | undefined;
    includeArchived?: boolean;
}
export declare function useBoardCards({ boardId, includeArchived }: UseBoardCardsOptions): {
    cards: Card[];
    isLoading: boolean;
    isFetching: boolean;
    isError: boolean;
    error: Error | null;
    refetchCards: () => Promise<void>;
    createCard: (listId: string, input: CreateCardInput) => Promise<Card>;
    updateCard: (cardId: string, input: UpdateCardInput) => Promise<Card>;
    moveCard: (cardId: string, input: MoveCardInput) => Promise<Card>;
    deleteCard: import("@tanstack/react-query").UseMutateAsyncFunction<DeleteCardPayload, Error, string, unknown>;
    creatingListId: string | null;
    updatingCardId: string | null;
    movingCardId: string | null;
    deletingCardId: string | null;
};
//# sourceMappingURL=useBoardCards.d.ts.map