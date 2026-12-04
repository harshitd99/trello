import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type { Card, CreateCardFieldErrors, CreateCardFormValues, CreateCardInput } from '../types';
import { validateCreateCardForm } from '../utils/validation';

export interface CreateCardFormProps {
  listId: string;
  isSubmitting: boolean;
  onCreateCard: (listId: string, input: CreateCardInput) => Promise<Card>;
  onCreated?: (card: Card) => void;
  onCancel?: () => void;
}

const INITIAL_VALUES: CreateCardFormValues = { title: '' };

export function CreateCardForm({
  listId,
  isSubmitting,
  onCreateCard,
  onCreated,
  onCancel,
}: CreateCardFormProps) {
  const [values, setValues] = useState<CreateCardFormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<CreateCardFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const validation = validateCreateCardForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      const created = await onCreateCard(listId, validation.data);
      setValues(INITIAL_VALUES);
      setFieldErrors({});
      onCreated?.(created);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.fieldErrors.title) {
          setFieldErrors({ title: error.fieldErrors.title });
        }
        setFormError(error.message);
        return;
      }

      setFormError('Unable to create card right now. Please try again.');
    }
  };

  return (
    <form className="card-create-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <Input
        id={`create-card-title-${listId}`}
        name="title"
        label="Card title"
        placeholder="Enter a title for this card"
        value={values.title}
        onChange={(e) => {
          setValues({ title: e.target.value });
          setFieldErrors({});
          setFormError(null);
        }}
        error={fieldErrors.title}
        required
      />

      <div className="org-form__actions">
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" isLoading={isSubmitting} loadingText="Adding...">
          Add card
        </Button>
      </div>
    </form>
  );
}
