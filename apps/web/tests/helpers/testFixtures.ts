import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import type {
  ApiErrorCode,
  ApiErrorDetail,
  ApiErrorResponse,
  AuthSession,
  User,
} from '@trello/types';

export const mockUser: User = {
  id: '65f1a2b3c4d5e6f7a8b9c0d1',
  username: 'alice_dev',
  email: 'alice@example.com',
  name: 'Alice Developer',
  status: 'active',
  globalRole: 'user',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const mockAuthSession: AuthSession = {
  user: mockUser,
  accessToken: 'access-token-initial',
  expiresIn: '15m',
};

export function createAxiosResponse<T>(
  data: T,
  config: InternalAxiosRequestConfig,
  status = 200,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  };
}

export function createAxiosHttpError(options: {
  status: number;
  code: ApiErrorCode;
  message: string;
  details?: ApiErrorDetail[];
  requestId?: string;
  config?: InternalAxiosRequestConfig;
}): AxiosError<ApiErrorResponse> {
  const config =
    options.config ??
    ({
      headers: new AxiosHeaders(),
      url: '/auth/me',
      method: 'get',
    } as InternalAxiosRequestConfig);

  const body: ApiErrorResponse = {
    success: false,
    error: {
      code: options.code,
      message: options.message,
      ...(options.details ? { details: options.details } : {}),
      ...(options.requestId ? { requestId: options.requestId } : {}),
    },
  };

  return new AxiosError(
    options.message,
    AxiosError.ERR_BAD_RESPONSE,
    config,
    {},
    {
      data: body,
      status: options.status,
      statusText: 'Error',
      headers: new AxiosHeaders(),
      config,
    },
  );
}
