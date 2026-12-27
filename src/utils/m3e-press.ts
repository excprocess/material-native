/**
 * Universal Material 3 Expressive tactile press & radial ripple utility.
 *
 * Works natively inside Lit Shadow DOM with zero component state or re-renders:
 * - Adds `.is-pressed` on `pointerdown` (primary button only).
 * - Enforces a 120ms minimum press duration on quick taps (`pointerup`) so
 *   corner morphing and ripple expansion are always smooth and visible.
 * - Immediately cancels on `pointerleave` / `pointercancel`.
 * - Spawns a `<span class="m3e-ripple">` anchored at the exact pointer coordinates,
 *   expanding to cover the farthest corner in 240ms, persisting during hold,
 *   and fading out in 180ms on release/cancel.
 */

import { triggerHaptic } from './haptics';

const MIN_PRESS_MS = 120;
const RIPPLE_FADE_MS = 200;

interface ActivePressState {
  cleanupListeners: () => void;
  releaseTimer: number | null;
  releaseNow: () => void;
}

const activePressMap = new WeakMap<HTMLElement, ActivePressState>();
const activePressedTargets = new Set<HTMLElement>();

/**
 * Immediately clears M3E press/morph state on a target element (or all active
 * pressed elements when omitted). Call when a hold_action opens a popup so the
 * source row never stays stuck in its morphed shape while the dialog takes focus.
 */
export function releaseM3EPress(target?: HTMLElement | null): void {
  if (target) {
    const prev = activePressMap.get(target);
    if (prev) prev.releaseNow();
    target.classList.remove('is-pressed');
    target.removeAttribute('data-pressed');
    activePressedTargets.delete(target);
    return;
  }
  for (const el of Array.from(activePressedTargets)) {
    const prev = activePressMap.get(el);
    if (prev) prev.releaseNow();
    el.classList.remove('is-pressed');
    el.removeAttribute('data-pressed');
    activePressedTargets.delete(el);
  }
}

function fadeAndRemoveRipple(ripple: HTMLSpanElement): void {
  ripple.classList.add('is-fading');
  window.setTimeout(() => {
    ripple.remove();
  }, RIPPLE_FADE_MS);
}

/**
 * Triggers M3E press + radial ripple on a specific target element from a PointerEvent.
 */
