#!/usr/bin/env bash
set -euo pipefail

# Trello startup-platform architecture bootstrap.
# Run from repository root:
#   chmod +x scripts/bootstrap-startup-platform.sh
#   ./scripts/bootstrap-startup-platform.sh
#
# Existing files are NOT overwritten unless --force is supplied.

FORCE=false
if [[ "${1:-}" == "--force" ]]; then
  FORCE=true
elif [[ "${1:-}" != "" ]]; then
  echo "Usage: $0 [--force]"
  exit 1
fi

if [[ ! -f "package.json" ]]; then
  echo "Error: run this script from the Trello repository root."
  exit 1
fi

write_file() {
  local file="$1"
  local content="$2"
  mkdir -p "$(dirname "$file")"

  if [[ -e "$file" && "$FORCE" != true ]]; then
    echo "skip    $file"
    return
  fi

  printf '%s\n' "$content" > "$file"
  echo "create  $file"
}

echo "==> Bootstrapping Trello startup-platform architecture"

# -------------------------------------------------------------------
# Directories
# -------------------------------------------------------------------

dirs=(
  apps/web/src/app/providers
  apps/web/src/app/router
  apps/web/src/features/auth/{components,pages,hooks,api}
  apps/web/src/features/organizations/{components,pages,hooks,api}
  apps/web/src/features/members/{components,hooks,api}
  apps/web/src/features/boards/{components,pages,hooks,api,realtime}
  apps/web/src/features/lists/{components,hooks,api,realtime}
  apps/web/src/features/cards/{components,hooks,api,realtime}
  apps/web/src/features/comments/{components,hooks,api,realtime}
  apps/web/src/features/labels
  apps/web/src/features/notifications
  apps/web/src/features/activity
  apps/web/src/features/presence
  apps/web/src/authorization
  apps/web/src/components
  apps/web/src/layouts
  apps/web/src/hooks
  apps/web/src/services/socket
  apps/web/src/utils
  apps/web/src/styles
  apps/web/tests/{unit,integration}

  apps/api/src/config
  apps/api/src/modules
  apps/api/src/authorization/policies
  apps/api/src/realtime/{rooms,events,emitters}
  apps/api/src/middleware
  apps/api/src/database
  apps/api/src/utils
  apps/api/src/types
  apps/api/tests/{unit,integration,authorization,realtime}

  packages/types/src
  packages/validation/src
  packages/config/src

  infrastructure/docker
  infrastructure/nginx
  .github/workflows
  docs/architecture
  scripts
)

for d in "${dirs[@]}"; do
  mkdir -p "$d"
done

# -------------------------------------------------------------------
# Backend feature modules
# -------------------------------------------------------------------

for module in auth users organizations members boards lists cards comments labels notifications activity; do
  case "$module" in
    auth) name=auth ;;
    users) name=user ;;
    organizations) name=organization ;;
    members) name=member ;;
    boards) name=board ;;
    lists) name=list ;;
    cards) name=card ;;
    comments) name=comment ;;
    labels) name=label ;;
    notifications) name=notification ;;
    activity) name=activity ;;
  esac

  base="apps/api/src/modules/$module"
  mkdir -p "$base"

  write_file "$base/$name.controller.ts" "export {};"
  write_file "$base/$name.service.ts" "export {};"
  write_file "$base/$name.routes.ts" "export {};"
  write_file "$base/$name.validation.ts" "export {};"
  write_file "$base/$name.types.ts" "export {};"
  write_file "$base/$name.model.ts" "export {};"
done

# -------------------------------------------------------------------
# Authorization
# -------------------------------------------------------------------

write_file apps/api/src/authorization/permissions.ts 'export const Permission = {
  ORGANIZATION_VIEW: "organization:view",
  ORGANIZATION_CREATE: "organization:create",
  ORGANIZATION_UPDATE: "organization:update",
  ORGANIZATION_DELETE: "organization:delete",

  MEMBER_VIEW: "member:view",
  MEMBER_ADD: "member:add",
  MEMBER_REMOVE: "member:remove",

  BOARD_VIEW: "board:view",
  BOARD_CREATE: "board:create",
  BOARD_UPDATE: "board:update",
  BOARD_DELETE: "board:delete",

  LIST_CREATE: "list:create",
  LIST_UPDATE: "list:update",
  LIST_DELETE: "list:delete",

  CARD_CREATE: "card:create",
  CARD_UPDATE: "card:update",
  CARD_DELETE: "card:delete",
  CARD_MOVE: "card:move",

  COMMENT_CREATE: "comment:create",
  COMMENT_UPDATE: "comment:update",
  COMMENT_DELETE: "comment:delete",
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];'

