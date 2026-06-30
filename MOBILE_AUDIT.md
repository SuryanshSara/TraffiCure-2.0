# TraffiCure — Mobile Responsiveness Audit

**Date:** 30 June 2026  
**Scope:** index.html, rmi.html, why-us.html, blog.html + style.css  
**Test viewports:** 375px (iPhone SE/13 mini), 390px (iPhone 14), 412px (Pixel 7), 480px, 768px (iPad), 1024px (iPad Pro)

---

## Current breakpoint map

| Breakpoint | Where | What it does |
|---|---|---|
| **≤ 980px** | index.html | White rail → full-width; two-column layouts collapse; fusion-dash, scenario overlays hidden; persona/proof panels fill width |
| **≤ 900px** | style.css, rmi, why-us, blog | Feature grid → 1-col; comparison table cells shrink; stat grids → 1-col; blog grid → 1-col; stacking-card effect disabled |
| **≤ 880px** | index.html | Analysis panel and message feed hidden |
| **≤ 760px** | index.html | Ticks readout hidden; sections repadded to 24px; `.doors` → 1-col |
| **≤ 700px** | index.html, style.css, all pages | Brand logo shrinks; Dashboard launcher repositioned; orb nav shrinks |
| **≤ 640px** | rmi, why-us | CTA band stacks vertically |
| **≤ 620px** | index.html | Visibility bar and road legend hidden |

**Missing:** No breakpoint below 620px. Phones at 375–412px have no dedicated treatment.

---

## Issues found

### CRITICAL — Will break or overflow on phones

**C1 · Hero `white-space:nowrap` overflow (index.html)**  
`h1 .row { display:block; white-space:nowrap; }` — "A living digital twin" and "of every road you run." will not wrap. At 375px with left/right padding, the text overflows the viewport. The `clamp(42px, 5.8vw, 86px)` floor of 42px is fine font-size-wise, but the non-wrapping constraint creates horizontal scroll.

**C2 · Gap dialogue box width on non-rail flow (index.html)**  
`.gap-dlg .dlg { width:min(460px, 40vw) }` — at 375px, `40vw = 150px`. Although the `.story .sec .dlg` override sets `width:100%`, any JS-driven rendering before the rail opens could show the 150px width. Safe if the rail is always open before THE GAP, but fragile.

**C3 · Comparison table horizontal overflow (style.css)**  
`.cmp-table` has no horizontal scroll wrapper. On a phone viewport, the table columns compress to unreadable widths. `.cmp-wrap { overflow-x:auto }` exists but the internal padding of 28px per cell prevents sufficient compression.

**C4 · Feature card min-height (style.css)**  
`.feature { min-height:500px }` drops to `480px` at ≤900px but never goes lower. On a phone, a 480px card with a 3D flip is extremely tall — nearly the full viewport. Touch interaction for the flip is also unreliable.

**C5 · KPI/hex grids at sub-980px (index.html)**  
`.hx-kpis { grid-template-columns:repeat(3,1fr) }` and persona panels are set to `width:100%` at ≤980px but the 3-column KPI grid at 375px produces ~110px columns — cramped with 22px numbers.

**C6 · Alert card `white-space:nowrap` (index.html)**  
`.al-name { white-space:nowrap; overflow:hidden; text-overflow:ellipsis }` — safe with ellipsis, but `.al-delay` is `flex:0 0 auto` which means it always renders at full width. At narrow viewports the name truncates aggressively to just a few characters.

### HIGH — Visual degradation but usable

**H1 · Proof maps grid stays 2-col on phones (index.html)**  
`.proof-maps` goes from 3-col to 2-col at ≤980px but never collapses to 1-col. At 375px, each map card is ~170px wide with 12px gap — barely legible Leaflet tiles. The city name truncates.

**H2 · `.doors` cards aspect-ratio on narrow phones (index.html)**  
`.door { aspect-ratio:1/1 }` at 375px - 48px padding = 327px square. Works but very tall — three stacked squares = ~1000px of scrolling.

