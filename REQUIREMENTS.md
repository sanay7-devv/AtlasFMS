# ATLAS - Requirements and phase traceability

Source: original DADU Hackathon brief, https://docs.google.com/document/d/1doimCd0qDqywVCDzXTNvT8eRWkWOnCWwwZ1YULuLRUA/edit (read 23 Dec 2026) and the approved plan.

| Mandatory requirement | Phase | Acceptance gate | Status |
|---|---:|---|---|
| Four or more login roles, distinct permissions | 1 | Seeded attendee, organiser, vendor, gate, admin login; wrong role/scope denial | Real DB API gate passed; organiser/admin Chrome login passed; Google blocked |
| Availability, request/approve/reject, no double booking | 3 | Valid details, interval boundary, concurrent approvals on PostgreSQL | Candidate real PostgreSQL and Chrome gate passed |
| Wallet, coupons, QR authenticity, transaction history | 4 | Atomic debit, idempotency, correct merchant, concurrent redemption, replay/forgery denial | Real PostgreSQL concurrency and Chrome gate passed (candidate logfile verified) |
| Guests, logistics, digital pass/check-in | 5 | Invitations, guest/attendee QR/manual check-in, duplicate safety | Actual PostgreSQL concurrent pass check-in and Chrome workflow passed |
| Live admin overview | 5 | Real aggregate sales, approved/pending bookings, unique check-ins; no fake charts | Actual SQL totals and Chrome dashboard polling passed |
| Original responsive experience | 2-5 | Keyboard and mobile/desktop checks, loading/empty/error states | Hybrid approved, 120 preview layout checks; live Phase 3 mobile theme passed; Phase 4 and Phase 5 mobile browser gates passed; final UX refinement pending |
| Source/setup, architecture, security note, pitch, demo, disclosure | 8 | Reproducible setup and real evidence | Draft documentation exists; Phase 8 submission/deployment checks pending |

Rubric: completeness 25%, robustness/security 25%, creativity 20%, UX 15%, feasibility 10%, presentation/documentation 5%. No real payments or personal information; PERN only. Optional innovation only after baseline gate passes.