export function triggerM3EPress(target: HTMLElement | null, e: PointerEvent): void {
  if (!target || e.button !== 0) return;
  if ((target as HTMLButtonElement).disabled || target.getAttribute('aria-disabled') === 'true') {
    return;
  }

  // Cancel any pending release timer on the same target from a rapid previous tap
  const prev = activePressMap.get(target);
  if (prev) {
    prev.cleanupListeners();
    if (prev.releaseTimer !== null) {
      window.clearTimeout(prev.releaseTimer);
    }
    activePressMap.delete(target);
  }

  const startTime = performance.now();
  const cs = window.getComputedStyle(target);
  const canClipRipple =
    cs.position !== 'static' &&
    (cs.overflowX === 'hidden' || cs.overflowX === 'clip') &&
    (cs.overflowY === 'hidden' || cs.overflowY === 'clip');

  // Defer visual press/ripple slightly on touch scrollable list items so starting
  // a vertical drag over an option row never flashes a phantom ripple.
  const shouldDeferTouch =
    e.pointerType === 'touch' &&
    (target.matches('.opt-row, [role="radio"], [role="option"]') ||
      cs.touchAction.includes('pan-y'));

  let ripple: HTMLSpanElement | null = null;
  let activated = false;
  let deferTimer: number | null = null;

  const activateVisual = () => {
    if (activated) return;
    activated = true;
    target.classList.add('is-pressed');
    target.setAttribute('data-pressed', 'true');
    activePressedTargets.add(target);

    if (canClipRipple) {
      const rect = target.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const maxDist = Math.hypot(
        Math.max(x, rect.width - x),
        Math.max(y, rect.height - y),
      );
      const size = Math.max(16, Math.ceil(maxDist * 2));

      ripple = document.createElement('span');
      ripple.className = 'm3e-ripple';
      ripple.setAttribute('aria-hidden', 'true');
      ripple.style.left = `${x.toFixed(1)}px`;
      ripple.style.top = `${y.toFixed(1)}px`;
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      target.appendChild(ripple);
    }
  };

  if (shouldDeferTouch) {
    activePressedTargets.add(target);
    deferTimer = window.setTimeout(() => {
      deferTimer = null;
      if (!ended) activateVisual();
    }, 70);
  } else {
    activateVisual();
  }

  let ended = false;
  const state: ActivePressState = {
    cleanupListeners: () => {},
    releaseTimer: null,
    releaseNow: () => {},
  };

  const doRelease = () => {
    if (deferTimer !== null) {
      window.clearTimeout(deferTimer);
      deferTimer = null;
    }
    if (state.releaseTimer !== null) {
      window.clearTimeout(state.releaseTimer);
      state.releaseTimer = null;
    }
    if (activePressMap.get(target) === state) {
      activePressMap.delete(target);
      target.classList.remove('is-pressed');
      target.removeAttribute('data-pressed');
      activePressedTargets.delete(target);
    }
    if (ripple) {
      fadeAndRemoveRipple(ripple);
      ripple = null;
    }
  };

  const finish = (immediate: boolean) => {
    if (ended) return;
    ended = true;
    state.cleanupListeners();

    if (immediate) {
      doRelease();
      return;
    }

    // Real quick tap released before touch deferral elapsed: flash ripple cleanly
    if (deferTimer !== null) {
      window.clearTimeout(deferTimer);
      deferTimer = null;
      activateVisual();
    }

    const elapsed = performance.now() - startTime;
    const remaining = Math.max(0, MIN_PRESS_MS - elapsed);
    if (remaining > 0) {
      state.releaseTimer = window.setTimeout(doRelease, remaining);
    } else {
      doRelease();
    }
  };

  state.releaseNow = () => {
    ended = true;
    state.cleanupListeners();
    doRelease();
  };

  const startX = e.clientX;
  const startY = e.clientY;
  const moveCancelY = shouldDeferTouch ? 6 : 8;
  const moveCancelX = shouldDeferTouch ? 10 : 12;
  const onUp = () => finish(false);
  const onCancel = () => finish(true);
  const onPointerMove = (mv: PointerEvent) => {
    if (Math.abs(mv.clientY - startY) > moveCancelY || Math.abs(mv.clientX - startX) > moveCancelX) {
      finish(true);
    }
  };
  const onTouchMove = (mv: TouchEvent) => {
    const t = mv.touches[0];
    if (!t) return;
    if (Math.abs(t.clientY - startY) > moveCancelY || Math.abs(t.clientX - startX) > moveCancelX) {
      finish(true);
    }
  };

  target.addEventListener('pointerup', onUp, { passive: true });
  target.addEventListener('pointerleave', onCancel, { passive: true });
  target.addEventListener('pointercancel', onCancel, { passive: true });
  target.addEventListener('lostpointercapture', onCancel, { passive: true });
  target.addEventListener('contextmenu', onCancel, { passive: true });
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('pointercancel', onCancel, { passive: true });
  window.addEventListener('blur', onCancel, { passive: true });

  state.cleanupListeners = () => {
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointerleave', onCancel);
    target.removeEventListener('pointercancel', onCancel);
    target.removeEventListener('lostpointercapture', onCancel);
    target.removeEventListener('contextmenu', onCancel);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('touchmove', onTouchMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('blur', onCancel);
  };

  activePressMap.set(target, state);
}

/**
 * Direct Lit template event handler: `@pointerdown=${m3ePress}`.
 */
export function m3ePress(e: PointerEvent): void {
  triggerM3EPress(e.currentTarget as HTMLElement | null, e);
}

/**
 * Imperative binder for non-Lit or ref-based elements. Returns a cleanup function.
 */
export function bindM3EPress(el: HTMLElement): () => void {
  const handler = (e: PointerEvent) => triggerM3EPress(el, e);
  el.addEventListener('pointerdown', handler, { passive: true });
  return () => {
    el.removeEventListener('pointerdown', handler);
    releaseM3EPress(el);
  };
}

const ghPulseTimers = new WeakMap<HTMLElement, number>();

/**
 * Pointerdown handler for `.m3e-gh-seg-btn`: anchors the radial tonal fill at
 * the exact tap coordinates (`--_gh-x`, `--_gh-y`) and triggers M3E press/ripple.
 */
export function onM3EGhSegPointerDown(e: PointerEvent): void {
  const btn = e.currentTarget as HTMLElement | null;
  if (!btn || e.button !== 0) return;
  const rect = btn.getBoundingClientRect();
  btn.style.setProperty('--_gh-x', `${Math.round(e.clientX - rect.left)}px`);
  btn.style.setProperty('--_gh-y', `${Math.round(e.clientY - rect.top)}px`);
  triggerHaptic('selection');
  triggerM3EPress(btn, e);
}

/**
 * Brief visual confirmation pulse for stateless `.m3e-gh-seg-btn` actions
 * (e.g. IR commands without state feedback). Fades cleanly after `durationMs`.
 */
export function pulseM3EGhSeg(btn: HTMLElement | null, durationMs = 650): void {
  if (!btn) return;
  const group = btn.closest('.m3e-gh-segmented');
  if (group) {
    group.querySelectorAll('.m3e-gh-seg-btn.is-pulsing').forEach((node) => {
      const el = node as HTMLElement;
      const t = ghPulseTimers.get(el);
      if (t !== undefined) {
        window.clearTimeout(t);
        ghPulseTimers.delete(el);
      }
      el.classList.remove('is-pulsing');
    });
  }
  btn.classList.add('is-pulsing');
  const prev = ghPulseTimers.get(btn);
  if (prev !== undefined) window.clearTimeout(prev);
  const timer = window.setTimeout(() => {
    btn.classList.remove('is-pulsing');
    ghPulseTimers.delete(btn);
  }, durationMs);
  ghPulseTimers.set(btn, timer);
}
