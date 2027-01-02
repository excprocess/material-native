import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';
import './m3e-dialog';
import './m3e-popup-header';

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

/**
 * Official Material 3 Modal Date Picker (`<m3e-date-picker>`).
 * Mounted on `<m3e-dialog archetype="single">` with Two-Phase Close Lifecycle,
 * expandable year picker, 7-col 40x40 M3 calendar grid, minDate/maxDate guards,
 * Today shortcut, and Cancel / OK footer.
 */
@customElement('m3e-date-picker')
export class M3EDatePicker extends LitElement {
  @property({ type: Boolean }) public open = false;
  @property({ type: String }) public value = toLocalDateKey(new Date());
  @property({ type: String, attribute: 'min-date' }) public minDate = '';
  @property({ type: String, attribute: 'max-date' }) public maxDate = '';
  @property({ type: String }) public locale: 'it' | 'en' = 'it';

  @state() private _draftDate = toLocalDateKey(new Date());
  @state() private _viewYear = new Date().getFullYear();
  @state() private _viewMonth = new Date().getMonth();
  @state() private _yearMode = false;

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open') && this.open) {
      const seed = this.value || toLocalDateKey(new Date());
      const dt = parseDateKey(seed);
      this._draftDate = seed;
      this._viewYear = dt.getFullYear();
      this._viewMonth = dt.getMonth();
      this._yearMode = false;
    }
  }

  private _isDisabled(key: string): boolean {
    if (this.minDate && key < this.minDate) return true;
    if (this.maxDate && key > this.maxDate) return true;
    return false;
  }

  private _shiftMonth(delta: number): void {
    const dt = new Date(this._viewYear, this._viewMonth + delta, 1);
    this._viewYear = dt.getFullYear();
    this._viewMonth = dt.getMonth();
    triggerHaptic('selection');
  }

  private _selectDraft(key: string): void {
    if (this._isDisabled(key)) return;
    this._draftDate = key;
    const dt = parseDateKey(key);
    this._viewYear = dt.getFullYear();
    this._viewMonth = dt.getMonth();
    triggerHaptic('selection');
  }

  private _confirm(): void {
    if (this._isDisabled(this._draftDate)) return;
    this.dispatchEvent(
      new CustomEvent<{ value: string }>('m3e-date-change', {
        detail: { value: this._draftDate },
        bubbles: true,
        composed: true,
      }),
    );
    this._requestClose();
  }

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onClosed(): void {
    this._yearMode = false;
    this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
  }

  private _formatHeadline(key: string): string {
    const isIt = this.locale === 'it';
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

  protected override render() {
    const isIt = this.locale === 'it';
    const todayKey = toLocalDateKey(new Date());
    const first = new Date(this._viewYear, this._viewMonth, 1);
    const startWeekday = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(this._viewYear, this._viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(this._viewYear, this._viewMonth, 0).getDate();

    const cells: Array<{ key: string; day: number; outside: boolean; disabled: boolean }> = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const key = toLocalDateKey(new Date(this._viewYear, this._viewMonth - 1, d));
      cells.push({ key, day: d, outside: true, disabled: this._isDisabled(key) });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = toLocalDateKey(new Date(this._viewYear, this._viewMonth, d));
      cells.push({ key, day: d, outside: false, disabled: this._isDisabled(key) });
    }
    const rem = cells.length % 7;
    if (rem !== 0) {
      for (let d = 1; d <= 7 - rem; d++) {
        const key = toLocalDateKey(new Date(this._viewYear, this._viewMonth + 1, d));
        cells.push({ key, day: d, outside: true, disabled: this._isDisabled(key) });
      }
    }

    const monthTitle = first.toLocaleDateString(isIt ? 'it-IT' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
    const weekdays = isIt
      ? ['L', 'M', 'M', 'G', 'V', 'S', 'D']
      : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

    const prevMonthDisabled =
      Boolean(this.minDate) &&
      toLocalDateKey(new Date(this._viewYear, this._viewMonth, 0)) < this.minDate;
    const nextMonthDisabled =
      Boolean(this.maxDate) &&
      toLocalDateKey(new Date(this._viewYear, this._viewMonth + 1, 1)) > this.maxDate;

    const curYear = new Date().getFullYear();
    const minY = this.minDate ? parseDateKey(this.minDate).getFullYear() : curYear - 10;
    const maxY = this.maxDate ? parseDateKey(this.maxDate).getFullYear() : curYear + 5;
    const years: number[] = [];
    for (let y = minY; y <= maxY; y++) years.push(y);

    return html`
      <m3e-dialog
        class="m3e-date-picker-dialog"
        archetype="single"
        .open=${this.open}
        @m3e-close=${this._requestClose}
        @m3e-closed=${this._onClosed}
      >
        <m3e-popup-header
          slot="header"
          .defaultTitle=${this._formatHeadline(this._draftDate)}
          .defaultSubtitle=${isIt ? 'Seleziona data' : 'Select date'}
          @m3e-close=${this._requestClose}
        ></m3e-popup-header>

        <div slot="primary" class="dp-body">
          <div class="dp-month-bar">
            <button
              type="button"
              class="dp-year-trigger ${this._yearMode ? 'is-open' : ''}"
              aria-expanded=${String(this._yearMode)}
              @pointerdown=${m3ePress}
              @click=${() => {
                this._yearMode = !this._yearMode;
              }}
            >
              <span>${monthTitle}</span>
              <ha-icon icon="mdi:menu-down"></ha-icon>
            </button>

            ${!this._yearMode
              ? html`
                  <div class="dp-month-arrows">
                    <button
                      type="button"
                      class="dp-arrow-btn"
                      aria-label=${isIt ? 'Mese precedente' : 'Previous month'}
                      ?disabled=${prevMonthDisabled}
                      @pointerdown=${m3ePress}
                      @click=${() => this._shiftMonth(-1)}
                    >
                      <ha-icon icon="mdi:chevron-left"></ha-icon>
                    </button>
                    <button
                      type="button"
                      class="dp-arrow-btn"
                      aria-label=${isIt ? 'Mese successivo' : 'Next month'}
                      ?disabled=${nextMonthDisabled}
                      @pointerdown=${m3ePress}
                      @click=${() => this._shiftMonth(1)}
                    >
                      <ha-icon icon="mdi:chevron-right"></ha-icon>
                    </button>
                  </div>
                `
              : nothing}
          </div>

          ${this._yearMode
            ? html`
                <div class="dp-year-grid" role="listbox" aria-label=${isIt ? 'Anno' : 'Year'}>
                  ${years.map(
                    (yr) => html`
                      <button
                        type="button"
                        class="dp-year-pill ${yr === this._viewYear ? 'is-selected' : ''}"
                        aria-selected=${String(yr === this._viewYear)}
                        @pointerdown=${m3ePress}
                        @click=${() => {
                          this._viewYear = yr;
                          this._yearMode = false;
                        }}
                      >
                        ${yr}
                      </button>
                    `,
                  )}
                </div>
              `
            : html`
                <div class="dp-weekdays" aria-hidden="true">
                  ${weekdays.map((w) => html`<span>${w}</span>`)}
                </div>
                <div class="dp-grid">
                  ${cells.map((c) => {
                    const isSelected = c.key === this._draftDate;
                    const isToday = c.key === todayKey;
                    return html`
                      <button
                        type="button"
                        class="dp-day ${c.outside ? 'is-outside' : ''} ${isSelected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}"
                        data-date=${c.key}
                        ?disabled=${c.disabled}
                        aria-pressed=${String(isSelected)}
                        @pointerdown=${m3ePress}
                        @click=${() => this._selectDraft(c.key)}
                      >
                        ${c.day}
                      </button>
                    `;
                  })}
                </div>
              `}

          <div class="dp-footer">
            <button
              type="button"
              class="dp-text-btn"
              ?disabled=${this._isDisabled(todayKey)}
              @pointerdown=${m3ePress}
              @click=${() => this._selectDraft(todayKey)}
            >
              ${isIt ? 'Oggi' : 'Today'}
            </button>
            <div class="dp-footer-right">
              <button
                type="button"
                class="dp-text-btn"
                @pointerdown=${m3ePress}
                @click=${() => this._requestClose()}
              >
                ${isIt ? 'Annulla' : 'Cancel'}
              </button>
              <button
                type="button"
                class="dp-ok-btn"
                ?disabled=${this._isDisabled(this._draftDate)}
                @pointerdown=${m3ePress}
                @click=${() => this._confirm()}
              >
                OK
              </button>
            </div>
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

      .dp-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-width: 280px;
      }

      .dp-month-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .dp-year-trigger {
        appearance: none;
        border: 0;
        height: 36px;
        padding: 0 10px 0 12px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        text-transform: capitalize;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }

      .dp-year-trigger.is-open ha-icon {
        transform: rotate(180deg);
      }

      .dp-month-arrows {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }

      .dp-arrow-btn {
        appearance: none;
        border: 0;
        width: 36px;
        height: 36px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }

      .dp-arrow-btn:disabled {
        opacity: 0.38;
        cursor: default;
        pointer-events: none;
      }

      .dp-weekdays {
        display: grid;
        grid-template-columns: repeat(7, 40px);
        justify-content: space-between;
        text-align: center;
        font-size: 12px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .dp-grid {
        display: grid;
        grid-template-columns: repeat(7, 40px);
        justify-content: space-between;
        row-gap: 4px;
      }

      .dp-day {
        appearance: none;
        border: 0;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          background-color 160ms cubic-bezier(0.2, 0, 0, 1),
          color 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .dp-day.is-outside {
        opacity: 0.42;
      }

      .dp-day.is-today:not(.is-selected) {
        border: 1px solid var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-primary, #a8c7fa);
        font-weight: 600;
      }

      .dp-day.is-selected {
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font-weight: 700;
        opacity: 1;
      }

      .dp-day:disabled {
        opacity: 0.38;
        cursor: default;
        pointer-events: none;
      }

      .dp-year-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
        max-height: 240px;
        overflow-y: auto;
        padding: 4px 0;
      }

      .dp-year-pill {
        appearance: none;
        border: 0;
        height: 40px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
      }

      .dp-year-pill.is-selected {
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
      }

      .dp-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-top: 6px;
        border-top: 1px solid var(--md-sys-color-outline-variant, #44474e);
      }

      .dp-footer-right {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .dp-text-btn {
        appearance: none;
        border: 0;
        height: 40px;
        padding: 0 14px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-primary, #a8c7fa);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }

      .dp-text-btn:disabled {
        opacity: 0.38;
        cursor: default;
      }

      .dp-ok-btn {
        appearance: none;
        border: 0;
        height: 40px;
        padding: 0 20px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }

      .dp-ok-btn:disabled {
        opacity: 0.38;
        cursor: default;
      }

      @media (prefers-reduced-motion: reduce) {
        .dp-day {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-date-picker': M3EDatePicker;
  }
}
