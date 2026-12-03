import type {
  AccessTokenPayload,
  ApiSuccessResponse,
  AuthSession,
  AuthenticatedUserPayload,
  LogoutPayload,
} from '@trello/types';
import type { LoginInput, RegisterInput } from '@trello/validation';
import {
  apiClient,
  refreshSessionToken,
  unwrapApiResponse,
  type ApiRequestConfig,
} from '../../../services/apiClient';

export async function loginRequest(input: LoginInput): Promise<AuthSession> {
  const response = await apiClient.post<ApiSuccessResponse<AuthSession>>('/auth/login', input, {
    skipAuthRefresh: true,
    skipAuthHeader: true,
  } as ApiRequestConfig);
  return unwrapApiResponse(response);
}

export async function registerRequest(input: RegisterInput): Promise<AuthSession> {
  const response = await apiClient.post<ApiSuccessResponse<AuthSession>>('/auth/register', input, {
    skipAuthRefresh: true,
    skipAuthHeader: true,
  } as ApiRequestConfig);
  return unwrapApiResponse(response);
}

export async function refreshRequest(): Promise<AccessTokenPayload> {
  return refreshSessionToken({ notifyOnFailure: false });
}

export async function logoutRequest(): Promise<LogoutPayload> {
  const response = await apiClient.post<ApiSuccessResponse<LogoutPayload>>('/auth/logout', {}, {
    skipAuthRefresh: true,
    skipAuthHeader: true,
  } as ApiRequestConfig);
  return unwrapApiResponse(response);
}

export async function getMeRequest(): Promise<AuthenticatedUserPayload> {
  const response = await apiClient.get<ApiSuccessResponse<AuthenticatedUserPayload>>('/auth/me');
  return unwrapApiResponse(response);
}
