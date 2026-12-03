/**
 * Stores the short-lived JWT access token strictly in memory.
 * Refresh tokens are managed via HttpOnly cookies on the backend and are never stored in web storage.
 */
class InMemoryTokenStore {
  private accessToken: string | null = null;

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setAccessToken(token: string | null): void {
    this.accessToken = token && token.trim().length > 0 ? token : null;
  }

  clear(): void {
    this.accessToken = null;
  }
}

export const tokenStore = new InMemoryTokenStore();
