---
name: material-3-expressive
description: >-
  Authoritative design and engineering guide for building faithful Google Material 3 Expressive
  (2025/2026) and Google Home–native Home Assistant Lovelace custom cards in TypeScript + Lit,
  fully integrated with Nerwyn/material-you-utilities (card_type, contrast, color scheme).
  Use this skill whenever designing, creating, styling, or reviewing any M3 Expressive card,
  control, token, or animation in this repository.
---

# Material 3 Expressive for Home Assistant (Lovelace + Lit)

This skill enforces strict visual, behavioral, and architectural fidelity to **Google Material 3 Expressive** (m3.material.io, 2025 spec) and **Google Home Android**, while delegating all dynamic color generation, contrast scaling, and card surface variants to **`Nerwyn/material-you-utilities`**.

For the complete list of CSS tokens exposed by `material-you-utilities` and Material You Theme, read [material-you-utilities-tokens.md](./references/material-you-utilities-tokens.md).

---

## 0. MANDATORY Pre-Design & Pre-Implementation Checklist (NEVER SKIP)

Before writing or modifying **any** card, popup, sheet, or control in this repository, verify every single item below:

1. **Full `Nerwyn/material-you-utilities` `card_type` Compatibility (Dashboard Cards):**
   - Always include `m3eBaseStyles` (`src/styles/m3e-tokens.ts`) and wrap the root in `<ha-card>`.
   - **NEVER** override `background`, `box-shadow: none`, `border: 0`, or `border-radius` on a dashboard `<ha-card>` — let `--ha-card-background`, `--ha-card-box-shadow`, `--ha-card-border-width`, `--ha-card-border-color`, and `--ha-card-border-radius` flow untouched so `elevated`, `filled`, `outlined`, and `transparent` modes work automatically.
   - **Explicit Exceptions:** Badges (`m3e-status-badge`) do not need card elevation/outlines; child cards rendered *inside* popups (`m3e-popup-card`, `m3e-light-group-card`, `power_strip` popup) intentionally override `--ha-card-background` to `surface-container-high` (`filled`, no border/shadow) for contrast against the popup `surface`.
2. **Universal Tactile Press-Rebound & M3 Expressive Springs:**
   - Every interactive `<ha-card>` MUST implement `.is-pressed` (`--m3e-press-scale-tile: 0.965` on 6-col tiles; `.is-wide-card` with `--m3e-press-scale-card: 0.978` on 12-col wide cards), ignoring nested interactive buttons/sliders/touchpads.
   - Always use the shared motion tokens from `m3eBaseStyles` (`--m3e-spring-spatial-fast`, `--m3e-spring-spatial-default`, `--m3e-spring-bouncy`, `--m3e-spring-effects-fast`, `--m3e-spring-effects-default`). Never duplicate spring keyframes/variables locally.
