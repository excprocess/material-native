import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type { M3ESettingButtonVariant } from '../types/home-assistant';
import { triggerHaptic } from '../utils/haptics';
import { m3ePress } from '../utils/m3e-press';

@customElement('m3e-setting-button')
export class M3ESettingButton extends LitElement {
  @property({ type: String }) public label = '';
  @property({ type: Boolean, reflect: true }) public checked = false;
  @property({ type: Boolean, reflect: true }) public disabled = false;
  @property({ type: Boolean }) public pending = false;
  @property({ type: String }) public variant: M3ESettingButtonVariant = 'primary';
  @property({ type: String }) public ariaLabel = '';

  public static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .setting-btn {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        width: 100%;
        min-height: 72px;
        padding: 16px 20px 16px 24px;
        border-radius: 9999px;
        border: 0;
        position: relative;
        overflow: hidden;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
        font-family: inherit;
        background: var(--md-sys-color-primary-container, #1d3c9b);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
        transition:
          background-color 200ms cubic-bezier(0.2, 0, 0, 1),
          color 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .setting-btn.is-surface {
        background: var(--md-sys-color-surface-container-high, #28292e);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .setting-btn::before {
        content: '';
        position: absolute;
        inset: 0;
        background: currentColor;
        opacity: 0;
        pointer-events: none;
        transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      @media (hover: hover) {
        .setting-btn:hover:not(:disabled)::before {
          opacity: 0.08;
        }
      }

      .setting-btn:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #a8c7fa);
        outline-offset: 2px;
      }

      .setting-btn:disabled {
        opacity: 0.38;
        cursor: not-allowed;
      }

      .setting-label,
      .setting-switch {
        position: relative;
        z-index: 1;
      }

      .setting-label {
        font-size: 18px;
        font-weight: 400;
        line-height: 1.3;
        text-align: left;
        flex: 1 1 auto;
        min-width: 0;
        overflow-wrap: break-word;
      }

      .setting-switch {
        width: 52px;
        height: 32px;
        border-radius: 9999px;
        box-sizing: border-box;
        position: relative;
        flex: 0 0 auto;
        background: var(--md-sys-color-surface-container-highest, #36343b);
        border: 2px solid var(--md-sys-color-outline, #938f99);
        transition:
          background-color 200ms cubic-bezier(0.2, 0, 0, 1),
          border-color 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .setting-btn.is-checked .setting-switch {
        background: var(--md-sys-color-primary, #a8c7fa);
        border-color: var(--md-sys-color-primary, #a8c7fa);
      }

      .setting-thumb {
        --_thumb-x: 0px;
        position: absolute;
        top: 50%;
        left: 2px;
        width: 24px;
        height: 24px;
        border-radius: 9999px;
        display: grid;
        place-items: center;
        transform: translate3d(var(--_thumb-x), -50%, 0);
        background: var(--md-sys-color-outline, #938f99);
        color: var(--md-sys-color-surface-container-highest, #36343b);
        transition:
          transform var(--m3e-spring-spatial-fast),
          width 150ms cubic-bezier(0.2, 0, 0, 1),
          height 150ms cubic-bezier(0.2, 0, 0, 1),
          left 150ms cubic-bezier(0.2, 0, 0, 1),
          background-color 200ms cubic-bezier(0.2, 0, 0, 1),
          color 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .setting-btn.is-checked .setting-thumb {
        --_thumb-x: 20px;
        background: var(--md-sys-color-on-primary, #062e6f);
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .setting-btn.is-pressed:not(:disabled) .setting-thumb {
        width: 28px;
        height: 28px;
        left: 0px;
      }

      .thumb-icon {
        position: absolute;
        width: 16px;
        height: 16px;
        display: block;
        transition:
          opacity 180ms cubic-bezier(0.2, 0, 0, 1),
          transform 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .icon-off {
        opacity: 1;
        transform: scale(1) rotate(0deg);
      }

      .icon-on {
        opacity: 0;
        transform: scale(0.55) rotate(-35deg);
      }

      .setting-btn.is-checked .icon-off {
        opacity: 0;
        transform: scale(0.55) rotate(35deg);
      }

      .setting-btn.is-checked .icon-on {
        opacity: 1;
        transform: scale(1) rotate(0deg);
      }

      @media (prefers-reduced-motion: reduce) {
        .setting-btn,
        .setting-btn::before,
        .setting-switch,
        .setting-thumb,
        .thumb-icon {
          transition: none !important;
        }
      }
    `,
  ];

  private _onPointerDown(e: PointerEvent): void {
    if (this.disabled) return;
    m3ePress(e);
  }

  private _onClick(): void {
    if (this.disabled) return;
    triggerHaptic('selection');
    this.dispatchEvent(
      new CustomEvent('m3e-change', {
        detail: { checked: !this.checked },
        bubbles: false,
        composed: false,
      }),
    );
  }

  protected render() {
    const cls = [
      'setting-btn',
      this.checked ? 'is-checked' : '',
      this.variant === 'surface' ? 'is-surface' : '',
      this.pending ? 'is-pending' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return html`
      <button
        type="button"
        class=${cls}
        role="switch"
        aria-checked=${this.checked ? 'true' : 'false'}
        aria-label=${this.ariaLabel || this.label}
        ?disabled=${this.disabled}
        @pointerdown=${this._onPointerDown}
        @click=${this._onClick}
      >
        <span class="setting-label">${this.label}</span>
        <span class="setting-switch" aria-hidden="true">
          <span class="setting-thumb">
            <svg class="thumb-icon icon-off" viewBox="0 0 24 24" fill="currentColor">
              <path
                d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7a1 1 0 1 0-1.41 1.41L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4z"
              />
            </svg>
            <svg class="thumb-icon icon-on" viewBox="0 0 24 24" fill="currentColor">
              <path
                d="M9.55 18a1 1 0 0 1-.71-.29l-4.55-4.55a1 1 0 1 1 1.41-1.41l3.84 3.84 8.74-8.74a1 1 0 0 1 1.41 1.41l-9.44 9.45a1 1 0 0 1-.7.29z"
              />
            </svg>
          </span>
        </span>
      </button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-setting-button': M3ESettingButton;
  }
}
