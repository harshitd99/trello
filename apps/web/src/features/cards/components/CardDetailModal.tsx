import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import type { BoardRole, Label, List } from '@trello/types';
import { Alert, Button, Input, Spinner } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { ActivityFeed } from '../../activity';
import { CardCommentsSection } from '../../comments';
import { CardLabelPicker } from '../../labels';
import { getCardDetailQueryKey, getCardRequest } from '../api/cardsApi';
import type {
  Card,
  CardDetailDto,
  DeleteCardPayload,
  EditCardFieldErrors,
  MoveCardInput,
  UpdateCardInput,
} from '../types';
import { validateEditCardForm } from '../utils/validation';
import { CardAssigneeSelector } from './CardAssigneeSelector';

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

export function CardDetailModal({
  card,
  lists,
  cardsByList,
  boardLabels = [],
  boardRole,
  organizationId,
  canMutate,
  isUpdating,
  isMoving,
  isDeleting,
  togglingLabelId = null,
  onUpdateCard,
  onMoveCard,
  onDeleteCard,
  onAssignLabel,
  onRemoveLabel,
  onRefetchBoardCards,
  onClose,
}: CardDetailModalProps) {
  const detailQuery = useQuery<CardDetailDto, Error>({
    queryKey: getCardDetailQueryKey(card.id),
    queryFn: () => getCardRequest(card.id),
  });

  const activeCard = detailQuery.data ?? card;

  const [title, setTitle] = useState(activeCard.title);
  const [description, setDescription] = useState(activeCard.description ?? '');
  const [dueDate, setDueDate] = useState(activeCard.dueDate ? activeCard.dueDate.slice(0, 10) : '');
  const [assigneeIds, setAssigneeIds] = useState<string[]>(activeCard.assigneeIds);
  const [targetListId, setTargetListId] = useState(activeCard.listId);
  const [targetPosition, setTargetPosition] = useState(activeCard.position);
  const [fieldErrors, setFieldErrors] = useState<EditCardFieldErrors>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [conflictDetected, setConflictDetected] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setTitle(activeCard.title);
    setDescription(activeCard.description ?? '');
    setDueDate(activeCard.dueDate ? activeCard.dueDate.slice(0, 10) : '');
    setAssigneeIds(activeCard.assigneeIds);
    setTargetListId(activeCard.listId);
    setTargetPosition(activeCard.position);
    setFieldErrors({});
  }, [
    activeCard.id,
    activeCard.title,
    activeCard.description,
    activeCard.dueDate,
    activeCard.assigneeIds,
    activeCard.listId,
    activeCard.position,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const busy = isUpdating || isMoving || isDeleting;

  const targetListCards = cardsByList.get(targetListId) ?? [];
  const maxPosition =
    targetListId === activeCard.listId
      ? Math.max(0, targetListCards.length - 1)
      : targetListCards.length;

  const handleApiError = (error: unknown, fallbackMessage: string) => {
    if (error instanceof ApiClientError) {
      setConflictDetected(error.status === 409);
      const nextFieldErrors: EditCardFieldErrors = {};
      if (error.fieldErrors.title) {
        nextFieldErrors.title = error.fieldErrors.title;
      }
      if (error.fieldErrors.description) {
        nextFieldErrors.description = error.fieldErrors.description;
      }
      if (error.fieldErrors.dueDate) {
        nextFieldErrors.dueDate = error.fieldErrors.dueDate;
      }
      setFieldErrors(nextFieldErrors);
      setActionError(error.message);
      return;
    }

    setConflictDetected(false);
    setActionError(fallbackMessage);
  };

  const handleSaveDetails = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setActionError(null);
    setConflictDetected(false);

    const validation = validateEditCardForm({ title, description, dueDate });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      await onUpdateCard(card.id, {
        ...validation.data,
        assigneeIds,
      });
      await detailQuery.refetch();
    } catch (error) {
      handleApiError(error, 'Unable to update card right now.');
    }
  };

  const handleMove = async (): Promise<void> => {
    setActionError(null);
    setConflictDetected(false);

    try {
      await onMoveCard(card.id, {
        targetListId,
        position: Math.min(Math.max(0, targetPosition), maxPosition),
      });
      await detailQuery.refetch();
    } catch (error) {
      handleApiError(error, 'Unable to move card right now.');
    }
  };

  const handleToggleArchive = async (): Promise<void> => {
    setActionError(null);
    setConflictDetected(false);

    try {
      await onUpdateCard(card.id, { isArchived: !activeCard.isArchived });
      await detailQuery.refetch();
    } catch (error) {
      handleApiError(error, 'Unable to update card archive status.');
    }
  };

  const handleDelete = async (): Promise<void> => {
    setActionError(null);
    setConflictDetected(false);

    try {
      await onDeleteCard(card.id);
      onClose();
    } catch (error) {
      handleApiError(error, 'Unable to delete card right now.');
    }
  };

  const positionOptions = Array.from({ length: maxPosition + 1 }, (_, index) => index);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="surface-card modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-detail-title"
      >
        <div className="modal-dialog__header">
          <div>
            <span className="dashboard-hero__eyebrow">Card Details</span>
            <h2 id="card-detail-title" className="section-heading">
              {activeCard.title}
            </h2>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close card dialog">
            Close
          </Button>
        </div>

        {detailQuery.isLoading ? (
          <div className="org-list__status" role="status">
            <Spinner size="sm" label="Loading card details" />
            <span>Loading card details...</span>
          </div>
        ) : null}

        {detailQuery.isError ? (
          <Alert variant="error">
            {detailQuery.error?.message ?? 'Failed to load latest card details.'}
          </Alert>
        ) : null}

        {actionError ? (
          <div className="card-modal__error-box">
            <Alert variant="error">{actionError}</Alert>
            {conflictDetected && onRefetchBoardCards ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setActionError(null);
                  setConflictDetected(false);
                  void onRefetchBoardCards();
                  void detailQuery.refetch();
                }}
              >
                Refresh cards
              </Button>
            ) : null}
          </div>
        ) : null}

        <form className="org-form" onSubmit={(e) => void handleSaveDetails(e)} noValidate>
          <Input
            id="card-detail-title-input"
            name="title"
            label="Title"
            value={title}
            disabled={!canMutate || busy}
            onChange={(e) => {
              setTitle(e.target.value);
              setFieldErrors((prev) => ({ ...prev, title: undefined }));
              setActionError(null);
            }}
            error={fieldErrors.title}
            required
          />

          <div className="field">
            <label className="field__label" htmlFor="card-detail-description">
              Description
            </label>
            <textarea
              id="card-detail-description"
              name="description"
              className={`field__input field__textarea ${
                fieldErrors.description ? 'field__input--error' : ''
              }`}
              rows={4}
              placeholder="Add a more detailed description..."
              value={description}
              disabled={!canMutate || busy}
              onChange={(e) => {
                setDescription(e.target.value);
                setFieldErrors((prev) => ({ ...prev, description: undefined }));
                setActionError(null);
              }}
            />
            {fieldErrors.description ? (
              <p className="field__error" role="alert">
                {fieldErrors.description}
              </p>
            ) : null}
          </div>

          <Input
            id="card-detail-due-date"
            name="dueDate"
            type="date"
            label="Due date"
            value={dueDate}
            disabled={!canMutate || busy}
            onChange={(e) => {
              setDueDate(e.target.value);
              setFieldErrors((prev) => ({ ...prev, dueDate: undefined }));
              setActionError(null);
            }}
            error={fieldErrors.dueDate}
          />

          <CardAssigneeSelector
            organizationId={organizationId}
            selectedAssigneeIds={assigneeIds}
            canMutate={canMutate}
            disabled={busy}
            onChange={setAssigneeIds}
          />

          {canMutate ? (
            <div className="org-form__actions">
              <Button type="submit" size="sm" isLoading={isUpdating} loadingText="Saving...">
                Save changes
              </Button>
            </div>
          ) : null}
        </form>

        {onAssignLabel && onRemoveLabel ? (
          <CardLabelPicker
            cardId={activeCard.id}
            selectedLabelIds={activeCard.labelIds}
            boardLabels={boardLabels}
            canMutate={canMutate}
            togglingLabelId={togglingLabelId}
            onAssignLabel={onAssignLabel}
            onRemoveLabel={onRemoveLabel}
            onAfterChange={async () => {
              await detailQuery.refetch();
            }}
          />
        ) : null}

        <CardCommentsSection cardId={activeCard.id} boardRole={boardRole} canMutate={canMutate} />

        <ActivityFeed scope="card" targetId={activeCard.id} title="Card activity" compact />

        {canMutate ? (
          <div className="card-modal__section">
            <h3 className="card-modal__subheading">Move card</h3>
            <div className="card-move-controls">
              <div className="field">
                <label className="field__label" htmlFor="card-move-list">
                  Target list
                </label>
                <select
                  id="card-move-list"
                  className="field__input"
                  value={targetListId}
                  disabled={busy}
                  onChange={(e) => {
                    const nextListId = e.target.value;
                    setTargetListId(nextListId);
                    const nextListCards = cardsByList.get(nextListId) ?? [];
                    setTargetPosition(
                      nextListId === activeCard.listId ? activeCard.position : nextListCards.length,
                    );
                  }}
                >
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="card-move-position">
                  Position
                </label>
                <select
                  id="card-move-position"
                  className="field__input"
                  value={Math.min(targetPosition, maxPosition)}
                  disabled={busy}
                  onChange={(e) => setTargetPosition(Number(e.target.value))}
                >
                  {positionOptions.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos + 1}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                variant="secondary"
                size="sm"
                isLoading={isMoving}
                loadingText="Moving..."
                disabled={busy}
                onClick={() => void handleMove()}
              >
                Move card
              </Button>
            </div>
          </div>
        ) : null}

        {canMutate ? (
          <div className="card-modal__footer">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => void handleToggleArchive()}
            >
              {activeCard.isArchived ? 'Restore card' : 'Archive card'}
            </Button>

            {!confirmDelete ? (
              <Button
                variant="ghost"
                size="sm"
                className="btn--danger-text"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                Delete card
              </Button>
            ) : (
              <div className="member-row__confirm">
                <Button
                  variant="secondary"
                  size="sm"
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
        ) : null}
      </section>
    </div>
  );
}
