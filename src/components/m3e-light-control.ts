import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import { triggerHaptic } from '../utils/haptics';
import { ScrollFadeController } from '../utils/scroll-fade';
import {
  OPTIMISTIC_PROP,
  OptimisticStateController,
} from '../controllers/optimistic-state-controller';
import { supportsLightDimming } from '../utils/header-defaults';
import './m3e-loading-indicator';
import './m3e-toggle-control';

export { supportsLightDimming };

export type M3ELightPickerMode = 'device_scenes' | 'entity_effects' | 'color';

export interface M3ELightPickerOption {
  kind: 'scene' | 'select' | 'effect';
  id: string;
  label: string;
  entityId?: string;
  value?: string;
}

export interface M3ELightPickerTarget {
  mode: M3ELightPickerMode;
  options: M3ELightPickerOption[];
  supportsColor: boolean;
  supportsTemp: boolean;
}

const SCENE_SELECT_RE = /scene|effect|scena|effetto/i;

function cleanDeviceSceneName(
  hass: HomeAssistant,
  lightEntityId: string,
  scene: HassEntity,
): string {
  const raw = (scene.attributes.friendly_name || scene.entity_id.replace(/^scene\./, '')).trim();
  const lightEnt = hass.states[lightEntityId];
  const deviceId = hass.entities?.[lightEntityId]?.device_id;
  const dev = deviceId ? hass.devices?.[deviceId] : undefined;
  const candidates = [
    String(scene.attributes.group_name ?? ''),
    dev?.name_by_user ?? '',
    dev?.name ?? '',
    lightEnt?.attributes.friendly_name ?? '',
  ];

  for (const prefix of candidates) {
    const p = prefix.trim();
    if (p && raw.length > p.length && raw.toLowerCase().startsWith(p.toLowerCase())) {
      const rest = raw.slice(p.length).replace(/^[\s\-–—:]+/, '').trim();
      if (rest) return rest.charAt(0).toUpperCase() + rest.slice(1);
    }
  }
  return raw;
}

export function resolveLightPickerTarget(
  hass?: HomeAssistant,
  entityId?: string,
  extraScenes?: string[],
): M3ELightPickerTarget | null {
  if (!hass || !entityId) return null;
  const ent = hass.states[entityId];
  const modes = Array.isArray(ent?.attributes.supported_color_modes)
    ? (ent!.attributes.supported_color_modes as string[])
    : [];
  const supportsColor = modes.some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m));
  const supportsTemp = modes.includes('color_temp');

  // 1. Priority: scene.* (and scene/effect select.*) associated with same device_id
  const deviceOptions: M3ELightPickerOption[] = [];
  const seen = new Set<string>();

  const addScene = (id: string) => {
    if (seen.has(id) || !id.startsWith('scene.')) return;
    const st = hass.states[id];
    if (!st) return;
    seen.add(id);
    deviceOptions.push({
      kind: 'scene',
      id,
      entityId: id,
      label: cleanDeviceSceneName(hass, entityId, st),
    });
  };

  if (Array.isArray(extraScenes)) {
    for (const id of extraScenes) addScene(id);
  }

  const deviceId = hass.entities?.[entityId]?.device_id ?? null;
  if (deviceId && hass.entities) {
    for (const [id, entry] of Object.entries(hass.entities)) {
      if (entry.device_id !== deviceId) continue;
      if (id.startsWith('scene.')) {
        addScene(id);
      } else if (id.startsWith('select.')) {
        const sel = hass.states[id];
        if (!sel) continue;
        const name = String(sel.attributes.friendly_name ?? '');
        if (!SCENE_SELECT_RE.test(id) && !SCENE_SELECT_RE.test(name)) continue;
        const opts = Array.isArray(sel.attributes.options) ? (sel.attributes.options as string[]) : [];
        for (const rawOpt of opts) {
          const val = String(rawOpt ?? '').trim();
          if (!val) continue;
          const key = `select:${id}:${val}`;
          if (seen.has(key)) continue;
          seen.add(key);
          deviceOptions.push({
            kind: 'select',
            id: key,
            entityId: id,
            value: val,
            label: val.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
          });
        }
      }
    }
  }

  if (deviceOptions.length > 0) {
    return { mode: 'device_scenes', options: deviceOptions, supportsColor, supportsTemp };
  }

  // 2. Priority: light entity attributes.effect_list
  const effectList = ent?.attributes.effect_list;
  if (Array.isArray(effectList) && effectList.length > 0) {
    const effectOptions: M3ELightPickerOption[] = [];
    for (const rawEff of effectList) {
      const eff = String(rawEff ?? '').trim();
      if (!eff) continue;
      const key = `effect:${eff}`;
      if (seen.has(key)) continue;
      seen.add(key);
      effectOptions.push({
        kind: 'effect',
        id: key,
        value: eff,
        label: eff.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
      });
    }
    if (effectOptions.length > 0) {
      return { mode: 'entity_effects', options: effectOptions, supportsColor, supportsTemp };
    }
  }

  // 3. Priority: color / color_temp picker
  if (supportsColor || supportsTemp) {
    return { mode: 'color', options: [], supportsColor, supportsTemp };
  }

  return null;
}

