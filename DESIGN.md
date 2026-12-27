# Design System: ATLAS

Phase 2 design handoff — 23 Dec 2026. Original, operational, restrained and practical. The Stitch-oriented semantic design document follows the candidate's approved brief. No Stitch MCP capability was available; direct React designs are implemented in an isolated review entry instead. This is not a claim of functional venue, wallet, guest or dashboard modules.

## 1. Visual theme & atmosphere

Warm editorial neutrality, focused deep teal, crisp boundaries. A clear desk rather than a marketing landing page: density 6/10 (daily operations), variance 4/10 (asymmetric content widths where meaningful), motion 2/10 (restrained response). Prioritize available slots, amount, verified status, scope and next action. No decorative illustrations, images, gradients, badges or graphs where they add no useful information. The simple original P mark is internal identity, not Pearl or BITS branding.

The real sign-in screen is a split structure: clear project identity on muted neutral left, focused form on right. Signed-in workspace has desktop role sidebar and page heading, compact mobile top bar. Preserve authentic Phase 1 sign-in and session functionality; future domain views integrate actual server data.

## 2. Color palette & roles

| Name | Hex | Purpose |
|---|---|---|
| Warm paper | #F8F7F3 | Main canvas |
| White surface | #FFFFFF | Forms, primary panels |
| Soft sage | #EEF1EB | Navigation and subtle surfaces |
| Charcoal ink | #202C2A | Primary text |
| Muted gray-green | #586761 | Secondary labels, details |
| Quiet border | #D7DDD6 | Structural lines |
| Strong border | #AEBDB4 | Inputs and interactive outlines |
| Deep teal | #165B53 | Singular brand accent, primary action, selected slot |
| Teal hover | #10483F | Button hover |
| Teal wash | #E0EBE4 | Selected row, contextual summary |
| Success / soft | #25643E / #E8F2E9 | Verified, accepted |
| Warning / soft | #795313 / #F8EFDC | Pending, caution |
| Error / soft | #842C28 / #FCEBE8 | Rejected, invalid, failed |
| Focus | #B87818 | Visible keyboard focus |

Semantic colors are status feedback, not additional decorative accents. Text and labels communicate status independent of color. Reusable CSS custom properties in `client/tokens.css` (both functional foundation and preview import them).

## 3. Typography

UI: Geist if locally available, otherwise Segoe UI Variable, Segoe UI or system sans-serif. No remote font download required. Headings 27–39px clamp, 650–700 weight, restrained tight tracking. Section headings 19px; body 14–15px with 1.55 line height; metadata 12–13px. Use mono fallback or tabular numerals for timestamps and paise-derived values. No serif dashboards, pure black, ornamental type or artificial claims.

## 4. Components and behavior

- Primary button: dark teal fill, 5px radius, 44px minimum target; secondary white with strong border. Disabled state visibly distinct, not a fake action.
- Fields: label above, clear hint and inline validation; inputs/selects/textareas 44px minimum.
- Panels: 1px border, 8px radius, white surface. Avoid shadows or excessive rounding. Section spacing 16–24px.
- Calendar: distinct available/approved/selected slot with text; adjacent intervals visually separate; selected time and capacity repeat next to request. No implied approval.
- Wallet: one high-emphasis balance, controlled amount/merchant review, single-use coupon layout, manual fallback, history. No asset contains a valid QR.
- Scanner: dark camera area with corner guides, manual fallback, authoritative result and explicit confirmation. Invalid/expired/used/wrong scope/network failure refuse action. Preview shows examples, never accesses camera.
- Pass: visible alias, type, validity, itinerary/logistics and manual fallback; gate verification separate from coupons.
- Dashboard: real metric names, explicitly unavailable values until integrated. Table of labelled example pending requests; blank attendance trend until authoritative observations.
- Loading: proportionate skeleton blocks; empty state explains when data appears; offline/denied/error states state failure and do not imply successful mutation.

## 5. Layout & responsive rules

Grid-first, content max 1390px; 218px desktop sidebar (190px intermediate), 20–46px content sides, 12–24px pane gap. Venue uses wider calendar than form, schedule wider list than context. Management table and calendar collapse at narrower widths. Below 760px all content grids become single column, calendar days stack, metrics stack, management rows reflow with labels, sidebar gives way to compact header and review selector. No intentionally horizontal page scrolling. Touch targets 44px, form widths bounded, heading wraps safely. Check desktop 1440 and mobile 375/390.

## 6. Motion & interaction

Subtle 120–150ms transitions for buttons only, no perpetual animation on critical operations, no fake loaders or delayed interaction. Focus visible, keyboard-accessible native controls, labels, semantic headers, statuses and tables. Respect reduced motion. Fast response and status clarity matter more than decorative motion.

## 7. Anti-patterns

No neon or gradients, glass cards, giant badges, staged fake statistics, faux QR patterns, fabricated footage, copied logos, icons or illustrations that merely decorate, generic unlabelled mock content, hidden permission failures, false "success", or unneeded scrolling. No real names, emails, amounts or payment services. No generic CTA alternatives. No live claim for design fixtures.

## 8. Screen and integration map

