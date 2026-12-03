# Trello

> A production-oriented, real-time collaborative task management platform built with a **feature-based modular monolith architecture**.

Trello is a full-stack collaborative project and task management platform designed around organizations, boards, lists, cards, and team collaboration.

The project focuses not only on implementing application features, but also on applying production-oriented software engineering practices including:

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
* [License]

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

The application is designed to support multiple users while maintaining strict access-control boundaries between organizations, boards, and resources.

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

The project follows a **feature-based modular monolith architecture**.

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

The project uses a workspace-oriented repository structure.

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

```text
apps/web/src/
│
├── app/
│   ├── App.tsx
│   ├── providers/
│   │   ├── AuthProvider.tsx
│   │   ├── QueryProvider.tsx
│   │   └── SocketProvider.tsx
│   │
│   └── router/
│       └── AppRouter.tsx
│
├── features/
│   ├── auth/
│   ├── organizations/
│   ├── members/
│   ├── boards/
│   ├── lists/
│   ├── cards/
│   ├── comments/
│   ├── labels/
│   ├── notifications/
│   ├── activity/
│   └── presence/
│
├── authorization/
│
├── components/
│
├── layouts/
│
├── hooks/
│
├── services/
│
├── utils/
│
└── main.tsx
```

Each feature can contain:

```text
components/
pages/
hooks/
api/
realtime/
types/
```

---

# Backend Architecture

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
│   ├── permissions.ts
│   ├── roles.ts
│   ├── permission.service.ts
│   ├── authorization.middleware.ts
│   │
│   └── policies/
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

The authorization system uses:

```text
RBAC
+
Permissions
+
Resource-Level Policies
```

The conceptual relationship is:

```text
User
 │
 ├── Organization Membership
 │       │
 │       └── Organization Role
 │
 └── Board Membership
         │
         └── Board Role
```

---

## Roles

Example organization roles:

```text
Admin
Member
Viewer
```

Example board roles:

```text
Admin
Member
Viewer
```

---

## Permissions

Permissions describe actions.

```text
organization:view
organization:update
organization:delete

member:view
member:add
member:remove

board:view
board:create
board:update
board:delete

list:create
list:update
list:delete

card:create
card:update
card:delete
card:move

comment:create
comment:update
comment:delete
```

---

## Policies

Policies answer whether a user can perform an operation against a particular resource.

```text
organization.policy.ts
member.policy.ts
board.policy.ts
list.policy.ts
card.policy.ts
comment.policy.ts
```

---

# Authentication Flow

```text
Client
  │
  ▼
POST /auth/login
  │
  ▼
Auth Controller
  │
  ▼
Auth Service
  │
  ├── Find User
  ├── Verify Password
  └── Generate JWT
  │
  ▼
Client
```

Protected request:

```text
Client
  │
  ▼
HTTP Request
  │
  ▼
Authentication Middleware
  │
  ▼
Verify JWT
  │
  ▼
req.user
  │
  ▼
Authorization
  │
  ▼
Controller
```

---

# Request Flow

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

Socket.IO provides real-time communication.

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

Only authorized users may join the room.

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

The API uses versioned REST endpoints.

Base:

```text
/api/v1
```

## Authentication

```text
POST   /auth/register
POST   /auth/login
POST   /auth/logout
```

## Organizations

```text
GET    /organizations
POST   /organizations
GET    /organizations/:organizationId
PATCH  /organizations/:organizationId
DELETE /organizations/:organizationId
```

## Members

```text
GET    /organizations/:organizationId/members
POST   /organizations/:organizationId/members
DELETE /organizations/:organizationId/members/:memberId
```

## Boards

```text
GET    /boards
POST   /boards
GET    /boards/:boardId
PATCH  /boards/:boardId
DELETE /boards/:boardId
```

## Lists

```text
POST   /boards/:boardId/lists
PATCH  /lists/:listId
DELETE /lists/:listId
```

## Cards

```text
POST   /lists/:listId/cards
GET    /cards/:cardId
PATCH  /cards/:cardId
DELETE /cards/:cardId
PATCH  /cards/:cardId/move
```

## Comments

```text
GET    /cards/:cardId/comments
POST   /cards/:cardId/comments
PATCH  /comments/:commentId
DELETE /comments/:commentId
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

CORS_ORIGIN=http://localhost:5173
LOG_LEVEL=info
```

