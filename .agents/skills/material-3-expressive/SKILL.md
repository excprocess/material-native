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

Strict visual, behavioral, and architectural guide for **Google Material 3 Expressive** (m3.material.io, 2025 spec) and **Google Home Android** cards in Home Assistant, delegating dynamic colors, contrast (`-1.0` to `+1.0`), and card surfaces to **`Nerwyn/material-you-utilities`**.

For the full token list, read [material-you-utilities-tokens.md](./references/material-you-utilities-tokens.md).

---

## 1. Core Surface, Color & Typography Rules

1. **Full `material-you-utilities` `card_type` Compatibility:**
   - Include `m3eBaseStyles` (`src/styles/m3e-tokens.ts`) and wrap every dashboard card root in `<ha-card>`.
   - **NEVER** override `background`, `box-shadow`, `border`, or `border-radius` on a dashboard `<ha-card>` so `elevated`, `filled`, `outlined`, and `transparent` modes work untouched.
   - **Exceptions:** Badges (`m3e-status-badge`) need no card elevation/outline; child cards inside popups (`m3e-popup-card`, `m3e-light-group-card`, `power_strip`) override `--ha-card-background` to `surface-container-high` (no border/shadow); `m3e-remote-card`, `m3e-history-card`, and `m3e-gallery-card` expose an opt-in `transparent: boolean` toggle.
2. **Opaque Tonal Layers Only (Zero Fake Effects):**
   - **NEVER** use `backdrop-filter: blur(...)`, glassmorphism, translucent gradients, specular highlights, neon glows, or 3D bevels.
   - Strictly pair `--md-sys-color-*` roles (`surface*` ↔ `on-surface*`, `primary` ↔ `on-primary`, `primary-container` ↔ `on-primary-container`, `secondary-container` ↔ `on-secondary-container`, `tertiary-container` ↔ `on-tertiary-container`). Never hardcode hex colors without a token first.
   - State layers: overlay `::before` using `color-mix(in srgb, currentColor 8%, transparent)` on hover and `10%–12%` on focus/press (never dim whole-card opacity).
3. **No Card-in-Card Inside Popups:**
   - **NEVER** nest filled/elevated sub-cards inside `.m3e-dialog-surface` just to group sections, forms, charts, calendars, or stop timelines (`m3e-transit-card`, `m3e-train-card`).
   - Place content directly on `--md-sys-color-surface`, separated by spacing (`gap: 16px–24px`), typography, or `1px solid var(--md-sys-color-outline-variant)` hairlines.
   - Reserve tonal containers (`surface-container-*`, `primary-container`, `secondary-container`) strictly for individual interactive controls (connected groups, pills, sliders, chips, switches, segmented list rows) or compact focal readouts (e.g., `.plant-banner`).
4. **Typography, Icons & Touch Targets:**
   - **Unified font:** `'Google Sans Flex'` (loaded once and inherited from `:host` in `m3e-tokens.ts`) — never hardcode `Roboto`, `Arial`, or `Helvetica`.
   - Use `font-variant-numeric: tabular-nums` on all numeric/clock readouts.
   - Standard typescale: Card Title `16px` (`title-medium`, `500–600`, `24px` lh); 6-col Tile Title `14.5px` / `18px` lh (`600`, **2-line clamp** with `word-break: break-word`); Subtitle `13px` / `17px` lh (`500`, single-line ellipsis).
   - Minimum touch target: `48px × 48px` (slider tiles `72px–88px` height). Use native `<ha-icon>` / `<ha-state-icon>` with tiny inline SVG fallbacks only for standalone preview.

---

## 2. Motion, Shape & Tile Ergonomics

### 2.1 M3 Expressive Springs (Always Reuse `m3eBaseStyles` Tokens)

Never duplicate spring keyframes/variables locally. Disable spatial transitions (`transition: none`) during active 1:1 pointer drag, then re-enable on release.

| Token                          | Physics         | CSS Fallback                                                                                                  | Use For                                           |
|:------------------------------ |:--------------- |:------------------------------------------------------------------------------------------------------------- |:------------------------------------------------- |
| `--m3e-spring-spatial-fast`    | `ζ=0.6, k=1400` | `350ms linear(0, 0.232 6.8%, 0.789 20.6%, 1.045 33.7%, 1.09 42.3%, 1.023 58.6%, 0.992 73.1%, 1.002 88.2%, 1)` | Icon morph, handle squeeze, press rebound         |
| `--m3e-spring-spatial-default` | `ζ=0.8, k=380`  | `500ms linear(0, 0.14 6.5%, 0.52 17.5%, 0.85 30.8%, 1.01 46.8%, 1.03 56.5%, 1.005 74.2%, 1)`                  | Card shape morph, expanding sections, slider snap |
| `--m3e-spring-effects-fast`    | `ζ=1.0, k=3800` | `150ms cubic-bezier(0.2, 0, 0, 1)`                                                                            | State layer opacity, press color shift            |
| `--m3e-spring-effects-default` | `ζ=1.0, k=1600` | `250ms cubic-bezier(0.2, 0, 0, 1)`                                                                            | Surface/text color transitions                    |

### 2.2 Uniform Press-Rebound & Card Exceptions

- Every interactive `<ha-card>` MUST implement `.is-pressed` (`@pointerdown` ignoring nested `button`/`[role="slider"]`/`hui-card-features`, cleared on `pointerup`/`pointerleave`/`pointercancel`):
  - 6-col tiles: `scale(var(--m3e-press-scale-tile, 0.965))`.
  - 12-col wide cards (`.is-wide-card`): `scale(var(--m3e-press-scale-card, 0.978))`.
- **Singular Exceptions (Do NOT generalize):**
  - `m3e-remote-card`: intentionally disables outer press-bounce and `--m3e-spring-bouncy` (uses damped `160ms cubic-bezier(0.2, 0, 0, 1)`) for steady rapid-fire tapping.
  - `m3e-train-card` & `m3e-transit-card`: static outer `<ha-card>` (no outer press-bounce; inner rows/buttons retain feedback).

### 2.3 Shape Scale & Domain Tile Patterns

- Corner scale (`--md-sys-shape-corner-*`): `0px` (none), `4px` (xs), `8px` (sm), `12px` (md), `16px` (lg), `20px` (lg-increased), `28px` (xl, default tile), `9999px` (full pill).
- **Shape Coding:** Active/Primary = full pill (`9999px`) + tonal container; Inactive/Secondary/Info = rounded rect (`20px–28px`) + neutral surface.
- **Standard 6-Col Tile Proportions:** `min-height: 84px`, `padding: 12px 12px 12px 14px`, `gap: 10px` (compact: `56px`, `padding: 8px 10px 8px 12px`, `gap: 8px`). Leading icon `24px`, trailing chevron `18px` (`margin-inline-start: -8px`).
- **Light Tile & Popup:** Compact tile uses clipped flat-edge fill (`border-radius: 0` inside `28px` card, no handle/dot/icon-box); tap = toggle, drag `≥8px` = dim, hold `450ms` = popup. Popup vertical capsule morphs `9999px` (ON) ↔ `28px` (OFF) via bouncy spring; swatches morph `50%` ↔ `16px` squircle (no outer ring).
- **Climate Dial:** 270° circular dial; target thumb morphs dot → radial pill and thickens arc on drag; superscript `.5` readout.
- **Standard M3E Sliders (non-light):** Segmented track (`12px` outer / `2px` inner corners) around `4px × 44px` vertical handle + `4px` stop dot.

