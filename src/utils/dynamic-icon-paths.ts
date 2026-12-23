import type { HassEntity, HomeAssistant } from '../types/home-assistant';

export const DYNAMIC_ICON_IDS = [
  'thermometer',
  'water_drop',
  'lightbulb',
  'light_group',
  'battery',
  'blinds',
  'sun',
  'speaker',
  'fan',
  'soil_moisture',
  'bolt',
  'solar',
  'air_quality',
  'flame',
  'rain',
  'wifi',
  'timer',
  'cpu',
  'memory',
  'storage',
] as const;

export type DynamicIconId = (typeof DYNAMIC_ICON_IDS)[number];

export interface M3eDynamicIconConfig {
  /** Opt-in toggle (default false so existing cards stay unchanged) */
  enabled?: boolean;
  /** 'auto' detects from domain/device_class, or explicit DynamicIconId */
  icon?: 'auto' | DynamicIconId;
  /** Manual minimum value (preferred default for open-scale sensors) */
  min?: number;
  /** Manual maximum value (preferred default for open-scale sensors) */
  max?: number;
  /** Opt-in: calibrate min/max from HA Long-Term Statistics (default false) */
  auto_history?: boolean;
  /** History window in days when auto_history is true (1–30, default 7) */
  history_days?: number;
}

export interface ProgressiveStep {
  path: string;
  /** Level threshold (0..1) above which this element lights up to opacity 1 */
  threshold: number;
  /** Resting opacity when inactive (preserves balanced Material silhouette) */
  inactiveOpacity?: number;
}

export interface DynamicIconDef {
  id: DynamicIconId;
  labelIt: string;
  labelEn: string;
  /** 'percent' uses 0–100 natively without WS; 'open' uses manual min/max or domain defaults */
  scaleMode: 'percent' | 'open';
  defaultMin: number;
  defaultMax: number;
  /** Minimum span enforced for auto_history so tiny fluctuations don't cause 0->1 jumps */
  minSpan: number;
  /** Fill progression axis inside 24x24 viewBox */
  direction: 'up' | 'down' | 'right';
  /** Inner cavity bounds in 24x24 SVG units for accurate visual fill */
  bounds: { start: number; end: number };
  /**
   * Primary Material Symbols Rounded (`FILL=0`, weight 400) outline/structure.
   * Always rendered at full `opacity: 1` with `currentColor`.
   */
  basePath: string;
  /** Optional static solid element always rendered at `opacity: 1` (e.g., thermometer bulb) */
  staticFillPath?: string;
  /** Inner cavity fill revealed proportionally by `<clipPath>` */
  fillPath: string;
  /** Optional rounded stem stroke animated strictly inside the thermometer stem */
  stemLine?: { x: number; bottomY: number; topY: number; width: number };
  /** Optional progressive elements (waves, Wi-Fi arcs, rain drops) */
  steps?: ProgressiveStep[];
  /** Optional rays/halo path whose opacity scales smoothly from 0.28 -> 1 with level */
  raysPath?: string;
}

/**
 * 20 Material Symbols Rounded (weight 400, 24x24 optical grid) dual-layer SVG icons.
 *
 * Visual invariant:
 * - `basePath` (outer outline / core body) ALWAYS renders at `opacity: 1` (`currentColor`),
 *   matching native static `<ha-icon>` contrast in both Light and Dark themes.
 * - Only the inner cavity / progressive elements animate with the normalized `0..1` value.
 */
