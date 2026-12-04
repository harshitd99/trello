import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import type { AccessTokenPayload, ApiSuccessResponse } from '@trello/types';
import { createApiClient, type TokenStore } from '../src/services/apiClient';
import { ApiClientError, normalizeApiError } from '../src/utils/apiError';
import { createAxiosHttpError, createAxiosResponse } from './helpers/testFixtures';

function createMemoryTokenStore(initialToken: string | null = null): TokenStore {
  let token = initialToken;
  return {
    getAccessToken: () => token,
    setAccessToken: (nextToken) => {
      token = nextToken && nextToken.trim().length > 0 ? nextToken : null;
    },
    clear: () => {
      token = null;
    },
  };
}

describe('apiClient and error normalization', () => {
  it('configures credentials, baseURL, and attaches Bearer access tokens to protected requests', async () => {
    const store = createMemoryTokenStore('token-abc');
    const client = createApiClient({ baseURL: '/api/v1', tokenStore: store });

    const seenConfigs: InternalAxiosRequestConfig[] = [];
    client.http.defaults.adapter = async (config) => {
      seenConfigs.push(config);
      return createAxiosResponse({ success: true, data: { ok: true } }, config);
    };

    expect(client.http.defaults.baseURL).toBe('/api/v1');
    expect(client.http.defaults.withCredentials).toBe(true);

    await client.http.get('/auth/me');
    expect(seenConfigs[0]?.headers.get('Authorization')).toBe('Bearer token-abc');

    await client.http.post('/auth/login', { email: 'a@b.com', password: 'secret' }, {
      skipAuthHeader: true,
    } as Record<string, unknown>);
    expect(seenConfigs[1]?.headers.get('Authorization')).toBeUndefined();
  });

  it('deduplicates concurrent 401 refresh requests and retries original calls with the rotated access token', async () => {
    const store = createMemoryTokenStore('expired-token');
    const onSessionExpired = vi.fn();
    const client = createApiClient({
      baseURL: '/api/v1',
      tokenStore: store,
      onSessionExpired,
    });

    let refreshCallCount = 0;

    client.http.defaults.adapter = async (config) => {
      const authHeader = config.headers.get('Authorization');

      if (config.url === '/auth/refresh') {
        refreshCallCount += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        const payload: ApiSuccessResponse<AccessTokenPayload> = {
          success: true,
          data: {
            accessToken: 'fresh-access-token',
            expiresIn: '15m',
          },
        };
        return createAxiosResponse(payload, config);
      }

      if (authHeader === 'Bearer expired-token') {
        throw createAxiosHttpError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Token expired',
          config,
        });
      }

      return createAxiosResponse(
        { success: true, data: { endpoint: config.url, authHeader } },
        config,
      );
    };

    const [resA, resB] = await Promise.all([
      client.http.get('/auth/me'),
      client.http.get('/protected/resource'),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(store.getAccessToken()).toBe('fresh-access-token');
    expect(resA.data.data.authHeader).toBe('Bearer fresh-access-token');
    expect(resB.data.data.authHeader).toBe('Bearer fresh-access-token');
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('clears token store, notifies session expiration, and avoids infinite loops when refresh fails', async () => {
    const store = createMemoryTokenStore('stale-token');
    const onSessionExpired = vi.fn();
    const client = createApiClient({
      baseURL: '/api/v1',
      tokenStore: store,
      onSessionExpired,
    });

    let refreshCallCount = 0;
    let protectedCallCount = 0;

    client.http.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCallCount += 1;
        throw createAxiosHttpError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Refresh token revoked',
          config,
        });
      }

      protectedCallCount += 1;
      throw createAxiosHttpError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Unauthorized',
        config,
      });
    };

    await expect(client.http.get('/auth/me')).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });

    expect(protectedCallCount).toBe(1);
    expect(refreshCallCount).toBe(1);
    expect(store.getAccessToken()).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('does not attempt token refresh for login/register 401 failures', async () => {
    const store = createMemoryTokenStore();
    const onSessionExpired = vi.fn();
    const client = createApiClient({
      baseURL: '/api/v1',
      tokenStore: store,
      onSessionExpired,
    });

    let refreshCallCount = 0;
    client.http.defaults.adapter = async (config) => {
      if (config.url === '/auth/refresh') {
        refreshCallCount += 1;
      }
      throw createAxiosHttpError({
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Invalid email or password',
        config,
      });
    };

    await expect(
      client.http.post('/auth/login', { email: 'a@b.com', password: 'wrong' }),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Invalid email or password',
    });

    expect(refreshCallCount).toBe(0);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('normalizes 400, 403, 404, 409, 422, 429, 500, network, and timeout errors safely', () => {
    const validationErr = normalizeApiError(
      createAxiosHttpError({
        status: 400,
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: [{ field: 'email', message: 'Invalid email address', code: 'invalid_string' }],
      }),
    );
    expect(validationErr).toBeInstanceOf(ApiClientError);
    expect(validationErr.status).toBe(400);
    expect(validationErr.fieldErrors).toEqual({ email: 'Invalid email address' });

    const forbiddenErr = normalizeApiError(
      createAxiosHttpError({ status: 403, code: 'FORBIDDEN', message: 'Forbidden' }),
    );
    expect(forbiddenErr.status).toBe(403);
    expect(forbiddenErr.code).toBe('FORBIDDEN');

    const notFoundErr = normalizeApiError(
      createAxiosHttpError({ status: 404, code: 'NOT_FOUND', message: 'Not found' }),
    );
    expect(notFoundErr.status).toBe(404);

    const conflictErr = normalizeApiError(
      createAxiosHttpError({
        status: 409,
        code: 'CONFLICT',
        message: 'An account with this email already exists',
        details: [
          { field: 'email', message: 'Email is already registered', code: 'DUPLICATE_EMAIL' },
        ],
      }),
    );
    expect(conflictErr.status).toBe(409);
    expect(conflictErr.fieldErrors.email).toBe('Email is already registered');

    const unprocessableConfig = {
      headers: new AxiosHeaders(),
      url: '/test',
    } as InternalAxiosRequestConfig;
    const unprocessableAxiosErr = new AxiosError(
      'Unprocessable',
      AxiosError.ERR_BAD_REQUEST,
      unprocessableConfig,
      {},
      {
        data: {},
        status: 422,
        statusText: 'Unprocessable Entity',
        headers: new AxiosHeaders(),
        config: unprocessableConfig,
      },
    );
    const unprocessableErr = normalizeApiError(unprocessableAxiosErr);
    expect(unprocessableErr.status).toBe(422);
    expect(unprocessableErr.code).toBe('UNPROCESSABLE_ENTITY');

    const rateLimitErr = normalizeApiError(
      createAxiosHttpError({
        status: 429,
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many authentication attempts, please try again later',
      }),
    );
    expect(rateLimitErr.status).toBe(429);
    expect(rateLimitErr.code).toBe('RATE_LIMIT_EXCEEDED');

    // 500 errors must never expose sensitive server messages
    const serverErr = normalizeApiError(
      createAxiosHttpError({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: 'MongoServerError: E11000 secret JWT_ACCESS_SECRET',
      }),
    );
    expect(serverErr.status).toBe(500);
    expect(serverErr.message).not.toContain('MongoServerError');
    expect(serverErr.message).not.toContain('JWT_ACCESS_SECRET');

    const networkErr = normalizeApiError(new AxiosError('Network Error', AxiosError.ERR_NETWORK));
    expect(networkErr.isNetworkError).toBe(true);
    expect(networkErr.code).toBe('NETWORK_ERROR');

    const timeoutErr = normalizeApiError(
      new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED'),
    );
    expect(timeoutErr.isNetworkError).toBe(true);
    expect(timeoutErr.code).toBe('TIMEOUT_ERROR');
  });
});
