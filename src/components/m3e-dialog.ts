import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { startSheetDrag } from '../utils/sheet-drag';
import {
  closeModalDialog,
  forceCloseDialog,
  handoffToNativeDialog,
  openModalDialog,
} from '../utils/dialog-motion';

export type M3EDialogArchetype =
  | 'single'
  | 'two-pane'
  | 'wide-grid'
  | 'side-sheet'
  | 'fullscreen';

/**
 * Mandatory M3 Expressive primary popup shell (`<m3e-dialog>`).
 *
 * Manages exclusively the outer `<dialog>`, backdrop, WAAPI animations,
 * Android Companion safe-area, LIFO Back-stack, Shadow-DOM-safe touch guard,
 * and macro slot layout (`header`, `primary`, `secondary`, `side-pane`).
 *
 * Never styles slotted internals across the Shadow DOM boundary.
 */
@customElement('m3e-dialog')
export class M3EDialog extends LitElement {
  @property({ type: Boolean, reflect: true }) public open = false;
  @property({ type: String }) public archetype: M3EDialogArchetype = 'single';
  @property({ type: Boolean }) public draggable = false;
  @property({ type: Boolean, attribute: 'has-side-pane' }) public hasSidePane = false;
  @property({ attribute: false }) public originRect?: DOMRect | null;

  @state() private _rendered = false;
  @state() private _hasSecondary = false;
  @state() private _sidePaneClosing = false;

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;

