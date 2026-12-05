import { useId } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

export interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  isConfirming?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  isConfirming = false,
  onConfirm,
  onCancel,
}: ConfirmationDialogProps) {
  const titleId = useId();

  return (
    <Dialog open={open} onClose={onCancel} titleId={titleId} size="sm">
      <div className="confirm-dialog">
        <h2 id={titleId} className="section-heading">
          {title}
        </h2>
        <p className="confirm-dialog__description">{description}</p>
        <div className="confirm-dialog__actions">
          <Button variant="secondary" size="sm" disabled={isConfirming} onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button
            variant="primary"
            size="sm"
            className={variant === 'danger' ? 'btn--danger' : undefined}
            isLoading={isConfirming}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
