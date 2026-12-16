import type { ReactiveController, ReactiveControllerHost } from 'lit';

/**
 * Property key passed to `host.requestUpdate()` so components with custom
 * `shouldUpdate()` can check `changedProps.has(OPTIMISTIC_PROP)`.
 */
export const OPTIMISTIC_PROP = '__m3eOptimistic';

/**
 * Parametric Lit ReactiveController implementing the M3E
 * Commit-on-Release + 10s Optimistic Hold pattern.
 */
export class OptimisticStateController<T> implements ReactiveController {
  private readonly _host: ReactiveControllerHost & {
    requestUpdate: (name?: PropertyKey, oldValue?: unknown) => void;
  };
  private _dragging = false;
  private _dragValue: T | undefined;
  private _holding = false;
  private _holdValue: T | undefined;
  private _holdBaseline: T | undefined;
  private _lastHassValue: T | undefined;
  private _holdTimer: number | null = null;
  private _notifySeq = 0;

  constructor(host: ReactiveControllerHost) {
    this._host = host as ReactiveControllerHost & {
      requestUpdate: (name?: PropertyKey, oldValue?: unknown) => void;
    };
    host.addController(this);
  }

  public hostDisconnected(): void {
    this._clearTimer();
  }

  public get isDragging(): boolean {
    return this._dragging;
  }

  public get isHolding(): boolean {
    return this._holding;
  }

  public get value(): T | undefined {
    if (this._dragging) return this._dragValue;
    if (this._holding) return this._holdValue;
    return this._lastHassValue;
  }

  public resolve(hassValue: T): T {
    if (this._dragging && this._dragValue !== undefined) return this._dragValue;
    if (this._holding && this._holdValue !== undefined) return this._holdValue;
    return hassValue;
  }

  private _notify(): void {
    const prev = this._notifySeq++;
    (this._host as unknown as Record<PropertyKey, unknown>)[OPTIMISTIC_PROP] = this._notifySeq;
    this._host.requestUpdate(OPTIMISTIC_PROP, prev);
  }

  public startDrag(initial: T): void {
    this._dragging = true;
    this._dragValue = initial;
    this._notify();
  }

  public updateDrag(next: T): void {
    if (!this._dragging) return;
    if (Object.is(this._dragValue, next)) return;
    this._dragValue = next;
    this._notify();
  }

  public cancelDrag(): void {
    if (!this._dragging) return;
    this._dragging = false;
    this._dragValue = undefined;
    this._notify();
  }

  public commit(finalValue: T, holdMs = 10000, baseline?: T): void {
    this._dragging = false;
    this._dragValue = undefined;
    this._clearTimer();

    if (holdMs > 0) {
      this._holding = true;
      this._holdValue = finalValue;
      this._holdBaseline = baseline !== undefined ? baseline : this._lastHassValue;
      this._holdTimer = window.setTimeout(() => {
        this._holdTimer = null;
        this._holding = false;
        this._holdValue = undefined;
        this._holdBaseline = undefined;
        this._notify();
      }, holdMs);
    } else {
      this._holding = false;
      this._holdValue = undefined;
      this._holdBaseline = undefined;
    }

    this._notify();
  }

  public syncFromHass(
    hassValue: T,
    isEqual: (a: T, b: T) => boolean = Object.is,
  ): void {
    this._lastHassValue = hassValue;
    if (this._dragging || !this._holding) return;

    const matchedCommitted =
      this._holdValue !== undefined && isEqual(hassValue, this._holdValue);
    const changedFromBaseline =
      this._holdBaseline !== undefined && !isEqual(hassValue, this._holdBaseline);

    if (matchedCommitted || changedFromBaseline) {
      this.clearHold();
    }
  }

  public clearHold(): void {
    const hadHold = this._holding || this._holdTimer !== null;
    this._clearTimer();
    this._holding = false;
    this._holdValue = undefined;
    this._holdBaseline = undefined;
    if (hadHold) {
      this._notify();
    }
  }

  public clear(): void {
    const hadState = this._dragging || this._holding || this._holdTimer !== null;
    this._clearTimer();
    this._dragging = false;
    this._dragValue = undefined;
    this._holding = false;
    this._holdValue = undefined;
    this._holdBaseline = undefined;
    if (hadState) {
      this._notify();
    }
  }

  private _clearTimer(): void {
    if (this._holdTimer !== null) {
      window.clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }
}
