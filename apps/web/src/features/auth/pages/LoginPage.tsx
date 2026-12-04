import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../../layouts/AuthLayout';
import { LoginForm } from '../components/LoginForm';
import { getSafeRedirectPath } from '../utils/validation';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = getSafeRedirectPath(location.state);

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your Trello workspace."
      footer={
        <>
          Don&apos;t have an account? <Link to="/signup">Create one</Link>
        </>
      }
    >
      <LoginForm onSuccess={() => navigate(redirectTarget, { replace: true })} />
    </AuthLayout>
  );
}
