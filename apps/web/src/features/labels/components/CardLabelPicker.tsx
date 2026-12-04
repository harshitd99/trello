import { useState } from 'react';
import { Alert, Button } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type { Label } from '../types';

export interface CardLabelPickerProps {
  cardId: string;
  selectedLabelIds: readonly string[];
  boardLabels: readonly Label[];
  canMutate: boolean;
  togglingLabelId: string | null;
  onAssignLabel: (cardId: string, labelId: string) => Promise<unknown>;
  onRemoveLabel: (cardId: string, labelId: string) => Promise<unknown>;
  onAfterChange?: () => Promise<void>;
}

export function CardLabelPicker({
  cardId,
  selectedLabelIds,
  boardLabels,
  canMutate,
  togglingLabelId,
  onAssignLabel,
  onRemoveLabel,
  onAfterChange,
}: CardLabelPickerProps) {
  const [error, setError] = useState<string | null>(null);

  const selectedSet = new Set(selectedLabelIds);

  const handleToggle = async (labelId: string, currentlySelected: boolean) => {
    setError(null);
    try {
      if (currentlySelected) {
        await onRemoveLabel(cardId, labelId);
      } else {
        await onAssignLabel(cardId, labelId);
      }
      if (onAfterChange) {
        await onAfterChange();
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update card labels.');
    }
  };

  return (
    <div className="card-modal__section" aria-label="Card labels">
      <h3 className="card-modal__subheading">Labels</h3>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {boardLabels.length === 0 ? (
        <p className="card-column__empty">No labels on this board yet.</p>
      ) : (
        <div className="card-label-picker__grid">
          {boardLabels.map((label) => {
            const attached = selectedSet.has(label.id);
            return canMutate ? (
              <Button
                key={label.id}
                type="button"
                variant={attached ? 'primary' : 'secondary'}
                size="sm"
                disabled={togglingLabelId === label.id}
                className="label-picker-btn"
                onClick={() => void handleToggle(label.id, attached)}
              >
                <span className="label-pill__swatch" style={{ backgroundColor: label.color }} />
                <span>{label.name}</span>
                {attached ? <span>✓</span> : null}
              </Button>
            ) : attached ? (
              <span
                key={label.id}
                className="label-pill"
                style={{ borderColor: label.color, color: label.color }}
              >
                <span className="label-pill__swatch" style={{ backgroundColor: label.color }} />
                <span>{label.name}</span>
              </span>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}
