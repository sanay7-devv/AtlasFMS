# ATLAS - Test evidence — 23 Dec 2026

Initial environment: Windows PowerShell, Node v24.15.0, npm 11.12.1. Workspace DADU Inductions. At the initial checkpoint, dependencies were not installed and local PostgreSQL was not verified. Subsequent evidence is dated below.

| Command/check | Result | Evidence |
|---|---|---|
| `git status --short --branch`, `git remote -v` | BLOCKED | Workspace had no .git repository |
| GitHub connector repository metadata | PASS | sanay7-devv/PearlOps exists, private, size 0, default main, push permission |
| `git ls-remote https://github.com/sanay7-devv/PearlOps.git` | FAIL | Could not resolve host github.com |
| `npm view express version --fetch-retries=0 --fetch-timeout=3500` | FAIL | ENOTFOUND registry.npmjs.org |
| `docker image ls` | FAIL | Docker Desktop Linux engine pipe not found |
| `npm test` (initial) | PASS | 7 tests, 7 passed; duration 787.7 ms |
| `npm install --fetch-retries=0 --fetch-timeout=5000 --no-audit --no-fund` | FAIL | Exit 1, ENOTFOUND registry.npmjs.org (@eslint/js). No lockfile produced. |
| `npm run typecheck` | BLOCKED / exit 1 | tsc not recognized in project (dependencies not installed) |
| `npm run lint` | BLOCKED / exit 1 | eslint not recognized |
| `npm run build` | BLOCKED / exit 1 | typecheck could not find tsc |
| `npm run db:migrate` | BLOCKED / exit 1 | ERR_MODULE_NOT_FOUND pg |
| `npm run db:seed` | BLOCKED / exit 1 | ERR_MODULE_NOT_FOUND pg |
| `npm run test:integration` | BLOCKED / exit 1 | ERR_MODULE_NOT_FOUND express; test module failed before execution |
| Supplemental TypeScript syntax transpile | PASS (syntax only) | Locally available TypeScript 5.9.3 transpileModule, 11 source files, 0 syntax errors; not a project typecheck |
| `npm test` (second run) | PASS | 7 passed, 0 failed; duration 860.9 ms |

Seven passing unit tests: random session token format/uniqueness/digest, salted scrypt hash and wrong-password rejection, duplicate and ambiguous cookie rejection, constant-time comparison, exact Origin check, limited role scope rule, synthetic email validation and Google/production-origin configuration. Individual assertions are not separate test cases.

Integration test source targets an explicitly disposable pearlops_test PostgreSQL DB. It covers migration repeatability, idempotent seed, five real role logins, unauthenticated and role/scope denial, exact Origin, bad password, Google-disabled path, public role escalation rejection, fictional-only signup, session digest/expiry and logout. **At this initial checkpoint none of those assertions had run.** Subsequent successful candidate-terminal evidence is below. No browser rendering or mobile checks, live OIDC, concurrency tests, hosting or load tests had been performed at that point.

## 23 Dec 2026 — Phase 1 retest after candidate installed dependencies

Candidate confirmed completing the requested setup. Verified node_modules and package-lock.json exist. No dependencies or new code changes were required to pass the static checks.

| Command/check | Result | Evidence |
|---|---|---|
| `npm test` | PASS | 7/7, 0 failed, 834.4 ms |
| `npm run typecheck` | PASS | Server and client TypeScript, exit 0 |
| `npm run lint` | PASS | ESLint, exit 0 |
| `npm run build` | PASS | Vite and server tsc exit 0; Vite transformed 28 modules and built in 1.91s |
| `docker compose ps` | BLOCKED | Docker Desktop Linux engine pipe: Access is denied |
| `npm run db:migrate` | FAIL | ECONNREFUSED 127.0.0.1:5432; exit 1 |
| `npm run db:seed` | FAIL | ECONNREFUSED 127.0.0.1:5432; exit 1 |
| `npm run test:integration` | FAIL | 1 failed, initial PostgreSQL connection refused; no auth assertions executed |
| `git status --short --branch` | BLOCKED | Not a Git repository |

## 23 Dec 2026 — Docker startup follow-up

Candidate reported completing Docker Compose startup. Agent retried:

| Command | Result | Evidence |
|---|---|---|
| `npm run db:migrate` | FAIL | ETIMEDOUT 127.0.0.1:5432, exit 1 |
| `npm run db:seed` | FAIL | ETIMEDOUT 127.0.0.1:5432, exit 1 |
| `npm run test:integration` | FAIL | 1 failed at initial PostgreSQL connection (ETIMEDOUT); assertions not reached |
| `git status --short --branch` | BLOCKED | Not a Git repository |

The error changed from ECONNREFUSED to ETIMEDOUT after candidate startup. This does not prove database health; the restricted agent terminal previously had Docker pipe access denied. Request candidate-run evidence using the local command `npm run verify:phase1-db` which runs migration, seed, then the real integration suite and writes an ignored local log. It stops on the first failure rather than falsely asserting success.

## 23 Dec 2026 — Phase 1 DB gate passed (candidate terminal)

Candidate provided the command output and agent independently inspected local `phase1-db-verification.log` dated 2026-12-23T17:42:44.967Z (UTC).

| Command | Result | Evidence |
|---|---|---|
| `npm run db:migrate` | PASS | Migrations complete, exit 0 |
| `npm run db:seed` | PASS | Synthetic seed ready, exit 0 |
| `npm run test:integration` | PASS | 1 test passed, 0 failed; individual real PostgreSQL test 1904.2 ms; total 2754.3 ms; exit 0 |

This is actual candidate-terminal evidence, not an agent execution claim. The integration test covers real login, authorization, session and resource guards and seed/migration behavior as described earlier. Mandatory foundation API gate passes; browser login smoke and Google OIDC remain unverified. Candidate approved proceeding to Phase 2 design. Historical failures above remain intact.


## 23 Dec 2026 - Phase 2 visual design

| Command/check | Result | Evidence |
|---|---|---|
| npm run design:build | PASS | Exit 0; 34 Vite modules, build 1.41s; standalone preview-offline.html generated (440910 bytes) |
| npm run build | PASS | Exit 0; full client/server typecheck; production Vite 28 modules, build 1.54s |
| npm run lint | PASS | Exit 0 |
| npm test | PASS | 7 passed, 0 failed, duration 505.0ms |
| Preview export isolation | PASS | dist/design/preview-offline.html exists; dist/web/design-preview.html absent |
| In-app localhost preview | BLOCKED | In-app browser timed out; used native Chrome file preview instead |
| Native Chrome standalone preview | PASS | Actual render of schedule, wallet, venue calendar/request, vendor scanner, guest/gate, admin overview at desktop width |
| Example venue request | PASS | Selected available 29 Dec 10:30-12:00 slot; approved slots disabled; entered Demo rehearsal; review stated no actual request submitted |
| Schedule / wallet | PASS (visual/interaction) | Day 2 switched programme to Stage showcase and General quiz; wallet showed labelled example balance and unscannable coupon |
| Example vendor flow | PASS | Manual example token; network unavailable refused authorization; valid example and explicit confirmation showed no actual coupon processed |
| Guest/gate and admin | PASS (visual/interaction) | Guest alias/logistics shown; gate check-in/manual entry view available; admin metrics unavailable rather than invented |
| Shared error state | PASS | Error heading, explanatory failure text and retry visible in Chrome |
| Narrow-width spot-check | PASS (limited) | Chrome zoom 300% (~420 CSS px); compact header, stacked schedule sections and day selection controls; restored 100% |

All design checks use local fictional examples, not real approval, balance, redemption, attendance or API behavior. Loading, empty, offline and denied are implemented as shared view states; exhaustive per-view visual and keyboard checks, physical phones, live sign-in smoke and audio/camera are not claimed. Phase 2 is design-only; no backend changes, so the already-passed candidate-terminal foundation DB gate is retained rather than substituted by mocks. Actual concurrent transactions are still unimplemented. No live Google or deploy.


