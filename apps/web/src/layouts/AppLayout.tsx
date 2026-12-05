import { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '../app/providers/ThemeContext';
import { Drawer } from '../components';
import { useAuth } from '../features/auth/hooks/useAuth';
import { OrganizationProvider } from '../features/organizations';
import { SocketProvider } from '../features/realtime';
import { AppHeader } from './AppHeader';
import { AppSidebar } from './AppSidebar';

export function AppLayout() {
  const { logout } = useAuth();
  const { sidebarCollapsed, setSidebarCollapsed } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isBoardRoute = location.pathname.startsWith('/boards/') && location.pathname !== '/boards';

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
        <div className={`saas-shell ${sidebarCollapsed ? 'saas-shell--collapsed' : ''}`}>
          <div className="saas-shell__sidebar-desktop">
            <AppSidebar
              collapsed={sidebarCollapsed}
              onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
            />
          </div>

          <Drawer
            open={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
            ariaLabel="Mobile navigation"
          >
            <AppSidebar
              collapsed={false}
              showCollapseToggle={false}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </Drawer>

          <div className="saas-shell__body">
            <AppHeader
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              isLoggingOut={isLoggingOut}
              onLogout={handleLogout}
            />

            <main className={`app-content ${isBoardRoute ? 'app-content--board' : ''}`}>
              <Outlet />
            </main>
          </div>
        </div>
      </OrganizationProvider>
    </SocketProvider>
  );
}
