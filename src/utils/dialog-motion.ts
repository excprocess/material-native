/**
 * Shared Material 3 Expressive dialog open / close Web Animations and universal
 * modal lifecycle manager.
 *
 * Prevents zombie `<dialog open>` overlays and stale card state across:
 * - Android / browser System Back (`popstate` capture + per-dialog history sentinel)
 * - Chromium CloseWatcher native `<dialog>` `'close'` events
 * - Home Assistant view navigation (`location-changed`) and element unmount (`disconnectedCallback`)
 */

import { acquireDialogWheelLock, releaseDialogWheelLock } from './scroll-lock';

const M3_EMPHASIZED_DECEL = 'cubic-bezier(0.05, 0.7, 0.1, 1.0)';
const M3_EMPHASIZED_ACCEL = 'cubic-bezier(0.3, 0.0, 0.8, 0.15)';
const HISTORY_KEY = '__m3eDialogId';

interface ActiveDialogEntry {
  id: number;
  dialog: HTMLDialogElement;
  surface: HTMLElement | null;
  originRect: DOMRect | null;
  originPath: string;
  pushedHistory: boolean;
  historyPopped: boolean;
  isFullscreenSheet: boolean;
  resizeObserver?: ResizeObserver;
  onRequestClose: () => void;
  onForceReset: () => void;
  closeListener: () => void;
  ghostClickGuard: (e: MouseEvent) => void;
  backdropPointerDownGuard: (e: PointerEvent) => void;
  backdropPointerCancelGuard: () => void;
}

interface ActiveSubSheetEntry {
  id: number;
  pushedHistory: boolean;
  historyPopped: boolean;
  onRequestClose: () => void;
}

const activeDialogs: ActiveDialogEntry[] = [];
const activeSubSheets: ActiveSubSheetEntry[] = [];
let dialogSeq = 0;
let ignoreNextPopState = 0;
let ignorePopResetTimer: number | null = null;
let listenersInstalled = false;
let lastInteractionRect: DOMRect | null = null;
let lastInteractionAt = 0;

function clampOriginOffset(v: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, v));
}

function getEffectiveOriginRect(explicit?: DOMRect | null): DOMRect | null {
  if (explicit && explicit.width > 0 && explicit.height > 0) return explicit;
  if (lastInteractionRect && performance.now() - lastInteractionAt < 650) {
    return lastInteractionRect;
  }
  return null;
}

function computeSpatialDelta(
  originRect: DOMRect | null,
  target: HTMLElement,
): { dx: number; dy: number } | null {
  if (!originRect || originRect.width <= 0 || originRect.height <= 0) return null;
  const tr = target.getBoundingClientRect();
  if (tr.width <= 0 || tr.height <= 0) return null;
  const ox = originRect.left + originRect.width / 2;
  const oy = originRect.top + originRect.height / 2;
  const tx = tr.left + tr.width / 2;
  const ty = tr.top + tr.height / 2;
  return {
    dx: Math.round(clampOriginOffset((ox - tx) * 0.55, 260)),
    dy: Math.round(clampOriginOffset((oy - ty) * 0.55, 200)),
  };
}

let statusBarTinted = false;
let appliedStatusBarHex: string | null = null;
let savedMetaThemeColor: string | null = null;
let savedAppHeaderBg: string | null = null;

function cssColorToHex(color: string): string | null {
  const trimmed = color.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const m = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return null;
  const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}

function notifyExternalThemeUpdate(): void {
  try {
    const w = window as unknown as {
      externalApp?: { externalBus?: (msg: string) => void };
      webkit?: { messageHandlers?: { externalBus?: { postMessage?: (msg: unknown) => void } } };
    };
    if (typeof w.externalApp?.externalBus === 'function') {
      w.externalApp.externalBus(JSON.stringify({ type: 'theme-update' }));
    } else if (typeof w.webkit?.messageHandlers?.externalBus?.postMessage === 'function') {
      w.webkit.messageHandlers.externalBus.postMessage({ type: 'theme-update' });
    }
  } catch {
    // ignore external bus errors outside Companion App
  }
}

