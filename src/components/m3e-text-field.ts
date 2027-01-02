import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';

/**
 * Shared Material 3 Outlined Text Field (`<m3e-text-field>`).
 * Implements M3 outlined container specs: 1px outline at rest, 2px primary outline on focus,
 * error tint, animated floating label into top border notch, single-line & multiline textarea,
 * optional clear button, and supporting/error text.
 */
@customElement('m3e-text-field')
export class M3ETextField extends LitElement {
  @property({ type: String }) public label = '';
  @property({ type: String }) public value = '';
  @property({ type: String }) public placeholder = '';
  @property({ type: String }) public type: 'text' | 'url' | 'search' = 'text';
  @property({ type: Boolean }) public multiline = false;
  @property({ type: Number }) public rows = 2;
  @property({ type: Boolean }) public clearable = false;
  @property({ type: String }) public supportingText = '';
  @property({ type: String }) public errorText = '';
  @property({ type: Boolean }) public disabled = false;
  @property({ type: String }) public name = '';
  @property({ type: String }) public clearLabel = 'Clear';

  @state() private _focused = false;

  @query('.tf-control') private _controlEl?: HTMLInputElement | HTMLTextAreaElement;

  public override focus(options?: FocusOptions): void {
    this._controlEl?.focus(options ?? { preventScroll: true });
  }

