---
trigger: always_on
---

# Universal Card & Editor Contract

All cards (`src/cards/`), badges (`src/badges/`), popups, and editors (`src/editors/`) must obey these invariants.

## 1. Popup & Dialog (`<m3e-dialog>` & `<m3e-sub-sheet>`)
- Always use `<m3e-dialog>` with `archetype="single"` (centered on desktop, bottom-sheet with reversible detents on mobile). Use `fullscreen` only for dedicated full-screen experiences. Never use `archetype="side-sheet"` or custom side drawers.
- **FORBIDDEN** in card CSS: overriding `max-height`, `border-radius`, `padding-top`, `margin-top`, `box-shadow`, or `position` on `<m3e-dialog>` or `.m3e-dialog-surface`.
- **Two-Phase Close Lifecycle (mandatory):** never unmount slotted content or clear state/subtitles when `open` becomes `false` — always wait for the `m3e-closed` / `m3e-sub-closed` event before resetting state.
- **Zero duplicate animations:** never add separate `opacity` fades on dialog children, never use non-uniform `scale(sx, sy)`, never use WAAPI `fill: 'forwards'` in cards, never add custom swipe-to-dismiss listeners or mutate `document.documentElement.style.overflow` / `document.body.style.overflow` outside `src/utils/scroll-lock.ts`.

## 2. Header (`<m3e-popup-header>`)
- Always use `<m3e-popup-header>`.
- On nested views or inline selectors (`Scenes`, `Presets`, `Sources`, etc.), **replace** the header with a single `<m3e-popup-header>` carrying `←` — never stack two header bars.
- Never duplicate a Power button in the header when the primary control is already a switch; never duplicate the title between header and body.
- Use Collapsing Large Top App Bar only on dedicated fullscreen popups (leaving the scroll container on `.m3e-dialog-surface.has-collapsing-header`).

## 3. Side-Panes & Scrollable Lists
- Use the native `side-pane` slot of `<m3e-dialog>` (handles `--m3e-side-pane-width`, ergonomic `520px` cap, rounded corners, and zero vertical divider).
- Every scrollable list inside a dialog or side-pane must use a constrained flex column (`display: flex; flex-direction: column; min-height: 0; overflow-y: auto;`) with header/filter bars at `flex: 0 0 auto` (delegating `overscroll-behavior: contain` to `.m3e-dialog-body` / `.sub-sheet-body`).

## 4. Primitive-First & Portal-Safety
- Always reuse shared primitives: `<m3e-confirm-dialog>` (never `window.confirm()`), `<m3e-slider>`, `<m3e-circular-progress>`, `<m3e-linear-progress>`, `<m3e-badge>`, `<m3e-checkbox>`, `<m3e-date-nav>`, `<m3e-dynamic-icon>`, `<m3e-option-selector>`, and `m3ePress`.
- **Portal-Safety:** any component using `ResizeObserver` or `IntersectionObserver` must re-attach it in `connectedCallback()` (not only `firstUpdated()`), because `<m3e-dialog>` portals nodes into `<home-assistant>`.
- All programmatic `.focus()` calls must pass `{ preventScroll: true }`.

## 5. Visual Editors (`src/editors/`)
- Place toggles with long labels on single full-width rows (`display: flex; justify-content: space-between; align-items: center`), with uniform vertical spacing.
- Complete IT/EN localization without redundant parenthetical explanations `(...)` in labels (put short hints in helper text when needed).
- Filter `Optional` toggles by real entity capabilities; show `Active/Inactive icon` controls only on binary entities.
