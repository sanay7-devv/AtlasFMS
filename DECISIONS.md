# ATLAS - Engineering decisions

23 Dec 2026 — Phase 0/1:
- Approved pack is source of truth; original DADU brief independently read. Keep private repository, no deployment without approval. User explicitly requested sequential test gates.
- Single root package with server/client split, Vite proxy, PostgreSQL migrations. Direct dependencies pinned provisionally; registry resolution and lockfile pending.
- One membership per user/fest in prototype, with composite scope FKs. Public registration accepts fictional example.test emails and forces attendee. Five seeded demo identities.
- Built-in asynchronous scrypt chosen instead of native addon build complexity. Opaque DB-backed sessions and exact Origin JSON mutation enforcement. Google uses pre-provisioned subject, state, PKCE and nonce rather than unsafe automatic email linking.
- Phase 1 shell follows approved neutral/teal brief; no Stitch export asserted.
- Local Git HTTPS and npm registry DNS fail. Docker CLI installed but engine inaccessible. No remote writes or deployment performed. Do not advance phase gate until full seeded PostgreSQL auth/build evidence exists.
- User's earlier preference requires commits authored solely by their account. Git configuration identifies sanay7-devv; local Git metadata/network unavailable; connector write tools do not allow specifying author. Avoid unverified author commits.

23 Dec 2026 — Phase 1 retest:
- Candidate manually installed dependencies; verify lockfile and all static checks (unit tests, lint, typecheck, build passed).
- Docker engine pipe access denied in agent terminal; PostgreSQL refused TCP connection. Ask candidate to start dedicated Compose DB from their own terminal; do not bypass access restrictions or substitute a mock DB. Phase 2 remains gated on real auth integration and browser check.

- After candidate confirmed Compose startup, agent database connection changed to ETIMEDOUT. Added a single documented candidate-terminal verification command and local ignored evidence log. This is manual candidate operation, not a workaround to agent access restrictions. Retain phase gate until verified.


23 Dec 2026 - Phase 1 gate / Phase 2:
- Candidate ran verification in ordinary terminal; matching ignored local log proves migration, seed and the real auth integration passed. This meets the seeded auth API gate. Browser sign-in smoke remains pending and live Google blocked; no false browser or OAuth success claim.
- Stitch capability unavailable; use direct React fallback specified in the approved prompt. Shared semantic CSS tokens, isolated design entry and native controls rather than an unverified generator export. The production client retains real Phase 1 authentication. Example views explicitly remain outside production bundle and cannot invoke live mutations.
- Provide offline self-contained review HTML to avoid localhost connection problems in the in-app browser. All examples synthetic, pass/coupon placeholder deliberately unscannable, admin metrics unavailable, failure states explicit. Real API integration follows domain phases.
- Desktop and narrow-width spot-check passed; defer exhaustive device and keyboard audit to domain integration and final verification. Physical-phone/camera test not done.
- No Git writes, no deployment/cost, no independent reviewer. Do not treat the design-only phase as operational features.


23 Dec 2026 — Candidate-requested design extension:
- Keep baseline React design and backend intact. Use Figma native editable exploration boards (no PearlOps published library found; local semantic colors and reusable primary action components), compare six directions across three representative screens. Stitch accessed via signed-in browser, not a programmatic Stitch tool. Independently prompted six admin concepts; no automatic import or paid upgrade.
- Recommend A as starting identity with B's queue prioritization and D's coupon-first information order subject to candidate approval, but do not use inconsistent palettes, or finalize direction based on aesthetics alone. See DESIGN_EXPLORATION.md.


- Stitch completion verified: separate six generated dashboard frames (A–F), required preview and data labels checked, fit-all canvas observed. These are distinct from 18 Figma mockups. Keep both drafts as review references; do not adopt generated code without engineer review or candidate approval.


24 Dec 2026 - Candidate requested fest-inspired default plus one user-selectable professional theme (exactly two at launch, extensible later). Agree: a single shared UI and semantic theme tokens maintain consistency, accessibility and implementation feasibility; avoid multiple duplicated UIs, copied fest graphics, and additional settings complexity. Candidate must confirm which fest edition/theme to take inspiration from and select a professional concept. Recommend local browser preference for v1 unless account-wide sync is explicitly requested.
26 Dec 2026 — Proposed design freeze / handoff:
- Pearl 2026 inspired Festival default: use candidate-imported Stitch G visual language, not its incomplete navigation, decorative density, conflicting dates or live data assumptions. Recommend prior Warm Editorial A / existing neutral-teal as Professional. Candidate sign-off pending.
- Role workflow architecture: desktop persistent sidebar, queue/detail plus calendar context for approvals, calendar-first organiser, mobile attendee bottom navigation and coupon shortcut, camera-first vendor with manual fallback and separate verify/confirm/reject, guest pass-first and gate-specific scanner. Freeze core interactions and route structure now; aesthetic refinements later with regression checks.
- Maintain one component tree and semantic theme token overrides, no duplicate app per theme or layout/permission changes by theme. Document candidate's import and actual visual review, not functional UX tests. Preserve real seeded login and transaction gates; no new code or phase advancement.

## 26 Dec 2026 · Hybrid preview before candidate approval

- Retain one React tree. Switch CSS tokens via a validated browser preference. Use the G palette with a compact queue and the A alternative with identical role controls. Local type fallbacks keep the review file usable offline. No unapproved artwork.
- Use a dialog for the active coupon because the original inline design put part of its display below the bottom bar at phone widths. Separate guest and gate screens to make the two permissions clear.
- The candidate requested the preview before deciding. Neither this implementation nor passing design checks authorizes live shell changes or Phase 3.

## 26 Dec 2026 · Phase 3 implementation

