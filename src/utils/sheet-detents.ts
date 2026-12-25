import { triggerHaptic } from './haptics';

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
const SPRING_STIFFNESS = 380;
const SPRING_DAMPING = 34;
const DEAD_ZONE_PX = 6;
const BODY_HANDOFF_PX = 12;

function getViewportHeight(): number {
  if (typeof window === 'undefined') return 844;
  return Math.round(window.visualViewport?.height || window.innerHeight || 844);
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

/**
 * Shared mobile reversible detent controller (`resting <-> expanded -> dismissed`)
 * used by both `<m3e-dialog>` and `<m3e-sub-sheet>`.
 * - Zero impact on desktop (`> 600px`).
 * - Single scalar `p ∈ [0, 1]` updated at most once per rAF frame.
 * - Semi-implicit Euler spring with velocity continuity & full interruptibility.
 * - Clean scroll-to-drag handoff without ever setting `touch-action: none` on lists.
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

  // Active gesture tracking
  private _activePointerId: number | null = null;
  private _gestureSource: 'handle' | 'header' | 'body' = 'handle';
  private _startDetent: SheetDetentState = 'resting';
  private _startX = 0;
  private _startY = 0;
  private _startTime = 0;
  private _startP = 0;
  private _startDismissY = 0;
  private _lastY = 0;
  private _lastMoveTs = 0;
  private _velocityPxPerMs = 0;
  private _dragActivated = false;
  private _dragMode: 'detent' | 'dismiss' | null = null;
  private _captureEl: HTMLElement | null = null;
  private _bodyStartScrollTop = 0;

  constructor(opts: SheetDetentOptions) {
    this._opts = opts;
  }

  public get detent(): SheetDetentState {
    return this._detent;
  }

  public get progress(): number {
    return this._p;
  }

  public initForOpen(startedFullscreen: boolean): void {
    this._cancelRaf();
    this._dismissY = 0;
    this._restHeight = null;
    if (startedFullscreen && isMobileViewport()) {
      this._detent = 'expanded';
      this._p = 1;
      const vh = getViewportHeight();
      this._restHeight = Math.round(vh * 0.78);
    } else {
      this._detent = 'resting';
      this._p = 0;
    }
    const surface = this._opts.getSurface();
    if (surface) {
      surface.setAttribute('data-detent', this._detent);
      surface.style.removeProperty('--m3e-sheet-p');
      surface.style.removeProperty('--m3e-sheet-corner-p');
      surface.style.removeProperty('--m3e-sheet-dismiss-y');
      surface.classList.remove('is-detent-active');
    }
    this._opts.onDetentChange?.(this._detent);
  }

  public reset(): void {
    this.cancelAnimation();
    this._detachWindowListeners();
    this._activePointerId = null;
    this._dragActivated = false;
    this._dragMode = null;
    this._detent = 'resting';
    this._p = 0;
    this._dismissY = 0;
    this._restHeight = null;

    const surface = this._opts.getSurface();
    if (surface) {
      surface.removeAttribute('data-detent');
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
    this._ensureRestHeight();
    const target: SheetDetentState = this._detent === 'expanded' ? 'resting' : 'expanded';
    triggerHaptic('selection');
    this._animateToDetent(target, 0);
  }

  public setDetent(target: SheetDetentState, immediate = false): void {
    if (!isMobileViewport()) return;
    this._ensureRestHeight();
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

  public onHandlePointerDown(e: PointerEvent, source: 'handle' | 'header' = 'handle'): void {
    if (!isMobileViewport()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Ignore interactive controls inside header
    if (source === 'header') {
      const stopEl = e.currentTarget;
      for (const node of e.composedPath()) {
        if (node === stopEl) break;
        if (
          node instanceof HTMLElement &&
          node.matches('button, a, input, select, textarea, ha-icon-button, [role="button"], [role="switch"]')
        ) {
          return;
        }
      }
    }

    this._beginPointerTracking(e, source);
  }

  public onBodyPointerDown(e: PointerEvent): void {
    if (!isMobileViewport()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!this._isExpandable()) return;
    if (isFormFieldFocused()) return;
    // Do not hijack interactive sliders/inputs inside body
    for (const node of e.composedPath()) {
      if (!(node instanceof Element)) continue;
      if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA' || node.tagName === 'SELECT') return;
      if (node.getAttribute('role') === 'slider') return;
    }
    const scroller = this._opts.getScroller?.() ?? null;
    this._bodyStartScrollTop = scroller ? scroller.scrollTop : 0;
    // Never hijack a touch that started while scrolled down (prevents momentum-scroll header jump)
    if (this._detent === 'expanded' && this._bodyStartScrollTop > 1) return;
    this._beginPointerTracking(e, 'body');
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

  private _ensureRestHeight(): number {
    const vh = getViewportHeight();
    if (this._restHeight !== null && this._restHeight > 0 && this._restHeight < vh - 20) {
      return this._restHeight;
    }
    if (this._dragActivated && this._restHeight !== null) {
      return this._restHeight;
    }
    const surface = this._opts.getSurface();
    const measured = surface?.getBoundingClientRect().height || 0;
    if (measured > 80 && measured < vh - 20) {
      this._restHeight = Math.round(measured);
    } else {
      this._restHeight = Math.round(vh * 0.78);
    }
    return this._restHeight;
  }

  private _beginPointerTracking(e: PointerEvent, source: 'handle' | 'header' | 'body'): void {
    // Interrupt any in-flight spring seamlessly from current position
    this.cancelAnimation();
    this._detachWindowListeners();

    this._activePointerId = e.pointerId;
    this._gestureSource = source;
    this._startDetent = this._detent;
    this._startX = e.clientX;
    this._startY = e.clientY;
    this._lastY = e.clientY;
    this._startTime = performance.now();
    this._lastMoveTs = this._startTime;
    this._startP = this._p;
    this._startDismissY = this._dismissY;
    this._velocityPxPerMs = 0;
    this._dragActivated = false;
    this._dragMode = null;
    this._captureEl = source !== 'body' ? (e.currentTarget as HTMLElement | null) : null;

    if (this._detent === 'resting') {
      this._ensureRestHeight();
    }

    window.addEventListener('pointermove', this._onWindowPointerMove, { passive: true });
    window.addEventListener('pointerup', this._onWindowPointerEnd, { passive: true });
    window.addEventListener('pointercancel', this._onWindowPointerEnd, { passive: true });
  }

  private _detachWindowListeners(): void {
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

  private _onWindowPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this._activePointerId) return;
    const dx = e.clientX - this._startX;
    const dy = e.clientY - this._startY;
    const now = performance.now();
    const dt = Math.max(1, now - this._lastMoveTs);
    const instVel = (e.clientY - this._lastY) / dt;
    // Exponential moving average over ~80ms window
    const alpha = Math.min(1, dt / 45);
    this._velocityPxPerMs = this._velocityPxPerMs * (1 - alpha) + instVel * alpha;
    this._lastY = e.clientY;
    this._lastMoveTs = now;

    if (!this._dragActivated) {
      const threshold = this._gestureSource === 'body' ? BODY_HANDOFF_PX : DEAD_ZONE_PX;
      if (Math.abs(dy) < threshold) return;

      if (this._gestureSource === 'body') {
        // Vertical must dominate horizontal
        if (Math.abs(dy) <= Math.abs(dx) * 1.3) {
          this._detachWindowListeners();
          this._activePointerId = null;
          return;
        }
        const scroller = this._opts.getScroller?.() ?? null;
        const scrollTop = scroller ? scroller.scrollTop : 0;
        const hasOverflow = scroller ? scroller.scrollHeight > scroller.clientHeight + 2 : false;

        if (this._startDetent === 'expanded') {
          // Only hand off to detent collapse when scrollTop was ALREADY <= 1 at touch start and dragging DOWN
          if (this._bodyStartScrollTop > 1 || scrollTop > 1 || dy <= 0) {
            this._detachWindowListeners();
            this._activePointerId = null;
            return;
          }
        } else {
          // From resting body: expand upward when content overflows, otherwise let browser scroll
          if (!(dy < 0 && hasOverflow)) {
            this._detachWindowListeners();
            this._activePointerId = null;
            return;
          }
        }
      }

      this._dragActivated = true;
      if (this._captureEl) {
        try {
          this._captureEl.setPointerCapture(e.pointerId);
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
    }

    const vh = getViewportHeight();
    const restH = this._ensureRestHeight();
    const travel = Math.max(80, vh - restH);

    if (this._dragMode === 'detent') {
      // Allow switching to dismiss only if started from resting and pulled below restH
      const rawP = this._startP - dy / travel;
      if (rawP >= 0) {
        this._p = clamp(rawP, 0, 1);
        this._dismissY = 0;
      } else if (this._startDetent === 'resting') {
        this._p = 0;
        this._dismissY = Math.max(0, -rawP * travel);
      } else {
        // Started from expanded: rubber-band resistance below p = 0 to prevent accidental close
        const overPullPx = -rawP * travel;
        this._p = 0;
        this._dismissY = overPullPx * 0.25;
      }
    } else {
      // Dismiss mode (or locked fullscreen)
      const nextY = this._startDismissY + dy;
      if (nextY >= 0) {
        this._dismissY = nextY;
        if (this._opts.isLockedFullscreen?.()) {
          // Progressively round top corners (0px -> 28px) during downward close drag
          this._p = clamp(1 - nextY / 140, 0, 1);
        }
      } else {
        // Subtle upward rubber-band when not expandable
        this._dismissY = Math.max(-20, nextY * 0.18);
      }
    }

    this._scheduleFrameApply();
  };

  private _onWindowPointerEnd = (e: PointerEvent): void => {
    if (e.pointerId !== this._activePointerId) return;
    this._detachWindowListeners();
    this._activePointerId = null;

    const elapsed = Math.max(1, performance.now() - this._startTime);
    const dy = e.clientY - this._startY;

    if (!this._dragActivated) {
      if (
        this._gestureSource === 'handle' &&
        e.type === 'pointerup' &&
        Math.abs(dy) < DEAD_ZONE_PX &&
        elapsed < 260 &&
        this._isExpandable()
      ) {
        this.toggleDetent();
      }
      return;
    }

    const vel = this._velocityPxPerMs;
    const restH = this._ensureRestHeight();

    if (this._dragMode === 'detent') {
      if (this._startDetent === 'resting') {
        if (this._dismissY > 0) {
          const shouldDismiss =
            e.type === 'pointerup' &&
            (this._dismissY > Math.min(140, restH * 0.35) || vel > 0.55);
          if (shouldDismiss) {
            triggerHaptic('light');
            this._opts.onDismiss(this._dismissY);
            return;
          }
          this._animateDismissBack();
          return;
        }
        const shouldExpand = e.type === 'pointerup' && (this._p >= 0.35 || vel < -0.45);
        this._animateToDetent(shouldExpand ? 'expanded' : 'resting', vel);
      } else {
        // Started from expanded: anti-accidental-dismiss -> settle to 'resting' unless extreme pull > 160px past restH
        const extremeOverPull = this._dismissY / 0.25 > 160 && vel > 0.65;
        if (e.type === 'pointerup' && extremeOverPull) {
          triggerHaptic('light');
          this._opts.onDismiss(this._dismissY);
          return;
        }
        const shouldCollapseToResting =
          e.type === 'pointerup' && (this._p <= 0.72 || vel > 0.35);
        this._animateToDetent(shouldCollapseToResting ? 'resting' : 'expanded', vel);
      }
      return;
    }

    // Dismiss mode
    const shouldDismiss =
      e.type === 'pointerup' &&
      (this._dismissY > Math.min(140, restH * 0.35) || (this._dismissY > 28 && vel > 0.55));
    if (shouldDismiss) {
      triggerHaptic('light');
      this._opts.onDismiss(this._dismissY);
    } else {
      this._animateDismissBack();
    }
  };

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

  private _applyFrameToDom(): void {
    const surface = this._opts.getSurface();
    if (!surface) return;
    const vh = getViewportHeight();
    const restH = this._ensureRestHeight();
    const p = clamp(this._p, 0, 1);
    const cornerP = smoothstepCorner(p);

    surface.classList.add('is-detent-active');
    surface.style.setProperty('--m3e-sheet-p', p.toFixed(4));
    surface.style.setProperty('--m3e-sheet-corner-p', cornerP.toFixed(4));
    surface.style.setProperty('--m3e-sheet-dismiss-y', `${this._dismissY.toFixed(1)}px`);

    if (!this._opts.isLockedFullscreen?.() && (p > 0.001 || this._dragMode === 'detent')) {
      const h = restH + (vh - restH) * p;
      surface.style.height = `${h.toFixed(1)}px`;
      surface.style.maxHeight = '100dvh';
    }

    const radius = 28 * (1 - cornerP);
    surface.style.borderTopLeftRadius = `${radius.toFixed(2)}px`;
    surface.style.borderTopRightRadius = `${radius.toFixed(2)}px`;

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
    surface.classList.toggle('is-detent-expanded', isExpanded);
    surface.classList.remove('is-detent-active');
    surface.style.setProperty('--m3e-sheet-p', isExpanded ? '1' : '0');
    surface.style.setProperty('--m3e-sheet-corner-p', isExpanded ? '1' : '0');
    surface.style.setProperty('--m3e-sheet-dismiss-y', '0px');
    surface.style.transform = '';

    if (isExpanded) {
      surface.style.height = '100dvh';
      surface.style.maxHeight = '100dvh';
      surface.style.borderTopLeftRadius = '0px';
      surface.style.borderTopRightRadius = '0px';
    } else {
      // Restore natural resting CSS sizing (preserves 78dvh cap & exact resting radii/insets)
      surface.style.height = '';
      surface.style.maxHeight = '';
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

    const vh = getViewportHeight();
    const restH = this._ensureRestHeight();
    const travel = Math.max(80, vh - restH);

    let pos = this._p;
    // Convert px/ms downward velocity to p/sec upward velocity
    let vel = (-releaseVelPxPerMs * 1000) / travel;
    let dismissPos = this._dismissY;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const force = -SPRING_STIFFNESS * (pos - targetP) - SPRING_DAMPING * vel;
      vel += force * dt;
      pos += vel * dt;
      dismissPos *= Math.max(0, 1 - dt * 18);

      this._p = clamp(pos, 0, 1);
      this._dismissY = Math.abs(dismissPos) < 0.5 ? 0 : dismissPos;
      this._applyFrameToDom();

      if (Math.abs(pos - targetP) < 0.002 && Math.abs(vel) < 0.02 && this._dismissY === 0) {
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
