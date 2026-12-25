import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';

export type M3eBadgeVariant = 'dot' | 'text' | 'icon';
export type M3eBadgeAnchor = 'icon' | 'avatar';
export type M3eBadgePlacement = 'top-right' | 'bottom-right' | 'top-left' | 'bottom-left';
export type M3eBadgeTone =
  | 'error'
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'surface'
  | 'success'
  | 'warning';

/**
 * Material 3 Expressive Badge primitive (`<m3e-badge>`).
 *
 * Wraps an icon or avatar (`<slot></slot>`) and anchors a spec-accurate M3 badge:
 * - `dot`: 6×6px small badge
 * - `text`: 16×16px circle for 1-char values, 16px-tall pill (`padding: 0 4px`) for multi-char
 * - `icon`: 16×16px (`anchor="icon"`) or 18×18px (`anchor="avatar"`) circular icon badge
 */
@customElement('m3e-badge')
export class M3EBadge extends LitElement {
  @property({ type: Boolean, reflect: true }) public visible = true;
  @property({ type: String, reflect: true }) public variant: M3eBadgeVariant = 'dot';
  @property({ type: String, reflect: true }) public anchor: M3eBadgeAnchor = 'icon';
  @property({ type: String, reflect: true }) public placement: M3eBadgePlacement = 'top-right';
  @property({ type: String, reflect: true }) public tone: M3eBadgeTone = 'error';
  @property({ type: String }) public text = '';
  @property({ type: String }) public icon = '';
  @property({ type: Boolean, reflect: true }) public cutout = false;
  @property({ type: String, attribute: 'custom-color' }) public customColor = '';
  @property({ type: String, attribute: 'badge-label' }) public badgeLabel = '';

