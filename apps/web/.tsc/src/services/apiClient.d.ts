import { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios';
import type { AccessTokenPayload, ApiSuccessResponse } from '@trello/types';
export declare const API_BASE_URL: string;
export interface ApiRequestConfig extends AxiosRequestConfig {
    skipAuthRefresh?: boolean;
    skipAuthHeader?: boolean;
    _retry?: boolean;
}
export interface TokenStore {
    getAccessToken(): string | null;
    setAccessToken(token: string | null): void;
    clear(): void;
}
export interface ApiClientOptions {
    baseURL?: string;
    timeout?: number;
    tokenStore?: TokenStore;
    onSessionExpired?: () => void;
}
export interface ApiClientBundle {
    http: AxiosInstance;
    refreshAccessToken: (options?: {
        notifyOnFailure?: boolean;
    }) => Promise<AccessTokenPayload>;
    setOnSessionExpired: (handler: (() => void) | null) => void;
}
export declare function unwrapApiResponse<T>(response: AxiosResponse<ApiSuccessResponse<T>>): T;
export declare function createApiClient(options?: ApiClientOptions): ApiClientBundle;
export declare const apiClient: AxiosInstance;
export declare const refreshSessionToken: (options?: {
    notifyOnFailure?: boolean;
}) => Promise<AccessTokenPayload>;
export declare const setOnSessionExpired: (handler: (() => void) | null) => void;
//# sourceMappingURL=apiClient.d.ts.map