function syncStatusBarTheme(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  let targetHex: string | null = null;
  for (let i = activeDialogs.length - 1; i >= 0; i--) {
    const entry = activeDialogs[i];
    if (entry.isFullscreenSheet && entry.surface && entry.dialog.open) {
      try {
        targetHex = cssColorToHex(getComputedStyle(entry.surface).backgroundColor);
      } catch {
        targetHex = null;
      }
      if (targetHex) break;
    }
  }

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

  if (targetHex) {
    if (!statusBarTinted) {
      savedMetaThemeColor = meta?.getAttribute('content') ?? null;
      savedAppHeaderBg = document.documentElement.style.getPropertyValue(
        '--app-header-background-color',
      );
      statusBarTinted = true;
    }
    if (appliedStatusBarHex === targetHex) return;
    appliedStatusBarHex = targetHex;
    if (meta) meta.setAttribute('content', targetHex);
    document.documentElement.style.setProperty('--app-header-background-color', targetHex);
    notifyExternalThemeUpdate();
  } else if (statusBarTinted) {
    statusBarTinted = false;
    appliedStatusBarHex = null;
    if (meta && savedMetaThemeColor !== null) {
      meta.setAttribute('content', savedMetaThemeColor);
    }
    if (savedAppHeaderBg) {
      document.documentElement.style.setProperty('--app-header-background-color', savedAppHeaderBg);
    } else {
      document.documentElement.style.removeProperty('--app-header-background-color');
    }
    savedMetaThemeColor = null;
    savedAppHeaderBg = null;
    notifyExternalThemeUpdate();
  }
}

function syncRuntimeSafeTop(dialog: HTMLDialogElement, isFull: boolean): void {
  if (typeof window === 'undefined' || !isFull) return;
  const isMobile = window.matchMedia('(max-width: 600px)').matches;
  if (!isMobile) return;
  let safePx = 0;
  try {
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue('--safe-area-inset-top')
      .trim();
    const parsed = parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) safePx = parsed;
  } catch {
    // ignore
  }
  if (safePx <= 0) {
    try {
      const ha = document.querySelector('home-assistant');
      const main = ha?.shadowRoot?.querySelector('home-assistant-main') as HTMLElement | null;
      const top = main?.getBoundingClientRect().top ?? 0;
      if (top > 0) safePx = top;
    } catch {
      // ignore
    }
  }
  if (safePx <= 0) {
    const isAndroidCompanion = Boolean((window as unknown as { externalApp?: unknown }).externalApp);
    if (isAndroidCompanion) safePx = 36;
  }
  if (safePx > 0) {
    dialog.style.setProperty('--m3e-runtime-safe-top', `${Math.round(safePx)}px`);
  }
}

function updateEntryFullscreenState(entry: ActiveDialogEntry): void {
  if (typeof window === 'undefined' || !entry.surface) return;
  // Draggable sheets are owned exclusively by SheetDetentController (zero discrete ResizeObserver toggles).
  if (entry.surface.classList.contains('is-draggable')) return;
  const isMobile = window.matchMedia('(max-width: 600px)').matches;
  const explicitFull = entry.dialog.classList.contains('is-fullscreen');
  let isFull = explicitFull;
  if (!isFull && isMobile && entry.dialog.open && entry.dialog.isConnected) {
    const rect = entry.surface.getBoundingClientRect();
    const vh = Math.min(
      window.innerHeight,
      document.documentElement.clientHeight || window.innerHeight,
    );
    isFull = rect.height >= vh - 2 && vh > 0;
  }
  if (isFull) syncRuntimeSafeTop(entry.dialog, true);
  if (entry.isFullscreenSheet !== isFull) {
    entry.isFullscreenSheet = isFull;
    entry.dialog.classList.toggle('is-fullscreen-sheet', isFull);
    entry.dialog.toggleAttribute('data-fullscreen-sheet', isFull);
    syncStatusBarTheme();
  }
}

function scheduleIgnorePopReset(): void {
  if (ignorePopResetTimer !== null) {
    window.clearTimeout(ignorePopResetTimer);
  }
  ignorePopResetTimer = window.setTimeout(() => {
    ignoreNextPopState = 0;
    ignorePopResetTimer = null;
  }, 500);
}

function getHistoryDialogId(): number | undefined {
  try {
    const st = window.history.state as Record<string, unknown> | null;
    const raw = st?.[HISTORY_KEY];
    return typeof raw === 'number' ? raw : undefined;
  } catch {
    return undefined;
  }
}

