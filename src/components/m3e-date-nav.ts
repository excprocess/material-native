import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import './m3e-connected-stepper';
import './m3e-date-picker';

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

function shiftDateKey(key: string, deltaDays: number): string {
  const dt = parseDateKey(key);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateKey(dt);
}

/**
 * Shared Material 3 Expressive Connected Date Navigator (`<m3e-date-nav>`).
 * Full-width `<m3e-connected-stepper>` (`<` | `📅 date` | `>`) with directional
 * label slide and official `<m3e-date-picker>` modal dialog (zero duplication).
 * Reused across Camera Popup, Find Location History, and Mealie Meal Plan Dialog.
 */
@customElement('m3e-date-nav')
export class M3EDateNav extends LitElement {
  @property({ type: String }) public value = toLocalDateKey(new Date());
  @property({ type: String, attribute: 'min-date' }) public minDate = '';
  @property({ type: String, attribute: 'max-date' }) public maxDate = toLocalDateKey(new Date());
  @property({ type: String }) public locale: 'it' | 'en' = 'it';
  @property({ type: Boolean }) public disabled = false;

  @state() private _pickerMounted = false;
  @state() private _pickerOpen = false;
  @state() private _slideDir: 'prev' | 'next' | 'none' = 'none';
  @state() private _animSeq = 0;

  private _emit(next: string, dir: 'prev' | 'next' | 'none' = 'none'): void {
    if (!next || next === this.value) return;
    if (this.minDate && next < this.minDate) return;
    if (this.maxDate && next > this.maxDate) return;
    this._slideDir = dir;
    this._animSeq += 1;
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
    const tomorrow = shiftDateKey(today, 1);
    const isIt = this.locale === 'it';
    if (key === today) return isIt ? 'Oggi' : 'Today';
    if (key === yesterday) return isIt ? 'Ieri' : 'Yesterday';
    if (key === tomorrow) return isIt ? 'Domani' : 'Tomorrow';
    const dt = parseDateKey(key);
    try {
      return dt.toLocaleDateString(isIt ? 'it-IT' : 'en-US', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      });
    } catch {
      return key;
    }
  }

  private _openPicker(): void {
    if (this.disabled) return;
    this._pickerMounted = true;
    this._pickerOpen = true;
    triggerHaptic('selection');
  }

  protected override render() {
    const isIt = this.locale === 'it';
    const prevDisabled = this.disabled || (Boolean(this.minDate) && this.value <= this.minDate);
    const nextDisabled = this.disabled || (Boolean(this.maxDate) && this.value >= this.maxDate);
    const label = this._formatLabel(this.value);
    const slideClass =
      this._slideDir === 'prev'
        ? 'slide-prev'
        : this._slideDir === 'next'
          ? 'slide-next'
          : '';

    return html`
      <div class="date-nav-root">
        <m3e-connected-stepper
          class="date-nav-stepper"
          .groupLabel=${isIt ? 'Seleziona giorno' : 'Select day'}
          leftIcon="mdi:chevron-left"
          .leftLabel=${isIt ? 'Giorno precedente' : 'Previous day'}
          .leftDisabled=${prevDisabled}
          centerIcon="mdi:calendar-outline"
          .centerAriaLabel=${isIt ? 'Scegli data dal calendario' : 'Pick date from calendar'}
          .centerClickable=${!this.disabled}
          .centerActive=${this._pickerOpen}
          .centerExpanded=${this._pickerOpen}
          rightIcon="mdi:chevron-right"
          .rightLabel=${isIt ? 'Giorno successivo' : 'Next day'}
          .rightDisabled=${nextDisabled}
          @m3e-left=${() => this._emit(shiftDateKey(this.value, -1), 'prev')}
          @m3e-center=${() => this._openPicker()}
          @m3e-right=${() => this._emit(shiftDateKey(this.value, 1), 'next')}
        >
          <span slot="center" class="date-label-wrap" data-seq=${String(this._animSeq)}>
            <span class="date-label ${slideClass}">${label}</span>
          </span>
        </m3e-connected-stepper>

        ${this._pickerMounted
          ? html`
              <m3e-date-picker
                .open=${this._pickerOpen}
                .value=${this.value}
                .minDate=${this.minDate}
                .maxDate=${this.maxDate}
                .locale=${this.locale}
                @m3e-date-change=${(e: CustomEvent<{ value: string }>) => {
                  e.stopPropagation();
                  const next = e.detail?.value;
                  if (next) {
                    const dir = next < this.value ? 'prev' : next > this.value ? 'next' : 'none';
                    this._emit(next, dir);
                  }
                }}
                @m3e-close=${() => {
                  this._pickerOpen = false;
                }}
                @m3e-closed=${() => {
                  this._pickerMounted = false;
                }}
              ></m3e-date-picker>
            `
          : nothing}
      </div>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
        max-width: 100%;
      }

      .date-nav-root {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        width: 100%;
      }

      .date-nav-stepper {
        --m3e-stepper-height: 44px;
        --m3e-stepper-outer-radius: 22px;
        --m3e-stepper-font-size: 13.5px;
        --m3e-stepper-side-flex: 0 0 46px;
        --m3e-stepper-center-flex: 1 1 0;
        --m3e-stepper-left-bg: var(--md-sys-color-secondary-container, #3e4659);
        --m3e-stepper-left-fg: var(--md-sys-color-on-secondary-container, #dce2f9);
        --m3e-stepper-center-bg: var(--md-sys-color-surface-container-highest, #33353b);
        --m3e-stepper-center-fg: var(--md-sys-color-on-surface, #e2e2e9);
        --m3e-stepper-center-active-bg: var(--md-sys-color-primary-container, #2e4379);
        --m3e-stepper-center-active-fg: var(--md-sys-color-on-primary-container, #dae2ff);
        --m3e-stepper-right-bg: var(--md-sys-color-secondary-container, #3e4659);
        --m3e-stepper-right-fg: var(--md-sys-color-on-secondary-container, #dce2f9);
      }

      .date-label-wrap {
        display: inline-flex;
        overflow: hidden;
      }

      .date-label {
        display: inline-block;
        white-space: nowrap;
      }

      .date-label.slide-prev {
        animation: m3e-date-slide-prev 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .date-label.slide-next {
        animation: m3e-date-slide-next 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      @keyframes m3e-date-slide-prev {
        from {
          opacity: 0;
          transform: translateX(-8px);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }

      @keyframes m3e-date-slide-next {
        from {
          opacity: 0;
          transform: translateX(8px);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .date-label.slide-prev,
        .date-label.slide-next {
          animation: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-date-nav': M3EDateNav;
  }
}
