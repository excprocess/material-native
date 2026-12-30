import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';

/**
 * Official Google Material 3 Checkbox primitive (`<m3e-checkbox>`).
 * Geometry, two-mark SVG (`viewBox="0 0 18 18"`), state-layer (`40px`),
 * touch target (`48px`), and emphasized enter/exit motion ported directly
 * from `material-components/material-web` (Apache-2.0) with zero runtime deps.
 *
 * Reused across Todo Card, Calendar Card, Mealie Recipe Popup, and Mealie Cooking Mode.
 */
@customElement('m3e-checkbox')
export class M3ECheckbox extends LitElement {
  static override shadowRootOptions: ShadowRootInit = {
    ...LitElement.shadowRootOptions,
    delegatesFocus: true,
  };

  @property({ type: Boolean, reflect: true }) public checked = false;
  @property({ type: Boolean, reflect: true }) public indeterminate = false;
  @property({ type: Boolean, reflect: true }) public disabled = false;
  @property({ type: Boolean, reflect: true }) public error = false;
  @property({ type: String }) public label = '';
  @property({ type: String, attribute: 'touch-target', reflect: true })
  public touchTarget: 'wrapper' | 'compact' | 'none' = 'compact';

  @state() private _prevChecked = false;
  @state() private _prevDisabled = false;
  @state() private _prevIndeterminate = false;

  protected override update(changed: PropertyValues<this>): void {
    if (changed.has('checked') || changed.has('disabled') || changed.has('indeterminate')) {
      this._prevChecked = (changed.get('checked') as boolean | undefined) ?? this.checked;
      this._prevDisabled = (changed.get('disabled') as boolean | undefined) ?? this.disabled;
      this._prevIndeterminate =
        (changed.get('indeterminate') as boolean | undefined) ?? this.indeterminate;
    }
    super.update(changed);
  }

  private _onInputChange = (e: Event): void => {
    e.stopPropagation();
    if (this.disabled) return;
    const target = e.target as HTMLInputElement;
    this.checked = target.checked;
    this.indeterminate = target.indeterminate;
    triggerHaptic('selection');
    this.dispatchEvent(
      new CustomEvent<{ checked: boolean; indeterminate: boolean }>('m3e-change', {
        detail: { checked: this.checked, indeterminate: this.indeterminate },
        bubbles: true,
        composed: true,
      }),
    );
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  };