function stripHistorySentinel(dialogId: number): void {
  try {
    if (getHistoryDialogId() !== dialogId) return;
    const st = window.history.state;
    if (st && typeof st === 'object') {
      const rest = { ...(st as Record<string, unknown>) };
      delete rest[HISTORY_KEY];
      window.history.replaceState(
        Object.keys(rest).length > 0 ? rest : null,
        '',
        window.location.href,
      );
    } else {
      window.history.replaceState(null, '', window.location.href);
    }
  } catch {
    // ignore history errors
  }
}

function popEntryByDialog(dialog: HTMLDialogElement): ActiveDialogEntry | undefined {
  const idx = activeDialogs.findIndex((e) => e.dialog === dialog);
  if (idx === -1) return undefined;
  const [entry] = activeDialogs.splice(idx, 1);
  dialog.removeEventListener('close', entry.closeListener);
  dialog.removeEventListener('click', entry.ghostClickGuard, true);
  dialog.removeEventListener('pointerdown', entry.backdropPointerDownGuard, true);
  dialog.removeEventListener('pointercancel', entry.backdropPointerCancelGuard, true);
  entry.resizeObserver?.disconnect();
  entry.resizeObserver = undefined;
  dialog.classList.remove('is-fullscreen-sheet');
  dialog.removeAttribute('data-fullscreen-sheet');
  releaseDialogWheelLock(dialog);
  syncStatusBarTheme();
  return entry;
}

function isDialogTrulyModal(dialog: HTMLDialogElement): boolean {
  if (!dialog.open) return false;
  try {
    return dialog.matches(':modal');
  } catch {
    return dialog.open;
  }
}

function installGlobalDialogListeners(): void {
  if (listenersInstalled || typeof window === 'undefined') return;
  listenersInstalled = true;

  const captureOrigin = (ev: Event) => {
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
    for (const node of path) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.closest?.('dialog.m3e-dialog')) return;
      if (
        node.matches?.('ha-card, .tile-card, .card, .thermostat-card, .status-card, button, [role="button"]') ||
        node.tagName.startsWith('M3E-')
      ) {
        const r = node.getBoundingClientRect();
        if (r.width >= 24 && r.height >= 24 && r.width < window.innerWidth * 0.9) {
          lastInteractionRect = r;
          lastInteractionAt = performance.now();
          return;
        }
      }
    }
  };
  window.addEventListener('pointerdown', captureOrigin, { capture: true, passive: true });
  window.addEventListener('click', captureOrigin, { capture: true, passive: true });

  window.addEventListener(
    'popstate',
    (ev: PopStateEvent) => {
      if (ignoreNextPopState > 0) {
        ignoreNextPopState--;
        if (ignoreNextPopState <= 0 && ignorePopResetTimer !== null) {
          window.clearTimeout(ignorePopResetTimer);
          ignorePopResetTimer = null;
        }
        ev.stopImmediatePropagation();
        ev.stopPropagation();
        return;
      }

      const curId = getHistoryDialogId();

      // 1. Sub-sheets take LIFO priority: System Back closes ONLY the topmost sub-popup
      //    and returns to its parent modal dialog instead of closing the whole stack.
      const topSub = activeSubSheets[activeSubSheets.length - 1];
      if (topSub && topSub.pushedHistory && curId !== topSub.id) {
        topSub.historyPopped = true;
        activeSubSheets.pop();
        ev.stopImmediatePropagation();
        ev.stopPropagation();
        topSub.onRequestClose();
        return;
      }

      const top = activeDialogs[activeDialogs.length - 1];
      if (!top) return;

      if (top.pushedHistory && curId !== top.id) {
        top.historyPopped = true;
        ev.stopImmediatePropagation();
        ev.stopPropagation();
        if (!top.dialog.isConnected) {
          forceCloseDialog(top.dialog, top.surface, top.onForceReset);
        } else {
          top.onRequestClose();
        }
        return;
      }

      const curPath = window.location.pathname + window.location.search;
      const toClose = activeDialogs.filter((e) => e.originPath !== curPath);
      for (const entry of toClose) {
        forceCloseDialog(entry.dialog, entry.surface, entry.onForceReset);
      }
    },
    true,
  );

  window.addEventListener(
    'location-changed',
    () => {
      const curPath = window.location.pathname + window.location.search;
      const toClose = activeDialogs.filter((e) => e.originPath !== curPath);
      for (const entry of toClose) {
        forceCloseDialog(entry.dialog, entry.surface, entry.onForceReset);
      }
    },
    true,
  );
}

