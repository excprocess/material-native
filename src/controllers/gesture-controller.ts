import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { triggerHaptic } from '../utils/haptics';

export interface TileGestureOptions {
  onTap?: (e: PointerEvent) => void;
  onHold?: () => void;
  disabled?: boolean;
  holdDelayMs?: number;
  moveThresholdPx?: number;
}

export interface TileGestureHandlers {
  onPointerDown: (e: PointerEvent) => void;
  onPointerMove: (e: PointerEvent) => void;
  onPointerUp: (e: PointerEvent) => void;
  onPointerCancel: (e: PointerEvent) => void;
  onContextMenu: (e: Event) => void;
  onClick: (e: Event) => void;
}

/**
 * Unified Lit ReactiveController for tile tap, long-press, scroll cancellation,
 * text-selection suppression, and haptic feedback.
 */
export class GestureController implements ReactiveController {
  private _timers = new Set<number>();
  private _suppressTimers = new Set<number>();

  constructor(host: ReactiveControllerHost) {
    host.addController(this);
  }

  public hostDisconnected(): void {
    this.clearAll();
  }

  public clearAll(): void {
    for (const id of this._timers) window.clearTimeout(id);
    this._timers.clear();
    for (const id of this._suppressTimers) window.clearTimeout(id);
    this._suppressTimers.clear();
  }

  public createHandlers(opts: TileGestureOptions): TileGestureHandlers {
    const holdDelayMs = opts.holdDelayMs ?? 450;
    const moveThresholdPx = opts.moveThresholdPx ?? 8;

    let pointerId: number | null = null;
    let startX = 0;
    let startY = 0;
    let moved = false;
    let firedHold = false;
    let suppressNextClick = false;
    let timerId: number | null = null;
    let suppressTimerId: number | null = null;

    const clearTimer = () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
        this._timers.delete(timerId);
        timerId = null;
      }
    };

    const scheduleSuppressReset = () => {
      if (suppressTimerId !== null) {
        window.clearTimeout(suppressTimerId);
        this._suppressTimers.delete(suppressTimerId);
      }
      suppressTimerId = window.setTimeout(() => {
        if (suppressTimerId !== null) this._suppressTimers.delete(suppressTimerId);
        suppressTimerId = null;
        suppressNextClick = false;
      }, 400);
      this._suppressTimers.add(suppressTimerId);
    };

    return {
      onPointerDown: (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        moved = false;
        firedHold = false;
        clearTimer();

        if (opts.onHold) {
          timerId = window.setTimeout(() => {
            if (timerId !== null) this._timers.delete(timerId);
            timerId = null;
            firedHold = true;
            suppressNextClick = true;
            scheduleSuppressReset();
            triggerHaptic('medium');
            try {
              window.getSelection?.()?.removeAllRanges();
            } catch {
              // ignore selection errors
            }
            opts.onHold?.();
          }, holdDelayMs);
          this._timers.add(timerId);
        }
      },
      onPointerMove: (e: PointerEvent) => {
        if (pointerId !== e.pointerId || moved) return;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > moveThresholdPx) {
          moved = true;
          clearTimer();
        }
      },
      onPointerUp: (e: PointerEvent) => {
        if (pointerId !== e.pointerId) return;
        clearTimer();
        pointerId = null;
        if (!moved && !firedHold) {
          triggerHaptic(opts.disabled ? 'warning' : 'light');
          opts.onTap?.(e);
        }
      },
      onPointerCancel: () => {
        clearTimer();
        pointerId = null;
      },
      onContextMenu: (e: Event) => {
        if (opts.onHold) e.preventDefault();
      },
      onClick: (e: Event) => {
        if (suppressNextClick) {
          e.preventDefault();
          e.stopPropagation();
          suppressNextClick = false;
          if (suppressTimerId !== null) {
            window.clearTimeout(suppressTimerId);
            this._suppressTimers.delete(suppressTimerId);
            suppressTimerId = null;
          }
        }
      },
    };
  }
}

/**
 * Attaches unified tap/hold gesture handlers to any HTMLElement and returns a cleanup function.
 */
export function bindTileGesture(el: HTMLElement, opts: TileGestureOptions): () => void {
  const holdDelayMs = opts.holdDelayMs ?? 450;
  const moveThresholdPx = opts.moveThresholdPx ?? 8;
  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let firedHold = false;
  let suppressNextClick = false;
  let timerId: number | null = null;
  let suppressTimerId: number | null = null;

  const clearTimer = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    moved = false;
    firedHold = false;
    clearTimer();
    if (opts.onHold) {
      timerId = window.setTimeout(() => {
        timerId = null;
        firedHold = true;
        suppressNextClick = true;
        if (suppressTimerId !== null) window.clearTimeout(suppressTimerId);
        suppressTimerId = window.setTimeout(() => {
          suppressTimerId = null;
          suppressNextClick = false;
        }, 400);
        triggerHaptic('medium');
        try {
          window.getSelection?.()?.removeAllRanges();
        } catch {
          // ignore
        }
        opts.onHold?.();
      }, holdDelayMs);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (pointerId !== e.pointerId || moved) return;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > moveThresholdPx) {
      moved = true;
      clearTimer();
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (pointerId !== e.pointerId) return;
    clearTimer();
    pointerId = null;
    if (!moved && !firedHold) {
      triggerHaptic(opts.disabled ? 'warning' : 'light');
      opts.onTap?.(e);
    }
  };

  const onPointerCancel = () => {
    clearTimer();
    pointerId = null;
  };

  const onContextMenu = (e: Event) => {
    if (opts.onHold) e.preventDefault();
  };

  const onClick = (e: Event) => {
    if (suppressNextClick) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClick = false;
      if (suppressTimerId !== null) {
        window.clearTimeout(suppressTimerId);
        suppressTimerId = null;
      }
    }
  };

  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointercancel', onPointerCancel);
  el.addEventListener('contextmenu', onContextMenu);
  el.addEventListener('click', onClick, true);

  return () => {
    clearTimer();
    if (suppressTimerId !== null) {
      window.clearTimeout(suppressTimerId);
      suppressTimerId = null;
    }
    el.removeEventListener('pointerdown', onPointerDown);
    el.removeEventListener('pointermove', onPointerMove);
    el.removeEventListener('pointerup', onPointerUp);
    el.removeEventListener('pointercancel', onPointerCancel);
    el.removeEventListener('contextmenu', onContextMenu);
    el.removeEventListener('click', onClick, true);
  };
}
