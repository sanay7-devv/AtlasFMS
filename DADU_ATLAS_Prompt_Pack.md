# ATLAS — DADU induction engineering plan and agent prompts

**Final name:** ATLAS (Access, Transactions, Logistics, Administration & Scheduling; formerly PearlOps) | **Personal deadline:** 28 December 2026 | **Formal deadline:** 31 December 2026 | **Budget:** ₹0

**Approved repository:** https://github.com/sanay7-devv/AtlasFMS (private; rename verified 27 Dec 2026).

## Working Brief


The assignment requires five working modules: at least four login roles with distinct permissions; venue availability, request and approval with no double bookings; wallet/coupons and vendor QR verification with fraud and double-spend defenses; guest registration, invitations, passes, check-in and logistics; and a live admin overview. Submissions: working prototype/live demo, source repo with setup and seed data, architecture document, one-page security/failure note, five-minute pitch. PERN only. No real payment gateways, real money or real personal information. Open-source libraries are allowed; the candidate must understand and review the core logic. Evaluation: baseline 25%, robustness 25%, innovation 20%, UX 15%, feasibility 10%, presentation/docs 5%.

### Candidate decisions

- Codex is primary engineer; use Antigravity IDE/terminal if helpful. Google Stitch is preferred for visual design; one uniform, responsive design system across roles.
- Vercel frontend; Render Free Express backend preferred; Railway Free or another verified zero-cost Node host is fallback. Supabase Free PostgreSQL preferred, Neon Free if no free slot or better suited. No paid resources, external LLM fees, or billing risk.
- Google authentication and email/password; synthetic demo identity and data only. GitHub required; private initially. Ask before public sharing/visibility or deployment. Candidate selected ATLAS on 27 December 2026.
- Professional roles, digital coupons, and additional feature choices delegated to engineer subject to honest trade-offs and candidate approval for material scope changes.
- Candidate time 1–2 hours/day, more near deadline if needed. Aim for reliable completion Dec 28; Dec 29–31 buffer for submission, contingency and rehearsal.
- AI disclosure must be complete: actual prompts, workflow, contributions, candidate verification and relevant chat links. Do not invent a better-looking dialogue or omit relevant planning from disclosure. Keep unrelated confidential material out of repo; if a relevant chat contains private details, ask the organisers to accept a redacted transcript or alternative evidence. Never automatically publish share links, credentials or private information.

## Recommended engineering architecture

Modular monolith: React + TypeScript + Vite client, Express/Node + TypeScript API, PostgreSQL; explicit SQL migrations and parameterised queries via pg or a reviewed equivalent; validation library, accessible component primitives, CSS or Tailwind design tokens, test tools. Pin supported dependencies after checking environment. Avoid microservices, Redis, Kafka, unnecessary WebSockets, runtime AI services, Firebase, Next.js and non-PERN stacks. Hosted PostgreSQL is data storage, not a substitute for Express business logic.

Domain tables: users, identities, sessions, role memberships, clubs, vendors/stalls, fest, events, venues, booking requests, wallets, ledger, coupons/redemptions, guests, passes/check-ins, audit events. Include fest identifier, use one seeded fest. Store timezone-aware timestamps; show Asia/Kolkata. Amounts are integer paise. All cross-role and security-sensitive checks occur in Express/PostgreSQL.

Authentication: maintained libraries, secure password hashing, server-controlled identity/session expiry, least privilege, no public staff role selection. Google OpenID Connect or Google Identity Services verified by backend (issuer/audience/expiry and flow-specific protections). No linking to an existing account from an unverified email. Store minimal identifiers, use synthetic accounts only. Configure Google with an approved segregated test identity; if authentic test is not possible, mark it blocked, never claim it works. Email/password demo path remains independent. Secure environment variables, no secrets in git. Choose browser-compatible session design (prefer same-origin API routing/proxy if supported); actually verify cookies/CORS/CSRF deployed and locally. Mutation endpoints need CSRF protections when applicable. Include validation, rate limiting, safe logs, server role/scope checks, SQL parameters, TLS and non-destructive migrations.

### Mandatory flows and technical invariants