3. **Universal Dialog & Mobile Bottom-Sheet Shell + Android/Companion Back-Gesture Lifecycle (ZERO EXCEPTIONS):**
   - **Applies to EVERY modal `<dialog>`** across dashboard cards, reusable popup sub-components (e.g. `<m3e-media-popup>`), source/cast/mode selector dialogs, and inline sheets inside dialogs.
   - **Why this is critical:** On Android / Home Assistant Companion App, the system Back gesture triggers `popstate` (navigating to the previous Lovelace view) and detaches the view into Lovelace's DOM cache. Any `<dialog open>` not governed by `dialog-motion.ts` loses its top-layer while retaining the `open` attribute and `_popupOpen = true`, reappearing as a zombie overlay at the bottom of the viewport and blocking future opens.
   - **NEVER** call raw `dialog.showModal()`, raw `dialog.close()`, `animateDialogOpen()`, or `animateDialogClose()` directly outside `src/utils/dialog-motion.ts`.
   - Always import and include **`m3eDialogStyles`** (`src/styles/m3e-tokens.ts`) with `class="m3e-dialog ..."` on `<dialog>` and `class="m3e-dialog-surface ..."` on the surface wrapper, paired with **`openModalDialog` / `closeModalDialog` / `forceCloseDialog`** (`src/utils/dialog-motion.ts`) and **`guardDialogTouchMove`** (`src/utils/scroll-lock.ts`).
   - **5 Mandatory Lifecycle Invariants for EVERY Popup/Sub-Component:**
     1. **Self-heal on open:** Before early-returning when `_popupOpen`/`_open` is `true`, verify `dialog.open && dialog.matches(':modal')`. If it is NOT truly modal, reset state to `false` and reopen cleanly.
     2. **Mandatory `disconnectedCallback()` teardown:** Every component owning a `<dialog>` MUST call `forceCloseDialog(dialog, surface, resetState)` in `disconnectedCallback()`. Every host card embedding a popup sub-component (such as `<m3e-media-popup>`) MUST also expose/call `forceClose()` on that child in its own `disconnectedCallback()`.
     3. **Synchronous `forceCloseDialog` before `hass-more-info` or navigation:** NEVER call async `closeModalDialog` (`window.history.back()`) right before dispatching `hass-more-info` or navigating; ALWAYS call `forceCloseDialog` so the history sentinel is stripped synchronously without racing HA's router or native dialog.
     4. **Reset ALL nested/inline sheet states on close & force-reset:** Any sub-sheet inside a modal dialog (`_castSheetOpen`, `_activeSheet`, `_scenesSheetOpen`, `_remoteSelectorSheet`, etc.) MUST be reset to closed (and call `clearSubSheet`) inside BOTH `onForceReset` and `closeModalDialog`'s `onDone` callback.
     5. **Sub-Popup Back-Gesture Hierarchy (LIFO — NEVER Close Parent):** Every sub-popup / inline sheet opened inside a parent modal `<dialog>` MUST register a LIFO history sentinel via `pushSubSheet` / `popSubSheet` / `clearSubSheet` (`src/utils/dialog-motion.ts`) and intercept `<dialog @cancel>` so System Back or `Escape` closes **only** the topmost sub-popup and returns to the parent popup.
     6. **Sub-Popup Independent Viewport Height (NEVER Constrained by Parent Surface):** NEVER mount a sub-popup backdrop/sheet inside the parent `.dialog-surface` (whose `height`, `overflow`, and `clip-path` would cap the sub-popup to the parent's height). ALWAYS render sub-popup overlays as direct siblings of `.dialog-surface` inside `<dialog>` with `position: fixed; inset: 0;` so the sub-popup can freely exceed the parent popup's height up to `85dvh`–`100dvh` of the viewport.
     7. **Pre-release grep gate:** Before finishing any card/popup task, verify zero occurrences of `.showModal(`, `animateDialogOpen(`, or `animateDialogClose(` exist anywhere in `src/` outside `src/utils/dialog-motion.ts`.
     8. **Never Open `<dialog>` in `pointerup` (Ghost Backdrop-Click Rule):** Always open modal dialogs from `@click` (using `_suppressNextClick` after pointer drag/swipe), NEVER directly inside `pointerup`/`touchend` (where the browser's delayed synthetic `click` lands on the newly opened `<dialog>` backdrop and closes it immediately on mobile). `openModalDialog` also enforces a 320ms capture-phase backdrop ghost-click guard.
     9. **Native HA Dialog Handoff (`handoffToNativeDialog`):** When opening `hass-more-info` or any native Home Assistant dialog from inside an open M3E `<dialog>`, ALWAYS use `handoffToNativeDialog()` (`src/utils/dialog-motion.ts`) — which synchronously tears down the `<dialog>` and active sub-sheets via `replaceState` (NEVER `closeModalDialog()` / `window.history.back()`) and defers `dispatchEvent('hass-more-info')` to `requestAnimationFrame` so Chromium's `CloseWatcher` and HA's `makeDialogManager` history stack never collide and close both dialogs.
   - On mobile (`≤600px`), **EVERY popup across ALL cards and reusable modal components** (not only `m3e-popup-card` — including `m3e-status-card`, `m3e-light-card`, `m3e-light-group-card`, `m3e-toggle-card`, `m3e-assist-card`, `m3e-remote-card`, `m3e-media-popup`, and any future modal dialog) MUST dock cleanly to the bottom edge (`28px 28px 0 0` top corners, `100vw`, `env(safe-area-inset-bottom)`), and allow seamless expansion up to **`100dvh`** when content reaches full viewport height:
     - **Chromium/WebView Rounded-Corner Scroll-Clipping Rule (MANDATORY):** NEVER place permanent `will-change: transform` or `transform: translateZ(0)` on an `overflow-y: auto` surface that also has `border-radius`, and NEVER duplicate `border-radius` / `overflow: hidden` on the outer `<dialog>`. Always apply `isolation: isolate` + `clip-path: inset(0 round ...)` on the dialog surface (or inherit `m3eDialogStyles`) so scrolling never bleeds sharp square corners at any height below full screen.
     - **Universal Fullscreen Sheet & Android Status Bar Sync (ALL Popups):** NEVER cap a mobile dialog below `100dvh` (`max-height: 100dvh`) unless explicitly requested. Because every dialog uses `openModalDialog` (`src/utils/dialog-motion.ts`), its built-in `ResizeObserver` automatically detects when **any** mobile sheet reaches full height (`rect.height >= vh - 2`), toggles `.is-fullscreen-sheet` on `<dialog>` (every dialog MUST style `.is-fullscreen-sheet` to set `border-radius: 0; clip-path: none; padding-top: calc(... + env(safe-area-inset-top, 0px));`), and syncs `<meta name="theme-color">` + `--app-header-background-color` + Companion App `externalBus` `theme-update`, restoring the original theme on close.
   - **Unified First-Level Popup Header Grammar (ZERO EXCEPTIONS on standard surfaces):**
      - Layout: `display: flex; align-items: center; gap: 12px;`.
      - **Left:** Bare, unhighlighted `×` close button (`44px × 44px`, `background: transparent`, `border-radius: 9999px`, hover `color-mix(in srgb, currentColor 8%, transparent)`, active `scale(0.92)` — **NO** circular surface background fill).
      - **Middle (`flex: 1 1 auto; min-width: 0`):** Left-aligned title + optional subtitle (`20px`, `font-weight: 500`, `line-height: 24px`, single-line ellipsis; subtitle `12px`, `font-weight: 500`, `color: var(--md-sys-color-on-surface-variant)`, `opacity: 0.85`). No artificial right spacer when there is no right action.
      - **Right:** Optional bare `transparent` icon button (e.g., history, info, refresh — temporary in-place `.is-success`/`.is-error` feedback fills revert to `transparent`) or primary header switch/power toggle.
      - **Circular Tinted Close Button — Explicit High-Contrast Exception ONLY:** A circular scrim background fill behind `×` (and matching header icon buttons) is **ONLY** permitted on full-bleed / variable-contrast overlay surfaces such as full-bleed map popups (`m3e-people-card`) and full-bleed photo/media cast preview popups (`m3e-gallery-card`) where legibility over arbitrary artwork or map tiles requires a scrim pill. **NEVER** add a filled circle behind `×` on standard tonal `surface` popups.
      - **Top Drag Handle (`36px × 4px` pill) — Selectors & Sub-Menus ONLY, and ALWAYS Functional:** **NEVER** render a top drag handle on first-level popups (e.g., light, toggle, status, transit, train, alarm, timer, media player). Reserve the top drag handle exclusively for **option selectors and sub-menu bottom sheets**, and ALWAYS wire it with `startSheetDrag` (`src/utils/sheet-drag.ts`) for real 1:1 drag-to-dismiss + spring snap-back + tap-to-dismiss.
      - **No Sub-Card Wrapping for Stop/Timeline Popups (MANDATORY):** NEVER wrap a popup's primary stop list or route timeline (e.g. `m3e-transit-card`, `m3e-train-card`) inside a nested tonal sub-card container (`surface-container-high` rounded box). Render stop timelines directly on the popup surface with a Google Maps–style thick left rail, crisp circular vehicle badge, and **no horizontal row dividers**. Reserve stacked tonal sub-cards exclusively for multi-section settings/control popups (such as `m3e-plant-popup`).
4. **HA Design System Colors, Contrast (`-1.0` to `+1.0`) & Zero Fake Effects:**
   - Strictly pair `--md-sys-color-*` background and foreground roles (`surface*` ↔ `on-surface*`, `primary-container` ↔ `on-primary-container`, etc.). Never hardcode hex colors without a token first, never use `backdrop-filter: blur(...)` or glassmorphism.
5. **Performance & Zero-Lag Gates:**
   - Implement a strict `shouldUpdate(changedProps)` Hass Gate on every card so unrelated `hass` ticks never trigger Lit re-renders.
   - Pause forwarding `hass` updates to child cards during dialog close animations (`_isClosing`) so exit transitions stay locked at 60/120fps.
6. **Native-First Design, HA Settings Integration & Lightweight Efficiency (ZERO BLOAT):**
   - **Both** dashboard/popup M3 Expressive UI **and** Home Assistant card configuration / settings UIs MUST be as native as possible while staying lightweight and fast:
     - **Dashboard & Popups:** Reuse HA's `<ha-card>`, `<ha-icon>`, `<ha-state-icon>`, `material-you-utilities` `--md-sys-color-*` / `--md-sys-motion-*` / `--md-sys-shape-corner-*` tokens, and `card_type` — zero external UI libraries, zero runtime color generators, strict `shouldUpdate` gates.
     - **Card Configuration / Settings Editors:** Build exclusively with HA's native editor primitives (`<ha-form>`, `<ha-expansion-panel outlined>`, `<ha-sortable handle-selector=".drag-handle">`, `<ha-button>`, `<ha-icon-button>`, `<ha-state-icon>`, `<ha-icon>`). **NEVER** hand-roll custom numbered badges, raw `↑`/`↓`/`×` text buttons, hardcoded `#4285f4` pills, or custom `rgba(...)` dividers when native HA components and theme variables (`--ha-border-radius-lg`, `--outline-color`, `--divider-color`, `--card-background-color`, `--secondary-background-color`, `--primary-text-color`, `--secondary-text-color`, `--primary-color`, `--error-color`) exist.
   - Provide `getStubConfig()` and panelized `getConfigForm()` / custom editor (`Content` / `Entities`, `Interactions`, `Appearance` / `Features`; `name: ''` + `flatten: true` on `expandable` groups; lazy-render expanded list item `<ha-form>` only).
   - Localize all user-facing strings via `src/utils/i18n.ts` / `getLocale(this.hass)` (EN default, IT when `hass.language` starts with `'it'`).
7. **Home Assistant "By entity" Community Suggestions (`getEntitySuggestion`):**
   - Every entity-bound card or badge registered in `src/index.ts` (`window.customCards` / `window.customBadges`) MUST define **`getEntitySuggestion(hass, entityId)`** (HA 2026.6+) scoped strictly to the domains/attributes it genuinely supports (e.g. `light`, light groups via `attributes.entity_id`, `climate`, `media_player`, numeric `sensor`, etc.), returning `{ config }` (or an array of `{ config, label }`) or `null` for unsupported entities. Pure container cards (like `m3e-popup-card`) intentionally omit it to keep the picker clean.
8. **Intrinsic Card Sizing & Wrapper Compatibility (Simple Swipe Card, HA Sections, Stacks — MANDATORY):**
   - **`getCardSize()` accuracy:** MUST return `Math.ceil(realRenderedHeightPx / 50)` (e.g. `4` for a ~180–200px thermostat/media player card, `2` for a ~64–92px pill/bar/glance card, `5–6` for history/remote cards). Never under-report `getCardSize()` or wrapper cards like Simple Swipe Card will clip the bottom half of the card.
   - **`getGridOptions()` for HA Sections:** Always return `rows: 'auto'` paired with a truthful `min_rows` matching the card's minimum intrinsic height (never declare a fixed `rows` smaller than the content).
   - **`:host` & `<ha-card>` intrinsic height:** `:host` MUST use `display: block; height: auto;` and `<ha-card>` MUST use `height: auto; min-height: 100%;` (enforced in `m3eBaseStyles`). NEVER put `height: 100%` or fixed `max-height` on `:host` or `<ha-card>`, which breaks intrinsic height measurement inside wrapper cards.
   - **Stable first-render height (before `hass` / offline):** Every card MUST render its full intrinsic height (or an equivalent `min-height` on `<ha-card>`, e.g. `min-height: 180px` on `m3e-thermostat-card`) on the very first `render()` even before `this.hass` or entity state arrives, because swipe/carousel wrappers measure child height immediately on mount.
   - **No margin collapse leakage:** Never put outer vertical margins (`margin-top` / `margin-bottom`) on the first or last child inside `<ha-card>` that could escape the box model; always use internal `padding` on `<ha-card>` / flex `gap`.
9. **Unified Option Selectors (`<m3e-option-selector>` — MANDATORY for ALL Lists, Popups & Submenus):**
   - **NEVER** hand-roll custom compact option rows, chip lists, or legacy radio/check lists for any option selector (Fan speed, Preset, Swing, Scenes, Media/Remote Sources, Assist Modes, `input_select`/`select`, or any future submenu/popup). ALWAYS use **`<m3e-option-selector>`** (`src/components/m3e-option-selector.ts`).
   - **Container & Sheet Header Geometry:** Centered **functional** top drag handle pill (`36px × 4px`, wired to `startSheetDrag` for 1:1 drag-to-dismiss & tap-to-dismiss) + header with `chevron-down` button on the left and title beside it (`sheetTitle` + `@m3e-close`), vertical option stack (`gap: 10px`), airy sub-cards (`min-height: 66px` desktop / `64px` mobile, `padding: 12px 22px` desktop / `10px 20px` mobile).
   - **Two Strict Visual Variants:**
     - **Variant A — `standard` (DEFAULT for ALL selectors: Fan speed, Preset, Swing, Scenes, Media/Remote Sources, Assist, Generic `select`):** Left-aligned text label + right-aligned Material 3 Radio Button (empty ring when inactive, outer ring + inner dot when active). Inactive: `border-radius: 16px`, `var(--md-sys-color-surface-container-high)`. Active: full pill (`border-radius: calc(height / 2)` = `33px`/`32px`), dynamic HA tonal container (`--md-sys-color-secondary-container` / `--md-sys-color-primary-container` + matching `on-*-container`).
     - **Variant B — `climate` (EXCLUSIVE to Climate `hvac_modes`):** Leading mode icon (`heat` waves, `cool` snowflake, `off` power, `auto` circled A, `fan_only` blades, `dry` droplet) + label + trailing checkmark `✓` visible ONLY on active option. Inactive: `border-radius: 16px`, neutral surface, no checkmark. Active: full pill (`calc(height / 2)`), trailing `✓`, and dynamic semantic HA climate colors (`--state-climate-*-color` mixed with `--md-sys-color-surface-container-high` / `--md-sys-color-on-surface` or `--md-sys-color-primary-container` — zero hardcoded contrast-breaking colors).
   - **Mandatory Morphing Animation:** Every selection change MUST morph `border-radius` (`16px ↔ calc(height / 2)`), `background-color`, `color`, and indicator state (`radio` dot / `✓`) synchronized with **`320ms cubic-bezier(0.2, 0, 0, 1)`**.
   - **Responsive Adaptation:** Reuses the universal mobile bottom-sheet / desktop modal shell (`m3eDialogStyles` / `openModalDialog`) so selectors scale cleanly from compact mobile viewports to desktop without clipping.
10. **Truthful Pending Feedback via `<m3e-loading-indicator>` & `PendingActionController` (ZERO FAKE OPTIMISTIC STATE):**
    - **NEVER** fake an optimistic ON/OFF toggle state and later revert it when a slow Zigbee/Wi-Fi/Cloud/Media/Remote integration lags.
    - Every stateful asynchronous action (`toggle`, `turn_on`/`turn_off`, `power`, `play`/`pause`, `mute`, `shuffle`, `repeat`, `select_source`, `select_option`, `climate` mode/preset/fan/swing, `counter` step/reset, `power_strip` outlet, Docker actions) MUST use **`PendingActionController`** (`src/utils/pending-action.ts`) + **`<m3e-loading-indicator>`** (`src/components/m3e-loading-indicator.ts`, authentic M3 Expressive 7-shape morphing indicator):
      - **Anti-flicker delay (`150ms`):** Fast local integrations (`< 150ms`) transition directly into the real state morph with zero loading flash.
      - **Truthful confirmation:** While waiting (`150ms` → HA state change), replace the control's icon with `<m3e-loading-indicator>` (`size="20"`–`"28"`, `variant="default"` inside buttons/tiles, `variant="contained"` over surfaces) and trigger the real state-change morph ONLY when `hass.states` confirms the update.
      - **Safety timeout (`6000ms`):** Automatically clears if the device is unreachable so indicators never stick.
      - **Stateless actions** (`scene.turn_on`, `button.press`, `script.*`): use `triggerStateless(key, 650)` for a brief tactile confirmation pulse.
      - **Intentional Exclusions:** NEVER show loading indicators during continuous 1:1 pointer dragging (sliders, dials, scrubbers) or rapid-fire directional remote keys (touchpad swipes, `Back`, `Home`, `Vol +`/`−`).
      - **Hass Gate:** Always include `changedProps.has(PENDING_PROP)` in `shouldUpdate(changedProps)` on every card using `PendingActionController`.
11. **Slider Commit-on-Release & 10s Optimistic Hold (ALL Sliders, Volume Pills, Scrubbers, Thresholds):**
    - **NEVER** fire Home Assistant service calls (`volume_set`, `set_value`, `set_cover_position`, `set_percentage`, `turn_on`, `media_seek`) during `pointermove` / dragging. Keep dragging 100% local and 60fps.
    - Dispatch the service call **ONLY on release (`pointerup`)** (or `keydown`), and hold the released position optimistically for **`10000ms`** (`10s`) — clearing the hold early as soon as `hass.states` confirms the updated attribute/state from its pre-release baseline, and always clearing timers in `disconnectedCallback()`. This prevents volume/number/seek/brightness sliders from snapping back to the old value on slow integrations.

---

## 1. Non-Negotiable Visual Principles

1. **Zero Gloss / Zero Liquid Glass / Zero Fake Effects:**
   - NEVER use `backdrop-filter: blur(...)`, glassmorphism, translucent gradients, specular highlights, neon glows, or fake 3D bevels.
   - Surfaces are strictly **opaque tonal layers** (`--md-sys-color-surface-container-*`, `--md-sys-color-primary-container`, etc.).
2. **Respect `card_type` from `material-you-utilities`:**
   - Every card root MUST use `<ha-card>` and inherit `--ha-card-background`, `--ha-card-box-shadow`, `--ha-card-border-width`, and `--ha-card-border-color`.
   - NEVER hardcode a `1px solid` border or a custom `box-shadow` on a card container; let `material-you-utilities` control whether cards are `elevated`, `filled`, `outlined`, or `transparent`.
3. **Domain-Specific Cards (No One-Size-Fits-All):**
   - Each Home Assistant domain gets bespoke ergonomics inspired by Google Home Android (e.g., full-tile drag-to-dim slider for lights, artwork + wavy/expressive progress for media players, tactile dial/steppers for climate).
4. **Guaranteed Accessibility Across All Contrast Levels (`-1.0` to `+1.0`):**
   - Always pair background and foreground roles strictly:
     - `surface*` ↔ `on-surface` / `on-surface-variant`
     - `primary` ↔ `on-primary`
     - `primary-container` ↔ `on-primary-container`
     - `secondary-container` ↔ `on-secondary-container`
     - `tertiary-container` ↔ `on-tertiary-container`
   - Never hardcode hex colors or opacity-hacked text colors that break under Medium/High contrast (`contrast > 0`).
5. **MAX PRIORITY — Strict Cross-Card Visual & Spatial Consistency:**
   - Every card and popup in this suite MUST share the exact same spatial grammar, geometry, typography, and control placement as existing sibling cards (check `m3e-light-card`, `m3e-status-card`, `m3e-toggle-card`, `m3e-glance-card`, `m3e-people-card` before designing or modifying any UI).
   - **Popup Header Order & Drag Handle Rule (MANDATORY):** Always place the **bare, unhighlighted `×` Close button on the top-left** (`background: transparent`, NO circular fill except on full-bleed map/media scrims like `m3e-people-card` and `m3e-gallery-card`), the **left-aligned Title + Subtitle in the middle** (`flex: 1 1 auto; min-width: 0;`), and any **Power / On-Off toggle or bare action button on the top-right** (matching `m3e-light-card`, `m3e-status-card`, `m3e-toggle-card`, and Google Home). Never invert left/right control placement, and **NEVER** put a top drag handle on first-level popups (reserve functional `startSheetDrag` handles exclusively for selectors and sub-menu sheets).
   - **Shared Design Language:** Mirror corner radii (`28px` default / `9999px` pill), spacing, icon badge dimensions (`46px` Glance/People circles, `22–24px` icons), and M3 Expressive motion curves across all cards.
   - **Standard Tile Internal Spacing (MANDATORY — Google Home Proportions):**
     - Standard 6-column tiles (`Light`, `Status`, `Toggle`, `Scene`, `Light Group` header): `padding: 12px 12px 12px 14px`, `gap: 10px` (compact variant: `padding: 8px 10px 8px 12px`, `gap: 8px`).
     - Leading icon: `24px × 24px` snug against the left edge (`14px` inset); trailing chevron: `18px × 18px` (`12px` right inset, `margin-inline-start: -8px` to reclaim the SVG's built-in left optical padding without shifting the chevron).
     - Tile title: `14.5px` / `line-height: 18px`, `font-weight: 600`, **2-line clamp** (`display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word;`) so longer Italian names (`Temperatura`, `Illuminazione`, `Termometro cameretta`, `Growlight`) never truncate prematurely on 2-column mobile grids.
     - Tile subtitle: `13px` / `line-height: 17px`, single-line ellipsis, `tabular-nums`.
   - **Uniform Tactile Press-Rebound Physics (MANDATORY on ALL interactive cards, small and large):**
     - Every interactive `<ha-card>` (both 6-column tiles AND 12-column wide cards such as `Thermostat`, `Media Player`, `Media Bar`, `Light Group`, `Assist`) MUST implement spring press-rebound via `.is-pressed` (`@pointerdown` ignoring nested `button`/`[role="slider"]`/`hui-card-features`, cleared on `pointerup`/`pointerleave`/`pointercancel`).
     - Shared tokens in `m3eBaseStyles` (`src/styles/m3e-tokens.ts`):
       - Half-width tiles (`6 cols`): `transform: scale(var(--m3e-press-scale-tile, 0.965))` with `transition: transform var(--m3e-spring-spatial-fast)`.
       - Full-width / wide cards (`12 cols`, marked with `.is-wide-card`): `transform: scale(var(--m3e-press-scale-card, 0.978))` with `transition: transform var(--m3e-spring-spatial-fast)`.
     - Never leave a large interactive card static on press while smaller sibling tiles bounce.
   - **Native-First HA Settings & GUI Editors (MANDATORY on ALL cards & badges):**
     - Every card/badge editor MUST feel 100% native to Home Assistant's Settings & Dashboard Editor while remaining lightweight and fast.
     - Organize settings into HA's native `<ha-expansion-panel outlined>` hierarchy (e.g. **Content** `mdi:text-short`, **Entities** `mdi:format-list-bulleted`, **Interactions** `mdi:gesture-tap`, **Appearance** `mdi:palette-outline`, **Features** `mdi:list-box`).
     - For multi-item lists, ALWAYS use `<ha-sortable handle-selector=".drag-handle">` + `<ha-state-icon>` / `<ha-icon>` + `<ha-icon-button>` (expand/collapse + `mdi:delete-outline`) + `<ha-button appearance="filled" size="small">` — NEVER hand-roll numbered colored circles, raw `↑`/`↓`/`×` buttons, or custom hardcoded-color pill buttons.
     - Style editor surfaces strictly with HA's native CSS tokens (`--ha-border-radius-lg`, `--outline-color`, `--divider-color`, `--card-background-color`, `--secondary-background-color`, `--primary-text-color`, `--secondary-text-color`, `--primary-color`, `--error-color`) and lazy-render `<ha-form>` only for the currently expanded item.
     - Single-entity tile cards/badges MUST use HA's native `entity_name` selector (Composed/Custom), `hide_state` toggle, and `ui_state_content` selector.
     - Never dump flat ungrouped fields in `getConfigForm()` when more than 2–3 options exist; group secondary fields with `type: 'expandable', name: '', flatten: true`.
   - **Automatic Localization (`src/utils/i18n.ts`):**
     - Use English when `hass.language` is English (default), and Italian when `hass.language` starts with `'it'`. Never mix hardcoded IT and EN strings in the same popup or card.

---

## 2. Color System Integration (`material-you-utilities`)

`Nerwyn/material-you-utilities` runs `@material/material-color-utilities` (`spec: 2025` by default) and injects all 52 `--md-sys-color-*` tokens as **HEX strings** (NOT RGB triplets) onto the document/theme root.

- **Off / Inactive card surface:** Inherits `var(--ha-card-background, var(--md-sys-color-surface-container-low))`.
- **On / Active state (e.g., Light ON):**
  - Uses tonal container fill (`var(--md-sys-color-primary-container)` or light-color-harmonized container when `use_light_color` is enabled) with `var(--md-sys-color-on-primary-container)` for primary text/icon and `var(--md-sys-color-primary)` for the active slider track/accent.
  - When a card is **filled by an active slider track** (Google Home pill tile):
    - Inactive track surface = `var(--ha-card-background, var(--md-sys-color-surface-container-highest))` (or `var(--md-sys-color-surface-container-high)` when on).
    - Active fill track = `var(--md-sys-color-primary-container)` (soft, readable behind title/subtitle!) with `var(--md-sys-color-primary)` handle/indicator, OR for standard M3 Expressive separate track: `var(--md-sys-color-primary)` active track + `var(--md-sys-color-secondary-container)` inactive track.
- **State Layers (Hover / Focus / Press):**
  - Apply via a `::before` / overlay layer using `color-mix(in srgb, currentColor 8%, transparent)` on hover and `10%–12%` on focus/press. Never change the whole card's opacity.

---

## 3. M3 Expressive Motion Physics (Springs)

Material 3 Expressive separates motion into **Spatial** (position, size, scale, border-radius — allows playful overshoot) and **Effects** (color, background, opacity — critically damped, zero overshoot).

Always reference the theme's `--md-sys-motion-*` tokens first, with accurate CSS `linear()` spring fallbacks:

| Token | Physics (`damping`, `stiffness`) | CSS Fallback | Use For |
| :--- | :--- | :--- | :--- |
| `--md-sys-motion-expressive-spatial-fast` | `ζ=0.6`, `k=1400` | `350ms linear(0, 0.232 6.8%, 0.789 20.6%, 1.045 33.7%, 1.09 42.3%, 1.023 58.6%, 0.992 73.1%, 1.002 88.2%, 1)` | Toggle icon morph, handle width squeeze, press feedback |
| `--md-sys-motion-expressive-spatial-default` | `ζ=0.8`, `k=380` | `500ms linear(0, 0.14 6.5%, 0.52 17.5%, 0.85 30.8%, 1.01 46.8%, 1.03 56.5%, 1.005 74.2%, 1)` | Card shape morphing (off ↔ on), expanding sections, slider snap |
| `--md-sys-motion-expressive-effects-fast` | `ζ=1.0`, `k=3800` | `150ms cubic-bezier(0.2, 0, 0, 1)` | State layer opacity, color shift on press |
| `--md-sys-motion-expressive-effects-default` | `ζ=1.0`, `k=1600` | `250ms cubic-bezier(0.2, 0, 0, 1)` | Surface/text color transitions on state change |

**Rule:** During active pointer dragging (e.g., sliding brightness), **disable spatial transition** on the fill width (`transition: none`) so the slider tracks the finger at 1:1 60/120fps, then re-enable the expressive spatial spring on release or external state update.

---

## 4. Shape System & Shape Morphing

Use the official M3 Expressive corner scale (referencing `--md-sys-shape-corner-*` tokens with px fallbacks):

- `none`: `0px`
- `extra-small`: `4px`
- `small`: `8px`
- `medium`: `12px`
- `large`: `16px`
- `large-increased`: `20px`
- `extra-large`: `28px` (default resting card radius for Google Home–style expressive tiles)
- `full`: `9999px` (pills, circular icon containers, slider handles)

**Expressive Shape Morphing patterns:**
- **Google Home Light Tile (Compact Horizontal Pill):**
  - `min-height: 84px`, `border-radius: var(--ha-card-border-radius, 28px)`.
  - **NO handle bar, NO stop dot, NO icon box behind the lightbulb.** Just a clean bare lightbulb icon + title + `On • XX%` (or `Off`).
  - **Clipped Flat-Edge Fill:** A sharp vertical rectangle (`border-radius: 0`, clipped by the card's `28px` radius) splits the tile cleanly between active tonal fill (left) and muted inactive track (right). Text & icon remain high-contrast across both sides.
  - **Gestures:** Tap = toggle, horizontal drag (≥ `8px`) = dim brightness, long-press (`450ms`) = open Full Light Control Popup via Container Transform.
- **Google Home Light Control Popup (Vertical Clipped-Fill Capsule):**
  - **ON state:** Vertical full-pill capsule (`border-radius: 9999px` / `50%` of width), solid active fill rising from bottom with flat top edge, muted tinted track (`color-mix` ~20–25%), anchored sun icon at bottom center with pixel-exact dual-contrast clipping (`clip-path`) as fill crosses it.
  - **Dragging Tooltip:** Floating pill (`border-radius: 9999px`) on the left tracking the fill top edge (`84%`, `47%`), fading/scaling out on release.
  - **OFF state Shape Morph:** Capsule morphs via bouncy spring (`MediumBouncy`, low stiffness) from full pill (`9999px`) → rounded rectangle (`28px`) with subtle scale reduction and neutral `var(--md-sys-color-surface-container-highest)` fill; readout changes to `Off`.
  - **Morphing Color/Temp Swatches:** Unselected = perfect circles (`50%`); selected = squircle (`16px`) via spatial spring, with NO outer border ring.
- **Google Home Status Tile → Modular Expanded Control (`m3e-status-card`):**
  - **Shape Coding Golden Rule:**
    - Active / Primary Control = **Full Pill** (`border-radius: 9999px`) + tonal primary container fill (`var(--md-sys-color-primary-container)`).
    - Inactive / Secondary Action / Info = **Rounded Rectangle** (`border-radius: 20px–28px`) + neutral `var(--ha-card-background)` / `var(--md-sys-color-surface-container-high)`.
  - **Dashboard Tile:** Horizontal pill (`min-height: 84px`), 3-level hierarchy (status icon left, title + subtitle center, chevron `>` right when popup is enabled). Supports custom `icon_active` / `icon_inactive` and custom `active_states`. Press flattens (`scale(0.97)`) and springs back.
  - **Expanded Popup (Hero Top + Modular Trait Stack Bottom):**
    1. `sensor`: Passive thick-ring status circle (icon + state) + read-only `24px` telemetry pill(s).
    2. `climate`: Interactive 270° circular dial with ambient temp marker, target thumb that **morphs from dot → elongated radial pill and thickens the arc while dragging**, superscript `.5` readout (`11⁵`), inline `−`/`+` buttons, mode pill opening an inline **"Select a mode"** bottom sheet (Heat warm terracotta / Cool slate blue / Off neutral), and grouped telemetry card.
    3. `remote`: Vertical split rocker pill (Volume +/-) + horizontal split pills (`Unmute | Mute`, `On | Off`) + transport row + `CH` rocker + `Source` card.
    4. `media`: `28px` media card (artwork backdrop or neutral idle) + full-pill clipped horizontal volume slider + full-pill primary action (`Stop casting`) + `20px` secondary action cards.
- **Native Home Assistant GUI Editors:**
  - Every card MUST implement `static getStubConfig(hass)` and `static getConfigForm()` so users can add and configure it entirely via Home Assistant's visual Dashboard Editor with zero manual YAML.
- **Standard M3 Expressive Sliders (for non-light controls like volume/media/etc.):**
  - Segmented track with rounded outer corners (`12px`), `2px` inner corners facing a `4px × 44px` vertical capsule handle (narrowing on drag) and a `4px` stop indicator dot at the inactive end.
- **Material Design 3 Filled Text Fields (MANDATORY for ALL text/date inputs):**
  - **Shape:** `border-radius: 4px 4px 0 0` (`--md-sys-shape-corner-extra-small` top, `0` bottom) — **NEVER** pill-shaped or 4-sided outlined unless explicitly using the outlined variant.
  - **Container:** `var(--md-sys-color-surface-container-highest)` with **NO** 4-sided border.
  - **Active Indicator (bottom line):** `border-bottom: 1px solid var(--md-sys-color-on-surface-variant)` at rest; `2px solid var(--md-sys-color-primary)` on `:focus-within` / `:focus`.
  - **Typography & Sizing:** `min-height: 56px`, floating/top label (`12px`, `var(--md-sys-color-on-surface-variant)` at rest, `var(--md-sys-color-primary)` on focus) + `16px` input text (`var(--md-sys-color-on-surface)`), `caret-color: var(--md-sys-color-primary)`.

### 4.1 Universal M3 Expressive Component Primitives & Tactile Press (MANDATORY)

All recurring official M3 / M3E UI components live in **`src/styles/m3e-primitives.ts`** (composed automatically into `m3eBaseStyles` in `src/styles/m3e-tokens.ts`). **ALWAYS** reuse these shared classes instead of writing per-card CSS copies, so future visual or animation fixes apply repo-wide from one file. Pair interactive controls with `@pointerdown=${m3ePress}` (or `triggerM3EPress`) from `src/utils/m3e-press.ts`.

- **Universal Tactile Press (`src/utils/m3e-press.ts`):**
  - Pointer Events (`pointerdown`, `pointerup`, `pointerleave`, `pointercancel`), zero Lit re-renders, Shadow DOM native.
  - Enforces a **`120ms` minimum press duration** on quick taps (`pointerup`) so corner morphing and ripple expansion stay fluid instead of snapping abruptly; cancels immediately on `pointerleave` / `pointercancel`.
  - Spawns `.m3e-ripple` anchored at `(e.clientX - rect.left, e.clientY - rect.top)` with diameter `2 * hypot(...)`, expanding in `240ms cubic-bezier(0.2, 0, 0, 1)` (`background: currentColor; opacity: 0.12`), persisting while held, and fading out in `180ms`.

**Official Primitive Families (`src/styles/m3e-primitives.ts`):**
1. **Connected Button Group (`.m3e-connected-group` / `.m3e-connected-btn`, optional `.is-vertical`):**
   - For all adjacent horizontal or vertical groups (`D/W/M/3M/Y`, Counter `Decrement/Reset/Increment`, Volume Rocker `.is-vertical`, Remote Nav/Transport, Segmented On/Off).
   - `display: flex; gap: 2px;`, **zero `transform: scale(...)`**, **FORBIDDEN** fused containers with `border-top` / `border-right` dividers.
   - Outer corners locked via `--m3e-connected-outer-radius` (set to exact half-height horizontal / half-width vertical — never `9999px` next to `8px`, to avoid CSS proportional radius clamping); `.is-pressed` tightens only `--_r-inner` (`8px → 4px`); `.is-selected:not(.is-pressed)` expands `--_r-inner` to `--_r-outer`.
2. **Square FAB / Tonal Square Button (`.m3e-square-fab`, optional `.is-elevated`):**
   - Fixed `border-radius` (~28% of side via `--m3e-fab-radius`, e.g. `14px` for `48px`, `16px` for `56px`). **NEVER** morph to circular (`50%` / `9999px`) and **NEVER** `scale()` on press; feedback is 100% `.m3e-ripple` + persistent state layer.
3. **Isolated Circular Icon Button (`.m3e-icon-btn`):**
   - Rests at `border-radius: var(--m3e-icon-btn-radius, 50%)` (**NEVER** `9999px` — transitioning `9999px → 14px` wastes 99% of the duration above half-size and snaps visually at the end); `.is-pressed` morphs smoothly to `var(--m3e-icon-btn-pressed-radius, 14px)` with `m3ePress`.
4. **Filled / Tonal / Outlined / Text Pill Buttons (`.m3e-btn-filled`, `.m3e-btn-tonal`, `.m3e-btn-outlined`, `.m3e-btn-text`):**
   - Pill actions (`height: var(--m3e-btn-height, 44px)`, `border-radius: 22px → 12px` on `.is-pressed`, `:disabled` `opacity: 0.38`, `m3ePress` ripple).
5. **Outlined Segmented Button (`.m3e-segmented-btn`, `.m3e-seg-option`, `.m3e-seg-check-wrap`, `.m3e-seg-check`):**
   - `height: 40px`, `border-radius: 20px`, animated checkmark (`.m3e-seg-check-wrap.is-shown` smoothly transitions `width: 0 → 18px`, `opacity`, `scale`), `m3ePress` ripple. Used in Train, Transit, Calendar.
6. **Filter & Assist Chips (`.m3e-chips-row`, `.m3e-filter-chip`, `.m3e-assist-chip`, `.m3e-chip-check-wrap`, `.m3e-chip-icon`):**
   - Fixed `border-radius: 8px`, `height: 32px`, animated checkmark on `.selected`, `secondary-container` fill, `m3ePress` ripple.
7. **Switch M3 Expressive (`.m3e-switch`, `.m3e-switch-thumb`, `.is-on` / `[aria-checked='true']`):**
   - Track `52×32px`, thumb `16px → 24px` (on) → `28px` (press).
8. **Filled Text Field (`.m3e-text-field`, `.m3e-tf-label`, `.m3e-tf-input`):**
   - `min-height: 56px`, `border-radius: 4px 4px 0 0`, bottom indicator `1px → 2px` primary on `:focus-within`.
9. **Bottom Sheet / Dialog Chrome (`.m3e-sheet-handle-zone`, `.m3e-sheet-handle`, `.m3e-dialog-header`, `.m3e-close-btn`):**
   - Standardized drag handle (`36×4px`), header layout, and **static** `.m3e-close-btn` (zero transform/morph animation on the `X`).
10. **Expressive Segmented List (`.m3e-segmented-list`, `.m3e-seg-item`):**
    - `gap: 2px`, outer corners `var(--m3e-seg-list-outer-radius, 16px)` on `:first-child` / `:last-child`, inner corners `4px`.
11. **Checkbox M3 (`.m3e-check-btn`, `.m3e-check-state-layer`, `.m3e-check-box`, `.m3e-check-svg`, `.m3e-check-path`):**
    - `44×44px` touch target, `40px` state layer, `18×18px` box (`2px` radius), SVG stroke-draw + spring bounce on `.is-checked`.

### 4.2 Mandatory Reuse & Guardrail Rules

- **Reuse first:** Always reuse `src/styles/m3e-primitives.ts`, `src/utils/m3e-press.ts`, `src/utils/m3e-dialog-chrome.ts` (`renderSheetHandle`, `renderCloseButton`), and `src/utils/swipe-row.ts` (`SwipeRowController`) before writing new local CSS or controllers.
- **Lazy-load editors:** Always load card editors via `void import('../editors/...')` inside `getConfigElement()` — never add static top-level editor imports in `src/cards/*.ts`.
- **Unified font:** Always use `'Google Sans Flex'` (loaded once and inherited from `:host` in `src/styles/m3e-tokens.ts`) — never hardcode `Roboto`, `Arial`, or `Helvetica`.
- **Verify before finishing:** Run `npm run build` and `npm run audit:m3e` to confirm zero violations and stay within the bundle budget.

---

## 5. Typography & Layout Hierarchy

Use Material 3 Expressive typescale tokens (`--md-sys-typescale-*`) with `Roboto Flex` / `Google Sans` / system UI fallbacks:

- **Card Title:** `title-medium` (`16px`, weight `500`–`600`, line-height `24px`, tracking `0.15px`), `color: var(--md-sys-color-on-surface)` (or `on-primary-container` when active).
- **Card Subtitle / State (e.g., `74%` or `Off`):** `body-medium` / `label-large` (`13px`–`14px`, weight `500`, `font-variant-numeric: tabular-nums` so numbers never jitter while sliding!), `color: var(--md-sys-color-on-surface-variant)` (or `on-primary-container` at high legibility).
- **Minimum Touch Targets:** Interactive controls must be at least `48px × 48px` (or full-card `72px`–`88px` height for slider tiles) for comfortable Android thumb interaction.

---

## 6. Performance & Lightweight Architecture

1. **Stack:** TypeScript + Lit 3.x + Vite single-file ESM bundle for HACS. Zero React, zero `@material/web` full imports, zero runtime color-utilities in the production card bundle.
2. **Strict `shouldUpdate`:** Override `shouldUpdate(changedProps)` on every card to re-render **only** when the configured `entity_id` state/attributes, `config`, or local interaction state changes—ignoring unrelated `hass` ticks.
3. **Touch & Scroll Ergonomics:**
   - Use Pointer Events (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`) with `touch-action: pan-y` on horizontal sliders so vertical dashboard scrolling on mobile is never blocked.
   - Distinguish tap (toggle light) vs drag (dim brightness) using an `8px` horizontal movement threshold.
   - Throttle `hass.callService` during drag (e.g., every `120ms`) and always send the final value on `pointerup`.
4. **Icons:** Use native `<ha-icon>` inside Home Assistant, with a tiny inline SVG fallback only when running outside HA (standalone browser preview).

---

## 7. Singular Card Design Exceptions

- **Remote Card (`m3e-remote-card`) — No Bounce Effect (Singular Design Choice):**
  - Unlike all other M3 Expressive cards in this repository, `m3e-remote-card` intentionally **disables the outer card press-bounce (`is-pressed` scale) and bouncy spring overshoot (`--m3e-spring-bouncy`)** in favor of crisp, damped easing (`160ms cubic-bezier(0.2, 0, 0, 1)`). Because a TV/media remote is tapped rapidly and repeatedly (volume, D-pad, navigation), removing the bounce effect keeps rapid tactile input rock-steady. This is a deliberate, card-specific exception and must NOT be applied to other cards.
  - `m3e-remote-card` (alongside `m3e-history-card` and `m3e-gallery-card`) also exposes an opt-in `transparent: boolean` toggle that bypasses Material You Utilities' `card_type` surface (`background: transparent`, `box-shadow: none`, `border: 0`) when enabled.
- **Timetable / Transit Board Cards (`m3e-train-card`, `m3e-transit-card`) — Static Outer Card:**
  - `m3e-train-card` and `m3e-transit-card` intentionally **disable the outer `<ha-card>` press-bounce (`is-pressed` scale)** so timetable boards stay static when clicked, while individual interactive buttons/rows inside retain their own feedback.
- **Full-Bleed Edge-to-Edge Media & Map Popups (`m3e-gallery-card`, `m3e-people-card`):**
  - Full-bleed preview popups set `padding: 0; gap: 0; overflow: hidden;` on `.m3e-dialog-surface` (both desktop and mobile) so the media/map canvas (`position: absolute; inset: 0; width: 100%; height: 100%;`) fills the popup's rounded shape from top to bottom with zero colored bands. Header controls and the optional bottom M3 Filled Button float over subtle top/bottom gradient scrims (`pointer-events: none` on wrappers, `pointer-events: auto` on buttons).
- **Zero Floating Black Toasts — In-Place Contextual Feedback Rule**:
  - **NEVER** render floating dark/inverse-surface toast pills (e.g. `.popup-toast`, `.scrub-tooltip`) inside cards or popups.
  - **Single-action popup buttons** (e.g. Cast, Display on The Frame, Trigger script/scene, Restart): update **the button itself in-place** (mirroring `m3e-scene-card`): `idle` → `pending` (`<m3e-loading-indicator>`) → `success` (checkmark icon + `"Inviato"` / `"Sent"` in `--md-sys-color-primary-container` / `--md-sys-color-on-primary-container`, morphed radius) or `error` (alert icon + short error label in `--md-sys-color-error-container` / `--md-sys-color-on-error-container`), auto-reverting to `idle` after ~2.4s.
  - **Interactive chart & timeline scrubbing**: show the inspected sample/segment **inline in the contextual header** (keeping the entity/period title visible on history charts while swapping the right-side navigation arrows to a circular `×` button, and replacing the state/subtitle text in-place on timeline cards/popups).

## Unified First-Level Popup Header (`<m3e-popup-header>` & `<m3e-popup-header-editor>`)

Use `<m3e-popup-header>` (`src/components/m3e-popup-header.ts`) for all standard first-level popup headers instead of ad-hoc `<header class="dialog-header">` markup. Keep `<m3e-popup-header-editor>` (`src/editors/m3e-popup-header-editor.ts`) strictly inside `src/editors/*.ts` (never imported from `src/cards/*.ts`).

- **3 Formats (`medium` excluded)**: `small` (`64px`, `×` left + title/subtitle + actions), `large` (`152px`, fullscreen only, `×` left), `fullscreen_tonal` (`152px`, fullscreen only, `40×40px` tonal `←` back circle with `surface-container-highest` + `gap: 12px` + 2-phase scroll collapse).
- **Non-destructive fullscreen fallback**: when `!fullscreen`, `<m3e-popup-header>` visually renders `small` without mutating the saved `config.header.format`.
- **2-Phase Scroll Collapse (`large` & `fullscreen_tonal`)**: uses `:host { display: contents; }` so `.m3e-ph-sticky-bar` sticks flush inside `.m3e-dialog-surface` (`--m3e-header-bleed-x`, `--m3e-header-bleed-top`). Over `collapseDistance = 88px` via `requestAnimationFrame`: phase 1 (`0 → 0.55`) fades the large title block; phase 2 (`0.55 → 1`) cross-fades the compact title (`translateY(4px → 0)`) and tints the sticky bar `surface → surface-container` (zero `box-shadow`).
- **8 Action Shapes (`--md-sys-color-*` + `m3ePress`, zero hardcoded colors, zero `scale()` on close/back)**: `icon_transparent`, `power_circle`, `morph_toggle`, `switch`, `filled_circle`, `outlined_circle`, `pill_text`, `extended_pill`.
- **Backwards Compatibility**: cards pass `.defaultActions`; `config.header?.actions === undefined` renders `.defaultActions`, while `[]` renders none. Supports all HA actions (`toggle`, `more-info`, `navigate`, `url`, `perform-action`/`call-service`, `assist`, `none`) plus `card-action` emitting `m3e-header-card-action`.

## No Card-in-Card / No Filled Subcards Inside Popups

- **Hard rule**: NEVER nest filled or elevated sub-cards ("card inside a card") inside a first-level popup (`.m3e-dialog-surface`) just to group sections, forms, or controls.
- **Why**: nested filled containers add redundant padding, reduce contrast/readability, and clutter mobile viewports.
- **Do instead**: place content directly on the popup surface (`--md-sys-color-surface`). Separate sections with generous spacing (`gap: 16px–24px`), clear typographic hierarchy, and lightweight hairline dividers (`1px solid var(--md-sys-color-outline-variant)`).
- **Exception**: reserve tonal containers (`surface-container-*`, `primary-container`, `secondary-container`) strictly for individual interactive controls (connected button groups, pills, sliders, chips, switches, list action rows) or compact focal readouts—never as outer wrappers around whole sections.

## Adaptive Popup & Sheet Layout Rules (Mobile -> Desktop)

Every first-level popup MUST inherit `m3eDialogStyles` (`src/styles/m3e-tokens.ts`) and `openModalDialog` / `closeModalDialog` (`src/utils/dialog-motion.ts`). Do NOT write custom desktop media queries or custom open/close animations inside individual cards (override only `--m3e-pane-cols`, `--m3e-dialog-wide-width`, or `--m3e-side-sheet-width` when needed).

### 1. Desktop (`>= 768px`) Archetype Selection
On mobile (`<= 600px`), all archetypes remain bottom-docked sheets automatically. On desktop/tablet, pick ONE archetype based on content topology:

- **Default Compact Modal (`dialog.m3e-dialog`, 440px):**
  Single-focus atomic controls (sliders, switches, locks, simple dials, counters, updates, option pickers). No extra classes needed.
- **Modal Side Sheet (`dialog.m3e-dialog is-side-sheet`, 420px docked right):**
  Tall, naturally single-axis vertical content that must NOT be artificially split into two columns (transit/train stop timelines, TV/media remotes, long scrollable lists).
- **Wide 2-Pane Modal (`dialog.m3e-dialog is-wide-2pane`, 840px centered):**
  ONLY when the popup has two genuinely complementary functional blocks (e.g., status/visual on the left + chart/controls/breakdown on the right). Apply `is-wide-2pane` conditionally only when the second pane actually renders content.
  - Keep `<m3e-popup-header>` (always `Small` when non-fullscreen) and any `<footer>` as direct children of `.m3e-dialog-surface` (full width).
  - Wrap the two columns in `<div class="m3e-adaptive-panes"><div class="m3e-pane">...</div><div class="m3e-pane">...</div></div>`.

### 2. Zero-Regression & Flat-Surface Guardrails
- Never add background, border, padding, or box-shadow to `.m3e-adaptive-panes` or `.m3e-pane` (zero card-in-card).
- Below `768px`, `.m3e-adaptive-panes` and `.m3e-pane` use `display: contents` so mobile layout stays untouched.
- Nested sub-sheets (option selectors, color pickers, threshold sliders, Cast sheet) stay bottom-aligned/compact overlays and never inherit `is-wide-2pane`.
- `is-fullscreen` always takes precedence over `is-side-sheet` and `is-wide-2pane` geometry.
