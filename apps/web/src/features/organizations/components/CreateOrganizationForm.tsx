import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { useOrganizations } from '../hooks/useOrganizations';
import type {
  CreateOrganizationField,
  CreateOrganizationFormValues,
  FieldErrors,
  OrganizationSummary,
} from '../types';
import { validateCreateOrganizationForm } from '../utils/validation';

export interface CreateOrganizationFormProps {
  onCreated?: (organization: OrganizationSummary) => void;
  onCancel?: () => void;
}

const INITIAL_VALUES: CreateOrganizationFormValues = {
  name: '',
  slug: '',
  description: '',
};

export function CreateOrganizationForm({ onCreated, onCancel }: CreateOrganizationFormProps) {
  const { createOrganization, isCreating } = useOrganizations();
  const [values, setValues] = useState<CreateOrganizationFormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<CreateOrganizationField>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const handleFieldChange = (field: CreateOrganizationField, value: string): void => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const validation = validateCreateOrganizationForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      const created = await createOrganization(validation.data);
      setValues(INITIAL_VALUES);
      setFieldErrors({});
      onCreated?.(created);
    } catch (error) {
      if (error instanceof ApiClientError) {
        const nextFieldErrors: FieldErrors<CreateOrganizationField> = {};
        for (const field of ['name', 'slug', 'description'] as const) {
          if (error.fieldErrors[field]) {
            nextFieldErrors[field] = error.fieldErrors[field];
          }
        }
        if (Object.keys(nextFieldErrors).length > 0) {
          setFieldErrors(nextFieldErrors);
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to create organization right now. Please try again.');
      }
    }
  };

  return (
    <form className="org-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <Input
        id="org-name"
        name="name"
        label="Organization name"
        placeholder="e.g. Engineering Core"
        value={values.name}
        onChange={(e) => handleFieldChange('name', e.target.value)}
        error={fieldErrors.name}
        required
      />

      <Input
        id="org-slug"
        name="slug"
        label="Workspace slug (optional)"
        placeholder="e.g. engineering-core"
        hint="Lowercase letters, numbers, and hyphens. Leave blank to generate automatically."
        value={values.slug}
        onChange={(e) => handleFieldChange('slug', e.target.value)}
        error={fieldErrors.slug}
      />

      <Input
        id="org-description"
        name="description"
        label="Description (optional)"
        placeholder="Short summary of what this workspace coordinates"
        value={values.description}
        onChange={(e) => handleFieldChange('description', e.target.value)}
        error={fieldErrors.description}
      />

      <div className="org-form__actions">
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isCreating}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" isLoading={isCreating} loadingText="Creating...">
          Create organization
        </Button>
      </div>
    </form>
  );
}
