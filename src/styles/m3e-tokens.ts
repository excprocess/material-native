import { css } from 'lit';
import { m3ePrimitivesStyles } from './m3e-primitives';

export { m3ePrimitivesStyles };

const GOOGLE_SANS_FLEX_LINK_ID = 'm3e-google-sans-flex';
if (typeof document !== 'undefined' && !document.getElementById(GOOGLE_SANS_FLEX_LINK_ID)) {
  const link = document.createElement('link');
  link.id = GOOGLE_SANS_FLEX_LINK_ID;
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght@6..144,1..1000&display=swap';
  document.head.appendChild(link);
}

/**
 * Shared Material 3 Expressive design tokens.
 *
 * Every color, elevation, and card surface token defers directly to
 * Nerwyn/material-you-utilities (--md-sys-color-*, --ha-card-*, --md-sys-elevation-*)
 * so card_type, contrast (-1..+1), and color scheme stay 100% in sync.
 */
export const m3eBaseStyles = css`
  :host {
    display: block;
    height: auto;
    box-sizing: border-box;
    -webkit-tap-highlight-color: transparent;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    font-family:
      'Google Sans Flex',
      var(
        --font-family,
        var(--ha-font-family-body, 'Google Sans', 'Roboto Flex', Roboto, system-ui, sans-serif)
      );

    --m3e-safe-top: max(
      var(--app-safe-area-inset-top, 0px),
      var(--safe-area-inset-top, 0px),
      env(safe-area-inset-top, 0px),
      var(--m3e-runtime-safe-top, 0px)
    );

    --m3e-badge-height: 48px;

    /* M3 Expressive Motion Physics (falls back to CSS linear() spring approximations) */
    --m3e-spring-spatial-fast: var(
      --md-sys-motion-expressive-spatial-fast,
      350ms linear(
        0, 0.232 6.8%, 0.789 20.6%, 1.045 33.7%, 1.09 42.3%,
        1.023 58.6%, 0.992 73.1%, 1.002 88.2%, 1
      )
    );
    --m3e-spring-spatial-default: var(
      --md-sys-motion-expressive-spatial-default,
      500ms linear(
        0, 0.14 6.5%, 0.52 17.5%, 0.85 30.8%, 1.01 46.8%,
        1.03 56.5%, 1.005 74.2%, 1
      )
    );
    --m3e-spring-effects-fast: var(
      --md-sys-motion-expressive-effects-fast,
      150ms cubic-bezier(0.2, 0, 0, 1)
    );
    --m3e-spring-effects-default: var(
      --md-sys-motion-expressive-effects-default,
      250ms cubic-bezier(0.2, 0, 0, 1)
    );
    --m3e-spring-bouncy: 520ms linear(
      0, 0.168 7%, 0.618 18%, 0.962 31%, 1.072 43%,
      1.038 56%, 0.992 71%, 1.005 86%, 1
    );

    /* M3 Expressive Shape Scale */
    --m3e-corner-xs: var(--md-sys-shape-corner-extra-small, 4px);
    --m3e-corner-sm: var(--md-sys-shape-corner-small, 8px);
    --m3e-corner-md: var(--md-sys-shape-corner-medium, 12px);
    --m3e-corner-lg: var(--md-sys-shape-corner-large, 16px);
    --m3e-corner-xl: var(--md-sys-shape-corner-extra-large, 28px);
    --m3e-corner-full: var(--md-sys-shape-corner-full, 9999px);

    /* Uniform Tactile Press-Rebound Scale (tiles vs wide cards) */
    --m3e-press-scale-tile: 0.965;
    --m3e-press-scale-card: 0.978;

    /* Symmetric Popup Close/Back Button Geometry (Single Source of Truth) */
    --m3e-close-size: 40px;
    --m3e-close-icon-size: 20px;
    --m3e-close-inset: 12px;
    --m3e-sheet-handle-clearance: 16px;
    --m3e-scroll-fade-size: 14px;
  }

  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  ha-state-icon {
    --mdc-icon-size: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 0;
  }

  ha-card {
    display: block;
    position: relative;
    height: auto;
    min-height: 100%;
    overflow: hidden;
    background: var(--ha-card-background, var(--md-sys-color-surface-container-low, #f3f3fa));
    box-shadow: var(--ha-card-box-shadow, var(--md-sys-elevation-level1, none));
    border-style: solid;
    border-width: var(--ha-card-border-width, 0px);
    border-color: var(--ha-card-border-color, transparent);
    border-radius: var(--m3e-card-border-radius, var(--ha-card-border-radius, 28px));
    color: var(--md-sys-color-on-surface, #1b1b1f);
    transition:
      transform var(--m3e-spring-spatial-fast),
      background-color var(--m3e-spring-effects-default),
      border-color var(--m3e-spring-effects-default),
      box-shadow var(--m3e-spring-effects-default);
  }

  /* Uniform Tactile Spring Press-Rebound across all interactive cards */
  ha-card.is-pressed:not(.is-dragging):not(.is-unavailable) {
    transform: scale(var(--m3e-press-scale-tile, 0.965));
  }

  ha-card.is-wide-card.is-pressed:not(.is-dragging):not(.is-unavailable) {
    transform: scale(var(--m3e-press-scale-card, 0.978));
  }

  /* =========================================================================
     SHARED MATERIAL 3 EXPRESSIVE TILE / PILL DESIGN VARIANTS
     All variants strictly inherit --ha-card-* & --md-sys-color-* from M3Y
     and keep --ha-card-border-radius in sync with border-radius.
     ========================================================================= */

  /* 1. Full Stadium Pill (Android QS / M3 Expressive Pill) */
  ha-card.style-pill {
    --ha-card-border-radius: var(--m3e-corner-full);
    border-radius: var(--m3e-corner-full);
  }

  /* 2. Google Home Morph (28px/HA standard inactive <-> full round pill active) */
  ha-card.style-morph {
    --ha-card-border-radius: var(--m3e-card-border-radius, 28px);
    border-radius: var(--m3e-card-border-radius, 28px);
    transition:
      border-radius 520ms linear(
        0, 0.168 7%, 0.618 18%, 0.962 31%, 1.072 43%,
        1.038 56%, 0.992 71%, 1.005 86%, 1
      ),
      transform var(--m3e-spring-spatial-fast),
      background-color var(--m3e-spring-effects-default),
      border-color var(--m3e-spring-effects-default),
      box-shadow var(--m3e-spring-effects-default);
  }

  ha-card.style-morph.is-on,
  ha-card.style-morph.is-active {
    --ha-card-border-radius: var(--m3e-corner-full);
    border-radius: var(--m3e-corner-full);
  }

  /* 3. M3 Expressive Dynamic Shape Morph (20px inactive <-> full pill active) */
  ha-card.style-expressive {
    --ha-card-border-radius: 20px;
    border-radius: 20px;
    transition:
      border-radius 520ms linear(
        0, 0.168 7%, 0.618 18%, 0.962 31%, 1.072 43%,
        1.038 56%, 0.992 71%, 1.005 86%, 1
      ),
      transform var(--m3e-spring-spatial-fast),
      background-color var(--m3e-spring-effects-default),
      border-color var(--m3e-spring-effects-default),
      box-shadow var(--m3e-spring-effects-default);
  }

  ha-card.style-expressive.is-on,
  ha-card.style-expressive.is-active {
    --ha-card-border-radius: var(--m3e-corner-full);
    border-radius: var(--m3e-corner-full);
  }

  ha-card.style-expressive.is-pressed {
    --ha-card-border-radius: 14px;
    border-radius: 14px;
  }

  /* 4. Compact M3 Tile (56px height / 18px corners for dense 1-row Sections) */
  ha-card.style-compact {
    min-height: 56px;
    --ha-card-border-radius: 18px;
    border-radius: 18px;
  }

  ha-card.style-compact .tile-content,
  ha-card.style-compact .tile-inner {
    min-height: 56px;
    padding: 8px 10px 8px 12px;
    gap: 8px;
  }

  /* =========================================================================
     SHARED GOOGLE HOME M3 OFFLINE STATE (unavailable / unknown)
     Opaque muted disabled surface + muted text/icons + trailing warning badge
     ========================================================================= */
  ha-card.is-unavailable {
    opacity: 1 !important;
    cursor: not-allowed;
    background: color-mix(
      in srgb,
      var(--md-sys-color-on-surface, #1b1b1f) 11%,
      var(--md-sys-color-surface, #faf8ff)
    ) !important;
    box-shadow: none !important;
  }

  ha-card.is-unavailable .title,
  ha-card.is-unavailable .subtitle,
  ha-card.is-unavailable .tile-title,
  ha-card.is-unavailable .tile-subtitle,
  ha-card.is-unavailable .bulb-icon,
  ha-card.is-unavailable .tile-icon,
  ha-card.is-unavailable .scene-icon,
  ha-card.is-unavailable .offline-badge {
    color: color-mix(
      in srgb,
      var(--md-sys-color-on-surface, #1b1b1f) 46%,
      transparent
    ) !important;
  }

  .offline-badge {
    flex: 0 0 auto;
    margin-inline-start: auto;
    width: 24px;
    height: 24px;
    display: grid;
    place-items: center;
  }

  .offline-badge svg {
    width: 22px;
    height: 22px;
  }

  /* =========================================================================
     SHARED MATERIAL 3 EXPRESSIVE POPUP & SHEET MOTION KEYFRAMES
     ========================================================================= */
  @keyframes m3e-fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes m3e-sheet-up {
    from {
      transform: translate3d(0, 48px, 0);
    }
    to {
      transform: translate3d(0, 0, 0);
    }
  }

  dialog[open]::backdrop {
    animation: m3e-fade-in 220ms cubic-bezier(0.2, 0, 0, 1);
    transition:
      opacity 220ms cubic-bezier(0.3, 0, 0.8, 0.15),
      background-color 220ms cubic-bezier(0.3, 0, 0.8, 0.15);
  }

  dialog.is-closing::backdrop {
    opacity: 0 !important;
    background-color: transparent !important;
  }

  .m3e-bleed-x {
    width: calc(100% + var(--_m3e-bleed-x, 20px) * 2);
    max-width: none;
    margin-inline: calc(-1 * var(--_m3e-bleed-x, 20px));
    padding-inline: var(--_m3e-bleed-x, 20px);
    scroll-padding-inline: var(--_m3e-bleed-x, 20px);
    box-sizing: border-box;
  }

  .m3e-scroll-fade {
    -webkit-mask-image: none;
    mask-image: none;
  }

  .m3e-scroll-fade[data-fade-left],
  .m3e-scroll-fade[data-fade-right] {
    --_fl-e: var(--_m3e-fade-l, 0);
    --_fr-e: var(--_m3e-fade-r, 0);
    --_fl-w: calc(var(--m3e-scroll-fade-size, 14px) * var(--_fl-e));
    --_fr-w: calc(var(--m3e-scroll-fade-size, 14px) * var(--_fr-e));
    -webkit-mask-image: linear-gradient(
      to right,
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 1)) 0,
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 0.78)) calc(var(--_fl-w) * 0.25),
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 0.42)) calc(var(--_fl-w) * 0.55),
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 0.14)) calc(var(--_fl-w) * 0.8),
      #000 var(--_fl-w),
      #000 calc(100% - var(--_fr-w)),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 0.14)) calc(100% - var(--_fr-w) * 0.8),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 0.42)) calc(100% - var(--_fr-w) * 0.55),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 0.78)) calc(100% - var(--_fr-w) * 0.25),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 1)) 100%
    );
    mask-image: linear-gradient(
      to right,
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 1)) 0,
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 0.78)) calc(var(--_fl-w) * 0.25),
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 0.42)) calc(var(--_fl-w) * 0.55),
      rgba(0, 0, 0, calc(1 - var(--_fl-e) * 0.14)) calc(var(--_fl-w) * 0.8),
      #000 var(--_fl-w),
      #000 calc(100% - var(--_fr-w)),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 0.14)) calc(100% - var(--_fr-w) * 0.8),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 0.42)) calc(100% - var(--_fr-w) * 0.55),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 0.78)) calc(100% - var(--_fr-w) * 0.25),
      rgba(0, 0, 0, calc(1 - var(--_fr-e) * 1)) 100%
    );
  }

  ${m3ePrimitivesStyles}
`;