- Candidate approved the hybrid G/A design for functional work, with a later visual/layout refinement. Preserve both modes and avoid decorative filler.
- Venue, request and club references are fest-scoped in both SQL and API. Only an organiser for the assigned club may request; admin decides within the fest. Availability exposes approved intervals without the requesting club or private purpose.
- Approval uses an explicit READ COMMITTED transaction: lock the venue row, then the request row, re-evaluate half-open overlap, write terminal status and audit event in the same commit. Same decision retry returns the existing outcome, opposite decision is refused. Submission uses a client-generated UUID and compares the full request payload on retry.
- No direct modification/reschedule/cancel of approved bookings in Phase 3. An overlapping pending request may coexist; it cannot be approved after another request wins. The UI shows conflicts and denies approval when availability is stale/unavailable.
- Demo venues, capacities and equipment are synthetic. Existing fest dates are preserved by normal seed; use guarded reset only for a disposable demo refresh.
- Integration tests run sequentially because both auth and booking suites reset the named disposable test DB. The concurrency case deliberately holds the venue row until two distinct API transactions are observed waiting in pg_stat_activity, then releases the row and requires one approval and one conflict. A separate real Chrome browser test drives both authenticated roles. Test harness uses installed Playwright runtime when available, with no new app dependency.

26 Dec 2026 Phase 3 candidate verification: PostgreSQL integration and static gates passed with local logfile evidence. Chrome test failed because of an exact label matcher for the nested select. Reproduced selector behavior and corrected the two test locators to accessible combobox role/name. No production code or database changes. Separate fixture preflight passed remaining browser steps; real DB browser retry required.

Phase 3 gate accepted based on the candidate's corrected real Chrome test output and inspected real SQL integration logfile. Phase 4 starts only after those checks.

## 26 Dec 2026 - Phase 4 wallet/coupon decisions

- Mock money only, integer paise and exact decimal UI parsing. ₹1–₹10,000 per operation, ₹100,000 balance cap for demo. No real payment gateway, automatic refunds or cancellation. Coupon expiry equals configured fest end; clear warning before issue.
- Wallet mutation holds attendee/fest wallet row at READ COMMITTED, checks prior request id and identical operation payload, validates current time/merchant/balance, writes coupon/ledger/balance/audit in one transaction. Scope from authenticated principal, not client data.
- POC1-prefixed opaque 256-bit code, SHA-256 lookup, separate AES-256-GCM encrypted redisplay authenticated to coupon ID. Generate persistent local key once; never share or replace while active coupons exist. Only active own coupon can be displayed. No raw token in logs.
- Vendor verification is read-only; confirmation holds coupon row and checks scope, redemption status, expiry after wait. Unique settlement by coupon plus merchant-scoped request key. Duplicate with a different key is denied; same actor/key returns original receipt. No second debit at redemption.
- Browser-generated operation identifiers retained while the view is mounted for uncertain-response retry. Refresh related history after failures; do not authorize offline. Image and camera decode QR on device; only server decides. qrcode + jsqr chosen as pinned local open-source dependencies; actual mobile camera/HTTPS remains untested.
- Keep the same role shell and exactly two appearance modes. Functional wallet and scanner use restrained task-focused layouts; final visual/layout refinement after baseline. Real SQL/browser gate not yet passed.

26 Dec 2026: Inspected complete phase4-db-verification.log (2026-12-26T06:45:55.258Z). All eight ordered commands exit 0, 14/14 unit, 3/3 PostgreSQL suites. Real dual wallet and coupon lock waiters, exactly one debit winner and settlement, ledger/idempotency/expiry/scope; booking concurrency regression passed. Both real Chrome booking and wallet suites passed, including QR image, manual code, simulated camera, separate confirmation, replay denial, history/balance and mobile widths. Gate PASS. Physical device/HTTPS, Google and deployment remain unverified; Vite chunk warning remains. Phase 5 may begin.


## 26 Dec 2026 - Phase 5 attendance/dashboard decisions

- Synthetic alias only, event/venue/reporting/event times and fictional logistics. No email/contact information or real messaging. Guest link is a bearer invitation in URL fragment, not network URL; POST body lookup, server scope and expiry. POC1 coupon, POI1 invitation and POP1 entry pass prefixes separate; token hash lookup and authenticated encrypted redisplay using domain-derived key from existing persistent coupon key. Link intended only for assigned fictional guest.
- One pass per attendee/fest or guest/fest, valid within fest. Admin registration and attendee issuance serialize on membership row, guest request id payload equality. Gate belongs to the fest, verifies first, separate confirmation row-locks pass, rechecks validity and inserts a unique check-in plus audit atomically. Same actor/key retry returns receipt; different replay blocked. No offline acceptance. Gate history limited to that staff member; admin sees aggregate and guest status.
- Admin dashboard uses one read-only repeatable-read SQL snapshot: pending/approved/rejected current requests; redeemed sales sum (not top-ups/issued amount); unique guest/attendee check-ins (not real-time occupancy); merchant totals and recent audit without secrets. Ten-second visible polling, manual refresh; stale last successful data clearly marked.
- Guest itinerary is not a venue reservation or a public event programme. Full attendee schedule and club event editing are not claimed complete; avoid conflating a private venue booking with a published event. Final design polish deferred. Mandatory Phase 5 actual gate pending.

26 Dec 2026 Phase 5 candidate-terminal verification: inspected phase5-db-verification.log (2026-12-26T07:17:13.546Z). All nine commands exit 0; build/typecheck, lint, 16/16 unit, migration, seed, 4/4 PostgreSQL integration (19.10 s aggregate), Chrome bookings, wallet and attendance passed. Candidate pasted abridged wallet browser lines, but local log explicitly confirms QR image, manual and simulated camera verification, separate confirmation, replay, balance, history and mobile widths. Actual two pass waiters and exactly one guest check-in, attendee check-in, idempotency/expiry/type/role denial and live booking/sales/attendance totals; prior venue/wallet/coupon races passed. Guest invitation and QR without login, gate check-in/replay denial and dashboard visible polling verified in Chrome desktop/mobile. Gate PASS; physical devices/HTTPS, public attendee programme, Google, deployment and final UI still outstanding. Vite bundle warning remains 639.16 kB minified / 183.06 kB gzip. Phase 6 is next, requiring independent Claude or Gemini read-only review without cost.

26 Dec 2026 Phase 6: re-read the actual DADU Google Doc and approved prompt pack. The standalone public attendee event programme is a project preference, not a mandatory item in the brief; actual guest schedule/logistics is mandatory and passed. Created local allowlisted line-numbered review/phase6-review-input.txt with brief summary, verified Phase 5 evidence, source/SQL, selected docs/tests; excluded actual environment, DB/QR secrets, private links, and redacted synthetic demo password and non-example email fixtures. Secret pattern check passed; no reviewer submission made yet. Vercel AI Gateway text calls explicitly bill credits and are not permitted under ₹0. Found signed-in Claude desktop Free plan; asked candidate to approve use of that account before uploading source. Phase 6 awaiting confirmation; Phase 7 not started.

