import { createHash } from 'node:crypto';
import { lookup as nodeDnsLookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import type { Logger } from 'pino';
import { isBlockedWebhookIpAddress, validateWebhookUrl } from '@trello/config';
import { createSilentLogger } from '../config/logger.js';
import type { AppMetrics, ErrorSource } from './metrics.js';

export interface ErrorTrackContext {
  requestId?: string;
  route?: string;
  method?: string;
  userId?: string;
  statusCode?: number;
  code?: string;
  isOperational?: boolean;
  source?: ErrorSource;
  metadata?: Record<string, unknown>;
}

export interface ErrorTrackerSummary {
  totalCaptured: number;
  lastErrorAt: string | null;
}

export interface ErrorTracker {
  captureException(error: unknown, context?: ErrorTrackContext): string;
  captureMessage(message: string, context?: ErrorTrackContext): string;
  getSummary(): ErrorTrackerSummary;
}

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export type WebhookDnsLookup = (hostname: string) => Promise<ResolvedAddress[]>;

export interface StructuredErrorTrackerOptions {
  logger?: Logger;
  metrics?: AppMetrics;
  env?: string;
  webhookUrl?: string;
  fetchImpl?: typeof fetch;
  dnsLookup?: WebhookDnsLookup;
  requireHttpsWebhook?: boolean;
}

const WEBHOOK_TIMEOUT_MS = 3000;
const OBJECT_ID_OR_UUID_REGEX =
  /\b(?:[a-f0-9]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\b/gi;
const JWT_TOKEN_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*\b/g;
const AUTH_SCHEME_REGEX = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{4,}/gi;
const CONNECTION_URI_CREDS_REGEX =
  /\b(https?|mongodb(?:\+srv)?|postgres(?:ql)?|redis|rediss|amqp):\/\/[^\s"'`<>@]+@/gi;
const SENSITIVE_KV_REGEX =
  /\b(authorization|cookie|set-cookie|x-api-key|x-auth-token|proxy-authorization|password|passwd|secret|access_?token|refresh_?token|api_?key)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;

/**
 * Scrubs JWTs, Bearer/Basic credentials, connection-string passwords, and sensitive header/field
 * values from diagnostic strings while preserving surrounding error context.
 */
export function sanitizeTelemetryText(value: string): string {
  return value
    .replace(JWT_TOKEN_REGEX, '[REDACTED_JWT]')
    .replace(AUTH_SCHEME_REGEX, '$1 [REDACTED]')
    .replace(CONNECTION_URI_CREDS_REGEX, '$1://***:***@')
    .replace(SENSITIVE_KV_REGEX, '$1$2[REDACTED]');
}

function sanitizeMetadataValue(value: unknown, depth = 0): unknown {
  if (depth > 3) {
    return '[TRUNCATED]';
  }
  if (typeof value === 'string') {
    return sanitizeTelemetryText(value).slice(0, 2000);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeMetadataValue(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (
        /^(?:password|passwd|secret|token|access_?token|refresh_?token|cookie|cookies|set-cookie|authorization|proxy-authorization|api_?key|x-api-key|x-auth-token)$/i.test(
          key,
        )
      ) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = sanitizeMetadataValue(entry, depth + 1);
      }
    }
    return sanitized;
  }
  return value;
}

function sanitizeErrorObject(error: unknown): Error {
  if (!(error instanceof Error)) {
    return new Error(sanitizeTelemetryText(String(error)));
  }

  const sanitized = new Error(sanitizeTelemetryText(error.message || 'Unknown error'));
  sanitized.name = sanitizeTelemetryText(error.name || 'Error').slice(0, 120);
  if (error.stack) {
    sanitized.stack = sanitizeTelemetryText(error.stack);
  }
  return sanitized;
}

function normalizeMessageForFingerprint(message: string): string {
  return message.replace(OBJECT_ID_OR_UUID_REGEX, ':id').slice(0, 200);
}

export function computeErrorFingerprint(parts: {
  name: string;
  code: string;
  route?: string;
  message: string;
}): string {
  const normalized = [
    parts.name,
    parts.code,
    parts.route ?? 'unknown',
    normalizeMessageForFingerprint(parts.message),
  ].join('|');

  return createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

async function defaultDnsLookup(hostname: string): Promise<ResolvedAddress[]> {
  const entries = await nodeDnsLookup(hostname, { all: true, verbatim: true });
  return entries.map((entry) => ({
    address: entry.address,
    family: entry.family === 6 ? 6 : 4,
  }));
}

/**
 * Executes an outbound POST using the already-validated IP address to eliminate
 * DNS-rebinding TOCTOU races and refuses 3xx redirects.
 */
function postPinnedWebhook(
  targetUrl: URL,
  pinnedAddress: ResolvedAddress,
  body: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const isHttps = targetUrl.protocol === 'https:';
    const transport = isHttps ? https : http;
    const port = targetUrl.port ? Number(targetUrl.port) : isHttps ? 443 : 80;

    const req = transport.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port,
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          Host: targetUrl.host,
        },
        lookup: (_hostname, options, callback) => {
          if (typeof options === 'object' && options?.all) {
            callback(null, [{ address: pinnedAddress.address, family: pinnedAddress.family }]);
            return;
          }
          callback(null, pinnedAddress.address, pinnedAddress.family);
        },
        ...(isHttps ? { servername: targetUrl.hostname } : {}),
        timeout: WEBHOOK_TIMEOUT_MS,
      },
      (res) => {
        res.resume();
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          reject(new Error(`Error tracking webhook redirect blocked (status ${status})`));
          return;
        }
        if (status >= 400) {
          reject(new Error(`Error tracking webhook rejected with status ${status}`));
          return;
        }
        resolve();
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Error tracking webhook request timed out'));
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.write(body);
    req.end();
  });
}