Actual root: `client/main.tsx` (working Phase 1 auth shell), `client/styles.css`. The isolated prototype uses `design-preview.html` and `client/design/`; select a screen/state in its review bar. It uses local component state only and does not make API calls.

| Screen | Implemented design component | Planned real integration |
|---|---|---|
| Sign-in / role shell | Existing `client/main.tsx` plus shared tokens | Phase 1 API; browser smoke pending |
| Schedule | `attendee.tsx / Schedule` | Event data/attendee entry in Phases 3–5 |
| Wallet & coupons | `attendee.tsx / Wallet` | Phase 4 |
| Venue calendar/request | `venues.tsx / Venue` | Phase 3 |
| Vendor verification | `scanners.tsx / Vendor` | Phase 4 |
| Guest pass/gate | `scanners.tsx / Guest` | Phase 5 |
| Admin overview | `admin.tsx / Admin` | Phase 5 |
| Shared state and primitive designs | `components.tsx`, `preview.css` | Reuse and extract as real modules land |

The preview shell role selector is a design review control, never real role authorization. Example rows/amounts are explicitly synthetic, no verifiable pass/coupon, no actual camera, no live scores or dummy API endpoints. Future modules must connect real state and permissions and test behavior.

## 9. Local review & export

`npm run design:dev` serves the preview at http://127.0.0.1:5174/design-preview.html. `npm run design:build` creates a separate ignored output at `dist/design/` including standalone `preview-offline.html`; open that file without a server. Standard production build produces `dist/web` and excludes the design entry. This ensures example review screens do not become operational routes.

Review each screen at desktop/mobile and all global loading/empty/offline/denied/error states. Review date/venue selection, amount validation, sample coupon/guest scanner outcomes and navigation; no server changes. Preserve actual test evidence in TESTING.md.


### Review checkpoint

23 Dec: the standalone offline artifact was opened in native Chrome. All six screen types rendered on desktop; tested schedule day selection, venue slot/request preview, vendor failure/confirmation and guest/gate view switch. Error screen reviewed; schedule at 300% zoom (~420px equivalent) showed compact responsive layout. Full device matrix, exhaustive state/keyboard verification and actual live browser authentication remain pending. See TESTING.md for exact tests and boundaries.


## 10. Design exploration extension

Candidate requested broader iteration via Stitch and Figma. Existing semantic design baseline above remains unchanged until a direction is explicitly selected. See DESIGN_EXPLORATION.md for six alternative directions, their editable Figma review boards, the Stitch project and actual prompt, and evaluation criteria. No candidate approval of a replacement yet.


## 11. Candidate-approved theme requirement (24 Dec 2026)

The launch version must offer exactly two user-selectable Appearance settings:
- Festival (default for new users and first visit): original visual language inspired by the approved edition's fest theme, using its atmosphere and broadly compatible palette/typographic direction, not copied logos, artwork, characters, site layout or assets. Actual edition and visual reference not yet confirmed; no historical theme substituted as current.
- Professional: a refined option selected from the existing six design directions in DESIGN_EXPLORATION.md. Candidate selection pending.

Both share the same role-specific information architecture, components, layout, functionality, accessible status cues and server authorization. Only presentation tokens (surface, text, accent, border, type treatment, optional original decoration) differ. Primary tasks, visibility of available/approved slots, amounts, scan/manual actions and error states must remain legible in both. Restrict theme IDs to an explicit two-value allowlist, apply a sensible default on invalid or absent preference, persist locally per browser for initial demo (recommendation, account-level sync only if later expressly required). A single Appearance selection in Settings, not a theme builder; no system-auto or third selectable choice for v1. More themes may be added after launch without creating duplicated screen code.

Neither theme has been selected or implemented in production yet. Finalize both in the representative design views first, test contrast, focus, status differentiation, mobile and persistence (reload, invalid/missing preference, toggle both directions) before visual sign-off.
## 12. Proposed final design direction — 26 Dec 2026

Candidate explicitly chose Pearl 2026 design inspiration and imported Stitch Concept G into the role-workflow Figma lab. On visual review recommend using G's original Comic-Verse typography, warm cream surfaces, teal primary action, marigold highlights and restrained bold ink outline/shadow vocabulary as Festival default. Professional should derive from prior Warm Editorial A and existing neutral/deep-teal semantic CSS tokens. Candidate approval of this hybrid still pending. Use common components, roles/routes, actions, status labels, accessible semantic states and responsive layouts for both. Apply theme via semantic CSS variables (e.g. document data-theme = festival/professional, validated persisted preference; do not duplicate React screen implementations or change server behavior). Retain existing tested login and production shell until approved; design previews only.

Freeze role/navigation, shared component primitives, booking and redemption/check-in action order before Phase 3. Adapt G's dashboard art sparingly (only overview/welcome, rights-cleared and optimized; no copied Pearl branding). Prioritize operational content above hero, obvious pending approvals, concise labeled sidebar and role-specific mobile navigation, separate verification/confirmation, no offline authorization. Actual dates and counts must come from configured synthetic data, not inconsistent import labels. Fix multiline clipping identified in Figma mobile notices/settings. Visual polish (colors, type, panel styling, decoration and spacing) can continue after functional phases; layout changes require regression testing and deadline caution. Theme switch, contrast, keyboard, responsive and persistence tests remain unimplemented. See detailed proposed frame choices in DESIGN_EXPLORATION.md.

