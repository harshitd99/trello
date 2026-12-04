import type { AccessTokenPayload, AuthSession, AuthenticatedUserPayload, LogoutPayload, User } from '@trello/types';
import type { LoginInput, RegisterInput } from '@trello/validation';
export type { AccessTokenPayload, AuthSession, AuthenticatedUserPayload, LoginInput, LogoutPayload, RegisterInput, User, };
export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
export interface SignupFormValues {
    name: string;
    username: string;
    email: string;
    password: string;
    confirmPassword: string;
}
export type LoginField = keyof LoginInput;
export type SignupField = keyof SignupFormValues;
export type FieldErrors<TField extends string> = Partial<Record<TField, string>>;
export interface AuthContextValue {
    user: User | null;
    status: AuthStatus;
    isAuthenticated: boolean;
    isLoading: boolean;
    login: (input: LoginInput) => Promise<User>;
    register: (input: RegisterInput) => Promise<User>;
    logout: () => Promise<void>;
    restoreSession: () => Promise<User | null>;
}
//# sourceMappingURL=types.d.ts.map