1. **Roles:** attendee/student (default self-registration, own wallet and schedule); club organiser (own club requests/events); vendor (own stall, redeem only its coupons); gate staff (limited pass/check-in scope); fest admin (manage roles, venues, approvals, guests, dashboard); guest/performer (scoped invitation/pass view, no full login needed). Do not build a general RBAC editor, finance hierarchy or super-admin UI unless necessary.
2. **Venues:** calendar, location/capacity/equipment, purpose, headcount, slot and requirements; approve/reject and record reason. Pending overlapping requests may coexist; only one approved booking for overlapping intervals. Approval/reschedule in a single PostgreSQL transaction, serialising on the venue row or proven exclusion constraint, recheck overlap before commit. Intervals [start,end) allow adjacency. Test simultaneous approvals, invalid times, cross-club access and timezone boundaries.
3. **Wallet/coupons:** attendee mock top-up, selects stall/event merchant and value, issues single-use QR coupon. Deduct wallet funds and create coupon atomically; lock row or equivalent and check balance. Idempotency key for top-up/issuance. Opaque high-entropy token, hashed at rest; no personal information or trusted amount in QR. Review safe QR redisplay (e.g. encrypted token storage with separate key or documented reissue mechanism); no token logging. Vendor scans or enters a fallback code, API verifies authoritative value, merchant, validity and status; vendor confirms. Atomic redeem marks redeemed, adds exactly one settlement/audit row, no second debit. Replays reject or return prior idempotent result; no duplicate settlement. Expiry at configured fest end; explicitly define pre-redemption cancellation/refund, defer automatic refunds if not implemented. Current synthetic fest window for demo. No real gateway. Test concurrent debits exceeding balance, simultaneous redemption, invalid/forged/expired/wrong-merchant tokens, retries/commit uncertainty, access misuse. Wi-Fi loss fails closed for financial operations.
4. **Guests:** synthetic guest/performer profile, copyable invitation and QR digital pass, schedule, reporting time/venue/logistics, authorised check-in with duplicate detection. No real guest email or message delivery. Attendee entry check-in too so footfall reflects real actions. Distinct pass/coupon token types and endpoints. Limit exposed details. No offline authorisation.
5. **Dashboard:** SQL-based approved/pending requests, redeemed sales, unique accepted attendee/guest check-ins and history. Define metrics precisely: top-ups and issued coupon value are not sales, check-ins are not live occupancy without exit data. Poll while visible ~8–15s, refresh after writes, display latest update/errors. No fake metrics, hardcoded chart series or unneeded socket infrastructure.

## Pearl data — initial public references

Public event facts only; no copying interface, branding, descriptions, images or personal contact information. No bypassing access controls. Data note in data/SOURCES.md with URL, date collected, factual fields and synthetic assumptions. Curate a small seed dataset instead of writing a general-purpose scraper.

- https://pearl-bitsh.netlify.app/ — PEARL cultural fest, music, dance, literature, fashion, photography and quiz categories, public event example Glitterati.
- https://unifest.in/fests/60?fest=pearl-2026 — lists 20–22 February 2026 at BITS Hyderabad; public examples Echoes Unplugged (acoustic music, outdoor amphitheater), Escape Room, Food stalls and General Quiz.
- https://unstop.com/college-fests/pearl-26-escape-into-the-comic-verse-birla-institute-of-technology-science-bits-pilani-hyderabad-campus-435019 — example Kaleidoscope short film competition.
- The historical dates are not the upcoming fest dates. Demo uses clearly labelled synthetic three-day schedule, invented venue capacities, mock prices/guest aliases/vendor names and relative dates. Candidate will provide campus-specific facts later.

## Design direction

Original, restrained, editorial and minimalist. Warm off-white/neutral canvas, charcoal text, one deep indigo or teal accent, restrained semantic colors, consistent typography and 4/8px spacing. Uniform components and role-dependent navigation responsive to desktop and mobile. Mobile priority for attendee QR, vendor and gate scanner; desktop priority for management tables/calendar. Avoid AI-looking gradients, glassmorphism, oversized cards, pointless badges, redundant copy, excessive rounded corners, fake graphs and generic illustrations. Accessibility: keyboard access, visible focus, readable contrast; loading, empty, failure and permission states. Build an original identity, not an imitation.

Stitch: establish 5–6 screens plus DESIGN.md: shared shell/sign-in, attendee schedule/wallet/coupon, club calendar/request, vendor scanner/confirmation, guest pass/gate check-in, admin dashboard. Review exported artifacts then implement in React with real state. If Stitch unavailable, use same design brief directly. Do not rely on a design export as functioning backend.

## Innovation: only after baseline works