  private _onInput(e: InputEvent): void {
    const val = (e.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.value = val;
    this.dispatchEvent(
      new CustomEvent<{ value: string }>('m3e-input', {
        detail: { value: val },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onChange(e: Event): void {
    const val = (e.target as HTMLInputElement | HTMLTextAreaElement).value;
    this.value = val;
    this.dispatchEvent(
      new CustomEvent<{ value: string }>('m3e-change', {
        detail: { value: val },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onKeyDown(e: KeyboardEvent): void {
    if (!this.multiline && e.key === 'Enter') {
      this.dispatchEvent(
        new CustomEvent<{ value: string }>('m3e-submit', {
          detail: { value: this.value },
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private _onClear(): void {
    this.value = '';
    this.dispatchEvent(
      new CustomEvent<{ value: string }>('m3e-input', {
        detail: { value: '' },
        bubbles: true,
        composed: true,
      }),
    );
    this.dispatchEvent(new CustomEvent('m3e-clear', { bubbles: true, composed: true }));
    this._controlEl?.focus({ preventScroll: true });
  }

  protected override render() {
    const hasError = Boolean(this.errorText.trim());
    const hasValue = this.value.length > 0;
    const isFloating = this._focused || hasValue || Boolean(this.placeholder);

    return html`
      <div
        class="tf-root ${this._focused ? 'is-focused' : ''} ${hasError ? 'is-error' : ''} ${this.disabled ? 'is-disabled' : ''} ${isFloating ? 'is-floating' : ''} ${this.multiline ? 'is-multiline' : ''}"
      >
        <div
          class="tf-box"
          @click=${() => {
            if (!this.disabled) this._controlEl?.focus({ preventScroll: true });
          }}
        >
          ${this.label
            ? html`<label class="tf-label" for="tf-input">${this.label}</label>`
            : nothing}

          <div class="tf-row">
            ${this.multiline
              ? html`
                  <textarea
                    id="tf-input"
                    class="tf-control is-textarea"
                    name=${this.name || nothing}
                    rows=${this.rows}
                    .value=${this.value}
                    placeholder=${this.placeholder}
                    aria-label=${this.label || this.placeholder || nothing}
                    aria-invalid=${hasError ? 'true' : 'false'}
                    ?disabled=${this.disabled}
                    @focus=${() => {
                      this._focused = true;
                    }}
                    @blur=${() => {
                      this._focused = false;
                    }}
                    @input=${(e: InputEvent) => this._onInput(e)}
                    @change=${(e: Event) => this._onChange(e)}
                  ></textarea>
                `
              : html`
                  <input
                    id="tf-input"
                    class="tf-control"
                    type=${this.type}
                    name=${this.name || nothing}
                    .value=${this.value}
                    placeholder=${this.placeholder}
                    aria-label=${this.label || this.placeholder || nothing}
                    aria-invalid=${hasError ? 'true' : 'false'}
                    ?disabled=${this.disabled}
                    @focus=${() => {
                      this._focused = true;
                    }}
                    @blur=${() => {
                      this._focused = false;
                    }}
                    @input=${(e: InputEvent) => this._onInput(e)}
                    @change=${(e: Event) => this._onChange(e)}
                    @keydown=${(e: KeyboardEvent) => this._onKeyDown(e)}
                  />
                `}

            ${this.clearable && hasValue && !this.disabled
              ? html`
                  <button
                    type="button"
                    class="tf-clear-btn"
                    aria-label=${this.clearLabel}
                    @click=${(e: MouseEvent) => {
                      e.stopPropagation();
                      this._onClear();
                    }}
                  >
                    <ha-icon icon="mdi:close"></ha-icon>
                  </button>
                `
              : nothing}
          </div>
        </div>

        ${hasError
          ? html`<div class="tf-support is-error" role="alert">${this.errorText}</div>`
          : this.supportingText
            ? html`<div class="tf-support">${this.supportingText}</div>`
            : nothing}
      </div>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .tf-root {
        display: flex;
        flex-direction: column;
        gap: 4px;
        width: 100%;
      }

      .tf-box {
        position: relative;
        display: flex;
        flex-direction: column;
        min-height: 52px;
        padding: 14px 14px 12px;
        border: 1px solid var(--md-sys-color-outline, #8e9099);
        border-radius: 12px;
        background: transparent;
        box-sizing: border-box;
        cursor: text;
        transition:
          border-color 160ms cubic-bezier(0.2, 0, 0, 1),
          box-shadow 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .tf-root.is-focused .tf-box {
        border-color: var(--md-sys-color-primary, #a8c7fa);
        box-shadow: inset 0 0 0 1px var(--md-sys-color-primary, #a8c7fa);
      }

      .tf-root.is-error .tf-box {
        border-color: var(--md-sys-color-error, #ffb4ab);
        box-shadow: inset 0 0 0 1px var(--md-sys-color-error, #ffb4ab);
      }

      .tf-root.is-disabled .tf-box {
        opacity: 0.45;
        cursor: default;
      }

      .tf-label {
        position: absolute;
        left: 12px;
        top: 50%;
        transform: translateY(-50%);
        padding: 0 4px;
        font-size: 15px;
        line-height: 1;
        font-weight: 400;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        background: var(--m3e-text-field-bg, var(--md-sys-color-surface, #131316));
        pointer-events: none;
        transform-origin: left center;
        transition:
          top 160ms cubic-bezier(0.2, 0, 0, 1),
          transform 160ms cubic-bezier(0.2, 0, 0, 1),
          font-size 160ms cubic-bezier(0.2, 0, 0, 1),
          color 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .tf-root.is-multiline .tf-label {
        top: 18px;
        transform: none;
      }

      .tf-root.is-floating .tf-label {
        top: 0;
        transform: translateY(-50%);
        font-size: 12px;
        font-weight: 500;
      }

      .tf-root.is-focused .tf-label {
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .tf-root.is-error .tf-label {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .tf-row {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
        min-width: 0;
      }

      .tf-root.is-multiline .tf-row {
        align-items: flex-start;
      }

      .tf-control {
        flex: 1 1 auto;
        min-width: 0;
        width: 100%;
        border: 0;
        outline: 0;
        padding: 0;
        margin: 0;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 15px;
        line-height: 22px;
        box-sizing: border-box;
      }

      .tf-control.is-textarea {
        resize: vertical;
        min-height: 44px;
      }

      .tf-control::placeholder {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.6;
      }

      .tf-clear-btn {
        appearance: none;
        border: 0;
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        --mdc-icon-size: 18px;
      }

      .tf-support {
        padding: 0 14px;
        font-size: 12px;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .tf-support.is-error {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      @media (prefers-reduced-motion: reduce) {
        .tf-box,
        .tf-label {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-text-field': M3ETextField;
  }
}