write_file apps/api/src/authorization/roles.ts 'export const Role = {
  ORGANIZATION_ADMIN: "organization_admin",
  ORGANIZATION_MEMBER: "organization_member",
  ORGANIZATION_VIEWER: "organization_viewer",

  BOARD_ADMIN: "board_admin",
  BOARD_MEMBER: "board_member",
  BOARD_VIEWER: "board_viewer",
} as const;

export type Role = (typeof Role)[keyof typeof Role];'

write_file apps/api/src/authorization/permission.service.ts 'import type { Permission } from "./permissions";

export interface AuthorizationContext {
  userId: string;
  organizationId?: string;
  boardId?: string;
}

export async function hasPermission(
  _context: AuthorizationContext,
  _permission: Permission,
): Promise<boolean> {
  // Resource-level policy checks are implemented by policies.
  return false;
}'

write_file apps/api/src/authorization/authorization.middleware.ts 'import type { NextFunction, Request, Response } from "express";

export function authorize() {
  return (_req: Request, _res: Response, next: NextFunction) => {
    // Authorization enforcement will be implemented here.
    next();
  };
}'

for policy in organization member board list card comment; do
  write_file "apps/api/src/authorization/policies/$policy.policy.ts" "export {};"
done

# -------------------------------------------------------------------
# Realtime
# -------------------------------------------------------------------

write_file apps/api/src/realtime/socket.server.ts 'export function initializeRealtime() {
  // Socket.IO server initialization.
}'

write_file apps/api/src/realtime/socket.auth.ts 'export function authenticateSocket() {
  // Socket authentication and authorization.
}'

write_file apps/api/src/realtime/socket.types.ts 'export {};'

for room in board organization user; do
  write_file "apps/api/src/realtime/rooms/$room.rooms.ts" "export {};"
done

for event in board list card comment notification presence; do
  write_file "apps/api/src/realtime/events/$event.events.ts" "export {};"
done

for emitter in board card notification activity; do
  write_file "apps/api/src/realtime/emitters/$emitter.emitter.ts" "export {};"
done

# -------------------------------------------------------------------
# Backend foundation
# -------------------------------------------------------------------

write_file apps/api/src/app.ts 'import express from "express";

export const app = express();

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "trello-api",
  });
});'

write_file apps/api/src/server.ts 'import { app } from "./app";

const port = Number(process.env.PORT ?? 5000);

app.listen(port, () => {
  console.log(`API listening on port ${port}`);
});'

write_file apps/api/src/config/env.ts 'export const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  PORT: Number(process.env.PORT ?? 5000),
  MONGODB_URI:
    process.env.MONGODB_URI ?? "mongodb://localhost:27017/trello",
  CLIENT_URL: process.env.CLIENT_URL ?? "http://localhost:5173",
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET ?? "",
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET ?? "",
};'

write_file apps/api/src/config/logger.ts '// Pino logger configuration.'
write_file apps/api/src/config/database.ts '// Mongoose connection configuration.'
write_file apps/api/src/database/connection.ts '// Database connection bootstrap.'
write_file apps/api/src/database/indexes.ts '// Database indexes.'
write_file apps/api/src/database/seed.ts '// Development seed data.'

for middleware in auth error notFound rateLimit; do
  write_file "apps/api/src/middleware/$middleware.middleware.ts" "export {};"
done

write_file apps/api/src/utils/ApiError.ts 'export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}'

write_file apps/api/src/utils/asyncHandler.ts 'import type { RequestHandler } from "express";

export const asyncHandler =
  (handler: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);'

write_file apps/api/src/utils/jwt.ts 'export {};'

write_file apps/api/src/utils/pagination.ts 'export interface Pagination {
  page: number;
  limit: number;
  skip: number;
}'

write_file apps/api/src/types/express.d.ts 'declare global {
  namespace Express {
    interface User {
      id: string;
    }
  }
}

export {};'

write_file apps/api/src/types/common.types.ts 'export interface ApiResponse<T> {
  data: T;
  message?: string;
}'

# -------------------------------------------------------------------
# Frontend foundation
# -------------------------------------------------------------------

write_file apps/web/src/services/apiClient.ts 'import axios from "axios";

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "/api",
  withCredentials: true,
});'

write_file apps/web/src/services/socket/socketClient.ts 'import { io } from "socket.io-client";

export const socket = io(
  import.meta.env.VITE_SOCKET_URL ?? window.location.origin,
  {
    autoConnect: false,
  },
);'

write_file apps/web/src/services/socket/socketEvents.ts 'export const socketEvents = {
  BOARD_UPDATED: "board:updated",
  LIST_UPDATED: "list:updated",
  CARD_UPDATED: "card:updated",
  COMMENT_CREATED: "comment:created",
  PRESENCE_UPDATED: "presence:updated",
} as const;'

