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

## Scaling strategy

Start as a modular monolith.

Introduce Redis, workers, or separate services only when measurable scale or operational requirements justify them.