## Phase 2 extension — 23 Dec 2026

Figma draft creation PASS; 18 editable mockups across six direction boards, 1120×744 desktop / 390×744 mobile, returned native FRAME/TEXT/RECTANGLE/INSTANCE nodes; actual intended font families verified by structural readback. Six board renders reviewed, no obvious clipping/overlap at board-review scale. First Figma construction attempt failed due unsupported variable scope STROKE; retried with STROKE_COLOR, succeeded. Stitch browser access PASS; brief submitted, six named rendered frame documents and fit-all canvas screenshot verified. Accessibility content readback found all four required metric labels, unavailable dashes, two fictional booking requests, preview text and attendance section in all six. Full individual frame visual and interaction audit pending. No operational functionality or live metrics claimed. Existing unit/build results unchanged; application source not modified and no tests rerun for design-only comparison.


## 24 Dec 2026 - Theme design requirement

Documentation-only decision: no new source changes or test runs. Planned tests on final pair of themes: default for missing preference, both selectable, reload persistence, invalid preference fallback, contrast and keyboard focus, mobile and critical booking/coupon/scan states. Not yet implemented or tested.
## 26 Dec 2026 — Figma review and design handoff

Read-only Figma inspection: PASS (artifact existence/render only). Verified candidate-supplied node 7:2300, its full parent admin dashboard 7:2266, both page inventories, all 11 role-workflow board screenshots (31 mockups, 9 desktop/22 mobile). Previous native Figma structural construction returned successful node IDs; current screenshots verify mockup visual presence, not browser functionality. Visual issues: G conflicting fictional date labels and large hero/top-nav scope; several narrow notice and Settings descriptions have text wrapping/encroachment. Visual sign-off NOT PASSED; fixes, responsive tests, WCAG contrast/focus, theme persistence, real scanner/camera and device tasks not run. Actual additional Stitch generation result unverified. No source edits, no npm or database tests rerun; earlier evidence unchanged. Phase 3 gate still not started.

## 26 Dec 2026 · Hybrid appearance preview

Node 24.15.0, npm 11.12.1, Chrome 159.0.8154.113 on Windows. All preview data and outcomes are local examples.

| Check | Observed result |
|---|---|
| `npm run design:build` | PASS, standalone dist/design/preview-offline.html regenerated |
| `npm run build`, `npm run lint`, `npm test` | PASS including both TypeScript configurations, 8/8 unit tests. dist/web/design-preview.html absent. |
| Initial browser suite attempts | FAIL, exact label selector timed out. Switched to accessible combobox name. Second run failed because the contrast helper did not expand shorthand #fff. Fixed the helper and reran. |
| `node scripts/check-design.cjs` | PASS with external Playwright available through NODE_PATH and installed Chrome. Optional developer check, no dependency change. 10 screens × 2 themes × 6 CSS widths (320, 375, 390, 768, 1024, 1440) = 120 layout checks. No horizontal page overflow, out-of-bounds inspected controls or sub-44px inspected main controls. No page exceptions or HTTP requests. |
| Appearance | PASS for missing/invalid preference, keyboard open, arrow selection, Escape and focus return, retained purpose input, both reload choices, two radios. 12 sampled color pairs per theme met 4.5:1 for text and 3:1 for focus. Unreadable storage fallback unit tested. |
| Sample workflows | PASS for conflict vs clear, rejection reason/reset, approved slot disabled and request preview, shortcut from wallet and schedule, vendor and gate denial for invalid, expired, used, wrong scope and offline, valid review/confirmation, and global state switch on gate screen. |
| Visual follow-up | Settings button styling and swatch inheritance corrected. Initial inline coupon partially below fixed navigation at 390px. Replaced with a dialog. Rebuilt and reran the suite, including coupon dialog fit at 320×812. |

These checks are simulated viewports, not physical devices or a comprehensive accessibility audit. No live login, Google, camera, QR, database, concurrency or deployment test this round. Previous failures and candidate-run Phase 1 evidence stand.

## 26 Dec 2026 · Phase 3 checks

| Check | Observed result |
|---|---|
| npm run build (typecheck/client + server production build) | PASS, exit 0 |
| npm run lint | PASS, exit 0 |
| npm test | PASS, 10/10 including booking input and IST/exclusive-end tests |
| node --check scripts/check-bookings.cjs and scripts/verify-phase3-db.mjs | PASS |
| Docker Desktop status/compose ps/start | BLOCKED; engine initially unavailable, startup timed out after 60 seconds, subsequently engine pipe access denied |
| PostgreSQL probe | FAIL ECONNREFUSED initially, ETIMEDOUT later |
| npm run test:integration | FAIL 0/2 in agent environment (both failed on first database query, ETIMEDOUT 127.0.0.1:5432; did not exercise assertions) |
| New migration/seed, actual booking race, real Chrome booking workflow | NOT VERIFIED; awaiting reachable PostgreSQL |

The booking integration suite includes real lock-wait assertion, equal/partial/contained overlap, adjacency, separate venues, invalid interval/offset/headcount/fest window, permission and cross-club denial, idempotent retries, rejection reason and audit counts. The browser suite builds a separate localhost Express server using the disposable test DB, exercises organiser/admin login, two pending competing requests, approve/reject, refreshed history/availability, professional preference, mobile width and logout. Neither suite is claimed passed yet. Run npm run verify:phase3-db from candidate's normal terminal after Docker Compose db is healthy. Its log records each command and stops at first failure. No mock substitute will close this gate.

## 26 Dec 2026 — Candidate-terminal Phase 3 verification, attempt 1

Inspected phase3-db-verification.log (started 2026-12-26T06:24:20.272Z) and preserved it separately as phase3-db-verification-attempt1.log. Candidate output matches file. Build and lint exit 0; unit tests 10/10; migration and synthetic seed exit 0; actual PostgreSQL integration 2/2 (auth 4408.98 ms, venues 4516.91 ms). The concurrency test observed two simultaneous venue-lock waiters and exactly one approval; conflict, adjacency, scope and audit assertions passed. Real Chrome test FAILED after organiser login and Venue calendar heading appeared; getByLabel('Venue', {exact:true}) timed out while matching the nested select. Gate therefore failed overall.

Reproduced the matcher failure in headless Chrome with a minimal equivalent labelled select: exact getByLabel count 0, accessible getByRole('combobox', {name:'Venue',exact:true}) count 1, successful selection with the latter. Updated both selectors in scripts/check-bookings.cjs to use accessible role and name and added step and HTTP status/endpoint diagnostics (no request headers/bodies). No production source changed. Node syntax check passed. Ran a separate preflight using the existing production bundle with intercepted synthetic API responses in Chrome: both submissions, approval/rejection selectors, history and availability, theme selection, 375px layout, reload and logout all completed. This validates selector behavior only and is not database evidence. Agent's current direct database probe still ETIMEDOUT. Candidate asked to rerun only npm run test:browser:bookings, logging to phase3-browser-retry.log. Full Phase 3 gate remains pending until that real browser test passes.

26 Dec 2026 candidate retry: user pasted full npm run test:browser:bookings output with explicit PASS real browser: organiser login, two requests, admin approve/reject conflict, history, availability, mobile theme and logout. Initial unauthenticated 401 responses expected. No separate retry logfile present; evidence is candidate's actual pasted output. Earlier matching local log proves build/lint/unit/migration/seed and real PostgreSQL 2/2 pass. Phase 3 gate passed; previous selector failure retained.

## 26 Dec 2026 - Phase 4 implementation verification

