# Test and Static Verification Results

- **Verification Date:** 2026-12-06
- **Git Branch / Commit:** `main` @ `745e99a`
- **Working Tree:** Clean (prior to report generation under `docs/project-report/`)

## Commands Executed

| Command             | Scope                                                                                                                 | Result                                      | Notes                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| `pnpm typecheck`    | All 5 workspace packages/apps (`@trello/config`, `@trello/types`, `@trello/validation`, `@trello/api`, `@trello/web`) | **Passed** (exit 0)                         | Strict `tsc` build + `--noEmit` checks                             |
| `pnpm lint`         | All 5 workspace packages/apps                                                                                         | **Passed** (exit 0)                         | ESLint 9 + `typescript-eslint`                                     |
| `pnpm build`        | All 5 workspace packages/apps                                                                                         | **Passed** (exit 0)                         | Includes `vite build` for `@trello/web` (2642 modules transformed) |
| `pnpm format:check` | Entire repository                                                                                                     | **Passed** (exit 0)                         | Prettier 3 formatting check                                        |
| `pnpm test`         | Workspace Vitest runner (`pnpm -r test`)                                                                              | **Passed** (exit 0; with Mongo-gated skips) | 50 test files passed, 8 skipped; 228 tests passed, 18 skipped      |

## Detailed `pnpm test` Breakdown

1. **`@trello/config` (`packages/config`)**
   - Test Files: **1 passed (1)** (`tests/config.test.ts`)
   - Tests: **13 passed (13)**
   - Duration: 978 ms

2. **`@trello/validation` (`packages/validation`)**
   - Test Files: **5 passed (5)** (`auth.test.ts`, `common.test.ts`, `organization-board.test.ts`, `list-card-comment-label.test.ts`, `socket.test.ts`)
   - Tests: **21 passed (21)**
   - Duration: 1.22 s

3. **`@trello/api` (`apps/api`)**
   - Test Files: **27 passed | 8 skipped (35)**
   - Tests: **141 passed | 18 skipped (159)**
   - Duration: 26.38 s
   - **Passed Suites (27 files, 141 tests):** Unit tests (config/logger/database/JWT/password/utils/observability/server/models), Authorization roles & permissions (7 tests), Authorization policies (9 tests), Authorization service & middleware (6 tests), Middleware & error handling (9 tests), Health routes (4 tests), Supertest + in-memory integration suites (`auth.integration.test.ts` [12], `organization.integration.test.ts` [6], `member.integration.test.ts` [7], `board.integration.test.ts` [6], `list.integration.test.ts` [6], `card.integration.test.ts` [3], `comment-label.integration.test.ts` [2], `activity-notification.integration.test.ts` [2]), and live Socket.IO integration (`realtime.integration.test.ts` [3]).
   - **Skipped Tests (8 files + 1 block, 18 tests):** Gated by `RUN_LIVE_MONGO_TESTS === '1'` (`organization.mongo.integration.test.ts` [1], `member.mongo.integration.test.ts` [1], `board.mongo.integration.test.ts` [1], `list.mongo.integration.test.ts` [3], `card.mongo.integration.test.ts` [6], `comment-label.mongo.integration.test.ts` [2], `activity-notification.mongo.integration.test.ts` [1], `cross-phase.mongo.integration.test.ts` [2], and 1 live MongoDB rollback test in `card.model.test.ts`). Not executed because neither `mongod` nor an accessible Docker daemon socket (`/var/run/docker.sock`) was running inside the sandbox.

4. **`@trello/web` (`apps/web`)**
   - Test Files: **17 passed (17)** (`smoke.test.ts`, `errorReporter.test.ts`, `apiClient.test.ts`, `LoginForm.test.tsx`, `SignupForm.test.tsx`, `AuthProvider.test.tsx`, `AppRouter.test.tsx`, `Organizations.test.tsx`, `Members.test.tsx`, `Boards.test.tsx`, `Lists.test.tsx`, `Cards.test.tsx`, `CommentsLabels.test.tsx`, `ActivityNotifications.test.tsx`, `RealtimeCollaboration.test.tsx`, `FrontendUX.test.tsx`, `RedesignPages.test.tsx`)
   - Tests: **53 passed (53)**
   - Duration: 26.65 s (Vitest + React Testing Library + jsdom)

## Tests Not Executed in Sandbox

- **Live MongoDB 8 Integration Tests (`RUN_LIVE_MONGO_TESTS=1 pnpm --filter @trello/api test`):** **Not verified** in this session (18 tests skipped; no `mongod` binary or Docker socket in sandbox).
- **Playwright Live Browser E2E (`apps/web/e2e/qa-live-verification.spec.ts`):** **Not executed** in this session (requires live MongoDB + Chrome outside sandbox).
- **Docker / Compose / Staging Deployment (`docker-compose.yml`, `docker-compose.prod.yml`, `scripts/smoke-container.mjs`, `.github/workflows/deploy-staging.yml`):** **Not verified** in this session (Docker daemon unavailable in sandbox; remote staging host not provisioned).