Local development loads the root `.env` file via Node's native `--env-file-if-exists=../../.env` flag in `@trello/api`'s `dev` script (`tsx watch --env-file-if-exists=../../.env src/server.ts`). Docker Compose injects `.env` via `env_file`, and production deployments must inject environment variables directly (with an explicit non-localhost `CORS_ORIGIN`).

Never commit `.env`.

Only `.env.example` should be committed.

---

# Prerequisites

Required:

* Node.js
* pnpm
* Git
* MongoDB or Docker
* Docker and Docker Compose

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

Run tests:

```bash
pnpm test
```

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

Integration tests verify complete API behavior:

```text
Authentication
Organizations
Members
Boards
Lists
Cards
Comments
Notifications
```

---

## Authorization Tests

Authorization is tested independently.

Important cases:

```text
Authorized user → succeeds

Unauthorized user → 403

Unauthenticated user → 401

User accessing another organization's resource → denied

User accessing another board → denied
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

Docker is used for containerization.

Conceptually:

```text
                    Internet
                       │
                       ▼
                    Nginx
                 ┌─────┴─────┐
                 │           │
                 ▼           ▼
             Frontend      Backend
                              │
                              ▼
                           MongoDB
```

---

## Docker Services

The production-oriented environment can contain:

```text
Frontend
Backend
MongoDB
Nginx
```

---

## Start Docker

```bash
docker compose up --build
```

Background:

```bash
docker compose up -d --build
```

Stop:

```bash
docker compose down
```

Logs:

```bash
docker compose logs -f
```

---

# Nginx

Nginx acts as the reverse proxy.

```text
Internet
   │
   ▼
 Nginx
   │
   ├── /
   │    └── Frontend
   │
   ├── /api
   │    └── Backend
   │
   └── /socket.io
        └── Socket.IO
```

Nginx is responsible for:

* Reverse proxying
* Frontend routing
* API routing
* WebSocket support
* Compression
* Production HTTP configuration
* HTTPS/TLS configuration

---

# CI/CD

GitHub Actions handles automated workflows.

```text
Git Push
    │
    ▼
GitHub Actions
    │
    ├── Install Dependencies
    ├── Type Check
    ├── Lint
    ├── Test
    ├── Build
    ├── Docker Build
    └── Deploy
