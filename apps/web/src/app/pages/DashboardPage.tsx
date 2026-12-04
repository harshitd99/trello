import { useState } from 'react';
import { Alert, Button } from '../../components';
import { ActivityFeed } from '../../features/activity';
import { useAuth } from '../../features/auth';
import { BoardDashboardSection } from '../../features/boards';
import { OrganizationMembersPanel } from '../../features/members';
import {
  CreateOrganizationForm,
  OrganizationList,
  OrganizationWorkspaceCard,
  useOrganizations,
} from '../../features/organizations';
import { useOrganizationRealtime } from '../../features/realtime';

export function DashboardPage() {
  const { user } = useAuth();
  const { selectedOrganization, staleSelectionNotice, dismissStaleSelectionNotice } =
    useOrganizations();
  useOrganizationRealtime(selectedOrganization?.id);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showOrgActivity, setShowOrgActivity] = useState(false);

  if (!user) {
    return null;
  }

  return (
    <div className="dashboard-grid">
      <section className="surface-card dashboard-hero" aria-labelledby="dashboard-heading">
        <span className="dashboard-hero__eyebrow">Authenticated Workspace</span>
        <h1 id="dashboard-heading" className="dashboard-hero__title">
          Welcome, {user.name}
        </h1>
        <p className="dashboard-hero__subtitle">
          Select an organization below or create a new workspace to organize boards, team members,
          and collaborative workflows.
        </p>

        <dl className="account-details">
          <div className="account-details__item">
            <dt className="account-details__label">Username</dt>
            <dd className="account-details__value">@{user.username}</dd>
          </div>
          <div className="account-details__item">
            <dt className="account-details__label">Email</dt>
            <dd className="account-details__value">{user.email}</dd>
          </div>
          <div className="account-details__item">
            <dt className="account-details__label">Account status</dt>
            <dd className="account-details__value">{user.status}</dd>
          </div>
          <div className="account-details__item">
            <dt className="account-details__label">Role</dt>
            <dd className="account-details__value">{user.globalRole}</dd>
          </div>
        </dl>
      </section>

      {staleSelectionNotice ? (
        <div className="org-notice">
          <Alert variant="info">{staleSelectionNotice}</Alert>
          <Button variant="ghost" size="sm" onClick={dismissStaleSelectionNotice}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <div className="org-workspace">
        <section className="surface-card org-sidebar" aria-labelledby="organizations-heading">
          <div className="org-sidebar__header">
            <div>
              <h2 id="organizations-heading" className="section-heading">
                Organizations
              </h2>
              <p className="section-subtitle">Workspaces you belong to</p>
            </div>

            <Button
              size="sm"
              variant={showCreateForm ? 'secondary' : 'primary'}
              onClick={() => setShowCreateForm((prev) => !prev)}
            >
              {showCreateForm ? 'Close' : 'New organization'}
            </Button>
          </div>

          {showCreateForm ? (
            <div className="org-sidebar__create">
              <CreateOrganizationForm
                onCreated={() => setShowCreateForm(false)}
                onCancel={() => setShowCreateForm(false)}
              />
            </div>
          ) : null}

          <OrganizationList
            onRequestCreate={showCreateForm ? undefined : () => setShowCreateForm(true)}
          />
        </section>

        <div className="org-workspace__main">
          <OrganizationWorkspaceCard />
          <BoardDashboardSection />
          <OrganizationMembersPanel />
          {selectedOrganization ? (
            <div className="org-activity-toggle">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowOrgActivity((prev) => !prev)}
              >
                {showOrgActivity ? 'Hide workspace activity' : 'View workspace activity'}
              </Button>
              {showOrgActivity ? (
                <ActivityFeed
                  scope="organization"
                  targetId={selectedOrganization.id}
                  title="Workspace activity"
                />
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