## 26 Dec 2026 — Phase 6 independent review and hardening
- Accept all five ranked reviewer fixes after source inspection; see review/phase6-review-findings.md. Preserve tested Express/PostgreSQL lock/interval and ledger/settlement/check-in rule paths unchanged; no new feature scope.
- Choose 3–30 days configurable at first seed or explicitly guarded synthetic reset; default 3 to preserve interval fixture tests, example 7 to cover judging. Never extend quietly, never reset normal demo DB in Phase 6 gate.
- Built entry now loopback-only and same-origin. Public hosting with known demo credentials remains prohibited pending separate release policy.
- Use a single pending wallet operation scoped per user and fest in tab-session storage (nonsecret ID, amount and merchant only). Persist before POST, fail-closed if unavailable, recover exact body even when a committed debit made balance zero; clear only matching saved operation. Preserve operation after authentication/rate/transport uncertainty. Tab closing or clearing storage is not covered; reconcile history. Separate booking/guest creation retry persistence deferred, not claimed.
- 15-second transport/body deadline; preserve same-operation gate/vendor retry; not a statement about DB cancellation or rollback. Correct UI/docs; keep two shared themes and defer major layout work.
- Require full actual PostgreSQL and browser rerun before Phase 7; no new deployment, credentials, remote visibility or paid action.

26 Dec 2026 — Phase 6 candidate verification attempt 1: actual local phase6-db-verification.log inspected and archived as phase6-db-verification-attempt1.log. Build/lint/16 unit tests passed; correct production build was 397.45 kB minified / 130.45 kB gzip with no large-chunk warning. db:migrate exited 1 before reaching PostgreSQL because APP_ORIGIN held a comma-separated list of two local origins. Remaining checks did not run. Corrected only APP_ORIGIN in local ignored .env to http://localhost:5173, matching .env.example and development docs. Updated getConfig to give explicit sanitized validation errors, added unit regression for single origins and invalid lists, and pinned the test-only migration/seed/reset environment to a known origin. Exact mutation Origin protection is unchanged; no extra origins accepted; no normal demo reset. Full real regression remains pending.

26 Dec 2026 — Phase 6 mandatory regression gate PASSED. Candidate pasted the complete successful run; inspected matching local phase6-db-verification.log timestamp 2026-12-26T15:46:56.262Z, SHA-256 6690A5910A973B99F5C32D441590A7A7B94EA71AC216F15220579F40D0A54CB1: all ten ordered commands exit 0. Build/typecheck (397.45 kB minified / 130.45 kB gzip, no chunk-size warning), lint, 17/17 unit tests, disposable DB migration/reset/seed, 5/5 real PostgreSQL integration suites (11216.5078 ms), and all three real Chrome browser suites passed. Actual lock waiters and exactly-one approval/debit/settlement/check-in, scope, expiry, idempotency, dashboard and audit regressions passed. New actual built entry point served HTML, same-origin password login passed, configurable/non-destructive seed and expiry rejection verified. Chrome tested real committed wallet response loss with reload/recovery, and withheld check-in response with bounded timeout and same-operation retry; exact ledger and check-in counts asserted. Previous attempts 1 and 2 archived unchanged. Expected unauthenticated /api/auth/me 401 during browser login is not a failure. Phase 6 complete. Independent review and source changes recorded in review/phase6-review-findings.md. Google live auth, physical-phone camera, cloud/TLS/production deployment, bounded load, final design refinement and Git/submission still outstanding. Phase 7 (optional) awaits explicit candidate scope approval; no Phase 7 implementation yet.

## Local audit decisions (26 Dec 2026)
- Enforce production React client in the ordinary npm build independently of local server .env NODE_ENV. Measured original 641.68 kB, final 397.77 kB. Preserve the server development runtime and exact-origin security.
- Keep workspace-level fetch failure distinct from page navigation/errors; provide explicit retry without requiring reload. Clear guest list refresh error only when data successfully loads. These are narrow stability fixes, not optional features or backend permission changes.
- Keep UI-only fixture audit explicitly separate from real PostgreSQL testing; never accept it as authorization, persistence or concurrency evidence. Add repeatable real Chrome screen matrix and timestamped local verifier, preserving existing historical logs and normal demo database.

26 Dec 2026 - Candidate-terminal local gate complete: accept verified matching timestamped log with all 11 commands successful as the current local regression evidence; retain earlier blocked and fixture-mode attempts for provenance. No new source or optional features; keep release-host/physical-device/load checks separate.

## 31 Dec 2026 — Hosted seeding & Pearl ’27 sample data
- Keep migrations and seeding **out of** `api/index.js` serverless cold starts to avoid races, slow starts, and unintended re-seeding.
- Fixed CLI default `DEMO_FEST_DAYS` in `server/seed.ts` from `3` to `60` (matching the function default) so freshly seeded deployments remain active across the 19–21 Feb 2027 sample schedule instead of expiring after 3 days.
- Added idempotent, non-destructive `server/seed-demo.ts` (`npm run db:seed:demo`, using `--env-file-if-exists=.env`) that runs `migrate` → `seed` → `seedClubsAndAdmins` → `seedPearl27` in dependency order.
- Note on duplicate migration prefix: both `008_pearl27_events_and_proposals.sql` and `008_wallet_transfers.sql` exist in `db/migrations/`. Left unrenamed so existing `schema_migrations` checksums/names are preserved; `migrate.ts` sorts lexicographically and runs both safely.
- Keep all 23 Pearl ’27 events flagged `is_sample = true` and visibly labelled `Sample data`; never label Pearl 2024 prize pools as 2026/2027 prizes.

