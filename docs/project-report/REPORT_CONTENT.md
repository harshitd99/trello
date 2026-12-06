# TRELLO: REAL-TIME COLLABORATIVE WORK MANAGEMENT PLATFORM

**B.Tech Major Project Report**

- **Candidate:** HARSHIT DUBEY
- **Roll Number:** 243025101
- **Degree:** Bachelor of Technology in Computer Science and Engineering
- **Department:** Department of Computer Science & Engineering, College of Smart Computing
- **University:** COER University, Roorkee, Uttarakhand
- **Project Supervisor:** Miss Yadika Prasad
- **Submission Year:** 2026
- **Inspected Repository State:** Branch `main`, Commit `745e99a` (`final README.md`), Verification Date `2026-12-06`

---

## FRONT MATTER PLACEHOLDERS & INSTITUTIONAL DECLARATIONS

### Certificate (Draft Specimen)

It is certified that the work contained in the project report titled **"TRELLO: REAL-TIME COLLABORATIVE WORK MANAGEMENT PLATFORM"**, by **"HARSHIT DUBEY"** (Roll No. **243025101**), has been carried out under my supervision and that this work has not been submitted elsewhere for a degree.

- **Supervisor:** Miss Yadika Prasad
- **Designation:** [Designation]
- **Department:** Department of Computer Science & Engineering, College of Smart Computing, COER University
- **Date:** [Month, 2026]
- **Signature:** ___________________________

### Declaration

I declare that this written submission represents my ideas in my own words and, where others' ideas or words have been included, I have adequately cited and referenced the original sources. I also declare that I have adhered to all principles of academic honesty and integrity and have not misrepresented, fabricated, or falsified any idea, data, fact, or source in my submission. I understand that any violation of the above will be cause for disciplinary action by the Institute and may also evoke penal action from sources not properly cited or from whom proper permission has not been taken.

- **Signature:** ___________________________
- **Date:** ___________________________
- **Name:** HARSHIT DUBEY
- **Roll No.:** 243025101

### Acknowledgements

I would like to express my sincere gratitude to my supervisor, **Miss Yadika Prasad**, [Designation], Department of Computer Science & Engineering, COER University, for her invaluable guidance, continuous support, and encouragement throughout the course of this project. Her insightful feedback and patience helped me shape both the direction and the quality of this work.

I am also thankful to **[Head of Department Name]**, Head of the Department of Computer Science & Engineering, for providing the necessary facilities and a conducive environment to carry out this project.

I extend my heartfelt thanks to the faculty and staff of the department for their support at various stages of this project, and to my friends and classmates for their helpful suggestions and encouragement.

Finally, I am deeply grateful to my family for their constant support, patience, and encouragement, without which this project would not have been possible.

---

## LIST OF ABBREVIATIONS AND NOMENCLATURE

| Abbreviation | Full Form                                      |
| ------------ | ---------------------------------------------- |
| ACID         | Atomicity, Consistency, Isolation, Durability  |
| API          | Application Programming Interface              |
| CI/CD        | Continuous Integration / Continuous Deployment |
| CORS         | Cross-Origin Resource Sharing                  |
| CSCW         | Computer-Supported Cooperative Work            |
| CSP          | Content Security Policy                        |
| DnD          | Drag and Drop                                  |
| DTO          | Data Transfer Object                           |
| E2E          | End-to-End                                     |
| ERD          | Entity-Relationship Diagram                    |
| GHCR         | GitHub Container Registry                      |
| HS256        | HMAC using SHA-256                             |
| HSTS         | HTTP Strict Transport Security                 |
| HTTP / HTTPS | Hypertext Transfer Protocol / Secure           |
| IDOR         | Insecure Direct Object Reference               |
| JWT          | JSON Web Token                                 |
| MVC          | Model-View-Controller                          |
| ODM          | Object Document Mapper                         |
| OWASP        | Open Worldwide Application Security Project    |
| RBAC         | Role-Based Access Control                      |
| REST         | Representational State Transfer                |
| RTL          | React Testing Library                          |
| SHA-256      | Secure Hash Algorithm 256-bit                  |
| SPA          | Single-Page Application                        |
| SSRF         | Server-Side Request Forgery                    |
| TLS          | Transport Layer Security                       |
| TTL          | Time-to-Live                                   |
| UI / UX      | User Interface / User Experience               |
| URL          | Uniform Resource Locator                       |
| WSS          | WebSocket Secure                               |

---

## ABSTRACT

Modern software engineering and knowledge-work teams rely heavily on visual task-management platforms to coordinate deliverables, assign responsibilities, and maintain shared situational awareness. Disconnected spreadsheets, ad-hoc chat threads, and static issue trackers often fragment project state, obscure ownership, and introduce synchronisation delays across distributed team members. This project presents the design, implementation, and verification of **Trello: Real-Time Collaborative Work Management Platform**, a full-stack web application engineered using a **feature-based modular monolith architecture** within a type-safe `pnpm` TypeScript monorepo.

The platform organises collaborative work into a strict multi-tenant hierarchy consisting of Organisations (Workspaces), Boards, Lists, Cards, Comments, and Labels, complemented by persistent audit Activity timelines and deduplicated user Notifications. The system is structured across two deployable applications—`@trello/web` (React 19, TypeScript 5.9, Vite 7, React Router v7, TanStack Query v5, Axios, Socket.IO Client 4.8, and `@dnd-kit`) and `@trello/api` (Express 5.3, Node.js 22, MongoDB 8 with Mongoose 8.24, and Socket.IO 4.8)—supported by three shared workspace packages (`@trello/types`, `@trello/validation`, and `@trello/config`) that eliminate contract drift across client validation, server schemas, and real-time payloads.

Security and data integrity are enforced server-side as first-class architectural invariants. Authentication combines short-lived HS256 JSON Web Token (JWT) access tokens held strictly in client memory with rotating `HttpOnly`, `SameSite=Lax` refresh cookies persisted as SHA-256 digests in MongoDB with Time-to-Live (TTL) expiration and reuse-detection token-family revocation. A centralised, deny-by-default authorisation layer evaluates four organisation roles (`owner`, `admin`, `member`, `viewer`) and three board roles (`admin`, `member`, `viewer`) across 25 explicit permission constants and six pure resource-policy evaluators, minting `WeakSet`-verified `AuthorizedContext` tokens to prevent Insecure Direct Object Reference (IDOR) attacks and cross-tenant privilege escalation. Concurrency-safe list reordering and cross-list card movement preserve unique positional invariants via two-phase `TEMP_POSITION_OFFSET` transitions inside optional MongoDB ACID transactions with compensating rollback fallbacks on standalone servers.

Real-time collaboration is delivered through an authenticated Socket.IO gateway enforcing room-level authorisation (`board:${boardId}`, `organization:${organizationId}`, `user:${userId}`), per-socket sliding-window rate limiting, in-memory board presence tracking, immediate socket room eviction upon member removal or resource deletion, and direct TanStack Query cache patching. Production readiness is further supported through Pino structured log redaction, `X-Request-Id` correlation, Prometheus `/metrics` instrumentation, SSRF-hardened error-tracking telemetry, multi-stage non-root Dockerfiles, Nginx TLS 1.2/1.3 reverse proxy configurations, and GitHub Actions CI/CD workflows.

Static quality gates (`pnpm typecheck`, `pnpm lint`, `pnpm build`, and `pnpm format:check`) passed cleanly across all five workspace packages at commit `745e99a`. Automated `pnpm test` execution passed 50 test files (228 tests) spanning unit, Zod validation, RBAC policy, Supertest API integration, Socket.IO real-time, and React Testing Library suites, while 8 live MongoDB integration files (18 tests) remained skipped because `mongod` and Docker were unavailable inside the sandboxed execution environment. Live browser screenshots were captured from the running React UI backed by the repository's in-memory persistence adapters. Key documented limitations include the single API replica constraint imposed by in-memory rate-limit and presence stores, standalone MongoDB compensating-fallback semantics, and unprovisioned remote staging infrastructure.

The report is organised into five chapters: Chapter 1 introduces the problem domain, objectives, and scope; Chapter 2 reviews collaborative work literature and architectural paradigms; Chapter 3 details system methodology, schemas, security, and design; Chapter 4 presents implementation evidence, UI screenshots, and test results; and Chapter 5 concludes with verified outcomes and future enhancements.

**Keywords:** Collaborative Work Management, Kanban, Modular Monolith, Role-Based Access Control (RBAC), Real-Time Collaboration, Socket.IO, JSON Web Tokens (JWT), MongoDB, TypeScript.

---

# CHAPTER 1: INTRODUCTION

## 1.1 Introduction

Digital collaboration has become a foundational requirement for modern software development teams, academic research groups, and enterprise project organisations. Coordinating multi-person deliverables requires more than static task lists; teams must decompose objectives into structured stages, assign accountability, track deadlines, discuss work in context, and observe updates from collaborators without manual polling or stale state. Visual Kanban-based work management systems address this need by modelling workflows as boards composed of ordered lists and movable task cards.

This project implements a full-stack **Real-Time Collaborative Work Management Platform (Trello)** built with modern TypeScript engineering practices. Rather than constructing a fragile prototype or an over-fragmented distributed system, the implementation adopts a **feature-based modular monolith architecture** hosted in a `pnpm` workspace monorepo. Shared domain types, Zod validation schemas, and environment rules are centralised in workspace packages (`@trello/types`, `@trello/validation`, `@trello/config`) and consumed uniformly by both the React 19 frontend (`@trello/web`) and the Express 5 + Socket.IO + MongoDB 8 backend (`@trello/api`).

## 1.2 Background of Collaborative Work Management Systems

Computer-Supported Cooperative Work (CSCW) systems emerged to bridge communication gaps among distributed contributors working toward common goals [1]. Early groupware focused on shared document editing and messaging, whereas contemporary collaborative work management (CWM) platforms unify task state, role-governed workspaces, contextual discussions, audit trails, and live notifications into a single interactive interface.

In software engineering, Kanban boards—characterised by visual workflow columns, ordered work items, and explicit state transitions—have demonstrated measurable benefits in workflow visibility and bottleneck detection [2]. However, translating a visual board into a reliable multi-tenant web application introduces non-trivial engineering challenges: maintaining strict tenant isolation across workspaces and boards, preventing race conditions when concurrent users reorder lists or move cards, protecting browser sessions against cross-site scripting (XSS) token theft, and synchronising state instantaneously across connected clients without leaking private board updates to unauthorised observers.

## 1.3 Problem Statement

Teams relying on ad-hoc communication channels, unversioned spreadsheets, or single-user to-do lists experience three recurring operational problems:

1. **Fragmented Workflow Visibility:** Task ownership, status transitions, labels, due dates, and review comments are scattered across disconnected tools, making it difficult to assess project progress accurately.
2. **Insecure or Coarse Access Control:** Many lightweight task applications check only whether a user is authenticated, neglecting hierarchical resource ownership. Without server-side verification of workspace and board memberships, knowing an entity identifier can expose sensitive resources via Insecure Direct Object References (IDOR).
3. **Stale State and Concurrency Conflicts:** Polling-based interfaces display outdated card positions and comments when multiple users edit a board simultaneously, while naive positional updates can corrupt ordering indices or fail under concurrent drag-and-drop operations.

The system addressed in this report solves these challenges through a layered, type-safe, real-time collaborative platform in which every HTTP endpoint and WebSocket room enforces hierarchical Role-Based Access Control (RBAC) and resource-level policies, while positional updates and live broadcasts maintain consistent state across clients.

## 1.4 Motivation

Building a collaborative platform with production-oriented engineering rigour provides an opportunity to integrate full-stack TypeScript design, secure session lifecycle management, policy-driven authorisation, transactional persistence patterns, real-time WebSocket state synchronisation, and containerised deployment into one cohesive system. A key architectural motivation was demonstrating that a **modular monolith**—when structured around clean vertical feature slices, repository interfaces, and shared contracts—delivers strong maintainability, rapid testability, and straightforward deployment without incurring premature distributed-systems complexity.

