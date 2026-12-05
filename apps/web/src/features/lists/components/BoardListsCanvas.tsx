import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import type { UserSummary } from '@trello/types';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, SearchInput, Spinner, useToast } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { CardDetailModal, useBoardCards, type Card } from '../../cards';
import { BoardLabelsManager, useBoardLabels } from '../../labels';
import { useOrganizationMembers } from '../../members';
import { useBoardLists } from '../hooks/useBoardLists';
import type { BoardRole, OrganizationRole } from '../types';
import { canMutateLists } from '../utils/validation';
import { CreateListForm } from './CreateListForm';
import { ListColumn } from './ListColumn';

export interface BoardListsCanvasProps {
  boardId: string;
  organizationId?: string;
  boardRole: BoardRole;
  organizationRole?: OrganizationRole;
  initialCardId?: string | null;
  onClearInitialCardId?: () => void;
}

export function BoardListsCanvas({
  boardId,
  organizationId,
  boardRole,
  organizationRole,
  initialCardId,
  onClearInitialCardId,
}: BoardListsCanvasProps) {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showLabelsPanel, setShowLabelsPanel] = useState(false);
  const [selectedLabelFilterId, setSelectedLabelFilterId] = useState('');
  const [selectedAssigneeFilterId, setSelectedAssigneeFilterId] = useState('');
  const [cardSearch, setCardSearch] = useState('');
  const [draggedListId, setDraggedListId] = useState<string | null>(null);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [activeDndCard, setActiveDndCard] = useState<Card | null>(null);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { showToast } = useToast();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const {
    lists,
    isLoading,
    isError,
    error,
    refetchLists,
    createList,
    updateList,
    reorderLists,
    deleteList,
    isCreating,
    isReordering,
    updatingListId,
    deletingListId,
  } = useBoardLists({ boardId, includeArchived });

  const {
    cards,
    isLoading: isLoadingCards,
    isError: isCardsError,
    error: cardsError,
    refetchCards,
    createCard,
    updateCard,
    moveCard,
    deleteCard,
    creatingListId,
    updatingCardId,
    movingCardId,
    deletingCardId,
  } = useBoardCards({ boardId, includeArchived });

  const {
    labels: boardLabels,
    labelMap,
    createLabel,
    updateLabel,
    deleteLabel,
    assignLabelToCard,
    removeLabelFromCard,
    isCreating: isCreatingLabel,
    updatingLabelId,
    deletingLabelId,
    togglingCardLabelId,
  } = useBoardLabels(boardId);

  const { members: orgMembers } = useOrganizationMembers({
    organizationId,
    limit: 100,
  });

  const memberMap = useMemo(() => {
    const map = new Map<string, UserSummary>();
    for (const member of orgMembers) {
      map.set(member.userId, member.user);
    }
    return map;
  }, [orgMembers]);

  useEffect(() => {
    setShowCreateForm(false);
    setShowLabelsPanel(false);
    setSelectedLabelFilterId('');
    setSelectedAssigneeFilterId('');
    setCardSearch('');
    setDraggedListId(null);
    setDraggedCardId(null);
    setActiveDndCard(null);
    setSelectedCard(null);
    setActionError(null);
  }, [boardId]);

  useEffect(() => {
    if (!initialCardId || cards.length === 0) {
      return;
    }
    const matched = cards.find((c) => c.id === initialCardId);
    if (matched) {
      setSelectedCard(matched);
    }
  }, [cards, initialCardId]);

  const canMutate = canMutateLists({ organizationRole, boardRole });

  const activeLists = useMemo(() => lists.filter((list) => !list.isArchived), [lists]);

  const visibleCards = useMemo(() => {
    const normalizedSearch = cardSearch.trim().toLowerCase();
    return cards.filter((card) => {
      if (selectedLabelFilterId && !card.labelIds.includes(selectedLabelFilterId)) {
        return false;
      }
      if (selectedAssigneeFilterId && !card.assigneeIds.includes(selectedAssigneeFilterId)) {
        return false;
      }
      if (
        normalizedSearch &&
        !card.title.toLowerCase().includes(normalizedSearch) &&
        !(card.description ?? '').toLowerCase().includes(normalizedSearch)
      ) {
        return false;
      }
      return true;
    });
  }, [cardSearch, cards, selectedAssigneeFilterId, selectedLabelFilterId]);

  const cardsByList = useMemo(() => {
    const grouped = new Map<string, Card[]>();
    for (const card of visibleCards) {
      const existing = grouped.get(card.listId);
      if (existing) {
        existing.push(card);
      } else {
        grouped.set(card.listId, [card]);
      }
    }
    for (const group of grouped.values()) {
      group.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    }
    return grouped;
  }, [visibleCards]);

  const modalCard = useMemo(
    () =>
      selectedCard ? (cards.find((card) => card.id === selectedCard.id) ?? selectedCard) : null,
    [cards, selectedCard],
  );

  const handleReorderByIndices = async (fromIndex: number, toIndex: number): Promise<void> => {
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= activeLists.length ||
      toIndex >= activeLists.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const reorderedIds = activeLists.map((list) => list.id);
    const [moved] = reorderedIds.splice(fromIndex, 1);
    if (!moved) {
      return;
    }
    reorderedIds.splice(toIndex, 0, moved);

    setActionError(null);
    try {
      await reorderLists({ listIds: reorderedIds });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to reorder lists right now.');
      }
    }
  };

  const handleMoveCardByDrop = async (
    cardId: string,
    targetListId: string,
    targetPosition?: number,
  ): Promise<void> => {
    const sourceCard = cards.find((item) => item.id === cardId);
    if (!sourceCard || sourceCard.isArchived) {
      return;
    }

    const destCards = cardsByList.get(targetListId) ?? [];
    const nextPosition =
      targetPosition !== undefined
        ? targetPosition
        : sourceCard.listId === targetListId
          ? Math.max(0, destCards.length - 1)
          : destCards.length;

    if (sourceCard.listId === targetListId && sourceCard.position === nextPosition) {
      return;
    }

    setActionError(null);
    try {
      await moveCard(sourceCard.id, { targetListId, position: nextPosition });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to move card right now.';
      setActionError(msg);
      showToast({ variant: 'error', title: 'Card move failed', message: msg });
    }
  };

  const handleDropOnList = async (targetListId: string): Promise<void> => {
    if (draggedCardId) {
      const movingId = draggedCardId;
      setDraggedCardId(null);
      await handleMoveCardByDrop(movingId, targetListId);
      return;
    }

    if (!draggedListId || draggedListId === targetListId) {
      setDraggedListId(null);
      return;
    }

    const fromIndex = activeLists.findIndex((list) => list.id === draggedListId);
    const toIndex = activeLists.findIndex((list) => list.id === targetListId);
    setDraggedListId(null);
    await handleReorderByIndices(fromIndex, toIndex);
  };

  const handleDropOnCard = async (targetCard: Card): Promise<void> => {
    if (!draggedCardId || draggedCardId === targetCard.id) {
      setDraggedCardId(null);
      return;
    }
    const movingId = draggedCardId;
    setDraggedCardId(null);
    await handleMoveCardByDrop(movingId, targetCard.listId, targetCard.position);
  };

  const handleDndDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as { card?: Card } | undefined;
    if (data?.card) {
      setActiveDndCard(data.card);
    }
  };

  const handleDndDragEnd = async (event: DragEndEvent) => {
    setActiveDndCard(null);
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }
    const overId = String(over.id);
    if (overId.startsWith('list:')) {
      const targetListId = overId.slice('list:'.length);
      await handleMoveCardByDrop(String(active.id), targetListId);
      return;
    }
    const targetCard = cards.find((c) => c.id === overId);
    if (targetCard) {
      await handleMoveCardByDrop(String(active.id), targetCard.listId, targetCard.position);
    }
  };

  const handleCloseModal = () => {
    setSelectedCard(null);
    onClearInitialCardId?.();
  };

  const hasActiveFilters = Boolean(
    cardSearch.trim() || selectedLabelFilterId || selectedAssigneeFilterId,
  );

  return (
    <section className="surface-card board-lists" aria-labelledby="board-lists-heading">
      <div className="board-lists__header">
        <div>
          <span className="dashboard-hero__eyebrow">Board Workflow</span>
          <h2 id="board-lists-heading" className="section-heading">
            Lists
          </h2>
          <p className="section-subtitle">
            {activeLists.length === 1
              ? '1 active list on this board'
              : `${activeLists.length} active lists on this board`}
          </p>
        </div>

        <div className="board-lists__controls">
          <label className="boards-panel__checkbox">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            <span>Show archived lists</span>
          </label>

          <Button
            size="sm"
            variant={showLabelsPanel ? 'secondary' : 'ghost'}
            onClick={() => setShowLabelsPanel((prev) => !prev)}
          >
            {showLabelsPanel
              ? 'Hide labels'
              : selectedLabelFilterId
                ? `Labels (${boardLabels.length} · filtered)`
                : `Labels (${boardLabels.length})`}
          </Button>

          {canMutate ? (
            <Button
              size="sm"
              variant={showCreateForm ? 'secondary' : 'primary'}
              onClick={() => {
                setActionError(null);
                setShowCreateForm((prev) => !prev);
              }}
            >
              {showCreateForm ? 'Close' : 'Add list'}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="board-filter-bar" aria-label="Board card filters">
        <div className="board-filter-bar__search">
          <SearchInput
            id="board-card-search"
            label="Filter cards"
            hideLabel
            placeholder="Filter cards by title or description..."
            value={cardSearch}
            onChange={(e) => setCardSearch(e.target.value)}
            onClear={() => setCardSearch('')}
          />
        </div>

        {orgMembers.length > 0 ? (
          <select
            aria-label="Filter by assignee"
            className="board-filter-bar__select"
            value={selectedAssigneeFilterId}
            onChange={(e) => setSelectedAssigneeFilterId(e.target.value)}
          >
            <option value="">All members</option>
            {orgMembers.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.user.name}
              </option>
            ))}
          </select>
        ) : null}

        {hasActiveFilters ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setCardSearch('');
              setSelectedLabelFilterId('');
              setSelectedAssigneeFilterId('');
            }}
          >
            Clear filters
          </Button>
        ) : null}
      </div>

      {showLabelsPanel ? (
        <div className="org-members__add-box">
          <BoardLabelsManager
            labels={boardLabels}
            canMutate={canMutate}
            isCreating={isCreatingLabel}
            updatingLabelId={updatingLabelId}
            deletingLabelId={deletingLabelId}
            selectedLabelFilterId={selectedLabelFilterId}
            onSelectLabelFilter={setSelectedLabelFilterId}
            onCreateLabel={createLabel}
            onUpdateLabel={updateLabel}
            onDeleteLabel={deleteLabel}
          />
        </div>
      ) : null}

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {isCardsError ? (
        <Alert variant="error">{cardsError?.message ?? 'Failed to load board cards.'}</Alert>
      ) : null}

      {showCreateForm && canMutate ? (
        <div className="org-members__add-box">
          <CreateListForm
            isSubmitting={isCreating}
            onCreateList={createList}
            onCreated={() => setShowCreateForm(false)}
            onCancel={() => setShowCreateForm(false)}
          />
        </div>
      ) : null}

      {isLoading ? (
        <div className="org-list__status" role="status" aria-live="polite">
          <Spinner size="sm" label="Loading lists" />
          <span>Loading lists...</span>
        </div>
      ) : isError ? (
        <div className="org-list__error">
          <Alert variant="error">{error?.message ?? 'Failed to load board lists.'}</Alert>
          <Button variant="secondary" size="sm" onClick={() => void refetchLists()}>
            Try again
          </Button>
        </div>
      ) : lists.length === 0 ? (
        <div className="org-empty">
          <p className="org-empty__title">No lists yet</p>
          <p className="org-empty__subtitle">
            {canMutate
              ? 'Create your first list to start structuring workflow stages on this board.'
              : 'Lists added to this board will appear here.'}
          </p>
          {canMutate && !showCreateForm ? (
            <Button size="sm" onClick={() => setShowCreateForm(true)}>
              Create first list
            </Button>
          ) : null}
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDndDragStart}
          onDragEnd={(event) => void handleDndDragEnd(event)}
        >
          <div className="lists-track" role="region" aria-label="Board lists">
            {lists.map((list) => {
              const activeIndex = list.isArchived
                ? -1
                : activeLists.findIndex((item) => item.id === list.id);

              return (
                <ListColumn
                  key={list.id}
                  list={list}
                  cards={cardsByList.get(list.id) ?? []}
                  labelMap={labelMap}
                  memberMap={memberMap}
                  isLoadingCards={isLoadingCards}
                  isCreatingCard={creatingListId === list.id}
                  activeIndex={activeIndex}
                  activeCount={activeLists.length}
                  canMutate={canMutate}
                  isUpdating={updatingListId === list.id}
                  isDeleting={deletingListId === list.id}
                  isReordering={isReordering}
                  onUpdateList={updateList}
                  onDeleteList={deleteList}
                  onCreateCard={createCard}
                  onOpenCard={(card) => setSelectedCard(card)}
                  onMoveLeft={() => void handleReorderByIndices(activeIndex, activeIndex - 1)}
                  onMoveRight={() => void handleReorderByIndices(activeIndex, activeIndex + 1)}
                  onDragStartList={setDraggedListId}
                  onDropOnList={(targetId) => void handleDropOnList(targetId)}
                  onDragStartCard={(cardId) => setDraggedCardId(cardId)}
                  onDragEndCard={() => setDraggedCardId(null)}
                  onDropOnCard={(targetCard) => void handleDropOnCard(targetCard)}
                />
              );
            })}
          </div>
          <DragOverlay>
            {activeDndCard ? (
              <div className="card-item" style={{ boxShadow: 'var(--shadow-lg)' }}>
                <span className="card-item__title">{activeDndCard.title}</span>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {modalCard ? (
        <CardDetailModal
          card={modalCard}
          lists={activeLists.length > 0 ? activeLists : lists}
          cardsByList={cardsByList}
          boardLabels={boardLabels}
          boardRole={boardRole}
          organizationId={organizationId}
          canMutate={canMutate}
          isUpdating={updatingCardId === modalCard.id}
          isMoving={movingCardId === modalCard.id}
          isDeleting={deletingCardId === modalCard.id}
          togglingLabelId={togglingCardLabelId}
          onUpdateCard={updateCard}
          onMoveCard={moveCard}
          onDeleteCard={deleteCard}
          onAssignLabel={assignLabelToCard}
          onRemoveLabel={removeLabelFromCard}
          onRefetchBoardCards={refetchCards}
          onClose={handleCloseModal}
        />
      ) : null}
    </section>
  );
}