export const DYNAMIC_ICON_CATALOG: Record<DynamicIconId, DynamicIconDef> = {
  // =========================================================================
  // FAMILY A — CONTAINER ICONS (FILL=0 outline at opacity 1 + animated cavity)
  // =========================================================================
  thermometer: {
    id: 'thermometer',
    labelIt: 'Termometro (Temperatura)',
    labelEn: 'Thermometer (Temperature)',
    scaleMode: 'open',
    defaultMin: 15,
    defaultMax: 30,
    minSpan: 4,
    direction: 'up',
    bounds: { start: 14.5, end: 5.2 },
    // Authentic Material Symbols Rounded device_thermostat outline (2px stroke weight)
    basePath:
      'M12 22c-2.76 0-5-2.24-5-5 0-1.63.79-3.08 2-3.99V5c0-1.66 1.34-3 3-3s3 1.34 3 3v8.01c1.21.91 2 2.36 2 3.99 0 2.76-2.24 5-5 5Zm0-18c-.55 0-1 .45-1 1v9.07l-.45.28A3.01 3.01 0 0 0 9 17c0 1.66 1.34 3 3 3s3-1.34 3-3c0-1.12-.62-2.12-1.55-2.65l-.45-.28V5c0-.55-.45-1-1-1Z',
    // Lower bulb is ALWAYS full (never cut horizontally at 0%)
    staticFillPath: 'M12 14.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z',
    // Editor preview fill path
    fillPath: 'M12 14.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z',
    // Rounded mercury column strictly confined to the inner stem above the bulb
    stemLine: { x: 12, bottomY: 14.6, topY: 5.4, width: 1.8 },
  },
  water_drop: {
    id: 'water_drop',
    labelIt: 'Goccia (Umidità)',
    labelEn: 'Water drop (Humidity)',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 20, end: 5.5 },
    basePath:
      'M12 22c-4.14 0-7.5-3.36-7.5-7.5 0-3.35 3.64-8.1 6.3-11.25.6-.71 1.8-.71 2.4 0 2.66 3.15 6.3 7.9 6.3 11.25 0 4.14-3.36 7.5-7.5 7.5Zm0-16.75C9.46 8.32 6.5 12.22 6.5 14.5 6.5 17.54 8.96 20 12 20s5.5-2.46 5.5-5.5c0-2.28-2.96-6.18-5.5-9.25Z',
    fillPath:
      'M12 5.25C9.46 8.32 6.5 12.22 6.5 14.5 6.5 17.54 8.96 20 12 20s5.5-2.46 5.5-5.5c0-2.28-2.96-6.18-5.5-9.25Z',
  },
  lightbulb: {
    id: 'lightbulb',
    labelIt: 'Lampadina (Luce)',
    labelEn: 'Lightbulb (Light)',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 16, end: 4 },
    basePath:
      'M10 22a1 1 0 0 1-1-1v-1h6v1a1 1 0 0 1-1 1h-4Zm-1-4a1 1 0 0 1-1-1v-2.26C6.19 13.47 5 11.38 5 9c0-3.86 3.14-7 7-7s7 3.14 7 7c0 2.38-1.19 4.47-3 5.74V17a1 1 0 0 1-1 1H9Zm1-2h4v-2.34l.86-.59A4.98 4.98 0 0 0 17 9c0-2.76-2.24-5-5-5S7 6.24 7 9c0 1.69.85 3.18 2.14 4.07l.86.59V16Z',
    fillPath:
      'M10 16h4v-2.34l.86-.59A4.98 4.98 0 0 0 17 9c0-2.76-2.24-5-5-5S7 6.24 7 9c0 1.69.85 3.18 2.14 4.07l.86.59V16Z',
  },
  light_group: {
    id: 'light_group',
    labelIt: 'Gruppo luci',
    labelEn: 'Light group',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 16, end: 4.5 },
    basePath:
      'M8.5 3C5.46 3 3 5.46 3 8.5c0 1.85.91 3.49 2.31 4.49V15a1 1 0 0 0 1 1h4.38a1 1 0 0 0 1-1v-2.01A5.48 5.48 0 0 0 14 8.5C14 5.46 11.54 3 8.5 3Zm1.19 8.56-.69.48V14H7v-1.96l-.69-.48A3.5 3.5 0 1 1 12 8.5c0 1.24-.65 2.38-1.69 3.06ZM6.5 18a1 1 0 0 0 1 1h2a1 1 0 1 0 0-2h-2a1 1 0 0 0-1 1Zm9-12.5c-1.15 0-2.2.38-3.04 1.03.52.53.94 1.16 1.25 1.86.48-.54 1.17-.89 1.94-.89A2.6 2.6 0 0 1 18.25 10c0 .95-.51 1.79-1.27 2.24l-.48.29V14h-1.8v2h2.8a1 1 0 0 0 1-1v-1.45A4.6 4.6 0 0 0 20.25 10c0-2.49-2.02-4.5-4.75-4.5Zm-1 12.5a1 1 0 0 0 1 1h1.5a1 1 0 1 0 0-2h-1.5a1 1 0 0 0-1 1Z',
    fillPath:
      'M7 14h2v-1.96l.69-.48A3.5 3.5 0 1 0 5 8.5c0 1.24.65 2.38 1.69 3.06l.31.22V14Zm7.7 0h1.8v-1.47l.48-.29A2.6 2.6 0 0 0 15.65 7.5c-.77 0-1.46.35-1.94.89.19.51.29 1.05.29 1.61 0 1.48-.59 2.83-1.55 3.82.34.12.7.18 1.08.18h1.17Z',
  },
  battery: {
    id: 'battery',
    labelIt: 'Batteria',
    labelEn: 'Battery',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 19.5, end: 6.5 },
    basePath:
      'M8.5 22C7.67 22 7 21.33 7 20.5V5.5C7 4.67 7.67 4 8.5 4H10V2.75c0-.41.34-.75.75-.75h2.5c.41 0 .75.34.75.75V4h1.5c.83 0 1.5.67 1.5 1.5v15c0 .83-.67 1.5-1.5 1.5h-7ZM9 6v14h6V6H9Z',
    fillPath: 'M9.75 6.75h4.5v12.5h-4.5V6.75Z',
  },
  soil_moisture: {
    id: 'soil_moisture',
    labelIt: 'Umidità suolo / Pianta',
    labelEn: 'Soil moisture / Plant',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 18.8, end: 5.2 },
    basePath:
      'M17 3c-4.7 0-8.4 2.85-9.25 7.18-1.96-.45-3.95.62-4.4 2.75-.6 2.82 1.38 5.95 5.15 6.8V21a1 1 0 1 0 2 0v-1.1c4.96-.42 8.75-4.48 8.75-9.9 0-3.1-.52-5.44-1.1-6.32-.28-.43-.68-.68-1.15-.68Zm-.48 2.08c.32.9.73 2.62.73 4.92 0 4.35-2.98 7.62-7.1 7.93-2.95-.52-4.8-2.64-4.85-4.55-.04-1.26.9-2.06 2.04-1.8.63.14 1.24-.29 1.36-.93.64-3.44 3.47-5.47 7.82-5.57Z',
    fillPath:
      'M16.52 5.08c.32.9.73 2.62.73 4.92 0 4.35-2.98 7.62-7.1 7.93-2.95-.52-4.8-2.64-4.85-4.55-.04-1.26.9-2.06 2.04-1.8.63.14 1.24-.29 1.36-.93.64-3.44 3.47-5.47 7.82-5.57Z',
  },
  bolt: {
    id: 'bolt',
    labelIt: 'Fulmine (Potenza / Energia)',
    labelEn: 'Bolt (Power / Energy)',
    scaleMode: 'open',
    defaultMin: 0,
    defaultMax: 3000,
    minSpan: 100,
    direction: 'up',
    bounds: { start: 20.5, end: 3.5 },
    basePath:
      'M10.5 22a1 1 0 0 1-.96-1.27L11.2 14H7.5a1 1 0 0 1-.82-1.57l6.5-9.5A1 1 0 0 1 15 3.73L13.3 10h3.7a1 1 0 0 1 .82 1.57l-6.5 9.5c-.2.28-.5.43-.82.43Zm-1.1-10H12.5a1 1 0 0 1 .96 1.27l-.9 3.63 2.94-4.3h-3.1a1 1 0 0 1-.96-1.27l.9-3.63-2.94 4.3Z',
    fillPath:
      'M9.4 12H12.5a1 1 0 0 1 .96 1.27l-.9 3.63 2.94-4.3h-3.1a1 1 0 0 1-.96-1.27l.9-3.63-2.94 4.3Z',
  },
  flame: {
    id: 'flame',
    labelIt: 'Fiamma (Riscaldamento)',
    labelEn: 'Flame (Heating)',
    scaleMode: 'open',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 20, end: 4.5 },
    basePath:
      'M12.5 22C8.36 22 5 18.64 5 14.5c0-3.25 1.88-5.48 3.64-7.31 1.07-1.12 2.02-2.2 2.23-3.55.14-.88 1.2-1.22 1.84-.62C16.24 6.26 19.5 9.8 19.5 14.5c0 4.14-3.14 7.5-7 7.5Zm0-2c2.76 0 5-2.46 5-5.5 0-3.36-2.18-6.12-4.88-8.6-.52 1.05-1.31 1.94-2.14 2.81C8.87 10.38 7 12.1 7 14.5 7 17.54 9.46 20 12.5 20Z',
    fillPath:
      'M12.5 20c2.76 0 5-2.46 5-5.5 0-3.36-2.18-6.12-4.88-8.6-.52 1.05-1.31 1.94-2.14 2.81C8.87 10.38 7 12.1 7 14.5 7 17.54 9.46 20 12.5 20Z',
  },
  air_quality: {
    id: 'air_quality',
    labelIt: 'Qualità aria / CO₂',
    labelEn: 'Air quality / CO₂',
    scaleMode: 'open',
    defaultMin: 400,
    defaultMax: 1500,
    minSpan: 100,
    direction: 'up',
    bounds: { start: 18.2, end: 6 },
    basePath:
      'M6.5 20C3.46 20 1 17.54 1 14.5c0-2.75 2.03-5.04 4.68-5.43A6.99 6.99 0 0 1 12.5 4c3.52 0 6.44 2.61 6.92 6A5 5 0 0 1 23 15c0 2.76-2.24 5-5 5H6.5Zm0-2H18c1.66 0 3-1.34 3-3s-1.34-3-3-3h-1.42l-.17-1.4A5 5 0 0 0 12.5 6a5 5 0 0 0-4.91 4.1l-.17.92-.93.07A3.5 3.5 0 0 0 3 14.5C3 16.43 4.57 18 6.5 18Z',
    fillPath:
      'M6.5 18H18c1.66 0 3-1.34 3-3s-1.34-3-3-3h-1.42l-.17-1.4A5 5 0 0 0 12.5 6a5 5 0 0 0-4.91 4.1l-.17.92-.93.07A3.5 3.5 0 0 0 3 14.5C3 16.43 4.57 18 6.5 18Z',
  },
  cpu: {
    id: 'cpu',
    labelIt: 'CPU / Processore',
    labelEn: 'CPU / Processor',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 16.5, end: 7.5 },
    basePath:
      'M9 3a1 1 0 0 1 1 1v1h4V4a1 1 0 1 1 2 0v1h1a2 2 0 0 1 2 2v1h1a1 1 0 1 1 0 2h-1v4h1a1 1 0 1 1 0 2h-1v1a2 2 0 0 1-2 2h-1v1a1 1 0 1 1-2 0v-1h-4v1a1 1 0 1 1-2 0v-1H7a2 2 0 0 1-2-2v-1H4a1 1 0 1 1 0-2h1v-4H4a1 1 0 1 1 0-2h1V7a2 2 0 0 1 2-2h1V4a1 1 0 0 1 1-1ZM7 7v10h10V7H7Z',
    fillPath: 'M8.5 8.5h7v7h-7v-7Z',
  },
  memory: {
    id: 'memory',
    labelIt: 'RAM / Memoria',
    labelEn: 'RAM / Memory',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 15.5, end: 8.5 },
    basePath:
      'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-1v1.5a1 1 0 1 1-2 0V18h-2v1.5a1 1 0 1 1-2 0V18h-2v1.5a1 1 0 1 1-2 0V18H7v1.5a1 1 0 1 1-2 0V18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm0 2v8h16V8H4Z',
    fillPath: 'M5.5 9.2h13v5.6h-13V9.2Z',
  },
  storage: {
    id: 'storage',
    labelIt: 'Disco / Archiviazione',
    labelEn: 'Disk / Storage',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 19, end: 5 },
    basePath:
      'M12 3C7.58 3 4 4.57 4 6.5v11C4 19.43 7.58 21 12 21s8-1.57 8-3.5v-11C20 4.57 16.42 3 12 3Zm0 2c3.52 0 6 1.07 6 1.5S15.52 8 12 8 6 6.93 6 6.5 8.48 5 12 5Zm0 14c-3.52 0-6-1.07-6-1.5V9.16C7.47 9.7 9.63 10 12 10s4.53-.3 6-.84v8.34c0 .43-2.48 1.5-6 1.5Z',
    fillPath:
      'M6 9.16C7.47 9.7 9.63 10 12 10s4.53-.3 6-.84v8.34c0 .43-2.48 1.5-6 1.5s-6-1.07-6-1.5V9.16Z',
  },

  // =========================================================================
  // FAMILY B — MECHANICAL / PROGRESSIVE ICONS (Base at opacity 1 + steps/fill)
  // =========================================================================
  blinds: {
    id: 'blinds',
    labelIt: 'Tapparelle / Tende',
    labelEn: 'Blinds / Covers',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'down',
    bounds: { start: 5.5, end: 19 },
    basePath:
      'M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm1 2v14h14V5H5Z',
    fillPath:
      'M5.5 5.8h13v2.4h-13V5.8Zm0 3.5h13v2.4h-13V9.3Zm0 3.5h13v2.4h-13v-2.4Zm0 3.5h13v2.4h-13v-2.4Z',
  },
  speaker: {
    id: 'speaker',
    labelIt: 'Altoparlante (Volume)',
    labelEn: 'Speaker (Volume)',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'right',
    bounds: { start: 3, end: 21 },
    // Speaker body always at opacity 1
    basePath:
      'M3 10v4a1 1 0 0 0 1 1h3l3.29 3.29c.63.63 1.71.18 1.71-.71V6.41c0-.89-1.08-1.34-1.71-.71L7 9H4a1 1 0 0 0-1 1Zm7-.17v4.34L7.83 12 10 9.83Z',
    fillPath:
      'M16.5 12A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 4.45v.2c0 .38.25.71.6.85C17.18 6.53 19 9.06 19 12s-1.82 5.47-4.4 6.5c-.36.14-.6.47-.6.85v.2c0 .63.63 1.07 1.21.85C18.6 19.11 21 15.84 21 12s-2.4-7.11-5.79-8.4c-.58-.23-1.21.22-1.21.85Z',
    steps: [
      {
        path: 'M16.5 12A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02Z',
        threshold: 0.04,
        inactiveOpacity: 0.22,
      },
      {
        path: 'M14 4.45v.2c0 .38.25.71.6.85C17.18 6.53 19 9.06 19 12s-1.82 5.47-4.4 6.5c-.36.14-.6.47-.6.85v.2c0 .63.63 1.07 1.21.85C18.6 19.11 21 15.84 21 12s-2.4-7.11-5.79-8.4c-.58-.23-1.21.22-1.21.85Z',
        threshold: 0.5,
        inactiveOpacity: 0.22,
      },
    ],
  },
  wifi: {
    id: 'wifi',
    labelIt: 'Segnale Wi-Fi (RSSI)',
    labelEn: 'Wi-Fi signal (RSSI)',
    scaleMode: 'open',
    defaultMin: -90,
    defaultMax: -40,
    minSpan: 15,
    direction: 'up',
    bounds: { start: 20, end: 5 },
    // Base dot always at opacity 1
    basePath: 'M12 17.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
    fillPath:
      'M8.1 15.1a5.5 5.5 0 0 1 7.8 0 1 1 0 0 0 1.42-1.42 7.5 7.5 0 0 0-10.64 0 1 1 0 0 0 1.42 1.42Z',
    steps: [
      {
        path: 'M8.46 15.46a5 5 0 0 1 7.08 0 1 1 0 0 0 1.41-1.41 7 7 0 0 0-9.9 0 1 1 0 0 0 1.41 1.41Z',
        threshold: 0.1,
        inactiveOpacity: 0.22,
      },
      {
        path: 'M5.64 12.64a9 9 0 0 1 12.72 0 1 1 0 0 0 1.41-1.41 11 11 0 0 0-15.54 0 1 1 0 0 0 1.41 1.41Z',
        threshold: 0.45,
        inactiveOpacity: 0.22,
      },
      {
        path: 'M2.81 9.81a13 13 0 0 1 18.38 0 1 1 0 0 0 1.41-1.41 15 15 0 0 0-21.2 0 1 1 0 0 0 1.41 1.41Z',
        threshold: 0.75,
        inactiveOpacity: 0.22,
      },
    ],
  },
  sun: {
    id: 'sun',
    labelIt: 'Sole (Luminosità / Lux)',
    labelEn: 'Sun (Illuminance / Lux)',
    scaleMode: 'open',
    defaultMin: 0,
    defaultMax: 1000,
    minSpan: 50,
    direction: 'up',
    bounds: { start: 16, end: 8 },
    // Solar core ring always at opacity 1
    basePath:
      'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
    fillPath: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    raysPath:
      'M12 2a1 1 0 0 1 1 1v1a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1Zm0 17a1 1 0 0 1 1 1v1a1 1 0 1 1-2 0v-1a1 1 0 0 1 1-1ZM4.93 4.93a1 1 0 0 1 1.41 0l.71.71a1 1 0 1 1-1.41 1.41l-.71-.71a1 1 0 0 1 0-1.41Zm12.02 12.02a1 1 0 0 1 1.41 0l.71.71a1 1 0 1 1-1.41 1.41l-.71-.71a1 1 0 0 1 0-1.41ZM2 12a1 1 0 0 1 1-1h1a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1Zm17 0a1 1 0 0 1 1-1h1a1 1 0 1 1 0 2h-1a1 1 0 0 1-1-1ZM5.64 16.95a1 1 0 0 1 1.41 1.41l-.71.71a1 1 0 1 1-1.41-1.41l.71-.71ZM17.66 4.93a1 1 0 0 1 1.41 1.41l-.71.71a1 1 0 1 1-1.41-1.41l.71-.71Z',
  },
  solar: {
    id: 'solar',
    labelIt: 'Solare / Fotovoltaico',
    labelEn: 'Solar / PV',
    scaleMode: 'open',
    defaultMin: 0,
    defaultMax: 3000,
    minSpan: 100,
    direction: 'up',
    bounds: { start: 19, end: 5 },
    basePath:
      'M12 3a4.5 4.5 0 0 1 4.47 4h-2.06a2.5 2.5 0 0 0-4.82 0H7.53A4.5 4.5 0 0 1 12 3ZM4.3 9h15.4c.72 0 1.25.67 1.09 1.37l-1.9 8.5c-.12.55-.61.93-1.17.93H6.28c-.56 0-1.05-.38-1.17-.93l-1.9-8.5C3.05 9.67 3.58 9 4.3 9Zm1.25 2 1.47 6.8h9.96l1.47-6.8H5.55Z',
    fillPath: 'M5.55 11l1.47 6.8h9.96l1.47-6.8H5.55Z',
  },
  rain: {
    id: 'rain',
    labelIt: 'Pioggia / Precipitazioni',
    labelEn: 'Rain / Precipitation',
    scaleMode: 'open',
    defaultMin: 0,
    defaultMax: 20,
    minSpan: 4,
    direction: 'up',
    bounds: { start: 22, end: 18 },
    // Cloud outline always at opacity 1
    basePath:
      'M6.5 17C3.74 17 1.5 14.76 1.5 12c0-2.46 1.78-4.5 4.12-4.92A6.2 6.2 0 0 1 11.7 3c3.05 0 5.58 2.21 6.08 5.12A4.5 4.5 0 0 1 22.5 12.5c0 2.49-2.01 4.5-4.5 4.5H6.5Zm0-2H18a2.5 2.5 0 0 0 0-5h-1.26l-.19-1.24A4.2 4.2 0 0 0 11.7 5a4.2 4.2 0 0 0-4.13 3.45l-.17.93-.93.08A3 3 0 0 0 3.5 12c0 1.66 1.34 3 3 3Z',
    fillPath:
      'M8 18.5a1 1 0 0 0-1 1v1.5a1 1 0 1 0 2 0V19.5a1 1 0 0 0-1-1Zm4 0a1 1 0 0 0-1 1v1.5a1 1 0 1 0 2 0V19.5a1 1 0 0 0-1-1Zm4 0a1 1 0 0 0-1 1v1.5a1 1 0 1 0 2 0V19.5a1 1 0 0 0-1-1Z',
    steps: [
      {
        path: 'M8 18.5a1 1 0 0 0-1 1v1.5a1 1 0 1 0 2 0V19.5a1 1 0 0 0-1-1Z',
        threshold: 0.08,
        inactiveOpacity: 0.22,
      },
      {
        path: 'M12 18.5a1 1 0 0 0-1 1v1.5a1 1 0 1 0 2 0V19.5a1 1 0 0 0-1-1Z',
        threshold: 0.4,
        inactiveOpacity: 0.22,
      },
      {
        path: 'M16 18.5a1 1 0 0 0-1 1v1.5a1 1 0 1 0 2 0V19.5a1 1 0 0 0-1-1Z',
        threshold: 0.72,
        inactiveOpacity: 0.22,
      },
    ],
  },
  fan: {
    id: 'fan',
    labelIt: 'Ventola / Purificatore',
    labelEn: 'Fan / Purifier',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 20.5, end: 3.5 },
    // Center hub + subtle blade outline always at opacity 1
    basePath:
      'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Zm0 1.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2Zm0-8.5c2.2 0 4 1.65 4 3.7 0 1.48-.88 2.77-2.22 3.38.94.46 1.67 1.28 2.02 2.27.68-.5 1.54-.85 2.45-.85 2.05 0 3.75 1.8 3.75 4 0 2.15-1.65 3.75-3.7 3.75-1.52 0-2.83-.92-3.42-2.26-.46.93-1.27 1.66-2.25 2.01.5.68.87 1.54.87 2.45 0 2.05-1.8 3.55-4 3.55-2.15 0-3.75-1.65-3.75-3.7 0-1.52.92-2.83 2.26-3.42-.93-.46-1.66-1.27-2.01-2.25-.68.5-1.54.87-2.45.87-2.05 0-3.55-1.8-3.55-4 0-2.15 1.65-3.75 3.7-3.75 1.52 0 2.83.92 3.42 2.26.46-.93 1.27-1.66 2.25-2.01-.5-.68-.87-1.54-.87-2.45C8 4.3 9.8 2.5 12 2.5Zm0 2c-1.1 0-2 .82-2 1.8 0 .82.58 1.52 1.38 1.72l.62.16.62-.16c.8-.2 1.38-.9 1.38-1.72 0-.98-.9-1.8-2-1.8Z',
    fillPath:
      'M12.5 2.5c2.2 0 4 1.65 4 3.7 0 1.48-.88 2.77-2.22 3.38.94.46 1.67 1.28 2.02 2.27.68-.5 1.54-.85 2.45-.85 2.05 0 3.75 1.8 3.75 4 0 2.15-1.65 3.75-3.7 3.75-1.52 0-2.83-.92-3.42-2.26-.46.93-1.27 1.66-2.25 2.01.5.68.87 1.54.87 2.45 0 2.05-1.8 3.55-4 3.55-2.15 0-3.75-1.65-3.75-3.7 0-1.52.92-2.83 2.26-3.42-.93-.46-1.66-1.27-2.01-2.25-.68.5-1.54.87-2.45.87-2.05 0-3.55-1.8-3.55-4 0-2.15 1.65-3.75 3.7-3.75 1.52 0 2.83.92 3.42 2.26.46-.93 1.27-1.66 2.25-2.01-.5-.68-.87-1.54-.87-2.45C8.5 4.3 10.3 2.5 12.5 2.5Z',
  },
  timer: {
    id: 'timer',
    labelIt: 'Timer / Clessidra',
    labelEn: 'Timer / Hourglass',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'up',
    bounds: { start: 20, end: 4 },
    basePath:
      'M6 2h12a1 1 0 1 1 0 2h-1v2.5c0 1.85-.88 3.59-2.36 4.69L13.5 12l1.14.81A5.8 5.8 0 0 1 17 17.5V20h1a1 1 0 1 1 0 2H6a1 1 0 1 1 0-2h1v-2.5c0-1.85.88-3.59 2.36-4.69L10.5 12l-1.14-.81A5.8 5.8 0 0 1 7 6.5V4H6a1 1 0 1 1 0-2Zm3 2v2.5c0 1.22.58 2.37 1.56 3.09L12 10.65l1.44-1.06A3.8 3.8 0 0 0 15 6.5V4H9Zm0 16h6v-2.5c0-1.22-.58-2.37-1.56-3.09L12 13.35l-1.44 1.06A3.8 3.8 0 0 0 9 17.5V20Z',
    fillPath:
      'M9 4v2.5c0 1.22.58 2.37 1.56 3.09L12 10.65l1.44-1.06A3.8 3.8 0 0 0 15 6.5V4H9Zm0 16h6v-2.5c0-1.22-.58-2.37-1.56-3.09L12 13.35l-1.44 1.06A3.8 3.8 0 0 0 9 17.5V20Z',
  },
};

