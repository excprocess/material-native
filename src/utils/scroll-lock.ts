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
