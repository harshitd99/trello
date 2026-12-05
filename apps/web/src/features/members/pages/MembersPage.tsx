import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../../components';
import { useOrganizations } from '../../organizations';
import { useOrganizationRealtime } from '../../realtime';
import { OrganizationMembersPanel } from '../components/OrganizationMembersPanel';

export function MembersPage() {
  const { selectedOrganization } = useOrganizations();
  useOrganizationRealtime(selectedOrganization?.id);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div className="page-header__title-group">
          <h1 className="page-header__title">Members</h1>
          <p className="page-header__subtitle">
            {selectedOrganization
              ? `Manage access and roles for ${selectedOrganization.name}.`
              : 'Select a workspace to view and manage its members.'}
          </p>
        </div>

        {selectedOrganization ? (
          <Link
            to={`/workspaces/${selectedOrganization.id}`}
            className="btn btn--secondary btn--sm"
          >
            Workspace overview
          </Link>
        ) : null}
      </header>

      {selectedOrganization ? (
        <OrganizationMembersPanel enableFilters />
      ) : (
        <section className="surface-card">
          <EmptyState
            icon={<Users size={22} />}
            title="No workspace selected"
            description="Choose or create a workspace from the dashboard to manage members."
            action={
              <Link to="/dashboard" className="btn btn--primary btn--sm">
                Go to dashboard
              </Link>
            }
          />
        </section>
      )}
    </div>
  );
}
