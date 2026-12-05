# Trello

> A production-oriented collaborative task-management platform being developed with a **feature-based modular monolith architecture**.

Trello is being developed as a full-stack collaborative project and task-management platform organized around organizations, boards, lists, cards, and team collaboration. The intended product scope and target architecture are documented here; the implementation tracker below is the source of truth for what has actually been built.

The project focuses on applying production-oriented software engineering practices, including:

* Feature-based modular architecture
* Type-safe full-stack development
* Authentication and authorization
* RBAC and resource-level policies
* REST APIs
* Real-time collaboration
* Automated testing
* Docker-based infrastructure
* Nginx reverse proxy
* CI/CD
* Production readiness
* Future scalability

---

# Table of Contents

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
* [Testing](#testing)
* [Code Quality](#code-quality)
* [Docker](#docker)
* [CI/CD](#cicd)
* [Git Workflow](#git-workflow)
* [Implementation Tracker](#implementation-tracker)
* [Definition of Done](#definition-of-done)
* [Security](#security)
* [Scalability](#scalability)
* [Documentation](#documentation)
* [Contributing](#contributing)
* [License](#license)
* [Project Summary](#project-summary)

---

# Implementation Status and Documentation Scope

This README documents both the **intended product/architecture** and the **current implementation**. These are not interchangeable. A technology or capability appearing in an architecture diagram, feature description, API outline, or launch checklist does not mean it is already implemented.

Use the implementation tracker as the authoritative progress record:

* **Implemented** means the code and relevant automated checks are present.
* **Verified** means the behavior has also been exercised in the intended runtime environment.
* **Planned** means it is part of the target design but has not yet been implemented.
* **Pending verification** means implementation exists, but an important runtime or integration condition has not yet been demonstrated.

The current milestone report records Phases 0–9 as implemented, with backend authentication (Phase 3), authorization (Phase 5), backend organizations (Phase 6), backend organization members (Phase 7), backend boards & board memberships (Phase 8), and backend & frontend lists including live browser-to-API-to-MongoDB E2E flows (Phase 9) verified against a live running API/persistence layer and `mongo:8` (dedicated live browser-to-API acceptance verification for Phases 4, 6, 7, and 8 full workflows, plus domain CRUD wiring for Phases 10–11 remain pending). Phase 10 (Cards) is the next implementation stage.

---

# Overview

Trello provides a visual workspace for managing projects and tasks.

The core workflow is:

```text
Organization
     │
     └── Board
          │
          ├── List
          │    ├── Card
          │    ├── Card
          │    └── Card
          │
          ├── List
          │    ├── Card
          │    └── Card
          │
          └── List
               └── Card
```

Users can organize work, collaborate with team members, assign tasks, communicate through comments, categorize work using labels, receive notifications, and observe activity in real time.

The product is intended to support multiple users with strict access-control boundaries between organizations, boards, and resources. Those boundaries must be enforced by backend policies as the authorization phase is implemented.

---

# Project Goals

The main goals of this project are:

* Build a practical collaborative task-management platform.
* Apply a feature-based modular monolith architecture.
* Maintain clear boundaries between application features.
* Implement secure authentication.
* Implement role-based authorization.
* Implement resource-level authorization policies.
* Provide real-time collaboration.
* Build a maintainable TypeScript codebase.
* Share common types and validation across applications.
* Provide automated testing.
* Containerize the system using Docker.
* Use Nginx as a reverse proxy.
* Establish CI/CD through GitHub Actions.
* Maintain a clear path toward future scaling.

---

# Key Features

The following sections describe the **planned product capabilities**. Their implementation status is tracked in the phase checklist; do not interpret this catalogue as a claim that every feature is already available.

## Authentication

* User registration
* User login
* JWT authentication
* Password hashing
* Protected routes
* Authentication middleware
* Logout
* Token management

---

## Organizations

Organizations provide the primary workspace boundary.

Users can:

* Create organizations
* View organizations
* Update organizations
* Delete organizations
* View organization members
* Manage organization membership
* Create and manage organization boards

---

## Members

The membership system manages relationships between users and organizations.

Capabilities include:

* Add members
* Remove members
* View members
* Assign roles
* Update member roles
* Enforce membership permissions

---

## Boards

Boards represent projects or collaborative workspaces.

Users can:

* Create boards
* View boards
* Update boards
* Delete boards
* Manage board members
* Collaborate in real time

---

## Lists

Lists represent workflow stages.

Example:

```text
Backlog
   ↓
To Do
   ↓
In Progress
   ↓
Review
   ↓
Done
```

Users can:

* Create lists
* Rename lists
* Delete lists
* Reorder lists
* Manage cards within lists

---

## Cards

Cards represent individual tasks.

Cards can contain:

* Title
* Description
* Assignee
* Labels
* Comments
* Activity
* Position/order
* Status

Users can:

* Create cards
* Update cards
* Delete cards
* Move cards
* Assign cards
* View activity

---

## Comments

Users can communicate on cards.

Capabilities include:

* Create comments
* View comments
* Update comments
* Delete comments

---

## Labels

Labels allow tasks to be categorized.

Example:

```text
Bug
Feature
Urgent
Frontend
Backend
Documentation
```

---

## Notifications

Notifications inform users about relevant activity.

Examples:

* Card assignment
* Comments
* Board activity
* Organization activity
* Other relevant events

---

## Activity

The activity system records important actions.

Examples:

```text
User created a card
User moved a card
User updated a board
User added a comment
User assigned a card
User added a member
```

---

## Real-Time Collaboration

Socket.IO provides real-time communication for:

* Board updates
* List updates
* Card updates
* Comments
* Notifications
* User presence
* Activity

---

# Architecture

The target architecture is a **feature-based modular monolith**. The diagram describes the intended system boundary and module relationships; components are introduced incrementally according to the implementation tracker.

```text
                         TRELLO
                            │
          ┌─────────────────┴─────────────────┐
          │                                   │
      FRONTEND                              BACKEND
          │                                   │
 React + TypeScript                   Express + TypeScript
          │                                   │
   Feature Modules                     Feature Modules
          │                                   │
          │                       ┌───────────┴───────────┐
          │                       │                       │
          │                 Authentication          Authorization
          │                       │                       │
          │                      JWT                  RBAC
          │                                               │
          │                                      Permissions + Policies
          │
          ├──────────── REST API ─────────────────────────┐
          │                                               │
          │                                           Controllers
          │                                               │
          │                                            Services
          │                                               │
          │                                             Models
          │                                               │
          │                                            MongoDB
          │
          └──────────── Socket.IO ────────────────────────┐
                                                          │
                                                       Rooms
                                                          │
                                                       Events
                                                          │
                                                     Emitters
                                                          │
                                                   Connected Clients
```

The architecture is intentionally modular without prematurely splitting the application into microservices.

---

# Architecture Principles

These principles govern the target implementation and should be applied as each feature is built.

## 1. Feature-Based Organization

Business capabilities own their implementation.

Instead of:

```text
controllers/
services/
models/
```

containing every feature globally, modules contain their own related components.

Example:

```text
boards/
├── board.controller.ts
├── board.service.ts
├── board.routes.ts
├── board.validation.ts
├── board.types.ts
└── board.model.ts
```

---

## 2. Separation of Responsibilities

The backend follows:

```text
Routes
   ↓
Middleware
   ↓
Controllers
   ↓
Services
   ↓
Models
   ↓
Database
```

### Routes

Define API endpoints.

### Middleware

Handle cross-cutting concerns such as authentication, validation, rate limiting, and errors.

### Controllers

Handle HTTP requests and responses.

### Services

Contain business logic.

### Models

Handle database persistence.

---

## 3. Authentication and Authorization Are Separate

Authentication answers:

```text
Who is the user?
```

Authorization answers:

```text
What can this user do?
```

Both are enforced independently.

---

## 4. Backend Is the Security Boundary

Frontend permission checks exist for user experience.

Backend authorization provides actual security.

A hidden frontend button is not an authorization mechanism.

---

## 5. Resource-Level Authorization

Authorization is evaluated against the requested resource.

For example:

```text
User
 │
 └── Organization
       │
       └── Board
             │
             └── Card
```

Access to one board does not automatically grant access to another board.

---

# Technology Stack

This is the selected/target stack for the project. Listing a dependency here does not, by itself, confirm that its feature integration is complete. Check the phase tracker for implementation status.

## Frontend

| Technology       | Purpose                       |
| ---------------- | ----------------------------- |
| React            | User interface                |
| TypeScript       | Static typing                 |
| Vite             | Development and build tooling |
| React Router     | Client-side routing           |
| TanStack Query   | Server state and caching      |
| Axios            | HTTP communication            |
| Socket.IO Client | Real-time communication       |
| Zod              | Validation                    |
| Tailwind CSS     | Styling                       |

---

## Backend

| Technology         | Purpose                    |
| ------------------ | -------------------------- |
| Node.js            | Runtime                    |
| Express            | HTTP server                |
| TypeScript         | Static typing              |
| MongoDB            | Database                   |
| Mongoose           | MongoDB ODM                |
| JWT                | Authentication             |
| bcrypt             | Password hashing           |
| Zod                | Request validation         |
| Socket.IO          | Real-time communication    |
| Pino               | Logging                    |
| Helmet             | Security headers           |
| CORS               | Cross-origin configuration |
| express-rate-limit | Rate limiting              |

---

## Development and Infrastructure

| Technology            | Purpose                   |
| --------------------- | ------------------------- |
| Git                   | Version control           |
| GitHub                | Repository                |
| pnpm                  | Workspace package manager |
| Docker                | Containerization          |
| Docker Compose        | Local orchestration       |
| Nginx                 | Reverse proxy             |
| GitHub Actions        | CI/CD                     |
| Vitest                | Testing                   |
| Supertest             | API testing               |
| React Testing Library | Frontend testing          |
| ESLint                | Linting                   |
| Prettier              | Formatting                |
| Mermaid               | Architecture diagrams     |

---

# Repository Structure

The following is the intended workspace-oriented structure. It is an architectural reference, not a guarantee that every listed directory or module has already been implemented.

```text
trello/
│
├── apps/
│   │
│   ├── api/
│   │   ├── src/
│   │   └── tests/
│   │
│   └── web/
│       ├── src/
│       └── tests/
│
├── packages/
│   │
│   ├── config/
│   │   ├── src/
│   │   └── package.json
│   │
│   ├── types/
│   │   ├── src/
│   │   └── package.json
│   │
│   └── validation/
│       ├── src/
│       └── package.json
│
├── docs/
│   └── architecture/
│       └── README.md
│
├── infrastructure/
│   │
│   ├── docker/
│   │
│   └── nginx/
│       └── nginx.conf
│
├── scripts/
│   └── bootstrap-startup-platform.sh
│
├── .github/
│   └── workflows/
│
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── .env.example
├── .gitignore
└── README.md
```

---

# Workspace Architecture

The intended workspace is divided into applications and shared packages.

The repository is divided into applications and shared packages.

```text
apps/
│
├── api/
│   └── Backend application
│
└── web/
    └── Frontend application
```

Shared functionality:

```text
packages/
│
├── config/
├── types/
└── validation/
```

Shared packages prevent duplicated definitions between the frontend and backend.

---

# Frontend Architecture

The frontend application (`apps/web/src/`) implements the Phase 4 foundation and authentication module, the Phase 6 organizations module, the Phase 7 organization members management UI, the Phase 8 boards dashboard, workspace (`/boards/:boardId`), settings, and board member management UI, and the Phase 9 lists workflow UI inside the board workspace, while the remaining workspace feature directories are planned for upcoming phases:

```text
apps/web/src/
│
├── app/
│   ├── App.tsx                 # Root ErrorBoundary + QueryProvider + AuthProvider + AppRouter
│   ├── pages/
│   │   ├── DashboardPage.tsx   # Protected workspace landing view
│   │   └── NotFoundPage.tsx
│   ├── providers/
│   │   ├── AuthProvider.tsx    # Re-exports feature AuthProvider
│   │   ├── QueryProvider.tsx   # TanStack Query provider
│   │   └── queryClient.ts      # Shared QueryClient factory
│   └── router/
│       ├── AppRouter.tsx       # BrowserRouter + AppRoutes (/login, /signup, /dashboard, /boards/:boardId)
│       ├── ProtectedRoute.tsx  # Session-aware protected route guard
│       └── PublicRoute.tsx     # Redirects authenticated users away from auth pages
│
├── features/
│   └── auth/
│       ├── api/authApi.ts      # Auth endpoint wrappers (/register, /login, /refresh, /logout, /me)
│       ├── components/
│       │   ├── AuthProvider.tsx
│       │   ├── LoginForm.tsx
│       │   └── SignupForm.tsx
│       ├── context/AuthContext.ts
│       ├── hooks/useAuth.ts
│       ├── pages/
│       │   ├── LoginPage.tsx
│       │   └── SignupPage.tsx
│       ├── utils/validation.ts # Shared @trello/validation integration + safe redirect helper
│       ├── types.ts
│       └── index.ts
│   ├── organizations/          # Phase 6 organization CRUD, switcher, workspace card & provider
│   ├── members/                # Phase 7 organization member list, invite form, role & removal UI
│   ├── boards/                 # Phase 8 board dashboard, creation, header, sidebar, settings & members UI
│   └── lists/                  # Phase 9 list columns, creation, inline rename, reorder, archive & delete UI
│
├── components/                 # Shared UI primitives (Alert, Button, ErrorBoundary, FullPageLoader, Input, Spinner)
├── layouts/                    # AuthLayout and authenticated AppLayout
├── services/
│   ├── apiClient.ts            # Centralized Axios client, single-flight refresh, error normalization
│   ├── api.ts                  # Compatibility re-export of apiClient
│   ├── tokenStore.ts           # In-memory short-lived access token store
│   └── socket.ts               # Socket.IO client stub (wired in Phase 15)
├── styles/
│   ├── tokens.css              # Design tokens (colors, typography, radii, shadows)
│   └── global.css              # Base styles, form/auth/dashboard layout styles
├── utils/
│   └── apiError.ts             # ApiClientError and HTTP/network error normalization
└── main.tsx
```

Planned feature modules (`cards`, `comments`, `labels`, `notifications`, `activity`, `presence`, and `authorization/`) will be added incrementally in their respective phases.

---

# Backend Architecture

The following is the target backend structure. The authentication (`auth/`, `users/`), authorization (`authorization/`), organizations (`organizations/`), organization members (`members/`), boards & board members (`boards/`), and lists (`lists/`) modules are implemented; the remaining domain feature modules (`cards`, `comments`, `labels`, `notifications`, `activity`) remain planned for Phases 10–14.

```text
apps/api/src/
│
├── app.ts
├── server.ts
│
├── config/
│   ├── env.ts
│   ├── database.ts
│   └── logger.ts
│
├── modules/
│   ├── auth/
│   ├── users/
│   ├── organizations/
│   ├── members/
│   ├── boards/
│   ├── lists/
│   ├── cards/
│   ├── comments/
│   ├── labels/
│   ├── notifications/
│   └── activity/
│
├── authorization/
│   ├── index.ts
│   ├── types.ts
│   ├── roles.ts
│   ├── permissions.ts
│   ├── permission.service.ts
│   ├── authorization.middleware.ts
│   │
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
│   ├── socket.server.ts
│   ├── socket.auth.ts
│   ├── rooms/
│   ├── events/
│   └── emitters/
│
├── middleware/
│
├── database/
│
├── utils/
│
└── types/
```

---

# Authorization Architecture

Phase 5 implements the centralized backend authorization system under `apps/api/src/authorization/`. Authorization is **deny-by-default**, evaluates permissions server-side against current membership records and resource hierarchies (never trusting client-supplied roles or stale JWT permission claims), and returns sanitized `401 Unauthorized` or `403 Forbidden` responses without leaking internal policy details.

The authorization system combines:

```text
RBAC (Organization & Board Roles)
+
Explicit Permission Constants
+
Resource-Level Policies (Ownership, Boundaries & IDOR Protection)
+
Express Middleware & Trusted Service Context Enforcement
```

The conceptual relationship is:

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
| `admin`  |  3   | Full board control (`board:read/update/delete/manage_members`), full list/card operations, and comment creation/moderation (`comment:delete` on any board comment, `comment:update` only on own comments). |
| `member` |  2   | Read board, create/update/delete lists, create/update/delete/move/assign cards, create comments, and update/delete own comments. Cannot update/delete the board or manage board members. |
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

* **Cross-Organization Isolation:** A user cannot read or mutate organizations, memberships, boards, lists, cards, or comments outside their active `OrganizationMembership`s.
* **No Board Access by ID Alone:** Knowing a `boardId`, `listId`, `cardId`, or `commentId` never grants access. Board operations verify both active organization membership in `board.organizationId` and board membership on `board.id`.
* **Board Membership Prerequisite:** Adding a user to a board requires that the target user already holds an active `OrganizationMembership` in `board.organizationId`.
* **No Privilege Escalation or Self-Promotion:** Members cannot change their own role, admins cannot modify owners or other admins, and ownership cannot be granted or transferred through member management.
* **Hierarchy Integrity (IDOR Protection):** Nested operations validate matching `organizationId`, `boardId`, `listId`, and `cardId` across entities (including cross-board `card:move` targets and cross-organization `assigneeIds`).

---

## Policies, Middleware & Service Enforcement

* **Policies (`apps/api/src/authorization/policies/`):** Pure, unit-testable policy evaluators (`organization.policy.ts`, `member.policy.ts`, `board.policy.ts`, `list.policy.ts`, `card.policy.ts`, `comment.policy.ts`) returning structured `AuthorizationDecision` objects.
* **Authorization Service (`permission.service.ts`):** `AuthorizationService` (aliased as `PermissionService`) loads resources and memberships via injected lookup repositories in parallel, evaluates policies, throws sanitized `401`/`403` `AppError`s on denial, and mints an immutable `AuthorizedContext` tracked in an internal `WeakSet`.
* **Express Middleware (`authorization.middleware.ts`):** Compose after `authenticate` (never duplicating JWT logic):
  * `requireAuthenticatedUser()`
  * `authorizeOrganization(authzService, permission)`
  * `authorizeOrganizationMember(authzService, permission)`
  * `authorizeBoard(authzService, permission)`
  * `authorizeBoardMember(authzService, action)`
  * `authorizeList(authzService, permission)`
  * `authorizeCard(authzService, permission)`
  * `authorizeComment(authzService, permission)`
  Attached context is available on `req.authorization` (`res.locals.authorization`).
* **Service-Level Guard:** Domain services accept the trusted `AuthorizedContext` and call `assertAuthorizedContext(context, { actor, permission, ...resourceIds })` to prevent forged contexts or cross-resource reuse without performing redundant database queries (or call `authorizationService.authorize*(...)` directly when invoked outside HTTP middleware).

Example route wiring:

```ts
router.patch(
  '/boards/:boardId',
  authenticate,
  validateRequest({ params: boardIdParamsSchema, body: updateBoardBodySchema }),
  authorizeBoard(authorizationService, PERMISSIONS.BOARD_UPDATE),
  boardController.update,
);
```

---

# Authentication Flow

## Authentication Architecture

Authentication is split cleanly across two feature modules under `apps/api/src/modules/`:

* `users/`: `user.model.ts` (Mongoose schema, email/username normalization, unique indexes, `passwordHash` projection exclusion) and `user.repository.ts` (`UserRepository` / `MongooseUserRepository` with duplicate-key conflict mapping).
* `auth/`: `password.service.ts` (bcrypt hashing & timing-safe verification), `jwt.service.ts` (HS256 access/refresh token signing & verification with `iss`, `aud`, and `type` purpose checks), `refresh-token.model.ts` & `refresh-token.repository.ts` (SHA-256 hashed refresh-token persistence, TTL expiry, atomic rotation, and family revocation), `auth.service.ts`, `auth.middleware.ts`, `auth.controller.ts`, and `auth.routes.ts`.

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
Auth Controller
  │
  ▼
Auth Service
  │
  ├── Normalize email / username
  ├── Verify / hash password (bcrypt)
  ├── Mint Access JWT + Refresh JWT (HS256)
  └── Persist SHA-256 hash of Refresh JWT
  │
  ▼
Response: JSON { user, accessToken, expiresIn } + HttpOnly Set-Cookie (refreshToken)
```

Protected request:

```text
Client
  │
  ▼
HTTP Request (Authorization: Bearer <accessToken>)
  │
  ▼
Authentication Middleware (createAuthenticateMiddleware)
  │
  ├── Verify HS256 signature, exp, iss/aud, and type === 'access'
  ├── Resolve active user from UserRepository
  └── Attach sanitized User to req.user (401 if missing/invalid/disabled)
  │
  ▼
Authorization (Future Phase)
  │
  ▼
Controller
```

## Token Lifecycle & Cookie Configuration

* **Access Token:** Short-lived JWT (`JWT_ACCESS_EXPIRES_IN`, default `15m`) returned in JSON (`data.accessToken`) and sent by clients in `Authorization: Bearer <token>`. Contains minimal identity claims (`sub`, `type: 'access'`, `jti`) with no passwords or permissions.
* **Refresh Token:** Longer-lived JWT (`JWT_REFRESH_EXPIRES_IN`, default `7d`) containing `sub`, `type: 'refresh'`, `jti`, and `familyId`. Never returned in JSON bodies; delivered exclusively via an `HttpOnly` cookie named `refreshToken` scoped to `Path=/api/v1/auth` with `SameSite=Lax` and `Secure=true` when `NODE_ENV=production` (`false` in local HTTP development/test).
* **Persistence & Rotation:** Only the SHA-256 digest (`tokenHash`) is stored in MongoDB (`RefreshToken`). Each `POST /api/v1/auth/refresh` atomically revokes the presented token (`revokedReason: 'rotated'`) and issues a new token pair in the same `familyId`.
* **Reuse Detection & Logout:** Presenting an already-revoked refresh token triggers revocation of the token `familyId` (`revokedReason: 'reuse_detected'`) and returns `401 Unauthorized`. `POST /api/v1/auth/logout` revokes the active refresh token (`revokedReason: 'logout'`) and clears the `refreshToken` cookie.

## Frontend Session Restoration & Token Handling

* **In-Memory Access Token (`tokenStore`):** Access tokens received from `/api/v1/auth/login`, `/api/v1/auth/register`, and `/api/v1/auth/refresh` are stored strictly in JavaScript memory (never in `localStorage` or `sessionStorage`) and attached to protected requests via `Authorization: Bearer <accessToken>`.
* **Credentialed Refresh Cookie (`apiClient`):** Axios is configured with `withCredentials: true` and `baseURL: import.meta.env.VITE_API_URL ?? '/api/v1'`. In local Vite development and Nginx production deployments, `/api/v1` is proxied on the same origin so the `HttpOnly`, `SameSite=Lax` `refreshToken` cookie (`Path=/api/v1/auth`) is sent automatically.
* **Single-Flight Refresh & 401 Retry:** Concurrent `401 Unauthorized` responses on protected endpoints share a single in-flight `POST /api/v1/auth/refresh` promise so token rotation is never raced into false reuse detection. Auth endpoints (`/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`) bypass refresh retries to prevent loops. If refresh fails, `tokenStore` is cleared, `AuthProvider` clears user state and the TanStack Query cache, and `ProtectedRoute` redirects to `/login`.
* **Session Restoration (`AuthProvider`):** On application load, `AuthProvider` calls `POST /api/v1/auth/refresh` followed by `GET /api/v1/auth/me` while route guards (`ProtectedRoute` / `PublicRoute`) display a loading indicator before making redirect decisions.
* **Logout:** Calling `logout()` invokes `POST /api/v1/auth/logout`, clears `tokenStore`, resets `AuthProvider` state, clears the TanStack Query cache, and redirects to `/login` even if the server session was already expired.

**Verification boundary:** Workspace formatting, linting, build, type-checking, and automated tests have passed, and backend authentication flows (`register`, `login`, `me`, sequential & concurrent `refresh` rotation, `reuse_detected` family revocation, `logout`, disabled-user enforcement, unique email/username indexes, and 45s live MongoDB TTL document expiration) have been verified end-to-end against a running `apps/api` server and `mongo:8`. Live browser-to-API/MongoDB acceptance checks for the Phase 4 frontend remain pending.

---

# Request Flow

The diagram below describes the intended protected-resource request pipeline. Authentication is implemented for the current auth endpoints; authorization middleware and resource policies are planned for Phase 5.

```text
HTTP Request
     │
     ▼
Authentication
     │
     ├── 401 Unauthorized
     │
     ▼
Validation
     │
     ├── 400 Bad Request
     │
     ▼
Authorization
     │
     ├── 403 Forbidden
     │
     ▼
Controller
     │
     ▼
Service
     │
     ▼
Model
     │
     ▼
MongoDB
     │
     ▼
Response
```

---

# Real-Time Architecture

The planned real-time layer uses Socket.IO. The server, client integration, room authorization, events, and emitters remain future work until Phase 15 is implemented.

```text
Frontend
    │
    │ Socket.IO
    ▼
Socket Server
    │
    ├── Authentication
    ├── Authorization
    ├── Rooms
    ├── Events
    └── Emitters
```

---

## Rooms

```text
Board Rooms
Organization Rooms
User Rooms
```

Example:

```text
board:123
```

The intended rule is that only authorized users may join the room. Room-level enforcement is part of the planned realtime/security implementation.

---

## Events

```text
Board Events
List Events
Card Events
Comment Events
Notification Events
Presence Events
```

---

## Realtime Security

```text
Socket Connection
       │
       ▼
JWT Authentication
       │
       ▼
Identify User
       │
       ▼
Resource Authorization
       │
       ├── Denied
       │
       └── Allowed
              │
              ▼
          Join Room
```

---

# Data Model

This is the target domain model. The currently implemented persistence models are `User`, `RefreshToken`, `Organization`, `OrganizationMembership`, `Board`, `BoardMembership`, and `List`; the remaining domain entities (card, comment, label, notification, activity) are planned for Phases 10–14.

### Organization Consistency & Transaction Strategy

* **Replica Set / Sharded (`mongos`) Deployments:** `createWithOwner` (`Organization` + owner `OrganizationMembership`) and `deleteByIdCascade` (`Organization` + `OrganizationMembership` records) execute inside MongoDB multi-document ACID transactions (`session.withTransaction`).
* **Standalone MongoDB Fallback (e.g. single-node `mongo:8`):** Multi-document transactions are not supported on standalone `mongod` servers. When MongoDB rejects transactions as unsupported topology operations, `MongooseOrganizationRepository` falls back to explicit ordered compensating actions:
  * **Create:** Creates `Organization` first, then creates the owner `OrganizationMembership`; if membership creation fails, executes a compensating `OrganizationModel.deleteOne` rollback and logs/surfaces a sanitized `500` error if rollback itself fails.
  * **Delete:** Deletes `Organization` first, then deletes `OrganizationMembership` records (`deleteMany`); if membership cleanup fails, Phase 5 policies still deny access to any orphaned memberships because the parent `Organization` no longer exists, and the partial failure is logged and surfaced as a sanitized `500` error.
  * **Guarantee boundary:** Compensating operations on standalone MongoDB are **not** fully ACID-atomic; full multi-document atomicity requires a MongoDB replica set.
* **Slug Uniqueness:** The `{ slug: 1 }` unique index on `Organization` is the authoritative constraint under concurrent requests. Explicit `slug` collisions return `409 Conflict` (`DUPLICATE_SLUG`); omitted slugs derive from `name` and retry boundedly with a random hex suffix only on auto-generated collisions.
* **Deletion Boundary:** Phase 6 deletes only `Organization` and `OrganizationMembership` documents (no speculative cascades for unimplemented Phases 8–11 resources). When future resources reference `organizationId`, Phase 5 policies enforce deny-by-default `403` when the parent organization or membership is missing.

```text
User
 │
 ├── Organization Membership
 │
 └── Board Membership
        │
        ▼
     Organization
        │
        └── Board
              │
              ├── List
              │     │
              │     └── Card
              │
              ├── Members
              │
              └── Activity
```

Additional entities:

```text
Comment
Label
Notification
Activity
```

---

# API Structure

The API uses versioned REST endpoints. The authentication, organization, organization member, board/board-member, and list routes below are implemented. The remaining endpoint groups are the planned API surface and will be added with their corresponding feature modules.

Base:

```text
/api/v1
```

## Authentication

```text
POST   /api/v1/auth/register   Register user (returns { user, accessToken, expiresIn } + HttpOnly refresh cookie)
POST   /api/v1/auth/login      Authenticate user (returns { user, accessToken, expiresIn } + HttpOnly refresh cookie)
POST   /api/v1/auth/refresh    Rotate refresh cookie and issue new { accessToken, expiresIn }
POST   /api/v1/auth/logout     Revoke refresh session and clear refresh cookie
GET    /api/v1/auth/me         Return authenticated { user } (requires Bearer access token)
```

## Organizations

```text
GET    /api/v1/organizations                    List organizations where authenticated user is a member (paginated + search)
POST   /api/v1/organizations                    Create organization and owner membership
GET    /api/v1/organizations/:organizationId    Get organization (requires organization:read)
PATCH  /api/v1/organizations/:organizationId    Update organization (requires organization:update)
DELETE /api/v1/organizations/:organizationId    Delete organization and memberships (requires organization:delete)
```

## Members

```text
GET    /api/v1/organizations/:organizationId/members            List organization members with pagination (requires member:read)
POST   /api/v1/organizations/:organizationId/members            Add existing registered user to organization (requires member:add)
GET    /api/v1/organizations/:organizationId/members/:memberId  Get organization member details (requires member:read)
PATCH  /api/v1/organizations/:organizationId/members/:memberId  Update member role with hierarchy & ownership guards (requires member:update_role)
DELETE /api/v1/organizations/:organizationId/members/:memberId  Remove member and revoke effective access (requires member:remove)
```

## Boards

```text
GET    /api/v1/boards                           List accessible boards (paginated, filterable by organizationId, includeArchived, search)
POST   /api/v1/boards                           Create board and creator admin membership (requires board:create)
GET    /api/v1/boards/:boardId                  Get board details (requires board:read)
PATCH  /api/v1/boards/:boardId                  Update board name, description, or archive state (requires board:update)
DELETE /api/v1/boards/:boardId                  Delete board and board memberships (requires board:delete)
GET    /api/v1/boards/:boardId/members          List board members with pagination (requires board:read)
POST   /api/v1/boards/:boardId/members          Add active organization member to board (requires board:manage_members)
GET    /api/v1/boards/:boardId/members/:memberId Get board member details (requires board:read)
PATCH  /api/v1/boards/:boardId/members/:memberId Update board member role with viewer/self-mod guards (requires board:manage_members)
DELETE /api/v1/boards/:boardId/members/:memberId Remove board member and revoke board access (requires board:manage_members)
```

## Lists

```text
GET    /api/v1/boards/:boardId/lists            List board lists ordered by position (supports ?includeArchived=true|false; requires list:read)
POST   /api/v1/boards/:boardId/lists            Create list on board with unique contiguous position (requires list:create)
PATCH  /api/v1/boards/:boardId/lists/reorder    Reorder active lists on board atomically with two-phase fallback (requires list:update)
GET    /api/v1/lists/:listId                    Get list details (requires list:read)
PATCH  /api/v1/lists/:listId                    Update list name, archive status, or position (requires list:update)
DELETE /api/v1/lists/:listId                    Delete list and compact remaining list positions (requires list:delete)
```

## Cards

```text
GET    /api/v1/boards/:boardId/cards            List board cards (paginated, filterable by listId, includeArchived, search, assigneeId, labelId; requires card:read)
GET    /api/v1/lists/:listId/cards              List cards in a list ordered by position (supports ?includeArchived=true|false; requires list:read)
POST   /api/v1/lists/:listId/cards              Create card on list with auto/explicit contiguous position (requires card:create)
GET    /api/v1/cards/:cardId                    Get card details (requires card:read)
PATCH  /api/v1/cards/:cardId                    Update card fields, assignees, or archive status (requires card:update; assigneeIds change also enforces card:assign)
PATCH  /api/v1/cards/:cardId/move               Move card within a list or across same-board lists with two-phase concurrency/rollback guards (requires card:move)
DELETE /api/v1/cards/:cardId                    Delete card and compact remaining list positions (requires card:delete)
```

## Comments

```text
GET    /api/v1/cards/:cardId/comments           List comments on a card in chronological order with author metadata (requires comment:read)
POST   /api/v1/cards/:cardId/comments           Create comment on a card (requires comment:create)
PATCH  /api/v1/comments/:commentId              Edit comment content and set editedAt (author only; requires comment:update)
DELETE /api/v1/comments/:commentId              Delete comment (author or board admin moderation; requires comment:delete)
```

## Labels

```text
GET    /api/v1/boards/:boardId/labels           List labels configured on a board (requires board:read)
POST   /api/v1/boards/:boardId/labels           Create a unique board label with hex color (requires member/admin access)
PATCH  /api/v1/labels/:labelId                  Update board label name or color (requires member/admin access)
DELETE /api/v1/labels/:labelId                  Delete board label and detach it from all cards cleanly
POST   /api/v1/cards/:cardId/labels/:labelId    Attach a board label to a card (cross-board IDOR blocked)
DELETE /api/v1/cards/:cardId/labels/:labelId    Detach a board label from a card
```

## Activity

```text
GET    /api/v1/organizations/:organizationId/activity   List organization-wide activity feed (requires organization:read)
GET    /api/v1/boards/:boardId/activity                 List board-scoped activity feed (requires board:read)
GET    /api/v1/cards/:cardId/activity                   List card-scoped activity feed (requires card:read)
```

## Notifications

```text
GET    /api/v1/notifications                            List current user's notifications (supports ?unreadOnly=true|false)
GET    /api/v1/notifications/unread-count               Get unread notification count for header badge
PATCH  /api/v1/notifications/read-all                   Mark all unread notifications read for current user
PATCH  /api/v1/notifications/:notificationId/read       Mark a single owned notification read (recipient ownership enforced)
DELETE /api/v1/notifications/:notificationId            Delete an owned notification (recipient ownership enforced)
```

The API surface may evolve as individual features are implemented.

---

# Environment Configuration

Create a local environment file:

```bash
cp .env.example .env
```

Example:

```env
NODE_ENV=development
PORT=4000
HOST=0.0.0.0

MONGODB_URI=mongodb://localhost:27017/trello

JWT_ACCESS_SECRET=replace-with-at-least-16-char-access-secret
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_SECRET=replace-with-at-least-16-char-refresh-secret
JWT_REFRESH_EXPIRES_IN=7d
JWT_ISSUER=trello-api
JWT_AUDIENCE=trello-web
BCRYPT_SALT_ROUNDS=12

CORS_ORIGIN=http://localhost:5173
LOG_LEVEL=info
```

Authentication and security environment rules enforced by `@trello/config`:

* `MONGODB_URI` or `MONGO_HOST` + `MONGO_ROOT_USERNAME` + `MONGO_ROOT_PASSWORD`: unified resolution in `@trello/config`. When `MONGO_HOST` and credentials are set, `@trello/config` builds the percent-encoded `mongodb://` URI automatically without requiring a separate `MONGODB_URI`. In production, placeholder credentials and `MONGO_ROOT_PASSWORD` values shorter than 12 characters are rejected.
* `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must be distinct (`>= 16` chars in development/test, `>= 32` non-placeholder chars in production).
* `JWT_ACCESS_EXPIRES_IN` and `JWT_REFRESH_EXPIRES_IN` control token lifetimes and cookie `Max-Age`.
* `JWT_ISSUER` and `JWT_AUDIENCE` are optional; when configured, tokens are signed and verified against them.
* `BCRYPT_SALT_ROUNDS` configures bcrypt hashing cost (range `4–15`, default `12`, minimum `10` in production).
* `TRUST_PROXY` configures Express `trust proxy` (`false` by default in development/test, `1` by default in production; accepts `false`, hop counts `0–10`, or trusted IP/CIDR/preset lists; wildcard `true` is rejected).
* `ENABLE_HSTS` (default `false`) keeps `Strict-Transport-Security` disabled on plain HTTP Express responses. Keep `false` when Nginx terminates HTTPS (Phase 19) and set `true` only if TLS terminates at an external load balancer in front of HTTP Nginx.
* `MONGO_MAX_POOL_SIZE` (default `10`, range `1–100`) configures the Mongoose connection pool size alongside explicit socket timeouts (`45s`).
* `HTTP_RATE_LIMIT_WINDOW_MS` / `HTTP_RATE_LIMIT_MAX` and `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` (defaults `60000` / `100`) plus `AUTH_RATE_LIMIT_WINDOW_MS` / `AUTH_RATE_LIMIT_MAX` (defaults `900000` / `20`) allow tuning Express rate limiters without code changes. When both `HTTP_RATE_LIMIT_*` and `RATE_LIMIT_*` are set, `HTTP_RATE_LIMIT_*` takes precedence.
* `METRICS_ENABLED` (default `true`) exposes Prometheus-compatible metrics on internal `GET /metrics` (`proxy_internal` / localhost only; never routed publicly by Nginx). Setting `METRICS_TOKEN` (minimum 16 chars) also mounts `GET /api/v1/metrics` behind timing-safe Bearer token auth.
* `ERROR_TRACKING_WEBHOOK_URL` (optional URL; `https://` required in `production`) forwards sanitized, fingerprinted error telemetry events (`StructuredErrorTracker`) without blocking API responses. Protected against SSRF: rejects embedded credentials, localhost/`.local`/`.internal`/metadata hostnames, loopback/private/link-local/reserved IPv4 & IPv6 ranges, DNS-rebinding TOCTOU via IP pinning, and HTTP redirects (`redirect: 'error'`).

Local development loads the root `.env` file via Node's native `--env-file-if-exists=../../.env` flag in `@trello/api`'s `dev` script (`tsx watch --env-file-if-exists=../../.env src/server.ts`). Development Compose injects `.env`, whereas production Compose (`docker-compose.prod.yml`) requires explicit production environment variables (see `.env.production.example`) and a non-localhost `CORS_ORIGIN`.

### Frontend Environment Variables (`apps/web`)

| Variable          | Default                               | Purpose |
| ----------------- | ------------------------------------- | ------- |
| `VITE_API_URL`    | `/api/v1`                             | **Build-time** base URL for Axios requests (baked into `dist/` during `vite build`, not read at container runtime). |
| `VITE_SOCKET_URL` | `window.location.origin` (or `:4000`) | **Build-time** Socket.IO server URL (baked into `dist/` during `vite build`; omit for same-origin proxy routing). |

Never commit `.env`.

Only `.env.example` should be committed.

---

# Prerequisites

Required for the current application workspace:

* Node.js (compatible with the repository's `engines` field, if defined)
* pnpm
* Git
* MongoDB for running the API against a real database

Optional, when working on containerized development/deployment:

* Docker
* Docker Compose

Verify:

```bash
node --version
pnpm --version
git --version
docker --version
docker compose version
```

---

# Installation

Clone the repository:

```bash
git clone <repository-url>
cd trello
```

Install dependencies:

```bash
pnpm install
```

Create environment configuration:

```bash
cp .env.example .env
```

Configure the required environment variables.

---

# Development

The commands below assume the corresponding app scripts and dependencies are present in the workspace. Start MongoDB separately before running API flows that require database connectivity.

Run the web application:

```bash
pnpm --filter web dev
```

Run the API:

```bash
pnpm --filter api dev
```

If a root development script is configured:

```bash
pnpm dev
```

---

# Build

Build the complete workspace:

```bash
pnpm build
```

Build individual applications:

```bash
pnpm --filter web build
pnpm --filter api build
```

---

# Type Checking

```bash
pnpm typecheck
```

The project should maintain strict TypeScript checking across applications and shared packages.

---

# Testing

Testing is divided into:

```text
Tests
│
├── Unit
├── Integration
├── Authorization
└── Realtime
```

Run all workspace tests:

```bash
pnpm test
```

Run backend API tests (default `pnpm --filter @trello/api test` runs unit, policy, and Supertest integration tests using in-memory repositories and skips live MongoDB integration suites unless `RUN_LIVE_MONGO_TESTS=1` is set):

```bash
pnpm --filter @trello/api test
```

Run the full suite including live MongoDB 8 integration, concurrency, index, and rollback suites (`mongo:8` running on `MONGO_TEST_URI`, defaulting to `mongodb://127.0.0.1:27017`):

```bash
RUN_LIVE_MONGO_TESTS=1 pnpm test
```

Run shared validation and config tests:

```bash
pnpm --filter @trello/validation test
pnpm --filter @trello/config test
```

Run frontend tests (Vitest + React Testing Library + jsdom, using mocked API/adapter responses):

```bash
pnpm --filter @trello/web test
```

> **Note on Browser E2E:** No automated Playwright or Cypress CI browser E2E runner exists yet. Browser E2E verification for Lists and Cards has been performed manually against a local Vite + Express + standalone MongoDB 8 stack; automated CI browser E2E remains pending in Phase 17.

---

## Unit Tests

Unit tests verify:

* Services
* Utilities
* Policies
* Validation
* Business logic

---

## Integration Tests

Backend integration tests split into two explicit layers:

* **In-memory Express/Supertest + Service tests** (`apps/api/tests/*.integration.test.ts` and `auth.test.ts`): run cleanly in CI without external infrastructure, verifying HTTP validation, error mapping, authorization checks, and service workflows against in-memory repositories.
* **Live standalone MongoDB 8 integration tests** (`RUN_LIVE_MONGO_TESTS=1`, including `*.mongo.integration.test.ts`, `auth-security.mongo.test.ts`, `cross-phase.mongo.integration.test.ts`, and `card.model.test.ts`): verify real Mongoose unique indexes, TTL expiry, atomic updates, deterministic concurrency barriers, compensating rollback failure injection, and cross-phase deletion/revocation cascades against `mongo:8`.

Covered feature areas:

```text
Authentication       (in-memory + live MongoDB 8)
Organizations        (in-memory + live MongoDB 8)
Members              (in-memory + live MongoDB 8)
Boards & Memberships (in-memory + live MongoDB 8)
Lists                (in-memory + live MongoDB 8 + cross-phase + manual browser E2E)
Cards                (in-memory + live MongoDB 8 + cross-phase + manual browser E2E)
Comments             (planned Phase 11)
Notifications        (planned Phase 13)
```

---

## Authorization Tests

Authorization unit, policy, service-enforcement, and Express middleware integration tests live in `apps/api/tests/`:

* `apps/api/tests/authorization.roles-permissions.test.ts` — role hierarchies, role validation, and organization/board permission matrices
* `apps/api/tests/authorization.policies.test.ts` — organization, member, board, board-member, list, card, and comment policies (including privilege escalation, self-promotion, ownership, and IDOR checks)
* `apps/api/tests/authorization.service-middleware.test.ts` — `AuthorizationService`, `assertAuthorizedContext` service-level guards, query efficiency, and Express middleware HTTP `401`/`403` integration tests

Run the authorization test files specifically:

```bash
pnpm --filter @trello/api exec vitest run tests/authorization.roles-permissions.test.ts tests/authorization.policies.test.ts tests/authorization.service-middleware.test.ts
```

Key verified behaviors:

```text
Authorized user → succeeds
Unauthorized user → 403
Unauthenticated user → 401
User accessing another organization's resource → denied (403)
User accessing another board → denied (403)
Privilege escalation / self-promotion → denied (403)
Forged or mismatched service authorization context → denied (403)
```

---

## Realtime Tests

Realtime tests verify:

* Socket authentication
* Room authorization
* Event delivery
* Reconnection
* Presence

---

# Code Quality

Run linting:

```bash
pnpm lint
```

Run formatting:

```bash
pnpm format
```

Check formatting:

```bash
pnpm format:check
```

The project uses:

```text
TypeScript
ESLint
Prettier
```

---

# Docker

The containerized stack uses four dedicated services:

```text
                    Internet / Host
                           │
                           ▼
                    Nginx (reverse proxy)
                     ┌─────┴─────┐
                     │           │
                     ▼           ▼
              Web (:8080)    API (:4000, 1 replica)
             (static SPA)        │
                                 ▼
                           MongoDB (:27017)
```

---

## Docker Services

* `nginx` (`nginx:1.27-alpine`): Public entry point on `:80` (TLS `:443` configured in Phase 19), proxying `/` to `web:8080` and `/api/` + `/socket.io/` to `api:4000`.
* `web` (`infrastructure/docker/web.Dockerfile`): Multi-stage build compiling `@trello/web` with Vite (`VITE_API_URL` / `VITE_SOCKET_URL` build args) and serving static assets via `alpine:3.25` (`nginx` package) as non-root user `nginx` on port `8080`. Independently buildable and testable (`GET /healthz`).
* `api` (`infrastructure/docker/api.Dockerfile`): Multi-stage `node:22-alpine` build compiling workspace dependencies, pruning devDependencies via `pnpm --filter @trello/api deploy --prod --legacy --offline`, and running `node dist/server.js` as non-root user `node` with `HEALTHCHECK` on `/health/ready` and graceful `SIGTERM` handling.
* `mongo` (`mongo:8`): Persistent database volume (`mongo_data` in dev, `mongo_prod_data` in prod).

---

## Development Compose (`docker-compose.yml`)

Development Compose uses `.env` (binding `mongo` to `127.0.0.1:27017` for host-side tests/tooling and exposing the full app through `nginx` on `http://localhost`):

```bash
docker compose up -d --build
```

Stop (preserves `mongo_data` volume):

```bash
docker compose down
```

Logs:

```bash
docker compose logs -f
```

## Production-Like Compose (`docker-compose.prod.yml`)

Production Compose never loads a development `.env` automatically and enforces network isolation:

* `mongo` and `api` expose **no** host ports; `mongo` sits on `backend_internal` (`internal: true`), `api` and `web` sit on `proxy_internal` (`internal: true`), and only `nginx` binds host ports on `public`.
* `api` is pinned to `replicas: 1` while Socket.IO presence (`BoardPresenceRegistry`) and rate-limit stores remain in process memory.

Copy `.env.production.example` to `.env.production` with strong non-placeholder secrets and an explicit HTTPS `CORS_ORIGIN`, then validate and start:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production config
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

### Standalone MongoDB Transaction Limitation & Production Strategy

The bundled `mongo:8` Compose service runs as a **standalone** node. As implemented in `apps/api/src/database/transaction.ts`, multi-document write paths automatically fall back to `compensating_fallback` on standalone topologies and **do not** provide multi-document ACID transaction guarantees.

For production ACID multi-document transactions:

* Use a managed MongoDB replica set (e.g., MongoDB Atlas `mongodb+srv://...`) or a self-hosted 3-node / single-node initialized replica set (`--replSet rs0` + keyfile).
* Leave `MONGO_HOST` empty and supply the replica-set connection string via `MONGODB_URI`.

---

# Nginx

Nginx acts as the sole public reverse proxy in front of the static `web` (`:8080`) and `api` (`:4000`) containers:

```text
Internet
   │
   ▼
 Nginx (:80 / :443)
   │
   ├── /api/v1/     ──► api:4000
   ├── /api/*       ──► 404 JSON (never falls through to SPA)
   ├── /socket.io/  ──► api:4000 (HTTP/1.1 WebSocket + polling, proxy_buffering off, 3600s timeouts)
   └── /            ──► web:8080 (SPA static assets + history fallback)
```

### Configurations & Supported HTTPS/TLS Modes

Plain HTTP is **for local development only** (`infrastructure/nginx/nginx.conf`). Production authentication issues `Secure` refresh-token cookies (`NODE_ENV=production`) and requires HTTPS via one of two supported topologies:

1. **TLS Termination in Nginx (Default in `docker-compose.prod.yml`)**
   * Uses `infrastructure/nginx/nginx.prod.conf`: port `80` serves `/.well-known/acme-challenge/` (for Certbot/ACME HTTP-01 renewal) and redirects all other traffic (`301`) to `https://$host$request_uri`.
   * Port `443` terminates TLS 1.2/1.3 using certificates mounted at `/etc/nginx/certs/fullchain.pem` and `/etc/nginx/certs/privkey.pem` (from `NGINX_CERTS_DIR`, never committed to Git) and emits `Strict-Transport-Security: max-age=31536000; includeSubDomains` **only** on HTTPS responses.
   * Keep `TRUST_PROXY=1` and `ENABLE_HSTS=false` on the API container.
   * Renewal strategy: run Certbot/ACME or a secrets-manager sync on the host writing into `NGINX_CERTS_DIR`, followed by `docker compose -f docker-compose.prod.yml exec nginx nginx -s reload`.

2. **TLS Termination at an External Load Balancer / CDN**
   * Terminate TLS at a trusted cloud load balancer or CDN in front of Nginx, set `NGINX_CONF_FILE=./infrastructure/nginx/nginx.conf`, and forward `X-Forwarded-For` and `X-Forwarded-Proto: https`.
   * Set `TRUST_PROXY=2` (or an explicit trusted proxy IP/CIDR list) on the API so `express-rate-limit` and audit logs resolve the real client IP without trusting arbitrary client headers, and enable HSTS at the load balancer (or set `ENABLE_HSTS=true`).

### Proxy Limits & Security Headers

* `server_tokens off` and `client_max_body_size 2m` (matching Express's `1mb` JSON limit with safe headroom).
* `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin` on both dev and prod configs; `Strict-Transport-Security` strictly on HTTPS (`:443`) only.
* `map $http_upgrade $connection_upgrade` preserves HTTP/1.1 keep-alive for polling while upgrading WebSocket handshakes on `/socket.io/` with `proxy_buffering off`, `proxy_read_timeout 3600s`, and `proxy_send_timeout 3600s`.

---

# CI/CD

GitHub Actions automates validation, image publishing, and staging deployment across three dedicated workflows (with all third-party actions pinned to immutable 40-character commit SHAs):

```text
.github/workflows/
├── ci.yml              # PR & push validation (quality, live mongo:8, infra, Docker build & smoke)
├── publish-images.yml  # GHCR publishing on main & v*.*.* tags (SHA + branch/semver tags)
└── deploy-staging.yml  # Manual environment-gated staging deployment + automatic rollback
```

### 1. Continuous Integration (`.github/workflows/ci.yml`)

* **`quality`**: `pnpm format:check`, `pnpm lint`, `pnpm build`, `pnpm typecheck`, and `pnpm test`.
* **`mongo-integration`**: Boots `mongo:8` service and runs `RUN_LIVE_MONGO_TESTS=1 pnpm --filter @trello/api test`.
* **`infra-validate`**: Validates `docker-compose.yml`, `docker-compose.prod.yml` (against `.env.production.example`), and `nginx -t` across `web.nginx.conf`, `nginx.conf`, and `nginx.prod.conf` (using ephemeral self-signed certs).
* **`docker-smoke`** (`needs: [quality, infra-validate]`): Builds `api.Dockerfile` and `web.Dockerfile` with Buildx GHA caching, verifies non-root `node` UID and native `bcrypt` inside the `api` image, checks standalone `web` `/healthz`, boots `docker-compose.prod.yml` with TLS certs, and executes `scripts/smoke-container.mjs` (frontend, `/api/v1/health/ready`, signup/signin/refresh cookie rotation, org/board creation, and Socket.IO handshake over WSS).

### 2. Docker Image Publishing (`.github/workflows/publish-images.yml`)

* Runs **only** on `push` to `main`, `v*.*.*` tags, or `workflow_dispatch` (never on pull requests).
* Uses least-privilege permissions (`contents: read`, `packages: write`, `id-token: write`) and `GITHUB_TOKEN` to push `ghcr.io/<owner>/trello-api` and `ghcr.io/<owner>/trello-web`.
* Tags images with immutable `sha-<short>` tags alongside branch and semver tags, records exact `@sha256:` image digests in the workflow summary, scans pushed digests with pinned Trivy (`CRITICAL,HIGH`, failing on fixable CVEs), and signs pushed digests with pinned Cosign (`cosign sign --yes`). No runtime secrets are baked into image layers.

### 3. Staging & Production Deployment

* **Staging (`.github/workflows/deploy-staging.yml` & `.env.staging.example`)**:
  1. Provision a dedicated staging host, DNS record, CA-issued TLS certificates under `NGINX_CERTS_DIR`, and `.env.staging` (copied from `.env.staging.example` with staging-only secrets, dedicated `MONGO_DB=trello_staging`, and dedicated `CORS_ORIGIN`).
  2. Configure GitHub's `staging` environment secrets (`STAGING_HOST`, `STAGING_USER`, `STAGING_SSH_KEY`, `STAGING_SSH_KNOWN_HOSTS` — pinned host key instead of runtime `ssh-keyscan`, `STAGING_DEPLOY_PATH`, optional `STAGING_SSH_PORT` and `GHCR_READ_TOKEN`) and variable `STAGING_PUBLIC_URL`.
  3. Trigger `workflow_dispatch` with an explicit immutable `image_ref` (`sha-<short>`, semver tag, or `sha256:<64hex>`, rejecting `latest` or empty values).
  4. `scripts/deploy-staging.sh` logs into GHCR via `--password-stdin` (streamed over stdin, never CLI arguments), pulls `api`/`web`, rolls out with `--wait`, verifies `https://<staging-domain>/api/v1/health/ready` with full CA certificate verification (`curl -fsS`, never `-k`), persists `.env.staging.images` **only** after readiness passes, and automatically rolls back (`--wait`) to previous verified images on failure.
* **Production Promotion**: Promote only an immutable `@sha256:` digest or `sha-<short>`/semver tag already verified in CI and staging:
  1. Take and verify a MongoDB backup using `scripts/backup-mongo.sh`.
  2. On the production host (with `.env.production` and valid CA TLS certs under `NGINX_CERTS_DIR`), record current `API_IMAGE` / `WEB_IMAGE`, pull the target digest/tag (`docker compose -f docker-compose.prod.yml --env-file .env.production pull api web`), and roll out with `up -d --no-build --remove-orphans --wait`.
  3. Verify `https://<domain>/api/v1/health/ready` returns `{"database":"up"}` and test login + Socket.IO connectivity.
  4. **Rollback**: Re-export the previous `API_IMAGE` / `WEB_IMAGE` and run `docker compose -f docker-compose.prod.yml --env-file .env.production up -d --no-build --remove-orphans --wait` (never run `down -v`).

### 4. MongoDB Backup & Recovery

* **Persistent Volumes**: Development uses `mongo_data`; production/staging Compose uses `mongo_prod_data`. Never run `docker compose down -v` in staging/production.
* **Logical Backup (`scripts/backup-mongo.sh`)**:
  ```bash
  MONGO_ENV_FILE=.env.staging ./scripts/backup-mongo.sh ./backups
  # For replica-set staging/production deployments (`--oplog`):
  MONGO_ENV_FILE=.env.staging MONGO_USE_OPLOG=true ./scripts/backup-mongo.sh ./backups
  ```
  Sets `umask 077`, stores `0600` `.archive.gz` + `.sha256` checksum files, validates `gzip -t`, and keeps credentials out of container process argv via container env injection. Store encrypted copies off-host with lifecycle retention.
* **Isolated Restore Verification (`scripts/restore-mongo.sh`)**:
  Always restore into a separate verification database first (`restore-mongo.sh` refuses to overwrite active `MONGO_DB` unless `ALLOW_ACTIVE_DB_OVERWRITE=true`):
  ```bash
  MONGO_ENV_FILE=.env.staging ./scripts/restore-mongo.sh ./backups/backup-trello_staging-TIMESTAMP.archive.gz trello_staging_restore_verify
  ```
* **Pre-Migration / Destructive Ops**: Always take and verify a fresh backup before running schema migrations, index drops, or bulk cleanup scripts.

---

# Git Workflow

Recommended branch structure:

```text
main
│
└── production/startup-platform
        │
        ├── feature/auth
        ├── feature/boards
        ├── feature/cards
        └── feature/realtime
```

Create a feature branch:

```bash
git checkout -b feature/boards
```

Commit:

```bash
git add .
git commit -m "feat: add board module"
```

Push:

```bash
git push -u origin feature/boards
```

---

# Commit Convention

Recommended format:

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

The implementation tracker is the **source of truth for project progress**.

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

| Area                    | Status                                      |
| ----------------------- | ------------------------------------------- |
| Repository Foundation   | 🟢 Completed                                |
| Workspace Architecture  | 🟢 Completed                                |
| Shared Packages         | 🟢 Completed (phase-level report)           |
| API Foundation          | 🟢 Completed (phase-level report)           |
| Web Foundation          | 🟢 Completed (Phase 4 foundation; `SocketProvider` wired in Phase 15) |
| Backend Authentication  | 🔵 Verified (live API + MongoDB 8 verified) |
| Frontend Authentication | 🟡 Implemented; live browser-to-API/MongoDB verification pending |
| Authorization           | 🔵 Verified (live HTTP + MongoDB 8 verified; domain route/DB wiring in Phases 6–15) |
| Organizations           | 🔵 Verified (backend + live MongoDB 8 verified; frontend implemented with mocked tests) |
| Members                 | 🔵 Verified (backend + live MongoDB 8 verified; frontend implemented with mocked tests) |
| Boards                  | 🔵 Verified (backend + live MongoDB 8 verified; frontend implemented with mocked tests) |
| Lists                   | 🔵 Verified (backend + live MongoDB 8 + manual live browser E2E verified; automated CI E2E suite pending) |
| Cards                   | 🔵 Verified (backend + live MongoDB 8 + cross-phase + card activity + manual live browser E2E verified; CI E2E pending) |
| Comments                | 🔵 Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI E2E pending) |
| Labels                  | 🔵 Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI E2E pending) |
| Notifications           | 🔵 Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI E2E pending) |
| Activity                | 🔵 Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI E2E pending) |
| Real-Time Collaboration | 🔵 Verified (Socket.IO server, JWT/room authz, revocation eviction, presence, React Query sync, & two-user live browser E2E verified; CI E2E pending) |
| Automated Testing       | 🔵 Verified (unit, RTL, Supertest, Socket.IO, & live `mongo:8` CI workflow verified; interactive browser E2E verified) |
| Docker                  | 🔵 Phase 18 verified (multi-stage builds, non-root execution, `bcrypt` in-image runtime, Compose stack, and DB restart persistence verified) |
| Nginx                   | 🔵 Phase 19 verified (HTTP dev & TLS HTTPS prod configs, `nginx -t`, `Secure` cookies, HSTS, two-user WSS, & proxy trust verified) |
| CI/CD                   | 🟢 Phase 20 implemented (CI quality/MongoDB/Docker/Nginx workflows, GHCR publishing, staging deploy, & backup docs) |
| Production Readiness    | 🔵 Phase 21 verified (JWT socket refresh reconnect, socket event rate limits, `board:deleted` eviction, DB pool/index hardening, & realtime cache patching) |
| Observability (Initial) | 🔵 Phase 22 Initial verified (Pino structured logging, Nginx-to-API `X-Request-Id`, `prom-client` `/metrics`, & API/client `StructuredErrorTracker`) |
| Production Deployment   | 🟡 Readiness & runbooks documented; live staging/production host provisioning external to repo |

---

# Phase 0 — Project Foundation

## Repository

* [x] Initialize Git repository
* [x] Create GitHub repository
* [x] Configure `.gitignore`
* [x] Create root README
* [x] Establish development branch
* [x] Establish feature branch workflow

## Workspace

* [x] Create `apps/`
* [x] Create `apps/api`
* [x] Create `apps/web`
* [x] Create `packages/`
* [x] Create `packages/config`
* [x] Create `packages/types`
* [x] Create `packages/validation`
* [x] Create `docs/`
* [x] Create `infrastructure/`
* [x] Create `scripts/`

## Package Management

* [x] Configure pnpm workspace
* [x] Configure root package
* [x] Configure workspace scripts
* [x] Generate lockfile
* [x] Verify workspace installation

---

# Phase 1 — Shared Packages

> **Status:** Foundational shared-package work is reported complete. The remaining unchecked domain-specific contracts (for example, organization/board/list/card/comment and realtime types/schemas) are intentionally deferred until their corresponding feature phases require them.

## Config

* [x] Create config package
* [x] Environment validation
* [x] Development configuration
* [x] Production configuration
* [x] Configuration tests

## Types

* [x] Create types package
* [x] Common API types
* [x] Response types
* [x] Pagination types
* [x] Authentication types
* [ ] Additional domain types for future feature modules
* [ ] Realtime event types (planned with Phase 15)

## Validation

* [x] Create validation package
* [x] Shared Zod schema infrastructure
* [x] Authentication schemas
* [x] Organization schemas (wired and tested in Phase 6)
* [x] Board schemas (wired and tested in Phase 8)
* [x] List schemas (wired and tested in Phase 9)
* [ ] Card schemas (planned with Phase 10)
* [ ] Comment schemas (planned with Phase 11)
* [x] Validation tests

---

# Phase 2 — Backend Foundation

> **Status:** Backend foundation is reported complete at the phase level. The checklist below records the foundation capabilities included in that milestone. Database-backed behavior that was not exercised against a live MongoDB instance must still be treated as pending runtime verification.

* [x] Express application
* [x] Server entry point
* [x] Environment configuration
* [x] Database connection setup
* [x] Health endpoint
* [x] Error middleware
* [x] Not-found middleware
* [x] Rate limiting
* [x] CORS
* [x] Helmet
* [x] Logging
* [x] Database index definitions
* [x] Database seed infrastructure
* [x] API error utility
* [x] Async handler
* [x] Pagination utility
* [x] Graceful shutdown

---

# Phase 3 — Backend Authentication

> **Status:** Backend authentication implementation, automated checks, and live API + `mongo:8` runtime verification (indexes, TTL deletion, atomic concurrent refresh rotation, reuse detection, and logout invalidation) are complete. This phase covers backend authentication only; frontend browser-to-API acceptance checks remain part of Phase 4.

## User and Authentication Modules

* [x] User model and normalized identity fields
* [x] Unique email and username constraints/index definitions
* [x] Password hash excluded from default user queries
* [x] Sanitized user serialization
* [x] Registration
* [x] Login
* [x] Password hashing and verification with bcrypt
* [x] Dummy password verification for unknown email addresses
* [x] Access JWT signing and verification
* [x] Refresh JWT signing and verification
* [x] Separate access and refresh secrets
* [x] HS256 algorithm restriction
* [x] Token purpose, expiry, issuer/audience validation support
* [x] Refresh-token SHA-256 hash persistence implementation
* [x] Refresh-token rotation and token-family revocation implementation
* [x] Logout and refresh-cookie clearing
* [x] Authentication middleware and typed `req.user`
* [x] Authentication request validation
* [x] Authentication error handling
* [x] Authentication-specific rate limiting
* [x] Pino sensitive-field redaction

## Routes

* [x] `POST /api/v1/auth/register`
* [x] `POST /api/v1/auth/login`
* [x] `POST /api/v1/auth/refresh`
* [x] `POST /api/v1/auth/logout`
* [x] `GET /api/v1/auth/me`

## Automated Tests and Workspace Checks

* [x] Registration tests
* [x] Login tests
* [x] Invalid-credentials tests
* [x] JWT tests
* [x] Protected-route tests
* [x] Authentication and backend API test suite
* [x] `pnpm format:check`
* [x] `pnpm lint`
* [x] `pnpm build`
* [x] `pnpm typecheck`
* [x] `pnpm test`

## Runtime Verification Completed (Live API + MongoDB 8)

* [x] Run repository tests against a live MongoDB instance
* [x] Verify actual persistence and unique indexes in MongoDB
* [x] Verify TTL expiration behavior using MongoDB
* [x] Verify atomic refresh-token rotation under concurrent requests
* [x] Verify reuse detection and token-family revocation against MongoDB
* [x] Verify logout invalidation against MongoDB

> The latest automated test totals are: `@trello/config` — 7 passed; `@trello/validation` — 18 passed; `@trello/api` — 72 passed; `@trello/web` — 21 passed. Live verification was also executed against `apps/api` (`startServer`) and `mongo:8` (`trello-mongo`), including real MongoDB unique index enforcement, 45-second TTL deletion, concurrent refresh race protection, and Phase 5 authorization policies backed by MongoDB lookup adapters.

---

# Phase 4 — Frontend Foundation and Authentication Integration

> **Status:** Frontend foundation, routing, API client, and authentication UI/integration are implemented and covered by automated Vitest + React Testing Library tests (using mocked HTTP/auth responses). Socket.IO client wiring remains deferred to Phase 15, and end-to-end runtime verification against a live API + MongoDB instance remains pending.

## Frontend Foundation

* [x] React application structure
* [x] Vite configuration
* [x] TypeScript configuration
* [x] React Router
* [x] TanStack Query
* [x] Axios client
* [ ] Socket.IO client integration (connection/auth flow is part of the later realtime phase)
* [x] Auth provider
* [x] Query provider
* [ ] Socket provider (wire-up when realtime is implemented)
* [x] Application router
* [x] Shared UI components
* [x] Initial web smoke test
* [x] Complete Vitest configuration
* [x] React Testing Library configuration

## Authentication UI and Client Integration

* [x] Login page
* [x] Signup page
* [x] Login form
* [x] Signup form
* [x] Authentication state
* [x] Protected routes
* [x] Logout flow
* [x] Access-token handling
* [x] Refresh-cookie request handling (`withCredentials` and credentialed CORS)
* [x] Authentication error handling
* [x] Restore authenticated session using `/api/v1/auth/refresh` and `/api/v1/auth/me`
* [x] Frontend authentication tests

## Integration Acceptance Checks (Live API + MongoDB Runtime Pending)

* [ ] Register from the frontend against live API + MongoDB
* [ ] Log in from the frontend against live API + MongoDB
* [ ] Load the authenticated user on refresh/reload against live API + MongoDB
* [ ] Handle expired access tokens through refresh flow against live API + MongoDB
* [ ] Log out and confirm refresh session invalidation against live API + MongoDB
* [ ] Handle 401/validation/rate-limit responses cleanly against live API + MongoDB

---

---

# Phase 5 — Authorization

> **Status:** Authorization roles, permission matrices, resource-level policies, `AuthorizationService`, `assertAuthorizedContext` service-level guards, Express middleware, and automated unit/policy/middleware/integration tests are implemented using lookup repository ports and in-memory test fixtures. Concrete Mongoose repository implementations and domain HTTP route wiring are deferred to Phases 6–11.

## Roles

* [x] Organization roles
* [x] Board roles
* [x] Role hierarchy
* [x] Role documentation

## Permissions

* [x] Organization permissions
* [x] Member permissions
* [x] Board permissions
* [x] List permissions
* [x] Card permissions
* [x] Comment permissions

## Policies

* [x] Organization policy
* [x] Member policy
* [x] Board policy
* [x] List policy
* [x] Card policy
* [x] Comment policy

## Security

* [x] Permission service
* [x] Authorization middleware
* [x] Resource authorization
* [x] Membership checks
* [x] Ownership checks
* [x] IDOR protection

## Tests

* [x] Organization authorization
* [x] Member authorization
* [x] Board authorization
* [x] List authorization
* [x] Card authorization
* [x] Comment authorization
* [x] Cross-organization access tests
* [x] Cross-board access tests

---

# Phase 6 — Organizations

> **Status:** Backend organization CRUD, Mongoose models/indexes, transaction + standalone compensating consistency, Phase 5 `AuthorizationService` & middleware integration, automated unit/API tests, live MongoDB 8 integration tests, and frontend organization list/create/select/settings UI & Vitest tests are implemented. Live browser-to-API acceptance verification remains pending.

## Backend

* [x] Organization model
* [x] Create organization
* [x] List organizations
* [x] Get organization
* [x] Update organization
* [x] Delete organization
* [x] Organization validation
* [x] Organization authorization

## Frontend

* [x] Organization list
* [x] Organization creation
* [x] Organization dashboard
* [x] Organization settings
* [x] Organization switching

## Tests

* [x] Organization CRUD
* [x] Organization validation
* [x] Organization authorization

---

# Phase 7 — Members

> **Status:** Backend organization member CRUD, Mongoose populated DTO queries, atomic role/removal concurrency guards, Phase 5 `AuthorizationService` & middleware integration, automated unit/API tests, live MongoDB 8 integration tests, and frontend permission-aware member management UI & Vitest tests are implemented. Live browser-to-API acceptance verification remains pending.

## Backend

* [x] Membership model
* [x] Add member
* [x] List members
* [x] Get member
* [x] Update member role
* [x] Remove member
* [x] Membership authorization

## Frontend

* [x] Member list
* [x] Invite member
* [x] Remove member
* [x] Role management
* [x] Permission-aware UI

## Tests

* [x] Member CRUD
* [x] Role tests
* [x] Authorization tests

---

# Phase 8 — Boards

> **Status:** Backend board & board-membership CRUD, Mongoose models/indexes, transaction + standalone compensating consistency, Phase 5 `AuthorizationService` & middleware integration, automated unit/API tests, live MongoDB 8 integration tests, and frontend board dashboard, workspace (`/boards/:boardId`), header, sidebar, settings, and board member management UI & Vitest tests are implemented. Live browser-to-API acceptance verification remains pending.

## Backend

* [x] Board model
* [x] Create board
* [x] List boards
* [x] Get board
* [x] Update board
* [x] Delete board
* [x] Board membership
* [x] Board authorization

## Frontend

* [x] Board dashboard
* [x] Board creation
* [x] Board header
* [x] Board sidebar
* [x] Board settings
* [x] Board members
* [x] Permission-aware actions

## Tests

* [x] Board CRUD
* [x] Board membership
* [x] Board authorization

---

# Phase 9 — Lists

> Status update: Phase 9 is **Implemented and Verified (`🔵`)**. Lists integrate directly with Phase 5 `AuthorizationService` and Phase 8 Boards (`ListModel`, `MongooseListRepository` with two-phase reorder + standalone MongoDB compensating rollback and `TEMP_POSITION_OFFSET` concurrency isolation, `ListService` with board/org cascade cleanup, REST routes under `/api/v1/boards/:boardId/lists` and `/api/v1/lists`, frontend `features/lists/` workspace integrated into `BoardPage`, unit/integration/live MongoDB 8 tests, and manual live browser-to-API-to-MongoDB E2E checks on the updated `.lists-track` grid layout; automated browser E2E in CI remains pending).

## Backend

* [x] List model
* [x] Create list
* [x] Update list
* [x] Delete list
* [x] Reorder lists
* [x] List authorization

## Frontend

* [x] List component
* [x] Create list
* [x] Edit list
* [x] Delete list
* [x] Reorder lists

## Tests

* [x] List CRUD
* [x] List ordering
* [x] List authorization

---

# Phase 10 — Cards

> Status update: Phase 10 is **Implemented and Verified (`🔵`)** for core card workflows. Backend persistence (`CardModel`, `MongooseCardRepository` with two-phase `TEMP_POSITION_OFFSET` concurrency isolation, bounded retries, standalone MongoDB compensating rollback on cross-list and same-list moves, and list/board/organization/member cascades), Phase 5 `AuthorizationService` enforcement (`CARD_READ`, `CARD_CREATE`, `CARD_UPDATE`, `CARD_MOVE`, `CARD_DELETE`, plus `CARD_ASSIGN` on assignee edits), REST endpoints, frontend `features/cards/` workspace + modal editor integrated into `ListColumn`/`BoardListsCanvas`/`BoardPage`, automated Vitest/RTL/Supertest/live MongoDB 8 suites, and manual live browser-to-API-to-MongoDB E2E checks are verified. `Card activity` remains deferred to Phase 14, and automated CI browser E2E remains pending Phase 17.

## Backend

* [x] Card model
* [x] Create card
* [x] Get card
* [x] Update card
* [x] Delete card
* [x] Move card
* [x] Assign card
* [x] Card ordering
* [x] Card authorization

## Frontend

* [x] Card component
* [x] Card creation
* [x] Card editor
* [x] Card modal
* [x] Card movement
* [x] Card assignment
* [x] Card activity
* [x] Permission-aware actions

## Tests

* [x] Card CRUD
* [x] Card movement
* [x] Card assignment
* [x] Card authorization

---

# Phase 11 — Comments

> Status update: Phase 11 is **Implemented and Verified (`🔵`)**. Comments integrate with Phase 5 `authorizeComment` & `evaluateCommentPolicy` (author-only content edits, author or board-admin deletion moderation, viewer read-only blocking), card `commentCount` hydration, card move `listId` sync, card/list/board/org cascades, `CardCommentsSection` inside `CardDetailModal`, Supertest + live MongoDB 8 + RTL tests, and manual live browser E2E verification.

## Backend

* [x] Comment model
* [x] Create comment
* [x] List comments
* [x] Update comment
* [x] Delete comment
* [x] Comment authorization

## Frontend

* [x] Comment list
* [x] Comment editor
* [x] Create comment
* [x] Edit comment
* [x] Delete comment

## Tests

* [x] Comment CRUD
* [x] Comment ownership
* [x] Comment authorization

---

# Phase 12 — Labels

> Status update: Phase 12 is **Implemented and Verified (`🔵`)**. Labels enforce case-insensitive unique `{ boardId, normalizedName }` constraints on MongoDB 8, cross-board label IDOR guards, atomic/compensated `$pull` detachment on deletion, `CardDetailDto.labels` hydration, board-wide label filtering & chips (`BoardLabelsManager`, `CardLabelPicker`, `CardItem`), Supertest + live MongoDB 8 + RTL tests, and manual live browser E2E verification.

* [x] Label model
* [x] Create label
* [x] Update label
* [x] Delete label
* [x] Assign label
* [x] Remove label
* [x] Label UI
* [x] Label authorization
* [x] Label tests

---

# Phase 13 — Activity

> Status update: Phase 13 is **Implemented and Verified (`🔵`)**. `ActivityModel` and `MongooseActivityRepository` persist structured domain events emitted from Members, Boards, Lists, Cards, Comments, and Labels (`onDomainEvent` hooks via `domain-events.ts`), expose Phase 5 authorized organization/board/card activity feeds, render inside `DashboardPage` (`Workspace activity`), `BoardPage` (`Board activity` tab), and `CardDetailModal` (`Card activity`), and are covered by Supertest, live MongoDB 8, RTL, and manual live browser E2E checks.

## Backend

* [x] Activity model
* [x] Activity service
* [x] Activity creation
* [x] Activity retrieval
* [x] Activity authorization

## Activity Events

* [x] Board created
* [x] Board updated
* [x] List created
* [x] List updated
* [x] Card created
* [x] Card updated
* [x] Card moved
* [x] Card assigned
* [x] Comment created
* [x] Member added
* [x] Member removed

## Frontend

* [x] Activity feed
* [x] Card activity
* [x] Activity formatting

---

# Phase 14 — Notifications

> Status update: Phase 14 is **Implemented and Verified (`🔵`)**. `NotificationModel`, `MongooseNotificationRepository`, and `NotificationService` dispatch deduplicated, self-suppressed notifications on organization/board member additions, card assignments, card comments, and card moves, enforce strict `recipientId === actor.id` ownership checks (`403`/`404`), power the header `NotificationBellMenu` (unread badge, unread-only filter, mark read / mark all read / delete), and are verified by Supertest, live MongoDB 8, RTL, and manual live browser E2E checks.

## Backend

* [x] Notification model
* [x] Notification service
* [x] Create notification
* [x] List notifications
* [x] Mark as read
* [x] Delete notification

## Frontend

* [x] Notification center
* [x] Notification badge
* [x] Notification list
* [x] Read/unread state

## Tests

* [x] Notification tests
* [x] Notification authorization

---

# Phase 15 — Real-Time Collaboration

> Status update: Phase 15 is **Implemented and Verified (`🔵`)**. `createRealtimeServer` attaches Socket.IO to the Node HTTP server with strict JWT handshake verification (`AuthService.verifyAccessToken`), Phase 5 room authorization on `board:join` / `organization:join`, user rooms (`user:${userId}`), Zod socket payload validation, typed domain emitters across Members/Boards/Lists/Cards/Comments/Labels/Activity/Notifications via `RealtimeGateway`, immediate socket room eviction upon board/organization member removal, in-memory board presence tracking, frontend `SocketProvider` + `BoardPresenceBar` React Query synchronization, Socket.IO integration tests (`realtime.integration.test.ts`), RTL tests (`RealtimeCollaboration.test.tsx`), and two-tab simultaneous live browser verification.

## Socket Server

* [x] Socket.IO server
* [x] Socket authentication
* [x] Socket authorization
* [x] Connection handling
* [x] Disconnection handling

## Rooms

* [x] Board rooms
* [x] Organization rooms
* [x] User rooms
* [x] Room authorization

## Events

* [x] Board events
* [x] List events
* [x] Card events
* [x] Comment events
* [x] Notification events
* [x] Presence events

## Emitters

* [x] Board emitter
* [x] Card emitter
* [x] Notification emitter
* [x] Activity emitter

## Frontend

* [x] Socket connection
* [x] Reconnection
* [x] Event subscriptions
* [x] Event cleanup
* [x] Realtime board updates
* [x] Realtime card updates
* [x] Realtime comments
* [x] Realtime notifications
* [x] Presence indicators

## Tests

* [x] Socket authentication
* [x] Room authorization
* [x] Board events
* [x] Card events
* [x] Presence
* [x] Realtime notifications
* [x] Presence indicators

---

# Phase 16 — Frontend UX

> Status update: Phase 16 is **Implemented and Verified (`🔵`)**. Includes responsive desktop and mobile layouts, `ToastProvider` notifications (wired into live incoming notifications and error rollbacks), accessible `CardDetailModal` & `NotificationBellMenu` (`Escape` and outside-click dismissal), HTML5 card & list drag-and-drop, permission-aware controls, optimistic updates with rollback (`useBoardLists`, `useBoardCards`, `useNotifications`), RTL tests (`FrontendUX.test.tsx`), and live browser verification.

* [x] Dashboard
* [x] Responsive layout
* [x] Loading states
* [x] Error states
* [x] Empty states
* [x] Form validation
* [x] Toast notifications
* [x] Modal system
* [x] Dropdown system
* [x] Drag-and-drop
* [x] Keyboard accessibility
* [x] Mobile responsiveness
* [x] Permission-aware UI
* [x] Optimistic updates

---

# Phase 17 — Testing

> Status update: Phase 17 is **Implemented and Verified (`🔵`)**. Automated test coverage spans workspace utility/validation unit suites, mocked in-memory Supertest & Socket.IO integration suites, Phase 5 authorization/IDOR/isolation suites, React Testing Library frontend UX & domain suites, and a dedicated live `mongo:8` CI job (`mongo-integration` in `.github/workflows/ci.yml`), complemented by interactive multi-user browser E2E verification.

## Unit

* [x] Utility tests
* [x] Service tests
* [x] Policy tests
* [x] Validation tests

## Integration

* [x] Authentication API
* [x] Organization API
* [x] Member API
* [x] Board API
* [x] List API
* [x] Card API
* [x] Comment API
* [x] Notification API

## Authorization

* [x] Role tests
* [x] Permission tests
* [x] Ownership tests
* [x] Cross-organization tests
* [x] Cross-board tests
* [x] IDOR tests
* [x] Unauthorized mutation tests

## Realtime

* [x] Socket authentication
* [x] Room access
* [x] Event delivery
* [x] Reconnection
* [x] Presence

## Frontend

* [x] Component tests
* [x] Form tests
* [x] Authentication tests
* [x] Permission UI tests
* [x] Board interaction tests
* [x] Card interaction tests

---

# Phase 18 — Docker

## Backend

* [x] Backend Dockerfile (`infrastructure/docker/api.Dockerfile`, multi-stage, pruned prod deps, non-root `node` user, `HEALTHCHECK`, `SIGTERM` handling)
* [x] Production build & `pnpm deploy --prod --legacy --offline` bundle verified
* [x] Production container runtime & native `bcrypt` smoke test inside built image (`trello-api` UID `1000`, `bcrypt.musl.node` hash/compare verified)
* [x] Unified environment configuration (`MONGODB_URI` / `MONGO_HOST`, `TRUST_PROXY`, `ENABLE_HSTS`)

## Frontend

* [x] Frontend Dockerfile (`infrastructure/docker/web.Dockerfile`, non-root `nginx` on `alpine:3.25`, Vite build-time args)
* [x] Production build
* [x] Static asset serving (`infrastructure/docker/web.nginx.conf`)

## Database

* [x] MongoDB container (`mongo:8` + authenticated healthcheck)
* [x] Persistent volume (`mongo_data` / `mongo_prod_data`)
* [x] Database configuration & standalone transaction limitations documented

## Compose

* [x] Separate development (`docker-compose.yml`) and production-like (`docker-compose.prod.yml`) Compose configurations
* [x] Frontend static service (`web`), Backend service (`api`, 1 replica), Reverse proxy (`nginx`), MongoDB service (`mongo`)
* [x] Internal network isolation (`backend_internal`, `proxy_internal`, `public`) with no public `mongo`/`api` ports in prod
* [x] Explicit environment configuration (`.env.production.example`)
* [x] Health checks (`docker compose config` validated; live `mongo`, `api`, `web`, and `nginx` container health & restart persistence verified)

---

# Phase 19 — Nginx

* [x] Nginx configuration (`infrastructure/nginx/nginx.conf` for dev HTTP, `infrastructure/nginx/nginx.prod.conf` for prod HTTPS)
* [x] Frontend proxy (`/` -> `web:8080`, SPA fallback isolated from `/api/` and `/socket.io/`)
* [x] API proxy (`/api/v1/` -> `api:4000`, `/api/*` returning `404` JSON, `client_max_body_size 2m`)
* [x] Socket.IO proxy (`/socket.io/` with `proxy_buffering off`, `3600s` timeouts, `map $http_upgrade $connection_upgrade`)
* [x] WebSocket support (verified two-user WSS collaboration, presence updates, and disconnect events through Nginx)
* [x] Compression (`gzip` + `gzip_vary on` across HTML/CSS/JS/JSON/SVG)
* [x] Security headers (`server_tokens off`, `nosniff`, `SAMEORIGIN`, `Referrer-Policy`, HTTPS-only HSTS)
* [x] Production routing (`TRUST_PROXY` forwarding & anti-spoofing rate limit verified; `api`/`mongo` ports unexposed)
* [x] HTTPS/TLS (HTTP->HTTPS redirect, TLS 1.2/1.3 cert mounting, `Secure` refresh cookie rotation verified)

---

# Phase 20 — CI/CD

## Continuous Integration

* [x] GitHub Actions setup (`.github/workflows/ci.yml` with pinned SHA actions & `concurrency`)
* [x] Dependency installation (`pnpm install --frozen-lockfile`)
* [x] Type checking (`pnpm typecheck`)
* [x] Linting (`pnpm lint`)
* [x] Formatting check (`pnpm format:check`)
* [x] Unit tests (`pnpm test`)
* [x] Integration tests (`mongo:8` service + `RUN_LIVE_MONGO_TESTS=1`)
* [x] Build verification (`pnpm build`)

## Docker

* [x] Backend image build (`infrastructure/docker/api.Dockerfile` in `docker-smoke`)
* [x] Frontend image build (`infrastructure/docker/web.Dockerfile` in `docker-smoke`)
* [x] Image validation (`nginx -t`, `docker compose config`, in-image `bcrypt`, `scripts/smoke-container.mjs`)
* [x] Container registry (`.github/workflows/publish-images.yml` pushing immutable SHA/semver tags to GHCR)

## Deployment

* [x] Deployment environment (`staging` environment workflow + production promotion guide)
* [x] Environment secrets (documented GitHub Environment secrets & `.env.production.example`)
* [x] Deployment workflow (`.github/workflows/deploy-staging.yml` + `scripts/deploy-staging.sh`)
* [x] Health verification (`/api/v1/health/ready` polling in deploy script)
* [x] Rollback strategy (automatic rollback in `deploy-staging.sh` + documented manual rollback & MongoDB backup/restore)

---

# Phase 21 — Production Readiness

> **Status:** Phase 21 is **Implemented and Verified (`🔵`)** across codebase hardening, automated tests, and container/Nginx config checks. Live staging/production host provisioning remains gated by the Production Launch Checklist below.

## Security

* [x] Secure JWT configuration (`@trello/config` distinct >=32-char prod secrets, `HS256`, `iss`/`aud`)
* [x] Password hashing (`BcryptPasswordService`, prod `BCRYPT_SALT_ROUNDS >= 10`, timing-safe dummy verify, Alpine native `bcrypt`)
* [x] Input validation (`@trello/validation` Zod schemas across HTTP & Socket.IO payloads)
* [x] Authorization enforcement (Phase 5 `AuthorizationService`, resource policies, and middleware)
* [x] Rate limiting (`express-rate-limit` env-configurable API/auth/telemetry limiters, `TRUST_PROXY`, & per-socket event sliding-window limiters)
* [x] CORS restrictions (explicit origin validation, no wildcard/prod `localhost`)
* [x] Helmet (`helmet` + Nginx `Permissions-Policy`, `nosniff`, `SAMEORIGIN`, HTTPS-only HSTS)
* [x] Secure cookies where applicable (`httpOnly`, `sameSite: 'lax'`, `secure: config.isProduction`)
* [x] Secret management (`.gitignore`, non-placeholder prod validation, Pino/URI redaction)
* [x] Production error handling (`normalizeError`, sanitized `ApiErrorResponse`, `ErrorBoundary`)
* [x] IDOR protection (cross-org/cross-board policy & integration test coverage)
* [x] Socket authorization (JWT handshake auth, room authz, member-removal & `board:deleted` room eviction)

## Reliability

* [x] Graceful shutdown (`SIGTERM`/`SIGINT`/fatal handlers, 10s HTTP drain, Socket.IO & DB close)
* [x] Database connection handling (`connectDatabase` pool/socket timeouts, lifecycle logging, credential redaction)
* [x] Health checks (`/health`, `/health/ready`, `/api/v1/health`, `/api/v1/health/ready`, `/healthz`, `/nginx-health`)
* [x] Error logging (Pino + `StructuredErrorTracker` fingerprinted exception logging)
* [x] Request logging (`pino-http` with sanitized headers/query URLs & `X-Request-Id`)
* [x] Realtime reconnection (`SocketProvider` refreshes expired JWT via `refreshSessionToken()` on auth `connect_error` and re-joins rooms)
* [x] Failure handling (standalone MongoDB compensating writes, non-fatal domain-event warnings, optimistic UI rollbacks)

## Performance

* [x] Database indexes (compound, unique, and TTL indexes across all 10 Mongoose models)
* [x] Pagination (`buildPaginationMeta` across all paginated list endpoints)
* [x] Query optimization (`.lean()` projections and parallel `find` + `countDocuments`)
* [x] API optimization (Nginx gzip compression, Express payload bounds, normalized route labels)
* [x] Frontend caching (TanStack Query `staleTime: 60_000`, `immutable` `/assets/` + `no-cache` `index.html`)
* [x] Realtime event optimization (`SocketProvider` direct `setQueryData` cache patching & self-echo invalidation skip)

---

# Phase 22 — Observability

Initial:

* [x] Structured logging (`createLogger` Pino JSON + `REDACTED_LOG_PATHS`)
* [x] Request IDs (`createRequestIdMiddleware` + Nginx `$effective_request_id` + Socket.IO `requestId` correlation)
* [x] Error tracking (`StructuredErrorTracker`, fingerprinted error logs, optional webhook sink, & `POST /api/v1/telemetry/errors` wired to `ErrorBoundary` and global listeners)
* [x] Health endpoint (`/health`, `/health/ready` updating `trello_db_ready` gauge)
* [x] Application metrics (`prom-client` `AppMetrics` exposing HTTP throughput/latency, active Socket.IO connections/events, DB readiness, rate limits, & error counters on internal `/metrics` and optional Bearer-protected `/api/v1/metrics`)

Future:

* [ ] OpenTelemetry
* [ ] Prometheus
* [ ] Grafana
* [ ] Distributed tracing

---

# Definition of Done

A task should not be marked complete merely because the code compiles. For infrastructure-dependent behavior, include verification in the actual target runtime (for example, MongoDB-backed repository tests rather than only in-memory tests).

A task is complete when applicable:

```text
Implementation
     │
     ├── Validation
     ├── Authorization
     ├── API
     ├── Frontend
     ├── Tests
     ├── Error Handling
     └── Documentation
```

Before marking a task complete:

* [ ] Implementation finished
* [ ] Architecture followed
* [ ] TypeScript passes
* [ ] ESLint passes
* [ ] Tests pass
* [ ] Validation implemented
* [ ] Authorization implemented where required
* [ ] Error handling implemented
* [ ] Documentation updated
* [ ] Changes committed
* [ ] CI checks pass

---

# Feature Completion Criteria

A feature should be considered **Completed** only when its required backend, frontend, validation, authorization, tests, and documentation are implemented.

A feature should be considered **Verified** after it has been tested successfully in the intended environment.

```text
⬜ Not Started
      ↓
🟡 In Progress
      ↓
🟢 Completed
      ↓
🔵 Verified
```

---

# Current Implementation Log

| Date       | Phase        | Change                                                 | Status |
| ---------- | ------------ | ------------------------------------------------------ | ------ |
| 2026-09-14 | Foundation   | Established production-oriented workspace architecture | 🟢     |
| 2026-09-14 | Testing      | Added initial web smoke test                           | 🟢     |
| 2026-09-14 | Architecture | Established feature-based modular monolith             | 🟢     |
| 2026-09-14 | Architecture | Defined RBAC and resource-level authorization          | 🟢     |
| 2026-12-03 | Phase 0      | Stabilized composite TS, ESLint, env, and Docker/Nginx | 🟢     |
| 2026-12-04 | Phase 3      | Implemented backend authentication system and automated tests | 🟢     |
| 2026-12-04 | Verification | Recorded live MongoDB repository/TTL/concurrency checks as pending | 🟡 |
| 2026-12-04 | Phase 4      | Implemented frontend foundation, routing, API client, auth UI, and tests | 🟢 |
| 2026-12-04 | Verification | Recorded live browser-to-API/MongoDB auth acceptance checks as pending | 🟡 |
| 2026-12-04 | Phase 5      | Implemented RBAC roles, permissions, resource policies, authorization service, middleware, and tests | 🟢 |
| 2026-12-04 | Verification | Verified backend authentication, MongoDB indexes/TTL/concurrency, and Phase 5 authorization against live HTTP API + MongoDB 8 | 🔵 |
| 2026-12-04 | Phase 6      | Implemented Organizations vertical feature (Mongoose models/repos, transaction + compensating fallback, Phase 5 authz wiring, frontend UI, and tests) | 🟢 |
| 2026-12-04 | Verification | Verified Organizations CRUD, concurrent slug uniqueness, isolation, and cleanup against live MongoDB 8 | 🔵 |
| 2026-12-04 | Phase 7      | Implemented Organization Members vertical feature (paginated member queries, atomic role/removal concurrency guards, Phase 5 authz enforcement, frontend member management UI, and tests) | 🟢 |
| 2026-12-04 | Verification | Verified Organization Members CRUD, unique membership index under concurrency, role protection, and access revocation against live MongoDB 8 | 🔵 |
| 2026-12-04 | Phase 8      | Implemented Boards & Board Members vertical feature (Mongoose models/repos, transaction + compensating fallback, Phase 5 authz enforcement, org/member cleanup cascades, frontend board dashboard/workspace/settings/members UI, and tests) | 🟢 |
| 2026-12-04 | Verification | Verified Boards CRUD, archive/search filtering, unique board-member index under concurrency, role/viewer guards, and cascade cleanup against live MongoDB 8 | 🔵 |
| 2026-12-04 | Phase 9      | Implemented Lists vertical feature (Mongoose model/repo with two-phase reorder + standalone MongoDB compensating rollback, Phase 5 authz reuse, board/org deletion cascades, frontend `BoardListsCanvas` UI, and tests) | 🟢 |
| 2026-12-04 | Verification | Verified Lists CRUD, two-phase reorder, standalone MongoDB rollback/concurrency guards, viewer/org-removal guards, and manual live browser-to-API-to-MongoDB E2E flow on updated `.lists-track` UI (no CI browser E2E runner yet) | 🔵 |
| 2026-12-04 | Phase 10     | Implemented Cards vertical feature (`CardModel`, `MongooseCardRepository` with two-phase same-list/cross-list moves & rollback guards, `CardService`/routes reusing Phase 5 authz + list/board/org/member cascades, frontend `features/cards/` + `CardDetailModal`, RTL + integration suites) | 🟢 |
| 2026-12-04 | Verification | Verified Cards CRUD, two-phase ordering, cross-list move rollback & barrier concurrency tests, cascades, viewer/assignee guards against live MongoDB 8, and manual live browser-to-API-to-MongoDB E2E flow (automated CI browser E2E pending) | 🔵 |
| 2026-12-04 | Phase 11–12  | Sprint A fast-track: implemented Comments (`CommentModel`, `MongooseCommentRepository`, author/admin policy wiring, card move/delete cascades, `CardCommentsSection`) and Labels (`LabelModel` with unique per-board normalized name, `$pull` detach cascade, cross-board IDOR guards, `BoardLabelsManager`, `CardLabelPicker`, card chips & filtering) | 🟢 |
| 2026-12-04 | Verification | Verified Comments & Labels HTTP/authz/cascade suites, live MongoDB 8 concurrent uniqueness/detachment/failure-injection checks, frontend RTL suites, and manual live browser-to-API-to-MongoDB E2E flow | 🔵 |
| 2026-12-04 | Phase 13–14  | Sprint B fast-track: implemented Activity (`ActivityModel`, `MongooseActivityRepository`, domain event emission across Members/Boards/Lists/Cards/Comments/Labels, org/board/card activity feeds) and Notifications (`NotificationModel`, `MongooseNotificationRepository`, strict `recipientId === actor.id` ownership guards, self-suppression & recipient deduplication, `NotificationBellMenu` popover & badge) | 🟢 |
| 2026-12-04 | Verification | Verified Activity & Notifications HTTP/authz/cascade/ownership suites against live MongoDB 8, RTL suites (`ActivityNotifications.test.tsx`), and two-user manual live browser-to-API-to-MongoDB E2E flows across desktop and `390x844` mobile viewports | 🔵 |
| 2026-12-04 | Phase 15     | Sprint C fast-track: implemented Real-Time Collaboration (`createRealtimeServer`, JWT socket auth, Phase 5 room authz, `BoardPresenceRegistry`, `RealtimeGateway`, immediate revocation room eviction, `SocketProvider`, `BoardPresenceBar`, React Query cache sync) | 🟢 |
| 2026-12-04 | Verification | Verified Socket.IO handshake auth, room authz, live broadcasts, presence lifecycle, and eviction tests (`realtime.integration.test.ts`), RTL socket tests (`RealtimeCollaboration.test.tsx`), and simultaneous two-user live browser E2E sync on `http://localhost:5173` | 🔵 |
| 2026-12-04 | Phase 16–17  | Sprint D fast-track: implemented `ToastProvider` + realtime notification toasts, `Escape`/outside-click accessibility, HTML5 card drag-and-drop, optimistic list/card/notification updates with rollback, utility/UX unit suites (`utils.test.ts`, `FrontendUX.test.tsx`), and CI `mongo:8` integration job | 🟢 |
| 2026-12-04 | Verification | Verified Sprint D full workspace suites with live MongoDB 8 and interactive live browser UX checks (card drag-and-drop persistence, `Escape` closing, and live toast notifications) | 🔵 |
| 2026-12-05 | Phase 18–20  | Sprint E: unified `@trello/config` DB/`TRUST_PROXY`/`ENABLE_HSTS` validation, pruned non-root `api.Dockerfile` & standalone `web.Dockerfile`, separated dev/prod Compose with internal networks, added HTTP & TLS `nginx.prod.conf`, pinned GHCR/CI/staging workflows, & documented backup/rollback | 🟢 |
| 2026-12-05 | Verification | Verified live Docker builds, in-image `bcrypt`, dev/prod Compose stacks, HTTPS `Secure` cookies, HSTS, two-user WSS collaboration, proxy trust anti-spoofing, and DB restart persistence | 🔵 |
| 2026-12-05 | Phase 21–22  | Sprint F: added `prom-client` `/metrics` + Bearer-protected `/api/v1/metrics`, `StructuredErrorTracker` + `/api/v1/telemetry/errors` + frontend `ErrorBoundary`/global error reporting, `SocketProvider` expired-JWT refresh reconnect + direct cache patching, per-socket event rate limiting & `board:deleted` room eviction, configurable DB pool/rate limits, & Nginx `X-Request-Id` + `Permissions-Policy` | 🟢 |
| 2026-12-05 | Verification | Verified Phase 21 & Phase 22 Initial across workspace `build`, `typecheck`, `lint`, unit/integration/observability/RTL suites, `docker compose config`, and `nginx -t` | 🔵 |
| 2026-12-05 | Sprint G (G1)| Verified all 8 `*.mongo.integration.test.ts` suites + `card.model.test.ts` live block (`152/152` API tests, `0` skipped) against `mongo:8` (`8.3.17` standalone) and added `ActivityModel`/`NotificationModel` cleanup to 5 Mongo integration suites | 🔵 |
| 2026-12-05 | Sprint G (G3 Pre-G2) | Hardened `ERROR_TRACKING_WEBHOOK_URL` against SSRF/DNS rebinding/redirects, capped `POST /api/v1/telemetry/errors` at `16kb` with client & server secret scrubbing, wired `MONGO_MAX_POOL_SIZE`/rate-limit/observability env vars into `docker-compose.prod.yml`, and added `HTTP_RATE_LIMIT_*` compatibility | 🟢 |
| 2026-12-05 | Verification | Sprint G (G2): Verified `docker-compose.prod.yml` multi-container build/startup/healthchecks, non-root `api` (`uid=1000`) & `web` (`uid=101`), HTTP->HTTPS redirect, Nginx security headers/`$effective_request_id`/`2m` body cap, full Auth/Org/Board/List/Card/Socket.IO-over-WSS workflows, MongoDB volume persistence across API & Mongo recreations, outage recovery (`503`->`200`), graceful `SIGTERM` exit `0`, `/metrics` network isolation & `METRICS_ENABLED=false`, `HTTP_RATE_LIMIT_*` precedence, & full `RUN_LIVE_MONGO_TESTS=1` suite (`234/234` passed) using local self-signed SAN TLS certificates (staging CA/DNS provisioning pending G4) | 🔵 |
| 2026-12-05 | Sprint G (G3) | Completed Sprint G3 security & operational audit: scoped org activity feeds & Socket.IO `organization:*` broadcasts against cross-board leaks, added `organization:deleted` room eviction + board-member assignee/notification cleanup, added `authRateLimiter` + family revocation on `/logout`, hardened telemetry `16kb` pre-checks & client webhook throttling, masked non-operational 5xx messages, capped unbounded ID arrays, tightened SSRF IPv6 checks, normalized HTTP metric method/route labels, added Nginx CSP + method allowlists + Compose resource/grace hardening, updated vulnerable dependencies within SemVer ranges (`1` browser-only `ws` transitive advisory remaining on `pnpm audit --prod`), & verified `240/240` workspace/live MongoDB 8 tests | 🔵 |
| 2026-12-05 | Sprint G (G4 Prep) | Completed Sprint G4 staging preparation & local replica-set/recovery verification: added `.env.staging.example`, `scripts/backup-mongo.sh`, and `scripts/restore-mongo.sh`; hardened `deploy-staging.yml` (`STAGING_SSH_KNOWN_HOSTS`, `sha256:` image digest support) & `publish-images.yml` (Trivy + Cosign + digest summary); fixed cross-list `moveCard` ACID transaction compaction ordering uncovered on live MongoDB 8 `rs0`; and verified `--oplog` backup/isolated restore + rollback logic cleanly (live remote staging deploy blocked pending host, DNS, CA TLS, and GitHub `staging` credentials) | 🟡 |
| 2026-12-06 | Frontend UI Refresh | Completed full SaaS UI/UX redesign on `feat/frontend-ui-refresh`: light/dark theme tokens + CSP-safe `theme-init.js` + self-hosted `@fontsource-variable/inter`; shared UI primitives (`Avatar`, `Badge`, `Breadcrumbs`, `Checkbox`, `ConfirmationDialog`, `Dialog`, `Drawer`, `DropdownMenu`, `EmptyState`, `ErrorState`, `IconButton`, `Pagination`, `SearchInput`, `Select`, `Skeleton`, `StatCard`, `Tabs`, `Textarea`); collapsible sidebar + mobile drawer `AppLayout`; split-screen Auth; redesigned `DashboardPage`, `WorkspacePage` (`/workspaces/:workspaceId`), `BoardsDirectoryPage` (`/boards`), horizontal Kanban `BoardPage` with search/assignee/label filters & `@dnd-kit` + HTML5 DnD, 2-column `CardDetailModal` (`?cardId=` deep-linking), `MembersPage` (`/members`), `NotificationsPage` (`/notifications`), grouped `ActivityPage` (`/activity`), `SearchPage` (`/search`), `SettingsPage` (`/settings`), and `organization:deleted` Socket.IO handling. Added `lucide-react`, `@fontsource-variable/inter`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`. Preserved all existing auth/API/RBAC/realtime contracts; backend-unsupported features (OAuth, forgot/reset password, checklists, attachments, account profile/password edits, billing, cross-board card search) are intentionally omitted or scoped with explicit UI notices. Verified with Prettier, `tsc`, ESLint, `53` RTL tests (`17` files), and Vite production build (live browser visual E2E pending Playwright/live stack run). | 🟢 |

Update this table whenever a major architectural or implementation milestone is completed.

---

# Current Development Focus

Phases 3–17 (Auth, Authorization, Organizations, Members, Boards, Lists, Cards, Comments, Labels, Activity, Notifications, Real-Time Collaboration, Frontend UX, and Testing/CI) are implemented and verified across Vitest/Supertest/RTL/Socket.IO suites and live `mongo:8` runs. The final milestone is **Sprint E: Phases 18–20 (Docker, Nginx & Production Deployment Readiness)**.

```text
Current Focus
│
├── Phase 3 — Backend Authentication
│   └── Verified against live API + MongoDB 8
│
├── Phase 4 — Frontend Foundation & Authentication Integration
│   └── Implemented; dedicated live browser-to-API/MongoDB acceptance checks remain
│
├── Phase 5 — Authorization
│   └── Verified against live HTTP API + MongoDB 8 (Phases 6–15 wired)
│
├── Phase 6 — Organizations
│   └── Backend + live MongoDB 8 verified; frontend implemented (dedicated live browser E2E pending)
│
├── Phase 7 — Members
│   └── Backend + live MongoDB 8 verified; frontend implemented (dedicated live browser E2E pending)
│
├── Phase 8 — Boards
│   └── Backend + live MongoDB 8 verified; frontend implemented (dedicated live browser E2E pending)
│
├── Phase 9 — Lists
│   └── Verified (backend + live MongoDB 8 + manual live browser E2E verified; automated CI browser E2E pending)
│
├── Phase 10 — Cards
│   └── Verified (backend + live MongoDB 8 + cross-phase + card activity + manual live browser E2E verified; CI browser E2E pending)
│
├── Phase 11 — Comments
│   └── Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI browser E2E pending)
│
├── Phase 12 — Labels
│   └── Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI browser E2E pending)
│
├── Phase 13 — Activity
│   └── Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI E2E pending)
│
├── Phase 14 — Notifications
│   └── Verified (backend + live MongoDB 8 + RTL + manual live browser E2E verified; CI E2E pending)
│
├── Phase 15 — Real-Time Collaboration
│   └── Verified (Socket.IO auth/rooms/emitters/presence/eviction + RTL + two-user live browser E2E verified)
│
├── Phase 16 — Frontend UX
│   └── Verified (toasts, Escape/outside-click a11y, card/list drag-and-drop, optimistic rollback, & browser UX verified)
│
├── Phase 17 — Automated Testing & CI
│   └── Verified (unit, policy, Supertest, Socket.IO, RTL, & live `mongo:8` CI workflow verified)
│
└── Sprint G: Staging, Production Verification & Launch Readiness
    ├── G1: Live MongoDB 8 integration verification (8/8 Mongo integration suites + full workspace checks passed)
    ├── G3 Pre-G2: Webhook SSRF/DNS-rebinding protection, 16KB telemetry limit + secret scrubbing, HTTP_RATE_LIMIT_* precedence, & prod Compose env wiring verified
    ├── G2: Production Docker Compose smoke test (container build/health, HTTPS/WSS E2E, Mongo persistence, outage recovery, SIGTERM shutdown, & `RUN_LIVE_MONGO_TESTS=1` `234/234` passed; local self-signed SAN TLS used pending G4 CA/DNS)
    ├── G3: Comprehensive security & operational audit + targeted hardening (cross-board activity/Socket isolation, board-member cleanup, logout throttling & family revocation, CSP/method/Compose/metrics/SSRF hardening, SemVer dependency updates, & `240/240` live tests passed)
    ├── G4 (prep verified, remote blocked): Dedicated `.env.staging.example`, pinned `STAGING_SSH_KNOWN_HOSTS`, Trivy/Cosign/digest publishing, `backup-mongo.sh`/`restore-mongo.sh`, `moveCard` rs0 transaction fix, & local replica-set/backup/rollback verified; awaiting staging server/DNS/CA TLS & GitHub `staging` secrets
    └── G5: Production launch-readiness verification pending G4 staging execution
```

## Known Limitations & Operational Assumptions

* **Single API Replica Constraint:** `express-rate-limit` uses in-memory storage and Socket.IO uses the default in-memory adapter plus `BoardPresenceRegistry`. Keep `api` at `1` replica (`deploy.replicas: 1` in `docker-compose.prod.yml`) until Redis-backed rate-limit and Socket.IO Redis adapter/presence stores are introduced.
* **Standalone MongoDB Multi-Collection Cascades:** On standalone `mongo:8` without replica-set transactions, parent deletion (`OrganizationService.deleteOrganization`, `BoardService.deleteBoard`, `ListService.deleteList`) deletes/compacts the parent resource first and then runs child cascade cleanup inside `try/catch`, failing loudly (`500 INTERNAL_ERROR`) with structured logs if cleanup fails rather than ignoring orphaned child records. Recovering from a rare mid-cascade failure on standalone MongoDB requires operator reconciliation or replica-set transactions (via managed Atlas or self-hosted replica set `MONGODB_URI`).
* **List/Card Position Isolation (`TEMP_POSITION_OFFSET = 1_000_000`):** Two-phase reordering and moves reserve temporary positions at `1_000_000 + offset` and bound-retry when encountering temporary slots. This assumes fewer than `1_000_000` active/archived items in a single ordering scope (`boardId` for lists, `listId` for cards) and treats stranded failed-rollback temporary positions identically to transient in-flight moves until resolved.
* **Manual vs Automated Browser E2E:** Browser E2E verification for Lists, Cards, Comments, Labels, Activity, Notifications, and Real-Time Collaboration was conducted interactively against the live Express + Socket.IO + Vite + `mongo:8` stack rather than a repeatable Playwright/Cypress CI suite (scheduled for Phase 17).
* **Refresh-Cookie CSRF Scope & Auth Constraints (G3):** `refreshToken` uses `HttpOnly; SameSite=Lax; Path=/api/v1/auth`. This blocks cross-site browser POSTs in modern browsers, but sibling subdomains sharing the same eTLD+1 site boundary require `SameSite=Strict` or explicit CSRF/Origin enforcement (product/deployment decision pending multi-subdomain hosting). Active access tokens (default 15m TTL) remain stateless until expiry after `/logout`, and long-lived sockets validate JWT once at handshake.
* **Staging Supply-Chain & Remote Rollout Status (G4):** `.github/workflows/deploy-staging.yml` now requires pinned `STAGING_SSH_KNOWN_HOSTS` and supports immutable `sha256:<64hex>` digests, and `.github/workflows/publish-images.yml` includes Trivy + Cosign signing on pushed digests. Live remote staging deployment, DNS resolution, CA-issued TLS validation, and G4 browser/WSS acceptance against the live staging host remain **BLOCKED** pending staging infrastructure/credentials and committing + pushing Sprint F/G3/G4 changes (`origin/main` is still at `7575782`). Base images in `docker-compose.prod.yml` (`mongo:8`, `nginx:1.27-alpine`, `node:22-alpine`) continue using version tags until digest pinning policy is finalized.

Update this section whenever the active phase changes.

---

# Security

Security is treated as a first-class architectural concern. The controls below distinguish current backend protections from planned authorization and realtime protections.

The security design covers the following controls. Current implementation status is intentionally split:

**Implemented in the backend foundation, authentication, and authorization work:**

* JWT authentication (access and refresh tokens)
* Password hashing and verification
* Authentication request validation
* Authentication middleware
* Authentication-specific rate limiting
* CORS configuration and HTTP security headers in the API foundation
* Environment-based secrets and validation
* Centralized API error handling
* Sensitive-field redaction in application logging
* RBAC for organization and board roles
* Resource-level policies, `AuthorizationService`, service-level context verification, and authorization middleware
* Membership/ownership enforcement, privilege-escalation protection, and IDOR tests
* Organization CRUD routes and MongoDB repository wiring with cross-organization isolation
* Organization member management routes with Phase 5 role-hierarchy, ownership-protection, anti-self-modification, atomic concurrency guards, and immediate access revocation
* Board and board-membership routes with dual org+board membership enforcement, organization-viewer mutation blocks, atomic concurrency guards, and org/member deletion cascades
* List routes (`/api/v1/boards/:boardId/lists`, `/api/v1/lists/:listId`) reusing Phase 5 `AuthorizationService` (dual org+board membership checks, viewer mutation blocks, cross-board IDOR reorder rejection, two-phase position reorder concurrency guards, and board/org deletion cascades)
* Card routes (`/api/v1/boards/:boardId/cards`, `/api/v1/lists/:listId/cards`, `/api/v1/cards/:cardId`, `/api/v1/cards/:cardId/move`) reusing Phase 5 `AuthorizationService` (dual org+board membership checks, viewer mutation blocks, `CARD_ASSIGN` enforcement, cross-board move/target-list IDOR guards, active-org-member assignee validation, two-phase move concurrency/rollback guards, and list/board/org/member cascades)
* Comment & Label routes (`/api/v1/cards/:cardId/comments`, `/api/v1/comments/:commentId`, `/api/v1/boards/:boardId/labels`, `/api/v1/labels/:labelId`, `/api/v1/cards/:cardId/labels/:labelId`) enforcing author/admin comment moderation, cross-board label IDOR checks, and parent cascades
* Activity & Notification routes (`/api/v1/organizations/:organizationId/activity`, `/api/v1/boards/:boardId/activity`, `/api/v1/cards/:cardId/activity`, `/api/v1/notifications/*`) enforcing Phase 5 workspace/board/card read permissions and strict `recipientId === actor.id` ownership guards
* Socket.IO server (`createRealtimeServer`) enforcing JWT access-token handshake verification, Zod socket payload validation, Phase 5 room authorization (`board:join`, `organization:join`), isolated `user:${userId}` notification rooms, and immediate socket eviction on board/organization membership removal

* **Implemented and Verified in Sprint F & G (Phases 18–22, G1–G3):** Non-root Docker/Nginx production stack with Content-Security-Policy & HTTP method allowlists, request-ID propagation, Prometheus `/metrics` isolation, SSRF/DNS-rebinding-hardened webhooks, telemetry `16kb` enforcement + scrubbing + burst throttling, non-operational 5xx message masking, cross-board activity/Socket.IO isolation, board/org deletion & removal cascades, and SemVer dependency security updates.
* **Pending Staging / Production Provisioning (G4–G5):** Dedicated host CA/DNS certificates, pinned `STAGING_SSH_KNOWN_HOSTS`, and OCI digest/Cosign image signing.

---

## Security Boundary

```text
Frontend
   │
   ▼
Permission-aware UI
   │
   ▼
Backend
   │
   ▼
Authentication
   │
   ▼
Authorization
   │
   ▼
Resource Policy
   │
   ▼
Database
```

The frontend can improve UX, but the backend remains the actual security boundary.

---

# Scalability

The initial architecture intentionally remains a modular monolith.

```text
One Application
      +
Clear Module Boundaries
      +
Independent Features
```

This provides:

* Simpler deployment
* Simpler local development
* Easier debugging
* Lower operational complexity
* Clear architectural boundaries
* Future service-extraction possibilities

---

## Future Infrastructure

Potential future components:

```text
Redis
Object Storage
Message Queues
OpenTelemetry
Prometheus
Grafana
```

These should only be introduced when actual requirements justify them.

Redis is intentionally treated as a future scaling component rather than a mandatory part of the initial architecture.

---

# Documentation

Architecture documentation lives under:

```text
docs/
└── architecture/
```

Recommended documentation:

```text
Architecture Overview
System Design
Folder Structure
Authentication
Authorization
Database Design
API Design
Realtime Architecture
Testing
Deployment
```

Architecture diagrams may be written using Mermaid.

---

# Production Launch Checklist

This is a release gate, not a statement of current readiness. Every item must be verified before the first production release:

## Application

* [ ] Authentication complete
* [ ] Authorization complete
* [ ] Core CRUD complete
* [ ] Validation complete
* [ ] Error handling complete
* [ ] Realtime complete

## Testing

* [ ] Unit tests
* [ ] Integration tests
* [ ] Authorization tests
* [ ] Realtime tests
* [ ] Frontend tests

## Infrastructure

* [ ] Docker
* [ ] Nginx
* [ ] MongoDB
* [ ] CI/CD
* [ ] Production environment

## Security

* [ ] Secrets configured
* [ ] Rate limiting
* [ ] CORS
* [ ] Security headers
* [ ] Resource authorization
* [ ] Socket authorization

## Reliability

* [ ] Logging
* [ ] Health checks
* [ ] Database backups
* [ ] Error monitoring
* [ ] Rollback strategy

---

# Development Philosophy

The project follows several principles.

### Keep Features Together

Related code should live together.

### Keep Modules Independent

Avoid unnecessary coupling between features.

### Keep Controllers Thin

Business logic belongs in services.

### Validate External Input

Never trust client input.

### Authorize Every Protected Resource

Authentication alone is not enough.

### Secure Realtime Connections

Socket connections must be authenticated and authorized.

### Test Business Rules

Especially authorization rules.

### Prefer Simplicity

Use the simplest architecture that satisfies the current requirements.

### Scale When Necessary

Do not introduce infrastructure simply because production architecture diagrams look lonely without more boxes.

---

# Contributing

Before submitting changes:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

For a new feature:

1. Create a feature branch.
2. Implement the feature within its appropriate module.
3. Add validation.
4. Add authorization where required.
5. Add tests.
6. Update documentation when required.
7. Run quality checks.
8. Commit the changes.
9. Push the branch.
10. Create a pull request.

---

# License

This project is currently being developed as a software engineering and product-development project.

The final project license will be added once the repository license is finalized.

---

# Project Summary

The following summarizes the **target product stack and architecture**, not a list of features already shipped. See the implementation tracker for current status.

```text
TRELLO
│
├── React + TypeScript
├── Vite
├── Express + TypeScript
├── MongoDB + Mongoose
├── JWT Authentication
├── RBAC + Resource Policies
├── REST API
├── Socket.IO
├── Feature-Based Modular Monolith
├── Shared TypeScript Packages
├── Automated Testing
├── Docker
├── Nginx
└── GitHub Actions
```

The objective is to build more than a basic board-and-card CRUD application.

The objective is to build a **maintainable, secure, testable, real-time full-stack product using production-oriented software engineering practices**.
