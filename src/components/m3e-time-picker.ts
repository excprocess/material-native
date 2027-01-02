import { LitElement, css, html, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import './m3e-popup-header';
import './m3e-clock-picker';
import type { ClockDialMode, ClockPickerChangeDetail } from './m3e-clock-picker';

function parseTimeStr(raw: string): { hour: number; minute: number } {
  const m = String(raw || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return { hour: 9, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number(m[1]) || 0));
  const minute = Math.max(0, Math.min(59, Number(m[2]) || 0));
  return { hour, minute };
}

function formatTimeStr(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Shared Material 3 Modal Time Picker (`<m3e-time-picker>`).
 * Wraps `<m3e-clock-picker>` inside a fixed-width 328px centered modal dialog.
 */
@customElement('m3e-time-picker')
export class M3ETimePicker extends LitElement {
  @property({ type: Boolean }) public open = false;
  @property({ type: String }) public value = '09:00';
  @property({ type: String }) public locale: 'it' | 'en' = 'it';
  @property({ type: String }) public confirmLabel = '';

  @state() private _hour = 9;
  @state() private _minute = 0;
  @state() private _mode: ClockDialMode = 'h';

  @query('dialog.m3e-picker-modal') private _modalEl?: HTMLDialogElement;

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._modalEl?.open) {
      try {
        this._modalEl.close();
      } catch {
        // ignore
      }
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open')) {
      if (this.open) {
        const parsed = parseTimeStr(this.value);
        this._hour = parsed.hour;
        this._minute = parsed.minute;
        this._mode = 'h';
        const dlg = this._modalEl;
        if (dlg && !dlg.open) {
          try {
            dlg.showModal();
          } catch {
            dlg.setAttribute('open', '');
          }
        }
      } else {
        const dlg = this._modalEl;
        if (dlg?.open) {
          try {
            dlg.close();
          } catch {
            dlg.removeAttribute('open');
          }
        }
        this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
      }
    }
  }

  private _confirm(): void {
    const val = formatTimeStr(this._hour, this._minute);
    this.dispatchEvent(
      new CustomEvent<{ value: string }>('m3e-time-change', {
        detail: { value: val },
        bubbles: true,
        composed: true,
      }),
    );
    this._requestClose();
  }

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  protected override render() {
    const isIt = this.locale === 'it';
    return html`
      <dialog
        class="m3e-picker-modal"
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._requestClose();
        }}
        @click=${(e: MouseEvent) => {
          if (e.target === this._modalEl) this._requestClose();
        }}
      >
        <div class="picker-surface" role="document">
          <m3e-popup-header
            .defaultTitle=${isIt ? 'Seleziona orario' : 'Select time'}
            @m3e-close=${this._requestClose}
          ></m3e-popup-header>

          <div class="tp-body">
            <m3e-clock-picker
              .hour=${this._hour}
              .minute=${this._minute}
              .mode=${this._mode}
              @time-changed=${(e: CustomEvent<ClockPickerChangeDetail>) => {
                this._hour = e.detail.hour;
                this._minute = e.detail.minute;
              }}
              @mode-changed=${(e: CustomEvent<{ mode: ClockDialMode }>) => {
                this._mode = e.detail.mode;
              }}
            ></m3e-clock-picker>

            <div class="tp-footer">
              <button
                type="button"
                class="tp-text-btn"
                @pointerdown=${m3ePress}
                @click=${() => this._requestClose()}
              >
                ${isIt ? 'Annulla' : 'Cancel'}
              </button>
              <button
                type="button"
                class="tp-ok-btn"
                @pointerdown=${m3ePress}
                @click=${() => this._confirm()}
              >
                ${this.confirmLabel || 'OK'}
              </button>
            </div>
          </div>
        </div>
      </dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      dialog.m3e-picker-modal {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100dvh;
        max-width: none;
        max-height: none;
        margin: 0;
        padding: 16px;
        border: 0;
        background: transparent;
        box-sizing: border-box;
        overflow: hidden;
      }

      dialog.m3e-picker-modal[open] {
        display: flex;
        align-items: center;
        justify-content: center;
      }

      dialog.m3e-picker-modal::backdrop {
        background: rgba(0, 0, 0, 0.48);
      }

      .picker-surface {
        width: 328px;
        min-width: 328px;
        max-width: calc(100vw - 32px);
        flex: 0 0 auto;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 16px 20px 18px;
        border-radius: 28px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.36);
      }

      .tp-body {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        width: 100%;
      }

      .tp-footer {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        padding-top: 8px;
        border-top: 1px solid var(--md-sys-color-outline-variant, #44474e);
      }

      .tp-text-btn {
        appearance: none;
        border: 0;
        height: 40px;
        padding: 0 14px;
        border-radius: 20px;
        background: transparent;
        color: var(--md-sys-color-primary, #a8c7fa);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }

      .tp-ok-btn {
        appearance: none;
        border: 0;
        height: 40px;
        padding: 0 20px;
        border-radius: 20px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-time-picker': M3ETimePicker;
  }
}
