import { css } from 'lit';

/**
 * Universal Material 3 Expressive Component Primitives.
 *
 * Single source of truth for all recurring official M3 / M3E UI components across
 * cards and popups. Composed into `m3eBaseStyles` in `src/styles/m3e-tokens.ts`
 * so every card inherits these primitives automatically.
 *
 * Pair interactive controls with `m3ePress` / `triggerM3EPress` from `src/utils/m3e-press.ts`.
 */
export const m3ePrimitivesStyles = css`
  /* =========================================================================
     0. UNIVERSAL RADIAL RIPPLE (spawned by m3ePress / triggerM3EPress)
     ========================================================================= */
  @keyframes m3e-ripple-expand {
    from {
      transform: translate(-50%, -50%) scale(0);
    }
    to {
      transform: translate(-50%, -50%) scale(1);
    }
  }

  .m3e-ripple {
    position: absolute !important;
    border-radius: 50%;
    background: currentColor;
    opacity: 0.12;
    pointer-events: none;
    z-index: 0;
    transform: translate(-50%, -50%) scale(0);
    animation: m3e-ripple-expand 240ms cubic-bezier(0.2, 0, 0, 1) forwards;
    transition: opacity 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-ripple.is-fading {
    opacity: 0 !important;
  }

  /* =========================================================================
     1. M3E CONNECTED BUTTON GROUP (Horizontal & Vertical)
     ========================================================================= */
  .m3e-connected-group {
    display: flex;
    align-items: stretch;
    gap: 2px;
  }

  .m3e-connected-group.is-vertical {
    flex-direction: column;
  }

  .m3e-connected-btn {
    --_r-outer: var(--m3e-connected-outer-radius, 26px);
    --_r-inner: 8px;
    --_tl: var(--_r-inner);
    --_tr: var(--_r-inner);
    --_br: var(--_r-inner);
    --_bl: var(--_r-inner);

    position: relative;
    overflow: hidden;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    border-radius: var(--_tl) var(--_tr) var(--_br) var(--_bl);
    transition:
      border-radius var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      background-color 180ms cubic-bezier(0.2, 0, 0, 1),
      color 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-connected-btn > * {
    position: relative;
    z-index: 1;
  }

  .m3e-connected-btn > .m3e-ripple {
    position: absolute;
    z-index: 0;
  }

  .m3e-connected-group:not(.is-vertical) > .m3e-connected-btn:first-child {
    --_tl: var(--_r-outer);
    --_bl: var(--_r-outer);
  }

  .m3e-connected-group:not(.is-vertical) > .m3e-connected-btn:last-child {
    --_tr: var(--_r-outer);
    --_br: var(--_r-outer);
  }

  .m3e-connected-group.is-vertical > .m3e-connected-btn:first-child {
    --_tl: var(--_r-outer);
    --_tr: var(--_r-outer);
  }

  .m3e-connected-group.is-vertical > .m3e-connected-btn:last-child {
    --_bl: var(--_r-outer);
    --_br: var(--_r-outer);
  }

  .m3e-connected-btn.is-pressed {
    --_r-inner: 4px;
  }

  .m3e-connected-btn.is-selected:not(.is-pressed) {
    --_r-inner: var(--_r-outer);
  }

  /* =========================================================================
     2. M3E SQUARE FAB / TONAL SQUARE BUTTON (fixed ~28% radius, zero scale)
     ========================================================================= */
  .m3e-square-fab {
    position: relative;
    overflow: hidden;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    border: 0;
    padding: 0;
    border-radius: var(--m3e-fab-radius, 16px);
    background: var(--md-sys-color-primary-container, #4c5c92);
    color: var(--md-sys-color-on-primary-container, #ced7ff);
    display: grid;
    place-items: center;
    cursor: pointer;
    transition:
      background-color 180ms cubic-bezier(0.2, 0, 0, 1),
      color 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-square-fab.is-elevated {
    box-shadow: var(--md-sys-elevation-level3, 0 4px 12px rgba(0, 0, 0, 0.16));
  }

  .m3e-square-fab > * {
    position: relative;
    z-index: 1;
  }

  .m3e-square-fab > .m3e-ripple {
    position: absolute;
    z-index: 0;
  }

  /* =========================================================================
     3. M3E ISOLATED CIRCULAR ICON BUTTON (50% -> squircle on .is-pressed)
     ========================================================================= */
  .m3e-icon-btn {
    position: relative;
    overflow: hidden;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    border-radius: var(--m3e-icon-btn-radius, 50%);
    transition:
      border-radius var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      background-color 180ms cubic-bezier(0.2, 0, 0, 1),
      color 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-icon-btn.is-pressed {
    border-radius: var(--m3e-icon-btn-pressed-radius, 14px);
  }

  .m3e-icon-btn > * {
    position: relative;
    z-index: 1;
  }

  .m3e-icon-btn > .m3e-ripple {
    position: absolute;
    z-index: 0;
  }

  /* =========================================================================
     4. M3 FILLED / TONAL / OUTLINED / TEXT PILL BUTTONS
     ========================================================================= */
  .m3e-btn-filled,
  .m3e-btn-tonal,
  .m3e-btn-outlined,
  .m3e-btn-text {
    position: relative;
    overflow: hidden;
    appearance: none;
    height: var(--m3e-btn-height, 44px);
    padding: 0 20px;
    border: 0;
    border-radius: 22px;
    font-family: inherit;
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0.1px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition:
      border-radius var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      background-color 180ms cubic-bezier(0.2, 0, 0, 1),
      color 180ms cubic-bezier(0.2, 0, 0, 1),
      opacity 150ms ease;
  }

  .m3e-btn-filled > *,
  .m3e-btn-tonal > *,
  .m3e-btn-outlined > *,
  .m3e-btn-text > * {
    position: relative;
    z-index: 1;
  }

  .m3e-btn-filled > .m3e-ripple,
  .m3e-btn-tonal > .m3e-ripple,
  .m3e-btn-outlined > .m3e-ripple,
  .m3e-btn-text > .m3e-ripple {
    position: absolute;
    z-index: 0;
  }

  .m3e-btn-filled {
    background: var(--md-sys-color-primary, #b5c4ff);
    color: var(--md-sys-color-on-primary, #1c2d60);
  }

  .m3e-btn-tonal {
    background: var(--md-sys-color-secondary-container, #40465c);
    color: var(--md-sys-color-on-secondary-container, #dbe1ff);
  }

  .m3e-btn-outlined {
    background: transparent;
    color: var(--md-sys-color-primary, #b5c4ff);
    border: 1px solid var(--md-sys-color-outline, #8f909a);
  }

  .m3e-btn-text {
    background: transparent;
    color: var(--md-sys-color-primary, #b5c4ff);
    padding: 0 12px;
  }

  .m3e-btn-filled.is-pressed:not(:disabled),
  .m3e-btn-tonal.is-pressed:not(:disabled),
  .m3e-btn-outlined.is-pressed:not(:disabled),
  .m3e-btn-text.is-pressed:not(:disabled) {
    border-radius: 12px;
  }

  .m3e-btn-filled:disabled,
  .m3e-btn-tonal:disabled,
  .m3e-btn-outlined:disabled,
  .m3e-btn-text:disabled {
    opacity: 0.38;
    cursor: default;
  }

  /* =========================================================================
     5. M3 OUTLINED SEGMENTED BUTTON (with animated checkmark)
     ========================================================================= */
  .m3e-segmented-btn {
    display: grid;
    grid-template-columns: 1fr 1fr;
    height: 40px;
    border: 1px solid var(--md-sys-color-outline, #8f909a);
    border-radius: 20px;
    background-color: transparent;
    overflow: hidden;
    box-sizing: border-box;
  }

  .m3e-seg-option {
    position: relative;
    overflow: hidden;
    appearance: none;
    border: none;
    background: transparent;
    color: var(--md-sys-color-on-surface, #e4e2e7);
    font-family: inherit;
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0.1px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0 12px;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 200ms cubic-bezier(0.2, 0, 0, 1),
      color 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-seg-option > * {
    position: relative;
    z-index: 1;
  }

  .m3e-seg-option > .m3e-ripple {
    position: absolute;
    z-index: 0;
  }

  .m3e-seg-option + .m3e-seg-option {
    border-left: 1px solid var(--md-sys-color-outline, #8f909a);
  }

  .m3e-seg-option.selected,
  .m3e-seg-option.active {
    background-color: var(--md-sys-color-secondary-container, #40465c);
    color: var(--md-sys-color-on-secondary-container, #dbe1ff);
    font-weight: 600;
  }

  /* =========================================================================
     5b. GOOGLE HOME SPLIT / SEGMENTED CONTROL (.m3e-gh-segmented)
     Locked "D" ends, sharp 0px center cut, zero divider, radial tonal fill
     + 1.5px inset perimeter border on active/pulsing segment.
     ========================================================================= */
  .m3e-gh-segmented {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 0 !important;
    width: 100%;
    min-height: var(--m3e-gh-seg-height, 56px);
    border-radius: 9999px;
    background: var(--m3e-gh-seg-bg, var(--md-sys-color-surface-container-high, #282930));
    overflow: hidden;
    box-sizing: border-box;
  }

  .m3e-gh-seg-btn {
    position: relative;
    overflow: hidden;
    appearance: none;
    border: 0;
    margin: 0;
    min-height: var(--m3e-gh-seg-height, 56px);
    padding: 0 16px;
    background: transparent;
    color: var(--md-sys-color-on-surface, #e3e2e6);
    font: inherit;
    font-size: 14.5px;
    font-weight: 500;
    letter-spacing: 0.1px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transform: none !important;
    box-sizing: border-box;
    transition:
      color 180ms cubic-bezier(0.2, 0, 0, 1),
      background-color 180ms cubic-bezier(0.2, 0, 0, 1),
      box-shadow 220ms cubic-bezier(0.2, 0, 0, 1);
  }

  /* Locked "D" geometry: never morph corners on hover, press, or selection */
  .m3e-gh-segmented > .m3e-gh-seg-btn:first-child {
    border-radius: 9999px 0 0 9999px !important;
  }

  .m3e-gh-segmented > .m3e-gh-seg-btn:last-child {
    border-radius: 0 9999px 9999px 0 !important;
  }

  .m3e-gh-segmented > .m3e-gh-seg-btn:not(:first-child):not(:last-child) {
    border-radius: 0 !important;
  }

  /* Radial tonal fill anchored at tap point (--_gh-x / --_gh-y) */
  .m3e-gh-seg-btn::before {
    content: '';
    position: absolute;
    left: var(--_gh-x, 50%);
    top: var(--_gh-y, 50%);
    width: 260%;
    aspect-ratio: 1 / 1;
    border-radius: 50%;
    background: var(--m3e-gh-seg-active-bg, var(--md-sys-color-secondary-container, #40465c));
    transform: translate(-50%, -50%) scale(0);
    opacity: 0;
    pointer-events: none;
    z-index: 0;
    transition:
      transform 340ms cubic-bezier(0.2, 0, 0, 1),
      opacity 220ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-gh-seg-btn.is-selected::before,
  .m3e-gh-seg-btn.is-pulsing::before {
    transform: translate(-50%, -50%) scale(1);
    opacity: 1;
  }

  .m3e-gh-seg-btn > * {
    position: relative;
    z-index: 1;
  }

  .m3e-gh-seg-btn > .m3e-ripple {
    position: absolute;
    z-index: 0;
  }

  .m3e-gh-seg-btn ha-icon {
    --mdc-icon-size: 18px;
    flex: 0 0 auto;
    display: inline-flex;
  }

  .m3e-gh-seg-btn:hover:not(.is-selected):not(.is-pulsing) {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }

  .m3e-gh-seg-btn.is-selected,
  .m3e-gh-seg-btn.is-pulsing {
    color: var(--m3e-gh-seg-active-fg, var(--md-sys-color-on-secondary-container, #dbe1ff));
    font-weight: 600;
    box-shadow: inset 0 0 0 1.5px
      var(
        --m3e-gh-seg-active-border,
        color-mix(in srgb, var(--md-sys-color-on-secondary-container, #dbe1ff) 42%, transparent)
      );
  }

  .m3e-gh-seg-btn:focus-visible {
    outline: 2px solid var(--md-sys-color-primary, #4c5c92);
    outline-offset: -3px;
  }

  .m3e-seg-check-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 0;
    opacity: 0;
    margin-right: 0;
    overflow: hidden;
    transform: scale(0.5);
    transition:
      width 200ms cubic-bezier(0.2, 0, 0, 1),
      margin-right 200ms cubic-bezier(0.2, 0, 0, 1),
      opacity 160ms ease,
      transform 200ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-seg-check-wrap.is-shown {
    width: 18px;
    margin-right: 6px;
    opacity: 1;
    transform: scale(1);
  }

  .m3e-seg-check {
    --mdc-icon-size: 18px;
  }

  /* =========================================================================
     6. M3 FILTER & ASSIST CHIPS (8px fixed radius + animated checkmark)
     ========================================================================= */
  .m3e-chips-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .m3e-filter-chip,
  .m3e-assist-chip {
    position: relative;
    overflow: hidden;
    appearance: none;
    border: 1px solid var(--md-sys-color-outline, #8f909a);
    background: transparent;
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
    height: 32px;
    padding: 0 16px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: inherit;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color 200ms cubic-bezier(0.2, 0, 0, 1),
      border-color 180ms cubic-bezier(0.2, 0, 0, 1),
      color 180ms cubic-bezier(0.2, 0, 0, 1),
      padding 200ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-filter-chip > *,
  .m3e-assist-chip > * {
    position: relative;
    z-index: 1;
  }

  .m3e-filter-chip > .m3e-ripple,
  .m3e-assist-chip > .m3e-ripple {
    position: absolute;
    z-index: 0;
  }

  .m3e-filter-chip:hover,
  .m3e-assist-chip:hover {
    background-color: color-mix(in srgb, var(--md-sys-color-on-surface, #e4e2e7) 8%, transparent);
  }

  .m3e-filter-chip.selected {
    border-color: transparent;
    padding: 0 16px 0 8px;
    background-color: var(--md-sys-color-secondary-container, #40465c);
    color: var(--md-sys-color-on-secondary-container, #dbe1ff);
    font-weight: 600;
  }

  .m3e-chip-check-wrap {
    display: inline-flex;
    align-items: center;
    width: 0;
    opacity: 0;
    margin-right: 0;
    overflow: hidden;
    transform: scale(0.5);
    transition:
      width 200ms cubic-bezier(0.2, 0, 0, 1),
      margin-right 200ms cubic-bezier(0.2, 0, 0, 1),
      opacity 160ms ease,
      transform 200ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-chip-check-wrap.is-shown {
    width: 18px;
    margin-right: 2px;
    opacity: 1;
    transform: scale(1);
  }

  .m3e-chip-icon {
    --mdc-icon-size: 18px;
  }

  /* =========================================================================
     7. M3 EXPRESSIVE SWITCH (52x32 track, 16px/24px/28px thumb, 40px state layer)
     ========================================================================= */
  .m3e-switch {
    position: relative;
    appearance: none;
    box-sizing: border-box;
    width: 52px;
    height: 32px;
    border-radius: 9999px;
    border: none;
    box-shadow: inset 0 0 0 2px var(--md-sys-color-outline, #8f909a);
    background: var(--md-sys-color-surface-container-highest, #343438);
    padding: 0;
    cursor: pointer;
    flex-shrink: 0;
    overflow: visible;
    touch-action: pan-y;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition:
      background-color var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1)),
      box-shadow var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1));
  }

  /* Invisible hit-area expansion to guarantee >= 48x48px touch target */
  .m3e-switch::after {
    content: '';
    position: absolute;
    inset: -8px -2px;
  }

  .m3e-switch.is-on:not(.is-drag-off),
  .m3e-switch[aria-checked='true']:not(.is-drag-off),
  .m3e-switch.is-drag-on {
    box-shadow: none;
    background: var(--md-sys-color-primary, #b5c4ff);
  }

  .m3e-switch:disabled {
    opacity: 0.38;
    cursor: default;
    pointer-events: none;
  }

  .m3e-switch-thumb {
    position: absolute;
    left: 16px;
    top: 16px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--md-sys-color-outline, #8f909a);
    color: var(--md-sys-color-surface-container-highest, #343438);
    display: grid;
    place-items: center;
    pointer-events: none;
    transform: translate(-50%, -50%) translateX(var(--_switch-x, 0px));
    transition:
      transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      width var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      height var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      background-color var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1)),
      color var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1));
  }

  /* Circular 40x40px state layer centered on thumb (follows drag, never clipped by track) */
  .m3e-switch-thumb::before {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
    background: var(--md-sys-color-on-surface, #e4e2e7);
    opacity: 0;
    transition:
      opacity 150ms cubic-bezier(0.2, 0, 0, 1),
      background-color 150ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-switch.is-on:not(.is-drag-off) .m3e-switch-thumb::before,
  .m3e-switch[aria-checked='true']:not(.is-drag-off) .m3e-switch-thumb::before,
  .m3e-switch.is-drag-on .m3e-switch-thumb::before {
    background: var(--md-sys-color-primary, #b5c4ff);
  }

  .m3e-switch:hover:not(:disabled) .m3e-switch-thumb::before {
    opacity: 0.08;
  }

  .m3e-switch:focus-visible .m3e-switch-thumb::before,
  .m3e-switch.is-pressed:not(:disabled) .m3e-switch-thumb::before,
  .m3e-switch.is-dragging:not(:disabled) .m3e-switch-thumb::before {
    opacity: 0.1;
  }

  .m3e-switch.has-icon .m3e-switch-thumb,
  .m3e-switch:has(ha-icon, svg) .m3e-switch-thumb {
    width: 24px;
    height: 24px;
  }

  .m3e-switch.is-on:not(.is-drag-off) .m3e-switch-thumb,
  .m3e-switch[aria-checked='true']:not(.is-drag-off) .m3e-switch-thumb,
  .m3e-switch.is-drag-on .m3e-switch-thumb {
    --_switch-x: 20px;
    width: 24px;
    height: 24px;
    background: var(--md-sys-color-on-primary, #1c2d60);
    color: var(--md-sys-color-on-primary-container, var(--md-sys-color-primary, #b5c4ff));
  }

  .m3e-switch.is-pressed:not(:disabled) .m3e-switch-thumb,
  .m3e-switch.is-dragging:not(:disabled) .m3e-switch-thumb,
  .m3e-switch:active:not(:disabled) .m3e-switch-thumb {
    width: 28px;
    height: 28px;
  }

  .m3e-switch.is-dragging .m3e-switch-thumb {
    transition:
      width var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      height var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
      background-color var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1)),
      color var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1));
  }

  .m3e-switch-thumb ha-icon {
    position: relative;
    z-index: 1;
    --mdc-icon-size: 16px;
  }

  .m3e-switch-thumb svg {
    position: relative;
    z-index: 1;
    width: 16px;
    height: 16px;
  }

  /* =========================================================================
     8. M3 FILLED TEXT FIELD (4px top corners, bottom active indicator)
     ========================================================================= */
  .m3e-text-field {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-height: 56px;
    padding: 8px 16px;
    border-radius: 4px 4px 0 0;
    background-color: var(--md-sys-color-surface-container-highest, #343438);
    border-bottom: 1px solid var(--md-sys-color-on-surface-variant, #c5c6d1);
    box-sizing: border-box;
    transition: border-color 150ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-text-field:focus-within {
    border-bottom: 2px solid var(--md-sys-color-primary, #b5c4ff);
    padding-bottom: 7px;
  }

  .m3e-tf-label {
    font-size: 12px;
    font-weight: 500;
    line-height: 16px;
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
  }

  .m3e-text-field:focus-within .m3e-tf-label {
    color: var(--md-sys-color-primary, #b5c4ff);
  }

  .m3e-tf-input {
    width: 100%;
    border: 0;
    padding: 0;
    background: transparent;
    color: var(--md-sys-color-on-surface, #e4e2e7);
    caret-color: var(--md-sys-color-primary, #b5c4ff);
    font-family: inherit;
    font-size: 16px;
    line-height: 24px;
    outline: none;
  }

  .m3e-tf-input::placeholder {
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
    opacity: 0.7;
  }

  /* =========================================================================
     9. M3 BOTTOM SHEET / DIALOG CHROME (Handle, Header, Static Close X)
     ========================================================================= */
  .m3e-sheet-handle-zone {
    display: flex;
    justify-content: center;
    padding: 4px 0 6px;
    cursor: grab;
    touch-action: none;
  }

  .m3e-sheet-handle {
    width: 36px;
    height: 4px;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--md-sys-color-on-surface-variant, #c5c6d1) 42%, transparent);
  }

  .m3e-dialog-header {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  /* Symmetric top/left optical inset on first-level popups without drag handle */
  .m3e-dialog-header:first-child {
    margin-inline: calc(var(--m3e-close-inset) - var(--m3e-header-bleed-x, 20px));
  }

  /* Close X is intentionally static (zero transform/border-radius animation) */
  .m3e-close-btn {
    position: relative;
    appearance: none;
    flex: 0 0 var(--m3e-close-size, 40px);
    width: var(--m3e-close-size, 40px);
    height: var(--m3e-close-size, 40px);
    align-self: flex-start;
    border: 0;
    padding: 0;
    border-radius: 9999px;
    overflow: hidden;
    background: transparent;
    color: var(--md-sys-color-on-surface, #e4e2e7);
    display: grid;
    place-items: center;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-close-btn:hover {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }

  .m3e-close-btn.is-over-media {
    background: var(--md-sys-color-surface-container-high, #28292e);
  }

  .m3e-close-btn.is-over-media:hover {
    background: var(--md-sys-color-surface-container-highest, #343438);
  }

  .m3e-close-btn:focus-visible {
    outline: 2px solid var(--md-sys-color-primary, #b5c4ff);
    outline-offset: 2px;
  }

  .m3e-close-btn ha-icon,
  .m3e-close-btn svg {
    width: var(--m3e-close-icon-size, 20px);
    height: var(--m3e-close-icon-size, 20px);
    --mdc-icon-size: var(--m3e-close-icon-size, 20px);
    flex-shrink: 0;
  }

  /* =========================================================================
     10. M3 EXPRESSIVE SEGMENTED LIST (2px gap, 16px outer / 4px inner)
     ========================================================================= */
  .m3e-segmented-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .m3e-seg-item {
    position: relative;
    overflow: hidden;
    appearance: none;
    border: none;
    width: 100%;
    text-align: left;
    background-color: var(--md-sys-color-surface-container-high, #292a2e);
    color: var(--md-sys-color-on-surface, #e4e2e7);
    border-radius: 4px;
    transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-seg-item:first-child {
    border-top-left-radius: var(--m3e-seg-list-outer-radius, 16px);
    border-top-right-radius: var(--m3e-seg-list-outer-radius, 16px);
  }

  .m3e-seg-item:last-child {
    border-bottom-left-radius: var(--m3e-seg-list-outer-radius, 16px);
    border-bottom-right-radius: var(--m3e-seg-list-outer-radius, 16px);
  }

  /* =========================================================================
     11. M3 CHECKBOX (18x18 box, 40px state layer, SVG tick draw + bounce)
     ========================================================================= */
  @keyframes m3e-check-bounce {
    0% {
      transform: scale(1);
    }
    35% {
      transform: scale(0.84);
    }
    75% {
      transform: scale(1.08);
    }
    100% {
      transform: scale(1);
    }
  }

  .m3e-check-btn {
    appearance: none;
    border: none;
    position: relative;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: transparent;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    cursor: pointer;
    padding: 0;
    -webkit-tap-highlight-color: transparent;
  }

  .m3e-check-state-layer {
    position: absolute;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: transparent;
    pointer-events: none;
    transition:
      background-color 180ms cubic-bezier(0.2, 0, 0, 1),
      transform 200ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-check-btn:hover .m3e-check-state-layer {
    background: color-mix(in srgb, var(--md-sys-color-on-surface, #e4e2e7) 8%, transparent);
  }

  .m3e-check-btn.is-checked:hover .m3e-check-state-layer {
    background: color-mix(in srgb, var(--md-sys-color-primary, #b5c4ff) 12%, transparent);
  }

  .m3e-check-btn:active .m3e-check-state-layer {
    background: color-mix(in srgb, var(--md-sys-color-primary, #b5c4ff) 20%, transparent);
    transform: scale(1.06);
  }

  .m3e-check-box {
    position: relative;
    z-index: 1;
    width: 18px;
    height: 18px;
    border-radius: 2px;
    border: 2px solid var(--md-sys-color-on-surface-variant, #c5c6d1);
    background: transparent;
    display: grid;
    place-items: center;
    box-sizing: border-box;
    transition:
      background-color 160ms cubic-bezier(0.2, 0, 0, 1),
      border-color 160ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-check-btn.is-checked .m3e-check-box {
    background: var(--md-sys-color-primary, #b5c4ff);
    border-color: var(--md-sys-color-primary, #b5c4ff);
    animation: m3e-check-bounce 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .m3e-check-svg {
    width: 14px;
    height: 14px;
    display: block;
  }

  .m3e-check-path {
    fill: none;
    stroke: var(--md-sys-color-on-primary, #1c2d60);
    stroke-width: 2.2;
    stroke-linecap: square;
    stroke-linejoin: miter;
    stroke-dasharray: 18;
    stroke-dashoffset: 18;
    transition: stroke-dashoffset 220ms cubic-bezier(0.2, 0, 0, 1) 40ms;
  }

  .m3e-check-btn.is-checked .m3e-check-path {
    stroke-dashoffset: 0;
  }

  /* =========================================================================
     12. GOOGLE HOME TILE ANATOMY (.m3e-tile / .is-compact / .is-pill)
     ========================================================================= */
  .m3e-tile {
    display: flex;
    align-items: center;
    min-height: 84px;
    padding: 12px 12px 12px 14px;
    gap: 10px;
    border-radius: var(--ha-card-border-radius, 28px);
    box-sizing: border-box;
    transition: border-radius var(--m3e-spring-spatial-default, 500ms cubic-bezier(0.2, 0, 0, 1));
  }

  .m3e-tile.is-compact {
    min-height: 56px;
    padding: 8px 10px 8px 12px;
    gap: 8px;
  }

  .m3e-tile.is-active,
  .m3e-tile.is-pill {
    border-radius: 9999px;
  }

  .m3e-tile-icon {
    width: 24px;
    height: 24px;
    flex: 0 0 24px;
    display: grid;
    place-items: center;
  }

  .m3e-tile-info {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .m3e-tile-title {
    font-size: 14.5px;
    line-height: 18px;
    font-weight: 600;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-word;
  }

  .m3e-tile-subtitle {
    font-size: 13px;
    line-height: 17px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .m3e-tile-chevron {
    width: 18px;
    height: 18px;
    flex: 0 0 18px;
    margin-inline-start: -8px;
    opacity: 0.7;
  }

  /* =========================================================================
     13. PASSIVE STATUS RING (.m3e-status-ring)
     ========================================================================= */
  .m3e-status-ring {
    width: var(--m3e-ring-size, 180px);
    height: var(--m3e-ring-size, 180px);
    border-radius: 50%;
    border: 14px solid var(--md-sys-color-surface-container-highest, #323236);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding-inline: 12px;
    text-align: center;
    box-sizing: border-box;
    transition: border-color var(--m3e-spring-effects-default, 250ms cubic-bezier(0.2, 0, 0, 1));
  }

  .m3e-status-ring.is-active {
    border-color: var(--m3e-ring-accent, var(--md-sys-color-primary-container, #364067));
  }

  .m3e-status-ring-icon {
    width: 28px;
    height: 28px;
    color: var(--md-sys-color-on-surface, #e3e2e6);
    display: grid;
    place-items: center;
  }

  .m3e-status-ring-value {
    font-size: 22px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    text-align: center;
    color: var(--md-sys-color-on-surface, #e3e2e6);
  }

  .m3e-status-ring-label {
    font-size: 13px;
    text-align: center;
    color: var(--md-sys-color-on-surface-variant, #c4c6d0);
  }

  /* =========================================================================
     M3E COLLAPSIBLE SECTION (native CSS grid 0fr/1fr, zero jump/flicker)
     ========================================================================= */
  .m3e-collapse-group {
    display: flex;
    flex-direction: column;
  }

  .m3e-collapse-header {
    position: relative;
    overflow: hidden;
    appearance: none;
    border: none;
    width: 100%;
    min-height: 54px;
    padding: 8px 16px;
    background: var(--md-sys-color-surface-container-high, #292a2e);
    color: var(--md-sys-color-on-surface, #e4e2e7);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    -webkit-tap-highlight-color: transparent;
    transition:
      border-radius 320ms cubic-bezier(0.2, 0, 0, 1),
      background-color 180ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-collapse-header:hover {
    background: var(--md-sys-color-surface-container-highest, #343438);
  }

  .m3e-collapse-header.expanded {
    border-radius: 20px 20px 4px 4px;
  }

  .m3e-collapse-header.collapsed {
    border-radius: 20px;
  }

  .m3e-collapse-title-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1;
  }

  .m3e-collapse-icon {
    --mdc-icon-size: 20px;
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
    flex-shrink: 0;
  }

  .m3e-collapse-chevron-pill {
    width: 32px;
    height: 32px;
    border-radius: 9999px;
    background: var(--md-sys-color-surface-container, #1f1f23);
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }

  .m3e-collapse-chevron {
    --mdc-icon-size: 20px;
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
    flex-shrink: 0;
    transition: transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1));
  }

  .m3e-collapse-chevron.rotated {
    transform: rotate(180deg);
  }

  .m3e-collapse {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
      grid-template-rows 340ms cubic-bezier(0.2, 0, 0, 1),
      opacity 240ms cubic-bezier(0.2, 0, 0, 1),
      margin-top 340ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-collapse.expanded {
    grid-template-rows: 1fr;
    opacity: 1;
    margin-top: 2px;
  }

  .m3e-collapse-inner {
    overflow: hidden;
    min-height: 0;
  }
`;