export function activateLightPickerOption(
  hass: HomeAssistant,
  lightEntityId: string,
  opt: M3ELightPickerOption,
): void {
  if (opt.kind === 'scene') {
    hass.callService('scene', 'turn_on', { entity_id: opt.entityId ?? opt.id });
  } else if (opt.kind === 'select' && opt.entityId && opt.value !== undefined) {
    hass.callService('select', 'select_option', { entity_id: opt.entityId, option: opt.value });
  } else if (opt.kind === 'effect' && opt.value !== undefined) {
    hass.callService('light', 'turn_on', { entity_id: lightEntityId, effect: opt.value });
  }
}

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
  @property({ attribute: false }) public extraScenes?: string[];

  @state() private _dragging = false;
  @state() private _selectedSwatch = '';

  @query('.swatch-bar') private _swatchBarEl?: HTMLDivElement;

  private _pointerId: number | null = null;
  private _lastEdgeHit: 'min' | 'max' | null = null;
  private _lastHapticPct: number | null = null;
  private readonly _pending = new PendingActionController(this);
  private readonly _optimistic = new OptimisticStateController<number>(this);
  private readonly _scrollFade = new ScrollFadeController(this);

  protected updated(): void {
    this._scrollFade.attach(this._swatchBarEl);
  }

  private get _entity(): HassEntity | undefined {
    return this.hass && this.entityId ? this.hass.states[this.entityId] : undefined;
  }

  private _hassBrightnessPct(ent?: HassEntity): number {
    if (typeof this.overridePct === 'number') {
      return Math.max(0, Math.min(100, Math.round(this.overridePct)));
    }
    if (!ent || ent.state !== 'on') return 0;
    const b = ent.attributes.brightness;
    return typeof b === 'number' ? Math.max(1, Math.round((b / 255) * 100)) : 100;
  }

  protected willUpdate(changedProps: PropertyValues): void {
    if (changedProps.has('entityId') && changedProps.get('entityId') !== undefined) {
      this._selectedSwatch = '';
    }
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('hass') && this.entityId && this.hass) {
      const ent = this.hass.states[this.entityId];
      this._pending.sync('light', `${ent?.state ?? ''}|${ent?.attributes.brightness ?? ''}`);
      this._optimistic.syncFromHass(this._hassBrightnessPct(ent));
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
      changedProps.has('extraScenes') ||
      changedProps.has('_dragging') ||
      changedProps.has('_selectedSwatch') ||
      changedProps.has(PENDING_PROP) ||
      changedProps.has(OPTIMISTIC_PROP)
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
    return this._optimistic.resolve(this._hassBrightnessPct(this._entity));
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
    this._optimistic.commit(pct, 10000, this._hassBrightnessPct(this._entity));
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
    const initial = this._pctFromPointer(e.clientY, el);
    this._lastEdgeHit = initial <= 0 ? 'min' : initial >= 100 ? 'max' : null;
    this._lastHapticPct = initial;
    this._optimistic.startDrag(initial);
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    e.preventDefault();
    const prev = this._optimistic.value;
    const next = this._pctFromPointer(e.clientY, e.currentTarget as HTMLElement);
    if (next !== prev) {
      this._optimistic.updateDrag(next);
      const edge: 'min' | 'max' | null = next <= 0 ? 'min' : next >= 100 ? 'max' : null;
      if (edge && edge !== this._lastEdgeHit) {
        this._lastEdgeHit = edge;
        this._lastHapticPct = next;
        triggerHaptic('medium');
      } else if (!edge) {
        this._lastEdgeHit = null;
        if (this._lastHapticPct === null || Math.abs(next - this._lastHapticPct) >= 2) {
          this._lastHapticPct = next;
          triggerHaptic('selection', { throttleMs: 35 });
        }
      }
    }
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const finalPct = this._computePct();
    this._pointerId = null;
    this._dragging = false;
    this._lastEdgeHit = null;
    this._lastHapticPct = null;
    this._commitBrightness(finalPct);
  };

  private _onPointerCancel = (e: PointerEvent): void => {
    if (!this._dragging || e.pointerId !== this._pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    this._pointerId = null;
    this._dragging = false;
    this._lastEdgeHit = null;
    this._lastHapticPct = null;
    this._optimistic.cancelDrag();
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

    // On/Off-only light (or non-light switch in a light group): render native vertical toggle primitive
    if (ent && typeof this.overridePct !== 'number' && !supportsLightDimming(ent)) {
      return html`
        <div class="capsule-stage is-toggle-only ${this.compact ? 'is-compact' : ''}">
          <m3e-toggle-control
            .hass=${this.hass}
            .entityId=${this.entityId}
          ></m3e-toggle-control>
        </div>
      `;
    }

    const pickerTarget = this.showColorPicker
      ? resolveLightPickerTarget(this.hass, this.entityId, this.extraScenes)
      : null;

    const pct = this._computePct();
    const isOn = this._dragging ? pct > 0 : this._optimistic.isHolding ? pct > 0 : pct > 0 || ent?.state === 'on';
    const accent = this._computeAccent();
    const swatches = this._resolveSwatches();
    const hasBar = pickerTarget !== null || swatches.length > 0;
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
              <div class="swatch-bar m3e-bleed-x m3e-scroll-fade">
                ${pickerTarget
                  ? html`
                      <button
                        type="button"
                        class="swatch-item swatch-action-btn"
                        aria-label=${pickerTarget.mode === 'color'
                          ? isIt
                            ? 'Selettore colore'
                            : 'Color picker'
                          : isIt
                            ? 'Scene ed effetti'
                            : 'Scenes & effects'}
                        @pointerdown=${m3ePress}
                        @click=${() => {
                          this.dispatchEvent(
                            new CustomEvent<{
                              entityId: string;
                              mode: M3ELightPickerMode;
                              target: M3ELightPickerTarget;
                            }>('m3e-open-light-picker', {
                              bubbles: true,
                              composed: true,
                              detail: {
                                entityId: this.entityId,
                                mode: pickerTarget.mode,
                                target: pickerTarget,
                              },
                            }),
                          );
                        }}
                      >
                        <ha-icon
                          icon=${pickerTarget.mode === 'color' ? 'mdi:palette' : 'mdi:auto-fix'}
                        ></ha-icon>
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
                        triggerHaptic('selection');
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
        flex-shrink: 0;
        width: 100%;
        max-width: 100%;
        min-width: 0;
        overflow: visible;
        box-sizing: border-box;
      }

      .capsule-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        flex-shrink: 0;
        gap: 16px;
        padding-block: 4px;
        width: 100%;
        max-width: 100%;
        min-width: 0;
        overflow: visible;
        box-sizing: border-box;
      }

      .capsule-wrapper {
        position: relative;
        flex: 0 0 auto;
        margin-inline: auto;
        width: clamp(148px, 42vw, 176px);
        height: clamp(230px, 38dvh, 320px);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .capsule-stage.is-compact .capsule-wrapper {
        flex: 0 0 auto;
        width: 148px;
        height: 240px;
      }

      @media (min-width: 601px) {
        .capsule-wrapper {
          flex: 0 0 auto;
          width: 168px;
          max-width: 176px;
          height: clamp(260px, 38dvh, 316px);
          margin-inline: auto;
        }

        .capsule-stage.is-compact .capsule-wrapper {
          flex: 0 0 auto;
          width: 148px;
          max-width: 160px;
          height: 240px;
        }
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

      .swatch-bar {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 12px;
        padding-block: 4px;
        padding-inline: max(var(--_m3e-bleed-x, 20px), 16px);
        scroll-padding-inline: max(var(--_m3e-bleed-x, 20px), 16px);
        box-sizing: border-box;
        overflow-x: auto;
        touch-action: pan-x;
        scrollbar-width: none;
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
