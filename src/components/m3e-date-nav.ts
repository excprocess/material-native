import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';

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
 * 3-segment M3E Connected Button Group with 2px gaps, directional text slide,
 * and an inline compact M3 month calendar picker.
 * Reused across Camera Popup and Find Location History.
 */
@customElement('m3e-date-nav')
export class M3EDateNav extends LitElement {
  @property({ type: String }) public value = toLocalDateKey(new Date());
  @property({ type: String, attribute: 'max-date' }) public maxDate = toLocalDateKey(new Date());
  @property({ type: String }) public locale: 'it' | 'en' = 'it';
  @property({ type: Boolean }) public disabled = false;

  @state() private _pickerOpen = false;
  @state() private _viewYear = new Date().getFullYear();
  @state() private _viewMonth = new Date().getMonth();
  @state() private _slideDir: 'prev' | 'next' | 'none' = 'none';
  @state() private _animSeq = 0;

  private _emit(next: string, dir: 'prev' | 'next' | 'none' = 'none'): void {
    if (!next || next === this.value) return;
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
    const isIt = this.locale === 'it';
    if (key === today) return isIt ? 'Oggi' : 'Today';
    if (key === yesterday) return isIt ? 'Ieri' : 'Yesterday';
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

  private _togglePicker(): void {
    if (this.disabled) return;
    if (!this._pickerOpen) {
      const dt = parseDateKey(this.value);
      this._viewYear = dt.getFullYear();
      this._viewMonth = dt.getMonth();
    }
    this._pickerOpen = !this._pickerOpen;
    triggerHaptic('selection');
  }

  private _shiftMonth(delta: number): void {
    const dt = new Date(this._viewYear, this._viewMonth + delta, 1);
    this._viewYear = dt.getFullYear();
    this._viewMonth = dt.getMonth();
    triggerHaptic('selection');
  }

  private _pickDate(key: string): void {
    if (this.maxDate && key > this.maxDate) return;
    const dir = key < this.value ? 'prev' : key > this.value ? 'next' : 'none';
    this._pickerOpen = false;
    this._emit(key, dir);
  }

  private _renderCalendarGrid() {
    const isIt = this.locale === 'it';
    const todayKey = toLocalDateKey(new Date());
    const first = new Date(this._viewYear, this._viewMonth, 1);
    const startWeekday = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(this._viewYear, this._viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(this._viewYear, this._viewMonth, 0).getDate();

    const cells: Array<{ key: string; day: number; outside: boolean; disabled: boolean }> = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const dt = new Date(this._viewYear, this._viewMonth - 1, d);
      const key = toLocalDateKey(dt);
      cells.push({ key, day: d, outside: true, disabled: Boolean(this.maxDate && key > this.maxDate) });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(this._viewYear, this._viewMonth, d);
      const key = toLocalDateKey(dt);
      cells.push({ key, day: d, outside: false, disabled: Boolean(this.maxDate && key > this.maxDate) });
    }
    const remainder = cells.length % 7;
    if (remainder !== 0) {
      const need = 7 - remainder;
      for (let d = 1; d <= need; d++) {
        const dt = new Date(this._viewYear, this._viewMonth + 1, d);
        const key = toLocalDateKey(dt);
        cells.push({ key, day: d, outside: true, disabled: Boolean(this.maxDate && key > this.maxDate) });
      }
    }

    const monthTitle = first.toLocaleDateString(isIt ? 'it-IT' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
    const weekdays = isIt
      ? ['L', 'M', 'M', 'G', 'V', 'S', 'D']
      : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const maxNextMonth =
      Boolean(this.maxDate) &&
      toLocalDateKey(new Date(this._viewYear, this._viewMonth + 1, 1)) > this.maxDate;

    return html`
      <div class="m3e-collapse ${this._pickerOpen ? 'expanded' : ''}">
        <div class="m3e-collapse-inner">
          <div class="cal-popover" role="dialog" aria-label=${isIt ? 'Calendario' : 'Calendar'}>
            <div class="cal-head">
              <button
                type="button"
                class="cal-month-btn"
                aria-label=${isIt ? 'Mese precedente' : 'Previous month'}
                @pointerdown=${m3ePress}
                @click=${() => this._shiftMonth(-1)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
                </svg>
              </button>
              <span class="cal-month-label">${monthTitle}</span>
              <button
                type="button"
                class="cal-month-btn"
                aria-label=${isIt ? 'Mese successivo' : 'Next month'}
                ?disabled=${maxNextMonth}
                @pointerdown=${m3ePress}
                @click=${() => this._shiftMonth(1)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="currentColor" d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
                </svg>
              </button>
            </div>

            <div class="cal-weekdays" aria-hidden="true">
              ${weekdays.map((w) => html`<span>${w}</span>`)}
            </div>

            <div class="cal-grid">
              ${cells.map((c) => {
                const isSelected = c.key === this.value;
                const isToday = c.key === todayKey;
                return html`
                  <button
                    type="button"
                    class="cal-day ${c.outside ? 'is-outside' : ''} ${isSelected ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}"
                    data-date=${c.key}
                    ?disabled=${c.disabled}
                    aria-pressed=${String(isSelected)}
                    @pointerdown=${m3ePress}
                    @click=${() => this._pickDate(c.key)}
                  >
                    ${c.day}
                  </button>
                `;
              })}
            </div>

            <div class="cal-footer">
              <button
                type="button"
                class="cal-today-btn"
                ?disabled=${this.value === todayKey || (Boolean(this.maxDate) && todayKey > this.maxDate)}
                @pointerdown=${m3ePress}
                @click=${() => this._pickDate(todayKey)}
              >
                ${isIt ? 'Oggi' : 'Today'}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  protected render() {
    const isIt = this.locale === 'it';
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
        <div class="date-nav-group" role="group" aria-label=${isIt ? 'Seleziona giorno' : 'Select day'}>
          <button
            type="button"
            class="nav-seg is-prev"
            aria-label=${isIt ? 'Giorno precedente' : 'Previous day'}
            ?disabled=${this.disabled}
            @pointerdown=${m3ePress}
            @click=${() => this._emit(shiftDateKey(this.value, -1), 'prev')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" />
            </svg>
          </button>

          <button
            type="button"
            class="nav-seg is-center ${this._pickerOpen ? 'is-open' : ''}"
            aria-expanded=${String(this._pickerOpen)}
            aria-label=${isIt ? 'Scegli data dal calendario' : 'Pick date from calendar'}
            ?disabled=${this.disabled}
            @pointerdown=${m3ePress}
            @click=${() => this._togglePicker()}
          >
            <svg class="cal-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 16H5V10h14v10Zm0-12H5V6h14v2Z"
              />
            </svg>
            <span class="date-label-wrap" data-seq=${String(this._animSeq)}>
              <span class="date-label ${slideClass}">${label}</span>
            </span>
          </button>

          <button
            type="button"
            class="nav-seg is-next"
            aria-label=${isIt ? 'Giorno successivo' : 'Next day'}
            ?disabled=${nextDisabled}
            @pointerdown=${m3ePress}
            @click=${() => this._emit(shiftDateKey(this.value, 1), 'next')}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z" />
            </svg>
          </button>
        </div>

        ${this._pickerOpen ? this._renderCalendarGrid() : nothing}
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: inline-flex;
        max-width: 100%;
      }

      .date-nav-root {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        width: 100%;
        gap: 8px;
      }

      .date-nav-group {
        display: inline-flex;
        align-items: center;
        justify-content: center;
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
        gap: 6px;
        cursor: pointer;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        -webkit-tap-highlight-color: transparent;
        transition:
          border-radius 220ms cubic-bezier(0.34, 1.56, 0.64, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .nav-seg:disabled {
        opacity: 0.38;
        cursor: default;
        pointer-events: none;
      }

      .nav-seg.is-prev {
        width: 40px;
        padding: 0;
        border-radius: 9999px 6px 6px 9999px;
      }

      .nav-seg.is-prev:active:not(:disabled) {
        border-radius: 12px;
      }

      .nav-seg.is-center {
        padding: 0 14px;
        min-width: 112px;
        border-radius: 6px;
      }

      .nav-seg.is-center:active:not(:disabled),
      .nav-seg.is-center.is-open {
        border-radius: 14px;
      }

      .nav-seg.is-center.is-open {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .nav-seg.is-next {
        width: 40px;
        padding: 0;
        border-radius: 6px 9999px 9999px 6px;
      }

      .nav-seg.is-next:active:not(:disabled) {
        border-radius: 12px;
      }

      .nav-seg svg {
        width: 20px;
        height: 20px;
        display: block;
        flex-shrink: 0;
      }

      .nav-seg .cal-icon {
        width: 16px;
        height: 16px;
        opacity: 0.86;
      }

      .date-label-wrap {
        display: inline-flex;
        overflow: hidden;
      }

      .date-label {
        display: inline-block;
        white-space: nowrap;
        text-transform: capitalize;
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

      /* Inline M3 Compact Month Calendar Picker */
      .cal-popover {
        padding: 12px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 252px;
        box-sizing: border-box;
      }

      .cal-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }

      .cal-month-label {
        font-size: 13px;
        font-weight: 600;
        text-transform: capitalize;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .cal-month-btn {
        appearance: none;
        border: 0;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
      }

      .cal-month-btn:disabled {
        opacity: 0.35;
        pointer-events: none;
      }

      .cal-month-btn svg {
        width: 18px;
        height: 18px;
      }

      .cal-weekdays {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        text-align: center;
        font-size: 11px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .cal-grid {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 2px;
      }

      .cal-day {
        appearance: none;
        border: 1.5px solid transparent;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        width: 32px;
        height: 32px;
        margin: 0 auto;
        border-radius: 50%;
        font: inherit;
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
      }

      .cal-day.is-outside {
        opacity: 0.42;
      }

      .cal-day.is-today:not(.is-selected) {
        border-color: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .cal-day.is-selected {
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font-weight: 700;
      }

      .cal-day:disabled {
        opacity: 0.28;
        cursor: default;
        pointer-events: none;
      }

      .cal-footer {
        display: flex;
        justify-content: flex-end;
        padding-top: 2px;
      }

      .cal-today-btn {
        appearance: none;
        border: 0;
        height: 30px;
        padding: 0 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }

      .cal-today-btn:disabled {
        opacity: 0.38;
        pointer-events: none;
      }

      @media (prefers-reduced-motion: reduce) {
        .date-label.slide-prev,
        .date-label.slide-next {
          animation: none;
        }
        .nav-seg {
          transition: none;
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