```

Workflow files:

```text
.github/workflows/
├── test.yml
├── lint.yml
└── deploy.yml
```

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

| Area                    | Status         |
| ----------------------- | -------------- |
| Repository Foundation   | 🟢 Completed   |
| Workspace Architecture  | 🟢 Completed   |
| Shared Packages         | 🟡 In Progress |
| API Foundation          | 🟡 In Progress |
| Web Foundation          | 🟡 In Progress |
| Authentication          | ⬜ Not Started  |
| Authorization           | ⬜ Not Started  |
| Organizations           | ⬜ Not Started  |
| Members                 | ⬜ Not Started  |
| Boards                  | ⬜ Not Started  |
| Lists                   | ⬜ Not Started  |
| Cards                   | ⬜ Not Started  |
| Comments                | ⬜ Not Started  |
| Labels                  | ⬜ Not Started  |
| Notifications           | ⬜ Not Started  |
| Activity                | ⬜ Not Started  |
| Real-Time Collaboration | ⬜ Not Started  |
| Testing                 | 🟡 In Progress |
| Docker                  | 🟡 In Progress |
| Nginx                   | 🟡 In Progress |
| CI/CD                   | 🟡 In Progress |
| Production Deployment   | ⬜ Not Started  |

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

## Config

* [x] Create config package
* [ ] Environment validation
* [ ] Development configuration
* [ ] Production configuration
* [ ] Configuration tests

## Types

* [x] Create types package
* [ ] Common API types
* [ ] Response types
* [ ] Pagination types
* [ ] Authentication types
* [ ] Domain types
* [ ] Realtime event types

## Validation

* [x] Create validation package
* [ ] Shared Zod schemas
* [ ] Authentication schemas
* [ ] Organization schemas
* [ ] Board schemas
* [ ] List schemas
* [ ] Card schemas
* [ ] Comment schemas
* [ ] Validation tests

---

# Phase 2 — Backend Foundation

* [ ] Express application
* [ ] Server entry point
* [ ] Environment configuration
* [ ] Database connection
* [ ] Health endpoint
* [ ] Error middleware
* [ ] Not-found middleware
* [ ] Rate limiting
* [ ] CORS
* [ ] Helmet
* [ ] Logging
* [ ] Database indexes
* [ ] Database seed infrastructure
* [ ] API error utility
* [ ] Async handler
* [ ] Pagination utility
* [ ] Graceful shutdown

---

# Phase 3 — Frontend Foundation

* [ ] React application
* [ ] Vite configuration
* [ ] TypeScript configuration
* [ ] React Router
* [ ] TanStack Query
* [ ] Axios client
* [ ] Socket.IO client
* [ ] Auth provider
* [ ] Query provider
* [ ] Socket provider
* [ ] Application router
* [ ] Shared UI components
* [x] Initial web smoke test
* [ ] Complete Vitest configuration
* [ ] React Testing Library configuration

---

# Phase 4 — Authentication

## Backend

* [ ] User model
* [ ] Registration
* [ ] Login
* [ ] Password hashing
* [ ] Password verification
* [ ] JWT access token
* [ ] JWT refresh token
* [ ] Authentication middleware
* [ ] Logout
* [ ] Authentication validation
* [ ] Authentication error handling

## Frontend

* [ ] Login page
* [ ] Signup page
* [ ] Login form
* [ ] Signup form
* [ ] Authentication state
* [ ] Protected routes
* [ ] Logout
* [ ] Token handling
* [ ] Authentication errors

## Tests

* [ ] Registration tests
* [ ] Login tests
* [ ] Invalid credentials tests
* [ ] JWT tests
* [ ] Protected route tests
* [ ] Frontend authentication tests

---

# Phase 5 — Authorization

## Roles

* [ ] Organization roles
* [ ] Board roles
* [ ] Role hierarchy
* [ ] Role documentation

## Permissions

* [ ] Organization permissions
* [ ] Member permissions
* [ ] Board permissions
* [ ] List permissions
* [ ] Card permissions
* [ ] Comment permissions

## Policies

* [ ] Organization policy
* [ ] Member policy
* [ ] Board policy
* [ ] List policy
* [ ] Card policy
* [ ] Comment policy

## Security

* [ ] Permission service
* [ ] Authorization middleware
* [ ] Resource authorization
* [ ] Membership checks
* [ ] Ownership checks
* [ ] IDOR protection

## Tests

* [ ] Organization authorization
* [ ] Member authorization
* [ ] Board authorization
* [ ] List authorization
* [ ] Card authorization
* [ ] Comment authorization
* [ ] Cross-organization access tests
* [ ] Cross-board access tests

---

# Phase 6 — Organizations

## Backend

* [ ] Organization model
* [ ] Create organization
* [ ] List organizations
* [ ] Get organization
* [ ] Update organization
* [ ] Delete organization
* [ ] Organization validation
* [ ] Organization authorization

## Frontend

* [ ] Organization list
* [ ] Organization creation
* [ ] Organization dashboard
* [ ] Organization settings
* [ ] Organization switching

## Tests

* [ ] Organization CRUD
* [ ] Organization validation
* [ ] Organization authorization

---

# Phase 7 — Members

## Backend

* [ ] Membership model
* [ ] Add member
* [ ] List members
* [ ] Get member
* [ ] Update member role
* [ ] Remove member
* [ ] Membership authorization

## Frontend

* [ ] Member list
* [ ] Invite member
* [ ] Remove member
* [ ] Role management
* [ ] Permission-aware UI

## Tests

* [ ] Member CRUD
* [ ] Role tests
* [ ] Authorization tests

---

# Phase 8 — Boards

## Backend

* [ ] Board model
* [ ] Create board
* [ ] List boards
* [ ] Get board
* [ ] Update board
* [ ] Delete board
* [ ] Board membership
* [ ] Board authorization

## Frontend

* [ ] Board dashboard
* [ ] Board creation
* [ ] Board header
* [ ] Board sidebar
* [ ] Board settings
* [ ] Board members
* [ ] Permission-aware actions

## Tests

* [ ] Board CRUD
* [ ] Board membership
* [ ] Board authorization

---

# Phase 9 — Lists

## Backend

* [ ] List model
* [ ] Create list
* [ ] Update list
* [ ] Delete list
* [ ] Reorder lists
* [ ] List authorization

## Frontend

* [ ] List component
* [ ] Create list
* [ ] Edit list
* [ ] Delete list
* [ ] Reorder lists

## Tests

* [ ] List CRUD
* [ ] List ordering
* [ ] List authorization

---

# Phase 10 — Cards

## Backend

* [ ] Card model
* [ ] Create card
* [ ] Get card
* [ ] Update card
* [ ] Delete card
* [ ] Move card
* [ ] Assign card
* [ ] Card ordering
* [ ] Card authorization

## Frontend

* [ ] Card component
* [ ] Card creation
* [ ] Card editor
* [ ] Card modal
* [ ] Card movement
* [ ] Card assignment
* [ ] Card activity
* [ ] Permission-aware actions

## Tests

* [ ] Card CRUD
* [ ] Card movement
* [ ] Card assignment
* [ ] Card authorization

---

# Phase 11 — Comments

## Backend

* [ ] Comment model
* [ ] Create comment
* [ ] List comments
* [ ] Update comment
* [ ] Delete comment
* [ ] Comment authorization

## Frontend

* [ ] Comment list
* [ ] Comment editor
* [ ] Create comment
* [ ] Edit comment
* [ ] Delete comment

## Tests

* [ ] Comment CRUD
* [ ] Comment ownership
* [ ] Comment authorization

---

# Phase 12 — Labels

* [ ] Label model
* [ ] Create label
* [ ] Update label
* [ ] Delete label
* [ ] Assign label
* [ ] Remove label
* [ ] Label UI
* [ ] Label authorization
* [ ] Label tests

---

# Phase 13 — Activity

## Backend

* [ ] Activity model
* [ ] Activity service
* [ ] Activity creation
* [ ] Activity retrieval
* [ ] Activity authorization

## Activity Events

* [ ] Board created
* [ ] Board updated
* [ ] List created
* [ ] List updated
* [ ] Card created
* [ ] Card updated
* [ ] Card moved
* [ ] Card assigned
* [ ] Comment created
* [ ] Member added
* [ ] Member removed

## Frontend

* [ ] Activity feed
* [ ] Card activity
* [ ] Activity formatting

---

# Phase 14 — Notifications

## Backend

* [ ] Notification model
* [ ] Notification service
* [ ] Create notification
* [ ] List notifications
* [ ] Mark as read
* [ ] Delete notification

## Frontend

* [ ] Notification center
* [ ] Notification badge
* [ ] Notification list
* [ ] Read/unread state

## Tests

* [ ] Notification tests
* [ ] Notification authorization

---

# Phase 15 — Real-Time Collaboration

## Socket Server

* [ ] Socket.IO server
* [ ] Socket authentication
* [ ] Socket authorization
* [ ] Connection handling
* [ ] Disconnection handling

## Rooms

* [ ] Board rooms
* [ ] Organization rooms
* [ ] User rooms
* [ ] Room authorization

## Events

* [ ] Board events
* [ ] List events
* [ ] Card events
* [ ] Comment events
* [ ] Notification events
* [ ] Presence events

## Emitters

* [ ] Board emitter
* [ ] Card emitter
* [ ] Notification emitter
* [ ] Activity emitter

## Frontend

* [ ] Socket connection
* [ ] Reconnection
* [ ] Event subscriptions
* [ ] Event cleanup
* [ ] Realtime board updates
* [ ] Realtime card updates
* [ ] Realtime comments
* [ ] Realtime notifications
* [ ] Presence indicators

## Tests

* [ ] Socket authentication
* [ ] Room authorization
* [ ] Board events
* [ ] Card events
* [ ] Presence

---

# Phase 16 — Frontend UX

* [ ] Dashboard
* [ ] Responsive layout
* [ ] Loading states
* [ ] Error states
* [ ] Empty states
* [ ] Form validation
* [ ] Toast notifications
* [ ] Modal system
* [ ] Dropdown system
* [ ] Drag-and-drop
* [ ] Keyboard accessibility
* [ ] Mobile responsiveness
* [ ] Permission-aware UI
* [ ] Optimistic updates

---

# Phase 17 — Testing

## Unit

* [ ] Utility tests
* [ ] Service tests
* [ ] Policy tests
* [ ] Validation tests

## Integration

* [ ] Authentication API
* [ ] Organization API
* [ ] Member API
* [ ] Board API
* [ ] List API
* [ ] Card API
* [ ] Comment API
* [ ] Notification API

## Authorization

* [ ] Role tests
* [ ] Permission tests
* [ ] Ownership tests
* [ ] Cross-organization tests
* [ ] Cross-board tests
* [ ] IDOR tests
* [ ] Unauthorized mutation tests

## Realtime

* [ ] Socket authentication
* [ ] Room access
* [ ] Event delivery
* [ ] Reconnection
* [ ] Presence

## Frontend

* [ ] Component tests
* [ ] Form tests
* [ ] Authentication tests
* [ ] Permission UI tests
* [ ] Board interaction tests
* [ ] Card interaction tests

---

# Phase 18 — Docker

## Backend

* [ ] Backend Dockerfile
* [ ] Production build
* [ ] Production runtime
* [ ] Environment configuration

## Frontend

* [ ] Frontend Dockerfile
* [ ] Production build
* [ ] Static asset serving

## Database

* [ ] MongoDB container
* [ ] Persistent volume
* [ ] Database configuration

## Compose

* [ ] Docker Compose configuration
* [ ] Frontend service
* [ ] Backend service
* [ ] MongoDB service
* [ ] Network configuration
* [ ] Environment configuration
* [ ] Health checks

---

# Phase 19 — Nginx

* [ ] Nginx configuration
* [ ] Frontend proxy
* [ ] API proxy
* [ ] Socket.IO proxy
* [ ] WebSocket support
* [ ] Compression
* [ ] Security headers
* [ ] Production routing
* [ ] HTTPS/TLS

---

# Phase 20 — CI/CD

## Continuous Integration

* [ ] GitHub Actions setup
* [ ] Dependency installation
* [ ] Type checking
* [ ] Linting
* [ ] Formatting check
* [ ] Unit tests
* [ ] Integration tests
* [ ] Build verification

## Docker

* [ ] Backend image build
* [ ] Frontend image build
* [ ] Image validation
* [ ] Container registry

## Deployment

* [ ] Deployment environment
* [ ] Environment secrets
* [ ] Deployment workflow
* [ ] Health verification
* [ ] Rollback strategy

---

# Phase 21 — Production Readiness

## Security

* [ ] Secure JWT configuration
* [ ] Password hashing
* [ ] Input validation
* [ ] Authorization enforcement
* [ ] Rate limiting
* [ ] CORS restrictions
* [ ] Helmet
* [ ] Secure cookies where applicable
* [ ] Secret management
* [ ] Production error handling
* [ ] IDOR protection
* [ ] Socket authorization

## Reliability

* [ ] Graceful shutdown
* [ ] Database connection handling
* [ ] Health checks
* [ ] Error logging
* [ ] Request logging
* [ ] Realtime reconnection
* [ ] Failure handling

## Performance

* [ ] Database indexes
* [ ] Pagination
* [ ] Query optimization
* [ ] API optimization
* [ ] Frontend caching
* [ ] Realtime event optimization

---

# Phase 22 — Observability

Initial:

* [ ] Structured logging
* [ ] Request IDs
* [ ] Error tracking
* [ ] Health endpoint
* [ ] Application metrics

Future:

* [ ] OpenTelemetry
* [ ] Prometheus
* [ ] Grafana
* [ ] Distributed tracing

---

# Definition of Done

A task should not be marked complete merely because the code compiles.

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

Update this table whenever a major architectural or implementation milestone is completed.

---

# Current Development Focus

The active development focus should remain limited to the current implementation stage.

```text
Current Focus
│
├── Workspace Foundation
├── API Foundation
└── Web Foundation
```

When a phase is completed, update this section to identify the next active phase.

---

# Security

Security is treated as a first-class architectural concern.

The application includes:

* JWT authentication
* Password hashing
* Request validation
* RBAC
* Resource-level policies
* Authorization middleware
* Socket authorization
* CORS
* HTTP security headers
* Rate limiting
* Environment-based secrets
* Centralized error handling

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

Before the first production release:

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
