import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Spinner } from '../../../components';
import { ApiClientError } from '../../../utils/apiError';
import { useAuth } from '../../auth';
import { useOrganizationMembers } from '../../members';
import { useBoardMembers } from '../hooks/useBoardMembers';
import type { BoardMemberDto, BoardRole, BoardSummary, OrganizationRole } from '../types';
import {
  canManageBoardMemberRow,
  canManageBoardMembers,
  getAssignableBoardRolesForTargetOrgRole,
  validateUpdateBoardMemberRole,
} from '../utils/validation';
import { AddBoardMemberForm } from './AddBoardMemberForm';

export interface BoardMembersPanelProps {
  board: BoardSummary;
  organizationRole?: OrganizationRole;
}

const ROLE_LABELS: Readonly<Record<BoardRole, string>> = {
  admin: 'Admin',
  member: 'Member',
  viewer: 'Viewer',
};

export function BoardMembersPanel({ board, organizationRole }: BoardMembersPanelProps) {
  const { user } = useAuth();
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
  } = useBoardMembers({ boardId: board.id });

  const { members: organizationMembers, isLoading: isLoadingOrgMembers } = useOrganizationMembers({
    organizationId: board.organizationId,
    limit: 50,
  });

  const [showAddForm, setShowAddForm] = useState(false);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, BoardRole>>({});
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setShowAddForm(false);
    setRoleDrafts({});
    setConfirmRemoveId(null);
    setActionSuccess(null);
    setActionError(null);
  }, [board.id]);

  const orgRoleByUserId = useMemo(() => {
    const map = new Map<string, OrganizationRole>();
    for (const orgMember of organizationMembers) {
      map.set(orgMember.userId, orgMember.role);
    }
    return map;
  }, [organizationMembers]);

  const existingBoardUserIds = useMemo(
    () => new Set(members.map((member) => member.userId)),
    [members],
  );

  if (!user) {
    return null;
  }

  const canManage = canManageBoardMembers({ organizationRole, boardRole: board.role });

  const handleUpdateRole = async (member: BoardMemberDto): Promise<void> => {
    const nextRole = roleDrafts[member.id] ?? member.role;
    const validation = validateUpdateBoardMemberRole(nextRole);
    if (!validation.valid) {
      setActionError(validation.errors.role ?? 'Please select a valid board role.');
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
      setActionSuccess(`Updated ${updated.user.name} to board ${updated.role}.`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to update board member role right now.');
      }
    }
  };

  const handleRemoveMember = async (member: BoardMemberDto): Promise<void> => {
    setActionError(null);
    setActionSuccess(null);
    try {
      await removeMember(member.id);
      setConfirmRemoveId(null);
      setActionSuccess(`Removed ${member.user.name} from ${board.name}.`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message);
      } else {
        setActionError('Unable to remove board member right now.');
      }
    }
  };

  return (
    <section className="surface-card org-members" aria-labelledby="board-members-heading">
      <div className="org-members__header">
        <div>
          <span className="dashboard-hero__eyebrow">Board Access Control</span>
          <h2 id="board-members-heading" className="section-heading">
            Board Members
          </h2>
          <p className="section-subtitle">
            {meta.total === 1 ? '1 active board member' : `${meta.total} active board members`}
          </p>
        </div>

        {canManage ? (
          <Button
            size="sm"
            variant={showAddForm ? 'secondary' : 'primary'}
            onClick={() => {
              setActionError(null);
              setActionSuccess(null);
              setShowAddForm((prev) => !prev);
            }}
          >
            {showAddForm ? 'Close' : 'Add board member'}
          </Button>
        ) : null}
      </div>

      {actionSuccess ? <Alert variant="success">{actionSuccess}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {showAddForm && canManage ? (
        <div className="org-members__add-box">
          <AddBoardMemberForm
            organizationMembers={organizationMembers}
            existingBoardUserIds={existingBoardUserIds}
            isLoadingOrgMembers={isLoadingOrgMembers}
            isSubmitting={isAdding}
            onAddMember={addMember}
            onAdded={(created) => {
              setShowAddForm(false);
              setActionError(null);
              setActionSuccess(`Added ${created.user.name} as board ${created.role}.`);
            }}
            onCancel={() => setShowAddForm(false)}
          />
        </div>
      ) : null}

      {isLoading ? (
        <div className="org-list__status" role="status" aria-live="polite">
          <Spinner size="sm" label="Loading board members" />
          <span>Loading board members...</span>
        </div>
      ) : isError ? (
        <div className="org-list__error">
          <Alert variant="error">{error?.message ?? 'Failed to load board members.'}</Alert>
          <Button variant="secondary" size="sm" onClick={() => void refetchMembers()}>
            Try again
          </Button>
        </div>
      ) : members.length === 0 ? (
        <div className="org-empty">
          <p className="org-empty__title">No board members found</p>
          <p className="org-empty__subtitle">Members assigned to this board will appear here.</p>
        </div>
      ) : (
        <>
          <ul className="member-list" aria-label="Board members">
            {members.map((member) => {
              const isSelf = member.userId === user.id;
              const canManageRow = canManageBoardMemberRow({
                actorOrgRole: organizationRole,
                actorBoardRole: board.role,
                actorUserId: user.id,
                targetMember: member,
              });
              const targetOrgRole = orgRoleByUserId.get(member.userId);
              const assignableRoles = getAssignableBoardRolesForTargetOrgRole(targetOrgRole);
              const draftRole = roleDrafts[member.id] ?? member.role;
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

                  {canManageRow ? (
                    <div className="member-row__controls">
                      <div className="member-row__role-group">
                        <label htmlFor={`board-member-role-${member.id}`} className="sr-only">
                          Board role for {member.user.name}
                        </label>
                        <select
                          id={`board-member-role-${member.id}`}
                          aria-label={`Board role for ${member.user.name}`}
                          className="member-row__select"
                          value={draftRole}
                          onChange={(e) => {
                            const next = e.target.value as BoardRole;
                            setRoleDrafts((prev) => ({ ...prev, [member.id]: next }));
                            setActionError(null);
                          }}
                          disabled={isUpdatingThis || isRemovingThis}
                        >
                          {assignableRoles.map((optionRole) => (
                            <option key={optionRole} value={optionRole}>
                              {ROLE_LABELS[optionRole]}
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
            <nav className="member-pagination" aria-label="Board members pagination">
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