/**
 * Official M3E selector trigger primitives:
 * - Primitive 1 (Single Selector): `.m3e-selector-trigger`
 * - Primitive 2 (Multi Selectors): `.m3e-selector-grid` (max 2 per row)
 */
export const m3eSelectorStyles = css`
  .m3e-selector-trigger {
    position: relative;
    overflow: hidden;
    width: 100%;
    min-height: 66px;
    padding: 12px 16px;
    border: 0;
    border-radius: 20px;
    background: var(--md-sys-color-surface-container-high, #292a2e);
    color: var(--md-sys-color-on-surface, #e4e2e7);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    text-align: left;
    font-family: inherit;
    box-sizing: border-box;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    transition:
      transform var(--m3e-spring-spatial-fast),
      background-color var(--m3e-spring-effects-fast);
  }

  .m3e-selector-trigger:active:not(:disabled),
  .m3e-selector-trigger.is-pressed:not(:disabled) {
    transform: scale(0.98);
  }

  .m3e-selector-trigger:focus-visible {
    outline: 2px solid var(--md-sys-color-primary);
    outline-offset: 2px;
  }

  .m3e-selector-trigger:disabled {
    opacity: 0.38;
    cursor: not-allowed;
  }

  .m3e-selector-left {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .m3e-selector-icon {
    --mdc-icon-size: 22px;
    width: 22px;
    height: 22px;
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
    flex-shrink: 0;
  }

  .m3e-selector-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1 1 auto;
    gap: 2px;
  }

  .m3e-selector-title {
    font-size: 14.5px;
    font-weight: 600;
    line-height: 18px;
    color: var(--md-sys-color-on-surface, #e4e2e7);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .m3e-selector-value {
    font-size: 14px;
    font-weight: 400;
    line-height: 20px;
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .m3e-selector-chevron {
    position: relative;
    z-index: 1;
    --mdc-icon-size: 20px;
    width: 20px;
    height: 20px;
    color: var(--md-sys-color-on-surface-variant, #c5c6d1);
    flex-shrink: 0;
  }

  .m3e-selector-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    width: 100%;
    box-sizing: border-box;
  }

  .m3e-selector-grid > :only-child {
    grid-column: 1 / -1;
  }
`;

