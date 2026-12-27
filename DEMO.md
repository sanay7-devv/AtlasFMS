# ATLAS - Local demo plan (baseline flows verified; final rehearsal pending)

Phase 1 local setup in README; dependencies installed, candidate-terminal DB gate passed. Re-run setup checks when needed. Test seeded login for all five roles, cross-role/resource denial, attendee signup, expiry and logout, then inspect mobile and desktop sign-in/shell.

Verified baseline demo sequence: approve one room booking then reject conflicting approval; top up mock balance, issue QR coupon, redeem at the assigned merchant, reject replay; register guest, share pass, check in once, reject duplicate; show real dashboard updates. Verify manual scan fallback and offline failure. Prepare local reproducible backup before hosted judging. No real data or payments.


Phase 2 design review: run npm run design:build and open dist/design/preview-offline.html. Choose screen and state in the review bar. Six fictional views, including request review and scanner failure/confirmation, are preparatory design artifacts only; do not present as live functional demonstration. Actual live sign-in and Phase 3–5 domain gates passed in candidate Chrome; final rehearsal still pending.

## Phase 3 local rehearsal (gate passed)

After Docker Compose starts and the database is healthy, run npm run verify:phase3-db. This checks build, lint, unit tests, migrations/seed, the disposable PostgreSQL suites and real browser UI. Start normal dev API and Vite in separate terminals per README. Use demo organiser to request two matching times at Auditorium A. Sign in as admin, open Approvals and approve one. The other should show a conflict and require a rejection reason. Return to organiser My requests and verify both statuses and blocked availability. Settings switches the same view between Festival and Professional. Phase 3 real PostgreSQL and Chrome gate passed; repeat for rehearsal.
