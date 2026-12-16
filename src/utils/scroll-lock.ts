const lastTouchMap = new WeakMap<HTMLDialogElement, { id: number; y: number }>();

/**
 * Resets or initializes touch tracking for a dialog on `touchstart`/`touchend`/`touchcancel`
 * so a new swipe gesture never computes a stale `dy` against a previous gesture.
 */
export function resetDialogTouch(dialogEl?: HTMLDialogElement | null, e?: TouchEvent): void {
  if (!dialogEl) return;
  const touch = e?.touches?.[0];
  if (touch) {
    lastTouchMap.set(dialogEl, { id: touch.identifier, y: touch.clientY });
  } else {
    lastTouchMap.delete(dialogEl);
  }
}

/**
 * Prevents touchmove events inside an open <dialog> from leaking through and
 * scrolling the Home Assistant dashboard behind it on Android/iOS WebView,
 * while preserving scrolling inside genuinely overflowing Shadow DOM containers
 * (e.g. color swatch strip, scenes sheet, selector list, or tall popups).
 */
export function guardDialogTouchMove(e: TouchEvent, dialogEl?: HTMLDialogElement | null): void {
  if (!dialogEl || !dialogEl.open) return;

  const touch = e.touches[0];
  let dy = 0;
  let isFirstMove = true;
  if (touch) {
    const prev = lastTouchMap.get(dialogEl);
    if (prev && prev.id === touch.identifier) {
      dy = touch.clientY - prev.y;
      isFirstMove = false;
    }
    lastTouchMap.set(dialogEl, { id: touch.identifier, y: touch.clientY });
  }

  const path = e.composedPath();
  for (const node of path) {
    if (node === dialogEl) break;
    if (!(node instanceof HTMLElement)) continue;

    const style = window.getComputedStyle(node);
    const canScrollY =
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1;
    if (canScrollY) {
      if (isFirstMove || Math.abs(dy) < 0.5) {
        return;
      }
      const atTop = node.scrollTop <= 0;
      const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
      const pullingDown = dy > 0;
      const pullingUp = dy < 0;
      if ((pullingDown && !atTop) || (pullingUp && !atBottom)) {
        return;
      }
      continue;
    }

    const canScrollX =
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      node.scrollWidth > node.clientWidth + 1;
    if (canScrollX) {
      return;
    }
  }

  if (e.cancelable) {
    e.preventDefault();
  }
}
