import type { User } from './user.js';

export const JWT_TOKEN_PURPOSES = ['access', 'refresh'] as const;

export type JwtTokenPurpose = (typeof JWT_TOKEN_PURPOSES)[number];

/**
 * Response contract for authenticated sessions (register / login).
 * Refresh tokens are managed via secure HttpOnly cookies and are never
 * exposed in JSON response payloads.
 */
export interface AuthSession {
  user: User;
  accessToken: string;
  expiresIn: string;
}

/**
 * Response contract when issuing a new short-lived access token from an
 * HttpOnly refresh-token cookie.
 */
export interface AccessTokenPayload {
  accessToken: string;
  expiresIn: string;
}

/**
 * Response contract for retrieving the currently authenticated user.
 */
export interface AuthenticatedUserPayload {
  user: User;
}

/**
 * Response contract for explicit session logout.
 */
export interface LogoutPayload {
  loggedOut: boolean;
}
