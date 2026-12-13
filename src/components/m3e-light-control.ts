import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { popSubSheet, pushSubSheet } from '../utils/dialog-motion';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import type { M3EOptionItem } from './m3e-option-selector';
import './m3e-color-selector';
import './m3e-option-selector';
import './m3e-loading-indicator';

export interface M3ELightSwatch {
  label: string;
  hex: string;
  rgb?: [number, number, number];
  kelvin?: number;
}

const DEFAULT_COLOR_SWATCHES: M3ELightSwatch[] = [
  { label: 'Warm', rgb: [255, 198, 130], hex: '#ffc682' },
  { label: 'Neutral', rgb: [255, 244, 224], hex: '#fff4e0' },
  { label: 'Cool', rgb: [204, 226, 255], hex: '#cce2ff' },
  { label: 'Amber', rgb: [255, 179, 71], hex: '#ffb347' },
  { label: 'Pink', rgb: [244, 91, 158], hex: '#f45b9e' },
  { label: 'Mint', rgb: [102, 224, 163], hex: '#66e0a3' },
];

const DEFAULT_TEMP_SWATCHES: M3ELightSwatch[] = [
  { label: '2200K', kelvin: 2200, hex: '#ffad5c' },
  { label: '2700K', kelvin: 2700, hex: '#ffd59e' },
  { label: '4000K', kelvin: 4000, hex: '#f4f6ff' },
  { label: '6500K', kelvin: 6500, hex: '#b8d4ff' },
];

