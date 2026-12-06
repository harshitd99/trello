# Repository Inspection Evidence

- **Inspection Date:** 2026-12-06
- **Repository Path:** `/home/harshit/Workspace_DEV/trello`
- **Git Branch:** `main`
- **Latest Commit Hash:** `745e99a` (`final README.md`)
- **Previous Recent Commits:**
  - `2c11a3f` — `Merge branch 'feat/frontend-ui-refresh' into main`
  - `868ee36` — `fix(web): resolve CardDetailModal draft reset and 1280px search crowding; add Playwright E2E QA`
  - `bee662c` — `fix(web): improve dark-mode button contrast and tablet/laptop layout`
  - `9178622` — `chore(web): update tracked tsc incremental cache`
- **Working-Tree Status:** Clean (`git status --short` returned empty output at inspection time).
- **Runtime / Tooling Versions Verified:**
  - Node.js: `v22.22.2`
  - pnpm: `10.15.0` (configured via `packageManager` in root `package.json`)
  - TypeScript: `^5.9.3`

## Monorepo Workspace Structure

Configured via `pnpm-workspace.yaml` (`apps/*`, `packages/*`):

1. **`@trello/types` (`packages/types`)** — Shared TypeScript domain contracts, API response envelopes (`ApiSuccessResponse`, `ApiErrorResponse`), pagination contracts, role constants (`ORGANIZATION_ROLES`, `BOARD_ROLES`, `GLOBAL_ROLES`, `USER_STATUSES`), activity/notification enums, and typed Socket.IO client/server event contracts (`ClientToServerEvents`, `ServerToClientEvents`).
2. **`@trello/validation` (`packages/validation`)** — Shared Zod (`^4.6.7`) validation schemas for auth, organizations, members, boards, lists, cards, comments, labels, activity, notifications, Socket.IO payloads, and client error telemetry.
3. **`@trello/config` (`packages/config`)** — Environment variable parsing (`env.ts`), frozen `AppConfig` builder (`config.ts`), MongoDB URI builder (`buildMongoUri`), `TRUST_PROXY` validation, and SSRF-safe outbound webhook URL/IP validation (`webhook-url.ts`).
4. **`@trello/api` (`apps/api`)** — Express `^5.3.0` + Socket.IO `^4.8.4` + Mongoose `^8.24.12` feature-based modular monolith backend.
5. **`@trello/web` (`apps/web`)** — React `^19.3.1` + Vite `^7.3.8` + React Router `^7.18.7` + TanStack Query `^5.108.5` + Axios `^1.22.0` + `@dnd-kit` + Socket.IO Client `^4.8.4` SPA frontend.

## Exact Installed Dependencies (Observed in `package.json` Files)

### Root (`package.json`)

- `eslint` `^9.39.5`, `@eslint/js` `^9.39.5`, `typescript-eslint` `^8.74.0`, `prettier` `^3.10.2`

### Backend (`apps/api/package.json`)

- Runtime: `express` `^5.3.0`, `mongoose` `^8.24.12`, `socket.io` `^4.8.4`, `jsonwebtoken` `^9.0.3`, `bcrypt` `^6.0.0`, `zod` `^4.6.7`, `helmet` `^8.3.0`, `cors` `^2.8.6`, `express-rate-limit` `^8.7.5`, `pino` `^9.14.0`, `pino-http` `^10.5.0`, `prom-client` `^15.1.3`
- Dev/Test: `vitest` `^3.2.7`, `supertest` `^7.3.2`, `socket.io-client` `^4.8.4`, `tsx` `^4.23.15`, `typescript` `^5.9.3`

### Frontend (`apps/web/package.json`)

- Runtime: `react` `^19.3.1`, `react-dom` `^19.3.1`, `react-router-dom` `^7.18.7`, `@tanstack/react-query` `^5.108.5`, `axios` `^1.22.0`, `socket.io-client` `^4.8.4`, `@dnd-kit/core` `^6.3.1`, `@dnd-kit/sortable` `^10.0.0`, `@dnd-kit/utilities` `^3.2.2`, `lucide-react` `^1.88.0`, `@fontsource-variable/inter` `^5.3.0`
- Dev/Test: `vite` `^7.3.8`, `vitest` `^3.2.7`, `@testing-library/react` `^16.3.3`, `@testing-library/user-event` `^14.6.14`, `@testing-library/jest-dom` `^6.9.1`, `jsdom` `^31.0.1`, `@playwright/test` `^1.65.2`

## Reference Synopsis Note

The attached file `trello-synopsis(2).pdf` (13 pages) actually contains a proposal titled **"SolScan Lite: Solana Wallet Balance Checker"** (a React Native Solana blockchain wallet explorer), rather than a Trello collaborative work management proposal. Consequently, no Trello-specific proposal synopsis was present in the provided attachments, and the repository's own architecture documentation (`docs/architecture/README.md`, `README.md`) and implemented source code were used as the authoritative baseline.