---

## 3. Universal Primitives, Selectors & Interaction Feedback

Always reuse **`src/styles/m3e-primitives.ts`** (composed into `m3eBaseStyles`), **`src/utils/m3e-press.ts`** (`@pointerdown=${m3ePress}`), **`src/utils/m3e-dialog-chrome.ts`** (`renderSheetHandle`, `renderCloseButton`), and **`src/utils/swipe-row.ts`** (`SwipeRowController`) before writing local CSS/controllers.

### 3.1 Tactile Press & Official Primitives (`m3e-primitives.ts`)

`m3ePress` enforces a `120ms` min press duration on quick taps, cancels on `pointerleave`/`pointercancel`, and spawns `.m3e-ripple` (`240ms` expand, `opacity: 0.12`, `180ms` fade) with zero Lit re-renders:

1. **Connected Button Group (`.m3e-connected-group` / `.m3e-connected-btn`, optional `.is-vertical`):** `gap: 2px`, zero `scale()`, **no** fused border dividers. Lock outer corners via `--m3e-connected-outer-radius` (exact half-height/width, never `9999px` next to `8px`); `.is-pressed` tightens `--_r-inner` (`8px → 4px`); `.is-selected:not(.is-pressed)` expands `--_r-inner` to `--_r-outer`.
2. **Square FAB (`.m3e-square-fab`, `.is-elevated`):** Fixed `--m3e-fab-radius` (~28% of side); never morph to circle or `scale()`.
3. **Isolated Circular Icon Button (`.m3e-icon-btn`):** Rests at `50%` (never `9999px`), morphs to `var(--m3e-icon-btn-pressed-radius, 14px)` on `.is-pressed`.
4. **Pill Buttons (`.m3e-btn-filled`, `.m3e-btn-tonal`, `.m3e-btn-outlined`, `.m3e-btn-text`):** `44px` height, `22px → 12px` on `.is-pressed`, `:disabled` `opacity: 0.38`.
5. **Outlined Segmented Button (`.m3e-segmented-btn`, `.m3e-seg-option`, `.m3e-seg-check-wrap.is-shown`):** `40px` height, `20px` radius, animated checkmark (`width: 0 → 18px`).
6. **Filter & Assist Chips (`.m3e-chips-row`, `.m3e-filter-chip`, `.m3e-assist-chip`):** Fixed `8px` radius, `32px` height, animated checkmark + `secondary-container` on `.selected`.
7. **Switch (`.m3e-switch`, `.m3e-switch-thumb` + `onM3ESwitchPointerDown`):** `52×32px` track with `overflow: visible` (`>= 48×48px` touch target via `::after`), **`border: none; box-shadow: inset 0 0 0 2px var(--md-sys-color-outline)`** (OFF) → `box-shadow: none` (ON) so the inner coordinate frame never shifts by `2px`. Thumb anchored symmetrically at `(left: 16px; top: 16px)` translating `0→20px` (`--_switch-x`). **Icon-less by default** (inner icon strictly opt-in via `has-icon`). Sizes: `16px` OFF without icon, `24px` OFF with icon or ON, `28px` pressed/dragging. State layer `40×40px` circle centered on thumb (`.m3e-switch-thumb::before`, `on-surface` OFF / `primary` ON, `0.08` hover / `0.10` focus & press) — **never** spawn `.m3e-ripple` on the track. Wire tap + 1:1 drag via `src/utils/m3e-switch-drag.ts` (`onM3ESwitchPointerDown`).
8. **Filled Text Field (`.m3e-text-field`, `.m3e-tf-label`, `.m3e-tf-input`):** Mandatory for all text/date inputs — `min-height: 56px`, `border-radius: 4px 4px 0 0`, `surface-container-highest`, no 4-sided border, bottom indicator `1px` `on-surface-variant` → `2px` `primary` on `:focus-within`.
9. **Dialog Chrome (`.m3e-sheet-handle-zone`, `.m3e-sheet-handle`, `.m3e-dialog-header`, `.m3e-close-btn`):** `36×4px` drag handle + **static** `.m3e-close-btn` (zero `scale()`/morph on `×`). First-level popups without drag handle keep symmetric `12px` top/left optical inset on `×` (sub-sheets with `.m3e-sheet-handle-zone` keep handle spacing untouched).
10. **Expressive Segmented List (`.m3e-segmented-list`, `.m3e-seg-item`):** `gap: 2px`, `16px–20px` outer corners (`:first-child`/`:last-child`), `4px` inner corners, zero horizontal dividers.
11. **Checkbox (`.m3e-check-btn`, `.m3e-check-box`, `.m3e-check-path`):** `44px` target, `40px` state layer, `18×18px` box (`2px` radius), SVG tick draw + spring bounce.

### 3.2 Shared Composite Controls (Do NOT duplicate locally)

