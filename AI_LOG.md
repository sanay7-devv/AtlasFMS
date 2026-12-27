# ATLAS design migration — AI log

## 27 Dec 2026 — Approved redesign and step 1 (tokens / fonts)

Candidate request:

> design-reference/ holds a Next.js 16 UI prototype (React 19, Tailwind 4, Base UI). Apply its design to my existing PERN project.
> Read first: app/globals.css, lib/design-tokens.ts, components/mascots, components/toon, components/ui, components/shell, components/screens, lib/router.tsx.
> Then inspect my project and give me a plan mapping each reference screen to my pages and APIs. Wait for my approval.
> Rules: Keep my architecture, routes, backend, auth and database. Do not add Next.js. Replace next/link, next/navigation and next/font with my router and self-hosted Baloo 2 and Nunito. If my Tailwind or component setup differs, explain the options before changing it. Treat lib/*-data.ts and lib/api.ts as mocks. Use them only to understand data shapes. Order: tokens and fonts, shared components, shell, then student, vendor, club. Admin screens and guest pass/schedule are missing from the reference. Build them last in the same design: approvals, overview, calendar, users, guests, check-in scanner, guest pass and schedule. After each step run the build, report gaps, and log the prompt and steps in AI_LOG.md.

Candidate approval:

> .Yes the plan sounds good. add all the screens and if not there then make it according to the theme of the zip and then also add it to the figma PearlOps orginal one and then create another page in it I want to edit things in it a little and you can continue the ui chnages till then. Tell me one thing which would be better ui wise for our project react + tailwind or css

Read project brief/pack/status and local extracted `design_reference/` source. The reference is a mock Next app; live ATLAS is Vite/React, TypeScript, Express/PostgreSQL with role-specific navigation and existing CSS. Recommendation: retain CSS and semantic tokens, no framework conversion or Next dependencies. Presentational adaptations only; no new server endpoints or mock live data. Figma reference concepts without existing API remain explicitly concept-only. Keep the professional theme, existing Festival/Professional identifiers, auth, role guards, route behavior and public invitation hash.

Step 1 implementation: `client/tokens.css` Festival palette, accessible semantic colors, 2px outlines, 3px offset card shadows, radius 12px; updated Festival description in `client/AppearanceSettings.tsx`. Professional theme unchanged. Build PASS, lint PASS, 17/17 units PASS, `npm run test:browser:ui-only` PASS (36 screen/theme cases, 260 layouts). This is fixture-fed UI testing, not a fresh PostgreSQL/real workflow gate. Baloo 2 and Nunito official repository download failed DNS (raw.githubusercontent.com:443); no local/cache copies found. Offline system typography remains temporarily, do not represent it as exact reference fonts. Step 1 color tokens complete, font assets blocked.

Figma design branch (native editable nodes, not an automatic image import): original file `88clUVhOImJVjhjtZNdvg2`; added page `28:58`, ATLAS - Toon Mela redesign. Original pages retained. Foundation `29:70`, 11 palette variables, 5 reusable control components. 62 screen drafts (30 operational + 32 additional; 17 concepts marked for unsupported scope), plus foundation. Node audit: 324 frames, 854 editable text nodes (Baloo 2: 205, Nunito: 649), 11 rectangles, 5 components, 225 instances, no raster flattening or recorded element overflow. Representative vendor scanner screenshot inspected. This is an editable source-informed draft collection, not a pixel-perfect import or proof of complete live implementation. No live data/API introduced for unsupported concepts. Link: https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2/PearlOps-%E2%80%94-Role---Workflow-Lab?node-id=28-58

No deployment, no GitHub write, no DB reset or schema changes. Prior full real local gate is historical until rerun after design migration. Local `git status` reports not a git repository in this accessible workspace; no commit made.

### Step 2 — shared controls (27 Dec 2026)

Added a shared `StatusBadge` (`client/ui.tsx`) and used it for booking, coupon and guest statuses; real server-derived labels unchanged, decorative icon hidden from assistive technologies. Festival-only quiet table/form surfaces, refined control radius/weight, disabled appearance retained and error outline improved. Existing Professional colors and all actions retained. `npm run build` PASS (95 modules; JS 396.75 kB / 130.56 kB gzip; CSS 20.20 kB / 4.71 kB gzip), `npm run lint` PASS, `npm run test:browser:ui-only` PASS (36 role/theme cases, 260 layout checks). No fresh DB assertions. Next: shell and role-specific surfaces, exact typography still blocked.

### Step 3 — shell / sign-in (27 Dec 2026)

Added candidate-supplied Patang mascot from the local reference (`client/Mascot.tsx`, no Next/alias dependency), decorative/hidden from assistive tech. Festival sign-in uses warm canvas, mascot and framed card; desktop role panel, blue selected navigation, three-item Festival role menus use mobile fixed bottom tabs with content padding/safe-area and scroll margin; six-item Admin navigation stays at the top on narrow screens to keep labels legible. Professional theme layout retained. Existing navigation items, typed page state, default pages, account identity, settings, sign-out, form/API behavior unchanged. Build PASS (96 modules, JS 398.32 kB / 130.95 kB gzip, CSS 22.12 kB / 5.03 kB gzip), lint PASS, fixture UI-only browser audit PASS 36 role/theme cases / 260 viewport layouts (320,390,768,1024,1440), including navigation and session recovery. No fresh real DB regression; physical mobile keyboard/camera unverified. Step 4 student-specific work next, followed by vendor, club, admin/gate/guest. Await local font asset supply and candidate Figma feedback, but no new approval needed for agreed existing operational UI work.


### Version 1 snapshot verification (27 Dec 2026)
Before further role-specific redesign, current step 3 code passed the full real local regression (11 commands; 17/17 units, 5/5 PostgreSQL integration, all four Chrome flows, 36 role/theme cases and 260 layout checks) and offline design build/check (120 layouts). The new branch workflow isolates remaining design work; no claim that fonts or later role layouts are complete.
