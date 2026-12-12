import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type { HassEntity, HomeAssistant, M3ELightCardConfig } from '../types/home-assistant';
import { formatLastChanged } from '../utils/time';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import {
  clearSubSheet,
  closeModalDialog,
  forceCloseDialog,
  openModalDialog,
  popSubSheet,
  pushSubSheet,
  handoffToNativeDialog,
} from '../utils/dialog-motion';
import { resolveEntityName, resolveStateContent } from '../utils/entity-display';
import { getLocale, t } from '../utils/i18n';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import '../components/m3e-loading-indicator';
import '../components/m3e-option-selector';
import '../components/m3e-color-selector';

const DRAG_THRESHOLD_PX = 8;
const LONG_PRESS_MS = 420;

interface LightPreset {
  id: string;
  label: string;
  hex: string;
  rgb: [number, number, number];
  kelvin?: number;
}

type LightSceneItem =
  | { kind: 'scene'; id: string; label: string; entity: HassEntity }
  | { kind: 'effect'; id: string; label: string; effect: string };

const DEFAULT_PRESETS: LightPreset[] = [
  { id: 'warm-gold', label: 'Candle', hex: '#FFE066', rgb: [255, 224, 102], kelvin: 2200 },
  { id: 'warm-amber', label: 'Warm', hex: '#FFE68A', rgb: [255, 230, 138], kelvin: 2700 },
  { id: 'soft-white', label: 'Soft White', hex: '#FFF0B8', rgb: [255, 240, 184], kelvin: 3200 },
  { id: 'neutral', label: 'Neutral', hex: '#FFF7E0', rgb: [255, 247, 224], kelvin: 4000 },
  { id: 'daylight', label: 'Daylight', hex: '#FFFFFF', rgb: [255, 255, 255], kelvin: 5000 },
  { id: 'cool', label: 'Cool', hex: '#E3F2FD', rgb: [227, 242, 253], kelvin: 6500 },
  { id: 'coral', label: 'Coral', hex: '#FFAB91', rgb: [255, 171, 145] },
  { id: 'lavender', label: 'Lavender', hex: '#CE93D8', rgb: [206, 147, 216] },
];

const RECENT_STORAGE_PREFIX = 'm3e-light-recent-colors:';
const MAX_RECENT_COLORS = 6;

