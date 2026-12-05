import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../../layouts/AuthLayout';
import { SignupForm } from '../components/SignupForm';
import { getSafeRedirectPath } from '../utils/validation';

export function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTarget = getSafeRedirectPath(location.state);

  return (
    <AuthLayout
      mode="signup"
      title="Create your account"
      subtitle="Get started with your collaborative workspace."
      footer={
        <>
          Already have an account? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <SignupForm onSuccess={() => navigate(redirectTarget, { replace: true })} />
    </AuthLayout>
  );
}
