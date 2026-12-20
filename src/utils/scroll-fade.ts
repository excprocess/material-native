import type { ReactiveController, ReactiveControllerHost } from 'lit';

const FADE_EPSILON_PX = 2;

/**
 * Updates `data-fade-left` / `data-fade-right` attributes on a horizontal scroller
 * so CSS `mask-image` fades only edges with offscreen scrollable content.
 */
export function updateScrollFade(el: HTMLElement | null | undefined): void {
  if (!el) return;
  const maxScroll = el.scrollWidth - el.clientWidth;
  if (maxScroll <= FADE_EPSILON_PX) {
    el.removeAttribute('data-fade-left');
    el.removeAttribute('data-fade-right');
    return;
  }
  el.toggleAttribute('data-fade-left', el.scrollLeft > FADE_EPSILON_PX);
  el.toggleAttribute('data-fade-right', el.scrollLeft < maxScroll - FADE_EPSILON_PX);
}

/**
 * ReactiveController that keeps `data-fade-left` / `data-fade-right` synced with
 * passive `scroll` events, `ResizeObserver`, and Lit render updates.
 */
export class ScrollFadeController implements ReactiveController {
  private _el: HTMLElement | null = null;
  private _ro: ResizeObserver | null = null;
  private _rafId: number | null = null;

  private readonly _onScroll = (): void => {
    updateScrollFade(this._el);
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
