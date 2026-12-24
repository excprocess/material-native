import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import type { HistoryMetricKind } from '../components/m3e-history-chart';
import { getLocale } from './i18n';

export type PlantMetricKey =
  | 'moisture'
  | 'illuminance'
  | 'temperature'
  | 'humidity'
  | 'conductivity';

export interface PlantSensorOverrides {
  entity?: string;
  species?: string;
  image?: string;
  moisture_entity?: string;
  illuminance_entity?: string;
  temperature_entity?: string;
  humidity_entity?: string;
  conductivity_entity?: string;
  dli_entity?: string;
  vpd_entity?: string;
  battery_entity?: string;
  next_watering_entity?: string;
  show_env_charts?: boolean;
  show_battery_chart?: boolean;
}

export interface ResolvedPlantMetric {
  key: PlantMetricKey;
  entity: HassEntity;
  label: string;
  value: number | null;
  unit: string;
  min: number | null;
  max: number | null;
  absMin: number;
  absMax: number;
  minEntity?: HassEntity;
  maxEntity?: HassEntity;
  triggerEntity?: HassEntity;
  isProblem: boolean;
  problemKind?: 'low' | 'high';
  historyKind?: HistoryMetricKind;
}

export interface ExtraPlantMetric {
  key: 'dli' | 'vpd' | 'battery';
  entity: HassEntity;
  label: string;
  valueText: string;
  isProblem: boolean;
}

export interface NextWateringInfo {
  entity: HassEntity;
  date: Date;
  dateText: string;
  isOverdue: boolean;
}

export interface DiscoveredPlantData {
  backend: 'olen' | 'native' | 'generic';
  primaryEntityId: string;
  species: string;
  pictureUrl: string;
  isOffline: boolean;
  hasProblem: boolean;
  problemSummary: string;
  metrics: ResolvedPlantMetric[];
  extras: ExtraPlantMetric[];
  nextWatering?: NextWateringInfo;
  watchedIds: string[];
}

