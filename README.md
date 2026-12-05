# Trello

> A production-oriented collaborative task-management platform built with a **feature-based modular monolith architecture**.

Trello is a full-stack collaborative project and task-management platform organized around workspaces (organizations), boards, lists, cards, comments, labels, activity feeds, notifications, and real-time team collaboration.

The project applies production-oriented software engineering practices across the full stack:

* Feature-based modular monolith architecture
* Type-safe full-stack TypeScript with shared contracts and Zod validation
* JWT access + rotating HttpOnly refresh-cookie authentication
* RBAC and resource-level authorization policies with IDOR protection
* Versioned REST APIs (`/api/v1`)
* Real-time collaboration and presence over Socket.IO
* Automated unit, integration, authorization, realtime, live MongoDB 8, and Playwright E2E testing
* Multi-stage non-root Docker containers and Nginx reverse proxy (HTTP dev + HTTPS/TLS prod)
* Observability (Pino structured logging, `X-Request-Id` correlation, Prometheus `/metrics`, error telemetry)
* CI/CD pipelines via GitHub Actions (quality, live `mongo:8`, infra validation, Docker smoke, GHCR publish, staging deploy)

---

# Table of Contents

* [Implementation Status and Documentation Scope](#implementation-status-and-documentation-scope)
* [Overview](#overview)
* [Project Goals](#project-goals)
* [Key Features](#key-features)
* [Architecture](#architecture)
* [Architecture Principles](#architecture-principles)
* [Technology Stack](#technology-stack)
* [Repository Structure](#repository-structure)
* [Workspace Architecture](#workspace-architecture)
* [Frontend Architecture](#frontend-architecture)
* [Backend Architecture](#backend-architecture)
* [Authorization Architecture](#authorization-architecture)
* [Authentication Flow](#authentication-flow)
* [Request Flow](#request-flow)
* [Real-Time Architecture](#real-time-architecture)
* [Data Model](#data-model)
* [API Structure](#api-structure)
* [Environment Configuration](#environment-configuration)
* [Prerequisites](#prerequisites)
* [Installation](#installation)
* [Development](#development)
* [Build](#build)
* [Type Checking](#type-checking)
* [Testing](#testing)
* [Code Quality](#code-quality)
* [Docker](#docker)
* [Nginx](#nginx)
* [Observability](#observability)
* [CICD](#cicd)
* [Git Workflow](#git-workflow)
* [Commit Convention](#commit-convention)
* [Implementation Tracker](#implementation-tracker)
* [Definition of Done](#definition-of-done)
* [Security](#security)
* [Scalability](#scalability)
* [Documentation](#documentation)
* [Production Launch Checklist](#production-launch-checklist)
* [Development Philosophy](#development-philosophy)
* [Contributing](#contributing)
* [License](#license)
* [Project Summary](#project-summary)

---

# Implementation Status and Documentation Scope

This README documents the **implemented architecture**, **operational runbooks**, and **implementation tracker** for the repository.

Status definitions used across the tracker:

* **Implemented** means the code and automated checks are present in the repository.
* **Verified** means the behavior has also been exercised in its target runtime environment (live `mongo:8`, Express + Socket.IO, Docker/Nginx, or browser E2E).
* **Pending** means an operational step or external environment gate remains (for example, external staging/production host provisioning).

All core engineering phases (**Phases 0–22**) and the **Frontend SaaS UI/UX Redesign** are implemented in the repository:

* **Backend & Shared Packages:** `@trello/config`, `@trello/types`, `@trello/validation`, Express 5 REST API (`/api/v1`), authentication & refresh-token rotation, Phase 5 RBAC/resource-policy authorization, all domain modules (`organizations`, `members`, `boards`, `lists`, `cards`, `comments`, `labels`, `activity`, `notifications`), Socket.IO real-time collaboration & presence, Prometheus `/metrics`, Pino logging, and SSRF-hardened error telemetry.
* **Frontend (`@trello/web`):** React 19 SaaS UI with light/dark theme tokens, collapsible sidebar + mobile drawer layout, split-screen auth, dashboard, workspace views, boards directory, horizontal Kanban workspace with `@dnd-kit` + HTML5 drag-and-drop, 2-column `CardDetailModal` (`?cardId=` deep-linking), members, notifications, grouped activity feed, workspace/board search, and settings.
* **Infrastructure & CI/CD:** Multi-stage non-root Dockerfiles, separate dev (`docker-compose.yml`) and prod (`docker-compose.prod.yml`) Compose stacks, HTTP/HTTPS Nginx reverse proxy configs, GitHub Actions CI (`quality`, `mongo-integration`, `infra-validate`, `docker-smoke`), GHCR publishing (`publish-images.yml`), staging deployment (`deploy-staging.yml` + `scripts/deploy-staging.sh`), and MongoDB backup/restore scripts (`scripts/backup-mongo.sh`, `scripts/restore-mongo.sh`).
* **External / Operational Gates Remaining:** Provisioning live remote staging/production hosts, DNS records, CA-issued TLS certificates, and GitHub `staging` environment secrets, plus integrating automated Playwright browser runs into CI if desired (the Playwright E2E suite in `apps/web/e2e/qa-live-verification.spec.ts` currently runs locally via `pnpm --filter @trello/web test:e2e`).

---

# Overview

Trello provides a visual workspace for managing projects and tasks across teams.

Core hierarchy:

```text
Organization (Workspace)
     │
     └── Board
          │
          ├── List
          │    ├── Card
          │    └── Card
          │
          ├── List
          │    └── Card
          │
          └── Labels / Members / Activity
```

Users can organize work into workspaces and boards, collaborate with team members under organization and board roles, assign cards, discuss work via comments, categorize cards with labels, filter boards, inspect workspace/board/card activity feeds, receive deduplicated notifications, and observe changes and live user presence in real time.

---

# Project Goals

* Deliver a practical, real-time collaborative task-management platform.
* Apply a **feature-based modular monolith architecture** with clean module boundaries.
* Enforce secure JWT authentication with rotating HttpOnly refresh cookies.
* Enforce role-based access control (RBAC) and resource-level authorization policies with IDOR protection.
* Share TypeScript contracts, configuration validation, and Zod schemas across frontend and backend via workspace packages.
* Maintain comprehensive automated tests across unit, integration, authorization, realtime, live MongoDB 8, RTL, and Playwright E2E layers.
* Package and deploy cleanly with non-root Docker containers, Nginx reverse proxy, observability, and GitHub Actions CI/CD.
* Preserve a clean path for future horizontal scaling (Redis adapter, dedicated workers, OpenTelemetry/Grafana).

---

# Key Features

## Authentication

* User registration and login (`POST /api/v1/auth/register`, `POST /api/v1/auth/login`)
* Short-lived HS256 JWT access tokens (`15m` default) stored strictly in frontend memory
* Long-lived HS256 JWT refresh tokens (`7d` default) delivered in `HttpOnly`, `SameSite=Lax` cookies (`Path=/api/v1/auth`, `Secure` in production)
* SHA-256 hashed refresh-token persistence in MongoDB with TTL indexing, atomic rotation, and reuse-detection token-family revocation
* `bcrypt` password hashing with timing-safe dummy verification for unknown emails
* Single-flight frontend 401 refresh interceptor and automatic session restoration (`/auth/refresh` + `/auth/me`)
* Logout revocation and cookie clearing (`POST /api/v1/auth/logout`)

## Organizations (Workspaces)

* Create, list (paginated + search), view, update, and delete organizations
* Automatic `owner` membership creation on organization creation
* Unique slug enforcement (`409` on explicit collision; bounded random-suffix retry on auto-generated slugs)
* Cascade cleanup across boards, lists, cards, comments, labels, activity, and notifications on deletion

## Organization Members

* List organization members with pagination and user details
* Add existing registered users to an organization with `admin`, `member`, or `viewer` role
* Role hierarchy enforcement (no self-modification, no modifying `owner` or equal/higher roles, no ownership transfer)
* Remove members with immediate access revocation, board-membership/assignee/notification cleanup, and Socket.IO room eviction

## Boards & Board Members

* List accessible boards (paginated, filterable by `organizationId`, `includeArchived`, and `search`)
* Create, view, update (name, description, archive/unarchive), and delete boards
* Manage board memberships (`admin`, `member`, `viewer`) for active members of the parent organization
* Organization `viewer` accounts remain strictly read-only across all organization boards regardless of board role

## Lists

* Ordered workflow columns per board (`GET /api/v1/boards/:boardId/lists`)
* Create, rename, archive/unarchive, reorder (`PATCH /api/v1/boards/:boardId/lists/reorder`), and delete lists
* Two-phase `TEMP_POSITION_OFFSET` (`1_000_000`) concurrency isolation with bounded retries and standalone MongoDB compensating rollback
* Automatic position compaction on deletion and cascade cleanup of child cards, comments, and activity

## Cards

* Create, view, update (title, description, due date, archive status), move (`PATCH /api/v1/cards/:cardId/move`), assign (`assigneeIds`), and delete cards
* Filter board cards by `listId`, `includeArchived`, `search`, `assigneeId`, and `labelId`
* Drag-and-drop reordering within a list and across same-board lists (`@dnd-kit` + HTML5 DnD) with optimistic UI updates and rollback
* 2-column `CardDetailModal` with URL `?cardId=` deep-linking, assignees, labels, comments, and card activity
* Cross-organization assignee validation (`card:assign`) and cross-board move IDOR protection (`card:move`)

## Comments

* Chronological comment threads per card with hydrated author metadata and card `commentCount`
* Author-only comment editing (`editedAt` timestamp)
* Author or board-`admin` comment deletion moderation
* Automatic `listId` synchronization on card move and cascade cleanup on card/list/board/org deletion

## Labels

* Board-scoped labels with case-insensitive unique `{ boardId, normalizedName }` constraint and hex color
* Create, update, and delete board labels; attach/detach labels on cards
* Cross-board label IDOR guards and `$pull` card detachment on label deletion

## Activity

* Persistent structured domain audit events emitted from Members, Boards, Lists, Cards, Comments, and Labels
* Organization-scoped (`Workspace activity`), board-scoped (`Board activity`), and card-scoped (`Card activity`) feeds
* Board-level visibility filtering on organization activity feeds to prevent cross-board information leaks

## Notifications

* Deduplicated, self-suppressed notifications triggered on organization/board member additions, card assignments, card comments, and card moves
* Strict `recipientId === actor.id` ownership checks (`403`/`404`)
* Header `NotificationBellMenu` with unread count badge, `unreadOnly` filtering, mark-as-read, mark-all-read, delete, and dedicated `/notifications` page

## Real-Time Collaboration & Frontend UX

* Authenticated Socket.IO server with Phase 5 room authorization (`board:${boardId}`, `organization:${organizationId}`, `user:${userId}`)
* Live board presence indicators (`BoardPresenceBar`), real-time React Query cache synchronization, and self-echo invalidation skipping
* Expired-JWT Socket.IO reconnect with automatic token refresh (`SocketProvider`)
* Immediate Socket.IO room eviction on member removal, board deletion, and organization deletion
* Light/Dark theme switcher with CSP-safe early initialization (`public/theme-init.js`), `ToastProvider`, keyboard (`Escape`) and outside-click accessibility, responsive collapsible sidebar + mobile drawer

## Explicit Product Scope Boundaries

Features not supported by the backend are intentionally omitted or clearly scoped in the UI:

* No third-party OAuth, forgot/reset password, email verification, or self-service profile/password editing routes
* No card checklists, file attachments, or workspace billing
* `/search` queries across accessible workspaces and boards (global cross-board card search is not implemented; card search runs within individual boards)

---

# Architecture

The system is built as a **feature-based modular monolith**:

```text
                            TRELLO
                              │
            ┌─────────────────┴─────────────────┐
            │                                   │
        FRONTEND                              BACKEND
     (@trello/web)                         (@trello/api)
            │                                   │
   React 19 + TypeScript               Express 5 + TypeScript
            │                                   │
   TanStack Query + Router             Feature Modules + AuthZ
            │                                   │
            │                       ┌───────────┴───────────┐
            │                       │                       │
            │                 Authentication          Authorization
            │                 (JWT + Cookies)      (RBAC + Policies)
            │
            ├──────────── REST API (/api/v1) ───────────────┐
            │                                               │
            │                                           Controllers
            │                                               │
            │                                            Services
            │                                               │
            │                                      Repositories / Models
            │                                               │
            │                                           MongoDB 8
            │
            └──────────── Socket.IO (/socket.io/) ──────────┐
                                                            │
                                                      JWT Handshake
                                                            │
                                                     Room AuthZ + Events
                                                            │
                                                   Presence + Gateway
```

---

# Architecture Principles

## 1. Feature-Based Organization

Domain capabilities own their vertical slice (`controller`, `service`, `repository`, `model`, `routes`, `index` on backend; `api`, `components`, `hooks`, `pages`, `utils`, `types` on frontend) rather than scattering logic across global horizontal folders.

## 2. Separation of Responsibilities

The backend enforces a strict layered pipeline:

```text
Routes
   ↓
Middleware (requestId, metrics, logging, helmet, cors, rate-limit, auth, zod validation, authz)
   ↓
Controllers (HTTP request/response translation)
   ↓
Services (business rules, AuthorizedContext checks, domain events)
   ↓
Repositories & Mongoose Models (persistence, indexes, transactions / compensating fallback)
   ↓
MongoDB 8
```

## 3. Authentication and Authorization Are Separate

* **Authentication** verifies identity (`Who is the user?`) via HS256 JWTs and active user lookup.
* **Authorization** evaluates capabilities (`What can this user do on this resource?`) server-side on every protected request and socket room join.

## 4. Backend Is the Security Boundary

Frontend permission checks and role-aware UI controls improve UX only; every security boundary is enforced on the backend via `AuthorizationService`, resource policies, and `assertAuthorizedContext`.

## 5. Resource-Level Authorization & IDOR Protection

Authorization always verifies the full resource hierarchy (`Organization -> Board -> List -> Card -> Comment/Label`). Knowing an entity ID never grants access across organizations or boards.

---

# Technology Stack

## Frontend (`@trello/web`)

| Technology                | Purpose                                                |
| ------------------------- | ------------------------------------------------------ |
| React 19                  | Component-based user interface                         |
| TypeScript 5.9            | Static typing                                          |
| Vite 7                    | Development server, proxy, and chunked production build |
| React Router v7           | Client-side routing and protected/public route guards  |
| TanStack Query v5         | Server state, caching, optimistic updates, invalidation |
| Axios                     | Credentialed HTTP client with single-flight 401 refresh |
| Socket.IO Client 4.8      | Real-time board/org/user events and presence           |
| `@dnd-kit`                | Accessible drag-and-drop alongside HTML5 DnD           |
| `lucide-react`            | UI icon set                                            |
| `@fontsource-variable/inter` | Self-hosted variable Inter font                     |
| CSS Design Tokens + Modules | Light/dark theme variables (`tokens.css`) & modular CSS |

## Backend (`@trello/api`)

| Technology          | Purpose                                        |
| ------------------- | ---------------------------------------------- |
| Node.js 22          | Runtime                                        |
| Express 5           | HTTP server and versioned REST routing         |
| TypeScript 5.9      | Static typing                                  |
| MongoDB 8           | Primary document database                      |
| Mongoose 8          | ODM, schemas, unique/TTL/compound indexes      |
| `jsonwebtoken`      | HS256 access & refresh JWT signing/verification |
| `bcrypt` 6          | Password hashing (with Alpine native build)    |
| Zod 4               | Shared request, socket, and env validation     |
| Socket.IO 4.8       | WebSocket/polling real-time collaboration      |
| Pino / `pino-http`  | Structured JSON logging with secret redaction  |
| `prom-client`       | Prometheus `/metrics` instrumentation          |
| Helmet 8            | Security headers                               |
| CORS                | Strict origin allowlisting with credentials    |
| `express-rate-limit` 8 | Configurable API, auth, and telemetry limiters |

## Shared Packages, Testing, and Infrastructure

| Technology            | Purpose                                           |
| --------------------- | ------------------------------------------------- |
| pnpm 10.15            | Monorepo workspace package manager                |
| `@trello/config`      | Shared env parsing, Mongo URI builder, SSRF URL validator |
| `@trello/types`       | Shared domain, API, pagination, role, and socket types |
| `@trello/validation`  | Shared Zod schemas across API and Web             |
| Vitest 3              | Unit, API, MongoDB, and RTL test runner           |
| Supertest 7           | Express HTTP integration testing                  |
| React Testing Library 16 | Frontend component and workflow testing (jsdom) |
| Playwright            | Live end-to-end browser verification (`apps/web/e2e/`) |
| ESLint 9 + Prettier 3 | Linting and code formatting                       |
| Docker + Compose      | Multi-stage containerization and dev/prod stacks  |
| Nginx 1.27            | Reverse proxy, static SPA serving, TLS, WebSockets |
| GitHub Actions        | CI, GHCR image publishing, and staging deployment |

---

# Repository Structure

```text
trello/
│
├── apps/
│   ├── api/
│   │   ├── src/                    # Express app, server, modules, authz, realtime, observability
│   │   ├── tests/                  # Unit, integration, authz, realtime, & live MongoDB 8 suites
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── tsconfig.typecheck.json
│   │
│   └── web/
│       ├── e2e/                    # Playwright live browser QA spec (qa-live-verification.spec.ts)
│       ├── public/                 # CSP-safe theme initialization script (theme-init.js)
│       ├── src/                    # React app, features, layouts, components, services, styles
│       ├── tests/                  # Vitest + React Testing Library suites
│       ├── index.html
│       ├── package.json
│       ├── playwright.config.ts
│       ├── vite.config.ts
│       └── vitest.config.ts
│
├── packages/
│   ├── config/                     # @trello/config (env validation, trust proxy, webhook SSRF)
│   ├── types/                      # @trello/types (shared TypeScript domain & socket contracts)
│   └── validation/                 # @trello/validation (shared Zod schemas)
│
├── docs/
│   └── architecture/
│       └── README.md               # Concise architecture & scaling reference
│
├── infrastructure/
│   ├── docker/
│   │   ├── api.Dockerfile          # Multi-stage non-root node:22-alpine API image
│   │   ├── web.Dockerfile          # Multi-stage non-root nginx static web image
│   │   └── web.nginx.conf          # Standalone web container SPA + /healthz Nginx config
│   └── nginx/
│       ├── certs/                  # Mounted TLS certs directory in prod (.gitkeep only)
│       ├── nginx.conf              # Development HTTP reverse proxy config
│       └── nginx.prod.conf         # Production HTTPS/TLS reverse proxy config
│
├── scripts/
│   ├── backup-mongo.sh             # Logical mongodump (.archive.gz + .sha256) backup script
│   ├── restore-mongo.sh            # Isolated mongorestore verification script
│   ├── deploy-staging.sh           # GHCR pull, --wait rollout, health check & auto-rollback
│   ├── smoke-container.mjs         # Live prod Compose E2E API + WSS smoke script
│   ├── bootstrap-startup-platform.sh
│   └── setup-startup-platform.sh
│
├── .github/
│   └── workflows/
│       ├── ci.yml                  # quality, mongo-integration, infra-validate, docker-smoke
│       ├── publish-images.yml      # GHCR push, Trivy CVE scan, Cosign signing
│       └── deploy-staging.yml      # Manual SSH staging deployment gated by GitHub environment
│
├── docker-compose.yml              # Local development Compose stack (HTTP :80 + local mongo :27017)
├── docker-compose.prod.yml         # Production-like isolated Compose stack (HTTPS :443, internal nets)
├── .env.example                    # Local development environment template
├── .env.staging.example            # Staging environment template
├── .env.production.example         # Production environment template
├── eslint.config.mjs
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.json
└── README.md
```

---

# Workspace Architecture

The monorepo is managed with `pnpm` (`pnpm-workspace.yaml`) across two applications and three shared packages:

```text
apps/
├── @trello/api   → Backend Express + Socket.IO + Mongoose application
└── @trello/web   → Frontend React + Vite + TanStack Query application

packages/
├── @trello/config      → Environment parsing, Mongo URI builder, SSRF webhook validator
├── @trello/types       → Shared domain DTOs, API envelopes, pagination, roles, Socket.IO contracts
└── @trello/validation  → Shared Zod request, socket payload, and telemetry schemas
```

Shared packages eliminate contract drift between frontend forms/clients and backend validation/services.

---

# Frontend Architecture

`apps/web/src/` implements the SaaS workspace UI across modular feature slices:

```text
apps/web/src/
│
├── app/
│   ├── App.tsx                     # ErrorBoundary + ThemeProvider + QueryProvider + AuthProvider + ToastProvider + SocketProvider + AppRouter
│   ├── pages/
│   │   ├── DashboardPage.tsx       # Workspace overview, stats, boards, and workspace activity
│   │   ├── SearchPage.tsx          # Search across accessible workspaces and boards (/search)
│   │   ├── SettingsPage.tsx        # Theme preference, session info, workspace settings (/settings)
│   │   └── NotFoundPage.tsx        # 404 fallback
│   ├── providers/
│   │   ├── AuthProvider.tsx
│   │   ├── QueryProvider.tsx
│   │   ├── queryClient.ts          # Shared TanStack QueryClient (staleTime: 60s)
│   │   ├── ThemeContext.ts
│   │   └── ThemeProvider.tsx       # Light/dark theme state synchronized with theme-init.js
│   └── router/
│       ├── AppRouter.tsx           # BrowserRouter + lazy-loaded route tree
│       ├── ProtectedRoute.tsx      # Session-aware auth guard
│       └── PublicRoute.tsx         # Redirects authenticated users to /dashboard
│
├── features/
│   ├── auth/                       # LoginPage, SignupPage, LoginForm, SignupForm, AuthProvider, useAuth
│   ├── organizations/              # WorkspacePage (/workspaces/:workspaceId), OrganizationSwitcher, provider, CRUD
│   ├── members/                    # MembersPage (/members), OrganizationMembersPanel, AddMemberForm
│   ├── boards/                     # BoardsDirectoryPage (/boards), BoardPage (/boards/:boardId), header, sidebar, settings, members
│   ├── lists/                      # BoardListsCanvas, ListColumn, CreateListForm, useBoardLists
│   ├── cards/                      # CardItem, CreateCardForm, CardDetailModal (?cardId=), CardAssigneeSelector, useBoardCards
│   ├── comments/                   # CardCommentsSection, useCardComments
│   ├── labels/                     # BoardLabelsManager, CardLabelPicker, useBoardLabels
│   ├── activity/                   # ActivityPage (/activity), ActivityFeed, formatting utils
│   ├── notifications/              # NotificationsPage (/notifications), NotificationBellMenu, useNotifications
│   └── realtime/                   # SocketProvider, BoardPresenceBar, RealtimeContext, useRealtime
│
├── components/                     # Shared primitives: Alert, Avatar, Badge, Breadcrumbs, Button, Checkbox,
│                                   # ConfirmationDialog, Dialog, Drawer, DropdownMenu, EmptyState, ErrorBoundary,
│                                   # ErrorState, FullPageLoader, IconButton, Input, Pagination, SearchInput,
│                                   # Select, Skeleton, Spinner, StatCard, Tabs, Textarea, ToastProvider
├── layouts/                        # AppLayout (collapsible AppSidebar + AppHeader + mobile Drawer), AuthLayout, BrandLogo
├── services/
│   ├── apiClient.ts                # Axios client (withCredentials: true), single-flight 401 refresh, error normalization
│   ├── api.ts                      # Compatibility re-export of apiClient
│   ├── tokenStore.ts               # In-memory access token store
│   └── socket.ts                   # Typed Socket.IO client factory
├── styles/                         # tokens.css, global.css, ui.css, shell.css, pages.css, board.css
├── utils/
│   ├── apiError.ts                 # ApiClientError & normalized HTTP/network error handling
│   ├── boardVisuals.ts             # Deterministic board accents/initials helpers
│   └── errorReporter.ts            # Global window/ErrorBoundary telemetry reporter -> /api/v1/telemetry/errors
└── main.tsx
```

### Frontend Client Routes

| Route                       | Guard     | View                                           |
| --------------------------- | --------- | ---------------------------------------------- |
| `/`                         | —         | Redirects to `/dashboard`                      |
| `/login`                    | Public    | Split-screen sign-in page                      |
| `/signup`                   | Public    | Split-screen registration page                 |
| `/dashboard`                | Protected | Workspace overview, quick stats, boards, feed  |
| `/workspaces/:workspaceId`  | Protected | Workspace detail, boards, members, settings    |
| `/boards`                   | Protected | Boards directory with search & archive filters |
| `/boards/:boardId`          | Protected | Kanban board (`?cardId=` opens card modal)     |
| `/members`                  | Protected | Organization members & role management         |
| `/notifications`            | Protected | Full notification inbox & filters              |
| `/activity`                 | Protected | Grouped organization activity timeline         |
| `/search`                   | Protected | Workspace & board search                       |
| `/settings`                 | Protected | Theme, session, and active workspace settings  |

---

# Backend Architecture

`apps/api/src/` organizes all domain modules, authorization, realtime, database utilities, and observability:

```text
apps/api/src/
│
├── app.ts                          # Express app factory (createApp / createAppWithRuntime)
├── server.ts                       # Process bootstrap, DB connect, HTTP + Socket.IO server, graceful SIGTERM/SIGINT
│
├── config/
│   ├── index.ts                    # @trello/config wrapper (initializeConfig, getConfig)
│   └── logger.ts                   # Pino JSON logger with REDACTED_LOG_PATHS
│
├── database/
│   ├── index.ts                    # Mongoose connectDatabase (pool & socket timeouts), readiness, disconnect
│   └── transaction.ts              # ACID session.withTransaction + standalone MongoDB compensating_fallback
│
├── middleware/
│   ├── cors.ts                     # Credentialed origin validator
│   ├── error-handler.ts            # Normalized error serialization & 5xx non-operational masking
│   ├── not-found.ts                # Sanitized JSON 404 handler
│   ├── rate-limit.ts               # Env-configurable express-rate-limit middleware
│   ├── request-id.ts               # X-Request-Id propagation & generation
│   ├── request-logger.ts           # pino-http sanitized request logging
│   └── validate.ts                 # Zod request params/query/body validation middleware
│
├── modules/
│   ├── users/                      # UserModel & MongooseUserRepository
│   ├── auth/                       # AuthService, BcryptPasswordService, JwtService, RefreshTokenModel/Repo, routes
│   ├── organizations/              # OrganizationModel, OrganizationMembershipModel, service, controller, routes
│   ├── members/                    # Organization member CRUD service, controller, routes
│   ├── boards/                     # BoardModel, BoardMembershipModel, service, controller, routes
│   ├── lists/                      # ListModel, MongooseListRepository (two-phase reorder), service, controller, routes
│   ├── cards/                      # CardModel, MongooseCardRepository (two-phase move/reorder), service, controller, routes
│   ├── comments/                   # CommentModel, MongooseCommentRepository, service, controller, routes
│   ├── labels/                     # LabelModel, MongooseLabelRepository, service, controller, routes
│   ├── activity/                   # ActivityModel, MongooseActivityRepository, service, controller, routes
│   └── notifications/              # NotificationModel, MongooseNotificationRepository, service, controller, routes
│
├── authorization/
│   ├── index.ts
│   ├── types.ts                    # AuthorizedContext & WeakSet context registry
│   ├── roles.ts                    # ORGANIZATION_ROLES, BOARD_ROLES, hierarchy helpers
│   ├── permissions.ts              # PERMISSIONS constants & role matrices
│   ├── permission.service.ts       # AuthorizationService / PermissionService & assertAuthorizedContext
│   ├── authorization.middleware.ts # Express authorization middlewares
│   └── policies/
│       ├── index.ts
│       ├── shared.ts
│       ├── organization.policy.ts
│       ├── member.policy.ts
│       ├── board.policy.ts
│       ├── list.policy.ts
│       ├── card.policy.ts
│       └── comment.policy.ts
│
├── realtime/
│   ├── index.ts
│   ├── socket.server.ts            # Socket.IO server, JWT auth, room authz, rate limiter, eviction
│   ├── realtime.gateway.ts         # Typed domain-to-room dispatch bridge
│   ├── presence.store.ts           # In-memory BoardPresenceRegistry
│   ├── rooms/                      # Room naming helpers
│   ├── events/                     # Realtime event builders
│   └── emitters/                   # Typed room emitters
│
├── observability/
│   ├── index.ts
│   ├── metrics.ts                  # AppMetrics (prom-client) & /metrics router
│   └── error-tracker.ts            # StructuredErrorTracker (fingerprinting, scrubbing, SSRF-safe webhook)
│
├── routes/
│   ├── index.ts                    # registerRoutes wiring modules, cascades, domain events, health, metrics, telemetry
│   ├── domain-events.ts            # Activity + Notification + RealtimeGateway domain event fan-out
│   ├── health.routes.ts            # /health & /health/ready
│   └── telemetry.routes.ts         # POST /api/v1/telemetry/errors (16 KB cap, Zod validated, throttled)
│
├── types/express.ts
└── utils/                          # cookie.ts, errors.ts (AppError), pagination.ts (buildPaginationMeta)
```

---

# Authorization Architecture

Centralized backend authorization lives under `apps/api/src/authorization/`. Authorization is **deny-by-default**, evaluates permissions server-side against current MongoDB membership records and resource hierarchies (never trusting client-supplied roles or stale JWT claims), and returns sanitized `401 Unauthorized` or `403 Forbidden` responses.

```text
User
 │
 ├── Organization Membership (role: owner | admin | member | viewer)
 │
 └── Board Membership (role: admin | member | viewer)
        └── Requires active Organization Membership in board.organizationId
```

---

## Roles & Hierarchy

### Organization Roles (`ORGANIZATION_ROLES`)

| Role     | Rank | Capabilities & Constraints |
| -------- | :--: | -------------------------- |
| `owner`  |  4   | Full organization control (`organization:read/update/delete`), board creation, and management of `admin`/`member`/`viewer` memberships. Cannot be demoted/removed or duplicated via member management (ownership transfer is not supported). |
| `admin`  |  3   | Read/update organization, create boards, and manage `member`/`viewer` memberships. Cannot delete the organization, modify/remove the `owner` or another `admin`, or promote anyone to `admin`/`owner`. |
| `member` |  2   | Read organization and organization members, and create boards (`board:create`). Cannot update/delete the organization or manage organization members. |
| `viewer` |  1   | Strictly read-only (`organization:read`, `member:read`). Cannot create boards or perform mutating operations on any board in the organization. |

### Board Roles (`BOARD_ROLES`)

| Role     | Rank | Capabilities & Constraints |
| -------- | :--: | -------------------------- |
| `admin`  |  3   | Full board control (`board:read/update/delete/manage_members`), full list/card/label operations, and comment creation/moderation (`comment:delete` on any board comment, `comment:update` only on own comments). |
| `member` |  2   | Read board, create/update/delete lists, create/update/delete/move/assign cards, manage board labels, create comments, and update/delete own comments. Cannot update/delete the board or manage board members. |
| `viewer` |  1   | Strictly read-only (`board:read`, `list:read`, `card:read`, `comment:read`). |

---

## Permissions & Role Matrix

Explicit permission constants are defined in `apps/api/src/authorization/permissions.ts` (`PERMISSIONS`):

### Organization-Scoped Permission Matrix

| Permission              | `owner` | `admin` | `member` | `viewer` | Policy Constraints |
| ----------------------- | :-----: | :-----: | :------: | :------: | ------------------ |
| `organization:read`     |   ✅    |   ✅    |    ✅    |    ✅    | Active org membership required |
| `organization:update`   |   ✅    |   ✅    |    ❌    |    ❌    | Active org membership required |
| `organization:delete`   |   ✅    |   ❌    |    ❌    |    ❌    | Requires `role === 'owner'` and `organization.ownerId === actor.id` |
| `member:read`           |   ✅    |   ✅    |    ✅    |    ✅    | Active org membership required |
| `member:add`            |   ✅    |   ✅    |    ❌    |    ❌    | Target role must be strictly below actor rank; cannot assign `owner` or target self |
| `member:update_role`    |   ✅    |   ✅    |    ❌    |    ❌    | Cannot target `owner`, self, or equal/higher role; cannot assign `owner` |
| `member:remove`         |   ✅    |   ✅    |    ❌    |    ❌    | Cannot target `owner`, self, or equal/higher role |
| `board:create`          |   ✅    |   ✅    |    ✅    |    ❌    | Active org membership required |

### Board-Scoped Permission Matrix

Every board-scoped permission requires **both** active `OrganizationMembership` in `board.organizationId` **and** `BoardMembership` on `board.id`. Organization `viewer` accounts remain strictly read-only across all organization boards regardless of board role.

| Permission             | `admin` | `member` | `viewer` | Policy Constraints |
| ---------------------- | :-----: | :------: | :------: | ------------------ |
| `board:read`           |   ✅    |    ✅    |    ✅    | Org + Board membership required |
| `board:update`         |   ✅    |    ❌    |    ❌    | Org (`!= viewer`) + Board `admin` |
| `board:delete`         |   ✅    |    ❌    |    ❌    | Org (`!= viewer`) + Board `admin` |
| `board:manage_members` |   ✅    |    ❌    |    ❌    | Target user must be an active member of `board.organizationId`; cannot self-modify |
| `list:read`            |   ✅    |    ✅    |    ✅    | List must belong to `board.id` and `board.organizationId` |
| `list:create`          |   ✅    |    ✅    |    ❌    | Org (`!= viewer`) + Board `admin` or `member` |
| `list:update`          |   ✅    |    ✅    |    ❌    | List must belong to `board.id` and `board.organizationId` |
| `list:delete`          |   ✅    |    ✅    |    ❌    | List must belong to `board.id` and `board.organizationId` |
| `card:read`            |   ✅    |    ✅    |    ✅    | Card must belong to `board.id` and `board.organizationId` |
| `card:create`          |   ✅    |    ✅    |    ❌    | Target list must belong to `board.id` and `board.organizationId` |
| `card:update`          |   ✅    |    ✅    |    ❌    | Validates `card:assign` if `assigneeIds` are updated |
| `card:delete`          |   ✅    |    ✅    |    ❌    | Card hierarchy integrity verified |
| `card:move`            |   ✅    |    ✅    |    ❌    | Target list must belong to the same `board.id` and `board.organizationId` |
| `card:assign`          |   ✅    |    ✅    |    ❌    | Assignees must belong to `board.organizationId` |
| `comment:read`         |   ✅    |    ✅    |    ✅    | Comment and card hierarchy integrity verified |
| `comment:create`       |   ✅    |    ✅    |    ❌    | Card hierarchy integrity verified |
| `comment:update`       | Author  |  Author  |    ❌    | Only `comment.authorId === actor.id` may edit comment content |
| `comment:delete`       |   ✅    |  Author  |    ❌    | Author may delete own comment; board `admin` may moderate any board comment |

---

## Organization & Board Access Rules

* **Cross-Organization Isolation:** A user cannot read or mutate organizations, memberships, boards, lists, cards, labels, comments, or activity outside their active `OrganizationMembership`s.
* **No Board Access by ID Alone:** Knowing a `boardId`, `listId`, `cardId`, `labelId`, or `commentId` never grants access.
* **Board Membership Prerequisite:** Adding a user to a board requires that the target user already holds an active `OrganizationMembership` in `board.organizationId`.
* **No Privilege Escalation or Self-Promotion:** Members cannot change their own role, admins cannot modify owners or other admins, and ownership cannot be granted or transferred through member management.
* **Hierarchy Integrity (IDOR Protection):** Nested operations validate matching `organizationId`, `boardId`, `listId`, and `cardId` across entities (including cross-board `card:move` targets, cross-board label attachment, and cross-organization `assigneeIds`).

---

## Policies, Middleware & Service Enforcement

* **Policies (`apps/api/src/authorization/policies/`):** Pure unit-testable policy evaluators (`organization.policy.ts`, `member.policy.ts`, `board.policy.ts`, `list.policy.ts`, `card.policy.ts`, `comment.policy.ts`) returning structured `AuthorizationDecision` objects.
* **Authorization Service (`permission.service.ts`):** `AuthorizationService` (aliased as `PermissionService`) loads resources and memberships in parallel, evaluates policies, throws sanitized `401`/`403` `AppError`s on denial, and mints an immutable `AuthorizedContext` tracked in an internal `WeakSet`.
* **Express Middleware (`authorization.middleware.ts`):** Composes cleanly after `authenticate`:
  * `requireAuthenticatedUser()`
  * `authorizeOrganization(authzService, permission)`
  * `authorizeOrganizationMember(authzService, permission)`
  * `authorizeBoard(authzService, permission)`
  * `authorizeBoardMember(authzService, action)`
  * `authorizeList(authzService, permission)`
  * `authorizeCard(authzService, permission)`
  * `authorizeComment(authzService, permission)`
* **Service-Level Guard:** Domain services accept the trusted `AuthorizedContext` and call `assertAuthorizedContext(context, { actor, permission, ...resourceIds })` to prevent forged contexts or cross-resource reuse.

---

# Authentication Flow

## Authentication Architecture

Authentication is split cleanly across two feature modules under `apps/api/src/modules/`:

* `users/`: `user.model.ts` (Mongoose schema, email/username normalization, unique indexes, `passwordHash` projection exclusion) and `user.repository.ts`.
* `auth/`: `password.service.ts` (`bcrypt` hashing & timing-safe dummy compare), `jwt.service.ts` (HS256 access/refresh token signing & verification with `iss`, `aud`, and `type` checks), `refresh-token.model.ts` & `refresh-token.repository.ts` (SHA-256 hashed refresh-token persistence, TTL expiry, atomic rotation, and family revocation), `auth.service.ts`, `auth.middleware.ts`, `auth.controller.ts`, and `auth.routes.ts`.

## Authentication Request Lifecycle

```text
Client
  │
  ▼
POST /api/v1/auth/login (or /register)
  │
  ▼
Auth Rate Limiter (429 if exceeded)
  │
  ▼
Zod Request Validation (@trello/validation)
  │
  ▼
Auth Controller → Auth Service
  │
  ├── Normalize email / username
  ├── Verify / hash password (bcrypt)
  ├── Mint Access JWT + Refresh JWT (HS256)
  └── Persist SHA-256 hash of Refresh JWT
  │
  ▼
Response: JSON { user, accessToken, expiresIn } + HttpOnly Set-Cookie (refreshToken)
```

## Token Lifecycle & Cookie Configuration

* **Access Token:** Short-lived JWT (`JWT_ACCESS_EXPIRES_IN`, default `15m`) returned in JSON (`data.accessToken`) and sent by clients in `Authorization: Bearer <token>`.
* **Refresh Token:** Longer-lived JWT (`JWT_REFRESH_EXPIRES_IN`, default `7d`) containing `sub`, `type: 'refresh'`, `jti`, and `familyId`. Delivered exclusively via an `HttpOnly` cookie named `refreshToken` scoped to `Path=/api/v1/auth` with `SameSite=Lax` and `Secure=true` when `NODE_ENV=production`.
* **Persistence & Rotation:** Only the SHA-256 digest (`tokenHash`) is stored in MongoDB (`RefreshToken`). Each `POST /api/v1/auth/refresh` atomically revokes the presented token (`revokedReason: 'rotated'`) and issues a new token pair in the same `familyId`.
* **Reuse Detection & Logout:** Presenting an already-revoked refresh token triggers revocation of the entire token `familyId` (`revokedReason: 'reuse_detected'`) and returns `401 Unauthorized`. `POST /api/v1/auth/logout` revokes the active refresh token and its token family (`revokedReason: 'logout'`) under `authRateLimiter` and clears the `refreshToken` cookie.

## Frontend Session Restoration & Token Handling

* **In-Memory Access Token (`tokenStore`):** Stored strictly in JavaScript memory (never `localStorage` or `sessionStorage`).
* **Credentialed Refresh Cookie (`apiClient`):** Axios sets `withCredentials: true` and `baseURL: import.meta.env.VITE_API_URL ?? '/api/v1'`.
* **Single-Flight Refresh & 401 Retry:** Concurrent `401 Unauthorized` responses share a single in-flight `POST /api/v1/auth/refresh` promise so token rotation never triggers false reuse detection. Auth endpoints (`/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`) bypass retry loops.
* **Session Restoration (`AuthProvider`):** On app load, calls `POST /api/v1/auth/refresh` followed by `GET /api/v1/auth/me` while route guards show a loader before redirecting.

---

# Request Flow

```text
HTTP Request
     │
     ▼
Request ID + Metrics + Pino Logger + Helmet + CORS + Rate Limit
     │
     ▼
Authentication (JWT Bearer verification + active user resolution)
     ├── 401 Unauthorized
     ▼
Validation (Zod params/query/body via @trello/validation)
     ├── 400 Bad Request
     ▼
Authorization (RBAC + Resource Policy + IDOR checks)
     ├── 403 Forbidden
     ▼
Controller → Service (assertAuthorizedContext + business logic + domain events)
     │
     ▼
Repository / Mongoose Model → MongoDB 8
     │
     ▼
Sanitized JSON Response (or normalized ApiErrorResponse)
```

---

# Real-Time Architecture

Socket.IO (`apps/api/src/realtime/`) is attached to the Node HTTP server in `server.ts` (`createRealtimeServer`) and wired to frontend `SocketProvider` (`apps/web/src/features/realtime/`).

```text
Frontend (SocketProvider)
    │
    │ Socket.IO (/socket.io/)
    ▼
Socket Server (createRealtimeServer)
    ├── Handshake JWT Verification (AuthService.verifyAccessToken)
    ├── Per-Socket Sliding-Window Rate Limiter (60 events / 10s, 64KB buffer cap)
    ├── Zod Payload Validation (@trello/validation)
    ├── Phase 5 Room Authorization (board:join, organization:join)
    ├── BoardPresenceRegistry (online/away presence per board)
    └── RealtimeGateway (typed domain-event broadcasts & member/delete room eviction)
```

## Rooms & Security

* **Rooms:** `board:${boardId}`, `organization:${organizationId}`, and `user:${userId}`.
* **Room Authorization:** `board:join` checks `PERMISSIONS.BOARD_READ`, `organization:join` checks `PERMISSIONS.ORGANIZATION_READ`, and user notifications target only `user:${recipientId}`.
* **Revocation & Eviction:** Removing an organization/board member or deleting a board/organization emits eviction events (`organization:member_removed`, `board:member_removed`, `board:deleted`, `organization:deleted`), clears presence, and forces matching sockets out of affected rooms.
* **Cross-Board Broadcast Isolation:** `organization:*` broadcasts avoid leaking private board titles/cards to organization members who are not members of that specific board.
* **Frontend Sync & Reconnect:** `SocketProvider` joins active workspace/board rooms, refreshes expired access tokens via `refreshSessionToken()` on auth `connect_error`, patches TanStack Query caches directly (`setQueryData`) while skipping redundant self-echo invalidations, and shows live toast alerts for incoming notifications.

## Socket Events (`@trello/types`)

* **Client → Server:** `board:join`, `board:leave`, `organization:join`, `organization:leave`, `presence:update`
* **Server → Client:**
  * Boards & Members: `board:updated`, `board:deleted`, `board:member_added`, `board:member_updated`, `board:member_removed`
  * Organizations: `organization:member_removed`, `organization:deleted`
  * Lists: `list:created`, `list:updated`, `list:reordered`, `list:deleted`
  * Cards: `card:created`, `card:updated`, `card:moved`, `card:deleted`, `card:label_added`, `card:label_removed`
  * Comments & Labels: `comment:created`, `comment:updated`, `comment:deleted`, `label:created`, `label:updated`, `label:deleted`
  * Presence, Activity, Notifications, Errors: `presence:state`, `presence:joined`, `presence:left`, `activity:created`, `notification:created`, `socket:error`

---

# Data Model

All **12 Mongoose models** are implemented under `apps/api/src/modules/`:

1. `User` (`user.model.ts`)
2. `RefreshToken` (`refresh-token.model.ts`, with MongoDB TTL expiration)
3. `Organization` (`organization.model.ts`, unique `slug`)
4. `OrganizationMembership` (`organization-membership.model.ts`, unique `{ organizationId, userId }`)
5. `Board` (`board.model.ts`)
6. `BoardMembership` (`board-membership.model.ts`, unique `{ boardId, userId }`)
7. `List` (`list.model.ts`, unique `{ boardId, position }`)
8. `Card` (`card.model.ts`, unique `{ listId, position }`)
9. `Comment` (`comment.model.ts`)
10. `Label` (`label.model.ts`, unique `{ boardId, normalizedName }`)
11. `Activity` (`activity.model.ts`)
12. `Notification` (`notification.model.ts`)

```text
User
 ├── RefreshToken (TTL)
 ├── OrganizationMembership ──► Organization
 └── BoardMembership ───────► Board
                                ├── List ──► Card ──► Comment
                                ├── Label
                                └── Activity / Notification
```

### Consistency, Transactions & Position Isolation

* **Replica Set vs Standalone Fallback (`apps/api/src/database/transaction.ts`):** Multi-document operations (`createWithOwner`, `deleteByIdCascade`, `moveCard`, etc.) execute inside MongoDB ACID `session.withTransaction` on replica-set/sharded deployments. On standalone `mongod` topologies (e.g., local single-node `mongo:8`), operations automatically fall back to ordered compensating writes (`compensating_fallback`) and fail loudly (`500`) if a cleanup step fails.
* **Two-Phase Ordering (`TEMP_POSITION_OFFSET = 1_000_000`):** `MongooseListRepository` and `MongooseCardRepository` isolate concurrent reorders and cross-list card moves using temporary `1_000_000 + offset` positions with bounded retries and rollback guards.

---

# API Structure

All domain endpoints are served under `/api/v1`. Every protected endpoint requires `Authorization: Bearer <accessToken>` unless noted.

## Health, Metrics & Telemetry

```text
GET    /health                          Liveness probe (service, status, uptime, timestamp)
GET    /health/ready                    Readiness probe (checks MongoDB connectivity; 503 if down)
GET    /api/v1/health                   Versioned liveness probe
GET    /api/v1/health/ready             Versioned readiness probe
GET    /metrics                         Internal Prometheus metrics (blocked externally by Nginx)
GET    /api/v1/metrics                  Optional Bearer-protected Prometheus metrics (requires METRICS_TOKEN)
POST   /api/v1/telemetry/errors         Sanitized frontend runtime crash ingestion (16 KB cap, rate-limited)
```

## Authentication

```text
POST   /api/v1/auth/register            Register user (returns { user, accessToken, expiresIn } + HttpOnly refresh cookie)
POST   /api/v1/auth/login               Authenticate user (returns { user, accessToken, expiresIn } + HttpOnly refresh cookie)
POST   /api/v1/auth/refresh             Rotate refresh cookie and issue new { accessToken, expiresIn }
POST   /api/v1/auth/logout              Revoke refresh session family and clear refresh cookie
GET    /api/v1/auth/me                  Return authenticated { user }
```

## Organizations

```text
GET    /api/v1/organizations                    List organizations where user is a member (paginated + search)
POST   /api/v1/organizations                    Create organization and owner membership
GET    /api/v1/organizations/:organizationId    Get organization (requires organization:read)
PATCH  /api/v1/organizations/:organizationId    Update organization (requires organization:update)
DELETE /api/v1/organizations/:organizationId    Delete organization and cascade child resources (requires organization:delete)
```

## Members

```text
GET    /api/v1/organizations/:organizationId/members            List organization members (paginated; requires member:read)
POST   /api/v1/organizations/:organizationId/members            Add registered user to organization (requires member:add)
GET    /api/v1/organizations/:organizationId/members/:memberId  Get organization member details (requires member:read)
PATCH  /api/v1/organizations/:organizationId/members/:memberId  Update member role with hierarchy guards (requires member:update_role)
DELETE /api/v1/organizations/:organizationId/members/:memberId  Remove member and revoke access/sockets (requires member:remove)
```

## Boards & Board Members

```text
GET    /api/v1/boards                           List accessible boards (paginated; filter by organizationId, includeArchived, search)
POST   /api/v1/boards                           Create board and creator admin membership (requires board:create)
GET    /api/v1/boards/:boardId                  Get board details (requires board:read)
PATCH  /api/v1/boards/:boardId                  Update board name, description, or archive state (requires board:update)
DELETE /api/v1/boards/:boardId                  Delete board and cascade child resources (requires board:delete)
GET    /api/v1/boards/:boardId/members          List board members (paginated; requires board:read)
POST   /api/v1/boards/:boardId/members          Add active org member to board (requires board:manage_members)
GET    /api/v1/boards/:boardId/members/:memberId Get board member details (requires board:read)
PATCH  /api/v1/boards/:boardId/members/:memberId Update board member role (requires board:manage_members)
DELETE /api/v1/boards/:boardId/members/:memberId Remove board member and evict sockets (requires board:manage_members)
```

## Lists

```text
GET    /api/v1/boards/:boardId/lists            List board lists ordered by position (?includeArchived; requires list:read)
POST   /api/v1/boards/:boardId/lists            Create list on board (requires list:create)
PATCH  /api/v1/boards/:boardId/lists/reorder    Reorder active lists on board atomically (requires list:update)
GET    /api/v1/lists/:listId                    Get list details (requires list:read)
PATCH  /api/v1/lists/:listId                    Update list name, archive status, or position (requires list:update)
DELETE /api/v1/lists/:listId                    Delete list, compact positions, cascade cards (requires list:delete)
```

## Cards

```text
GET    /api/v1/boards/:boardId/cards            List board cards (paginated; filter by listId, includeArchived, search, assigneeId, labelId)
GET    /api/v1/lists/:listId/cards              List cards in a list ordered by position (?includeArchived; requires list:read)
POST   /api/v1/lists/:listId/cards              Create card on list (requires card:create)
GET    /api/v1/cards/:cardId                    Get card details (requires card:read)
PATCH  /api/v1/cards/:cardId                    Update card fields, assignees (card:assign), or archive status (requires card:update)
PATCH  /api/v1/cards/:cardId/move               Move card within a list or across same-board lists (requires card:move)
DELETE /api/v1/cards/:cardId                    Delete card, compact positions, cascade comments/activity (requires card:delete)
```

## Comments

```text
GET    /api/v1/cards/:cardId/comments           List card comments chronologically with author metadata (requires comment:read)
POST   /api/v1/cards/:cardId/comments           Create comment on a card (requires comment:create)
PATCH  /api/v1/comments/:commentId              Edit comment content & set editedAt (author only; requires comment:update)
DELETE /api/v1/comments/:commentId              Delete comment (author or board admin; requires comment:delete)
```

## Labels

```text
GET    /api/v1/boards/:boardId/labels           List labels configured on a board (requires board:read)
POST   /api/v1/boards/:boardId/labels           Create unique board label with hex color (requires card:create)
PATCH  /api/v1/labels/:labelId                  Update board label name or color (member/admin)
DELETE /api/v1/labels/:labelId                  Delete board label and detach from all cards
POST   /api/v1/cards/:cardId/labels/:labelId    Attach board label to card (cross-board IDOR blocked; requires card:update)
DELETE /api/v1/cards/:cardId/labels/:labelId    Detach board label from card (requires card:update)
```

## Activity

```text
GET    /api/v1/organizations/:organizationId/activity   List organization activity feed (board-scoped visibility; requires organization:read)
GET    /api/v1/boards/:boardId/activity                 List board activity feed (requires board:read)
GET    /api/v1/cards/:cardId/activity                   List card activity feed (requires card:read)
```

## Notifications

```text
GET    /api/v1/notifications                            List current user's notifications (?unreadOnly=true|false)
GET    /api/v1/notifications/unread-count               Get unread notification count
PATCH  /api/v1/notifications/read-all                   Mark all unread notifications read for current user
PATCH  /api/v1/notifications/:notificationId/read       Mark owned notification read (recipient ownership enforced)
DELETE /api/v1/notifications/:notificationId            Delete owned notification (recipient ownership enforced)
```

---

# Environment Configuration

Create a local environment file from the template:

```bash
cp .env.example .env
```

Templates provided in the repository:

* `.env.example` — local development (`NODE_ENV=development`) and dev Compose
* `.env.staging.example` — staging Compose template (`NODE_ENV=production`, `MONGO_DB=trello_staging`)
* `.env.production.example` — production Compose template (`NODE_ENV=production`)

Never commit `.env`, `.env.staging`, or `.env.production`.

### Backend Rules Enforced by `@trello/config` (`packages/config/src/env.ts`)

* **MongoDB Resolution:** Provide either `MONGODB_URI` or `MONGO_HOST` + `MONGO_ROOT_USERNAME` + `MONGO_ROOT_PASSWORD` (percent-encoded automatically via `buildMongoUri`). In `production`, placeholder credentials and `MONGO_ROOT_PASSWORD` shorter than 12 characters are rejected.
* **JWT Secrets:** `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must be distinct (`>= 16` chars in development/test; `>= 32` non-placeholder chars in production). `JWT_ISSUER` and `JWT_AUDIENCE` are optional.
* **Bcrypt Cost:** `BCRYPT_SALT_ROUNDS` accepts `4–15` (default `12`; minimum `10` in production).
* **CORS:** `CORS_ORIGIN` accepts comma-separated `http://` or `https://` origins without paths. Wildcards (`*`) and `localhost`/loopback origins are rejected in `production`.
* **Reverse Proxy & HSTS:** `TRUST_PROXY` defaults to `false` in dev/test and `1` in production (accepts `false`, hop count `1–10`, or explicit IP/CIDR/presets `loopback`/`linklocal`/`uniquelocal`; wildcard `true` is rejected). `ENABLE_HSTS` defaults to `false` (keep `false` when Nginx terminates TLS on `:443`).
* **Database Pool & Rate Limits:**
  * `MONGO_MAX_POOL_SIZE` (default `10`, range `1–100`)
  * `HTTP_RATE_LIMIT_WINDOW_MS` / `HTTP_RATE_LIMIT_MAX` (takes precedence over `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX`; defaults `60000` / `100`)
  * `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX` (defaults `900000` / `20`)
* **Observability:**
  * `METRICS_ENABLED` (default `true`) mounts `/metrics`; setting `METRICS_TOKEN` (`>= 16` chars) also enables Bearer-protected `GET /api/v1/metrics`.
  * `ERROR_TRACKING_WEBHOOK_URL` (optional; `https://` required in `production`) forwards sanitized error payloads with SSRF protection (rejects credentials, localhost/`.local`/`.internal`/metadata hosts, loopback/private/link-local/reserved IPv4 & IPv6 ranges, DNS-rebinding via IP pinning, and HTTP redirects).

Local development (`pnpm --filter @trello/api dev`) loads `../../.env` via Node's `--env-file-if-exists=../../.env`.

### Frontend Environment Variables (`apps/web`)

| Variable          | Default                    | Purpose |
| ----------------- | -------------------------- | ------- |
| `VITE_API_URL`    | `/api/v1`                  | **Build-time** Axios base URL (baked into `dist/` during `vite build`). |
| `VITE_SOCKET_URL` | `window.location.origin`   | **Build-time** Socket.IO server URL (omit for same-origin proxy routing). |

---

# Prerequisites

* **Node.js** 22+
* **pnpm** 10.15.0 (`packageManager` in root `package.json`)
* **Git**
* **MongoDB 8** (local install or Docker container for live API/DB runs)
* **Docker & Docker Compose** (optional, for containerized dev/prod stacks)
* **Google Chrome** at `/usr/bin/google-chrome` (optional, for local Playwright E2E runs via `apps/web/playwright.config.ts`)

Verify installed tools:

```bash
node --version
pnpm --version
git --version
docker --version
docker compose version
```

---

# Installation

```bash
git clone <repository-url>
cd trello
pnpm install
cp .env.example .env
```

Update `.env` with valid local MongoDB credentials/URI and distinct JWT secrets before starting the API.

---

# Development

Start MongoDB (e.g., local `mongod` or via Docker), then run both API and Web in parallel:

```bash
pnpm dev
```

Or run individual workspace apps:

```bash
pnpm --filter @trello/api dev
pnpm --filter @trello/web dev
```

Default local dev endpoints:

* Frontend (Vite): `http://localhost:5173` (proxies `/api` and `/socket.io` to `http://localhost:4000`)
* Backend API: `http://localhost:4000`

---

# Build

Build all workspace packages and applications:

```bash
pnpm build
```

Build individual workspaces:

```bash
pnpm --filter @trello/config build
pnpm --filter @trello/types build
pnpm --filter @trello/validation build
pnpm --filter @trello/api build
pnpm --filter @trello/web build
```

---

# Type Checking

```bash
pnpm typecheck
```

Runs strict TypeScript checking across `@trello/config`, `@trello/types`, `@trello/validation`, `@trello/api`, and `@trello/web`.

---

# Testing

Testing spans five layers across the workspace:

```text
Tests
├── Unit & Validation       (@trello/config, @trello/validation, API services/utils)
├── Authorization           (roles, permission matrices, policies, service guards, HTTP 401/403)
├── API & Realtime          (Supertest HTTP + Socket.IO integration with in-memory repositories)
├── Live MongoDB 8          (RUN_LIVE_MONGO_TESTS=1: indexes, TTL, concurrency barriers, rs0/fallback)
└── Frontend (RTL + E2E)    (Vitest + React Testing Library in jsdom; Playwright E2E in apps/web/e2e)
```

### Run Workspace Unit & Integration Tests (In-Memory / Mocked)

```bash
pnpm test
```

Run package-specific suites:

```bash
pnpm --filter @trello/config test
pnpm --filter @trello/validation test
pnpm --filter @trello/api test
pnpm --filter @trello/web test
```

### Run Live MongoDB 8 Integration Tests

Requires a running `mongo:8` instance (configurable via `MONGODB_URI` / `MONGO_TEST_URI`, defaulting to `mongodb://127.0.0.1:27017`):

```bash
RUN_LIVE_MONGO_TESTS=1 pnpm --filter @trello/api test
```

### Run Authorization Tests Specifically

```bash
pnpm --filter @trello/api exec vitest run \
  tests/authorization.roles-permissions.test.ts \
  tests/authorization.policies.test.ts \
  tests/authorization.service-middleware.test.ts
```

### Run Live Playwright Browser E2E Verification (`apps/web/e2e/qa-live-verification.spec.ts`)

With the backend API, MongoDB 8, and frontend (`http://127.0.0.1:5173` or `E2E_BASE_URL`) running:

```bash
pnpm --filter @trello/web test:e2e
```

---

# Code Quality

```bash
pnpm lint
pnpm format:check
pnpm format
```

The repository enforces TypeScript strictness, ESLint 9 (`typescript-eslint`), and Prettier 3 formatting.

---

# Docker

The containerized stack comprises four services:

```text
                    Internet / Host
                           │
                           ▼
                    Nginx (:80 / :443)
                     ┌─────┴─────┐
                     │           │
                     ▼           ▼
              Web (:8080)    API (:4000, 1 replica)
             (static SPA)        │
                                 ▼
                           MongoDB (:27017)
```

## Docker Services

* `nginx` (`nginx:1.27-alpine`): Reverse proxy routing `/` to `web:8080` and `/api/v1/` + `/socket.io/` to `api:4000`.
* `web` (`infrastructure/docker/web.Dockerfile`): Multi-stage Vite build (`VITE_API_URL` / `VITE_SOCKET_URL` build args) served by non-root `nginx` on `alpine:3.25` port `8080` with `/healthz`.
* `api` (`infrastructure/docker/api.Dockerfile`): Multi-stage `node:22-alpine` build pruned with `pnpm --filter @trello/api deploy --prod --legacy --offline`, running `node dist/server.js` as non-root user `node` with `HEALTHCHECK` on `/health/ready` and graceful `SIGTERM` handling.
* `mongo` (`mongo:8`): Authenticated MongoDB 8 with persistent volume (`mongo_data` in dev, `mongo_prod_data` in prod).

## Development Compose (`docker-compose.yml`)

Uses `.env`, binds MongoDB to `127.0.0.1:27017`, and serves the stack via HTTP Nginx on `http://localhost`:

```bash
docker compose up -d --build
docker compose logs -f
docker compose down
```

## Production-Like Compose (`docker-compose.prod.yml`)

Enforces internal network isolation (`backend_internal` and `proxy_internal` with `internal: true`; only `nginx` binds host `:80`/`:443`), `no-new-privileges`, memory/PID limits, and pins `api` to `replicas: 1`:

```bash
cp .env.production.example .env.production
# Configure strong secrets, non-localhost HTTPS CORS_ORIGIN, and TLS certs under NGINX_CERTS_DIR
docker compose -f docker-compose.prod.yml --env-file .env.production config
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

### Standalone MongoDB vs Replica Set in Production

The bundled `mongo:8` Compose service runs as a standalone node (using `compensating_fallback` instead of multi-document ACID transactions). For production ACID multi-document transactions, leave `MONGO_HOST` empty and supply a managed MongoDB Atlas or replica-set URI via `MONGODB_URI`.

---

# Nginx

Nginx routes public traffic without exposing `api` or `mongo`:

```text
Internet
   │
   ▼
Nginx (:80 / :443)
   ├── /api/v1/     ──► api:4000
   ├── /api/*       ──► 404 JSON (never falls through to SPA)
   ├── /socket.io/  ──► api:4000 (HTTP/1.1 WebSocket + polling, proxy_buffering off, 3600s timeouts)
   └── /            ──► web:8080 (SPA static assets + history fallback)
```

## HTTPS/TLS Modes

Plain HTTP (`infrastructure/nginx/nginx.conf`) is for local development only; production issues `Secure` refresh cookies and requires HTTPS:

1. **TLS Termination in Nginx (Default in `docker-compose.prod.yml`):** Uses `infrastructure/nginx/nginx.prod.conf`. Port `80` serves `/.well-known/acme-challenge/` and redirects (`301`) to HTTPS; port `443` terminates TLS 1.2/1.3 using `/etc/nginx/certs/fullchain.pem` and `/etc/nginx/certs/privkey.pem` and emits `Strict-Transport-Security`. Keep `TRUST_PROXY=1` and `ENABLE_HSTS=false`.
2. **TLS Termination at an External Load Balancer / CDN:** Set `NGINX_CONF_FILE=./infrastructure/nginx/nginx.conf`, `TRUST_PROXY=2` (or trusted proxy IPs/CIDRs), and emit HSTS at the LB (or set `ENABLE_HSTS=true`).

## Security Headers & Limits

* `server_tokens off`, `client_max_body_size 2m`, HTTP method allowlisting (`GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS`), and gzip compression.
* Production headers: `Strict-Transport-Security` (HTTPS only), `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.

---

# Observability

* **Structured Logging (`apps/api/src/config/logger.ts`):** Pino JSON logs with `REDACTED_LOG_PATHS` scrubbing authorization headers, cookies, passwords, tokens, and secrets.
* **Request Correlation (`apps/api/src/middleware/request-id.ts`):** Propagates or generates `X-Request-Id` (aligned with Nginx `$effective_request_id`) across HTTP logs, error responses, and Socket.IO handshakes.
* **Prometheus Metrics (`apps/api/src/observability/metrics.ts`):** `prom-client` registry exposing `http_requests_total`, `http_request_duration_seconds` (normalized route templates + allowlisted methods), `trello_socket_connections_active`, `trello_socket_events_total`, `trello_db_ready`, `trello_app_errors_total`, and `trello_rate_limit_hits_total` on internal `GET /metrics` (and optional Bearer-protected `GET /api/v1/metrics`).
* **Error Telemetry (`apps/api/src/observability/error-tracker.ts`, `apps/api/src/routes/telemetry.routes.ts`):** `StructuredErrorTracker` fingerprints exceptions, accepts sanitized frontend errors on `POST /api/v1/telemetry/errors` (16 KB limit, rate-limited), and optionally forwards to `ERROR_TRACKING_WEBHOOK_URL` with SSRF/DNS-rebinding protection.

---

# CICD

GitHub Actions workflows (all third-party actions pinned to immutable 40-character commit SHAs):

```text
.github/workflows/
├── ci.yml              # quality, mongo-integration, infra-validate, docker-smoke
├── publish-images.yml  # GHCR publishing on main & v*.*.* tags + Trivy + Cosign signing
└── deploy-staging.yml  # Environment-gated staging SSH deployment + automatic rollback
```

### 1. Continuous Integration (`.github/workflows/ci.yml`)

* **`quality`**: `pnpm format:check`, `pnpm lint`, `pnpm build`, `pnpm typecheck`, and `pnpm test`.
* **`mongo-integration`**: Boots `mongo:8` and runs `RUN_LIVE_MONGO_TESTS=1 pnpm --filter @trello/api test`.
* **`infra-validate`**: Validates `docker-compose.yml`, `docker-compose.prod.yml`, and `nginx -t` across `web.nginx.conf`, `nginx.conf`, and `nginx.prod.conf`.
* **`docker-smoke`** (`needs: [quality, infra-validate]`): Builds `api.Dockerfile` & `web.Dockerfile`, verifies non-root `node` UID and native `bcrypt`, verifies standalone `web` `/healthz`, boots `docker-compose.prod.yml` with TLS, and runs `scripts/smoke-container.mjs`.

### 2. Image Publishing (`.github/workflows/publish-images.yml`)

* Publishes `ghcr.io/<owner>/trello-api` and `ghcr.io/<owner>/trello-web` on `main`, `v*.*.*` tags, or `workflow_dispatch`.
* Scans pushed digests with Trivy (`CRITICAL,HIGH`, failing on fixable CVEs) and signs digests with Cosign.

### 3. Staging Deployment & Rollback (`.github/workflows/deploy-staging.yml` & `scripts/deploy-staging.sh`)

* Requires GitHub `staging` environment secrets (`STAGING_HOST`, `STAGING_USER`, `STAGING_SSH_KEY`, `STAGING_SSH_KNOWN_HOSTS`, `STAGING_DEPLOY_PATH`, optional `STAGING_SSH_PORT` / `GHCR_READ_TOKEN`) and `STAGING_PUBLIC_URL`.
* Deploys explicit immutable `image_ref` (`sha-<short>`, semver, or `sha256:<64hex>`), verifies `https://<staging>/api/v1/health/ready`, and rolls back automatically on failure.

### 4. MongoDB Backup & Recovery (`scripts/backup-mongo.sh`, `scripts/restore-mongo.sh`)

```bash
# Logical backup (.archive.gz + .sha256 checksum, 0600 permissions)
MONGO_ENV_FILE=.env.staging ./scripts/backup-mongo.sh ./backups
# Replica-set backup with --oplog
MONGO_ENV_FILE=.env.staging MONGO_USE_OPLOG=true ./scripts/backup-mongo.sh ./backups

# Isolated restore verification (refuses to overwrite active MONGO_DB unless ALLOW_ACTIVE_DB_OVERWRITE=true)
MONGO_ENV_FILE=.env.staging ./scripts/restore-mongo.sh ./backups/backup-trello_staging-TIMESTAMP.archive.gz trello_staging_restore_verify
```

---

# Git Workflow

```text
main
├── feat/<feature-name>
├── fix/<bug-name>
└── production/startup-platform
```

```bash
git checkout -b feat/my-feature
git add .
git commit -m "feat: describe change"
git push -u origin feat/my-feature
```

---

# Commit Convention

```text
feat: add board creation
fix: prevent unauthorized board access
refactor: simplify card service
test: add board authorization tests
docs: update architecture documentation
chore: update dependencies
build: update docker configuration
ci: add test workflow
```

---

# Implementation Tracker

## Status Legend

| Status | Meaning     |
| ------ | ----------- |
| ⬜      | Not Started |
| 🟡     | In Progress |
| 🟢     | Completed   |
| 🔵     | Verified    |
| 🔴     | Blocked     |
| ⏸️     | Deferred    |

---

# Overall Progress

| Area                    | Status |
| ----------------------- | ------ |
| Repository Foundation   | 🔵 Verified (monorepo workspaces, TypeScript, ESLint, Prettier) |
| Shared Packages         | 🔵 Verified (`@trello/config`, `@trello/types`, `@trello/validation` complete) |
| API Foundation          | 🔵 Verified (Express 5, Pino, Helmet, CORS, rate limits, health, graceful shutdown) |
| Web Foundation          | 🔵 Verified (React 19, Vite 7, React Router v7, TanStack Query v5, Axios, Socket.IO) |
| Authentication          | 🔵 Verified (backend + live MongoDB 8 TTL/rotation/reuse detection + frontend session restore) |
| Authorization           | 🔵 Verified (RBAC, resource policies, `AuthorizationService`, IDOR protection) |
| Organizations           | 🔵 Verified (CRUD, slug uniqueness, cascades, workspace UI) |
| Members                 | 🔵 Verified (org member CRUD, role hierarchy, access revocation, socket eviction) |
| Boards                  | 🔵 Verified (board & board-member CRUD, archive/search filters, workspace UI) |
| Lists                   | 🔵 Verified (CRUD, two-phase reorder, compensating rollback, board canvas UI) |
| Cards                   | 🔵 Verified (CRUD, cross-list moves, assignees, filters, `CardDetailModal`) |
| Comments                | 🔵 Verified (CRUD, author/admin moderation, `commentCount`, move/delete cascades) |
| Labels                  | 🔵 Verified (per-board unique labels, `$pull` detach cascades, card label picker & filtering) |
| Activity                | 🔵 Verified (domain event emission, org/board/card feeds, cross-board visibility scoping) |
| Notifications           | 🔵 Verified (deduplicated/self-suppressed notifications, ownership checks, bell menu & inbox) |
| Real-Time Collaboration | 🔵 Verified (Socket.IO auth, room authz, presence, cache patching, eviction) |
| Frontend UI/UX Refresh  | 🔵 Verified (SaaS redesign, light/dark themes, `@dnd-kit`, responsive layout, Playwright E2E) |
| Automated Testing       | 🔵 Verified (unit, Supertest, live `mongo:8`, Socket.IO, RTL, & Playwright E2E spec) |
| Docker                  | 🔵 Verified (multi-stage non-root builds, Alpine `bcrypt`, dev/prod Compose stacks) |
| Nginx                   | 🔵 Verified (HTTP dev & HTTPS TLS 1.2/1.3 prod, CSP, HSTS, WSS proxy, `nginx -t`) |
| CI/CD                   | 🟢 Implemented (`ci.yml`, `publish-images.yml`, `deploy-staging.yml`, backup/restore scripts) |
| Production Readiness    | 🔵 Verified (hardening, rate limits, SSRF checks, DB pool/indexes, graceful shutdown) |
| Observability           | 🔵 Verified (Pino + `X-Request-Id` + `prom-client` `/metrics` + `StructuredErrorTracker`) |
| Production Deployment   | 🟡 External infrastructure pending (remote staging/prod host, DNS, CA TLS, GH `staging` secrets) |

---

## Phase Summary Checklists

* **Phase 0 — Project Foundation:** `[x]` Monorepo workspace, `pnpm`, TypeScript, ESLint, Prettier, `.gitignore`, scripts.
* **Phase 1 — Shared Packages:** `[x]` `@trello/config`, `@trello/types` (all domain + realtime types), `@trello/validation` (all domain + socket + telemetry Zod schemas).
* **Phase 2 — Backend Foundation:** `[x]` Express 5 app, server bootstrap, DB connection, health/readiness, error/not-found middleware, rate limiting, CORS, Helmet, Pino logging, graceful shutdown.
* **Phase 3 — Backend Authentication:** `[x]` `UserModel`, `RefreshTokenModel` (SHA-256 + TTL), `bcrypt`, HS256 JWTs, atomic refresh rotation, reuse family revocation, logout, `authRateLimiter`.
* **Phase 4 — Frontend Foundation & Auth:** `[x]` React 19 + Vite 7 + Router + TanStack Query + Axios single-flight refresh + `tokenStore` + `SocketProvider` + Login/Signup pages.
* **Phase 5 — Authorization:** `[x]` Organization/Board RBAC matrices, 6 resource policies, `AuthorizationService`, `assertAuthorizedContext`, Express middleware, IDOR tests.
* **Phase 6 — Organizations:** `[x]` Org CRUD, slug uniqueness, ACID/compensating fallback, workspace UI & switcher.
* **Phase 7 — Members:** `[x]` Org member CRUD, hierarchy & anti-self-modification guards, access revocation, member UI.
* **Phase 8 — Boards:** `[x]` Board & board-member CRUD, archive/search filtering, cascades, board workspace/settings/members UI.
* **Phase 9 — Lists:** `[x]` List CRUD, two-phase reorder, `TEMP_POSITION_OFFSET` isolation, `BoardListsCanvas` & `ListColumn`.
* **Phase 10 — Cards:** `[x]` Card CRUD, same/cross-list two-phase moves, assignees, filters, `CardDetailModal` (`?cardId=` deep-link) + card activity.
* **Phase 11 — Comments:** `[x]` Comment CRUD, author/admin moderation, `commentCount`, `CardCommentsSection`.
* **Phase 12 — Labels:** `[x]` Board-unique labels, `$pull` detach cascades, `BoardLabelsManager`, `CardLabelPicker`, board label filtering.
* **Phase 13 — Activity:** `[x]` `ActivityModel`, domain event hooks, org/board/card feeds with cross-board isolation, grouped `ActivityPage`.
* **Phase 14 — Notifications:** `[x]` `NotificationModel`, deduplication & self-suppression, ownership guards, `NotificationBellMenu` & `NotificationsPage`.
* **Phase 15 — Real-Time Collaboration:** `[x]` Socket.IO JWT handshake, room authz, `BoardPresenceRegistry`, `RealtimeGateway`, eviction, React Query cache patching, token refresh reconnect.
* **Phase 16 — Frontend UX & SaaS UI Refresh:** `[x]` Light/dark themes (`theme-init.js`), `@fontsource-variable/inter`, collapsible sidebar + mobile drawer, `@dnd-kit` + HTML5 DnD, `ToastProvider`, modals/dialogs, optimistic rollbacks, `SearchPage`, `SettingsPage`.
* **Phase 17 — Testing:** `[x]` Unit, policy, Supertest, Socket.IO, live `mongo:8`, RTL, and Playwright E2E (`apps/web/e2e/qa-live-verification.spec.ts`).
* **Phase 18 — Docker:** `[x]` Non-root `api.Dockerfile` & `web.Dockerfile`, dev & prod Compose stacks, internal network isolation.
* **Phase 19 — Nginx:** `[x]` Dev HTTP & Prod HTTPS/TLS 1.2/1.3 configs, HSTS, CSP, method allowlists, WebSocket proxying.
* **Phase 20 — CI/CD:** `[x]` Pinned CI (`quality`, `mongo-integration`, `infra-validate`, `docker-smoke`), GHCR + Trivy + Cosign publishing, staging deploy & rollback, Mongo backup/restore scripts.
* **Phase 21 — Production Readiness:** `[x]` Secret validation, `TRUST_PROXY`, rate limiting, SSRF-hardened webhooks, telemetry 16 KB cap & scrubbing, 5xx masking, DB indexes & pool tuning.
* **Phase 22 — Observability (Initial):** `[x]` Pino structured JSON logging, `X-Request-Id`, `prom-client` `/metrics`, `StructuredErrorTracker` + client error reporting. Future enhancements (`OpenTelemetry`, `Prometheus`, `Grafana`, distributed tracing) remain optional scaling additions.

---

# Current Implementation Log

| Date       | Phase        | Change                                                 | Status |
| ---------- | ------------ | ------------------------------------------------------ | ------ |
| 2026-09-14 | Foundation   | Established workspace architecture, modular monolith layout, RBAC design, and initial smoke test | 🟢 |
| 2026-12-03 | Phase 0      | Stabilized composite TypeScript, ESLint, environment validation, and Docker/Nginx configs | 🟢 |
| 2026-12-04 | Phases 3–8   | Implemented & verified Auth, Authorization, Organizations, Members, and Boards against live `mongo:8` | 🔵 |
| 2026-12-04 | Phases 9–17  | Implemented & verified Lists, Cards, Comments, Labels, Activity, Notifications, Socket.IO Realtime, Frontend UX, and CI `mongo:8` testing | 🔵 |
| 2026-12-05 | Phases 18–22 | Hardened Docker/Nginx prod stacks, pinned CI/CD + GHCR + Trivy/Cosign + staging deploy/backup scripts, added Prometheus `/metrics`, `StructuredErrorTracker`, SSRF webhook protection, and verified full prod Compose + `mongo:8` `rs0` recovery | 🔵 |
| 2026-12-06 | UI Refresh   | Merged `feat/frontend-ui-refresh` into `main`: SaaS light/dark theme system, shared UI primitive library, collapsible sidebar shell, Kanban board + `@dnd-kit` DnD, 2-column `CardDetailModal` (`?cardId=`), dedicated Workspace/Boards/Members/Notifications/Activity/Search/Settings pages, and Playwright E2E QA spec | 🔵 |

## Known Limitations & Operational Assumptions

* **Single API Replica Constraint:** `express-rate-limit` uses in-memory storage and Socket.IO uses the default in-memory adapter plus `BoardPresenceRegistry`. Keep `api` at `1` replica (`deploy.replicas: 1` in `docker-compose.prod.yml`) until Redis-backed rate-limit and Socket.IO adapter/presence stores are added.
* **Standalone MongoDB Multi-Collection Cascades:** On standalone `mongo:8` without replica-set transactions, parent deletions fall back to ordered compensating cleanup (`try/catch`, failing loudly with `500` on partial failure). Production ACID transactions require a replica set or MongoDB Atlas `MONGODB_URI`.
* **Position Isolation (`TEMP_POSITION_OFFSET = 1_000_000`):** Two-phase reordering and moves reserve temporary slots at `1_000_000 + offset`, assuming fewer than `1_000_000` items per board (lists) or list (cards).
* **Refresh-Cookie CSRF Scope & Auth Constraints:** `refreshToken` uses `HttpOnly; SameSite=Lax; Path=/api/v1/auth` (`Secure` in production). Sibling subdomains sharing an eTLD+1 boundary would require `SameSite=Strict` or explicit CSRF/Origin enforcement. Active access tokens remain valid until expiry (`15m` default) after `/logout`, and sockets validate JWT at handshake/reconnect.
* **External Staging/Production Infrastructure:** Live remote staging/production rollout awaits external server provisioning, DNS, CA TLS certificates, and GitHub `staging` environment secrets.

---

# Definition of Done

Before merging changes:

* [x] Implementation complete within appropriate feature module
* [x] Zod validation (`@trello/validation`) applied on inputs
* [x] Authorization (`AuthorizationService` / policies) enforced on protected resources
* [x] Error handling and sanitization verified
* [x] Automated tests (unit/integration/RTL/live MongoDB as applicable) passing
* [x] `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` passing
* [x] Documentation updated

---

# Security

* **Authentication:** HS256 JWT access tokens + rotating SHA-256-hashed refresh tokens in `HttpOnly` cookies, reuse-detection family revocation, `bcrypt` hashing, and auth rate limiting.
* **Authorization & IDOR Prevention:** Server-side RBAC + resource policies across every org/member/board/list/card/label/comment/activity/notification route and Socket.IO room join, plus immediate socket eviction on revocation/deletion.
* **Transport & Headers:** Helmet + Nginx HTTPS TLS 1.2/1.3, HSTS (HTTPS only), strict CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, and HTTP method allowlisting.
* **Hardening:** Strict origin CORS, `TRUST_PROXY` validation, SSRF/DNS-rebinding-protected error webhooks, 16 KB telemetry body cap with secret scrubbing, Pino sensitive-field redaction, and non-operational 5xx message masking.

---

# Scalability

The modular monolith keeps deployment, local development, and debugging straightforward while preserving clear module boundaries. Future horizontal scaling (Redis rate-limit & Socket.IO adapter, background workers, OpenTelemetry/Prometheus/Grafana stacks, or service extraction) can be introduced incrementally when traffic justifies it.

---

# Documentation

* [docs/architecture/README.md](docs/architecture/README.md) — Concise system architecture, request/realtime flow, observability, and scaling strategy summary.

---

# Production Launch Checklist

Use this release gate before promoting a release to a live production environment:

## Codebase & CI Gates (Implemented & Verified in Repo)

* [x] Authentication, RBAC/resource authorization, and all domain CRUD modules implemented
* [x] Zod validation, error handling, Socket.IO authz/eviction, and observability implemented
* [x] Unit, policy, Supertest, Socket.IO, RTL, live `mongo:8`, and Docker smoke CI workflows configured
* [x] Non-root Dockerfiles, internal Compose networks, Nginx TLS config, and backup/restore scripts ready

## Target Environment Gates (Verify Per Staging / Production Host)

* [ ] Production/staging host provisioned with firewall, DNS, and CA-issued TLS certificates in `NGINX_CERTS_DIR`
* [ ] Non-placeholder production secrets, `CORS_ORIGIN`, `TRUST_PROXY`, and replica-set `MONGODB_URI` configured in `.env.production`
* [ ] GitHub `staging` environment secrets (`STAGING_HOST`, `STAGING_USER`, `STAGING_SSH_KEY`, `STAGING_SSH_KNOWN_HOSTS`, `STAGING_DEPLOY_PATH`) populated
* [ ] GHCR image digest verified, scanned (Trivy), signed (Cosign), and promoted after staging health/smoke verification
* [ ] Automated MongoDB backup (`scripts/backup-mongo.sh`) and isolated restore drill (`scripts/restore-mongo.sh`) verified on target host

---

# Development Philosophy

* **Keep Features Together:** Domain code lives together inside its feature module.
* **Keep Controllers Thin:** Business logic belongs in services.
* **Validate External Input:** Never trust client payloads, query params, or socket events.
* **Authorize Every Protected Resource:** Authentication alone is never enough.
* **Secure Realtime Connections:** Authenticate socket handshakes and authorize every room join.
* **Prefer Simplicity:** Scale infrastructure only when measurable requirements justify it.

---

# Contributing

Before submitting changes:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

1. Create a feature branch from `main`.
2. Implement changes within the appropriate feature module and shared packages.
3. Add validation, authorization, and tests.
4. Update documentation as needed.
5. Verify all quality gates pass and open a pull request.

---

# License

This project is currently being developed as a software engineering and product-development project. The final project license will be added once finalized.

---

# Project Summary

```text
TRELLO
├── React 19 + TypeScript + Vite 7 + TanStack Query + @dnd-kit
├── Express 5 + TypeScript + MongoDB 8 + Mongoose 8
├── JWT Access + Rotating HttpOnly Refresh Cookies
├── RBAC + Resource Policies + IDOR Protection
├── Versioned REST API (/api/v1) + Socket.IO Real-Time & Presence
├── Feature-Based Modular Monolith + Shared Workspace Packages
├── Pino + X-Request-Id + Prometheus /metrics + Error Telemetry
├── Vitest + Supertest + RTL + Live MongoDB 8 + Playwright E2E
└── Non-Root Docker + Nginx TLS + GitHub Actions CI/CD
```
