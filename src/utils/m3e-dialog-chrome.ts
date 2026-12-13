import { html, type TemplateResult } from 'lit';
import { startSheetDrag } from './sheet-drag';

/**
 * Renders the standardized M3 Expressive bottom-sheet drag handle wired to
 * `startSheetDrag` (1:1 downward drag, velocity dismiss, keyboard accessible).
 * Requires `m3ePrimitivesStyles` (included in `m3eBaseStyles`).
 */
export function renderSheetHandle(
  ariaLabel: string,
  getSheetEl: (e: PointerEvent) => HTMLElement | null,
  onDismiss: () => void,
): TemplateResult {
  return html`
    <div
      class="m3e-sheet-handle-zone"
      role="button"
      tabindex="0"
      aria-label=${ariaLabel}
      @pointerdown=${(e: PointerEvent) => startSheetDrag(e, getSheetEl(e), onDismiss)}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onDismiss();
        }
      }}
    >
      <div class="m3e-sheet-handle" aria-hidden="true"></div>
    </div>
  `;
}

/**
 * Renders the standardized static M3 Expressive close `X` button (`.m3e-close-btn`).
 * Never animated on press; hover background only.
 */
export function renderCloseButton(
  ariaLabel: string,
  onClose: () => void,
  extraClass = '',
): TemplateResult {
  return html`
    <button
      type="button"
      class="m3e-close-btn ${extraClass}"
      aria-label=${ariaLabel}
      @click=${onClose}
    >
      <ha-icon icon="mdi:close"></ha-icon>
    </button>
  `;
}
