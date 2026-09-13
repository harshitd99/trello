#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# Trello Startup Platform - Fresh Architecture Bootstrap
# ============================================================
# Run from the repository root on:
#   production/startup-platform
#
# This script assumes the branch is intentionally being rebuilt
# from scratch. It preserves .git, .github, scripts, and README.md
# and recreates the application architecture.
# ============================================================

ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$ROOT"

echo "==> Repository: $ROOT"
echo "==> Branch: $(git branch --show-current)"

if [[ "$(git branch --show-current)" != "production/startup-platform" ]]; then
  echo "ERROR: This script must be run on production/startup-platform."
  exit 1
fi

echo
echo "WARNING: This will remove the current working-tree architecture"
echo "and recreate it from scratch."
echo "Preserved: .git, .github, scripts, README.md"
echo
read -r -p "Continue? [y/N] " answer
if [[ ! "$answer" =~ ^[Yy]$ ]]; then
  echo "Cancelled."
  exit 0
fi

# ------------------------------------------------------------
# 1. Remove everything except the intentionally preserved items
# ------------------------------------------------------------
echo "==> Cleaning old architecture..."

find "$ROOT" -mindepth 1 -maxdepth 1 \
  ! -name ".git" \
  ! -name ".github" \
  ! -name "scripts" \
  ! -name "README.md" \
  -exec rm -rf {} +

# Remove the old bootstrap script because this script is now the
# canonical setup script. Keep the scripts directory itself.
rm -f scripts/bootstrap-startup-platform.sh

# ------------------------------------------------------------
# 2. Directory structure
# ------------------------------------------------------------
echo "==> Creating directory structure..."

mkdir -p \
  apps/api/src/config \
  apps/api/src/database \
  apps/api/src/middleware \
  apps/api/src/modules/auth \
  apps/api/src/modules/users \
  apps/api/src/modules/organizations \
  apps/api/src/modules/members \
  apps/api/src/modules/boards \
  apps/api/src/modules/lists \
  apps/api/src/modules/cards \
  apps/api/src/modules/comments \
  apps/api/src/modules/labels \
  apps/api/src/modules/notifications \
  apps/api/src/modules/activity \
  apps/api/src/authorization/policies \
  apps/api/src/realtime/events \
  apps/api/src/realtime/emitters \
  apps/api/src/realtime/rooms \
  apps/api/src/utils \
  apps/api/tests \
  apps/web/src/app \
  apps/web/src/assets \
  apps/web/src/components \
  apps/web/src/features \
  apps/web/src/hooks \
  apps/web/src/layouts \
  apps/web/src/services \
  apps/web/src/types \
  apps/web/src/utils \
  apps/web/tests \
  packages/types/src \
  packages/validation/src \
  packages/config/src \
  infrastructure/docker \
  infrastructure/nginx \
  docs/architecture \
  .github/workflows

# ------------------------------------------------------------
# 3. Root workspace
# ------------------------------------------------------------
echo "==> Creating root workspace configuration..."

cat > package.json <<'EOF'
{
  "name": "trello",
  "version": "1.0.0",
  "private": true,
  "packageManager": "pnpm@10.15.0",
  "scripts": {
    "dev": "pnpm --parallel --filter @trello/api --filter @trello/web dev",
    "build": "pnpm -r build",
    "start": "pnpm --filter @trello/api start",
    "test": "pnpm -r test",
    "test:watch": "pnpm -r test:watch",
    "lint": "pnpm -r lint",
    "typecheck": "pnpm -r typecheck",
    "format": "prettier --write .",
    "format:check": "prettier --check ."
  },
  "devDependencies": {
    "prettier": "^3.6.2"
  }
}
EOF

cat > pnpm-workspace.yaml <<'EOF'
packages:
  - "apps/*"
  - "packages/*"
EOF

cat > tsconfig.json <<'EOF'
{
  "files": [],
  "references": [
    { "path": "./apps/api" }
  ]
}
EOF

cat > .prettierrc.json <<'EOF'
{
  "semi": true,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100
}
EOF

cat > .prettierignore <<'EOF'
node_modules
dist
coverage
.pnpm
pnpm-lock.yaml
EOF

