import { triggerHaptic } from './haptics';

/**
 * Shared interactive drag-handle controller for M3 Expressive selector & sub-menu bottom sheets.
 * Provides 1:1 downward drag-to-dismiss, subtle upward rubber-band resistance,
 * velocity/distance threshold dismissal, spring snap-back, and tap-to-dismiss.
 */
export interface SheetDragOptions {
  deadZonePx?: number;
  allowTapDismiss?: boolean;
  /** Optional sibling scrim element (must NOT be an ancestor of `sheetEl`). */
  backdropEl?: HTMLElement | null;
}

export function startSheetDrag(
  e: PointerEvent,
  sheetEl: HTMLElement | null,
  onDismiss: (dy?: number) => void,
  options: SheetDragOptions = {},
): void {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const handleEl = e.currentTarget as HTMLElement | null;
  if (!handleEl) return;

  const deadZonePx = options.deadZonePx ?? 6;
  const allowTapDismiss = options.allowTapDismiss ?? true;

  const startY = e.clientY;
  const startTime = performance.now();
  let lastDy = 0;
  let dragActivated = false;
  const candidateBackdrop =
    options.backdropEl ??
    (sheetEl?.previousElementSibling instanceof HTMLElement &&
    sheetEl.previousElementSibling.className.toString().includes('backdrop')
      ? sheetEl.previousElementSibling
      : null);
  // Never mutate opacity on an ancestor of sheetEl (keeps physical sheet 100% opaque during drag).
  const backdropEl =
    candidateBackdrop && sheetEl && !candidateBackdrop.contains(sheetEl)
      ? candidateBackdrop
      : null;
  const sheetH = sheetEl?.getBoundingClientRect().height || 360;

  const clearInlineStyles = () => {
    if (sheetEl) {
      sheetEl.style.transform = '';
      sheetEl.style.transition = '';
    }
    if (backdropEl) {
      backdropEl.style.opacity = '';
      backdropEl.style.transition = '';
    }
  };

  const onMove = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    const dy = ev.clientY - startY;
    lastDy = dy;
    if (!dragActivated) {
      if (Math.abs(dy) < deadZonePx) return;
      dragActivated = true;
      try {
        handleEl.setPointerCapture(e.pointerId);
      } catch {
        // ignore pointer capture errors in synthetic events
      }
      if (sheetEl) sheetEl.style.transition = 'none';
      if (backdropEl) backdropEl.style.transition = 'none';
    }
    if (!sheetEl) return;
    if (dy >= 0) {
      sheetEl.style.transform = `translate3d(0, ${dy}px, 0)`;
      if (backdropEl) {
        backdropEl.style.opacity = String(Math.max(0, 1 - dy / (sheetH * 0.85)));
      }
    } else {
      const damped = Math.max(-22, dy * 0.18);
      sheetEl.style.transform = `translate3d(0, ${damped}px, 0)`;
      if (backdropEl) {
        backdropEl.style.opacity = '1';
      }
    }
  };

  const onEnd = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onEnd);
    window.removeEventListener('pointercancel', onEnd);
    try {
      if (handleEl.hasPointerCapture(e.pointerId)) {
        handleEl.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const elapsed = Math.max(1, performance.now() - startTime);
    if (!dragActivated) {
      if (allowTapDismiss && ev.type === 'pointerup' && Math.abs(lastDy) < deadZonePx && elapsed < 260) {
        triggerHaptic('light');
        onDismiss(0);
      }
      return;
    }

    const velocity = lastDy / elapsed;
    const finalSheetH = sheetEl?.getBoundingClientRect().height || 360;
    const shouldDismiss =
      ev.type === 'pointerup' &&
      (lastDy > Math.min(100, finalSheetH * 0.26) || (lastDy > 28 && velocity > 0.45));

    if (shouldDismiss) {
      triggerHaptic('light');
      const isManagedSheetSurface = Boolean(
        sheetEl &&
          (sheetEl.classList.contains('m3e-dialog-surface') ||
            sheetEl.classList.contains('m3e-sub-sheet-surface') ||
            (sheetEl.classList.contains('dialog-surface') &&
              sheetEl.parentElement?.tagName === 'DIALOG')),
      );

      if (isManagedSheetSurface && sheetEl) {
        if (lastDy > 8) {
          // Keep inline transform intact so closeModalDialog / animateDialogClose starts at lastDy with zero flash
          sheetEl.style.transition = 'none';
          sheetEl.style.transform = `translate3d(0, ${lastDy}px, 0)`;
          onDismiss(lastDy);
        } else {
          clearInlineStyles();
          onDismiss(0);
        }
        return;
      }

      if (sheetEl && lastDy > 8) {
        const remaining = Math.max(0, sheetH - lastDy);
        const speed = Math.max(1.0, velocity);
        const duration = Math.max(120, Math.min(220, Math.round(remaining / speed)));
        // Lock off CSS close keyframes so the sheet continues smoothly from lastDy
        sheetEl.style.animation = 'none';
        sheetEl.style.transition = 'none';
        sheetEl.style.transform = `translate3d(0, ${lastDy}px, 0)`;

        let finished = false;
        const finishDismiss = () => {
          if (finished) return;
          finished = true;
          sheetEl.style.transform = `translate3d(0, ${sheetH}px, 0)`;
          if (backdropEl) {
            backdropEl.style.animation = 'none';
            backdropEl.style.opacity = '0';
          }
          onDismiss(lastDy);
          window.setTimeout(() => {
            clearInlineStyles();
            sheetEl.style.animation = '';
            if (backdropEl) {
              backdropEl.style.animation = '';
              backdropEl.style.opacity = '';
            }
          }, 360);
        };

        if (typeof sheetEl.animate === 'function') {
          const anim = sheetEl.animate(
            [
              { transform: `translate3d(0, ${lastDy}px, 0)` },
              { transform: `translate3d(0, ${sheetH}px, 0)` },
            ],
            {
              duration,
              easing: 'cubic-bezier(0.3, 0, 0.8, 1)',
              fill: 'forwards',
            },
          );
          if (backdropEl && typeof backdropEl.animate === 'function') {
            backdropEl.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration,
              easing: 'cubic-bezier(0.3, 0, 0.8, 1)',
              fill: 'forwards',
            });
          }
          anim.onfinish = () => {
            finishDismiss();
            anim.cancel();
          };
          window.setTimeout(finishDismiss, duration + 60);
        } else {
          sheetEl.style.transition = `transform ${duration}ms cubic-bezier(0.3, 0, 0.8, 1)`;
          sheetEl.style.transform = `translate3d(0, ${sheetH}px, 0)`;
          window.setTimeout(finishDismiss, duration);
        }
      } else {
        clearInlineStyles();
        onDismiss(0);
      }
    } else if (sheetEl) {
      sheetEl.style.transition = 'transform 320ms cubic-bezier(0.2, 0, 0, 1)';
      sheetEl.style.transform = 'translate3d(0, 0, 0)';
      if (backdropEl) {
        backdropEl.style.transition = 'opacity 320ms cubic-bezier(0.2, 0, 0, 1)';
        backdropEl.style.opacity = '1';
      }
      window.setTimeout(clearInlineStyles, 340);
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onEnd);
  window.addEventListener('pointercancel', onEnd);
}
