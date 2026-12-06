# Project Report Verification & Audit Record

- **Verification Date:** 2026-12-06
- **Project Title:** TRELLO: REAL-TIME COLLABORATIVE WORK MANAGEMENT PLATFORM
- **Student:** Harshit Dubey (Roll No. `243025101`)
- **Supervisor:** Miss Yadika Prasad (`[Designation]` placeholder used)
- **Institution:** Department of Computer Science and Engineering, College of Smart Computing, COER University, Roorkee, Uttarakhand
- **Git Branch & Commit Inspected:** `main` @ `745e99a` (`final README.md`)
- **Working Tree Status:** Clean before generating report deliverables; only untracked `docs/project-report/` was created (`?? docs/project-report/`). Zero edits to application source code, tests, dependencies, or configurations.

---

## 1. Reference Document Inspection & Discrepancy Notes

### 1.1 University Project Report Guidelines (`4. Project Report Guidelines and Format.docx`)

All layout, structural, typographic, citation, and front-matter requirements were applied:

| Requirement                         | Guideline Specification                                                                                                                                                                                                                          | Implemented Result in DOCX & PDF                                                                                                                                                                                                                                                                                                                              | Status               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **Paper Size & Margins**            | A4 (`210mm x 297mm`), single-sided binding: Top `25mm`, Bottom `25mm`, Left `30mm`, Right `20mm`                                                                                                                                                 | Exact OOXML A4 (`11906 x 16838 dxa`) and margins (`1417 / 1417 / 1701 / 1134 dxa`) across all sections                                                                                                                                                                                                                                                        | Verified             |
| **Font Family & Colour**            | Times New Roman, pure black text (monospace permitted for code identifiers)                                                                                                                                                                      | Times New Roman (`#000000`) throughout; `Courier New` for inline code identifiers and REST/event names                                                                                                                                                                                                                                                        | Verified             |
| **Font Sizes & Spacing**            | Chapter Titles `18pt` bold centred; Section `14pt` bold left (`15pt`/`10pt`); Subsection `12pt` bold left (`12pt`/`8pt`); Body `12pt` justified `1.5` line spacing; Captions `11pt` centred (`bold` label); Tables & References single-spaced    | Enforced in `word/styles.xml` and paragraph properties; checked across rendered pages                                                                                                                                                                                                                                                                         | Verified             |
| **Front-Matter Order**              | Section 2 Checklist & 4.7.1 Sample ToC: Title Page -> Certificate -> Declaration -> Acknowledgements -> Table of Contents -> List of Figures -> List of Tables -> List of Abbreviations -> Abstract -> Main Chapters -> References -> Appendices | Followed Section 2 / 4.7.1 order cleanly. _(Note: Section 6.5 inside the guideline docx placed ToC/LOF/LOT after Abstract, contradicting Section 2 "Arrange your final report in exactly this order" and Section 4.7.1; Section 2 was prioritised as authoritative.)_                                                                                         | Documented & Applied |
| **Page Numbering**                  | Lowercase Roman (`i, ii, ...`) for front matter with first page (`i`) hidden; Arabic (`1, 2, ...`) starting at Chapter 1; first page of every chapter/section hides footer number while incrementing page count                                  | Implemented via Word `nextPage` section breaks + `<w:titlePg/>` + separate empty first-page footer (`footer2.xml`) and centred page-number footer (`footer1.xml`). Verified visually: 12 front-matter pages (`[i hidden], ii..xii`) + 54 main/appendix pages (`1..54`, hidden on first page of Chapters 1–5, References, and Appendices) = **66 total pages** | Verified             |
| **TOC / LOF / LOT Synchronisation** | Accurate page references matching final layout                                                                                                                                                                                                   | Two-pass build via LibreOffice headless export + `pdftotext` resolved **88/88 TOC entries, 16/16 Figures, and 12/12 Tables** with zero `?` placeholders                                                                                                                                                                                                       | Verified             |
| **Captions & Equations/Tables**     | Table titles placed _above_ tables (`Table X.Y:`); Figure captions placed _below_ images (`Figure X.Y:`); header rows repeat (`<w:tblHeader/>`); no orphaned table headers                                                                       | Enforced; header rows carry `<w:tblHeader/>` and `<w:keepNext/>`                                                                                                                                                                                                                                                                                              | Verified             |
| **References**                      | IEEE numbered citation style (`[1] ...`) single-spaced                                                                                                                                                                                           | 22 verified primary academic, standards (RFC 7519, RFC 6455, OWASP), and technical references                                                                                                                                                                                                                                                                 | Verified             |

### 1.2 Synopsis Inspection (`trello-synopsis(2).pdf` Discrepancy)

- **Important Observation:** Inspection of the uploaded PDF (`trello-synopsis(2).pdf`) revealed that it contains a 13-page academic proposal titled **"SolScan Lite: Solana Wallet Balance Checker"** (a React Native / Solana JSON-RPC mobile wallet explorer) rather than a synopsis for the Trello platform.
- **Handling Policy:** No synopsis claims were fabricated or falsely attributed to Trello. Chapter 1 and Chapter 2 ground motivation, problem statement, objectives, architectural trade-offs, and gaps strictly in primary academic literature and verified repository evidence, and the missing Trello synopsis is explicitly flagged below and in Chapter 1's verification notes.

