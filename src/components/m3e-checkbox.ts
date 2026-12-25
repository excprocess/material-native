import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';

/**
 * Shared Material 3 Expressive animated checkbox primitive (`<m3e-checkbox>`).
 * Reused across Todo Card, Mealie Recipe Popup, and Mealie Cooking Mode.
 */
@customElement('m3e-checkbox')
export class M3ECheckbox extends LitElement {
  @property({ type: Boolean, reflect: true }) public checked = false;
  @property({ type: Boolean, reflect: true }) public disabled = false;
  @property({ type: String }) public label = '';

  private _toggle(e: Event): void {
    e.stopPropagation();
    if (this.disabled) return;
    const next = !this.checked;
    this.checked = next;
    triggerHaptic('selection');
    this.dispatchEvent(
      new CustomEvent<{ checked: boolean }>('m3e-change', {
        detail: { checked: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected render() {
    return html`
      <button
        type="button"
        class="cb-btn ${this.checked ? 'is-checked' : ''}"
        role="checkbox"
        aria-checked=${String(this.checked)}
        aria-label=${this.label || 'Toggle'}
        ?disabled=${this.disabled}
        @pointerdown=${m3ePress}
        @click=${this._toggle}
      >
        <span class="cb-box" aria-hidden="true">
          <svg class="cb-tick" viewBox="0 0 24 24">
            <path d="M5 12.5 L10 17.5 L19 7.5" />
          </svg>
        </span>
      </button>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .cb-btn {
        appearance: none;
        border: 0;
        background: transparent;
        padding: 0;
        margin: 0;
        width: var(--m3e-checkbox-hit, 36px);
        height: var(--m3e-checkbox-hit, 36px);
        border-radius: 9999px;
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      .cb-btn:disabled {
        opacity: 0.4;
        cursor: default;
        pointer-events: none;
      }

      .cb-btn:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #a8c7fa);
        outline-offset: 2px;
      }

      .cb-box {
        width: 22px;
        height: 22px;
        border-radius: 6px;
        border: 2px solid var(--md-sys-color-on-surface-variant, #c4c6d0);
        background: transparent;
        display: grid;
        place-items: center;
        box-sizing: border-box;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1),
          transform 260ms var(--m3e-spring-spatial-fast, cubic-bezier(0.34, 1.45, 0.64, 1)),
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cb-btn.is-checked .cb-box {
        background: var(--md-sys-color-primary, #a8c7fa);
        border-color: var(--md-sys-color-primary, #a8c7fa);
        border-radius: 8px;
        transform: scale(1.04);
      }

      .cb-tick {
        width: 15px;
        height: 15px;
        fill: none;
        stroke: var(--md-sys-color-on-primary, #062e6f);
        stroke-width: 2.8;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      .cb-tick path {
        stroke-dasharray: 24;
        stroke-dashoffset: 24;
        transition: stroke-dashoffset 220ms cubic-bezier(0.2, 0, 0, 1) 40ms;
      }

      .cb-btn.is-checked .cb-tick path {
        stroke-dashoffset: 0;
      }

      @media (prefers-reduced-motion: reduce) {
        .cb-box,
        .cb-tick path {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-checkbox': M3ECheckbox;
  }
}
