import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import type { Card, Label } from '@trello/types';
import type { CreateLabelInput, UpdateLabelInput } from '@trello/validation';
import { getBoardCardsScopeKey, getCardDetailQueryKey } from '../../cards/api/cardsApi';
import {
  assignLabelToCardRequest,
  createLabelRequest,
  deleteLabelRequest,
  getBoardLabelsQueryKey,
  listBoardLabelsRequest,
  removeLabelFromCardRequest,
  updateLabelRequest,
} from '../api/labelsApi';
import type { DeleteLabelPayload } from '../types';

export interface UseBoardLabelsResult {
  labels: Label[];
  labelMap: ReadonlyMap<string, Label>;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetchLabels: () => Promise<void>;
  createLabel: (input: CreateLabelInput) => Promise<Label>;
  updateLabel: (labelId: string, input: UpdateLabelInput) => Promise<Label>;
  deleteLabel: (labelId: string) => Promise<DeleteLabelPayload>;
  assignLabelToCard: (cardId: string, labelId: string) => Promise<Card>;
  removeLabelFromCard: (cardId: string, labelId: string) => Promise<Card>;
  isCreating: boolean;
  updatingLabelId: string | null;
  deletingLabelId: string | null;
  togglingCardLabelId: string | null;
}

export function useBoardLabels(boardId: string | undefined): UseBoardLabelsResult {
  const queryClient = useQueryClient();
  const [updatingLabelId, setUpdatingLabelId] = useState<string | null>(null);
  const [deletingLabelId, setDeletingLabelId] = useState<string | null>(null);
  const [togglingCardLabelId, setTogglingCardLabelId] = useState<string | null>(null);

  const query = useQuery({
    queryKey: getBoardLabelsQueryKey(boardId),
    queryFn: () => listBoardLabelsRequest(boardId!, { page: 1, limit: 100, sortOrder: 'asc' }),
    enabled: Boolean(boardId),
  });

  const labels = useMemo(() => query.data?.items ?? [], [query.data]);

  const labelMap = useMemo(() => {
    const map = new Map<string, Label>();
    for (const label of labels) {
      map.set(label.id, label);
    }
    return map;
  }, [labels]);

  const invalidateBoardLabelCaches = async (cardId?: string) => {
    await queryClient.invalidateQueries({ queryKey: getBoardLabelsQueryKey(boardId) });
    await queryClient.invalidateQueries({ queryKey: getBoardCardsScopeKey(boardId) });
    if (cardId) {
      await queryClient.invalidateQueries({ queryKey: getCardDetailQueryKey(cardId) });
    }
  };

  const createMutation = useMutation({
    mutationFn: (input: CreateLabelInput) => createLabelRequest(boardId!, input),
    onSuccess: () => invalidateBoardLabelCaches(),
  });

  const updateMutation = useMutation({
    mutationFn: ({ labelId, input }: { labelId: string; input: UpdateLabelInput }) =>
      updateLabelRequest(labelId, input),
    onMutate: ({ labelId }) => setUpdatingLabelId(labelId),
    onSettled: () => setUpdatingLabelId(null),
    onSuccess: () => invalidateBoardLabelCaches(),
  });

  const deleteMutation = useMutation({
    mutationFn: (labelId: string) => deleteLabelRequest(labelId),
    onMutate: (labelId) => setDeletingLabelId(labelId),
    onSettled: () => setDeletingLabelId(null),
    onSuccess: () => invalidateBoardLabelCaches(),
  });

  const assignMutation = useMutation({
    mutationFn: ({ cardId, labelId }: { cardId: string; labelId: string }) =>
      assignLabelToCardRequest(cardId, labelId),
    onMutate: ({ labelId }) => setTogglingCardLabelId(labelId),
    onSettled: () => setTogglingCardLabelId(null),
    onSuccess: (_card, { cardId }) => invalidateBoardLabelCaches(cardId),
  });

  const removeMutation = useMutation({
    mutationFn: ({ cardId, labelId }: { cardId: string; labelId: string }) =>
      removeLabelFromCardRequest(cardId, labelId),
    onMutate: ({ labelId }) => setTogglingCardLabelId(labelId),
    onSettled: () => setTogglingCardLabelId(null),
    onSuccess: (_card, { cardId }) => invalidateBoardLabelCaches(cardId),
  });

  return {
    labels,
    labelMap,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ?? null,
    refetchLabels: async () => {
      await query.refetch();
    },
    createLabel: (input) => createMutation.mutateAsync(input),
    updateLabel: (labelId, input) => updateMutation.mutateAsync({ labelId, input }),
    deleteLabel: (labelId) => deleteMutation.mutateAsync(labelId),
    assignLabelToCard: (cardId, labelId) => assignMutation.mutateAsync({ cardId, labelId }),
    removeLabelFromCard: (cardId, labelId) => removeMutation.mutateAsync({ cardId, labelId }),
    isCreating: createMutation.isPending,
    updatingLabelId,
    deletingLabelId,
    togglingCardLabelId,
  };
}
