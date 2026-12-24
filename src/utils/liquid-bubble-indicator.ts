import {
  clamp,
  createSvgEl,
  lerpColorLinear,
  parseCssColorToRgb,
  prefersReducedMotion,
  smoothstep,
  Spring1D,
  type IndicatorOptions,
  type M3EPageIndicator,
  type RGB,
} from './indicator-core';

let liquidFilterUid = 0;

/**
 * Material 3 Expressive Liquid Bubble Page Indicator.
 *
 * Dual-layer SVG architecture:
 * - Layer 1 (crisp base dots): linear-gamma color transitivity + subtle radial grow.
 * - Layer 2 (gooey filtered layer): liquid wells + volume-conserving elliptical drop
 *   driven by a sub-stepped 1D Hooke spring (stiffness 230, damping 21).
 */
export class LiquidBubbleIndicator implements M3EPageIndicator {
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

  private readonly _spring: Spring1D;
  private readonly _baseDots: SVGCircleElement[] = [];
  private readonly _wellDots: SVGCircleElement[] = [];
  private readonly _bubble: SVGEllipseElement;
  private readonly _hitTargets: SVGCircleElement[] = [];

  private _rafId: number | null = null;
  private _lastTime = 0;
  private _destroyed = false;

  constructor(container: HTMLElement, options: IndicatorOptions) {
    this._count = Math.max(1, Math.floor(options.count));
    this._dotRadius = options.dotRadius ?? 4;
    this._activeRadius = options.activeRadius ?? 6.5;
    this._gap = options.gap ?? 18;
    this._onSelect = options.onSelect;

    this._inactiveRgb = parseCssColorToRgb(options.inactiveColor, '#CAC4D0');
    this._activeRgb = parseCssColorToRgb(options.activeColor, '#6750A4');
    this._activeCss = lerpColorLinear(this._activeRgb, this._activeRgb, 1);

    const initial = clamp(options.initialIndex ?? 0, 0, Math.max(0, this._count - 1));
    this._spring = new Spring1D(initial, 230, 21);

    this._padX = Math.ceil(this._activeRadius * 2.4);
    const height = Math.ceil(this._activeRadius * 4.4);
    const width = this._padX * 2 + Math.max(0, this._count - 1) * this._gap;
    this._centerY = height / 2;

    const filterId = `m3e-liquid-goo-${++liquidFilterUid}`;

    this.svg = createSvgEl('svg', {
      class: 'm3e-indicator-svg m3e-liquid-svg',
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      role: 'tablist',
      'aria-label': 'Page indicator',
    });

    // Gooey filter definition
    const defs = createSvgEl('defs');
    const filter = createSvgEl('filter', {
      id: filterId,
      x: '-40%',
      y: '-60%',
      width: '180%',
      height: '220%',
      'color-interpolation-filters': 'sRGB',
    });
    filter.appendChild(
      createSvgEl('feGaussianBlur', {
        in: 'SourceGraphic',
        stdDeviation: (this._activeRadius * 0.62).toFixed(2),
        result: 'blur',
      }),
    );
    filter.appendChild(
      createSvgEl('feColorMatrix', {
        in: 'blur',
        mode: 'matrix',
        values: '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9',
        result: 'goo',
      }),
    );
    defs.appendChild(filter);
    this.svg.appendChild(defs);

    // Layer 1: Crisp base dots
    const baseLayer = createSvgEl('g', { class: 'm3e-ind-base-layer' });
    // Layer 2: Gooey liquid wells + active elliptical bubble
    const gooLayer = createSvgEl('g', {
      class: 'm3e-ind-goo-layer',
      filter: `url(#${filterId})`,
    });
    // Layer 3: Accessible clickable hit targets
    const hitLayer = createSvgEl('g', { class: 'm3e-ind-hit-layer' });

    for (let i = 0; i < this._count; i++) {
      const cx = this._dotX(i);

      const baseDot = createSvgEl('circle', {
        class: 'm3e-ind-base-dot',
        cx,
        cy: this._centerY,
        r: this._dotRadius,
      });
      baseLayer.appendChild(baseDot);
      this._baseDots.push(baseDot);

      const wellDot = createSvgEl('circle', {
        class: 'm3e-ind-well-dot',
        cx,
        cy: this._centerY,
        r: 0,
        fill: this._activeCss,
      });
      gooLayer.appendChild(wellDot);
      this._wellDots.push(wellDot);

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

    this._bubble = createSvgEl('ellipse', {
      class: 'm3e-ind-bubble',
      cx: this._dotX(initial),
      cy: this._centerY,
      rx: this._activeRadius,
      ry: this._activeRadius,
      fill: this._activeCss,
    });
    gooLayer.appendChild(this._bubble);

    this.svg.appendChild(baseLayer);
    this.svg.appendChild(gooLayer);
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
      this._spring.snap(clamped);
      this._stopLoop();
      this._renderFrame();
      return;
    }
    this._spring.target = clamped;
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
    this._bubble.setAttribute('fill', this._activeCss);
    for (const well of this._wellDots) {
      well.setAttribute('fill', this._activeCss);
    }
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

    this._spring.step(dt);
    this._renderFrame();

    if (this._spring.isSettled()) {
      this._spring.snap(this._spring.target);
      this._renderFrame();
      this._rafId = null;
      return;
    }
    this._rafId = window.requestAnimationFrame(this._tick);
  };

  private _renderFrame(): void {
    const pos = clamp(this._spring.value, 0, Math.max(0, this._count - 1));
    const vel = Math.abs(this._spring.velocity);
    const activeIdx = Math.round(pos);

    // Layer 1: Crisp base dots + Layer 2: Liquid wells
    for (let i = 0; i < this._count; i++) {
      const dist = Math.abs(pos - i);
      const colorInfluence = 1 - smoothstep(0.0, 1.15, dist);
      const baseR = this._dotRadius * (1 + 0.14 * colorInfluence);
      const color = lerpColorLinear(this._inactiveRgb, this._activeRgb, colorInfluence);

      const baseDot = this._baseDots[i];
      baseDot.setAttribute('r', baseR.toFixed(2));
      baseDot.setAttribute('fill', color);

      const wellProximity = 1 - smoothstep(0.0, 0.92, dist);
      const wellR = this._activeRadius * 0.78 * wellProximity;
      this._wellDots[i].setAttribute('r', wellR.toFixed(2));

      const isSel = i === activeIdx;
      const hit = this._hitTargets[i];
      hit.setAttribute('aria-selected', isSel ? 'true' : 'false');
      hit.setAttribute('tabindex', isSel ? '0' : '-1');
    }

    // Elliptical bubble with area/volume conservation during transit
    const frac = pos - Math.floor(pos);
    const bridgeFactor = Math.sin(frac * Math.PI); // peaks at 0.5 between dots
    const bridgeStretch = bridgeFactor * 0.34;
    const velocityStretch = Math.min(0.45, vel * 0.045);
    const totalStretch = prefersReducedMotion() ? 0 : bridgeStretch + velocityStretch;

    const rx = this._activeRadius * (1 + totalStretch);
    const ry = clamp(
      (this._activeRadius * this._activeRadius) / Math.max(0.1, rx),
      this._activeRadius * 0.62,
      this._activeRadius,
    );

    this._bubble.setAttribute('cx', this._dotX(pos).toFixed(2));
    this._bubble.setAttribute('rx', rx.toFixed(2));
    this._bubble.setAttribute('ry', ry.toFixed(2));
  }
}