/**
 * Universal Material 3 Expressive Dialog & Mobile Bottom-Sheet shell.
 *
 * Pair with `animateDialogOpen` / `animateDialogClose` from `src/utils/dialog-motion.ts`
 * and `guardDialogTouchMove` from `src/utils/scroll-lock.ts` for identical,
 * GPU-composited desktop modals and bottom-docked mobile sheets across all cards.
 *
 * Custom properties:
 * - `--m3e-dialog-max-width`: desktop modal max-width (default `440px`)
 * - `--m3e-dialog-mobile-max-height`: mobile sheet max-height (default `100dvh`)
 */
export const m3eDialogStyles = css`
  dialog.m3e-dialog {
    --m3e-safe-top: max(
      var(--app-safe-area-inset-top, 0px),
      var(--safe-area-inset-top, 0px),
      env(safe-area-inset-top, 0px),
      var(--m3e-runtime-safe-top, 0px)
    );

    --m3e-badge-height: 48px;
    margin: auto;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    overflow: visible;
    width: min(var(--m3e-dialog-max-width, 440px), calc(100vw - 24px));
    max-width: min(var(--m3e-dialog-max-width, 440px), calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    overscroll-behavior: contain;
    touch-action: pan-y;
    pointer-events: auto;
    color: var(--md-sys-color-on-surface, #e3e2e6);
  }

  dialog.m3e-dialog:not([open]) {
    display: none !important;
  }

  dialog.m3e-dialog::backdrop {
    background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 56%, transparent);
  }

  .m3e-dialog-surface {
    position: relative;
    isolation: isolate;
    background: var(--md-sys-color-surface, #131316);
    color: var(--md-sys-color-on-surface, #e3e2e6);
    border-radius: 32px;
    clip-path: inset(0 round 32px);
    --m3e-header-bleed-x: 20px;
    --m3e-header-bleed-top: var(--m3e-close-inset);
    --m3e-sheet-pad-x: 20px;
    padding: var(--m3e-close-inset) 20px 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-height: calc(100dvh - 24px);
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
    touch-action: pan-y;
    box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
  }

  dialog.m3e-dialog[open].is-fullscreen {
    position: fixed;
    inset: 0;
    margin: 0;
    width: 100vw;
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    border-radius: 0;
    overflow: visible;
  }

  dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface {
    width: 100%;
    height: 100%;
    max-height: 100dvh;
    border-radius: 0;
    clip-path: none;
    box-shadow: none;
    --m3e-header-bleed-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
    padding-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
    padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px));
  }

  @media (max-width: 600px) {
    dialog.m3e-dialog {
      position: fixed;
      inset: auto 0 0 0;
      margin: auto 0 0 0;
      width: 100vw;
      max-width: 100vw;
      max-height: var(--m3e-dialog-mobile-max-height, 100dvh);
      border-radius: 0;
      overflow: visible;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
    }

    dialog.m3e-dialog input,
    dialog.m3e-dialog textarea {
      user-select: text;
      -webkit-user-select: text;
    }

    dialog.m3e-dialog:not(.is-fullscreen):not(.is-mobile-fullscreen):not(.is-sheet-mode) {
      height: auto;
      min-height: 0;
      max-height: var(--m3e-dialog-mobile-max-height, 100dvh);
    }

    dialog.m3e-dialog:not(.is-fullscreen):not(.is-mobile-fullscreen):not(.is-sheet-mode) .m3e-dialog-surface {
      height: auto;
      min-height: 0;
      max-height: var(--m3e-dialog-mobile-max-height, 100dvh);
    }

    dialog.m3e-dialog.is-sheet-mode {
      max-height: calc(100dvh - var(--m3e-safe-top, 0px) - 24px);
    }

    dialog.m3e-dialog.is-sheet-mode .m3e-dialog-surface {
      max-height: calc(100dvh - var(--m3e-safe-top, 0px) - 24px);
    }

    dialog.m3e-dialog[open].is-fullscreen {
      max-height: 100dvh;
    }

    .m3e-dialog-surface {
      display: flex;
      flex-direction: column;
      border-radius: 28px 28px 0 0;
      clip-path: inset(0 round 28px 28px 0 0);
      max-height: var(--m3e-dialog-mobile-max-height, 100dvh);
      box-sizing: border-box;
      box-shadow: none;
      --m3e-header-bleed-x: 16px;
      --m3e-header-bleed-top: var(--m3e-close-inset);
      --m3e-sheet-pad-x: 16px;
      padding: var(--m3e-close-inset) 16px calc(24px + env(safe-area-inset-bottom, 0px));
    }

    dialog.m3e-dialog[open].is-fullscreen-sheet .m3e-dialog-surface,
    dialog.m3e-dialog[open][data-fullscreen-sheet] .m3e-dialog-surface {
      max-height: 100dvh;
      border-radius: 0;
      clip-path: none;
      --m3e-header-bleed-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
      padding-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
    }
  }

  /* Adaptive popup panes: transparent structural wrappers below 768px so mobile stays identical */
  .m3e-adaptive-panes,
  .m3e-pane {
    display: contents;
  }

  @media (min-width: 768px) {
    dialog.m3e-dialog[open].is-side-sheet:not(.is-fullscreen) {
      position: fixed;
      inset: 0 0 0 auto;
      margin: 0 0 0 auto;
      width: min(var(--m3e-side-sheet-width, 420px), 100vw);
      max-width: min(var(--m3e-side-sheet-width, 420px), 100vw);
      height: 100dvh;
      max-height: 100dvh;
    }

    dialog.m3e-dialog[open].is-side-sheet:not(.is-fullscreen) .m3e-dialog-surface {
      height: 100%;
      max-height: 100dvh;
      border-radius: 28px 0 0 28px;
      clip-path: inset(0 round 28px 0 0 28px);
    }

    dialog.m3e-dialog[open].is-wide-2pane:not(.is-fullscreen) {
      --m3e-dialog-max-width: var(--m3e-dialog-wide-width, 840px);
      width: min(var(--m3e-dialog-max-width), calc(100vw - 32px));
      max-width: min(var(--m3e-dialog-max-width), calc(100vw - 32px));
    }

    dialog.m3e-dialog.is-wide-2pane .m3e-adaptive-panes {
      display: grid;
      grid-template-columns: var(--m3e-pane-cols, minmax(0, 1fr) minmax(0, 1fr));
      gap: var(--m3e-pane-gap, 28px);
      align-items: start;
    }

    dialog.m3e-dialog.is-wide-2pane .m3e-pane {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }

    dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface > * {
      width: 100%;
      max-width: var(--m3e-fullscreen-content-max-width, 880px);
      margin-inline: auto;
      box-sizing: border-box;
    }

    dialog.m3e-dialog:not(.is-fullscreen) {
      transition:
        width 360ms cubic-bezier(0.2, 0, 0, 1),
        max-width 360ms cubic-bezier(0.2, 0, 0, 1);
    }

    /* Unified Right Supporting Pane for nested option selectors & sub-sheets on desktop */
    dialog.m3e-dialog[open].has-side-pane {
      display: flex;
      flex-direction: row;
      align-items: stretch;
      background: var(--md-sys-color-surface, #131316);
      border-radius: 32px;
      overflow: hidden;
      box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
    }

    dialog.m3e-dialog[open].has-side-pane:not(.is-fullscreen):not(.is-side-sheet) {
      width: min(var(--m3e-dialog-max-width), calc(100vw - 32px));
      max-width: min(var(--m3e-dialog-max-width), calc(100vw - 32px));
    }

    dialog.m3e-dialog[open].has-side-pane:not(.is-fullscreen) {
      max-height: min(86dvh, 740px);
    }

    dialog.m3e-dialog[open].has-side-pane:not(.is-fullscreen):not(.is-side-sheet):not(.is-wide-2pane) {
      --m3e-dialog-max-width: min(800px, 92vw);
    }

    dialog.m3e-dialog[open].is-wide-2pane.has-side-pane:not(.is-fullscreen) {
      --m3e-dialog-max-width: min(860px, 94vw);
    }

    dialog.m3e-dialog[open].is-wide-2pane.has-side-pane .m3e-adaptive-panes {
      grid-template-columns: 1fr;
    }

    dialog.m3e-dialog[open].is-side-sheet.has-side-pane:not(.is-fullscreen) {
      --m3e-side-sheet-width: min(760px, 94vw);
      border-radius: 28px 0 0 28px;
    }

    dialog.m3e-dialog[open].is-fullscreen.has-side-pane {
      border-radius: 0;
      clip-path: none;
      box-shadow: none;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-dialog-surface {
      flex: 1 1 auto;
      min-width: 0;
      max-width: none;
      border-radius: 0;
      clip-path: none;
      box-shadow: none;
      max-height: 100%;
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow-y: auto;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane-backdrop {
      display: contents;
      animation: none;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane {
      position: static;
      width: var(--m3e-side-pane-width, 360px);
      flex: 0 0 var(--m3e-side-pane-width, 360px);
      max-width: var(--m3e-side-pane-width, 360px);
      min-height: 0;
      max-height: 100%;
      height: auto;
      margin: 0;
      padding: 20px 24px 24px 20px;
      border-radius: 0;
      clip-path: none;
      box-shadow: none;
      background: var(--md-sys-color-surface, #131316);
      box-sizing: border-box;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      animation: m3eSidePaneOpen 360ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane > * {
      min-width: calc(var(--m3e-side-pane-width, 360px) - 44px);
      animation: m3eSidePaneContentIn 280ms cubic-bezier(0.2, 0, 0, 1) both;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane > m3e-option-selector {
      flex: 1 1 0;
      min-height: 240px;
      overflow-y: auto;
      overscroll-behavior: contain;
      touch-action: pan-y;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane.is-closing {
      animation: m3eSidePaneClose 240ms cubic-bezier(0.3, 0, 0.8, 0.15) forwards;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane.is-closing > * {
      animation: m3eSidePaneContentOut 180ms cubic-bezier(0.3, 0, 0.8, 0.15) forwards;
    }

    dialog.m3e-dialog[open].has-side-pane:has(.m3e-side-pane.is-closing):not(.is-fullscreen):not(.is-side-sheet):not(.is-wide-2pane),
    dialog.m3e-dialog[open].has-side-pane:has(m3e-sub-sheet[closing]):not(.is-fullscreen):not(.is-side-sheet):not(.is-wide-2pane) {
      --m3e-dialog-max-width: 440px;
      transition-duration: 240ms;
      transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
    }

    dialog.m3e-dialog[open].is-wide-2pane.has-side-pane:has(.m3e-side-pane.is-closing):not(.is-fullscreen),
    dialog.m3e-dialog[open].is-wide-2pane.has-side-pane:has(m3e-sub-sheet[closing]):not(.is-fullscreen) {
      --m3e-dialog-max-width: var(--m3e-dialog-wide-width, 840px);
      transition-duration: 240ms;
      transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
    }

    dialog.m3e-dialog[open].is-side-sheet.has-side-pane:has(.m3e-side-pane.is-closing):not(.is-fullscreen),
    dialog.m3e-dialog[open].is-side-sheet.has-side-pane:has(m3e-sub-sheet[closing]):not(.is-fullscreen) {
      --m3e-side-sheet-width: 420px;
      transition-duration: 240ms;
      transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
    }

    dialog.m3e-dialog.is-closing .m3e-side-pane,
    dialog.m3e-dialog.is-closing .m3e-side-pane > *,
    dialog.m3e-dialog.is-closing m3e-sub-sheet {
      animation: none;
    }

    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane .sheet-handle-zone,
    dialog.m3e-dialog[open].has-side-pane .m3e-side-pane .m3e-sheet-handle-zone,
    dialog.m3e-dialog .sheet-handle-zone,
    dialog.m3e-dialog .sheet-handle,
    dialog.m3e-dialog .m3e-sheet-handle-zone,
    dialog.m3e-dialog .m3e-sheet-handle {
      display: none !important;
    }
  }

  @media (max-width: 767px) {
    dialog.m3e-dialog[open] .m3e-side-pane {
      display: flex;
      flex-direction: column;
      max-height: 88dvh;
      width: 100%;
      overflow: hidden;
    }

    dialog.m3e-dialog[open] .m3e-side-pane > m3e-option-selector,
    dialog.m3e-dialog[open] .m3e-side-pane > m3e-color-selector,
    dialog.m3e-dialog[open] .m3e-side-pane > .m3e-side-pane-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
    }
  }

  .m3e-side-pane-header,
  .m3e-side-pane-footer {
    flex: 0 0 auto;
  }

  .m3e-side-pane-body--list {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
  }

  .m3e-side-pane-body--hero {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
  }

  @media (min-width: 768px) {
    .m3e-side-pane-body--list {
      flex: 1 1 0;
      min-height: 240px;
    }

    .m3e-side-pane-body--hero {
      flex: 1 0 auto;
    }
  }

  @keyframes m3eSidePaneOpen {
    from {
      width: 0;
      flex-basis: 0;
      max-width: 0;
      padding-left: 0;
      padding-right: 0;
      opacity: 0;
    }
    to {
      width: var(--m3e-side-pane-width, 360px);
      flex-basis: var(--m3e-side-pane-width, 360px);
      max-width: var(--m3e-side-pane-width, 360px);
      padding-left: 20px;
      padding-right: 24px;
      opacity: 1;
    }
  }

  @keyframes m3eSidePaneClose {
    from {
      width: var(--m3e-side-pane-width, 360px);
      flex-basis: var(--m3e-side-pane-width, 360px);
      max-width: var(--m3e-side-pane-width, 360px);
      padding-left: 20px;
      padding-right: 24px;
      opacity: 1;
    }
    to {
      width: 0;
      flex-basis: 0;
      max-width: 0;
      padding-left: 0;
      padding-right: 0;
      opacity: 0;
    }
  }

  @keyframes m3eSidePaneContentIn {
    from {
      opacity: 0;
      transform: translateX(16px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  @keyframes m3eSidePaneContentOut {
    from {
      opacity: 1;
      transform: translateX(0);
    }
    to {
      opacity: 0;
      transform: translateX(12px);
    }
  }
`;