/**
 * Structured error tracker emitting fingerprinted Pino records, metrics counters,
 * and optional SSRF-protected sanitized webhook alerts without vendor lock-in.
 */
const CLIENT_WEBHOOK_WINDOW_MS = 60_000;
const CLIENT_WEBHOOK_MAX_PER_WINDOW = 10;

export class StructuredErrorTracker implements ErrorTracker {
  private readonly logger: Logger;
  private readonly metrics?: AppMetrics;
  private readonly env: string;
  private readonly webhookUrl?: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly dnsLookup: WebhookDnsLookup;
  private readonly requireHttpsWebhook: boolean;
  private totalCaptured = 0;
  private lastErrorAt: string | null = null;
  private clientWebhookTimestamps: number[] = [];

  constructor(options: StructuredErrorTrackerOptions = {}) {
    this.logger = options.logger ?? createSilentLogger();
    this.metrics = options.metrics;
    this.env = options.env ?? 'development';
    this.webhookUrl = options.webhookUrl;
    this.fetchImpl = options.fetchImpl;
    this.dnsLookup = options.dnsLookup ?? defaultDnsLookup;
    this.requireHttpsWebhook = options.requireHttpsWebhook ?? this.env === 'production';
  }

  captureException(error: unknown, context: ErrorTrackContext = {}): string {
    const safeError = sanitizeErrorObject(error);
    const code = context.code ?? 'INTERNAL_ERROR';
    const statusCode = context.statusCode ?? 500;
    const isOperational = context.isOperational ?? false;
    const source: ErrorSource = context.source ?? 'api';
    const safeRoute = context.route
      ? sanitizeTelemetryText(context.route).slice(0, 256)
      : undefined;
    const safeMetadata = context.metadata
      ? (sanitizeMetadataValue(context.metadata) as Record<string, unknown>)
      : undefined;

    const fingerprint = computeErrorFingerprint({
      name: safeError.name,
      code,
      route: safeRoute,
      message: safeError.message,
    });

    this.totalCaptured += 1;
    const timestamp = new Date().toISOString();
    this.lastErrorAt = timestamp;

    this.metrics?.recordError({
      code,
      statusCode,
      operational: isOperational,
      source,
    });

    const logPayload = {
      event: 'error_tracked',
      fingerprint,
      source,
      code,
      statusCode,
      isOperational,
      requestId: context.requestId,
      route: safeRoute,
      method: context.method,
      userId: context.userId,
      metadata: safeMetadata,
      err: safeError,
    };

    if (statusCode >= 500 || !isOperational) {
      this.logger.error(logPayload, 'Tracked application exception');
    } else {
      this.logger.warn(logPayload, 'Tracked operational error');
    }

    if (source === 'client' && !this.allowClientWebhookDispatch()) {
      this.logger.warn(
        { fingerprint, source, route: safeRoute },
        'Client telemetry webhook dispatch throttled for current window',
      );
      return fingerprint;
    }

    void this.dispatchWebhook({
      fingerprint,
      timestamp,
      env: this.env,
      source,
      code,
      statusCode,
      isOperational,
      requestId: context.requestId,
      route: safeRoute,
      method: context.method,
      message: safeError.message.slice(0, 300),
    });

    return fingerprint;
  }