  protected render() {
    const cleanText = String(this.text ?? '').trim();
    const isSingleChar = this.variant === 'text' && [...cleanText].length <= 1;
    const isVisible =
      this.visible &&
      (this.variant === 'dot' ||
        (this.variant === 'text' && cleanText.length > 0) ||
        (this.variant === 'icon' && Boolean(this.icon?.trim())));

    const customStyle = this.customColor?.trim()
      ? `--_badge-bg: ${this.customColor.trim()};`
      : '';

    const decorative = !this.badgeLabel && this.variant === 'dot';

    return html`
      <span class="badge-anchor">
        <slot></slot>
        <span
          class="badge-pill variant-${this.variant} anchor-${this.anchor} place-${this.placement} tone-${this.tone} ${isSingleChar ? 'is-single-char' : ''} ${this.cutout ? 'has-cutout' : ''} ${isVisible ? 'is-visible' : ''}"
          style=${customStyle}
          aria-hidden=${decorative ? 'true' : 'false'}
          aria-label=${!decorative ? this.badgeLabel || cleanText : nothing}
        >
          ${this.variant === 'text'
            ? html`<span class="badge-text">${cleanText}</span>`
            : this.variant === 'icon' && this.icon
              ? html`<ha-icon .icon=${this.icon}></ha-icon>`
              : nothing}
        </span>
      </span>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        position: relative;
        overflow: visible;
        line-height: 0;
        flex-shrink: 0;
      }

      .badge-anchor {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        overflow: visible;
      }

      .badge-pill {
        position: absolute;
        z-index: 3;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        border-radius: 9999px;
        pointer-events: none;
        user-select: none;
        -webkit-user-select: none;
        background: var(--_badge-bg, var(--md-sys-color-error, #ffb4ab));
        color: var(--_badge-fg, var(--md-sys-color-on-error, #690005));
        opacity: 0;
        transform: scale(0);
        transition:
          transform 220ms var(--m3e-spring-spatial-fast, cubic-bezier(0.2, 0, 0, 1)),
          opacity 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .badge-pill.is-visible {
        opacity: 1;
        transform: scale(1);
      }

      /* Variants (exact Material 3 geometry) */
      .badge-pill.variant-dot {
        width: 6px;
        height: 6px;
        min-width: 6px;
        padding: 0;
      }

      .badge-pill.variant-text {
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        max-width: 56px;
        font-size: 11px;
        line-height: 16px;
        font-weight: 500;
        letter-spacing: 0.2px;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .badge-pill.variant-text.is-single-char {
        width: 16px;
        padding: 0;
      }

      .badge-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        display: block;
      }

      .badge-pill.variant-icon {
        width: 16px;
        height: 16px;
        min-width: 16px;
        padding: 0;
      }

      .badge-pill.variant-icon ha-icon {
        --mdc-icon-size: 11px;
        width: 11px;
        height: 11px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
      }

      .badge-pill.variant-icon.anchor-avatar {
        width: 18px;
        height: 18px;
        min-width: 18px;
      }

      .badge-pill.variant-icon.anchor-avatar ha-icon {
        --mdc-icon-size: 12px;
        width: 12px;
        height: 12px;
      }

      /* Cutout ring for avatar / photo separation */
      .badge-pill.has-cutout {
        box-shadow: 0 0 0 2px
          var(--m3e-badge-cutout, var(--md-sys-color-surface-container-low, #1b1b1f));
      }

      /* Anchor offsets: icon (24px box or circular icon container) */
      .badge-pill.anchor-icon.variant-dot.place-top-right {
        top: 2px;
        right: 2px;
      }
      .badge-pill.anchor-icon.variant-dot.place-bottom-right {
        bottom: 2px;
        right: 2px;
      }
      .badge-pill.anchor-icon.variant-dot.place-top-left {
        top: 2px;
        left: 2px;
      }
      .badge-pill.anchor-icon.variant-dot.place-bottom-left {
        bottom: 2px;
        left: 2px;
      }

      .badge-pill.anchor-icon.variant-text.place-top-right,
      .badge-pill.anchor-icon.variant-icon.place-top-right {
        top: -2px;
        right: -4px;
      }
      .badge-pill.anchor-icon.variant-text.place-bottom-right,
      .badge-pill.anchor-icon.variant-icon.place-bottom-right {
        bottom: -2px;
        right: -4px;
      }
      .badge-pill.anchor-icon.variant-text.place-top-left,
      .badge-pill.anchor-icon.variant-icon.place-top-left {
        top: -2px;
        left: -4px;
      }
      .badge-pill.anchor-icon.variant-text.place-bottom-left,
      .badge-pill.anchor-icon.variant-icon.place-bottom-left {
        bottom: -2px;
        left: -4px;
      }

      /* Anchor offsets: avatar (40–48px circular photo) */
      .badge-pill.anchor-avatar.variant-dot.place-top-right {
        top: 2px;
        right: 2px;
      }
      .badge-pill.anchor-avatar.variant-dot.place-bottom-right {
        bottom: 2px;
        right: 2px;
      }
      .badge-pill.anchor-avatar.variant-dot.place-top-left {
        top: 2px;
        left: 2px;
      }
      .badge-pill.anchor-avatar.variant-dot.place-bottom-left {
        bottom: 2px;
        left: 2px;
      }

      .badge-pill.anchor-avatar.variant-icon.place-top-right,
      .badge-pill.anchor-avatar.variant-text.place-top-right {
        top: -2px;
        right: -2px;
      }
      .badge-pill.anchor-avatar.variant-icon.place-bottom-right,
      .badge-pill.anchor-avatar.variant-text.place-bottom-right {
        bottom: -2px;
        right: -2px;
      }
      .badge-pill.anchor-avatar.variant-icon.place-top-left,
      .badge-pill.anchor-avatar.variant-text.place-top-left {
        top: -2px;
        left: -2px;
      }
      .badge-pill.anchor-avatar.variant-icon.place-bottom-left,
      .badge-pill.anchor-avatar.variant-text.place-bottom-left {
        bottom: -2px;
        left: -2px;
      }

      /* Semantic M3 tones (Light & Dark safe via --md-sys-color-*) */
      .badge-pill.tone-error {
        --_badge-bg: var(--md-sys-color-error, #ba1a1a);
        --_badge-fg: var(--md-sys-color-on-error, #ffffff);
      }

      .badge-pill.tone-primary {
        --_badge-bg: var(--md-sys-color-primary, #3b5ba9);
        --_badge-fg: var(--md-sys-color-on-primary, #ffffff);
      }

      .badge-pill.tone-secondary {
        --_badge-bg: var(--md-sys-color-secondary-container, #dce2f9);
        --_badge-fg: var(--md-sys-color-on-secondary-container, #151b2c);
      }

      .badge-pill.tone-tertiary {
        --_badge-bg: var(--md-sys-color-tertiary, #715573);
        --_badge-fg: var(--md-sys-color-on-tertiary, #ffffff);
      }

      .badge-pill.tone-surface {
        --_badge-bg: var(--md-sys-color-surface-container-highest, #34343c);
        --_badge-fg: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .badge-pill.tone-success {
        --_badge-bg: var(--m3e-color-success, #2e7d32);
        --_badge-fg: #ffffff;
      }

      .badge-pill.tone-warning {
        --_badge-bg: var(--m3e-color-warning, #ef6c00);
        --_badge-fg: #ffffff;
      }

      @media (prefers-reduced-motion: reduce) {
        .badge-pill {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-badge': M3EBadge;
  }
}
