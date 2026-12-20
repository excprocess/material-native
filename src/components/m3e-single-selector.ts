import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3eSelectorStyles } from '../styles/m3e-primitives';
import { triggerHaptic } from '../utils/haptics';
import { m3ePress } from '../utils/m3e-press';

@customElement('m3e-single-selector')
export class M3ESingleSelector extends LitElement {
  @property({ type: String }) public label = '';
  @property({ type: String }) public value = '';
  @property({ type: String }) public icon = '';
  @property({ type: Boolean, reflect: true }) public disabled = false;

  public static styles = [
    m3eBaseStyles,
    m3eSelectorStyles,
    css`
      :host {
        display: block;
        width: 100%;
        min-width: 0;
      }
    `,
  ];

  private _onClick(): void {
    if (this.disabled) return;
    triggerHaptic('selection');
    this.dispatchEvent(
      new CustomEvent('m3e-open', {
        bubbles: false,
        composed: false,
      }),
    );
  }

  protected render() {
    const displayValue = this.value?.trim() || '—';
    return html`
      <button
        type="button"
        class="m3e-selector-trigger"
        ?disabled=${this.disabled}
        @pointerdown=${(e: PointerEvent) => {
          if (!this.disabled) m3ePress(e);
        }}
        @click=${this._onClick}
      >
        <span class="m3e-selector-left">
          ${this.icon
            ? html`<ha-icon class="m3e-selector-icon" .icon=${this.icon}></ha-icon>`
            : nothing}
          <span class="m3e-selector-text">
            <span class="m3e-selector-title">${this.label}</span>
            <span class="m3e-selector-value">${displayValue}</span>
          </span>
        </span>
        <ha-icon class="m3e-selector-chevron" icon="mdi:chevron-down"></ha-icon>
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-single-selector': M3ESingleSelector;
  }
}
