import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { triggerHaptic } from '../utils/haptics';

/**
 * Installs a one-shot capture-phase click suppressor on `window` so a long-press
 * that shifts layout under the cursor cannot trigger an unintended click on release.
 */
export function suppressNextWindowClick(timeoutMs = 400): () => void {
  if (typeof window === 'undefined') return () => {};

  let cleaned = false;
  let releaseTimer: number | null = null;
  let fallbackTimer: number | null = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (releaseTimer !== null) {
      window.clearTimeout(releaseTimer);
      releaseTimer = null;
    }
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('pointerup', onPointerEnd, true);
    window.removeEventListener('pointercancel', onPointerEnd, true);
    window.removeEventListener('pointerdown', onNextPointerDown, true);
  };

  const onClick = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    cleanup();
  };

  const onPointerEnd = () => {
    if (releaseTimer !== null) window.clearTimeout(releaseTimer);
    releaseTimer = window.setTimeout(cleanup, timeoutMs);
  };

  const onNextPointerDown = () => {
    cleanup();
  };

  window.addEventListener('click', onClick, true);
  window.addEventListener('pointerup', onPointerEnd, true);
  window.addEventListener('pointercancel', onPointerEnd, true);
  window.addEventListener('pointerdown', onNextPointerDown, true);
  fallbackTimer = window.setTimeout(cleanup, 4000);

  return cleanup;
}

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
  private _windowCleanups = new Set<() => void>();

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
    for (const fn of this._windowCleanups) fn();
    this._windowCleanups.clear();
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
            const cancelWin = suppressNextWindowClick();
            this._windowCleanups.add(cancelWin);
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
  let cancelWindowSuppress: (() => void) | null = null;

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
        cancelWindowSuppress?.();
        cancelWindowSuppress = suppressNextWindowClick();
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
    cancelWindowSuppress?.();
    cancelWindowSuppress = null;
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
