import type { HassEntity } from '../types/home-assistant';
import type { DynamicIconId } from './dynamic-icon-paths';

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/** Volume (`speaker`): muted or <= 0 => 0; else clamped 0..1 (accepts 0..1 or 0..100 when `isPct=true`). */
export function normalizeVolumeIconLevel(
  volume: number | null | undefined,
  isMuted = false,
  isPct = false,
): { icon: 'speaker'; level: number; muted: boolean } {
  if (isMuted || volume === null || volume === undefined || !Number.isFinite(volume) || volume <= 0) {
    return { icon: 'speaker', level: 0, muted: true };
  }
  const norm = isPct ? volume / 100 : volume;
  return { icon: 'speaker', level: clamp01(norm), muted: false };
}

/** Light (`lightbulb` / `light_group`): off => 0; on with level => normalized 0..1; on without dimmer => 1. */
export function normalizeLightIconLevel(
  isOn: boolean,
  levelVal: number | null | undefined,
  isGroup = false,
  isPct = true,
): { icon: 'lightbulb' | 'light_group'; level: number } {
  const icon = isGroup ? 'light_group' : 'lightbulb';
  if (!isOn) return { icon, level: 0 };
  if (levelVal === null || levelVal === undefined || !Number.isFinite(levelVal)) {
    return { icon, level: 1 };
  }
  const norm = isPct ? levelVal / 100 : levelVal / 255;
  return { icon, level: clamp01(norm) };
}

/** Cover (`blinds`): inverted HA semantics — 100 (open) => 0 (raised), 0 (closed) => 1 (lowered). */
export function normalizeCoverIconLevel(
  positionPct: number | null | undefined,
  state?: string,
): { icon: 'blinds'; level: number } {
  if (positionPct !== null && positionPct !== undefined && Number.isFinite(positionPct)) {
    return { icon: 'blinds', level: clamp01(1 - positionPct / 100) };
  }
  const low = String(state ?? '').toLowerCase();
  if (low === 'closed' || low === 'closing') return { icon: 'blinds', level: 1 };
  return { icon: 'blinds', level: 0 };
}

/** Timer (`timer`): idle => 0; active/paused => clamp(remaining / total, 0, 1). */
export function normalizeTimerIconLevel(
  state: string | undefined,
  remainingSec: number | null | undefined,
  totalSec: number | null | undefined,
): { icon: 'timer'; level: number } {
  const low = String(state ?? '').toLowerCase();
  if (low !== 'active' && low !== 'paused') {
    return { icon: 'timer', level: 0 };
  }
  if (
    remainingSec === null ||
    remainingSec === undefined ||
    totalSec === null ||
    totalSec === undefined ||
    !Number.isFinite(remainingSec) ||
    !Number.isFinite(totalSec) ||
    totalSec <= 0
  ) {
    return { icon: 'timer', level: 0 };
  }
  return { icon: 'timer', level: clamp01(remainingSec / totalSec) };
}

/**
 * Climate (`thermometer` / `flame`):
 * - `hvac_action === 'heating'` => `flame` (level proportional to delta or full when heating)
 * - otherwise => `thermometer` normalized on `[min_temp, max_temp]` (fallback `10..35°C`)
 */
export function normalizeClimateIconLevel(
  entity: HassEntity | undefined,
  liveTemp?: number | null,
): { icon: Extract<DynamicIconId, 'thermometer' | 'flame'>; level: number; heating: boolean } {
  const attrs = entity?.attributes ?? {};
  const hvacAction = String(attrs.hvac_action ?? '').toLowerCase();
  const minTemp = typeof attrs.min_temp === 'number' && Number.isFinite(attrs.min_temp) ? attrs.min_temp : 10;
  const maxTemp = typeof attrs.max_temp === 'number' && Number.isFinite(attrs.max_temp) ? attrs.max_temp : 35;
  const span = maxTemp > minTemp ? maxTemp - minTemp : 25;

  const curTemp =
    typeof liveTemp === 'number' && Number.isFinite(liveTemp)
      ? liveTemp
      : typeof attrs.current_temperature === 'number' && Number.isFinite(attrs.current_temperature)
        ? attrs.current_temperature
        : typeof attrs.temperature === 'number' && Number.isFinite(attrs.temperature)
          ? attrs.temperature
          : minTemp;

  if (hvacAction === 'heating') {
    const targetTemp =
      typeof attrs.temperature === 'number' && Number.isFinite(attrs.temperature)
        ? attrs.temperature
        : curTemp;
    const delta = Math.max(0, targetTemp - curTemp);
    // Actively heating: show clearly lit flame (0.65..1.0 scaling with heating demand)
    const flameLevel = delta > 0 ? clamp01(0.65 + Math.min(1, delta / 4) * 0.35) : 1;
    return { icon: 'flame', level: flameLevel, heating: true };
  }

  return {
    icon: 'thermometer',
    level: clamp01((curTemp - minTemp) / span),
    heating: false,
  };
}
