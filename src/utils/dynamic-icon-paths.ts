import type { HassEntity, HomeAssistant } from '../types/home-assistant';

export const DYNAMIC_ICON_IDS = [
  'thermometer',
  'water_drop',
  'lightbulb',
  'light_group',
  'battery',
  'blinds',
  'speaker',
  'wifi',
  'bolt',
  'soil_moisture',
  'flame',
  'sun',
  'timer',
] as const;

export type DynamicIconId = (typeof DYNAMIC_ICON_IDS)[number];

export interface M3eDynamicIconConfig {
  /** Opt-in toggle (default false so existing cards stay unchanged) */
  enabled?: boolean;
  /** 'auto' detects from domain/device_class, or explicit DynamicIconId */
  icon?: 'auto' | DynamicIconId | string;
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
  /** Resting opacity when inactive */
  inactiveOpacity?: number;
}

export interface ClipRegion {
  x: number;
  width: number;
  fillBottom: number;
  fillTop: number;
}

export interface StageGlyph {
  maxLevel: number;
  path: string;
}

export type DynamicFillMode =
  | 'vertical-up'
  | 'vertical-down'
  | 'horizontal-right'
  | 'multi-vertical-up'
  | 'dual-group'
  | 'bar-up'
  | 'stem'
  | 'steps'
  | 'stages'
  | 'pie';

export interface DynamicIconDef {
  id: DynamicIconId;
  /** Official Google Material Symbols Rounded (weight 500) source symbol name(s) */
  symbol: string;
  labelIt: string;
  labelEn: string;
  /** 'percent' uses 0–100 natively without WS; 'open' uses manual min/max or domain defaults */
  scaleMode: 'percent' | 'open';
  defaultMin: number;
  defaultMax: number;
  /** Minimum span enforced for auto_history so tiny fluctuations don't cause 0->1 jumps */
  minSpan: number;
  /** Animation mode in Material Symbols 0 -960 960 960 coordinate space */
  fillMode: DynamicFillMode;
  /** Calibrated inner cavity bounds in -960..0 coordinates (fillBottom > fillTop) */
  bounds: { fillBottom: number; fillTop: number };
  /** Calibrated horizontal bounds for horizontal-right fill (e.g. battery_android) */
  horizBounds?: { fillLeft: number; fillRight: number };
  /** Official Material Symbols Rounded weight 500 FILL=0 path (always opacity: 1) */
  basePath: string;
  /** Optional static solid element always rendered at opacity: 1 (e.g. thermometer inner bulb) */
  staticFillPath?: string;
  /** Official Material Symbols Rounded weight 500 FILL=1 path */
  fillPath: string;
  /** Optional SVG group transform (e.g. rotate(-90 480 -480) for vertical battery_android) */
  svgTransform?: string;
  /** Overlapping dual-instance configuration with knockout mask (light_group) */
  dualGroup?: { frontTransform: string; backTransform: string; knockoutStroke: number };
  /** Multiple independent vertical clip regions (e.g. light_group left + right shades) */
  clipRegions?: ClipRegion[];
  /** Continuous rounded internal bar (battery) */
  barRect?: { x: number; width: number; fillBottom: number; fillTop: number; rx: number };
  /** Thermometer mercury stem geometry in 0 -960 960 960 space */
  stemLine?: { x: number; bottomY: number; topY: number; width: number };
  /** Progressive multi-element steps (speaker waves / Wi-Fi arcs) */
  steps?: ProgressiveStep[];
  /** Discrete official Material Symbols stages (sun brightness_5/6/7) */
  stages?: StageGlyph[];
  /** Continuous clockwise pie wedge (timer timelapse) */
  pieDial?: { cx: number; cy: number; r: number };
}

/**
 * Curated 13 official Google Material Symbols Rounded (weight 500, viewBox="0 -960 960 960")
 * dual-layer SVG definitions extracted from @material-symbols/svg-500.
 */
