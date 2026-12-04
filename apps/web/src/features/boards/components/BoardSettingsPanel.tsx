import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type {
  BoardFieldErrors,
  BoardSummary,
  DeleteBoardPayload,
  OrganizationRole,
  UpdateBoardField,
  UpdateBoardFormValues,
  UpdateBoardInput,
} from '../types';
import { canDeleteBoard, canUpdateBoard, validateUpdateBoardForm } from '../utils/validation';

export interface BoardSettingsPanelProps {
  board: BoardSummary;
  organizationRole?: OrganizationRole;
  isUpdating: boolean;
  isDeleting: boolean;
  onUpdateBoard: (input: UpdateBoardInput) => Promise<BoardSummary>;
  onDeleteBoard: () => Promise<DeleteBoardPayload>;
  onDeleted: () => void;
}

export function BoardSettingsPanel({
  board,
  organizationRole,
  isUpdating,
  isDeleting,
  onUpdateBoard,
  onDeleteBoard,
  onDeleted,
}: BoardSettingsPanelProps) {
  const [values, setValues] = useState<UpdateBoardFormValues>({
    name: board.name,
    description: board.description ?? '',
  });
  const [fieldErrors, setFieldErrors] = useState<BoardFieldErrors<UpdateBoardField>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setValues({
      name: board.name,
      description: board.description ?? '',
    });
    setFieldErrors({});
  }, [board.id, board.name, board.description]);

  useEffect(() => {
    setConfirmDelete(false);
    setActionSuccess(null);
    setActionError(null);
  }, [board.id]);

  const canEdit = canUpdateBoard({ organizationRole, boardRole: board.role });
  const canDelete = canDeleteBoard({ organizationRole, boardRole: board.role });

  if (!canEdit && !canDelete) {
    return (
      <section className="surface-card board-settings" aria-labelledby="board-settings-heading">
        <h2 id="board-settings-heading" className="section-heading">
          Board Settings
        </h2>
        <Alert variant="info">
          Only board administrators with non-viewer organization access can modify board settings.
        </Alert>
      </section>
    );
  }

  const handleFieldChange = (field: UpdateBoardField, value: string): void => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setActionError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const validation = validateUpdateBoardForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      await onUpdateBoard(validation.data);
      setActionSuccess('Board settings updated.');
    } catch (error) {
      if (error instanceof ApiClientError) {
        const nextErrors: BoardFieldErrors<UpdateBoardField> = {};
        if (error.fieldErrors.name) {
          nextErrors.name = error.fieldErrors.name;
        }
        if (error.fieldErrors.description) {
          nextErrors.description = error.fieldErrors.description;
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors(nextErrors);
        }
        setActionError(error.message);
      } else {
        setActionError('Unable to update board right now.');
      }
    }
  };

  const handleToggleArchive = async (): Promise<void> => {
    setActionError(null);
    setActionSuccess(null);

    try {
      const updated = await onUpdateBoard({ isArchived: !board.isArchived });
      setActionSuccess(updated.isArchived ? 'Board archived.' : 'Board restored from archive.');
    } catch (error) {
      if (error instanceof ApiClientError) {
        setActionError(error.message);
      } else {
        setActionError('Unable to update board archive state right now.');
      }
    }
  };

  const handleDelete = async (): Promise<void> => {
    setActionError(null);
    try {
      await onDeleteBoard();
      onDeleted();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setActionError(error.message);
      } else {
        setActionError('Unable to delete board right now.');
      }
    }
  };

  return (
    <section className="surface-card board-settings" aria-labelledby="board-settings-heading">
      <div>
        <span className="dashboard-hero__eyebrow">Configuration</span>
        <h2 id="board-settings-heading" className="section-heading">
          Board Settings
        </h2>
        <p className="section-subtitle">
          Update board metadata, archive status, or delete the board.
        </p>
      </div>

      {actionSuccess ? <Alert variant="success">{actionSuccess}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {canEdit ? (
        <form className="org-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          <Input
            id="settings-board-name"
            name="name"
            label="Board name"
            value={values.name}
            onChange={(e) => handleFieldChange('name', e.target.value)}
            error={fieldErrors.name}
          />

          <Input
            id="settings-board-description"
            name="description"
            label="Description"
            value={values.description}
            onChange={(e) => handleFieldChange('description', e.target.value)}
            error={fieldErrors.description}
          />

          <div className="org-form__actions">
            <Button type="submit" size="sm" isLoading={isUpdating} loadingText="Saving...">
              Save board settings
            </Button>
          </div>
        </form>
      ) : null}

      <div className="org-detail__actions">
        {canEdit ? (
          <Button
            variant="secondary"
            size="sm"
            disabled={isUpdating || isDeleting}
            onClick={() => void handleToggleArchive()}
          >
            {board.isArchived ? 'Unarchive board' : 'Archive board'}
          </Button>
        ) : null}

        {canDelete && !confirmDelete ? (
          <Button
            variant="ghost"
            size="sm"
            className="btn--danger-text"
            disabled={isUpdating || isDeleting}
            onClick={() => {
              setActionSuccess(null);
              setActionError(null);
              setConfirmDelete(true);
            }}
          >
            Delete board
          </Button>
        ) : null}
      </div>

      {canDelete && confirmDelete ? (
        <div className="org-delete-confirm" role="region" aria-label="Confirm board deletion">
          <p className="org-delete-confirm__text">
            Delete <strong>{board.name}</strong>? This permanently removes the board and all board
            memberships.
          </p>
          <div className="org-form__actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDelete(false)}
              disabled={isDeleting}
            >
              Keep board
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="btn--danger"
              isLoading={isDeleting}
              loadingText="Deleting..."
              onClick={() => void handleDelete()}
            >
              Confirm delete board
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