function getMotionTarget(
  dialog: HTMLDialogElement | null | undefined,
  surface: HTMLElement | null | undefined,
  isMobile: boolean,
  isSideSheet: boolean,
): HTMLElement | null {
  if (!surface) return null;
  if (!isMobile && !isSideSheet && dialog) {
    const stage = dialog.querySelector('.m3e-dialog-stage') as HTMLElement | null;
    if (stage) return stage;
  }
  return surface;
}

export function animateDialogOpen(
  surface: HTMLElement | undefined | null,
  originRect?: DOMRect | null,
): void {
  if (!surface) return;
  const dialog = surface.closest('dialog');
  dialog?.classList.remove('is-closing');
  surface.style.pointerEvents = '';
  surface.style.transform = '';
  surface.style.transition = '';

  const isMobile = window.matchMedia('(max-width: 600px)').matches;
  const isSideSheet =
    !isMobile &&
    Boolean(dialog?.classList.contains('is-side-sheet')) &&
    !dialog?.classList.contains('is-fullscreen');
  const target = getMotionTarget(dialog, surface, isMobile, isSideSheet) ?? surface;

  const backdropEl = dialog?.querySelector('.m3e-dialog-backdrop') as HTMLElement | null;

  for (const el of [dialog, backdropEl, target, surface]) {
    if (!el || typeof el.getAnimations !== 'function') continue;
    for (const a of el.getAnimations()) {
      a.cancel();
    }
  }

  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  if (isSideSheet) {
    surface.animate(
      [
        { transform: 'translate3d(100%, 0, 0)' },
        { transform: 'translate3d(0, 0, 0)' },
      ],
      {
        duration: 300,
        easing: M3_EMPHASIZED_DECEL,
      },
    );
    return;
  }

  const isFullscreen = Boolean(dialog?.classList.contains('is-fullscreen'));

  if (!isFullscreen && backdropEl && typeof backdropEl.animate === 'function') {
    backdropEl.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: isMobile ? 260 : 240,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    });
  }

  const spatial =
    !isMobile && !isFullscreen ? computeSpatialDelta(getEffectiveOriginRect(originRect), target) : null;

  target.animate(
    isMobile
      ? [
          { transform: 'translate3d(0, 100%, 0)' },
          { transform: 'translate3d(0, 0, 0)' },
        ]
      : isFullscreen
        ? [
            { opacity: 0 },
            { opacity: 1 },
          ]
        : spatial
          ? [
              { transform: `translate3d(${spatial.dx}px, ${spatial.dy}px, 0) scale(0.86)`, opacity: 0 },
              { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
            ]
          : [
              { transform: 'translate3d(0, 8px, 0) scale(0.95)', opacity: 0 },
              { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
            ],
    {
      duration: isMobile ? 260 : 240,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    },
  );
}

export interface CloseModalDialogOptions {
  fromY?: number;
}

export function animateDialogClose(
  dialog: HTMLDialogElement | undefined | null,
  surface: HTMLElement | undefined | null,
  onDone: () => void,
  options?: CloseModalDialogOptions,
): void {
  if (!dialog || !dialog.open) {
    dialog?.removeAttribute('open');
    onDone();
    return;
  }

  if (dialog.classList.contains('is-closing')) {
    return;
  }

  if (!surface) {
    try {
      dialog.close();
    } catch {
      // ignore
    }
    dialog.removeAttribute('open');
    onDone();
    return;
  }

  dialog.classList.add('is-closing');
  dialog.style.pointerEvents = 'none';
  surface.style.pointerEvents = 'none';

  const isMobile = window.matchMedia('(max-width: 600px)').matches;
  const isSideSheet =
    !isMobile &&
    dialog.classList.contains('is-side-sheet') &&
    !dialog.classList.contains('is-fullscreen');
  const stage = !isMobile && !isSideSheet
    ? (dialog.querySelector('.m3e-dialog-stage') as HTMLElement | null)
    : null;
  const hasLegacySidePane = !isMobile && !stage && dialog.classList.contains('has-side-pane');
  const target: HTMLElement = stage ?? (hasLegacySidePane ? dialog : surface);

  const backdropEl = dialog.querySelector('.m3e-dialog-backdrop') as HTMLElement | null;

  // Read current backdrop opacity BEFORE cancelling any active animations or drag styles,
  // so swipe-to-dismiss never flashes dark back up to opacity 1 on release.
  let startBackdropOpacity = 1;
  if (backdropEl) {
    const parsedOp = parseFloat(window.getComputedStyle(backdropEl).opacity);
    if (Number.isFinite(parsedOp)) {
      startBackdropOpacity = Math.max(0, Math.min(1, parsedOp));
    }
  }

  for (const el of [dialog, backdropEl, stage, surface]) {
    if (!el || typeof el.getAnimations !== 'function') continue;
    for (const a of el.getAnimations()) {
      a.cancel();
    }
  }

  let startY = 0;
  if (isMobile && !isSideSheet) {
    if (typeof options?.fromY === 'number' && options.fromY > 0) {
      startY = options.fromY;
    } else {
      try {
        const tf = window.getComputedStyle(surface).transform;
        if (tf && tf !== 'none') {
          const m = new DOMMatrix(tf);
          if (m.m42 > 0) startY = m.m42;
        }
      } catch {
        // ignore invalid transform
      }
    }
  }

  const surfaceH = Math.max(1, surface.getBoundingClientRect().height || 360);
  const mobileDuration =
    startY > 0 ? Math.max(110, Math.round(220 * (1 - Math.min(startY / surfaceH, 0.9)))) : 220;

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion) {
    if (dialog.open) {
      try {
        dialog.close();
      } catch {
        // ignore
      }
    }
    dialog.removeAttribute('open');
    dialog.classList.remove('is-closing');
    dialog.style.pointerEvents = '';
    surface.style.pointerEvents = '';
    surface.style.transform = '';
    surface.style.transition = '';
    onDone();
    return;
  }

  const isFullscreen = dialog.classList.contains('is-fullscreen');
  const closeDuration = isSideSheet ? 220 : isMobile ? mobileDuration : 200;

  let backdropAnim: Animation | null = null;
  if (!isFullscreen && backdropEl && typeof backdropEl.animate === 'function') {
    if (startBackdropOpacity <= 0.02) {
      backdropEl.style.opacity = '0';
    } else {
      backdropAnim = backdropEl.animate([{ opacity: startBackdropOpacity }, { opacity: 0 }], {
        duration: closeDuration,
        easing: M3_EMPHASIZED_ACCEL,
        fill: 'forwards',
      });
    }
  }

  const activeEntry = activeDialogs.find((e) => e.dialog === dialog);
  const closeSpatial =
    !isMobile && !isFullscreen && !isSideSheet
      ? computeSpatialDelta(activeEntry?.originRect ?? null, target)
      : null;

  const anim = target.animate(
    isSideSheet
      ? [
          { transform: 'translate3d(0, 0, 0)' },
          { transform: 'translate3d(100%, 0, 0)' },
        ]
      : isMobile
        ? [
            { transform: `translate3d(0, ${startY}px, 0)` },
            { transform: 'translate3d(0, 100%, 0)' },
          ]
        : isFullscreen
          ? [
              { opacity: 1 },
              { opacity: 0 },
            ]
          : closeSpatial
            ? [
                { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
                {
                  transform: `translate3d(${Math.round(closeSpatial.dx * 0.35)}px, ${Math.round(closeSpatial.dy * 0.35)}px, 0) scale(0.90)`,
                  opacity: 0,
                },
              ]
            : [
                { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
                { transform: 'translate3d(0, 8px, 0) scale(0.95)', opacity: 0 },
              ],
    {
      duration: closeDuration,
      easing: M3_EMPHASIZED_ACCEL,
      fill: 'forwards',
    },
  );

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (dialog.open) {
      try {
        dialog.close();
      } catch {
        // ignore
      }
    }
    dialog.removeAttribute('open');
    dialog.classList.remove('is-closing');
    dialog.style.pointerEvents = '';
    surface.style.pointerEvents = '';
    surface.style.transform = '';
    surface.style.transition = '';
    if (backdropEl) {
      backdropEl.style.opacity = '';
      backdropEl.style.transition = '';
    }
    backdropAnim?.cancel();
    anim.cancel();
    onDone();
  };

  anim.onfinish = finish;
  anim.oncancel = finish;
}

export interface OpenModalDialogOptions {
  originRect?: DOMRect | null;
  pushHistory?: boolean;
  onRequestClose: () => void;
  onForceReset: () => void;
}

/**
 * Opens `<dialog>` modally, self-healing any non-modal zombie `open` attribute,
 * registers a LIFO history sentinel so System Back closes the dialog instead of
 * leaving the view, and attaches a native `'close'` safety listener.
 */
export function openModalDialog(
  dialog: HTMLDialogElement | undefined | null,
  surface: HTMLElement | undefined | null,
  options: OpenModalDialogOptions,
): void {
  if (!dialog || !dialog.isConnected) return;
  installGlobalDialogListeners();

  // Clean up any prior registration on this element
  popEntryByDialog(dialog);

  // Self-heal non-modal zombie `<dialog open>` state
  if (dialog.hasAttribute('open') && !isDialogTrulyModal(dialog)) {
    try {
      dialog.close();
    } catch {
      // ignore
    }
    dialog.removeAttribute('open');
  }

  if (!dialog.open) {
    dialog.showModal();
  }

  const id = ++dialogSeq;
  const shouldPush = options.pushHistory !== false;
  let pushedHistory = false;

  if (shouldPush) {
    try {
      const base =
        window.history.state && typeof window.history.state === 'object'
          ? (window.history.state as Record<string, unknown>)
          : {};
      window.history.pushState({ ...base, [HISTORY_KEY]: id }, '', window.location.href);
      pushedHistory = true;
    } catch {
      pushedHistory = false;
    }
  }

  const openedAt = performance.now();
  let backdropPressStarted = false;
  const closeListener = () => {
    forceCloseDialog(dialog, surface, options.onForceReset);
  };
  const backdropPointerDownGuard = (e: PointerEvent) => {
    backdropPressStarted = e.target === dialog && e.composedPath()[0] === dialog;
  };
  const backdropPointerCancelGuard = () => {
    backdropPressStarted = false;
  };
  const ghostClickGuard = (e: MouseEvent) => {
    if (e.target === dialog) {
      if (performance.now() - openedAt < 320 || !backdropPressStarted) {
        backdropPressStarted = false;
        e.stopImmediatePropagation();
        e.preventDefault();
        return;
      }
      backdropPressStarted = false;
    } else {
      backdropPressStarted = false;
    }
  };

  const resolvedOrigin = getEffectiveOriginRect(options.originRect);
  const entry: ActiveDialogEntry = {
    id,
    dialog,
    surface: surface ?? null,
    originRect: resolvedOrigin,
    originPath: window.location.pathname + window.location.search,
    pushedHistory,
    historyPopped: false,
    isFullscreenSheet: false,
    onRequestClose: options.onRequestClose,
    onForceReset: options.onForceReset,
    closeListener,
    ghostClickGuard,
    backdropPointerDownGuard,
    backdropPointerCancelGuard,
  };

  if (
    dialog.classList.contains('is-fullscreen') ||
    dialog.classList.contains('is-fullscreen-sheet') ||
    dialog.classList.contains('is-mobile-fullscreen')
  ) {
    syncRuntimeSafeTop(dialog, true);
  }
  activeDialogs.push(entry);
  acquireDialogWheelLock(dialog);
  dialog.addEventListener('close', closeListener);
  dialog.addEventListener('pointerdown', backdropPointerDownGuard, true);
  dialog.addEventListener('pointercancel', backdropPointerCancelGuard, true);
  dialog.addEventListener('click', ghostClickGuard, true);
  animateDialogOpen(surface, resolvedOrigin);

  if (surface && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      updateEntryFullscreenState(entry);
    });
    ro.observe(surface);
    entry.resizeObserver = ro;
  }
  window.requestAnimationFrame(() => updateEntryFullscreenState(entry));
}

