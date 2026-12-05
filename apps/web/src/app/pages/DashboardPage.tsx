import { ArrowRight, Bell, Building2, FolderKanban, Plus, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Avatar, Badge, Button, EmptyState, SkeletonList, StatCard } from '../../components';
import { ActivityFeed } from '../../features/activity';
import { useAuth } from '../../features/auth';
import { BoardDashboardSection, useBoards } from '../../features/boards';
import { OrganizationMembersPanel, useOrganizationMembers } from '../../features/members';
import { useNotifications } from '../../features/notifications/hooks/useNotifications';
import {
  CreateOrganizationForm,
  OrganizationList,
  OrganizationWorkspaceCard,
  useOrganizations,
} from '../../features/organizations';
import { useOrganizationRealtime } from '../../features/realtime';
import { formatRelativeTime, getBoardAccent } from '../../utils/boardVisuals';

export function DashboardPage() {
  const { user } = useAuth();
  const {
    organizations,
    selectedOrganization,
    selectOrganization,
    staleSelectionNotice,
    dismissStaleSelectionNotice,
  } = useOrganizations();
  useOrganizationRealtime(selectedOrganization?.id);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showOrgActivity, setShowOrgActivity] = useState(false);

  const recentBoardsQuery = useBoards({ allowAllOrganizations: true, limit: 6 });
  const activeOrgMembersQuery = useOrganizationMembers({
    organizationId: selectedOrganization?.id,
    limit: 10,
  });
  const { unreadCount } = useNotifications(false);

  const orgNameMap = useMemo(
    () => new Map(organizations.map((org) => [org.id, org.name])),
    [organizations],
  );

  if (!user) {
    return null;
  }

  return (
    <div className="page-stack">
      <section className="surface-card dashboard-hero" aria-labelledby="dashboard-heading">
        <div className="dashboard-welcome">
          <div className="page-header__title-group">
            <span className="dashboard-hero__eyebrow">Workspace Home</span>
            <h1 id="dashboard-heading" className="dashboard-hero__title">
              Welcome, {user.name}
            </h1>
            <p className="dashboard-hero__subtitle">
              Track active workspaces, jump into recent boards, and collaborate in real time.
            </p>
            <div className="dashboard-welcome__meta">
              <Badge variant="neutral">@{user.username}</Badge>
              <Badge variant="info">{user.email}</Badge>
              <Badge variant="success">{user.status}</Badge>
              <Badge variant="primary">{user.globalRole}</Badge>
            </div>
          </div>

          <div className="page-header__actions">
            <Button
              size="sm"
              variant={showCreateForm ? 'secondary' : 'primary'}
              onClick={() => setShowCreateForm((prev) => !prev)}
            >
              <Plus size={15} aria-hidden="true" />
              <span>{showCreateForm ? 'Close' : 'New organization'}</span>
            </Button>
            <Link to="/boards" className="btn btn--secondary btn--sm">
              <FolderKanban size={15} aria-hidden="true" />
              <span>Browse boards</span>
            </Link>
            {selectedOrganization ? (
              <Link
                to={`/workspaces/${selectedOrganization.id}`}
                className="btn btn--ghost btn--sm"
              >
                <span>Open workspace</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {staleSelectionNotice ? (
        <div className="org-notice">
          <Alert variant="info">{staleSelectionNotice}</Alert>
          <Button variant="ghost" size="sm" onClick={dismissStaleSelectionNotice}>
            Dismiss
          </Button>
        </div>
      ) : null}

      <section className="stats-grid" aria-label="Workspace summary metrics">
        <StatCard
          label="Workspaces"
          value={organizations.length}
          icon={<Building2 size={20} />}
          tone="indigo"
        />
        <StatCard
          label="Accessible Boards"
          value={recentBoardsQuery.isError ? '—' : recentBoardsQuery.meta.total}
          icon={<FolderKanban size={20} />}
          tone="blue"
        />
        <StatCard
          label={
            selectedOrganization ? `${selectedOrganization.name} Members` : 'Workspace Members'
          }
          value={
            selectedOrganization && !activeOrgMembersQuery.isError
              ? activeOrgMembersQuery.meta.total
              : '—'
          }
          icon={<Users size={20} />}
          tone="emerald"
        />
        <StatCard
          label="Unread Notifications"
          value={unreadCount}
          icon={<Bell size={20} />}
          tone="amber"
        />
      </section>

      {organizations.length > 0 ? (
        <section className="surface-card" aria-labelledby="your-workspaces-heading">
          <div className="section-header-row">
            <div>
              <h2 id="your-workspaces-heading" className="section-heading">
                Your Workspaces
              </h2>
              <p className="section-subtitle">Jump directly into a workspace overview</p>
            </div>
            {selectedOrganization ? (
              <Link to={`/workspaces/${selectedOrganization.id}`} className="section-link">
                <span>Workspace overview</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            ) : null}
          </div>

          <div className="workspace-cards-grid">
            {organizations.slice(0, 6).map((org) => {
              const isSelected = selectedOrganization?.id === org.id;
              return (
                <div
                  key={org.id}
                  className={`workspace-tile ${isSelected ? 'workspace-tile--active' : ''}`}
                >
                  <div className="workspace-tile__top">
                    <div className="workspace-tile__identity">
                      <Avatar name={org.name} seed={org.id} size="md" shape="rounded" />
                      <div>
                        <p className="workspace-tile__name">{org.name}</p>
                        <p className="workspace-tile__slug">/{org.slug}</p>
                      </div>
                    </div>
                    <Badge variant={org.role === 'owner' ? 'primary' : 'neutral'}>{org.role}</Badge>
                  </div>
                  <p className="workspace-tile__description">
                    {org.description || 'Collaborative workspace for boards and team workflows.'}
                  </p>
                  <div className="workspace-tile__footer">
                    <Button
                      size="sm"
                      variant={isSelected ? 'secondary' : 'ghost'}
                      onClick={() => selectOrganization(org.id)}
                    >
                      {isSelected ? 'Active' : 'Set active'}
                    </Button>
                    <Link
                      to={`/workspaces/${org.id}`}
                      className="btn btn--ghost btn--sm"
                      onClick={() => selectOrganization(org.id)}
                    >
                      <span>Overview</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="surface-card" aria-labelledby="recent-boards-heading">
        <div className="section-header-row">
          <div>
            <h2 id="recent-boards-heading" className="section-heading">
              Recent Boards
            </h2>
            <p className="section-subtitle">Boards across your workspaces</p>
          </div>
          <Link to="/boards" className="section-link">
            <span>View all boards</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        {recentBoardsQuery.isLoading ? (
          <SkeletonList rows={2} />
        ) : recentBoardsQuery.boards.length === 0 ? (
          <EmptyState
            compact
            icon={<FolderKanban size={20} />}
            title="No recent boards yet"
            description="Create a board inside an active workspace below to get started."
          />
        ) : (
          <div className="board-directory-grid">
            {recentBoardsQuery.boards.map((board) => {
              const accent = getBoardAccent(board.id);
              const workspaceName = orgNameMap.get(board.organizationId) ?? 'Workspace';
              return (
                <Link key={board.id} to={`/boards/${board.id}`} className="board-tile">
                  <div className="board-tile__banner" style={{ background: accent.gradient }}>
                    <span className="board-tile__org-pill">{workspaceName}</span>
                  </div>
                  <div className="board-tile__body">
                    <div className="board-tile__header">
                      <h3 className="board-tile__title">{board.name}</h3>
                      <Badge variant="neutral">{board.role}</Badge>
                    </div>
                    <p className="board-tile__desc">
                      {board.description || 'No board description provided.'}
                    </p>
                    <div className="board-tile__footer">
                      <span>Updated {formatRelativeTime(board.updatedAt)}</span>
                      <span>Open &rarr;</span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <div className="org-workspace">
        <section className="surface-card org-sidebar" aria-labelledby="organizations-heading">
          <div className="org-sidebar__header">
            <div>
              <h2 id="organizations-heading" className="section-heading">
                Organizations
              </h2>
              <p className="section-subtitle">Workspaces you belong to</p>
            </div>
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
