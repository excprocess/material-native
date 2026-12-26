import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-circular-progress';

export type M3eConfirmTone = 'default' | 'destructive';

/**
 * Universal Material 3 Expressive Confirmation Dialog (`<m3e-confirm-dialog>`).
 * Built on `<m3e-dialog>` + `<m3e-popup-header>` with centered hero icon, concise copy,
 * full-width pill action buttons, Two-Phase Close Lifecycle, and text freeze during exit.
 */
@customElement('m3e-confirm-dialog')
export class M3EConfirmDialog extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public open = false;
  @property({ type: String }) public headerTitle = '';
  @property({ type: String }) public title = '';
  @property({ type: String }) public message = '';
  @property({ type: String }) public icon = 'mdi:help-circle-outline';
  @property({ type: String }) public confirmLabel = '';
  @property({ type: String }) public cancelLabel = '';
  @property({ type: String }) public tone: M3eConfirmTone = 'default';
  @property({ type: Boolean }) public busy = false;

  @state() private _mounted = false;

  // Frozen snapshot preserved while dialog plays exit animation
  private _snap = {
    headerTitle: '',
    title: '',
    message: '',
    icon: 'mdi:help-circle-outline',
    confirmLabel: '',
    cancelLabel: '',
    tone: 'default' as M3eConfirmTone,
  };

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has('open') && this.open) {
      this._mounted = true;
    }
    if (this.open) {
      this._snap = {
        headerTitle: this.headerTitle,
        title: this.title,
        message: this.message,
        icon: this.icon || 'mdi:help-circle-outline',
        confirmLabel: this.confirmLabel,
        cancelLabel: this.cancelLabel,
        tone: this.tone,
      };
    }
  }

  private _emitCancel(): void {
    if (this.busy) return;
    this.dispatchEvent(new CustomEvent('m3e-cancel', { bubbles: true, composed: true }));
  }

  private _emitConfirm(): void {
    if (this.busy) return;
    this.dispatchEvent(new CustomEvent('m3e-confirm', { bubbles: true, composed: true }));
  }

  protected override render() {
    if (!this._mounted) return nothing;
    const it = this._isIt;
    const s = this.open
      ? {
          headerTitle: this.headerTitle,
          title: this.title,
          message: this.message,
          icon: this.icon || 'mdi:help-circle-outline',
          confirmLabel: this.confirmLabel,
          cancelLabel: this.cancelLabel,
          tone: this.tone,
        }
      : this._snap;

    const resolvedHeader = s.headerTitle || (it ? 'Conferma' : 'Confirm');
    const resolvedConfirm = s.confirmLabel || (it ? 'Conferma' : 'Confirm');
    const resolvedCancel = s.cancelLabel || (it ? 'Annulla' : 'Cancel');
    const isDestructive = s.tone === 'destructive';

    return html`
      <m3e-dialog
        class="m3e-confirm-shell"
        .open=${this.open}
        archetype="compact"
        .draggable=${true}
        .expandable=${false}
        @m3e-close=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._emitCancel();
        }}
        @m3e-closed=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._mounted = false;
        }}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .defaultTitle=${resolvedHeader}
          @m3e-close=${() => this._emitCancel()}
        ></m3e-popup-header>

        <div slot="primary" class="confirm-body">
          <div class="confirm-hero">
            <ha-icon
              class="confirm-icon ${isDestructive ? 'is-destructive' : ''}"
              .icon=${s.icon}
            ></ha-icon>
            ${s.title ? html`<h2 class="confirm-title">${s.title}</h2>` : nothing}
            ${s.message ? html`<p class="confirm-message">${s.message}</p>` : nothing}
          </div>

          <div class="confirm-actions">
            <button
              type="button"
              class="confirm-btn is-primary ${isDestructive ? 'is-destructive' : ''}"
              ?disabled=${this.busy}
              @pointerdown=${m3ePress}
              @click=${() => this._emitConfirm()}
            >
              ${this.busy
                ? html`<m3e-circular-progress indeterminate size="20" strokeWidth="2.5"></m3e-circular-progress>`
                : nothing}
              <span>${resolvedConfirm}</span>
            </button>
            <button
              type="button"
              class="confirm-btn is-secondary"
              ?disabled=${this.busy}
              @pointerdown=${m3ePress}
              @click=${() => this._emitCancel()}
            >
              <span>${resolvedCancel}</span>
            </button>
          </div>
        </div>
      </m3e-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .confirm-body {
        display: flex;
        flex-direction: column;
        gap: 24px;
        padding: 4px 0 4px;
      }

      .confirm-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 10px;
        padding: 8px 8px 0;
      }

      .confirm-icon {
        --mdc-icon-size: 40px;
        width: 40px;
        height: 40px;
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .confirm-icon.is-destructive {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .confirm-title {
        margin: 0;
        font-size: 22px;
        font-weight: 500;
        line-height: 28px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        overflow-wrap: anywhere;
      }

      .confirm-message {
        margin: 0;
        font-size: 14px;
        line-height: 20px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        max-width: 340px;
        overflow-wrap: anywhere;
      }

      .confirm-actions {
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: 100%;
      }

      .confirm-btn {
        appearance: none;
        border: 0;
        width: 100%;
        min-height: 48px;
        padding: 0 20px;
        border-radius: 9999px;
        font: inherit;
        font-size: 15px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        box-sizing: border-box;
        transition:
          transform 160ms var(--m3e-spring-spatial-fast, cubic-bezier(0.34, 1.45, 0.64, 1)),
          opacity 140ms ease;
      }

      .confirm-btn:disabled {
        opacity: 0.6;
        cursor: default;
      }

      .confirm-btn.is-primary {
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        --m3e-circular-progress-color: currentColor;
      }

      .confirm-btn.is-primary.is-destructive {
        background: var(--md-sys-color-error, #ffb4ab);
        color: var(--md-sys-color-on-error, #690005);
      }

      .confirm-btn.is-secondary {
        background: var(--md-sys-color-surface-container-highest, #34343c);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      @media (prefers-reduced-motion: reduce) {
        .confirm-btn {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-confirm-dialog': M3EConfirmDialog;
  }
}