## UI audit refinement decisions (26 Dec 2026)
- Use reliable offline system type instead of fetching custom fonts for a workflow-focused app. Distinguish the existing two modes with palette, weight, border and elevation, not incompatible heading families. Keep standard control sizes and readable disabled text.
- Adopt an account header containing Settings and Sign out, with role/name and current fest/section visible at every breakpoint. This intentionally differs from the audit's sidebar-footer suggestion: account controls are discoverable, and mobile tabs are reserved for workflows. Preserve role defaults and server authorization.
- Use natural panel height and deliberate grid gaps instead of filling empty-state cards with space. Align financial table columns, use even calendar slot grids, and display actual fest opening/closing times in IST without database jargon. No business rules changed.
- Strengthen the existing real and fixture screen audit with a laptop width and regression checks. Separate fixture and startup evidence from the real SQL/Chrome gate; rerun the full gate after changes. No new dependencies, extra themes, optional features or public deployment.


## 27 Dec 2026 - ATLAS rebrand
- Candidate selected ATLAS: Access, Transactions, Logistics, Administration & Scheduling. Rename the live and design-preview wordmarks, A mark, HTML titles/metadata, npm package and current documentation; update the seeded demo title with a new migration, not by editing checksummed historical migrations. Rename the approved pack to DADU_ATLAS_Prompt_Pack.md; preserve exact historical prompts and review snapshots under their original name.
- Preserve existing PostgreSQL names/volume, demo-login password, session/OIDC cookie names, browser appearance and pending-wallet namespaces, QR prefixes and encryption AAD/key-derivation domains. Rebranding these identifiers without a dedicated compatibility migration could invalidate sessions, token decryption or pending operation recovery. Keep old failed test evidence and reference design artifacts.
- Migration 005_atlas_brand.sql targets only the fixed synthetic fest ID and exact legacy default name. A custom name or a different fest is left intact. No changes to business rules, database ownership, historical migration checksums or security contracts.
- Candidate will rename the existing private repository manually to sanay7-devv/ATLAS. No new repository, remote write, public deployment or scope expansion.


**27 Dec repository follow-up:** Candidate chose AtlasFMS as the repository name; the product remains ATLAS. Verified the same private repository at https://github.com/sanay7-devv/AtlasFMS. Do not create a duplicate repo.

## 27 Dec 2026 - Toon Mela redesign decisions

Retain Vite/React and existing CSS tokens/components instead of adding Next.js, Tailwind 4 or Base UI. Styling technology does not determine visual quality; avoiding a migration reduces dependency risk and preserves tested controls. Apply source palette to Festival only; Professional remains an alternate theme. Reference mocks are shape/design inputs only. Concept-only screens in Figma do not authorize new backend scope. Self-host Baloo 2/Nunito after licensed font assets are supplied; no remote runtime font dependency. Preserve explicit server-verified decisions and separate confirmation for coupon/check-in. Figma page is source-informed native editable drafts, not an exact rendered import.

27 Dec redesign Step 2: use one shared status badge with text plus decorative symbol (no change to status semantics); reserve bold comic panels for primary content and keep forms/tables quiet. No dependency or domain logic change.

27 Dec redesign Step 3: use mobile bottom nav only for three-item Festival menus; maintain Admin six-item responsive top nav rather than cramming labels. Retain existing header account/settings actions, role state and auth. Native source-supplied decorative Patang mascot used at Festival sign-in. No new routing/dependencies.


## 27 Dec 2026 - Version 1 publication and UI branch
Candidate approved publishing the current verified snapshot to private AtlasFMS. Keep main stable as V1, create ui-redesign at identical commit, future UI work in separate branch and reviewed merge. Do not claim zero conflicts. Keep complete AI disclosure, required architecture/security/test/setup docs and review findings. Exclude local design_reference variants, archive, pitch draft, raw review attachment, env, log files, generated output/dependencies, private editor and credential files. Use existing source and lockfile; no framework, auth, backend or schema changes for publishing. Current V1 already includes UI migration steps 1-3.

## 2026-12-27 — Stage 1 design checkpoint

- Preserve the existing production ATLAS implementation while the candidate edits a separate native Figma reconstruction. Retain Toon Mela reference branding only inside the comparison design; final ATLAS branding is a separate reviewed decision.
- Use the exported source and user-supplied recording as the design evidence. Keep the two sets (full/source-based drafts and video-matched viewports) distinct; do not claim pixel-perfect parity.
- The mock QR flow immediately redeems on scan and exposes demo-only controls. The real implementation must preserve server-side verification/confirmation, scoped authorization, opaque tokens, atomic PostgreSQL operations, concurrency safeguards and auditability. Reference copy/data is not a backend contract.
- Admin/gate design and remaining states require intentional design, rather than treating the source placeholder as a finished production screen. Masked demo credentials, phone numbers and illustrative QR are deliberately nonfunctional.


## 28 Dec 2026 — Fest window duration, admin close & crowd-control entry pause

- **Non-destructive extension via migration `006_fest_controls.sql`:** Extend the default synthetic fest `ends_at` to `2027-02-28T00:00:00+05:30` instead of requiring a destructive DB reset, so existing bookings, wallets, and coupons stay intact during hackathon judging across January–February. Fresh seeds default to `60` days (allowed `3–90`).
- **Server-enforced admin controls on `fests`:** Store `closed_at` and `entry_paused_at` timestamps directly on `fests` (NULL = open, non-NULL = paused/closed), mutated only by `POST /api/admin/fest-controls` (`allow('admin')`) inside a row-locked transaction with `audit_events` rows (`fest_window_closed`, `fest_window_reopened`, `attendee_entry_paused`, `attendee_entry_resumed`).
- **Attendee crowd-control scope:** `entry_paused_at` blocks `attendee` passes on `/gate/verify` and `/gate/checkin` (`409 ENTRY_PAUSED`) while leaving scheduled `guest` passes unaffected; `closed_at` stops wallet operations, new pass/guest creation, and all gate check-ins (`409 FEST_CLOSED`). Idempotent retries of already-committed check-ins still return their original receipt before checking `entry_paused_at`.
- **Calendar UX for long fest windows:** Default `BookingCalendar` to today's IST date (when inside the fest) and switch from button pills to a `<select>` dropdown when `days.length > 7` to avoid rendering 60+ buttons.

## 28 Dec 2026 — Toon Mela live UI redesign (Phases 1–4) on `ui-redesign`