/**
 * Closes a modal `<dialog>` with M3 exit motion and cleans up its history sentinel.
 */
export function closeModalDialog(
  dialog: HTMLDialogElement | undefined | null,
  surface: HTMLElement | undefined | null,
  onDone: () => void,
  options?: CloseModalDialogOptions,
): void {
  const entry = dialog ? popEntryByDialog(dialog) : undefined;

  if (entry?.pushedHistory && !entry.historyPopped && getHistoryDialogId() === entry.id) {
    ignoreNextPopState++;
    scheduleIgnorePopReset();
    try {
      window.history.back();
    } catch {
      // fallback to synchronous replace if back fails
      stripHistorySentinel(entry.id);
    }
  }

  animateDialogClose(dialog, surface, onDone, options);
}

/**
 * Immediately & synchronously tears down a `<dialog>` and clears card state without
 * animation or async `history.back()`. Safe for `disconnectedCallback`, route changes,
 * and transitions into native HA `hass-more-info`.
 */
export function forceCloseDialog(
  dialog: HTMLDialogElement | undefined | null,
  surface: HTMLElement | undefined | null,
  onReset?: () => void,
): void {
  const entry = dialog ? popEntryByDialog(dialog) : undefined;

  if (entry?.pushedHistory && !entry.historyPopped) {
    stripHistorySentinel(entry.id);
  }

  if (surface) {
    for (const a of surface.getAnimations()) {
      a.cancel();
    }
    surface.style.pointerEvents = '';
    surface.style.transform = '';
    surface.style.transition = '';
  }

  if (dialog) {
    dialog.classList.remove('is-closing');
    if (dialog.open) {
      try {
        dialog.close();
      } catch {
        // ignore
      }
    }
    dialog.removeAttribute('open');
  }

  onReset?.();
}

