import { Alert, Button, Spinner } from '../../../components';
import { useOrganizations } from '../hooks/useOrganizations';

export interface OrganizationListProps {
  onRequestCreate?: () => void;
}

export function OrganizationList({ onRequestCreate }: OrganizationListProps) {
  const {
    organizations,
    selectedOrganizationId,
    selectOrganization,
    isLoading,
    isError,
    error,
    refetchOrganizations,
  } = useOrganizations();

  if (isLoading) {
    return (
      <div className="org-list__status" role="status">
        <Spinner size="sm" label="Loading organizations" />
        <span>Loading organizations...</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="org-list__error">
        <Alert variant="error">{error?.message || 'Unable to load your organizations.'}</Alert>
        <Button variant="secondary" size="sm" onClick={() => void refetchOrganizations()}>
          Retry
        </Button>
      </div>
    );
  }

  if (organizations.length === 0) {
    return (
      <div className="org-empty">
        <p className="org-empty__title">No organizations yet</p>
        <p className="org-empty__subtitle">
          Create your first organization to isolate boards, members, and project workflows.
        </p>
        {onRequestCreate ? (
          <Button size="sm" onClick={onRequestCreate}>
            Create first organization
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <ul className="org-list" aria-label="Your organizations">
      {organizations.map((org) => {
        const isSelected = org.id === selectedOrganizationId;
        return (
          <li key={org.id} className="org-list__item">
            <button
              type="button"
              className={`org-card-btn ${isSelected ? 'org-card-btn--active' : ''}`}
              aria-pressed={isSelected}
              onClick={() => selectOrganization(org.id)}
            >
              <div className="org-card-btn__header">
                <span className="org-card-btn__name">{org.name}</span>
                <span className={`role-badge role-badge--${org.role}`}>{org.role}</span>
              </div>
              <span className="org-card-btn__slug">/{org.slug}</span>
              {org.description ? (
                <p className="org-card-btn__description">{org.description}</p>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
