import {
  Activity,
  ArrowRight,
  FolderKanban,
  LayoutGrid,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Avatar,
  AvatarGroup,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  FullPageLoader,
  StatCard,
  Tabs,
  type TabItem,
} from '../../../components';
import { ActivityFeed } from '../../activity/components/ActivityFeed';
import { BoardDashboardSection } from '../../boards/components/BoardDashboardSection';
import { useBoards } from '../../boards/hooks/useBoards';
import { OrganizationMembersPanel } from '../../members/components/OrganizationMembersPanel';
import { useOrganizationMembers } from '../../members/hooks/useOrganizationMembers';
import { useOrganizationRealtime } from '../../realtime';
import { formatRelativeTime, getBoardAccent } from '../../../utils/boardVisuals';
import { OrganizationWorkspaceCard } from '../components/OrganizationWorkspaceCard';
import { useOrganizations } from '../hooks/useOrganizations';

export type WorkspaceTab = 'overview' | 'boards' | 'members' | 'activity' | 'settings';

export function WorkspacePage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { organizations, isLoading, isError, error, refetchOrganizations, selectOrganization } =
    useOrganizations();

  const workspace = useMemo(
    () => organizations.find((org) => org.id === workspaceId) ?? null,
    [organizations, workspaceId],
  );

  useOrganizationRealtime(workspace?.id);

  useEffect(() => {
    if (workspace) {
      selectOrganization(workspace.id);
    }
  }, [workspace, selectOrganization]);

  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() =>
    initialTabParam === 'boards' ||
    initialTabParam === 'members' ||
    initialTabParam === 'activity' ||
    initialTabParam === 'settings'
      ? initialTabParam
      : 'overview',
  );

  useEffect(() => {
    const param = searchParams.get('tab');
    if (
      param === 'overview' ||
      param === 'boards' ||
      param === 'members' ||
      param === 'activity' ||
      param === 'settings'
    ) {
      setActiveTab(param);
    }
  }, [searchParams]);

  const canManageWorkspace = workspace?.role === 'owner' || workspace?.role === 'admin';

  useEffect(() => {
    if (activeTab === 'settings' && !canManageWorkspace) {
      setActiveTab('overview');
    }
  }, [activeTab, canManageWorkspace]);

  const boardsQuery = useBoards({ organizationId: workspace?.id, limit: 12 });
  const membersQuery = useOrganizationMembers({
    organizationId: workspace?.id,
    limit: 12,
  });

  const handleTabChange = (nextTab: WorkspaceTab) => {
    setActiveTab(nextTab);
    setSearchParams(nextTab === 'overview' ? {} : { tab: nextTab }, { replace: true });
  };

  if (isLoading) {
    return <FullPageLoader label="Loading workspace..." />;
  }

  if (isError) {
    return (
      <ErrorState
        title="Unable to load workspace"
        message={error?.message ?? 'Could not fetch workspace details.'}
        onRetry={() => void refetchOrganizations()}
      />
    );
  }

  if (!workspace) {
    return (
      <section className="surface-card">
        <EmptyState
          title="Workspace not found"
          description="This workspace does not exist or you no longer have access to it."
          action={
            <Link to="/dashboard" className="btn btn--primary btn--sm">
              Back to dashboard
            </Link>
          }
        />
      </section>
    );
  }

  const tabItems: TabItem<WorkspaceTab>[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutGrid size={15} /> },
    {
      id: 'boards',
      label: 'Boards',
      icon: <FolderKanban size={15} />,
      count: boardsQuery.meta.total,
    },
    {
      id: 'members',
      label: 'Members',
      icon: <Users size={15} />,
      count: membersQuery.meta.total,
    },
    { id: 'activity', label: 'Activity', icon: <Activity size={15} /> },
    {
      id: 'settings',
      label: 'Settings',
      icon: <Settings size={15} />,
      hidden: !canManageWorkspace,
    },
  ];

  return (
    <div className="page-stack">
      <section className="surface-card workspace-hero" aria-labelledby="workspace-page-title">
        <div className="workspace-hero__top">
          <div className="workspace-hero__identity">
            <Avatar name={workspace.name} seed={workspace.id} size="lg" shape="rounded" />
            <div className="page-header__title-group">
              <div
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}
              >
                <h1 id="workspace-page-title" className="page-header__title">
                  {workspace.name}
                </h1>
                <Badge variant={workspace.role === 'owner' ? 'primary' : 'neutral'}>
                  {workspace.role}
                </Badge>
              </div>
              <p className="page-header__subtitle">
                /{workspace.slug} &middot; {workspace.description || 'Collaborative team workspace'}
              </p>
            </div>
          </div>

          <div className="workspace-hero__actions">
            {membersQuery.members.length > 0 ? (
              <AvatarGroup
                items={membersQuery.members.map((m) => ({ id: m.userId, name: m.user.name }))}
                max={5}
              />
            ) : null}
            <Button size="sm" variant="secondary" onClick={() => handleTabChange('members')}>
              <Users size={15} aria-hidden="true" />
              <span>{membersQuery.meta.total} members</span>
            </Button>
            <Button size="sm" variant="primary" onClick={() => handleTabChange('boards')}>
              <FolderKanban size={15} aria-hidden="true" />
              <span>View boards</span>
            </Button>
          </div>
        </div>

        <Tabs
          items={tabItems}
          activeTab={activeTab}
          onChange={handleTabChange}
          ariaLabel="Workspace sections"
        />
      </section>

      {activeTab === 'overview' ? (
        <div className="page-stack">
          <section className="stats-grid" aria-label="Workspace metrics">
            <StatCard
              label="Boards"
              value={boardsQuery.meta.total}
              icon={<FolderKanban size={20} />}
              tone="indigo"
            />
            <StatCard
              label="Members"
              value={membersQuery.meta.total}
              icon={<Users size={20} />}
              tone="blue"
            />
            <StatCard
              label="Your Role"
              value={workspace.role}
              icon={<Shield size={20} />}
              tone="emerald"
            />
          </section>

          <section className="surface-card" aria-labelledby="workspace-recent-boards-heading">
            <div className="section-header-row">
              <div>
                <h2 id="workspace-recent-boards-heading" className="section-heading">
                  Recent Boards
                </h2>
                <p className="section-subtitle">Active boards in {workspace.name}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => handleTabChange('boards')}>
                <span>All boards</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Button>
            </div>

            {boardsQuery.boards.length === 0 ? (
              <EmptyState
                compact
                title="No boards in this workspace yet"
                description="Switch to the Boards tab to create your first board."
                action={
                  <Button size="sm" onClick={() => handleTabChange('boards')}>
                    Go to boards
                  </Button>
                }
              />
            ) : (
              <div className="recent-board-rows">
                {boardsQuery.boards.slice(0, 5).map((board) => {
                  const accent = getBoardAccent(board.id);
                  return (
                    <div key={board.id} className="recent-board-row">
                      <div className="recent-board-row__left">
                        <span
                          className="recent-board-row__swatch"
                          style={{ background: accent.gradient }}
                          aria-hidden="true"
                        />
                        <div>
                          <p className="recent-board-row__title">{board.name}</p>
                          <p className="recent-board-row__meta">
                            Updated {formatRelativeTime(board.updatedAt)} &middot; Role:{' '}
                            {board.role}
                          </p>
                        </div>
                      </div>
                      <Link to={`/boards/${board.id}`} className="btn btn--secondary btn--sm">
                        Open
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <ActivityFeed
            scope="organization"
            targetId={workspace.id}
            title="Recent workspace activity"
            compact
          />
        </div>
      ) : null}

      {activeTab === 'boards' ? <BoardDashboardSection /> : null}
      {activeTab === 'members' ? <OrganizationMembersPanel /> : null}
      {activeTab === 'activity' ? (
        <ActivityFeed scope="organization" targetId={workspace.id} title="Workspace activity" />
      ) : null}
      {activeTab === 'settings' && canManageWorkspace ? <OrganizationWorkspaceCard /> : null}
    </div>
  );
}
