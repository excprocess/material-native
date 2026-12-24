export interface IndicatorOptions {
  count: number;
  initialIndex?: number;
  dotRadius?: number;        // Raggio pallini inattivi (px)
  activeRadius?: number;     // Raggio bolla / semi-altezza worm (px)
  gap?: number;              // Spazio tra i centri dei pallini (px)
  inactiveColor?: string;    // Hex (#RRGGBB) o rgb(...)
  activeColor?: string;      // Hex (#RRGGBB) o rgb(...)
  onSelect?: (index: number) => void;
}

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) {
    return { r: 0.4, g: 0.31, b: 0.64 };
  }
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

/**
 * Parses hex (#RGB, #RRGGBB), rgb(...), or rgba(...) CSS color strings into
 * normalized 0..1 RGB components, falling back safely to `fallbackHex`.
 */
export function parseCssColorToRgb(color: string | undefined | null, fallbackHex: string): RGB {
  const raw = String(color ?? '').trim();
  if (!raw) return hexToRgb(fallbackHex);
  if (raw.startsWith('#')) {
    return hexToRgb(raw);
  }
  const rgbMatch = raw.match(
    /^rgba?\(\s*([\d.]+)(%?)\s*[,\s]\s*([\d.]+)(%?)\s*[,\s]\s*([\d.]+)(%?)/i,
  );
  if (rgbMatch) {
    const parseChannel = (val: string, pct: string) => {
      const n = parseFloat(val);
      if (!Number.isFinite(n)) return 0;
      return clamp(pct === '%' ? n / 100 : n / 255, 0, 1);
    };
    return {
      r: parseChannel(rgbMatch[1], rgbMatch[2]),
      g: parseChannel(rgbMatch[3], rgbMatch[4]),
      b: parseChannel(rgbMatch[5], rgbMatch[6]),
    };
  }
  return hexToRgb(fallbackHex);
}

/**
 * Resolves Material 3 Expressive indicator colors from the host element's
 * computed CSS custom properties (respecting Light/Dark HA themes).
 */
export function resolveIndicatorColors(hostEl: Element | null | undefined): {
  activeColor: string;
  inactiveColor: string;
} {
  const fallbackActive = '#6750A4';
  const fallbackInactive = '#CAC4D0';
  if (!hostEl || typeof window === 'undefined') {
    return { activeColor: fallbackActive, inactiveColor: fallbackInactive };
  }
  const cs = window.getComputedStyle(hostEl);
  const activeColor =
    cs.getPropertyValue('--md-sys-color-primary').trim() ||
    cs.getPropertyValue('--primary-color').trim() ||
    fallbackActive;
  const inactiveColor =
    cs.getPropertyValue('--md-sys-color-outline-variant').trim() ||
    cs.getPropertyValue('--divider-color').trim() ||
    fallbackInactive;
  return { activeColor, inactiveColor };
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Interpolazione colore in spazio lineare (gamma 2.2) per una transitività
 * cromatica più brillante e naturale rispetto al lerp RGB standard.
 */
export function lerpColorLinear(a: RGB, b: RGB, t: number): string {
  const k = clamp(t, 0, 1);
  const lin = (c: number) => Math.pow(c, 2.2);
  const srgb = (c: number) => Math.round(Math.pow(clamp(c, 0, 1), 1 / 2.2) * 255);

  const r = srgb(lin(a.r) + (lin(b.r) - lin(a.r)) * k);
  const g = srgb(lin(a.g) + (lin(b.g) - lin(a.g)) * k);
  const bl = srgb(lin(a.b) + (lin(b.b) - lin(a.b)) * k);

  return `rgb(${r}, ${g}, ${bl})`;
}

/**
 * Molla smorzata 1D (legge di Hooke) con sub-stepping per stabilità
 * anche in caso di cali di framerate o parametri Material 3 Expressive rapidi.
 */
export class Spring1D {
  public value: number;
  public target: number;
  public velocity = 0;

  constructor(
    initialValue: number,
    public stiffness = 260,
    public damping = 24,
    public mass = 1,
  ) {
    this.value = initialValue;
    this.target = initialValue;
  }

  public step(dt: number, stiffness = this.stiffness, damping = this.damping): void {
    const subSteps = 2;
    const h = Math.min(dt, 0.032) / subSteps;

    for (let i = 0; i < subSteps; i++) {
      const displacement = this.value - this.target;
      const force = -stiffness * displacement - damping * this.velocity;
      const acceleration = force / this.mass;
      this.velocity += acceleration * h;
      this.value += this.velocity * h;
    }
  }

  public snap(value: number): void {
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  public isSettled(epsilon = 0.0005): boolean {
    return (
      Math.abs(this.velocity) < epsilon &&
      Math.abs(this.target - this.value) < epsilon
    );
  }
}

export interface M3EPageIndicator {
  readonly svg: SVGSVGElement;
  setProgress(progress: number, immediate?: boolean): void;
  goTo(index: number): void;
  updateColors(activeColor: string, inactiveColor: string): void;
  isRunning(): boolean;
  destroy(): void;
}
