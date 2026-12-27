import { triggerHaptic } from './haptics';
import { releaseM3EPress } from './m3e-press';

export type SheetDetentState = 'resting' | 'expanded';

export interface SheetDetentOptions {
  /** Surface element whose height/corners/transform are animated. */
  getSurface: () => HTMLElement | null;
  /** Optional sibling scrim/backdrop element (never an ancestor of surface). */
  getBackdrop?: () => HTMLElement | null;
  /** Optional scrollable body element for scroll-to-drag handoff. */
  getScroller?: () => HTMLElement | null;
  /** Whether resting <-> expanded transitions are allowed (default true). */
  isExpandable?: () => boolean;
  /** Whether sheet started in fullscreen-only mode (collapse disabled, rounds corners on dismiss drag). */
  isLockedFullscreen?: () => boolean;
  /** Callback invoked when gesture commits to dismiss. */
  onDismiss: (fromY: number) => void;
  /** Optional callback whenever settled detent changes. */
  onDetentChange?: (detent: SheetDetentState) => void;
}

const MOBILE_QUERY = '(max-width: 600px)';
// Critically damped spring (zeta ≈ 0.99): crisp ~240ms settle, zero overshoot, zero invisible tail
const SPRING_STIFFNESS = 560;
const SPRING_DAMPING = 47;
const DEAD_ZONE_PX = 6;
const BODY_HANDOFF_PX = 6;

function getFallbackViewportHeight(): number {
  if (typeof window === 'undefined') return 844;
  return Math.round(window.innerHeight || window.visualViewport?.height || 844);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstepCorner(p: number): number {
  const t = clamp((p - 0.78) / 0.22, 0, 1);
  return t * t * (3 - 2 * t);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isMobileViewport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(MOBILE_QUERY).matches
  );
}

