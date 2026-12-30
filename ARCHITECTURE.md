# ATLAS - Architecture

## Current architecture (Phase 1–5 PostgreSQL and Chrome gates passed 26 Dec 2026; Phase 6 regression passed)

```mermaid
flowchart LR
  B[Browser / React] -->|same-origin /api| E[Express]
  E --> V[Validation + session + role/scope guard]
  V --> P[(PostgreSQL)]
  E -. optional OIDC .-> G[Google]
```

React 19/Vite and TypeScript client, Express 5/TypeScript API, pg parameterized SQL. The Vite dev proxy preserves same-origin cookies. One modular monolith; no third-party API is authoritative for domain rules.

### Foundation schema

```mermaid
erDiagram
  FESTS ||--o{ CLUBS : contains
  FESTS ||--o{ VENDORS : contains
  FESTS ||--o{ ROLE_MEMBERSHIPS : scopes
  USERS ||--|| ROLE_MEMBERSHIPS : assigned
  USERS ||--o{ IDENTITIES : authenticates
  USERS ||--o{ SESSIONS : owns
  USERS ||--o{ AUDIT_EVENTS : acts
  FESTS ||--o{ AUDIT_EVENTS : contains
  CLUBS o|--o{ ROLE_MEMBERSHIPS : scope
  VENDORS o|--o{ ROLE_MEMBERSHIPS : scope
```

OAuth states are short-lived single-use rows. Role memberships are one per account for this prototype. Club/vendor scope belongs to same fest via composite FKs. Sessions store SHA-256 hash only and are revoked at logout; eight-hour expiry. DB role is loaded on every protected request. Passwords use salted asynchronous scrypt hashes. Migration checksums prevent silent edit of applied migrations.

### Phase 1 API contracts

| Route | Permission / scope | Purpose |
|---|---|---|
| GET /api/health | Public | DB connectivity |
| GET /api/auth/options | Public | Google enablement |
| POST /api/auth/register | Synthetic public attendee only, exact Origin | Create account |
| POST /api/auth/login, logout | Exact Origin | Establish/revoke session |
| GET /api/auth/me, /api/workspace | Authenticated | Principal and fest |
| GET /api/auth/google/start, callback | Configured isolated subject only | Optional OIDC |
| GET /api/clubs/:id | Organiser own club or admin in fest | Resource check |
| GET /api/vendors/:id | Vendor own stall or admin in fest | Resource check |
| GET /api/admin/people | Admin only, same fest | Read-only synthetic directory |

The role matrix is least privilege. Role-specific domain actions, guest passes and admin aggregate dashboard are implemented as detailed below. Broader admin account management is not implemented.

### Implemented domain architecture (phases 3–5)

- Venue booking approval locks venue row, checks approved overlapping `[start,end)` slot and status, writes approval/audit atomically. Pending overlaps allowed.
- Wallet and ledger use integer paise; transaction locks wallet and validates balance before debit+issuance. Distinct high-entropy coupon token, hash at rest; encrypted owner-only redisplay. Merchant scope, expiry, atomic single redemption and settlement. Idempotent top-up/issuance. No real money.
- Guest and attendee pass tokens are separate from coupon tokens. Scoped gate check-in and unique DB constraint. No offline authorization.
- Dashboard computes counts and redeemed value from DB; footfall is unique check-ins, not live occupancy.

### Hosting (planned only)

Vercel frontend, Render Express, free PostgreSQL provider preferred, subject to verified cost, permission, TLS, cookie routing and tests. No hosted resource created. Local demo fallback remains required.

## Phase 3 implementation (database and browser gate passed)

Schema migration 002 adds venues (fest, location, capacity, equipment) and booking_requests (fest, venue, club, requester, timezone-aware interval, purpose, headcount, requirements, pending/approved/rejected, terminal decision details). Composite foreign keys ensure venue and club belong to the fest. Approved-interval partial index supports overlap queries; club/status indexes support history and review.

| Route | Server authority |
|---|---|
| GET /api/venues | Admin or organiser, current fest; approved intervals only |
| GET /api/bookings | Organiser's own club or admin's current fest, with decision history and current conflict indicators |
| POST /api/bookings | Organiser only; client UUID; server derives club/fest/requester; validates capacity, time window and details |
| POST /api/bookings/:id/decision | Admin only, current fest; explicit approve or reject with reason |