- **Branching:** Created `ui-redesign` off `feat/fest-controls-and-brand` (`4642ca3`) so all latest backend controls (`006_fest_controls.sql`) and brand updates are included with zero conflicts against `main` or `feat/fest-controls-and-brand`.
- **Architecture kept PERN-native:** Ported the Toon Mela visual system from the supplied `design_reference.zip` into the existing Vite 7 + React 19 + Express 5 + PostgreSQL SPA rather than migrating to Next.js.
- **Security & ledger invariants preserved:** No backend API, schema, auth, CSRF `Origin`, rate-limiting, atomic PostgreSQL row-lock, opaque encrypted QR token, or integer-paise logic was altered or weakened. Rejected mock-only shortcuts (`signInAs`, plaintext `TOONMELA|PAY|...` QR strings, debit-at-redemption).
- **Theme compatibility:** Preserved the two existing themes (`festival` default and `professional`) so user preferences and `appearance.test.ts` remain intact.
- **Accessible selectors preserved:** Kept all existing headings, labels, button texts, and `aria-label` contracts for compatibility with Chrome E2E suites.

## 28 Dec 2026 — Full Toon Mela palette families & Light/Dark/System mode (`ui-redesign`)

- Ported all four exact palette families from `design_reference/app/globals.css` & `lib/themes.ts` (`festival`, `fall`, `dew`, `rays`) with both **light** and **dark** token sets, plus kept `professional` (now with dark mode too) for backwards compatibility.
- Split structural styling from palette selection using `data-style="toon"` (for `festival | fall | dew | rays`) vs `data-style="minimal"` (for `professional`) so all four Toon Mela palettes share the exact comic borders, offset shadows, KiteMark, ticket stubs, and mascot styling without duplicating CSS rules.
- Added `ThemeToggleButton` (Sun/Moon quick toggle) beside `Settings` in the workspace header and guest invitation screen, plus `Light` / `Dark` / `System` mode selector and live light/dark swatches inside the `Appearance` dialog.
- Replaced hardcoded white text on accent buttons/slots/wallet card with `var(--on-accent)` so dark mode maintains readable contrast across all five palettes.
- **Candid note on full zip replication:** We have **not** added Next.js routing, mock `signInAs` shortcuts, plaintext `TOONMELA|PAY|...` QR strings, debit-at-redemption, or unapproved out-of-scope backend modules (public programme/landing, notifications, saved events, admin users/rooms/audit) because those either conflict with the PERN/security rules or sit outside the current mandatory hackathon brief.

## 28 Dec 2026 — Zip-matched AppShell, Sidebar, TopBar & BottomTabs (`ui-redesign`)

- Replicated the structural layout from `design_reference/components/shell/{app-shell,sidebar,top-bar,nav-panel,bottom-tabs}.tsx` directly inside our PERN Vite app:
  - Fixed-height sticky `240px` desktop sidebar (`Brand`, `mustard-soft` rounded Workspace role card with icon box, icon+label navigation with `3px 3px 0` active tab, bottom fest live status card).
  - Sticky `64px` TopBar displaying active section title, fest name, account pill, `ThemeToggleButton`, `Appearance`, and `Sign out` (kept single instances of `Settings` and `Sign out` to avoid Playwright strict-locator collisions).
  - Mobile bottom tab bar (`64px` + safe-area inset) with icons, short labels, and the marigold top-notch active indicator across all five roles.
  - Zero-dependency inline SVG icons in `client/icons.tsx` (₹0 budget, offline-safe, no new npm packages).
- Added `ThemeToggleButton` and `Appearance` to the `SignIn` intro header so all 5 palettes and dark mode can be previewed before signing in.

## 28 Dec 2026 — Split Sign-In card with peeking Patang & demo desks (`ui-redesign`)

- Kept the two-column partition on `SignIn`, with concise feature pills on the left (`Atomic bookings`, `Mock QR coupons`, `Live gate check-in`) and the comic `Sign in` card on the right with `PatangMascot` peeking over the top-right corner, show/hide password eye toggle, full-width primary button with arrow icon, and structured **DEMO ACCOUNTS** desk cards (`Demo only` badge).
- Kept real password auth intact: clicking a demo desk fills its synthetic `@example.test` credentials and requires pressing `Sign in` to call `/api/auth/login` (no passwordless bypass).
- Renamed the attendee demo desk label to **Student** per candidate instruction. Note on pass purchase: real payments are prohibited by the ₹0 hackathon rule, so self-service registration immediately unlocks the full attendee/student workspace (mock wallet, coupons & entry pass) without collecting money.

## 28 Dec 2026 — Separate Student vs Outsider roles, Event/Show passes & Proshow/Comedy checkers (`ui-redesign`)

- **Roles:** Kept `attendee` internally for campus **Student** (free fest events, paid proshows/comedy shows) for full backwards compatibility with existing accounts/tests, and added `'outsider'` for **Attendee (Outsider)** (pays event & show fees via mock wallet). Self-registration accepts `accountType: 'student' | 'outsider'` and never grants staff roles.
- **No `JWT_SECRET` added:** Kept PostgreSQL-backed opaque HttpOnly sessions (`pearl_session`) for immediate server-side revocation and XSS safety; Google OIDC ID tokens are verified against Google's RS256 public keys via `google-auth-library`.
- **Atomic seat & waitlist transactions (`server/events.ts`):** `POST /api/events/:id/register` locks the `fest_events` row (`FOR UPDATE`), checks fest window + idempotency `request_id` + existing pass, computes authoritative fee server-side from caller's role, debits `wallets` (`FOR UPDATE`) when fee > 0, issues AES-256-GCM encrypted opaque `POS1:` QR tokens bound to `event_passes.id` + `'show'`, or places overflow registrations into `status = 'waitlisted'` with ₹0 charge and no QR token.
- **Category-strict staff checkers:** `POST /api/gate/show-verify` and `POST /api/gate/show-checkin` enforce exact `category` match (`proshow` vs `comedy`), preventing cross-show or coupon/main-gate pass reuse.

## 28 Dec 2026 — Pre-sign-in Landing page with NextUpTicket & CouponTicket tiers (`ui-redesign`)