/**
 * Shared Alert Mode tonal roles & GPU-friendly breathing pulse primitive.
 * Pure Material 3 semantic color roles (zero hardcoded off-theme colors).
 */
export const m3eAlertStyles = css`
  .m3e-alert-tone-error {
    --m3e-alert-bg: var(--md-sys-color-error-container, #93000a);
    --m3e-alert-fg: var(--md-sys-color-on-error-container, #ffdad6);
    --m3e-alert-accent: var(--md-sys-color-error, #ffb4ab);
  }

  .m3e-alert-tone-tertiary {
    --m3e-alert-bg: var(--md-sys-color-tertiary-container, #633b48);
    --m3e-alert-fg: var(--md-sys-color-on-tertiary-container, #ffd8e4);
    --m3e-alert-accent: var(--md-sys-color-tertiary, #efb8c8);
  }

  .m3e-alert-tone-primary {
    --m3e-alert-bg: var(--md-sys-color-primary-container, #364067);
    --m3e-alert-fg: var(--md-sys-color-on-primary-container, #dce2ff);
    --m3e-alert-accent: var(--md-sys-color-primary, #b5c4ff);
  }

  .m3e-alert-tone-secondary {
    --m3e-alert-bg: var(--md-sys-color-secondary-container, #424659);
    --m3e-alert-fg: var(--md-sys-color-on-secondary-container, #dee1f9);
    --m3e-alert-accent: var(--md-sys-color-secondary, #c2c5dd);
  }

  .m3e-alert-active {
    background: var(--m3e-alert-bg) !important;
    color: var(--m3e-alert-fg) !important;
    transition:
      background-color 280ms cubic-bezier(0.2, 0, 0, 1),
      color 280ms cubic-bezier(0.2, 0, 0, 1);
  }

  .m3e-alert-pulse {
    position: relative;
    overflow: hidden;
  }

  .m3e-alert-pulse::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 0;
    background: var(--m3e-alert-accent, var(--md-sys-color-error));
    opacity: 0;
    box-shadow: inset 0 0 0 2px var(--m3e-alert-accent, var(--md-sys-color-error));
    animation: m3e-alert-breathe 2.2s cubic-bezier(0.4, 0, 0.2, 1) infinite;
    will-change: opacity;
  }

  @keyframes m3e-alert-breathe {
    0%,
    100% {
      opacity: 0.04;
    }
    50% {
      opacity: 0.22;
    }
  }

  .is-arming {
    animation: m3e-arming-pulse 1.3s ease-in-out infinite;
  }

  @keyframes m3e-arming-pulse {
    0%,
    100% {
      background-color: var(--md-sys-color-primary-container, #364067);
    }
    50% {
      background-color: color-mix(
        in srgb,
        var(--md-sys-color-primary-container, #364067) 35%,
        var(--md-sys-color-surface-container-low, #1b1b1f)
      );
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .m3e-alert-pulse::after {
      animation: none;
      opacity: 0.14;
    }
    .is-arming {
      animation: none;
    }
  }
`;
