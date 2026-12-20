import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import { startSheetDrag } from '../utils/sheet-drag';
import { m3ePress } from '../utils/m3e-press';

export type ColorSelectorTab = 'color' | 'temp';

interface ColorPreset {
  nameIt: string;
  nameEn: string;
  hex: string;
  rgb: [number, number, number];
}

interface TempPreset {
  labelIt: string;
  labelEn: string;
  kelvin: number;
  hex: string;
}

const COLOR_PRESETS: ColorPreset[] = [
  { nameIt: 'Rosa intenso', nameEn: 'Hot pink', hex: '#F45B9E', rgb: [244, 91, 158] },
  { nameIt: 'Ambra calda', nameEn: 'Warm amber', hex: '#FFB347', rgb: [255, 179, 71] },
  { nameIt: 'Giallo sole', nameEn: 'Sun yellow', hex: '#FFE066', rgb: [255, 224, 102] },
  { nameIt: 'Menta', nameEn: 'Mint', hex: '#66E0A3', rgb: [102, 224, 163] },
  { nameIt: 'Blu cielo', nameEn: 'Sky blue', hex: '#6BA4FF', rgb: [107, 164, 255] },
  { nameIt: 'Lavanda', nameEn: 'Lavender', hex: '#C78BFF', rgb: [199, 139, 255] },
];

const TEMP_PRESETS: TempPreset[] = [
  { labelIt: 'Lume di candela', labelEn: 'Candlelight', kelvin: 2200, hex: '#FFAD5C' },
  { labelIt: 'Bianco caldo', labelEn: 'Warm white', kelvin: 2700, hex: '#FFD59E' },
  { labelIt: 'Bianco neutro', labelEn: 'Neutral white', kelvin: 4000, hex: '#F4F6FF' },
  { labelIt: 'Luce diurna', labelEn: 'Daylight', kelvin: 6500, hex: '#B8D4FF' },
];

function hsvToRgb(hDeg: number, sPct: number, vPct = 100): [number, number, number] {
  const h = ((hDeg % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, sPct)) / 100;
  const v = Math.max(0, Math.min(100, vPct)) / 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) {
    rp = c;
    gp = x;
  } else if (h < 120) {
    rp = x;
    gp = c;
  } else if (h < 180) {
    gp = c;
    bp = x;
  } else if (h < 240) {
    gp = x;
    bp = c;
  } else if (h < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }
  return [
    Math.round((rp + m) * 255),
    Math.round((gp + m) * 255),
    Math.round((bp + m) * 255),
  ];
}

function rgbToHsv([r, g, b]: [number, number, number]): [number, number, number] {
  const rn = Math.max(0, Math.min(255, r)) / 255;
  const gn = Math.max(0, Math.min(255, g)) / 255;
  const bn = Math.max(0, Math.min(255, b)) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : (d / max) * 100;
  const v = max * 100;
  return [h, s, v];
}