- Added read-only, zero-PII `GET /api/public/events` endpoint in `server/events.ts` returning only event title, category, venue, dates, capacity, remaining seats, and synthetic student/outsider fees.
- Built `client/Landing.tsx` + `client/landing.css` matching `design_reference/components/events/{next-up-ticket,coupon-ticket}.tsx` and `landing-screen.tsx`: sticky public header, hero with perforated `NextUpTicket`, 3 perforated `CouponTicket` pass cards (`Student Pass`, `Proshow Night` marked `Best value`, `Comedy Night`), and live `Events & shows` line-up table.
- Wired `Landing` ↔ `SignIn` state toggle in `client/main.tsx` with `← Home` button on the Sign-In top bar and pre-selected `Student` / `Outsider` account type hints when clicking a pass card.


## Account settings, avatar storage, strong password policy, and session management (28 Dec 2026)

- **Settings UI parity**: Replaced the compact Settings card in [client/main.tsx](client/main.tsx) with a dedicated [client/Settings.tsx](client/Settings.tsx) + [client/settings.css](client/settings.css) screen modeled on `design_reference/components/screens/settings-screen.tsx` and applied across all six workspaces (`attendee`, `outsider`, `organiser`, `vendor`, `gate`, `admin`).
- **Editable personal profile only**: Per candidate choice, users edit `displayName`, optional `bio` (max 160 chars), and `avatarDataUrl`. Club/vendor/fest names remain admin-controlled to preserve booking uniqueness and record integrity.
- **Avatar storage & hardening**: Client auto-crops and resizes uploads to 256×256 PNG/JPEG/WebP under 190 KB data URL. Server mounts a route-specific `256kb` JSON parser on `/api/settings/avatar` only (leaving global `/api` at `16kb`) and validates magic bytes server-side. SVG uploads are explicitly rejected to avoid XSS. No external object storage required (₹0 budget).
- **Password policy**: Enforces 12–128 chars with at least one uppercase letter, one lowercase letter, one number, and one special character on both `/api/settings/password` and `/api/auth/register`. Login remains lenient on character classes so existing accounts can sign in. Changing password revokes other active sessions by default (toggleable).
- **Session management without exposing hashes**: Added UUID `sessions.id` so clients can revoke specific devices via `POST /api/settings/sessions/:id/revoke` without ever returning `token_hash` or raw tokens. Only concise parsed `device_label` strings (e.g. `Chrome on Windows`) are stored rather than raw `User-Agent` headers.
- **Account/login history**: Uses existing `audit_events` scoped strictly to `actor_id` and `fest_id` for `register`, `login`, `logout`, `logout_all`, `session_revoked`, `sessions_revoked_others`, `password_changed`, `profile_updated`, `avatar_updated`, and `avatar_removed`.

- Follow-up (28 Dec 2026): Unified `GET /api/settings/history` across `audit_events`, `wallet_entries`, `coupon_redemptions`, and `event_passes` (deduplicating wallet/redemption audit entries already represented with integer-paise amounts) and added category filters (`All`, `Transactions`, `Events`, `Account & logins`, `Other activity`).

## 28 Dec 2026 — Audit & full verification pass

- Replaced hardcoded Landing pass tiers (`Day Pass`, `Two-Day Pass`, `All-Access Pass`) with live `buildAccessCards(events)` sourced from `GET /api/public/events` so every public claim matches real PostgreSQL data.
- Added additive migration `009_event_pass_checkin_idempotency.sql` (`checked_request_id` on `event_passes`) so `/gate/show-checkin` matches main-gate idempotent retry behavior.
- Enforced `clock_timestamp() >= e.ends_at` expiry on `/gate/show-verify` and `/gate/show-checkin`.
- Kept `pearlops_dev` non-destructive (migrations applied cleanly); `verify:local` resets only disposable `pearlops_test`.

## 28 Dec 2026 — QR Inter-Wallet Transfers (`TRF1:` + step-up password + safe admin reversal)

- **Scope:** Optional innovation settled via `/grill-me`: both `attendee` (student) and `outsider` can send and receive mock wallet funds freely within the same fest; self-transfers are blocked.
- **Token security:** Receiver generates a 5-minute, single-use `TRF1:` token ([server/transfer-code.ts](server/transfer-code.ts)), encrypted at rest with AES-256-GCM under distinct AAD `atlas:transfer:v1:<id>` and looked up only by SHA-256 hash. Raw tokens are never logged.
- **Step-up auth & limits:** Outgoing transfers (`POST /api/wallet/transfers/send`) require the sender's account password verified against scrypt (rate-limited at 20 per 15 min) before taking locks or consuming the QR. Limits: `₹1`–`₹1,000` (`100`–`100000` paise) per transfer, no daily cap, and `₹1,00,000` (`10000000` paise) recipient wallet ceiling.
- **Deadlock-free atomicity:** Both `send` and admin `reverse` always lock wallet rows in sorted `user_id` order (`ORDER BY user_id ASC FOR UPDATE`), enforce `requestId` idempotency, and write double-entry `wallet_entries` rows (`transfer_out`, `transfer_in`, `transfer_reversal_out`, `transfer_reversal_in`).
- **Safe admin reversal:** `POST /api/admin/transfers/:id/reverse` reverses a completed transfer at most once and fails safely with `409` if the recipient no longer has enough balance (never pushes any wallet negative) or if the sender would exceed `₹1,00,000`. All lifecycle events are recorded in `audit_events`.
- **Schema:** Added additive migration [008_wallet_transfers.sql](db/migrations/008_wallet_transfers.sql) and updated `server/seed.ts` disposable reset `TRUNCATE` list to include `wallet_transfers` and `wallet_transfer_tokens`.


## Multi-Club Workspaces, Funds/Bills, 48h Cancellation & Timetable (28 Dec 2026)

