export type HapticType =
  | 'selection'
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'warning'
  | 'failure';

const VIBRATE_PATTERNS: Record<HapticType, number | number[]> = {
  selection: 8,
  light: 12,
  medium: 22,
  heavy: 35,
  success: [12, 45, 18],
  warning: [20, 40, 20],
  failure: [25, 35, 25, 35, 25],
};

const lastHapticAt = new Map<HapticType, number>();

function isInCompanionApp(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    externalApp?: unknown;
    webkit?: { messageHandlers?: { haptic?: unknown } };
  };
  return Boolean(w.externalApp || w.webkit?.messageHandlers?.haptic);
}

/**
 * Triggers native Home Assistant haptic feedback with optional throttling
 * and a calibrated Web Vibration fallback outside the Companion App.
 */
export function triggerHaptic(type: HapticType, options?: { throttleMs?: number }): void {
  if (typeof window === 'undefined') return;

  const throttleMs = options?.throttleMs ?? 0;
  if (throttleMs > 0) {
    const now = performance.now();
    const prev = lastHapticAt.get(type) ?? 0;
    if (now - prev < throttleMs) return;
    lastHapticAt.set(type, now);
  }

  try {
    window.dispatchEvent(new CustomEvent<HapticType>('haptic', { detail: type }));
  } catch {
    // ignore dispatch errors in non-browser environments
  }

  if (isInCompanionApp()) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  try {
    navigator.vibrate?.(VIBRATE_PATTERNS[type]);
  } catch {
    // ignore vibration errors
  }
}