For approval, interval A overlaps B exactly when A.start < B.end and A.end > B.start. Each transaction acquires the same venue row lock before querying approved intervals. READ COMMITTED rechecks with a new statement snapshot after lock acquisition. The request row is then locked for valid state transitions and status/decision/audit commit together. Different venues can progress independently. All booking writes use parameterised SQL. Rejected conflict remains pending until explicit rejection. No direct database approval writes permitted outside this controlled Express path. Real concurrent PostgreSQL approval and browser flow passed in candidate terminal; see TESTING.md.

## Phase 4 implementation (database and browser gate passed)

Migration 003: wallet balance by fest/attendee; immutable application ledger with unique request id per wallet; coupon scoped to owner and merchant; redemption keyed by coupon, and unique operation id per merchant/fest. Integer paise and nonnegative wallet balance are DB constraints. Merchant, fest and settlement value are linked by composite foreign keys. A wallet transaction locks its row, checks idempotency, fest window, merchant and balance, then writes debit, coupon, ledger and audit together. Amounts are mock money only (₹1–₹10,000 per operation, ₹100,000 wallet cap).

| Route | Authority |
|---|---|
| GET /api/wallet | Attendee's own balance, entries, coupon history, current fest merchants |
| POST /api/wallet/topup | Attendee, mock only, idempotent |
| POST /api/wallet/coupons | Attendee, atomic debit and creation, idempotent |
| GET /api/wallet/coupons/:id/code | Owner only, active coupon, authenticated encrypted redisplay |
| POST /api/vendor/coupons/verify | Assigned merchant only; authoritative amount, status, expiry, no state change |
| POST /api/vendor/coupons/redeem | Same scope; lock coupon then recheck existing redemption and expiry, write one settlement and audit; never debit again |
| GET /api/vendor/redemptions | Own stall settled value and 100 recent records |

QR is an opaque POC1-prefixed 256-bit random token, not a trusted amount/identity. SHA-256 lookup and AES-256-GCM encrypted redisplay authenticated to coupon ID. Separate persistent server key in ignored environment, no QR secrets in logs. Issuance expires at configured fest end; cancellation/refund deferred, explicit UI warning. A retry with the identical operation id and details returns the prior result. Network uncertainty is handled through history and same-operation retry, not offline approval. Image and simulated-camera QR decoding happen locally using jsQR; QR generation uses qrcode. Both appearances share wallet and vendor components. Phase 4 real PostgreSQL contention and Chrome checks passed; Phase 6 lost-response regression passed in Chrome.


## Phase 5 implementation (database and browser gate passed)

Migration 004: guests (fest/venue, alias, event/reporting times and logistics, hashed/encrypted bearer invite); entry_passes (exactly one guest or attendee subject, unique per fest, distinct hashed/encrypted pass; validity window); checkins (unique by pass and idempotent actor/request). Staff permissions are based on authenticated fest membership. Guest profile creation and pass issue acquire membership row lock; gate confirmation acquires entry_passes row lock and rechecks status/validity with READ COMMITTED. Check-in and audit commit together. Invites use a URL fragment (not transmitted in URLs), and scoped POST lookup by hash returns only the guest's itinerary and entry code. Separate token domains and derived AES-GCM keys. No email, contact detail or live messaging.

Routes: admin GET/POST /api/admin/guests and GET /api/admin/guests/:id/invitation; public POST /api/guest/invitation (bearer invite, exact Origin); attendee POST /api/entry/pass (own idempotent); gate POST /api/gate/verify and /api/gate/checkin plus GET /api/gate/history; admin GET /api/admin/dashboard. Dashboard read-only REPEATABLE READ snapshot computes booking status counts, settled coupon totals, merchant aggregates, unique accepted pass check-ins split by kind, and recent audit; visible-only 10-second refresh. Not live occupancy or real money. Phase 5 real SQL and Chrome browser gate passed on 26 Dec 2026; physical-device and hosted verification pending. Guest itinerary does not publish private booking purposes or reserve venues; standalone published attendee schedule not yet implemented.

## Phase 6 hardening (real regression gate passed)

