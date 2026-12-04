import type { ApiErrorCode, ApiErrorDetail } from '@trello/types';
export type NormalizedErrorCode = ApiErrorCode | 'UNPROCESSABLE_ENTITY' | 'NETWORK_ERROR' | 'TIMEOUT_ERROR' | 'UNKNOWN_ERROR';
export interface ApiClientErrorOptions {
    status: number | null;
    code: NormalizedErrorCode;
    message: string;
    details?: ApiErrorDetail[];
    requestId?: string;
    isNetworkError?: boolean;
    cause?: unknown;
}
export declare function buildFieldErrorMap(details: readonly ApiErrorDetail[]): Record<string, string>;
/**
 * Normalized frontend representation of API and network errors.
 * Never surfaces raw server stack traces, database errors, or internal 5xx details.
 */
export declare class ApiClientError extends Error {
    readonly status: number | null;
    readonly code: NormalizedErrorCode;
    readonly details: readonly ApiErrorDetail[];
    readonly fieldErrors: Readonly<Record<string, string>>;
    readonly requestId?: string;
    readonly isNetworkError: boolean;
    constructor(options: ApiClientErrorOptions);
}
export declare function isApiClientError(error: unknown): error is ApiClientError;
export declare function normalizeApiError(error: unknown): ApiClientError;
//# sourceMappingURL=apiError.d.ts.map