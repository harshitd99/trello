import axios, {
  AxiosHeaders,
  isAxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { AccessTokenPayload, ApiSuccessResponse } from '@trello/types';
import { ApiClientError, normalizeApiError } from '../utils/apiError';
import { tokenStore as defaultTokenStore } from './tokenStore';

export const API_BASE_URL = import.meta.env.VITE_API_URL?.trim() || '/api/v1';

const AUTH_PUBLIC_ENDPOINTS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
]);

export interface ApiRequestConfig extends AxiosRequestConfig {
  skipAuthRefresh?: boolean;
  skipAuthHeader?: boolean;
  _retry?: boolean;
}

interface InternalApiRequestConfig extends InternalAxiosRequestConfig {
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
  refreshAccessToken: (options?: { notifyOnFailure?: boolean }) => Promise<AccessTokenPayload>;
  setOnSessionExpired: (handler: (() => void) | null) => void;
}

function normalizeEndpointPath(url: string | undefined): string {
  if (!url) {
    return '';
  }

  const withoutQuery = url.split('?')[0] ?? '';
  if (withoutQuery.startsWith('http://') || withoutQuery.startsWith('https://')) {
    try {
      const parsed = new URL(withoutQuery);
      return parsed.pathname.replace(/^\/api\/v1/, '');
    } catch {
      return withoutQuery;
    }
  }

  return withoutQuery.replace(/^\/api\/v1/, '');
}

function isAuthPublicEndpoint(url: string | undefined): boolean {
  const path = normalizeEndpointPath(url);
  return AUTH_PUBLIC_ENDPOINTS.has(path);
}

function setAuthorizationHeader(config: InternalApiRequestConfig, token: string): void {
  const headers = AxiosHeaders.from(config.headers);
  headers.set('Authorization', `Bearer ${token}`);
  config.headers = headers;
}

function extractResponseData<T>(response: AxiosResponse<ApiSuccessResponse<T>>): T {
  if (!response.data || response.data.success !== true || response.data.data === undefined) {
    throw new ApiClientError({
      status: response.status,
      code: 'UNKNOWN_ERROR',
      message: 'Unexpected response format from server.',
    });
  }
  return response.data.data;
}

export function unwrapApiResponse<T>(response: AxiosResponse<ApiSuccessResponse<T>>): T {
  return extractResponseData(response);
}

export function createApiClient(options: ApiClientOptions = {}): ApiClientBundle {
  const store = options.tokenStore ?? defaultTokenStore;
  let onSessionExpiredHandler: (() => void) | null = options.onSessionExpired ?? null;
  let inFlightRefresh: Promise<AccessTokenPayload> | null = null;

  const http = axios.create({
    baseURL: options.baseURL ?? API_BASE_URL,
    withCredentials: true,
    timeout: options.timeout ?? 15_000,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  });

  const refreshAccessToken = (
    refreshOptions: { notifyOnFailure?: boolean } = {},
  ): Promise<AccessTokenPayload> => {
    if (inFlightRefresh) {
      return inFlightRefresh;
    }

    const notifyOnFailure = refreshOptions.notifyOnFailure ?? true;

    inFlightRefresh = http
      .post<ApiSuccessResponse<AccessTokenPayload>>('/auth/refresh', {}, {
        skipAuthRefresh: true,
        skipAuthHeader: true,
      } as ApiRequestConfig)
      .then((response) => {
        const payload = extractResponseData(response);
        store.setAccessToken(payload.accessToken);
        return payload;
      })
      .catch((error: unknown) => {
        store.clear();
        if (notifyOnFailure) {
          onSessionExpiredHandler?.();
        }
        throw normalizeApiError(error);
      })
      .finally(() => {
        inFlightRefresh = null;
      });

    return inFlightRefresh;
  };

  http.interceptors.request.use((config: InternalApiRequestConfig) => {
    if (!config.skipAuthHeader) {
      const token = store.getAccessToken();
      if (token) {
        setAuthorizationHeader(config, token);
      }
    }
    return config;
  });

  http.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      if (!isAxiosError(error) || !error.config) {
        throw normalizeApiError(error);
      }

      const originalRequest = error.config as InternalApiRequestConfig;
      const status = error.response?.status;
      const shouldAttemptRefresh =
        status === 401 &&
        !originalRequest._retry &&
        !originalRequest.skipAuthRefresh &&
        !isAuthPublicEndpoint(originalRequest.url);

      if (!shouldAttemptRefresh) {
        throw normalizeApiError(error);
      }

      originalRequest._retry = true;

      const refreshed = await refreshAccessToken({ notifyOnFailure: true });
      setAuthorizationHeader(originalRequest, refreshed.accessToken);
      return http.request(originalRequest);
    },
  );

  return {
    http,
    refreshAccessToken,
    setOnSessionExpired: (handler) => {
      onSessionExpiredHandler = handler;
    },
  };
}

const defaultApiClient = createApiClient();

export const apiClient: AxiosInstance = defaultApiClient.http;
export const refreshSessionToken = defaultApiClient.refreshAccessToken;
export const setOnSessionExpired = defaultApiClient.setOnSessionExpired;
