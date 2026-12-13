import type { ReactiveController, ReactiveControllerHost } from 'lit';

interface SwipeDragState {
  key: string;
  openX: number;
  startX: number;
  baseX: number;
  currentX: number;
  moved: boolean;
  lastX: number;
  lastTime: number;
  velocityX: number;
  rowEl: HTMLElement;
  liEl: HTMLElement;
}

/**
 * Shared 60fps horizontal swipe-to-reveal controller for M3E list rows
 * (used by Calendar and To-Do cards). Mutates direct `translate3d` and
 * `--swipe-progress` during drag with zero Lit re-renders, then snaps on release.
 */
export class SwipeRowController implements ReactiveController {
  public openKey: string | null = null;
  private _drag: SwipeDragState | null = null;
  private _suppressNextClick = false;

  constructor(private readonly _host: ReactiveControllerHost) {
    this._host.addController(this);
  }

  public hostDisconnected(): void {
    this._drag = null;
  }

  public close(): void {
    if (this.openKey !== null) {
      this.openKey = null;
      this._host.requestUpdate();
    }
  }

  public consumeSuppressedClick(): boolean {
    if (!this._suppressNextClick) return false;
    this._suppressNextClick = false;
    return true;
  }

  public onPointerDown(e: PointerEvent, rowKey: string, openX: number): void {
    if (e.button !== 0) return;
    const rowEl = e.currentTarget as HTMLElement;
    const liEl = rowEl.parentElement as HTMLElement | null;
    if (!liEl) return;

    const isOpen = this.openKey === rowKey;
    const baseX = isOpen ? openX : 0;
    rowEl.style.transition = 'none';
    rowEl.setPointerCapture(e.pointerId);

    this._drag = {
      key: rowKey,
      openX,
      startX: e.clientX,
      baseX,
      currentX: baseX,
      moved: false,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      rowEl,
      liEl,
    };
  }

  public onPointerMove(e: PointerEvent): void {
    const drag = this._drag;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 6) drag.moved = true;

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    let nextX = drag.baseX + dx;
    if (nextX > 0) {
      nextX = nextX * 0.15;
    } else if (nextX < drag.openX) {
      const overshot = nextX - drag.openX;
      nextX = drag.openX + overshot * 0.25;
    }

    drag.currentX = nextX;
    drag.rowEl.style.transform = `translate3d(${nextX.toFixed(1)}px, 0, 0)`;
    const progress = Math.max(0, Math.min(1, -nextX / Math.abs(drag.openX)));
    drag.liEl.style.setProperty('--swipe-progress', progress.toFixed(3));
  }

  public onPointerUp(): void {
    const drag = this._drag;
    if (!drag) return;
    this._drag = null;
    drag.rowEl.style.transition = '';

    const wasOpen = this.openKey === drag.key;
    if (!drag.moved) {
      if (wasOpen) {
        this.openKey = null;
        this._suppressNextClick = true;
        this._host.requestUpdate();
      }
      return;
    }

    this._suppressNextClick = true;
    const shouldOpen = drag.currentX < drag.openX * 0.45 || drag.velocityX < -0.35;
    const nextOpenKey = shouldOpen ? drag.key : null;
    const changed = nextOpenKey !== this.openKey;
    this.openKey = nextOpenKey;
    const targetX = shouldOpen ? drag.openX : 0;
    drag.rowEl.style.transform = `translate3d(${targetX}px, 0, 0)`;
    drag.liEl.style.setProperty('--swipe-progress', shouldOpen ? '1' : '0');
    if (changed) {
      this._host.requestUpdate();
    }
  }

  public onPointerCancel(): void {
    const drag = this._drag;
    if (!drag) return;
    this._drag = null;
    drag.rowEl.style.transition = '';
    const isOpen = this.openKey === drag.key;
    drag.rowEl.style.transform = `translate3d(${isOpen ? drag.openX : 0}px, 0, 0)`;
    drag.liEl.style.setProperty('--swipe-progress', isOpen ? '1' : '0');
  }
}