| Check | Observed result |
|---|---|
| Initial dependency install | FAIL agent DNS lookup, later exact qrcode 1.5.4/jsqr 1.4.0 packages and lockfile verified present |
| Initial typecheck | FAIL TS2322 accidental React element in nav className; corrected before full build |
| npm run build | PASS exit 0 (client and server TypeScript, production Vite). Vite warning: main chunk 599.92 kB minified / 178.63 kB gzip; track for lazy-load polish |
| npm run lint | PASS exit 0 |
| npm test | PASS 14/14 (four new wallet/token/config/money checks) |
| node --check scripts/check-wallet.cjs and scripts/verify-phase4-db.mjs | PASS |
| Direct test DB SELECT 1 | BLOCKED: ETIMEDOUT from restricted agent terminal |
| Real migrations, actual wallet/coupon concurrency, previous regression suites and actual Chrome wallet/booking | PENDING candidate-terminal verification, not passed yet |

Run npm run verify:phase4-db after Docker Compose DB ready. The ordered script records build/lint/unit/migrate/seed/auth+booking+wallet integration/booking browser/wallet browser in phase4-db-verification.log, stopping at first failure. Integration resets only pearlops_test and asserts two simultaneous waiters on each locked resource, insufficient-funds loser, exactly one settlement and audit, same-key retries, forgery, expiry, wrong merchant, owner scope, role denial and ledger reconciliation. Browser test uses actual localhost server and disposable DB, tests image QR decoding, manual code, simulated live QR camera using synthetic Y4M, review-before-confirm, replay, history and mobile widths. No physical device or deployed HTTPS verification claimed. Google remains blocked. The real Phase 4 gate is mandatory before Phase 5.

26 Dec 2026: Inspected complete phase4-db-verification.log (2026-12-26T06:45:55.258Z). All eight ordered commands exit 0, 14/14 unit, 3/3 PostgreSQL suites. Real dual wallet and coupon lock waiters, exactly one debit winner and settlement, ledger/idempotency/expiry/scope; booking concurrency regression passed. Both real Chrome booking and wallet suites passed, including QR image, manual code, simulated camera, separate confirmation, replay denial, history/balance and mobile widths. Gate PASS. Physical device/HTTPS, Google and deployment remain unverified; Vite chunk warning remains. Phase 5 may begin.


## 26 Dec 2026 - Phase 5 source verification

Build/typecheck, lint, 16/16 unit tests, node --check scripts/check-attendance.cjs and scripts/verify-phase5-db.mjs exit 0. Two added unit tests cover distinct entry/invitation/coupon namespaces, authenticated encryption with bound identity/category, guest timestamp and strict scope input. Vite main chunk warning 639.16 kB minified/183.06 kB gzip. Phase 5 real gate pending; agent previous PostgreSQL probe ETIMEDOUT and candidate normal terminal is authoritative. Integration suite asserts two actual lock waiters on one guest pass, exactly one accepted check-in, identical retry result, attendee pass uniqueness, forged/wrong-token/expired/cross-role denial, guest scope, one check-in audit per accepted entry and dashboard totals changing from real booking and coupon settlement. Browser test tests guest link without authentication, QR image, attendant manual entry, separate review/confirm, duplicate, real dashboard 10-second visible polling, guest/attendee checked-in status, and mobile/desktop. Run npm run verify:phase5-db (full sequential previous regression plus Phase 5). No successful Phase 5 DB/browser assertion claimed yet.

26 Dec 2026 Phase 5 candidate-terminal verification: inspected phase5-db-verification.log (2026-12-26T07:17:13.546Z). All nine commands exit 0; build/typecheck, lint, 16/16 unit, migration, seed, 4/4 PostgreSQL integration (19.10 s aggregate), Chrome bookings, wallet and attendance passed. Candidate pasted abridged wallet browser lines, but local log explicitly confirms QR image, manual and simulated camera verification, separate confirmation, replay, balance, history and mobile widths. Actual two pass waiters and exactly one guest check-in, attendee check-in, idempotency/expiry/type/role denial and live booking/sales/attendance totals; prior venue/wallet/coupon races passed. Guest invitation and QR without login, gate check-in/replay denial and dashboard visible polling verified in Chrome desktop/mobile. Gate PASS; physical devices/HTTPS, public attendee programme, Google, deployment and final UI still outstanding. Vite bundle warning remains 639.16 kB minified / 183.06 kB gzip. Phase 6 is next, requiring independent Claude or Gemini read-only review without cost.

## Phase 6 — independent review and hardening (26 Dec 2026)

Claude independent review completed using a sanitized pre-fix snapshot. It performed source inspection only; reviewer suggestions are not test results. See review/phase6-review-findings.md. Agent fresh disposable DB probe failed ETIMEDOUT. New real regression tests are authored but not yet executed against PostgreSQL:
- hardening.test.ts: validated 10-day seed, non-destructive reseed, expired-seed rejection, explicit guarded reset; real child process dist/server/index.js, static HTML, API JSON 404 and matching-origin password login.
- check-wallet.cjs: commit actual top-up while dropping POST and subsequent wallet GET; warning persists, reload and retry saved operation, exactly one ledger entry; commit debit to zero while dropping response, navigate away/back and retry same operation, exactly one new ledger entry, accurate replay message. Baseline QR and redemption checks retained.
- check-attendance.cjs: actual check-in commits while response withheld past client deadline, retry same key and exact one check-in; baseline guest/attendee/dash polling checks retained.
- All previous lock waiter and scope/expiry/concurrency regression checks retained. New verification script resets only named disposable pearlops_test (no normal-demo reset), logs each ordered result and stops at first failure.
- Run npm run verify:phase6-db in candidate PowerShell and inspect phase6-db-verification.log. Until actual pass, Phase 6 gate remains pending; no Phase 7.

Actual local results after final edits: npm run build (including typecheck) exit 0; npm run lint exit 0; npm test 16/16; syntax checks for scripts/check-wallet.cjs, scripts/check-attendance.cjs and scripts/verify-phase6-db.mjs exit 0. Vite warning 641.68 kB minified/183.84 kB gzip remains; not a build failure. Real DB probe ETIMEDOUT. No new integration/browser pass claimed.

26 Dec 2026 — Phase 6 candidate verification attempt 1: actual local phase6-db-verification.log inspected and archived as phase6-db-verification-attempt1.log. Build/lint/16 unit tests passed; correct production build was 397.45 kB minified / 130.45 kB gzip with no large-chunk warning. db:migrate exited 1 before reaching PostgreSQL because APP_ORIGIN held a comma-separated list of two local origins. Remaining checks did not run. Corrected only APP_ORIGIN in local ignored .env to http://localhost:5173, matching .env.example and development docs. Updated getConfig to give explicit sanitized validation errors, added unit regression for single origins and invalid lists, and pinned the test-only migration/seed/reset environment to a known origin. Exact mutation Origin protection is unchanged; no extra origins accepted; no normal demo reset. Full real regression remains pending.

Post-fix agent results: production build 397.45 kB minified / 130.45 kB gzip (no chunk-size warning), lint and 17/17 units passed including malformed origin-list regression; verifier syntax passed and actual local getConfig() accepted http://localhost:5173. Fresh disposable PostgreSQL probe ECONNREFUSED; no new integration assertions executed. Candidate rerun required.

26 Dec 2026 — Phase 6 candidate attempt 2: inspected and archived actual phase6-db-verification.log as phase6-db-verification-attempt2.log. Production build (397.45 kB / 130.45 kB gzip), lint, 17/17 units passed. Invalid APP_ORIGIN no longer present; migration reached TCP connection but got ECONNREFUSED 127.0.0.1:5432 before executing migration SQL. Agent docker compose ps and docker info both failed with access denied to Docker Desktop engine pipe; cannot inspect/start Docker from restricted terminal. compose.yaml confirms db service publishes 127.0.0.1:5432 and has a pg_isready healthcheck. Request candidate open Docker Desktop, run docker compose up -d --wait db and verify healthy via docker compose ps db before rerunning gate. No reset/recreate/remove volumes, no source modifications, no new database assertions passed. Phase 6 remains blocked on DB availability; Phase 7 not started.

