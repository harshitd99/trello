type TokenListener = (token: string | null) => void;

/**
 * Stores the short-lived JWT access token strictly in memory.
 * Refresh tokens are managed via HttpOnly cookies on the backend and are never stored in web storage.
 */
class InMemoryTokenStore {
  private accessToken: string | null = null;
  private readonly listeners = new Set<TokenListener>();

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setAccessToken(token: string | null): void {
    const normalized = token && token.trim().length > 0 ? token : null;
    const changed = this.accessToken !== normalized;
    this.accessToken = normalized;
    if (changed) {
      this.notify();
    }
  }

  clear(): void {
    const changed = this.accessToken !== null;
    this.accessToken = null;
    if (changed) {
      this.notify();
    }
  }

  subscribe(listener: TokenListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.accessToken);
    }
  }
}

export const tokenStore = new InMemoryTokenStore();
