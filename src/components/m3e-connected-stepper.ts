import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePrimitivesStyles } from '../styles/m3e-primitives';
import { m3ePress } from '../utils/m3e-press';

/**
 * Shared Material 3 Expressive 3-Button Connected Stepper (`<m3e-connected-stepper>`).
 * Portainer-style connected pill group (`-` | center/reset/picker | `+`) with 2px gaps,
 * outer pill corners, inner 6px-8px corners, tonal M3E colors, and `m3ePress` spring morph.
 * Reused across Mealie Recipe, Mealie Cooking Mode, and `<m3e-date-nav>` (Camera / Find History).
 */
@customElement('m3e-connected-stepper')
export class M3EConnectedStepper extends LitElement {
  @property({ type: String }) public leftIcon = 'mdi:minus';
  @property({ type: String }) public leftLabel = 'Decrease';
  @property({ type: Boolean }) public leftDisabled = false;

  @property({ type: String }) public centerLabel = '';
  @property({ type: String }) public centerIcon = '';
  @property({ type: String }) public centerAriaLabel = '';
  @property({ type: String }) public centerTitle = '';
  @property({ type: Boolean }) public centerClickable = true;
  @property({ type: Boolean }) public centerActive = false;
  @property({ type: Boolean }) public centerExpanded = false;

  @property({ type: String }) public rightIcon = 'mdi:plus';
  @property({ type: String }) public rightLabel = 'Increase';
  @property({ type: Boolean }) public rightDisabled = false;

  @property({ type: String }) public groupLabel = '';
  @property({ type: Boolean, reflect: true }) public compact = false;

  private _emit(name: 'm3e-left' | 'm3e-center' | 'm3e-right'): void {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
  }

  protected override render() {
    const centerInner = html`
      ${this.centerIcon
        ? html`<ha-icon class="cs-center-ico" icon=${this.centerIcon}></ha-icon>`
        : nothing}
      <slot name="center">
        ${this.centerLabel ? html`<span class="cs-center-text">${this.centerLabel}</span>` : nothing}
      </slot>
    `;

    return html`
      <div
        class="cs-group m3e-connected-group ${this.compact ? 'is-compact' : ''}"
        role="group"
        aria-label=${this.groupLabel || nothing}
      >
        <button
          type="button"
          class="cs-btn m3e-connected-btn is-left"
          aria-label=${this.leftLabel}
          ?disabled=${this.leftDisabled}
          @pointerdown=${m3ePress}
          @click=${() => this._emit('m3e-left')}
        >
          <ha-icon icon=${this.leftIcon}></ha-icon>
        </button>

        ${this.centerClickable
          ? html`
              <button
                type="button"
                class="cs-btn m3e-connected-btn is-center ${this.centerActive ? 'is-active' : ''}"
                aria-label=${this.centerAriaLabel || this.centerLabel || nothing}
                aria-expanded=${this.centerExpanded ? 'true' : nothing}
                title=${this.centerTitle || nothing}
                @pointerdown=${m3ePress}
                @click=${() => this._emit('m3e-center')}
              >
                ${centerInner}
              </button>
            `
          : html`
              <div
                class="cs-btn m3e-connected-btn is-center is-static ${this.centerActive ? 'is-active' : ''}"
                title=${this.centerTitle || nothing}
              >
                ${centerInner}
              </div>
            `}

        <button
          type="button"
          class="cs-btn m3e-connected-btn is-right"
          aria-label=${this.rightLabel}
          ?disabled=${this.rightDisabled}
          @pointerdown=${m3ePress}
          @click=${() => this._emit('m3e-right')}
        >
          <ha-icon icon=${this.rightIcon}></ha-icon>
        </button>
      </div>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    m3ePrimitivesStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .cs-group {
        width: 100%;
      }

      .cs-btn {
        flex: 1 1 0;
        min-width: 0;
        height: var(--m3e-stepper-height, 48px);
        --m3e-connected-outer-radius: var(--m3e-stepper-outer-radius, 24px);
        padding: 0 12px;
        border: 0;
        font: inherit;
        font-size: var(--m3e-stepper-font-size, 14px);
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
        --mdc-icon-size: var(--m3e-stepper-icon-size, 18px);
      }

      .cs-group.is-compact .cs-btn {
        height: var(--m3e-stepper-height, 40px);
        --m3e-connected-outer-radius: var(--m3e-stepper-outer-radius, 20px);
        font-size: var(--m3e-stepper-font-size, 13px);
        --mdc-icon-size: var(--m3e-stepper-icon-size, 18px);
      }

      .cs-group.is-compact .cs-btn.is-left,
      .cs-group.is-compact .cs-btn.is-right {
        flex: 0 0 40px;
        padding: 0;
      }

      .cs-btn.is-left {
        flex: var(--m3e-stepper-side-flex, 1 1 0);
        background: var(--m3e-stepper-left-bg, var(--md-sys-color-secondary-container, #3e4659));
        color: var(--m3e-stepper-left-fg, var(--md-sys-color-on-secondary-container, #dce2f9));
      }

      .cs-btn.is-center {
        flex: var(--m3e-stepper-center-flex, 1.6 1 0);
        background: var(--m3e-stepper-center-bg, var(--md-sys-color-surface-container-highest, #33353b));
        color: var(--m3e-stepper-center-fg, var(--md-sys-color-on-surface, #e2e2e9));
      }

      .cs-btn.is-center.is-static {
        cursor: default;
      }

      .cs-btn.is-center.is-active {
        background: var(--m3e-stepper-center-active-bg, var(--md-sys-color-tertiary-container, #5a3d58));
        color: var(--m3e-stepper-center-active-fg, var(--md-sys-color-on-tertiary-container, #ffd7f7));
      }

      .cs-btn.is-right {
        flex: var(--m3e-stepper-side-flex, 1 1 0);
        background: var(--m3e-stepper-right-bg, var(--md-sys-color-primary-container, #2e4379));
        color: var(--m3e-stepper-right-fg, var(--md-sys-color-on-primary-container, #dae2ff));
      }

      .cs-btn:disabled {
        opacity: 0.38;
        cursor: default;
        pointer-events: none;
      }

      .cs-center-ico {
        --mdc-icon-size: 16px;
        flex-shrink: 0;
      }

      .cs-center-text {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @media (prefers-reduced-motion: reduce) {
        .cs-btn {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-connected-stepper': M3EConnectedStepper;
  }
}