26 Dec 2026 — Phase 6 mandatory regression gate PASSED. Candidate pasted the complete successful run; inspected matching local phase6-db-verification.log timestamp 2026-12-26T15:46:56.262Z, SHA-256 6690A5910A973B99F5C32D441590A7A7B94EA71AC216F15220579F40D0A54CB1: all ten ordered commands exit 0. Build/typecheck (397.45 kB minified / 130.45 kB gzip, no chunk-size warning), lint, 17/17 unit tests, disposable DB migration/reset/seed, 5/5 real PostgreSQL integration suites (11216.5078 ms), and all three real Chrome browser suites passed. Actual lock waiters and exactly-one approval/debit/settlement/check-in, scope, expiry, idempotency, dashboard and audit regressions passed. New actual built entry point served HTML, same-origin password login passed, configurable/non-destructive seed and expiry rejection verified. Chrome tested real committed wallet response loss with reload/recovery, and withheld check-in response with bounded timeout and same-operation retry; exact ledger and check-in counts asserted. Previous attempts 1 and 2 archived unchanged. Expected unauthenticated /api/auth/me 401 during browser login is not a failure. Phase 6 complete. Independent review and source changes recorded in review/phase6-review-findings.md. Google live auth, physical-phone camera, cloud/TLS/production deployment, bounded load, final design refinement and Git/submission still outstanding. Phase 7 (optional) awaits explicit candidate scope approval; no Phase 7 implementation yet.

## 26 Dec 2026 - Comprehensive local browser audit (candidate request)

Checked the original DADU brief via its Google Doc and the approved pack/status. Real built client served by local Express over loopback, Chrome headless with isolated contexts. Prior Phase 6 log remains unchanged. This is stability work; no optional innovation, deployment, normal-demo reset or remote Git change.

| Check | Observed result |
|---|---|
| Original plain `npm run build` | PASS but 641.68 kB / 183.84 kB gzip, Vite oversized chunk warning because local .env specifies development NODE_ENV. |
| Build with `scripts/build-web.mjs` | PASS, 397.77 kB / 130.52 kB gzip final bundle, no warning. Intermediate TS syntax failure during editing was corrected and final typecheck/build passed. |
| `npm run lint`, `npm test` | PASS / 17 of 17 unit tests with final source. |
| `npm run test:browser:startup` | PASS actual HTTP server/Chrome sign-in, picker and registration layout (12 checks, four widths). Real incorrect-password request reached Express but DB unavailable; browser showed Service unavailable. Please retry. No page exception. |
| `npm run test:browser:ui-only` | PASS 36 screen/theme checks (18 role-specific navigation destinations x 2 themes), 208 layout checks at 320, 390, 768, 1440 CSS px, role navigation, login/register/logout UI, theme persistence, invitation/QR rendering using explicit fictional intercepted API responses. No horizontal document overflow, out-of-bounds inspected controls or unhandled page exception. **Not real-data evidence.** |
| Injected workspace outage | PASS error stays visible through navigation, Retry workspace succeeds after restoring responses. |
| Injected guest fetch outage | PASS Refresh clears the old error after restoring responses. |
| Direct real disposable DB query | FAIL ETIMEDOUT; Docker compose ps denied on engine pipe. |
| `npm run verify:local` | FAIL at `db:migrate`, ETIMEDOUT 127.0.0.1:5432. Build, lint, 17/17 unit steps exit 0; reset, seed, real integration suites and four real browser suites NOT RUN. |

Evidence: `local-startup-audit.log`, `local-ui-audit.log`, `local-verification-2026-12-26T16-01-40-433Z.log`. Historical Phase 6 real SQL/browser evidence remains recorded separately. Final audit deliberately checks all live navigation routes, not just the design preview. Real screen suite is `npm run test:browser:screens`; full repeatable verification `npm run verify:local` writes a timestamped log and resets only verified disposable pearlops_test after migration. On a healthy candidate terminal, run that gate and inspect the log before making a current full pass claim. Google live configuration, physical phone/HTTPS camera, bounded load and hosting are not verified; no claim of complete production readiness.
Candidate subsequently confirmed Docker running and DB healthy. Fresh restricted-agent `SELECT current_database()` still timed out and `docker compose ps db` still denied engine pipe access. Asked candidate to run `npm run verify:local` in normal PowerShell. Awaiting actual fresh log; current real gate remains blocked in this environment.

### Candidate-terminal comprehensive local regression - 26 Dec 2026 (PASS)

Inspected matching full log `local-verification-2026-12-26T16-52-11-946Z.log` (started 2026-12-26T16:52:11.948Z; SHA-256 6D5F7161DE0D9D6CED94CE5C2103F4666FB375533F24916532826AA3FA690318). Candidate's pasted output matches the local file; counted 11 `Exit: 0` outcomes and 36 `PASS screen` lines. Build/typecheck 397.77 kB minified / 130.52 kB gzip without chunk-size warning; lint PASS; 17/17 unit tests (791.5184 ms); actual PostgreSQL migration/reset/seed and integration 5/5 (18777.2854 ms); 4/4 actual Chrome suites. Booking, wallet, coupon and pass row lock waiters/unique winner and scope/expiry/idempotency assertions, actual SQL dashboard totals, built same-origin auth, real committed-response-loss wallet and attendance recovery, QR image/manual/simulated camera, and all role navigation passed. Screen suite checked 18 role destinations x two themes, four widths (320/390/768/1440 CSS px), 36 screen/theme checks and 208 total layout checks, registration, session/theme persistence, guest invitation and both outage recovery fixes. The 401 `/api/auth/me` log lines are expected pre-authentication responses, not failed assertions. All tests ran in candidate normal terminal against the disposable real PostgreSQL test DB, not the previous intercepted UI fixture. Retain earlier blocked verification and UI-only evidence unchanged; current local regression PASS. Physical device camera, Google, hosted TLS/auth and bounded load not verified. No deployment or source changes made in recording this result.

## 26 Dec 2026 - Live UI audit refinements (post-local-gate)

Candidate requested implementing `IMPROVEMENTS.md`. All five audit categories resolved in live styling and the role shell; frontend-only. The verified earlier real gate is a historical baseline, not fresh proof for revised source. Kept the actual API routes, role defaults, session, recovery, data model and transactional backend unchanged.

| Check | Observed result |
| --- | --- |
| `npm run build` | PASS final production typecheck/Vite/server build; 94 modules, 396.60 kB JS / 130.49 kB gzip, 19.05 kB CSS / 4.49 kB gzip, no large-chunk warning. |
| `npm run lint`, `npm test`, `node --check scripts/check-screens.cjs` | PASS, 17/17 units. |
| `npm run test:browser:ui-only -- --shots` | PASS 36 role-screen/theme checks and 260 layout checks (320, 390, 768, 1024, 1440 CSS px; 52 layouts per width), registration, role navigation, theme/session persistence, public invitation, workspace outage/retry and guest refresh recovery. Explicit fictional intercepted API responses, not real integration. New tests cover header before nav, visible account identity and settings outside workflow tabs, numeric table alignment, visible 44px controls, disabled style, contrast token pairs, horizontal overflow and focus return. 72 screenshots under ignored `dist/ui-audit/` at mobile and desktop sizes; representative screenshots inspected. Evidence `ui-refinement-audit.log`. |
| `npm run design:build` and `node scripts/check-design.cjs` (local Playwright runtime) | PASS offline preview export and 120 responsive checks; 12 contrast pairs each theme, keyboard/reload, decision and scanner previews. |
| `npm run test:browser:startup` | PASS actual HTTP/Chrome startup and authentication UI: 15 layout checks; API login outcome Service unavailable. Please retry. Agent DB connection timed out, authenticated screens NOT tested by startup check. Evidence `ui-refinement-startup.log`. |
| Fresh real local regression | PENDING. Restricted-agent direct PostgreSQL probe ETIMEDOUT. No new integration/concurrency success claimed. Candidate to rerun `npm run verify:local` on healthy Docker in normal PowerShell; guard uses disposable test DB only. |

