# ATLAS (originally PearlOps) — Design exploration checkpoint

23 Dec 2026 | Phase 2 extension requested by candidate. Preserve the existing baseline React preview, production shell and backend. No approved winner yet. No public deployment or visibility changes.

## Review links

- Figma draft: https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN
- Google Stitch project: https://stitch.google.com/projects/1304592239006223759 (PearlOps Festival Admin Explorations)

Figma has 6 original comparison boards × 3 editable screen designs = 18 mockups. Each board has admin overview, venue calendar/request, and mobile wallet/coupon. The same fictional requirements and example data are used. Figma native frames, text, color variables, and reusable primary-action components/instances were authored with Codex using Figma MCP; these are not screenshot imports. Desktop concepts are 1120×744 review frames; mobile is 390×744. Stitch was separately given a six-concept 1440px desktop admin brief in the signed-in browser, using the available generation interface rather than an unexposed API. No paid upgrade authorized or initiated. These are independent explorations; not falsely described as Stitch-to-Figma imports.

## Compare the six directions

| Board | Visual / structural concept | Strength | Limitation / next refinement |
|---|---|---|---|
| [A — Warm Editorial](https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN?node-id=3-12) | Warm off-white, deep teal, persistent side nav, overview-first, balance-first mobile | Most aligned with approved baseline; clear and coherent | Large unused dashboard area with sparse example content; active coupon should be quicker to access |
| [B — Operations Desk](https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN?node-id=3-209) | Blue-gray, compact top nav, request queue first, metrics rail, transaction-first wallet | Strong queue and wider calendar | Top nav may become crowded as modules grow; coupon below ledger is suboptimal in a stall queue |
| [C — Midnight Console](https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN?node-id=3-391) | Dark charcoal, muted teal, side nav, queue and rail, coupon-first mobile | Distinctive night-time look; coupon prominent | Outdoor daylight readability and dark-theme contrast need physical testing; optional mode more appropriate |
| [D — Festival Studio](https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN?node-id=4-21) | Warm sand and terracotta, Outfit type, top nav, coupon-first mobile | More festival character and quick coupon access | Warm accent may be confused with error signals if not separated carefully |
| [E — Swiss Grid](https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN?node-id=4-202) | Rectilinear neutral, green accent, sidebar, form-first venue, ledger-first mobile | Clear information and disciplined structure | Feels more austere; form-first is less intuitive for availability-first workflows |
| [F — Quiet Fintech](https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN?node-id=4-401) | Sage, softly rounded, task-first queue, form-first booking, balance-first wallet | Calm, trustworthy wallet; consistent theme | Softer panel styling may be less efficient for dense operations; calendar should lead form |

Initial recommendation (design judgment, not measured usability): A as coherent baseline; borrow B's approval prioritization and D's coupon-first mobile structure, while keeping a single visual identity. Do not select mixed unrelated palettes per role. Candidate chooses one direction or requests a refinement after reviewing Stitch and Figma. No numerical UX scores claimed.

## Controlled comparison and refinement

Evaluation weights: usability/navigation 25; visual quality 20; mobile responsiveness 20; operational efficiency 15; originality 10; feasibility 10. Final shortlist should be compared on actual representative tasks (find available slot, review pending request, show active coupon), accessibility, desktop/mobile and consistency. Pick the final style before changing the production frontend. Screens in this draft are static comparison concepts, not full feature specifications: top-up form, validation, real scanner and all error/permission variants remain in the existing baseline or future domain designs; no real QR code or live statistics.

## Actual Stitch prompt submitted in browser

> Create a new original PearlOps design exploration project. Generate six materially distinct high-fidelity desktop web app concepts of the SAME campus festival admin overview, in separate named screens A–F: warm editorial teal sidebar; efficient blue-gray top-navigation operations desk; premium dark muted teal; lively warm terracotta festival studio; precise light Swiss-style green grid; calm sage fintech workspace. Use genuinely different navigation, spacing, layout and priority, not just recolors. Fictional Demo Fest, 28–30 Dec 2026, Hyderabad. Approved bookings, pending approvals, redeemed sales and unique check-ins metrics must display unavailable (—), never invented stats. Two labeled illustrative requests: Music rehearsal / Rhythm Collective / Auditorium A / 28 Dec 10:30–12:00; Film screening / Frame Society / Seminar Hall / 29 Dec 15:00–16:30. Readable queue with review action, empty attendance trend, explicit preview notice. Original identity, one muted accent each, neutral base, sans-serif, no gradients, copied branding or decoration. 1440px desktop. No real data, backend, live actions, or paid upgrades.

## Verification

Figma returned 18 screen IDs, dimensions, editable text and frame counts, instance counts and intended font families (Geist, IBM Plex Sans, Outfit). All six board screenshots visually reviewed: readable structure, no obvious clipping or overlaps at board-review scale, synthetic/empty metric state. No live React/browser tests rerun in this extension because application source is untouched. Full fidelity, accessibility/contrast, device and actual behavior testing must follow selection. Stitch generated six named desktop admin concepts. All six actual frame documents and the fit-all canvas screenshot were observed after generation. Each frame contained the four required metric labels, unavailable dash values, both example request names, preview text and attendance section. Board-scale comparison only; detailed individual visual, contrast and interaction checks are pending. No live functionality or independent UX testing claimed.

## Revised direction from candidate (24 Dec 2026)

