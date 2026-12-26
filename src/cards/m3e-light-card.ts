import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import { releaseM3EPress } from '../utils/m3e-press';
import { suppressNextWindowClick } from '../controllers/gesture-controller';
import type {
  HassEntity,
  HomeAssistant,
  M3ELightCardConfig,
} from '../types/home-assistant';
import { formatLastChanged } from '../utils/time';
import { resolveEntityName, resolveStateContent } from '../utils/entity-display';
import { getLocale } from '../utils/i18n';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import '../components/m3e-loading-indicator';
import '../components/m3e-option-selector';
import '../components/m3e-color-selector';
import '../components/m3e-popup-header';
import '../components/m3e-dynamic-icon';
import {
  normalizeCoverIconLevel,
  normalizeLightIconLevel,
} from '../utils/dynamic-icon-levels';
import '../components/m3e-sub-sheet';
import '../components/m3e-dialog';
import type { M3EDialog } from '../components/m3e-dialog';
import '../components/m3e-light-control';
import { defineSchemaHeaderEditor } from '../editors/m3e-schema-header-editor';
import {
  activateLightPickerOption,
  resolveLightPickerTarget,
  supportsLightDimming,
  type M3ELightSwatch,
} from '../components/m3e-light-control';

const DRAG_THRESHOLD_PX = 8;
const HOLD_MOVE_TOLERANCE_PX = 10;
const LONG_PRESS_MS = 450;

