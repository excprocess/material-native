import { LitElement, css, html, nothing, PropertyValues, TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import { m3ePress } from '../utils/m3e-press';
import { startSheetDrag } from '../utils/sheet-drag';
import './m3e-loading-indicator';

export type M3EOptionSelectorVariant = 'standard' | 'climate';

export interface M3EOptionItem {
  value: string;
  label: string;
  /** Optional leading icon template (auto-provided for 'climate' variant) */
  icon?: TemplateResult | typeof nothing;
  /** Optional HVAC mode key for 'climate' semantic tinting (defaults to value.toLowerCase()) */
  hvacMode?: string;
}

const ARROW_LEFT_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2Z" />
  </svg>
`;

const CHEVRON_DOWN_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M7.41 8.59a1 1 0 0 1 1.41 0L12 11.77l3.18-3.18a1 1 0 1 1 1.41 1.41l-3.88 3.88a1 1 0 0 1-1.42 0L7.41 10a1 1 0 0 1 0-1.41Z"
    />
  </svg>
`;

const CHECK_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17Z"
    />
  </svg>
`;

function renderClimateModeIcon(modeRaw: string): TemplateResult {
  const mode = modeRaw.trim().toLowerCase();
  if (mode === 'heat') {
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M7 19c1.4-2 1.4-4 0-6s-1.4-4 0-6M12 19c1.4-2 1.4-4 0-6s-1.4-4 0-6M17 19c1.4-2 1.4-4 0-6s-1.4-4 0-6"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          fill="none"
        />
      </svg>
    `;
  }
  if (mode === 'cool') {
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M11 2h2v4.17l2.59-2.58L17 5l-4 4v2h2l4-4 1.41 1.41L17.83 11H22v2h-4.17l2.58 2.59L19 17l-4-4h-2v2l4 4-1.41 1.41L13 17.83V22h-2v-4.17l-2.59 2.58L7 19l4-4v-2H9l-4 4-1.41-1.41L6.17 13H2v-2h4.17L3.59 8.41 5 7l4 4h2V9L7 5l1.41-1.41L11 6.17V2Z"
        />
      </svg>
    `;
  }
  if (mode === 'off') {
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M13 3h-2v10h2V3Zm4.83 2.17-1.42 1.42A6.92 6.92 0 0 1 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.21 1.03-4.18 2.63-5.46L6.21 5.12A8.95 8.95 0 0 0 3 12a9 9 0 0 0 18 0c0-2.74-1.23-5.18-3.17-6.83Z"
        />
      </svg>
    `;
  }
  if (mode === 'fan_only' || mode === 'fan') {
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 11a1 1 0 1 0 1 1 1 1 0 0 0-1-1Zm.5-9C17 2 17.1 5.57 14.73 6.75a3.36 3.36 0 0 0-1.62 2.47 3.17 3.17 0 0 1 1.23.91C18 8.13 22 8.92 22 12.5c0 4.5-3.58 4.6-4.75 2.23a3.44 3.44 0 0 0-2.5-1.62 3.24 3.24 0 0 1-.91 1.23c2 3.69 1.2 7.66-2.38 7.66C7 22 6.89 18.42 9.26 17.24a3.46 3.46 0 0 0 1.62-2.45 3.17 3.17 0 0 1-1.25-.92C5.94 15.85 2 15.07 2 11.5 2 7 5.54 6.89 6.72 9.26a3.39 3.39 0 0 0 2.48 1.61 3.24 3.24 0 0 1 .92-1.22C8.16 5.95 8.92 2 12.5 2Z"
        />
      </svg>
    `;
  }
  if (mode === 'dry') {
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 2.69 6.34 8.35a8 8 0 1 0 11.32 0L12 2.69Zm0 16.81a6 6 0 0 1-4.24-10.24L12 5.02l4.24 4.24A6 6 0 0 1 12 19.5Zm-3-5.2c.8-.55 1.7-.55 2.5 0 .6.42 1.2.42 1.8 0 .55-.38 1.15-.48 1.7-.28v1.45c-.45-.1-.9.02-1.35.33-.85.58-1.85.58-2.7 0-.55-.38-1.15-.38-1.7 0l-.25.17V14.3Z"
        />
      </svg>
    `;
  }
  // Auto / heat_cool: circled A
  return html`
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9" />
      <path
        fill="currentColor"
        d="M11.15 7.5h1.7l3.05 8.5h-1.75l-.62-1.9h-3.06L9.85 16H8.1l3.05-8.5Zm-.18 5.15h2.06L12 9.45l-1.03 3.2Z"
      />
    </svg>
  `;
}