Two launch themes only: a fest-inspired default (actual festival edition/theme reference still needed) and a Professional alternative chosen from the six existing concepts. The six existing boards remain comparison candidates, not six shipped themes. Preserve a common React component structure and use semantic CSS tokens, not separate implementations. Both must retain readable operations and scanner states. Candidate approval of the precise professional direction and fest visual inspiration is pending. All screens remain fictional until real domain integration.
## Role and workflow lab, 24–26 Dec 2026

- Candidate requested Pearl 2026 Comic-Verse inspiration and iteration of navigation, placement of controls, admin management, attendee wallet and vendor scanning, not just colors.
- [Role & Workflow Lab, Page 1](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=0-1): 31 editable mockups across 11 comparison boards, authored with Figma MCP on 24 Dec. Shared semantic color variables with two modes and reusable native action components. Nine 1120x740 desktop and twenty-two 390x820 mobile screens.
- [Candidate-imported Stitch Concept G (full dashboard, Page 2)](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=7-2266). The candidate imported this in Figma themselves. On 26 Dec, inspected the specified workspace node 7:2300, full parent dashboard 7:2266, page inventories, and all 11 role-workflow board renders. Only one imported dashboard was present on Page 2 at inspection. Do not treat it as a complete app specification. Prior 12-screen Stitch generation request was submitted but not independently verified after computer use stopped; no additional Stitch screens claimed.

### Proposed selection (requires candidate approval)

| Role / module | Reference | Proposed direction |
|---|---|---|
| Festival visual identity | [G full dashboard](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=7-2266) | Warm cream, teal CTAs, marigold highlights, strong ink outline, restrained offset shadows, expressive display headings; compact optional original art on welcome/overview only. |
| Professional | [Earlier A, Warm Editorial](https://www.figma.com/design/Rggh0ZvfH3oLeyn6n1dViN?node-id=3-12) and existing client/tokens.css | Existing neutral/deep-teal theme is closest to A, already implemented as baseline style (theme switch not implemented). |
| Admin overview | [01](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=2-27) A with B/C priorities | Persistent labeled sidebar, compact metrics, pending requests given primary position, management shortcuts; retain G's card/illustration language without large hero. |
| Review approvals | [02](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=2-263) A + C | Queue/detail split with conflict/venue time context, separate explicit approve/reject, rejection reason. On narrow screens stack or navigate to detail. |
| Organiser | [03](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=2-487) A | Calendar first, venue/capacity/equipment and selected slot alongside details; stack on mobile. |
| Attendee schedule/wallet | [04a](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-19) A + B shortcut; [04b](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-157) A/B | Persistent mobile bottom navigation, visible active coupon action, balance and issue/top-up, activity below. Pass only if supported by role entitlement. |
| Vendor | [05 Scan](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-296), [Review](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-378), [Deny](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-473) | A camera-first plus manual fallback; separate explicit confirmation with amount, merchant, expiry. Denial state has no actionable confirmation. History scoped to stall. |
| Guest and gate | [06a](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-557) A; [06b](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-629) | Pass-first logistics; separate check-in verification and confirmation / denial, assigned gate and no money actions. |
| Settings | [07](https://www.figma.com/design/88clUVhOImJVjhjtZNdvg2?node-id=3-712) | Exactly Festival default and Professional alternative; one UI architecture. |

### Specific review findings

G's cream / teal / marigold comic-panel treatment is distinctive, and its four unavailable metric cards and two sample booking rows are appropriate. Actual screenshot shows conflicting fictional dates: header says 22–25 Feb 2027, main banner says 28–30 Dec 2026. Use one configured synthetic fest/date range from backend, never copy either as real Pearl dates. The four-item top navigation (Overview, Pro-Shows & Stages, Club Queue, Attendance) is too incomplete for required fest operations. Large 300px hero pushes the queue down; make it a compact optional overview panel. Simplify heavy shadows and descriptive copy, especially on operational pages. Reuse only original, rights-cleared illustration assets if desired; placeholder illustrations and mock data do not imply working features. Keep clear semantic labels for success/warning/denial instead of theme decoration.

Page 1's comparisons show concrete task hierarchies, but screenshot review revealed wrapping/text encroachment on some multline notices and settings descriptions under swatches. Fix with true content-driven height and padding, responsive layout and labels (e.g. 44px practical mobile targets). Board renders are not validated final screens or measured task usability. Desktop sidebar on mobile must collapse, and any presented "disabled" button must actually be non-interactive. Preserve explicit loading, empty, expired, wrong-stall, used/replay, offline, network-unknown and permission states. No backend changes or new phase gate tests.

Freeze navigation, role scope, core interaction flow, responsive component structure and semantic tokens now; leave fine visual style/illustrations/spacing for later polish. A redesign near release is technically possible but changes to navigation, button sequence and role workflows create considerable reimplementation and regression risk. Two CSS token themes should not duplicate React screen code. See IMPLEMENTATION_STATUS.md and DESIGN.md. The recommendation is not a candidate approval and neither imported layout nor mockup is a functioning app.

## Consolidated preview · 26 Dec 2026

The candidate specified G + A and the role shortlist above, then requested a working preview before deciding. The comparison is available in one React build. Run `npm run design:build` and open `dist/design/preview-offline.html`. Use Settings to compare the same screen with its state preserved. Use Screen to try a different role and State for unavailable conditions. The top review strip is for this exercise only.

The preview uses G's ink framing, teal actions and marigold highlights without the illustrated banner. Warm Editorial uses its quiet paper and sage hierarchy. The live application remains unchanged. Design sign-off is pending. See DESIGN.md §13 and TESTING.md for scope and evidence.