interface LightPreset {
  id: string;
  label: string;
  hex: string;
  rgb: [number, number, number];
  kelvin?: number;
}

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

  public static getConfigElement(): HTMLElement {
    defineSchemaHeaderEditor('m3e-light-card-editor', () => M3ELightCard.getConfigForm());
    return document.createElement('m3e-light-card-editor');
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
  @state() private _scenesSheetOpen = false;
  @state() private _scenesSheetRendered = false;
  @state() private _scenesSheetClosing = false;
  @state() private _activeSceneId: string | null = null;
  private _scenesSheetCloseTimer: number | null = null;
  private _optimisticTimer: number | null = null;

  @query('m3e-dialog') private _dialogEl?: M3EDialog;
  @query('.tile-card') private _tileEl?: HTMLElement;

  private _popupOriginRect?: DOMRect | null;

  private _pointerId: number | null = null;
  private _pointerStartX = 0;
  private _pointerStartY = 0;
  private _hasMoved = false;
  private _longPressTriggered = false;
  private _longPressTimer: number | null = null;
  private _suppressNextClick = false;
  private _suppressClickTimer: number | null = null;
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
    if (this._suppressClickTimer !== null) {
      window.clearTimeout(this._suppressClickTimer);
      this._suppressClickTimer = null;
    }
    if (this._scenesSheetCloseTimer !== null) {
      window.clearTimeout(this._scenesSheetCloseTimer);
      this._scenesSheetCloseTimer = null;
    }
    this._clearOptimisticHold();
    this._dialogEl?.forceClose(() => {
      this._popupOpen = false;
      this._scenesSheetOpen = false;
      this._scenesSheetRendered = false;
      this._scenesSheetClosing = false;
    });
    this._clearLongPress();
  }

  private readonly _pending = new PendingActionController(this);

  private _openScenesSheet(): void {
    this._scenesSheetClosing = false;
    this._scenesSheetRendered = true;
    this._scenesSheetOpen = true;
  }

  private _closeScenesSheet(): void {
    this._scenesSheetOpen = false;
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
      changedProps.has('_scenesSheetOpen') ||
      changedProps.has('_scenesSheetRendered') ||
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
      return supportsLightDimming(entity);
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
    const inspectEventInit = {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { entityId: this._config?.entity },
    };
    if (!this.dispatchEvent(new CustomEvent('m3e-inspect-entity', inspectEventInit))) return;
    if (!this.dispatchEvent(new CustomEvent('m3e-light-inspect', inspectEventInit))) return;
    window.getSelection()?.removeAllRanges();
    this._popupOriginRect = this._tileEl?.getBoundingClientRect() ?? null;
    this._scenesSheetOpen = false;
    this._scenesSheetRendered = false;
    this._popupOpen = true;
  }

  public closePopup(): void {
    this._scenesSheetOpen = false;
    this._scenesSheetRendered = false;
    this._scenesSheetClosing = false;
    this._popupOpen = false;
  }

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
    window.addEventListener('blur', this._onWindowBlur, { passive: true });

    this._clearLongPress();
    this._longPressTimer = window.setTimeout(() => {
      if (!this._hasMoved && this._pointerId !== null) {
        this._longPressTriggered = true;
        this._suppressNextClick = true;
        suppressNextWindowClick();
        if (this._suppressClickTimer !== null) window.clearTimeout(this._suppressClickTimer);
        this._suppressClickTimer = window.setTimeout(() => {
          this._suppressClickTimer = null;
          this._suppressNextClick = false;
        }, 400);
        triggerHaptic('medium');
        this._resetTilePointer(el);
        releaseM3EPress(el);
        this.openPopup();
      }
    }, LONG_PRESS_MS);
  };

  private _onWindowBlur = (): void => {
    this._clearLongPress();
    this._resetTilePointer(this._tileEl);
    releaseM3EPress(this._tileEl);
  };

  private _onTilePointerMove = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    const rawDx = e.clientX - this._pointerStartX;
    const rawDy = e.clientY - this._pointerStartY;
    if (this._longPressTimer !== null && Math.hypot(rawDx, rawDy) > HOLD_MOVE_TOLERANCE_PX) {
      this._clearLongPress();
    }
    if (!this._supportsLevel) return;
    const dx = Math.abs(rawDx);
    const dy = Math.abs(rawDy);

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
    window.removeEventListener('blur', this._onWindowBlur);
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
  private _renderTileIcon(customIcon: string | undefined, isOn: boolean, livePct?: number) {
    const dynCfg = (this._config as { dynamic_icon?: import('../utils/dynamic-icon-paths').M3eDynamicIconConfig } | undefined)?.dynamic_icon;
    if (dynCfg?.enabled) {
      return html`
        <m3e-dynamic-icon
          .hass=${this.hass}
          .entityId=${this._config?.entity}
          .config=${dynCfg}
          .fallbackIcon=${customIcon || (this._entity?.attributes.icon as string | undefined) || 'mdi:lightbulb'}
        ></m3e-dynamic-icon>
      `;
    }
    // Only use <ha-icon> when the user explicitly configured a custom icon in card settings
    if (customIcon && typeof customElements !== 'undefined' && customElements.get('ha-icon')) {
      return html`<ha-icon .icon=${customIcon}></ha-icon>`;
    }
    if (this._config?.use_entity_icon && this._entity && typeof customElements !== 'undefined') {
      if (customElements.get('ha-state-icon')) {
        return html`<ha-state-icon .hass=${this.hass} .stateObj=${this._entity}></ha-state-icon>`;
      }
      const attrIcon = this._entity.attributes.icon;
      if (attrIcon && customElements.get('ha-icon')) {
        return html`<ha-icon .icon=${attrIcon}></ha-icon>`;
      }
    }
    const dom = this._entity?.entity_id.split('.')[0];
    if (dom === 'cover') {
      const coverInfo = normalizeCoverIconLevel(livePct, this._entity?.state);
      return html`
        <m3e-dynamic-icon
          icon="blinds"
          .level=${coverInfo.level}
          .size=${24}
        ></m3e-dynamic-icon>
      `;
    }
    if (!this._isLight && this._entity && typeof customElements !== 'undefined') {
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
    const members = this._entity?.attributes?.entity_id;
    const isGroup = Array.isArray(members) && members.length > 0;
    const lightInfo = normalizeLightIconLevel(isOn, livePct, isGroup, true);
    return html`
      <m3e-dynamic-icon
        .icon=${lightInfo.icon}
        .level=${lightInfo.level}
        .size=${24}
      ></m3e-dynamic-icon>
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
    const pickerTarget =
      this._popupOpen && this._isLight
        ? resolveLightPickerTarget(this.hass, this._config?.entity, this._config?.scenes)
        : null;
    const lastChanged = this._popupOpen ? formatLastChanged(entity?.last_changed) : null;

    const styleClass = `style-${this._config.card_style ?? 'default'}`;
    const isToggleOnly = !supportsLevel && (isLight || dom === 'switch' || dom === 'input_boolean');

    return html`
      <ha-card
        class="tile-card ${styleClass} ${isOn ? 'is-on' : 'is-off'} ${isToggleOnly ? 'is-toggle-only' : ''} ${this._dragging ? 'is-dragging' : ''} ${this._pressed ? 'is-pressed' : ''} ${this._isUnavailable ? 'is-unavailable' : ''}"
        style="${colorVars} --fill-pct: ${isOn && !isToggleOnly ? pct : 0}%; --fill-scale: ${isToggleOnly ? 0 : fillScale};"
        role=${isToggleOnly ? 'button' : 'slider'}
        tabindex="0"
        aria-label=${name}
        aria-valuemin=${isToggleOnly ? nothing : '0'}
        aria-valuemax=${isToggleOnly ? nothing : '100'}
        aria-valuenow=${isToggleOnly ? nothing : pct}
        aria-valuetext=${subtitle}
        aria-pressed=${isToggleOnly ? String(isOn) : nothing}
        @pointerdown=${this._onTilePointerDown}
        @pointermove=${this._onTilePointerMove}
        @pointerup=${this._onTilePointerUp}
        @pointercancel=${this._onTilePointerCancel}
        @pointerleave=${this._onTilePointerCancel}
        @lostpointercapture=${this._onTilePointerCancel}
        @click=${(e: Event) => {
          if (this._suppressNextClick) {
            e.preventDefault();
            e.stopPropagation();
            this._suppressNextClick = false;
            if (this._suppressClickTimer !== null) {
              window.clearTimeout(this._suppressClickTimer);
              this._suppressClickTimer = null;
            }
          }
        }}
        @contextmenu=${this._onTileContextMenu}
        @keydown=${this._onKeyDown}
      >
        ${isToggleOnly
          ? nothing
          : html`
              <div class="tile-track" aria-hidden="true">
                <div class="tile-fill"></div>
              </div>
            `}
        <div class="state-layer" aria-hidden="true"></div>

        <div class="tile-content">
          <span class="bulb-icon">
            ${this._pending.isPending('toggle')
              ? html`<m3e-loading-indicator size="22"></m3e-loading-indicator>`
              : this._renderTileIcon(customIcon, isOn, pct)}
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
            : isToggleOnly
              ? html`
                  <span
                    class="m3e-tile-switch ${isOn ? 'is-on' : ''}"
                    role="switch"
                    aria-checked=${String(isOn)}
                    aria-hidden="true"
                  >
                    <span class="m3e-tile-switch-thumb"></span>
                  </span>
                `
              : nothing}
        </div>
      </ha-card>

      <m3e-dialog
        .open=${this._popupOpen}
        .originRect=${this._popupOriginRect}
        .archetype=${this._config?.popup_fullscreen ? 'fullscreen' : 'single'}
        .hasSidePane=${Boolean(this._scenesSheetRendered && pickerTarget)}
        style="${colorVars}"
        @m3e-close=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._popupOpen = false;
        }}
        @m3e-closed=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._popupOpen = false;
          this._scenesSheetOpen = false;
          this._scenesSheetRendered = false;
          this._scenesSheetClosing = false;
        }}
      >
        <m3e-popup-header
          slot="header"
                  .hass=${this.hass}
                  .config=${this._config?.header}
                  .fullscreen=${Boolean(this._config?.popup_fullscreen)}
                  .defaultTitle=${name}
                  .defaultSubtitle=${lastChanged || ''}
                  .entityId=${this._config?.entity}
                  @m3e-close=${() => this.closePopup()}
                  @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
                    const act = e.detail.action;
                    const eid = this._config?.entity;
                    if (act === 'toggle') {
                      this._toggleEntity();
                    } else if ((act === 'history' || act === 'more_info') && eid) {
                      this._dialogEl?.handoffToNative(
                        () => {
                          this._popupOpen = false;
                          this._scenesSheetOpen = false;
                          this._scenesSheetRendered = false;
                        },
                        () => {
                          this.dispatchEvent(
                            new CustomEvent('hass-more-info', {
                              bubbles: true,
                              composed: true,
                              detail:
                                act === 'history'
                                  ? { entityId: eid, view: 'history' }
                                  : { entityId: eid },
                            }),
                          );
                        },
                      );
                    }
                  }}
                ></m3e-popup-header>

        <div slot="primary" class="light-popup-primary">

                ${isLight || isToggleOnly
                  ? html`
                      <m3e-light-control
                        .hass=${this.hass}
                        .entityId=${this._config!.entity}
                        .overridePct=${supportsLevel ? pct : undefined}
                        .useLightColor=${this._config?.use_light_color !== false}
                        .showSwatches=${supportsLevel && this._presets.length > 0}
                        .showColorPicker=${supportsLevel}
                        .extraScenes=${this._config?.scenes}
                        .customSwatches=${this._presets.map(
                          (p): M3ELightSwatch => ({
                            label: p.label,
                            hex: p.hex,
                            rgb: p.rgb,
                            kelvin: p.kelvin,
                          }),
                        )}
                        @m3e-brightness-commit=${(e: CustomEvent<{ pct: number }>) => {
                          e.preventDefault();
                          this._emitLevel(e.detail.pct, true);
                        }}
                        @m3e-open-light-picker=${() => {
                          if (this._scenesSheetOpen && !this._scenesSheetClosing) {
                            this._closeScenesSheet();
                          } else {
                            this._openScenesSheet();
                          }
                        }}
                        @m3e-swatch-select=${(e: CustomEvent<{ swatch: M3ELightSwatch }>) => {
                          const hit = this._presets.find((p) => p.label === e.detail.swatch.label);
                          if (hit) {
                            e.preventDefault();
                            this._selectPreset(hit);
                          }
                        }}
                      ></m3e-light-control>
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
                                ${this._renderTileIcon(customIcon, isOn, pct)}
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
              </div>

              ${this._scenesSheetRendered && pickerTarget
                ? (() => {
                    const currentEffect = String(this._entity?.attributes.effect ?? '').toLowerCase();
                    const selectedKey =
                      pickerTarget.options.find((item) =>
                        item.kind === 'effect'
                          ? currentEffect === String(item.value ?? '').toLowerCase()
                          : item.kind === 'select'
                            ? String(this.hass?.states[item.entityId ?? '']?.state ?? '').toLowerCase() ===
                              String(item.value ?? '').toLowerCase()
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
                      <m3e-sub-sheet
                        slot="side-pane"
                        .open=${this._scenesSheetOpen}
                        .sheetTitle=${pickerTarget.mode !== 'color' ? (isIt ? 'Scene' : 'Scenes') : ''}
                        .hideHeader=${pickerTarget.mode === 'color'}
                        body-mode="list"
                        @m3e-close=${() => {
                          this._scenesSheetOpen = false;
                        }}
                        @m3e-sub-closed=${() => {
                          this._scenesSheetOpen = false;
                          this._scenesSheetRendered = false;
                          this._scenesSheetClosing = false;
                        }}
                      >
                        ${pickerTarget.mode !== 'color'
                          ? html`
                              <m3e-option-selector
                                variant="standard"
                                .headless=${true}
                                .caseInsensitive=${false}
                                .options=${pickerTarget.options.map((item) => ({
                                  value: item.id,
                                  label: item.label,
                                }))}
                                .selectedValue=${selectedKey}
                                @m3e-select=${(e: CustomEvent<{ value: string }>) => {
                                  const hit = pickerTarget.options.find((s) => s.id === e.detail.value);
                                  if (hit && this.hass && this._config) {
                                    this._activeSceneId = hit.id;
                                    activateLightPickerOption(this.hass, this._config.entity, hit);
                                    this._closeScenesSheet();
                                  }
                                }}
                                @m3e-close=${() => this._closeScenesSheet()}
                              ></m3e-option-selector>
                            `
                          : html`
                              <m3e-color-selector
                                .showHandle=${false}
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
                                  this.hass.callService('light', 'turn_on', {
                                    entity_id: this._config.entity,
                                    color_temp_kelvin: e.detail.color_temp_kelvin,
                                  });
                                }}
                                @m3e-close=${() => this._closeScenesSheet()}
                              ></m3e-color-selector>
                            `}
                      </m3e-sub-sheet>
                    `;
                  })()
                : nothing}
      </m3e-dialog>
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
        position: relative;
        overflow: hidden;
        height: 100%;
        min-height: 84px;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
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
        border-radius: inherit;
        overflow: hidden;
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
        border-radius: inherit;
        overflow: hidden;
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
      .bulb-icon m3e-dynamic-icon,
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
      .dialog-surface {
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        gap: 20px;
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

      .m3e-tile-switch {
        position: relative;
        flex: 0 0 44px;
        width: 44px;
        height: 26px;
        border-radius: 9999px;
        border: 2px solid var(--md-sys-color-outline, #8e9099);
        background: var(--md-sys-color-surface-container-highest, #33353b);
        box-sizing: border-box;
        transition:
          background-color 220ms cubic-bezier(0.2, 0, 0, 1),
          border-color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3e-tile-switch.is-on {
        border-color: var(--md-sys-color-primary, #bac3ff);
        background: var(--md-sys-color-primary, #bac3ff);
      }

      .m3e-tile-switch-thumb {
        position: absolute;
        top: 50%;
        left: 4px;
        width: 14px;
        height: 14px;
        border-radius: 9999px;
        background: var(--md-sys-color-outline, #8e9099);
        transform: translateY(-50%);
        transition:
          left 240ms var(--m3e-spring-spatial-fast),
          width 200ms cubic-bezier(0.2, 0, 0, 1),
          height 200ms cubic-bezier(0.2, 0, 0, 1),
          background-color 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3e-tile-switch.is-on .m3e-tile-switch-thumb {
        left: 19px;
        width: 18px;
        height: 18px;
        background: var(--md-sys-color-on-primary, #1f2b5a);
      }

      @media (min-width: 601px) {
        .cover-pill-wrapper {
          width: 120px;
          max-width: 136px;
          height: clamp(240px, 42dvh, 320px);
          margin-inline: auto;
        }

        .light-popup-primary {
          width: 100%;
          max-width: 360px;
          margin-inline: auto;
        }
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
      .cover-pill-icon m3e-dynamic-icon,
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
