import { apiClient, type ApiRequestConfig } from '../services/apiClient';

export type ClientErrorSource = 'error-boundary' | 'window-error' | 'unhandled-rejection';

export interface ReportClientErrorOptions {
  error: unknown;
  source: ClientErrorSource;
  componentStack?: string;
  route?: string;
}

export interface ClientErrorReporterPayload {
  message: string;
  name?: string;
  route?: string;
  source: ClientErrorSource;
  componentStack?: string;
}

const DEDUPE_WINDOW_MS = 10_000;
const recentReportTimestamps = new Map<string, number>();

const JWT_TOKEN_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*\b/g;
const AUTH_SCHEME_REGEX = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{4,}/gi;
const CONNECTION_URI_CREDS_REGEX =
  /\b(https?|mongodb(?:\+srv)?|postgres(?:ql)?|redis|rediss|amqp):\/\/[^\s"'`<>@]+@/gi;
const SENSITIVE_KV_REGEX =
  /\b(authorization|cookie|set-cookie|x-api-key|x-auth-token|proxy-authorization|password|passwd|secret|access_?token|refresh_?token|api_?key)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;

export function scrubClientTelemetryText(value: string): string {
  return value
    .replace(JWT_TOKEN_REGEX, '[REDACTED_JWT]')
    .replace(AUTH_SCHEME_REGEX, '$1 [REDACTED]')
    .replace(CONNECTION_URI_CREDS_REGEX, '$1://***:***@')
    .replace(SENSITIVE_KV_REGEX, '$1$2[REDACTED]');
}

function toErrorDetails(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return {
      name: scrubClientTelemetryText(error.name || 'Error').slice(0, 120),
      message: scrubClientTelemetryText(error.message || 'Unknown client error').slice(0, 500),
    };
  }

  return {
    name: 'ClientRuntimeError',
    message: scrubClientTelemetryText(
      typeof error === 'string' ? error : 'Unknown client error',
    ).slice(0, 500),
  };
}

function resolveSafeRoute(explicitRoute?: string): string | undefined {
  if (explicitRoute && explicitRoute.trim().length > 0) {
    const pathOnly = explicitRoute.trim().split('?')[0]?.split('#')[0] ?? '';
    return scrubClientTelemetryText(pathOnly).slice(0, 256) || undefined;
  }
  if (typeof window !== 'undefined' && window.location?.pathname) {
    return scrubClientTelemetryText(window.location.pathname).slice(0, 256);
  }
  return undefined;
}

export function resetClientErrorReporterForTests(): void {
  recentReportTimestamps.clear();
}

/**
 * Reports sanitized frontend runtime errors to `/api/v1/telemetry/errors`
 * without leaking query tokens, cookies, or triggering auth refresh loops.
 */
export function reportClientError(
  options: ReportClientErrorOptions,
  sender: (payload: ClientErrorReporterPayload) => Promise<unknown> = (payload) =>
    apiClient.post('/telemetry/errors', payload, {
      skipAuthRefresh: true,
      skipAuthHeader: true,
    } as ApiRequestConfig),
): boolean {
  const { name, message } = toErrorDetails(options.error);
  const route = resolveSafeRoute(options.route);
  const signature = `${options.source}|${name}|${route ?? ''}|${message}`;
  const now = Date.now();
  const lastSent = recentReportTimestamps.get(signature);

  if (lastSent !== undefined && now - lastSent < DEDUPE_WINDOW_MS) {
    return false;
  }

  recentReportTimestamps.set(signature, now);
  if (recentReportTimestamps.size > 50) {
    const oldestKey = recentReportTimestamps.keys().next().value;
    if (oldestKey) {
      recentReportTimestamps.delete(oldestKey);
    }
  }

  const trimmedStack = options.componentStack?.trim();
  const scrubbedStack = trimmedStack ? scrubClientTelemetryText(trimmedStack).slice(0, 2000) : '';
  const payload: ClientErrorReporterPayload = {
    message,
    name,
    source: options.source,
    ...(route ? { route } : {}),
    ...(scrubbedStack ? { componentStack: scrubbedStack } : {}),
  };

  void sender(payload).catch(() => undefined);
  return true;
}

/**
 * Registers global browser error and unhandled rejection listeners outside test runs.
 */
export function registerGlobalErrorListeners(): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  const onWindowError = (event: ErrorEvent) => {
    reportClientError({
      error: event.error ?? event.message,
      source: 'window-error',
    });
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    reportClientError({
      error: event.reason,
      source: 'unhandled-rejection',
    });
  };

  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);

  return () => {
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onUnhandledRejection);
  };
}
