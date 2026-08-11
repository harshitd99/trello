# Trello

A production-oriented **Trello-inspired project management application** built using a **Feature-Based Modular Monolith** architecture.

The project is designed around clear feature boundaries, resource-level authorization, REST APIs, realtime collaboration, MongoDB persistence, automated testing, containerization, and CI/CD.

---

## Table of Contents

* [Overview](#overview)
* [Goals](#goals)
* [Architecture](#architecture)
* [Technology Stack](#technology-stack)
* [Project Structure](#project-structure)
* [Architecture Principles](#architecture-principles)
* [Frontend Architecture](#frontend-architecture)
* [Backend Architecture](#backend-architecture)
* [Authentication](#authentication)
* [Authorization](#authorization)
* [RBAC Model](#rbac-model)
* [REST API Architecture](#rest-api-architecture)
* [Realtime Architecture](#realtime-architecture)
* [Database](#database)
* [Validation](#validation)
* [Error Handling](#error-handling)
* [Testing](#testing)
* [Docker](#docker)
* [Nginx](#nginx)
* [Environment Variables](#environment-variables)
* [Local Development](#local-development)
* [Git Workflow](#git-workflow)
* [CI/CD](#cicd)
* [Security](#security)
* [Development Roadmap](#development-roadmap)
* [Future Scaling](#future-scaling)
* [Contributing](#contributing)
* [License](#license)

---

# Overview

Trello is a collaborative task and project management application inspired by the core concepts of Trello.

The application is organized around:

* Organizations
* Members
* Boards
* Lists
* Cards
* Comments
* Labels
* Notifications
* Activity
* Presence
* Realtime collaboration

The backend follows a **modular monolith** architecture rather than a microservices architecture.

The goal is to keep the system modular and scalable while retaining the operational simplicity of a single backend application.

---

# Goals

The main goals of this project are:

1. Build a realistic full-stack project.
2. Practice feature-based software architecture.
3. Implement authentication and authorization correctly.
4. Implement resource-level access control.
5. Build REST APIs using Express and TypeScript.
6. Use MongoDB for persistence.
7. Implement realtime collaboration using Socket.IO.
8. Create automated unit, integration, authorization, and realtime tests.
9. Containerize the application using Docker.
10. Add CI/CD using GitHub Actions.
11. Keep the architecture ready for future scaling.

---

# Architecture

The project uses a **Feature-Based Modular Monolith**.

```text
                         TRELLO
                            │
          ┌─────────────────┴─────────────────┐
          │                                   │
      FRONTEND                              BACKEND
          │                                   │
 React + TypeScript                    Express + TypeScript
          │                                   │
 Feature Modules                     Feature Modules
          │                                   │
          │                           ┌───────┴────────┐
          │                           │                │
          │                    Authentication    Authorization
          │                           │                │
          │                          JWT               RBAC
          │                                            │
          │                                      Permissions
          │                                            │
          │                                         Policies
          │
          │
       REST API  ◄──────────────────────────────► REST API
          │
          │
 Socket.IO Client ◄──────────────────────────► Socket.IO Server
                                                   │
                                                   ├── Rooms
                                                   ├── Events
                                                   └── Emitters
                                                        │
                                                        ▼
                                                     MongoDB
```

The architecture separates **authentication** from **authorization**:

```text
Authentication
      │
      ▼
Who is the user?
      │
      ▼
JWT
```

```text
Authorization
      │
      ▼
What can the user do?
      │
      ├── Roles
      ├── Permissions
      └── Resource Policies
```

---

# Technology Stack

## Frontend

| Technology       | Purpose                              |
| ---------------- | ------------------------------------ |
| React            | UI development                       |
| TypeScript       | Static typing                        |
| Vite             | Development server and build tooling |
| React Router     | Client-side routing                  |
| TanStack Query   | Server-state management              |
| Axios            | HTTP client                          |
| Socket.IO Client | Realtime communication               |
| Zod              | Client-side validation               |
| Tailwind CSS     | Styling                              |

## Backend

| Technology         | Purpose                    |
| ------------------ | -------------------------- |
| Node.js            | Runtime                    |
| Express            | HTTP server                |
| TypeScript         | Static typing              |
| Mongoose           | MongoDB ODM                |
| MongoDB            | Database                   |
| JSON Web Token     | Authentication             |
| bcrypt             | Password hashing           |
| Zod                | Request validation         |
| Socket.IO          | Realtime communication     |
| Helmet             | HTTP security headers      |
| CORS               | Cross-origin configuration |
| express-rate-limit | Rate limiting              |
| Pino               | Logging                    |
| dotenv             | Environment configuration  |

## Testing

| Technology            | Purpose                      |
| --------------------- | ---------------------------- |
| Vitest                | Unit and integration testing |
| Supertest             | HTTP API testing             |
| React Testing Library | Frontend testing             |
| Socket.IO Client      | Realtime testing             |

## Infrastructure

| Technology     | Purpose             |
| -------------- | ------------------- |
| Docker         | Containerization    |
| Docker Compose | Local orchestration |
| Nginx          | Reverse proxy       |
| Git            | Version control     |
| GitHub         | Repository hosting  |
| GitHub Actions | CI/CD               |

---

# Project Structure

```text
trello/
│
├── frontend/
│   │
│   ├── public/
│   │
│   ├── src/
│   │   │
│   │   ├── app/
│   │   │   ├── providers/
│   │   │   └── router/
│   │   │
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── organizations/
│   │   │   ├── members/
│   │   │   ├── boards/
│   │   │   ├── lists/
│   │   │   ├── cards/
│   │   │   ├── comments/
│   │   │   ├── labels/
│   │   │   ├── notifications/
│   │   │   ├── activity/
│   │   │   └── presence/
│   │   │
│   │   ├── authorization/
│   │   ├── components/
│   │   ├── layouts/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── utils/
│   │   └── styles/
│   │
│   ├── tests/
│   │   ├── unit/
│   │   └── integration/
│   │
│   └── package.json
│
├── backend/
│   │
│   ├── src/
│   │   │
│   │   ├── config/
│   │   │
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── organizations/
│   │   │   ├── members/
│   │   │   ├── boards/
│   │   │   ├── lists/
│   │   │   ├── cards/
│   │   │   ├── comments/
│   │   │   ├── labels/
│   │   │   ├── notifications/
│   │   │   └── activity/
│   │   │
│   │   ├── authorization/
│   │   │   ├── permissions.ts
│   │   │   ├── roles.ts
│   │   │   ├── permission.service.ts
│   │   │   ├── authorization.middleware.ts
│   │   │   └── policies/
│   │   │
│   │   ├── realtime/
│   │   │   ├── socket.server.ts
│   │   │   ├── socket.auth.ts
│   │   │   ├── rooms/
│   │   │   ├── events/
│   │   │   └── emitters/
│   │   │
│   │   ├── middleware/
│   │   ├── database/
│   │   ├── utils/
│   │   └── types/
│   │
│   ├── tests/
│   │   ├── unit/
│   │   ├── integration/
│   │   ├── authorization/
│   │   └── realtime/
│   │
│   └── package.json
│
├── docker/
│   ├── frontend.Dockerfile
│   ├── backend.Dockerfile
│   └── nginx.Dockerfile
│
├── nginx/
│   └── nginx.conf
│
├── .github/
│   └── workflows/
│       ├── test.yml
│       ├── lint.yml
│       └── deploy.yml
│
├── docker-compose.yml
├── .env.example
├── .gitignore
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── README.md
└── LICENSE
```

---

# Architecture Principles

The project follows several architectural principles.

## 1. Feature-Based Organization

Code is organized by business capability instead of technical layer.

Instead of:

```text
controllers/
services/
models/
routes/
```

containing everything together, the project uses:

```text
modules/
├── boards/
├── cards/
├── lists/
└── comments/
```

Each feature owns its related components.

---

## 2. Separation of Responsibilities

The backend separates:

```text
Routes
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

Define HTTP endpoints.

### Controllers

Handle HTTP requests and responses.

### Services

Contain business logic.

### Models

Handle persistence and database interaction.

---

# Frontend Architecture

The frontend is organized around feature modules.

Example:

```text
features/
└── boards/
    ├── components/
    ├── pages/
    ├── hooks/
    ├── api/
    ├── realtime/
    ├── types.ts
    └── index.ts
```

This keeps board-related code together.

The same pattern is used for:

```text
auth
organizations
members
boards
lists
cards
comments
labels
notifications
activity
presence
```

---

# Backend Architecture

Each backend feature follows a consistent structure:

```text
boards/
├── board.controller.ts
├── board.service.ts
├── board.routes.ts
├── board.validation.ts
├── board.types.ts
└── board.model.ts
```

The request lifecycle is:

```text
HTTP Request
     │
     ▼
Authentication
     │
     ▼
Validation
     │
     ▼
Authorization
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
```

---

# Authentication

Authentication answers:

> Who is this user?

The project uses JWT-based authentication.

```text
Login
  │
  ▼
Credentials validation
  │
  ▼
Password verification
  │
  ▼
JWT generation
  │
  ▼
Authenticated client
```

Subsequent requests provide the authentication credentials.

The backend authentication middleware validates the token and attaches the authenticated user to the request context.

---

# Authorization

Authorization answers:

> What can this user do?

Authorization is implemented as:

```text
Role
  │
  ▼
Permission
  │
  ▼
Resource Policy
  │
  ▼
ALLOW / DENY
```

The system uses:

* RBAC
* explicit permissions
* resource-level policies

Authorization is enforced on the backend.

Frontend authorization is used primarily to control UI visibility and user experience.

---

# RBAC Model

Users can have different roles depending on their organization or board membership.

Example:

```text
User
│
├── Organization A
│   ├── Role: Admin
│   │
│   ├── Board X
│   │   └── Role: Admin
│   │
│   └── Board Y
│       └── Role: Member
│
└── Organization B
    └── Role: Member
```

This avoids relying on a single global user role.

---

# Permissions

Permissions are explicit actions.

Examples:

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

Permissions are mapped to roles.

---

# Resource Policies

Policies determine whether a specific user can operate on a specific resource.

For example:

```text
canUpdateBoard(user, board)
```

may evaluate:

1. Is the user authenticated?
2. Is the user a member of the organization?
3. Is the user a member of the board?
4. What is the user's role?
5. Does that role have the required permission?
6. Is the operation allowed on this resource?

This prevents unauthorized access caused by simply guessing resource IDs.

---

# REST API Architecture

The backend exposes REST APIs.

Example structure:

```text
/api/v1/auth
/api/v1/users
/api/v1/organizations
/api/v1/members
/api/v1/boards
/api/v1/lists
/api/v1/cards
/api/v1/comments
/api/v1/labels
/api/v1/notifications
/api/v1/activity
```

Typical request flow:

```text
Client
  │
  ▼
Route
  │
  ▼
Middleware
  │
  ├── Authentication
  ├── Validation
  ├── Authorization
  └── Rate Limiting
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
```

---

# Realtime Architecture

Realtime collaboration is implemented using Socket.IO.

```text
Socket.IO Client
       │
       ▼
Socket.IO Server
       │
       ├── Authentication
       ├── Authorization
       ├── Rooms
       ├── Events
       └── Emitters
```

Realtime domains include:

* Boards
* Lists
* Cards
* Comments
* Notifications
* Presence

---

# Socket Authorization

Socket connections are authenticated and authorized before joining protected rooms.

Example:

```text
Client
  │
  ▼
Socket connection
  │
  ▼
JWT authentication
  │
  ▼
User identification
  │
  ▼
Board authorization
  │
  ├── DENY
  │
  └── ALLOW
       │
       ▼
   Board room
```

A user must not be able to join another user's board room simply by knowing its ID.

---

# Database

The application uses:

```text
MongoDB
```

through:

```text
Mongoose
```

The primary domain entities are:

```text
User
Organization
Membership
Board
List
Card
Comment
Label
Notification
Activity
```

Feature modules own their corresponding models.

Example:

```text
modules/
├── boards/
│   └── board.model.ts
│
├── cards/
│   └── card.model.ts
│
└── comments/
    └── comment.model.ts
```

---

# Validation

Incoming data is validated before reaching business logic.

Example:

```text
HTTP Request
     │
     ▼
Validation
     │
     ├── Invalid → 400
     │
     ▼
Authorization
     │
     ▼
Controller
```

Zod is used to define schemas for request validation.

Example:

```ts
const createBoardSchema = z.object({
  name: z.string().min(1).max(100)
});
```

---

# Error Handling

The backend uses centralized error handling.

Expected structure:

```text
Request
  │
  ▼
Controller
  │
  ├── Success
  │
  └── Error
        │
        ▼
   Error Middleware
        │
        ▼
   Standard Response
```

The project includes:

```text
ApiError
asyncHandler
error.middleware
notFound.middleware
```

This prevents every controller from reinventing error handling.

---

# Testing

Testing is divided into multiple layers.

```text
tests/
├── unit/
├── integration/
├── authorization/
└── realtime/
```

## Unit Tests

Test individual services, utilities, policies, and business logic.

Example:

```text
board.service.test.ts
auth.service.test.ts
```

## Integration Tests

Test complete API flows.

Example:

```text
POST /api/v1/auth/login
GET /api/v1/boards
POST /api/v1/cards
```

## Authorization Tests

Verify that users cannot perform operations outside their permissions.

Examples:

```text
organization.authorization.test.ts
board.authorization.test.ts
card.authorization.test.ts
member.authorization.test.ts
```

## Realtime Tests

Verify Socket.IO behavior.

Examples:

```text
board.socket.test.ts
card.socket.test.ts
presence.socket.test.ts
```

---

# Docker

Docker is used to provide reproducible development and deployment environments.

The project contains:

```text
docker/
├── frontend.Dockerfile
├── backend.Dockerfile
└── nginx.Dockerfile
```

Docker Compose is used to orchestrate the local services.

Expected architecture:

```text
                 Docker Compose
                       │
        ┌──────────────┼──────────────┐
        │              │              │
    Frontend        Backend        MongoDB
        │              │
        └─────── Nginx ┘
```

---

# Nginx

Nginx acts as the reverse proxy.

Conceptually:

```text
                   Internet
                      │
                      ▼
                   Nginx
                  /     \
                 /       \
                ▼         ▼
          Frontend      Backend
                         │
                         ▼
                      Socket.IO
```

Nginx can also handle:

* reverse proxying
* static file serving
* request routing
* TLS termination
* compression

---

# Environment Variables

Create the local environment file:

```bash
cp .env.example .env
```

Example:

```env
NODE_ENV=development

PORT=5000

MONGODB_URI=mongodb://localhost:27017/trello

JWT_ACCESS_SECRET=your-access-secret
JWT_REFRESH_SECRET=your-refresh-secret

CLIENT_URL=http://localhost:5173

CORS_ORIGIN=http://localhost:5173
```

Never commit `.env`.

Only `.env.example` should be committed.

---

# Local Development

## Prerequisites

Install:

* Node.js
* pnpm
* Git
* Docker
* Docker Compose
* MongoDB or Docker

Verify:

```bash
node --version
pnpm --version
git --version
docker --version
docker compose version
```

---

## Clone the Repository

```bash
git clone git@github.com:harshitd99/trello.git
cd trello
```

---

## Install Dependencies

```bash
pnpm install
```

---

## Configure Environment

```bash
cp .env.example .env
```

Update the environment variables as required.

---

## Start Development

The root workspace is designed to run frontend and backend packages together.

```bash
pnpm dev
```

Frontend:

```text
http://localhost:5173
```

Backend:

```text
http://localhost:5000
```

The exact ports may change as the application configuration evolves.

---

# Useful Commands

## Install dependencies

```bash
pnpm install
```

## Start development

```bash
pnpm dev
```

## Build

```bash
pnpm build
```

## Run tests

```bash
pnpm test
```

## Lint

```bash
pnpm lint
```

## Type check

```bash
pnpm typecheck
```

---

# Git Workflow

The project uses Git for version control.

Main branch:

```text
main
```

Feature branches can follow:

```text
feature/auth
feature/organizations
feature/boards
feature/cards
feature/realtime
feature/authorization
```

Example:

```bash
git checkout -b feature/auth
```

After completing the work:

```bash
git add .
git commit -m "feat: implement authentication"
git push -u origin feature/auth
```

---

# CI/CD

GitHub Actions is used for automation.

Workflow structure:

```text
.github/
└── workflows/
    ├── test.yml
    ├── lint.yml
    └── deploy.yml
```

The intended pipeline is:

```text
Push / Pull Request
        │
        ▼
GitHub Actions
        │
        ├── Install dependencies
        ├── Type check
        ├── Lint
        ├── Unit tests
        ├── Integration tests
        └── Build
                │
                ▼
             Deploy
```

---

# Security

Security is treated as a first-class architectural concern.

The project includes:

* JWT authentication
* Password hashing
* RBAC
* Explicit permissions
* Resource-level policies
* Socket authorization
* CORS configuration
* Helmet
* Rate limiting
* Environment-based secrets
* Input validation
* Centralized error handling

The backend is the final authority for authorization.

Frontend permission checks exist for user experience, but they must never be treated as a security boundary.

---

# Development Roadmap

## Phase 1: Foundation

* [x] Repository initialization
* [x] Git configuration
* [x] GitHub connection
* [x] pnpm workspace
* [x] Frontend scaffold
* [x] Backend scaffold
* [ ] Environment configuration
* [ ] Backend health check
* [ ] MongoDB connection

## Phase 2: Authentication

* [ ] User model
* [ ] Signup
* [ ] Login
* [ ] Password hashing
* [ ] JWT generation
* [ ] JWT verification
* [ ] Authentication middleware
* [ ] Authentication tests

## Phase 3: Authorization

* [ ] Roles
* [ ] Permissions
* [ ] Organization policies
* [ ] Board policies
* [ ] List policies
* [ ] Card policies
* [ ] Comment policies
* [ ] Member policies
* [ ] Authorization middleware
* [ ] Authorization tests

## Phase 4: Organizations

* [ ] Organization creation
* [ ] Organization management
* [ ] Member management
* [ ] Membership roles

## Phase 5: Boards

* [ ] Create board
* [ ] Update board
* [ ] Delete board
* [ ] List boards
* [ ] Board authorization

## Phase 6: Lists

* [ ] Create list
* [ ] Update list
* [ ] Delete list
* [ ] Reorder lists

## Phase 7: Cards

* [ ] Create card
* [ ] Update card
* [ ] Delete card
* [ ] Move card
* [ ] Assign members
* [ ] Labels
* [ ] Due dates
* [ ] Attachments

## Phase 8: Collaboration

* [ ] Comments
* [ ] Activity
* [ ] Notifications
* [ ] Presence
* [ ] Realtime board updates
* [ ] Realtime card updates

## Phase 9: Testing

* [ ] Unit tests
* [ ] Integration tests
* [ ] Authorization tests
* [ ] Realtime tests
* [ ] Frontend tests

## Phase 10: Infrastructure

* [ ] Docker
* [ ] Docker Compose
* [ ] Nginx
* [ ] Production configuration
* [ ] GitHub Actions
* [ ] Deployment

---

# Future Scaling

The initial architecture intentionally remains a modular monolith.

Future infrastructure can be introduced when actual scaling requirements justify it.

Potential additions include:

```text
Redis
  │
  ├── Caching
  ├── Sessions
  ├── Rate limiting
  ├── Socket.IO adapter
  └── Distributed coordination
```

Other future infrastructure may include:

* object storage
* observability
* metrics
* tracing
* background workers
* message queues

These should be introduced based on actual system requirements rather than architectural fashion.

The current architecture specifically treats Redis and additional scaling infrastructure as later-stage additions rather than mandatory components of the initial system.

---

# Why a Modular Monolith?

The project deliberately avoids starting with microservices.

A modular monolith provides:

* clear feature boundaries
* simpler deployment
* simpler local development
* easier debugging
* shared TypeScript types
* simpler transactions
* lower infrastructure complexity
* a path toward future service extraction

The important distinction is:

```text
Monolith
≠
Unstructured code
```

This project is a **structured modular monolith**.

Each domain has clear boundaries while the application remains deployable as a single backend.

---

# Design Philosophy

The project follows these principles:

### Feature ownership

Each feature owns its:

* routes
* controllers
* services
* models
* validation
* types
* realtime behavior

### Explicit authorization

Authorization is represented explicitly through:

```text
Roles
Permissions
Policies
```

### Backend security

Security decisions are enforced on the backend.

### Realtime security

Socket connections and room membership are also authorized.

### Testability

Business logic is separated from transport and persistence concerns so it can be tested independently.

### Incremental complexity

Infrastructure is introduced when it solves a real problem.

---

# Current Repository

Repository:

`github.com/harshitd99/trello`

Primary branch:

```text
main
```

Remote:

```text
git@github.com:harshitd99/trello.git
```

The local repository is configured to track:

```text
origin/main
```

---

# License

This project is currently intended as a learning and engineering portfolio project.

Add the final license here once the project's licensing decision has been made.

---

# Author

**Harshit Dubey**

GitHub:

`github.com/harshitd99`