function resolveClimateToneClass(modeRaw: string): string {
  const mode = modeRaw.trim().toLowerCase();
  if (mode === 'heat') return 'tone-heat';
  if (mode === 'cool') return 'tone-cool';
  if (mode === 'auto' || mode === 'heat_cool') return 'tone-auto';
  if (mode === 'dry') return 'tone-dry';
  if (mode === 'fan_only' || mode === 'fan') return 'tone-fan';
  return 'tone-off';
}

/**
 * Unified Material 3 Expressive Option Selector (Lists, Popups & Bottom Sheets).
 *
 * - Variant A (`standard`): 66px rows, 16px inactive -> exact half-height (33px) active pill,
 *   left-aligned label (+ optional icon), right-aligned Material 3 Radio Button.
 * - Variant B (`climate`, exclusively for `hvac_modes`): 66px rows, 16px inactive -> 33px active
 *   pill, leading HVAC mode icon, semantic HA climate container tinting, trailing checkmark on active.
 * - Mandatory morph transition: `320ms cubic-bezier(0.2, 0, 0, 1)`.
 */
@customElement('m3e-option-selector')
export class M3EOptionSelector extends LitElement {
  @property({ attribute: false }) public options: M3EOptionItem[] = [];
  @property({ type: String }) public selectedValue = '';
  /** Option value currently awaiting Home Assistant confirmation (renders M3E loading indicator) */
  @property({ type: String }) public pendingValue = '';
  @property({ type: String }) public variant: M3EOptionSelectorVariant = 'standard';
  @property({ type: String }) public sheetTitle = '';
  @property({ type: Boolean }) public showHandle = true;
  @property({ type: Boolean, reflect: true }) public headless = true;
  @property({ type: Boolean }) public backMode = false;
  @property({ type: Boolean }) public caseInsensitive = true;
  @property({ type: String }) public ariaLabel = 'Select option';

