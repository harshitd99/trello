import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type { CreateListInput, List, ListFieldErrors, ListFormValues } from '../types';
import { validateCreateListForm } from '../utils/validation';

export interface CreateListFormProps {
  isSubmitting: boolean;
  onCreateList: (input: CreateListInput) => Promise<List>;
  onCreated?: (list: List) => void;
  onCancel?: () => void;
}

const INITIAL_VALUES: ListFormValues = { name: '' };

export function CreateListForm({
  isSubmitting,
  onCreateList,
  onCreated,
  onCancel,
}: CreateListFormProps) {
  const [values, setValues] = useState<ListFormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<ListFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const validation = validateCreateListForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      const created = await onCreateList(validation.data);
      setValues(INITIAL_VALUES);
      setFieldErrors({});
      onCreated?.(created);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.fieldErrors.name) {
          setFieldErrors({ name: error.fieldErrors.name });
        }
        setFormError(error.message);
        return;
      }

      setFormError('Unable to create list right now. Please try again.');
    }
  };

  return (
    <form className="org-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <Input
        id="create-list-name"
        name="name"
        label="List name"
        placeholder="To Do"
        value={values.name}
        onChange={(e) => {
          setValues({ name: e.target.value });
          setFieldErrors({});
          setFormError(null);
        }}
        error={fieldErrors.name}
        required
      />

      <div className="org-form__actions">
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" isLoading={isSubmitting} loadingText="Creating...">
          Create list
        </Button>
      </div>
    </form>
  );
}