Built Express serves the Vite output at its local loopback origin as well as JSON API routes. Dev Vite proxy remains unchanged. Demo duration is configurable on first seed or explicit guarded reset; ordinary reseed never rewrites existing dates. API transport has a 15-second timeout; uncertain mutations are not treated as noncommits. Wallet recovery uses a non-secret, tab-session operation identifier and payload scoped to the current account and fest; fresh operations are blocked while an uncertain one exists. Server-side locking and receipt reconstruction remain authoritative.

## Directory layout (workspace reorganization)

Modeled on the modular separation in `design_reference/` (adapted for PERN/Vite rather than Next.js):

- `client/main.tsx` — SPA entry point, auth/login shell, role navigation, and workspace switcher.
- `client/shared/`
  - `components/` — shared UI primitives (`ui.tsx`, `icons.tsx`, `Brand.tsx`, `Mascot.tsx`, `AppearanceSettings.tsx`, `QRScanner.tsx`).
  - `lib/` — shared client utilities (`api.ts`, `appearance.ts`, `booking-time.ts`, `money.ts`, `soundbox-audio.ts`, `vendor-types.d.ts`).
  - `styles/` — shared tokens and shell stylesheets (`tokens.css`, `styles.css`, `workspace-shell.css`, `appearance.css`).
- `client/workspaces/` — role/domain views and their scoped stylesheets:
  - `public/` (`Landing`), `student/` (`StudentHome`, `StudentScanPay`, `Wallet`, `Events`, `Timetable`), `club/` (`ClubHome`, `ClubRequestRoom`, `ClubFunds`, `Bookings`), `vendor/` (`VendorMenu`, `VendorProfile`, `VendorSoundbox`), `attendance/` (`Attendance` — shared across student/club/gate/admin), `admin/` (`AdminHome`, `AdminPages`, `AdminFunds`, `AdminGoogleAccess`, `Transfers`), `announcements/`, `settings/`.
- `client/design/` — isolated design review preview (`npm run design:build`).
- `server/app.ts`, `server/index.ts` — Express app composition and HTTP server entrypoint.
- `server/shared/` — config, DB pool/transaction helper, HTTP error/auth helpers, security/password/origin/token utilities, and domain code generators (`coupon-code`, `entry-code`, `transfer-code`, `vendor-pay-code`).
- `server/db/` — migration runner (`migrate.ts`) and seed scripts (`seed*.ts`).
- `server/modules/` — Express route modules grouped by workspace/domain: `student/`, `club/`, `vendor/`, `events/`, `attendance/`, `admin/`, `common/`.
- `db/migrations/` — ordered PostgreSQL SQL migrations (unchanged; note duplicate `008_` prefixes kept untouched to avoid breaking applied migration checksums).
- `api/index.js` — Vercel serverless wrapper importing compiled `dist/server/app.js`, `dist/server/shared/config.js`, and `dist/server/shared/db.js`.

## Complete schema & module reference (`001`–`016`, 31 tables)

Note: there are **17 SQL migration files** (`001`–`016`, including both `008_pearl27_events_and_proposals.sql` and `008_wallet_transfers.sql`, both retained verbatim to preserve applied migration checksums).