- **`.m3e-tile` / `.m3e-tile-icon` / `.m3e-tile-info` / `.m3e-tile-title` / `.m3e-tile-subtitle` / `.m3e-tile-chevron` (`src/styles/m3e-primitives.ts`):** Standard 6-col Google Home tile anatomy (default `84px`, `.is-compact` `56px`, `.is-pill`/`.is-active` `9999px`).
- **`.m3e-status-ring` (`src/styles/m3e-primitives.ts`):** Passive circular status ring (`--m3e-ring-size`, default `180px`, `tabular-nums`, `text-align: center`) — **ONLY** for **numeric** sensors and **timers**. Multi-state / textual entity popups (`isMultiStateEntity`) MUST render only the formatted current state as full-width left-aligned hero typography (`clamp(28px, 7vw, 36px)`, `font-weight: 500`, `line-height: 1.15`, `on-surface`, zero ring, zero icon, zero `"Status"` label).
- **`<m3e-slider>` (`src/components/m3e-slider.ts`):** Universal horizontal slider (`variant: 'segmented' | 'pill'`, `touch-action: pan-y`, commit-on-release + `10s` optimistic hold, `m3e-slider-input` / `m3e-slider-commit`).
- **`<m3e-light-control>` (`src/components/m3e-light-control.ts`):** Single source of truth hero control for all light popups and Right Supporting Panes — vertical capsule (`9999px` ON ↔ `28px` OFF), dual-contrast sun, drag tooltip, `10s` hold, localized `Brightness` / `Luminosità` readout (always shown when ON), and uniform `48×48px` horizontal scrollable bar with **always and only ONE** adaptive circular button on the left (3-tier priority via `resolveLightPickerTarget`: `device_scenes` → `entity_effects` → `color`, `@pointerdown=${m3ePress}`) plus borderless `50% ↔ 16px` swatches. Never replaces the capsule inline: emits `m3e-open-light-picker` so the host opens `<m3e-option-selector>` / `<m3e-color-selector>` as an independent bottom sheet (mobile) or Right Supporting Pane (desktop).
- **`<m3e-climate-dial>` (`src/components/m3e-climate-dial.ts`):** Shared 270° climate dial with full semantic inner-disc fill even in dark mode (`heat`: `#5B3E31`/`#FFDBCD`, `cool`: `#29475E`/`#CDE5FF`, `auto`/`fan`: `secondary-container`, `dry`: `tertiary-container`, `off`: `surface-container-high`), active arc + white setpoint dot, upright orbiting mode icon anchored beside the setpoint dot, `<sup>5</sup>` readout, inline `−`/`+`, and `10s` hold (`m3e-temp-commit`). Climate popup `Mode` tile is ALWAYS a full pill (`9999px`) matching the dial's semantic fill with NO chevron; all other trait tiles stay `20px` neutral `surface-container-high` with chevron `⌄`.
- **Remote Popup (`m3e-remote-card` with `hideHeader = true`):** Row 1 circular nav (`64px Back` | `88px Home` | `64px Assistant` inverse-surface), Row 2 volume (`64px` circular Mute + `64px` horizontal volume rocker pill divided by a `1px` `outline-variant` center line into two D-halves `mdi:volume-medium` | `mdi:volume-high`). Zero `transform: scale()`, ripple via `m3ePress` only.
- **Header Power Button (`<m3e-popup-header>` shape `'power'` / `'power_circle'`):** `44×44px` circle (`m3ePress`). ON = `#BCEFD0`/`#072711` (light), `#1C3D26`/`#6DD58C` (dark). OFF = completely transparent, `on-surface` `mdi:power`. Default for Climate, Media Player, Remote, and toggleable multi-control device popups.
- **`<m3e-toggle-control>` (`src/components/m3e-toggle-control.ts`):** Mandatory shared hero vertical switch for all binary/switch/outlet popups and side panes (`m3e-toggle-card`, `m3e-status-card` via `isToggleableBooleanEntity` in `src/utils/entity-helpers.ts` for primary `switch`/`input_boolean` without redundant header power button + inspected boolean extra entities in Right Supporting Pane / sub-sheet, `power_strip` socket panes, and `m3e-popup-card`). Supports tap + 1:1 vertical drag, `PendingActionController`, keyboard toggle, and emits cancelable `m3e-toggle-change`. Zero wrapper backgrounds/borders.
- **`<m3e-dialog>` (`src/components/m3e-dialog.ts`):** Mandatory primary popup shell (`archetype: 'single' | 'two-pane' | 'wide-grid' | 'side-sheet' | 'fullscreen'`, `draggable`, `hasSidePane`, `originRect`). Named slots: `header` (`flex: 0 0 auto`), `primary` (default), `secondary` (two-pane right column at `>= 840px`), `side-pane` (hosts `<m3e-sub-sheet>`). Owns WAAPI motion, Android Companion safe-area (`--_m3e-safe-top`), LIFO Back-stack (`Escape` calls `closeTopSubSheet()` first), `guardDialogTouchMove`, `user-select: none`, and `--m3e-sheet-pad-x`. Emits non-bubbling `m3e-close` / `m3e-closed` (`bubbles: false, composed: false`); always guard listeners with `if (e.target !== e.currentTarget) return;`. Never styles slotted component internals across Shadow DOM.
- **`<m3e-sub-sheet>` (`src/components/m3e-sub-sheet.ts`):** Mandatory sole primitive for ALL mobile sub-popups and desktop Right Supporting Panes. Enforces by construction: zero long-press text selection (`user-select: none` + `removeAllRanges()` on open), always-present mobile drag handle wired to `startSheetDrag` (hidden `>= 768px`), self-managed animated enter/exit lifecycle (`_rendered` stays mounted until exit finishes, emits non-bubbling `m3e-close` then **`m3e-sub-closed`**, both `bubbles: false, composed: false`, NEVER `m3e-closed`), LIFO Back-stack (`pushSubSheet`/`popSubSheet`/`clearSubSheet`/`closeTopSubSheet`), scrim/close `e.stopPropagation()`, strict horizontal containment (`overflow-x: hidden; min-width: 0;`), and Flexbox `body-mode="hero" | "list"` (never `position: absolute`). When `hide-header` wraps `<m3e-option-selector>` or `<m3e-color-selector>`, pass `.showHandle=${false}` to avoid duplicate handles.

**NEVER** hand-roll custom option rows/chips for Fan, Preset, Swing, Scenes, Sources, Assist, or `select`/`input_select`. Always use `<m3e-option-selector>` (`src/components/m3e-option-selector.ts`):

- Sheet chrome: functional `36×4px` drag handle (`startSheetDrag`) + `chevron-down` left + title, vertical stack (`gap: 10px`, row `min-height: 66px` desktop / `64px` mobile).
- **`standard` (default):** Label left + M3 Radio right; `16px` inactive → full pill `calc(height / 2)` active in `secondary-container` / `primary-container`.
- **`climate` (`hvac_modes` ONLY):** Leading mode icon + label + trailing `✓` (active only) + semantic `--state-climate-*-color` tonal mix.
- Morph transition: critically damped `260ms cubic-bezier(0.2, 0, 0, 1)` — **zero `transform: scale()`, zero overshoot**. During press/hold on an unselected row, keep `border-radius: 16px` and show only the radial ripple (`m3ePress`); morph to pill only on release.

### 3.3 Truthful Pending, In-Place Feedback & Slider Commit

- **Haptics (`src/utils/haptics.ts`):** Always use `triggerHaptic(type, { throttleMs? })` (`selection`, `light`, `medium`, `heavy`, `success`, `warning`, `failure`). Never call `navigator.vibrate()` directly anywhere else (enforced by `audit:m3e`). Emits native HA `haptic` event and falls back to `navigator.vibrate()` only outside Companion App with reduced-motion respected.
- **`GestureController` (`src/controllers/gesture-controller.ts`):** Unified Lit `ReactiveController` (plus `bindTileGesture()`) for tile tap, `450ms` long-press, `8px` scroll cancel, text-selection clear, `contextmenu` suppression, click suppression after hold, and haptics (`light`/`warning`/`medium`).
- **`OptimisticStateController<T>` (`src/controllers/optimistic-state-controller.ts`):** Unified Commit-on-Release + `10s` Optimistic Hold controller (`startDrag`/`updateDrag`/`cancelDrag`/`commit`/`syncFromHass`, exports `OPTIMISTIC_PROP` for custom `shouldUpdate()`). Used by `<m3e-toggle-control>`, `<m3e-slider>`, `<m3e-light-control>`, and `<m3e-climate-dial>`.
- **Sub-Editor Event Isolation (`src/editors/*`, `src/utils/m3e-feature-sub-editor.ts`):** Internal sub-editors MUST call `e.stopPropagation()` on every nested `@value-changed` handler and MUST emit dedicated events (`m3e-header-changed`, `m3e-sub-changed`, `controls-changed`) instead of raw `config-changed` / `value-changed` (enforced by `audit:m3e`).