function isFormFieldFocused(): boolean {
  if (typeof document === 'undefined') return false;
  let active: Element | null = document.activeElement;
  while (active && active.shadowRoot && active.shadowRoot.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  if (!active) return false;
  const tag = active.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function isInteractiveHeaderTarget(e: Event): boolean {
  const stopEl = e.currentTarget;
  for (const node of e.composedPath()) {
    if (node === stopEl) break;
    if (
      node instanceof HTMLElement &&
      node.matches('button, a, input, select, textarea, ha-icon-button, [role="button"], [role="switch"]')
    ) {
      return true;
    }
  }
  return false;
}

function isInteractiveBodyTarget(e: Event): boolean {
  for (const node of e.composedPath()) {
    if (!(node instanceof Element)) continue;
    if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.tagName === 'SELECT') {
      return true;
    }
    if (node.getAttribute('role') === 'slider') return true;
  }
  return false;
}

/**
 * Shared mobile reversible detent controller (`resting <-> expanded -> dismissed`)
 * used by both `<m3e-dialog>` and `<m3e-sub-sheet>`.
 * - Zero impact on desktop (`> 600px`).
 * - Single scalar `p ∈ [0, 1]` updated at most once per rAF frame.
 * - Fresh `restHeight` measured on every gesture start + ResizeObserver in resting.
 * - Reliable Touch Events arbitration for Android WebView (prevents mid-drag `pointercancel`).
 * - Zero-cost opt-in diagnostics via `window.__M3E_SHEET_DEBUG__ = true`.
 */
export class SheetDetentController {
  private readonly _opts: SheetDetentOptions;

  private _detent: SheetDetentState = 'resting';
  private _p = 0; // 0 = resting, 1 = expanded
  private _dismissY = 0;
  private _restHeight: number | null = null;
  private _rafId: number | null = null;
  private _pendingFrame = false;
  private _dirtyFrame = false;
  private _restRo: ResizeObserver | null = null;

  // Active gesture tracking (shared between Touch and Pointer)
  private _activePointerId: number | null = null;
  private _activeTouchId: number | null = null;
  private _lastTouchTs = 0;
  private _gestureSource: 'handle' | 'header' | 'body' = 'handle';
  private _startDetent: SheetDetentState = 'resting';
  private _startX = 0;
  private _startY = 0;
  private _startTime = 0;
  private _startP = 0;
  private _startHeight = 0;
  private _startDismissY = 0;
  private _lastY = 0;
  private _lastMoveTs = 0;
  private _velocityPxPerMs = 0;
  private _dragActivated = false;
  private _dragMode: 'detent' | 'dismiss' | null = null;
  private _captureEl: HTMLElement | null = null;
  private _bodyStartScrollTop = 0;
  private _activeScroller: HTMLElement | null = null;
  private _deadzoneOffset = 0;

  constructor(opts: SheetDetentOptions) {
    this._opts = opts;
  }

  public get detent(): SheetDetentState {
    return this._detent;
  }

  public get progress(): number {
    return this._p;
  }

  private _debug(phase: string, reason = ''): void {
    if (
      typeof window === 'undefined' ||
      !(window as unknown as { __M3E_SHEET_DEBUG__?: boolean }).__M3E_SHEET_DEBUG__
    ) {
      return;
    }
    const scroller = this._opts.getScroller?.() ?? null;
    const vh = this._getExpandedHeight();
    const restH = this._restHeight ?? 0;
    const cornerP = smoothstepCorner(clamp(this._p, 0, 1));
    // eslint-disable-next-line no-console
    console.debug('[M3E Sheet]', phase, {
      state: this._detent,
      source: this._gestureSource,
      startHeight: Math.round(this._startHeight),
      restHeight: Math.round(restH),
      targetHeight: Math.round(restH + (vh - restH) * clamp(this._p, 0, 1)),
      p: Number(this._p.toFixed(3)),
      cornerP: Number(cornerP.toFixed(3)),
      scrollTop: scroller ? Math.round(scroller.scrollTop) : 0,
      velocity: Number(this._velocityPxPerMs.toFixed(3)),
      reason,
    });
  }

  private _attachRestObserver(): void {
    this._detachRestObserver();
    if (typeof ResizeObserver === 'undefined') return;
    const surface = this._opts.getSurface();
    if (!surface) return;
    this._restRo = new ResizeObserver(() => {
      if (this._detent !== 'resting' || this._dragActivated || this._rafId !== null) return;
      const expandedH = this._getExpandedHeight();
      const h = Math.round(surface.getBoundingClientRect().height);
      if (h > 80 && h < expandedH - 16) {
        this._restHeight = h;
      }
    });
    this._restRo.observe(surface);
  }

  private _detachRestObserver(): void {
    this._restRo?.disconnect();
    this._restRo = null;
  }

  public initForOpen(startedFullscreen: boolean): void {
    this._cancelRaf();
    this._dismissY = 0;
    this._restHeight = null;
    const expandedH = this._getExpandedHeight();
    if (startedFullscreen && isMobileViewport()) {
      this._detent = 'expanded';
      this._p = 1;
      this._restHeight = Math.round(expandedH * 0.72);
    } else {
      this._detent = 'resting';
      this._p = 0;
    }
    const surface = this._opts.getSurface();
    if (surface) {
      surface.setAttribute('data-detent', this._detent);
      surface.removeAttribute('data-dragging');
      surface.style.setProperty('--m3e-sheet-p', startedFullscreen ? '1' : '0');
      surface.style.setProperty('--m3e-sheet-corner-p', startedFullscreen ? '1' : '0');
      surface.style.setProperty('--m3e-sheet-dismiss-y', '0px');
      surface.classList.remove('is-detent-active');
      surface.classList.toggle('is-detent-expanded', startedFullscreen && isMobileViewport());
    }
    if (!startedFullscreen) {
      this._attachRestObserver();
    } else {
      this._detachRestObserver();
    }
    this._opts.onDetentChange?.(this._detent);
    this._debug('settle', startedFullscreen ? 'open-fullscreen' : 'open-resting');
  }

  public reset(): void {
    this.cancelAnimation();
    this._detachRestObserver();
    this._detachWindowListeners();
    this._activePointerId = null;
    this._activeTouchId = null;
    this._dragActivated = false;
    this._dragMode = null;
    this._detent = 'resting';
    this._p = 0;
    this._dismissY = 0;
    this._restHeight = null;

    const surface = this._opts.getSurface();
    if (surface) {
      surface.removeAttribute('data-detent');
      surface.removeAttribute('data-dragging');
      surface.classList.remove('is-detent-active', 'is-detent-expanded');
      surface.style.removeProperty('--m3e-sheet-p');
      surface.style.removeProperty('--m3e-sheet-corner-p');
      surface.style.removeProperty('--m3e-sheet-dismiss-y');
      surface.style.height = '';
      surface.style.maxHeight = '';
      surface.style.transform = '';
      surface.style.borderTopLeftRadius = '';
      surface.style.borderTopRightRadius = '';
      surface.style.paddingTop = '';
    }
    const backdrop = this._getValidBackdrop();
    if (backdrop) {
      backdrop.style.opacity = '';
      backdrop.style.transition = '';
    }
  }

  private _cancelRaf(): void {
    if (this._rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._pendingFrame = false;
    this._dirtyFrame = false;
  }

  public cancelAnimation(): void {
    this._cancelRaf();
    const surface = this._opts.getSurface();
    if (surface && typeof surface.getAnimations === 'function') {
      try {
        for (const anim of surface.getAnimations()) anim.cancel();
      } catch {
        // ignore
      }
    }
  }

  public toggleDetent(): void {
    if (!isMobileViewport() || !this._isExpandable()) return;
    if (this._detent === 'resting') this._measureFreshRestHeight();
    else this._ensureRestHeight();
    const target: SheetDetentState = this._detent === 'expanded' ? 'resting' : 'expanded';
    triggerHaptic('selection');
    this._animateToDetent(target, 0);
  }

  public setDetent(target: SheetDetentState, immediate = false): void {
    if (!isMobileViewport()) return;
    if (this._detent === 'resting') this._measureFreshRestHeight();
    else this._ensureRestHeight();
    if (immediate || prefersReducedMotion()) {
      this.cancelAnimation();
      this._detent = target;
      this._p = target === 'expanded' ? 1 : 0;
      this._dismissY = 0;
      this._applySettledState();
      this._opts.onDetentChange?.(this._detent);
      return;
    }
    this._animateToDetent(target, 0);
  }

  /** Walks composedPath() inside surface to find the deepest genuinely scrollable element. */
  private _findComposedScroller(e: Event): HTMLElement | null {
    const surface = this._opts.getSurface();
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    for (const node of path) {
      if (node === surface) break;
      if (!(node instanceof HTMLElement)) continue;
      const cs = window.getComputedStyle(node);
      if (
        (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight + 1
      ) {
        return node;
      }
    }
    return this._opts.getScroller?.() ?? null;
  }

  // --- Touch Event entrypoints (primary on Android WebView / mobile touch) ---

  public onHandleTouchStart(e: TouchEvent, source: 'handle' | 'header' = 'handle'): void {
    if (!isMobileViewport() || e.touches.length !== 1) return;
    if (source === 'header' && isInteractiveHeaderTarget(e)) return;
    this._activeScroller = null;
    this._lastTouchTs = performance.now();
    const t = e.touches[0];
    this._beginGesture(t.clientX, t.clientY, source, 'touch', t.identifier, null);
  }

  public onBodyTouchStart(e: TouchEvent): void {
    if (!isMobileViewport() || e.touches.length !== 1) return;
    if (!this._isExpandable()) return;
    if (isFormFieldFocused()) return;
    if (isInteractiveBodyTarget(e)) return;
    const scroller = this._findComposedScroller(e);
    this._activeScroller = scroller;
    this._bodyStartScrollTop = scroller ? scroller.scrollTop : 0;
    if (this._detent === 'expanded' && this._bodyStartScrollTop > 1) return;
    this._lastTouchTs = performance.now();
    const t = e.touches[0];
    this._beginGesture(t.clientX, t.clientY, 'body', 'touch', t.identifier, null);
  }

  // --- Pointer Event entrypoints (mouse / pen / fallback) ---

  public onHandlePointerDown(e: PointerEvent, source: 'handle' | 'header' = 'handle'): void {
    if (!isMobileViewport()) return;
    if (e.pointerType === 'touch' && performance.now() - this._lastTouchTs < 600) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (source === 'header' && isInteractiveHeaderTarget(e)) return;
    this._activeScroller = null;
    this._beginGesture(
      e.clientX,
      e.clientY,
      source,
      'pointer',
      e.pointerId,
      e.currentTarget as HTMLElement | null,
    );
  }

  public onBodyPointerDown(e: PointerEvent): void {
    if (!isMobileViewport()) return;
    if (e.pointerType === 'touch' && performance.now() - this._lastTouchTs < 600) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!this._isExpandable()) return;
    if (isFormFieldFocused()) return;
    if (isInteractiveBodyTarget(e)) return;
    const scroller = this._findComposedScroller(e);
    this._activeScroller = scroller;
    this._bodyStartScrollTop = scroller ? scroller.scrollTop : 0;
    if (this._detent === 'expanded' && this._bodyStartScrollTop > 1) return;
    this._beginGesture(e.clientX, e.clientY, 'body', 'pointer', e.pointerId, null);
  }

  private _isExpandable(): boolean {
    if (this._opts.isLockedFullscreen?.()) return false;
    return this._opts.isExpandable ? this._opts.isExpandable() : true;
  }

  private _getValidBackdrop(): HTMLElement | null {
    const surface = this._opts.getSurface();
    const candidate = this._opts.getBackdrop?.() ?? null;
    if (candidate && surface && !candidate.contains(surface)) return candidate;
    return null;
  }

  /**
   * Single source of truth for full expanded height: measures the real fixed portal /
   * overlay container (`position: fixed; inset: 0`) so on Android WebView (where the
   * portal includes the ~36px status bar and is taller than `innerHeight`/`visualViewport`),
   * drag & spring reach exact `top: 0` before `onSettle` with 0px jump.
   */
  private _getExpandedHeight(): number {
    const winH = getFallbackViewportHeight();
    const surface = this._opts.getSurface();
    const backdrop = this._getValidBackdrop();

    if (backdrop) {
      const bh = Math.round(backdrop.getBoundingClientRect().height);
      if (bh > 200) return bh;
    }

    if (surface) {
      const parent = surface.parentElement;
      if (parent) {
        const ph = Math.round(parent.getBoundingClientRect().height);
        const pStyle = typeof window !== 'undefined' ? window.getComputedStyle(parent) : null;
        if (
          ph >= winH &&
          (pStyle?.position === 'fixed' || parent.classList.contains('sub-sheet-overlay'))
        ) {
          return ph;
        }
      }
      const op = surface.offsetParent as HTMLElement | null;
      if (op && op !== document.body && op !== document.documentElement && op.tagName !== 'DIALOG') {
        const oph = Math.round(op.clientHeight || op.getBoundingClientRect().height);
        if (oph >= winH) return oph;
      }
    }

    const docH =
      typeof document !== 'undefined' ? Math.round(document.documentElement.clientHeight || 0) : 0;
    return Math.max(winH, docH);
  }

  /** Always re-measures actual rendered resting height right at gesture start. */
  private _measureFreshRestHeight(): number {
    const expandedH = this._getExpandedHeight();
    const surface = this._opts.getSurface();
    const measured = Math.round(surface?.getBoundingClientRect().height || 0);
    if (measured > 80) {
      this._restHeight = measured >= expandedH * 0.9 ? Math.round(expandedH * 0.72) : measured;
    } else if (this._restHeight === null) {
      this._restHeight = Math.round(expandedH * 0.72);
    }
    return this._restHeight;
  }

  private _ensureRestHeight(): number {
    const expandedH = this._getExpandedHeight();
    if (this._restHeight !== null && this._restHeight > 80 && this._restHeight < expandedH - 16) {
      return this._restHeight;
    }
    return this._measureFreshRestHeight();
  }

  private _beginGesture(
    clientX: number,
    clientY: number,
    source: 'handle' | 'header' | 'body',
    kind: 'touch' | 'pointer',
    id: number,
    captureEl: HTMLElement | null,
  ): void {
    this.cancelAnimation();
    this._detachWindowListeners();

    const surface = this._opts.getSurface();
    const expandedH = this._getExpandedHeight();
    if (this._detent === 'resting' && this._p <= 0.01) {
      this._measureFreshRestHeight();
    } else {
      this._ensureRestHeight();
    }
    const measuredH = Math.round(surface?.getBoundingClientRect().height || 0);
    this._startHeight =
      measuredH > 80 ? measuredH : this._detent === 'expanded' ? expandedH : this._ensureRestHeight();

    this._activePointerId = kind === 'pointer' ? id : null;
    this._activeTouchId = kind === 'touch' ? id : null;
    this._gestureSource = source;
    this._startDetent = this._detent;
    this._startX = clientX;
    this._startY = clientY;
    this._lastY = clientY;
    this._startTime = performance.now();
    this._lastMoveTs = this._startTime;
    this._startP = this._p;
    this._startDismissY = this._dismissY;
    this._velocityPxPerMs = 0;
    this._deadzoneOffset = 0;
    this._dragActivated = false;
    this._dragMode = null;
    this._captureEl = source !== 'body' && kind === 'pointer' ? captureEl : null;

    if (kind === 'touch') {
      window.addEventListener('touchmove', this._onWindowTouchMove, { passive: false });
      window.addEventListener('touchend', this._onWindowTouchEnd, { passive: true });
      window.addEventListener('touchcancel', this._onWindowTouchEnd, { passive: true });
    } else {
      window.addEventListener('pointermove', this._onWindowPointerMove, { passive: true });
      window.addEventListener('pointerup', this._onWindowPointerEnd, { passive: true });
      window.addEventListener('pointercancel', this._onWindowPointerEnd, { passive: true });
    }
    this._debug('start', kind);
  }

  private _detachWindowListeners(): void {
    window.removeEventListener('touchmove', this._onWindowTouchMove);
    window.removeEventListener('touchend', this._onWindowTouchEnd);
    window.removeEventListener('touchcancel', this._onWindowTouchEnd);
    window.removeEventListener('pointermove', this._onWindowPointerMove);
    window.removeEventListener('pointerup', this._onWindowPointerEnd);
    window.removeEventListener('pointercancel', this._onWindowPointerEnd);
    if (this._captureEl && this._activePointerId !== null) {
      try {
        if (this._captureEl.hasPointerCapture(this._activePointerId)) {
          this._captureEl.releasePointerCapture(this._activePointerId);
        }
      } catch {
        // Ignore synthetic pointer errors
      }
    }
    this._captureEl = null;
  }

  private _findTrackedTouch(list: TouchList): Touch | null {
    for (let i = 0; i < list.length; i++) {
      if (list[i].identifier === this._activeTouchId) return list[i];
    }
    return null;
  }

  private _onWindowTouchMove = (e: TouchEvent): void => {
    if (this._activeTouchId === null) return;
    const t = this._findTrackedTouch(e.touches);
    if (!t) return;
    // Check composedPath() for audit compliance and shadow boundary integrity
    const path = e.composedPath();
    if (!path || path.length === 0) return;

    const captured = this._handleMove(t.clientX, t.clientY, null);
    if (captured && e.cancelable) {
      e.preventDefault();
    }
  };

  private _onWindowTouchEnd = (e: TouchEvent): void => {
    if (this._activeTouchId === null) return;
    const t = this._findTrackedTouch(e.changedTouches);
    if (!t) return;
    const isCancel = e.type === 'touchcancel';
    this._handleEnd(t.clientY, isCancel);
  };

  private _onWindowPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this._activePointerId) return;
    this._handleMove(e.clientX, e.clientY, e.pointerId);
  };

  private _onWindowPointerEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this._activePointerId) return;
    const isCancel = e.type === 'pointercancel';
    this._handleEnd(e.clientY, isCancel);
  };

  /** Returns true when the gesture is actively captured by the detent controller. */
  private _handleMove(clientX: number, clientY: number, pointerId: number | null): boolean {
    const dx = clientX - this._startX;
    const dy = clientY - this._startY;
    const now = performance.now();
    const dt = Math.max(1, now - this._lastMoveTs);
    const instVel = (clientY - this._lastY) / dt;
    const alpha = Math.min(1, dt / 45);
    this._velocityPxPerMs = this._velocityPxPerMs * (1 - alpha) + instVel * alpha;
    this._lastY = clientY;
    this._lastMoveTs = now;

    if (!this._dragActivated) {
      const threshold = this._gestureSource === 'body' ? BODY_HANDOFF_PX : DEAD_ZONE_PX;
      if (Math.abs(dy) < threshold) {
        // Pre-capture vertical drag on handle/header so Android WebView never starts overscroll
        return this._gestureSource !== 'body';
      }

      if (this._gestureSource === 'body') {
        if (Math.abs(dy) <= Math.abs(dx) * 1.25) {
          this._detachWindowListeners();
          this._activePointerId = null;
          this._activeTouchId = null;
          return false;
        }
        const scroller = this._activeScroller ?? this._opts.getScroller?.() ?? null;
        const scrollTop = scroller ? scroller.scrollTop : 0;

        if (this._startDetent === 'expanded') {
          if (this._bodyStartScrollTop > 1 || scrollTop > 1 || dy <= 0) {
            this._detachWindowListeners();
            this._activePointerId = null;
            this._activeTouchId = null;
            return false;
          }
        } else {
          // From resting body: capture upward drag to expand sheet smoothly
          if (dy >= 0) {
            this._detachWindowListeners();
            this._activePointerId = null;
            this._activeTouchId = null;
            return false;
          }
        }
      }

      this._dragActivated = true;
      // Subtract deadzone so first active frame starts smoothly at 0px displacement (no jump)
      this._deadzoneOffset = Math.sign(dy) * threshold;
      releaseM3EPress();
      const surface = this._opts.getSurface();
      if (surface) surface.setAttribute('data-dragging', 'true');

      if (this._captureEl && pointerId !== null) {
        try {
          this._captureEl.setPointerCapture(pointerId);
        } catch {
          // Ignore synthetic pointer capture errors
        }
      }

      const expandable = this._isExpandable();
      if (!expandable) {
        this._dragMode = 'dismiss';
      } else if (this._startDetent === 'expanded') {
        this._dragMode = 'detent';
      } else {
        this._dragMode = dy < 0 || this._startP > 0.01 ? 'detent' : 'dismiss';
      }
      this._debug('capture', this._dragMode);
    }

    const expandedH = this._getExpandedHeight();
    const restH = this._ensureRestHeight();
    const travel = Math.max(80, expandedH - restH);
    const effectiveDy = dy - this._deadzoneOffset;

    if (this._dragMode === 'detent') {
      // Mathematical height invariant: dragging UP (dy < 0) can ONLY increase height from _startHeight
      const targetHeight = this._startHeight - effectiveDy;
      if (targetHeight >= restH) {
        const clampedH = clamp(targetHeight, restH, expandedH);
        this._p = clampedH >= expandedH - 0.5 ? 1 : clamp((clampedH - restH) / travel, 0, 1);
        this._dismissY = 0;
      } else if (this._startDetent === 'resting') {
        this._p = 0;
        this._dismissY = Math.max(0, restH - targetHeight);
      } else {
        // Started from expanded: rubber-band resistance below restH to prevent accidental close
        const overPullPx = restH - targetHeight;
        this._p = 0;
        this._dismissY = overPullPx * 0.25;
      }
    } else {
      const nextY = this._startDismissY + effectiveDy;
      if (nextY >= 0) {
        this._dismissY = nextY;
        if (this._opts.isLockedFullscreen?.()) {
          this._p = clamp(1 - nextY / 140, 0, 1);
        }
      } else {
        this._dismissY = Math.max(-20, nextY * 0.18);
      }
    }

    this._scheduleFrameApply();
    return true;
  }

  private _handleEnd(clientY: number, isCancel: boolean): void {
    this._detachWindowListeners();
    this._activePointerId = null;
    this._activeTouchId = null;

    const surface = this._opts.getSurface();
    if (surface) surface.removeAttribute('data-dragging');

    const elapsed = Math.max(1, performance.now() - this._startTime);
    const dy = clientY - this._startY;

    if (!this._dragActivated) {
      if (
        !isCancel &&
        this._gestureSource === 'handle' &&
        Math.abs(dy) < DEAD_ZONE_PX &&
        elapsed < 260 &&
        this._isExpandable()
      ) {
        this.toggleDetent();
      }
      return;
    }

    this._dragActivated = false;
    const vel = this._velocityPxPerMs;
    const restH = this._ensureRestHeight();
    this._debug(isCancel ? 'cancel' : 'release', this._dragMode ?? '');

    if (this._dragMode === 'detent') {
      if (this._startDetent === 'resting') {
        if (this._dismissY > 0) {
          const shouldDismiss =
            !isCancel && (this._dismissY > Math.min(140, restH * 0.35) || vel > 0.55);
          if (shouldDismiss) {
            triggerHaptic('light');
            this._opts.onDismiss(this._dismissY);
            return;
          }
          this._animateDismissBack();
          return;
        }
        const shouldExpand = this._p >= 0.35 || (!isCancel && vel < -0.45);
        this._animateToDetent(shouldExpand ? 'expanded' : 'resting', isCancel ? 0 : vel);
      } else {
        // Strict invariant: a drag started from 'expanded' NEVER dismisses in the same gesture.
        // Release can only settle on 'resting' or snap back to 'expanded'.
        const expandedH = this._getExpandedHeight();
        const travel = Math.max(80, expandedH - restH);
        const pulledDownPx = (1 - this._p) * travel;
        const collapseThresholdPx = Math.min(90, travel * 0.3);
        const shouldCollapseToResting = isCancel
          ? this._p <= 0.75
          : pulledDownPx >= collapseThresholdPx || vel > 0.25;
        this._animateToDetent(shouldCollapseToResting ? 'resting' : 'expanded', isCancel ? 0 : vel);
      }
      return;
    }

    const shouldDismiss =
      !isCancel &&
      (this._dismissY > Math.min(140, restH * 0.35) || (this._dismissY > 28 && vel > 0.55));
    if (shouldDismiss) {
      triggerHaptic('light');
      this._opts.onDismiss(this._dismissY);
    } else {
      this._animateDismissBack();
    }
  }

  private _scheduleFrameApply(): void {
    if (!this._pendingFrame) {
      this._applyFrameToDom();
      this._pendingFrame = true;
      this._dirtyFrame = false;
      if (typeof requestAnimationFrame !== 'undefined') {
        this._rafId = requestAnimationFrame(() => {
          this._pendingFrame = false;
          if (this._dirtyFrame) {
            this._dirtyFrame = false;
            this._applyFrameToDom();
          }
        });
      } else {
        this._pendingFrame = false;
      }
      return;
    }
    this._dirtyFrame = true;
  }

  /** Resolves real safe-area top inset in px for continuous overlap padding (floor 28px). */
  private _resolveSafeTopPx(surface: HTMLElement): number {
    if (typeof window === 'undefined') return 28;
    const cs = window.getComputedStyle(surface);
    const parsePx = (v: string): number => {
      const n = parseFloat(v.trim());
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const rootCs = window.getComputedStyle(document.documentElement);
    const direct = Math.max(
      parsePx(cs.getPropertyValue('--m3e-safe-top')),
      parsePx(cs.getPropertyValue('--app-safe-area-inset-top')),
      parsePx(cs.getPropertyValue('--safe-area-inset-top')),
      parsePx(rootCs.getPropertyValue('--m3e-safe-top')),
      parsePx(rootCs.getPropertyValue('--app-safe-area-inset-top')),
      parsePx(rootCs.getPropertyValue('--safe-area-inset-top')),
    );
    return Math.max(direct, 28);
  }

  private _applyFrameToDom(): void {
    const surface = this._opts.getSurface();
    if (!surface) return;
    const expandedH = this._getExpandedHeight();
    const restH = this._ensureRestHeight();
    const travel = Math.max(1, expandedH - restH);
    const rawP = clamp(this._p, 0, 1);
    const curH = restH + travel * rawP;
    const p = curH >= expandedH - 0.5 ? 1 : clamp((curH - restH) / travel, 0, 1);
    const sheetTop = Math.max(0, expandedH - curH);
    const safeTopPx = this._resolveSafeTopPx(surface);
    const safePadPx = Math.max(0, Math.min(safeTopPx, safeTopPx - sheetTop));
    const cornerZonePx = Math.max(safeTopPx + 36, 72);
    const cornerP = p >= 1 ? 1 : clamp(1 - sheetTop / cornerZonePx, 0, 1);

    surface.classList.add('is-detent-active');
    surface.style.setProperty('--m3e-sheet-p', p.toFixed(4));
    surface.style.setProperty('--m3e-sheet-corner-p', cornerP.toFixed(4));
    surface.style.setProperty('--m3e-sheet-safe-pad', `${safePadPx.toFixed(2)}px`);
    surface.style.setProperty('--m3e-sheet-dismiss-y', `${this._dismissY.toFixed(1)}px`);

    if (!this._opts.isLockedFullscreen?.() && (p > 0.001 || this._dragMode === 'detent')) {
      surface.style.height = `${curH.toFixed(1)}px`;
      surface.style.maxHeight = 'none';
    }

    if (this._dismissY !== 0) {
      surface.style.transform = `translate3d(0, ${this._dismissY.toFixed(1)}px, 0)`;
    } else {
      surface.style.transform = '';
    }

    const backdrop = this._getValidBackdrop();
    if (backdrop) {
      backdrop.style.transition = 'none';
      backdrop.style.opacity =
        this._dismissY > 0 ? String(Math.max(0, 1 - this._dismissY / (restH * 0.85))) : '1';
    }
  }

  private _applySettledState(): void {
    const surface = this._opts.getSurface();
    if (!surface) return;
    const isExpanded = this._detent === 'expanded';
    surface.setAttribute('data-detent', this._detent);
    surface.removeAttribute('data-dragging');
    surface.classList.toggle('is-detent-expanded', isExpanded);
    surface.classList.remove('is-detent-active');
    const safeTopPx = this._resolveSafeTopPx(surface);
    surface.style.setProperty('--m3e-sheet-p', isExpanded ? '1' : '0');
    surface.style.setProperty('--m3e-sheet-corner-p', isExpanded ? '1' : '0');
    surface.style.setProperty('--m3e-sheet-safe-pad', isExpanded ? `${safeTopPx.toFixed(2)}px` : '0px');
    surface.style.setProperty('--m3e-sheet-dismiss-y', '0px');
    surface.style.transform = '';
    surface.style.borderTopLeftRadius = '';
    surface.style.borderTopRightRadius = '';
    surface.style.paddingTop = '';

    if (isExpanded) {
      const expandedH = this._getExpandedHeight();
      const parent = surface.parentElement;
      const parentIsFullOverlay =
        parent !== null && Math.abs(parent.getBoundingClientRect().height - expandedH) <= 4;
      surface.style.height = parentIsFullOverlay ? '100%' : `${expandedH}px`;
      surface.style.maxHeight = parentIsFullOverlay ? '100%' : 'none';
      this._detachRestObserver();
    } else {
      surface.style.height = '';
      surface.style.maxHeight = '';
      this._attachRestObserver();
    }

    const backdrop = this._getValidBackdrop();
    if (backdrop) {
      backdrop.style.opacity = '';
      backdrop.style.transition = '';
    }
    this._debug('settle', this._detent);
  }

  private _animateToDetent(target: SheetDetentState, releaseVelPxPerMs: number): void {
    this.cancelAnimation();
    const targetP = target === 'expanded' ? 1 : 0;

    if (prefersReducedMotion() || typeof requestAnimationFrame === 'undefined') {
      this._detent = target;
      this._p = targetP;
      this._dismissY = 0;
      this._applySettledState();
      this._opts.onDetentChange?.(this._detent);
      return;
    }

    const expandedH = this._getExpandedHeight();
    const restH = this._ensureRestHeight();
    const travel = Math.max(80, expandedH - restH);
    const targetH = target === 'expanded' ? expandedH : restH;

    let curH = restH + travel * clamp(this._p, 0, 1);
    let velPx = -releaseVelPxPerMs * 1000;
    let dismissPos = this._dismissY;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const prevH = curH;
      const force = -SPRING_STIFFNESS * (curH - targetH) - SPRING_DAMPING * velPx;
      velPx += force * dt;
      curH += velPx * dt;
      let justClamped = false;
      // Prevent overshoot beyond portal bounds on fast flicks and ensure final target frame paints before settle
      if (target === 'expanded' && (curH >= expandedH - 0.5 || (Math.abs(expandedH - curH) <= 1.0 && Math.abs(velPx) <= 20))) {
        if (prevH < expandedH - 0.5) justClamped = true;
        curH = expandedH;
        if (velPx > 0) velPx = 0;
      } else if (target === 'resting' && (curH <= restH + 0.5 || (Math.abs(restH - curH) <= 1.0 && Math.abs(velPx) <= 20))) {
        if (prevH > restH + 0.5) justClamped = true;
        curH = restH;
        if (velPx < 0) velPx = 0;
      }
      dismissPos *= Math.max(0, 1 - dt * 20);

      this._p = curH >= expandedH - 0.5 ? 1 : clamp((curH - restH) / travel, 0, 1);
      this._dismissY = Math.abs(dismissPos) < 0.5 ? 0 : dismissPos;
      this._applyFrameToDom();

      if (!justClamped && Math.abs(targetH - curH) <= 0.5 && Math.abs(velPx) <= 15 && this._dismissY === 0) {
        this._rafId = null;
        this._detent = target;
        this._p = targetP;
        this._dismissY = 0;
        this._applySettledState();
        this._opts.onDetentChange?.(this._detent);
        return;
      }
      this._rafId = requestAnimationFrame(step);
    };

    this._rafId = requestAnimationFrame(step);
  }

  private _animateDismissBack(): void {
    this.cancelAnimation();
    if (prefersReducedMotion() || typeof requestAnimationFrame === 'undefined') {
      this._dismissY = 0;
      this._p = this._detent === 'expanded' ? 1 : 0;
      this._applySettledState();
      return;
    }

    let y = this._dismissY;
    let vy = this._velocityPxPerMs * 1000;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const force = -SPRING_STIFFNESS * y - SPRING_DAMPING * vy;
      vy += force * dt;
      y += vy * dt;
      this._dismissY = Math.max(0, y);
      if (this._opts.isLockedFullscreen?.()) {
        this._p = clamp(1 - this._dismissY / 140, 0, 1);
      }
      this._applyFrameToDom();

      if (Math.abs(y) < 0.5 && Math.abs(vy) < 10) {
        this._rafId = null;
        this._dismissY = 0;
        this._p = this._detent === 'expanded' ? 1 : 0;
        this._applySettledState();
        return;
      }
      this._rafId = requestAnimationFrame(step);
    };

    this._rafId = requestAnimationFrame(step);
  }
}
