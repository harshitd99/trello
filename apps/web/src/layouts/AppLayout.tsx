import { useState } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { Button } from '../components';
import { useAuth } from '../features/auth/hooks/useAuth';
import { NotificationBellMenu } from '../features/notifications';
import { OrganizationProvider, OrganizationSwitcher } from '../features/organizations';
import { SocketProvider } from '../features/realtime';

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async (): Promise<void> => {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <SocketProvider>
      <OrganizationProvider>
        <div className="app-shell">
          <header className="app-header">
            <div className="app-header__inner">
              <div className="app-header__left">
                <Link to="/dashboard" className="app-header__brand">
                  <span className="app-header__logo" aria-hidden="true">
                    T
                  </span>
                  <span>Trello</span>
                </Link>
                <OrganizationSwitcher />
              </div>

              <div className="app-header__actions">
                {user ? <NotificationBellMenu /> : null}
                {user ? (
                  <div className="app-header__user">
                    <p className="app-header__user-name">{user.name}</p>
                    <p className="app-header__user-email">{user.email}</p>
                  </div>
                ) : null}

                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={isLoggingOut}
                  loadingText="Signing out..."
                  onClick={() => void handleLogout()}
                >
                  Sign out
                </Button>
              </div>
            </div>
          </header>

          <main className="app-content">
            <Outlet />
          </main>
        </div>
      </OrganizationProvider>
    </SocketProvider>
  );
}
