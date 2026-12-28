import { LitElement, css, html, nothing, svg, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';

export type M3ELinearProgressVariant = 'flat' | 'wavy';

let linearClipCounter = 0;

@customElement('m3e-linear-progress')
export class M3ELinearProgress extends LitElement {
  @property({ type: Number }) public value = 0;
  @property({ type: Number }) public max = 100;
  @property({ type: Boolean, reflect: true }) public indeterminate = false;
  @property({ type: String, reflect: true }) public variant: M3ELinearProgressVariant = 'flat';
  @property({ type: Boolean }) public animated = true;
  @property({ type: Boolean }) public showStopIndicator = true;
  @property({ type: Boolean, reflect: true }) public interactive = false;
  @property({ type: Number }) public strokeWidth = 4;

  @state() private _width = 240;
  @state() private _phase = 0;
  @state() private _dragging = false;
  @state() private _dragValue: number | null = null;

  @query('.lin-root') private _rootEl?: HTMLElement;

  private readonly _clipId = `m3e-lin-clip-${++linearClipCounter}`;
  private _ro: ResizeObserver | null = null;
  private _rafId: number | null = null;
  private _lastFrameTs = 0;

  private get _reducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private _widthRaf: number | null = null;

  private _measureWidth(): void {
    const el = this._rootEl;
    if (!el) return;
    const w = el.clientWidth || el.getBoundingClientRect().width;
    if (w > 0 && Math.abs(w - this._width) > 0.5) {
      this._width = w;
    }
  }

  private _attachResizeObserver(): void {
    const el = this._rootEl;
    if (!el) return;
    if (!this._ro && typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width || el.clientWidth || el.getBoundingClientRect().width;
        if (w > 0 && Math.abs(w - this._width) > 0.5) {
          this._width = w;
        }
      });
      this._ro.observe(el);
    }
    this._measureWidth();
    if (this._widthRaf === null && typeof requestAnimationFrame !== 'undefined') {
      this._widthRaf = requestAnimationFrame(() => {
        this._widthRaf = null;
        this._measureWidth();
      });
    }
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (this._rootEl) {
      this._attachResizeObserver();
    }
    this._syncWaveLoop();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ro?.disconnect();
    this._ro = null;
    if (this._widthRaf !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._widthRaf);
      this._widthRaf = null;
    }
    this._stopWaveLoop();
  }

  protected override firstUpdated(): void {
    this._attachResizeObserver();
    this._syncWaveLoop();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this._ro && this._rootEl) {
      this._attachResizeObserver();
    }
    if (
      changed.has('variant') ||
      changed.has('animated') ||
      changed.has('indeterminate') ||
      changed.has('value') ||
      changed.has('_dragging')
    ) {
      this._syncWaveLoop();
    }
  }

  private _shouldAnimateWave(): boolean {
    const p = this._currentProgress();
    return (
      this.variant === 'wavy' &&
      this.animated &&
      !this.indeterminate &&
      !this._dragging &&
      !this._reducedMotion &&
      p > 0.005
    );
  }

  private _syncWaveLoop(): void {
    if (this._shouldAnimateWave()) {
      if (this._rafId === null && typeof requestAnimationFrame !== 'undefined') {
        this._lastFrameTs = performance.now();
        const tick = (now: number) => {
          const dt = Math.min(0.08, Math.max(0, (now - this._lastFrameTs) / 1000));
          this._lastFrameTs = now;
          this._phase = (this._phase + dt * 36) % 28;
          if (this._shouldAnimateWave()) {
            this._rafId = requestAnimationFrame(tick);
          } else {
            this._rafId = null;
          }
        };
        this._rafId = requestAnimationFrame(tick);
      }
    } else {
      this._stopWaveLoop();
    }
  }

  private _stopWaveLoop(): void {
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  private _currentProgress(): number {
    const maxVal = this.max > 0 ? this.max : 100;
    const raw = this._dragging && this._dragValue !== null ? this._dragValue : this.value;
    return Math.max(0, Math.min(1, (Number(raw) || 0) / maxVal));
  }

  private _valueFromClientX(clientX: number): number {
    const rect = this._rootEl?.getBoundingClientRect();
    const maxVal = this.max > 0 ? this.max : 100;
    if (!rect || rect.width <= 0) return this.value;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * maxVal;
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (!this.interactive || this.indeterminate) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture?.(e.pointerId);
    this._dragging = true;
    const nextVal = this._valueFromClientX(e.clientX);
    this._dragValue = nextVal;
    this.dispatchEvent(
      new CustomEvent('m3e-progress-input', {
        detail: { value: nextVal, ratio: nextVal / (this.max > 0 ? this.max : 100) },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (!this._dragging) return;
    e.stopPropagation();
    const nextVal = this._valueFromClientX(e.clientX);
    this._dragValue = nextVal;
    this.dispatchEvent(
      new CustomEvent('m3e-progress-input', {
        detail: { value: nextVal, ratio: nextVal / (this.max > 0 ? this.max : 100) },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (!this._dragging) return;
    e.stopPropagation();
    const finalVal = this._dragValue ?? this._valueFromClientX(e.clientX);
    this._dragging = false;
    this._dragValue = null;
    this.value = finalVal;
    this.dispatchEvent(
      new CustomEvent('m3e-progress-change', {
        detail: { value: finalVal, ratio: finalVal / (this.max > 0 ? this.max : 100) },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _onKeyDown = (e: KeyboardEvent): void => {
    if (!this.interactive || this.indeterminate) return;
    const maxVal = this.max > 0 ? this.max : 100;
    const step = maxVal * 0.05;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(maxVal, this.value + step);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(0, this.value - step);
    if (next === null) return;
    e.preventDefault();
    this.value = next;
    this.dispatchEvent(
      new CustomEvent('m3e-progress-change', {
        detail: { value: next, ratio: next / maxVal },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _buildWavePath(startX: number, endX: number, cy: number, amp: number, phase: number): string {
    const wavelength = 28;
    const step = 3.5;
    const fromX = startX - wavelength;
    const toX = endX + wavelength;
    const parts: string[] = [];
    for (let x = fromX; x <= toX; x += step) {
      const y = cy + Math.sin(((x + phase) / wavelength) * Math.PI * 2) * amp;
      parts.push(parts.length === 0 ? `M ${x.toFixed(1)} ${y.toFixed(2)}` : `L ${x.toFixed(1)} ${y.toFixed(2)}`);
    }
    return parts.join(' ');
  }

  protected override render() {
    const sw = Math.max(2, Number(this.strokeWidth) || 4);
    const W = Math.max(40, this._width);
    const H = Math.max(18, sw + 12);
    const cy = H / 2;
    const padX = sw / 2 + 1;
    const left = padX;
    const right = W - padX;
    const span = Math.max(1, right - left);
    const maxVal = this.max > 0 ? this.max : 100;
    const p = this._currentProgress();

    // Gap math: 4px visual gap + sw compensation for rounded caps
    const halfGap = (4 + sw) / 2;
    const splitX = left + p * span;
    const activeEnd = Math.min(right, splitX - (p < 0.995 ? halfGap : 0));
    const inactiveStart = p > 0.005 ? Math.max(left, splitX + halfGap) : left;

    const isWavyActive = this.variant === 'wavy' && !this.indeterminate && !this._dragging;
    const waveAmp = isWavyActive ? (this.animated ? 3.2 : 1.8) : 0;
    const showActive = !this.indeterminate && p > 0.005 && activeEnd > left;
    const showInactive = !this.indeterminate && p < 0.995 && right > inactiveStart + 1;
    const showStop =
      this.showStopIndicator && !this.interactive && !this.indeterminate && p < 0.98;
    const thumbX = Math.max(left, Math.min(right - 4, splitX - 2));

    return html`
      <div
        class="lin-root ${this.interactive ? 'is-interactive' : ''} ${this._dragging ? 'is-dragging' : ''}"
        role=${this.interactive ? 'slider' : 'progressbar'}
        tabindex=${this.interactive ? '0' : nothing}
        aria-valuemin="0"
        aria-valuemax=${String(maxVal)}
        aria-valuenow=${this.indeterminate ? nothing : String(Math.round(p * maxVal))}
        @pointerdown=${this._onPointerDown}
        @pointermove=${this._onPointerMove}
        @pointerup=${this._onPointerUp}
        @pointercancel=${this._onPointerUp}
        @keydown=${this._onKeyDown}
      >
        <svg
          class="lin-svg"
          viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}"
          width="100%"
          height="${H}"
          aria-hidden="true"
        >
          ${this.indeterminate
            ? svg`
                <line
                  class="lin-track"
                  x1=${left}
                  y1=${cy}
                  x2=${right}
                  y2=${cy}
                  stroke-width=${sw}
                ></line>
                <line
                  class="lin-active is-indeterminate"
                  x1=${left}
                  y1=${cy}
                  x2=${left + span * 0.35}
                  y2=${cy}
                  stroke-width=${sw}
                ></line>
              `
            : svg`
                ${showInactive
                  ? svg`<line
                      class="lin-track"
                      x1=${inactiveStart.toFixed(1)}
                      y1=${cy}
                      x2=${right.toFixed(1)}
                      y2=${cy}
                      stroke-width=${sw}
                    ></line>`
                  : nothing}
                ${showActive
                  ? isWavyActive
                    ? svg`
                        <defs>
                          <clipPath id=${this._clipId}>
                            <rect
                              x="0"
                              y="0"
                              width=${Math.max(0, activeEnd + sw / 2).toFixed(1)}
                              height=${H}
                            ></rect>
                          </clipPath>
                        </defs>
                        <path
                          class="lin-active is-wavy"
                          d=${this._buildWavePath(left, activeEnd, cy, waveAmp, this._phase)}
                          stroke-width=${sw}
                          clip-path="url(#${this._clipId})"
                        ></path>
                      `
                    : svg`<line
                        class="lin-active is-flat"
                        x1=${left.toFixed(1)}
                        y1=${cy}
                        x2=${activeEnd.toFixed(1)}
                        y2=${cy}
                        stroke-width=${sw}
                      ></line>`
                  : nothing}
                ${showStop
                  ? svg`<circle
                      class="lin-stop-dot"
                      cx=${right.toFixed(1)}
                      cy=${cy}
                      r=${Math.max(2, sw / 2)}
                    ></circle>`
                  : nothing}
                ${this.interactive
                  ? svg`<rect
                      class="lin-thumb ${this._dragging ? 'is-dragging' : ''}"
                      x=${thumbX.toFixed(1)}
                      y=${(cy - 8).toFixed(1)}
                      width="4"
                      height="16"
                      rx="2"
                    ></rect>`
                  : nothing}
              `}
        </svg>
      </div>
    `;
  }

  static override styles = css`
    :host {
      display: block;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }

    .lin-root {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
      min-height: 18px;
      user-select: none;
    }

    .lin-root.is-interactive {
      min-height: 36px;
      cursor: pointer;
      touch-action: none;
    }

    .lin-root:focus-visible {
      outline: 2px solid var(--md-sys-color-primary, #a8c7fa);
      outline-offset: 2px;
      border-radius: 9999px;
    }

    .lin-svg {
      display: block;
      width: 100%;
      overflow: visible;
    }

    .lin-track {
      fill: none;
      stroke: var(
        --m3e-linear-progress-track,
        var(--md-sys-color-secondary-container, var(--md-sys-color-surface-container-highest, #34343c))
      );
      stroke-linecap: round;
    }

    .lin-active {
      fill: none;
      stroke: var(--m3e-linear-progress-color, var(--md-sys-color-primary, #a8c7fa));
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    .lin-active.is-indeterminate {
      animation: m3e-lin-indet 1.5s cubic-bezier(0.4, 0, 0.2, 1) infinite;
    }

    .lin-stop-dot {
      fill: var(--m3e-linear-progress-color, var(--md-sys-color-primary, #a8c7fa));
    }

    .lin-thumb {
      fill: var(--m3e-linear-progress-color, var(--md-sys-color-primary, #a8c7fa));
      transition: transform 150ms cubic-bezier(0.2, 0, 0, 1);
      transform-box: fill-box;
      transform-origin: center;
    }

    .lin-thumb.is-dragging {
      transform: scaleY(1.2);
    }

    @keyframes m3e-lin-indet {
      0% {
        transform: translateX(-40%);
      }
      100% {
        transform: translateX(140%);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .lin-active.is-indeterminate {
        animation: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-linear-progress': M3ELinearProgress;
  }
}