  protected override render() {
    const prevNone = !this._prevChecked && !this._prevIndeterminate;
    const prevChecked = this._prevChecked && !this._prevIndeterminate;
    const prevIndeterminate = this._prevIndeterminate;
    const isChecked = this.checked && !this.indeterminate;
    const isIndeterminate = this.indeterminate;
    const isSelected = isChecked || isIndeterminate;

    const containerClasses = {
      container: true,
      disabled: this.disabled,
      error: this.error,
      selected: isSelected,
      unselected: !isSelected,
      checked: isChecked,
      indeterminate: isIndeterminate,
      'prev-unselected': prevNone,
      'prev-checked': prevChecked,
      'prev-indeterminate': prevIndeterminate,
      'prev-disabled': this._prevDisabled,
    };

    return html`
      <div class=${classMap(containerClasses)} @pointerdown=${m3ePress}>
        <input
          type="checkbox"
          class="native-input"
          aria-checked=${isIndeterminate ? 'mixed' : String(isChecked)}
          aria-label=${this.label || nothing}
          aria-invalid=${this.error ? 'true' : nothing}
          ?disabled=${this.disabled}
          .indeterminate=${this.indeterminate}
          .checked=${this.checked}
          @change=${this._onInputChange}
          @click=${(e: Event) => e.stopPropagation()}
        />
        <div class="state-layer" aria-hidden="true"></div>
        <div class="outline" aria-hidden="true"></div>
        <div class="background" aria-hidden="true"></div>
        <svg class="icon" viewBox="0 0 18 18" aria-hidden="true">
          <rect class="mark short" />
          <rect class="mark long" />
        </svg>
      </div>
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
        width: var(--m3e-checkbox-hit, 40px);
        height: var(--m3e-checkbox-hit, 40px);
        vertical-align: middle;
        flex-shrink: 0;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      :host([touch-target='wrapper']) {
        width: 48px;
        height: 48px;
      }

      :host([touch-target='none']) {
        width: 18px;
        height: 18px;
      }

      :host([disabled]) {
        cursor: default;
        pointer-events: none;
      }

      .container {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 2px;
        box-sizing: border-box;
      }

      /* Accessible 48x48 touch target centered over the 18x18 visual container */
      .native-input {
        appearance: none;
        position: absolute;
        width: var(--m3e-checkbox-touch-size, 48px);
        height: var(--m3e-checkbox-touch-size, 48px);
        margin: 0;
        padding: 0;
        opacity: 0;
        outline: none;
        z-index: 2;
        cursor: inherit;
      }

      :host([touch-target='none']) .native-input {
        width: 100%;
        height: 100%;
      }

      /* Official M3 40x40 circular state layer */
      .state-layer {
        position: absolute;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        pointer-events: none;
        background: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .container.unselected:hover .state-layer {
        background: color-mix(in srgb, var(--md-sys-color-on-surface, #e4e2e7) 8%, transparent);
      }

      .container.unselected:focus-within .state-layer,
      .container.unselected:active .state-layer {
        background: color-mix(in srgb, var(--md-sys-color-on-surface, #e4e2e7) 10%, transparent);
      }

      .container.selected:hover .state-layer {
        background: color-mix(in srgb, var(--md-sys-color-primary, #a8c7fa) 8%, transparent);
      }

      .container.selected:focus-within .state-layer,
      .container.selected:active .state-layer {
        background: color-mix(in srgb, var(--md-sys-color-primary, #a8c7fa) 10%, transparent);
      }

      .container.error:hover .state-layer {
        background: color-mix(in srgb, var(--md-sys-color-error, #ffb4ab) 8%, transparent);
      }

      .container.error:focus-within .state-layer,
      .container.error:active .state-layer {
        background: color-mix(in srgb, var(--md-sys-color-error, #ffb4ab) 10%, transparent);
      }

      .container:has(.native-input:focus-visible) .state-layer {
        outline: 2px solid var(--md-sys-color-primary, #a8c7fa);
        outline-offset: 1px;
      }

      .container.error:has(.native-input:focus-visible) .state-layer {
        outline-color: var(--md-sys-color-error, #ffb4ab);
      }

      .outline,
      .background,
      .icon {
        position: absolute;
        inset: 0;
        pointer-events: none;
      }

      .outline,
      .background {
        border-radius: inherit;
      }

      .outline {
        border: 2px solid var(--md-sys-color-on-surface-variant, #c4c6d0);
        box-sizing: border-box;
        transition: border-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .container.error .outline {
        border-color: var(--md-sys-color-error, #ffb4ab);
      }

      .background {
        background-color: var(--md-sys-color-primary, #a8c7fa);
      }

      .container.error .background {
        background-color: var(--md-sys-color-error, #ffb4ab);
      }

      /* Official M3 emphasized accelerate (exit) / emphasized decelerate (enter) */
      .background,
      .icon {
        opacity: 0;
        transform: scale(0.6);
        transition-property: transform, opacity;
        transition-duration: 150ms, 50ms;
        transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15), linear;
      }

      .container.selected .background,
      .container.selected .icon {
        opacity: 1;
        transform: scale(1);
        transition-duration: 350ms, 50ms;
        transition-timing-function: cubic-bezier(0.05, 0.7, 0.1, 1), linear;
      }

      /* Two-mark checkmark / indeterminate SVG (18x18 viewBox, 2px stroke) */
      .icon {
        width: 18px;
        height: 18px;
        fill: var(--md-sys-color-on-primary, #062e6f);
      }

      .container.error .icon {
        fill: var(--md-sys-color-on-error, #690005);
      }

      .mark {
        animation-duration: 150ms;
        animation-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        transition-duration: 150ms;
        transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
      }

      .container.selected .mark {
        animation-duration: 350ms;
        animation-timing-function: cubic-bezier(0.05, 0.7, 0.1, 1);
        transition-duration: 350ms;
        transition-timing-function: cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      .mark.short {
        width: 2px;
        height: 2px;
        transition-property: transform, height;
      }

      .mark.long {
        width: 10px;
        height: 2px;
        transition-property: transform, width;
      }

      .container.checked .mark,
      .container.prev-checked.unselected .mark {
        transform: scaleY(-1) translate(7px, -14px) rotate(45deg);
      }

      .container.checked .mark.short,
      .container.prev-checked.unselected .mark.short {
        height: 5.65685px;
      }

      .container.checked .mark.long,
      .container.prev-checked.unselected .mark.long {
        width: 11.3137px;
      }

      .container.indeterminate .mark,
      .container.prev-indeterminate.unselected .mark {
        transform: scaleY(-1) translate(4px, -10px) rotate(0deg);
      }

      .container.prev-unselected .mark {
        transition-property: none;
      }

      .container.prev-unselected.checked .mark.long {
        animation-name: m3e-cb-unselected-to-checked;
      }

      @keyframes m3e-cb-unselected-to-checked {
        from {
          width: 0;
        }
      }

      /* Disabled state (0.38 opacity, zero animation) */
      .container.disabled .background,
      .container.disabled .icon,
      .container.disabled .mark,
      .container.prev-disabled .background,
      .container.prev-disabled .icon,
      .container.prev-disabled .mark {
        animation-duration: 0s;
        transition-duration: 0s;
      }

      .container.disabled .state-layer {
        display: none;
      }

      .container.disabled .outline {
        border-color: var(--md-sys-color-on-surface, #e4e2e7);
        opacity: 0.38;
      }

      .container.selected.disabled .outline {
        visibility: hidden;
      }

      .container.selected.disabled .background {
        background-color: var(--md-sys-color-on-surface, #e4e2e7);
        opacity: 0.38;
      }

      .container.disabled .icon {
        fill: var(--md-sys-color-surface, #131317);
      }

      @media (prefers-reduced-motion: reduce) {
        .state-layer,
        .outline,
        .background,
        .icon,
        .mark {
          animation-duration: 0s !important;
          transition-duration: 0s !important;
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
