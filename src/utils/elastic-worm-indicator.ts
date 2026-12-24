import {
  clamp,
  createSvgEl,
  easeInOutCubic,
  lerpColorLinear,
  parseCssColorToRgb,
  prefersReducedMotion,
  smoothstep,
  Spring1D,
  type IndicatorOptions,
  type M3EPageIndicator,
  type RGB,
} from './indicator-core';

const LEAD_STIFFNESS = 380;
const LEAD_DAMPING = 28;
const TRAIL_STIFFNESS = 210;
const TRAIL_DAMPING = 22;

/**
 * Material 3 Expressive Elastic Worm Page Indicator.
 *
 * Driven by two independent asymmetric springs (`leftSpring` & `rightSpring`)
 * with directional lead (380/28) and trail (210/22) physics, squash & stretch
 * thickness conservation, and linear-gamma dot color transitivity.
 */
export class ElasticWormIndicator implements M3EPageIndicator {
  public readonly svg: SVGSVGElement;

  private readonly _count: number;
  private readonly _dotRadius: number;
  private readonly _activeRadius: number;
  private readonly _gap: number;
  private readonly _padX: number;
  private readonly _centerY: number;
  private readonly _onSelect?: (index: number) => void;

  private _inactiveRgb: RGB;
  private _activeRgb: RGB;
  private _activeCss: string;

  private readonly _leftSpring: Spring1D;
  private readonly _rightSpring: Spring1D;
  private _direction = 1; // +1 moving right, -1 moving left
  private _lastProgress: number;

  private readonly _dots: SVGCircleElement[] = [];
  private readonly _worm: SVGRectElement;
  private readonly _hitTargets: SVGCircleElement[] = [];

  private _rafId: number | null = null;
  private _lastTime = 0;
  private _destroyed = false;