/**
 * Safely hands off from an open M3E `<dialog>` to a native Home Assistant dialog
 * (e.g. `hass-more-info`). Synchronously tears down our `<dialog>` and any active
 * sub-sheets via `replaceState` (never `window.history.back()`), then defers
 * `dispatchNative()` to `requestAnimationFrame` so Chromium's `CloseWatcher` and
 * Home Assistant's `makeDialogManager` history stack settle cleanly without closing both.
 */
export function handoffToNativeDialog(
  dialog: HTMLDialogElement | undefined | null,
  surface: HTMLElement | undefined | null,
  onReset: (() => void) | undefined,
  dispatchNative: () => void,
): void {
  while (activeSubSheets.length > 0) {
    const sub = activeSubSheets.pop();
    if (sub?.pushedHistory && !sub.historyPopped) {
      stripHistorySentinel(sub.id);
    }
  }
  forceCloseDialog(dialog, surface, onReset);
  window.requestAnimationFrame(() => {
    dispatchNative();
  });
}

/**
 * Registers an inline sub-popup / bottom sheet on the LIFO System Back stack so
 * Android/Companion Back closes ONLY the sub-popup and returns to the parent dialog.
 */
export function pushSubSheet(onRequestClose: () => void): number {
  installGlobalDialogListeners();
  const id = ++dialogSeq;
  let pushedHistory = false;
  try {
    const base =
      window.history.state && typeof window.history.state === 'object'
        ? (window.history.state as Record<string, unknown>)
        : {};
    window.history.pushState({ ...base, [HISTORY_KEY]: id }, '', window.location.href);
    pushedHistory = true;
  } catch {
    pushedHistory = false;
  }
  activeSubSheets.push({
    id,
    pushedHistory,
    historyPopped: false,
    onRequestClose,
  });
  return id;
}

