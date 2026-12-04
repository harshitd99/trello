import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorCode, ApiErrorDetail, ApiErrorResponse, AuthSession, User } from '@trello/types';
export declare const mockUser: User;
export declare const mockAuthSession: AuthSession;
export declare function createAxiosResponse<T>(data: T, config: InternalAxiosRequestConfig, status?: number): AxiosResponse<T>;
export declare function createAxiosHttpError(options: {
    status: number;
    code: ApiErrorCode;
    message: string;
    details?: ApiErrorDetail[];
    requestId?: string;
    config?: InternalAxiosRequestConfig;
}): AxiosError<ApiErrorResponse>;
//# sourceMappingURL=testFixtures.d.ts.map