  constructor(container: HTMLElement, options: IndicatorOptions) {
    this._count = Math.max(1, Math.floor(options.count));
    this._dotRadius = options.dotRadius ?? 4;
    this._activeRadius = options.activeRadius ?? 6;
    this._gap = options.gap ?? 18;
    this._onSelect = options.onSelect;

    this._inactiveRgb = parseCssColorToRgb(options.inactiveColor, '#CAC4D0');
    this._activeRgb = parseCssColorToRgb(options.activeColor, '#6750A4');
    this._activeCss = lerpColorLinear(this._activeRgb, this._activeRgb, 1);

    const initial = clamp(options.initialIndex ?? 0, 0, Math.max(0, this._count - 1));
    this._lastProgress = initial;
    this._leftSpring = new Spring1D(initial, TRAIL_STIFFNESS, TRAIL_DAMPING);
    this._rightSpring = new Spring1D(initial, LEAD_STIFFNESS, LEAD_DAMPING);

    this._padX = Math.ceil(this._activeRadius * 2.2);
    const height = Math.ceil(this._activeRadius * 4);
    const width = this._padX * 2 + Math.max(0, this._count - 1) * this._gap;
    this._centerY = height / 2;

    this.svg = createSvgEl('svg', {
      class: 'm3e-indicator-svg m3e-worm-svg',
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      role: 'tablist',
      'aria-label': 'Page indicator',
    });

    const dotsLayer = createSvgEl('g', { class: 'm3e-worm-dots-layer' });
    const wormLayer = createSvgEl('g', { class: 'm3e-worm-bar-layer' });
    const hitLayer = createSvgEl('g', { class: 'm3e-ind-hit-layer' });

    for (let i = 0; i < this._count; i++) {
      const cx = this._dotX(i);

      const dot = createSvgEl('circle', {
        class: 'm3e-worm-dot',
        cx,
        cy: this._centerY,
        r: this._dotRadius,
      });
      dotsLayer.appendChild(dot);
      this._dots.push(dot);

      const hit = createSvgEl('circle', {
        class: 'm3e-ind-hit',
        cx,
        cy: this._centerY,
        r: Math.max(10, this._gap * 0.48),
        fill: 'transparent',
        role: 'tab',
        tabindex: i === Math.round(initial) ? '0' : '-1',
        'aria-selected': i === Math.round(initial) ? 'true' : 'false',
        'aria-label': `Slide ${i + 1} of ${this._count}`,
        style: 'cursor: pointer; outline: none;',
      });
      hit.addEventListener('click', () => {
        this._onSelect?.(i);
      });
      hit.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this._onSelect?.(i);
        }
      });
      hitLayer.appendChild(hit);
      this._hitTargets.push(hit);
    }

    const d = this._activeRadius * 2;
    this._worm = createSvgEl('rect', {
      class: 'm3e-worm-bar',
      x: this._dotX(initial) - this._activeRadius,
      y: this._centerY - this._activeRadius,
      width: d,
      height: d,
      rx: this._activeRadius,
      ry: this._activeRadius,
      fill: this._activeCss,
    });
    wormLayer.appendChild(this._worm);

    this.svg.appendChild(dotsLayer);
    this.svg.appendChild(wormLayer);
    this.svg.appendChild(hitLayer);

    container.replaceChildren(this.svg);
    this._renderFrame();
  }

  private _dotX(index: number): number {
    return this._padX + index * this._gap;
  }

  public setProgress(progress: number, immediate = false): void {
    if (this._destroyed) return;
    const clamped = clamp(progress, 0, Math.max(0, this._count - 1));

    if (immediate || prefersReducedMotion()) {
      this._lastProgress = clamped;
      this._leftSpring.snap(clamped);
      this._rightSpring.snap(clamped);
      this._stopLoop();
      this._renderFrame();
      return;
    }

    const delta = clamped - this._lastProgress;
    if (Math.abs(delta) > 0.0005) {
      this._direction = delta > 0 ? 1 : -1;
    }
    this._lastProgress = clamped;

    const base = Math.floor(clamped);
    const frac = clamped - base;

    if (frac > 0.0001 && frac < 0.9999) {
      // Continuous scrub between pages: lead head stretches first, tail follows
      const targetRight = base + easeInOutCubic(clamp(frac / 0.65, 0, 1));
      const targetLeft = base + easeInOutCubic(clamp((frac - 0.35) / 0.65, 0, 1));
      this._rightSpring.target = targetRight;
      this._leftSpring.target = targetLeft;
    } else {
      const snapped = Math.round(clamped);
      this._rightSpring.target = snapped;
      this._leftSpring.target = snapped;
    }

    this._startLoop();
  }

  public goTo(index: number): void {
    this.setProgress(Math.round(index), false);
  }

  public updateColors(activeColor: string, inactiveColor: string): void {
    if (this._destroyed) return;
    this._activeRgb = parseCssColorToRgb(activeColor, '#6750A4');
    this._inactiveRgb = parseCssColorToRgb(inactiveColor, '#CAC4D0');
    this._activeCss = lerpColorLinear(this._activeRgb, this._activeRgb, 1);
    this._worm.setAttribute('fill', this._activeCss);
    this._renderFrame();
  }

  public isRunning(): boolean {
    return this._rafId !== null;
  }

  public destroy(): void {
    this._destroyed = true;
    this._stopLoop();
    this.svg.remove();
  }

  private _startLoop(): void {
    if (this._rafId !== null || this._destroyed) return;
    this._lastTime = performance.now();
    this._rafId = window.requestAnimationFrame(this._tick);
  }

  private _stopLoop(): void {
    if (this._rafId !== null) {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  private _tick = (now: number): void => {
    if (this._destroyed) {
      this._rafId = null;
      return;
    }
    const dt = Math.max(0.001, (now - this._lastTime) / 1000);
    this._lastTime = now;

    // Asymmetric directional lead/trail springs
    const rightStiff = this._direction >= 0 ? LEAD_STIFFNESS : TRAIL_STIFFNESS;
    const rightDamp = this._direction >= 0 ? LEAD_DAMPING : TRAIL_DAMPING;
    const leftStiff = this._direction >= 0 ? TRAIL_STIFFNESS : LEAD_STIFFNESS;
    const leftDamp = this._direction >= 0 ? TRAIL_DAMPING : LEAD_DAMPING;

    this._rightSpring.step(dt, rightStiff, rightDamp);
    this._leftSpring.step(dt, leftStiff, leftDamp);

    this._renderFrame();

    if (this._leftSpring.isSettled() && this._rightSpring.isSettled()) {
      this._leftSpring.snap(this._leftSpring.target);
      this._rightSpring.snap(this._rightSpring.target);
      this._renderFrame();
      this._rafId = null;
      return;
    }
    this._rafId = window.requestAnimationFrame(this._tick);
  };

  private _renderFrame(): void {
    const minPos = clamp(
      Math.min(this._leftSpring.value, this._rightSpring.value),
      0,
      Math.max(0, this._count - 1),
    );
    const maxPos = clamp(
      Math.max(this._leftSpring.value, this._rightSpring.value),
      0,
      Math.max(0, this._count - 1),
    );
    const span = Math.max(0, maxPos - minPos);
    const thicknessFactor = prefersReducedMotion() ? 1 : 1 - Math.min(0.24, span * 0.13);
    const ry = this._activeRadius * thicknessFactor;
    const leftX = this._dotX(minPos) - ry;
    const rightX = this._dotX(maxPos) + ry;
    const width = Math.max(ry * 2, rightX - leftX);
    const height = ry * 2;

    this._worm.setAttribute('x', leftX.toFixed(2));
    this._worm.setAttribute('y', (this._centerY - ry).toFixed(2));
    this._worm.setAttribute('width', width.toFixed(2));
    this._worm.setAttribute('height', height.toFixed(2));
    this._worm.setAttribute('rx', ry.toFixed(2));
    this._worm.setAttribute('ry', ry.toFixed(2));

    const activeIdx = Math.round((minPos + maxPos) / 2);

    for (let i = 0; i < this._count; i++) {
      let distToWorm = 0;
      if (i < minPos) distToWorm = minPos - i;
      else if (i > maxPos) distToWorm = i - maxPos;

      const influence = 1 - smoothstep(0.0, 0.9, distToWorm);
      const r = this._dotRadius * (1 + 0.16 * influence);
      const color = lerpColorLinear(this._inactiveRgb, this._activeRgb, influence);

      const dot = this._dots[i];
      dot.setAttribute('r', r.toFixed(2));
      dot.setAttribute('fill', color);

      const isSel = i === activeIdx;
      const hit = this._hitTargets[i];
      hit.setAttribute('aria-selected', isSel ? 'true' : 'false');
      hit.setAttribute('tabindex', isSel ? '0' : '-1');
    }
  }
}
