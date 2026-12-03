import type { User } from './user.js';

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