@customElement('m3e-light-control')
export class M3ELightControl extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ type: Boolean }) public compact = false;
  @property({ type: Boolean }) public showSwatches = true;
  @property({ type: Boolean }) public showColorPicker = true;
  @property({ type: Boolean }) public useLightColor = true;
  @property({ attribute: false }) public customSwatches?: M3ELightSwatch[];
  @property({ type: Number }) public overridePct?: number | null;
  @property({ type: String }) public accentColor?: string;
  @property({ type: Boolean }) public inlineSubView = false;
  @property({ type: Boolean }) public hasScenes = false;
  @property({ attribute: false }) public sceneOptions?: M3EOptionItem[];
  @property({ type: String }) public activeScene = '';

  @state() private _dragging = false;
  @state() private _dragPct = 0;
  @state() private _holdPct: number | null = null;
  @state() private _selectedSwatch = '';
  @state() private _inlineView: 'main' | 'color' | 'scenes' = 'main';

  private _pointerId: number | null = null;
  private _holdTimer: number | null = null;
  private _holdBaselineBr: number | undefined;
  private _inlineSubSheetToken: number | null = null;
  private readonly _pending = new PendingActionController(this);

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearHold();
    this._popInlineSubSheet();
  }

  private _popInlineSubSheet(): void {
    if (this._inlineSubSheetToken !== null) {
      popSubSheet(this._inlineSubSheetToken);
      this._inlineSubSheetToken = null;
    }
  }

  private _openInlineView(view: 'color' | 'scenes'): void {
    if (this._inlineView === view) return;
    if (this._inlineSubSheetToken === null) {
      this._inlineSubSheetToken = pushSubSheet(() => {
        this._inlineSubSheetToken = null;
        this._inlineView = 'main';
      });
    }
    this._inlineView = view;
  }

  private _closeInlineView(): void {
    this._popInlineSubSheet();
    this._inlineView = 'main';
  }

  private get _entity(): HassEntity | undefined {
    return this.hass && this.entityId ? this.hass.states[this.entityId] : undefined;
  }

  private _clearHold(): void {
    if (this._holdTimer !== null) {
      window.clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
    this._holdPct = null;
    this._holdBaselineBr = undefined;
  }

  private _startHold(pct: number): void {
    this._clearHold();
    this._holdBaselineBr =
      typeof this._entity?.attributes.brightness === 'number'
        ? this._entity.attributes.brightness
        : undefined;
    this._holdPct = pct;
    this._holdTimer = window.setTimeout(() => {
      this._holdTimer = null;
      this._holdPct = null;
      this._holdBaselineBr = undefined;
    }, 10000);
  }

  protected willUpdate(changedProps: PropertyValues): void {
    if (changedProps.has('entityId') && changedProps.get('entityId') !== undefined) {
      this._closeInlineView();
      this._selectedSwatch = '';
    }
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('hass') && this.entityId && this.hass) {
      const ent = this.hass.states[this.entityId];
      this._pending.sync('light', `${ent?.state ?? ''}|${ent?.attributes.brightness ?? ''}`);
      if (
        this._holdPct !== null &&
        typeof ent?.attributes.brightness === 'number' &&
        ent.attributes.brightness !== this._holdBaselineBr
      ) {
        this._clearHold();
      }
    }
    if (
      changedProps.has('entityId') ||
      changedProps.has('compact') ||
      changedProps.has('showSwatches') ||
      changedProps.has('showColorPicker') ||
      changedProps.has('useLightColor') ||
      changedProps.has('customSwatches') ||
      changedProps.has('overridePct') ||
      changedProps.has('accentColor') ||
      changedProps.has('inlineSubView') ||
      changedProps.has('hasScenes') ||
      changedProps.has('sceneOptions') ||
      changedProps.has('activeScene') ||
      changedProps.has('_dragging') ||
      changedProps.has('_dragPct') ||
      changedProps.has('_holdPct') ||
      changedProps.has('_selectedSwatch') ||
      changedProps.has('_inlineView') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }
    if (changedProps.has('hass')) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass || !this.hass) return true;
      return (
        oldHass.states[this.entityId] !== this.hass.states[this.entityId] ||
        oldHass.language !== this.hass.language ||
        oldHass.themes?.darkMode !== this.hass.themes?.darkMode
      );
    }
    return false;
  }

  private _computePct(): number {
    if (this._dragging) return this._dragPct;
    if (this._holdPct !== null) return this._holdPct;
    if (typeof this.overridePct === 'number') return Math.max(0, Math.min(100, Math.round(this.overridePct)));
    const ent = this._entity;
    if (!ent || ent.state !== 'on') return 0;
    const b = ent.attributes.brightness;
    return typeof b === 'number' ? Math.max(1, Math.round((b / 255) * 100)) : 100;
  }

  private _computeAccent(): string {
    if (this.accentColor) return this.accentColor;
    if (!this.useLightColor) return 'var(--md-sys-color-primary, #4c5c92)';
    const rgb = this._entity?.attributes.rgb_color;
    if (Array.isArray(rgb) && rgb.length === 3) {
      return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
    return '#ffe066';
  }

  private _pctFromPointer(clientY: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    return Math.round(Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height)) * 100);
  }

  private _commitBrightness(pct: number): void {
    const ev = new CustomEvent<{ entityId: string; pct: number }>('m3e-brightness-commit', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { entityId: this.entityId, pct },
    });
    this._startHold(pct);
    if (!this.dispatchEvent(ev)) return;
    if (!this.hass || !this.entityId) return;
    this._pending.start('light', `${this._entity?.state ?? ''}|${this._entity?.attributes.brightness ?? ''}`);
    if (pct <= 0) {
      this.hass.callService('light', 'turn_off', { entity_id: this.entityId });
    } else {
      this.hass.callService('light', 'turn_on', { entity_id: this.entityId, brightness_pct: pct });
    }
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this._pointerId = e.pointerId;
    this._dragging = true;
    this._dragPct = this._pctFromPointer(e.clientY, el);
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    e.preventDefault();
    this._dragPct = this._pctFromPointer(e.clientY, e.currentTarget as HTMLElement);
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const finalPct = this._dragPct;
    this._pointerId = null;
    this._dragging = false;
    this._commitBrightness(finalPct);
  };

  private _onPointerCancel = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    this._pointerId = null;
    this._dragging = false;
  };

  private _resolveSwatches(): M3ELightSwatch[] {
    if (!this.showSwatches) return [];
    if (this.customSwatches?.length) return this.customSwatches;
    const modes = Array.isArray(this._entity?.attributes.supported_color_modes)
      ? (this._entity!.attributes.supported_color_modes as string[])
      : [];
    if (modes.some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m))) {
      return DEFAULT_COLOR_SWATCHES;
    }
    if (modes.includes('color_temp')) {
      return DEFAULT_TEMP_SWATCHES;
    }
    return [];
  }

  private _renderSunIcon() {
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm-1-5h2v3h-2V2Zm0 17h2v3h-2v-3ZM2 11h3v2H2v-2Zm17 0h3v2h-3v-2ZM4.93 6.34l1.41-1.41 2.12 2.12-1.41 1.41-2.12-2.12Zm10.61 10.61 1.41-1.41 2.12 2.12-1.41 1.41-2.12-2.12ZM17.66 4.93l1.41 1.41-2.12 2.12-1.41-1.41 2.12-2.12ZM6.34 19.07l-1.41-1.41 2.12-2.12 1.41 1.41-2.12 2.12Z"
        />
      </svg>
    `;
  }

  private _isSwatchSelected(sw: M3ELightSwatch): boolean {
    if (this._selectedSwatch) return this._selectedSwatch === sw.label;
    const attrs = this._entity?.attributes;
    if (!attrs || this._entity?.state !== 'on') return false;
    if (sw.rgb && Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3) {
      const [r1, g1, b1] = sw.rgb;
      const [r2, g2, b2] = attrs.rgb_color as [number, number, number];
      return Math.abs(r1 - r2) <= 10 && Math.abs(g1 - g2) <= 10 && Math.abs(b1 - b2) <= 10;
    }
    if (sw.kelvin && typeof attrs.color_temp_kelvin === 'number') {
      return Math.abs(sw.kelvin - attrs.color_temp_kelvin) <= 200;
    }
    return false;
  }

  protected render() {
    const ent = this._entity;
    const lang = String(this.hass?.language ?? 'it');
    const isIt = lang.toLowerCase().startsWith('it');
    const modes = Array.isArray(ent?.attributes.supported_color_modes)
      ? (ent!.attributes.supported_color_modes as string[])
      : [];
    const supportsColor = modes.some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m));
    const supportsTemp = modes.includes('color_temp');
    const canPickColor = this.showColorPicker && (supportsColor || supportsTemp);
    const effects = Array.isArray(ent?.attributes.effect_list)
      ? (ent!.attributes.effect_list as string[])
      : [];
    const canOpenScenes =
      this.hasScenes || (this.sceneOptions?.length ?? 0) > 0 || effects.length > 0;

    if (this.inlineSubView && this._inlineView === 'color') {
      const minKelvin =
        typeof ent?.attributes.min_color_temp_kelvin === 'number'
          ? ent.attributes.min_color_temp_kelvin
          : 2000;
      const maxKelvin =
        typeof ent?.attributes.max_color_temp_kelvin === 'number'
          ? ent.attributes.max_color_temp_kelvin
          : 6500;
      const rgbColor =
        Array.isArray(ent?.attributes.rgb_color) && ent!.attributes.rgb_color.length === 3
          ? (ent!.attributes.rgb_color as [number, number, number])
          : ([244, 91, 158] as [number, number, number]);
      const kelvin =
        typeof ent?.attributes.color_temp_kelvin === 'number'
          ? ent.attributes.color_temp_kelvin
          : 2700;
      return html`
        <div class="inline-subview">
          <m3e-color-selector
            .backMode=${true}
            .supportsColor=${supportsColor}
            .supportsTemp=${supportsTemp}
            .minKelvin=${minKelvin}
            .maxKelvin=${maxKelvin}
            .rgbColor=${rgbColor}
            .colorTempKelvin=${kelvin}
            .language=${lang}
            @m3e-close=${() => this._closeInlineView()}
            @m3e-color-change=${(e: CustomEvent<{ rgb_color: [number, number, number] }>) => {
              this._selectedSwatch = '';
              if (this.hass && this.entityId) {
                this._pending.start('light', `${ent?.state ?? ''}|${ent?.attributes.brightness ?? ''}`);
                this.hass.callService('light', 'turn_on', {
                  entity_id: this.entityId,
                  rgb_color: e.detail.rgb_color,
                });
              }
              this._closeInlineView();
            }}
            @m3e-temp-change=${(e: CustomEvent<{ color_temp_kelvin: number }>) => {
              this._selectedSwatch = '';
              if (this.hass && this.entityId) {
                this._pending.start('light', `${ent?.state ?? ''}|${ent?.attributes.brightness ?? ''}`);
                this.hass.callService('light', 'turn_on', {
                  entity_id: this.entityId,
                  color_temp_kelvin: e.detail.color_temp_kelvin,
                });
              }
              this._closeInlineView();
            }}
          ></m3e-color-selector>
        </div>
      `;
    }

    if (this.inlineSubView && this._inlineView === 'scenes') {
      const options: M3EOptionItem[] =
        this.sceneOptions && this.sceneOptions.length > 0
          ? this.sceneOptions
          : effects.map((eff) => ({ value: eff, label: eff }));
      const selected =
        this.activeScene || (typeof ent?.attributes.effect === 'string' ? ent.attributes.effect : '');
      return html`
        <div class="inline-subview">
          <m3e-option-selector
            .backMode=${true}
            .showHandle=${false}
            .sheetTitle=${isIt ? 'Effetti e scene' : 'Scenes & effects'}
            .options=${options}
            .selectedValue=${selected}
            @m3e-close=${() => this._closeInlineView()}
            @m3e-select=${(e: CustomEvent<{ value: string }>) => {
              const ev = new CustomEvent<{ value: string }>('m3e-scene-select', {
                bubbles: true,
                composed: true,
                cancelable: true,
                detail: { value: e.detail.value },
              });
              if (this.dispatchEvent(ev) && this.hass && this.entityId) {
                this._pending.start('light', `${ent?.state ?? ''}|${ent?.attributes.brightness ?? ''}`);
                this.hass.callService('light', 'turn_on', {
                  entity_id: this.entityId,
                  effect: e.detail.value,
                });
              }
              this._closeInlineView();
            }}
          ></m3e-option-selector>
        </div>
      `;
    }

    const pct = this._computePct();
    const isOn = this._dragging ? pct > 0 : this._holdPct !== null ? pct > 0 : pct > 0 || ent?.state === 'on';
    const accent = this._computeAccent();
    const swatches = this._resolveSwatches();
    const hasBar = canPickColor || canOpenScenes || swatches.length > 0;
    const brightnessLabel = isIt ? 'Luminosità' : 'Brightness';

    return html`
      <div class="capsule-stage ${this.compact ? 'is-compact' : ''}">
        <div
          class="capsule-wrapper ${isOn ? 'is-on' : 'is-off'} ${this._dragging ? 'is-dragging' : ''}"
          style="--fill-pct: ${isOn ? pct : 0}%; --m3e-lc-accent: ${accent};"
        >
          <div class="drag-tooltip ${this._dragging ? 'visible' : ''}" aria-hidden="true">
            ${pct}%
          </div>

          <div
            class="capsule-slider"
            role="slider"
            tabindex="0"
            aria-label=${brightnessLabel}
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow=${pct}
            @pointerdown=${this._onPointerDown}
            @pointermove=${this._onPointerMove}
            @pointerup=${this._onPointerUp}
            @pointercancel=${this._onPointerCancel}
            @keydown=${(e: KeyboardEvent) => {
              const step = e.shiftKey ? 10 : 5;
              if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                e.preventDefault();
                this._commitBrightness(Math.min(100, pct + step));
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                e.preventDefault();
                this._commitBrightness(Math.max(0, pct - step));
              }
            }}
          >
            <div class="capsule-fill"></div>
            <div class="sun-layer sun-base" aria-hidden="true">
              ${this._pending.isPending('light')
                ? html`<m3e-loading-indicator size="24"></m3e-loading-indicator>`
                : this._renderSunIcon()}
            </div>
            ${isOn
              ? html`<div class="sun-layer sun-filled" aria-hidden="true">${this._renderSunIcon()}</div>`
              : nothing}
          </div>
        </div>

        <div class="readout">
          <span class="readout-value">${isOn ? `${pct}%` : 'Off'}</span>
          <span class="readout-label ${isOn ? '' : 'hidden'}">${brightnessLabel}</span>
        </div>

        ${hasBar
          ? html`
              <div class="swatch-bar">
                ${canPickColor
                  ? html`
                      <button
                        type="button"
                        class="swatch-item swatch-action-btn"
                        aria-label=${isIt ? 'Selettore colore' : 'Color picker'}
                        @pointerdown=${m3ePress}
                        @click=${() => {
                          if (this.inlineSubView) {
                            this._openInlineView('color');
                          } else {
                            this.dispatchEvent(
                              new CustomEvent('m3e-open-color-picker', {
                                bubbles: true,
                                composed: true,
                              }),
                            );
                          }
                        }}
                      >
                        <ha-icon icon="mdi:palette"></ha-icon>
                      </button>
                    `
                  : nothing}
                ${canOpenScenes
                  ? html`
                      <button
                        type="button"
                        class="swatch-item swatch-action-btn"
                        aria-label=${isIt ? 'Effetti e scene' : 'Scenes & effects'}
                        @pointerdown=${m3ePress}
                        @click=${() => {
                          if (this.inlineSubView) {
                            this._openInlineView('scenes');
                          } else {
                            this.dispatchEvent(
                              new CustomEvent('m3e-open-scenes', {
                                bubbles: true,
                                composed: true,
                              }),
                            );
                          }
                        }}
                      >
                        <ha-icon icon="mdi:auto-fix"></ha-icon>
                      </button>
                    `
                  : nothing}
                ${swatches.map(
                  (sw) => html`
                    <button
                      type="button"
                      class="swatch-item swatch-color-btn ${this._isSwatchSelected(sw) ? 'is-selected' : ''}"
                      style="background: ${sw.hex};"
                      aria-label=${sw.label}
                      @click=${() => {
                        this._selectedSwatch = sw.label;
                        const ev = new CustomEvent<{ swatch: M3ELightSwatch }>('m3e-swatch-select', {
                          bubbles: true,
                          composed: true,
                          cancelable: true,
                          detail: { swatch: sw },
                        });
                        if (!this.dispatchEvent(ev)) return;
                        if (!this.hass || !this.entityId) return;
                        this._pending.start('light', `${ent?.state ?? ''}|${ent?.attributes.brightness ?? ''}`);
                        this.hass.callService('light', 'turn_on', {
                          entity_id: this.entityId,
                          ...(sw.rgb ? { rgb_color: sw.rgb } : {}),
                          ...(sw.kelvin ? { color_temp_kelvin: sw.kelvin } : {}),
                        });
                      }}
                    ></button>
                  `,
                )}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
      }

      .capsule-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        padding-block: 4px;
      }

      .capsule-wrapper {
        position: relative;
        width: clamp(148px, 42vw, 176px);
        height: clamp(230px, 38dvh, 320px);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .capsule-stage.is-compact .capsule-wrapper {
        width: 140px;
        height: 220px;
      }

      .drag-tooltip {
        position: absolute;
        right: calc(100% + 14px);
        bottom: clamp(8px, calc(var(--fill-pct, 0%) - 19px), calc(100% - 44px));
        padding: 9px 16px;
        border-radius: 9999px;
        background: var(--md-sys-color-inverse-surface, #f2f0f4);
        color: var(--md-sys-color-inverse-on-surface, #1b1b1f);
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        line-height: 1;
        pointer-events: none;
        opacity: 0;
        transform: scale(0.75) translateX(6px);
        transition:
          opacity var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .drag-tooltip.visible {
        opacity: 1;
        transform: scale(1) translateX(0);
      }

      .capsule-slider {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
        cursor: ns-resize;
        user-select: none;
        -webkit-user-select: none;
        touch-action: none;
        outline: none;
        border-radius: 88px;
        transform: scale(1);
        background: color-mix(
          in srgb,
          var(--m3e-lc-accent, #ffe066) 22%,
          var(--md-sys-color-surface-container-highest, #303036)
        );
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default);
      }

      .capsule-wrapper.is-off .capsule-slider {
        border-radius: 28px;
        transform: scale(0.94, 0.96);
        background: var(--md-sys-color-surface-container-highest, #303036);
        cursor: pointer;
      }

      .capsule-slider:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 4px;
      }

      .capsule-fill {
        position: absolute;
        inset-inline: 0;
        bottom: 0;
        height: var(--fill-pct, 0%);
        background: var(--m3e-lc-accent, #ffe066);
        opacity: 1;
        transition:
          height var(--m3e-spring-spatial-default),
          opacity var(--m3e-spring-effects-fast),
          background-color var(--m3e-spring-effects-default);
      }

      .capsule-wrapper.is-off .capsule-fill {
        opacity: 0;
      }

      .capsule-wrapper.is-dragging .capsule-fill,
      .capsule-wrapper.is-dragging .sun-filled {
        transition: background-color var(--m3e-spring-effects-default);
      }

      .sun-layer {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding-bottom: 24px;
        pointer-events: none;
      }

      .sun-layer svg {
        width: 28px;
        height: 28px;
      }

      .sun-base {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.85;
      }

      .sun-filled {
        color: #3d2f00;
        clip-path: inset(calc(100% - var(--fill-pct, 0%)) 0 0 0);
        transition: clip-path var(--m3e-spring-spatial-default);
      }

      .readout {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        min-height: 48px;
      }

      .readout-value {
        font-size: 24px;
        font-weight: 500;
        line-height: 30px;
        font-variant-numeric: tabular-nums;
      }

      .readout-label {
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .readout-label.hidden {
        opacity: 0;
      }

      .inline-subview {
        width: 100%;
        animation: m3e-lc-subview-in 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      @keyframes m3e-lc-subview-in {
        from {
          opacity: 0;
          transform: translateX(12px);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }

      .swatch-bar {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 12px;
        overflow-x: auto;
        scrollbar-width: none;
        width: 100%;
        padding: 4px 2px;
        box-sizing: border-box;
      }

      .swatch-bar::-webkit-scrollbar {
        display: none;
      }

      .swatch-item {
        flex: 0 0 48px;
        width: 48px;
        height: 48px;
        border: none;
        padding: 0;
        border-radius: 50%;
        cursor: pointer;
        display: grid;
        place-items: center;
        position: relative;
        overflow: hidden;
        transition: border-radius var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1));
      }

      .swatch-color-btn.is-selected {
        border-radius: 16px;
      }

      .swatch-action-btn {
        background: var(--md-sys-color-surface-container-high, #28282c);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .swatch-action-btn ha-icon {
        --mdc-icon-size: 22px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-light-control': M3ELightControl;
  }
}
