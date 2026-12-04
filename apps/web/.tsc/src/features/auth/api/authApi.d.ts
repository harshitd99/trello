import type { AccessTokenPayload, AuthSession, AuthenticatedUserPayload, LogoutPayload } from '@trello/types';
import type { LoginInput, RegisterInput } from '@trello/validation';
export declare function loginRequest(input: LoginInput): Promise<AuthSession>;
export declare function registerRequest(input: RegisterInput): Promise<AuthSession>;
export declare function refreshRequest(): Promise<AccessTokenPayload>;
export declare function logoutRequest(): Promise<LogoutPayload>;
export declare function getMeRequest(): Promise<AuthenticatedUserPayload>;
//# sourceMappingURL=authApi.d.ts.map