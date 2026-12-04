import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type { CreateLabelInput, Label, UpdateLabelInput } from '../types';
import { PRESET_LABEL_COLORS, validateLabelForm } from '../utils/validation';

export interface BoardLabelsManagerProps {
  labels: readonly Label[];
  canMutate: boolean;
  isCreating: boolean;
  updatingLabelId: string | null;
  deletingLabelId: string | null;
  selectedLabelFilterId: string;
  onSelectLabelFilter: (labelId: string) => void;
  onCreateLabel: (input: CreateLabelInput) => Promise<Label>;
  onUpdateLabel: (labelId: string, input: UpdateLabelInput) => Promise<Label>;
  onDeleteLabel: (labelId: string) => Promise<unknown>;
}

export function BoardLabelsManager({
  labels,
  canMutate,
  isCreating,
  updatingLabelId,
  deletingLabelId,
  selectedLabelFilterId,
  onSelectLabelFilter,
  onCreateLabel,
  onUpdateLabel,
  onDeleteLabel,
}: BoardLabelsManagerProps) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(PRESET_LABEL_COLORS[4]);
  const [formErrors, setFormErrors] = useState<{ name?: string; color?: string }>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<string>(PRESET_LABEL_COLORS[0]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleCreate = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormErrors({});
    setActionError(null);

    const validation = validateLabelForm({ name, color });
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }

    try {
      await onCreateLabel(validation.data);
      setName('');
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to create label.');
    }
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>, labelId: string) => {
    event.preventDefault();
    setActionError(null);

    const validation = validateLabelForm({ name: editName, color: editColor });
    if (!validation.valid) {
      setActionError(validation.errors.name ?? validation.errors.color ?? 'Invalid label details.');
      return;
    }

    try {
      await onUpdateLabel(labelId, validation.data);
      setEditingId(null);
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to update label.');
    }
  };

  const handleDelete = async (labelId: string) => {
    setActionError(null);
    try {
      await onDeleteLabel(labelId);
      if (selectedLabelFilterId === labelId) {
        onSelectLabelFilter('');
      }
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof ApiClientError ? err.message : 'Unable to delete label.');
    }
  };

  return (
    <div className="labels-manager" aria-label="Board labels manager">
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      <div className="labels-manager__chips">
        {labels.length === 0 ? (
          <p className="card-column__empty">No labels created on this board yet.</p>
        ) : (
          labels.map((label) => {
            const isEditing = editingId === label.id;
            const isFiltered = selectedLabelFilterId === label.id;

            if (isEditing && canMutate) {
              return (
                <form
                  key={label.id}
                  className="label-edit-row"
                  onSubmit={(e) => void handleSaveEdit(e, label.id)}
                  noValidate
                >
                  <input
                    aria-label="Edit label name"
                    className="field__input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <input
                    aria-label="Edit label color"
                    className="field__input label-color-input"
                    value={editColor}
                    onChange={(e) => setEditColor(e.target.value)}
                  />
                  <Button
                    type="submit"
                    size="sm"
                    isLoading={updatingLabelId === label.id}
                    loadingText="Saving..."
                  >
                    Save
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                </form>
              );
            }

            return (
              <div key={label.id} className="label-manage-row">
                <button
                  type="button"
                  className={`label-pill ${isFiltered ? 'label-pill--active' : ''}`}
                  style={{ borderColor: label.color, color: label.color }}
                  onClick={() => onSelectLabelFilter(isFiltered ? '' : label.id)}
                  title={isFiltered ? 'Clear label filter' : `Filter by ${label.name}`}
                >
                  <span className="label-pill__swatch" style={{ backgroundColor: label.color }} />
                  <span>{label.name}</span>
                </button>

                {canMutate ? (
                  <div className="comment-item__actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingId(label.id);
                        setEditName(label.name);
                        setEditColor(label.color);
                        setActionError(null);
                      }}
                    >
                      Edit
                    </Button>

                    {confirmDeleteId !== label.id ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="btn--danger-text"
                        onClick={() => setConfirmDeleteId(label.id)}
                      >
                        Delete
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          className="btn--danger"
                          isLoading={deletingLabelId === label.id}
                          loadingText="Deleting..."
                          onClick={() => void handleDelete(label.id)}
                        >
                          Confirm
                        </Button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {canMutate ? (
        <form className="label-create-form" onSubmit={(e) => void handleCreate(e)} noValidate>
          <Input
            id="new-label-name"
            name="labelName"
            label="Label name"
            placeholder="e.g. Bug, High Priority"
            value={name}
            disabled={isCreating}
            error={formErrors.name}
            onChange={(e) => {
              setName(e.target.value);
              setFormErrors((prev) => ({ ...prev, name: undefined }));
              setActionError(null);
            }}
          />

          <div className="field">
            <label className="field__label" htmlFor="new-label-color">
              Color
            </label>
            <div className="label-color-swatches">
              {PRESET_LABEL_COLORS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`label-swatch-btn ${color === preset ? 'label-swatch-btn--active' : ''}`}
                  style={{ backgroundColor: preset }}
                  aria-label={`Select color ${preset}`}
                  onClick={() => setColor(preset)}
                />
              ))}
              <input
                id="new-label-color"
                name="labelColor"
                className={`field__input label-color-input ${
                  formErrors.color ? 'field__input--error' : ''
                }`}
                value={color}
                disabled={isCreating}
                onChange={(e) => {
                  setColor(e.target.value);
                  setFormErrors((prev) => ({ ...prev, color: undefined }));
                }}
              />
            </div>
            {formErrors.color ? (
              <p className="field__error" role="alert">
                {formErrors.color}
              </p>
            ) : null}
          </div>

          <Button type="submit" size="sm" isLoading={isCreating} loadingText="Creating...">
            Add label
          </Button>
        </form>
      ) : null}
    </div>
  );
}