| Migration | Tables / columns added | Purpose |
|---|---|---|
| `001_foundation.sql` | `fests`, `clubs`, `vendors`, `users`, `identities`, `role_memberships`, `sessions`, `oauth_states`, `audit_events` | Core multi-role auth, scoped memberships, CSRF-safe sessions, OAuth state, audit log |
| `002_venues.sql` | `venues`, `booking_requests` | Venue catalog, half-open `[start, end)` booking requests, approval/rejection & conflict checks |
| `003_wallet.sql` | `wallets`, `coupons`, `wallet_entries`, `coupon_redemptions` | Integer-paise mock wallet, immutable ledger, opaque `POC1:` coupon tokens, atomic settlement |
| `004_attendance.sql` | `guests`, `entry_passes`, `checkins` | Guest itinerary & bearer `POI1:` invites, `POP1:` entry passes, unique gate check-in |
| `005_atlas_brand.sql` | *(data update only)* | Renames legacy default demo fest to `ATLAS Demo Fest` without resetting data |
| `006_fest_controls.sql` | `fests.closed_at`, `fests.entry_paused_at` | Admin fest close and crowd-control attendee entry pause (guest passes remain allowed) |
| `007_events_and_show_passes.sql` | `fest_events`, `event_passes` | Adds `outsider` role, `event_pass` ledger kind, event catalog, and `POS1:` show passes |
| `008_pearl27_events_and_proposals.sql` | `event_slots`, `venues.code`, proposal/sample cols on `fest_events` | Club multi-day/multi-venue event proposals, admin publish lock, Pearl '27 `is_sample` seed |
| `008_wallet_transfers.sql` | `wallet_transfer_tokens`, `wallet_transfers` | Peer-to-peer `TRF1:` QR wallet transfers with atomic debit/credit and audit |
| `009_event_pass_checkin_idempotency.sql` | `event_passes.checked_request_id` | Idempotent `/gate/show-checkin` retries |
| `010_account_settings_and_sessions.sql` | *(profile/avatar/session columns)* | Account profile, validated avatar upload, password change, active session revocation |
| `011_clubs_funds_reimbursements.sql` | `fund_requests`, `reimbursement_bills` | Club fund requests, 10% safe margin calculation, and receipt-backed reimbursement bills |
| `012_vendor_qr_soundbox.sql` | `vendor_payment_qrs`, `vendor_payments` | Static stall & dynamic order `VND1:` QRs, direct wallet→vendor payments, Soundbox polling |
| `013_announcements.sql` | `announcements` | Role-targeted fest announcements surfaced in workspace pages and notification bell |
| `014_vendor_menu_and_profile.sql` | `vendor_items`, outlet cols on `vendors` | Vendor outlet profile and menu catalog with prices |
| `015_vendor_payment_items.sql` | `vendor_payment_items` | Server-priced itemized order snapshots, student notes, and vendor verification codes |
| `016_google_allowlist.sql` | `google_allowlist` | Role-gated Google sign-in allowlist (DB-backed provisioning + Admin UI) |

### Extended module ER overview

```mermaid
erDiagram
  FESTS ||--o{ VENUES : owns
  VENUES ||--o{ BOOKING_REQUESTS : schedules
  FESTS ||--o{ FEST_EVENTS : publishes
  FEST_EVENTS ||--o{ EVENT_SLOTS : spans
  FEST_EVENTS ||--o{ EVENT_PASSES : issues
  USERS ||--o{ WALLETS : holds
  WALLETS ||--o{ WALLET_ENTRIES : records
  WALLETS ||--o{ COUPONS : mints
  COUPONS ||--o| COUPON_REDEMPTIONS : settles
  WALLETS ||--o{ WALLET_TRANSFERS : sends
  WALLET_TRANSFER_TOKENS ||--o{ WALLET_TRANSFERS : authorizes
  VENDORS ||--o{ VENDOR_ITEMS : lists
  VENDORS ||--o{ VENDOR_PAYMENT_QRS : displays
  VENDORS ||--o{ VENDOR_PAYMENTS : receives
  VENDOR_PAYMENTS ||--o{ VENDOR_PAYMENT_ITEMS : itemizes
  CLUBS ||--o{ FUND_REQUESTS : requests
  CLUBS ||--o{ REIMBURSEMENT_BILLS : submits
  FESTS ||--o{ ANNOUNCEMENTS : broadcasts
  FESTS ||--o{ GOOGLE_ALLOWLIST : permits
  GUESTS ||--o| ENTRY_PASSES : receives
  ENTRY_PASSES ||--o| CHECKINS : records
```

### Server & client module map

- **Backend (`server/modules/`):**
  - `admin/` — `admin-pages.ts`, `google-allowlist.ts`
  - `attendance/` — `attendance.ts` (guest passes, gate check-in, `GET /api/admin/dashboard` snapshot, `POST /api/admin/fest-controls`)
  - `club/` — `bookings.ts` (availability, requests, conflict check, 48h cancel, atomic approval), `funds.ts` (fund requests & reimbursement bills)
  - `common/` — `announcements.ts`, `notifications.ts`, `settings.ts`
  - `events/` — `events.ts` (public lineup, proposals, admin publish, hybrid seat counting, proshow/comedy checkers)
  - `student/` — `wallet.ts` (mock top-up, coupons, ledger), `transfers.ts` (`TRF1:` peer transfers)
  - `vendor/` — `vendor-pay.ts` (`VND1:` static/dynamic QR, itemized orders, Soundbox), `vendor-workspace.ts` (menu & outlet profile)
