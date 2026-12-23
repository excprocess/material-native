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
  /** Inner geometry bounds in 24x24 SVG units for accurate visual fill */
  bounds: { start: number; end: number };
  /** Base/track SVG path(s) rendered at subtle opacity (~0.28) */
  basePath: string;
  /** Filled/active SVG path(s) revealed proportionally by the clipPath */
  fillPath: string;
}

/**
 * 20 Material Symbols Rounded dual-layer SVG icons (`viewBox="0 0 24 24"`).
 * Uses `currentColor` so every icon inherits M3 tonal roles and Alert Mode automatically.
 */
export const DYNAMIC_ICON_CATALOG: Record<DynamicIconId, DynamicIconDef> = {
  thermometer: {
    id: 'thermometer',
    labelIt: 'Termometro (Temperatura)',
    labelEn: 'Thermometer (Temperature)',
    scaleMode: 'open',
    defaultMin: 15,
    defaultMax: 30,
    minSpan: 4,
    direction: 'up',
    bounds: { start: 21, end: 3 },
    basePath:
      'M12 22c-2.76 0-5-2.24-5-5 0-1.63.79-3.08 2-3.99V5c0-1.66 1.34-3 3-3s3 1.34 3 3v8.01c1.21.91 2 2.36 2 3.99 0 2.76-2.24 5-5 5Zm0-18c-.55 0-1 .45-1 1v9.07l-.45.28A3.01 3.01 0 0 0 9 17c0 1.66 1.34 3 3 3s3-1.34 3-3c0-1.12-.62-2.12-1.55-2.65l-.45-.28V5c0-.55-.45-1-1-1Z',
    fillPath:
      'M13.5 13.72V5a1.5 1.5 0 0 0-3 0v8.72A3.75 3.75 0 1 0 15.75 17a3.73 3.73 0 0 0-2.25-3.28Z',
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
    bounds: { start: 21, end: 3.5 },
    basePath:
      'M12 2.69c-.46 0-.9.2-1.2.56C8.14 6.4 4.5 11.15 4.5 14.5 4.5 18.64 7.86 22 12 22s7.5-3.36 7.5-7.5c0-3.35-3.64-8.1-6.3-11.25-.3-.36-.74-.56-1.2-.56Z',
    fillPath:
      'M12 2.69c-.46 0-.9.2-1.2.56C8.14 6.4 4.5 11.15 4.5 14.5 4.5 18.64 7.86 22 12 22s7.5-3.36 7.5-7.5c0-3.35-3.64-8.1-6.3-11.25-.3-.36-.74-.56-1.2-.56Z',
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
    bounds: { start: 21, end: 2.5 },
    basePath:
      'M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1Zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7Z',
    fillPath:
      'M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1Zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7Z',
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
    bounds: { start: 20.5, end: 3.5 },
    basePath:
      'M8.5 3.5C5.74 3.5 3.5 5.74 3.5 8.5c0 1.72.87 3.23 2.2 4.13V14.5c0 .55.45 1 1 1h3.6c.55 0 1-.45 1-1v-1.87c1.33-.9 2.2-2.41 2.2-4.13 0-2.76-2.24-5-5-5Zm-1.5 14c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-.5H7v.5Zm9-11c-1.85 0-3.42 1.19-4 2.84.62.95.98 2.08.98 3.3 0 1.38-.46 2.66-1.24 3.68.18.11.39.18.61.18h4.3c.55 0 1-.45 1-1v-1.35c1.14-.76 1.85-2.06 1.85-3.52 0-2.28-1.57-4.13-3.5-4.13Zm-1.5 13c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-.5h-3v.5Z',
    fillPath:
      'M8.5 3.5C5.74 3.5 3.5 5.74 3.5 8.5c0 1.72.87 3.23 2.2 4.13V14.5c0 .55.45 1 1 1h3.6c.55 0 1-.45 1-1v-1.87c1.33-.9 2.2-2.41 2.2-4.13 0-2.76-2.24-5-5-5Zm-1.5 14c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-.5H7v.5Zm9-11c-1.85 0-3.42 1.19-4 2.84.62.95.98 2.08.98 3.3 0 1.38-.46 2.66-1.24 3.68.18.11.39.18.61.18h4.3c.55 0 1-.45 1-1v-1.35c1.14-.76 1.85-2.06 1.85-3.52 0-2.28-1.57-4.13-3.5-4.13Zm-1.5 13c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-.5h-3v.5Z',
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
    bounds: { start: 21, end: 4.5 },
    basePath:
      'M15.67 4H14V2.5c0-.28-.22-.5-.5-.5h-3c-.28 0-.5.22-.5.5V4H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4Z',
    fillPath:
      'M15.67 4H14V2.5c0-.28-.22-.5-.5-.5h-3c-.28 0-.5.22-.5.5V4H8.33C7.6 4 7 4.6 7 5.33v15.33C7 21.4 7.6 22 8.33 22h7.33c.74 0 1.34-.6 1.34-1.33V5.33C17 4.6 16.4 4 15.67 4Z',
  },
  blinds: {
    id: 'blinds',
    labelIt: 'Tapparelle / Tende',
    labelEn: 'Blinds / Covers',
    scaleMode: 'percent',
    defaultMin: 0,
    defaultMax: 100,
    minSpan: 10,
    direction: 'down',
    bounds: { start: 4, end: 20 },
    basePath:
      'M4 3h16c.55 0 1 .45 1 1v16c0 .55-.45 1-1 1H4c-.55 0-1-.45-1-1V4c0-.55.45-1 1-1Zm1 2v14h14V5H5Z',
    fillPath:
      'M5 5h14v2.6H5V5Zm0 3.8h14v2.6H5V8.8Zm0 3.8h14v2.6H5v-2.6Zm0 3.8h14V19H5v-2.6Z',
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
    bounds: { start: 21.5, end: 2.5 },
    basePath:
      'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5a1 1 0 0 1 1 1v1.5a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1Zm0 16.5a1 1 0 0 1 1 1V21a1 1 0 1 1-2 0v-1.5a1 1 0 0 1 1-1ZM4.22 4.22a1 1 0 0 1 1.41 0l1.06 1.06a1 1 0 0 1-1.41 1.41L4.22 5.64a1 1 0 0 1 0-1.42Zm13.09 13.09a1 1 0 0 1 1.41 0l1.06 1.06a1 1 0 0 1-1.41 1.41l-1.06-1.06a1 1 0 0 1 0-1.41ZM2 12a1 1 0 0 1 1-1h1.5a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1Zm16.5 0a1 1 0 0 1 1-1H21a1 1 0 1 1 0 2h-1.5a1 1 0 0 1-1-1ZM5.28 17.31a1 1 0 0 1 1.41 1.41l-1.06 1.06a1 1 0 1 1-1.41-1.41l1.06-1.06ZM18.37 4.22a1 1 0 0 1 1.41 1.41l-1.06 1.06a1 1 0 1 1-1.41-1.41l1.06-1.06Z',
    fillPath:
      'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5a1 1 0 0 1 1 1v1.5a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1Zm0 16.5a1 1 0 0 1 1 1V21a1 1 0 1 1-2 0v-1.5a1 1 0 0 1 1-1ZM4.22 4.22a1 1 0 0 1 1.41 0l1.06 1.06a1 1 0 0 1-1.41 1.41L4.22 5.64a1 1 0 0 1 0-1.42Zm13.09 13.09a1 1 0 0 1 1.41 0l1.06 1.06a1 1 0 0 1-1.41 1.41l-1.06-1.06a1 1 0 0 1 0-1.41ZM2 12a1 1 0 0 1 1-1h1.5a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1Zm16.5 0a1 1 0 0 1 1-1H21a1 1 0 1 1 0 2h-1.5a1 1 0 0 1-1-1ZM5.28 17.31a1 1 0 0 1 1.41 1.41l-1.06 1.06a1 1 0 1 1-1.41-1.41l1.06-1.06ZM18.37 4.22a1 1 0 0 1 1.41 1.41l-1.06 1.06a1 1 0 1 1-1.41-1.41l1.06-1.06Z',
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
    basePath:
      'M3 10v4c0 .55.45 1 1 1h3l3.29 3.29c.63.63 1.71.18 1.71-.71V6.41c0-.89-1.08-1.34-1.71-.71L7 9H4c-.55 0-1 .45-1 1Zm13.5 2A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 4.45v.2c0 .38.25.71.6.85C17.18 6.53 19 9.06 19 12s-1.82 5.47-4.4 6.5c-.36.14-.6.47-.6.85v.2c0 .63.63 1.07 1.21.85C18.6 19.11 21 15.84 21 12s-2.4-7.11-5.79-8.4c-.58-.23-1.21.22-1.21.85Z',
    fillPath:
      'M3 10v4c0 .55.45 1 1 1h3l3.29 3.29c.63.63 1.71.18 1.71-.71V6.41c0-.89-1.08-1.34-1.71-.71L7 9H4c-.55 0-1 .45-1 1Zm13.5 2A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 4.45v.2c0 .38.25.71.6.85C17.18 6.53 19 9.06 19 12s-1.82 5.47-4.4 6.5c-.36.14-.6.47-.6.85v.2c0 .63.63 1.07 1.21.85C18.6 19.11 21 15.84 21 12s-2.4-7.11-5.79-8.4c-.58-.23-1.21.22-1.21.85Z',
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
    bounds: { start: 21, end: 3 },
    basePath:
      'M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm.5-8.5c2.2 0 4 1.65 4 3.7 0 1.48-.88 2.77-2.22 3.38.94.46 1.67 1.28 2.02 2.27.68-.5 1.54-.85 2.45-.85 2.05 0 3.75 1.8 3.75 4 0 2.15-1.65 3.75-3.7 3.75-1.52 0-2.83-.92-3.42-2.26-.46.93-1.27 1.66-2.25 2.01.5.68.87 1.54.87 2.45 0 2.05-1.8 3.55-4 3.55-2.15 0-3.75-1.65-3.75-3.7 0-1.52.92-2.83 2.26-3.42-.93-.46-1.66-1.27-2.01-2.25-.68.5-1.54.87-2.45.87-2.05 0-3.55-1.8-3.55-4 0-2.15 1.65-3.75 3.7-3.75 1.52 0 2.83.92 3.42 2.26.46-.93 1.27-1.66 2.25-2.01-.5-.68-.87-1.54-.87-2.45C8.5 4.3 10.3 2.5 12.5 2.5Z',
    fillPath:
      'M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm.5-8.5c2.2 0 4 1.65 4 3.7 0 1.48-.88 2.77-2.22 3.38.94.46 1.67 1.28 2.02 2.27.68-.5 1.54-.85 2.45-.85 2.05 0 3.75 1.8 3.75 4 0 2.15-1.65 3.75-3.7 3.75-1.52 0-2.83-.92-3.42-2.26-.46.93-1.27 1.66-2.25 2.01.5.68.87 1.54.87 2.45 0 2.05-1.8 3.55-4 3.55-2.15 0-3.75-1.65-3.75-3.7 0-1.52.92-2.83 2.26-3.42-.93-.46-1.66-1.27-2.01-2.25-.68.5-1.54.87-2.45.87-2.05 0-3.55-1.8-3.55-4 0-2.15 1.65-3.75 3.7-3.75 1.52 0 2.83.92 3.42 2.26.46-.93 1.27-1.66 2.25-2.01-.5-.68-.87-1.54-.87-2.45C8.5 4.3 10.3 2.5 12.5 2.5Z',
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
    bounds: { start: 21, end: 3.5 },
    basePath:
      'M17 3c-4.5 0-8 2.8-8.8 7.1C6.2 9.4 4 10.6 3.5 13c-.6 2.9 1.6 6 5.5 6.8V21a1 1 0 1 0 2 0v-1.2c4.8-.4 8.5-4.4 8.5-9.8 0-3.3-.6-5.5-1.2-6.4-.3-.4-.8-.6-1.3-.6Z',
    fillPath:
      'M17 3c-4.5 0-8 2.8-8.8 7.1C6.2 9.4 4 10.6 3.5 13c-.6 2.9 1.6 6 5.5 6.8V21a1 1 0 1 0 2 0v-1.2c4.8-.4 8.5-4.4 8.5-9.8 0-3.3-.6-5.5-1.2-6.4-.3-.4-.8-.6-1.3-.6Z',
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
    bounds: { start: 21.5, end: 2.5 },
    basePath:
      'M11 21h-1l1-7H7.5c-.88 0-.33-.75-.31-.78C8.48 10.94 10.42 7.54 13.01 3h1l-1 7h3.51c.4 0 .62.19.4.66C12.97 17.55 11 21 11 21Z',
    fillPath:
      'M11 21h-1l1-7H7.5c-.88 0-.33-.75-.31-.78C8.48 10.94 10.42 7.54 13.01 3h1l-1 7h3.51c.4 0 .62.19.4.66C12.97 17.55 11 21 11 21Z',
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
    bounds: { start: 21, end: 3.5 },
    basePath:
      'M12 3a4.5 4.5 0 0 1 4.47 4H7.53A4.5 4.5 0 0 1 12 3ZM4.3 9h15.4c.72 0 1.25.67 1.09 1.37l-1.9 8.5c-.12.55-.61.93-1.17.93H6.28c-.56 0-1.05-.38-1.17-.93l-1.9-8.5C3.05 9.67 3.58 9 4.3 9Z',
    fillPath:
      'M12 3a4.5 4.5 0 0 1 4.47 4H7.53A4.5 4.5 0 0 1 12 3ZM4.3 9h15.4c.72 0 1.25.67 1.09 1.37l-1.9 8.5c-.12.55-.61.93-1.17.93H6.28c-.56 0-1.05-.38-1.17-.93l-1.9-8.5C3.05 9.67 3.58 9 4.3 9Z',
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
    bounds: { start: 20, end: 4 },
    basePath:
      'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96Z',
    fillPath:
      'M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96Z',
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
    bounds: { start: 21.5, end: 2.5 },
    basePath:
      'M13.5 2.38c-.44-.4-.98-.11-.95.48.07 1.32-.4 2.8-1.45 3.94-1.35 1.47-3.6 2.86-3.6 6.2 0 4.28 3.22 7.5 6.5 7.5 3.59 0 6.5-2.91 6.5-6.5 0-4.97-3.47-8.46-7-11.62Z',
    fillPath:
      'M13.5 2.38c-.44-.4-.98-.11-.95.48.07 1.32-.4 2.8-1.45 3.94-1.35 1.47-3.6 2.86-3.6 6.2 0 4.28 3.22 7.5 6.5 7.5 3.59 0 6.5-2.91 6.5-6.5 0-4.97-3.47-8.46-7-11.62Z',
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
    bounds: { start: 21.5, end: 3.5 },
    basePath:
      'M18.4 9.2A6.2 6.2 0 0 0 6.7 7.6 4.7 4.7 0 0 0 7 17h11a4 4 0 0 0 .4-7.8ZM8 19a1 1 0 0 0-1 1v1a1 1 0 1 0 2 0v-1a1 1 0 0 0-1-1Zm4 0a1 1 0 0 0-1 1v1a1 1 0 1 0 2 0v-1a1 1 0 0 0-1-1Zm4 0a1 1 0 0 0-1 1v1a1 1 0 1 0 2 0v-1a1 1 0 0 0-1-1Z',
    fillPath:
      'M18.4 9.2A6.2 6.2 0 0 0 6.7 7.6 4.7 4.7 0 0 0 7 17h11a4 4 0 0 0 .4-7.8ZM8 19a1 1 0 0 0-1 1v1a1 1 0 1 0 2 0v-1a1 1 0 0 0-1-1Zm4 0a1 1 0 0 0-1 1v1a1 1 0 1 0 2 0v-1a1 1 0 0 0-1-1Zm4 0a1 1 0 0 0-1 1v1a1 1 0 1 0 2 0v-1a1 1 0 0 0-1-1Z',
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
    bounds: { start: 20.5, end: 5 },
    basePath:
      'M12 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-4.95-2.12a7 7 0 0 1 9.9 0 1 1 0 0 0 1.41-1.41 9 9 0 0 0-12.72 0 1 1 0 0 0 1.41 1.41Zm-3.54-3.54a12 12 0 0 1 16.98 0 1 1 0 0 0 1.41-1.41 14 14 0 0 0-19.8 0 1 1 0 0 0 1.41 1.41Z',
    fillPath:
      'M12 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm-4.95-2.12a7 7 0 0 1 9.9 0 1 1 0 0 0 1.41-1.41 9 9 0 0 0-12.72 0 1 1 0 0 0 1.41 1.41Zm-3.54-3.54a12 12 0 0 1 16.98 0 1 1 0 0 0 1.41-1.41 14 14 0 0 0-19.8 0 1 1 0 0 0 1.41 1.41Z',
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
    bounds: { start: 21, end: 3 },
    basePath:
      'M6 2h12a1 1 0 1 1 0 2h-1v2.5c0 1.85-.88 3.59-2.36 4.69L13.5 12l1.14.81A5.8 5.8 0 0 1 17 17.5V20h1a1 1 0 1 1 0 2H6a1 1 0 1 1 0-2h1v-2.5c0-1.85.88-3.59 2.36-4.69L10.5 12l-1.14-.81A5.8 5.8 0 0 1 7 6.5V4H6a1 1 0 1 1 0-2Z',
    fillPath:
      'M6 2h12a1 1 0 1 1 0 2h-1v2.5c0 1.85-.88 3.59-2.36 4.69L13.5 12l1.14.81A5.8 5.8 0 0 1 17 17.5V20h1a1 1 0 1 1 0 2H6a1 1 0 1 1 0-2h1v-2.5c0-1.85.88-3.59 2.36-4.69L10.5 12l-1.14-.81A5.8 5.8 0 0 1 7 6.5V4H6a1 1 0 1 1 0-2Z',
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
    bounds: { start: 19, end: 5 },
    basePath:
      'M9 3v2H7a2 2 0 0 0-2 2v2H3v2h2v2H3v2h2v2a2 2 0 0 0 2 2h2v2h2v-2h2v2h2v-2h2a2 2 0 0 0 2-2v-2h2v-2h-2v-2h2V9h-2V7a2 2 0 0 0-2-2h-2V3h-2v2h-2V3H9Zm-2 4h10v10H7V7Z',
    fillPath: 'M8 8h8v8H8V8Z',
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
    bounds: { start: 18, end: 6 },
    basePath:
      'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-1v2h-2v-2h-2v2h-2v-2h-2v2H9v-2H7v2H5v-2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm0 2v8h16V8H4Z',
    fillPath: 'M5 9h14v6H5V9Z',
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
    bounds: { start: 20, end: 4 },
    basePath:
      'M12 3C7.58 3 4 4.57 4 6.5v11C4 19.43 7.58 21 12 21s8-1.57 8-3.5v-11C20 4.57 16.42 3 12 3Z',
    fillPath:
      'M12 3C7.58 3 4 4.57 4 6.5v11C4 19.43 7.58 21 12 21s8-1.57 8-3.5v-11C20 4.57 16.42 3 12 3Z',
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

  // Sensor & number device_class / keyword matching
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