- Smart venue matching: deterministic filter/ranking by availability, headcount and equipment, explain why alternatives fit. High value, low risk, no external AI claim.
- Conflict-aware personal itinerary: save events and flag overlapping slots. Useful, manageable.
- Actual event/vendor analytics or check-in trend from DB. Do not claim live occupancy without exit events.
- Defer virtual queues and emergency notifications unless time genuinely remains. Avoid computer-vision crowd counting, indoor maps without data, offline financial sync, full optimisation, multi-fest SaaS, payroll, LLM chatbot and accommodation management. Their complexity is not worth this deadline. Real payments are prohibited.

## Deployment plan — verify current free eligibility at execution

- Vercel Hobby personal/non-commercial frontend: https://vercel.com/docs/plans/hobby
- Render Free Node/Express API: https://render.com/docs/free ; free service can sleep after idle, restart on request, not production-grade. Manually open/test before judging. Use no paid add-ons.
- Supabase Free PostgreSQL: https://supabase.com/pricing ; https://supabase.com/docs/guides/platform/free-project-pausing (inactivity pausing and project limits). Express remains authoritative.
- Neon Free fallback: https://neon.com/docs/introduction/plans (compute/storage/transfer limits); confirm quota and connection pooling requirements.
- Railway Free fallback: https://railway.com/pricing ; verify credits and account's actual free quote; do not select Hobby or add billing. Free plans can change. Do not claim full-scale production capacity.
- Local reproducible seeded app as demo fallback. Verify deployed auth/session, QR camera HTTPS, cross-role workflows, migration and available browser/device. Use safe mock data; record actual endpoint and smoke tests only after verified.

## Agent operating model (time-efficient)

**Codex** is sole integration owner and default code writer. Own architecture, data contracts, implementation, tests, bug fixing and documentation. **Stitch/Gemini** explores and critiques design, produces tokens/layouts/screens as input; does not overwrite backend. **Claude** optionally reviews code independently read-only, focusing on transactions, auth and edge cases. Gemini can review if Claude unavailable. Candidate validates decisions and learns how it works. The observed exact model/account determines availability; no new paid plan.

One writer rule: no concurrent writes to the same checkout. Handoff via approved docs, commit/diff and test evidence. If separate branches/worktrees later become necessary, freeze contracts/migrations, assign disjoint areas, separate test databases, and merge only reviewed changes. With current deadline, sequential handoffs beat building a multi-agent orchestration layer. Antigravity supports model switching and certain plans offer an orchestrator: https://antigravity.google/docs/models/. Stitch design handoff: https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-updates/. Do not assume access or claim these integrations are active.

## Milestones and freeze gate

- Dec 23 evening/first session: contract, 30-minute design direction, inspect environment, setup plan.
- Dec 24: repo/scaffold, database migrations/seed, login + server role checks, shared layout, configure Google if credentials available.
- Dec 25: venue requests/calendar/approval/concurrency; start wallet backend.
- Dec 26: wallet/coupon issuance, vendor scan and redeem/concurrency; start guests.
- Dec 27: guest invitations/pass/check-in, live dashboard; integrated demo, zero-cost deployment; one small innovation ONLY if safe.
- Dec 28: mandatory tests, deployment/local backup, docs, pitch outline, complete demo and rehearsal. Cut optional features rather than compromise baseline or truthfulness.
- Dec 29–31: contingency and submission polish; no unnecessary architecture changes.

Release gate: all mandatory flows proven, real PostgreSQL concurrency booking/coupon tests, denied unauthorized routes, mobile QR/manual fallback, known authentication status, clean setup/seed, deployed or local fallback actually tested, docs and disclosure current. Human time is 1–2h/day; agent execution is distinct and duration is not guaranteed.

## Documentation contract

Root AGENTS.md: fixed invariant, security, stack, cost and working rules. Root README.md: setup/commands/demo identities/source and AI disclosures. Supporting docs: REQUIREMENTS.md (traceability & criteria); ARCHITECTURE.md (diagram, schema, API contracts, invariants, choices); DESIGN.md (tokens/screen rules); SECURITY.md (one-page fraud, concurrency, peak load and network failure note; supplemental details as needed); AI_USAGE.md (tools/model as displayed, tasks, prompts/workflow, candidate review, links); PROMPT_LOG.md (actual prompts and dates/links, no invented transcript); DECISIONS.md (reasoned changes); TESTING.md (actual commands, environment, result/date); IMPLEMENTATION_STATUS.md (DONE/IN PROGRESS/NOT STARTED/BLOCKED/DEFERRED, evidence and next steps, updated after each phase); DEMO.md (reset/run/show/fallback); PITCH.md (five-minute problem/solution/impact/future); data/SOURCES.md (Pearl public data vs synthetic). Never mark a feature or test done without evidence. Ask before sharing private chat links and seek organiser-approved redaction if needed.

