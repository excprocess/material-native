import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { startSheetDrag } from '../utils/sheet-drag';
import { SheetDetentController, type SheetDetentState } from '../utils/sheet-detents';
import {
  animateSubSheetClose,
  animateSubSheetOpen,
  clearSubSheet,
  popSubSheet,
  pushSubSheet,
} from '../utils/dialog-motion';

const CLOSE_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4Z"
    />
  </svg>
`;

const BACK_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2Z" />
  </svg>
`;

/**
 * Mandatory M3 Expressive primitive for nested sub-popups (mobile bottom sheets)
 * and Right Supporting Panes (desktop >= 768px).
 *
 * Guarantees by construction:
 * - Zero long-press text selection (`user-select: none` + `removeAllRanges()` on open)
 * - Always-present mobile drag handle wired to `startSheetDrag` (hidden >= 768px)
 * - Self-managed animated enter/exit lifecycle (`_rendered` stays mounted until close finishes)
 * - LIFO Back-stack integration (`pushSubSheet` / `popSubSheet` / `clearSubSheet`)
 * - Strict horizontal containment (`width: 100%; max-width: 100%; min-width: 0; overflow-x: hidden;`)
 * - Flexbox hero/list body modes (never `position: absolute`)
 */
@customElement('m3e-sub-sheet')
export class M3ESubSheet extends LitElement {
  @property({ type: Boolean, reflect: true }) public open = false;
  @property({ type: String, attribute: 'sheet-title' }) public sheetTitle = '';
  @property({ type: String }) public subtitle = '';
  @property({ type: String, attribute: 'body-mode' }) public bodyMode: 'hero' | 'list' = 'list';
  @property({ type: Boolean, attribute: 'back-icon' }) public backIcon = false;
  @property({ type: Boolean, attribute: 'hide-header' }) public hideHeader = false;
  @property({ type: Boolean }) public expandable = true;
  @property({ type: Number, attribute: 'z-index' }) public zIndex = 40;
  @property({ type: Boolean, reflect: true }) public closing = false;
  @property({ type: Boolean, reflect: true, attribute: 'data-rendered' }) private _rendered = false;
  @state() private _hasFooter = false;
  @state() private _detentState: SheetDetentState = 'resting';

  @query('.backdrop') private _backdropEl?: HTMLElement;
  @query('.sheet') private _sheetEl?: HTMLElement;

  private _subSheetToken: number | null = null;
  private _closeSeq = 0;
  private _backdropPressStarted = false;

  private _detents = new SheetDetentController({
    getSurface: () => this._sheetEl ?? null,
    getBackdrop: () => this._backdropEl ?? null,
    getScroller: () =>
      (this.shadowRoot?.querySelector('.sub-sheet-body') as HTMLElement | null) ?? null,
    isExpandable: () => this.expandable,
    onDismiss: (fromY) => this._requestClose(fromY),
    onDetentChange: (detent) => {
      this._detentState = detent;
    },
  });

  disconnectedCallback(): void {
    super.disconnectedCallback();
    clearSubSheet(this._subSheetToken);
    this._subSheetToken = null;
    this._closeSeq++;
    this._detents.reset();
  }

  protected willUpdate(changedProps: PropertyValues): void {
    if (changedProps.has('open')) {
      const wasOpen = Boolean(changedProps.get('open'));
      if (this.open && !wasOpen) {
        this._closeSeq++;
        this.closing = false;
        this._rendered = true;
      } else if (this.open && !this._rendered) {
        this._closeSeq++;
        this.closing = false;
        this._rendered = true;
      }
    }
  }

  protected updated(changedProps: PropertyValues): void {
    if (!changedProps.has('open')) return;
    const wasOpen = Boolean(changedProps.get('open'));

    if (this.open && !wasOpen) {
      this._onOpened();
    } else if (!this.open && wasOpen && this._rendered && !this.closing) {
      this._startExitAnimation();
    }
  }