---

## 2. Repository Implementation & Test Evidence Summary

Detailed line-by-line evidence is stored in:

- [repository-inspection.md](file:///home/harshit/Workspace_DEV/trello/docs/project-report/implementation-evidence/repository-inspection.md)
- [test-results.md](file:///home/harshit/Workspace_DEV/trello/docs/project-report/implementation-evidence/test-results.md)
- [implementation-evidence-matrix.md](file:///home/harshit/Workspace_DEV/trello/docs/project-report/implementation-evidence/implementation-evidence-matrix.md) (23 features audited across frontend, backend, database, and tests)

### 2.1 Executed Checks & Exact Counts (`2026-12-06`, Commit `745e99a`)

- `pnpm typecheck`: **Passed (exit 0)** across all 5 workspace packages (`@trello/config`, `@trello/types`, `@trello/validation`, `@trello/api`, `@trello/web`).
- `pnpm lint`: **Passed (exit 0)** across all 5 packages.
- `pnpm build`: **Passed (exit 0)** across all 5 packages (`vite build` transformed 2642 modules).
- `pnpm format:check`: **Passed (exit 0)** (Prettier 3).
- `pnpm test`: **50 test files passed, 8 skipped; 228 tests passed, 18 skipped** (exit 0):
  - `@trello/config`: **1 file passed (13/13 tests passed)**
  - `@trello/validation`: **5 files passed (21/21 tests passed)**
  - `@trello/api`: **27 files passed (141 tests passed)**; **8 files + 1 rollback block skipped (18 tests)** due to `RUN_LIVE_MONGO_TESTS === '1'` gating
  - `@trello/web`: **17 files passed (53/53 tests passed)** (Vitest + React Testing Library + `jsdom`)

### 2.2 Unverified / Excluded Targets (Sandbox Constraints)

- **Live MongoDB 8 Integration Suites (`RUN_LIVE_MONGO_TESTS=1`):** **Not verified** (18 tests skipped; no local `mongod` service or Docker socket in sandbox).
- **Playwright Live E2E (`apps/web/e2e/qa-live-verification.spec.ts`):** **Not verified** (no Chrome binary or live MongoDB in sandbox).
- **Docker / Compose / Staging Deployment (`docker-compose.yml`, `docker-compose.prod.yml`, `scripts/smoke-container.mjs`, `.github/workflows/deploy-staging.yml`):** **Not verified** operationally in sandbox (Docker daemon unavailable; staging server external).

---

## 3. Report Deliverables Generated

All files created under `/home/harshit/Workspace_DEV/trello/docs/project-report/`:

| Artifact Path                    | Description                                                                                                                          | Verification Status                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `Trello_Project_Report.docx`     | Editable Word report (`4.2M`), Times New Roman, A4 binding margins, styles, diagrams, screenshots                                    | Generated & verified via LibreOffice |
| `Trello_Project_Report.pdf`      | Matching PDF export (`3.0M`, `66` A4 pages, `12` front-matter + `54` main/appendices)                                                | Rendered to PNG & visually checked   |
| `REPORT_CONTENT.md`              | Complete canonical Markdown source text for Chapters 1–5, Front Matter, References, Appendices                                       | Written & synced to DOCX/PDF         |
| `REPORT_VERIFICATION.md`         | This audit and verification checklist                                                                                                | Verified                             |
| `implementation-evidence/*`      | Repository inspection, test execution breakdown, and 23-row feature matrix (`3` files)                                               | Verified against workspace source    |
| `report_assets/diagrams/*`       | `8` Graphviz PNG architectural/sequence/ER/CI-CD diagrams (`240 DPI`) + `1` matplotlib test chart                                    | Rendered & visually checked          |
| `report_assets/diagram-source/*` | `8` reproducible `.dot` source files for all architectural diagrams                                                                  | Verified                             |
| `report_assets/screenshots/*`    | `7` authentic UI screenshots captured from the running `@trello/web` + `@trello/api` build (`01_login.png` – `07_activity_dark.png`) | Visually checked via `read_file`     |

---

## 4. Missing Institutional Details & Manual Completion Checklist

Per reporting integrity rules, missing institutional metadata and approvals were never fabricated and are marked with bracketed placeholders for manual completion prior to hardbound submission:

1. **Supervisor Designation:** `[Designation]` on the Certificate page (`ii`).
2. **Head of Department Name:** `[Head of Department Name]` and signature block (if required by department submission desk; left clean with placeholder instructions rather than invented).
3. **Submission Month:** `[Month], 2026` on Title Page and `[Month, 2026]` on Certificate (`ii`).
4. **University Emblem / Seal:** `[COER University Emblem — Insert Official 40 mm Seal]` box on Title Page (`i`) for inserting the official university crest image.
5. **Physical / Handwritten Signatures & Dates:** Student signature/date line on Declaration (`iii`) and Supervisor signature line on Certificate (`ii`).
6. **Original Trello Synopsis:** `trello-synopsis(2).pdf` supplied in attachments contained a mismatched proposal (_SolScan Lite: Solana Wallet Balance Checker_); if department submission requires binding the approved Trello synopsis, attach the correct Trello synopsis separately.
