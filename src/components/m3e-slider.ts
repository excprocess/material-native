import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';

export type M3ESliderVariant = 'segmented' | 'pill';

@customElement('m3e-slider')
export class M3ESlider extends LitElement {
  @property({ type: Number }) public value = 0;
  @property({ type: Number }) public min = 0;
  @property({ type: Number }) public max = 100;
  @property({ type: Number }) public step = 1;
  @property({ type: Boolean }) public disabled = false;
  @property({ type: String }) public variant: M3ESliderVariant = 'segmented';
  @property({ type: String }) public icon?: string;
  @property({ type: String }) public label = '';
  @property({ type: String }) public valueLabel?: string;
  @property({ type: String }) public unit = '';
  @property({ type: Number }) public holdMs = 10000;
  @property({ type: Boolean }) public ticks = false;

  @state() private _dragging = false;
  @state() private _dragValue = 0;
  @state() private _holdValue: number | null = null;

  private _pointerId: number | null = null;
  private _holdBaseline: number | null = null;
  private _holdTimer: number | null = null;

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearHold();
  }

  protected updated(changedProps: PropertyValues): void {
    if (
      changedProps.has('value') &&
      this._holdValue !== null &&
      this._holdBaseline !== null &&
      this.value !== this._holdBaseline
    ) {
      this._clearHold();
    }
  }

  private _clearHold(): void {
    if (this._holdTimer !== null) {
      window.clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
    this._holdValue = null;
    this._holdBaseline = null;
  }

  private _startHold(committed: number): void {
    this._clearHold();
    if (this.holdMs <= 0) return;
    this._holdBaseline = this.value;
    this._holdValue = committed;
    this._holdTimer = window.setTimeout(() => {
      this._holdTimer = null;
      this._holdValue = null;
      this._holdBaseline = null;
    }, this.holdMs);
  }

  private get _effectiveValue(): number {
    if (this._dragging) return this._dragValue;
    if (this._holdValue !== null) return this._holdValue;
    return this._clamp(this.value);
  }

  private _clamp(raw: number): number {
    const safeMin = Number.isFinite(this.min) ? this.min : 0;
    const safeMax = Number.isFinite(this.max) && this.max > safeMin ? this.max : safeMin + 100;
    const safeStep = Number.isFinite(this.step) && this.step > 0 ? this.step : 1;
    const clamped = Math.max(safeMin, Math.min(safeMax, raw));
    const snapped = Math.round((clamped - safeMin) / safeStep) * safeStep + safeMin;
    const decimals = (safeStep.toString().split('.')[1] || '').length;
    return Number(Math.max(safeMin, Math.min(safeMax, snapped)).toFixed(decimals));
  }

  private _valueFromClientX(clientX: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return this._effectiveValue;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return this._clamp(this.min + ratio * (this.max - this.min));
  }

  private _emitInput(v: number): void {
    this.dispatchEvent(
      new CustomEvent<{ value: number }>('m3e-slider-input', {
        detail: { value: v },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _emitCommit(v: number): void {
    this._startHold(v);
    this.dispatchEvent(
      new CustomEvent<{ value: number }>('m3e-slider-commit', {
        detail: { value: v },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (this.disabled || e.button !== 0) return;
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    this._pointerId = e.pointerId;
    this._dragging = true;
    this._dragValue = this._valueFromClientX(e.clientX, el);
    this._emitInput(this._dragValue);
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    e.stopPropagation();
    const next = this._valueFromClientX(e.clientX, e.currentTarget as HTMLElement);
    if (next !== this._dragValue) {
      this._dragValue = next;
      this._emitInput(next);
    }
  };

  private _onPointerUp = (e: PointerEvent, commit: boolean): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    try {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const finalVal = this._dragValue;
    this._pointerId = null;
    this._dragging = false;
    if (commit) {
      this._emitCommit(finalVal);
    }
  };

  private _onKeyDown = (e: KeyboardEvent): void => {
    if (this.disabled) return;
    const step = e.shiftKey ? this.step * 5 : this.step;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = this._clamp(this._effectiveValue + step);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = this._clamp(this._effectiveValue - step);
    else if (e.key === 'Home') next = this.min;
    else if (e.key === 'End') next = this.max;
    if (next !== null) {
      e.preventDefault();
      this._emitInput(next);
      this._emitCommit(next);
    }
  };

  protected render() {
    const val = this._effectiveValue;
    const span = Math.max(0.0001, this.max - this.min);
    const pct = Math.max(0, Math.min(100, ((val - this.min) / span) * 100));
    const displayText =
      this.valueLabel !== undefined ? this.valueLabel : `${val}${this.unit ? ` ${this.unit}`.replace(' %', '%') : ''}`;

    if (this.variant === 'pill') {
      return html`
        <div
          class="slider-pill ${this._dragging ? 'is-dragging' : ''} ${this.disabled ? 'is-disabled' : ''}"
          role="slider"
          tabindex=${this.disabled ? '-1' : '0'}
          aria-label=${this.label}
          aria-valuemin=${this.min}
          aria-valuemax=${this.max}
          aria-valuenow=${val}
          aria-disabled=${String(this.disabled)}
          @pointerdown=${this._onPointerDown}
          @pointermove=${this._onPointerMove}
          @pointerup=${(e: PointerEvent) => this._onPointerUp(e, true)}
          @pointercancel=${(e: PointerEvent) => this._onPointerUp(e, false)}
          @keydown=${this._onKeyDown}
        >
          <div class="pill-fill" style="width: ${pct.toFixed(2)}%;"></div>
          <div class="pill-content">
            <div class="pill-leading">
              <slot name="leading">
                ${this.icon ? html`<ha-icon .icon=${this.icon}></ha-icon>` : nothing}
              </slot>
            </div>
            <span class="pill-readout">${displayText}</span>
          </div>
        </div>
      `;
    }

    const tickCount = this.ticks ? Math.min(12, Math.max(2, Math.round(span / Math.max(1, this.step)) + 1)) : 0;

    return html`
      <div
        class="slider-seg ${this._dragging ? 'is-dragging' : ''} ${this.disabled ? 'is-disabled' : ''}"
        role="slider"
        tabindex=${this.disabled ? '-1' : '0'}
        aria-label=${this.label}
        aria-valuemin=${this.min}
        aria-valuemax=${this.max}
        aria-valuenow=${val}
        aria-disabled=${String(this.disabled)}
        @pointerdown=${this._onPointerDown}
        @pointermove=${this._onPointerMove}
        @pointerup=${(e: PointerEvent) => this._onPointerUp(e, true)}
        @pointercancel=${(e: PointerEvent) => this._onPointerUp(e, false)}
        @keydown=${this._onKeyDown}
      >
        <div
          class="seg-active"
          style="width: clamp(0px, calc(${pct.toFixed(2)}% - 8px), calc(100% - 16px));"
        ></div>
        <div class="seg-handle" aria-hidden="true"></div>
        <div class="seg-inactive">
          ${tickCount > 0
            ? html`<div class="seg-ticks" aria-hidden="true">
                ${Array.from({ length: tickCount }).map(() => html`<span class="seg-tick"></span>`)}
              </div>`
            : html`<span class="seg-stop" aria-hidden="true"></span>`}
        </div>
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      /* Segmented M3 Expressive Slider */
      .slider-seg {
        position: relative;
        height: 48px;
        display: flex;
        align-items: center;
        gap: 6px;
        touch-action: pan-y;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        outline: none;
      }

      .slider-seg.is-disabled,
      .slider-pill.is-disabled {
        opacity: 0.42;
        cursor: default;
        pointer-events: none;
      }

      .seg-active {
        height: 16px;
        border-radius: 12px 2px 2px 12px;
        background: var(--m3e-slider-active-color, var(--md-sys-color-primary, #b5c4ff));
        flex-shrink: 0;
        transition: width 120ms cubic-bezier(0.2, 0, 0, 1);
      }

      .slider-seg.is-dragging .seg-active {
        transition: none;
      }

      .seg-handle {
        width: 4px;
        height: 44px;
        border-radius: 9999px;
        background: var(--m3e-slider-active-color, var(--md-sys-color-primary, #b5c4ff));
        flex-shrink: 0;
        transition: width 140ms cubic-bezier(0.2, 0, 0, 1);
      }

      .slider-seg.is-dragging .seg-handle {
        width: 3px;
      }

      .seg-inactive {
        position: relative;
        flex: 1 1 0;
        min-width: 0;
        height: 16px;
        border-radius: 2px 12px 12px 2px;
        background: var(--m3e-slider-track-color, var(--md-sys-color-surface-container-highest, #323236));
        display: flex;
        align-items: center;
        justify-content: flex-end;
        padding-inline-end: 6px;
        box-sizing: border-box;
      }

      .seg-stop {
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--m3e-slider-active-color, var(--md-sys-color-primary, #b5c4ff));
      }

      .seg-ticks {
        position: absolute;
        inset: 0 6px;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .seg-tick {
        width: 3px;
        height: 3px;
        border-radius: 50%;
        background: var(--m3e-slider-active-color, var(--md-sys-color-primary, #b5c4ff));
        opacity: 0.65;
      }

      /* Google Home Full-Pill Slider (Volume / Levels) */
      .slider-pill {
        position: relative;
        height: var(--m3e-slider-height, 56px);
        width: 100%;
        border-radius: 9999px;
        background: var(--m3e-slider-track-color, var(--md-sys-color-surface-container-highest, #323236));
        overflow: hidden;
        touch-action: pan-y;
        cursor: ew-resize;
        user-select: none;
        -webkit-user-select: none;
        outline: none;
      }

      .pill-fill {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        background: var(--m3e-slider-active-color, var(--md-sys-color-secondary-container, #3f4f85));
        border-radius: 0;
        transition: width 120ms cubic-bezier(0.2, 0, 0, 1);
      }

      .slider-pill.is-dragging .pill-fill {
        transition: none;
      }

      .pill-content {
        position: relative;
        z-index: 1;
        height: 100%;
        padding: 0 18px 0 8px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        pointer-events: none;
      }

      .pill-leading {
        display: inline-flex;
        align-items: center;
        pointer-events: auto;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .pill-leading ha-icon {
        --mdc-icon-size: 20px;
        margin-inline-start: 10px;
      }

      .pill-readout {
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
      }

      .slider-seg:focus-visible,
      .slider-pill:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 2px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-slider': M3ESlider;
  }
}
