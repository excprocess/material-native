import { LitElement, css, html, nothing, PropertyValues, svg } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';
import { OptimisticStateController } from '../controllers/optimistic-state-controller';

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

  @query('.dial-readout-num') private _readoutEl?: HTMLElement;

  private _pointerId: number | null = null;
  private _lastEdgeHit: 'min' | 'max' | null = null;
  private _prevRenderedTarget: number | null = null;
  private _readoutAnim: Animation | null = null;
  private readonly _optimistic = new OptimisticStateController<number>(this);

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
    if (typeof this.targetTemp === 'number') return this._optimistic.resolve(this.targetTemp);
    const attr = this._entity?.attributes.temperature;
    const base = typeof attr === 'number' ? attr : 20;
    return this._optimistic.resolve(base);
  }

  protected updated(changedProps: PropertyValues): void {
    if (changedProps.has('hass')) {
      const next = this._entity?.attributes.temperature;
      if (typeof next === 'number') {
        this._optimistic.syncFromHass(next);
      }
    }
    const curTarget = this._target;
    if (
      this._prevRenderedTarget !== null &&
      curTarget !== this._prevRenderedTarget &&
      this._readoutEl &&
      typeof this._readoutEl.animate === 'function'
    ) {
      const dir = curTarget > this._prevRenderedTarget ? -1 : 1;
      this._readoutAnim?.cancel();
      this._readoutAnim = this._readoutEl.animate(
        [
          { transform: `translateY(${dir * 6}px) scale(1.04)`, opacity: 0.65 },
          { transform: 'translateY(0) scale(1)', opacity: 1 },
        ],
        { duration: 140, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    }
    this._prevRenderedTarget = curTarget;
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
    const raw = Number(temp.toFixed(1));
    const clamped = Math.max(this._min, Math.min(this._max, raw));
    if (raw < this._min || raw > this._max) {
      triggerHaptic('warning');
    } else {
      triggerHaptic('selection', { throttleMs: 35 });
    }
    const baseAttr = this._entity?.attributes.temperature;
    this._optimistic.commit(
      clamped,
      10000,
      typeof baseAttr === 'number' ? baseAttr : undefined,
    );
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
    const initial = this._tempFromPointer(e, el);
    this._lastEdgeHit = initial <= this._min ? 'min' : initial >= this._max ? 'max' : null;
    this._optimistic.startDrag(initial);
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    const prev = this._optimistic.value;
    const next = this._tempFromPointer(e, e.currentTarget as HTMLElement);
    if (next !== prev) {
      this._optimistic.updateDrag(next);
      const edge: 'min' | 'max' | null =
        next <= this._min ? 'min' : next >= this._max ? 'max' : null;
      if (edge && edge !== this._lastEdgeHit) {
        this._lastEdgeHit = edge;
        triggerHaptic('warning');
      } else if (!edge) {
        this._lastEdgeHit = null;
        triggerHaptic('selection', { throttleMs: 35 });
      }
    }
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const finalTemp = this._optimistic.value;
    this._pointerId = null;
    this._dragging = false;
    this._lastEdgeHit = null;
    if (typeof finalTemp === 'number') this._commitTemp(finalTemp);
    else this._optimistic.cancelDrag();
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
    const activeArcPath =
      !isOff && targetDeg > DIAL_START_DEG + 0.5
        ? describeArc(cx, cy, r, DIAL_START_DEG, targetDeg)
        : '';
    const thumbPt = polarToCartesian(cx, cy, r, targetDeg);
    const modeIconPt = polarToCartesian(cx, cy, r - 22, targetDeg);
    const currentPt = currentDeg !== null ? polarToCartesian(cx, cy, r, currentDeg) : null;
    const currentLabelPt = currentDeg !== null ? polarToCartesian(cx, cy, r - 22, currentDeg) : null;

    const effMode =
      this.hvacAction === 'heating'
        ? 'heat'
        : this.hvacAction === 'cooling'
          ? 'cool'
          : mode;
    const modeTone =
      effMode === 'heat' || effMode === 'heating'
        ? 'mode-heat'
        : effMode === 'cool' || effMode === 'cooling'
          ? 'mode-cool'
          : effMode === 'auto' || effMode === 'heat_cool'
            ? 'mode-auto'
            : effMode === 'dry'
              ? 'mode-dry'
              : effMode === 'fan_only' || effMode === 'fan'
                ? 'mode-fan'
                : 'mode-off';

    const modeIconGlyph =
      modeTone === 'mode-heat'
        ? svg`<path d="M-4 4.5c1.1-1.6 1.1-3.2 0-4.8s-1.1-3.2 0-4.8M0 4.5c1.1-1.6 1.1-3.2 0-4.8s-1.1-3.2 0-4.8M4 4.5c1.1-1.6 1.1-3.2 0-4.8s-1.1-3.2 0-4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none" />`
        : modeTone === 'mode-cool'
          ? svg`<path d="M0-5.5v11M-5.5 0h11M-3.8-3.8l7.6 7.6M3.8-3.8l-7.6 7.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none" />`
          : modeTone === 'mode-dry'
            ? svg`<path d="M0-5.5c2.2 2.8 4 5 4 7.2a4 4 0 1 1-8 0c0-2.2 1.8-4.4 4-7.2Z" stroke="currentColor" stroke-width="1.5" fill="none" />`
            : modeTone === 'mode-fan'
              ? svg`<circle cx="0" cy="0" r="1.4" fill="currentColor" /><path d="M0-5.2c1.8 0 2.5 1.8 1.2 3.2M5.2 0c0 1.8-1.8 2.5-3.2 1.2M0 5.2c-1.8 0-2.5-1.8-1.2-3.2M-5.2 0c0-1.8 1.8-2.5 3.2-1.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none" />`
              : svg`<circle cx="0" cy="0" r="5" stroke="currentColor" stroke-width="1.3" fill="none" /><text x="0" y="2.8" text-anchor="middle" font-size="7" font-weight="700" fill="currentColor">A</text>`;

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
            ${activeArcPath
              ? svg`<path d=${activeArcPath} class="dial-arc-active" />`
              : nothing}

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

            ${!isOff
              ? svg`
                  <g
                    class="dial-mode-icon"
                    transform="translate(${modeIconPt.x.toFixed(2)}, ${modeIconPt.y.toFixed(2)})"
                  >
                    ${modeIconGlyph}
                  </g>
                `
              : nothing}

            <g transform="translate(${thumbPt.x.toFixed(2)}, ${thumbPt.y.toFixed(2)}) rotate(${targetDeg.toFixed(1)})">
              <rect
                class="dial-thumb-pill"
                x=${this._dragging ? -14 : -6}
                y=${this._dragging ? -3.5 : -6}
                width=${this._dragging ? 28 : 12}
                height=${this._dragging ? 7 : 12}
                rx="6"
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
        --dial-bg: var(--md-sys-color-surface-container-high, #2b2b30);
        --dial-fg: var(--md-sys-color-on-surface, #e3e2e6);
        --dial-track: var(--md-sys-color-outline-variant, #4a4a52);
        --climate-accent: var(--md-sys-color-outline, #8e9099);
        --dial-thumb: var(--md-sys-color-outline, #8e9099);
      }

      .climate-hero.mode-heat {
        --dial-bg: #5b3e31;
        --dial-fg: #ffdbcd;
        --dial-track: rgba(255, 219, 205, 0.28);
        --climate-accent: #ffdbcd;
        --dial-thumb: #ffffff;
      }

      .climate-hero.mode-cool {
        --dial-bg: #29475e;
        --dial-fg: #cde5ff;
        --dial-track: rgba(205, 229, 255, 0.28);
        --climate-accent: #cde5ff;
        --dial-thumb: #ffffff;
      }

      .climate-hero.mode-auto,
      .climate-hero.mode-fan {
        --dial-bg: var(--md-sys-color-secondary-container, #384359);
        --dial-fg: var(--md-sys-color-on-secondary-container, #dce2f9);
        --dial-track: color-mix(in srgb, var(--dial-fg) 26%, transparent);
        --climate-accent: var(--dial-fg);
        --dial-thumb: #ffffff;
      }

      .climate-hero.mode-dry {
        --dial-bg: var(--md-sys-color-tertiary-container, #573e5c);
        --dial-fg: var(--md-sys-color-on-tertiary-container, #fbd7fc);
        --dial-track: color-mix(in srgb, var(--dial-fg) 26%, transparent);
        --climate-accent: var(--dial-fg);
        --dial-thumb: #ffffff;
      }

      .dial-container {
        position: relative;
        width: min(336px, calc(100vw - 44px), 100%);
        max-width: 336px;
        aspect-ratio: 1;
        height: auto;
        touch-action: none;
        user-select: none;
        cursor: grab;
      }

      .climate-hero.is-compact .dial-container {
        width: 240px;
        height: 240px;
      }

      .dial-container:active {
        cursor: grabbing;
      }

      .dial-svg {
        width: 100%;
        height: 100%;
      }

      .dial-bg-circle {
        fill: var(--dial-bg);
        transition: fill 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .dial-arc-track {
        fill: none;
        stroke: var(--dial-track);
        stroke-width: 8;
        stroke-linecap: round;
        transition: stroke-width var(--m3e-spring-spatial-fast);
      }

      .dial-arc-active {
        fill: none;
        stroke: var(--climate-accent);
        stroke-width: 8;
        stroke-linecap: round;
        opacity: 0.92;
        transition:
          stroke-width var(--m3e-spring-spatial-fast),
          stroke 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .climate-hero.is-dragging .dial-arc-track,
      .climate-hero.is-dragging .dial-arc-active {
        stroke-width: 16;
      }

      .dial-ambient-dot {
        fill: var(--dial-fg);
        opacity: 0.8;
      }

      .dial-ambient-label {
        fill: var(--dial-fg);
        font-size: 14.5px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }

      .dial-mode-icon {
        color: var(--dial-fg);
        pointer-events: none;
      }

      .dial-thumb-pill {
        fill: var(--dial-thumb);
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
        font-size: 56px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .dial-readout-num {
        font-size: 72px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        display: inline-flex;
        align-items: baseline;
        will-change: transform, opacity;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        color: var(--dial-fg);
      }

      .dial-readout-num sup {
        font-size: 32px;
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
        color: var(--dial-fg);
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
