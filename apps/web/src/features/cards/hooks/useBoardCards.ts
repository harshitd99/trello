import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  createCardRequest,
  deleteCardRequest,
  getBoardCardsQueryKey,
  getBoardCardsScopeKey,
  getCardDetailQueryKey,
  listBoardCardsRequest,
  moveCardRequest,
  updateCardRequest,
} from '../api/cardsApi';
import type {
  Card,
  CreateCardInput,
  DeleteCardPayload,
  MoveCardInput,
  PaginatedResult,
  UpdateCardInput,
} from '../types';

export interface UseBoardCardsOptions {
  boardId: string | undefined;
  includeArchived?: boolean;
}

export function useBoardCards({ boardId, includeArchived = false }: UseBoardCardsOptions) {
  const queryClient = useQueryClient();

  const cardsQuery = useQuery<PaginatedResult<Card>, Error>({
    queryKey: getBoardCardsQueryKey(boardId, includeArchived),
    queryFn: () =>
      listBoardCardsRequest(boardId!, {
        page: 1,
        limit: 100,
        includeArchived,
        sortOrder: 'asc',
      }),
    enabled: Boolean(boardId),
  });

  const invalidateCards = async (cardId?: string) => {
    if (boardId) {
      await queryClient.invalidateQueries({ queryKey: getBoardCardsScopeKey(boardId) });
    }
    if (cardId) {
      await queryClient.invalidateQueries({ queryKey: getCardDetailQueryKey(cardId) });
    }
  };

  const createMutation = useMutation<Card, Error, { listId: string; input: CreateCardInput }>({
    mutationFn: ({ listId, input }) => createCardRequest(listId, input),
    onSuccess: async (created) => {
      await invalidateCards(created.id);
    },
  });

  const updateMutation = useMutation<Card, Error, { cardId: string; input: UpdateCardInput }>({
    mutationFn: ({ cardId, input }) => updateCardRequest(cardId, input),
    onSuccess: async (updated) => {
      await invalidateCards(updated.id);
    },
  });

  const moveMutation = useMutation<
    Card,
    Error,
    { cardId: string; input: MoveCardInput },
    {
      previousCards: PaginatedResult<Card> | undefined;
      queryKey: ReturnType<typeof getBoardCardsQueryKey>;
    }
  >({
    mutationFn: ({ cardId, input }) => moveCardRequest(cardId, input),
    onMutate: async ({ cardId, input }) => {
      const queryKey = getBoardCardsQueryKey(boardId, includeArchived);
      await queryClient.cancelQueries({ queryKey: getBoardCardsScopeKey(boardId) });
      const previousCards = queryClient.getQueryData<PaginatedResult<Card>>(queryKey);
      if (previousCards) {
        const nextItems = previousCards.items.map((item) =>
          item.id === cardId
            ? { ...item, listId: input.targetListId, position: input.position }
            : item,
        );
        queryClient.setQueryData<PaginatedResult<Card>>(queryKey, {
          ...previousCards,
          items: nextItems,
        });
      }
      return { previousCards, queryKey };
    },
    onError: (_error, _variables, context) => {
      if (context?.previousCards) {
        queryClient.setQueryData<PaginatedResult<Card>>(context.queryKey, context.previousCards);
      }
    },
    onSuccess: async (moved) => {
      await invalidateCards(moved.id);
    },
  });

  const deleteMutation = useMutation<DeleteCardPayload, Error, string>({
    mutationFn: (cardId) => deleteCardRequest(cardId),
    onSuccess: async (_res, cardId) => {
      await invalidateCards(cardId);
    },
  });

  const refetchCards = useCallback(async () => {
    await cardsQuery.refetch();
  }, [cardsQuery]);

  return {
    cards: cardsQuery.data?.items ?? [],
    isLoading: cardsQuery.isLoading,
    isFetching: cardsQuery.isFetching,
    isError: cardsQuery.isError,
    error: cardsQuery.error ?? null,
    refetchCards,
    createCard: (listId: string, input: CreateCardInput) =>
      createMutation.mutateAsync({ listId, input }),
    updateCard: (cardId: string, input: UpdateCardInput) =>
      updateMutation.mutateAsync({ cardId, input }),
    moveCard: (cardId: string, input: MoveCardInput) => moveMutation.mutateAsync({ cardId, input }),
    deleteCard: deleteMutation.mutateAsync,
    creatingListId: createMutation.isPending ? createMutation.variables?.listId : null,
    updatingCardId: updateMutation.isPending ? updateMutation.variables?.cardId : null,
    movingCardId: moveMutation.isPending ? moveMutation.variables?.cardId : null,
    deletingCardId: deleteMutation.isPending ? deleteMutation.variables : null,
  };
}
