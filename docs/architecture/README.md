# Architecture

## Style

The project uses a feature-based modular monolith.

## Repository

- `apps/api` - backend application
- `apps/web` - frontend application
- `packages/types` - shared TypeScript domain types
- `packages/validation` - shared Zod schemas
- `packages/config` - shared configuration primitives
- `infrastructure/docker` - container definitions
- `infrastructure/nginx` - reverse proxy configuration
- `docs` - technical documentation
- `.github/workflows` - CI/CD

## Backend request flow

Request -> middleware -> validation -> authorization -> controller -> service -> model -> database

## Realtime flow

Socket -> authentication -> authorization -> room -> event -> emitter -> clients

## Observability & Production Hardening

- Request correlation IDs (`X-Request-Id`) originate at Nginx (`$effective_request_id`) or Express and flow into Pino logs, HTTP error responses, and Socket.IO handshakes.
- Prometheus-compatible application metrics (`prom-client`) are exposed on internal `GET /metrics` (and optionally `GET /api/v1/metrics` when `METRICS_TOKEN` is configured).
- `StructuredErrorTracker` emits fingerprinted server exceptions and sanitized frontend runtime crashes (`POST /api/v1/telemetry/errors`, capped at `16kb` with client & server token/credential scrubbing), with optional SSRF-hardened webhook forwarding (`ERROR_TRACKING_WEBHOOK_URL`, requiring `https://` in production, validating resolved DNS IPs with IP pinning, and blocking redirects).

## Scaling strategy

Start as a modular monolith.

Introduce Redis, workers, Prometheus/Grafana profiles, OpenTelemetry, or separate services only when measurable scale or operational requirements justify them.