1. **No Fake Optimistic Toggles:** Use **`PendingActionController`** (`src/utils/pending-action.ts`) + **`<m3e-loading-indicator>`** (`src/components/m3e-loading-indicator.ts`, `size="20"–"28"`) for all stateful async actions:
   - `150ms` anti-flicker delay → show indicator until `hass.states` confirms → `6000ms` safety timeout.
   - Stateless actions (`scene`, `button`, `script`): `triggerStateless(key, 650)`.
   - Include `changedProps.has(PENDING_PROP)` in `shouldUpdate`.
   - **Exclusions:** Never show during continuous 1:1 dragging or rapid directional remote keys.
2. **Zero Floating Black Toasts:** NEVER render floating dark/inverse-surface toast pills (`.popup-toast`, `.scrub-tooltip`).
   - Single-action popup buttons update **in-place** (`idle` → `<m3e-loading-indicator>` → `success` in `primary-container` or `error` in `error-container`, auto-reverting after ~2.4s).
   - Chart & timeline scrubbing displays the inspected sample **inline in the contextual header** (keeping the title visible while swapping nav arrows to `×` on charts).
3. **Slider Commit-on-Release & 10s Hold (ALL Sliders, Volume Pills, Scrubbers, Thresholds):**
   - **NEVER** call `hass.callService` during `pointermove`. Keep drag 100% local (with `touch-action: pan-y` on horizontal sliders and `8px` tap-vs-drag threshold).
   - Commit **only on `pointerup` / `keydown`**, hold the released value optimistically for **`10000ms`** (clearing early once `hass.states` confirms from baseline), and clear timers in `disconnectedCallback()`.

---

## 4. Popups, Headers & Adaptive Desktop Layouts

### 4.1 Universal Dialog Lifecycle & Mobile Sheet Rules (ZERO EXCEPTIONS)

Always use **`<m3e-dialog>`** (`src/components/m3e-dialog.ts`) for all primary popups and **`<m3e-sub-sheet>`** (`src/components/m3e-sub-sheet.ts`) for all sub-popups / Right Supporting Panes (Phase 3A + 3B migrated; remaining Phase 3C files tracked via `audit:m3e` warnings). **NEVER** call raw `.showModal()`, `.close()`, `openModalDialog()`, `closeModalDialog()`, `animateDialogOpen()`, or `animateDialogClose()` outside `m3e-dialog.ts` / `dialog-motion.ts`.

**Mandatory Invariants:**

1. **Self-heal on open:** Verify `dialog.open && dialog.matches(':modal')` before early-returning; if not truly modal, reset state and reopen.
2. **Mandatory teardown:** Call `forceCloseDialog()` in `disconnectedCallback()` (and call `forceClose()` on embedded popup children like `<m3e-media-popup>`).
3. **Native HA handoff & navigation:** Use `handoffToNativeDialog()` before dispatching `hass-more-info` (synchronous `replaceState` + `requestAnimationFrame`, never `closeModalDialog()` / `history.back()`); call `forceCloseDialog()` before dashboard navigation.
4. **Sub-sheets (LIFO & Viewport Height):** Register nested sheets with `pushSubSheet` / `popSubSheet` / `clearSubSheet` so Back/`Escape` closes only the topmost sub-sheet; reset all sub-sheet flags in both `onForceReset` and `onDone`. Mount sub-sheets as **direct siblings of `.dialog-surface`** inside `<dialog>` with `position: fixed; inset: 0;` so parent height/overflow never clips them.
5. **No `pointerup` open:** Always open dialogs from `@click` (using `_suppressNextClick` after drags) to prevent mobile ghost backdrop clicks.
6. **Mobile (`≤600px`) Bottom Sheet & Status Bar Sync:** Docks to bottom (`28px 28px 0 0`, `100vw`, `max-height: 100dvh`, `env(safe-area-inset-bottom)`). Never put permanent `will-change: transform` or `translateZ(0)` on scrolling rounded surfaces; use `isolation: isolate` + `clip-path: inset(0 round ...)` on `.m3e-dialog-surface`. Style `.is-fullscreen-sheet` (`border-radius: 0; clip-path: none; padding-top: calc(... + env(safe-area-inset-top, 0px))`) for automatic Android/Companion status bar tinting.
7. **Full-Bleed Media/Map Exception (`m3e-gallery-card`, `m3e-people-card`):** `padding: 0; gap: 0; overflow: hidden;` on `.m3e-dialog-surface` with `position: absolute; inset: 0;` canvas and floating scrim-backed header/footer controls.

### 4.2 Unified First-Level Popup Header (`<m3e-popup-header>`)

Use `<m3e-popup-header>` (`src/components/m3e-popup-header.ts`) for all standard first-level popups. Keep `<m3e-popup-header-editor>` strictly inside `src/editors/*.ts`.

- **3 Formats (`medium` excluded):** `small` (`64px`, `×` left + title/subtitle + actions), `large` (`152px`, fullscreen only, `×` left), `fullscreen_tonal` (`152px`, fullscreen only, `40×40px` tonal `←` in `surface-container-highest` + `gap: 12px` + 2-phase scroll collapse over `88px` via `rAF`: `0→0.55` fades large title, `0.55→1` cross-fades compact title & tints bar `surface → surface-container` with zero shadow).
- **Non-destructive fallback:** When `!fullscreen`, visually renders `small` without mutating saved `config.header.format`.
- **8 Action Shapes (`--md-sys-color-*` + `m3ePress`, zero `scale()` on close/back):** `icon_transparent`, `power_circle`, `morph_toggle`, `switch`, `filled_circle`, `outlined_circle`, `pill_text`, `extended_pill`. Pass `.defaultActions` (`undefined` uses defaults; `[]` renders none; supports all HA actions + `card-action` → `m3e-header-card-action`).
- **Scrim & Drag Handle Rules:** Circular scrim fill behind `×` is permitted **only** on full-bleed map/media overlays (`m3e-people-card`, `m3e-gallery-card`). Top drag handles (`36×4px` + `startSheetDrag`) are **forbidden** on first-level popups and reserved exclusively for option selectors and sub-menu sheets.

### 4.3 Adaptive Popup & Sheet Layout Rules (Mobile → Desktop)

Do NOT write custom desktop media queries or open/close keyframes inside individual cards (override only `--m3e-pane-cols`, `--m3e-dialog-wide-width`, or `--m3e-side-sheet-width` when needed). On desktop (`>= 768px`), pick ONE archetype:

- **Default Compact Modal (`dialog.m3e-dialog`, `440px`):** Single-focus atomic controls (light, toggle, lock, counter, number/datetime, update, option picker).
- **Modal Side Sheet (`dialog.m3e-dialog is-side-sheet`, `420px` docked right):** Tall, naturally single-axis vertical content that must NOT be split into two columns (transit/train stop timelines, TV/media remotes, long scrollable lists). `dialog-motion.ts` handles horizontal slide-in/out automatically.
- **Wide 2-Pane Modal (`dialog.m3e-dialog is-wide-2pane`, `840px` centered):** ONLY for two genuinely complementary functional blocks (e.g., Plant status+sensors | History chart; Media artwork | Controls; Distribution donut | List; Timer hero+settings | Keypad; Alarm dial | Settings). Apply `is-wide-2pane` conditionally only when the second pane renders content.
  - Keep `<m3e-popup-header>` (`small` when non-fullscreen) and any `<footer>` as full-width direct children of `.m3e-dialog-surface`.
  - Wrap the two columns in `<div class="m3e-adaptive-panes"><div class="m3e-pane">...</div><div class="m3e-pane">...</div></div>`.
- **Anti-Vertical-Overflow Rule (`is-wide-2pane` mandatory):** Any config/creation or multi-block control popup exceeding `~650px` height on desktop (or combining status/preview/dial/keypad + form/presets/chips/metadata) MUST use `is-wide-2pane` (`>= 768px`), balancing both panes' heights to eliminate or minimize vertical scroll.
- **Zero Stacked Modals Rule:** On viewport `>= 768px`, NO secondary action, selector, or child-entity inspection may open a second `<dialog>` stacked over the parent popup. Always render inline in the Right Supporting Pane (`.has-side-pane` + `.m3e-side-pane`, `360px–400px`, separated by clean whitespace on `--md-sys-color-surface`, no left divider, no drag handle, static `×` close button, LIFO `pushSubSheet`/`popSubSheet`). On mobile (`< 768px`), keep bottom sheet / sub-popup.
- **Container/Group Child Inspection Rule:** Every container/group card with controllable children (Light Groups, Multisocket/Power Strip, etc.) MUST use uniform ergonomics: **tap** = quick action (toggle/dim), **long-press (`450ms`, cancelled on drag/scroll with `_suppressNextClick`)** = child detail/control pane in Right Supporting Pane (`>= 768px`) or bottom sheet (`< 768px`).
- **Auto 2-Pane Expansion for `m3e-popup-card`:** Above `900px` viewport, when content has `>= 2` distinct sections or `>= 5` cards / estimated height `> 680px`, auto-expand into 2 balanced panes (`max-width: min(1040px, 94vw)` modal, `1120px` fullscreen).
- **Climate Popup (`m3e-status-card`):** Stays a compact single-column modal (`440px`: `<m3e-climate-dial>` above Mode/Preset/traits/telemetry) and opens selectors via `<m3e-sub-sheet>` in the standard Right Supporting Pane (`800px` total on desktop `>= 768px`, bottom sheet on mobile `< 768px`).
- **Auto-2-Pane Split (`>= 840px`):** Deterministic height-balanced split (zero DOM measurement). When history is present, put `Hero + Siblings` on the left and `History` on the right (`history-2pane`) unless the sibling list is tall enough (`>= 4` items and lower vertical height imbalance `|heroW + historyW - siblingsW| < |heroW + siblingsW - historyW|`) to warrant `Hero + History` left and scrollable `Siblings` right (`auto-2pane`). Without history, split at `>= 2` extras (primary toggle) or `>= 3` extras (sensor).
- **Container-Query 2-Column Auto-Grid (`@container (min-width: 540px)`):** `<m3e-option-selector>` and homogeneous extra-entity lists with `>= 7` items auto-switch to a 2-column grid (`680px` dialog on desktop) while automatically staying 1 column inside narrow Right Supporting Panes (`340px–360px`) or mobile. `.sheet-handle` / `.m3e-sheet-handle` MUST have `display: none !important;` at `@media (min-width: 768px)`.
- **Universal Flex Side-Pane Invariant (`@media (min-width: 768px)`):** `dialog.m3e-dialog[open].has-side-pane:not(.is-fullscreen)` sets `display: flex; flex-direction: row; align-items: stretch; max-height: min(86dvh, 740px);`. NEVER use `position: absolute; inset: 0;` on `.m3e-side-pane > *`. Instead use normal Flexbox flow inside `.m3e-side-pane` (`flex: 0 0 360px; display: flex; flex-direction: column; min-height: 0; overflow: hidden;`):
  - Header/Footer (`.m3e-side-pane-header`, `.m3e-side-pane-footer`): `flex: 0 0 auto;`.
  - Scrollable lists (`.m3e-side-pane-body--list` — Cast/Sources, Scenes, `<m3e-option-selector>`): `flex: 1 1 0; min-height: 240px; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y;`.
  - Fixed-height hero controls (`.m3e-side-pane-body--hero` — `<m3e-light-control>`, `<m3e-toggle-control>`): `flex: 1 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; overflow-y: auto;`.
- **Master-Detail Desktop Pattern (`m3e-light-group-card`):** At `@media (min-width: 768px)` when a child light is open in the Right Supporting Pane (`has-child-detail`), hide the duplicate master `<m3e-light-control>` (header switch keeps group ON/OFF accessible) and apply a subtle M3 tonal highlight (`secondary-container` + `inset 0 0 0 1px outline-variant`, no cyan outer outline) on the inspected child tile.
- **Guardrails:** Below `768px`, `.m3e-adaptive-panes` and `.m3e-pane` use `display: contents` (zero mobile regression). Never add background/border/padding/shadow to panes. Nested option selectors & sub-sheets open as bottom sheets on mobile (`< 768px`), and as an inline Right Supporting Pane (`.has-side-pane` + `.m3e-side-pane`, `360px`, separated by clean whitespace on `--md-sys-color-surface`, no left divider, no drag handle, `×` close button) on desktop (`>= 768px`), smoothly reflowing the parent modal with horizontal-only transitions (never `translateY`) and simultaneous close animation on the whole `<dialog>`. Nested sub-sheets never inherit `is-wide-2pane`. `is-fullscreen` takes precedence over `is-side-sheet` and `is-wide-2pane` geometry.