## 13. Hybrid review build · 26 Dec 2026

This section supersedes the initial preview descriptions for design review only. Candidate requested the working preview before deciding. The production app still uses the Phase 1 shell. The same React components render both appearances. Settings opens one native dialog, with a labelled radio group and a browser-local preference under `pearlops.appearance`. Only `festival` and `professional` are valid. An absent, invalid or unreadable value opens Festival. Unavailable storage permits a temporary change and displays a warning. Themes never grant roles, alter request state or navigate away.

| Token | Festival · G | Professional · A |
|---|---|---|
| Canvas / ink | #FFFDF4 / #18181B | #F7F6F1 / #202C2A |
| Action / highlight | #0F766E / #FBBF24 | #165B53 / #E0EBE4 |
| Framing | 2px ink, 3px offset | 1px light border, no shadow |
| Headings | Local Ranchers or condensed fallback (Impact on the checked Windows installation) | Shared UI sans |
| Focus | #5734BA | #854500 |

No imported artwork, external font downloads or replicated hero. The default preview opens the queue and unavailable metrics. Role navigation stays in a desktop sidebar or a bottom bar at 760px and below. Settings descriptions and notice blocks grow with content. The review toolbar is separate from role navigation and never ships in the application.

- Admin overview and Approvals share the two pending examples. Music rehearsal conflicts, Film screening is clear. Selecting a request exposes venue, IST slot, headcount, capacity and requirements. Rejection needs a reason. Changing requests clears previous inputs. Review outcomes do not modify the list.
- Organiser sees the calendar, labelled availability, capacity, equipment and request form. The attendee uses Schedule, Wallet and Pass. An active coupon opens directly from Schedule or Wallet in a dialog above mobile navigation.
- Vendor has Scan and stall History. Guest gets pass and logistics. Gate staff have their own Check-in view. Manual examples and selectable outcomes demonstrate confirmation and refusal. There are no working tokens, camera requests, network calls, authorization or database writes.
- `client/appearance.ts`, `client/AppearanceSettings.tsx`, `client/appearance.css` and `client/tokens.css` contain shared appearance logic and styling. Only `client/design/preview.tsx` activates these modes today. The six original review groups now have ten selectable views. Live shell adoption and domain work require sign-off.

## 14. Candidate approval and live adoption · 26 Dec 2026

Candidate approved the working G/A preview for continued development. Requested a deliberate, original interface without a generic AI-generated look and deferred fine layout revisions until the last phase. Operational screens remain task-focused, using real data, restrained decoration, consistent spacing, legible status labels and accessible controls. Exactly two selectable themes in the live Settings dialog; Festival default and Professional alternative. Phase 3 adds the live calendar/request and admin review/history UI under the existing authenticated shell. Shared palette and appearance preference code reused. No changes to authorization based on theme. Full visual polish will follow working baseline and regression testing.

## 15. Live Phase 4 role workflows - 26 Dec 2026

Attendee Wallet opens on login with available mock balance, issue and top-up forms, active coupons, native QR dialog and ledger/past coupons. Vendor opens Verify coupon; local camera, image upload or manual code leads to read-only merchant/value/expiry review, separate confirm, explicit blocked and uncertain states, receipt and scoped redemption history. Shared existing shell, tokens and Settings; Festival and Professional only. No unrelated decorative panels, fake sales or additional themes. The new workflow awaits real browser mobile verification; visual spacing/layout polish remains intentionally deferred.


## 16. Phase 5 live workflows - 26 Dec 2026

Admin guest form/list and private copyable invitation; public guest itinerary and QR pass; attendee My entry pass with refreshed checked-in state; gate QR/manual review, explicit confirm and scoped history; admin Fest overview (actual bookings, redeemed value, unique accepted check-ins and ledger-derived merchant table, recent audit). Shared shell and two theme tokens retained, no fake charts. Dashboard shows timestamp, visible polling and stale-data notice. Physical device, final layout polish and actual Phase 5 browser verification remain pending.

## 17. Live UX audit resolution - 26 Dec 2026

The approved Festival/Professional identities are preserved. The live shell now has a useful global header with shared brand, fest/section and visible account identity, Settings and Sign out; below it are role-specific navigation and page content. Mobile navigation follows the header, without Settings taking an entire navigation row. Offline system fonts replace undeclared custom font families, shared mono is used for codes, base 15px / label 14px / small 13px, responsive headings, readable focus and disabled states. Festival uses more pronounced outlines and elevation; Professional remains flat and restrained. Control border, primary accent, gaps and 44px target size are shared; sign-in, dashboard/settlement alignment, calendar grid and guest branding now consistent. Distinct visual themes only, no workflow permission or domain changes. The standalone offline design preview still passes its responsive tests; it is a design artifact, not proof of real-data operation. Current live UI-only matrix and real startup checks passed; fresh candidate database-backed regression still required.
