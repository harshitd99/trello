import { useEffect, useState } from 'react';
import { Alert, Button, Spinner } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { useAuth } from '../../auth';
import { useOrganizations } from '../../organizations';
import { useOrganizationMembers } from '../hooks/useOrganizationMembers';
import type { AssignableOrganizationRole, OrganizationMemberDto } from '../types';
import {
  canManageOrganizationMember,
  getAssignableMemberRoles,
  validateUpdateMemberRole,
} from '../utils/validation';
import { AddMemberForm } from './AddMemberForm';

const ROLE_LABELS: Readonly<Record<AssignableOrganizationRole, string>> = {
  admin: 'Admin',
  member: 'Member',
  viewer: 'Viewer',
};

export function OrganizationMembersPanel() {
  const { user } = useAuth();
  const { selectedOrganization } = useOrganizations();
  const {
    members,
    meta,
    setPage,
    isLoading,
    isFetching,
    isError,
    error,
    refetchMembers,
    addMember,
    updateMemberRole,
    removeMember,
    isAdding,
    updatingMemberId,
    removingMemberId,
  } = useOrganizationMembers({ organizationId: selectedOrganization?.id });

  const [showAddForm, setShowAddForm] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, AssignableOrganizationRole>>({});
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setShowAddForm(false);
    setRoleDrafts({});
    setConfirmRemoveId(null);
    setActionSuccess(null);
    setActionError(null);
  }, [selectedOrganization?.id]);

  if (!selectedOrganization || !user) {
    return null;
  }

  const assignableRoles = getAssignableMemberRoles(selectedOrganization.role);
  const canAddMembers = assignableRoles.length > 0;

  const handleUpdateRole = async (member: OrganizationMemberDto): Promise<void> => {
    const nextRole = roleDrafts[member.id] ?? (member.role as AssignableOrganizationRole);
    const validation = validateUpdateMemberRole(nextRole);
    if (!validation.valid) {
      setActionError(validation.errors.role ?? 'Please select a valid role.');
      return;
    }

    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await updateMemberRole(member.id, validation.data);
      setRoleDrafts((prev) => {
        const next = { ...prev };
        delete next[member.id];
        return next;
      });
      setActionSuccess(`Updated ${updated.user.name} to ${updated.role}.`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to update member role right now.');
      }
    }
  };

  const handleRemoveMember = async (member: OrganizationMemberDto): Promise<void> => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await removeMember(member.id);
      setConfirmRemoveId(null);
      setActionSuccess(`Removed ${member.user.name} from ${selectedOrganization.name}.`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to remove member right now.');
      }
    }
  };

  return (
    <section className="surface-card org-members" aria-labelledby="org-members-heading">
      <div className="org-members__header">
        <div>
          <span className="dashboard-hero__eyebrow">Access Control</span>
          <h2 id="org-members-heading" className="section-heading">
            Organization Members
          </h2>
          <p className="section-subtitle">
            {meta.total === 1
              ? '1 active member in this workspace'
              : `${meta.total} active members in this workspace`}
          </p>
        </div>

        {canAddMembers ? (
          <Button
            size="sm"
            variant={showAddForm ? 'secondary' : 'primary'}
            onClick={() => {
              setActionError(null);
              setActionSuccess(null);
              setShowAddForm((prev) => !prev);
            }}
          >
            {showAddForm ? 'Close' : 'Add member'}
          </Button>
        ) : null}
      </div>

      {actionSuccess ? <Alert variant="success">{actionSuccess}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {showAddForm && canAddMembers ? (
        <div className="org-members__add-box">
          <AddMemberForm
            actorRole={selectedOrganization.role}
            isSubmitting={isAdding}
            onAddMember={addMember}
            onAdded={(created) => {
              setShowAddForm(false);
              setActionError(null);
              setActionSuccess(`Added ${created.user.name} as ${created.role}.`);
            }}
            onCancel={() => setShowAddForm(false)}
          />
        </div>
      ) : null}

      {isLoading ? (
        <div className="org-list__status" role="status" aria-live="polite">
          <Spinner size="sm" label="Loading members" />
          <span>Loading members...</span>
        </div>
      ) : isError ? (
        <div className="org-list__error">
          <Alert variant="error">{error?.message ?? 'Failed to load organization members.'}</Alert>
          <Button variant="secondary" size="sm" onClick={() => void refetchMembers()}>
            Try again
          </Button>
        </div>
      ) : members.length === 0 ? (
        <div className="org-empty">
          <p className="org-empty__title">No members found</p>
          <p className="org-empty__subtitle">
            Members assigned to this organization will appear here.
          </p>
        </div>
      ) : (
        <>
          <ul className="member-list" aria-label="Organization members">
            {members.map((member) => {
              const isSelf = member.userId === user.id;
              const canManage = canManageOrganizationMember({
                actorRole: selectedOrganization.role,
                actorUserId: user.id,
                organizationOwnerId: selectedOrganization.ownerId,
                targetMember: member,
              });
              const draftRole =
                roleDrafts[member.id] ?? (member.role as AssignableOrganizationRole);
              const isUpdatingThis = updatingMemberId === member.id;
              const isRemovingThis = removingMemberId === member.id;
              const isConfirmingRemove = confirmRemoveId === member.id;
              const roleChanged = draftRole !== member.role;

              return (
                <li key={member.id} className="member-row">
                  <div className="member-row__identity">
                    <div className="member-row__title">
                      <span className="member-row__name">{member.user.name}</span>
                      {isSelf ? <span className="member-row__you">You</span> : null}
                      <span className={`role-badge role-badge--${member.role}`}>{member.role}</span>
                    </div>
                    <p className="member-row__meta">
                      @{member.user.username} · {member.user.email}
                    </p>
                  </div>

                  {canManage ? (
                    <div className="member-row__controls">
                      <div className="member-row__role-group">
                        <label htmlFor={`member-role-${member.id}`} className="sr-only">
                          Role for {member.user.name}
                        </label>
                        <select
                          id={`member-role-${member.id}`}
                          aria-label={`Role for ${member.user.name}`}
                          className="member-row__select"
                          value={draftRole}
                          onChange={(e) => {
                            const next = e.target.value as AssignableOrganizationRole;
                            setRoleDrafts((prev) => ({ ...prev, [member.id]: next }));
                            setActionError(null);
                          }}
                          disabled={isUpdatingThis || isRemovingThis}
                        >
                          {assignableRoles.map((role) => (
                            <option key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </option>
                          ))}
                        </select>

                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!roleChanged || isUpdatingThis || isRemovingThis}
                          isLoading={isUpdatingThis}
                          loadingText="Saving..."
                          onClick={() => void handleUpdateRole(member)}
                        >
                          Update role
                        </Button>
                      </div>

                      {!isConfirmingRemove ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="btn--danger-text"
                          disabled={isUpdatingThis || isRemovingThis}
                          onClick={() => {
                            setActionError(null);
                            setActionSuccess(null);
                            setConfirmRemoveId(member.id);
                          }}
                        >
                          Remove
                        </Button>
                      ) : (
                        <div className="member-row__confirm">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={isRemovingThis}
                            onClick={() => setConfirmRemoveId(null)}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            className="btn--danger"
                            isLoading={isRemovingThis}
                            loadingText="Removing..."
                            onClick={() => void handleRemoveMember(member)}
                          >
                            Confirm remove
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {meta.totalPages > 1 ? (
            <nav className="member-pagination" aria-label="Members pagination">
              <span className="member-pagination__summary">
                Page {meta.page} of {meta.totalPages} ({meta.total} total)
              </span>
              <div className="member-pagination__buttons">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!meta.hasPreviousPage || isFetching}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!meta.hasNextPage || isFetching}
                  onClick={() => setPage((prev) => prev + 1)}
                >
                  Next
                </Button>
              </div>
            </nav>
          ) : null}
        </>
      )}
    </section>
  );
}