cat > .gitignore <<'EOF'
node_modules/
dist/
coverage/
.vite/
.env
.env.*
!.env.example
*.log
.DS_Store
.idea/
.vscode/*
!.vscode/extensions.json
!.vscode/settings.json
EOF

cat > .env.example <<'EOF'
NODE_ENV=development
PORT=4000
HOST=0.0.0.0

MONGODB_URI=mongodb://localhost:27017/trello

JWT_ACCESS_SECRET=change-me
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_SECRET=change-me
JWT_REFRESH_EXPIRES_IN=7d

CORS_ORIGIN=http://localhost:5173

LOG_LEVEL=info
EOF

# ------------------------------------------------------------
# 4. API package
# ------------------------------------------------------------
echo "==> Creating API package..."

cat > apps/api/package.json <<'EOF'
{
  "name": "@trello/api",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint .",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "@trello/config": "workspace:*",
    "@trello/types": "workspace:*",
    "@trello/validation": "workspace:*",
    "bcrypt": "^6.0.0",
    "cors": "^2.8.5",
    "express": "^5.1.0",
    "express-rate-limit": "^8.0.1",
    "helmet": "^8.1.0",
    "jsonwebtoken": "^9.0.2",
    "mongoose": "^8.18.0",
    "pino": "^9.9.0",
    "pino-http": "^10.5.0",
    "socket.io": "^4.8.1",
    "zod": "^4.1.5"
  },
  "devDependencies": {
    "@types/bcrypt": "^6.0.0",
    "@types/cors": "^2.8.19",
    "@types/express": "^5.0.3",
    "@types/jsonwebtoken": "^9.0.10",
    "@types/node": "^24.3.0",
    "supertest": "^7.1.4",
    "tsx": "^4.20.5",
    "typescript": "^5.9.2",
    "vitest": "^3.2.4"
  }
}
EOF

cat > apps/api/tsconfig.json <<'EOF'
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": true,
    "sourceMap": true,
    "types": ["node", "vitest/globals"]
  },
  "include": ["src/**/*.ts"],
  "exclude": ["dist", "node_modules"]
}
EOF

# ------------------------------------------------------------
# 5. Web package
# ------------------------------------------------------------
echo "==> Creating Web package..."

cat > apps/web/package.json <<'EOF'
{
  "name": "@trello/web",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint .",
    "typecheck": "tsc -b --pretty false"
  },
  "dependencies": {
    "@trello/types": "workspace:*",
    "@trello/validation": "workspace:*",
    "@tanstack/react-query": "^5.85.5",
    "axios": "^1.11.0",
    "react": "^19.1.1",
    "react-dom": "^19.1.1",
    "react-router-dom": "^7.8.2",
    "socket.io-client": "^4.8.1"
  },
  "devDependencies": {
    "@eslint/js": "^9.34.0",
    "@types/react": "^19.1.10",
    "@types/react-dom": "^19.1.7",
    "@vitejs/plugin-react": "^5.0.2",
    "eslint": "^9.34.0",
    "eslint-plugin-react-hooks": "^6.1.1",
    "eslint-plugin-react-refresh": "^0.4.20",
    "typescript": "^5.9.2",
    "typescript-eslint": "^8.42.0",
    "vite": "^7.1.3",
    "vitest": "^3.2.4"
  }
}
EOF

cat > apps/web/tsconfig.json <<'EOF'
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true
  },
  "include": ["src"]
}
EOF

cat > apps/web/vite.config.ts <<'EOF'
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
});
EOF

cat > apps/web/index.html <<'EOF'
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="Trello startup platform" />
    <title>Trello</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
EOF

# ------------------------------------------------------------
# 6. Shared packages
# ------------------------------------------------------------
echo "==> Creating shared packages..."

cat > packages/types/package.json <<'EOF'
{
  "name": "@trello/types",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts"
}
EOF

cat > packages/types/src/index.ts <<'EOF'
export type ID = string;

export type UserRole = 'owner' | 'admin' | 'member';

export interface User {
  id: ID;
  email: string;
  name: string;
}

export interface Organization {
  id: ID;
  name: string;
  slug: string;
}

export interface Board {
  id: ID;
  organizationId: ID;
  name: string;
}
EOF

cat > packages/validation/package.json <<'EOF'
{
  "name": "@trello/validation",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "dependencies": {
    "zod": "^4.1.5"
  }
}
EOF

cat > packages/validation/src/index.ts <<'EOF'
import { z } from 'zod';

export const idSchema = z.string().min(1);

export const emailSchema = z.email();

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type PaginationInput = z.infer<typeof paginationSchema>;
EOF

cat > packages/config/package.json <<'EOF'
{
  "name": "@trello/config",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "dependencies": {
    "zod": "^4.1.5"
  }
}
EOF

cat > packages/config/src/index.ts <<'EOF'
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default('0.0.0.0'),
  MONGODB_URI: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.string().default('info'),
});

export const env = envSchema.parse(process.env);
EOF

# ------------------------------------------------------------
# 7. API foundation
# ------------------------------------------------------------
echo "==> Creating API foundation..."

cat > apps/api/src/app.ts <<'EOF'
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

export const app = express();

app.disable('x-powered-by');

app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }),
);

app.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    service: 'api',
    status: 'ok',
  });
});
EOF

cat > apps/api/src/server.ts <<'EOF'
import { createServer } from 'node:http';
import { app } from './app.js';

const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? '0.0.0.0';

const server = createServer(app);

server.listen(port, host, () => {
  console.log(`API listening on http://${host}:${port}`);
});

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});
EOF

# ------------------------------------------------------------
# 8. API architectural placeholders
# ------------------------------------------------------------
cat > apps/api/src/config/index.ts <<'EOF'
export {};
EOF