  private _onOpened(): void {
    try {
      window.getSelection?.()?.removeAllRanges();
    } catch {
      // ignore selection errors
    }

    if (this._subSheetToken === null) {
      this._subSheetToken = pushSubSheet(() => {
        this._requestClose(0, true);
      });
    }

    if (this._sheetEl && typeof this._sheetEl.getAnimations === 'function') {
      for (const a of this._sheetEl.getAnimations()) a.cancel();
    }
    if (this._backdropEl && typeof this._backdropEl.getAnimations === 'function') {
      for (const a of this._backdropEl.getAnimations()) a.cancel();
    }

    requestAnimationFrame(() => {
      if (!this.open || this.closing) return;
      this._detents.reset();
      this._detents.initForOpen(false);
      if (this._sheetEl) {
        this._sheetEl.style.transform = '';
        this._sheetEl.style.transition = '';
      }
      animateSubSheetOpen(this._backdropEl ?? null, this._sheetEl ?? null);
    });
  }

  private _requestClose(fromY = 0, fromBack = false): void {
    if (this.closing) return;
    this._backdropPressStarted = false;
    if (fromBack) {
      this._subSheetToken = null;
    } else {
      popSubSheet(this._subSheetToken);
      this._subSheetToken = null;
    }

    this.dispatchEvent(
      new CustomEvent<{ fromY: number }>('m3e-close', {
        bubbles: false,
        composed: false,
        detail: { fromY },
      }),
    );

    if (this._rendered) {
      this._startExitAnimation(fromY);
    }
  }

  private _startExitAnimation(fromY = 0): void {
    if (this.closing) return;
    const seq = ++this._closeSeq;
    this.closing = true;
    this._detents.cancelAnimation();
    popSubSheet(this._subSheetToken);
    this._subSheetToken = null;

    animateSubSheetClose(
      this._backdropEl ?? null,
      this._sheetEl ?? null,
      () => {
        if (seq !== this._closeSeq) return;
        this._detents.reset();
        this._detentState = 'resting';
        this.closing = false;
        this._rendered = false;
        this.dispatchEvent(
          new CustomEvent('m3e-sub-closed', {
            bubbles: false,
            composed: false,
          }),
        );
      },
      fromY,
    );
  }