export function isDynamicIconId(v: unknown): v is DynamicIconId {
  return typeof v === 'string' && v in DYNAMIC_ICON_CATALOG;
}

/**
 * Deterministically auto-detect the best matching dynamic icon from a Home Assistant
 * entity's domain, device_class, unit_of_measurement, and entity ID.
 */
export function detectDynamicIcon(
  hass: HomeAssistant | undefined,
  entityId?: string,
  entityIds?: string[],
): DynamicIconId | null {
  if (Array.isArray(entityIds) && entityIds.length > 1) {
    if (entityIds.every((id) => id.startsWith('light.'))) return 'light_group';
  }
  if (!entityId) return null;
  const domain = entityId.split('.')[0];
  const stateObj: HassEntity | undefined = hass?.states?.[entityId];
  const attrs = (stateObj?.attributes ?? {}) as Record<string, unknown>;
  const dc = String(attrs.device_class ?? '').toLowerCase();
  const idLower = entityId.toLowerCase();
  const unit = String(attrs.unit_of_measurement ?? '').toLowerCase();

  if (domain === 'light') {
    if (Array.isArray(attrs.entity_id) && attrs.entity_id.length > 1) return 'light_group';
    return 'lightbulb';
  }
  if (domain === 'cover') return 'blinds';
  if (domain === 'media_player') return 'speaker';
  if (domain === 'fan') return 'fan';
  if (domain === 'plant') return 'soil_moisture';
  if (domain === 'timer') return 'timer';
  if (domain === 'climate') {
    const action = String(attrs.hvac_action ?? '').toLowerCase();
    return action === 'heating' ? 'flame' : 'thermometer';
  }

  if (dc === 'temperature') return 'thermometer';
  if (dc === 'humidity') return 'water_drop';
  if (dc === 'battery') return 'battery';
  if (dc === 'illuminance') return 'sun';
  if (dc === 'moisture') return 'soil_moisture';
  if (dc === 'power' || dc === 'energy' || dc === 'current') {
    if (idLower.includes('solar') || idLower.includes('pv') || idLower.includes('fotovolta')) {
      return 'solar';
    }
    return 'bolt';
  }
  if (dc === 'irradiance') return 'solar';
  if (
    dc === 'carbon_dioxide' ||
    dc === 'aqi' ||
    dc === 'pm25' ||
    dc === 'pm10' ||
    dc === 'volatile_organic_compounds' ||
    dc === 'volatile_organic_compounds_parts'
  ) {
    return 'air_quality';
  }
  if (dc === 'precipitation' || dc === 'precipitation_intensity') return 'rain';
  if (dc === 'signal_strength') return 'wifi';
  if (dc === 'duration') return 'timer';

  if (idLower.includes('cpu') || idLower.includes('processor')) return 'cpu';
  if (idLower.includes('memory') || idLower.includes('ram')) return 'memory';
  if (idLower.includes('disk') || idLower.includes('storage') || idLower.includes('ssd')) {
    return 'storage';
  }
  if (idLower.includes('solar') || idLower.includes('fotovolta')) return 'solar';
  if (idLower.includes('rain') || idLower.includes('pioggia')) return 'rain';
  if (idLower.includes('co2') || idLower.includes('aqi')) return 'air_quality';
  if (idLower.includes('wifi') || idLower.includes('rssi')) return 'wifi';
  if (idLower.includes('moisture') || idLower.includes('suolo')) return 'soil_moisture';
  if (unit === '°c' || unit === '°f' || unit === 'k') return 'thermometer';
  if (unit === 'lx' || unit === 'lux') return 'sun';
  if (unit === 'w' || unit === 'kw' || unit === 'kwh') return 'bolt';
  if (unit === 'ppm' || unit === 'ppb') return 'air_quality';
  if (unit === 'dbm') return 'wifi';

  return null;
}