- **19 Cultural Clubs + 3 Admin logins** (`server/seed-clubs.ts`): Added all 19 BITS Hyderabad Cultural clubs (AMP, Cypher, Designers Anonymous, Journalism Club, Swaranjali, E-Sports, Fashion Club, Music Club, Movie Club, Comedy Club, Quiz Club, Hindi Tarang, Paradox, Shades, ELAS, Crimson Curtain, Gourmet, Photog, SAFL) with 1 synthetic `@example.test` login each, plus `admin-venues@example.test` and `admin-finance@example.test` sharing the single Admin workspace.
- **Funds & Reimbursements** (`server/funds.ts`): Mandatory prior `approved`/`disbursed` fund request for every bill. Uses `FOR UPDATE` row lock on `fund_requests` to enforce the **10% safe margin** atomically (flags `within_margin=true` between 100%–110%, hard-blocks above 110%). Receipts accept PNG/JPEG/WebP/PDF up to 1 MB verified by magic bytes; SVG explicitly rejected. Route-specific `2mb` JSON limit mounted only on `/api/reimbursements`.
- **Booking cancellation (48h rule)**: Clubs can cancel `pending` bookings anytime and `approved` bookings ≥48 hours prior to `starts_at` (`POST /api/bookings/:id/cancel`).
- **Club pages ported from `design_reference` (no Guests)**: Home (`ClubHome.tsx`), See what's free (`Timetable.tsx`), Request a room (`ClubRequestRoom.tsx` with live `/api/bookings/check` conflict suggestions), Bookings (with cancel control), Events (existing `EventProposals`), and Funds & bills (`ClubFunds.tsx`).
- **Admin Timetable**: Reuses the same Day/Week vertical rooms-as-columns × time-grid `Timetable.tsx` component across all clubs with side-by-side clash lanes.

## 29 Dec 2026 — Announcements feature decisions

- **Audiences & roles**: Role-targeted checkboxes (`attendee`, `outsider`, `vendor`, `gate`), defaulting to all 4. Club organisers (`organiser`) excluded per explicit scope confirmation.
- **Admin actions**: Create, Edit, Pin to top, Publish/Hide (draft), and Delete, all audited in `audit_events` inside PostgreSQL transactions.
- **Quick links**: Replaced free-text `href` from `design_reference` with an allowlisted internal `target_page` enum so navigation stays safe with ATLAS's state-based workspace router and never introduces broken paths or open redirects.
- **Surfaces**: Dedicated `Announcements` page in `attendee`, `outsider`, `vendor`, `gate`, and `admin` workspaces, plus published targeted notices in the top-bar notification bell (`GET /api/notifications`). No Student/Attendee Home preview card.
- **Validation & seed**: Kept `design_reference` limits (`tag` 2–16, `title` 5–70, `body` 12–200 chars). Seeded 4 clearly labeled synthetic demo notices (3 live + 1 draft).

## 29 Dec 2026 — Body-less `DELETE` JSON guard & expanded E2E coverage

- Allowed body-less `DELETE` requests in `server/app.ts` to omit `Content-Type: application/json` while still requiring exact `Origin` CSRF validation on all non-GET/HEAD/OPTIONS mutations (and still requiring JSON when a `DELETE` request includes a body).
- Expanded `scripts/check-screens.cjs`, `scripts/check-bookings.cjs`, and `scripts/check-wallet.cjs` to exercise the current live UI (ClubHome, Timetable, ClubRequestRoom, ClubFunds, AdminFunds, AdminTransfers, VendorPaymentQR/Soundbox, StudentScanPay, and Announcements) rather than legacy selectors.

## 30 Dec 2026 — Unified single-project Vercel deployment (`atlas-fms`)

- **Architecture choice**: Selected a single unified Vercel project (`atlas-fms`, linked to `sanay7-devv/AtlasFMS` `main`) serving both the Vite SPA (`dist/web`) and the Express API (`/api/*` via `api/index.js`) on one origin, rather than splitting frontend and backend deployments.
- **Why**: Preserves strict same-origin `SameSite=Lax` HttpOnly session cookies and exact `Origin` CSRF validation (`server/app.ts`) without permissive CORS or cross-site cookie workarounds, keeps hosting within the ₹0 Hobby tier, and provides one preview URL per push.
- **Known serverless trade-offs**: `express-rate-limit` falls back to per-instance memory on serverless cold starts, and production requires external managed PostgreSQL (`DATABASE_URL` + `DATABASE_TLS=1`), `APP_ORIGIN`, `TRUST_PROXY=1`, `COUPON_TOKEN_KEY`, and `NODE_ENV=production` configured in Vercel environment variables.



## 2026-12-31 — Merge Fest overview into unified Admin Home

- **Decision:** Replace the separate `Fest overview` sidebar entry with `Home` (`defaultPage.admin = 'home'`) rendering `AdminHome` as the single admin command center.
- **Why:** Eliminates navigation duplication (13 sidebar items → still 13 with a real Home landing page) and matches `StudentHome` and `ClubHome`. Pending queues use clickable summary cards + preview rows linking to dedicated queue pages instead of inline one-click approve/reject buttons to avoid accidental mutations from a live-polling dashboard.
- **API compatibility:** Extended `GET /api/admin/dashboard` with additive fields (`venuesCount`, `showCheckins`, `queues`, `queuePreviews`) inside the existing `REPEATABLE READ, READ ONLY` transaction rather than creating a second polling endpoint.


## 2026-12-31 — Vendor workspace menu management & outlet profile

- **Decision:** Add `Menu & prices` (`VendorMenu`) and `Stall details` (`VendorProfile`) to the vendor workspace, adapting UX from `design_reference/components/screens/vendor-items-screen.tsx` and `vendor-profile-screen.tsx`.
- **Money & scope:** Stored item prices as `price_paise` integer (`100..1000000`, ₹1–₹10,000) instead of whole rupees to match ATLAS financial rules. All vendor routes in `server/vendor-workspace.ts` enforce `allow('vendor')` and filter strictly by session `principal(res).vendorId` and `festId`.
- **UX choices:** Kept `stall_number` read-only (fest-assigned). Included two-step inline `Delete item` confirmation inside the Edit modal alongside the one-tap `Sold out` / `Available` switch. Added optional menu quick-pick chips inside `Dynamic order QR` on `Collect & Soundbox`.


## 2026-12-31 — Itemized vendor QR payments & verification codes

- **Decision:** Store immutable line-item snapshots in `vendor_payment_items` (`item_name`, `unit_price_paise`, `quantity`, `line_total_paise`) and derive a 4-character verification code (`#A7K2`) from the payment UUID for fast verbal counter verification.
- **Security & integrity:** On static stall QRs, when `items[]` are provided, the server locks referenced `vendor_items` rows with `FOR SHARE`, enforces `available = true` and `expectedUnitPricePaise` (`409 PRICE_CHANGED` / `409 ITEM_UNAVAILABLE`), and computes the exact charge server-side in integer paise.