  private _onHandlePointerDown(e: PointerEvent, allowTapDismiss = true): void {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(max-width: 600px)').matches) {
      this._detents.onHandlePointerDown(e, allowTapDismiss ? 'handle' : 'header');
      return;
    }
    if (window.matchMedia('(min-width: 768px)').matches) return;
    const stopEl = e.currentTarget;
    for (const node of e.composedPath()) {
      if (node === stopEl) break;
      if (
        node instanceof HTMLElement &&
        node.matches('button, a, input, select, textarea, ha-icon-button, [role="button"], [role="switch"]')
      ) {
        return;
      }
    }
    startSheetDrag(
      e,
      this._sheetEl ?? null,
      (dy) => {
        this._requestClose(dy ?? 0);
      },
      { deadZonePx: 6, allowTapDismiss, backdropEl: this._backdropEl ?? null },
    );
  }

  private _onBodyPointerDown(e: PointerEvent): void {
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 600px)').matches) return;
    this._detents.onBodyPointerDown(e);
  }

  private _onHandleTouchStart(e: TouchEvent, source: 'handle' | 'header'): void {
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 600px)').matches) return;
    this._detents.onHandleTouchStart(e, source);
  }

  private _onBodyTouchStart(e: TouchEvent): void {
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 600px)').matches) return;
    this._detents.onBodyTouchStart(e);
  }

  private _onBackdropPointerDown(e: PointerEvent): void {
    this._backdropPressStarted =
      e.target === e.currentTarget && e.composedPath()[0] === e.currentTarget;
  }

  private _onBackdropClick(e: Event): void {
    const startedOnBackdrop = this._backdropPressStarted;
    this._backdropPressStarted = false;
    if (!startedOnBackdrop) return;
    if (e.target !== e.currentTarget || e.composedPath()[0] !== e.currentTarget) return;
    e.stopPropagation();
    this._requestClose(0);
  }

  private _onFooterSlotChange = (e: Event): void => {
    const slot = e.target as HTMLSlotElement;
    this._hasFooter = slot
      .assignedNodes({ flatten: true })
      .some(
        (n) =>
          n.nodeType === Node.ELEMENT_NODE ||
          (n.nodeType === Node.TEXT_NODE && Boolean(n.textContent?.trim())),
      );
  };

  protected render() {
    if (!this._rendered) return nothing;

    const bodyClass = [
      'sub-sheet-body',
      this.bodyMode === 'hero' ? 'is-hero' : 'is-list',
      this._hasFooter ? 'has-footer' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const isBack = this.backIcon;

    return html`
      <div class="sub-sheet-overlay" style=${`--m3e-sub-sheet-z: ${this.zIndex};`}>
        <div
          class="backdrop ${this.closing ? 'is-closing' : ''}"
          @pointerdown=${(e: PointerEvent) => this._onBackdropPointerDown(e)}
          @pointercancel=${() => {
            this._backdropPressStarted = false;
          }}
          @click=${(e: Event) => this._onBackdropClick(e)}
          @contextmenu=${(e: Event) => e.preventDefault()}
        ></div>
        <div
          class="sheet m3e-sub-sheet-surface ${this.closing ? 'is-closing' : ''} ${this.hideHeader ? 'is-headless' : ''} ${this.bodyMode === 'hero' ? 'is-hero-sheet' : ''}"
          role="dialog"
          aria-modal="false"
          aria-label=${this.sheetTitle || 'Details'}
          @click=${(e: Event) => e.stopPropagation()}
        >
          <div
            class="m3e-sheet-handle-zone"
            role="button"
            tabindex="0"
            aria-label="Toggle sheet size"
            aria-expanded=${String(this._detentState === 'expanded')}
            @pointerdown=${(e: PointerEvent) => this._onHandlePointerDown(e)}
            @touchstart=${(e: TouchEvent) => this._onHandleTouchStart(e, 'handle')}
            @keydown=${(e: KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                this._detents.toggleDetent();
              }
            }}
          >
            <div class="m3e-sheet-handle" aria-hidden="true"></div>
          </div>

          ${this.hideHeader
            ? nothing
            : html`
                <header
                  class="sheet-header"
                  @pointerdown=${(e: PointerEvent) => this._onHandlePointerDown(e, false)}
                  @touchstart=${(e: TouchEvent) => this._onHandleTouchStart(e, 'header')}
                >
                  <button
                    type="button"
                    class="header-btn close-btn"
                    aria-label=${isBack ? 'Back' : 'Close'}
                    @pointerdown=${m3ePress}
                    @click=${(e: Event) => {
                      e.stopPropagation();
                      this._requestClose(0);
                    }}
                  >
                    ${isBack ? BACK_SVG : CLOSE_SVG}
                  </button>

                  <div class="header-text">
                    ${this.sheetTitle
                      ? html`<h2 class="header-title">${this.sheetTitle}</h2>`
                      : nothing}
                    ${this.subtitle
                      ? html`<div class="header-subtitle">${this.subtitle}</div>`
                      : nothing}
                  </div>

                  <div class="header-actions">
                    <slot name="header-actions"></slot>
                  </div>
                </header>
              `}

          <div
            class=${bodyClass}
            @pointerdown=${(e: PointerEvent) => this._onBodyPointerDown(e)}
            @touchstart=${(e: TouchEvent) => this._onBodyTouchStart(e)}
          >
            <slot></slot>
          </div>

          <div class="sheet-footer ${this._hasFooter ? '' : 'is-empty'}">
            <slot name="footer" @slotchange=${this._onFooterSlotChange}></slot>
          </div>
        </div>
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: none;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        box-sizing: border-box;
      }

      :host([data-rendered]) {
        display: contents;
      }

      ::slotted(input),
      ::slotted(textarea),
      input,
      textarea {
        user-select: text;
        -webkit-user-select: text;
      }

      /* Mobile (< 768px): fixed bottom-sheet overlay with sibling scrim (never wraps sheet) */
      .sub-sheet-overlay {
        position: fixed;
        inset: 0;
        z-index: var(--m3e-sub-sheet-z, 40);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        pointer-events: auto;
      }

      .backdrop {
        position: fixed;
        inset: 0;
        z-index: 0;
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 48%, transparent);
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
      }

      .sheet {
        position: relative;
        z-index: 1;
        opacity: 1;
        display: flex;
        flex-direction: column;
        width: 100%;
        max-width: 100%;
        min-width: 0;
        height: auto;
        max-height: min(78dvh, calc(100dvh - var(--m3e-safe-top, 0px) - 56px));
        background: var(--md-sys-color-surface, #131316);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 28px 28px 0 0;
        overflow-x: hidden;
        overflow-y: hidden;
        box-sizing: border-box;
        --m3e-sheet-pad-x: var(--m3e-close-inset);
        padding: 0 var(--m3e-close-inset) 0;
        box-shadow: none;
      }

      .m3e-sheet-handle-zone {
        position: relative;
        z-index: 3;
        flex: 0 0 auto;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        width: 100%;
        height: var(--m3e-sheet-handle-clearance);
        min-height: var(--m3e-sheet-handle-clearance);
        padding: 0;
        touch-action: none;
        cursor: grab;
        outline: none;
        -webkit-tap-highlight-color: transparent;
      }

      .m3e-sheet-handle-zone:focus {
        outline: none;
      }

      .m3e-sheet-handle-zone:focus-visible .m3e-sheet-handle {
        outline: 2px solid var(--md-sys-color-primary, #a8c7fa);
        outline-offset: 3px;
      }

      /* Expand touch hit target to >= 44px without shifting visual spacing */
      .m3e-sheet-handle-zone::after {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        top: -12px;
        bottom: -16px;
        touch-action: none;
      }

      .sheet.is-headless .m3e-sheet-handle-zone {
        padding: 0;
      }

      .m3e-sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 9999px;
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface-variant, #c4c6d0) 42%,
          transparent
        );
      }

      .sheet-header {
        position: relative;
        z-index: 2;
        flex: 0 0 auto;
        display: flex;
        align-items: flex-start;
        gap: 8px;
        margin-top: var(--m3e-close-inset);
        min-height: var(--m3e-close-size);
        padding-bottom: 8px;
        min-width: 0;
        touch-action: none;
      }

      .header-btn {
        position: relative;
        flex: 0 0 var(--m3e-close-size);
        width: var(--m3e-close-size);
        height: var(--m3e-close-size);
        align-self: flex-start;
        margin: 0;
        padding: 0;
        border: 0;
        border-radius: 9999px;
        overflow: hidden;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .header-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .header-btn:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #b5c4ff);
        outline-offset: 2px;
      }

      .header-btn ha-icon,
      .header-btn svg {
        width: var(--m3e-close-icon-size, 20px);
        height: var(--m3e-close-icon-size, 20px);
        --mdc-icon-size: var(--m3e-close-icon-size, 20px);
        flex-shrink: 0;
      }

      .header-text {
        flex: 1 1 auto;
        min-width: 0;
        min-height: var(--m3e-close-size);
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 1px;
      }

      .header-title {
        margin: 0;
        font-size: 20px;
        line-height: 24px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .header-subtitle {
        font-size: 12px;
        line-height: 16px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .header-actions {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .sub-sheet-body {
        flex: 1 1 auto;
        min-height: 0;
        width: auto;
        max-width: none;
        min-width: 0;
        margin-inline: calc(-1 * var(--m3e-sheet-pad-x, var(--m3e-close-inset)));
        padding-inline: var(--m3e-sheet-pad-x, var(--m3e-close-inset));
        --_m3e-bleed-x: var(--m3e-sheet-pad-x, var(--m3e-close-inset));
        overflow-y: auto;
        overflow-x: hidden;
        box-sizing: border-box;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-y;
        scrollbar-width: none;
      }

      .sub-sheet-body::-webkit-scrollbar {
        display: none;
      }

      .sub-sheet-body.is-list {
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
      }

      .sub-sheet-body.is-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-start;
        padding-inline: 0;
        gap: 12px;
      }

      .sheet.is-hero-sheet {
        padding-inline: 0;
      }

      .sheet.is-hero-sheet .sub-sheet-body {
        margin-inline: 0;
        padding-inline: 0;
        --_m3e-bleed-x: 0px;
      }

      .sheet.is-hero-sheet .sheet-header,
      .sheet.is-hero-sheet .sheet-footer {
        padding-inline: var(--m3e-sheet-pad-x, 16px);
      }

      .sub-sheet-body:not(.has-footer) {
        padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
      }

      .sheet-footer {
        flex: 0 0 auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
      }

      .sheet-footer.is-empty {
        display: none;
      }

      @media (max-width: 600px) {
        .sheet {
          border-top-left-radius: calc(28px * (1 - var(--m3e-sheet-corner-p, 0)));
          border-top-right-radius: calc(28px * (1 - var(--m3e-sheet-corner-p, 0)));
          padding-top: calc(
            max(var(--m3e-safe-top, 0px), 28px) * var(--m3e-sheet-corner-p, 0)
          );
        }

        .sheet.is-detent-expanded {
          height: 100%;
          max-height: 100%;
        }

        .sheet[data-dragging="true"] {
          transition: none !important;
        }
      }

      /* Desktop (>= 768px): pure static flex child inside parent <m3e-dialog> .m3e-dialog-side-inner.
       * The parent side-slot owns the smooth width/opacity clipping transition with zero overlap. */
      @media (min-width: 768px) {
        :host([data-rendered]) {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          width: 100%;
          max-width: 100%;
          min-width: 0;
          min-height: 0;
          height: 100%;
          max-height: min(86dvh, 740px, calc(100vh - 48px));
          overflow: hidden;
          background: var(--m3e-sub-sheet-bg, var(--md-sys-color-surface, #131316));
          box-sizing: border-box;
        }

        :host([data-rendered][closing]) {
          pointer-events: none;
        }

        .sub-sheet-overlay {
          display: contents;
        }

        .backdrop {
          display: none;
        }

        .sheet {
          flex: 1 1 auto;
          width: 100%;
          max-width: 100%;
          min-width: 0;
          min-height: 0;
          max-height: min(86dvh, 740px, calc(100vh - 48px));
          height: 100%;
          border-radius: 0;
          box-shadow: none;
          --m3e-sheet-pad-x: var(--m3e-close-inset);
          padding: var(--m3e-close-inset) var(--m3e-close-inset) 0 var(--m3e-close-inset);
          background: var(--m3e-sub-sheet-bg, var(--md-sys-color-surface, #131316));
          animation: none;
        }

        .sheet-header {
          margin-top: 0;
        }

        .sheet.is-closing {
          animation: none;
        }

        .m3e-sheet-handle-zone,
        .m3e-sheet-handle {
          display: none !important;
        }

        .sub-sheet-body.is-list {
          flex: 1 1 0;
          min-height: 240px;
          overflow-y: auto;
        }

        .sub-sheet-body.is-hero {
          flex: 1 0 auto;
          justify-content: flex-start;
          overflow-y: auto;
        }

        .sub-sheet-body:not(.has-footer) {
          padding-bottom: 24px;
        }

        .sheet-footer {
          padding-bottom: 24px;
        }
      }

      @keyframes m3eSubSheetDesktopFadeOut {
        from {
          opacity: 1;
          transform: translateX(0);
        }
        to {
          opacity: 0;
          transform: translateX(16px);
        }
      }

      @keyframes m3eSubSheetContentIn {
        from {
          opacity: 0;
          transform: translateX(12px);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        :host([data-rendered][closing]),
        .sheet {
          animation: none !important;
        }
      }

      @keyframes m3eSubSheetContentOut {
        from {
          opacity: 1;
          transform: translateX(0);
        }
        to {
          opacity: 0;
          transform: translateX(12px);
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-sub-sheet': M3ESubSheet;
  }
}