## Copy-paste prompts — use sequentially

Place this file in the chosen workspace. Read actual AGENTS.md and IMPLEMENTATION_STATUS.md before every phase. The master prompt starts a project chat; each numbered prompt is a separate approved task. Avoid pasting all phases as a single uncontrolled request.

### 0 — Master governance and plan (start here)

You are my principal full-stack engineer, security-conscious architect, high-level frontend designer and honest mentor for ATLAS. Read this entire contract and original DADU brief. Keep PERN, ₹0, synthetic data and Dec 28 target. Focus first on baseline (25%) and robustness (25%). Challenge wasted effort respectfully. Do not copy Pearl's site/artwork or make fake claims. Use Codex as integration owner and Stitch as optional design aid. Track AI usage truthfully. Inspect the actual workspace/tools and identify whether an existing project/repo exists; don't modify unrelated files or duplicate repositories. Give a short plan with data schema and constraints, permission matrix, coupon transaction flow, route/screen map, dependencies, free-host strategy, risk/test matrix, manual setup/credentials steps and phase gates. Confirm what is uncertain (hosting accounts, Google credentials, Stitch export). Ask only genuinely blocking questions. Do not write business logic before approval.

After phase 0 approved, initialise only chosen project folder and docs defined above; private GitHub repo only when authorized. Plan → implement → test actual behavior → explain → update documentation/status → report next phase. Work autonomously on approved reversible local tasks; pause for destructive migrations, scope changes, costs, external account setup, deployment or publishing. Don't request secrets in chat or bypass permissions. Commit coherent work where permitted. At each checkpoint give changed paths, actual commands/results, risks, limitations, next action and a short interview explanation. Report failed/unrun tests explicitly, fix before advancing. If access is denied state it honestly.

### 1 — Foundation, database, auth

Implement approved TypeScript PERN structure. Create supported build/lint/test scripts, .env.example, gitignore, PostgreSQL connection, migrations and deterministic synthetic seed/reset. Add real local email/password auth, session and server role/resource guards. Add Google verification flow with isolated configuration; keep demo password login independent. Seed synthetic attendee, organiser, vendor, gate staff and admin. No public staff self-assignment. Verify hashing/session handling/CSRF where relevant, auth validation, no IDOR or role bypass. Provide shared role-aware accessible shell. Run migrations against dev PostgreSQL, seed, typecheck, auth/denial tests and build. Block if Google credentials/approval unavailable; provide precise secure setup steps. Use evidence in TESTING.md and status. Do not advance without functional seeded auth.

### 2 — Stitch / visual design prompt

Design ATLAS as a credible, original minimalist campus operations product. Use the uniform neutral/accent design system in this pack with outstanding visual hierarchy, simple responsive layout, legible typography, keyboard focus and sensible spacing. Design signed-in shell, mobile schedule and wallet/coupon, desktop venue calendar/request, mobile vendor scanner/confirmation and errors, guest pass/gate scanner and desktop admin dashboard. Include loading/empty/offline/errors; no gradients, gratuitous badges, decorative AI cards, fake stats, copied Pearl branding or images. Use only fictional labeled example data. Export DESIGN.md, tokens, screen designs and artifacts if supported, with concise route/component map. This is design only; do not invent/backend endpoints or overwrite real functionality. Engineer reviews approved design and connects real data; if tool unavailable implement same direction directly.

### 3 — Venue requests and approval

Implement availability/calendar, capacity/equipment, scoped club request, purpose/headcount/requirements, admin approve/reject and history. Use server validation and timezone-aware [start,end) intervals. In PostgreSQL transaction serialize on venue row or exclusion constraint and recheck overlap, so two simultaneous approvals cannot both succeed. Handle pending versus confirmed accurately; require valid status transitions and audit events. Test overlap, partial/equal interval, adjacent slot, different venues, invalid time, permission denial, and two concurrent approval attempts on real PostgreSQL. Integrate real UI/API, demonstrate conflict; explain concurrency invariant; update docs/status and provide test evidence.

