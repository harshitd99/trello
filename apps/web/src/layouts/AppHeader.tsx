import { LogOut, Menu, Moon, Search, Settings, Sun } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '../app/providers/ThemeContext';
import {
  Avatar,
  Breadcrumbs,
  Button,
  DropdownMenu,
  IconButton,
  type BreadcrumbItem,
} from '../components';
import { useAuth } from '../features/auth/hooks/useAuth';
import { NotificationBellMenu } from '../features/notifications';
import { OrganizationSwitcher, useOptionalOrganizations } from '../features/organizations';

export interface AppHeaderProps {
  onOpenMobileMenu: () => void;
  isLoggingOut: boolean;
  onLogout: () => Promise<void>;
}

export function AppHeader({ onOpenMobileMenu, isLoggingOut, onLogout }: AppHeaderProps) {
  const { user } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const orgContext = useOptionalOrganizations();
  const location = useLocation();
  const navigate = useNavigate();
  const [quickQuery, setQuickQuery] = useState('');

  const breadcrumbs = useMemo<BreadcrumbItem[]>(() => {
    const path = location.pathname;
    if (path.startsWith('/boards/') && path !== '/boards') {
      return [
        { label: 'Home', to: '/dashboard' },
        { label: 'Boards', to: '/boards' },
        { label: 'Board' },
      ];
    }
    if (path.startsWith('/workspaces/')) {
      return [
        { label: 'Home', to: '/dashboard' },
        { label: orgContext?.selectedOrganization?.name ?? 'Workspace' },
      ];
    }
    if (path === '/boards') {
      return [{ label: 'Home', to: '/dashboard' }, { label: 'Boards' }];
    }
    if (path === '/members') {
      return [{ label: 'Home', to: '/dashboard' }, { label: 'Members' }];
    }
    if (path === '/notifications') {
      return [{ label: 'Home', to: '/dashboard' }, { label: 'Notifications' }];
    }
    if (path === '/activity') {
      return [{ label: 'Home', to: '/dashboard' }, { label: 'Activity' }];
    }
    if (path === '/search') {
      return [{ label: 'Home', to: '/dashboard' }, { label: 'Search' }];
    }
    if (path === '/settings') {
      return [{ label: 'Home', to: '/dashboard' }, { label: 'Settings' }];
    }
    return [{ label: 'Home' }];
  }, [location.pathname, orgContext?.selectedOrganization?.name]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = quickQuery.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
  };

  return (
    <header className="app-topbar">
      <div className="app-topbar__left">
        <IconButton
          label="Open navigation menu"
          variant="ghost"
          size="md"
          className="app-topbar__mobile-menu"
          onClick={onOpenMobileMenu}
        >
          <Menu size={20} />
        </IconButton>

        <Breadcrumbs items={breadcrumbs} className="app-topbar__breadcrumbs" />

        <div className="app-topbar__switcher">
          <OrganizationSwitcher />
        </div>
      </div>

      <form className="app-topbar__search" role="search" onSubmit={handleSearchSubmit}>
        <Search size={15} className="app-topbar__search-icon" aria-hidden="true" />
        <input
          type="search"
          aria-label="Search workspaces and boards"
          placeholder="Search anything..."
          className="app-topbar__search-input"
          value={quickQuery}
          onChange={(e) => setQuickQuery(e.target.value)}
        />
      </form>

      <div className="app-topbar__actions">
        {user ? <NotificationBellMenu /> : null}

        {user ? (
          <DropdownMenu
            label="User profile menu"
            trigger={({ isOpen, toggle }) => (
              <button
                type="button"
                className="user-menu-trigger"
                aria-expanded={isOpen}
                aria-haspopup="menu"
                aria-label={`Account menu for ${user.name}`}
                onClick={toggle}
              >
                <Avatar name={user.name} seed={user.id} size="sm" />
                <span className="user-menu-trigger__info">
                  <span className="user-menu-trigger__name">{user.name}</span>
                  <span className="user-menu-trigger__email">{user.email}</span>
                </span>
              </button>
            )}
          >
            {(close) => (
              <div className="user-menu-dropdown">
                <div className="user-menu-dropdown__header">
                  <p className="user-menu-dropdown__name">{user.name}</p>
                  <p className="user-menu-dropdown__meta">@{user.username}</p>
                </div>
                <Link to="/settings" className="dropdown__item" role="menuitem" onClick={close}>
                  <Settings size={15} aria-hidden="true" />
                  <span>Account &amp; Appearance</span>
                </Link>
                <button
                  type="button"
                  className="dropdown__item"
                  role="menuitem"
                  onClick={() => {
                    toggleTheme();
                    close();
                  }}
                >
                  {resolvedTheme === 'dark' ? (
                    <Sun size={15} aria-hidden="true" />
                  ) : (
                    <Moon size={15} aria-hidden="true" />
                  )}
                  <span>{resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
                </button>
              </div>
            )}
          </DropdownMenu>
        ) : null}

        <Button
          variant="secondary"
          size="sm"
          isLoading={isLoggingOut}
          loadingText="Signing out..."
          onClick={() => void onLogout()}
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Sign out</span>
        </Button>
      </div>
    </header>
  );
}
