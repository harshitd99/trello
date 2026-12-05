import {
  Activity,
  Bell,
  FolderKanban,
  Home,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Sun,
  Users,
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '../app/providers/ThemeContext';
import { Avatar, IconButton } from '../components';
import { useNotifications } from '../features/notifications/hooks/useNotifications';
import { useOptionalOrganizations } from '../features/organizations';
import { BrandLogo } from './BrandLogo';

export interface AppSidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  showCollapseToggle?: boolean;
}

export function AppSidebar({
  collapsed = false,
  onToggleCollapse,
  onNavigate,
  showCollapseToggle = true,
}: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();
  const orgContext = useOptionalOrganizations();
  const { unreadCount } = useNotifications(false);

  const organizations = orgContext?.organizations ?? [];
  const selectedOrganizationId = orgContext?.selectedOrganizationId ?? null;

  const navItems = [
    { to: '/dashboard', label: 'Home', icon: Home },
    { to: '/boards', label: 'Boards', icon: FolderKanban },
    { to: '/search', label: 'Search', icon: Search },
    {
      to: '/notifications',
      label: 'Notifications',
      icon: Bell,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    { to: '/activity', label: 'Activity', icon: Activity },
    { to: '/members', label: 'Members', icon: Users },
  ];

  return (
    <aside
      className={`app-sidebar ${collapsed ? 'app-sidebar--collapsed' : ''}`}
      aria-label="Primary navigation"
    >
      <div className="app-sidebar__header">
        <Link
          to="/dashboard"
          className="app-sidebar__brand"
          aria-label="Trello home"
          onClick={onNavigate}
        >
          <BrandLogo compact={collapsed} />
        </Link>

        {showCollapseToggle && onToggleCollapse ? (
          <IconButton
            label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            size="sm"
            variant="ghost"
            onClick={onToggleCollapse}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </IconButton>
        ) : null}
      </div>

      <nav className="app-sidebar__nav" aria-label="Workspace routes">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `sidebar-nav-item ${isActive ? 'sidebar-nav-item--active' : ''}`
              }
            >
              <Icon size={18} className="sidebar-nav-item__icon" aria-hidden="true" />
              {!collapsed ? <span className="sidebar-nav-item__label">{item.label}</span> : null}
              {!collapsed && item.badge !== undefined ? (
                <span className="sidebar-nav-item__badge">{item.badge}</span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="app-sidebar__section">
        {!collapsed ? <p className="app-sidebar__section-title">Workspaces</p> : null}
        {organizations.length === 0 ? (
          !collapsed ? (
            <p className="app-sidebar__empty">No workspaces yet</p>
          ) : null
        ) : (
          <ul className="app-sidebar__workspaces" aria-label="Workspaces list">
            {organizations.map((org) => {
              const isSelected = org.id === selectedOrganizationId;
              const isWorkspaceRoute = location.pathname.startsWith(`/workspaces/${org.id}`);
              return (
                <li key={org.id}>
                  <button
                    type="button"
                    title={collapsed ? org.name : undefined}
                    className={`sidebar-workspace-item ${
                      isWorkspaceRoute || isSelected ? 'sidebar-workspace-item--active' : ''
                    }`}
                    onClick={() => {
                      orgContext?.selectOrganization(org.id);
                      navigate(`/workspaces/${org.id}`);
                      onNavigate?.();
                    }}
                  >
                    <Avatar name={org.name} seed={org.id} size="xs" shape="rounded" />
                    {!collapsed ? (
                      <span className="sidebar-workspace-item__name">{org.name}</span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="app-sidebar__footer">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          title={collapsed ? 'Settings' : undefined}
          className={({ isActive }) =>
            `sidebar-nav-item ${isActive ? 'sidebar-nav-item--active' : ''}`
          }
        >
          <Settings size={18} className="sidebar-nav-item__icon" aria-hidden="true" />
          {!collapsed ? <span className="sidebar-nav-item__label">Settings</span> : null}
        </NavLink>

        <button
          type="button"
          className="sidebar-nav-item sidebar-theme-toggle"
          onClick={toggleTheme}
          aria-pressed={resolvedTheme === 'dark'}
          aria-label={resolvedTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={collapsed ? 'Toggle dark mode' : undefined}
        >
          {resolvedTheme === 'dark' ? (
            <Sun size={18} className="sidebar-nav-item__icon" aria-hidden="true" />
          ) : (
            <Moon size={18} className="sidebar-nav-item__icon" aria-hidden="true" />
          )}
          {!collapsed ? (
            <>
              <span className="sidebar-nav-item__label">Dark Mode</span>
              <span
                className={`theme-switch-pill ${
                  resolvedTheme === 'dark' ? 'theme-switch-pill--on' : ''
                }`}
                aria-hidden="true"
              >
                <span className="theme-switch-pill__thumb" />
              </span>
            </>
          ) : null}
        </button>
      </div>
    </aside>
  );
}
