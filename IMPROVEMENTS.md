# ATLAS UI/UX Audit & Improvements (pre-rebrand audit)

Audited against the running app (`http://127.0.0.1:5173` + `npm run dev:api`) across desktop (`1440×900`) and mobile (`390×844`) viewports, both **Festival** and **Professional** themes, and role workspaces, alongside `client/` CSS and TSX source files.

---

## 1. Font Styles & Typography

- **Custom fonts are declared but never loaded (`0` web fonts loaded in `document.fonts`)**
  - `client/tokens.css` specifies `--font-ui: "Geist", ...`, `--font-mono: "Geist Mono", ...`, and Festival `--display: "Ranchers", "Impact", "Arial Black", "Segoe UI Black", var(--font-ui)`.
  - `index.html` has no `@font-face` rules, local font files, or font stylesheet links.
  - **Impact**: Body copy falls back to `Segoe UI` / `Segoe UI Variable`, and Festival headings (`h1`, `.brand`, `.appearance h2`) fall back to **`Impact`**, which renders cramped, blocky, and dated—especially on `.brand` (`23px`) next to the `P` mark and on multi-word headings like `Venue calendar` and `Fest overview`.
- **Hardcoded `monospace` instead of `--font-mono`**
  - `client/wallet.css` (`.coupon-dialog input`) sets `font-family: monospace;` instead of `var(--font-mono)`.
- **Ineffective intermediate font weights (`650`, `750`)**
  - `client/styles.css` uses `font-weight: 650` and `750` across labels, buttons, eyebrows, and `.brand`. System fallback fonts (`Segoe UI`, `Impact`) snap these to `400` or `700`, flattening the visual distinction between labels, body text, and headings.
- **Mixed heading font families in Festival mode**
  - `h1` uses `--display` (`Impact` fallback) and `.appearance h2` (`client/appearance.css`) also uses `--display`, whereas all page `h2` elements use `--font-ui` (`Segoe UI` fallback).
- **Overly tight letter-spacing on headings**
  - `client/styles.css` sets `letter-spacing: -.065em` on `.intro h1` and `-.035em` on `h1, h2` (`-1.47px` at `42px` in Professional mode), making `Segoe UI` headings look pinched.

---

## 2. Text Sizes & Visual Hierarchy

- **Flat `16px` base scale**
  - `client/styles.css` leaves `body` at `16px` (`line-height: 1.5`), whereas `client/design/preview.css` was tuned for `14px/1.55`.
  - Sidebar links, `<header>` role/user labels, table cells, panel copy, and buttons all sit at `16px`, while panel `h2`s are only `20px` (`1.25×` body), weakening hierarchy.
- **Undersized utility text**
  - `.eyebrow` (`11px`) and `.fine` (`12px`) are small for primary orientation labels (`CAMPUS FEST OPERATIONS`, `YOUR WORKSPACE`) and helper notes.
- **Inconsistent heading bottom spacing**
  - `h1` has `margin: 0 0 12px` and `.lead` has `margin: 0 0 28px`, while `.booking-heading` (`client/bookings.css`) has no bottom margin. Pages without a `.lead` subtitle (e.g., `Guests & logistics`, `My entry pass`) sit only `12px` above panels, whereas pages with `.lead` have a `28px` gap.

---

## 3. Header & Navigation / Sidebar

- **Empty, low-utility desktop `<header>`**
  - On desktop (`1440×900`), `<header>` is `81px` tall with plain `16px` muted role text (`Club organiser` / `Fest administrator`) on the far left, `Demo organiser` + `Sign out` on the far right, and ~900px of empty white space in between—no breadcrumb, fest title, or role badge.
- **Backwards mobile header & hidden username**
  - In `client/styles.css` (`@media(max-width:720px)`), `.account span { display: none }` hides the signed-in user's display name on mobile.
  - Because `<aside className="sidebar">` precedes `<div className="main-area">` in `client/main.tsx`, on mobile `<header>` (`Club organiser` + `Sign out`) renders **below** the brand and navigation bar.
- **`Settings` button looks out of place in `<nav>` and breaks mobile wrapping**
  - `<Appearance />` is rendered inside `<nav>` (`client/main.tsx`) with a bordered white box (`.appearance-trigger`), while sibling nav links have no border unless selected.
  - On mobile (`390×844`), `.sidebar nav > button { flex: 1 1 auto }` causes `Settings` to wrap onto its own row and stretch 100% across the screen, visually overpowering the navigation tabs.
- **Inconsistent brand markup on guest invitations**
  - `GuestInvitation` (`client/Attendance.tsx`) renders `<strong>PearlOps</strong>` instead of `<Brand />`, dropping the logo mark.

---

## 4. Alignment, Layout & Spacing

- **Sign-in split screen vertical imbalance**
  - On desktop (`1440×900`), `.intro` uses `justify-content: space-between`, pinning `<Brand />` to the top (`y: 72`) and pushing `CAMPUS FEST OPERATIONS / Make the fest work together.` to the bottom (`y: 557`), leaving ~440px of empty space in the middle while `.form-card` is vertically centered.
- **Double vertical spacing between stacked panels vs grids**
  - `.panel` has `margin: 0 0 20px` (`client/styles.css`), which stacks on top of `gap: 14px` in `.wallet-stack` (`client/wallet.css`), creating uneven `34px` gaps between stacked cards in `Wallet & coupons` vs `20px` horizontal gaps.