No physical-device camera, production auth/hosting/TLS, or load verification added. No new normal demo DB reset, remote Git write or deployment. Before optional work, inspect the new complete timestamped candidate log and update this gate.


## 27 Dec 2026 - ATLAS branding regression
- npm run verify:local: PASS, all eleven commands exit 0. Real evidence: local-verification-2026-12-27T10-23-02-522Z.log. Build/typecheck, lint, 17/17 unit tests, disposable database migration/reset/seed, 5/5 actual PostgreSQL integration suites (including exact legacy-name migration, idempotency, untouched different/custom fest names and unchanged timestamps), and 4/4 real Chrome workflows (venue, wallet, attendance and all screens). Screen suite verified new wordmark/title on signup/login, all five role shells, public guest invitation, and ATLAS Demo Fest overview; 36 role-screen/theme cases, 260 layout checks. 
- npm run design:build: PASS; generated dist/design/preview-offline.html. Chrome preview initial added ATLAS locator failed (two desktop/mobile wordmarks, strict locator violation). Fixed test to verify all wordmark texts, then reran node scripts/check-design.cjs using installed Playwright runtime; PASS 120 responsive screen checks, 24 contrast pairs over two themes, theme keyboard/reload, decision and scanner previews. The failure is recorded rather than erased.
- Guarded local development DB verification: actual database identity pearlops_dev on loopback, migrate ran and schema migration 005_atlas_brand.sql recorded; existing synthetic fest renamed ATLAS Demo Fest and dates preserved. No development reset. Disposable test DB only reset in verification script.
- Active source scan: remaining PearlOps references are historical evidence, original public source context or the deliberate legacy migration/test fixture. Compatibility database names, synthetic demo password, cookies, browser storage and token crypto/version strings intentionally remain.
- GitHub connector lookup sanay7-devv/ATLAS returned 404; candidate will manually rename existing private repository. No remote action. Live Google configuration, physical-device camera, hosted deployment and load verification remain outside this rebrand gate.


**27 Dec repository metadata follow-up:** PASS - GitHub connector verified sanay7-devv/AtlasFMS, repository ID 1508896477 (same as the original repo), visibility private, size 0, main default branch, admin/push permissions. Local git status and git remote -v still returned not a git repository. No source or runtime changes; prior regression evidence remains applicable.

## 27 Dec 2026 - Toon Mela redesign step 1 (frontend)

| Check | Result |
| --- | --- |
| `npm run build` | PASS |
| `npm run lint` | PASS |
| `npm test` | PASS (17/17) |
| `npm run test:browser:ui-only` | PASS (36 role-screen/theme cases, 260 layout checks; synthetic intercepted API fixtures) |
| Official font asset download | BLOCKED: DNS raw.githubusercontent.com:443; no installed/cache copies found |
| Fresh real DB and browser integration | Not run for this design step; previous real gate is historical |

Figma structural audit: original pages retained; 62 native editable drafts plus foundation, 17 concept labels; no element overflow recorded. Representative scanner screenshot inspected; not an exhaustive visual check of all frames.

27 Dec redesign Step 2: build PASS (95 modules, 396.75 kB JS / 130.56 kB gzip, 20.20 kB CSS / 4.71 kB gzip), lint PASS, `npm run test:browser:ui-only` PASS (36 role/theme cases and 260 layouts, with registration/navigation/theme/session and interruption recovery). Fixture only; fresh real DB gate not run.

27 Dec redesign Step 3: build PASS (96 modules; 398.32 kB JS / 130.95 kB gzip; 22.12 kB CSS / 5.03 kB gzip), lint PASS; fixture `test:browser:ui-only` PASS 36 role/theme cases, 260 layouts across 320/390/768/1024/1440px, registration, role nav, session/theme persistence and public invitation recovery. No fresh actual DB integration or physical-mobile testing was run. Prior real gate retained as historical evidence.


## 27 Dec 2026 - Version 1 release snapshot
- npm run verify:local: PASS, all 11 exits 0 (fresh real PostgreSQL + Chrome, 17/17 unit, 5/5 integration, 4/4 browser suites, 36 role/theme cases and 260 layout checks). Evidence local-verification-2026-12-27T11-38-27-356Z.log; only disposable test database reset.
- npm run design:build and node scripts/check-design.cjs: PASS 120 layout checks, 12 contrast pairs in each theme, keyboard/theme persistence; built offline preview.
- Git CLI ls-remote: FAIL, local credential-manager helper could not spawn under restricted Windows terminal, terminal prompts disabled. The authenticated GitHub connector verified the initial .gitignore commit candidate author and committer. Source snapshot audit: explicit allowlist, valid UTF-8 texts, no actual environment secret value or common credential/token pattern detected; the non-example emails in tests are deliberate rejected-auth fixtures. This is a targeted secret scan, not a formal security audit. Raw logs and review attachment stay local, while findings and historic failures remain in docs.

## 2026-12-27 — Stage 1 Figma checkpoint

| Check | Result |
|---|---|
| Private v0 live preview | BLOCKED: Unauthorized; no public visibility change |
| Local reference Next.js dependency retrieval | BLOCKED: registry DNS/network failure; no dependency installed |
| Recording inspection | PASS: verified user-supplied local MP4, 203.5 seconds, 1918×824; sampled frames and targeted windows |
| Native Figma file creation | PASS: 8 source-draft frames, 13 video-referenced editable viewport frames, foundations/components |
| Figma visual inspection | PARTIAL: sampled native renders (login, student home, landing, payment warning, room conflict); corrected observed spacing/divider issues; no complete pixel-level or all-screen verification |
| Production frontend/backend/database regressions | NOT RUN: design-only phase; no implementation change |
| Stage 1 gate | IN PROGRESS; not approved, incomplete route/state and full-scroll coverage |

Figma design link: https://www.figma.com/design/25YjszaivziIDPWKPkopm1?node-id=10-2


## 28 Dec 2026 — Fest controls & February window verification

| Check | Result |
|---|---|
| `npm run build` (`typecheck` + Vite web + server tsc) | PASS (exit `0`; `dist/web/assets/index-CD9nie2I.js` 401.00 kB / 131.76 kB gzip, CSS 22.48 kB / 5.08 kB gzip) |
| `npm run lint` | PASS (exit `0`) |
| `npm test` | PASS (`17/17` unit tests, exit `0`) |
| `npm run db:migrate` (sandboxed) | FAIL (`ETIMEDOUT 127.0.0.1:5432`, sandbox has no host DB loopback) |
| `npm run db:migrate` (host loopback) | PASS (`Migrations complete`; `006_fest_controls.sql` applied; `ends_at = 2027-02-27T18:30:00.000Z` / `2027-02-28T00:00:00+05:30`) |
| Transient `503 UNAVAILABLE` during live edit | Observed on UI screenshot before `006_fest_controls.sql` ran (`dev:api --watch` reloaded against old schema lacking `closed_at` / `entry_paused_at`). Resolved after migration. |
| Live API smoke (`127.0.0.1:3001`) | PASS (`GET /api/health` 200, `GET /api/auth/options` 200, `POST /api/auth/login` 200, `GET /api/workspace` 200 with `closed_at: null, entry_paused_at: null`, `GET /api/wallet` 200 with `balancePaise: 15000`) |
| `npm run test:integration` / `npm run verify:local` | NOT YET RUN for `006_fest_controls.sql` changes |