/**
 * Pops a sub-popup's Back-stack entry when closed via UI (backdrop tap, close button,
 * or option selection), cleanly rewinding its history sentinel if still active.
 */
export function popSubSheet(token: number | null | undefined): void {
  if (token == null) return;
  const idx = activeSubSheets.findIndex((e) => e.id === token);
  if (idx === -1) return;
  const [entry] = activeSubSheets.splice(idx, 1);
  if (entry.pushedHistory && !entry.historyPopped && getHistoryDialogId() === entry.id) {
    ignoreNextPopState++;
    scheduleIgnorePopReset();
    try {
      window.history.back();
    } catch {
      stripHistorySentinel(entry.id);
    }
  }
}

/**
 * Synchronously removes a sub-popup's Back-stack entry without calling `history.back()`.
 * Use inside `disconnectedCallback`, `forceCloseDialog`, or parent dialog teardown.
 */
export function clearSubSheet(token: number | null | undefined): void {
  if (token == null) return;
  const idx = activeSubSheets.findIndex((e) => e.id === token);
  if (idx === -1) return;
  const [entry] = activeSubSheets.splice(idx, 1);
  if (entry.pushedHistory && !entry.historyPopped) {
    stripHistorySentinel(entry.id);
  }
}

/**
 * Closes only the topmost active sub-sheet in LIFO order (e.g. on Escape).
 * Returns true if a sub-sheet was closed, false if the stack was empty.
 */
