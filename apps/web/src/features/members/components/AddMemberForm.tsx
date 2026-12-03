import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type {
  AddMemberField,
  AddMemberFormValues,
  AddMemberLookupMode,
  AddOrganizationMemberInput,
  AssignableOrganizationRole,
  MemberFieldErrors,
  OrganizationMemberDto,
  OrganizationRole,
} from '../types';
import { getAssignableMemberRoles, validateAddMemberForm } from '../utils/validation';

export interface AddMemberFormProps {
  actorRole: OrganizationRole;
  isSubmitting: boolean;
  onAddMember: (input: AddOrganizationMemberInput) => Promise<OrganizationMemberDto>;
  onAdded?: (member: OrganizationMemberDto) => void;
  onCancel?: () => void;
}

const ROLE_LABELS: Readonly<Record<AssignableOrganizationRole, string>> = {
  admin: 'Admin',
  member: 'Member',
  viewer: 'Viewer',
};

export function AddMemberForm({
  actorRole,
  isSubmitting,
  onAddMember,
  onAdded,
  onCancel,
}: AddMemberFormProps) {
  const assignableRoles = getAssignableMemberRoles(actorRole);
  const defaultRole: AssignableOrganizationRole = assignableRoles.includes('member')
    ? 'member'
    : (assignableRoles[0] ?? 'viewer');

  const [values, setValues] = useState<AddMemberFormValues>({
    mode: 'email',
    email: '',
    userId: '',
    role: defaultRole,
  });
  const [fieldErrors, setFieldErrors] = useState<MemberFieldErrors<AddMemberField>>({});
  const [formError, setFormError] = useState<string | null>(null);

  if (assignableRoles.length === 0) {
    return null;
  }

  const handleModeChange = (mode: AddMemberLookupMode): void => {
    setValues((prev) => ({ ...prev, mode }));
    setFieldErrors({});
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const validation = validateAddMemberForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      const created = await onAddMember(validation.data);
      setValues({
        mode: values.mode,
        email: '',
        userId: '',
        role: defaultRole,
      });
      setFieldErrors({});
      onAdded?.(created);
    } catch (error) {
      if (error instanceof ApiClientError) {
        const nextErrors: MemberFieldErrors<AddMemberField> = {};
        for (const field of ['email', 'userId', 'role'] as const) {
          if (error.fieldErrors[field]) {
            nextErrors[field] = error.fieldErrors[field];
          }
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors(nextErrors);
        }
        setFormError(error.message);
      } else {
        setFormError('Unable to add organization member right now.');
      }
    }
  };

  return (
    <form className="member-add-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <div className="member-add-form__modes" role="group" aria-label="Member lookup method">
        <Button
          size="sm"
          variant={values.mode === 'email' ? 'primary' : 'secondary'}
          onClick={() => handleModeChange('email')}
          disabled={isSubmitting}
        >
          By email
        </Button>
        <Button
          size="sm"
          variant={values.mode === 'userId' ? 'primary' : 'secondary'}
          onClick={() => handleModeChange('userId')}
          disabled={isSubmitting}
        >
          By user ID
        </Button>
      </div>

      <div className="member-add-form__fields">
        {values.mode === 'email' ? (
          <Input
            id="add-member-email"
            name="email"
            type="email"
            label="User email"
            placeholder="teammate@example.com"
            value={values.email}
            onChange={(e) => {
              setValues((prev) => ({ ...prev, email: e.target.value }));
              setFieldErrors((prev) => ({ ...prev, email: undefined }));
              setFormError(null);
            }}
            error={fieldErrors.email}
            disabled={isSubmitting}
            autoComplete="off"
          />
        ) : (
          <Input
            id="add-member-user-id"
            name="userId"
            type="text"
            label="User ID"
            placeholder="24-character hexadecimal user ID"
            value={values.userId}
            onChange={(e) => {
              setValues((prev) => ({ ...prev, userId: e.target.value }));
              setFieldErrors((prev) => ({ ...prev, userId: undefined }));
              setFormError(null);
            }}
            error={fieldErrors.userId}
            disabled={isSubmitting}
            autoComplete="off"
          />
        )}

        <div className="field">
          <label className="field__label" htmlFor="add-member-role">
            Role
          </label>
          <select
            id="add-member-role"
            name="role"
            className={`field__input${fieldErrors.role ? ' field__input--error' : ''}`}
            value={values.role}
            onChange={(e) => {
              setValues((prev) => ({
                ...prev,
                role: e.target.value as AssignableOrganizationRole,
              }));
              setFieldErrors((prev) => ({ ...prev, role: undefined }));
              setFormError(null);
            }}
            disabled={isSubmitting}
          >
            {assignableRoles.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
          {fieldErrors.role ? (
            <p className="field__error" role="alert">
              {fieldErrors.role}
            </p>
          ) : null}
        </div>
      </div>

      <div className="org-form__actions">
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" isLoading={isSubmitting} loadingText="Adding member...">
          Add to organization
        </Button>
      </div>
    </form>
  );
}