_(Note on Reference Synopsis: The external synopsis file supplied alongside the project guidelines, `trello-synopsis(2).pdf`, contained a proposal for an unrelated mobile blockchain project, "SolScan Lite: Solana Wallet Balance Checker", rather than a Trello proposal. In accordance with repository-truth requirements, this report documents the actual implemented Trello codebase and uses the repository's own architecture documentation in `docs/architecture/README.md` and `README.md` as its baseline.)_

## 1.5 Project Objectives

The primary engineering objectives achieved in the repository are:

1. **Multi-Tenant Workspace and Board Hierarchy:** Implement complete CRUD workflows for Organisations (Workspaces), Members, Boards, Lists, Cards, Comments, and Labels backed by MongoDB schemas and Mongoose indexes.
2. **Secure Session Management:** Implement `bcrypt` password hashing with timing-safe unknown-email comparison, in-memory HS256 JWT access tokens, and rotating `HttpOnly` refresh cookies persisted as SHA-256 hashes with reuse-detection family revocation.
3. **Deny-by-Default RBAC and IDOR Protection:** Enforce organisation-level and board-level role hierarchies and resource-policy checks server-side across every HTTP route, domain service, and Socket.IO room join.
4. **Concurrency-Safe Ordering and Cascades:** Guarantee unique contiguous list and card positions using two-phase `TEMP_POSITION_OFFSET` transitions inside optional MongoDB ACID transactions with compensating rollback fallbacks on standalone instances.
5. **Real-Time Collaboration and Auditability:** Synchronise board mutations, user presence, activity audit feeds, and deduplicated user notifications in real time over Socket.IO with immediate room eviction upon revocation.
6. **Production Hardening and Automated Verification:** Provide structured Pino logging, Prometheus metrics, SSRF-hardened error telemetry, multi-stage non-root Docker builds, Nginx TLS configs, GitHub Actions CI/CD definitions, and multi-layer automated tests.

## 1.6 Scope of the Project

The implemented platform targets software teams, student project groups, and small-to-medium organisations requiring structured, real-time Kanban project tracking.

**Included within the implemented scope:**

- Email/password user registration, login, session restoration, token refresh rotation, and logout.
- Multi-workspace organisation management with unique slug generation and cascade deletion.
- Organisation and board membership management under four organisation roles and three board roles.
- Kanban board interface with drag-and-drop list/card reordering (`@dnd-kit` and HTML5 DnD), filtering by search/assignee/label, archive toggles, and 2-column card detail modals with `?cardId=` URL deep-linking.
- Comment threads with author-only editing and board-admin moderation, plus board-scoped hex-coloured labels.
- Scoped activity feeds (organisation, board, card) with board-visibility filtering and deduplicated in-app notifications.
- Live Socket.IO presence and cache synchronisation, light/dark theme modes, and containerised deployment definitions.

**Explicitly excluded product scope boundaries** (confirmed in `README.md` and `SettingsPage.tsx`):

- Third-party OAuth providers, self-service password reset, email verification, and self-service profile/avatar editing endpoints.
- Card checklists, binary file attachments, and workspace billing.
- Global cross-board card search (the `/search` view queries organisations and boards globally via API, filters active workspace members client-side, and searches cards within a user-selected board).

## 1.7 Proposed Solution

The implemented solution employs a monorepo managed with `pnpm` (`pnpm-workspace.yaml`), separating shared contracts from runtime applications. On the backend, Express 5 routes pass incoming requests through request-ID correlation, Prometheus metrics capture, Pino request logging, Helmet security headers, strict origin CORS, rate limiting, JWT authentication, Zod schema validation, and `AuthorizationService` middleware before delegating to domain services and Mongoose repositories. Domain mutations emit structured events to `createDomainEventHandler`, which persists audit `Activity` records, dispatches deduplicated `Notification` documents, and publishes typed packets via `RealtimeGateway` to authorised Socket.IO rooms. On the frontend, React 19 and TanStack Query v5 manage server state with optimistic drag-and-drop updates, single-flight 401 refresh interception in Axios, and live Socket.IO cache patching in `SocketProvider`.

## 1.8 Main Contributions

1. **Type-Safe Monorepo Contract Sharing:** Elimination of schema drift between React forms/API clients and Express/Socket.IO handlers via `@trello/types`, `@trello/validation`, and `@trello/config`.
2. **Hardened Authorisation Architecture:** Six pure policy evaluators paired with `WeakSet`-tracked `AuthorizedContext` tokens (`assertAuthorizedContext`) that prevent context forgery and cross-board/cross-organisation IDOR.
3. **Topology-Adaptive Ordering and Cascades:** `runWithOptionalTransaction` supporting both replica-set MongoDB ACID transactions and standalone MongoDB compensating rollbacks, combined with two-phase `TEMP_POSITION_OFFSET = 1_000_000` positional isolation.
4. **Security-Aware Real-Time Synchronisation:** Authenticated Socket.IO handshakes, room-level authorisation, self-echo invalidation skipping, expired-token reconnect refresh, and automatic socket eviction on member removal or board/organisation deletion.
5. **Comprehensive Test and Infrastructure Baseline:** 246 automated tests defined across Vitest/Supertest/RTL/live-Mongo suites (228 passing in-sandbox, 18 Mongo-gated), a 15-workflow Playwright E2E specification, non-root Docker images, Nginx TLS configs, and pinned GitHub Actions pipelines.

## 1.9 Overview of the Implemented System

At commit `745e99a`, the platform comprises **11 backend feature modules** (`users`, `auth`, `organizations`, `members`, `boards`, `lists`, `cards`, `comments`, `labels`, `activity`, `notifications`), **12 Mongoose models**, **50+ REST endpoints** under `/api/v1` (plus `/health`, `/health/ready`, `/metrics`), **5 client-to-server** and **28 server-to-client** typed Socket.IO events, and **11 client routes** in `@trello/web`. All core backend modules and frontend workflows have been verified through executed typechecking, linting, builds, unit tests, integration tests, and live UI inspection.

## 1.10 Organisation of the Report

The remainder of this report is structured as follows:

- **Chapter 2 (Literature Review)** examines collaborative work systems, compares existing platforms (Trello, Jira, Asana), and surveys academic literature on modular monoliths, RBAC, JWT security, WebSockets, and document databases.
- **Chapter 3 (Methodology and System Design)** documents requirements, modular monolith architecture, 12 MongoDB schemas with an ER diagram, authentication/authorisation mechanics, REST and Socket.IO interfaces, security controls, observability, and deployment design.
- **Chapter 4 (Implementation, Results and Discussion)** presents development environment evidence, module implementation walkthroughs, seven genuine application screenshots, executed test and build results, an implementation evidence matrix, and known limitations.
- **Chapter 5 (Conclusion and Future Scope)** summarises achieved objectives, engineering contributions, limitations, and concrete directions for future evolution.

---

# CHAPTER 2: LITERATURE REVIEW

## 2.1 Introduction

Collaborative task-management systems combine concepts from Computer-Supported Cooperative Work (CSCW), software architecture, access control theory, and real-time distributed web protocols. This chapter critically reviews foundational academic literature, industry standards, and existing commercial platforms to contextualise the architectural and security decisions embodied in the implemented Trello platform.

## 2.2 Evolution of Collaborative Work Management Systems

In their seminal work on groupware, Ellis, Gibbs, and Rein [1] defined groupware as computer-based systems supporting groups engaged in a common task through an interface to a shared environment. Their taxonomy identified concurrency control, notification of state changes, user awareness (presence), and responsiveness as persistent challenges in multi-user collaborative systems. Early desktop groupware relied on proprietary client-server protocols over local area networks, limiting cross-platform accessibility.

With the emergence of Web 2.0 and modern single-page applications (SPAs), collaborative work management shifted to browser-based interfaces structured around visual Kanban boards. Ahmad, Dennehy, Conboy, and Oivo [2] conducted a systematic mapping study of Kanban in software engineering, finding that visualising workflow states, limiting work visibility bottlenecks, and maintaining transparent task histories significantly improve team coordination and delivery predictability. Contemporary CWM systems extend basic Kanban boards with workspace multi-tenancy, fine-grained permissions, audit logs, and instantaneous WebSocket synchronisation.

## 2.3 Existing Project Management Platforms

Three widely adopted platforms illustrate the design spectrum of modern collaborative work management:

1. **Atlassian Trello:** Popularised the lightweight Kanban paradigm of workspaces, boards, lists, and cards with drag-and-drop manipulation, labels, due dates, comments, and real-time updates [15]. Its strength lies in low cognitive overhead and rapid onboarding, though complex enterprise governance often requires paid add-ons ("Power-Ups").
2. **Atlassian Jira:** Designed for structured software engineering workflows, offering customisable issue schemas, sprint backlogs, JQL querying, and deep workflow state machines [16]. While highly expressive for large engineering organisations, its configuration complexity introduces steep setup and maintenance overhead for smaller teams.
3. **Asana:** Combines list, board, timeline, and workload views with rule-based task automation and cross-project portfolios [17]. Asana emphasises multi-view task tracking and dependency graphs, trading the simplicity of pure board-centric modelling for broader enterprise work-graph abstractions.

## 2.4 Review of Existing Solutions

Academic and engineering analyses of web-based CWM platforms highlight common trade-offs between usability, security, and architectural complexity:

- **Interface Simplicity vs. Feature Density:** Platforms optimised for enterprise reporting (such as Jira) often overwhelm small teams with mandatory fields and deep configuration trees, whereas minimalist tools frequently omit workspace-level RBAC or structured audit trails.
- **Security Boundaries in Multi-Tenant SaaS:** According to the OWASP Top 10:2021, Broken Access Control (`A01:2021`)—including Insecure Direct Object References (IDOR) and privilege escalation—ranks as the most prevalent critical web application vulnerability [9]. Multi-tenant collaborative tools are especially susceptible when nested resources (lists, cards, comments) are fetched directly by identifier without traversing parent board and organisation memberships.
- **Session Storage Trade-offs:** Storing long-lived bearer tokens in browser `localStorage` exposes credentials to XSS exfiltration, whereas pure cookie-based sessions without CSRF safeguards or token rotation risk session fixation and replay attacks [11].

## 2.5 Comparison of Existing Systems

Table 2.1 compares Atlassian Trello, Jira, Asana, and the implemented platform across architectural and functional dimensions relevant to this B.Tech project.

**Table 2.1: Functional and Architectural Comparison of Collaborative Work Management Systems**

| Criterion                        | Commercial Trello [15]                    | Atlassian Jira [16]                          | Asana [17]                             | Implemented Trello Platform                                             |
| -------------------------------- | ----------------------------------------- | -------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------- |
| **Primary Workflow Model**       | Kanban (Workspaces, Boards, Lists, Cards) | Issue Tracking, Scrum & Kanban Workflows     | Work Graph (Lists, Boards, Timelines)  | Hierarchical Kanban (Orgs, Boards, Lists, Cards)                        |
| **Access Control Granularity**   | Workspace & Board roles (tier-dependent)  | Project schemes & custom permission matrices | Team, Project & Task-level permissions | Dual Org (4 roles) & Board (3 roles) RBAC + 6 IDOR policies             |
| **Real-Time Collaboration**      | Live board updates & presence             | Issue updates & notifications                | Live task updates & inbox              | Authenticated Socket.IO rooms, presence, live cache patching & eviction |
| **Auditability & Notifications** | Activity log & notification centre        | Audit log & configurable schemes             | Task stories & inbox                   | Scoped Org/Board/Card activity feeds + deduplicated notifications       |
| **Deployment Transparency**      | Proprietary SaaS                          | Cloud SaaS / Data Center                     | Proprietary SaaS                       | Open TypeScript modular monolith, Docker & Nginx TLS                    |
| **Scope Limitations**            | Enterprise features gated by tier         | High configuration complexity                | Complex work-graph overhead            | No OAuth, checklists, attachments, or global cross-board card search    |

## 2.6 Software Architectural Approaches

Modern web backends generally follow one of three structural styles: unstructured monoliths, microservices, or modular monoliths.

Roy Fielding's REST architectural style [3] established stateless client-server communication, layered intermediaries, and uniform resource interfaces as the foundation for scalable HTTP APIs. When scaling teams and codebases, organisations frequently adopt microservices—small, independently deployable services communicating over network boundaries. However, Dragoni et al. [4] and Kalske, Mäkitalo, and Mikkonen [7] document substantial operational costs associated with premature microservice adoption, including distributed tracing complexity, eventual consistency hazards, network latency, and DevOps overhead. Similarly, Fritzsch et al. [5] found in an empirical industry study that microservice migrations frequently fail or stall when domain boundaries are poorly understood inside the original codebase.

## 2.7 Feature-Based Modular Monolith Architecture

To capture structural modularity without distributed network overhead, software architects increasingly advocate the **Modular Monolith** pattern as either an enduring architecture or a disciplined intermediate stage [5], [6]. In a modular monolith, a single deployable runtime is partitioned into cohesive, domain-aligned vertical modules that communicate through explicit programmatic interfaces rather than over-the-wire RPCs.

Eski and Buzluca [6] demonstrated that enforcing strict module boundaries inside a monolithic codebase simplifies refactoring and preserves an unambiguous extraction path should scaling bottlenecks later arise. In this project, adopting a **feature-based modular monolith** enables:

- Vertical encapsulation (`routes`, `controller`, `service`, `repository`, `model`) per domain capability (`auth`, `organizations`, `members`, `boards`, `lists`, `cards`, `comments`, `labels`, `activity`, `notifications`).
- Compile-time type safety across module boundaries and shared `@trello/*` packages.
- Single-process ACID transaction coordination and deterministic integration testing without distributed service orchestration.

## 2.8 Authentication and Authorization in Collaborative Applications

Authentication establishes caller identity, whereas authorisation determines permitted actions on specific resources. Sandhu, Coyne, Feinstein, and Youman [8] formalised Role-Based Access Control (RBAC) models (`RBAC0`–`RBAC3`), demonstrating how assigning permissions to roles—and organising roles into dominance hierarchies—reduces administrative complexity compared to per-user access control lists. However, pure RBAC cannot express instance-level relationships such as "user _u_ may edit comment _c_ only if _u_ is the author of _c_, or may access card _k_ only if _k_ belongs to a board _b_ within an organisation _o_ of which _u_ is an active member." Consequently, modern collaborative systems combine RBAC role matrices with resource-level policy evaluation (Attribute/Relationship-Based Access Control) to mitigate OWASP `A01:2021` Broken Access Control [9].

For stateless API authentication, RFC 7519 defines JSON Web Tokens (JWT) as compact, URL-safe, cryptographically signed claims structures [10]. Following OWASP Session Management best practices [11], combining short-lived in-memory access JWTs with `HttpOnly`, `SameSite` refresh cookies and server-side refresh token rotation with reuse detection limits both XSS token theft and replay windows.

## 2.9 Real-Time Communication Technologies

Traditional HTTP request-response communication cannot efficiently push server-side mutations to connected browsers; short polling wastes bandwidth and increases latency, while HTTP long polling introduces repeated header and connection overhead. RFC 6455 standardised the **WebSocket Protocol** [12], enabling full-duplex, low-overhead bidirectional framing over a single upgraded TCP connection on ports 80 and 443.

Higher-level libraries such as **Socket.IO** [13] build atop WebSocket (with HTTP long-polling fallback) to provide automatic reconnection, room-based multiplexing, acknowledgements, and handshake middleware. In multi-tenant applications, real-time gateways must authenticate connection handshakes, authorise every room subscription against current membership state, enforce per-connection event rate limits, and actively evict sockets when access is revoked.

## 2.10 Database Technologies for Collaborative Applications

Collaborative task platforms manage interconnected, hierarchical entities (organisations, boards, lists, cards, embedded label/assignee references, and heterogeneous activity metadata). Document-oriented databases such as **MongoDB** [14] store JSON-like BSON documents that map naturally to TypeScript domain objects while supporting compound unique indexes (for positional integrity), TTL indexes (for automatic refresh-token expiry), and multi-document ACID transactions on replica-set topologies. Using Mongoose as an Object Document Mapper (ODM) adds schema validation, pre-validation normalisation hooks, lean read projections, and clean repository abstraction.

## 2.11 Identified Research and Implementation Gap

Reviewing existing literature and open-source task-management implementations reveals a recurring gap in academic and mid-scale engineering projects:

1. **Superficial Security Enforcement:** Many academic Trello clones implement JWT login but lack resource-level hierarchy validation, allowing cross-board IDOR or self-privilege escalation, and store JWTs insecurely in `localStorage`.
2. **Unsafe Ordering and Cascade Semantics:** Drag-and-drop list and card reordering frequently suffers from duplicate-position race conditions or orphaned child comments/notifications when parent boards or lists are deleted.
3. **Disconnected Real-Time and Audit Flows:** Real-time socket events are often broadcast globally or without room authorisation, and audit trails are rarely coupled consistently with deduplicated user notifications.
4. **Absence of Operational Hardening:** Academic prototypes seldom incorporate structured log redaction, Prometheus metrics, SSRF-safe telemetry, non-root container builds, and automated multi-layer test suites.

This project directly addresses these four gaps within an accessible, verifiable modular monolith codebase.

## 2.12 Chapter Summary

This chapter traced the evolution of groupware and Kanban-based CWM platforms, compared commercial systems against the implemented scope, and reviewed peer-reviewed literature and technical standards governing modular monolith architectures, RBAC and IDOR prevention, JWT session lifecycle, WebSocket/Socket.IO communication, and MongoDB persistence. Chapter 3 translates these architectural foundations into the concrete system design and methodology of the implemented platform.

---

# CHAPTER 3: METHODOLOGY AND SYSTEM DESIGN

## 3.1 Introduction

This chapter details the engineering methodology, functional and non-functional requirements, system architecture, database schemas, authentication and authorisation mechanisms, REST and Socket.IO interfaces, security hardening, observability, testing strategy, and deployment topology verified directly from the repository source code at commit `745e99a`.

## 3.2 Development Methodology

The system was developed using an **iterative, phase-gated modular engineering methodology** documented across Phases 0–22 in `README.md` and reflected in the Git commit history. Development progressed vertically from foundational monorepo contracts and security primitives toward user-facing features and operational hardening:

1. **Foundation and Shared Contracts (Phases 0–2):** Establishment of `pnpm` workspaces, TypeScript composite project references, `@trello/config`, `@trello/types`, `@trello/validation`, Express 5 middleware pipeline, Pino logging, and MongoDB connection lifecycle.
2. **Core Security Boundary (Phases 3–5):** Implementation of `bcrypt` + JWT + rotating refresh cookies, frontend single-flight refresh (`apiClient`), and centralised RBAC + six resource-policy evaluators (`AuthorizationService`).
3. **Incremental Vertical Domain Slices (Phases 6–15):** Sequential delivery of Organisations, Members, Boards, Lists (two-phase ordering), Cards (movement and assignees), Comments, Labels, Activity feeds, Notifications, and Socket.IO real-time collaboration.
4. **UI Refresh, Testing, and Production Hardening (Phases 16–22):** Modernisation of `@trello/web` with CSS light/dark design tokens, `@dnd-kit` drag-and-drop, comprehensive Vitest/Supertest/Mongo/RTL/Playwright test suites, non-root Docker + Nginx TLS configurations, Prometheus `/metrics`, and SSRF-hardened error telemetry.

## 3.3 Requirement Analysis

Requirements were derived from collaborative Kanban workflows and verified against the latest repository implementation. Every requirement listed in Tables 3.1 and 3.2 corresponds to source code confirmed in `apps/api`, `apps/web`, and `packages/*`.

## 3.4 Functional Requirements

**Table 3.1: Verified Functional Requirements of the Implemented System**

| ID        | Category                 | Functional Requirement Description                                                                                                                                                         | Implementing Modules                                                         |
| --------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| **FR-01** | Authentication           | Register new user accounts (`username`, `name`, `email`, `password`) with unique email/username enforcement and immediate session issuance.                                                | `modules/auth`, `modules/users`, `features/auth`                             |
| **FR-02** | Authentication           | Authenticate existing users, restore sessions via `HttpOnly` refresh cookies, rotate refresh tokens atomically with reuse detection, and revoke families on logout.                        | `AuthService`, `JwtService`, `apiClient.ts`, `AuthProvider.tsx`              |
| **FR-03** | Organisations            | Create, list (paginated and searchable), view, update, and cascade-delete workspaces with automatic `owner` membership and unique slug enforcement.                                        | `modules/organizations`, `features/organizations`                            |
| **FR-04** | Members                  | Add registered users by email or ID (`admin`, `member`, `viewer`), list members, update roles under hierarchy rules, and remove members with cascade cleanup and socket eviction.          | `modules/members`, `features/members`                                        |
| **FR-05** | Boards                   | Create boards inside organisations, list accessible boards with archive/search filters, manage board memberships (`admin`, `member`, `viewer`), archive/update, and cascade-delete boards. | `modules/boards`, `features/boards`                                          |
| **FR-06** | Lists                    | Create, rename, archive/unarchive, reorder atomically (`PATCH /reorder`), and delete ordered board columns with position compaction and card cascades.                                     | `modules/lists`, `features/lists`                                            |
| **FR-07** | Cards                    | Create, edit (`title`, `description`, `dueDate`, `assigneeIds`, `labelIds`, `isArchived`), move within/across same-board lists, filter on board, deep-link (`?cardId=`), and delete cards. | `modules/cards`, `features/cards`                                            |
| **FR-08** | Comments & Labels        | Post, view, author-edit (`editedAt`), and author/board-admin delete card comments; create, update, delete, and attach/detach board-unique hex-coloured labels.                             | `modules/comments`, `modules/labels`, `features/comments`, `features/labels` |
| **FR-09** | Activity & Notifications | Record persistent audit events across domain mutations (with board-visibility scoping on org feeds) and dispatch deduplicated, self-suppressed notifications with read/delete controls.    | `modules/activity`, `modules/notifications`, `domain-events.ts`              |
| **FR-10** | Real-Time Collaboration  | Authenticate Socket.IO handshakes, authorise `board:`/`organization:` room joins, broadcast mutations, track online/away board presence, and patch frontend query caches live.             | `apps/api/src/realtime`, `features/realtime`                                 |
| **FR-11** | Search & UX Preferences  | Search workspaces and boards globally via API, search cards within a selected board, filter workspace members, and persist local light/dark theme and sidebar density preferences.         | `SearchPage.tsx`, `SettingsPage.tsx`, `ThemeProvider.tsx`                    |

## 3.5 Non-Functional Requirements

**Table 3.2: Verified Non-Functional Requirements (Achieved vs. Design Goals)**

| Category                          | Requirement & Implemented Mechanism                                                                                                                                                                                      | Verification Status                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| **Security**                      | Server-side RBAC + resource policies (`AuthorizationService`), `bcrypt` (cost 12 default / min 10 prod), HS256 JWTs, `HttpOnly` cookies, Helmet, strict CORS, rate limiting, SSRF webhook IP pinning, and log redaction. | **Achieved & Verified** in unit/integration tests; external pentest not conducted.          |
| **Modularity**                    | Vertical feature modules with repository interfaces, shared `@trello/types` and `@trello/validation` contracts, and explicit `WeakSet` authorisation guards.                                                             | **Achieved & Verified** via TypeScript project references and ESLint.                       |
| **Consistency**                   | Unique compound indexes on positions and memberships; optional MongoDB ACID transactions with compensating rollback on standalone servers.                                                                               | **Achieved** in code; live `mongo:8` rollback tests skipped in sandbox.                     |
| **Maintainability & Testability** | Strict TypeScript (`strict: true`), Prettier formatting, ESLint 9, and repository dependency injection enabling fast in-memory integration testing.                                                                      | **Achieved & Verified** (`pnpm typecheck`, `lint`, `test`, `format:check`).                 |
| **Observability**                 | `X-Request-Id` correlation, Pino JSON logging, Prometheus `/metrics` (`prom-client`), and fingerprinted error telemetry (`StructuredErrorTracker`).                                                                      | **Achieved & Verified** in `observability.test.ts` and `logger.test.ts`.                    |
| **Scalability**                   | Stateless JWT HTTP endpoints and single-replica Socket.IO server (`deploy.replicas: 1`), structured for future Redis adapter addition.                                                                                   | **Design Goal** (currently bounded to 1 API replica due to in-memory presence/rate limits). |

## 3.6 System Architecture

The platform implements a **feature-based modular monolith** managed as a `pnpm` monorepo across two applications (`@trello/api`, `@trello/web`) and three shared packages (`@trello/types`, `@trello/validation`, `@trello/config`). Figure 3.1 illustrates the high-level system architecture, highlighting the separation between client tier, shared compile-time/runtime packages, reverse proxy, modular backend, and MongoDB persistence.

![Overall System Architecture](report_assets/diagrams/fig_3_1_system_architecture.png)

**Figure 3.1:** Overall System and Feature-Based Modular Monolith Architecture (`docs/architecture/README.md`, `apps/api`, `apps/web`, `packages/*`).

## 3.7 Feature-Based Modular Monolith Architecture

Inside `apps/api/src/modules/`, each domain capability encapsulates its own vertical slice comprising:

- **Routes (`*.routes.ts`):** Mounts authentication, Zod validation (`validateRequest`), and Phase 5 authorisation middleware.
- **Controller (`*.controller.ts`):** Translates Express `Request`/`Response` objects into typed service inputs and standard `ApiSuccessResponse` JSON envelopes.
- **Service (`*.service.ts`):** Enforces `assertAuthorizedContext`, executes domain business rules, coordinates cascades, and emits `DomainEventPayload` notifications/activities.
- **Repository (`*.repository.ts`):** Isolates Mongoose queries, projections, unique-error mapping, and transaction/compensating-fallback logic behind TypeScript interfaces (enabling deterministic in-memory test doubles).
- **Model (`*.model.ts`):** Defines Mongoose schemas, pre-validate field normalisation, compound/TTL indexes, and `toPublic*` DTO sanitisers.

Figure 3.2 traces the strict seven-stage HTTP request pipeline enforced by `apps/api/src/app.ts` and `apps/api/src/routes/index.ts`.

![Backend HTTP Request Lifecycle](report_assets/diagrams/fig_3_2_request_lifecycle.png)

**Figure 3.2:** Backend HTTP Request Lifecycle and Layered Processing Pipeline (`apps/api/src/app.ts`, `apps/api/src/middleware/`).

## 3.8 Frontend Architecture

The frontend application (`apps/web/src/`, React `19.3.1`, TypeScript `5.9.3`, Vite `7.3.8`) uses a layered provider tree in `App.tsx` (`ErrorBoundary -> ThemeProvider -> ToastProvider -> QueryProvider -> AuthProvider -> AppRouter`) and lazy-loaded route splitting in `AppRouter.tsx`.

Key architectural mechanisms verified in source code include:

- **Routing and Guards:** `PublicRoute` redirects authenticated users from `/login` and `/signup` to `/dashboard`; `ProtectedRoute` waits for initial session restoration before gating `/dashboard`, `/workspaces/:workspaceId`, `/boards`, `/boards/:boardId`, `/members`, `/notifications`, `/activity`, `/search`, and `/settings`.
- **API Client & Single-Flight Refresh (`apiClient.ts`):** Attaches `Authorization: Bearer <accessToken>` from in-memory `tokenStore.ts` and sets `withCredentials: true`. Upon receiving `401 Unauthorized` on non-auth endpoints, concurrent requests share a single `inFlightRefresh` promise to `POST /api/v1/auth/refresh`, preventing false refresh-token reuse detection.
- **Drag-and-Drop and Optimistic UI (`BoardListsCanvas.tsx`):** Integrates `@dnd-kit/core` and `@dnd-kit/sortable` (`PointerSensor`, `TouchSensor`, `KeyboardSensor`) alongside HTML5 drag-and-drop and keyboard arrows, applying optimistic cache updates with rollback on server rejection.
- **Deep-Linking & Conflict Awareness (`CardDetailModal.tsx`):** Syncs `?cardId=` URL query parameters to open the 2-column card modal directly from notifications, search results, or activity entries, while preserving unsaved local edits against background Socket.IO updates (`prevServerRef`).
- **CSP-Safe Theming (`public/theme-init.js` & `styles/tokens.css`):** Applies light/dark theme classes prior to React hydration without inline `<script>` tags, maintaining strict Content Security Policy compatibility.

Figure 3.3 depicts the frontend provider hierarchy, routing structure, feature slices, and service layer.

![Frontend Application Architecture](report_assets/diagrams/fig_3_3_frontend_architecture.png)

**Figure 3.3:** Frontend Application Architecture (`apps/web/src/`).

## 3.9 Backend Architecture

`apps/api/src/server.ts` bootstraps validated configuration (`initializeConfig()`), connects to MongoDB (`connectDatabase()`), creates the Express application (`createAppWithRuntime()`), configures HTTP keep-alive timeouts (`keepAliveTimeout = 65_000 ms`, `headersTimeout = 66_000 ms`) to avoid half-closed connection `502` races behind Nginx (`60s` upstream default), attaches Socket.IO (`createRealtimeServer()`), and registers graceful `SIGTERM`/`SIGINT` and fatal error shutdown handlers (`10,000 ms` timeout).

All modules and cross-cutting cascade callbacks are wired in `apps/api/src/routes/index.ts` (`registerRoutes`):

- Deleting an **Organization** cascades across notifications, activity, comments, labels, cards, lists, boards, and memberships, and emits `organization:deleted` for immediate socket eviction.
- Removing an **Organization Member** cleans up child board memberships, unassigns the user from cards (`$pull`), removes organisation-scoped user notifications, and evicts matching user sockets.
- Deleting a **Board**, **List**, or **Card** cascades downward to dependent child entities and compacts remaining list/card positions.
- Moving a **Card** updates `listId` across associated `Comment` documents (`updateListIdByCardId`), and deleting a **Label** detaches it from all board cards (`removeLabelFromCards`).

## 3.10 Database Design

The persistence layer uses MongoDB 8 via Mongoose `^8.24.12` across **12 collections** (Table 3.3). Every schema strips internal `__v` and sensitive fields (such as `User.passwordHash`, `RefreshToken.tokenHash`, and `Label.normalizedName`) via `toJSON`/`toObject` transforms and explicit `toPublic*` mappers.

**Table 3.3: Implemented MongoDB Collections, Key Fields, and Indexes**

| Collection (`Model`)                                      | Purpose                       | Key Fields & References                                                                                                                                                                                    | Implemented Indexes                                                                                                                                                             |
| --------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users` (`UserModel`)                                     | User accounts & credentials   | `username`, `email`, `name`, `passwordHash` (`select:false`), `status`, `globalRole`                                                                                                                       | Unique `{email: 1}`, Unique `{username: 1}`, `{status: 1}`                                                                                                                      |
| `refreshtokens` (`RefreshTokenModel`)                     | Hashed refresh token sessions | `userId -> User`, `tokenHash` (SHA-256), `familyId`, `expiresAt`, `revokedAt`, `revokedReason`                                                                                                             | Unique `{tokenHash: 1}`, `{userId: 1, revokedAt: 1}`, `{familyId: 1}`, TTL `{expiresAt: 1}` (`expireAfterSeconds: 0`)                                                           |
| `organizations` (`OrganizationModel`)                     | Multi-tenant workspaces       | `name`, `slug`, `description`, `ownerId -> User`                                                                                                                                                           | Unique `{slug: 1}`, `{ownerId: 1}`, `{name: 1}`                                                                                                                                 |
| `organizationmemberships` (`OrganizationMembershipModel`) | Org membership & role link    | `organizationId -> Organization`, `userId -> User`, `role` (`owner`/`admin`/`member`/`viewer`)                                                                                                             | Unique `{organizationId: 1, userId: 1}`, `{userId: 1, organizationId: 1}`, `{organizationId: 1, role: 1}`, `{organizationId: 1, createdAt: 1, _id: 1}`                          |
| `boards` (`BoardModel`)                                   | Kanban project boards         | `organizationId -> Organization`, `name`, `description`, `createdById -> User`, `isArchived`                                                                                                               | `{organizationId: 1, isArchived: 1, createdAt: -1, _id: -1}`, `{organizationId: 1, name: 1}`, `{createdById: 1}`                                                                |
| `boardmemberships` (`BoardMembershipModel`)               | Board membership & role link  | `boardId -> Board`, `organizationId -> Organization`, `userId -> User`, `role` (`admin`/`member`/`viewer`)                                                                                                 | Unique `{boardId: 1, userId: 1}`, `{userId: 1, organizationId: 1, boardId: 1}`, `{organizationId: 1, userId: 1}`, `{boardId: 1, role: 1}`, `{boardId: 1, createdAt: 1, _id: 1}` |
| `lists` (`ListModel`)                                     | Ordered board columns         | `boardId -> Board`, `organizationId -> Organization`, `name`, `position` (int ≥ 0), `isArchived`                                                                                                           | Unique `{boardId: 1, position: 1}`, `{boardId: 1, isArchived: 1, position: 1}`, `{organizationId: 1, boardId: 1}`                                                               |
| `cards` (`CardModel`)                                     | Task items within lists       | `listId -> List`, `boardId -> Board`, `organizationId -> Organization`, `title`, `description`, `position`, `assigneeIds[] -> User`, `labelIds[] -> Label`, `dueDate`, `isArchived`, `createdById -> User` | Unique `{listId: 1, position: 1}`, `{boardId: 1, listId: 1, isArchived: 1, position: 1}`, `{organizationId: 1, boardId: 1}`, `{boardId: 1, assigneeIds: 1}`                     |
| `comments` (`CommentModel`)                               | Chronological card comments   | `cardId -> Card`, `listId -> List`, `boardId -> Board`, `organizationId -> Organization`, `authorId -> User`, `content`, `editedAt`                                                                        | `{cardId: 1, createdAt: 1, _id: 1}`, `{boardId: 1, cardId: 1}`, `{organizationId: 1, boardId: 1}`, `{authorId: 1}`                                                              |
| `labels` (`LabelModel`)                                   | Board-scoped card tags        | `boardId -> Board`, `organizationId -> Organization`, `name`, `normalizedName`, `color` (`#RRGGBB`)                                                                                                        | Unique `{boardId: 1, normalizedName: 1}`, `{organizationId: 1, boardId: 1}`                                                                                                     |
| `activities` (`ActivityModel`)                            | Immutable domain audit log    | `organizationId`, `boardId`, `listId`, `cardId`, `actorId`, `type` (23 types), `entityType`, `entityId`, `summary`, `metadata`                                                                             | `{boardId: 1, createdAt: -1, _id: -1}`, `{cardId: 1, createdAt: -1, _id: -1}`, `{organizationId: 1, createdAt: -1, _id: -1}`                                                    |
| `notifications` (`NotificationModel`)                     | User inbox alerts             | `recipientId -> User`, `actorId`, `organizationId`, `boardId`, `cardId`, `type` (5 types), `title`, `message`, `isRead`, `readAt`                                                                          | `{recipientId: 1, isRead: 1, createdAt: -1, _id: -1}`, `{recipientId: 1, createdAt: -1, _id: -1}`, `{organizationId: 1, boardId: 1}`, `{cardId: 1}`                             |

Figure 3.6 (placed in Section 3.10 below, numbered as Figure 3.4 in order of appearance—or let's maintain exact sequential chapter figure numbering: Figure 3.1 System Architecture, Figure 3.2 Request Lifecycle, Figure 3.3 Frontend Architecture, Figure 3.4 ER Diagram, Figure 3.5 Authentication Flow, Figure 3.6 Authorisation Hierarchy, Figure 3.7 Real-Time Collaboration Flow, Figure 3.8 Deployment & CI/CD) depicts the complete entity-relationship structure across all 12 collections.

![Database Entity-Relationship Diagram](report_assets/diagrams/fig_3_6_er_diagram.png)

**Figure 3.4:** Database Entity-Relationship Diagram of the 12 Implemented MongoDB Collections (`apps/api/src/modules/*/*.model.ts`).

### 3.10.1 Concurrency-Safe Ordering and Topology-Adaptive Transactions

To guarantee unique contiguous positions (`0, 1, ..., n-1`) under `{ boardId: 1, position: 1 }` and `{ listId: 1, position: 1 }` indexes without transient `E11000` duplicate-key failures during list reordering or cross-list card moves, `MongooseListRepository` and `MongooseCardRepository` implement a **two-phase transition protocol** using `TEMP_POSITION_OFFSET = 1_000_000`. Items being moved are first shifted into temporary slots (`1_000_000 + i`), then placed into their final contiguous positions, with bounded retries (`MAX_POSITION_ATTEMPTS = 6`) if another operation is mid-flight.

Furthermore, `runWithOptionalTransaction` (`apps/api/src/database/transaction.ts`) executes multi-document operations inside MongoDB ACID `session.withTransaction` on replica-set or `mongos` topologies, while transparently falling back to ordered compensating writes (`compensating_fallback`) with explicit rollback handlers when connected to standalone `mongod` servers (detecting error codes `20`, `263`, or `IllegalOperation`).

## 3.11 Authentication and Authorization

Authentication and authorisation are strictly separated architectural responsibilities.

### 3.11.1 Authentication and Token Rotation Lifecycle

1. **Password Hashing (`BcryptPasswordService`):** Passwords are hashed with `bcrypt` (`BCRYPT_SALT_ROUNDS = 12` default; minimum `10` enforced in production). During login (`AuthService.loginUser`), if an email does not exist, `dummyVerify()` executes a constant-cost `bcrypt.compare` against a placeholder hash to mitigate timing-based account enumeration.
2. **Dual-Token Architecture (`JwtService` & `AuthController`):** Login and registration issue a short-lived HS256 access token (`15m` default, `type: 'access'`, validated with `iss` and `aud`) returned in the JSON body, and a long-lived HS256 refresh token (`7d` default, `type: 'refresh'`, `jti`, `familyId`) set in an `HttpOnly`, `SameSite=Lax` cookie scoped to `Path=/api/v1/auth` (`Secure: true` when `NODE_ENV=production`).
3. **Hashed Persistence & Reuse Detection:** Only the SHA-256 hex digest (`hashRefreshToken`) is stored in `RefreshTokenModel`. On `/auth/refresh`, `rotateToken` atomically marks the presented token `revokedReason: 'rotated'` and inserts its successor in the same `familyId`. If an already-revoked token is replayed or loses a concurrent race, `revokeFamily(familyId, 'reuse_detected')` revokes the entire session family and returns `401 Unauthorized`.

![Authentication and Refresh Token Rotation Flow](report_assets/diagrams/fig_3_4_auth_flow.png)

**Figure 3.5:** Authentication Lifecycle, In-Memory Access Token Handling, and Refresh Token Rotation (`apps/api/src/modules/auth/`, `apps/web/src/services/apiClient.ts`).

### 3.11.2 Role-Based Access Control and Resource-Level Policies

Centralised authorisation (`apps/api/src/authorization/`) evaluates permissions server-side against live database memberships on every protected route—never trusting client-supplied role fields. Two distinct role hierarchies exist:

- **Organisation Roles (`ORGANIZATION_ROLES`):** `owner` (rank 4) > `admin` (rank 3) > `member` (rank 2) > `viewer` (rank 1).
- **Board Roles (`BOARD_ROLES`):** `admin` (rank 3) > `member` (rank 2) > `viewer` (rank 1).

Twenty-five explicit permissions (`PERMISSIONS` in `permissions.ts`) govern organisation, member, board, list, card, and comment actions (Tables 3.4 and 3.5). Six pure policy evaluators (`organization.policy.ts`, `member.policy.ts`, `board.policy.ts`, `list.policy.ts`, `card.policy.ts`, `comment.policy.ts`) enforce critical invariants:

- **Board Membership Prerequisite & Viewer Cap (`shared.ts`):** Every board operation requires _both_ active `OrganizationMembership` in `board.organizationId` and `BoardMembership` on `board.id`. Moreover, an organisation `viewer` is forced strictly read-only (`isReadOnlyPermission`) across all boards regardless of board role.
- **Hierarchy & Anti-Self-Modification (`member.policy.ts`, `board.policy.ts`):** Members cannot modify their own roles, admins cannot modify `owner` or peer `admin` accounts, and ownership transfer via member endpoints is disallowed.
- **Cross-Tenant IDOR Guards (`card.policy.ts`, `comment.policy.ts`, `label.service.ts`):** Moving a card validates that `targetList` belongs to the same `boardId` and `organizationId`; assigning users verifies active organisation membership in `board.organizationId`; label attachment verifies matching board/organisation; and comment edits require `comment.authorId === actor.id`, whereas deletion permits author or board `admin`.
- **Unforgeable Context (`WeakSet`):** `AuthorizationService` freezes each granted `AuthorizedContext` into a private module-scoped `WeakSet`, and domain services verify it via `assertAuthorizedContext(context, expectedIds)`.

**Table 3.4: Organisation-Scoped Permission Matrix (`apps/api/src/authorization/permissions.ts`)**

| Permission            | `owner` | `admin` | `member` | `viewer` | Policy Constraints                                                   |
| --------------------- | ------- | ------- | -------- | -------- | -------------------------------------------------------------------- |
| `organization:read`   | Allowed | Allowed | Allowed  | Allowed  | Active org membership required                                       |
| `organization:update` | Allowed | Allowed | Denied   | Denied   | Active org membership required                                       |
| `organization:delete` | Allowed | Denied  | Denied   | Denied   | Requires `owner` role and `organization.ownerId === actor.id`        |
| `member:read`         | Allowed | Allowed | Allowed  | Allowed  | Active org membership required                                       |
| `member:add`          | Allowed | Allowed | Denied   | Denied   | Target role strictly below actor rank; cannot assign `owner` or self |
| `member:update_role`  | Allowed | Allowed | Denied   | Denied   | Cannot target `owner`, self, or equal/higher role                    |
| `member:remove`       | Allowed | Allowed | Denied   | Denied   | Cannot target `owner`, self, or equal/higher role                    |
| `board:create`        | Allowed | Allowed | Allowed  | Denied   | Active org membership required                                       |

**Table 3.5: Board-Scoped Permission Matrix (`apps/api/src/authorization/permissions.ts`)**

| Permission                                              | `admin`              | `member`    | `viewer` | Policy Constraints                                                       |
| ------------------------------------------------------- | -------------------- | ----------- | -------- | ------------------------------------------------------------------------ |
| `board:read`                                            | Allowed              | Allowed     | Allowed  | Active Org + Board membership required                                   |
| `board:update` / `board:delete`                         | Allowed              | Denied      | Denied   | Org (`!= viewer`) + Board `admin`                                        |
| `board:manage_members`                                  | Allowed              | Denied      | Denied   | Target must belong to `board.organizationId`; no self-mod                |
| `list:read` / `card:read` / `comment:read`              | Allowed              | Allowed     | Allowed  | Hierarchy IDs (`organizationId`, `boardId`, `listId`, `cardId`) verified |
| `list:create` / `update` / `delete`                     | Allowed              | Allowed     | Denied   | Org (`!= viewer`) + Board `member` or `admin`                            |
| `card:create` / `update` / `delete` / `move` / `assign` | Allowed              | Allowed     | Denied   | Same-board `targetList`; assignees verified in `board.organizationId`    |
| `comment:create`                                        | Allowed              | Allowed     | Denied   | Card hierarchy integrity verified                                        |
| `comment:update`                                        | Author only          | Author only | Denied   | Ownership check: `comment.authorId === actor.id`                         |
| `comment:delete`                                        | Allowed (Moderation) | Author only | Denied   | Author or board `admin` allowed                                          |

![Multi-Tenant Hierarchy and Authorisation Pipeline](report_assets/diagrams/fig_3_5_authz_hierarchy.png)

**Figure 3.6:** Multi-Tenant Resource Hierarchy and Deny-by-Default Authorisation Pipeline (`apps/api/src/authorization/`).

## 3.12 REST API Design

All domain endpoints are versioned under `/api/v1` and exchange normalised `ApiSuccessResponse<T>` (`{ success: true, data, meta?, message? }`) or `ApiErrorResponse` (`{ success: false, error: { code, message, details?, requestId? } }`) JSON envelopes defined in `@trello/types`. Every endpoint validates `params`, `query`, and `body` via `validateRequest()` using `@trello/validation` Zod schemas; note that in Express 5, `req.query` is getter-only, so `validateRequest` stores coerced query parameters on `res.locals.validated.query`. Table 3.6 summarises the API groups (the full endpoint-by-endpoint reference is provided in Appendix II).

**Table 3.6: Versioned REST API Endpoint Group Summary (`/api/v1` and Infrastructure Probes)**

| Route Group                | Base Mount Path                                                              | Endpoint Count | Auth / AuthZ Enforcement                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------- |
| **Health & Metrics**       | `/health`, `/api/v1/health`, `/metrics`, `/api/v1/metrics`                   | 6              | Public liveness/readiness; `/metrics` internal (blocked by Nginx); `/api/v1/metrics` Bearer `METRICS_TOKEN` |
| **Telemetry**              | `/api/v1/telemetry/errors`                                                   | 1              | Public sanitized ingestion (`16 KB` cap, `30 req/min` limiter, Zod validated)                               |
| **Authentication**         | `/api/v1/auth`                                                               | 5              | Rate-limited (`20 req/15m`); `/me` requires Bearer JWT                                                      |
| **Organisations**          | `/api/v1/organizations`                                                      | 5              | Bearer JWT + `authorizeOrganization` (`read`, `update`, `delete`)                                           |
| **Org Members**            | `/api/v1/organizations/:organizationId/members`                              | 5              | Bearer JWT + `authorizeOrganizationMember` (rank & anti-self-mod)                                           |
| **Boards & Board Members** | `/api/v1/boards`                                                             | 10             | Bearer JWT + `authorizeOrganization` (`board:create`) & `authorizeBoard`/`authorizeBoardMember`             |
| **Lists**                  | `/api/v1/boards/:boardId/lists`, `/api/v1/lists`                             | 6              | Bearer JWT + `authorizeBoard` / `authorizeList`                                                             |
| **Cards**                  | `/api/v1/boards/:boardId/cards`, `/lists/:listId/cards`, `/cards`            | 7              | Bearer JWT + `authorizeBoard` / `authorizeList` / `authorizeCard`                                           |
| **Comments**               | `/api/v1/cards/:cardId/comments`, `/api/v1/comments`                         | 4              | Bearer JWT + `authorizeComment` (author & moderation rules)                                                 |
| **Labels**                 | `/api/v1/boards/:boardId/labels`, `/labels`, `/cards/:cardId/labels`         | 6              | Bearer JWT + `authorizeBoard` / `authorizeCard` / service-level `authorizeBoard`                            |
| **Activity**               | `/organizations/:id/activity`, `/boards/:id/activity`, `/cards/:id/activity` | 3              | Bearer JWT + `authorizeOrganization` (board-scoped filter) / `authorizeBoard` / `authorizeCard`             |
| **Notifications**          | `/api/v1/notifications`                                                      | 5              | Bearer JWT + strict `recipientId === actor.id` ownership checks                                             |

## 3.13 Real-Time Communication Architecture

Socket.IO `^4.8.4` (`apps/api/src/realtime/socket.server.ts`) attaches to the Node HTTP server in `server.ts`. Every socket connection undergoes JWT verification (`authService.verifyAccessToken`) in `io.use()` using either `socket.handshake.auth.token` or the `Authorization` header, and automatically joins `user:${user.id}`.

To prevent abuse and cross-tenant leaks:

- **Per-Socket Rate Limiting & Buffer Cap:** `createSocketEventLimiter` restricts clients to `60 events / 10,000 ms` with `maxHttpBufferSize = 64 KB`.
- **Authorised Rooms:** Client events (`board:join`, `board:leave`, `organization:join`, `organization:leave`, `presence:update`) are validated with Zod (`@trello/validation`). `board:join` checks `PERMISSIONS.BOARD_READ`, and `organization:join` checks `PERMISSIONS.ORGANIZATION_READ`.
- **Presence & Isolation:** `BoardPresenceRegistry` tracks connected socket IDs per `(boardId, userId)` with `'online'` / `'away'` statuses. Board-scoped `activity:created` events emit solely to `board:${boardId}` so private board actions never leak to non-member organisation viewers.
- **Immediate Eviction:** Removing an organisation/board member or deleting a board/organisation emits eviction events and forces affected sockets out of rooms (`evictUserFromBoard`, `evictUserFromOrganization`, `evictBoardRoom`, `evictOrganizationRoom`).
- **Frontend Sync (`SocketProvider.tsx`):** Automatically reconnects after refreshing expired access tokens on `connect_error`, patches `board-lists` and `board-cards` TanStack Query caches directly, skips redundant query invalidations when `actorId === user.id` (self-echo suppression), and triggers live toast notifications.

![Real-Time Collaboration and Socket.IO Architecture](report_assets/diagrams/fig_3_7_realtime_sequence.png)

**Figure 3.7:** Real-Time Collaboration, Room Authorisation, Presence, and Cache Synchronisation Workflow (`apps/api/src/realtime/`, `apps/web/src/features/realtime/`).

## 3.14 Security Implementation

Security controls implemented across application layers include:

1. **Transport & HTTP Headers:** `app.disable('x-powered-by')`, Helmet 8 (with conditional HSTS when `ENABLE_HSTS=true`), and Nginx production headers (`Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, HTTP method allowlisting, and `server_tokens off`).
2. **Input & Payload Protection:** Shared Zod schemas (`packages/validation`) on HTTP and Socket.IO inputs, `1 MB` general body limit, `16 KB` cap on `/api/v1/telemetry/errors`, and strict origin allowlisting in `cors.ts` (rejecting `*` and `localhost` in production).
3. **Rate Limiting:** Configurable `express-rate-limit` (`100 req / 60s` API default excluding health/metrics, `20 req / 15m` auth default, `30 req / 60s` telemetry limit) plus `TRUST_PROXY` validation in `@trello/config`.
4. **SSRF-Hardened Outbound Webhooks (`webhook-url.ts`, `error-tracker.ts`):** When `ERROR_TRACKING_WEBHOOK_URL` is configured, URLs are checked against `https://` in production, credential embedding is forbidden, private/loopback/link-local/CGNAT/metadata IPv4 and IPv6 ranges (including IPv4-mapped, NAT64, 6to4, and Teredo prefixes) are blocked, DNS resolution is pinned (`postPinnedWebhook`) to eliminate TOCTOU DNS-rebinding races, and `3xx` redirects are rejected.

## 3.15 Error Handling and Logging

`AppError` (`apps/api/src/utils/errors.ts`) categorises operational errors (`400`, `401`, `403`, `404`, `409`, `429`, `503`) separately from unexpected internal faults (`500`, `isOperational: false`). `createErrorHandlerMiddleware` masks non-operational 5xx messages as `'Internal server error'` while attaching `requestId` (`X-Request-Id`) for log correlation.

Pino (`apps/api/src/config/logger.ts`) emits structured JSON logs with `REDACTED_LOG_PATHS` censoring passwords, hashes, tokens, cookies, and authorisation headers. `AppMetrics` (`prom-client`) exposes `trello_http_requests_total`, `trello_http_request_duration_seconds` (normalising route templates via `normalizeHttpRoute` to prevent cardinality explosion), `trello_socket_connections_active`, `trello_socket_events_total`, `trello_db_ready`, `trello_app_errors_total`, and `trello_rate_limit_hits_total`. `StructuredErrorTracker` computes SHA-256 fingerprints over normalised error signatures and ingests scrubbed React `ErrorBoundary` / `window.onerror` telemetry (`errorReporter.ts`).

## 3.16 Testing Methodology

Testing is structured into five complementary verification layers:

1. **Contract & Config Unit Tests:** `@trello/config` (env parsing, URI encoding, SSRF validation) and `@trello/validation` (Zod schemas) via Vitest.
2. **Authorisation & Policy Unit Tests:** Role matrices, six pure resource policies, `AuthorizationService` context minting, and Express middleware (`401`/`403`) tests.
3. **API & Socket.IO Integration Tests:** Supertest HTTP suites and real `socket.io-client` tests running against `createAppWithRuntime` and `createRealtimeServer` wired with dedicated in-memory repository doubles (`apps/api/tests/helpers/in-memory-*.ts`).
4. **Live MongoDB 8 Integration Tests (`RUN_LIVE_MONGO_TESTS=1`):** Eight `.mongo.integration.test.ts` suites plus `card.model.test.ts` rollback tests verifying real MongoDB indexes, TTL expiry, concurrency barriers, failure-injection rollbacks, and transaction fallback.
5. **Frontend Component & E2E Tests:** Vitest + React Testing Library (`jsdom`) component/workflow tests in `apps/web/tests/`, and a 15-workflow live two-browser Playwright specification (`apps/web/e2e/qa-live-verification.spec.ts`).

## 3.17 Development Tools and Technologies

Exact verified versions observed in workspace `package.json` manifests are summarised in Table 3.7.

**Table 3.7: Verified Technology Stack and Package Versions**

| Layer                   | Technology / Package                                                                      | Verified Version                                                       | Role in System                                      |
| ----------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------- |
| **Runtime & Workspace** | Node.js / `pnpm` / TypeScript                                                             | `22.22.2` / `10.15.0` / `^5.9.3`                                       | Runtime, monorepo management, strict static typing  |
| **Frontend Core**       | `react`, `react-dom`, `react-router-dom`, `vite`                                          | `^19.3.1` / `^7.18.7` / `^7.3.8`                                       | SPA UI rendering, lazy routing, chunked build       |
| **Client State & UI**   | `@tanstack/react-query`, `axios`, `@dnd-kit/*`, `lucide-react`                            | `^5.108.5` / `^1.22.0` / `^6.3.1` (`sortable ^10`)                     | Server cache, 401 refresh, drag-and-drop, icons     |
| **Backend Core**        | `express`, `mongoose`, `socket.io`, `zod`                                                 | `^5.3.0` / `^8.24.12` / `^4.8.4` / `^4.6.7`                            | REST API, MongoDB ODM, real-time server, validation |
| **Security & Obs.**     | `bcrypt`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `pino`, `prom-client`   | `^6.0.0`, `^9.0.3`, `^8.3.0`, `^2.8.6`, `^8.7.5`, `^9.14.0`, `^15.1.3` | Hashing, JWTs, headers, CORS, limits, logs, metrics |
| **Testing & Quality**   | `vitest`, `supertest`, `@testing-library/react`, `@playwright/test`, `eslint`, `prettier` | `^3.2.7`, `^7.3.2`, `^16.3.3`, `^1.65.2`, `^9.39.5`, `^3.10.2`         | Unit/API/RTL/E2E tests, linting, formatting         |

## 3.18 Deployment Architecture

Containerised deployment is defined via multi-stage non-root Dockerfiles (`infrastructure/docker/api.Dockerfile` running as `node` on `node:22-alpine`, and `web.Dockerfile` running as `nginx` on `alpine:3.25` port `8080`) and two Compose stacks (`docker-compose.yml` for development HTTP `:80`, and `docker-compose.prod.yml` for HTTPS `:443` with `backend_internal` and `proxy_internal` network isolation, `no-new-privileges`, memory/PID limits, and `api` pinned to `1` replica). GitHub Actions workflows (`.github/workflows/ci.yml`, `publish-images.yml`, `deploy-staging.yml`) define automated quality checks, live `mongo:8` integration, Nginx/Compose validation, Docker smoke tests (`scripts/smoke-container.mjs`), GHCR publishing with Trivy CVE scanning and Cosign digest signing, and SSH staging rollout with automatic rollback (`scripts/deploy-staging.sh`), supplemented by `scripts/backup-mongo.sh` and `scripts/restore-mongo.sh`.

![Containerised Deployment and CI/CD Architecture](report_assets/diagrams/fig_3_8_deployment_cicd.png)

**Figure 3.8:** Containerised Production-Like Stack and GitHub Actions CI/CD Pipeline (`docker-compose.prod.yml`, `.github/workflows/`).

## 3.19 Chapter Summary

This chapter presented the modular monolith design, verified requirements, 12-collection MongoDB schema architecture, dual-token security model, deny-by-default RBAC/IDOR enforcement, Socket.IO real-time subsystem, observability stack, and containerised CI/CD pipeline. Chapter 4 examines concrete implementation outcomes, live UI screenshots, and executed verification results.

---

# CHAPTER 4: IMPLEMENTATION, RESULTS AND DISCUSSION

## 4.1 Introduction

This chapter presents verified implementation details, genuine rendered application screenshots, static quality checks, automated test execution outcomes, and a critical assessment of achievements and limitations based directly on repository inspection conducted on `2026-12-06` (`main` @ `745e99a`).

## 4.2 Development Environment

Verification commands were executed on Linux under Node.js `v22.22.2` and `pnpm` `10.15.0`. Source compilation, linting, formatting, and unit/integration suites ran directly inside the workspace. Because neither a local `mongod` binary nor an accessible Docker daemon socket (`/var/run/docker.sock`) was present in the sandboxed environment, live MongoDB 8 integration suites, Docker image smoke runs, and host-wide container deployments were not executed in this session and are explicitly marked accordingly.

## 4.3 Frontend Implementation

The `@trello/web` application renders a modern SaaS workspace shell (`AppLayout.tsx`) composed of a collapsible `AppSidebar` (with workspace switcher, navigation links, unread notification badge, and Light/Dark mode toggle), a top `AppHeader` (breadcrumbs, workspace selector, global search input, `NotificationBellMenu`, user badge, and sign-out action), and a responsive mobile navigation `Drawer`.

Key implemented frontend capabilities verified in source and UI execution include:

- **Split-Screen Authentication (`LoginPage.tsx`, `SignupPage.tsx`):** Validates credentials client-side via shared rules, restores sessions automatically via `AuthProvider` (`/auth/refresh` + `/auth/me`), and maps `409 Conflict` duplicate email/username responses to field-level errors.
- **Dashboard and Workspace Views (`DashboardPage.tsx`, `WorkspacePage.tsx`, `BoardsDirectoryPage.tsx`):** Displays workspace summary cards (`StatCard`), active workspace selection, recent boards with deterministic gradient banners (`boardVisuals.ts`), and archive/search filtering.
- **Interactive Kanban Board (`BoardPage.tsx`, `BoardListsCanvas.tsx`, `ListColumn.tsx`, `CardItem.tsx`):** Supports horizontal list reordering, within-list and cross-list card drag-and-drop (`@dnd-kit`), inline list/card creation, search/assignee/label filtering, `BoardLabelsManager`, `BoardMembersPanel`, and `BoardSettingsPanel`.
- **Two-Column Card Detail Modal (`CardDetailModal.tsx`):** Supports `?cardId=` URL deep-linking, due dates, multi-assignee selection (`CardAssigneeSelector`), label toggling (`CardLabelPicker`), manual position/list movement, comment threads (`CardCommentsSection`), and card-scoped activity feeds.

## 4.4 Backend Implementation

The `@trello/api` backend exposes modular Express 5 routers wired in `apps/api/src/routes/index.ts`. All domain services enforce `assertAuthorizedContext` and emit domain event payloads to `createDomainEventHandler` (`domain-events.ts`), ensuring that mutations atomically trigger structured audit logging (`ActivityService`), recipient-filtered user notifications (`NotificationService`), and room-scoped real-time broadcasts (`RealtimeGateway`).

## 4.5 Database Implementation

All 12 Mongoose schemas (`user.model.ts` through `notification.model.ts`) enforce field trimming, lowercase normalisation (`email`, `username`, `slug`, `Label.normalizedName`), strict regex constraints, `toJSON` sanitisation, and unique compound indexes (`{ organizationId, userId }`, `{ boardId, userId }`, `{ boardId, position }`, `{ listId, position }`, `{ boardId, normalizedName }`). `MongooseListRepository` and `MongooseCardRepository` implement `TEMP_POSITION_OFFSET = 1_000_000` two-phase transitions with explicit rollback verification (`matchedCount === 1`) when running in `compensating_fallback` mode.

## 4.6 Authentication and Authorization Implementation

`AuthService` and `AuthController` implement registration, timing-safe login (`dummyVerify`), `HttpOnly` refresh-cookie rotation, and token-family revocation on reuse detection. Every protected route passes through `authenticate` followed by `AuthorizationService` middleware (`authorizeOrganization`, `authorizeOrganizationMember`, `authorizeBoard`, `authorizeBoardMember`, `authorizeList`, `authorizeCard`, `authorizeComment`). In `label.routes.ts`, board-level `GET/POST /boards/:boardId/labels` and card-level `POST/DELETE /cards/:cardId/labels/:labelId` use `authorizeBoard`/`authorizeCard` middleware, while `PATCH/DELETE /labels/:labelId` resolve the parent `boardId` inside `LabelService` and invoke `authorizationService.authorizeBoard` directly.

## 4.7 Organization and Board Management

Organisation creation (`OrganizationService.createOrganization`) generates URL-safe slugs via `slugifyOrganizationName` with up to six bounded random-suffix retries (`MAX_AUTO_SLUG_ATTEMPTS = 6`) on auto-generated collisions, while rejecting explicit duplicate slugs with `409 Conflict`. Deleting an organisation or removing a member executes multi-collection cascades and evicts active Socket.IO rooms.

## 4.8 Task and Issue Management

Cards support rich metadata (`title` up to 200 chars, `description` up to 5000 chars, `dueDate`, up to 100 `assigneeIds`, up to 50 `labelIds`, and `isArchived`). Moving a card across lists updates `CardModel.listId` and `position`, compacts source-list positions, synchronises `CommentModel.listId`, records a `card.moved` activity entry, and dispatches `card_moved` notifications to assignees (excluding the actor).

## 4.9 Real-Time Collaboration

`createRealtimeServer` validates JWTs on handshake, tracks per-board user presence in `BoardPresenceRegistry`, broadcasts 28 typed server-to-client events across `board:${boardId}`, `organization:${organizationId}`, and `user:${userId}` rooms, and evicts sockets on member removal or resource deletion. On the client, `SocketProvider` updates TanStack Query caches via `setQueryData`, skips redundant refetches for self-initiated mutations (`actorId === user.id`), and refreshes expired access tokens transparently on socket `connect_error`.

## 4.10 User Interface and Application Screenshots

To verify rendered visual fidelity without modifying any repository source code, the actual `@trello/web` Vite frontend (`http://localhost:5173`) and `@trello/api` Express + Socket.IO server (`http://127.0.0.1:4000`) were launched locally using the repository's in-memory persistence adapters (`apps/api/tests/helpers/in-memory-*.ts`) and exercised through a live Chromium browser session. Figures 4.1–4.7 present genuine screenshots captured from the running application with zero runtime console or UI errors.

![Login Page](report_assets/screenshots/01_login.png)

**Figure 4.1:** Split-Screen Authentication Page (`/login`) rendered at `1280×800` showing sign-in/sign-up tabs, email/password inputs, and password visibility toggle.

![Workspace Dashboard](report_assets/screenshots/02_dashboard.png)

**Figure 4.2:** Authenticated Workspace Dashboard (`/dashboard`) showing user identity badges, workspace summary metrics, workspace tiles, and recent boards.

![Kanban Board Workspace](report_assets/screenshots/03_kanban_board.png)

**Figure 4.3:** Real-Time Kanban Board Interface (`/boards/:boardId`) displaying `Live sync on` indicator, online user presence (`HD`), board navigation tabs, search/member filters, ordered lists (`Backlog`, `In Progress`, `In Review`), labels, due dates, and drag handles.

![Card Detail Modal](report_assets/screenshots/04_card_detail_modal.png)

**Figure 4.4:** Two-Column Card Detail Modal (`?cardId=`) displaying card editing, assignees, board label picker, manual card movement, comment thread with author-only `Edit` and board-admin `Delete` moderation controls, and card activity timeline.

![Notifications Inbox](report_assets/screenshots/05_notifications.png)

**Figure 4.5:** User Notifications Inbox (`/notifications`) displaying unread indicator badges, `Unread only` filter, `Mark all as read` action, card deep-links (`Open card`), and mark-read/delete controls.

![Organisation Members and RBAC](report_assets/screenshots/06_members.png)

**Figure 4.6:** Organisation Members & Role Management Page (`/members`) illustrating owner protection (no self-modification controls on `Owner`) alongside role selectors (`Admin`, `Member`, `Viewer`) and removal actions for subordinate members.

![Dark Mode Activity Timeline](report_assets/screenshots/07_activity_dark.png)

**Figure 4.7:** Workspace Activity Audit Timeline (`/activity`) rendered with Dark Mode enabled, showing date-grouped domain audit events and board-level filter controls.

## 4.11 API Testing Results

API integration and authorisation tests were executed via `pnpm test` (`vitest run` + `supertest`) against `createAppWithRuntime` and `createRealtimeServer` using in-memory repositories. All 27 executed backend test files (141 tests) passed, covering authentication lifecycle, refresh-token reuse revocation, RBAC role matrices, six resource policy evaluators, IDOR rejection across organisations/boards/lists/cards/comments/labels, two-phase list/card ordering, activity/notification ownership, Socket.IO room authorisation/eviction, Prometheus metrics, and SSRF-blocked webhooks.

## 4.12 Frontend and Backend Testing Results

Table 4.1 records the exact static verification and automated test commands executed on `2026-12-06` at commit `745e99a`, and Figure 4.8 visualises the executed vs. Mongo-gated test distribution across packages.

**Table 4.1: Executed Verification Commands and Observed Results (`2026-12-06`, Commit `745e99a`)**

| Command                                                 | Scope                                                  | Outcome             | Executed / Passed   | Skipped / Not Run                                              |
| ------------------------------------------------------- | ------------------------------------------------------ | ------------------- | ------------------- | -------------------------------------------------------------- |
| `pnpm typecheck`                                        | All 5 workspace packages                               | **Passed** (exit 0) | 5 / 5 packages      | 0                                                              |
| `pnpm lint`                                             | All 5 workspace packages                               | **Passed** (exit 0) | 5 / 5 packages      | 0                                                              |
| `pnpm build`                                            | All 5 workspace packages (`vite build` + `tsc`)        | **Passed** (exit 0) | 5 / 5 packages      | 0                                                              |
| `pnpm format:check`                                     | Entire repository (Prettier 3)                         | **Passed** (exit 0) | All matched files   | 0                                                              |
| `pnpm --filter @trello/config test`                     | `packages/config/tests/`                               | **Passed** (exit 0) | 1 file, 13 tests    | 0                                                              |
| `pnpm --filter @trello/validation test`                 | `packages/validation/tests/`                           | **Passed** (exit 0) | 5 files, 21 tests   | 0                                                              |
| `pnpm --filter @trello/api test`                        | `apps/api/tests/` (unit, policy, Supertest, Socket.IO) | **Passed** (exit 0) | 27 files, 141 tests | 8 files + 1 block (18 tests gated on `RUN_LIVE_MONGO_TESTS=1`) |
| `pnpm --filter @trello/web test`                        | `apps/web/tests/` (Vitest + RTL + jsdom)               | **Passed** (exit 0) | 17 files, 53 tests  | 0                                                              |
| `RUN_LIVE_MONGO_TESTS=1 pnpm --filter @trello/api test` | Live `mongo:8` integration & rollback suites           | **Not verified**    | —                   | 18 tests (no `mongod` / Docker in sandbox)                     |
| `pnpm --filter @trello/web test:e2e`                    | `apps/web/e2e/qa-live-verification.spec.ts`            | **Not verified**    | —                   | 1 Playwright suite (requires live DB + Chrome outside sandbox) |

![Workspace Automated Test Summary](report_assets/diagrams/fig_4_8_test_summary.png)

**Figure 4.8:** Automated Test Execution Distribution Across Workspace Packages (`pnpm test`: 228 Passed, 18 Skipped due to `RUN_LIVE_MONGO_TESTS=1` gating).

## 4.13 Security Verification

Security properties directly verified by executed test suites include:

- **Authentication & Rotation (`auth.integration.test.ts` [12 tests], `jwt.service.test.ts` [6 tests], `refresh-token.model.test.ts` [4 tests]):** Confirmed `bcrypt` hashing, `passwordHash` projection exclusion, `HttpOnly` cookie issuance, atomic refresh rotation, and full `familyId` revocation upon token reuse.
- **RBAC & IDOR (`authorization.roles-permissions.test.ts` [7 tests], `authorization.policies.test.ts` [9 tests], `authorization.service-middleware.test.ts` [6 tests]):** Confirmed denial of cross-organisation/cross-board IDs, organisation `viewer` mutation blocks, anti-self-modification, and `WeakSet` forged-context rejection.
- **Observability & SSRF (`observability.test.ts` [6 tests], `logger.test.ts` [3 tests], `config.test.ts` [13 tests]):** Confirmed secret redaction in Pino logs and telemetry payloads, `16 KB` telemetry body limit, `METRICS_TOKEN` constant-time verification, and rejection of private/loopback/link-local/NAT64/metadata webhook destinations.

## 4.14 Implementation Evidence and Results

Table 4.2 summarises the verification status across major system subsystems (expanded with exact file paths in Appendix IV and `implementation-evidence/implementation-evidence-matrix.md`).

**Table 4.2: Condensed Implementation Evidence Summary**

| Subsystem                                                      | Verification Status                                 | Primary Evidence                                                                                                         |
| -------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Auth, JWT Rotation & Session Restore                           | Implemented and verified                            | `auth.*`, `apiClient.ts`, 20+ tests passing                                                                              |
| RBAC, Resource Policies & IDOR Protection                      | Implemented and verified                            | `authorization/*`, 22 authz tests + module integration tests                                                             |
| Organisations, Members, Boards, Lists, Cards, Comments, Labels | Implemented and verified (live Mongo suite skipped) | `modules/*`, `features/*`, integration & RTL suites passing                                                              |
| Activity Feeds, Notifications & Socket.IO Realtime             | Implemented and verified                            | `activity/*`, `notifications/*`, `realtime/*`, live UI screenshots                                                       |
| Input Validation, Error Handling, Logging & Metrics            | Implemented and verified                            | `packages/validation`, `observability/*`, `middleware/*`                                                                 |
| Live MongoDB 8 Integration & Rollbacks                         | Implemented but not fully verified                  | 8 `.mongo.integration.test.ts` files + `card.model.test.ts` (skipped in sandbox)                                         |
| Playwright Live E2E Suite                                      | Implemented but not fully verified                  | `apps/web/e2e/qa-live-verification.spec.ts` (not run in sandbox)                                                         |
| Docker, Nginx TLS & CI/CD Staging Rollout                      | Not verified                                        | `infrastructure/*`, `docker-compose*.yml`, `.github/workflows/*` (Docker daemon unavailable; staging host unprovisioned) |

## 4.15 Discussion

The verified codebase confirms that the project successfully bridges the gap between conceptual Kanban clones and hardened multi-tenant engineering. Separating authentication from policy-driven authorisation eliminated entire classes of IDOR vulnerabilities across nested board, list, card, comment, and label endpoints. Similarly, sharing Zod schemas via `@trello/validation` and TypeScript contracts via `@trello/types` ensured strict end-to-end consistency from React forms to Express controllers and Socket.IO handlers. Executing `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm format:check`, and 228 automated tests without error—alongside clean live-browser rendering of all core pages—demonstrates high structural reliability within the verified scope.

## 4.16 Limitations

An objective technical evaluation identifies the following current limitations:

1. **Single API Replica Constraint:** Because `express-rate-limit` uses default in-memory counters and Socket.IO uses the default in-memory adapter alongside `BoardPresenceRegistry`, `docker-compose.prod.yml` pins `api` to `replicas: 1`. Horizontal multi-instance scaling requires introducing a shared Redis store.
2. **Standalone MongoDB Consistency Mode:** While `runWithOptionalTransaction` supports replica-set ACID transactions, standalone `mongo:8` instances fall back to ordered compensating writes (`compensating_fallback`), which are not strictly isolated against external crashes mid-cleanup.
3. **Positional Offset Assumption:** Two-phase list and card reordering reserves temporary slots at `1_000_000 + offset`, assuming fewer than one million lists per board or cards per list.
4. **Access Token Window Post-Logout:** While `/auth/logout` revokes refresh token families immediately, already-issued short-lived access JWTs (`15m` default) remain valid until expiry because access tokens are stateless.
5. **Unverified Runtime Targets in Sandbox:** Live `mongo:8` suites (18 tests), Playwright E2E execution, and Docker Compose/Nginx container smoke tests could not be executed inside this sandbox due to the absence of `mongod` and Docker daemon access, and remote staging/production hosts remain unprovisioned.
6. **Feature Boundaries:** OAuth, password recovery, email verification, checklists, file attachments, and global cross-board card search are intentionally not implemented.

## 4.17 Chapter Summary

This chapter documented the verified implementation of frontend, backend, database, security, and real-time subsystems, presented seven genuine UI screenshots, reported exact static and automated test results (`228 passed`, `18 skipped`), and candidly analysed current architectural and operational limitations. Chapter 5 synthesises project conclusions and future engineering directions.

---

# CHAPTER 5: CONCLUSION AND FUTURE WORK

## 5.1 Introduction

This chapter summarises the completed engineering work, explicitly enumerates the achieved objectives and technical conclusions, outlines key learning outcomes, and proposes concrete future extensions aligned with the system's modular monolith architecture.

## 5.2 Project Summary

This project designed, implemented, and verified **Trello: Real-Time Collaborative Work Management Platform** as a full-stack TypeScript monorepo. The system combines a React 19 + TanStack Query v5 + `@dnd-kit` SPA frontend (`@trello/web`) with an Express 5 + Socket.IO + MongoDB 8 modular monolith backend (`@trello/api`) and three shared packages (`@trello/types`, `@trello/validation`, `@trello/config`). Across 11 backend feature modules, 12 Mongoose collections, a centralised RBAC and resource-policy authorisation layer, and an authenticated Socket.IO real-time gateway, the platform delivers cohesive workspace, board, list, card, comment, label, activity, and notification workflows backed by observability and containerised deployment definitions.

## 5.3 Objectives Achieved and Conclusions

Based on direct code inspection and executed verification gates at commit `745e99a`, the following conclusions are established:

1. **Modular Monolith Viability:** Organising backend capabilities into vertical feature modules with repository abstractions and shared monorepo contracts yields strong type safety, rapid in-memory integration testing, and clean separation of concerns without premature microservice complexity.
2. **Enforced Security Boundaries:** Separating JWT/cookie authentication from `AuthorizationService` policy evaluation and `WeakSet`-verified `AuthorizedContext` tokens systematically prevents cross-organisation and cross-board IDOR, role-hierarchy escalation, and client-side trust leaks.
3. **Resilient Session Management:** Pairing memory-only access tokens and single-flight Axios refresh queues with `HttpOnly` refresh cookies, SHA-256 token hashing, TTL indexing, and reuse-detection family revocation mitigates XSS token exposure and concurrent refresh race conditions.
4. **Concurrency-Safe Workflow Ordering:** Unique compound positional indexes combined with `TEMP_POSITION_OFFSET` two-phase transitions and `runWithOptionalTransaction` prevent duplicate-position corruption across both replica-set and standalone MongoDB topologies.
5. **Authorised Real-Time Synchronisation:** Binding Socket.IO rooms (`board:`, `organization:`, `user:`) to server-side permission checks, presence tracking, and automatic eviction ensures instantaneous collaborative updates without cross-board information leaks.
6. **Verified Codebase Quality with Bounded Live Gaps:** Static checks (`typecheck`, `lint`, `build`, `format:check`) and 228 automated unit, policy, Supertest, Socket.IO, and RTL tests passed cleanly, while live `mongo:8` integration (18 tests), Playwright E2E, and container smoke execution remain external to this sandbox environment.

## 5.4 Major Contributions

- End-to-end TypeScript and Zod contract unification across `@trello/types`, `@trello/validation`, `@trello/config`, `@trello/api`, and `@trello/web`.
- Comprehensive deny-by-default RBAC and six pure resource-policy evaluators protecting every collaborative entity.
- Integrated domain-event pipeline (`createDomainEventHandler`) unifying immutable audit activity, deduplicated notifications, and typed Socket.IO room broadcasts.
- Production-oriented hardening covering `prom-client` Prometheus metrics, Pino secret redaction, SSRF-pinned error-tracking webhooks, non-root Docker builds, Nginx TLS configs, and GitHub Actions CI/CD workflows.

## 5.5 Technical Learning Outcomes

Completing this project provided deep practical mastery of: (a) designing monorepo TypeScript project references and shared validation schemas; (b) implementing cryptographic session rotation and reuse detection; (c) modelling hierarchical multi-tenant authorisation policies resilient to IDOR; (d) handling MongoDB unique-index contention via two-phase positional algorithms and transaction fallbacks; (e) securing bidirectional Socket.IO rooms and optimising TanStack Query caches; and (f) hardening web infrastructure with Nginx CSP/HSTS, Docker multi-stage non-root builds, and automated multi-layer testing.

## 5.6 Current Limitations

As detailed in Section 4.16, current constraints include the single API replica limit (`replicas: 1`) due to in-memory rate-limit and Socket.IO presence stores, non-ACID compensating fallback semantics on standalone MongoDB nodes, stateless access-token validity until `15m` expiry post-logout, omitted features (OAuth, password recovery, checklists, attachments, global cross-board card search), and unprovisioned external staging/production infrastructure.

## 5.7 Future Scope

The modular architecture permits incremental evolution along well-defined technical paths:

1. **Horizontal Scaling with Redis:** Introduce `@socket.io/redis-adapter`, a Redis-backed `BoardPresenceRegistry`, and a Redis store for `express-rate-limit` to enable multi-replica API deployment behind Nginx load balancing.
2. **Managed MongoDB Replica Set:** Deploy against a three-node MongoDB replica set or Atlas cluster so `runWithOptionalTransaction` executes all cascades and positional shifts under full multi-document ACID isolation.
3. **Global Cross-Board Card Search:** Add an indexed search endpoint or Atlas Search / text index querying cards across all boards where the authenticated user holds `BOARD_READ` membership.
4. **Extended Task Features & Account Lifecycle:** Implement card checklists, S3-compatible presigned file attachments, self-service profile editing, OAuth 2.0/OIDC login, and email-verified password reset flows.
5. **Asynchronous Background Workers & Digests:** Offload email notifications, scheduled digests, and webhook retries to a BullMQ/Redis worker queue.
6. **Full Observability Stack:** Connect `/metrics` and structured logs to Prometheus, Grafana dashboards, Alertmanager, and OpenTelemetry distributed tracing.
7. **Selective Service Extraction:** Extract high-throughput subsystems (such as real-time notifications or search indexing) into dedicated services only if measurable production telemetry justifies the operational overhead.

## 5.8 Final Conclusion

The **Trello: Real-Time Collaborative Work Management Platform** meets its core academic and software engineering objectives as a secure, modular, real-time collaborative application. Rather than sacrificing architectural discipline for superficial feature breadth, the implementation demonstrates verifiable correctness across data modelling, hierarchical authorisation, concurrent Kanban state management, real-time WebSocket synchronisation, and modern testing practices—establishing a strong foundation for future production deployment and horizontal scale.

---

# REFERENCES

[1] C. A. Ellis, S. J. Gibbs, and G. L. Rein, "Groupware: some issues and experiences," _Communications of the ACM_, vol. 34, no. 1, pp. 39–58, Jan. 1991, doi: 10.1145/99977.99987.

[2] M. O. Ahmad, D. Dennehy, K. Conboy, and M. Oivo, "Kanban in software engineering: A systematic mapping study," _Journal of Systems and Software_, vol. 137, pp. 96–113, Mar. 2018, doi: 10.1016/j.jss.2017.11.045.

[3] R. T. Fielding, "Architectural Styles and the Design of Network-based Software Architectures," Ph.D. dissertation, Dept. of Information and Computer Science, Univ. of California, Irvine, CA, USA, 2000. [Online]. Available: https://ics.uci.edu/~fielding/pubs/dissertation/top.htm

[4] N. Dragoni, S. Giallorenzo, A. Lluch-Lafuente, M. Mazzara, F. Montesi, R. Mustafin, and L. Safina, "Microservices: Yesterday, Today, and Tomorrow," in _Present and Ulterior Software Engineering_, M. Mazzara and B. Meyer, Eds. Cham, Switzerland: Springer, 2017, pp. 195–216, doi: 10.1007/978-3-319-67425-4_12.

[5] J. Fritzsch, J. Bogner, S. Wagner, and A. Zimmermann, "Microservices Migration in Industry: Intentions, Strategies, and Challenges," in _Proc. IEEE International Conference on Software Maintenance and Evolution (ICSME)_, Cleveland, OH, USA, 2019, pp. 481–490, doi: 10.1109/ICSME.2019.00081.

[6] S. Eski and F. Buzluca, "An automatic extraction approach: Transition to microservices architecture from monolithic application," in _Proc. 19th International Conference on Agile Software Development: Companion (XP '18)_, Porto, Portugal, 2018, Art. no. 25, doi: 10.1145/3234152.3234195.

[7] M. Kalske, N. Mäkitalo, and T. Mikkonen, "Challenges When Moving from Monolith to Microservice Architecture," in _Current Trends in Web Engineering (ICWE 2017)_, Lecture Notes in Computer Science, vol. 10544, Springer, 2018, pp. 32–47, doi: 10.1007/978-3-319-74433-9_3.

[8] R. S. Sandhu, E. J. Coyne, H. L. Feinstein, and C. E. Youman, "Role-based access control models," _Computer_, vol. 29, no. 2, pp. 38–47, Feb. 1996, doi: 10.1109/2.485845.

[9] OWASP Foundation, "A01:2021 – Broken Access Control," _OWASP Top 10:2021_. [Online]. Available: https://owasp.org/Top10/A01_2021-Broken_Access_Control/

[10] M. Jones, J. Bradley, and N. Sakimura, "JSON Web Token (JWT)," Internet Engineering Task Force (IETF), RFC 7519, May 2015, doi: 10.17487/RFC7519.

[11] OWASP Foundation, "Session Management Cheat Sheet," _OWASP Cheat Sheet Series_. [Online]. Available: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html

[12] I. Fette and A. Melnikov, "The WebSocket Protocol," Internet Engineering Task Force (IETF), RFC 6455, Dec. 2011, doi: 10.17487/RFC6455.

[13] Socket.IO, "Socket.IO Official Documentation (v4)." [Online]. Available: https://socket.io/docs/v4/

[14] MongoDB Inc., "MongoDB Manual and Mongoose ODM Documentation." [Online]. Available: https://www.mongodb.com/docs/ and https://mongoosejs.com/docs/

[15] Atlassian, "Trello Platform Overview and Documentation." [Online]. Available: https://trello.com/guide

[16] Atlassian, "Jira Software Documentation." [Online]. Available: https://www.atlassian.com/software/jira/guides

[17] Asana Inc., "Asana Work Management Guide." [Online]. Available: https://asana.com/guide

[18] Meta Platforms Inc., "React 19 Documentation." [Online]. Available: https://react.dev/

[19] OpenJS Foundation, "Express 5.x Web Framework Documentation." [Online]. Available: https://expressjs.com/

[20] TanStack, "TanStack Query v5 Documentation." [Online]. Available: https://tanstack.com/query/latest

[21] C. McDonnell, "Zod Schema Declaration and Validation Library Documentation." [Online]. Available: https://zod.dev/

[22] Prometheus Authors, "Prometheus Instrumentation and Client Libraries," and Docker Inc., "Docker Documentation." [Online]. Available: https://prometheus.io/docs/ and https://docs.docker.com/

---

# APPENDICES

## APPENDIX I: DATABASE SCHEMA SUMMARY

A complete specification of all 12 MongoDB collections (`User`, `RefreshToken`, `Organization`, `OrganizationMembership`, `Board`, `BoardMembership`, `List`, `Card`, `Comment`, `Label`, `Activity`, `Notification`) is provided in Table 3.3, matching `apps/api/src/modules/*/*.model.ts`.

**Table A1.1: Domain Enumerations and Validation Constraints (`@trello/types` & `@trello/validation`)**

| Type / Field         | Allowed Values / Bounds                                                                                                                                                                                       | Source File                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `USER_STATUSES`      | `'active'`, `'disabled'`                                                                                                                                                                                      | `packages/types/src/user.ts`                  |
| `GLOBAL_ROLES`       | `'user'`, `'admin'`                                                                                                                                                                                           | `packages/types/src/roles.ts`                 |
| `ORGANIZATION_ROLES` | `'owner'`, `'admin'`, `'member'`, `'viewer'`                                                                                                                                                                  | `packages/types/src/roles.ts`                 |
| `BOARD_ROLES`        | `'admin'`, `'member'`, `'viewer'`                                                                                                                                                                             | `packages/types/src/roles.ts`                 |
| `NOTIFICATION_TYPES` | `'card_assigned'`, `'card_commented'`, `'card_moved'`, `'board_member_added'`, `'organization_member_added'`                                                                                                  | `packages/types/src/notification.ts`          |
| `ACTIVITY_TYPES`     | 23 types (`board.*`, `board_member.*`, `member.*`, `list.*`, `card.*`, `comment.*`, `label.*`)                                                                                                                | `packages/types/src/activity.ts`              |
| Field Length Caps    | `username` 3–30; `org.name` 2–100; `org.slug` 2–64; `board.name` 1–100; `list.name` 1–100; `card.title` 1–200; `card.description` ≤5000; `comment.content` 1–2000; `label.name` 1–50; `label.color` `#RRGGBB` | `packages/validation/src/*.ts` & `*.model.ts` |

## APPENDIX II: API ENDPOINT REFERENCE

All endpoints verified in `apps/api/src/routes/index.ts` and `apps/api/src/modules/*/*.routes.ts`:

**Table A2.1: Complete Implemented REST API Reference**

| Method   | Path                                                      | Auth              | Permission / Guard                    | Purpose                                                                                  |
| -------- | --------------------------------------------------------- | ----------------- | ------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET`    | `/health`, `/api/v1/health`                               | Public            | None                                  | Liveness probe (`status: 'ok'`, `uptime`)                                                |
| `GET`    | `/health/ready`, `/api/v1/health/ready`                   | Public            | None                                  | Readiness probe (pings MongoDB; returns `503` if unavailable)                            |
| `GET`    | `/metrics`, `/api/v1/metrics`                             | Internal / Bearer | `METRICS_TOKEN` on `/api/v1/metrics`  | Prometheus metrics exposition                                                            |
| `POST`   | `/api/v1/telemetry/errors`                                | Public            | `16 KB` cap, `30/min` rate limit      | Sanitized client runtime crash ingestion                                                 |
| `POST`   | `/api/v1/auth/register`                                   | Public            | `authRateLimiter` (`20/15m`)          | Register user + issue access JWT & refresh cookie                                        |
| `POST`   | `/api/v1/auth/login`                                      | Public            | `authRateLimiter`                     | Authenticate user + issue access JWT & refresh cookie                                    |
| `POST`   | `/api/v1/auth/refresh`                                    | Cookie / Body     | `authRateLimiter`                     | Rotate refresh token + issue new access JWT                                              |
| `POST`   | `/api/v1/auth/logout`                                     | Cookie / Body     | `authRateLimiter`                     | Revoke token family + clear refresh cookie                                               |
| `GET`    | `/api/v1/auth/me`                                         | Bearer JWT        | `authenticate`                        | Return authenticated user profile                                                        |
| `GET`    | `/api/v1/organizations`                                   | Bearer JWT        | `requireAuthenticatedUser`            | List paginated user organisations (`?search`)                                            |
| `POST`   | `/api/v1/organizations`                                   | Bearer JWT        | `requireAuthenticatedUser`            | Create organisation + `owner` membership                                                 |
| `GET`    | `/api/v1/organizations/:organizationId`                   | Bearer JWT        | `organization:read`                   | Fetch organisation summary                                                               |
| `PATCH`  | `/api/v1/organizations/:organizationId`                   | Bearer JWT        | `organization:update`                 | Update organisation `name`, `slug`, `description`                                        |
| `DELETE` | `/api/v1/organizations/:organizationId`                   | Bearer JWT        | `organization:delete`                 | Cascade delete organisation and all child entities                                       |
| `GET`    | `/api/v1/organizations/:organizationId/members`           | Bearer JWT        | `member:read`                         | List paginated organisation members                                                      |
| `POST`   | `/api/v1/organizations/:organizationId/members`           | Bearer JWT        | `member:add`                          | Add registered user (`email` or `userId`) with role                                      |
| `GET`    | `/api/v1/organizations/:organizationId/members/:memberId` | Bearer JWT        | `member:read`                         | Get organisation member detail                                                           |
| `PATCH`  | `/api/v1/organizations/:organizationId/members/:memberId` | Bearer JWT        | `member:update_role`                  | Update member role (hierarchy & anti-self-mod enforced)                                  |
| `DELETE` | `/api/v1/organizations/:organizationId/members/:memberId` | Bearer JWT        | `member:remove`                       | Remove member, cleanup boards/cards, evict sockets                                       |
| `GET`    | `/api/v1/boards`                                          | Bearer JWT        | `requireAuthenticatedUser`            | List accessible boards (`?organizationId`, `includeArchived`, `search`)                  |
| `POST`   | `/api/v1/boards`                                          | Bearer JWT        | `board:create`                        | Create board + creator `admin` membership                                                |
| `GET`    | `/api/v1/boards/:boardId`                                 | Bearer JWT        | `board:read`                          | Get board details with caller role                                                       |
| `PATCH`  | `/api/v1/boards/:boardId`                                 | Bearer JWT        | `board:update`                        | Update `name`, `description`, `isArchived`                                               |
| `DELETE` | `/api/v1/boards/:boardId`                                 | Bearer JWT        | `board:delete`                        | Cascade delete board, lists, cards, labels, comments                                     |
| `GET`    | `/api/v1/boards/:boardId/members`                         | Bearer JWT        | `board:read`                          | List paginated board members                                                             |
| `POST`   | `/api/v1/boards/:boardId/members`                         | Bearer JWT        | `board:manage_members`                | Add active org member to board                                                           |
| `GET`    | `/api/v1/boards/:boardId/members/:memberId`               | Bearer JWT        | `board:read`                          | Get board member detail                                                                  |
| `PATCH`  | `/api/v1/boards/:boardId/members/:memberId`               | Bearer JWT        | `board:manage_members`                | Update board member role                                                                 |
| `DELETE` | `/api/v1/boards/:boardId/members/:memberId`               | Bearer JWT        | `board:manage_members`                | Remove board member, unassign cards, evict socket                                        |
| `GET`    | `/api/v1/boards/:boardId/lists`                           | Bearer JWT        | `list:read`                           | List board columns ordered by `position`                                                 |
| `POST`   | `/api/v1/boards/:boardId/lists`                           | Bearer JWT        | `list:create`                         | Create list on board                                                                     |
| `PATCH`  | `/api/v1/boards/:boardId/lists/reorder`                   | Bearer JWT        | `list:update`                         | Reorder active lists atomically (two-phase)                                              |
| `GET`    | `/api/v1/lists/:listId`                                   | Bearer JWT        | `list:read`                           | Get single list                                                                          |
| `PATCH`  | `/api/v1/lists/:listId`                                   | Bearer JWT        | `list:update`                         | Update list `name`, `position`, `isArchived`                                             |
| `DELETE` | `/api/v1/lists/:listId`                                   | Bearer JWT        | `list:delete`                         | Delete list, compact positions, cascade cards                                            |
| `GET`    | `/api/v1/boards/:boardId/cards`                           | Bearer JWT        | `card:read`                           | List/filter board cards (`listId`, `assigneeId`, `labelId`, `search`, `includeArchived`) |
| `GET`    | `/api/v1/lists/:listId/cards`                             | Bearer JWT        | `list:read`                           | List ordered cards inside a list                                                         |
| `POST`   | `/api/v1/lists/:listId/cards`                             | Bearer JWT        | `card:create`                         | Create card on list (validates org assignees & board labels)                             |
| `GET`    | `/api/v1/cards/:cardId`                                   | Bearer JWT        | `card:read`                           | Get `CardDetailDto` (assignees, labels, `commentCount`)                                  |
| `PATCH`  | `/api/v1/cards/:cardId`                                   | Bearer JWT        | `card:update` (+ `card:assign`)       | Update card fields/assignees/labels/archive                                              |
| `PATCH`  | `/api/v1/cards/:cardId/move`                              | Bearer JWT        | `card:move`                           | Move card within or across same-board lists (two-phase)                                  |
| `DELETE` | `/api/v1/cards/:cardId`                                   | Bearer JWT        | `card:delete`                         | Delete card, compact list positions, cascade comments                                    |
| `GET`    | `/api/v1/cards/:cardId/comments`                          | Bearer JWT        | `comment:read`                        | List card comments chronologically with author summary                                   |
| `POST`   | `/api/v1/cards/:cardId/comments`                          | Bearer JWT        | `comment:create`                      | Create comment on card                                                                   |
| `PATCH`  | `/api/v1/comments/:commentId`                             | Bearer JWT        | `comment:update` (author)             | Edit comment content and set `editedAt`                                                  |
| `DELETE` | `/api/v1/comments/:commentId`                             | Bearer JWT        | `comment:delete` (author/admin)       | Delete comment                                                                           |
| `GET`    | `/api/v1/boards/:boardId/labels`                          | Bearer JWT        | `board:read`                          | List board labels                                                                        |
| `POST`   | `/api/v1/boards/:boardId/labels`                          | Bearer JWT        | `card:create`                         | Create unique board label (`#RRGGBB`)                                                    |
| `PATCH`  | `/api/v1/labels/:labelId`                                 | Bearer JWT        | Service `authorizeBoard(CARD_UPDATE)` | Update label name/colour                                                                 |
| `DELETE` | `/api/v1/labels/:labelId`                                 | Bearer JWT        | Service `authorizeBoard(CARD_DELETE)` | Delete label and `$pull` from cards                                                      |
| `POST`   | `/api/v1/cards/:cardId/labels/:labelId`                   | Bearer JWT        | `card:update`                         | Attach same-board label to card                                                          |
| `DELETE` | `/api/v1/cards/:cardId/labels/:labelId`                   | Bearer JWT        | `card:update`                         | Detach label from card                                                                   |
| `GET`    | `/api/v1/organizations/:organizationId/activity`          | Bearer JWT        | `organization:read`                   | List org activity (filtered to caller's accessible boards)                               |
| `GET`    | `/api/v1/boards/:boardId/activity`                        | Bearer JWT        | `board:read`                          | List board activity feed                                                                 |
| `GET`    | `/api/v1/cards/:cardId/activity`                          | Bearer JWT        | `card:read`                           | List card activity feed                                                                  |
| `GET`    | `/api/v1/notifications`                                   | Bearer JWT        | `recipientId === actor.id`            | List user notifications (`?unreadOnly`)                                                  |
| `GET`    | `/api/v1/notifications/unread-count`                      | Bearer JWT        | `recipientId === actor.id`            | Get unread notification counter                                                          |
| `PATCH`  | `/api/v1/notifications/read-all`                          | Bearer JWT        | `recipientId === actor.id`            | Mark all unread notifications read                                                       |
| `PATCH`  | `/api/v1/notifications/:notificationId/read`              | Bearer JWT        | `recipientId === actor.id`            | Mark owned notification read                                                             |
| `DELETE` | `/api/v1/notifications/:notificationId`                   | Bearer JWT        | `recipientId === actor.id`            | Delete owned notification                                                                |

## APPENDIX III: SOCKET.IO REAL-TIME EVENT REFERENCE

Defined in `packages/types/src/socket.ts` and implemented in `apps/api/src/realtime/socket.server.ts`:

- **Client-to-Server Events (5):** `board:join`, `board:leave`, `organization:join`, `organization:leave`, `presence:update`.
- **Server-to-Client Events (28):**
  - _Board & Membership:_ `board:updated`, `board:deleted`, `board:member_added`, `board:member_updated`, `board:member_removed`.
  - _Organisation Eviction:_ `organization:member_removed`, `organization:deleted`.
  - _Lists:_ `list:created`, `list:updated`, `list:reordered`, `list:deleted`.
  - _Cards:_ `card:created`, `card:updated`, `card:moved`, `card:deleted`, `card:label_added`, `card:label_removed`.
  - _Comments & Labels:_ `comment:created`, `comment:updated`, `comment:deleted`, `label:created`, `label:updated`, `label:deleted`.
  - _Presence, Activity, Notifications & Errors:_ `presence:state`, `presence:joined`, `presence:left`, `activity:created`, `notification:created`, `socket:error`.

## APPENDIX IV: IMPLEMENTATION EVIDENCE MATRIX

The complete 23-row verification matrix mapping each feature to frontend, backend, database, and test files is maintained alongside this report in `docs/project-report/implementation-evidence/implementation-evidence-matrix.md`.

## APPENDIX V: INSTALLATION AND EXECUTION GUIDE

1. **Prerequisites:** Node.js `>= 22`, `pnpm` `10.15.0`, and MongoDB 8 (local `mongod` or Docker Compose).
2. **Setup:**
   - `pnpm install`
   - `cp .env.example .env` (populate local `MONGODB_URI`, distinct `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` >= 16 chars, and `CORS_ORIGIN=http://localhost:5173`).
3. **Quality & Test Verification:**
   - `pnpm typecheck && pnpm lint && pnpm build && pnpm format:check`
   - `pnpm test` (in-memory/unit suites)
   - `RUN_LIVE_MONGO_TESTS=1 pnpm --filter @trello/api test` (requires running MongoDB 8)
4. **Local Development Run:**
   - `pnpm dev` (starts `@trello/api` on `:4000` and `@trello/web` Vite server on `:5173`).
