import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { useOrganizations } from '../hooks/useOrganizations';
import type { FieldErrors, UpdateOrganizationField, UpdateOrganizationFormValues } from '../types';
import { validateUpdateOrganizationForm } from '../utils/validation';

export function OrganizationWorkspaceCard() {
  const { selectedOrganization, updateOrganization, deleteOrganization, isUpdating, isDeleting } =
    useOrganizations();

  const [isEditing, setIsEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [values, setValues] = useState<UpdateOrganizationFormValues>({
    name: '',
    slug: '',
    description: '',
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<UpdateOrganizationField>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  useEffect(() => {
    setIsEditing(false);
    setConfirmDelete(false);
    setFieldErrors({});
    setActionError(null);
    setActionSuccess(null);

    if (selectedOrganization) {
      setValues({
        name: selectedOrganization.name,
        slug: selectedOrganization.slug,
        description: selectedOrganization.description ?? '',
      });
    }
  }, [selectedOrganization]);

  if (!selectedOrganization) {
    return (
      <section className="surface-card org-detail-empty" aria-labelledby="active-org-heading">
        <h2 id="active-org-heading" className="section-heading">
          Active Organization
        </h2>
        <p className="section-subtitle">
          Select an organization from the list or create a new workspace to view its details.
        </p>
      </section>
    );
  }

  // Presentation-only UI gating; all authorization is strictly enforced on the backend.
  const canEdit = selectedOrganization.role === 'owner' || selectedOrganization.role === 'admin';
  const canDelete = selectedOrganization.role === 'owner';

  const handleFieldChange = (field: UpdateOrganizationField, value: string): void => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    setActionError(null);
  };

  const handleUpdateSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const validation = validateUpdateOrganizationForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      await updateOrganization(selectedOrganization.id, validation.data);
      setIsEditing(false);
      setActionSuccess('Organization settings updated.');
    } catch (error) {
      if (error instanceof ApiClientError) {
        const nextErrors: FieldErrors<UpdateOrganizationField> = {};
        for (const field of ['name', 'slug', 'description'] as const) {
          if (error.fieldErrors[field]) {
            nextErrors[field] = error.fieldErrors[field];
          }
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors(nextErrors);
        }
        setActionError(error.message);
      } else {
        setActionError('Unable to update organization right now.');
      }
    }
  };

  const handleDelete = async (): Promise<void> => {
    setActionError(null);
    try {
      await deleteOrganization(selectedOrganization.id);
      setConfirmDelete(false);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setActionError(error.message);
      } else {
        setActionError('Unable to delete organization right now.');
      }
    }
  };

  return (
    <section className="surface-card org-detail" aria-labelledby="active-org-heading">
      <div className="org-detail__header">
        <div>
          <span className="dashboard-hero__eyebrow">Selected Workspace</span>
          <h2 id="active-org-heading" className="org-detail__title">
            {selectedOrganization.name}
          </h2>
          <p className="org-detail__slug">/{selectedOrganization.slug}</p>
        </div>
        <span className={`role-badge role-badge--${selectedOrganization.role}`}>
          {selectedOrganization.role}
        </span>
      </div>

      {selectedOrganization.description ? (
        <p className="org-detail__description">{selectedOrganization.description}</p>
      ) : (
        <p className="org-detail__description org-detail__description--muted">
          No workspace description provided.
        </p>
      )}

      {actionSuccess ? <Alert variant="success">{actionSuccess}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {isEditing && canEdit ? (
        <form className="org-form" onSubmit={(e) => void handleUpdateSubmit(e)} noValidate>
          <Input
            id="edit-org-name"
            name="name"
            label="Organization name"
            value={values.name}
            onChange={(e) => handleFieldChange('name', e.target.value)}
            error={fieldErrors.name}
          />
          <Input
            id="edit-org-slug"
            name="slug"
            label="Workspace slug"
            value={values.slug}
            onChange={(e) => handleFieldChange('slug', e.target.value)}
            error={fieldErrors.slug}
          />
          <Input
            id="edit-org-description"
            name="description"
            label="Description"
            value={values.description}
            onChange={(e) => handleFieldChange('description', e.target.value)}
            error={fieldErrors.description}
          />
          <div className="org-form__actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsEditing(false);
                setFieldErrors({});
                setActionError(null);
              }}
              disabled={isUpdating}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" isLoading={isUpdating} loadingText="Saving...">
              Save changes
            </Button>
          </div>
        </form>
      ) : null}

      {canEdit || canDelete ? (
        <div className="org-detail__actions">
          {canEdit && !isEditing ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setActionSuccess(null);
                setActionError(null);
                setIsEditing(true);
              }}
            >
              Edit workspace
            </Button>
          ) : null}

          {canDelete && !confirmDelete ? (
            <Button
              variant="ghost"
              size="sm"
              className="btn--danger-text"
              onClick={() => {
                setActionSuccess(null);
                setActionError(null);
                setConfirmDelete(true);
              }}
            >
              Delete workspace
            </Button>
          ) : null}
        </div>
      ) : null}

      {canDelete && confirmDelete ? (
        <div className="org-delete-confirm" role="region" aria-label="Confirm deletion">
          <p className="org-delete-confirm__text">
            Delete <strong>{selectedOrganization.name}</strong>? This removes the organization and
            all organization memberships.
          </p>
          <div className="org-form__actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDelete(false)}
              disabled={isDeleting}
            >
              Keep workspace
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="btn--danger"
              isLoading={isDeleting}
              loadingText="Deleting..."
              onClick={() => void handleDelete()}
            >
              Confirm delete
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
