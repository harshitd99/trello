import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type {
  BoardFieldErrors,
  BoardSummary,
  CreateBoardField,
  CreateBoardFormValues,
  CreateBoardInput,
} from '../types';
import { validateCreateBoardForm } from '../utils/validation';

export interface CreateBoardFormProps {
  organizationId: string;
  isSubmitting: boolean;
  onCreateBoard: (input: CreateBoardInput) => Promise<BoardSummary>;
  onCreated?: (board: BoardSummary) => void;
  onCancel?: () => void;
}

const INITIAL_VALUES: CreateBoardFormValues = {
  name: '',
  description: '',
};

export function CreateBoardForm({
  organizationId,
  isSubmitting,
  onCreateBoard,
  onCreated,
  onCancel,
}: CreateBoardFormProps) {
  const [values, setValues] = useState<CreateBoardFormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<BoardFieldErrors<CreateBoardField>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const handleChange = (field: CreateBoardField, value: string): void => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const validation = validateCreateBoardForm(organizationId, values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      const created = await onCreateBoard(validation.data);
      setValues(INITIAL_VALUES);
      setFieldErrors({});
      onCreated?.(created);
    } catch (error) {
      if (error instanceof ApiClientError) {
        const nextErrors: BoardFieldErrors<CreateBoardField> = {};
        if (error.fieldErrors.name) {
          nextErrors.name = error.fieldErrors.name;
        }
        if (error.fieldErrors.description) {
          nextErrors.description = error.fieldErrors.description;
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors(nextErrors);
        }
        setFormError(error.message);
        return;
      }

      setFormError('Unable to create board right now. Please try again.');
    }
  };

  return (
    <form className="org-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <Input
        id="create-board-name"
        name="name"
        label="Board name"
        placeholder="Product Roadmap"
        value={values.name}
        onChange={(e) => handleChange('name', e.target.value)}
        error={fieldErrors.name}
        required
      />

      <Input
        id="create-board-description"
        name="description"
        label="Description (optional)"
        placeholder="Track quarterly milestones and deliverables"
        value={values.description}
        onChange={(e) => handleChange('description', e.target.value)}
        error={fieldErrors.description}
      />

      <div className="org-form__actions">
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" isLoading={isSubmitting} loadingText="Creating...">
          Create board
        </Button>
      </div>
    </form>
  );
}