### 4 — Wallet, QR coupons and vendor redemption

Implement mock top-up, merchant/value selection, coupon issuance, QR rendering, vendor scan/manual fallback, verification/confirmation, redemption, ledger and history using contract invariants. Integer paise, idempotency, authoritative role/merchant checks, atomic sufficient funds and issuance, random opaque hashed secret; no logging/real payments. Review safe QR redisplay and expiration/refund semantics; defer automatic refund if not proven. Redeem transaction records value exactly once without second debit, prevent double settlement and replay. Test concurrent issuance above balance and concurrent redemption, expiry/forgery/replay/wrong vendor, IDOR, retries, idempotency keys and failure after commit. Test camera over HTTPS and manual fallback. Document actual test results, ledger invariants and limits; no fake metrics.

### 5 — Guests, attendance and admin

Implement synthetic guest registration, copyable invitation, QR pass, logistics and itinerary; separate pass verifier and gate scope. No real messaging. Unique/repeat-safe guest and attendee check-ins. Admin SQL aggregates of pending/approved bookings, redeemed value and unique check-ins; show last update, real chart/table, measured polling, explicit failure states. Verify guest permissions, invalid/expired pass, duplicate/concurrent scans, real totals changing, mobile/desktop states. Record metric definitions, data minimization and limitations. Connect whole baseline into a live demo.

### 6 — Independent reviewer (Claude or Gemini, read-only)

Act as a skeptical DADU judge and senior engineer. Read repository, brief, architecture, migrations/transactions, auth/session implementation, API/frontend integration, docs/tests. Do not edit, deploy or add dependencies. Return concrete findings with severity, exact file/line/component, reproduction or failing invariant, impact, minimal fix and verified vs suspected status. Look hard at SQL overlap races, wallet debits, QR replay, IDOR, role scope, Google identity linking, secrets, retry after commit, footfall metric definition, misleading status, accessibility and AI disclosure. Identify five fixes most worth time before Dec 28 and state what wasn't reviewed. Codex triages and implements verified fixes rather than accepting speculative refactors.

### 7 — Optional innovation with timebox

Read actual baseline test evidence and status. If any required feature is failing, fix it instead. Otherwise choose at most one or two high-value small ideas and estimate rubric benefit/man-hours/risk and testable acceptance. Prefer explainable deterministic venue matching and conflict-aware itinerary. No external LLM, complex scheduler, or overengineered services. Use actual data/assumptions labeled. Implement only after approval and only if safe; test integrated behavior. If deadline threatened, defer unfinished initiative without harming baseline and record why.

### 8 — Stability, deployment and submission

Freeze scope and run fresh setup/seed, lint, typecheck/build, unit/integration/E2E and real PostgreSQL concurrency tests. Test permission and mobile/desktop UX. Safe bounded local/demo load test only; report real numbers and limits, don't extrapolate to thousands of users. Verify candidate authorization and current $0 hosting before deployment; React to Vercel Hobby, Express to Render Free or approved alternative, PostgreSQL to chosen free provider. Verify public URL, TLS, browser auth, QR camera/manual fallback, migrations, seeded login, cross-role flows. If blocked or any cost nonzero, document and preserve local demo backup. Prepare architecture/schema diagram, one-page security/failure note, README/source/setup, true AI disclosure, final status, five-minute pitch and reproducible DEMO.md. Only claim things verified. No real data or payments.

### 9 — Mentor and interview prep

Explain actual finished code (not ideal spec) in plain language, then walk through existing files/SQL for overlapping approvals, concurrent wallet issuance, redemption, auth/authorization, guest check-in, dashboard metrics, hosting and failure handling. Ask the candidate to explain each invariant without reading a model answer. Correct misconceptions honestly, prepare likely judge questions, discuss actual AI contributions and human validation. Build five-minute demo: accepted booking then conflict rejection; mock top-up, coupon, vendor redeem then replay rejection; guest check-in then duplicate; updated admin dashboard; one tested innovation if present. Include live and local fallback. Explicitly disclose blocked/incomplete functionality instead of pretending. Never create fictional chat logs or test results.

## Starting point

Review the plan, then use Prompt 0. Supply final campus details incrementally. Do not hide planning contributions; a clean implementation chat and truthful existing planning disclosure is appropriate. Planning only: no repo, app code, cloud service, Stitch project, test or deployment created by this pack.
