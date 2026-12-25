import { LitElement, css, html } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDateKey(key: string, deltaDays: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateKey(dt);
}

/**
 * Shared Material 3 Expressive Connected Date Navigator (`<m3e-date-nav>`).
 * Reused across Camera Popup and Find Location History.
 */
@customElement('m3e-date-nav')
export class M3EDateNav extends LitElement {
  @property({ type: String }) public value = toLocalDateKey(new Date());
  @property({ type: String, attribute: 'max-date' }) public maxDate = toLocalDateKey(new Date());
  @property({ type: String }) public locale: 'it' | 'en' = 'it';
  @property({ type: Boolean }) public disabled = false;

  @query('input.date-native') private _inputEl?: HTMLInputElement;

  private _emit(next: string): void {
    if (!next || next === this.value) return;
    if (this.maxDate && next > this.maxDate) return;
    this.value = next;
    triggerHaptic('selection');
    this.dispatchEvent(
      new CustomEvent<{ value: string }>('m3e-date-change', {
        detail: { value: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _formatLabel(key: string): string {
    const today = toLocalDateKey(new Date());
    const yesterday = shiftDateKey(today, -1);
    const isIt = this.locale === 'it';
    if (key === today) return isIt ? 'Oggi' : 'Today';
    if (key === yesterday) return isIt ? 'Ieri' : 'Yesterday';
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
    try {
      return dt.toLocaleDateString(isIt ? 'it-IT' : 'en-US', {
        day: 'numeric',
        month: 'short',
      });
    } catch {
      return key;
    }
  }

  private _openPicker(): void {
    const inp = this._inputEl;
    if (!inp || this.disabled) return;
    try {
      if (typeof inp.showPicker === 'function') inp.showPicker();
      else inp.focus();
    } catch {
      inp.focus();
    }
  }

  protected render() {
    const isIt = this.locale === 'it';
    const nextDisabled = this.disabled || (Boolean(this.maxDate) && this.value >= this.maxDate);

    return html`
      <div class="date-nav-group" role="group" aria-label=${isIt ? 'Seleziona giorno' : 'Select day'}>
        <button
          type="button"
          class="nav-seg is-prev"
          aria-label=${isIt ? 'Giorno precedente' : 'Previous day'}
          ?disabled=${this.disabled}
          @pointerdown=${m3ePress}
          @click=${() => this._emit(shiftDateKey(this.value, -1))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
          </svg>
        </button>

        <button
          type="button"
          class="nav-seg is-center"
          ?disabled=${this.disabled}
          @pointerdown=${m3ePress}
          @click=${() => this._openPicker()}
        >
          <span class="date-label">${this._formatLabel(this.value)}</span>
          <input
            class="date-native"
            type="date"
            aria-label=${isIt ? 'Scegli data' : 'Pick date'}
            .value=${this.value}
            max=${this.maxDate || ''}
            @change=${(e: Event) => {
              const v = (e.target as HTMLInputElement).value;
              if (v) this._emit(v);
            }}
          />
        </button>

        <button
          type="button"
          class="nav-seg is-next"
          aria-label=${isIt ? 'Giorno successivo' : 'Next day'}
          ?disabled=${nextDisabled}
          @pointerdown=${m3ePress}
          @click=${() => this._emit(shiftDateKey(this.value, 1))}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
          </svg>
        </button>
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: inline-flex;
      }

      .date-nav-group {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }

      .nav-seg {
        position: relative;
        appearance: none;
        border: 0;
        height: 40px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        -webkit-tap-highlight-color: transparent;
      }

      .nav-seg:disabled {
        opacity: 0.38;
        cursor: default;
        pointer-events: none;
      }

      .nav-seg.is-prev {
        width: 40px;
        padding: 0;
        border-radius: 9999px 8px 8px 9999px;
      }

      .nav-seg.is-center {
        padding: 0 14px;
        min-width: 84px;
        border-radius: 8px;
      }

      .nav-seg.is-next {
        width: 40px;
        padding: 0;
        border-radius: 8px 9999px 9999px 8px;
      }

      .nav-seg svg {
        width: 20px;
        height: 20px;
        display: block;
      }

      .date-native {
        position: absolute;
        inset: 0;
        opacity: 0;
        cursor: pointer;
        width: 100%;
        height: 100%;
        border: 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-date-nav': M3EDateNav;
  }
}