**H3 · Persona tabs horizontal overflow (index.html)**  
`.aud-tabs { display:flex; gap:9px; flex-wrap:wrap }` — wrapping is enabled but each tab has `padding:9px 16px` and 14px font. Three tabs ("Police", "Government", "Enterprise") at 375px could wrap to 2 lines, leaving one orphan tab alone on line 2.

**H4 · `text-stroke` on hero italic at small sizes (index.html)**  
`h1 em { -webkit-text-stroke:2.5px var(--ink) }` — at 42px font-size (the clamp floor), a 2.5px stroke eats ~12% of the character width. Reduces legibility, especially on low-DPI screens.

**H5 · Badge horizontal overflow on phones (index.html)**  
`.gmaps-badge` has `gap:13px`, Google Maps logo SVG, a "POWERED BY" label, and a vertical divider — total min-width is ~240px. At 375px - 48px padding = 327px available. Tight but should fit. If padding increases or viewport shrinks to 360px, overflow begins.

**H6 · Blog post grid stays 1-col but post thumbnails are 150px fixed height (blog.html)**  
Fine on phones but could be taller for visual impact.

**H7 · `cmp-table` cell padding is 14px at ≤900px (style.css)**  
Still generous at phone widths. Could reduce to 8px horizontally on small screens.

### MEDIUM — Polish and UX improvements

**M1 · No `prefers-color-scheme` handling**  
All four pages are hard-coded dark/light. Not a responsiveness issue per se, but related to the mobile experience since most mobile users toggle system dark mode.

**M2 · Touch target sizes**  
Several interactive elements are below the 44×44px minimum recommended by Apple and the 48dp recommended by Material:
- `.pill` buttons: 8px vertical padding = ~30px tall
- `.nav-ring a` at ≤700px: `padding:8px 10px` = ~28px
- `.qs-row` question suggestions: `padding:13px 18px` = adequate
- `.dash-menu a`: `padding:13px 22px` = adequate

**M3 · No `safe-area-inset` for notch/Dynamic Island phones**  
Fixed elements (`.dash-launch`, `.brand`, `.status`, `#visBar`) don't account for `env(safe-area-inset-top/bottom)`. On iPhone 14 Pro+ with Dynamic Island, the brand logo will sit behind the notch.

**M4 · Scroll sections `min-height:75vh` on small phones**  
At 667px viewport height (iPhone SE), 75vh = 500px per section. With shorter content sections (like WHY NOW), this creates large empty gaps.

**M5 · `vh` vs `svh` inconsistency**  
index.html uses both `100vh` and `100svh`. On mobile Safari, `100vh` includes the URL bar height, causing content to be cut off. Should standardize on `svh` (small viewport height) or `dvh` (dynamic viewport height) throughout.

**M6 · No horizontal scroll indicator for comparison table**  
Even though `.cmp-wrap` has `overflow-x:auto`, users on mobile won't know the table is scrollable without a visual hint (shadow, arrow, or gradient fade on the right edge).

---

## Recommended fix file

A `responsive-fixes.css` file has been generated alongside this audit. It addresses all Critical and High issues and most Medium issues. It should be loaded **after** the existing `style.css` and the inline `<style>` block in index.html.

For rmi.html, why-us.html, and blog.html, the shared dashboard/nav fixes and safe-area-inset fixes apply via the same file.

### Summary of fixes applied

| Issue | Fix |
|---|---|
| C1 | Allow hero `h1 .row` to wrap on small screens |
| C2 | Force gap dialogue full-width below 760px |
| C3 | Reduce comparison table cell padding, make text smaller |
| C4 | Reduce feature card `min-height` on mobile; disable flip |
| C5 | KPI grids collapse to 2-col below 480px |
| C6 | Alert card name gets more room, delay badge shrinks |
| H1 | Proof maps → 1-col below 480px |
| H2 | Remove aspect-ratio:1/1 on doors below 480px |
| H3 | Persona tabs get smaller text/padding on phones |
| H4 | Reduce text-stroke to 1.5px below 760px |
| H5 | Badge wraps/shrinks gracefully |
| H7 | Tighter table cells on phones |
| M2 | Min touch targets increased to 44px |
| M3 | Safe-area-inset padding on fixed elements |
| M4 | Reduce section min-height on small phones |
| M5 | Normalize vh → svh where possible |
