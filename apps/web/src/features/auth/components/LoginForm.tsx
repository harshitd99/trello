import { useRef, useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { normalizeApiError } from '../../../utils';
import { useAuth } from '../hooks/useAuth';
import type { FieldErrors, LoginField, LoginInput } from '../types';
import { validateLoginForm } from '../utils/validation';

export interface LoginFormProps {
  onSuccess?: () => void;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { login } = useAuth();
  const [values, setValues] = useState<LoginInput>({
    email: '',
    password: '',
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<LoginField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const handleFieldChange = (field: LoginField, nextValue: string): void => {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
    if (formError) {
      setFormError(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    const validation = validateLoginForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setFieldErrors({});
    setFormError(null);

    try {
      await login(validation.data);
      onSuccess?.();
    } catch (error: unknown) {
      const apiError = normalizeApiError(error);
      const nextFieldErrors: FieldErrors<LoginField> = {};

      if (apiError.fieldErrors.email) {
        nextFieldErrors.email = apiError.fieldErrors.email;
      }
      if (apiError.fieldErrors.password) {
        nextFieldErrors.password = apiError.fieldErrors.password;
      }

      setFieldErrors(nextFieldErrors);
      setFormError(apiError.message);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <form className="auth-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
      {formError ? <Alert variant="error">{formError}</Alert> : null}

      <Input
        id="login-email"
        name="email"
        type="email"
        label="Email address"
        placeholder="name@company.com"
        autoComplete="email"
        value={values.email}
        error={fieldErrors.email}
        disabled={isSubmitting}
        onChange={(event) => handleFieldChange('email', event.target.value)}
        required
      />

      <Input
        id="login-password"
        name="password"
        type={showPassword ? 'text' : 'password'}
        label="Password"
        placeholder="Enter your password"
        autoComplete="current-password"
        value={values.password}
        error={fieldErrors.password}
        disabled={isSubmitting}
        onChange={(event) => handleFieldChange('password', event.target.value)}
        required
        rightAddon={
          <button
            type="button"
            className="field__toggle-btn"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            disabled={isSubmitting}
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        }
      />

      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        isLoading={isSubmitting}
        loadingText="Signing in..."
      >
        Sign in
      </Button>
    </form>
  );
}