### Hard Invariants (Non-Negotiable)
1. **Single Scroll Owner:** Only `<m3e-dialog>` (`.m3e-dialog-body` / `.m3e-dialog-secondary` in `splitScroll`) and `<m3e-sub-sheet>` (`.sub-sheet-body`) own `overflow-y: auto` and `overscroll-behavior: contain`. Content components (such as `<m3e-option-selector>`, default `headless = true`) MUST remain pure flow lists with `overflow: visible` and `overscroll-behavior: auto` so Chromium scroll-chaining is never trapped.
2. **Zero `preventDefault()` on `touchmove` Inside Scrollers:** `guardDialogTouchMove` in `src/utils/scroll-lock.ts` MUST `return` immediately as soon as any scrollable element is found in `e.composedPath()`, without tracking `dy`/`atTop`/`atBottom` in JS.
3. **Centralized Safe-Area (`--m3e-safe-top`):** Always use `var(--m3e-safe-top)` defined in `src/styles/m3e-tokens.ts` (never duplicate `env(safe-area-inset-top)`), applied **only** to containers physically reaching the top of the screen (`.is-fullscreen` / `.is-fullscreen-sheet` / `.is-mobile-fullscreen`), never on partial bottom sheets or child components.
4. **Two-Phase Close Lifecycle (`m3e-close` vs `m3e-closed` / `m3e-sub-closed`):** Host components MUST NEVER unmount `<m3e-dialog>` or `<m3e-sub-sheet>` in `@m3e-close`; unmount or reset rendered state **only** in `@m3e-closed` / `@m3e-sub-closed` after exit WAAPI animations finish.
5. **Shadow DOM Drag Safety:** Any drag gesture attached to `<slot>` or header regions MUST filter interactive targets via `e.composedPath()` (`button, a, input, select, textarea, ha-icon-button, [role="button"], [role="switch"]`) and enforce a dead-zone (`>= 6px`) before calling `setPointerCapture()` or applying `translateY`.
6. **Flex-Scroll Chain & Strict Viewport Isolation:** Every overlay/sub-sheet with tall content maintains `display: flex; flex-direction: column; max-height` → scrollable child `flex: 1 1 auto; min-height: 0; overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain;`. Desktop Right Supporting Pane rules (`width: 360px`, `flex-direction: row`, `overflow: hidden`) MUST stay strictly inside `@media (min-width: 768px)`, and `splitScroll` MUST stay inside `@media (max-width: 839px) and (min-height: 600px)` so landscape phones fall back to unified body scrolling.
7. **Symmetric Close/Back Inset (`--m3e-close-inset`, `--m3e-close-size`, `--m3e-sheet-handle-clearance`):**
   - Every popup, dialog, side-pane, sub-sheet, and detail view MUST position its top-left `×` / `←` button symmetrically from the top and left edges of the surface using `var(--m3e-close-inset)` (`12px`) and `var(--m3e-close-size)` (`40px`) defined in `src/styles/m3e-tokens.ts` (never hardcode custom `top`, `left`, `margin`, `padding`, `width`, or `height` on close buttons in individual cards).
   - Standard Style 1 & Style 2 header `×` buttons are `background: transparent` at rest (circular ripple clipped inside `40×40px` via `overflow: hidden; border-radius: 9999px`); the circular contrast background (`.is-over-media` / `over-media`) is used ONLY when floating over a map or image (e.g., Live Position map, photo preview). The back arrow (`←`, `.is-tonal-back`) keeps its tonal circle.
   - Header rows MUST use `align-items: flex-start` (never `align-items: center`, which shifts `×` downward when multi-line subtitles appear); center the title block optically with `min-height: var(--m3e-close-size); justify-content: center;`.
   - Mobile fullscreen (`.is-fullscreen` / `.is-fullscreen-sheet` / `.is-mobile-fullscreen`): `insetTop = calc(var(--m3e-safe-top) + var(--m3e-close-inset))`, `insetLeft = var(--m3e-close-inset)`.
   - Mobile bottom sheets with visible drag handle: handle zone sits in `height: var(--m3e-sheet-handle-clearance)` (`16px`) above `margin-top: var(--m3e-close-inset)`.
8. **No Hard-Edge Clipping (Full-Bleed + Dynamic Scroll Fade):**
   - Horizontal scrollers and swipe rows inside padded cards or `<m3e-dialog>` / `<m3e-sub-sheet>` MUST use `.m3e-bleed-x` (or matching negative `margin-inline` + matching `padding-inline`) so content rests aligned with the card/dialog padding while scrolling/swiping reaches the physical surface edge without inner vertical cut lines.
   - Intermediate wrappers (such as `m3e-light-control` `:host` and `.capsule-stage`) MUST NOT set `overflow-x: hidden` or `max-width: 100%` above a `.m3e-bleed-x` child.
   - Every horizontal scroller (`overflow-x: auto`) MUST attach `ScrollFadeController` (`src/utils/scroll-fade.ts`) with class `.m3e-scroll-fade` so `data-fade-left` / `data-fade-right` dynamically fade only edges with offscreen content via a fast non-linear `mask-image` (width `--m3e-scroll-fade-size: 14px`, `12px` on transparent dashboard cards). Do NOT apply `mask-image` to swipe-to-reveal rows (keep action buttons crisp). Never add `overscroll-behavior: contain` or `preventDefault()` on `touchmove` to horizontal scrollers.
9. **Opaque Physical Sheets & No Top Shadow Halo:**
   - Mobile bottom sheets (`<m3e-dialog>` and `<m3e-sub-sheet>`) MUST stay 100% opaque (`opacity: 1`) during open, drag-to-dismiss, and close animations — move the sheet strictly with `transform: translate3d(0, ..., 0)` and fade only the sibling scrim/backdrop element (never nest the sheet inside the faded backdrop).
   - Mobile bottom sheets and `<m3e-sub-sheet>` MUST set `box-shadow: none;` so the top rounded edge separates cleanly against the scrim with zero dark shadow halo above the drag handle.
   - All option selectors and sub-sheets MUST match `m3e-status-card`'s `select.*` reference popup: standard `X` close button (`--m3e-close-inset`, `--m3e-close-size`, `overflow: hidden`, `20px` icon — never chevron-down), solid surface, and uniform `<m3e-option-selector>` rows.
10. **Official Selector Trigger Primitives (`Single Selector` & `Multi Selectors`) & `<m3e-device-selectors>`:**
   - Every dropdown/option trigger that opens `<m3e-option-selector>` MUST use the two official primitives from `src/styles/m3e-primitives.ts` (`m3eSelectorStyles`) and `src/components/m3e-single-selector.ts`:
     - **Single Selector** (`<m3e-single-selector>` / `.m3e-selector-trigger`): full-width, `min-height: 66px`, `border-radius: 20px`, `background: var(--md-sys-color-surface-container-high)`, 2-line left text stack (bold label + muted current value with `'—'` fallback, **no** left icon by default), `mdi:chevron-down` on the right. Single-line custom pills with a left icon are forbidden.
     - **Multi Selectors** (`.m3e-selector-grid`): `repeat(2, minmax(0, 1fr))` max 2 items per row (`> :only-child { grid-column: 1 / -1; }`), composed of `<m3e-single-selector>` items.
   - `<m3e-device-selectors>` (`src/components/m3e-device-selectors.ts`) auto-discovers enabled, visible, non-diagnostic `select.*` entities from the same `device_id` (stripping redundant device-name prefix and deduplicating `excludeIds`). Mount it **only** on: `m3e-toggle-card.ts`, generic/fallback/custom views in `m3e-status-card.ts`, and `m3e-remote-card.ts`. Do **not** mount it on lights, climate/thermostat, media player, alarmo, lock, plant, calendar, todo, people, transit, train, gallery, alarm, timer, or assist popups.
