type TokenListener = (token: string | null) => void;
/**
 * Stores the short-lived JWT access token strictly in memory.
 * Refresh tokens are managed via HttpOnly cookies on the backend and are never stored in web storage.
 */
declare class InMemoryTokenStore {
    private accessToken;
    private readonly listeners;
    getAccessToken(): string | null;
    setAccessToken(token: string | null): void;
    clear(): void;
    subscribe(listener: TokenListener): () => void;
    private notify;
}
export declare const tokenStore: InMemoryTokenStore;
export {};
//# sourceMappingURL=tokenStore.d.ts.map