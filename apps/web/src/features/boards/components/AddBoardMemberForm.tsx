import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Alert, Button } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import type { OrganizationMemberDto } from '../../members';
import type {
  AddBoardMemberField,
  AddBoardMemberInput,
  BoardFieldErrors,
  BoardMemberDto,
  BoardRole,
} from '../types';
import {
  getAssignableBoardRolesForTargetOrgRole,
  validateAddBoardMemberForm,
} from '../utils/validation';

export interface AddBoardMemberFormProps {
  organizationMembers: OrganizationMemberDto[];
  existingBoardUserIds: ReadonlySet<string>;
  isLoadingOrgMembers: boolean;
  isSubmitting: boolean;
  onAddMember: (input: AddBoardMemberInput) => Promise<BoardMemberDto>;
  onAdded: (member: BoardMemberDto) => void;
  onCancel?: () => void;
}

const ROLE_LABELS: Readonly<Record<BoardRole, string>> = {
  admin: 'Admin',
  member: 'Member',
  viewer: 'Viewer',
};

export function AddBoardMemberForm({
  organizationMembers,
  existingBoardUserIds,
  isLoadingOrgMembers,
  isSubmitting,
  onAddMember,
  onAdded,
  onCancel,
}: AddBoardMemberFormProps) {
  const candidates = useMemo(
    () => organizationMembers.filter((m) => !existingBoardUserIds.has(m.userId)),
    [organizationMembers, existingBoardUserIds],
  );

  const [selectedUserId, setSelectedUserId] = useState<string>(() => candidates[0]?.userId ?? '');
  const [role, setRole] = useState<BoardRole>('member');
  const [fieldErrors, setFieldErrors] = useState<BoardFieldErrors<AddBoardMemberField>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const selectedCandidate = useMemo(
    () => candidates.find((c) => c.userId === selectedUserId) ?? null,
    [candidates, selectedUserId],
  );

  const allowedRoles = useMemo(
    () => getAssignableBoardRolesForTargetOrgRole(selectedCandidate?.role),
    [selectedCandidate?.role],
  );

  useEffect(() => {
    if (candidates.length === 0) {
      setSelectedUserId('');
      return;
    }
    if (!candidates.some((c) => c.userId === selectedUserId)) {
      setSelectedUserId(candidates[0]!.userId);
    }
  }, [candidates, selectedUserId]);

  useEffect(() => {
    if (!allowedRoles.includes(role)) {
      setRole(allowedRoles[0] ?? 'viewer');
    }
  }, [allowedRoles, role]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setFormError(null);

    const validation = validateAddBoardMemberForm({ userId: selectedUserId, role });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    try {
      const created = await onAddMember(validation.data);
      setFieldErrors({});
      onAdded(created);
    } catch (error) {
      if (error instanceof ApiClientError) {
        const nextErrors: BoardFieldErrors<AddBoardMemberField> = {};
        if (error.fieldErrors.userId) {
          nextErrors.userId = error.fieldErrors.userId;
        }
        if (error.fieldErrors.role) {
          nextErrors.role = error.fieldErrors.role;
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors(nextErrors);
        }
        setFormError(error.message);
        return;
      }

      setFormError('Unable to add board member right now. Please try again.');
    }
  };

  if (isLoadingOrgMembers) {
    return <p className="section-subtitle">Loading organization members...</p>;
  }

  if (candidates.length === 0) {
    return (
      <div className="org-empty">
        <p className="org-empty__title">All organization members are already on this board</p>
        <p className="org-empty__subtitle">
          Add new users to the organization first before assigning them to this board.
        </p>
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel}>
            Close
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <form className="member-add-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <div className="member-add-form__fields">
        <div className="field">
          <label htmlFor="board-add-member-user" className="field__label">
            Organization member
          </label>
          <select
            id="board-add-member-user"
            className="field__input"
            value={selectedUserId}
            onChange={(e) => {
              setSelectedUserId(e.target.value);
              setFieldErrors((prev) => ({ ...prev, userId: undefined }));
              setFormError(null);
            }}
          >
            {candidates.map((candidate) => (
              <option key={candidate.userId} value={candidate.userId}>
                {candidate.user.name} (@{candidate.user.username}) · org {candidate.role}
              </option>
            ))}
          </select>
          {fieldErrors.userId ? (
            <p className="field__error" role="alert">
              {fieldErrors.userId}
            </p>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="board-add-member-role" className="field__label">
            Board role
          </label>
          <select
            id="board-add-member-role"
            className="field__input"
            value={role}
            onChange={(e) => {
              setRole(e.target.value as BoardRole);
              setFieldErrors((prev) => ({ ...prev, role: undefined }));
              setFormError(null);
            }}
          >
            {allowedRoles.map((optionRole) => (
              <option key={optionRole} value={optionRole}>
                {ROLE_LABELS[optionRole]}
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

      {selectedCandidate?.role === 'viewer' ? (
        <p className="field__hint">
          Organization viewers can only hold the read-only Viewer role on boards.
        </p>
      ) : null}

      <div className="org-form__actions">
        {onCancel ? (
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="sm" isLoading={isSubmitting} loadingText="Adding...">
          Add to board
        </Button>
      </div>
    </form>
  );
}