cat > apps/api/src/database/index.ts <<'EOF'
export {};
EOF

cat > apps/api/src/middleware/index.ts <<'EOF'
export {};
EOF

cat > apps/api/src/authorization/index.ts <<'EOF'
export {};
EOF

cat > apps/api/src/realtime/index.ts <<'EOF'
export {};
EOF

cat > apps/api/src/utils/index.ts <<'EOF'
export {};
EOF

for module in auth users organizations members boards lists cards comments labels notifications activity; do
  cat > "apps/api/src/modules/$module/index.ts" <<EOF
export {};
EOF
done

# ------------------------------------------------------------
# 9. Web foundation
# ------------------------------------------------------------
echo "==> Creating Web foundation..."

cat > apps/web/src/main.tsx <<'EOF'
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

function App() {
  return (
    <main>
      <h1>Trello</h1>
      <p>Startup platform foundation is ready.</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
EOF

cat > apps/web/src/app/index.ts <<'EOF'
export {};
EOF

cat > apps/web/src/services/api.ts <<'EOF'
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api',
  withCredentials: true,
});
EOF

cat > apps/web/src/services/socket.ts <<'EOF'
import { io } from 'socket.io-client';

export const socket = io(import.meta.env.VITE_SOCKET_URL ?? 'http://localhost:4000', {
  autoConnect: false,
});
EOF

cat > apps/web/src/types/index.ts <<'EOF'
export {};
EOF

cat > apps/web/src/utils/index.ts <<'EOF'
export {};
EOF

# ------------------------------------------------------------
# 10. Docker
# ------------------------------------------------------------
echo "==> Creating Docker configuration..."

cat > infrastructure/docker/api.Dockerfile <<'EOF'
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/validation/package.json packages/validation/package.json
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @trello/api build

FROM base AS production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/packages ./packages
CMD ["node", "apps/api/dist/server.js"]
EOF

cat > infrastructure/docker/web.Dockerfile <<'EOF'
FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/types/package.json packages/types/package.json
COPY packages/validation/package.json packages/validation/package.json
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @trello/web build

FROM nginx:alpine
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
EOF

cat > infrastructure/nginx/nginx.conf <<'EOF'
events {}

http {
  upstream api {
    server api:4000;
  }

  server {
    listen 80;
    server_name _;

    location /api/ {
      proxy_pass http://api/;
      proxy_http_version 1.1;
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
      root /usr/share/nginx/html;
      try_files $uri $uri/ /index.html;
    }
  }
}
EOF

cat > docker-compose.yml <<'EOF'
services:
  mongodb:
    image: mongo:8
    restart: unless-stopped
    ports:
      - "27017:27017"
    volumes:
      - mongodb_data:/data/db

  api:
    build:
      context: .
      dockerfile: infrastructure/docker/api.Dockerfile
    restart: unless-stopped
    env_file:
      - .env
    depends_on:
      - mongodb
    ports:
      - "4000:4000"

  web:
    build:
      context: .
      dockerfile: infrastructure/docker/web.Dockerfile
    restart: unless-stopped
    depends_on:
      - api
    ports:
      - "80:80"

volumes:
  mongodb_data:
EOF

# ------------------------------------------------------------
# 11. CI
# ------------------------------------------------------------
echo "==> Creating CI workflow..."

cat > .github/workflows/ci.yml <<'EOF'
name: CI

on:
  push:
    branches:
      - main
      - "production/**"
  pull_request:

jobs:
  quality:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v4
        with:
          version: 10

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm

      - name: Install
        run: pnpm install --frozen-lockfile

      - name: Typecheck
        run: pnpm typecheck

      - name: Build
        run: pnpm build

      - name: Test
        run: pnpm test
EOF

# ------------------------------------------------------------
# 12. Architecture documentation
# ------------------------------------------------------------
echo "==> Creating architecture documentation..."

cat > docs/architecture/README.md <<'EOF'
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
EOF

# ------------------------------------------------------------
# 13. API test
# ------------------------------------------------------------
cat > apps/api/tests/health.test.ts <<'EOF'
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.js';

describe('GET /health', () => {
  it('returns API health status', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      service: 'api',
      status: 'ok',
    });
  });
});
EOF

# ------------------------------------------------------------
# 14. Install dependencies and generate lockfile
# ------------------------------------------------------------
echo "==> Installing dependencies..."

pnpm install

# ------------------------------------------------------------
# 15. Verify
# ------------------------------------------------------------
echo
echo "==> Running typecheck..."
pnpm typecheck

echo
echo "==> Running tests..."
pnpm test

echo
echo "==> Running build..."
pnpm build

echo
echo "============================================================"
echo "Fresh startup-platform architecture created successfully."
echo "============================================================"
echo
echo "Next commands:"
echo "  pnpm dev"
echo "  pnpm test"
echo "  pnpm typecheck"
echo "  pnpm build"
echo
echo "Git status:"
git status --short