- **Token domain separation (`server/shared/`):** `POC1:` (coupons), `POI1:` (guest invitations), `POP1:` (main-gate passes), `POS1:` (show passes), `TRF1:` (peer transfers), `VND1:` (vendor payment QRs). All bearer codes use high-entropy random bytes, SHA-256 lookup hashes, and record-bound AES-256-GCM encrypted redisplay.
- **Frontend (`client/workspaces/`):** `public/`, `student/`, `club/`, `vendor/`, `attendance/`, `admin/`, `announcements/`, `settings/`. Supports multi-palette Toon Mela (`festival`, `fall`, `dew`, `rays`) + `professional` with `light`/`dark`/`system` modes.

### Deployment topology & tech choices

```mermaid
flowchart LR
  U[Browser / Mobile] -->|HTTPS same-origin| V[Vercel Static SPA: dist/web]
  U -->|/api/* rewrite| F[Vercel Function: api/index.js]
  F --> E[Express 5: dist/server/app.js]
  E -->|TLS pg pool| N[(PostgreSQL / Neon)]
```

- **Why PERN + TypeScript:** Strictly satisfies the hackathon ground rule while keeping one typed language across client, API, validation (`zod`), and DB access.
- **Why raw parameterized `pg` SQL instead of an ORM:** Direct control over `FOR UPDATE` row locks, `READ COMMITTED` post-lock rechecks, `REPEATABLE READ, READ ONLY` dashboard snapshots, composite foreign keys, partial indexes, and integer-paise `CHECK` constraints.
- **Why integer paise + UTC timestamps (`Asia/Kolkata` display):** Eliminates floating-point currency rounding bugs and timezone ambiguity across multi-day IST events.
- **Why modular monolith + zero-cost stack:** Simple local reproduction (`docker compose` + `npm run dev:*`) and zero-budget deploy compatibility (`vercel.json` + Neon PostgreSQL), with no real payment gateways or paid SaaS dependencies.



## Modules added after Phase 6 (migrations `006`–`014`, verified 31 Dec 2026)

| Migration | Server module | Key routes & invariants |
|---|---|---|
| `006_fest_controls.sql` | `server/attendance.ts` | Admin `POST /api/admin/fest-controls` (`closed_at`, `entry_paused_at`); 60-day default demo window |
| `007_events_and_show_passes.sql`, `008_pearl27_events_and_proposals.sql`, `009_event_pass_checkin_idempotency.sql` | `server/events.ts`, `server/seed-pearl27.ts` | Public read-only `GET /api/public/events`, student (free) vs `outsider` (paid) event/show registration with `FOR UPDATE` seat cap + waitlist, club multi-slot proposals & deadlock-free admin publish, category-strict `POS1:` check-in with `checked_request_id` idempotency and expiry check |
| `008_wallet_transfers.sql` | `server/transfers.ts`, `server/transfer-code.ts` | Short-lived single-use `TRF1:` peer QR transfers, step-up password confirmation, deadlock-free wallet row locking, and safe admin reversal |
| `010_account_settings_and_sessions.sql` | `server/settings.ts` | Profile/bio/avatar validation (PNG/JPEG/WebP magic bytes), password policy change & session revocation, unified account/activity history |
| `011_clubs_funds_reimbursements.sql` | `server/funds.ts`, `server/seed-clubs.ts` | Multi-club isolation, 48h booking cancellation rule, mandatory prior approved fund requests, reimbursement bills with 10% safe margin & PNG/JPEG/WebP/PDF receipt validation |
| `012_vendor_qr_soundbox.sql` | `server/vendor-pay.ts`, `server/vendor-pay-code.ts` | Vendor-displayed static & single-use dynamic order `VND1:` QRs, student scan & pay, 2s Soundbox payment polling |
| `013_announcements.sql` | `server/announcements.ts` | Role-targeted fest announcements, draft/published lifecycle, pin/hide/edit/delete (body-less `DELETE` allowed with exact `Origin`), audit trail |
| `014_vendor_menu_and_profile.sql` | `server/vendor-workspace.ts` | Vendor stall profile editing (unique outlet name per fest, live QR/header sync) & menu CRUD (integer paise, categories, availability toggle, cross-vendor isolation) |
| Hosted wrapper | `api/index.js`, `vercel.json` | Unified Vercel serverless entry point + SPA rewrite; does **not** run migrations or seeds on cold start |
