import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { FullPageLoader } from '../../components';
import { getSafeRedirectPath, useAuth } from '../../features/auth';

export function PublicRoute() {
  const { status, isAuthenticated } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <FullPageLoader label="Checking session..." />;
  }

  if (isAuthenticated) {
    const destination = getSafeRedirectPath(location.state);
    return <Navigate to={destination} replace />;
  }

  return <Outlet />;
}