function loadRecentPresets(entityId: string): LightPreset[] {
  try {
    const raw = window.localStorage.getItem(`${RECENT_STORAGE_PREFIX}${entityId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is LightPreset =>
        p && typeof p.id === 'string' && typeof p.hex === 'string' && Array.isArray(p.rgb),
    );
  } catch {
    return [];
  }
}

function saveRecentPreset(entityId: string, preset: LightPreset): void {
  try {
    const existing = loadRecentPresets(entityId).filter((p) => p.hex !== preset.hex);
    const next = [preset, ...existing].slice(0, MAX_RECENT_COLORS);
    window.localStorage.setItem(`${RECENT_STORAGE_PREFIX}${entityId}`, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function kelvinToRgb(kelvin: number): [number, number, number] {
  const k = Math.max(2000, Math.min(6500, kelvin));
  if (k <= 2400) return [255, 224, 102];
  if (k <= 2900) return [255, 230, 138];
  if (k <= 3600) return [255, 240, 184];
  if (k <= 4500) return [255, 247, 224];
  if (k <= 5600) return [255, 255, 255];
  return [227, 242, 253];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

@customElement('m3e-light-card')
export class M3ELightCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ELightCardConfig;

  public static getStubConfig(hass?: HomeAssistant): M3ELightCardConfig {
    const firstLight = hass
      ? Object.keys(hass.states).find((id) => id.startsWith('light.'))
      : undefined;
    return {
      type: 'custom:m3e-light-card',
      entity: firstLight ?? 'light.living_room',
      use_light_color: true,
      allow_drag_off: true,
    };
  }

  public static getConfigForm() {
    return {
      schema: [
        {
          name: 'entity',
          required: true,
          selector: {
            entity: {
              domain: ['light', 'cover', 'fan', 'valve', 'humidifier', 'number', 'input_number'],
            },
          },
        },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:text-short',
          title: 'Content',
          schema: [
            {
              name: 'name',
              selector: { entity_name: {} },
              context: { entity: 'entity' },
            },
            { name: 'icon', selector: { icon: {} } },
            {
              name: 'card_style',
              selector: {
                select: {
                  mode: 'dropdown',
                  options: [
                    { value: 'default', label: 'Google Home (Default 28px)' },
                    { value: 'morph', label: 'Google Home Morph (28px ↔ Pillola)' },
                    { value: 'pill', label: 'Pillola piena (M3 Stadium)' },
                    { value: 'expressive', label: 'M3 Expressive Morph (20px ↔ Pillola)' },
                    { value: 'compact', label: 'Compatta (56px / 18px)' },
                  ],
                },
              },
            },
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'use_entity_icon', selector: { boolean: {} } },
                { name: 'hide_state', selector: { boolean: {} } },
              ],
            },
            {
              name: 'state_content',
              selector: { ui_state_content: { allow_name: false } },
              context: { filter_entity: 'entity' },
            },
            { name: 'use_light_color', selector: { boolean: {} } },
          ],
        },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:gesture-tap',
          title: 'Interactions',
          schema: [
            { name: 'allow_drag_off', selector: { boolean: {} } },
            { name: 'scenes', selector: { entity: { domain: 'scene', multiple: true } } },
          ],
        },
      ],
      computeLabel: (schema: { name: string }) => {
        const labels: Record<string, string> = {
          entity: 'Entità (luce, tenda, tapparella, garage, ventola, numero)',
          name: 'Nome',
          icon: 'Icona personalizzata (vuoto = standard Google Home)',
          card_style: 'Design della pillola (Material 3)',
          use_entity_icon: 'Usa icona entità HA (al posto di Google Home)',
          hide_state: 'Nascondi stato',
          state_content: 'Contenuto stato (stato / attributi)',
          use_light_color: 'Usa colore reale della luce',
          allow_drag_off: 'Spegni trascinando a 0%',
          scenes: 'Scene collegate (opzionale, oltre a quelle rilevate dal dispositivo/stanza)',
        };
        return labels[schema.name] ?? schema.name;
      },
    };
  }

  // Tile interaction state
  @state() private _dragging = false;
  @state() private _pressed = false;
  @state() private _dragPct: number | null = null;
  @state() private _optimisticPct: number | null = null;

  // Popup dialog state
  @state() private _popupOpen = false;
  @state() private _popupDragging = false;
  @state() private _popupDragPct: number | null = null;
  @state() private _selectedPresetId: string | null = null;
  @state() private _scenesSheetOpen = false;
  @state() private _scenesSheetClosing = false;
  @state() private _activeSceneId: string | null = null;
  private _scenesSheetCloseTimer: number | null = null;
  private _optimisticTimer: number | null = null;

  @query('dialog.light-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.tile-card') private _tileEl?: HTMLElement;
  @query('.dialog-surface') private _dialogSurfaceEl?: HTMLElement;

  private _pointerId: number | null = null;
  private _pointerStartX = 0;
  private _pointerStartY = 0;
  private _hasMoved = false;
  private _longPressTriggered = false;
  private _longPressTimer: number | null = null;
  private _prevEntityState?: HassEntity;

  public setConfig(config: M3ELightCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-light-card: you must define an entity');
    }
    this._config = {
      use_light_color: true,
      allow_drag_off: true,
      ...config,
    };
  }

  public getCardSize(): number {
    return 2;
  }

  public getGridOptions() {
    return { rows: 'auto' as const, min_rows: 1, columns: 6, min_columns: 3 };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._scenesSheetCloseTimer !== null) {
      window.clearTimeout(this._scenesSheetCloseTimer);
      this._scenesSheetCloseTimer = null;
    }
    this._clearOptimisticHold();
    clearSubSheet(this._scenesSheetToken);
    this._scenesSheetToken = null;
    forceCloseDialog(this._dialogEl, this._dialogSurfaceEl, () => {
      this._popupOpen = false;
      this._scenesSheetOpen = false;
      this._scenesSheetClosing = false;
    });
    this._clearLongPress();
  }

  private _scenesSheetToken: number | null = null;
  private readonly _pending = new PendingActionController(this);

  private _openScenesSheet(): void {
    if (this._scenesSheetCloseTimer !== null) {
      window.clearTimeout(this._scenesSheetCloseTimer);
      this._scenesSheetCloseTimer = null;
    }
    this._scenesSheetClosing = false;
    if (!this._scenesSheetOpen) {
      clearSubSheet(this._scenesSheetToken);
      this._scenesSheetToken = pushSubSheet(() => this._closeScenesSheet(true));
    }
    this._scenesSheetOpen = true;
  }

  private _closeScenesSheet(fromBack = false): void {
    if (!this._scenesSheetOpen || this._scenesSheetClosing) return;
    if (!fromBack) {
      popSubSheet(this._scenesSheetToken);
    }
    this._scenesSheetToken = null;
    this._scenesSheetClosing = true;
    if (this._scenesSheetCloseTimer !== null) {
      window.clearTimeout(this._scenesSheetCloseTimer);
    }
    this._scenesSheetCloseTimer = window.setTimeout(() => {
      this._scenesSheetCloseTimer = null;
      this._scenesSheetClosing = false;
      this._scenesSheetOpen = false;
    }, 320);
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('hass') && this._config && this.hass) {
      const next = this.hass.states[this._config.entity];
      this._pending.sync('toggle', String(next?.state ?? ''));
      if (next !== this._prevEntityState) {
        this._clearOptimisticHold();
      }
    }
    if (
      changedProps.has('_config') ||
      changedProps.has('_dragging') ||
      changedProps.has('_pressed') ||
      changedProps.has('_dragPct') ||
      changedProps.has('_optimisticPct') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_popupDragging') ||
      changedProps.has('_popupDragPct') ||
      changedProps.has('_selectedPresetId') ||
      changedProps.has('_scenesSheetOpen') ||
      changedProps.has('_scenesSheetClosing') ||
      changedProps.has('_activeSceneId') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }

    if (changedProps.has('hass') && this._config && this.hass) {
      const nextEntity = this.hass.states[this._config.entity];
      if (nextEntity !== this._prevEntityState) {
        this._prevEntityState = nextEntity;
        return true;
      }
      return false;
    }

    return false;
  }

  private get _entity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    return this.hass.states[this._config.entity];
  }

  private get _domain(): string {
    return (this._config?.entity ?? '').split('.')[0] || 'light';
  }

  private get _isLight(): boolean {
    return this._domain === 'light';
  }

  private _clearOptimisticHold(): void {
    if (this._optimisticTimer !== null) {
      window.clearTimeout(this._optimisticTimer);
      this._optimisticTimer = null;
    }
    this._optimisticPct = null;
  }

  private _setOptimisticHold(pct: number): void {
    if (this._optimisticTimer !== null) {
      window.clearTimeout(this._optimisticTimer);
    }
    this._optimisticPct = pct;
    this._optimisticTimer = window.setTimeout(() => {
      this._optimisticTimer = null;
      this._optimisticPct = null;
    }, 10000);
  }

  private get _isOn(): boolean {
    if (this._popupDragging && this._popupDragPct !== null) {
      return this._popupDragPct > 0;
    }
    if (this._dragging && this._dragPct !== null) {
      return this._dragPct > 0;
    }
    if (this._optimisticPct !== null) {
      return this._optimisticPct > 0;
    }
    const entity = this._entity;
    if (!entity) return false;
    const dom = this._domain;
    if (dom === 'cover' || dom === 'valve') {
      const pos = entity.attributes.current_position;
      if (typeof pos === 'number') return pos > 0;
      return entity.state === 'open' || entity.state === 'opening';
    }
    if (dom === 'number' || dom === 'input_number') {
      const min = Number(entity.attributes.min ?? 0);
      const val = Number(entity.state);
      return Number.isFinite(val) && val > min;
    }
    return entity.state === 'on';
  }

  private get _isUnavailable(): boolean {
    const s = this._entity?.state;
    return !s || s === 'unavailable' || s === 'unknown';
  }

  private get _supportsLevel(): boolean {
    const entity = this._entity;
    if (!entity) return false;
    const dom = this._domain;
    if (dom === 'light') {
      if (typeof entity.attributes.brightness === 'number') return true;
      const modes = entity.attributes.supported_color_modes;
      if (!Array.isArray(modes)) return true;
      return modes.some((m) => m !== 'onoff');
    }
    if (dom === 'cover' || dom === 'valve') {
      return (
        typeof entity.attributes.current_position === 'number' ||
        (Number(entity.attributes.supported_features ?? 0) & 4) !== 0
      );
    }
    if (dom === 'fan') {
      return (
        typeof entity.attributes.percentage === 'number' ||
        (Number(entity.attributes.supported_features ?? 0) & 1) !== 0
      );
    }
    if (dom === 'humidifier') {
      return typeof entity.attributes.humidity === 'number';
    }
    if (dom === 'number' || dom === 'input_number') {
      const min = Number(entity.attributes.min ?? 0);
      const max = Number(entity.attributes.max ?? 100);
      return Number.isFinite(min) && Number.isFinite(max) && max > min;
    }
    return false;
  }

  private get _levelPct(): number {
    if (this._popupDragging && this._popupDragPct !== null) {
      return this._popupDragPct;
    }
    if (this._dragging && this._dragPct !== null) {
      return this._dragPct;
    }
    if (this._optimisticPct !== null) {
      return this._optimisticPct;
    }
    const entity = this._entity;
    if (!entity) return 0;
    const dom = this._domain;
    if (dom === 'cover' || dom === 'valve') {
      const pos = entity.attributes.current_position;
      if (typeof pos === 'number') return Math.max(0, Math.min(100, Math.round(pos)));
      return this._isOn ? 100 : 0;
    }
    if (dom === 'fan') {
      if (!this._isOn) return 0;
      const p = entity.attributes.percentage;
      if (typeof p === 'number') return Math.max(1, Math.min(100, Math.round(p)));
      return 100;
    }
    if (dom === 'humidifier') {
      if (!this._isOn) return 0;
      const minH = Number(entity.attributes.min_humidity ?? 0);
      const maxH = Number(entity.attributes.max_humidity ?? 100);
      const curH = Number(entity.attributes.humidity);
      if (Number.isFinite(curH) && maxH > minH) {
        return Math.max(0, Math.min(100, Math.round(((curH - minH) / (maxH - minH)) * 100)));
      }
      return 100;
    }
    if (dom === 'number' || dom === 'input_number') {
      const min = Number(entity.attributes.min ?? 0);
      const max = Number(entity.attributes.max ?? 100);
      const val = Number(entity.state);
      if (Number.isFinite(val) && max > min) {
        return Math.max(0, Math.min(100, Math.round(((val - min) / (max - min)) * 100)));
      }
      return 0;
    }
    if (!this._isOn) return 0;
    const b = entity.attributes.brightness;
    if (typeof b !== 'number') return 100;
    return Math.max(1, Math.min(100, Math.round((b / 255) * 100)));
  }

  private _formatNonLightValue(pct: number): string {
    const entity = this._entity;
    const dom = this._domain;
    if ((dom === 'number' || dom === 'input_number') && entity) {
      const min = Number(entity.attributes.min ?? 0);
      const max = Number(entity.attributes.max ?? 100);
      const step = Number(entity.attributes.step ?? 1);
      const raw = min + (pct / 100) * (max - min);
      const snapped =
        step > 0 ? Math.round((raw - min) / step) * step + min : raw;
      const clamped = Math.max(min, Math.min(max, snapped));
      const decimals = step > 0 && step < 1 ? Math.min(2, String(step).split('.')[1]?.length ?? 1) : 0;
      const unit = String(entity.attributes.unit_of_measurement ?? '').trim();
      const valStr = decimals > 0 ? clamped.toFixed(decimals) : String(Math.round(clamped));
      return unit ? `${valStr} ${unit}` : valStr;
    }
    if (dom === 'humidifier' && entity) {
      const minH = Number(entity.attributes.min_humidity ?? 0);
      const maxH = Number(entity.attributes.max_humidity ?? 100);
      const val = Math.round(minH + (pct / 100) * (maxH - minH));
      return `${val}%`;
    }
    return `${pct}%`;
  }

  private get _activeRgb(): [number, number, number] | null {
    if (!this._isLight || this._config?.use_light_color === false) return null;
    const attrs = this._entity?.attributes;
    if (!attrs) return null;
    if (Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3) {
      return attrs.rgb_color as [number, number, number];
    }
    if (typeof attrs.color_temp_kelvin === 'number') {
      return kelvinToRgb(attrs.color_temp_kelvin);
    }
    return null;
  }

  private get _supportsColorTemp(): boolean {
    if (!this._isLight) return false;
    const modes = this._entity?.attributes.supported_color_modes;
    if (!Array.isArray(modes)) return false;
    return modes.includes('color_temp');
  }

  private get _supportsRgb(): boolean {
    if (!this._isLight) return false;
    const modes = this._entity?.attributes.supported_color_modes;
    if (!Array.isArray(modes)) return false;
    return modes.some((m) => ['rgb', 'rgbw', 'rgbww', 'hs', 'xy'].includes(m));
  }

  private get _presets(): LightPreset[] {
    if (!this._supportsRgb && !this._supportsColorTemp) return [];

    const entityId = this._config?.entity ?? '';
    const collected: LightPreset[] = [];
    const seen = new Set<string>();
    const minK = Number(this._entity?.attributes.min_color_temp_kelvin ?? 2000);
    const maxK = Number(this._entity?.attributes.max_color_temp_kelvin ?? 6500);

    const pushUnique = (p: LightPreset) => {
      // For color_temp-only bulbs, skip pure RGB presets that have no kelvin value
      if (!this._supportsRgb && !p.kelvin) return;
      const key = p.kelvin && !this._supportsRgb ? `k:${p.kelvin}` : p.hex.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      collected.push(p);
    };

    // 1. User-configured YAML favorite_colors
    if (Array.isArray(this._config?.favorite_colors)) {
      this._config.favorite_colors.forEach((fav, idx) => {
        const rgb =
          fav.rgb_color ?? (fav.color_temp_kelvin ? kelvinToRgb(fav.color_temp_kelvin) : null);
        if (!rgb) return;
        const hex = rgbToHex(rgb);
        pushUnique({
          id: `cfg-${idx}-${hex}`,
          label: fav.label || (fav.color_temp_kelvin ? `${fav.color_temp_kelvin}K` : hex),
          hex,
          rgb,
          kelvin: fav.color_temp_kelvin,
        });
      });
    }

    // 2. Home Assistant entity registry favorite_colors (when exposed by HA)
    const haFavs = this.hass?.entities?.[entityId]?.options?.light?.favorite_colors;
    if (Array.isArray(haFavs)) {
      haFavs.forEach((fav, idx) => {
        const rgb =
          fav.rgb_color ?? (fav.color_temp_kelvin ? kelvinToRgb(fav.color_temp_kelvin) : null);
        if (!rgb) return;
        const hex = rgbToHex(rgb);
        pushUnique({
          id: `ha-${idx}-${hex}`,
          label: fav.color_temp_kelvin ? `${fav.color_temp_kelvin}K` : hex,
          hex,
          rgb,
          kelvin: fav.color_temp_kelvin,
        });
      });
    }

    // 3. Recently used colors for this entity (stored locally)
    if (entityId) {
      for (const recent of loadRecentPresets(entityId)) {
        pushUnique(recent);
      }
    }

    // 4. Default presets filtered by bulb capabilities (and clamped to bulb kelvin range)
    for (const def of DEFAULT_PRESETS) {
      if (def.kelvin) {
        if (def.kelvin >= minK - 200 && def.kelvin <= maxK + 200) {
          const clampedK = Math.max(minK, Math.min(maxK, def.kelvin));
          pushUnique({ ...def, kelvin: clampedK });
        }
      } else if (this._supportsRgb) {
        pushUnique(def);
      }
    }

    return collected;
  }

  private get _matchedPresetId(): string | null {
    if (this._selectedPresetId) return this._selectedPresetId;
    const rgb = this._activeRgb;
    if (!rgb) return null;
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const p of this._presets) {
      const dist =
        Math.abs(p.rgb[0] - rgb[0]) +
        Math.abs(p.rgb[1] - rgb[1]) +
        Math.abs(p.rgb[2] - rgb[2]);
      if (dist < bestDist) {
        bestDist = dist;
        bestId = p.id;
      }
    }
    return bestDist <= 45 ? bestId : null;
  }

  private _computeColorVars(): string {
    const rgb = this._activeRgb;
    if (!rgb) {
      return `
        --m3e-light-accent: var(--md-sys-color-primary, #4c5c92);
        --m3e-light-on-accent: var(--md-sys-color-on-primary, #ffffff);
      `;
    }
    const hex = rgbToHex(rgb);
    const isBright = relativeLuminance(rgb) > 0.42;
    const onAccent = isBright ? '#3d2f00' : '#ffffff';
    return `
      --m3e-light-accent: ${hex};
      --m3e-light-on-accent: ${onAccent};
    `;
  }

  private _emitLevel(pct: number, optimistic = true): void {
    if (!this.hass || !this._config) return;
    const clampedPct = Math.max(0, Math.min(100, Math.round(pct)));
    if (optimistic) {
      this._setOptimisticHold(clampedPct);
    }
    const entityId = this._config.entity;
    const dom = this._domain;

    if (dom === 'cover') {
      if (this._supportsLevel) {
        this.hass.callService('cover', 'set_cover_position', {
          entity_id: entityId,
          position: clampedPct,
        });
      } else {
        this.hass.callService('cover', clampedPct > 0 ? 'open_cover' : 'close_cover', {
          entity_id: entityId,
        });
      }
      return;
    }

    if (dom === 'valve') {
      if (this._supportsLevel) {
        this.hass.callService('valve', 'set_valve_position', {
          entity_id: entityId,
          position: clampedPct,
        });
      } else {
        this.hass.callService('valve', clampedPct > 0 ? 'open_valve' : 'close_valve', {
          entity_id: entityId,
        });
      }
      return;
    }

    if (dom === 'fan') {
      if (clampedPct <= 0) {
        this.hass.callService('fan', 'turn_off', { entity_id: entityId });
      } else {
        this.hass.callService('fan', 'set_percentage', {
          entity_id: entityId,
          percentage: clampedPct,
        });
      }
      return;
    }

    if (dom === 'humidifier') {
      const minH = Number(this._entity?.attributes.min_humidity ?? 0);
      const maxH = Number(this._entity?.attributes.max_humidity ?? 100);
      const humidity = Math.round(minH + (clampedPct / 100) * (maxH - minH));
      this.hass.callService('humidifier', 'set_humidity', {
        entity_id: entityId,
        humidity,
      });
      return;
    }

    if (dom === 'number' || dom === 'input_number') {
      const min = Number(this._entity?.attributes.min ?? 0);
      const max = Number(this._entity?.attributes.max ?? 100);
      const step = Number(this._entity?.attributes.step ?? 1);
      const raw = min + (clampedPct / 100) * (max - min);
      const snapped = step > 0 ? Math.round((raw - min) / step) * step + min : raw;
      const value = Math.max(min, Math.min(max, snapped));
      this.hass.callService(dom, 'set_value', {
        entity_id: entityId,
        value,
      });
      return;
    }

    if (clampedPct <= 0) {
      this.hass.callService('light', 'turn_off', {
        entity_id: entityId,
      });
    } else {
      this.hass.callService('light', 'turn_on', {
        entity_id: entityId,
        brightness_pct: clampedPct,
      });
    }
  }

  /**
   * Collects scenes/effects strictly belonging to this light device:
   * 1. Manually configured scenes in card settings
   * 2. scene.* entities sharing the exact same device_id (e.g. Philips Hue Room/Zone Controls)
   * 3. Built-in light effects from entity.attributes.effect_list (e.g. Scene, Music, Off)
   */
  private _getAvailableScenes(): LightSceneItem[] {
    if (!this.hass || !this._config || !this._isLight) return [];
    const results: LightSceneItem[] = [];
    const seen = new Set<string>();

    const addScene = (id: string) => {
      if (seen.has(id)) return;
      const st = this.hass?.states[id];
      if (!st || !id.startsWith('scene.')) return;
      seen.add(id);
      results.push({
        kind: 'scene',
        id,
        label: this._cleanSceneName(st),
        entity: st,
      });
    };

    // 1. Manually configured scenes from GUI/YAML
    if (Array.isArray(this._config.scenes)) {
      for (const id of this._config.scenes) {
        addScene(id);
      }
    }

    // 2. Strictly same device_id scenes (e.g. Philips Hue Room/Zone Controls)
    const primaryId = this._config.entity;
    const deviceId = this.hass.entities?.[primaryId]?.device_id ?? null;
    if (deviceId && this.hass.entities) {
      for (const [id, entry] of Object.entries(this.hass.entities)) {
        if (id.startsWith('scene.') && entry.device_id === deviceId) {
          addScene(id);
        }
      }
    }

    // 3. Built-in light effect_list (e.g. Scene, Music, Off, etc.)
    const effectList = this._entity?.attributes.effect_list;
    if (Array.isArray(effectList)) {
      for (const rawEff of effectList) {
        const eff = String(rawEff ?? '').trim();
        if (!eff) continue;
        const key = `effect:${eff}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({
          kind: 'effect',
          id: key,
          label: eff.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
          effect: eff,
        });
      }
    }

    return results;
  }

  private _cleanSceneName(scene: HassEntity): string {
    const raw = (scene.attributes.friendly_name || scene.entity_id.replace('scene.', '')).trim();
    const deviceId = this.hass?.entities?.[this._config?.entity ?? '']?.device_id;
    const dev = deviceId ? this.hass?.devices?.[deviceId] : undefined;
    const candidates = [
      String(scene.attributes.group_name ?? ''),
      dev?.name_by_user ?? '',
      dev?.name ?? '',
      typeof this._config?.name === 'string' ? this._config.name : '',
      this._entity?.attributes.friendly_name ?? '',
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

  private _activateSceneItem(item: LightSceneItem): void {
    if (!this.hass || !this._config) return;
    this._activeSceneId = item.id;
    if (item.kind === 'scene') {
      this.hass.callService('scene', 'turn_on', {
        entity_id: item.entity.entity_id,
      });
    } else {
      this.hass.callService('light', 'turn_on', {
        entity_id: this._config.entity,
        effect: item.effect,
      });
    }
    this._closeScenesSheet();
  }

  private _toggleEntity(): void {
    if (!this.hass || !this._config || this._isUnavailable) return;
    const entityId = this._config.entity;
    const dom = this._domain;
    this._pending.start('toggle', String(this._entity?.state ?? ''));
    if (dom === 'cover') {
      const st = this._entity?.state;
      if (st === 'opening' || st === 'closing') {
        this.hass.callService('cover', 'stop_cover', { entity_id: entityId });
      } else {
        this.hass.callService('cover', this._isOn ? 'close_cover' : 'open_cover', {
          entity_id: entityId,
        });
      }
      return;
    }
    if (dom === 'valve') {
      this.hass.callService('valve', 'toggle', { entity_id: entityId });
      return;
    }
    if (dom === 'fan') {
      this.hass.callService('fan', 'toggle', { entity_id: entityId });
      return;
    }
    if (dom === 'humidifier') {
      this.hass.callService('humidifier', 'toggle', { entity_id: entityId });
      return;
    }
    if (dom === 'number' || dom === 'input_number') {
      const min = Number(this._entity?.attributes.min ?? 0);
      const max = Number(this._entity?.attributes.max ?? 100);
      const val = Number(this._entity?.state ?? min);
      this.hass.callService(dom, 'set_value', {
        entity_id: entityId,
        value: val > min ? min : max,
      });
      return;
    }
    this.hass.callService('light', 'toggle', {
      entity_id: entityId,
    });
  }

  private _selectPreset(preset: LightPreset): void {
    if (!this.hass || !this._config || this._isUnavailable) return;
    this._selectedPresetId = preset.id;
    saveRecentPreset(this._config.entity, preset);
    const data: Record<string, unknown> = {
      entity_id: this._config.entity,
    };
    if (preset.kelvin && this._supportsColorTemp) {
      data.color_temp_kelvin = preset.kelvin;
    } else if (this._supportsRgb) {
      data.rgb_color = preset.rgb;
    }
    this.hass.callService('light', 'turn_on', data);
  }

  private _clearLongPress(): void {
    if (this._longPressTimer !== null) {
      window.clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
  }

  /* =========================================================================
     POPUP OPEN / CLOSE (Container Transform from Tile)
     ========================================================================= */
  public async openPopup(): Promise<void> {
    if (this._isUnavailable) return;
    if (this._popupOpen && this._dialogEl?.open) {
      let isModal = true;
      try {
        isModal = this._dialogEl.matches(':modal');
      } catch {
        // ignore
      }
      if (isModal) return;
      this._popupOpen = false;
    }
    window.getSelection()?.removeAllRanges();
    const tileRect = this._tileEl?.getBoundingClientRect();
    this._scenesSheetOpen = false;
    this._popupOpen = true;
    await this.updateComplete;

    const dialog = this._dialogEl;
    const surface = this._dialogSurfaceEl;
    if (!dialog) {
      this._popupOpen = false;
      return;
    }

    openModalDialog(dialog, surface, {
      originRect: tileRect,
      onRequestClose: () => this.closePopup(),
      onForceReset: () => {
        clearSubSheet(this._scenesSheetToken);
        this._scenesSheetToken = null;
        this._popupOpen = false;
        this._scenesSheetOpen = false;
        this._scenesSheetClosing = false;
      },
    });
  }

  public closePopup(): void {
    clearSubSheet(this._scenesSheetToken);
    this._scenesSheetToken = null;
    closeModalDialog(this._dialogEl, this._dialogSurfaceEl, () => {
      this._popupOpen = false;
      this._scenesSheetOpen = false;
      this._scenesSheetClosing = false;
    });
  }

  private _onDialogBackdropClick = (e: MouseEvent): void => {
    if (e.target === this._dialogEl) {
      this.closePopup();
    }
  };

  private _onDialogCancel = (e: Event): void => {
    e.preventDefault();
    if (this._scenesSheetOpen) {
      this._closeScenesSheet();
    } else {
      this.closePopup();
    }
  };

  /* =========================================================================
     HORIZONTAL TILE POINTER HANDLERS (Tap = Toggle, Drag = Dim, Hold = Popup)
     ========================================================================= */
  private _computeHorizontalPct(clientX: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const pct = Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100);
    return pct === 0 && !this._config?.allow_drag_off ? 1 : pct;
  }

  private _onTilePointerDown = (e: PointerEvent): void => {
    if (this._isUnavailable || e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    this._pointerId = e.pointerId;
    this._pointerStartX = e.clientX;
    this._pointerStartY = e.clientY;
    this._hasMoved = false;
    this._longPressTriggered = false;
    this._pressed = true;
    el.setPointerCapture(e.pointerId);

    this._clearLongPress();
    this._longPressTimer = window.setTimeout(() => {
      if (!this._hasMoved && this._pointerId !== null) {
        this._longPressTriggered = true;
        this._resetTilePointer(el);
        this.openPopup();
      }
    }, LONG_PRESS_MS);
  };

  private _onTilePointerMove = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId || !this._supportsLevel) return;
    const dx = Math.abs(e.clientX - this._pointerStartX);
    const dy = Math.abs(e.clientY - this._pointerStartY);

    if (!this._hasMoved) {
      if (dx < DRAG_THRESHOLD_PX && dy < DRAG_THRESHOLD_PX) return;
      this._clearLongPress();
      if (dy > dx) {
        this._resetTilePointer(e.currentTarget as HTMLElement);
        return;
      }
      this._hasMoved = true;
      this._dragging = true;
    }

    const pct = this._computeHorizontalPct(e.clientX, e.currentTarget as HTMLElement);
    if (pct !== this._dragPct) {
      this._dragPct = pct;
    }
  };

  private _onTilePointerUp = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    const el = e.currentTarget as HTMLElement;
    this._clearLongPress();
    if (!this._longPressTriggered) {
      if (this._hasMoved && this._dragPct !== null) {
        this._emitLevel(this._dragPct, true);
      } else {
        this._toggleEntity();
      }
    }
    this._resetTilePointer(el);
  };

  private _onTilePointerCancel = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    this._clearLongPress();
    this._resetTilePointer(e.currentTarget as HTMLElement);
  };

  private _resetTilePointer(el?: HTMLElement): void {
    if (el && this._pointerId !== null && el.hasPointerCapture(this._pointerId)) {
      el.releasePointerCapture(this._pointerId);
    }
    this._pointerId = null;
    this._dragging = false;
    this._pressed = false;
    this._hasMoved = false;
    this._dragPct = null;
  }

  private _onTileContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    this.openPopup();
  };

  private _onKeyDown = (e: KeyboardEvent): void => {
    if (this._isUnavailable) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      this._toggleEntity();
    } else if (e.key === 'o' || e.key === 'O') {
      e.preventDefault();
      this.openPopup();
    } else if (this._supportsLevel) {
      const step = e.shiftKey ? 10 : 5;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        this._emitLevel(Math.min(100, this._levelPct + step));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        this._emitLevel(Math.max(0, this._levelPct - step));
      }
    }
  };

  /* =========================================================================
     VERTICAL CAPSULE SLIDER POINTER HANDLERS (Popup Dialog)
     ========================================================================= */
  private _computeVerticalPct(clientY: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    const raw = (rect.bottom - clientY) / rect.height;
    const pct = Math.round(Math.max(0, Math.min(1, raw)) * 100);
    return this._isLight ? Math.max(1, pct) : pct;
  }

  private _onCapsulePointerDown = (e: PointerEvent): void => {
    if (this._isUnavailable || (e.pointerType === 'mouse' && e.button !== 0) || !this._supportsLevel) {
      return;
    }
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this._popupDragging = true;
    const pct = this._computeVerticalPct(e.clientY, el);
    this._popupDragPct = pct;
  };

  private _onCapsulePointerMove = (e: PointerEvent): void => {
    if (!this._popupDragging) return;
    e.preventDefault();
    const pct = this._computeVerticalPct(e.clientY, e.currentTarget as HTMLElement);
    if (pct !== this._popupDragPct) {
      this._popupDragPct = pct;
    }
  };

  private _onCapsulePointerUp = (e: PointerEvent): void => {
    if (!this._popupDragging) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    if (this._popupDragPct !== null) {
      this._emitLevel(this._popupDragPct, true);
    }
    this._popupDragging = false;
    this._popupDragPct = null;
  };

  /* =========================================================================
     ICONS
     ========================================================================= */
  private _renderTileIcon(customIcon: string | undefined, isOn: boolean) {
    // Only use <ha-icon> when the user explicitly configured a custom icon in card settings
    if (customIcon && typeof customElements !== 'undefined' && customElements.get('ha-icon')) {
      return html`<ha-icon .icon=${customIcon}></ha-icon>`;
    }
    if ((!this._isLight || this._config?.use_entity_icon) && this._entity && typeof customElements !== 'undefined') {
      if (customElements.get('ha-state-icon')) {
        return html`<ha-state-icon .hass=${this.hass} .stateObj=${this._entity}></ha-state-icon>`;
      }
      const attrIcon = this._entity.attributes.icon;
      if (attrIcon && customElements.get('ha-icon')) {
        return html`<ha-icon .icon=${attrIcon}></ha-icon>`;
      }
    }
    if (!this._isLight) {
      return html`
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M20 19V3H4v16H2v2h20v-2h-2Zm-10 0v-6h4v6h-4Zm6 0v-8H8v8H6V5h12v14h-2Z"
          />
        </svg>
      `;
    }
    return isOn
      ? html`
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 2a7 7 0 0 0-4 12.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26A7 7 0 0 0 12 2Zm-3 18a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1Z"
            />
          </svg>
        `
      : html`
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 2a7 7 0 0 0-4 12.74V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.26A7 7 0 0 0 12 2Zm2 11.7-.5.35V16h-3v-1.95l-.5-.35a5 5 0 1 1 4 0ZM9 20a1 1 0 0 0 1 1h4a1 1 0 0 0 1-1v-1H9v1Z"
            />
          </svg>
        `;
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

  /* =========================================================================
     RENDER
     ========================================================================= */
  protected render() {
    if (!this._config) return nothing;
    const entity = this._entity;
    const name = resolveEntityName(this.hass, entity, this._config.name, this._config.entity);
    const customIcon = this._config.icon?.trim() || undefined;
    const isIt = getLocale(this.hass) === 'it';
    const isLight = this._isLight;
    const dom = this._domain;
    const isOn = this._isOn;
    const supportsLevel = this._supportsLevel;
    const pct = this._levelPct;
    const fillScale = isOn ? pct / 100 : 0;
    const formattedVal = isLight ? `${pct}%` : this._formatNonLightValue(pct);

    let baseSubtitle: string;
    if (this._isUnavailable) {
      baseSubtitle = 'Offline';
    } else if (this._dragging && supportsLevel) {
      baseSubtitle = formattedVal;
    } else if (!isLight) {
      if (dom === 'cover' || dom === 'valve') {
        const st = entity?.state;
        if (st === 'opening') baseSubtitle = isIt ? 'Apertura…' : 'Opening…';
        else if (st === 'closing') baseSubtitle = isIt ? 'Chiusura…' : 'Closing…';
        else if (!isOn || pct <= 0) baseSubtitle = isIt ? 'Chiuso' : 'Closed';
        else if (!supportsLevel || pct >= 100) baseSubtitle = isIt ? 'Aperto' : 'Open';
        else baseSubtitle = `${isIt ? 'Aperto' : 'Open'} · ${pct}%`;
      } else if (dom === 'number' || dom === 'input_number') {
        baseSubtitle = formattedVal;
      } else {
        baseSubtitle = isOn ? (supportsLevel ? `On · ${formattedVal}` : 'On') : 'Off';
      }
    } else {
      baseSubtitle = isOn ? (supportsLevel ? `On · ${pct}%` : 'On') : 'Off';
    }

    const hideState = Boolean(this._config.hide_state);
    const stateContentVal =
      !hideState && !this._dragging
        ? resolveStateContent(this.hass, entity, this._config.state_content, baseSubtitle)
        : null;
    const subtitle = hideState && !this._dragging ? '' : (stateContentVal ?? baseSubtitle);

    const colorVars = this._computeColorVars();
    const matchedPreset = this._matchedPresetId;
    const scenes = this._popupOpen ? this._getAvailableScenes() : [];
    const lastChanged = this._popupOpen ? formatLastChanged(entity?.last_changed) : null;

    const styleClass = `style-${this._config.card_style ?? 'default'}`;

    return html`
      <ha-card
        class="tile-card ${styleClass} ${isOn ? 'is-on' : 'is-off'} ${this._dragging ? 'is-dragging' : ''} ${this._pressed ? 'is-pressed' : ''} ${this._isUnavailable ? 'is-unavailable' : ''}"
        style="${colorVars} --fill-pct: ${isOn ? pct : 0}%; --fill-scale: ${fillScale};"
        role="slider"
        tabindex="0"
        aria-label=${name}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow=${pct}
        aria-valuetext=${subtitle}
        @pointerdown=${this._onTilePointerDown}
        @pointermove=${this._onTilePointerMove}
        @pointerup=${this._onTilePointerUp}
        @pointercancel=${this._onTilePointerCancel}
        @contextmenu=${this._onTileContextMenu}
        @keydown=${this._onKeyDown}
      >
        <div class="tile-track" aria-hidden="true">
          <div class="tile-fill"></div>
        </div>
        <div class="state-layer" aria-hidden="true"></div>

        <div class="tile-content">
          <span class="bulb-icon">
            ${this._pending.isPending('toggle')
              ? html`<m3e-loading-indicator size="22"></m3e-loading-indicator>`
              : this._renderTileIcon(customIcon, isOn)}
          </span>
          <div class="meta">
            <span class="title">${name}</span>
            ${subtitle ? html`<span class="subtitle">${subtitle}</span>` : nothing}
          </div>
          ${this._isUnavailable
            ? html`
                <span class="offline-badge" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path
                      fill="currentColor"
                      d="M4.47 21h15.06c1.54 0 2.5-1.67 1.73-3L13.73 4.99c-.77-1.33-2.69-1.33-3.46 0L2.74 18c-.77 1.33.19 3 1.73 3ZM12 14a1 1 0 0 1-1-1v-2a1 1 0 1 1 2 0v2a1 1 0 0 1-1 1Zm1 4h-2v-2h2v2Z"
                    />
                  </svg>
                </span>
              `
            : nothing}
        </div>
      </ha-card>

      <dialog
        class="light-dialog"
        style="${colorVars}"
        @click=${this._onDialogBackdropClick}
        @cancel=${this._onDialogCancel}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
      >
        ${this._popupOpen
          ? html`
              <div class="dialog-surface ${isOn ? 'is-on' : 'is-off'}">
                <header class="dialog-header">
                  <button
                    type="button"
                    class="icon-btn"
                    @click=${() => this.closePopup()}
                    aria-label="Close"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41Z"
                      />
                    </svg>
                  </button>
                  <div class="dialog-title-wrap">
                    <span class="dialog-title">${name}</span>
                    ${lastChanged
                      ? html`<span class="dialog-last-changed">${lastChanged}</span>`
                      : nothing}
                  </div>
                  <div class="header-actions">
                    ${isLight
                      ? html`
                          <button
                            type="button"
                            class="icon-btn"
                            aria-label=${t(this.hass, 'history')}
                            title=${t(this.hass, 'history_tooltip')}
                            @click=${() => {
                              const eid = this._config?.entity;
                              if (!eid) return;
                              handoffToNativeDialog(
                                this._dialogEl,
                                this._dialogSurfaceEl,
                                () => {
                                  this._popupOpen = false;
                                  this._scenesSheetOpen = false;
                                },
                                () => {
                                  this.dispatchEvent(
                                    new CustomEvent('hass-more-info', {
                                      bubbles: true,
                                      composed: true,
                                      detail: { entityId: eid, view: 'history' },
                                    }),
                                  );
                                },
                              );
                            }}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path
                                fill="currentColor"
                                d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18Zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12Z"
                              />
                            </svg>
                          </button>
                        `
                      : html`
                          <button
                            type="button"
                            class="icon-btn"
                            aria-label="More info"
                              @click=${() => {
                                const eid = this._config?.entity;
                                if (!eid) return;
                                handoffToNativeDialog(
                                  this._dialogEl,
                                  this._dialogSurfaceEl,
                                  () => {
                                    this._popupOpen = false;
                                    this._scenesSheetOpen = false;
                                  },
                                  () => {
                                    this.dispatchEvent(
                                      new CustomEvent('hass-more-info', {
                                        bubbles: true,
                                        composed: true,
                                        detail: { entityId: eid },
                                      }),
                                    );
                                  },
                                );
                              }}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path
                                fill="currentColor"
                                d="M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2Zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2Zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2Z"
                              />
                            </svg>
                          </button>
                        `}
                    ${isLight || dom === 'fan' || dom === 'humidifier'
                      ? html`
                          <button
                            type="button"
                            class="power-btn ${isOn ? 'is-on' : ''}"
                            @click=${this._toggleEntity}
                            aria-label="${isOn ? t(this.hass, 'turn_off') : t(this.hass, 'turn_on')} ${name}"
                          >
                            ${this._pending.isPending('toggle')
                              ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                              : html`
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                      fill="currentColor"
                                      d="M13 3h-2v10h2V3Zm4.83 2.17-1.42 1.42A6.92 6.92 0 0 1 19 12a7 7 0 1 1-11.41-5.41L6.17 5.17A8.93 8.93 0 0 0 3 12a9 9 0 0 0 18 0c0-2.74-1.23-5.18-3.17-6.83Z"
                                    />
                                  </svg>
                                `}
                          </button>
                        `
                      : nothing}
                  </div>
                </header>

                ${isLight
                  ? html`
                      <div class="capsule-stage">
                        <div
                          class="capsule-wrapper ${isOn ? 'is-on' : 'is-off'} ${this._popupDragging ? 'is-dragging' : ''}"
                          style="--fill-pct: ${isOn ? pct : 0}%; --fill-scale: ${fillScale};"
                        >
                          <!-- Floating percentage tooltip on the left during drag -->
                          <div
                            class="drag-tooltip ${this._popupDragging ? 'visible' : ''}"
                            aria-hidden="true"
                          >
                            ${pct}%
                          </div>

                          <!-- Vertical clipped-fill capsule slider -->
                          <div
                            class="capsule-slider"
                            role="slider"
                            tabindex="0"
                            aria-label="${name} brightness"
                            aria-valuemin="0"
                            aria-valuemax="100"
                            aria-valuenow=${pct}
                            aria-valuetext=${isOn ? `${pct}%` : 'Off'}
                            @pointerdown=${this._onCapsulePointerDown}
                            @pointermove=${this._onCapsulePointerMove}
                            @pointerup=${this._onCapsulePointerUp}
                            @pointercancel=${this._onCapsulePointerUp}
                            @keydown=${this._onKeyDown}
                          >
                            <div class="capsule-fill"></div>

                            <!-- Base sun icon (light/muted on empty track) -->
                            <div class="sun-layer sun-base" aria-hidden="true">
                              ${this._renderSunIcon()}
                            </div>

                            <!-- Clipped sun icon (dark contrast on active fill, exact horizontal split) -->
                            ${isOn
                              ? html`
                                  <div class="sun-layer sun-filled" aria-hidden="true">
                                    ${this._renderSunIcon()}
                                  </div>
                                `
                              : nothing}
                          </div>
                        </div>

                        <div class="readout">
                          <span class="readout-value">${isOn ? `${pct}%` : 'Off'}</span>
                          <span class="readout-label ${isOn ? '' : 'hidden'}">Brightness</span>
                        </div>
                      </div>
                    `
                  : html`
                      <div class="cover-stage">
                        <div
                          class="cover-pill-wrapper ${this._popupDragging ? 'is-dragging' : ''}"
                          style="--fill-pct: ${fillScale * 100}%; --fill-scale: ${fillScale};"
                        >
                          <div
                            class="cover-pill-slider ${supportsLevel ? '' : 'is-binary'}"
                            role="slider"
                            tabindex="0"
                            aria-label=${name}
                            aria-valuemin="0"
                            aria-valuemax="100"
                            aria-valuenow=${pct}
                            aria-valuetext=${formattedVal}
                            @pointerdown=${this._onCapsulePointerDown}
                            @pointermove=${this._onCapsulePointerMove}
                            @pointerup=${this._onCapsulePointerUp}
                            @pointercancel=${this._onCapsulePointerUp}
                            @click=${() => {
                              if (!supportsLevel) this._toggleEntity();
                            }}
                            @keydown=${this._onKeyDown}
                          >
                            <div class="cover-pill-fill"></div>
                            <div class="cover-pill-center" aria-hidden="true">
                              <span class="cover-pill-icon">
                                ${this._renderTileIcon(customIcon, isOn)}
                              </span>
                              <span class="cover-pill-val">
                                ${supportsLevel ? formattedVal : baseSubtitle}
                              </span>
                            </div>
                          </div>
                        </div>

                        ${(dom === 'cover' || dom === 'valve') && !supportsLevel
                          ? html`
                              <div class="cover-actions-row">
                                <button
                                  type="button"
                                  class="cover-action-btn"
                                  @click=${() =>
                                    this.hass?.callService(
                                      dom,
                                      dom === 'cover' ? 'open_cover' : 'open_valve',
                                      { entity_id: this._config!.entity },
                                    )}
                                >
                                  ${isIt ? 'Apri' : 'Open'}
                                </button>
                                ${dom === 'cover'
                                  ? html`
                                      <button
                                        type="button"
                                        class="cover-action-btn"
                                        @click=${() =>
                                          this.hass?.callService('cover', 'stop_cover', {
                                            entity_id: this._config!.entity,
                                          })}
                                      >
                                        Stop
                                      </button>
                                    `
                                  : nothing}
                                <button
                                  type="button"
                                  class="cover-action-btn"
                                  @click=${() =>
                                    this.hass?.callService(
                                      dom,
                                      dom === 'cover' ? 'close_cover' : 'close_valve',
                                      { entity_id: this._config!.entity },
                                    )}
                                >
                                  ${isIt ? 'Chiudi' : 'Close'}
                                </button>
                              </div>
                            `
                          : nothing}
                      </div>
                    `}

                ${this._presets.length > 0 || scenes.length > 0
                  ? html`
                      <div class="swatch-bar" role="radiogroup" aria-label="Light color presets">
                        <button
                          type="button"
                          class="palette-btn ${this._scenesSheetOpen ? 'is-open' : ''}"
                          title=${scenes.length > 0
                            ? 'Scene'
                            : isIt
                              ? 'Colore luce'
                              : 'Light color'}
                          @click=${() => {
                            if (scenes.length > 0 || this._supportsRgb || this._supportsColorTemp) {
                              if (this._scenesSheetOpen && !this._scenesSheetClosing) {
                                this._closeScenesSheet();
                              } else {
                                this._openScenesSheet();
                              }
                            } else if (this._config) {
                              const eid = this._config.entity;
                              handoffToNativeDialog(
                                this._dialogEl,
                                this._dialogSurfaceEl,
                                () => {
                                  this._popupOpen = false;
                                  this._scenesSheetOpen = false;
                                },
                                () => {
                                  this.dispatchEvent(
                                    new CustomEvent('hass-more-info', {
                                      bubbles: true,
                                      composed: true,
                                      detail: { entityId: eid },
                                    }),
                                  );
                                },
                              );
                            }
                          }}
                          aria-label=${scenes.length > 0
                            ? 'Scenes'
                            : isIt
                              ? 'Selettore colore'
                              : 'Color picker'}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M12 3a9 9 0 0 0 0 18c.83 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8Zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"
                            />
                          </svg>
                        </button>

                        ${this._presets.map(
                          (preset) => html`
                            <button
                              type="button"
                              class="color-swatch ${isOn && matchedPreset === preset.id ? 'selected' : ''}"
                              style="background: ${preset.hex};"
                              role="radio"
                              aria-checked=${String(isOn && matchedPreset === preset.id)}
                              aria-label=${preset.label}
                              title=${preset.label}
                              @click=${() => this._selectPreset(preset)}
                            ></button>
                          `,
                        )}
                      </div>
                    `
                  : nothing}
              </div>

              ${this._scenesSheetOpen &&
              (scenes.length > 0 || this._supportsRgb || this._supportsColorTemp)
                ? (() => {
                    const currentEffect = String(this._entity?.attributes.effect ?? '').toLowerCase();
                    const selectedKey =
                      scenes.find((item) =>
                        item.kind === 'effect'
                          ? currentEffect === item.effect.toLowerCase()
                          : this._activeSceneId === item.id,
                      )?.id ?? '';
                    const minK = Number(this._entity?.attributes.min_color_temp_kelvin ?? 2000);
                    const maxK = Number(this._entity?.attributes.max_color_temp_kelvin ?? 6500);
                    const curK = Number(this._entity?.attributes.color_temp_kelvin ?? 2700);
                    const curRgb = (
                      Array.isArray(this._entity?.attributes.rgb_color) &&
                      this._entity!.attributes.rgb_color.length === 3
                        ? this._entity!.attributes.rgb_color
                        : (this._activeRgb ?? [244, 91, 158])
                    ) as [number, number, number];
                    return html`
                      <div
                        class="scenes-sheet-backdrop ${this._scenesSheetClosing ? 'is-closing' : ''}"
                        @click=${() => this._closeScenesSheet()}
                      >
                        <div
                          class="scenes-sheet ${this._scenesSheetClosing ? 'is-closing' : ''}"
                          @click=${(e: Event) => e.stopPropagation()}
                        >
                          ${scenes.length > 0
                            ? html`
                                <m3e-option-selector
                                  variant="standard"
                                  sheetTitle="Scene"
                                  .caseInsensitive=${false}
                                  .options=${scenes.map((item) => ({
                                    value: item.id,
                                    label: item.label,
                                  }))}
                                  .selectedValue=${selectedKey}
                                  @m3e-select=${(e: CustomEvent<{ value: string }>) => {
                                    const hit = scenes.find((s) => s.id === e.detail.value);
                                    if (hit) this._activateSceneItem(hit);
                                  }}
                                  @m3e-close=${() => this._closeScenesSheet()}
                                ></m3e-option-selector>
                              `
                            : html`
                                <m3e-color-selector
                                  .supportsColor=${this._supportsRgb}
                                  .supportsTemp=${this._supportsColorTemp}
                                  .minKelvin=${minK}
                                  .maxKelvin=${maxK}
                                  .rgbColor=${curRgb}
                                  .colorTempKelvin=${curK}
                                  .language=${this.hass?.language ?? 'it'}
                                  @m3e-color-change=${(
                                    e: CustomEvent<{ rgb_color: [number, number, number] }>,
                                  ) => {
                                    if (!this.hass || !this._config) return;
                                    const rgb = e.detail.rgb_color;
                                    this._selectedPresetId = null;
                                    const hex = rgbToHex(rgb);
                                    saveRecentPreset(this._config.entity, {
                                      id: `custom-${hex}`,
                                      label: hex,
                                      hex,
                                      rgb,
                                    });
                                    this.hass.callService('light', 'turn_on', {
                                      entity_id: this._config.entity,
                                      rgb_color: rgb,
                                    });
                                  }}
                                  @m3e-temp-change=${(
                                    e: CustomEvent<{ color_temp_kelvin: number }>,
                                  ) => {
                                    if (!this.hass || !this._config) return;
                                    this._selectedPresetId = null;
                                    this.hass.callService('light', 'turn_on', {
                                      entity_id: this._config.entity,
                                      color_temp_kelvin: e.detail.color_temp_kelvin,
                                    });
                                  }}
                                  @m3e-close=${() => this._closeScenesSheet()}
                                ></m3e-color-selector>
                              `}
                        </div>
                      </div>
                    `;
                  })()
                : nothing}
            `
          : nothing}
      </dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        /* Expressive spatial spring with visible rebound overshoot for On <-> Off & drag release */
        --m3e-spring-bouncy: 480ms linear(
          0, 0.24 7%, 0.78 17%, 1.12 28%, 1.16 34%,
          1.07 46%, 0.98 59%, 0.99 72%, 1.01 84%, 1
        );
      }

      /* =====================================================================
         1. COMPACT GOOGLE HOME HORIZONTAL TILE (Clipped Flat-Edge Slider)
         ===================================================================== */
      .tile-card {
        height: 100%;
        min-height: 84px;
        cursor: pointer;
        user-select: none;
        touch-action: pan-y;
        outline: none;
        --ha-card-border-radius: var(--m3e-card-border-radius, 28px);
        border-radius: var(--m3e-card-border-radius, 28px);
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default),
          border-color var(--m3e-spring-effects-default),
          box-shadow var(--m3e-spring-effects-default);
      }

      /* Google Home M3 Expressive shape morphing (soft 32px pillow when ON; 42px reserved for explicit pill) */
      .tile-card.style-default.is-on,
      .tile-card.style-morph.is-on,
      .tile-card.style-expressive.is-on {
        --ha-card-border-radius: 32px;
        border-radius: 32px;
      }

      .tile-card.style-pill {
        --ha-card-border-radius: 42px;
        border-radius: 42px;
      }

      .tile-card.style-compact.is-on {
        --ha-card-border-radius: 28px;
        border-radius: 28px;
      }

      .tile-card.is-pressed:not(.is-unavailable),
      .tile-card.is-dragging:not(.is-unavailable) {
        --ha-card-border-radius: 18px;
        border-radius: 18px;
      }

      .tile-card.style-expressive.is-pressed:not(.is-unavailable),
      .tile-card.style-expressive.is-dragging:not(.is-unavailable) {
        --ha-card-border-radius: 14px;
        border-radius: 14px;
      }

      .tile-card.style-compact.is-pressed:not(.is-unavailable),
      .tile-card.style-compact.is-dragging:not(.is-unavailable) {
        --ha-card-border-radius: 12px;
        border-radius: 12px;
      }

      .tile-card.is-on {
        background: color-mix(
          in srgb,
          var(--m3e-light-accent) 14%,
          var(--ha-card-background, var(--md-sys-color-surface-container-low, #1f1f24))
        );
      }

      .tile-card.is-pressed:not(.is-dragging) {
        transform: scale(var(--m3e-press-scale-tile, 0.965));
      }

      .tile-card.is-dragging:not(.is-unavailable) {
        transform: scale(0.985);
      }

      .header-actions {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .tile-card:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 2px;
      }

      .tile-card.is-unavailable {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .tile-track {
        position: absolute;
        inset: 0;
        pointer-events: none;
      }

      /* Clean flat vertical dividing edge clipped by ha-card border-radius (GPU-composited scaleX) */
      .tile-fill {
        position: absolute;
        inset: 0;
        width: 100%;
        transform-origin: left center;
        transform: scaleX(var(--fill-scale, 0));
        will-change: transform;
        background: color-mix(
          in srgb,
          var(--m3e-light-accent) 30%,
          var(--ha-card-background, var(--md-sys-color-surface-container-low, #1f1f24))
        );
        transition:
          transform 420ms cubic-bezier(0.05, 0.7, 0.1, 1.0),
          background-color var(--m3e-spring-effects-default);
      }

      .tile-card.is-dragging .tile-fill {
        transition: background-color var(--m3e-spring-effects-default);
      }

      .state-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: currentColor;
        opacity: 0;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .tile-card:hover .state-layer {
        opacity: 0.05;
      }

      .tile-card.is-pressed .state-layer {
        opacity: 0.09;
      }

      .tile-content {
        position: relative;
        z-index: 1;
        height: 100%;
        min-height: 84px;
        padding: 12px 12px 12px 14px;
        display: flex;
        align-items: center;
        gap: 10px;
        pointer-events: none;
      }

      /* Bare lightbulb icon — no container box */
      .bulb-icon {
        flex: 0 0 auto;
        width: 24px;
        height: 24px;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        transition:
          color var(--m3e-spring-effects-default),
          transform var(--m3e-spring-spatial-fast);
      }

      .tile-card.is-on .bulb-icon {
        color: color-mix(
          in srgb,
          var(--m3e-light-accent) 65%,
          var(--md-sys-color-on-surface, #ffffff)
        );
      }

      .bulb-icon ha-icon,
      .bulb-icon svg {
        width: 24px;
        height: 24px;
        --mdc-icon-size: 24px;
      }

      .meta {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .title {
        font-size: var(--md-sys-typescale-title-medium-size, 14.5px);
        font-weight: var(--md-sys-typescale-title-medium-weight, 600);
        line-height: 18px;
        letter-spacing: 0.05px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
        transition: color var(--m3e-spring-effects-default);
      }

      .subtitle {
        font-size: var(--md-sys-typescale-body-medium-size, 13px);
        font-weight: 500;
        line-height: 17px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: color var(--m3e-spring-effects-default);
      }

      .tile-card.is-on .title,
      .tile-card.is-on .subtitle {
        color: color-mix(
          in srgb,
          var(--m3e-light-accent) 55%,
          var(--md-sys-color-on-surface, #ffffff)
        );
      }

      /* =====================================================================
         2. FULL LIGHT CONTROL POPUP DIALOG (Google Home Vertical Capsule)
         ===================================================================== */
      dialog.light-dialog {
        margin: auto;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        max-width: min(440px, calc(100vw - 24px));
        max-height: calc(100dvh - 24px);
        width: 100%;
        overflow: visible;
        overscroll-behavior: contain;
        touch-action: none;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      dialog.light-dialog::backdrop {
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 56%, transparent);
      }

      .dialog-surface {
        position: relative;
        isolation: isolate;
        background: var(--md-sys-color-surface, #131316);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        border-radius: 32px;
        clip-path: inset(0 round 32px);
        max-height: calc(100dvh - 24px);
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior: contain;
        touch-action: pan-y;
        padding: 20px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 20px;
        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
      }

      @media (max-width: 600px) {
        dialog.light-dialog {
          position: fixed;
          inset: auto 0 0 0;
          margin: auto 0 0 0;
          max-width: 100vw;
          max-height: 100dvh;
          border-radius: 0;
          overflow: visible;
        }

        .dialog-surface {
          border-radius: 28px 28px 0 0;
          clip-path: inset(0 round 28px 28px 0 0);
          max-height: 100dvh;
          box-shadow: none;
          padding: 18px 16px calc(24px + env(safe-area-inset-bottom, 0px));
        }

        dialog.light-dialog.is-fullscreen-sheet .dialog-surface {
          border-radius: 0;
          clip-path: none;
          padding-top: calc(18px + env(safe-area-inset-top, 0px));
        }
      }

      .dialog-header {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .dialog-title-wrap {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .dialog-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dialog-last-changed {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.85;
      }

      .icon-btn,
      .scene-btn,
      .power-btn {
        flex: 0 0 auto;
        width: 44px;
        height: 44px;
        border: 0;
        border-radius: var(--m3e-corner-full);
        display: grid;
        place-items: center;
        cursor: pointer;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 20px;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .scene-btn,
      .power-btn {
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .icon-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .scene-btn,
      .power-btn {
        background: var(--md-sys-color-surface-container-highest, #35343a);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .scene-btn.is-open,
      .power-btn.is-on {
        background: var(--md-sys-color-primary-container, #344479);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .scene-btn:active,
      .power-btn:active {
        transform: scale(0.92);
      }

      .icon-btn svg,
      .scene-btn svg,
      .power-btn svg {
        width: 22px;
        height: 22px;
      }

      /* Scenes Bottom Sheet (direct sibling of .dialog-surface — independent viewport height) */
      .scenes-sheet-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.48);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        z-index: 20;
        animation: m3e-fade-in 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .scenes-sheet-backdrop.is-closing {
        pointer-events: none;
        animation: m3e-fade-out 280ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .scenes-sheet {
        width: 100%;
        max-width: 460px;
        max-height: 85dvh;
        background: var(--md-sys-color-surface-container, #1e1f26);
        border-radius: 28px 28px 0 0;
        padding: 14px 18px calc(22px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        isolation: isolate;
        clip-path: inset(0 round 28px 28px 0 0);
        overflow: hidden;
        touch-action: pan-y;
        animation: m3e-sheet-up 260ms cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      @media (max-width: 600px) {
        .scenes-sheet {
          max-width: 100%;
        }
      }

      .scenes-sheet.is-closing {
        animation: m3e-sheet-down 320ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .scenes-sheet m3e-option-selector {
        min-height: 0;
        max-height: 100%;
        flex: 1 1 auto;
      }

      @keyframes m3e-fade-out {
        from {
          opacity: 1;
        }
        to {
          opacity: 0;
        }
      }

      @keyframes m3e-sheet-down {
        from {
          transform: translate3d(0, 0, 0);
          opacity: 1;
        }
        to {
          transform: translate3d(0, 100%, 0);
          opacity: 0;
        }
      }

      .scenes-sheet-header {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 18px;
        font-weight: 500;
      }

      .scenes-sheet-list {
        flex: 1 1 auto;
        overflow-y: auto;
        overscroll-behavior: contain;
        max-height: 52vh;
        padding-bottom: 6px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .scene-option {
        width: 100%;
        border: 0;
        padding: 15px 18px;
        border-radius: 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        font: inherit;
        font-size: 15px;
        font-weight: 500;
        cursor: pointer;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        transition: border-radius var(--m3e-spring-spatial-fast);
      }

      .scene-option.selected {
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-primary-container, #344479);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .scene-option-left {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .scene-svg,
      .scene-ha-icon {
        width: 20px;
        height: 20px;
        --mdc-icon-size: 20px;
        line-height: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
      }

      /* Vertical Capsule Stage */
      .capsule-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 20px;
        padding-block: 4px;
      }

      .capsule-wrapper {
        position: relative;
        width: clamp(148px, 42vw, 176px);
        height: clamp(250px, 42dvh, 348px);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      /* Floating white/inverse pill tooltip tracking the fill edge on the left */
      .drag-tooltip {
        position: absolute;
        right: calc(100% + 14px);
        bottom: clamp(8px, calc(var(--fill-pct, 0%) - 19px), calc(100% - 44px));
        padding: 9px 16px;
        border-radius: var(--m3e-corner-full);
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

      /* Vertical Clipped-Fill Capsule with M3 Expressive On <-> Off Shape Morph */
      .capsule-slider {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
        cursor: ns-resize;
        user-select: none;
        touch-action: none;
        outline: none;

        /* ON state: full capsule pill (raggio = 50% della larghezza) */
        border-radius: 88px;
        transform: scale(1);
        background: color-mix(
          in srgb,
          var(--m3e-light-accent) 22%,
          var(--md-sys-color-surface-container-highest, #303036)
        );

        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default);
      }

      /* OFF state: morphs to RoundedCornerShape(28dp) + slight scale reduction + neutral gray */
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
        inset: 0;
        height: 100%;
        transform-origin: bottom center;
        transform: scaleY(var(--fill-scale, 0));
        will-change: transform;
        background: var(--m3e-light-accent);
        opacity: 1;
        transition:
          transform 420ms cubic-bezier(0.05, 0.7, 0.1, 1.0),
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

      /* =====================================================================
         2b. NON-LIGHT VERTICAL PILL SLIDER (Cover / Blind / Garage / Fan / Number)
         ===================================================================== */
      .cover-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 18px;
        padding-block: 8px 12px;
      }

      .cover-pill-wrapper {
        position: relative;
        width: clamp(148px, 44vw, 180px);
        height: clamp(300px, 50dvh, 410px);
      }

      .cover-pill-slider {
        position: relative;
        width: 100%;
        height: 100%;
        border-radius: 9999px;
        overflow: hidden;
        cursor: ns-resize;
        user-select: none;
        touch-action: none;
        outline: none;
        background: color-mix(
          in srgb,
          var(--md-sys-color-primary, #4c5c92) 8%,
          var(--md-sys-color-surface-container-low, #f4f3fa)
        );
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .cover-pill-slider.is-binary {
        cursor: pointer;
      }

      .cover-pill-slider:active {
        transform: scale(0.985);
      }

      .cover-pill-slider:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 4px;
      }

      .cover-pill-fill {
        position: absolute;
        inset: 0;
        height: 100%;
        transform-origin: bottom center;
        transform: scaleY(var(--fill-scale, 0));
        will-change: transform;
        background: var(--md-sys-color-surface-container-high, #e3e2ea);
        transition: transform 420ms cubic-bezier(0.05, 0.7, 0.1, 1.0);
      }

      .cover-pill-wrapper.is-dragging .cover-pill-fill {
        transition: none;
      }

      .cover-pill-center {
        position: absolute;
        inset: 0;
        z-index: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        pointer-events: none;
        color: var(--md-sys-color-on-surface, #1b1b1f);
      }

      .cover-pill-icon {
        width: 26px;
        height: 26px;
        display: grid;
        place-items: center;
      }

      .cover-pill-icon ha-icon,
      .cover-pill-icon ha-state-icon,
      .cover-pill-icon svg {
        width: 26px;
        height: 26px;
        --mdc-icon-size: 26px;
      }

      .cover-pill-val {
        font-size: 16px;
        font-weight: 600;
        line-height: 20px;
        font-variant-numeric: tabular-nums;
      }

      .cover-actions-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
      }

      .cover-action-btn {
        height: 40px;
        padding: 0 18px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .cover-action-btn:active {
        transform: scale(0.95);
      }

      /* Anchored sun icon at bottom center with pixel-accurate dual contrast clipping */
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
        color: var(--m3e-light-on-accent, #3d2f00);
        clip-path: inset(calc(100% - var(--fill-pct, 0%)) 0 0 0);
        transition: clip-path var(--m3e-spring-spatial-default);
      }

      /* Readout below capsule */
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

      /* =====================================================================
         3. MORPHING COLOR SWATCH STRIP (Circle -> Squircle on Selection)
         ===================================================================== */
      .swatch-bar {
        display: flex;
        align-items: center;
        gap: 12px;
        overflow-x: auto;
        overscroll-behavior-x: contain;
        touch-action: pan-x;
        -webkit-overflow-scrolling: touch;
        padding: 4px 2px;
        scrollbar-width: none;
      }

      .swatch-bar::-webkit-scrollbar {
        display: none;
      }

      .palette-btn,
      .color-swatch {
        flex: 0 0 52px;
        width: 52px;
        height: 52px;
        border: 0;
        padding: 0;
        cursor: pointer;
        border-radius: 50%;
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-spatial-fast);
      }

      .palette-btn {
        display: grid;
        place-items: center;
        background: var(--md-sys-color-surface-container-highest, #303036);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .palette-btn.is-open {
        border-radius: 16px;
        background: var(--md-sys-color-primary-container, #344479);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .palette-btn svg {
        width: 24px;
        height: 24px;
      }

      /* Selected swatch morphs from CircleShape -> RoundedCornerShape(16dp) squircle, no border */
      .color-swatch.selected {
        border-radius: 16px;
        transform: scale(1.04);
      }

      .color-swatch:active,
      .palette-btn:active {
        transform: scale(0.92);
      }
    `,
  ];
}

@customElement('m3e-slider-card')
export class M3ESliderCard extends M3ELightCard {
  public static getStubConfig(hass?: HomeAssistant): M3ELightCardConfig {
    const domains = ['light.', 'cover.', 'fan.', 'valve.', 'humidifier.', 'number.', 'input_number.'];
    const firstEnt = hass
      ? Object.keys(hass.states).find((id) => domains.some((d) => id.startsWith(d)))
      : undefined;
    return {
      type: 'custom:m3e-slider-card',
      entity: firstEnt ?? 'light.living_room',
      use_light_color: true,
      allow_drag_off: true,
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-light-card': M3ELightCard;
    'm3e-slider-card': M3ESliderCard;
  }
}