## 28 Dec 2026 — Toon Mela live UI redesign (Phases 1–4) on `ui-redesign`

- **Phase 1 (`f984451`):**
  - `npm run build`: **PASS** (`dist/web/assets/index-C6HHSIH8.js` `401.86 kB` / `131.98 kB` gzip; CSS `28.44 kB`).
  - `npm run lint`: **PASS**.
  - `npm test`: **PASS** (`17/17`).
- **Phases 2–4:**
  - `npm run build`: **PASS** (`dist/web/assets/index-B_A-1YlU.js` `406.59 kB` / `133.40 kB` gzip; CSS `29.75 kB` / `6.46 kB` gzip; no chunk-size warning).
  - `npm run lint`: **PASS**.
  - `npm test`: **PASS** (`17/17`, `2519.05 ms`).
- **Not run in this pass (required before merging `ui-redesign` → `main`):**
  - `npm run test:integration` (PostgreSQL integration/concurrency suites)
  - `npm run test:browser:bookings`, `test:browser:wallet`, `test:browser:attendance`, `test:browser:screens`
  - `npm run verify:local`

## 28 Dec 2026 — Full Toon Mela palettes & Light/Dark/System mode (`ui-redesign`)

- `npm run build`: **PASS** (`dist/web/assets/index-r40F4uYG.js` `409.96 kB` / `134.25 kB` gzip; CSS `40.01 kB` / `8.72 kB` gzip).
- `npm run lint`: **PASS**.
- `npm test`: **PASS** (`18/18`, `2927.83 ms`, including new mode/palette tests in `tests/unit/appearance.test.ts`).
- **Not run in this pass:** `npm run test:integration`, `npm run test:browser:*`, `npm run verify:local` (also note `scripts/check-screens.cjs` still tests the two original themes unless updated to cover the new palettes/dark mode).

## 28 Dec 2026 — Zip-matched AppShell, Sidebar, TopBar & BottomTabs (`ui-redesign`)

