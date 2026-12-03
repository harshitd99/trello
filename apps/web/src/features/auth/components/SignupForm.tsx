import { useRef, useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../../components';
import { normalizeApiError } from '../../../utils';
import { useAuth } from '../hooks/useAuth';
import type { FieldErrors, SignupField, SignupFormValues } from '../types';
import { validateSignupForm } from '../utils/validation';

export interface SignupFormProps {
  onSuccess?: () => void;
}

const INITIAL_VALUES: SignupFormValues = {
  name: '',
  username: '',
  email: '',
  password: '',
  confirmPassword: '',
};

export function SignupForm({ onSuccess }: SignupFormProps) {
  const { register } = useAuth();
  const [values, setValues] = useState<SignupFormValues>(INITIAL_VALUES);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<SignupField>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSucceeded, setIsSucceeded] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const handleFieldChange = (field: SignupField, nextValue: string): void => {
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

    const validation = validateSignupForm(values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setFieldErrors({});
    setFormError(null);

    try {
      await register(validation.data);
      setIsSucceeded(true);
      onSuccess?.();
    } catch (error: unknown) {
      const apiError = normalizeApiError(error);
      const nextFieldErrors: FieldErrors<SignupField> = {};

      if (apiError.fieldErrors.name) {
        nextFieldErrors.name = apiError.fieldErrors.name;
      }
      if (apiError.fieldErrors.username) {
        nextFieldErrors.username = apiError.fieldErrors.username;
      }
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
      {isSucceeded ? (
        <Alert variant="success">
          Account created successfully. Redirecting to your workspace...
        </Alert>
      ) : null}

      <Input
        id="signup-name"
        name="name"
        type="text"
        label="Full name"
        placeholder="Jane Doe"
        autoComplete="name"
        value={values.name}
        error={fieldErrors.name}
        disabled={isSubmitting}
        onChange={(event) => handleFieldChange('name', event.target.value)}
        required
      />

      <Input
        id="signup-username"
        name="username"
        type="text"
        label="Username"
        placeholder="jane_doe"
        autoComplete="username"
        hint="3–30 characters using lowercase letters, numbers, dots, underscores, or hyphens."
        value={values.username}
        error={fieldErrors.username}
        disabled={isSubmitting}
        onChange={(event) => handleFieldChange('username', event.target.value)}
        required
      />

      <Input
        id="signup-email"
        name="email"
        type="email"
        label="Email address"
        placeholder="jane@company.com"
        autoComplete="email"
        value={values.email}
        error={fieldErrors.email}
        disabled={isSubmitting}
        onChange={(event) => handleFieldChange('email', event.target.value)}
        required
      />

      <Input
        id="signup-password"
        name="password"
        type={showPassword ? 'text' : 'password'}
        label="Password"
        placeholder="Create a password"
        autoComplete="new-password"
        hint="Minimum 8 characters."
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

      <Input
        id="signup-confirm-password"
        name="confirmPassword"
        type={showConfirmPassword ? 'text' : 'password'}
        label="Confirm password"
        placeholder="Re-enter your password"
        autoComplete="new-password"
        value={values.confirmPassword}
        error={fieldErrors.confirmPassword}
        disabled={isSubmitting}
        onChange={(event) => handleFieldChange('confirmPassword', event.target.value)}
        required
        rightAddon={
          <button
            type="button"
            className="field__toggle-btn"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            aria-pressed={showConfirmPassword}
            disabled={isSubmitting}
          >
            {showConfirmPassword ? 'Hide' : 'Show'}
          </button>
        }
      />

      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        isLoading={isSubmitting}
        loadingText="Creating account..."
      >
        Create account
      </Button>
    </form>
  );
}