11. **Alert Mode Primitive (`src/utils/alert-mode.ts` + `m3eAlertStyles` + `<m3e-alert-mode-editor>`):**
   - Evaluate alert rules strictly with `isAlertActive(hass, primaryEntityId, alertConfig)` (case-insensitive comma-separated `==`/`!=` and safe numeric `>`/`>=`/`<`/`<=`).
   - Apply pure M3 tonal roles (`error`, `tertiary`, `primary`, `secondary`) via `getAlertClasses(active, alertConfig)` + `m3eAlertStyles` (no off-theme hex colors). `.m3e-alert-pulse` runs a GPU-friendly `::after` breathing overlay and disables animation under `prefers-reduced-motion: reduce`.
   - Reuse `<m3e-alert-mode-editor>` (`src/editors/m3e-alert-mode-editor.ts`) for the native expandable editor submenu.

---

## 5. Architecture, Sizing, Editors & Release Gates

1. **Lightweight Stack & Hass Gate:** TypeScript + Lit 3.x + Vite single-file ESM (zero React, zero `@material/web`, zero runtime color-utilities). Every card MUST implement a strict `shouldUpdate(changedProps)` Hass Gate (ignoring unrelated `hass` ticks, including `PENDING_PROP` if using `PendingActionController`) and pause forwarding `hass` to child cards during `_isClosing`.
2. **Intrinsic Card Sizing (Sections, Stacks, Swipe Wrappers):**
   - `getCardSize()` returns `Math.ceil(realRenderedHeightPx / 50)`.
   - `getGridOptions()` returns `rows: 'auto'` + truthful `min_rows`.
   - `:host` uses `display: block; height: auto;` and `<ha-card>` uses `height: auto; min-height: 100%;` (never fixed `height: 100%` or `max-height`).
   - Render full intrinsic `min-height` on first render (even before `hass`/entity state arrives) and never leak outer vertical margins from first/last children.
3. **Native HA Editors, Suggestions & Localization:**
   - Lazy-load editors via `void import('../editors/...')` inside `getConfigElement()` (never top-level imports in `src/cards/*.ts`).
   - Build editors strictly with native HA primitives (`<ha-form>`, `<ha-expansion-panel outlined>`, `<ha-sortable handle-selector=".drag-handle">`, `<ha-button>`, `<ha-icon-button>`, `<ha-state-icon>`, `entity_name`, `hide_state`, `ui_state_content`, `type: 'expandable', name: '', flatten: true`) and native HA CSS tokens (`--ha-border-radius-lg`, `--outline-color`, `--divider-color`, etc.); lazy-render `<ha-form>` only for the expanded list row.
   - Implement `getStubConfig(hass)` on all cards and `getEntitySuggestion(hass, entityId)` on all entity-bound cards/badges in `src/index.ts` (pure container cards like `m3e-popup-card` omit it).
   - Localize all user-facing strings via `src/utils/i18n.ts` / `getLocale(this.hass)` (EN default, IT when `it`).
4. **Pre-Release Verification Gate:**
   - Run `npm run build`, `npm run audit:m3e` (zero violations, within bundle budget), and `npm run test:ui` (Playwright Chromium suite across `390×844`, `900×700`, `1280×800`).
   - Build output uses a single HACS-standard bundle `dist/m3e-cards.js` (`inlineDynamicImports: true`, `emptyOutDir: true`) via `vite.config.ts`; keep `dist/**` excluded in `.geminiignore` and `.vscode/settings.json` while keeping `dist/` tracked in git for Home Assistant.
   - `tests/harness.html` + `tests/layout.spec.ts` assert 7 invariants: zero `pageerror`, zero horizontal overflow, visible header / safe-area, zero `header`/`body`/`footer` overlap, real `scrollTop` scrolling on long lists, sub-sheet close isolation & DOM uniqueness (1 `<m3e-option-selector>` on `climate`, `.m3e-sheet-handle` visible only `< 768px`), and `m3e-popup-header-editor` event isolation (`actions` preserved). Update `tests/harness.html` and `tests/layout.spec.ts` whenever adding a new popup archetype or sub-sheet flow.
   - Grep `src/` to confirm zero occurrences of `.showModal(`, `animateDialogOpen(`, or `animateDialogClose(` outside `src/utils/dialog-motion.ts`.

---

## 6. Regole Anti-Regressione Obbligatorie (Lezioni Apprese — Non Violare Mai)

Rileggere queste 7 regole prima di modificare qualsiasi dialog, sheet, selettore, scroller o card:

1. **Safe-Area Immutabile con Sub-Sheet Annidati:**
   Aprire o chiudere un `<m3e-sub-sheet>` / selettore figlio non deve mai azzerare `--m3e-safe-top` / `--m3e-runtime-safe-top` né sovrascrivere `padding-top` del `<m3e-dialog>` padre su mobile/fullscreen. `<m3e-dialog>` deve usare `classMap(...)` (mai stringa `class=${...}`) e `dialog-motion.ts` mantiene sincronizzato anche `data-fullscreen-sheet` affinché nessun re-render Lit cancelli `is-fullscreen-sheet`.
2. **Two-Phase Close Lifecycle Rigoroso:**
   Mai svuotare dati, opzioni o smontare il DOM di un popup/selettore su `@m3e-close`. In Fase 1 (`@m3e-close`) si imposta **solo** `.open = false`; in Fase 2 (`@m3e-closed` / `@m3e-sub-closed`, emesso dopo il termine della WAAPI di uscita) si ripuliscono i dati e si smonta il nodo. Mai legare il mount (`&&` / `?`) di `<m3e-sub-sheet>` allo stesso booleano passato a `.open`.
3. **Opaque Physical Sheets & No Top Shadow:**
   Su mobile le surface dei bottom sheet e `<m3e-sub-sheet>` restano sempre a `opacity: 1` (in apertura, drag e chiusura — solo lo scrim sfuma) con `box-shadow: none` sul bordo superiore.
4. **Close Button Symmetry & Contrast (`--m3e-close-inset`):**
   `X` e `←` sempre equidistanti da bordo alto e sinistro (`align-items: flex-start`), `overflow: hidden` per contenere il ripple, icona `20px`; su header stile 1 e 2 la `X` è trasparente di default (cerchio di sfondo solo sopra mappe o immagini).
5. **Backdrop Close Guard su `pointerdown`:**
   Chiudere un dialog da click sul backdrop solo se sia `pointerdown` sia `click` hanno avuto origine sul backdrop (mai chiudere al rilascio di un long-press che sposta il layout aprendo un side-pane).
6. **Full-Bleed & Dynamic Scroll Fade (Zero Hard-Edge Clipping):**
   Usare `.m3e-bleed-x` senza `overflow-x: hidden` su wrapper intermedi; usare `ScrollFadeController` per il fade dinamico sugli scroller orizzontali.
7. **Verifica Dinamica Obbligatoria:**
   Dopo ogni modifica a dialog/sheet/selettori, non basta verificare lo stato aperto fermo — vanno sempre verificati i test Playwright su transizioni annidate e frame intermedi di chiusura (~60ms dopo il click su `X`).
8. **Altezza Unificata Badge (`--m3e-badge-height`):**
   Tutti i badge (`m3e-status-badge`: `style-split`, `style-dot`, `style-glance_icon`, `style-glance`, e `.icon-circle` di `m3e-glance-card`) DEVONO usare `var(--m3e-badge-height)` (`48px` in `src/styles/m3e-tokens.ts`) come unica sorgente di verità per altezza e diametro circolare. Per l'anello di avanzamento circolare (`.g-ring`) mantenere `r = (viewBoxSize - strokeWidth) / 2` (`viewBox="0 0 48 48"`, `stroke-width: 5.5`, `r: 21.25`) per zero clipping ai 4 lati.