- **Unbalanced panel heights & empty-state sizing**
  - In `Venue approvals` and `Fest overview`, two-column `.booking-grid` / `.wallet-grid` panels sit side-by-side with mismatched heights and large empty space inside `.metric` cards (`168px` tall for a single `0`).
- **Left-aligned numeric table columns**
  - In `Fest overview` → `Merchant settlements` (`Merchant`, `Redeemed`, `Value`), numeric columns (`Redeemed`, `Value`) are left-aligned instead of right-aligned.
- **Orphan slot cell in `Venue calendar`**
  - The 3-column `.booking-slots` grid renders 8 time slots (`09:00–21:00`), leaving an empty 9th cell on the third row.
- **Developer/database phrasing exposed in UI**
  - `Overview` displays `23 Dec 2026 – 26 Dec 2026 (exclusive)` and `Induction prototype` in the sidebar footer.

---

## 5. CSS Cascade Bugs & Theme Inconsistencies

- **Dark grey border on `.primary` buttons**
  - `client/styles.css` defines `.primary { border: 1px solid var(--accent); }` early in the file, but overrides it near the bottom with `.primary, .secondary { border: 1px solid var(--border-strong); }`. Every `.primary` button (`Sign in`, `Submit request`, `Add mock funds`, `Done`) renders with a dark grey `var(--border-strong)` border instead of `var(--accent)`.
- **Half-applied Festival neo-brutalist styling**
  - In Festival mode, `.panel`, `.appearance` dialog, and `.sidebar nav > button.selected` get `2px solid var(--ink)` borders and `3px 3px 0 var(--ink)` shadows (`--lift`), while `.primary` buttons, `.secondary` buttons, inputs, selects, and `<details>` keep flat `1px` borders (except the `Done` button in `client/appearance.css`, which does apply `--lift`).
- **Wrong cursor & low contrast on disabled buttons**
  - `client/styles.css` sets `button:disabled { cursor: wait; opacity: .65; }`. A later rule overrides `cursor: not-allowed` only on `.primary:disabled, .secondary:disabled`, leaving disabled `.demo-users button` or other buttons with `cursor: wait`, and `opacity: .65` on teal `.primary` buttons washes out white text contrast.
- **Unformatted, duplicated `client/styles.css`**
  - `client/styles.css` is 34 long minified-like lines with duplicated/overridden selectors (`button:focus-visible` defined 3 times, `.content` `max-width` set to `1060px` then overridden to `1390px`, `.sidebar` background and border overridden at the bottom), making maintenance and debugging error-prone.

---

## Recommended Fix Order

1. **Load real fonts** (`Geist` / `Geist Mono` + a cleaner display font or properly loaded `Ranchers` via `@font-face` / local assets, or remove unavailable font names) and set a clean `14px`–`15px` typographic scale.
2. **Refactor `client/styles.css`** into clean, non-duplicated rules (fixing the `.primary` border override, disabled cursor/contrast, and `.panel` margin vs grid `gap`).
3. **Fix the shell layout**: move `Settings` to the bottom of the sidebar outside `<nav>`, improve `<header>` (breadcrumb/fest context + mobile ordering above nav), and align the sign-in `.intro` vertically.
4. **Unify Festival vs Professional polish**: make button/input borders, shadows (`--lift`), and empty/table alignments consistent across both themes.

---

## Implementation resolution - 26 Dec 2026

All five audit categories have been addressed in the live application. The original findings above are retained as the before-state, not as current defects.

| Audit area | Implemented resolution |
| --- | --- |
| Fonts and hierarchy | Removed unavailable Geist/Ranchers/Impact declarations; shared offline system-ui and ui-monospace stacks, standard weights, 15px body / 14px labels / 13px small text, responsive headings, restrained tracking, consistent section spacing. |
| Header and navigation | Shared logo, fest title, current section, signed-in role/name and account actions. Header above navigation on all widths. Settings is in the account header (rather than the suggested sidebar footer) so it remains close to Sign out and reachable on mobile. Workflow tabs remain role-specific. Guest invitation reuses Brand. |
| Alignment and spacing | Centred desktop sign-in intro; consistent panel gaps without doubled margins; smaller dashboard metrics and natural-height panels, right-aligned settlement numbers, eight time slots in even two/four-column layouts, full-width single admin calendar. |
| Copy | Actual opening and closing times in IST replace database-facing exclusive-date wording; removed prototype footer and redundant orientation copy. |
| Controls and themes | Consolidated formatted live CSS; accent-coloured primary borders, shared theme-specific surface/control borders and shadows, distinct selected state, visible focus, explicit disabled colours and not-allowed cursor; 44px controls and mobile form sizing. Exactly two existing themes. |

Verification: build/typecheck, lint, 17/17 unit tests; Chrome UI-only fixture run 36 role-screen/theme cases, 260 total layout checks at 320/390/768/1024/1440 CSS px, including account header ordering, workflow navigation, focus return, numeric alignment, sampled contrast ratios, overflow, targets and disabled styles. Generated 72 desktop/mobile screenshots in ignored `dist/ui-audit/`; representative screens inspected visually. Offline design preview passed 120 responsive checks. Actual Express/Chrome startup check passed 15 auth layouts, but real login returned the expected service-unavailable state with restricted-agent DB connectivity blocked. The candidate-terminal real local gate previously passed **before** the polish; fresh `npm run verify:local` is pending for the revised source. No business-rule/API/schema changes, deployment, new dependencies, or optional innovation.
