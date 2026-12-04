import { useQuery } from '@tanstack/react-query';
import { Alert, Spinner } from '../../../components';
import { listOrganizationMembersRequest } from '../../members/api/membersApi';
import type { OrganizationMemberDto, PaginatedResult } from '../types';

export interface CardAssigneeSelectorProps {
  organizationId: string | undefined;
  selectedAssigneeIds: readonly string[];
  canMutate: boolean;
  disabled?: boolean;
  onChange: (nextIds: string[]) => void;
}

export function CardAssigneeSelector({
  organizationId,
  selectedAssigneeIds,
  canMutate,
  disabled = false,
  onChange,
}: CardAssigneeSelectorProps) {
  const membersQuery = useQuery<PaginatedResult<OrganizationMemberDto>, Error>({
    queryKey: ['organization-members', organizationId ?? 'none', { page: 1, limit: 100 }],
    queryFn: () =>
      listOrganizationMembersRequest(organizationId!, {
        page: 1,
        limit: 100,
        sortOrder: 'asc',
      }),
    enabled: Boolean(organizationId),
  });

  if (!organizationId) {
    return null;
  }

  const members = membersQuery.data?.items ?? [];

  const toggleUser = (userId: string) => {
    if (selectedAssigneeIds.includes(userId)) {
      onChange(selectedAssigneeIds.filter((id) => id !== userId));
    } else {
      onChange([...selectedAssigneeIds, userId]);
    }
  };

  return (
    <div className="card-assignees">
      <span className="field__label">Assignees</span>
      {membersQuery.isLoading ? (
        <div className="org-list__status" role="status">
          <Spinner size="sm" label="Loading members" />
          <span>Loading members...</span>
        </div>
      ) : membersQuery.isError ? (
        <Alert variant="error">
          {membersQuery.error?.message ?? 'Unable to load organization members.'}
        </Alert>
      ) : members.length === 0 ? (
        <p className="field__hint">No organization members available.</p>
      ) : (
        <div className="card-assignees__list" role="group" aria-label="Card assignees">
          {members.map((member) => {
            const checked = selectedAssigneeIds.includes(member.userId);
            return (
              <label key={member.id} className="card-assignees__option">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!canMutate || disabled}
                  onChange={() => toggleUser(member.userId)}
                />
                <span>
                  {member.user.name} <span className="card-assignees__role">({member.role})</span>
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
