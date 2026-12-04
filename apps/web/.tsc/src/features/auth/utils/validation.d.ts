import { type LoginInput, type RegisterInput } from '@trello/validation';
import type { FieldErrors, LoginField, SignupField, SignupFormValues } from '../types';
export type ValidationResult<TData, TField extends string> = {
    valid: true;
    data: TData;
    errors: FieldErrors<TField>;
} | {
    valid: false;
    errors: FieldErrors<TField>;
};
export declare function validateLoginForm(values: LoginInput): ValidationResult<LoginInput, LoginField>;
export declare function validateSignupForm(values: SignupFormValues): ValidationResult<RegisterInput, SignupField>;
/**
 * Extracts a safe relative redirect target from router location state.
 * Prevents open-redirect vulnerabilities by rejecting external URLs and protocol-relative paths.
 */
export declare function getSafeRedirectPath(locationState: unknown, fallback?: string): string;
//# sourceMappingURL=validation.d.ts.map