## 31 Dec 2026 — Local TLS override & E2E alignment

- Scoped `DATABASE_TLS=0` inside `scripts/verify-local.mjs` for loopback `127.0.0.1`/`localhost` `TEST_DATABASE_URL` so developers can keep `DATABASE_TLS=1` in `.env` for hosted Neon without breaking local disposable DB runs.
- Aligned all four browser suites (`check-bookings.cjs`, `check-wallet.cjs`, `check-attendance.cjs`, `check-screens.cjs`) with the mobile `More` sheet, vendor menu/profile pages, itemized `StudentScanPay` labels, and current `admin` navigation (`Fest overview`).

## 31 Dec 2026 — Vendor Soundbox audio scoping & ₹0 voice upgrade

- **Audio scoping:** Extracted audio/speech lifecycle into `client/soundbox-audio.ts` with a centralized `stopSoundboxAudio()` that cancels `window.speechSynthesis`, clears delayed timers, and closes the active `AudioContext`. Called on unmount, mute, `visibilitychange` (tab hidden), `401`/`403` poll failures (permanently stopping polling), role switches, sign-out, and whenever `user.role !== 'vendor' || page !== 'scan'`.
- **Voice & chime upgrade (₹0 budget):** Replaced bare overlapping sine tones with a warm layered 3-note major-triad bell chime (E5 → G#5 → B5), waited 420 ms before speaking, ranked installed `SpeechSynthesisVoice` entries to prefer Natural/Neural/Online or Google `en-IN` voices over robotic OS defaults, and shortened phrasing to `"Received <amount> from <payer>."` with proper singular/plural rupee and paise handling.

## 31 Dec 2026 — Hybrid event seat counting (decrement free QRs on gate check-in)

- **Decision:** Change `remainingSeats` across `GET /public/events` and `GET /events` to `max(0, capacity - occupiedCount)`, where `occupiedCount` counts passes matching `checked_at IS NOT NULL OR (status = 'confirmed' AND fee_paid_paise > 0)`.
- **Why (trade-off):** Free student QRs (and free outsider events) no longer reduce available seats when clicking **Get entry QR** — seats decrement by 1 only when verified and confirmed at the gate (`POST /gate/show-checkin`). Paid outsider passes (`fee_paid_paise > 0`) still reserve a seat at purchase so no outsider pays from their mock wallet and gets turned away at the gate, without double-counting when they check in.
- **Concurrency safety:** `POST /gate/show-checkin` locks `fest_events FOR UPDATE` *before* `event_passes FOR UPDATE` (matching `POST /events/:id/register` lock order to prevent deadlocks), checks idempotency before capacity, and rejects free passes with `409 EVENT_FULL` once `occupiedCount >= capacity`. `POST /gate/show-verify` also returns `409 EVENT_FULL` for free passes when full.
- **UI transparency:** Event cards in `client/Events.tsx`, `client/StudentHome.tsx`, and `client/Landing.tsx` display a secondary `QRs issued` count alongside `remainingSeats`.


## 31 Dec 2026 — Role-gated Google sign-in, PostgreSQL allowlist & Admin UI

- **Decision:** Replace the single hard-coded `GOOGLE_TEST_SUBJECT` binding with live PostgreSQL-backed, workspace-aware Google sign-in via `google_allowlist` (`db/migrations/016_google_allowlist.sql`) and `server/google-allowlist.ts`.
  - Verified `@hyderabad.bits-pilani.ac.in` accounts (`email_verified === true` AND `hd === 'hyderabad.bits-pilani.ac.in'`) enter **Student (`attendee`)** directly unless explicitly flagged `is_blocked = true`.
  - **Club (`organiser`)** and **Vendor (`vendor`)** require an allowlist entry tied to a valid `club_id` / `vendor_id` in the same fest.
  - **Registered attendee (`outsider`)** requires an allowlist entry with `role = 'outsider'`.
  - **Gate / Admin** are intentionally excluded from Google auto-provisioning and remain password-controlled.
- **Privacy & integrity:** `google_allowlist` stores `sha256(lowercase(email))` (`email_hash`), a masked `email_hint`, and an optional admin `label`; `users.email` keeps a deterministic synthetic `@example.test` alias; returning users always match Google's immutable `sub` claim (never auto-linking by email to password accounts).
- **Transfers caveat:** Google-only accounts receive `400 NO_PASSWORD_IDENTITY` instead of a misleading `401 INVALID_PASSWORD` when attempting password-verified P2P transfers.
- **Legacy compatibility:** `GOOGLE_TEST_SUBJECT` remains optional; when set, the original single-subject lock still applies.


## 31 Dec 2026 — Workspace & shared directory reorganization (`ui-redesign`)

- **Decision:** Reorganized `client/` (55 flat files + new `AdminGoogleAccess.tsx`) and `server/` (27 flat files + new `google-allowlist.ts`) into workspace/domain and `shared/` folders modeled on `design_reference/` while preserving PERN/Vite architecture and zero behavior changes.
  - `client/shared/{components,lib,styles}` + `client/workspaces/{public,student,club,vendor,attendance,admin,announcements,settings}`; kept `client/main.tsx` and `client/design/` in place.
  - `server/shared/`, `server/db/`, and `server/modules/{student,club,vendor,events,attendance,admin,common}`; kept `server/app.ts` and `server/index.ts` in place.
- **Why pure move first:** Kept multi-role `Attendance.tsx` intact under `client/workspaces/attendance/` to avoid mixing file moves with component splits; splitting can happen cleanly in a later PR.
- **Sync with `main`:** Fetched `origin/main` (`97bdee8`, PR #3 merge of `bd843f3`) and fast-forwarded `ui-redesign` onto `97bdee8` before moving files so there are zero merge conflicts with `origin/main` and no commits pushed to `main`.
- **Known untouched hygiene items:** Duplicate `008_` migration prefixes in `db/migrations/` were left untouched to avoid breaking applied `schema_migrations` checksums.
