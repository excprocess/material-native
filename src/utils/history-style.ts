import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import type { HistoryMetricKind } from '../components/m3e-history-chart';

export type M3EHistoryStyle = 'auto' | 'line' | 'capsule' | 'battery' | 'multistate';
export type ResolvedM3EHistoryStyle = Exclude<M3EHistoryStyle, 'auto'>;

const CAPSULE_DEVICE_CLASSES = new Set(['energy', 'gas', 'water', 'precipitation']);

const MULTISTATE_DOMAINS = new Set([
  'binary_sensor',
  'alarm_control_panel',
  'person',
  'device_tracker',
  'lock',
  'switch',
  'input_boolean',
  'media_player',
  'climate',
  'cover',
  'vacuum',
  'automation',
  'fan',
  'humidifier',
  'siren',
  'valve',
  'select',
  'input_select',
]);

/**
 * Single source of truth for auto-detecting the recommended M3E History visualization
 * for a given Home Assistant entity.
 */
export function detectHistoryStyle(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
): ResolvedM3EHistoryStyle {
  if (!entityId) return 'multistate';
  const domain = entityId.split('.')[0]?.toLowerCase() ?? '';
  const stateObj = hass?.states?.[entityId];
  const dc = String(stateObj?.attributes?.device_class ?? '').toLowerCase();
  const sc = String(stateObj?.attributes?.state_class ?? '').toLowerCase();
  const unit = String(stateObj?.attributes?.unit_of_measurement ?? '').trim();

  // 1. Battery Discharge
  if (dc === 'battery' || (domain === 'sensor' && entityId.toLowerCase().includes('battery') && unit === '%')) {
    return 'battery';
  }

  // 2. Capsule Bars (Week / Month) for cumulative / consumption sensors
  if (CAPSULE_DEVICE_CLASSES.has(dc) || sc === 'total_increasing') {
    return 'capsule';
  }

  // 3. Multistate Timeline for discrete / non-numeric domains & enum/string sensors
  if (MULTISTATE_DOMAINS.has(domain)) {
    return 'multistate';
  }

  if (domain === 'sensor') {
    if (!stateObj) return 'line';
    if (dc === 'enum') return 'multistate';
    const raw = String(stateObj.state ?? '').trim();
    const isNumeric = raw !== '' && raw !== 'unavailable' && raw !== 'unknown' && Number.isFinite(Number(raw));
    if (!unit && !sc && !isNumeric) {
      return 'multistate';
    }
    return 'line';
  }

  // Fallback for unknown non-numeric domains
  return 'multistate';
}

export function getHistoryStyleLabel(style: ResolvedM3EHistoryStyle): string {
  switch (style) {
    case 'line':
      return 'Line & Dots (D / W / M / 3M / Y)';
    case 'capsule':
      return 'Capsule Bars (Week / Month)';
    case 'battery':
      return 'Battery Discharge';
    case 'multistate':
      return 'Multistate Timeline';
  }
}

export function buildHistoryStyleOptions(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  isIt: boolean,
): Array<{ value: M3EHistoryStyle; label: string }> {
  const detected = detectHistoryStyle(hass, entityId);
  const detectedLabel = getHistoryStyleLabel(detected);
  return [
    {
      value: 'auto',
      label: isIt ? `Auto (rilevato: ${detectedLabel})` : `Auto (detected: ${detectedLabel})`,
    },
    { value: 'line', label: 'Line & Dots (D / W / M / 3M / Y)' },
    { value: 'capsule', label: 'Capsule Bars (Week / Month)' },
    { value: 'battery', label: 'Battery Discharge' },
    { value: 'multistate', label: 'Multistate Timeline' },
  ];
}

export function resolveHistoryMetricKind(stateObj?: HassEntity): HistoryMetricKind {
  const dc = String(stateObj?.attributes?.device_class ?? '').toLowerCase();
  const unit = String(stateObj?.attributes?.unit_of_measurement ?? '').toLowerCase();
  if (dc === 'humidity') return 'humidity';
  if (dc === 'moisture') return 'moisture';
  if (dc === 'illuminance' || unit === 'lx' || unit === 'lux') return 'illuminance';
  return 'temperature';
}
