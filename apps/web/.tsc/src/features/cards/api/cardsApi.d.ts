import type { Card, CardDetailDto, PaginatedResult } from '@trello/types';
import type { CreateCardInput, ListCardsQuery, MoveCardInput, UpdateCardInput } from '@trello/validation';
import type { DeleteCardPayload } from '../types';
export declare function getBoardCardsScopeKey(boardId: string | undefined): readonly ["board-cards", string];
export declare function getBoardCardsQueryKey(boardId: string | undefined, includeArchived?: boolean): readonly ["board-cards", string, boolean];
export declare function getCardDetailQueryKey(cardId: string | undefined): readonly ["card-detail", string];
export declare function listBoardCardsRequest(boardId: string, query?: Partial<ListCardsQuery>): Promise<PaginatedResult<Card>>;
export declare function getCardRequest(cardId: string): Promise<CardDetailDto>;
export declare function createCardRequest(listId: string, input: CreateCardInput): Promise<Card>;
export declare function updateCardRequest(cardId: string, input: UpdateCardInput): Promise<Card>;
export declare function moveCardRequest(cardId: string, input: MoveCardInput): Promise<Card>;
export declare function deleteCardRequest(cardId: string): Promise<DeleteCardPayload>;
//# sourceMappingURL=cardsApi.d.ts.map