- `npm run build`: **PASS** (`dist/web/assets/index-CPMm0uVk.js` `415.16 kB` / `135.22 kB` gzip; CSS `41.34 kB` / `8.95 kB` gzip).
- `npm run lint`: **PASS**.
- `npm test`: **PASS** (`18/18`, `2764.16 ms`).
- **Not run in this pass:** `npm run test:integration`, `npm run test:browser:*`, `npm run verify:local` (note: check mobile bottom-tab wrapping on `admin`'s 6 tabs at 375px during browser verification!).

## 28 Dec 2026 — Split Sign-In redesign (`ui-redesign`)

- `npm run build`: **PASS** (`dist/web/assets/index-BXBGPhxp.js` `417.61 kB` / `135.80 kB` gzip; CSS `43.58 kB` / `9.33 kB` gzip).
- `npm run lint`: **PASS**.
- `npm test`: **PASS** (`18/18`, `810.66 ms`).
- **Not run in this pass:** `npm run test:integration`, `npm run test:browser:*`, `npm run verify:local`. Note: `scripts/check-bookings.cjs` / `check-screens.cjs` previously opened `<details><summary>Demo account credentials</summary>`; update selectors if those tests click the old accordion.

## 28 Dec 2026 — Student/Outsider roles, Events & Proshow/Comedy checkers (`ui-redesign`)

- `npm run build`: **PASS** (`dist/web/assets/index-BvZ_r3wD.js` `427.57 kB` / `138.02 kB` gzip; CSS `45.20 kB` / `9.57 kB` gzip).
- `npm run lint`: **PASS**.
- `npm test`: **PASS** (`18/18`, `1080.43 ms`).
- `npm run db:migrate`: **PASS** (`Migrations complete` on local PostgreSQL).
- **Not run in this pass:** `npm run test:integration`, `npm run test:browser:*`, `npm run verify:local` (also add dedicated concurrent seat-cap & cross-category `show-verify` integration tests before merging into `main`).

## 28 Dec 2026 — Pre-sign-in Landing page & coupon styles (`ui-redesign`)

- `npm run build`: **PASS** (`dist/web/assets/index-B-Zjl8_P.js` `435.72 kB` / `140.04 kB` gzip; CSS `49.27 kB` / `10.19 kB` gzip).
- `npm run lint`: **PASS**.
- `npm test`: **PASS** (`18/18`, `2589.57 ms`).
- **Not run in this pass:** `npm run test:integration`, `npm run test:browser:*`, `npm run verify:local` (note: browser scripts expect Sign-In directly at `/` unless updated to click `Sign in` on the new Landing page first).


## Account Settings, Strong Password Policy, Active Sessions & History (28 Dec 2026)

- Added migration [010_account_settings_and_sessions.sql](db/migrations/010_account_settings_and_sessions.sql) (`users.bio`, `users.avatar_data_url`, `users.updated_at`, `sessions.id`, `sessions.device_label`, `sessions.last_seen_at`, indexes for active sessions and per-user audit history).
- Verified commands in agent terminal:
  - `npm run build` (`typecheck` server + client, Vite production build `dist/web/assets/index-BEdWzvmt.js`, server `tsc`): **PASS** (exit 0)
  - `npm run lint` (ESLint across `server`, `client`, `tests`, vite configs): **PASS** (exit 0)
  - `npm test` (`tests/unit/*.test.ts`): **PASS — 21/21** (includes new `tests/unit/settings.test.ts` covering strong password policy, User-Agent device summarization, and PNG/JPEG/WebP magic-byte avatar validation + SVG/spoofing/oversize rejection)
- Not yet executed in agent sandbox:
  - PostgreSQL connectivity check to `127.0.0.1:5432` returned `ETIMEDOUT`. Therefore `npm run db:migrate`, `npm run test:integration` (including new `tests/integration/settings.test.ts`), and browser checks against live PostgreSQL must be run in the candidate's terminal outside the sandbox.

- Follow-up UI & unified history refinement (28 Dec 2026): Enlarged Settings typography, aligned `Bio / note (0/160)` label row, balanced 2-column profile facts grid, added quick-jump section bar, and expanded `GET /api/settings/history` to combine all user `audit_events`, `wallet_entries`, `coupon_redemptions`, and `event_passes` with category filter chips. `npm run build`, `npm run lint`, and `npm test` (21/21) all passed (exit 0).

## 28 Dec 2026 — Full audit & `verify:local` regression pass

- **Evidence log:** `local-verification-2026-12-28T14-20-26-336Z.log` — **all 11 commands exited `0`**:
  - `npm run build`: **PASS** (`dist/web/assets/index-BcGu4g0s.js` `488.73 kB` / `152.51 kB` gzip; CSS `73.94 kB` / `13.71 kB` gzip)
  - `npm run lint`: **PASS**
  - `npm test`: **PASS** (`21/21` unit tests)
  - `npm run db:migrate`, `db:reset`, `db:seed`: **PASS** (migrations `001`–`010` on disposable `pearlops_test`)
  - `npm run test:integration`: **PASS** (`7/7` real PostgreSQL suites: `attendance`, `auth`, `bookings`, `hardening`, `new-flows`, `settings`, `wallet`)
  - `npm run test:browser:bookings`: **PASS**
  - `npm run test:browser:wallet`: **PASS**
  - `npm run test:browser:attendance`: **PASS**
  - `npm run test:browser:screens`: **PASS** (`46` role-screen/theme checks, `250` layout checks across `320/390/768/1024/1440px`, notifications, registration, role nav, session/theme persistence, guest invitation; zero 5xx / page errors)
- **Prior failures retained for provenance:**
  - `seed.ts` FK `0A000` on `TRUNCATE` before adding `event_slots, event_passes, fest_events`.
  - `notifications.ts` `booking_requests.title`, `coupon_redemptions.id`, missing `status = 'published'` filter.
  - `settings.ts` `event_passes.checked_in_at` (`503 UNAVAILABLE`), fixed to `p.checked_at`.
  - `settings.test.ts` missing re-login after `revoke-all`.
  - Concurrent `pearlops_test` resets caused transient `401` / `23505` failures during overlapping runs; isolated clean run passed `11/11`.

### 2026-12-28 — QR Inter-Wallet Transfers verification
- `npm run db:migrate`: **PASS** (applied `008_wallet_transfers.sql` cleanly).
- `npm run build`: **PASS** (`dist/web/assets/index-ixlocxxt.js` `496.24 kB` / `154.24 kB` gzip; CSS `74.51 kB` / `13.84 kB` gzip).
- `npm run lint`: **PASS**.
- `npm test`: **PASS** (`22/22` unit tests, including new `tests/unit/transfer.test.ts`).
- `node --env-file=.env --test --test-concurrency=1 tests/integration/transfers.test.ts`: **PASS** (real PostgreSQL: step-up password denial without QR consumption, simultaneous deadlock-free `A <-> B` transfers, balance conservation, `requestId` idempotency replay, reused & expired QR rejection, self-transfer rejection, safe admin reversal, double-reversal denial, recipient-spent `409` reversal guard, and `audit_events` trail).
- **Retained failure history during run:**
  1. First integration attempt failed in `server/seed.ts` (`0A000`: `Table "wallet_transfer_tokens" references "users"` on `TRUNCATE`); fixed by adding `wallet_transfers, wallet_transfer_tokens` to the explicit reset `TRUNCATE` list.
  2. Second integration attempt failed in the test's expiry backdate SQL (`wallet_transfer_tokens_check`: `expires_at > created_at`); fixed the test to backdate both `created_at` and `expires_at`.


## Multi-Club BITS Hyderabad Workspaces, Funds/Bills & Timetable (28 Dec 2026)

- Added migration [011_clubs_funds_reimbursements.sql](db/migrations/011_clubs_funds_reimbursements.sql) (`clubs.slug`, `clubs.description`, `'cancelled'` booking status + 48h cancellation columns, `fund_requests`, `reimbursement_bills` with mandatory `fund_request_id` and PNG/JPEG/WebP/PDF data URL check).
- Verified commands in agent terminal:
  - `npm run build` (server + client `tsc`, Vite build `dist/web/assets/index-CoL5B1mK.js`): **PASS** (exit 0; Vite chunk > 500 kB advisory warning)
  - `npm run lint`: **PASS** (exit 0)
  - `npm test`: **PASS — 24/24** (includes new `tests/unit/funds.test.ts` testing 10% safe margin math & PNG/PDF/SVG/spoofed/oversized receipt validation)
- Not run in agent sandbox: PostgreSQL at `127.0.0.1:5432` unreachable (`ETIMEDOUT`). Run `npm run db:migrate`, `npm run db:seed:clubs`, and `npm run test:integration` locally.

## 29 Dec 2026 — Announcements feature verification

- **PASS**: `npm test` — 29/29 unit tests passed (including 4 new tests in `tests/unit/announcements.test.ts`).
- **PASS**: `npm run lint` — exit `0`.
- **PASS**: `npm run build` (`typecheck` + Vite + server `tsc`) — exit `0` (`dist/web/assets/index-DLOl1kRm.js` 552.80 kB / 167.92 kB gzip; `index-CfhxboHZ.css` 92.85 kB / 16.56 kB gzip; Vite >500 kB chunk warning present).
- **BLOCKED (sandbox DB unreachable)**: `npm run db:migrate` failed with `ETIMEDOUT 127.0.0.1:5432` before executing SQL. `tests/integration/announcements.test.ts` was updated to require `TEST_DATABASE_URL` pointing to `/pearlops_test` with guarded `ALLOW_DEMO_RESET=1` (matching `settings.test.ts`). Live DB migration, seed, integration, and Chrome screen audit remain to be run from local PowerShell.

## 29 Dec 2026 — Comprehensive `verify:local` pass (all new modules)

- **Evidence log:** `local-verification-2026-12-29T14-52-53-679Z.log` — **all 11 commands exited `0`**:
  - `npm run build`: **PASS** (`dist/web/assets/index-DLOl1kRm.js` `552.80 kB` / `167.92 kB` gzip; CSS `92.85 kB` / `16.56 kB` gzip; non-blocking >500 kB chunk warning)
  - `npm run lint`: **PASS**
  - `npm test`: **PASS** (`29/29` unit tests, incl. announcements, funds, settings, transfer, vendor-pay)
  - `npm run db:migrate`, `db:reset`, `db:seed`: **PASS** (all migrations on disposable `pearlops_test`)
  - `npm run test:integration`: **PASS** (`11/11` real PostgreSQL suites: `announcements`, `attendance`, `auth`, `bookings`, `funds`, `hardening`, `new-flows`, `settings`, `transfers`, `vendor-qr-pay`, `wallet`)
  - `npm run test:browser:bookings`: **PASS**
  - `npm run test:browser:wallet`: **PASS** (vendor static & order QR, Soundbox overlay, student scan & pay, history, lost-response recovery, mobile widths)
  - `npm run test:browser:attendance`: **PASS**
  - `npm run test:browser:screens`: **PASS** (`64` role-screen/theme checks, `340` layout checks across `320/390/768/1024/1440px`, notifications, registration, role nav, session/theme persistence, guest invitation; zero 5xx / page errors)
- **Prior failure fixed:** `server/app.ts` rejected body-less `DELETE` requests with `415 JSON_REQUIRED` (caught by `tests/integration/announcements.test.ts:182`).


## 31 Dec 2026 — Admin Home command center verification

- `npm run build && npm run lint && npm test` — PASS (29/29 unit tests; Vite chunk warning `560.98 kB` / `169.58 kB` gzip).
- `DATABASE_TLS=disable node --env-file=.env --test tests/integration/attendance.test.ts` — PASS (`1/1`, 3907.2 ms; verified `venuesCount`, `showCheckins`, `queues`, `queuePreviews` alongside dual pass lock waiters and live totals).
- `DATABASE_TLS=disable node --env-file=.env scripts/check-attendance.cjs` — PASS (real PostgreSQL + Chrome; admin clicked `Home`, verified `Main gate check-ins` polled `0` → `2` with `1 attendees · 1 guests`).
- Targeted Chrome smoke test for `AdminHome` (mocked `/admin/dashboard` with populated queues) — PASS (`320`, `390`, `768`, `1024`, `1440` px; 0 overflow, 0 page errors).
- Failed runs retained:
  - `npm run test:integration` (default `.env` TLS) — FAIL (`0/11`, `The server does not support SSL connections` against local non-SSL PostgreSQL).
  - `npm run test:browser:ui-only` — FAIL at `organiser / See what's free / Festival` (`Unexpected error alert`, pre-existing/unrelated to AdminHome; `attendee` screens passed 10/10).


## 31 Dec 2026 — Vendor workspace menu & outlet profile

- `npm run build && npm run lint && npm test` — PASS (32/32 unit tests, including 3 new `tests/unit/vendor-workspace.test.ts` checks; Vite client build `573.45 kB` minified / `173.22 kB` gzip with existing >500 kB chunk warning).
- `npm run db:migrate`, `npm run db:seed`, and `node --env-file=.env --test tests/integration/vendor-workspace.test.ts` — BLOCKED in sandbox (`ENOTFOUND ep-odd-frog-bs45gqhy-pooler.c-7.ap-southeast-1.aws.neon.tech`). Pending verification in user terminal against Neon / disposable `pearlops_test`.


## 31 Dec 2026 — Student itemized selection, notes & vendor verification

- `npm run build && npm run lint && npm test` — PASS (33/33 unit tests, including `vendor payment itemized confirm input and verification code formatting`; Vite client build `577.98 kB` minified / `174.59 kB` gzip).
- `npm run db:migrate` — PASS on Neon PostgreSQL (`015_vendor_payment_items.sql` applied cleanly).

## 31 Dec 2026 — Final comprehensive `verify:local` & Neon DB audit

- **Evidence log:** `local-verification-2026-12-30T19-38-50-206Z.log` — **all 11 commands exited `0`**:
  - `npm run build`: **PASS** (`dist/web/assets/index-B2Ckntdq.js` `577.98 kB` / `174.59 kB` gzip; CSS `106.22 kB` / `18.50 kB` gzip; non-blocking >500 kB chunk warning)
  - `npm run lint`: **PASS**
  - `npm test`: **PASS** (`33/33` unit tests across 11 files)
  - `npm run db:migrate`, `db:reset`, `db:seed`: **PASS** (15 migrations `001`–`014` on disposable `pearlops_test`, loopback `DATABASE_TLS=0`)
  - `npm run test:integration`: **PASS** (`13/13` tests across 12 real PostgreSQL suites)
  - `npm run test:browser:bookings`: **PASS** (incl. mobile `More` → `Settings` sheet)
  - `npm run test:browser:wallet`: **PASS** (vendor static/order QR, Soundbox, `Custom amount` tab, exact `Pay ₹XX.XX` buttons, lost-response recovery)
  - `npm run test:browser:attendance`: **PASS** (guest invite/QR, gate review/confirm, withheld-response retry, dashboard polling)
  - `npm run test:browser:screens`: **PASS** (`68` role-screen/theme checks, `360` responsive layout checks across `320/390/768/1024/1440px`, notifications, registration, role nav, session/theme persistence, guest invitation; zero 5xx / page errors)
- **Read-only Neon `neondb` integrity audit:** 30 tables, 15 migrations (`001`–`014`), `0` negative wallet balances, `0` overlapping approved bookings, `0` duplicate check-ins, `0` duplicate redemptions, `0` invalid event statuses.

## 31 Dec 2026 — Vendor Soundbox audio scoping & voice upgrade

- `npm test`: **PASS** (`36/36` unit tests across 12 files, including 3 new tests in `tests/unit/soundbox-audio.test.ts` covering announcement phrasing/paise, voice ranking, and non-browser safety).
- `npm run typecheck`: **PASS** (exit `0`).
- `npm run lint`: **PASS** (exit `0`).
- `npm run build`: **PASS** (exit `0`; `dist/web/assets/index-Bg39A26F.js` `580.13 kB` / `175.50 kB` gzip; CSS `106.22 kB` / `18.50 kB` gzip; non-blocking >500 kB chunk warning).
- **Manual browser audio verification pending:** verify in Chrome/Edge that audio stops immediately when leaving Vendor **Collect & Soundbox**, switching roles, muting, or hiding the tab, and listen to the upgraded 3-note chime + Natural/Google `en-IN` voice.

## 31 Dec 2026 — Hybrid event seat counting (decrement on gate check-in)

- `npm run build`: **PASS** (exit `0`; `dist/web/assets/index-BE16elDf.js` `586.37 kB` / `176.81 kB` gzip; CSS `109.57 kB` / `18.98 kB` gzip; non-blocking >500 kB chunk warning).
- `npm run lint`: **PASS** (exit `0`).
- `npm test`: **PASS** (`36/36` unit tests).
- Real PostgreSQL `tests/integration/new-flows.test.ts` (`DATABASE_TLS=disable`, disposable `pearlops_test`): **PASS** (`1/1`, `4853.2153 ms`). Verified:
  - Free student QRs (`capacity = 1`, 2 students) do **not** reduce `remainingSeats` (`remainingSeats === 1`, `confirmedCount === 2`, `checkedInCount === 0` across `/events` and `/public/events`).
  - Read-only `/gate/show-verify` does **not** reduce `remainingSeats`.
  - Concurrent `/gate/show-checkin` race admits exactly **1** (`201`) and rejects **1** (`409 EVENT_FULL`); `remainingSeats` becomes `0` and `checkedInCount === 1`.
  - Idempotent retry of winning check-in returns `200 replayed: true` even when full; `/gate/show-verify` on the losing free pass returns `409 EVENT_FULL`.
  - Paid outsider reservation on a separate `capacity = 1` event immediately reserves the seat (`remainingSeats === 0`), waitlists the second outsider, and gate check-in succeeds (`201`) without double-counting (`remainingSeats === 0`, `checkedInCount === 1`, admin `showCheckins === 2`).
- Note: initial sandbox run without `DATABASE_TLS=disable` failed with `Error: The server does not support SSL connections`; rerunning with `DATABASE_TLS=disable` passed.


## 31 Dec 2026 — Role-gated Google sign-in & PostgreSQL allowlist

- `npm test`: **PASS** (`37/37` unit tests, including new Google config, domain/`hd`, hash, mask, display name, and synthetic alias tests in `tests/unit/security.test.ts`).
- `npm run lint`: **PASS** (exit `0`).
- `npm run build`: **PASS** (exit `0`; `dist/web/assets/index-DsjwxaRR.js` `593.88 kB` / `178.59 kB` gzip; CSS `109.57 kB` / `18.98 kB` gzip; non-blocking >500 kB chunk warning).
- `npm run db:migrate` (Neon dev DB): **PASS** (`016_google_allowlist.sql` applied cleanly).
- Real PostgreSQL `tests/integration/auth.test.ts` (`DATABASE_TLS=0`, disposable `127.0.0.1:5432/pearlops_test`): **PASS** (`1/1`, `3356.3817 ms`). Verified:
  - Admin RBAC on `/api/admin/google-allowlist` (non-admin `403`, missing `clubId`/`vendorId` `400`, privileged `admin` role `400`).
  - Direct BITS Hyderabad login (`hd` verified) creates isolated Student accounts and restores the exact same `user_id` on repeat login.
  - Concurrent first-time logins for the same `sub` create exactly one user row.
  - Unlisted external Gmail and spoofed missing-`hd` BITS email are denied.
  - Allowlisted `outsider`, `organiser` (scoped to `CLUB`), and `vendor` (scoped to `VENDOR`) receive exact roles and org scopes.
  - Blocking a BITS account denies sign-in even with a valid `hd` claim; `emailHint` is masked and zero raw `@gmail.com` / `@hyderabad.bits-pilani.ac.in` addresses are stored in `users`.
  - `DELETE /api/admin/google-allowlist/:id` removes the block and restores access to the original `user_id`.
- **Live Google OAuth browser test pending:** requires `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` configured in `.env`.


## 31 Dec 2026 — Workspace & shared directory reorganization

- `npm run build` (`typecheck` + Vite production build + server `tsc`): **PASS** (exit `0`; `dist/web/assets/index-DsjwxaRR.js` `593.88 kB` / `178.59 kB` gzip; CSS `109.57 kB` / `18.98 kB` gzip — identical bundle output to pre-move).
- `npm run lint`: **PASS** (exit `0`).
- `npm test`: **PASS** (`37/37` unit tests, `1682.49 ms`).
- `npm run design:build`: **PASS** (exit `0`; `dist/design/preview-offline.html` generated).
- Fixed `server/db/migrate.ts` migrations URL from `../db/migrations/` to `../../db/migrations/` after moving into `server/db/`.
- Updated `api/index.js` imports (`../dist/server/shared/config.js`, `../dist/server/shared/db.js`), `package.json` `db:*` scripts, and `scripts/check-*.cjs` dynamic imports.
- **Not re-run in this pass:** `npm run test:integration` and Chrome browser E2E (`npm run test:browser:*`) — recommended after pulling if a local PostgreSQL DB is running.