export function closeTopSubSheet(): boolean {
  const topSub = activeSubSheets[activeSubSheets.length - 1];
  if (!topSub) return false;
  activeSubSheets.pop();
  if (topSub.pushedHistory && !topSub.historyPopped && getHistoryDialogId() === topSub.id) {
    topSub.historyPopped = true;
    ignoreNextPopState++;
    scheduleIgnorePopReset();
    try {
      window.history.back();
    } catch {
      stripHistorySentinel(topSub.id);
    }
  }
  topSub.onRequestClose();
  return true;
}

/**
 * Animates a nested sub-sheet / sub-popup opening on mobile (< 768px).
 * On desktop (>= 768px) the Right Supporting Pane uses its unified horizontal CSS transition.
 */
export function animateSubSheetOpen(
  backdropEl?: HTMLElement | null,
  sheetEl?: HTMLElement | null,
): void {
  if (typeof window === 'undefined' || window.matchMedia('(min-width: 768px)').matches) return;
  if (backdropEl && typeof backdropEl.animate === 'function') {
    for (const a of backdropEl.getAnimations()) a.cancel();
    backdropEl.style.opacity = '';
    backdropEl.style.transition = '';
    backdropEl.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
      easing: 'cubic-bezier(0.2, 0, 0, 1)',
    });
  }
  if (sheetEl && typeof sheetEl.animate === 'function') {
    for (const a of sheetEl.getAnimations()) a.cancel();
    sheetEl.animate(
      [{ transform: 'translate3d(0, 100%, 0)' }, { transform: 'translate3d(0, 0, 0)' }],
      {
        duration: 320,
        easing: M3_EMPHASIZED_DECEL,
      },
    );
  }
}

/**
 * Animates a nested sub-sheet / sub-popup closing before unmounting Lit state.
 * - Mobile (< 768px): slides down from `fromY` (or current matrix `m42`) to `100%` and fades backdrop.
 * - Desktop (>= 768px): waits 220ms to sync with `.m3e-side-pane.is-closing` horizontal collapse.
 */
export function animateSubSheetClose(
  backdropEl: HTMLElement | undefined | null,
  sheetEl: HTMLElement | undefined | null,
  onDone: () => void,
  fromY?: number,
): void {
  if (typeof window === 'undefined') {
    onDone();
    return;
  }
  if (window.matchMedia('(min-width: 768px)').matches) {
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(onDone, reduced ? 0 : 280);
    return;
  }
  if (!sheetEl) {
    onDone();
    return;
  }

  let startY = 0;
  if (typeof fromY === 'number' && fromY > 0) {
    startY = fromY;
  } else {
    try {
      const tf = window.getComputedStyle(sheetEl).transform;
      if (tf && tf !== 'none') {
        const m = new DOMMatrix(tf);
        if (m.m42 > 0) startY = m.m42;
      }
    } catch {
      // ignore invalid transform
    }
  }

  const sheetH = Math.max(1, sheetEl.getBoundingClientRect().height || 360);
  if (startY >= sheetH - 4) {
    onDone();
    return;
  }

  const duration =
    startY > 0 ? Math.max(110, Math.round(220 * (1 - Math.min(startY / sheetH, 0.9)))) : 220;

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    sheetEl.style.transform = '';
    sheetEl.style.transition = '';
    if (backdropEl) {
      backdropEl.style.opacity = '';
      backdropEl.style.transition = '';
    }
    onDone();
  };

  if (typeof sheetEl.animate === 'function') {
    let startBackdropOpacity = 1;
    if (backdropEl) {
      const parsedOp = parseFloat(window.getComputedStyle(backdropEl).opacity);
      if (Number.isFinite(parsedOp)) startBackdropOpacity = Math.max(0, Math.min(1, parsedOp));
    }
    for (const a of sheetEl.getAnimations()) a.cancel();
    const anim = sheetEl.animate(
      [
        { transform: `translate3d(0, ${startY}px, 0)` },
        { transform: 'translate3d(0, 100%, 0)' },
      ],
      {
        duration,
        easing: M3_EMPHASIZED_ACCEL,
        fill: 'forwards',
      },
    );
    if (backdropEl && typeof backdropEl.animate === 'function') {
      for (const a of backdropEl.getAnimations()) a.cancel();
      backdropEl.animate([{ opacity: startBackdropOpacity }, { opacity: 0 }], {
        duration,
        easing: M3_EMPHASIZED_ACCEL,
        fill: 'forwards',
      });
    }
    anim.onfinish = finish;
    anim.oncancel = finish;
    window.setTimeout(finish, duration + 80);
  } else {
    window.setTimeout(finish, duration);
  }
}
