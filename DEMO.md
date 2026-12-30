# ATLAS - Local demo plan (baseline flows verified; final rehearsal pending)

Phase 1 local setup in README; dependencies installed, candidate-terminal DB gate passed. Re-run setup checks when needed. Test seeded login for all five roles, cross-role/resource denial, attendee signup, expiry and logout, then inspect mobile and desktop sign-in/shell.

Verified baseline demo sequence: approve one room booking then reject conflicting approval; top up mock balance, issue QR coupon, redeem at the assigned merchant, reject replay; register guest, share pass, check in once, reject duplicate; show real dashboard updates. Verify manual scan fallback and offline failure. Prepare local reproducible backup before hosted judging. No real data or payments.


Phase 2 design review: run npm run design:build and open dist/design/preview-offline.html. Choose screen and state in the review bar. Six fictional views, including request review and scanner failure/confirmation, are preparatory design artifacts only; do not present as live functional demonstration. Actual live sign-in and Phase 3–5 domain gates passed in candidate Chrome; final rehearsal still pending.

## Hosted deployment seeding (Pearl ’27 sample data)

`vercel.json` and `api/index.js` intentionally do **not** run migrations or seeds on cold start. Run the idempotent combined seed manually once against your target PostgreSQL database:

- **Local (`.env`):** `npm run db:seed:demo`
- **Hosted (one-time, TLS enabled, no `.env` required):**
  - PowerShell:
    `$env:DATABASE_URL="<hosted-url>"; $env:DATABASE_TLS="1"; $env:DEMO_FEST_DAYS="60"; npm run db:seed:demo`
  - Bash:
    `DATABASE_URL="<hosted-url>" DATABASE_TLS=1 DEMO_FEST_DAYS=60 npm run db:seed:demo`

Order executed by `server/seed-demo.ts` (never resets or truncates):
1. `migrate()` (all SQL migrations)
2. `seed()` (base fest with 60-day default window, demo users, base venues, demo announcements)
3. `seedClubsAndAdmins()` (19 cultural clubs + 2 extra admin logins)
4. `seedPearl27()` (9 Pearl ’27 sample venues + 23 published `is_sample = true` events across 19–21 Feb 2027 + matching approved bookings and `event_slots`)

Never copy Pearl 2024 prize pools onto 2027 events, and always keep the `Sample data` label visible for Pearl ’27 rows.

## Phase 3 local rehearsal (gate passed)

After Docker Compose starts and the database is healthy, run npm run verify:phase3-db. This checks build, lint, unit tests, migrations/seed, the disposable PostgreSQL suites and real browser UI. Start normal dev API and Vite in separate terminals per README. Use demo organiser to request two matching times at Auditorium A. Sign in as admin, open Approvals and approve one. The other should show a conflict and require a rejection reason. Return to organiser My requests and verify both statuses and blocked availability. Settings switches the same view between Festival and Professional. Phase 3 real PostgreSQL and Chrome gate passed; repeat for rehearsal.