  captureMessage(message: string, context: ErrorTrackContext = {}): string {
    return this.captureException(new Error(message), {
      ...context,
      isOperational: context.isOperational ?? true,
      statusCode: context.statusCode ?? 500,
    });
  }

  getSummary(): ErrorTrackerSummary {
    return {
      totalCaptured: this.totalCaptured,
      lastErrorAt: this.lastErrorAt,
    };
  }

  private allowClientWebhookDispatch(now = Date.now()): boolean {
    const cutoff = now - CLIENT_WEBHOOK_WINDOW_MS;
    this.clientWebhookTimestamps = this.clientWebhookTimestamps.filter((ts) => ts > cutoff);
    if (this.clientWebhookTimestamps.length >= CLIENT_WEBHOOK_MAX_PER_WINDOW) {
      return false;
    }
    this.clientWebhookTimestamps.push(now);
    return true;
  }

  private async dispatchWebhook(payload: Record<string, unknown>): Promise<void> {
    if (!this.webhookUrl) {
      return;
    }

    const validation = validateWebhookUrl(this.webhookUrl, {
      requireHttps: this.requireHttpsWebhook,
    });
    if (!validation.valid) {
      this.logger.warn(
        { fingerprint: payload.fingerprint, reason: validation.message },
        'Blocked unsafe error tracking webhook destination',
      );
      return;
    }

    try {
      const resolvedAddresses: ResolvedAddress[] =
        validation.ipVersion !== 0
          ? [{ address: validation.hostname, family: validation.ipVersion }]
          : await this.dnsLookup(validation.hostname);

      if (resolvedAddresses.length === 0) {
        this.logger.warn(
          { fingerprint: payload.fingerprint },
          'Blocked error tracking webhook: DNS returned no addresses',
        );
        return;
      }

      if (resolvedAddresses.some((entry) => isBlockedWebhookIpAddress(entry.address))) {
        this.logger.warn(
          { fingerprint: payload.fingerprint },
          'Blocked error tracking webhook resolving to private or reserved IP',
        );
        return;
      }

      const body = JSON.stringify(payload);

      if (this.fetchImpl) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
        try {
          const response = await this.fetchImpl(validation.url.toString(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body,
            redirect: 'error',
            signal: controller.signal,
          });
          if (response.status >= 300 && response.status < 400) {
            this.logger.warn(
              { fingerprint: payload.fingerprint, status: response.status },
              'Blocked error tracking webhook redirect response',
            );
          }
        } finally {
          clearTimeout(timer);
        }
        return;
      }

      await postPinnedWebhook(validation.url, resolvedAddresses[0]!, body);
    } catch (webhookError: unknown) {
      this.logger.debug(
        { err: sanitizeErrorObject(webhookError), fingerprint: payload.fingerprint },
        'Error tracking webhook dispatch failed',
      );
    }
  }
}

export function createErrorTracker(options: StructuredErrorTrackerOptions = {}): ErrorTracker {
  return new StructuredErrorTracker(options);
}
