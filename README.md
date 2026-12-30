# ATLAS

**Access, Transactions, Logistics, Administration & Scheduling.**

An original campus-fest operations prototype for the DADU induction, not an official BITS system. PERN, TypeScript, synthetic data, ₹0 budget.

## Live Deployment

- **Production (`main`):** [https://atlas-fms-alpha.vercel.app](https://atlas-fms-alpha.vercel.app) *(Vercel deployment `READY`, commit `97bdee8`)*
- **Preview (`ui-redesign`):** [https://atlas-fms-git-ui-redesign-sanay2.vercel.app](https://atlas-fms-git-ui-redesign-sanay2.vercel.app) *(Vercel deployment `READY`, commit `14c1ce7` — includes workspace reorganization and pending Google allowlist)*

Demo accounts (all fictional, shared password `PearlDemo!2026` — synthetic demo environment only, no real money or personal data):

| Role | Email |
|---|---|
| Attendee | `attendee@example.test` |
| Organiser | `organiser@example.test` |
| Vendor | `vendor@example.test` |
| Gate staff | `gate@example.test` |
| Admin | `admin@example.test` |

*(You can also register a new Student or Outsider account directly from the sign-in screen.)*

**Current checkpoint (31 Dec 2026):** Full PERN application covering **6 roles** (`attendee`, `outsider`, `organiser`, `vendor`, `gate`, `admin`), **17 SQL migration files** (`001`–`016`, incl. both `008_*`, 31 tables), modular `server/modules/` + `client/workspaces/` layout, venue timetable/booking & 48h cancellation, club funds & reimbursement bills (10% safe margin + receipt upload), mock wallet with static/dynamic vendor QR (`VND1:`) + Soundbox polling & audio alerts + itemized orders, peer `TRF1:` QR transfers, event proposals & hybrid seat-count proshow/comedy checkers, guest passes & gate check-in, unified `AdminHome` command center, targeted announcements, vendor menu & stall profile management, account settings & session management, role-gated Google allowlist (migration `016`, live OAuth browser test pending credentials), and Vercel serverless entry (`api/index.js`, `vercel.json`). See [ARCHITECTURE.md](ARCHITECTURE.md), [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md), and [TESTING.md](TESTING.md).

Repository: [sanay7-devv/AtlasFMS](https://github.com/sanay7-devv/AtlasFMS) (private; same repository ID verified after candidate rename on 27 Dec 2026, default branch main). V1 source snapshot is prepared for the stable main branch; the initial ignore-only commit was verified under the candidate account. Working directory: DADU Inductions.

## ATLAS rebrand (27 Dec 2026)

The application, npm package, design preview, and current project documents now use ATLAS. For an existing local synthetic database, run `npm run db:migrate` before restarting the app: migration `005_atlas_brand.sql` changes only the original demo fest name when it matches the legacy default. No reset is needed. The existing database/volume names, demo sign-in password, session cookie names, browser preference/pending-operation keys and coupon/pass encryption domains intentionally retain their legacy values for compatibility. Never rename them by global search-and-replace. Historical review prompts/logs are also retained verbatim.

## Version 1 snapshot and development workflow

V1 captures the verified mandatory PERN workflows and the current partial Festival UI migration (tokens, shared status controls, sign-in/shell and responsive navigation). It does not claim the entire redesign or the exact reference fonts are finished. See [AI_LOG.md](AI_LOG.md), [TESTING.md](TESTING.md) and [BRANCHING.md](BRANCHING.md).

The stable V1 baseline belongs on `main`; all remaining UI work belongs on `ui-redesign`. The original design-reference folder, archive, local pitch draft, raw review attachment, local environment, logs, builds and dependencies stay outside Git. Required AI disclosure, source attribution, security notes and verified/failed test evidence remain in the repository. Candidate should provide organiser-approved actual conversation links before final submission; never manufacture them.

## Local setup (optional / reproducible fallback)

Requirements: Node 22.18+ or 24 LTS, npm, PostgreSQL 16 (Docker Desktop with Compose or an existing local instance). The package manifest pins direct versions; `package-lock.json` is present.

```powershell
npm ci
Copy-Item .env.example .env
docker compose up -d db
docker compose ps
npm run setup:coupon-key
npm run db:migrate
npm run db:seed
npm test
npm run typecheck
npm run lint
npm run build
npm run test:integration
```

If PostgreSQL is already installed locally, create dedicated `pearlops_dev` and disposable `pearlops_test` databases and update local .env. Never point the integration tests at valuable data. The test suite verifies the actual target DB is pearlops_test and resets its synthetic test tables.

If the agent's restricted terminal cannot access your local database, run the current phase gate in your normal PowerShell after Compose is healthy: `npm run verify:phase6-db`. It saves actual output to ignored `phase6-db-verification.log` and stops at first failure.

Run in separate terminals:

```powershell
npm run dev:api
npm run dev:web
```

Open http://localhost:5173 (not 127.0.0.1, which differs from APP_ORIGIN). In .env, APP_ORIGIN must contain exactly one URL (no comma-separated origins or trailing slash). The disposable Phase 6 verifier independently sets a known local origin for migration/seed/reset commands. Frontend proxies /api to port 3001. Start API after migration and seed.

Local demo identities (all fictional, same password `PearlDemo!2026`):

| Role | Email |
|---|---|
| Attendee | attendee@example.test |
| Organiser | organiser@example.test |
| Vendor | vendor@example.test |
| Gate staff | gate@example.test |
| Admin | admin@example.test |

Do not enter real names, email addresses or money. Known demo credentials are **for an isolated local/demo environment only**; review public-demo credential policy before any deployment. No public deployment has been authorized.

Seed is idempotent and does not overwrite existing users or fest dates. Set DEMO_FEST_DAYS=7 (3–30 whole days, default 3 if absent) before first seed or an explicitly approved reset. An expired fest produces an actionable error instead of silently changing history. Phase 6 verification runs migration, guarded reset and seed exclusively in pearlops_test; it does not reset the normal demo database. To intentionally reset a disposable local DB only, set ALLOW_DEMO_RESET=1 in the ignored .env, then run `npm run db:reset`. It verifies DB name and refuses production; it does not cascade. Reset after later migrations must be explicitly reviewed.

### Google (not yet verified)

Password login does not require Google. For approved isolated Google test access, create/configure an OAuth web client under an approved account, with exact redirect URI `http://localhost:5173/api/auth/google/callback`. Securely set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_TEST_SUBJECT (the approved OIDC subject identifier), and GOOGLE_REDIRECT_URI in local .env; never paste secrets into chat or commit them. Rerun seed to explicitly provision the Google identity for the synthetic attendee account. Do not infer or link via email. An approved subject must be obtained through an authorized test setup. Callback uses state, PKCE, nonce, and Google ID-token verification; live Google test remains blocked until credentials and permission exist.

## Phase 2 design review

Open the generated `dist/design/preview-offline.html` locally in your browser (no server required), or regenerate it with:

```powershell
npm run design:build
```

For interactive source development, `npm run design:dev` serves http://127.0.0.1:5174/design-preview.html. Use Screen to choose one of ten role views and State to simulate loading, empty, offline, denied or error conditions. In Settings, switch between Festival (default) and Professional. Try Review on both pending requests to compare a conflict with an available slot. Every review interaction and amount is fictional; no QR token, mutation or live endpoint is used. The ordinary live frontend remains separate in dist/web. See DESIGN.md and TESTING.md.

## Engineering documentation

- [Approved engineering plan](DADU_ATLAS_Prompt_Pack.md), [requirements](REQUIREMENTS.md), [architecture](ARCHITECTURE.md)
- [Design](DESIGN.md), [design exploration and selection](DESIGN_EXPLORATION.md), [security and failure note](SECURITY.md), [decisions](DECISIONS.md)
- [Test evidence](TESTING.md), [status](IMPLEMENTATION_STATUS.md), [demo](DEMO.md)
- [AI contributions](AI_USAGE.md), [actual prompt log](PROMPT_LOG.md), [public/synthetic data](data/SOURCES.md)

## AI disclosure & conversation links

AI tools were used throughout planning, architecture, UI/UX exploration, implementation, testing, and code review. Full prompt history, workflow notes, and limitations are recorded in [AI_USAGE.md](AI_USAGE.md) and [PROMPT_LOG.md](PROMPT_LOG.md).

**Disclosed AI chat links:**

- ChatGPT (candidate-provided session): https://chatgpt.com/share/6b3568e4-9268-83ec-8411-a289c4489b68?no_universal_links=1
- ChatGPT (candidate-provided session): https://chatgpt.com/share/6b35690f-0598-83ee-9811-199fdd5bf564?no_universal_links=1
- ChatGPT (candidate-provided session): https://chatgpt.com/share/6b356951-557c-83e8-a569-3d84cbeb3b0b?no_universal_links=1
- ChatGPT (candidate-provided session): https://chatgpt.com/share/6b35696f-b740-83ee-9723-a0e513a2710d?no_universal_links=1
- Claude Sonnet 5.6 Medium Free — Phase 6 independent source-only review: https://claude.ai/chat/217c35de-ec93-3a65-9da2-8cc49201b74e (findings archived in [review/phase6-review-findings.md](review/phase6-review-findings.md))

> Note on unverified/external items: live Google OAuth browser testing requires isolated OAuth credentials (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`), physical-phone camera scanning over HTTPS has not been tested, and production load capacity is not claimed.

### Phase 3 verification
After Docker Desktop and the existing Compose db service are running, execute:
    npm run verify:phase3-db
The script performs build, lint, unit checks, migrations and seed, then sequential real PostgreSQL suites and a Chrome browser workflow using the named disposable pearlops_test database. It writes phase3-db-verification.log. Chrome and Playwright (local npm or installed Codex runtime) are required for the browser test. Never point TEST_DATABASE_URL at personal or production data.



### Phase 4 verification (passed 26 Dec 2026)

With local Docker PostgreSQL running, ensure the persistent local coupon key exists:
    npm run setup:coupon-key
    npm run verify:phase4-db

The verification includes previous phases, real wallet/coupon concurrency (disposable pearlops_test), and a Chrome wallet flow with QR image, manual entry and simulated local camera. See phase4-db-verification.log and TESTING.md. The key is generated in ignored .env and not printed. Keep it persistent to redisplay previously issued coupons. Normal seed preserves the existing synthetic fest dates, so an older demo fest can be closed. Only refresh dates using a deliberately reviewed disposable demo reset (never production or personal data). The UI uses mock funds and no refunds; physical mobile camera/HTTPS has not been tested. Do not deploy until authorized and all gates pass.


### Phase 5 verification (passed 26 Dec 2026)

    npm run verify:phase5-db

Uses the named disposable test DB, reruns build/lint/unit/migrate/seed, all PostgreSQL integration suites and three real Chrome flows. Phase 5 includes bearer invitation links, QR guest and attendee passes, gate confirm with duplicate protection, and SQL-based dashboard. Invitation link and pass are private bearer codes; do not log or share except within fictional demo. No real messages or money. The Phase 5 real verification must pass before review and release work.

## Built local rehearsal (Phase 6)

Stop the development API first if using port 3001. From the project directory, with PostgreSQL running and seeded, in a normal PowerShell:

```powershell
npm run build
$env:APP_ORIGIN = 'http://127.0.0.1:3001'
npm start
```

Open http://127.0.0.1:3001 (match the URL exactly). Express serves the built frontend and API on one loopback origin; no public/LAN hosting. Google may be disabled for this rehearsal; if configured, the redirect must match the origin. Stop with Ctrl+C, then remove the temporary override with `Remove-Item Env:APP_ORIGIN` (or close that PowerShell). The development Vite commands still use http://localhost:5173.

Phase 6 gate: `npm run verify:phase6-db` from normal PowerShell with Docker DB running. This resets only the explicitly named synthetic pearlops_test, not pearlops_dev; it includes every previous real regression, new built entry-point/seed tests and lost-response browser scenarios. If normal demo data was seeded more than three days ago, choose a duration and explicitly reset ONLY if its synthetic rows may be erased; close old demo tabs first. Do not reset valuable data. Use separate Chrome profiles or incognito contexts for different roles, and open guest invitations in a fresh tab. No physical-device or public hosting claim.

## Comprehensive local test (26 Dec 2026)

After Docker Desktop is running, from this project in normal PowerShell:

```powershell
docker compose up -d --wait db
npm run verify:local
```

The new verifier performs build, lint, unit tests, migration, guarded reset/seed **only** of `pearlops_test`, real integration and all four Chrome suites (booking, wallet, attendance, every role screen). It writes a new timestamped `local-verification-*.log`, preserving previous evidence. It stops on the first nonzero result. Chrome and Playwright are required. The browser scripts use an installed project copy of Playwright or the Codex runtime fallback; on a clean evaluator machine, install it locally with `npm install --no-save --package-lock=false playwright` if needed before the browser gates. `npm run test:browser:startup` checks actual loopback server startup/auth screens; `npm run test:browser:ui-only` intentionally simulates API data for isolated UI inspection and is never a real database pass. The full local audit is blocked in the restricted agent terminal because PostgreSQL times out; see TESTING.md. For normal interactive demo use the built local rehearsal instructions above, with an active seed, persistent token key and exact matching APP_ORIGIN. Never reset live or valuable data.

Candidate-terminal `npm run verify:local` successfully completed on 26 Dec 2026; matching log inspected, all 11 commands passed including four real Chrome suites and five actual PostgreSQL integration suites. The previous agent-terminal timeout is an environment limitation, not a current local test failure. See TESTING.md for evidence and outstanding physical-device/host/load checks.
