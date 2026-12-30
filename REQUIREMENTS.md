# ATLAS - Requirements and phase traceability

Source: original DADU Hackathon brief, https://docs.google.com/document/d/1doimCd0qDqywVCDzXTNvT8eRWkWOnCWwwZ1YULuLRUA/edit (read 23 Dec 2026) and the approved plan. Updated 31 Dec 2026.

| Mandatory requirement | Phase | Acceptance gate | Status |
|---|---:|---|---|
| Four or more login roles, distinct permissions | 1 | Seeded attendee, organiser, vendor, gate, admin + outsider self-registration; wrong role/scope denial | **PASS** (real PostgreSQL + Chrome); Google OIDC `BLOCKED` (no isolated credentials) |
| Availability, request/approve/reject, no double booking | 3 | Valid details, interval boundary, concurrent approvals on PostgreSQL, 48h cancellation, live conflict check | **PASS** (`bookings.test.ts`, `funds.test.ts`, `check-bookings.cjs`) |
| Wallet, coupons, QR authenticity, transaction history | 4 | Atomic debit, idempotency, static & dynamic vendor QR (`VND1:`), Soundbox polling, peer `TRF1:` transfers, legacy coupons, replay/forgery denial | **PASS** (`wallet.test.ts`, `vendor-qr-pay.test.ts`, `transfers.test.ts`, `check-wallet.cjs`) |
| Guests, logistics, digital pass/check-in | 5 | Invitations, guest/attendee QR/manual check-in, show-gate category check + idempotency, duplicate safety | **PASS** (`attendance.test.ts`, `new-flows.test.ts`, `check-attendance.cjs`) |
| Live admin overview | 5 | Real aggregate sales, approved/pending bookings, unique check-ins, funds/bills, transfers, announcements, audit log; no fake charts | **PASS** (SQL snapshot + polling + `check-screens.cjs`) |
| Original responsive experience | 2–5 | Multi-palette light/dark/system themes, mobile bottom nav + `More` sheet, desktop sidebar, keyboard/focus, loading/empty/error states | **PASS** (320/390/768/1024/1440px in real Chrome) |
| Source/setup, architecture, security note, pitch, demo, disclosure | 8 | Reproducible setup and real evidence | **PASS (local docs synced 31 Dec 2026)** — `README.md` (with all 5 AI chat links), `ARCHITECTURE.md` (full `001`–`016` schema), `SECURITY.md`, `PITCH.md`, `DEMO.md`, `AI_USAGE.md`, and `PROMPT_LOG.md` updated; hosted deploy & live OAuth/camera checks remain external |

Additional implemented modules beyond baseline: club event proposals & admin publish flow (`008_pearl27_events_and_proposals.sql`), account settings/avatar/sessions (`010`), club funds & reimbursement bills with 10% safe margin (`011`), targeted announcements (`013`), vendor menu & stall profile (`014`), itemized vendor orders & verification codes (`015`), role-gated Google allowlist (`016`), and Vercel serverless wrapper (`api/index.js`, `vercel.json`).

Rubric: completeness 25%, robustness/security 25%, creativity 20%, UX 15%, feasibility 10%, presentation/documentation 5%. No real payments or personal information; PERN only.

