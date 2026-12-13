/**
 * Shared Material 3 Expressive Switch tap + 1:1 horizontal slide-to-toggle helper.
 *
 * Attach via `@pointerdown=${(e: PointerEvent) => onM3ESwitchPointerDown(e, isOn, (next) => ...)}`
 * on any `.m3e-switch` button. Do NOT pair with `m3ePress` (switches use a thumb-centered
 * 40×40px circular state layer, never a clipped track ripple).
 */
export function onM3ESwitchPointerDown(
  e: PointerEvent,
  currentChecked: boolean,
  onToggle: (nextChecked: boolean) => void,
): void {
  if (e.button !== 0) return;
  const el = e.currentTarget as HTMLButtonElement | null;
  if (!el || el.disabled) return;

  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // ignore pointer capture failures on synthetic events
  }

  el.classList.add('is-pressed');

  const startX = e.clientX;
  const baseX = currentChecked ? 20 : 0;
  let offset = baseX;
  let dragged = false;

  const cleanupClasses = (): void => {
    el.classList.remove('is-pressed', 'is-dragging', 'is-drag-on', 'is-drag-off');
    el.style.removeProperty('--_switch-x');
  };

  const onMove = (ev: PointerEvent): void => {
    if (ev.pointerId !== e.pointerId) return;
    const dx = ev.clientX - startX;
    if (!dragged && Math.abs(dx) > 3) {
      dragged = true;
      el.classList.add('is-dragging');
    }
    if (!dragged) return;
    offset = Math.max(0, Math.min(20, baseX + dx));
    el.style.setProperty('--_switch-x', `${offset}px`);
    el.classList.toggle('is-drag-on', offset >= 10);
    el.classList.toggle('is-drag-off', offset < 10);
  };

  const removeListeners = (): void => {
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onCancel);
  };

  const onUp = (ev: PointerEvent): void => {
    if (ev.pointerId !== e.pointerId) return;
    removeListeners();
    try {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    cleanupClasses();

    if (dragged) {
      const suppressClick = (clickEv: MouseEvent): void => {
        clickEv.preventDefault();
        clickEv.stopPropagation();
      };
      el.addEventListener('click', suppressClick, { capture: true, once: true });
      window.setTimeout(() => {
        el.removeEventListener('click', suppressClick, true);
      }, 60);

      const nextChecked = offset >= 10;
      if (nextChecked !== currentChecked) {
        onToggle(nextChecked);
      }
    }
  };

  const onCancel = (ev: PointerEvent): void => {
    if (ev.pointerId !== e.pointerId) return;
    removeListeners();
    cleanupClasses();
  };

  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onCancel);
}