write_file apps/web/src/services/socket/socketTypes.ts 'export {};'

write_file apps/web/src/authorization/permissions.ts 'export const permissions = {
  boardView: "board:view",
  boardCreate: "board:create",
  boardUpdate: "board:update",
  boardDelete: "board:delete",
  cardCreate: "card:create",
  cardUpdate: "card:update",
  cardDelete: "card:delete",
} as const;'

write_file apps/web/src/authorization/roles.ts 'export const roles = {
  organizationAdmin: "organization_admin",
  organizationMember: "organization_member",
  organizationViewer: "organization_viewer",
  boardAdmin: "board_admin",
  boardMember: "board_member",
  boardViewer: "board_viewer",
} as const;'

write_file apps/web/src/authorization/policies.ts 'export {};'
write_file apps/web/src/authorization/guards.ts 'export function can(_permission: string): boolean {
  // Frontend guards are UX only.
  // Backend authorization is the security boundary.
  return false;
}'

write_file apps/web/src/hooks/usePermission.ts 'import { can } from "../authorization/guards";

export function usePermission(permission: string) {
  return can(permission);
}'

write_file apps/web/src/app/router/AppRouter.tsx 'import { BrowserRouter } from "react-router-dom";

export function AppRouter() {
  return <BrowserRouter />;
}'

write_file apps/web/src/app/providers/AuthProvider.tsx 'export function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}'

write_file apps/web/src/app/providers/QueryProvider.tsx 'export function QueryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}'

write_file apps/web/src/app/providers/SocketProvider.tsx 'export function SocketProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}'

write_file apps/web/src/features/auth/types.ts 'export interface AuthUser {
  id: string;
  name: string;
  email: string;
}'

write_file apps/web/src/features/auth/api/authApi.ts 'import { apiClient } from "../../../services/apiClient";

export const authApi = {
  async me() {
    return apiClient.get("/auth/me");
  },
};'

# -------------------------------------------------------------------
# Shared packages
# -------------------------------------------------------------------

write_file packages/types/package.json '{
  "name": "@trello/types",
  "private": true,
  "version": "0.0.0",
  "type": "module"
}'

write_file packages/types/src/index.ts 'export interface User {
  id: string;
  name: string;
  email: string;
}'

write_file packages/validation/package.json '{
  "name": "@trello/validation",
  "private": true,
  "version": "0.0.0",
  "type": "module"
}'

write_file packages/validation/src/index.ts 'export {};'

write_file packages/config/package.json '{
  "name": "@trello/config",
  "private": true,
  "version": "0.0.0",
  "type": "module"
}'

write_file packages/config/src/index.ts 'export {};'

# -------------------------------------------------------------------
# Infrastructure / docs / environment
# -------------------------------------------------------------------

write_file infrastructure/nginx/nginx.conf 'events {}

http {
  upstream api {
    server api:5000;
  }

  server {
    listen 80;

    location /api/ {
      proxy_pass http://api;
      proxy_http_version 1.1;
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /socket.io/ {
      proxy_pass http://api;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_set_header Host $host;
    }
  }
}'

write_file .env.example 'NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb://localhost:27017/trello
CLIENT_URL=http://localhost:5173
JWT_ACCESS_SECRET=replace-me
JWT_REFRESH_SECRET=replace-me

VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000'

write_file docs/architecture/README.md '# Trello Startup Platform Architecture

Feature-based modular monolith for a production-oriented startup application.

## Core principles

- React + TypeScript frontend
- Express + TypeScript backend
- Feature-based modules
- Authentication
- RBAC
- Resource-level authorization policies
- REST API
- Socket.IO realtime communication
- MongoDB
- Docker/Nginx
- Automated testing and CI/CD

## Backend request flow

Request -> Middleware -> Validation -> Authorization -> Controller -> Service -> Model -> Database

## Realtime flow

Socket -> Authentication -> Authorization -> Room -> Event -> Emitter -> Clients

Frontend authorization is for UX. Backend authorization is the security boundary.'

write_file .github/workflows/ci.yml 'name: CI

on:
  push:
  pull_request:

jobs:
  ci:
    runs-on: ubuntu-latest

    steps:
      - uses: actions/checkout@v4

      - uses: pnpm/action-setup@v4
        with:
          version: 10

      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm

      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build'

echo
echo "==> Done."
echo
echo "Inspect:"
echo "  find apps packages infrastructure docs -type f | sort"
echo
echo "Then:"
echo "  git status"
echo "  git add ."
echo "  git commit -m "chore: bootstrap startup platform architecture""
echo "  git push"
echo
echo "Existing files were preserved unless --force was supplied."
