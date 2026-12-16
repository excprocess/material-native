import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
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
    css`
      :host {
        display: block;
        width: 100%;
      }

      .selector-pill {
        position: relative;
        overflow: hidden;
        width: 100%;
        min-height: 66px;
        padding: 12px 16px;
        border: 0;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        text-align: left;
        font-family: inherit;
        cursor: pointer;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .selector-pill:active:not(:disabled),
      .selector-pill.is-pressed:not(:disabled) {
        transform: scale(0.98);
      }

      .selector-pill:focus-visible {
        outline: 2px solid var(--md-sys-color-primary);
        outline-offset: 2px;
      }

      .selector-pill:disabled {
        opacity: 0.38;
        cursor: not-allowed;
      }

      .selector-left {
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        flex: 1 1 auto;
      }

      .selector-icon {
        --mdc-icon-size: 22px;
        color: var(--md-sys-color-on-surface-variant);
        flex-shrink: 0;
      }

      .selector-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
        gap: 2px;
      }

      .selector-title {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 18px;
        color: var(--md-sys-color-on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .selector-value {
        font-size: 14px;
        font-weight: 400;
        line-height: 20px;
        color: var(--md-sys-color-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .selector-chevron {
        position: relative;
        z-index: 1;
        --mdc-icon-size: 20px;
        color: var(--md-sys-color-on-surface-variant);
        flex-shrink: 0;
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
    return html`
      <button
        type="button"
        class="selector-pill"
        ?disabled=${this.disabled}
        @pointerdown=${(e: PointerEvent) => {
          if (!this.disabled) m3ePress(e);
        }}
        @click=${this._onClick}
      >
        <span class="selector-left">
          ${this.icon
            ? html`<ha-icon class="selector-icon" .icon=${this.icon}></ha-icon>`
            : nothing}
          <span class="selector-text">
            <span class="selector-title">${this.label}</span>
            ${this.value ? html`<span class="selector-value">${this.value}</span>` : nothing}
          </span>
        </span>
        <ha-icon class="selector-chevron" icon="mdi:chevron-down"></ha-icon>
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-single-selector': M3ESingleSelector;
  }
}
