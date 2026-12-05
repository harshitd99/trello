import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { Label, UserSummary } from '@trello/types';
import { useEffect, useState, type DragEvent, type FormEvent } from 'react';
import { Alert, Button, Input, Spinner } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { CardItem, CreateCardForm, type Card, type CreateCardInput } from '../../cards';
import type { DeleteListPayload, List, UpdateListInput } from '../types';
import { validateUpdateListNameForm } from '../utils/validation';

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

export function ListColumn({
  list,
  cards = [],
  labelMap,
  memberMap,
  isLoadingCards = false,
  isCreatingCard = false,
  activeIndex,
  activeCount,
  canMutate,
  isUpdating,
  isDeleting,
  isReordering,
  onUpdateList,
  onDeleteList,
  onCreateCard,
  onOpenCard,
  onMoveLeft,
  onMoveRight,
  onDragStartList,
  onDropOnList,
  onDragStartCard,
  onDragEndCard,
  onDropOnCard,
}: ListColumnProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(list.name);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showAddCard, setShowAddCard] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const { setNodeRef: setDroppableRef, isOver: isDndOver } = useDroppable({
    id: `list:${list.id}`,
    data: { type: 'list', listId: list.id },
  });

  useEffect(() => {
    setDraftName(list.name);
    setNameError(undefined);
  }, [list.id, list.name]);

  useEffect(() => {
    setIsEditing(false);
    setConfirmDelete(false);
    setShowAddCard(false);
    setActionError(null);
  }, [list.id]);

  const busy = isUpdating || isDeleting || isReordering;
  const canDrag = canMutate && !list.isArchived && !busy;

  const handleRenameSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setActionError(null);

    const validation = validateUpdateListNameForm({ name: draftName });
    if (!validation.valid) {
      setNameError(validation.errors.name);
      return;
    }

    try {
      await onUpdateList(list.id, validation.data);
      setIsEditing(false);
      setNameError(undefined);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.fieldErrors.name) {
          setNameError(error.fieldErrors.name);
        }
        setActionError(error.message);
      } else {
        setActionError('Unable to update list right now.');
      }
    }
  };

  const handleToggleArchive = async (): Promise<void> => {
    setActionError(null);
    try {
      await onUpdateList(list.id, { isArchived: !list.isArchived });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setActionError(error.message);
      } else {
        setActionError('Unable to update archive status right now.');
      }
    }
  };

  const handleDelete = async (): Promise<void> => {
    setActionError(null);
    try {
      await onDeleteList(list.id);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setActionError(error.message);
      } else {
        setActionError('Unable to delete list right now.');
      }
    }
  };

  const handleDragStart = (event: DragEvent<HTMLElement>): void => {
    if (!canDrag) {
      return;
    }
    if (event.target instanceof HTMLElement && event.target.closest('.card-item')) {
      return;
    }
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', list.id);
    }
    onDragStartList?.(list.id);
  };

  const handleDragOver = (event: DragEvent<HTMLElement>): void => {
    if (!canDrag) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    setIsDragOver(true);
  };

  const handleDrop = (event: DragEvent<HTMLElement>): void => {
    if (!canDrag) {
      return;
    }
    event.preventDefault();
    setIsDragOver(false);
    onDropOnList?.(list.id);
  };

  return (
    <article
      ref={setDroppableRef}
      className={`list-column ${list.isArchived ? 'list-column--archived' : ''} ${
        isDragOver || isDndOver ? 'list-column--drag-over' : ''
      }`}
      aria-label={`List ${list.name}`}
      draggable={canDrag}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
    >
      <div className="list-column__header">
        {isEditing && canMutate ? (
          <form
            className="list-column__edit-form"
            onSubmit={(e) => void handleRenameSubmit(e)}
            noValidate
          >
            <Input
              id={`edit-list-name-${list.id}`}
              name="name"
              label={`List name for ${list.name}`}
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                setNameError(undefined);
                setActionError(null);
              }}
              error={nameError}
            />
            <div className="org-form__actions">
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setIsEditing(false);
                  setDraftName(list.name);
                  setNameError(undefined);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" isLoading={isUpdating} loadingText="Saving...">
                Save
              </Button>
            </div>
          </form>
        ) : (
          <div className="list-column__title-row">
            <div className="list-column__title-group">
              <h3 className="list-column__title">{list.name}</h3>
              <span className="list-column__count" aria-label={`${cards.length} cards`}>
                {cards.length}
              </span>
            </div>
            {list.isArchived ? <span className="board-archived-badge">Archived</span> : null}
          </div>
        )}
      </div>

      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      <div className="list-column__body">
        <SortableContext items={cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {isLoadingCards && cards.length === 0 ? (
            <div className="org-list__status" role="status">
              <Spinner size="sm" label="Loading cards" />
              <span>Loading cards...</span>
            </div>
          ) : cards.length === 0 ? (
            <p className="list-column__placeholder">No cards in this list.</p>
          ) : (
            <div className="card-list" role="list" aria-label={`Cards in ${list.name}`}>
              {cards.map((card) => (
                <div key={card.id} role="listitem">
                  <CardItem
                    card={card}
                    labelMap={labelMap}
                    memberMap={memberMap}
                    canDrag={canDrag && !card.isArchived}
                    onOpen={(selected) => onOpenCard?.(selected)}
                    onDragStartCard={onDragStartCard}
                    onDragEndCard={onDragEndCard}
                    onDropOnCard={onDropOnCard}
                  />
                </div>
              ))}
            </div>
          )}
        </SortableContext>

        {canMutate && !list.isArchived && onCreateCard ? (
          showAddCard ? (
            <div className="card-create-box">
              <CreateCardForm
                listId={list.id}
                isSubmitting={isCreatingCard}
                onCreateCard={onCreateCard}
                onCreated={() => setShowAddCard(false)}
                onCancel={() => setShowAddCard(false)}
              />
            </div>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="list-column__add-card"
              disabled={busy}
              onClick={() => setShowAddCard(true)}
            >
              + Add card
            </Button>
          )
        ) : null}
      </div>

      {canMutate ? (
        <div className="list-column__footer">
          {!list.isArchived && activeCount > 1 ? (
            <div className="list-column__reorder">
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Move ${list.name} left`}
                disabled={activeIndex <= 0 || busy}
                onClick={onMoveLeft}
              >
                &larr;
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Move ${list.name} right`}
                disabled={activeIndex < 0 || activeIndex >= activeCount - 1 || busy}
                onClick={onMoveRight}
              >
                &rarr;
              </Button>
            </div>
          ) : null}

          <div className="list-column__actions">
            {!isEditing ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setActionError(null);
                  setIsEditing(true);
                }}
              >
                Edit
              </Button>
            ) : null}

            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void handleToggleArchive()}
            >
              {list.isArchived ? 'Restore' : 'Archive'}
            </Button>

            {!confirmDelete ? (
              <Button
                size="sm"
                variant="ghost"
                className="btn--danger-text"
                disabled={busy}
                onClick={() => {
                  setActionError(null);
                  setConfirmDelete(true);
                }}
              >
                Delete
              </Button>
            ) : (
              <div className="member-row__confirm">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isDeleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="btn--danger"
                  isLoading={isDeleting}
                  loadingText="Deleting..."
                  onClick={() => void handleDelete()}
                >
                  Confirm delete
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </article>
  );
}