function rgbToWheelPct(rgb: [number, number, number]): { x: number; y: number } {
  const [h, s] = rgbToHsv(rgb);
  const rad = (h * Math.PI) / 180;
  const rPct = (Math.min(100, Math.max(0, s)) / 100) * 45;
  return {
    x: 50 + rPct * Math.cos(rad),
    y: 50 + rPct * Math.sin(rad),
  };
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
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

const PALETTE_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8Zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"
    />
  </svg>
`;

const THERMOMETER_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="currentColor"
      d="M15 13V5a3 3 0 0 0-6 0v8a5 5 0 1 0 6 0Zm-3 7a3 3 0 0 1-1.5-5.6V5a1.5 1.5 0 0 1 3 0v9.4A3 3 0 0 1 12 20Z"
    />
  </svg>
`;

@customElement('m3e-color-selector')
export class M3EColorSelector extends LitElement {
  @property({ type: Boolean }) public supportsColor = true;
  @property({ type: Boolean }) public supportsTemp = true;
  @property({ type: Number }) public minKelvin = 2000;
  @property({ type: Number }) public maxKelvin = 6500;
  @property({ attribute: false }) public rgbColor: [number, number, number] = [244, 91, 158];
  @property({ type: Number }) public colorTempKelvin = 2700;
  @property({ type: String }) public language = 'it';
  @property({ type: Boolean }) public backMode = false;
  @property({ type: Boolean }) public showHandle = true;

  @state() private _tab: ColorSelectorTab = 'color';
  @state() private _draftRgb: [number, number, number] = [244, 91, 158];
  @state() private _draftKelvin = 2700;
  @state() private _wheelX = 76;
  @state() private _wheelY = 34;
  @state() private _draggingWheel = false;
  @state() private _draggingTemp = false;
  @state() private _selectedPresetHex = '#F45B9E';
  @state() private _activeColorName = '';

  @query('#color-wheel') private _wheelEl?: HTMLElement;
  @query('#temp-capsule') private _tempEl?: HTMLElement;

  private _initialized = false;

  private get _isIt(): boolean {
    return this.language.toLowerCase().startsWith('it');
  }

  protected willUpdate(changedProps: PropertyValues): void {
    if (!this._initialized) {
      this._initialized = true;
      this._tab = !this.supportsColor && this.supportsTemp ? 'temp' : 'color';
      this._draftRgb =
        Array.isArray(this.rgbColor) && this.rgbColor.length === 3
          ? ([...this.rgbColor] as [number, number, number])
          : [244, 91, 158];
      this._draftKelvin = Math.max(
        this.minKelvin,
        Math.min(this.maxKelvin, this.colorTempKelvin || 2700),
      );
      const pos = rgbToWheelPct(this._draftRgb);
      this._wheelX = pos.x;
      this._wheelY = pos.y;
      const hex = rgbToHex(this._draftRgb);
      const hit = COLOR_PRESETS.find((p) => p.hex === hex);
      this._selectedPresetHex = hit ? hit.hex : '';
      this._activeColorName = hit ? (this._isIt ? hit.nameIt : hit.nameEn) : '';
      return;
    }

    if (changedProps.has('supportsColor') || changedProps.has('supportsTemp')) {
      if (!this.supportsColor && this.supportsTemp) {
        this._tab = 'temp';
      } else if (this.supportsColor && !this.supportsTemp) {
        this._tab = 'color';
      }
    }
  }

  private _onHandlePointerDown(e: PointerEvent): void {
    const sheetEl =
      (this.closest('.scenes-sheet, .sub-sheet, .m3e-dialog-surface, .dialog-surface') as HTMLElement | null) ??
      this.parentElement;
    startSheetDrag(e, sheetEl, () => this._emitClose());
  }

  private _emitClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onApply(): void {
    if (this._tab === 'color') {
      this.dispatchEvent(
        new CustomEvent<{ rgb_color: [number, number, number] }>('m3e-color-change', {
          detail: { rgb_color: [...this._draftRgb] as [number, number, number] },
          bubbles: true,
          composed: true,
        }),
      );
    } else {
      const clamped = Math.max(this.minKelvin, Math.min(this.maxKelvin, this._draftKelvin));
      this.dispatchEvent(
        new CustomEvent<{ color_temp_kelvin: number }>('m3e-temp-change', {
          detail: { color_temp_kelvin: clamped },
          bubbles: true,
          composed: true,
        }),
      );
    }
    this._emitClose();
  }

  private _updateWheel(e: PointerEvent): void {
    const el = this._wheelEl;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const r = rect.width / 2;
    if (r <= 0) return;

    const dx = e.clientX - (rect.left + r);
    const dy = e.clientY - (rect.top + r);
    const maxR = r - 12;
    const dist = Math.min(maxR, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);

    this._wheelX = ((r + dist * Math.cos(angle)) / rect.width) * 100;
    this._wheelY = ((r + dist * Math.sin(angle)) / rect.height) * 100;

    let deg = (angle * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const sat = Math.round((dist / maxR) * 100);
    const rgb = hsvToRgb(deg, sat, 100);

    this._draftRgb = rgb;
    this._selectedPresetHex = '';
    this._activeColorName = this._isIt ? 'Personalizzato' : 'Custom';
  }

  private _onWheelDown = (e: PointerEvent): void => {
    this._wheelEl?.setPointerCapture(e.pointerId);
    this._draggingWheel = true;
    this._updateWheel(e);
  };

  private _onWheelMove = (e: PointerEvent): void => {
    if (!this._draggingWheel) return;
    this._updateWheel(e);
  };

  private _onWheelUp = (): void => {
    if (!this._draggingWheel) return;
    this._draggingWheel = false;
  };

  private _selectColorPreset(preset: ColorPreset): void {
    triggerHaptic('selection');
    const pos = rgbToWheelPct(preset.rgb);
    this._wheelX = pos.x;
    this._wheelY = pos.y;
    this._draftRgb = [...preset.rgb] as [number, number, number];
    this._selectedPresetHex = preset.hex;
    this._activeColorName = this._isIt ? preset.nameIt : preset.nameEn;
  }

  private _updateTemp(e: PointerEvent): void {
    const el = this._tempEl;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = Math.max(0.04, Math.min(0.96, (e.clientY - rect.top) / rect.height));
    const rawK = this.minKelvin + ratio * (this.maxKelvin - this.minKelvin);
    const kelvin = Math.round(rawK / 50) * 50;
    this._draftKelvin = Math.max(this.minKelvin, Math.min(this.maxKelvin, kelvin));
  }

  private _onTempDown = (e: PointerEvent): void => {
    this._tempEl?.setPointerCapture(e.pointerId);
    this._draggingTemp = true;
    this._updateTemp(e);
  };

  private _onTempMove = (e: PointerEvent): void => {
    if (!this._draggingTemp) return;
    this._updateTemp(e);
  };

  private _onTempUp = (): void => {
    if (!this._draggingTemp) return;
    this._draggingTemp = false;
  };

  private _selectTempPreset(preset: TempPreset): void {
    triggerHaptic('selection');
    this._draftKelvin = Math.max(this.minKelvin, Math.min(this.maxKelvin, preset.kelvin));
  }

  protected render() {
    const it = this._isIt;
    const activeHex = rgbToHex(this._draftRgb);
    const tempRatio = Math.max(
      0.06,
      Math.min(
        0.94,
        (this._draftKelvin - this.minKelvin) / Math.max(1, this.maxKelvin - this.minKelvin),
      ),
    );
    const tempSwatchHex =
      this._draftKelvin < 3000 ? '#FFAD5C' : this._draftKelvin < 4500 ? '#FFD59E' : '#B8D4FF';
    const tempLabel =
      this._draftKelvin < 3000
        ? it
          ? 'Caldo'
          : 'Warm'
        : this._draftKelvin < 4500
          ? it
            ? 'Neutro'
            : 'Neutral'
          : it
            ? 'Freddo'
            : 'Cool';

    const readoutSwatch = this._tab === 'color' ? activeHex : tempSwatchHex;
    const readoutText =
      this._tab === 'color'
        ? `${this._activeColorName || (it ? 'Colore' : 'Color')} • ${activeHex}`
        : `${tempLabel} • ${this._draftKelvin} K`;

    return html`
      <div class="sheet-root">
        ${this.backMode || !this.showHandle
          ? nothing
          : html`
              <div
                class="sheet-handle-zone"
                role="button"
                tabindex="0"
                aria-label=${it ? 'Chiudi' : 'Close'}
                @pointerdown=${(e: PointerEvent) => this._onHandlePointerDown(e)}
              >
                <div class="sheet-handle" aria-hidden="true"></div>
              </div>
            `}

        <header class="sheet-header">
          <button
            type="button"
            class="close-btn"
            aria-label=${this.backMode ? (it ? 'Indietro' : 'Back') : it ? 'Chiudi selettore' : 'Close selector'}
            @click=${() => this._emitClose()}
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

          <div class="header-text">
            <h2 class="header-title">${it ? 'Colore luce' : 'Light color'}</h2>
            <div class="readout-row">
              <span class="readout-dot" style="background:${readoutSwatch}" aria-hidden="true"></span>
              <span class="readout-text">${readoutText}</span>
            </div>
          </div>

          <button type="button" class="apply-btn" @click=${() => this._onApply()}>
            ${it ? 'Applica' : 'Apply'}
          </button>
        </header>

        ${this.supportsColor && this.supportsTemp
          ? html`
              <div class="mode-tabs m3e-connected-group" role="tablist">
                <button
                  type="button"
                  role="tab"
                  class="mode-tab m3e-connected-btn ${this._tab === 'color' ? 'is-active is-selected' : ''}"
                  aria-selected=${String(this._tab === 'color')}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._tab = 'color';
                  }}
                >
                  ${PALETTE_SVG}
                  <span>${it ? 'Colore' : 'Color'}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  class="mode-tab m3e-connected-btn ${this._tab === 'temp' ? 'is-active is-selected' : ''}"
                  aria-selected=${String(this._tab === 'temp')}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._tab = 'temp';
                  }}
                >
                  ${THERMOMETER_SVG}
                  <span>${it ? 'Temperatura' : 'Temperature'}</span>
                </button>
              </div>
            `
          : nothing}

        ${this._tab === 'color'
          ? html`
              <div class="picker-stage">
                <div
                  id="color-wheel"
                  class="hs-wheel"
                  role="slider"
                  aria-label=${it ? 'Ruota colore' : 'Color wheel'}
                  @pointerdown=${this._onWheelDown}
                  @pointermove=${this._onWheelMove}
                  @pointerup=${this._onWheelUp}
                  @pointercancel=${this._onWheelUp}
                >
                  <div
                    class="wheel-thumb ${this._draggingWheel ? 'is-dragging' : ''}"
                    style="left:${this._wheelX}%;top:${this._wheelY}%;background:${activeHex}"
                  ></div>
                </div>

                <div class="swatch-row" role="radiogroup">
                  ${COLOR_PRESETS.map((p) => {
                    const selected =
                      this._selectedPresetHex === p.hex || activeHex.toUpperCase() === p.hex;
                    return html`
                      <button
                        type="button"
                        class="swatch-btn ${selected ? 'is-selected' : ''}"
                        style="background:${p.hex}"
                        aria-checked=${String(selected)}
                        aria-label=${it ? p.nameIt : p.nameEn}
                        @click=${() => this._selectColorPreset(p)}
                      ></button>
                    `;
                  })}
                </div>
              </div>
            `
          : html`
              <div class="picker-stage">
                <div
                  id="temp-capsule"
                  class="temp-capsule"
                  role="slider"
                  aria-valuemin=${String(this.minKelvin)}
                  aria-valuemax=${String(this.maxKelvin)}
                  aria-valuenow=${String(this._draftKelvin)}
                  @pointerdown=${this._onTempDown}
                  @pointermove=${this._onTempMove}
                  @pointerup=${this._onTempUp}
                  @pointercancel=${this._onTempUp}
                >
                  <div
                    class="temp-indicator ${this._draggingTemp ? 'is-dragging' : ''}"
                    style="top:${(tempRatio * 100).toFixed(1)}%"
                  ></div>
                </div>

                <div class="swatch-row" role="radiogroup">
                  ${TEMP_PRESETS.map((p) => {
                    const selected = Math.abs(this._draftKelvin - p.kelvin) <= 150;
                    return html`
                      <button
                        type="button"
                        class="swatch-btn ${selected ? 'is-selected' : ''}"
                        style="background:${p.hex}"
                        aria-checked=${String(selected)}
                        aria-label="${p.kelvin}K"
                        @click=${() => this._selectTempPreset(p)}
                      ></button>
                    `;
                  })}
                </div>
              </div>
            `}
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
        --m3e-spring-bouncy: 520ms linear(
          0, 0.168 7%, 0.618 18%, 0.962 31%, 1.072 43%,
          1.038 56%, 0.992 71%, 1.005 86%, 1
        );
      }

      .sheet-root {
        display: flex;
        flex-direction: column;
        gap: 16px;
        width: 100%;
        padding-bottom: 4px;
      }

      .sheet-handle-zone {
        display: flex;
        justify-content: center;
        padding: 4px 0 6px;
        cursor: grab;
        touch-action: none;
      }

      .sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-on-surface-variant, #c4c6d0) 42%, transparent);
      }

      .sheet-header {
        flex: 0 0 auto;
        display: flex;
        align-items: flex-start;
        gap: 12px;
      }

      .close-btn {
        flex: 0 0 var(--m3e-close-size);
        width: var(--m3e-close-size);
        height: var(--m3e-close-size);
        align-self: flex-start;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .close-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .close-btn svg {
        width: 24px;
        height: 24px;
      }

      .close-btn .icon-mobile {
        display: grid;
        place-items: center;
      }

      .close-btn .icon-desktop {
        display: none;
      }

      @media (min-width: 768px) {
        .sheet-handle-zone {
          display: none;
        }

        .close-btn .icon-mobile {
          display: none;
        }

        .close-btn .icon-desktop {
          display: block;
        }
      }

      .header-text {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .header-title {
        margin: 0;
        font-size: 20px;
        line-height: 24px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .readout-row {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .readout-dot {
        width: 10px;
        height: 10px;
        border-radius: 9999px;
        flex-shrink: 0;
        box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.14);
      }

      .readout-text {
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .apply-btn {
        min-height: 40px;
        padding: 0 16px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-primary-container, #344479);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .apply-btn:active {
        transform: scale(0.95);
      }

      .mode-tabs {
        width: 100%;
      }

      .mode-tab {
        flex: 1 1 0;
        min-height: 48px;
        --m3e-connected-outer-radius: 24px;
        padding: 0 16px;
        border: 0;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
      }

      .mode-tab.is-active {
        background: var(--md-sys-color-primary-container, #344479);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .mode-tab svg {
        width: 20px;
        height: 20px;
        flex-shrink: 0;
      }

      .picker-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 20px;
        padding-top: 4px;
      }

      .hs-wheel {
        position: relative;
        flex-shrink: 0;
        width: 224px;
        height: 224px;
        border-radius: 50%;
        cursor: crosshair;
        touch-action: none;
        background:
          radial-gradient(circle closest-side, #ffffff 0%, rgba(255, 255, 255, 0) 90%),
          conic-gradient(
            from 90deg,
            #ff0000 0deg,
            #ffff00 60deg,
            #00ff00 120deg,
            #00ffff 180deg,
            #0000ff 240deg,
            #ff00ff 300deg,
            #ff0000 360deg
          );
      }

      .wheel-thumb {
        position: absolute;
        width: 36px;
        height: 36px;
        margin-left: -18px;
        margin-top: -18px;
        border-radius: 50%;
        border: 3px solid #ffffff;
        box-shadow:
          0 0 0 1px rgba(0, 0, 0, 0.22),
          0 3px 10px rgba(0, 0, 0, 0.28);
        pointer-events: none;
        transition:
          left var(--m3e-spring-spatial-fast),
          top var(--m3e-spring-spatial-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .wheel-thumb.is-dragging {
        transition: none;
        transform: scale(1.18);
      }

      .temp-capsule {
        position: relative;
        flex-shrink: 0;
        width: 128px;
        height: 240px;
        border-radius: 9999px;
        overflow: hidden;
        cursor: ns-resize;
        touch-action: none;
        background: linear-gradient(180deg, #ff9d3b 0%, #ffd59e 42%, #f4f6ff 72%, #b8d4ff 100%);
      }

      .temp-indicator {
        position: absolute;
        left: 12px;
        right: 12px;
        height: 8px;
        margin-top: -4px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface, #131316);
        opacity: 0.85;
        pointer-events: none;
        transition: top var(--m3e-spring-spatial-fast);
      }

      .temp-indicator.is-dragging {
        transition: none;
      }

      .swatch-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 12px;
      }

      .swatch-btn {
        width: 44px;
        height: 44px;
        border: 0;
        padding: 0;
        border-radius: 50%;
        box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12);
        cursor: pointer;
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-spatial-fast);
      }

      .swatch-btn.is-selected {
        border-radius: 16px;
        outline: 2px solid var(--md-sys-color-primary, #adc6ff);
        outline-offset: 2px;
      }

      .swatch-btn:active {
        transform: scale(0.9);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-color-selector': M3EColorSelector;
  }
}
