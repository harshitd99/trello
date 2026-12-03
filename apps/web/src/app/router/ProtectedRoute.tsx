import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { FullPageLoader } from '../../components';
import { useAuth } from '../../features/auth';

export function ProtectedRoute() {
  const { status, isAuthenticated } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <FullPageLoader label="Restoring your session..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}
