import type { ReactiveController, ReactiveControllerHost } from 'lit';

const FADE_RAMP_PX = 28;
const FADE_ALPHA_EPS = 0.01;

/**
 * Updates continuous `--_m3e-fade-l` / `--_m3e-fade-r` CSS variables (0..1 eased)
 * and `data-fade-left` / `data-fade-right` attributes on a horizontal scroller so
 * CSS `mask-image` fades smoothly 1:1 with scrolling without binary snap.
 */
export function updateScrollFade(el: HTMLElement | null | undefined): void {
  if (!el) return;
  const maxScroll = el.scrollWidth - el.clientWidth;
  if (maxScroll <= 1) {
    el.style.setProperty('--_m3e-fade-l', '0');
    el.style.setProperty('--_m3e-fade-r', '0');
    el.removeAttribute('data-fade-left');
    el.removeAttribute('data-fade-right');
    return;
  }
  const pL = el.scrollLeft <= 1 ? 0 : Math.max(0, Math.min(1, el.scrollLeft / FADE_RAMP_PX));
  const pR =
    maxScroll - el.scrollLeft <= 1
      ? 0
      : Math.max(0, Math.min(1, (maxScroll - el.scrollLeft) / FADE_RAMP_PX));
  const eL = 1 - (1 - pL) * (1 - pL);
  const eR = 1 - (1 - pR) * (1 - pR);
  el.style.setProperty('--_m3e-fade-l', eL.toFixed(3));
  el.style.setProperty('--_m3e-fade-r', eR.toFixed(3));
  el.toggleAttribute('data-fade-left', eL > FADE_ALPHA_EPS);
  el.toggleAttribute('data-fade-right', eR > FADE_ALPHA_EPS);
}

/**
 * ReactiveController that keeps continuous fade variables and `data-fade-*` synced
 * with passive `scroll` events (throttled via rAF), `ResizeObserver`, and Lit updates.
 */
export class ScrollFadeController implements ReactiveController {
  private _el: HTMLElement | null = null;
  private _ro: ResizeObserver | null = null;
  private _rafId: number | null = null;

  private readonly _onScroll = (): void => {
    if (typeof requestAnimationFrame === 'undefined') {
      updateScrollFade(this._el);
      return;
    }
    if (this._rafId !== null) return;
    this._rafId = requestAnimationFrame(() => {
      this._rafId = null;
      updateScrollFade(this._el);
    });
  };

  constructor(host: ReactiveControllerHost) {
    host.addController(this);
  }

  public attach(el: HTMLElement | null | undefined): void {
    const next = el ?? null;
    if (this._el === next) {
      updateScrollFade(this._el);
      return;
    }
    this._detach();
    this._el = next;
    if (!this._el) return;

    this._el.addEventListener('scroll', this._onScroll, { passive: true });
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => {
        updateScrollFade(this._el);
      });
      this._ro.observe(this._el);
    }
    updateScrollFade(this._el);
  }

  public refresh(): void {
    updateScrollFade(this._el);
  }

  public hostUpdated(): void {
    if (!this._el) return;
    updateScrollFade(this._el);
    if (typeof requestAnimationFrame !== 'undefined') {
      if (this._rafId !== null) cancelAnimationFrame(this._rafId);
      this._rafId = requestAnimationFrame(() => {
        this._rafId = null;
        updateScrollFade(this._el);
      });
    }
  }

  public hostDisconnected(): void {
    this._detach();
  }

  private _detach(): void {
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._el) {
      this._el.removeEventListener('scroll', this._onScroll);
      this._el = null;
    }
    if (this._ro) {
      this._ro.disconnect();
      this._ro = null;
    }
  }
}
