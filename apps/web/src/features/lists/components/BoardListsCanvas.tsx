import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Spinner } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { useBoardLists } from '../hooks/useBoardLists';
import type { BoardRole, OrganizationRole } from '../types';
import { canMutateLists } from '../utils/validation';
import { CreateListForm } from './CreateListForm';
import { ListColumn } from './ListColumn';

export interface BoardListsCanvasProps {
  boardId: string;
  boardRole: BoardRole;
  organizationRole?: OrganizationRole;
}

export function BoardListsCanvas({ boardId, boardRole, organizationRole }: BoardListsCanvasProps) {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [draggedListId, setDraggedListId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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

  useEffect(() => {
    setShowCreateForm(false);
    setDraggedListId(null);
    setActionError(null);
  }, [boardId]);

  const canMutate = canMutateLists({ organizationRole, boardRole });

  const activeLists = useMemo(() => lists.filter((list) => !list.isArchived), [lists]);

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

  const handleDropOnList = async (targetListId: string): Promise<void> => {
    if (!draggedListId || draggedListId === targetListId) {
      setDraggedListId(null);
      return;
    }

    const fromIndex = activeLists.findIndex((list) => list.id === draggedListId);
    const toIndex = activeLists.findIndex((list) => list.id === targetListId);
    setDraggedListId(null);
    await handleReorderByIndices(fromIndex, toIndex);
  };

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

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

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
        <div className="lists-track" role="region" aria-label="Board lists">
          {lists.map((list) => {
            const activeIndex = list.isArchived
              ? -1
              : activeLists.findIndex((item) => item.id === list.id);

            return (
              <ListColumn
                key={list.id}
                list={list}
                activeIndex={activeIndex}
                activeCount={activeLists.length}
                canMutate={canMutate}
                isUpdating={updatingListId === list.id}
                isDeleting={deletingListId === list.id}
                isReordering={isReordering}
                onUpdateList={updateList}
                onDeleteList={deleteList}
                onMoveLeft={() => void handleReorderByIndices(activeIndex, activeIndex - 1)}
                onMoveRight={() => void handleReorderByIndices(activeIndex, activeIndex + 1)}
                onDragStartList={setDraggedListId}
                onDropOnList={(targetId) => void handleDropOnList(targetId)}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