  protected updated(changedProps: PropertyValues): void {
    if (
      changedProps.has('sheetTitle') &&
      changedProps.get('sheetTitle') !== undefined &&
      changedProps.get('sheetTitle') !== this.sheetTitle
    ) {
      const targets = this.shadowRoot?.querySelectorAll('.sheet-title, .opt-list');
      targets?.forEach((node) => {
        const el = node as HTMLElement;
        for (const a of el.getAnimations()) a.cancel();
        el.animate(
          [
            { opacity: 0, transform: 'translateX(10px)' },
            { opacity: 1, transform: 'translateX(0)' },
          ],
          { duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
        );
      });
    }
  }

  private _isSelected(val: string): boolean {
    if (this.caseInsensitive) {
      return val.trim().toLowerCase() === this.selectedValue.trim().toLowerCase();
    }
    return val === this.selectedValue;
  }

  private _onSelect(value: string): void {
    triggerHaptic('selection');
    this.dispatchEvent(
      new CustomEvent<{ value: string }>('m3e-select', {
        detail: { value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onClose(): void {
    triggerHaptic('light');
    this.dispatchEvent(
      new CustomEvent('m3e-close', {
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onHandlePointerDown(e: PointerEvent): void {
    const sheetEl =
      (this.closest(
        '.mode-sheet, .scenes-sheet, .sub-sheet, .cast-sheet, .m3e-dialog-surface, .dialog-surface',
      ) as HTMLElement | null) ?? this.parentElement;
    startSheetDrag(e, sheetEl, () => this._onClose());
  }

  protected render() {
    const isClimate = this.variant === 'climate';

    return html`
      ${!this.headless && this.sheetTitle
        ? html`
            ${this.showHandle && !this.backMode
              ? html`
                  <div
                    class="sheet-handle-zone"
                    role="button"
                    tabindex="0"
                    aria-label="Close"
                    @pointerdown=${(e: PointerEvent) => this._onHandlePointerDown(e)}
                    @keydown=${(e: KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        this._onClose();
                      }
                    }}
                  >
                    <div class="sheet-handle" aria-hidden="true"></div>
                  </div>
                `
              : nothing}
            <div class="sheet-header">
              <button
                type="button"
                class="sheet-close-btn"
                aria-label=${this.backMode ? 'Back' : 'Close'}
                @click=${() => this._onClose()}
              >
                ${this.backMode
                  ? ARROW_LEFT_SVG
                  : html`
                      <span class="icon-mobile">${CHEVRON_DOWN_SVG}</span>
                      <svg class="icon-desktop" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4Z"
                        />
                      </svg>
                    `}
              </button>
              <span class="sheet-title">${this.sheetTitle}</span>
            </div>
          `
        : nothing}

      <div class="opt-list-wrap">
        <div
          class="opt-list ${this.options.length >= 7 ? 'is-long' : ''}"
          role="radiogroup"
          aria-label=${this.sheetTitle || this.ariaLabel}
        >
        ${this.options.map((item) => {
          const selected = this._isSelected(item.value);
          const isPending =
            Boolean(this.pendingValue) &&
            (this.caseInsensitive
              ? item.value.trim().toLowerCase() === this.pendingValue.trim().toLowerCase()
              : item.value === this.pendingValue);
          const hvacKey = item.hvacMode ?? item.value;
          const toneCls = isClimate && selected ? resolveClimateToneClass(hvacKey) : '';
          const leadingIcon = isClimate ? renderClimateModeIcon(hvacKey) : item.icon ?? nothing;

          return html`
            <button
              type="button"
              class="opt-row ${isClimate ? 'is-climate' : 'is-standard'} ${selected ? 'is-selected' : ''} ${isPending ? 'is-pending' : ''} ${toneCls}"
              role="radio"
              aria-checked=${String(selected)}
              @pointerdown=${m3ePress}
              @click=${() => this._onSelect(item.value)}
            >
              <span class="opt-leading">
                ${leadingIcon !== nothing
                  ? html`<span class="opt-icon" aria-hidden="true">${leadingIcon}</span>`
                  : nothing}
                <span class="opt-label">${item.label}</span>
              </span>

              ${isPending
                ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                : isClimate
                  ? html`
                      <span class="opt-check ${selected ? 'is-visible' : ''}" aria-hidden="true">
                        ${CHECK_SVG}
                      </span>
                    `
                  : html`
                      <span class="opt-radio ${selected ? 'is-checked' : ''}" aria-hidden="true">
                        <span class="opt-radio-dot"></span>
                      </span>
                    `}
            </button>
          `;
        })}
        </div>
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        width: 100%;
        min-width: 0;
        min-height: 0;
        max-height: 100%;
        overflow: hidden;
        touch-action: pan-y;
        box-sizing: border-box;
        --m3e-opt-height: 66px;
        --m3e-opt-morph: 260ms cubic-bezier(0.2, 0, 0, 1);
      }

      :host([headless]) {
        flex: 0 0 auto;
        height: auto;
        max-height: none;
        overflow: visible;
        touch-action: pan-y;
      }

      :host([headless]) .opt-list-wrap,
      :host([headless]) .opt-list {
        flex: 0 0 auto;
        height: auto;
        max-height: none;
        overflow: visible;
        touch-action: pan-y;
      }

    *,
    *::before,
    *::after {
      box-sizing: border-box;
    }

    /* Sheet Handle & Header */
    .sheet-handle-zone {
      display: flex;
      align-items: flex-end;
      justify-content: center;
      width: 100%;
      height: var(--m3e-sheet-handle-clearance);
      min-height: var(--m3e-sheet-handle-clearance);
      padding: 0;
      cursor: grab;
      touch-action: none;
      flex-shrink: 0;
      -webkit-tap-highlight-color: transparent;
    }

    .sheet-handle-zone:active {
      cursor: grabbing;
    }

    .sheet-handle {
      width: 36px;
      height: 4px;
      border-radius: 9999px;
      background: color-mix(in srgb, var(--md-sys-color-on-surface-variant, #c4c6d0) 42%, transparent);
    }

    .sheet-header {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      margin-top: var(--m3e-close-inset);
      margin-bottom: 14px;
      min-height: var(--m3e-close-size);
      flex-shrink: 0;
    }

    .sheet-close-btn {
      flex: 0 0 var(--m3e-close-size);
      width: var(--m3e-close-size);
      height: var(--m3e-close-size);
      align-self: flex-start;
      border: 0;
      padding: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--md-sys-color-on-surface, #e3e2e6);
      display: grid;
      place-items: center;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
    }

    .sheet-close-btn:hover {
      background: color-mix(in srgb, currentColor 8%, transparent);
    }

    .sheet-close-btn svg {
      width: 24px;
      height: 24px;
    }

    .sheet-close-btn .icon-mobile {
      display: grid;
      place-items: center;
    }

    .sheet-close-btn .icon-desktop {
      display: none;
    }

    @media (min-width: 768px) {
      .sheet-handle-zone {
        display: none;
      }

      .sheet-header {
        margin-top: 0;
      }

      .sheet-close-btn .icon-mobile {
        display: none;
      }

      .sheet-close-btn .icon-desktop {
        display: block;
      }
    }

    .sheet-title {
      font-size: 20px;
      line-height: 26px;
      font-weight: 500;
      color: var(--md-sys-color-on-surface, #e3e2e6);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Vertical Option Stack (with container-query 2-col auto-grid for >= 7 options) */
    .opt-list-wrap {
      display: flex;
      flex-direction: column;
      flex: 1 1 auto;
      min-height: 0;
      width: 100%;
      overflow: hidden;
      container-type: inline-size;
    }

    .opt-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
      min-height: 0;
      flex: 1 1 auto;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior: auto;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
      padding-bottom: 4px;
    }

    @container (min-width: 540px) {
      .opt-list.is-long {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        align-content: start;
      }
    }

    .opt-row {
      flex: 0 0 auto;
      width: 100%;
      min-height: var(--m3e-opt-height);
      padding: 12px 22px;
      border: 0;
      border-radius: 16px;
      background: var(--md-sys-color-surface-container-high, #282930);
      color: var(--md-sys-color-on-surface, #e3e2e6);
      font: inherit;
      font-size: 15.5px;
      font-weight: 500;
      line-height: 21px;
      text-align: left;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      cursor: pointer;
      position: relative;
      overflow: hidden;
      touch-action: pan-y;
      -webkit-tap-highlight-color: transparent;
      user-select: none;
      -webkit-user-select: none;
      transition:
        border-radius var(--m3e-opt-morph),
        background-color var(--m3e-opt-morph),
        color var(--m3e-opt-morph);
    }

    .opt-row::before {
      content: '';
      position: absolute;
      inset: 0;
      background: currentColor;
      opacity: 0;
      pointer-events: none;
      transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1);
    }

    .opt-row:hover::before {
      opacity: 0.06;
    }

    .opt-row:active::before {
      opacity: 0.1;
    }

    .opt-row:focus-visible {
      outline: 2px solid var(--md-sys-color-primary, #b1c5ff);
      outline-offset: 2px;
    }

    /* Active Pill Morph: exact half of row height for smooth 320ms interpolation */
    .opt-row.is-selected {
      border-radius: calc(var(--m3e-opt-height) / 2);
      font-weight: 600;
    }

    /* Variant A (Standard): Dynamic Home Assistant tonal container */
    .opt-row.is-standard.is-selected {
      background: var(
        --md-sys-color-secondary-container,
        var(--md-sys-color-primary-container, #384359)
      );
      color: var(
        --md-sys-color-on-secondary-container,
        var(--md-sys-color-on-primary-container, #dce2f9)
      );
    }

    /* Variant B (Climate hvac_modes): Semantic HA HVAC colors with adaptive contrast */
    .opt-row.is-climate.is-selected.tone-heat {
      background: color-mix(
        in srgb,
        var(--state-climate-heat-color, #ff8100) 28%,
        var(--md-sys-color-surface-container-high, #282930)
      );
      color: color-mix(
        in srgb,
        var(--state-climate-heat-color, #ff8100) 18%,
        var(--md-sys-color-on-surface, #e3e2e6)
      );
    }

    .opt-row.is-climate.is-selected.tone-cool {
      background: color-mix(
        in srgb,
        var(--state-climate-cool-color, #2b9af9) 28%,
        var(--md-sys-color-surface-container-high, #282930)
      );
      color: color-mix(
        in srgb,
        var(--state-climate-cool-color, #2b9af9) 18%,
        var(--md-sys-color-on-surface, #e3e2e6)
      );
    }

    .opt-row.is-climate.is-selected.tone-auto {
      background: var(--md-sys-color-primary-container, #2e4379);
      color: var(--md-sys-color-on-primary-container, #dae2ff);
    }

    .opt-row.is-climate.is-selected.tone-dry {
      background: color-mix(
        in srgb,
        var(--state-climate-dry-color, #efbd07) 26%,
        var(--md-sys-color-surface-container-high, #282930)
      );
      color: color-mix(
        in srgb,
        var(--state-climate-dry-color, #efbd07) 16%,
        var(--md-sys-color-on-surface, #e3e2e6)
      );
    }

    .opt-row.is-climate.is-selected.tone-fan {
      background: var(--md-sys-color-secondary-container, #384359);
      color: var(--md-sys-color-on-secondary-container, #dce2f9);
    }

    .opt-row.is-climate.is-selected.tone-off {
      background: var(--md-sys-color-surface-container-highest, #353740);
      color: var(--md-sys-color-on-surface, #e3e2e6);
    }

    .opt-leading {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .opt-icon {
      flex: 0 0 24px;
      width: 24px;
      height: 24px;
      display: grid;
      place-items: center;
      color: currentColor;
      --mdc-icon-size: 22px;
    }

    .opt-icon svg,
    .opt-icon ha-icon,
    .opt-icon ha-state-icon {
      width: 22px;
      height: 22px;
    }

    .opt-label {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      word-break: break-word;
    }

    /* Variant A Trailing Radio Button */
    .opt-radio {
      flex: 0 0 22px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 2px solid var(--md-sys-color-on-surface-variant, #c4c6d0);
      display: grid;
      place-items: center;
      transition: border-color var(--m3e-opt-morph);
    }

    .opt-radio.is-checked {
      border-color: currentColor;
    }

    .opt-radio-dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: currentColor;
      transform: scale(0);
      opacity: 0;
      transition:
        transform var(--m3e-opt-morph),
        opacity var(--m3e-opt-morph);
    }

    .opt-radio.is-checked .opt-radio-dot {
      transform: scale(1);
      opacity: 1;
    }

    /* Variant B Trailing Checkmark (visible only when active) */
    .opt-check {
      flex: 0 0 22px;
      width: 22px;
      height: 22px;
      display: grid;
      place-items: center;
      color: currentColor;
      opacity: 0;
      transform: scale(0.6);
      transition:
        opacity var(--m3e-opt-morph),
        transform var(--m3e-opt-morph);
    }

    .opt-check.is-visible {
      opacity: 1;
      transform: scale(1);
    }

    .opt-check svg {
      width: 20px;
      height: 20px;
    }

    @media (max-width: 600px) {
      :host {
        --m3e-opt-height: 64px;
      }

      .opt-row {
        padding: 10px 20px;
      }
    }
  `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-option-selector': M3EOptionSelector;
  }
}