  private _closing = false;

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this._closing = false;
      this._rendered = false;
    });
  }

  public handoffToNative(onReset: () => void, onOpenNative: () => void): void {
    handoffToNativeDialog(
      this._dialogEl,
      this._surfaceEl,
      () => {
        this._closing = false;
        this._rendered = false;
        onReset();
      },
      onOpenNative,
    );
  }

  public forceClose(onReset?: () => void): void {
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this._closing = false;
      this._rendered = false;
      onReset?.();
    });
  }

  protected willUpdate(changedProps: PropertyValues): void {
    if (changedProps.has('open') && this.open) {
      this._closing = false;
      this._rendered = true;
      this._sidePaneClosing = false;
    }
  }

  protected updated(changedProps: PropertyValues): void {
    if (!changedProps.has('open')) return;
    const wasOpen = Boolean(changedProps.get('open'));

    if (this.open && !wasOpen) {
      this._openNativeDialog();
    } else if (!this.open && wasOpen && this._rendered && !this._closing) {
      this._runClose(0);
    }
  }

  private _openNativeDialog(): void {
    const dialog = this._dialogEl;
    const surface = this._surfaceEl;
    if (!dialog) {
      this._rendered = false;
      return;
    }
    try {
      window.getSelection?.()?.removeAllRanges();
    } catch {
      // ignore selection errors
    }
    openModalDialog(dialog, surface, {
      originRect: this.originRect ?? undefined,
      onRequestClose: () => this._requestClose(0),
      onForceReset: () => {
        this._closing = false;
        this._rendered = false;
        this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
      },
    });
  }

  private _requestClose(fromY = 0): void {
    if (this._closing) return;
    this.dispatchEvent(
      new CustomEvent<{ fromY: number }>('m3e-close', {
        bubbles: true,
        composed: true,
        detail: { fromY },
      }),
    );
    if (this._rendered) {
      this._runClose(fromY);
    }
  }

  private _runClose(fromY = 0): void {
    if (this._closing) return;
    this._closing = true;
    closeModalDialog(
      this._dialogEl,
      this._surfaceEl,
      () => {
        this._closing = false;
        this._rendered = false;
        this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
      },
      { fromY },
    );
  }

  private _onBackdropClick(e: MouseEvent): void {
    if (e.target === this._dialogEl) {
      this._requestClose(0);
    }
  }

  private _onCancel(e: Event): void {
    e.preventDefault();
    this._requestClose(0);
  }

  private _onHandlePointerDown(e: PointerEvent): void {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches) return;
    startSheetDrag(e, this._surfaceEl ?? null, (dy) => {
      this._requestClose(dy ?? 0);
    });
  }

  private _onSecondarySlotChange = (e: Event): void => {
    const slot = e.target as HTMLSlotElement;
    this._hasSecondary = slot.assignedElements({ flatten: true }).length > 0;
  };

  private _onSidePaneClose = (): void => {
    this._sidePaneClosing = true;
  };

  private _onSidePaneClosed = (): void => {
    this._sidePaneClosing = false;
  };

  protected render() {
    const archClass =
      this.archetype === 'fullscreen'
        ? 'is-fullscreen'
        : this.archetype === 'two-pane'
          ? 'is-wide-2pane'
          : this.archetype === 'wide-grid'
            ? 'is-wide-grid'
            : this.archetype === 'side-sheet'
              ? 'is-side-sheet'
              : '';

    const classes = [
      'm3e-dialog',
      archClass,
      this.hasSidePane ? 'has-side-pane' : '',
      this._sidePaneClosing ? 'is-side-pane-closing' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const isTwoPane = this.archetype === 'two-pane' && this._hasSecondary;

    return html`
      <dialog
        class=${classes}
        @click=${(e: MouseEvent) => this._onBackdropClick(e)}
        @cancel=${(e: Event) => this._onCancel(e)}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
      >
        ${this._rendered
          ? html`
              <div class="m3e-dialog-surface">
                ${this.draggable
                  ? html`
                      <div
                        class="m3e-sheet-handle-zone"
                        role="presentation"
                        @pointerdown=${(e: PointerEvent) => this._onHandlePointerDown(e)}
                      >
                        <div class="m3e-sheet-handle" aria-hidden="true"></div>
                      </div>
                    `
                  : nothing}
                <div class="m3e-dialog-header-slot">
                  <slot name="header"></slot>
                </div>
                <div class="m3e-dialog-body ${isTwoPane ? 'is-two-pane' : ''}">
                  <div class="m3e-dialog-primary">
                    <slot name="primary"></slot>
                    <slot></slot>
                  </div>
                  <div class="m3e-dialog-secondary ${this._hasSecondary ? '' : 'is-empty'}">
                    <slot name="secondary" @slotchange=${this._onSecondarySlotChange}></slot>
                  </div>
                </div>
              </div>
              <slot
                name="side-pane"
                @m3e-close=${this._onSidePaneClose}
                @m3e-closed=${this._onSidePaneClosed}
              ></slot>
            `
          : nothing}
      </dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      :host {
        display: contents;
      }

      .m3e-dialog-surface {
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
      }

      ::slotted(input),
      ::slotted(textarea),
      input,
      textarea {
        user-select: text;
        -webkit-user-select: text;
      }

      .m3e-sheet-handle-zone {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        min-height: 24px;
        padding: 4px 0 4px;
        touch-action: none;
        cursor: grab;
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

      .m3e-dialog-header-slot {
        flex: 0 0 auto;
        min-width: 0;
      }

      .m3e-dialog-body {
        display: flex;
        flex-direction: column;
        gap: 16px;
        flex: 1 0 auto;
        min-height: 0;
        min-width: 0;
        justify-content: flex-start;
        overflow: visible;
      }

      .m3e-dialog-primary {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
        overflow: visible;
      }

      .m3e-dialog-secondary {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
        overflow: visible;
      }

      .m3e-dialog-secondary.is-empty {
        display: none;
      }

      @media (min-width: 768px) {
        .m3e-sheet-handle-zone,
        .m3e-sheet-handle {
          display: none !important;
        }

        dialog.m3e-dialog.is-wide-grid:not(.is-fullscreen) {
          --m3e-dialog-max-width: min(680px, 94vw);
          width: min(var(--m3e-dialog-max-width), calc(100vw - 32px));
          max-width: min(var(--m3e-dialog-max-width), calc(100vw - 32px));
        }

        dialog.m3e-dialog[open].has-side-pane.is-side-pane-closing:not(.is-fullscreen):not(.is-side-sheet):not(.is-wide-2pane) {
          --m3e-dialog-max-width: 440px;
          transition-duration: 240ms;
          transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        }

        dialog.m3e-dialog[open].is-wide-2pane.has-side-pane.is-side-pane-closing:not(.is-fullscreen) {
          --m3e-dialog-max-width: var(--m3e-dialog-wide-width, 840px);
          transition-duration: 240ms;
          transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        }

        dialog.m3e-dialog[open].is-side-sheet.has-side-pane.is-side-pane-closing:not(.is-fullscreen) {
          --m3e-side-sheet-width: 420px;
          transition-duration: 240ms;
          transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        }
      }

      @media (min-width: 840px) {
        .m3e-dialog-body.is-two-pane {
          display: grid;
          grid-template-columns: var(--m3e-pane-cols, minmax(0, 1fr) minmax(0, 1fr));
          gap: var(--m3e-pane-gap, 28px);
          align-items: start;
        }

        dialog.m3e-dialog[open].is-wide-2pane.has-side-pane .m3e-dialog-body.is-two-pane {
          grid-template-columns: 1fr;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-dialog': M3EDialog;
  }
}
