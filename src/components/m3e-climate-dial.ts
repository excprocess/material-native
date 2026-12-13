import { LitElement, css, html, nothing, PropertyValues, svg } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';

const DIAL_START_DEG = 135;
const DIAL_SWEEP_DEG = 270;

function polarToCartesian(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

@customElement('m3e-climate-dial')
export class M3EClimateDial extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ type: Number }) public minTemp?: number;
  @property({ type: Number }) public maxTemp?: number;
  @property({ type: Number }) public step?: number;
  @property({ type: String }) public hvacMode?: string;
  @property({ type: String }) public hvacAction?: string;
  @property({ type: Number }) public currentTemp?: number | null;
  @property({ type: Number }) public targetTemp?: number | null;
  @property({ type: Boolean }) public compact = false;

  @state() private _dragging = false;
  @state() private _dragTemp: number | null = null;
  @state() private _holdTemp: number | null = null;

  private _pointerId: number | null = null;
  private _holdTimer: number | null = null;
  private _holdBaseline: number | undefined;

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearHold();
  }

  private get _entity(): HassEntity | undefined {
    return this.hass && this.entityId ? this.hass.states[this.entityId] : undefined;
  }

  private get _min(): number {
    if (typeof this.minTemp === 'number') return this.minTemp;
    const attr = this._entity?.attributes.min_temp;
    return typeof attr === 'number' ? attr : 7;
  }

  private get _max(): number {
    if (typeof this.maxTemp === 'number') return this.maxTemp;
    const attr = this._entity?.attributes.max_temp;
    return typeof attr === 'number' ? attr : 32;
  }

  private get _step(): number {
    if (typeof this.step === 'number' && this.step > 0) return this.step;
    const attr = this._entity?.attributes.target_temp_step;
    return typeof attr === 'number' && attr > 0 ? attr : 0.5;
  }

  private get _mode(): string {
    return String(this.hvacMode ?? this._entity?.state ?? 'off').toLowerCase();
  }

  private get _current(): number | null {
    if (typeof this.currentTemp === 'number') return this.currentTemp;
    const attr = this._entity?.attributes.current_temperature;
    return typeof attr === 'number' ? attr : null;
  }

  private get _target(): number {
    if (this._dragging && this._dragTemp !== null) return this._dragTemp;
    if (this._holdTemp !== null) return this._holdTemp;
    if (typeof this.targetTemp === 'number') return this.targetTemp;
    const attr = this._entity?.attributes.temperature;
    return typeof attr === 'number' ? attr : 20;
  }

  private _clearHold(): void {
    if (this._holdTimer !== null) {
      window.clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
    this._holdTemp = null;
    this._holdBaseline = undefined;
  }

  private _startHold(temp: number): void {
    this._clearHold();
    this._holdBaseline =
      typeof this._entity?.attributes.temperature === 'number'
        ? this._entity.attributes.temperature
        : undefined;
    this._holdTemp = temp;
    this._holdTimer = window.setTimeout(() => {
      this._holdTimer = null;
      this._holdTemp = null;
      this._holdBaseline = undefined;
    }, 10000);
  }

  protected updated(changedProps: PropertyValues): void {
    if (changedProps.has('hass') && this._holdTemp !== null) {
      const next = this._entity?.attributes.temperature;
      if (typeof next === 'number' && next !== this._holdBaseline) {
        this._clearHold();
      }
    }
  }

  private _tempToDeg(temp: number): number {
    const ratio = Math.max(0, Math.min(1, (temp - this._min) / Math.max(0.5, this._max - this._min)));
    return DIAL_START_DEG + ratio * DIAL_SWEEP_DEG;
  }

  private _tempFromPointer(e: PointerEvent, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let angle = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
    if (angle < 0) angle += 360;
    let rel = (angle - DIAL_START_DEG + 360) % 360;
    if (rel > DIAL_SWEEP_DEG) {
      rel = rel > DIAL_SWEEP_DEG + (360 - DIAL_SWEEP_DEG) / 2 ? 0 : DIAL_SWEEP_DEG;
    }
    const ratio = rel / DIAL_SWEEP_DEG;
    const raw = this._min + ratio * (this._max - this._min);
    const snapped = Math.round(raw / this._step) * this._step;
    return Math.max(this._min, Math.min(this._max, Number(snapped.toFixed(1))));
  }

  private _commitTemp(temp: number): void {
    const clamped = Math.max(this._min, Math.min(this._max, Number(temp.toFixed(1))));
    this._startHold(clamped);
    const ev = new CustomEvent<{ temperature: number }>('m3e-temp-commit', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { temperature: clamped },
    });
    if (!this.dispatchEvent(ev)) return;
    if (!this.hass || !this.entityId) return;
    this.hass.callService('climate', 'set_temperature', {
      entity_id: this.entityId,
      temperature: clamped,
    });
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this._pointerId = e.pointerId;
    this._dragging = true;
    this._dragTemp = this._tempFromPointer(e, el);
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    this._dragTemp = this._tempFromPointer(e, e.currentTarget as HTMLElement);
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const finalTemp = this._dragTemp;
    this._pointerId = null;
    this._dragging = false;
    this._dragTemp = null;
    if (finalTemp !== null) this._commitTemp(finalTemp);
  };

  protected render() {
    const mode = this._mode;
    const isOff = mode === 'off';
    const target = this._target;
    const current = this._current;
    const whole = Math.floor(target);
    const hasHalf = Math.abs(target - whole - 0.5) < 0.05;

    const targetDeg = this._tempToDeg(target);
    const currentDeg = current !== null ? this._tempToDeg(current) : null;
    const cx = 140;
    const cy = 140;
    const r = 114;

    const trackPath = describeArc(cx, cy, r, DIAL_START_DEG, DIAL_START_DEG + DIAL_SWEEP_DEG);
    const thumbPt = polarToCartesian(cx, cy, r, targetDeg);
    const currentPt = currentDeg !== null ? polarToCartesian(cx, cy, r, currentDeg) : null;
    const currentLabelPt = currentDeg !== null ? polarToCartesian(cx, cy, r - 22, currentDeg) : null;

    const modeTone =
      mode === 'heat' || mode === 'heating' || this.hvacAction === 'heating'
        ? 'mode-heat'
        : mode === 'cool' || mode === 'cooling' || this.hvacAction === 'cooling'
          ? 'mode-cool'
          : 'mode-off';

    return html`
      <div class="climate-hero ${modeTone} ${this._dragging ? 'is-dragging' : ''} ${this.compact ? 'is-compact' : ''}">
        <div
          class="dial-container"
          @pointerdown=${this._onPointerDown}
          @pointermove=${this._onPointerMove}
          @pointerup=${this._onPointerUp}
          @pointercancel=${this._onPointerUp}
        >
          <svg class="dial-svg" viewBox="0 0 280 280" aria-hidden="true">
            <circle cx=${cx} cy=${cy} r="132" class="dial-bg-circle" />
            <path d=${trackPath} class="dial-arc-track" />

            ${currentPt && currentLabelPt
              ? svg`
                  <circle cx=${currentPt.x} cy=${currentPt.y} r="3.5" class="dial-ambient-dot" />
                  <text
                    x=${currentLabelPt.x}
                    y=${currentLabelPt.y + 4}
                    text-anchor="middle"
                    class="dial-ambient-label"
                  >
                    ${Math.round(current!)}
                  </text>
                `
              : nothing}

            <g transform="translate(${thumbPt.x.toFixed(2)}, ${thumbPt.y.toFixed(2)}) rotate(${targetDeg.toFixed(1)})">
              <rect
                class="dial-thumb-pill"
                x=${this._dragging ? -14 : -5}
                y=${this._dragging ? -3.5 : -5}
                width=${this._dragging ? 28 : 10}
                height=${this._dragging ? 7 : 10}
                rx="5"
              />
            </g>
          </svg>

          <div class="dial-center">
            ${isOff && !this._dragging
              ? html`<span class="dial-readout-off">Off</span>`
              : html`
                  <span class="dial-readout-num">
                    ${whole}${hasHalf ? html`<sup>5</sup>` : nothing}
                  </span>
                `}

            <div class="dial-steppers" @pointerdown=${(e: Event) => e.stopPropagation()}>
              <button
                type="button"
                class="dial-step-btn m3e-icon-btn"
                aria-label="Decrease temperature"
                @pointerdown=${m3ePress}
                @click=${() => this._commitTemp(target - this._step)}
              >
                −
              </button>
              <button
                type="button"
                class="dial-step-btn m3e-icon-btn"
                aria-label="Increase temperature"
                @pointerdown=${m3ePress}
                @click=${() => this._commitTemp(target + this._step)}
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
      }

      .climate-hero {
        display: flex;
        justify-content: center;
        padding: 4px 0 6px;
        --climate-accent: var(--md-sys-color-primary, #9ecaff);
      }

      .climate-hero.mode-heat {
        --climate-accent: var(--state-climate-heat-color, #f3b59b);
      }

      .climate-hero.mode-cool {
        --climate-accent: var(--state-climate-cool-color, #9ecaff);
      }

      .dial-container {
        position: relative;
        width: clamp(216px, 60vw, 264px);
        height: clamp(216px, 60vw, 264px);
        touch-action: none;
        user-select: none;
        cursor: grab;
      }

      .climate-hero.is-compact .dial-container {
        width: 210px;
        height: 210px;
      }

      .dial-container:active {
        cursor: grabbing;
      }

      .dial-svg {
        width: 100%;
        height: 100%;
      }

      .dial-bg-circle {
        fill: var(--md-sys-color-surface-container-high, #2b2b30);
      }

      .dial-arc-track {
        fill: none;
        stroke: var(--md-sys-color-outline-variant, #4a4a52);
        stroke-width: 8;
        stroke-linecap: round;
        transition: stroke-width var(--m3e-spring-spatial-fast);
      }

      .climate-hero.is-dragging .dial-arc-track {
        stroke-width: 18;
      }

      .dial-ambient-dot {
        fill: var(--md-sys-color-on-surface, #e3e2e6);
        opacity: 0.75;
      }

      .dial-ambient-label {
        fill: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 13px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }

      .dial-thumb-pill {
        fill: var(--climate-accent);
        transition:
          x var(--m3e-spring-spatial-fast),
          y var(--m3e-spring-spatial-fast),
          width var(--m3e-spring-spatial-fast),
          height var(--m3e-spring-spatial-fast);
      }

      .dial-center {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        pointer-events: none;
      }

      .dial-readout-off {
        font-size: 46px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .dial-readout-num {
        font-size: 58px;
        font-weight: 500;
        line-height: 1;
        font-variant-numeric: tabular-nums;
      }

      .dial-readout-num sup {
        font-size: 28px;
        vertical-align: super;
        margin-left: 2px;
      }

      .dial-steppers {
        position: absolute;
        bottom: 24px;
        display: flex;
        gap: 36px;
        pointer-events: auto;
      }

      .dial-step-btn {
        width: 36px;
        height: 36px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 24px;
        line-height: 1;
        cursor: pointer;
        display: grid;
        place-items: center;
      }

      .dial-step-btn:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-climate-dial': M3EClimateDial;
  }
}