export function parsePlantNumber(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(String(raw).replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
}

export function formatPlantValue(val: number | null, unit: string): string {
  if (val === null) return '—';
  const rounded =
    Math.abs(val) >= 100 || Number.isInteger(val) ? String(Math.round(val)) : val.toFixed(1);
  if (!unit) return rounded;
  return unit === '%' || unit === '°C' || unit === '°F' ? `${rounded}${unit}` : `${rounded} ${unit}`;
}

export function clampRangePct(val: number, absMin: number, absMax: number): number {
  const span = Math.max(1, absMax - absMin);
  return Math.max(2, Math.min(98, ((val - absMin) / span) * 100));
}

export function getPlantMetricIcon(key: PlantMetricKey | ExtraPlantMetric['key'] | 'leaf'): string {
  const map: Record<string, string> = {
    leaf: 'mdi:leaf',
    moisture: 'mdi:water-percent',
    illuminance: 'mdi:white-balance-sunny',
    temperature: 'mdi:thermometer',
    humidity: 'mdi:water-outline',
    conductivity: 'mdi:flash-outline',
    dli: 'mdi:sun-clock-outline',
    vpd: 'mdi:weather-windy',
    battery: 'mdi:battery',
  };
  return map[key] || 'mdi:leaf';
}

export function resolvePrimaryPlantEntityId(cfg: PlantSensorOverrides): string {
  const direct = cfg.entity?.trim();
  if (direct) return direct;
  return (
    cfg.moisture_entity?.trim() ||
    cfg.illuminance_entity?.trim() ||
    cfg.temperature_entity?.trim() ||
    cfg.humidity_entity?.trim() ||
    cfg.conductivity_entity?.trim() ||
    cfg.dli_entity?.trim() ||
    cfg.vpd_entity?.trim() ||
    cfg.battery_entity?.trim() ||
    ''
  );
}

/**
 * 3-Tier Plant Discovery supporting:
 * 1. Olen/homeassistant-plant (`plant.*` device with sibling sensors, `number.*` thresholds & `switch.*` triggers)
 * 2. Native Home Assistant `plant.*` (`attributes.sensors`, `attributes.problem`, `min_*` / `max_*`)
 * 3. Standalone individual sensors (`sensor.*` without ranges, thresholds, or images)
 */
export function discoverPlantData(
  hass: HomeAssistant | undefined,
  cfg: PlantSensorOverrides,
): DiscoveredPlantData {
  const isIt = getLocale(hass) === 'it';
  const primaryEntityId = resolvePrimaryPlantEntityId(cfg);
  const primary = primaryEntityId ? hass?.states[primaryEntityId] : undefined;
  const watched = new Set<string>(primaryEntityId ? [primaryEntityId] : []);
  const isPlantDomain = primaryEntityId.startsWith('plant.');

  const deviceId = isPlantDomain ? (hass?.entities?.[primaryEntityId]?.device_id ?? null) : null;
  const siblings: HassEntity[] = [];
  if (deviceId && hass?.entities) {
    for (const [eid, entry] of Object.entries(hass.entities)) {
      if (entry.device_id === deviceId && eid !== primaryEntityId) {
        const st = hass.states[eid];
        if (st) {
          siblings.push(st);
          watched.add(eid);
        }
      }
    }
  }

  const explicitIds = [
    cfg.moisture_entity,
    cfg.illuminance_entity,
    cfg.temperature_entity,
    cfg.humidity_entity,
    cfg.conductivity_entity,
    cfg.dli_entity,
    cfg.vpd_entity,
    cfg.battery_entity,
    cfg.next_watering_entity,
  ]
    .map((x) => x?.trim())
    .filter(Boolean) as string[];
  explicitIds.forEach((id) => watched.add(id));

  const hasOlenThresholds = siblings.some((e) => e.entity_id.startsWith('number.'));
  const backend: DiscoveredPlantData['backend'] = !isPlantDomain
    ? 'generic'
    : hasOlenThresholds || siblings.length > 0
      ? 'olen'
      : 'native';

  const attrs = (primary?.attributes ?? {}) as Record<string, unknown>;
  const nativeSensors = (attrs.sensors && typeof attrs.sensors === 'object'
    ? attrs.sensors
    : {}) as Record<string, string>;

  const findSibling = (
    domain: string,
    predicate: (e: HassEntity, hay: string) => boolean,
  ): HassEntity | undefined =>
    siblings.find((e) => {
      if (!e.entity_id.startsWith(`${domain}.`)) return false;
      const hay = `${e.entity_id} ${String(e.attributes.friendly_name ?? '')}`.toLowerCase();
      return predicate(e, hay);
    });

  const resolveSensor = (
    explicitId: string | undefined,
    nativeKey: string,
    dc: string,
    keywords: string[],
  ): HassEntity | undefined => {
    const cleanId = explicitId?.trim();
    if (cleanId && hass?.states[cleanId]) return hass.states[cleanId];
    if (!isPlantDomain) {
      // If the primary entity itself is a single sensor, match by device_class/keywords when no override is set
      if (primary && explicitIds.length === 0) {
        const pDc = String(primary.attributes.device_class ?? '').toLowerCase();
        const pHay = `${primary.entity_id} ${String(primary.attributes.friendly_name ?? '')}`.toLowerCase();
        if (pDc === dc || keywords.some((k) => pHay.includes(k))) return primary;
      }
      return undefined;
    }
    const fromNative = nativeSensors[nativeKey];
    if (fromNative && hass?.states[fromNative]) {
      watched.add(fromNative);
      return hass.states[fromNative];
    }
    return findSibling('sensor', (e, hay) => {
      const eDc = String(e.attributes.device_class ?? '').toLowerCase();
      if (dc && eDc === dc) return true;
      return keywords.some((k) => hay.includes(k));
    });
  };

  const MIN_BOUND_RE = /(?:^|[_\s-])min(?:$|[_\s-]|im)/i;
  const MAX_BOUND_RE = /(?:^|[_\s-])max(?:$|[_\s-]|im)|massim/i;

  const findThreshold = (bound: 'min' | 'max', keywords: string[]): HassEntity | undefined =>
    isPlantDomain
      ? findSibling('number', (_e, hay) => {
          const matchesBound =
            bound === 'min'
              ? MIN_BOUND_RE.test(hay) && !MAX_BOUND_RE.test(hay)
              : MAX_BOUND_RE.test(hay) && !MIN_BOUND_RE.test(hay);
          return matchesBound && keywords.some((k) => hay.includes(k));
        })
      : undefined;

  const findTrigger = (keywords: string[]): HassEntity | undefined =>
    isPlantDomain
      ? findSibling('switch', (_e, hay) => keywords.some((k) => hay.includes(k)))
      : undefined;

  const metricSpecs: Array<{
    key: PlantMetricKey;
    label: string;
    explicit?: string;
    nativeKey: string;
    dc: string;
    keywords: string[];
    threshKeys: string[];
    absMin: number;
    absMax: number;
    defaultUnit: string;
    historyKind?: HistoryMetricKind;
  }> = [
    {
      key: 'moisture',
      label: isIt ? 'Terreno' : 'Moisture',
      explicit: cfg.moisture_entity,
      nativeKey: 'moisture',
      dc: 'moisture',
      keywords: ['moisture', 'umidita_terreno', 'soil'],
      threshKeys: ['moisture', 'umidit'],
      absMin: 0,
      absMax: 100,
      defaultUnit: '%',
      historyKind: 'moisture',
    },
    {
      key: 'illuminance',
      label: isIt ? 'Luce' : 'Light',
      explicit: cfg.illuminance_entity,
      nativeKey: 'brightness',
      dc: 'illuminance',
      keywords: ['illuminance', 'brightness', 'lux', 'luce'],
      threshKeys: ['illuminance', 'brightness', 'lux', 'luce'],
      absMin: 0,
      absMax: 12000,
      defaultUnit: 'lx',
      historyKind: 'illuminance',
    },
    {
      key: 'temperature',
      label: isIt ? 'Temperatura' : 'Temperature',
      explicit: cfg.temperature_entity,
      nativeKey: 'temperature',
      dc: 'temperature',
      keywords: ['temperature', 'temperatura'],
      threshKeys: ['temperature', 'temperatura'],
      absMin: 5,
      absMax: 42,
      defaultUnit: '°C',
      historyKind: 'temperature',
    },
    {
      key: 'humidity',
      label: isIt ? 'Umidità aria' : 'Humidity',
      explicit: cfg.humidity_entity,
      nativeKey: 'humidity',
      dc: 'humidity',
      keywords: ['humidity', 'umidita_aria'],
      threshKeys: ['humidity'],
      absMin: 0,
      absMax: 100,
      defaultUnit: '%',
      historyKind: 'humidity',
    },
    {
      key: 'conductivity',
      label: isIt ? 'Conduttività' : 'Conductivity',
      explicit: cfg.conductivity_entity,
      nativeKey: 'conductivity',
      dc: 'conductivity',
      keywords: ['conductivity', 'conduttiv'],
      threshKeys: ['conductivity', 'conduttiv'],
      absMin: 0,
      absMax: 2500,
      defaultUnit: 'µS/cm',
    },
  ];

  const metrics: ResolvedPlantMetric[] = [];
  const problemParts: string[] = [];

  for (const spec of metricSpecs) {
    const ent = resolveSensor(spec.explicit, spec.nativeKey, spec.dc, spec.keywords);
    if (!ent) continue;

    const value = parsePlantNumber(ent.state);
    const unit = String(ent.attributes.unit_of_measurement ?? spec.defaultUnit).trim();

    let minEnt: HassEntity | undefined;
    let maxEnt: HassEntity | undefined;
    let trigEnt: HassEntity | undefined;
    let minVal: number | null = null;
    let maxVal: number | null = null;
    let absMin = spec.absMin;
    let absMax = spec.absMax;
    let isProblem = false;
    let problemKind: 'low' | 'high' | undefined;

    if (isPlantDomain) {
      minEnt = findThreshold('min', spec.threshKeys);
      maxEnt = findThreshold('max', spec.threshKeys);
      if (minEnt && maxEnt && minEnt.entity_id === maxEnt.entity_id) {
        maxEnt = undefined;
      }
      trigEnt = findTrigger(spec.threshKeys);

      minVal =
        parsePlantNumber(minEnt?.state) ??
        parsePlantNumber(attrs[`min_${spec.key}`]) ??
        parsePlantNumber(attrs[`min_${spec.nativeKey}`]);
      maxVal =
        parsePlantNumber(maxEnt?.state) ??
        parsePlantNumber(attrs[`max_${spec.key}`]) ??
        parsePlantNumber(attrs[`max_${spec.nativeKey}`]);

      absMin = parsePlantNumber(minEnt?.attributes.min) ?? spec.absMin;
      absMax = parsePlantNumber(maxEnt?.attributes.max) ?? spec.absMax;

      const triggerActive = !trigEnt || trigEnt.state === 'on';
      const olenStatus = String(attrs[`${spec.key}_status`] ?? '').toLowerCase();
      if (olenStatus === 'low') {
        isProblem = true;
        problemKind = 'low';
      } else if (olenStatus === 'high') {
        isProblem = true;
        problemKind = 'high';
      } else if (triggerActive && value !== null) {
        if (minVal !== null && value < minVal) {
          isProblem = true;
          problemKind = 'low';
        } else if (maxVal !== null && value > maxVal) {
          isProblem = true;
          problemKind = 'high';
        }
      }

      if (isProblem && value !== null) {
        if (spec.key === 'moisture') {
          problemParts.push(
            problemKind === 'low'
              ? `${isIt ? 'Terreno secco' : 'Dry soil'} · ${formatPlantValue(value, unit)}`
              : `${isIt ? 'Troppo umido' : 'Overwatered'} · ${formatPlantValue(value, unit)}`,
          );
        } else {
          problemParts.push(
            `${spec.label} ${problemKind === 'low' ? (isIt ? 'bassa' : 'low') : isIt ? 'alta' : 'high'} · ${formatPlantValue(value, unit)}`,
          );
        }
      }
    }

    metrics.push({
      key: spec.key,
      entity: ent,
      label: spec.label,
      value,
      unit,
      min: minVal,
      max: maxVal,
      absMin,
      absMax,
      minEntity: minEnt,
      maxEntity: maxEnt,
      triggerEntity: trigEnt,
      isProblem,
      problemKind,
      historyKind: spec.historyKind,
    });
  }

  // Extra derived Olen / auxiliary metrics (DLI, VPD, Battery)
  const extras: ExtraPlantMetric[] = [];
  const dliEnt =
    (cfg.dli_entity?.trim() ? hass?.states[cfg.dli_entity.trim()] : undefined) ??
    (isPlantDomain
      ? findSibling('sensor', (_e, hay) => hay.includes('dli') || hay.includes('daily_light'))
      : undefined);
  if (dliEnt && dliEnt.state !== 'unavailable' && dliEnt.state !== 'unknown') {
    const u = String(dliEnt.attributes.unit_of_measurement ?? 'mol/d·m²').trim();
    const dliSt = isPlantDomain ? String(attrs.dli_status ?? '').toLowerCase() : '';
    extras.push({
      key: 'dli',
      entity: dliEnt,
      label: 'DLI',
      valueText: formatPlantValue(parsePlantNumber(dliEnt.state), u),
      isProblem: dliSt === 'low' || dliSt === 'high',
    });
  }

  const vpdEnt =
    (cfg.vpd_entity?.trim() ? hass?.states[cfg.vpd_entity.trim()] : undefined) ??
    (isPlantDomain
      ? findSibling('sensor', (_e, hay) => hay.includes('vpd') || hay.includes('vapour'))
      : undefined);
  if (vpdEnt && vpdEnt.state !== 'unavailable' && vpdEnt.state !== 'unknown') {
    const u = String(vpdEnt.attributes.unit_of_measurement ?? 'kPa').trim();
    const vpdSt = isPlantDomain ? String(attrs.vpd_status ?? '').toLowerCase() : '';
    extras.push({
      key: 'vpd',
      entity: vpdEnt,
      label: 'VPD',
      valueText: formatPlantValue(parsePlantNumber(vpdEnt.state), u),
      isProblem: vpdSt === 'low' || vpdSt === 'high',
    });
  }

  const batEnt =
    (cfg.battery_entity?.trim() ? hass?.states[cfg.battery_entity.trim()] : undefined) ??
    (isPlantDomain && nativeSensors.battery ? hass?.states[nativeSensors.battery] : undefined) ??
    (isPlantDomain
      ? findSibling(
          'sensor',
          (e, hay) => String(e.attributes.device_class ?? '').toLowerCase() === 'battery' || hay.includes('battery'),
        )
      : undefined);
  if (batEnt && batEnt.state !== 'unavailable' && batEnt.state !== 'unknown') {
    const bVal = parsePlantNumber(batEnt.state);
    extras.push({
      key: 'battery',
      entity: batEnt,
      label: isIt ? 'Batteria' : 'Battery',
      valueText: formatPlantValue(bVal, '%'),
      isProblem: bVal !== null && bVal < 15,
    });
  }

  let nextWatering: NextWateringInfo | undefined;
  const slug = isPlantDomain ? primaryEntityId.replace(/^plant\./, '') : '';
  const slugNextWateringId = slug ? `sensor.${slug}_next_watering` : '';
  if (slugNextWateringId && hass?.states[slugNextWateringId]) {
    watched.add(slugNextWateringId);
  }
  const nextWateringEnt =
    (cfg.next_watering_entity?.trim() ? hass?.states[cfg.next_watering_entity.trim()] : undefined) ??
    (isPlantDomain
      ? findSibling(
          'sensor',
          (_e, hay) =>
            hay.includes('next_watering') ||
            hay.includes('next watering') ||
            hay.includes('prossima_irrigazione') ||
            hay.includes('prossima irrigazione') ||
            hay.includes('watering'),
        )
      : undefined) ??
    (slugNextWateringId ? hass?.states[slugNextWateringId] : undefined);

  if (
    nextWateringEnt &&
    nextWateringEnt.state &&
    !['unavailable', 'unknown', 'none', ''].includes(nextWateringEnt.state.toLowerCase())
  ) {
    const parsedDate = new Date(nextWateringEnt.state);
    if (!Number.isNaN(parsedDate.getTime())) {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startOfTarget = new Date(
        parsedDate.getFullYear(),
        parsedDate.getMonth(),
        parsedDate.getDate(),
      );
      const dayDiff = Math.round(
        (startOfTarget.getTime() - startOfToday.getTime()) / (24 * 60 * 60 * 1000),
      );
      const locale = hass?.language || (isIt ? 'it-IT' : 'en-US');
      const sameYear = parsedDate.getFullYear() === now.getFullYear();
      const formatted = new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        ...(sameYear ? {} : { year: 'numeric' }),
      }).format(parsedDate);

      let prefix = '';
      if (dayDiff === 0) prefix = isIt ? 'Oggi · ' : 'Today · ';
      else if (dayDiff === 1) prefix = isIt ? 'Domani · ' : 'Tomorrow · ';

      nextWatering = {
        entity: nextWateringEnt,
        date: parsedDate,
        dateText: `${prefix}${formatted}`,
        isOverdue: parsedDate.getTime() < startOfToday.getTime(),
      };
    }
  }

  const primaryOffline = !primary || primary.state === 'unavailable' || primary.state === 'unknown';
  const isOffline = isPlantDomain
    ? primaryOffline
    : metrics.length === 0 && extras.length === 0 && primaryOffline;

  const nativeProblemStr =
    isPlantDomain && typeof attrs.problem === 'string' && attrs.problem !== 'none' ? attrs.problem : '';
  const hasProblem =
    isPlantDomain &&
    !isOffline &&
    (primary?.state === 'problem' || problemParts.length > 0 || Boolean(nativeProblemStr));

  const species = isPlantDomain
    ? cfg.species?.trim() ||
      String(attrs.species ?? attrs.species_original ?? '').trim() ||
      (backend === 'olen' ? 'Plant Monitor' : 'Home Assistant Plant')
    : '';

  const pictureUrl = isPlantDomain
    ? cfg.image?.trim() ||
      String(attrs.entity_picture_local || attrs.entity_picture || '').trim()
    : '';

  return {
    backend,
    primaryEntityId,
    species,
    pictureUrl,
    isOffline,
    hasProblem,
    problemSummary:
      problemParts[0] || nativeProblemStr || (isIt ? 'Attenzione richiesta' : 'Attention needed'),
    metrics,
    extras,
    nextWatering,
    watchedIds: Array.from(watched),
  };
}
