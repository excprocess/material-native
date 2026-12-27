/**
 * No-op retained for backward compatibility with callers.
 */
export function resetDialogTouch(_dialogEl?: HTMLDialogElement | null, _e?: TouchEvent): void {}

/**
 * Prevents touchmove events inside an open <dialog> from leaking through and
 * scrolling the Home Assistant dashboard behind it on Android/iOS WebView,
 * while leaving all genuinely scrollable Shadow DOM containers (and their
 * native `overscroll-behavior: contain` edge-clamping) completely untouched.
 */
export function guardDialogTouchMove(e: TouchEvent, dialogEl?: HTMLDialogElement | null): void {
  if (!dialogEl || !dialogEl.open) return;

  const path = e.composedPath();
  for (const node of path) {
    if (node === dialogEl) break;
    if (!(node instanceof HTMLElement)) continue;
    if (node.hasAttribute('data-dragging')) return;

    const style = window.getComputedStyle(node);
    const canScrollY =
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1;
    if (canScrollY) return;

    const canScrollX =
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      node.scrollWidth > node.clientWidth + 1;
    if (canScrollX) return;
  }

  if (e.cancelable) {
    e.preventDefault();
  }
}

const activeWheelDialogs: HTMLDialogElement[] = [];
let wheelListenerInstalled = false;
let savedDocOverflow: string | null = null;
let savedBodyOverflow: string | null = null;
let docOverflowLocked = false;

function lockDocumentScrollbar(): void {
  if (docOverflowLocked || typeof document === 'undefined') return;
  savedDocOverflow = document.documentElement.style.overflow;
  savedBodyOverflow = document.body?.style.overflow ?? '';
  document.documentElement.style.overflow = 'hidden';
  if (document.body) document.body.style.overflow = 'hidden';
  docOverflowLocked = true;
}

function unlockDocumentScrollbar(): void {
  if (!docOverflowLocked || typeof document === 'undefined') return;
  document.documentElement.style.overflow = savedDocOverflow ?? '';
  if (document.body) document.body.style.overflow = savedBodyOverflow ?? '';
  savedDocOverflow = null;
  savedBodyOverflow = null;
  docOverflowLocked = false;
}

function onWindowWheel(e: WheelEvent): void {
  // Prune disconnected or closed dialogs defensively
  for (let i = activeWheelDialogs.length - 1; i >= 0; i--) {
    const d = activeWheelDialogs[i];
    if (!d.isConnected || !d.open) {
      activeWheelDialogs.splice(i, 1);
    }
  }
  if (activeWheelDialogs.length === 0) {
    uninstallWheelLock();
    return;
  }

  const topDialog = activeWheelDialogs[activeWheelDialogs.length - 1];
  const path = e.composedPath();
  const dialogIdx = path.indexOf(topDialog);

  // Event originated outside the topmost modal dialog (or directly on the backdrop shell)
  if (dialogIdx <= 0) {
    if (e.cancelable) e.preventDefault();
    return;
  }

  const deltaY = e.deltaY;
  const deltaX = e.deltaX;
  const horizontalDominant = Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 0;

  for (let i = 0; i < dialogIdx; i++) {
    const node = path[i];
    if (!(node instanceof HTMLElement)) continue;
    const style = window.getComputedStyle(node);

    if (horizontalDominant) {
      const canScrollX =
        (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
        node.scrollWidth > node.clientWidth + 1;
      if (canScrollX) {
        if (deltaX > 0 && node.scrollLeft + node.clientWidth < node.scrollWidth - 1) return;
        if (deltaX < 0 && node.scrollLeft > 1) return;
      }
    } else if (deltaY !== 0) {
      const canScrollY =
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        node.scrollHeight > node.clientHeight + 1;
      if (canScrollY) {
        if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return;
        if (deltaY < 0 && node.scrollTop > 1) return;
      }
    }
  }

  // No scrollable ancestor in the wheel direction inside the dialog -> prevent scroll chaining to HA dashboard
  if (e.cancelable) {
    e.preventDefault();
  }
}

function uninstallWheelLock(): void {
  if (wheelListenerInstalled && typeof window !== 'undefined') {
    window.removeEventListener('wheel', onWindowWheel, true);
    wheelListenerInstalled = false;
  }
  unlockDocumentScrollbar();
}

/**
 * Registers an open modal `<dialog>` for desktop wheel scroll-locking.
 * Blocks wheel events on the backdrop and prevents scroll chaining to the
 * Home Assistant dashboard while allowing native wheel scroll inside any
 * scrollable Shadow DOM container within the dialog.
 */
export function acquireDialogWheelLock(dialogEl: HTMLDialogElement | null | undefined): void {
  if (!dialogEl || typeof window === 'undefined') return;
  const idx = activeWheelDialogs.indexOf(dialogEl);
  if (idx !== -1) activeWheelDialogs.splice(idx, 1);
  activeWheelDialogs.push(dialogEl);
  lockDocumentScrollbar();
  if (!wheelListenerInstalled) {
    window.addEventListener('wheel', onWindowWheel, { passive: false, capture: true });
    wheelListenerInstalled = true;
  }
}

/**
 * Releases the wheel scroll lock for a closed modal `<dialog>`.
 */
export function releaseDialogWheelLock(dialogEl: HTMLDialogElement | null | undefined): void {
  if (!dialogEl) return;
  const idx = activeWheelDialogs.indexOf(dialogEl);
  if (idx !== -1) activeWheelDialogs.splice(idx, 1);
  if (activeWheelDialogs.length === 0) {
    uninstallWheelLock();
  }
}