export const DYNAMIC_ICON_CATALOG: Record<DynamicIconId, DynamicIconDef> = {
  "thermometer": {
    "id": "thermometer",
    "symbol": "device_thermostat (wght 500, solid fill)",
    "labelIt": "Termometro (Temperatura)",
    "labelEn": "Thermometer (Temperature)",
    "scaleMode": "open",
    "defaultMin": 15,
    "defaultMax": 30,
    "minSpan": 4,
    "fillMode": "vertical-up",
    "bounds": {
      "fillBottom": -134,
      "fillTop": -820
    },
    "basePath": "M334.2-134.2q-60.18-60.17-60.18-145.91 0-51.37 22.88-97.09 22.88-45.71 68.12-68.43V-771q0-47.97 33.68-81.59 33.67-33.63 81.24-33.63 47.58 0 81.43 33.63 33.85 33.62 33.85 81.59v325.37q45 22.78 68 68.49 23 45.71 23 97.14 0 85.63-60.35 145.8-60.35 60.18-145.92 60.18-85.58 0-145.75-60.18ZM480-818q-25 0-41.5 16.5T422-760v336q-42 18-66 56t-24 88q0 62 43 105t105 43q62 0 105-43t43-105q0-50-24-88t-66-56v-336q0-25-16.5-41.5T480-818Z",
    "fillPath": "M334.2-134.2q-60.18-60.17-60.18-145.91 0-51.37 22.88-97.09 22.88-45.71 68.12-68.43V-771q0-47.97 33.68-81.59 33.67-33.63 81.24-33.63 47.58 0 81.43 33.63 33.85 33.62 33.85 81.59v325.37q45 22.78 68 68.49 23 45.71 23 97.14 0 85.63-60.35 145.8-60.35 60.18-145.92 60.18-85.58 0-145.75-60.18Z"
  },
  "water_drop": {
    "id": "water_drop",
    "symbol": "water_drop (wght 500, clean cavity)",
    "labelIt": "Goccia (Umidità)",
    "labelEn": "Water drop (Humidity)",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "vertical-up",
    "bounds": {
      "fillBottom": -140,
      "fillTop": -796
    },
    "basePath": "M247.2-169.7q-93.18-95.67-93.18-238.3 0-61.61 27.21-123.05 27.2-61.45 69.75-119.57 42.54-58.12 94.12-110.89 51.57-52.77 100.83-96.79 7.96-6.72 16.42-9.58 8.45-2.86 17.65-2.86t17.65 2.86q8.46 2.86 16.42 9.58 49.26 44.02 100.83 96.79 51.58 52.77 94.12 110.89 42.55 58.12 69.87 119.57 27.33 61.44 27.33 123.05 0 142.63-93.3 238.3Q619.63-74.02 480-74.02T247.2-169.7Zm417.25-48.35q73.4-75.91 73.4-189.95 0-77.8-65.9-177.23Q606.04-684.65 480-796.89 353.96-684.65 288.05-585.23q-65.9 99.43-65.9 177.23 0 114.04 73.4 189.95 73.41 75.9 184.45 75.9 111.04 0 184.45-75.9Z",
    "fillPath": "M247.2-169.7q-93.18-95.67-93.18-238.3 0-61.61 27.21-123.05 27.2-61.45 69.75-119.57 42.54-58.12 94.12-110.89 51.57-52.77 100.83-96.79 7.96-6.72 16.42-9.58 8.45-2.86 17.65-2.86t17.65 2.86q8.46 2.86 16.42 9.58 49.26 44.02 100.83 96.79 51.58 52.77 94.12 110.89 42.55 58.12 69.87 119.57 27.33 61.44 27.33 123.05 0 142.63-93.3 238.3Q619.63-74.02 480-74.02T247.2-169.7Z"
  },
  "lightbulb": {
    "id": "lightbulb",
    "symbol": "mdi:lightbulb / mdi:lightbulb-outline (80u)",
    "labelIt": "Lampadina (Luce)",
    "labelEn": "Lightbulb (Light)",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "vertical-up",
    "bounds": {
      "fillBottom": -320,
      "fillTop": -800
    },
    "basePath": "M480-880A280 280 0 0 0 200-600C200-504.8 247.6-421.2 320-370.4V-280A40 40 0 0 0 360-240H600A40 40 0 0 0 640-280V-370.4C712.4-421.2 760-504.8 760-600A280 280 0 0 0 480-880ZM480-800A200 200 0 0 1 680-600C680-534.4 646.8-476.4 596-442L560-417.6V-320H400V-417.6L364-442C313.2-476.4 280-534.4 280-600A200 200 0 0 1 480-800ZM360-120A40 40 0 0 0 400-80H560A40 40 0 0 0 600-120V-160H360V-120Z",
    "fillPath": "M480-880A280 280 0 0 0 200-600C200-504.8 247.6-421.2 320-370.4V-280A40 40 0 0 0 360-240H600A40 40 0 0 0 640-280V-370.4C712.4-421.2 760-504.8 760-600A280 280 0 0 0 480-880ZM360-120A40 40 0 0 0 400-80H560A40 40 0 0 0 600-120V-160H360V-120Z"
  },
  "light_group": {
    "id": "light_group",
    "symbol": "mdi:lightbulb-multiple (80u, knockout mask)",
    "labelIt": "Gruppo luci",
    "labelEn": "Light group",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "dual-group",
    "bounds": {
      "fillBottom": -320,
      "fillTop": -800
    },
    "dualGroup": {
      "frontTransform": "translate(-36, -56) scale(0.80)",
      "backTransform": "translate(274, -196) scale(0.76)",
      "knockoutStroke": 120
    },
    "basePath": "M480-880A280 280 0 0 0 200-600C200-504.8 247.6-421.2 320-370.4V-280A40 40 0 0 0 360-240H600A40 40 0 0 0 640-280V-370.4C712.4-421.2 760-504.8 760-600A280 280 0 0 0 480-880ZM480-800A200 200 0 0 1 680-600C680-534.4 646.8-476.4 596-442L560-417.6V-320H400V-417.6L364-442C313.2-476.4 280-534.4 280-600A200 200 0 0 1 480-800ZM360-120A40 40 0 0 0 400-80H560A40 40 0 0 0 600-120V-160H360V-120Z",
    "fillPath": "M480-880A280 280 0 0 0 200-600C200-504.8 247.6-421.2 320-370.4V-280A40 40 0 0 0 360-240H600A40 40 0 0 0 640-280V-370.4C712.4-421.2 760-504.8 760-600A280 280 0 0 0 480-880ZM360-120A40 40 0 0 0 400-80H560A40 40 0 0 0 600-120V-160H360V-120Z"
  },
  "battery": {
    "id": "battery",
    "symbol": "battery_android_0 / battery_android_frame_full (wght 500, vertical)",
    "labelIt": "Batteria",
    "labelEn": "Battery",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "horizontal-right",
    "bounds": {
      "fillBottom": -234,
      "fillTop": -726
    },
    "horizBounds": {
      "fillLeft": 131.2,
      "fillRight": 740.7
    },
    "basePath": "M129.52-234.02q-40.29 0-68.49-28.13-28.2-28.14-28.2-68.33v-299.28q0-40.19 28.2-68.32 28.2-28.14 68.49-28.14h613.07q40.19 0 68.32 28.14 28.13 28.13 28.13 68.32v299.28q0 40.19-28.13 68.33-28.13 28.13-68.32 28.13H129.52Zm.24-68.13h612.59q12.04 0 20.18-8.29 8.14-8.28 8.14-20.28v-298.8q0-12.04-8.14-20.18-8.14-8.15-20.18-8.15H129.76q-12 0-20.28 8.15-8.28 8.14-8.28 20.18v298.8q0 12 8.28 20.28 8.28 8.29 20.28 8.29Zm739.28-81.74v-192.22h24.07q13.67 0 23.87 10.2 10.19 10.19 10.19 23.87v123.84q0 13.92-10.19 24.11-10.2 10.2-23.87 10.2h-24.07ZM101.2-302.15v-355.7 355.7Z",
    "fillPath": "M131.2-366.22v-227.56q0-14.43 9.82-24.25t24.24-9.82h541.35q14.42 0 24.24 9.82 9.82 9.82 9.82 24.25v227.56q0 14.43-9.82 24.25t-24.24 9.82H165.26q-14.42 0-24.24-9.82-9.82-9.82-9.82-24.25Z",
    "svgTransform": "rotate(-90 480 -480)"
  },
  "blinds": {
    "id": "blinds",
    "symbol": "roller_shades / roller_shades_closed (wght 500)",
    "labelIt": "Tapparelle / Tende",
    "labelEn": "Blinds / Covers",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "vertical-down",
    "bounds": {
      "fillBottom": -180.24,
      "fillTop": -779.76
    },
    "basePath": "M151.87-180.24v-599.52q0-28.34 20.02-48.35 20.01-20.02 48.35-20.02h519.52q28.34 0 48.35 20.02 20.02 20.01 20.02 48.35v599.52h45.94q14.42 0 24.24 9.87 9.82 9.87 9.82 24.49t-9.82 24.31q-9.82 9.7-24.24 9.7h-747.9q-14.66 0-24.48-9.87t-9.82-24.49q0-14.62 9.82-24.31 9.82-9.7 24.48-9.7h45.7ZM220.24-180.24h519.52v-599.52H220.24v599.52Z",
    "fillPath": "M220.24-779.76h519.52v599.52H220.24Z"
  },
  "speaker": {
    "id": "speaker",
    "symbol": "volume_mute / volume_down / volume_up (wght 500)",
    "labelIt": "Altoparlante (Volume)",
    "labelEn": "Speaker (Volume)",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "steps",
    "bounds": {
      "fillBottom": -200,
      "fillTop": -760
    },
    "basePath": "M276.06-354.02H146.89q-14.91 0-24.61-9.7-9.69-9.69-9.69-24.37v-183.82q0-14.65 9.69-24.48 9.7-9.83 24.61-9.83h129.17l150.55-150.19q15.91-16.16 37.04-7.58t21.13 31.21v505.32q0 22.92-21.13 31.47-21.13 8.56-37.04-7.6L276.06-354.02ZM416.41-642.74L306.52-537.85H180.96v115.7h125.56l109.89 105.89v-326.48Z",
    "fillPath": "M784.78-481q0-93.52-52.38-168.4-52.38-74.88-137.14-109.36-12.48-5.1-17.48-16.53-5-11.43.48-23.03 5.24-12.59 18.1-17.33 12.86-4.74 26.34.46Q724.17-773.43 785.79-683q61.62 90.44 61.62 201.96 0 111.52-61.62 202-61.62 90.47-163.09 132.23-13.48 5.2-26.34.46t-18.1-17.28q-5.48-11.56-.48-23.12t17.48-16.73q84.76-34.24 137.14-109.12 52.38-74.88 52.38-168.4ZM276.06-354.02H146.89q-14.91 0-24.61-9.7-9.69-9.69-9.69-24.37v-183.82q0-14.65 9.69-24.48 9.7-9.83 24.61-9.83h129.17l150.55-150.19q15.91-16.16 37.04-7.58t21.13 31.21v505.32q0 22.92-21.13 31.47-21.13 8.56-37.04-7.6L276.06-354.02ZM667.41-480q0 52.24-26.36 94.6-26.35 42.36-74.07 64.83-8.48 4.24-15.34-1-6.86-5.23-6.86-13.93v-290q0-8.7 6.86-13.82 6.86-5.11 15.34-.88 47.72 22.48 74.07 65.72 26.36 43.24 26.36 94.48Zm-251-162.74L306.52-537.85H180.96v115.7h125.56l109.89 105.89v-326.48ZM296.57-480Z",
    "steps": [
      {
        "path": "M667.41-480q0 52.24-26.36 94.6-26.35 42.36-74.07 64.83-8.48 4.24-15.34-1-6.86-5.23-6.86-13.93v-290q0-8.7 6.86-13.82 6.86-5.11 15.34-.88 47.72 22.48 74.07 65.72 26.36 43.24 26.36 94.48Z",
        "threshold": 0.01,
        "inactiveOpacity": 0.22
      },
      {
        "path": "M784.78-481q0-93.52-52.38-168.4-52.38-74.88-137.14-109.36-12.48-5.1-17.48-16.53-5-11.43.48-23.03 5.24-12.59 18.1-17.33 12.86-4.74 26.34.46Q724.17-773.43 785.79-683q61.62 90.44 61.62 201.96 0 111.52-61.62 202-61.62 90.47-163.09 132.23-13.48 5.2-26.34.46t-18.1-17.28q-5.48-11.56-.48-23.12t17.48-16.73q84.76-34.24 137.14-109.12 52.38-74.88 52.38-168.4Z",
        "threshold": 0.51,
        "inactiveOpacity": 0.22
      }
    ]
  },
  "wifi": {
    "id": "wifi",
    "symbol": "wifi_1_bar / wifi_2_bar / wifi (wght 500)",
    "labelIt": "Segnale Wi-Fi (RSSI)",
    "labelEn": "Wi-Fi signal (RSSI)",
    "scaleMode": "open",
    "defaultMin": -90,
    "defaultMax": -40,
    "minSpan": 15,
    "fillMode": "steps",
    "bounds": {
      "fillBottom": -154,
      "fillTop": -800
    },
    "basePath": "M417-154q-27-27-27-63t27-63q27-27 63-27t63 27q27 27 27 63t-27 63q-27 27-63 27t-63-27Z",
    "fillPath": "M417-154q-27-27-27-63t27-63q27-27 63-27t63 27q27 27 27 63t-27 63q-27 27-63 27t-63-27Zm207.68-378.98q67.41 27.02 130.41 80.55 14.71 12.47 15.71 32.05t-13.47 34.05q-14.72 14.72-33.92 14.08-19.19-.64-35.39-12.88-52.04-42.8-103.75-61.09Q532.57-464.5 480-464.5q-52.33 0-104.03 18.28-51.71 18.29-103.75 60.85-16.2 12.24-35.51 13.12-19.32.88-33.8-13.84-14.71-14.48-13.71-34.05 1-19.58 15.71-32.06 63-53.52 130.41-80.66Q402.72-560 480-560t144.68 27.02Zm95.62-219q113.03 48.02 203.55 128.31 14.95 13.47 16.45 33.17 1.5 19.7-12.97 34.17-14.72 14.72-35.42 14.46-20.69-.26-36.89-13.74-82.04-68.56-175.25-108.73Q586.57-704.5 480-704.5q-106.57 0-199.77 40.16-93.21 40.17-175.25 108.73-16.2 13.48-36.27 13.74-20.08.26-34.8-14.46Q19.2-570.8 20.2-590.5q1-19.7 15.95-33.17 90.52-80.29 203.55-128.31Q352.72-800 480-800q127.28 0 240.3 48.02Z",
    "steps": [
      {
        "path": "M480-464.5q-52.33 0-104.03 18.28-51.71 18.29-103.75 60.85-16.2 12.24-35.51 13.12-19.32.88-33.8-13.84-14.71-14.48-13.71-34.05 1-19.58 15.71-32.06 63-53.52 130.41-80.66Q402.72-560 480-560t144.68 27.02q67.41 27.02 130.41 80.55 14.71 12.47 15.71 32.05t-13.47 34.05q-14.72 14.72-33.92 14.08-19.19-.64-35.39-12.88-52.04-42.8-103.75-61.09Q532.57-464.5 480-464.5Z",
        "threshold": 0.2,
        "inactiveOpacity": 0.22
      },
      {
        "path": "M624.68-532.98q67.41 27.02 130.41 80.55 14.71 12.47 15.71 32.05t-13.47 34.05q-14.72 14.72-33.92 14.08-19.19-.64-35.39-12.88-52.04-42.8-103.75-61.09Q532.57-464.5 480-464.5q-52.33 0-104.03 18.28-51.71 18.29-103.75 60.85-16.2 12.24-35.51 13.12-19.32.88-33.8-13.84-14.71-14.48-13.71-34.05 1-19.58 15.71-32.06 63-53.52 130.41-80.66Q402.72-560 480-560t144.68 27.02",
        "threshold": 0.5,
        "inactiveOpacity": 0.22
      },
      {
        "path": "M720.3-751.98q113.03 48.02 203.55 128.31 14.95 13.47 16.45 33.17 1.5 19.7-12.97 34.17-14.72 14.72-35.42 14.46-20.69-.26-36.89-13.74-82.04-68.56-175.25-108.73Q586.57-704.5 480-704.5q-106.57 0-199.77 40.16-93.21 40.17-175.25 108.73-16.2 13.48-36.27 13.74-20.08.26-34.8-14.46Q19.2-570.8 20.2-590.5q1-19.7 15.95-33.17 90.52-80.29 203.55-128.31Q352.72-800 480-800q127.28 0 240.3 48.02Z",
        "threshold": 0.75,
        "inactiveOpacity": 0.22
      }
    ]
  },
  "bolt": {
    "id": "bolt",
    "symbol": "bolt (wght 500)",
    "labelIt": "Fulmine (Potenza / Energia)",
    "labelEn": "Bolt (Power / Energy)",
    "scaleMode": "open",
    "defaultMin": 0,
    "defaultMax": 3000,
    "minSpan": 100,
    "fillMode": "vertical-up",
    "bounds": {
      "fillBottom": -120,
      "fillTop": -840
    },
    "basePath": "m395.63-168.83 275.65-331.65H493.2l35.28-280.74-250.13 361.46h152.8l-35.52 250.93ZM354.74-353.3h-138.7q-20.63 0-30.32-18.16-9.7-18.15 2.74-35.3l347.08-500.91q8.48-11.72 21.2-15.84 12.72-4.12 25.43 1 12.72 5.12 20.2 16.96 7.48 11.83 5.48 25.55l-39.48 313.07H740.3q21.63 0 30.71 19.39 9.08 19.39-4.36 36.3L386.33-54.52q-8.48 10.72-21.7 13.84-13.22 3.12-25.05-2.24-11.84-5.36-18.58-16.96-6.74-11.6-4.74-25.55l38.48-267.87ZM474.2-474.28Z",
    "fillPath": "M354.74-353.3h-138.7q-20.63 0-30.32-18.16-9.7-18.15 2.74-35.3l347.08-500.91q8.48-11.72 21.2-15.84 12.72-4.12 25.43 1 12.72 5.12 20.2 16.96 7.48 11.83 5.48 25.55l-39.48 313.07H740.3q21.63 0 30.71 19.39 9.08 19.39-4.36 36.3L386.33-54.52q-8.48 10.72-21.7 13.84-13.22 3.12-25.05-2.24-11.84-5.36-18.58-16.96-6.74-11.6-4.74-25.55l38.48-267.87Z"
  },
  "soil_moisture": {
    "id": "soil_moisture",
    "symbol": "nest_eco_leaf (wght 500, clean cavity)",
    "labelIt": "Umidità suolo / Pianta",
    "labelEn": "Soil moisture / Plant",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "vertical-up",
    "bounds": {
      "fillBottom": -229,
      "fillTop": -740
    },
    "basePath": "M170.13-174.85q-10.2-10.19-10.2-23.37 0-13.17 10.2-23.37l58.85-60.08q-34.28-42-53.43-93.26-19.14-51.27-19.14-109.79 0-135.43 94.08-229.51Q344.57-808.3 480-808.3h255.46q28.34 0 48.24 19.89 19.89 19.89 19.89 48.24v255.45q0 135.44-94.08 229.51-94.08 94.08-229.51 94.08-58.52 0-109.9-19.14t-93.38-53.43l-59.85 58.85q-10.2 10.2-23.37 10.2-13.17 0-23.37-10.2ZM480-229.5q106.44 0 180.95-74.44 74.51-74.44 74.51-180.78v-255.45H479.99q-106.45 0-180.83 74.5-74.38 74.51-74.38 180.95 0 106.45 74.38 180.83Q373.55-229.5 480-229.5Z",
    "fillPath": "M170.13-174.85q-10.2-10.19-10.2-23.37 0-13.17 10.2-23.37l58.85-60.08q-34.28-42-53.43-93.26-19.14-51.27-19.14-109.79 0-135.43 94.08-229.51Q344.57-808.3 480-808.3h255.46q28.34 0 48.24 19.89 19.89 19.89 19.89 48.24v255.45q0 135.44-94.08 229.51-94.08 94.08-229.51 94.08-58.52 0-109.9-19.14t-93.38-53.43l-59.85 58.85q-10.2 10.2-23.37 10.2-13.17 0-23.37-10.2Z"
  },
  "flame": {
    "id": "flame",
    "symbol": "local_fire_department (wght 500, clean cavity)",
    "labelIt": "Fiamma (Riscaldamento)",
    "labelEn": "Flame (Heating)",
    "scaleMode": "open",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "vertical-up",
    "bounds": {
      "fillBottom": -144,
      "fillTop": -812
    },
    "basePath": "M250.49-170.46Q156.41-264.5 156.41-400q0-115.68 71.5-225.2 71.5-109.52 196.74-187.47 19.15-12.44 39.05-.68 19.89 11.75 19.89 35.74v69.5q0 32.52 22.46 54.52t54.95 22q17.28 0 32.18-7.25 14.9-7.25 26.43-21.79 8.45-9.88 19.54-13.54 11.09-3.66 21.05 2.82 66.98 46.2 105.19 117.92 38.2 71.71 38.2 153.43 0 135.5-94.09 229.54-94.1 94.05-229.52 94.05-135.41 0-229.49-94.05ZM224.78-400q0 106 74.8 180.8T480-144.4q105.6 0 180.4-74.8T735.22-400q0-52.09-22.07-102.06t-63.35-91.96q-21 14.28-43.84 22.42-22.84 8.14-45.21 8.14-60.27 0-100.63-39.94-40.36-39.95-42.99-101.99v-20q-88.62 64.5-140.6 152.64-51.99 88.13-51.99 172.75Z",
    "fillPath": "M250.49-170.46Q156.41-264.5 156.41-400q0-115.68 71.5-225.2 71.5-109.52 196.74-187.47 19.15-12.44 39.05-.68 19.89 11.75 19.89 35.74v69.5q0 32.52 22.46 54.52t54.95 22q17.28 0 32.18-7.25 14.9-7.25 26.43-21.79 8.45-9.88 19.54-13.54 11.09-3.66 21.05 2.82 66.98 46.2 105.19 117.92 38.2 71.71 38.2 153.43 0 135.5-94.09 229.54-94.1 94.05-229.52 94.05-135.41 0-229.49-94.05Z"
  },
  "sun": {
    "id": "sun",
    "symbol": "brightness_5 / brightness_6 / brightness_7 (wght 500)",
    "labelIt": "Sole (Luminosità / Lux)",
    "labelEn": "Sun (Illuminance / Lux)",
    "scaleMode": "open",
    "defaultMin": 0,
    "defaultMax": 1000,
    "minSpan": 50,
    "fillMode": "stages",
    "bounds": {
      "fillBottom": -120,
      "fillTop": -840
    },
    "basePath": "M345.21-154.02H222.15q-28.35 0-48.24-19.89t-19.89-48.24v-122.48L66.8-432.26q-10.19-10.2-14.79-22.47t-4.6-25.11q0-12.83 4.6-25.27 4.6-12.43 14.79-22.63l87.22-87.63v-122.48q0-28.45 19.89-48.41 19.89-19.96 48.24-19.96h122.48l87.63-86.98q10.2-10.19 23.14-14.79 12.94-4.6 25.81-4.6 12.86 0 25.12 5.3 12.26 5.29 22.41 15.09l86.22 85.98h122.89q28.45 0 48.41 19.96 19.96 19.96 19.96 48.41v122.48l86.98 87.63q10.19 10.2 14.79 22.45 4.6 12.26 4.6 25.11t-4.6 25.29q-4.6 12.43-14.79 22.63l-86.98 87.63v122.48q0 28.35-19.96 48.24t-48.41 19.89H614.96L528.74-68.8q-10.15 9.56-22.44 14.47-12.28 4.92-25.13 4.92-12.84 0-25.24-4.92-12.4-4.91-22.67-14.47l-88.05-85.22Zm272.36-190.46q56.28-56.34 56.28-136.57 0-80.23-56.33-136.52-56.34-56.28-136.57-56.28-80.23 0-136.52 56.33-56.28 56.34-56.28 136.57 0 80.23 56.33 136.52 56.34 56.28 136.57 56.28 80.23 0 136.52-56.33Zm-225.04-48.08q-36.01-36.04-36.01-88.47t36.04-88.56q36.04-36.13 88.47-36.13t88.56 36.16q36.13 36.16 36.13 88.59 0 52.43-36.16 88.44t-88.59 36.01q-52.43 0-88.44-36.04Zm-19.9 170.41L481-117.78l105.53-104.37h151.32v-151.48L844.46-480 737.85-586.61v-151.24H586.61L481-844.46 373.63-737.85H222.15v151.24L115.78-480l106.37 106.37v151.48h150.48ZM481-481Z",
    "fillPath": "M345.21-154.02H222.15q-28.35 0-48.24-19.89t-19.89-48.24v-122.48L66.8-432.26q-10.19-10.2-14.79-22.44-4.6-12.25-4.6-25.11t4.6-25.3q4.6-12.43 14.79-22.63l87.22-87.63v-122.48q0-28.45 19.89-48.41 19.89-19.96 48.24-19.96h122.48l87.63-86.98q10.2-10.19 23.14-14.79 12.94-4.6 25.81-4.6 12.86 0 25.12 5.3 12.26 5.29 22.41 15.09l86.22 85.98h122.89q28.45 0 48.41 19.96 19.96 19.96 19.96 48.41v122.48l86.98 87.63q10.19 10.2 14.79 22.45 4.6 12.26 4.6 25.11t-4.6 25.29q-4.6 12.43-14.79 22.63l-86.98 87.63v122.48q0 28.35-19.96 48.24t-48.41 19.89H614.96L528.74-68.8q-10.15 9.56-22.41 14.47-12.26 4.92-25.13 4.92t-25.27-4.92q-12.4-4.91-22.67-14.47l-88.05-85.22Zm272.36-190.47q56.28-56.33 56.28-136.56t-56.34-136.52q-56.33-56.28-136.56-56.28t-136.52 56.34q-56.28 56.33-56.28 136.56t56.34 136.52q56.33 56.28 136.56 56.28t136.52-56.34ZM372.63-222.15 481-117.78l105.53-104.37h151.32v-151.48L844.46-480 737.85-586.61v-151.24H586.61L481-844.46 373.63-737.85H222.15v151.24L115.78-480l106.37 106.37v151.48h150.48ZM480-481Z",
    "stages": [
      {
        "maxLevel": 0.33,
        "path": "M345.21-154.02H222.15q-28.35 0-48.24-19.89t-19.89-48.24v-122.48L66.8-432.26q-10.19-10.2-14.79-22.47t-4.6-25.11q0-12.83 4.6-25.27 4.6-12.43 14.79-22.63l87.22-87.63v-122.48q0-28.45 19.89-48.41 19.89-19.96 48.24-19.96h122.48l87.63-86.98q10.2-10.19 23.14-14.79 12.94-4.6 25.81-4.6 12.86 0 25.12 5.3 12.26 5.29 22.41 15.09l86.22 85.98h122.89q28.45 0 48.41 19.96 19.96 19.96 19.96 48.41v122.48l86.98 87.63q10.19 10.2 14.79 22.45 4.6 12.26 4.6 25.11t-4.6 25.29q-4.6 12.43-14.79 22.63l-86.98 87.63v122.48q0 28.35-19.96 48.24t-48.41 19.89H614.96L528.74-68.8q-10.15 9.56-22.44 14.47-12.28 4.92-25.13 4.92-12.84 0-25.24-4.92-12.4-4.91-22.67-14.47l-88.05-85.22Zm272.36-190.46q56.28-56.34 56.28-136.57 0-80.23-56.33-136.52-56.34-56.28-136.57-56.28-80.23 0-136.52 56.33-56.28 56.34-56.28 136.57 0 80.23 56.33 136.52 56.34 56.28 136.57 56.28 80.23 0 136.52-56.33Zm-225.04-48.08q-36.01-36.04-36.01-88.47t36.04-88.56q36.04-36.13 88.47-36.13t88.56 36.16q36.13 36.16 36.13 88.59 0 52.43-36.16 88.44t-88.59 36.01q-52.43 0-88.44-36.04Zm-19.9 170.41L481-117.78l105.53-104.37h151.32v-151.48L844.46-480 737.85-586.61v-151.24H586.61L481-844.46 373.63-737.85H222.15v151.24L115.78-480l106.37 106.37v151.48h150.48ZM481-481Z"
      },
      {
        "maxLevel": 0.66,
        "path": "M345.21-154.02H222.15q-28.35 0-48.24-19.89t-19.89-48.24v-122.48L66.8-432.26q-10.19-10.2-14.79-22.44-4.6-12.25-4.6-25.11t4.6-25.3q4.6-12.43 14.79-22.63l87.22-87.63v-122.48q0-28.45 19.89-48.41 19.89-19.96 48.24-19.96h122.48l87.63-86.98q10.2-10.19 23.14-14.79 12.94-4.6 25.81-4.6 12.86 0 25.12 5.3 12.26 5.29 22.41 15.09l86.22 85.98h122.89q28.45 0 48.41 19.96 19.96 19.96 19.96 48.41v122.48l86.98 87.63q10.19 10.2 14.79 22.45 4.6 12.26 4.6 25.11t-4.6 25.29q-4.6 12.43-14.79 22.63l-86.98 87.63v122.48q0 28.35-19.96 48.24t-48.41 19.89H614.96L528.74-68.8q-10.15 9.56-22.41 14.47-12.26 4.92-25.13 4.92t-25.27-4.92q-12.4-4.91-22.67-14.47l-88.05-85.22Zm27.42-68.13L481-117.78l105.53-104.37h151.32v-151.48L844.46-480 737.85-586.61v-151.24H586.61L481-844.46 373.63-737.85H222.15v151.24L115.78-480l106.37 106.37v151.48h150.48Zm108.37-66q80.28 0 136.57-56.34 56.28-56.33 56.28-136.56t-56.32-136.52Q561.21-673.85 481-673.85v385.7ZM480-481Z"
      },
      {
        "maxLevel": 1,
        "path": "M345.21-154.02H222.15q-28.35 0-48.24-19.89t-19.89-48.24v-122.48L66.8-432.26q-10.19-10.2-14.79-22.44-4.6-12.25-4.6-25.11t4.6-25.3q4.6-12.43 14.79-22.63l87.22-87.63v-122.48q0-28.45 19.89-48.41 19.89-19.96 48.24-19.96h122.48l87.63-86.98q10.2-10.19 23.14-14.79 12.94-4.6 25.81-4.6 12.86 0 25.12 5.3 12.26 5.29 22.41 15.09l86.22 85.98h122.89q28.45 0 48.41 19.96 19.96 19.96 19.96 48.41v122.48l86.98 87.63q10.19 10.2 14.79 22.45 4.6 12.26 4.6 25.11t-4.6 25.29q-4.6 12.43-14.79 22.63l-86.98 87.63v122.48q0 28.35-19.96 48.24t-48.41 19.89H614.96L528.74-68.8q-10.15 9.56-22.41 14.47-12.26 4.92-25.13 4.92t-25.27-4.92q-12.4-4.91-22.67-14.47l-88.05-85.22Zm272.36-190.47q56.28-56.33 56.28-136.56t-56.34-136.52q-56.33-56.28-136.56-56.28t-136.52 56.34q-56.28 56.33-56.28 136.56t56.34 136.52q56.33 56.28 136.56 56.28t136.52-56.34ZM372.63-222.15 481-117.78l105.53-104.37h151.32v-151.48L844.46-480 737.85-586.61v-151.24H586.61L481-844.46 373.63-737.85H222.15v151.24L115.78-480l106.37 106.37v151.48h150.48ZM480-481Z"
      }
    ]
  },
  "timer": {
    "id": "timer",
    "symbol": "timer (wght 500, timelapse pie)",
    "labelIt": "Timer / Conto alla rovescia",
    "labelEn": "Timer / Countdown",
    "scaleMode": "percent",
    "defaultMin": 0,
    "defaultMax": 100,
    "minSpan": 10,
    "fillMode": "pie",
    "bounds": {
      "fillBottom": -191,
      "fillTop": -679
    },
    "basePath": "M387.16-860q-14.23 0-23.44-9.34-9.22-9.33-9.22-23.53 0-14.2 9.22-23.41 9.21-9.22 23.44-9.22h185.68q14.23 0 23.44 9.22 9.22 9.21 9.22 23.41t-9.22 23.53q-9.21 9.34-23.44 9.34H387.16ZM337.89-98.97q-66.56-28.96-116.35-78.69-49.8-49.73-78.66-116.27-28.86-66.54-28.86-142.01 0-75.47 28.86-142.05 28.86-66.58 78.66-116.42 49.81-49.85 116.38-78.82Q404.5-802.2 480-802.2q67.48 0 127.08 22.5 59.59 22.5 105.83 62.74l30.24-30.24q9.96-9.95 23.03-9.95 13.08 0 23.04 10.07 9.95 10.08 9.95 23.16 0 13.07-9.95 23.03l-30 30q36.24 40.48 61.62 97.96 25.38 57.47 25.38 136.95 0 75.52-28.96 142.11-28.95 66.59-78.78 116.28-49.83 49.7-116.44 78.64Q555.43-70 479.94-70T337.89-98.97Zm353.18-126.02q86.78-86.62 86.78-210.95 0-124.32-86.74-211.1-86.75-86.79-211.07-86.79t-211.11 86.75q-86.78 86.74-86.78 211.06 0 124.32 86.74 210.99 86.75 86.66 211.07 86.66t211.11-86.62ZM480-434.98Z",
    "fillPath": "M387.16-860q-14.23 0-23.44-9.34-9.22-9.33-9.22-23.53 0-14.2 9.22-23.41 9.21-9.22 23.44-9.22h185.68q14.23 0 23.44 9.22 9.22 9.21 9.22 23.41t-9.22 23.53q-9.21 9.34-23.44 9.34H387.16ZM337.89-98.97q-66.56-28.96-116.35-78.69-49.8-49.73-78.66-116.27-28.86-66.54-28.86-142.01 0-75.47 28.86-142.05 28.86-66.58 78.66-116.42 49.81-49.85 116.38-78.82Q404.5-802.2 480-802.2q67.48 0 127.08 22.5 59.59 22.5 105.83 62.74l30.24-30.24q9.96-9.95 23.03-9.95 13.08 0 23.04 10.07 9.95 10.08 9.95 23.16 0 13.07-9.95 23.03l-30 30q36.24 40.48 61.62 97.96 25.38 57.47 25.38 136.95 0 75.52-28.96 142.11-28.95 66.59-78.78 116.28-49.83 49.7-116.44 78.64Q555.43-70 479.94-70T337.89-98.97Zm353.18-126.02q86.78-86.62 86.78-210.95 0-124.32-86.74-211.1-86.75-86.79-211.07-86.79t-211.11 86.75q-86.78 86.74-86.78 211.06 0 124.32 86.74 210.99 86.75 86.66 211.07 86.66t211.11-86.62ZM480-434.98Z",
    "pieDial": {
      "cx": 480,
      "cy": -435,
      "r": 236
    }
  }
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
  if (dc === 'power' || dc === 'energy' || dc === 'current') return 'bolt';
  if (dc === 'signal_strength') return 'wifi';
  if (dc === 'duration') return 'timer';

  if (idLower.includes('wifi') || idLower.includes('rssi')) return 'wifi';
  if (idLower.includes('moisture') || idLower.includes('suolo')) return 'soil_moisture';
  if (unit === '°c' || unit === '°f' || unit === 'k') return 'thermometer';
  if (unit === 'lx' || unit === 'lux') return 'sun';
  if (unit === 'w' || unit === 'kw' || unit === 'kwh') return 'bolt';
  if (unit === 'dbm') return 'wifi';

  return null;
}