9. **Default `mobileMode="auto"` (Soglia `82%`) vs `fullscreen` Esplicito Minimo:**
   - **Default obbligatorio (`mobileMode="auto"`):** tutti i popup (`m3e-media-popup`, `alarmo`, `binary_sensor`, `lock`, `toggle`/`switch`, `portainer`/`container`, `custom`, `light`, `light-group`, `climate`, `remote`, fallback, e vista `media` di `m3e-status-card`) DEVONO aprire come bottom sheet aderenti al contenuto (`height: auto`, `max-height: min(78dvh, calc(100dvh - var(--m3e-safe-top, 0px) - 72px))`). Solo se il contenuto naturale supera `0.82 * (innerHeight - safeTop)`, `<m3e-dialog>` promuove **one-way** a `is-mobile-fullscreen` (resettato sempre a `@m3e-closed` e al cambio entità/vista).
   - **`mobileFullscreen` esplicito (`100dvh`):** riservato **solo** a `m3e-multistate-popup` (feed Activity/History) e sensori numerici con grafico multi-periodo `D/W/M/3M` (`_resolveHistoryTarget()` truthy — mai `binary_sensor`).
   - **Bottom Sheet (`<m3e-sub-sheet>` e `mobile-mode="sheet"`):** tetto `min(78dvh, calc(100dvh - var(--m3e-safe-top, 0px) - 72px))`, drag handle visibile, `opacity: 1` e `box-shadow: none`.
10. **Multi-State History "Activity" & Matrice Default `history` Header Button:**
    - `<m3e-multistate-popup>` adotta il feed Google Home Activity (filter chips periodo `32px`/`8px` **senza** chevron dropdown, nessun titolo grande dello stato sopra le chip, intestazioni giorno, schede `border-radius: 20px`/`min-height: 76px`, icona nuda `24px` senza cerchio). In vista **single-entity**: riga 1 solo stato pulito (senza `- Nome`), riga 2 solo orario `HH:MM` (eventuale durata `· 42m`, mai nome area); in `multiEntity` include nome e area.
    - Il pulsante predefinito `history` (`action: 'm3e-history'`, apre `openM3EHistoryOverlay(...)`) appare di default **solo** su: `alarm_control_panel`, `lock`, `switch`, `input_boolean`, `climate`, `binary_sensor` (senza bottone history duplicato nella timeline 24h), `light` singole (no gruppi), `media_player` e `sensor` testuali/non numerici. Escluso di default su `plant`, sensori numerici con grafico, gruppi luci, `remote`, selettori, `calendar`, `todo`, `timer`, `alarm`, `distribution`, `popup-card`, `multistate-popup`, `people`, `transit`, `train`, `gallery`, `assist`. Resta sempre aggiungibile manualmente in `<m3e-popup-header-editor>`.
- **Mobile Dialog Sizing Content-Driven (`<m3e-dialog>` & `<m3e-sub-sheet>`):**
  - **Zero altezze fisse, zero `78dvh`/`80dvh` sui popup primari, zero `mobileFullscreen={true}` hardcoded:** ogni `<m3e-dialog>` su mobile (`<= 600px`) misura la propria altezza naturale reale con `height: auto; min-height: 0; max-height: none;`.
  - Se `naturalHeight <= window.innerHeight - safeTop - 24` → resta **bottom sheet aderente** (`border-radius: 28px 28px 0 0`, `.m3e-dialog-body` con `flex: 0 0 auto; overflow-y: visible;`, zero scroll interno e zero spazio vuoto).
  - Se `naturalHeight > window.innerHeight - safeTop - 24` → auto-promozione one-way a **`.is-mobile-fullscreen`** (`height: 100dvh; border-radius: 0; padding-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset))`, `.m3e-dialog-body` scorrevole con `flex: 1 1 auto; min-height: 0; overflow-y: auto;`). Reset completo solo su `@m3e-closed`.
  - `<m3e-sub-sheet>` usa sempre `height: auto` con tetto sicuro `max-height: calc(100dvh - var(--m3e-safe-top, 0px) - 56px)`.
- **Icone Dinamiche Material 3 Expressive (`<m3e-dynamic-icon>` + `<m3e-dynamic-icon-editor>`):**
  - Catalogo curato di 13 icone ufficiali Material Symbols Rounded `weight 500` (`@material-symbols/svg-500`, `viewBox="0 -960 960 960"`, `src/utils/dynamic-icon-paths.ts`): `thermometer`, `water_drop`, `lightbulb`, `light_group`, `battery`, `blinds`, `speaker`, `wifi`, `bolt`, `soil_moisture`, `flame`, `sun`, `timer` (pass-through sicuro a `<ha-icon>` per eventuali ID legacy rimossi).
  - Opt-in (`dynamic_icon.enabled`, default `false`): se disattivata o non risolta in `'auto'`, pass-through trasparente a `<ha-icon>`. ID `<clipPath>` univoci per istanza, transizione `320ms cubic-bezier(0.2, 0, 0, 1)` (rispetta `prefers-reduced-motion`).
  - Statistiche Long-Term (`src/utils/dynamic-icon-stats.ts`, opt-in `auto_history: true`): usa **solo** `recorder/statistics_during_period` con `types: ['min', 'max']`, `history_days` cappato rigorosamente `1..30` (default `7`), micro-batch `50ms`, cache `30 min`, guardia anti-sbalzi `minSpan` e fallback zero-flicker.
  - Editor `<m3e-dynamic-icon-editor>` montato subito sotto `<m3e-popup-header-editor>` (incluso automaticamente in `M3eSchemaHeaderEditor`).

---

## 7. Workflow di Stabilizzazione & Regole Build/Tag (OBBLIGATORIO)

Il progetto è in fase di **stabilizzazione, bugfix mirati e preparazione alla condivisione community**. Queste regole sono vincolanti su ogni turno:

1. **ZERO Tag Git Casuali:** è **severamente vietato** creare `git tag`, modificare/bumpare la versione in `package.json` o preparare release finché l'utente non lo richiede esplicitamente.
2. **ZERO Build Automatiche a Ogni Modifica:** **NON** eseguire `npm run build` (e non rigenerare/sporcare `dist/m3e-cards.js`) automaticamente dopo ogni singolo intervento. Durante i bugfix usa controlli leggeri (`npx tsc --noEmit`, `npm run audit:m3e` o test mirati) ed esegui `npm run build` **solo quando richiesto esplicitamente dall'utente** oppure quando serve verificare il bundle finale prima di un test reale su Home Assistant.
3. **Modalità Bugfix & Stabilizzazione:** privilegia fix chirurgici e non invasivi; evita refactor non richiesti, nuove feature spontanee o cambi di architettura senza approvazione esplicita dell'utente.
