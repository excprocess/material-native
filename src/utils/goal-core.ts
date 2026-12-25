import type {
  HassEntity,
  HomeAssistant,
  LovelaceCardConfig,
  M3EPopupHeaderConfig,
} from '../types/home-assistant';
import { getLocale } from './i18n';

export type M3eGoalValueFormat = 'auto' | 'duration_hm' | 'number' | 'percent';
export type M3eGoalDirection = 'at_least' | 'at_most' | 'range';
export type M3eGoalUnmetTone = 'tertiary' | 'error' | 'secondary';
export type M3eGoalBreakdownTone =
  | 'primary'
  | 'primary-container'
  | 'secondary'
  | 'tertiary'
  | 'error';

export interface M3eGoalBreakdownItem {
  label: string;
  entity?: string;
  attribute?: string;
  percentage_entity?: string;
  percentage_attribute?: string;
  scale_max?: number;
  typical_min?: number;
  typical_max?: number;
  min_entity?: string;
  max_entity?: string;
  tone?: M3eGoalBreakdownTone;
}

export interface M3eGoalCardConfig extends LovelaceCardConfig {
  entity: string;
  name?: string;
  subtitle?: string;
  subtitle_entity?: string;
  subtitle_attribute?: string;
  value_format?: M3eGoalValueFormat;
  unit?: string;
  goal_direction?: M3eGoalDirection;
  target_entity?: string;
  target_max_entity?: string;
  target_value?: number;
  target_max_value?: number;
  target_step?: number;
  target_min_bound?: number;
  target_max_bound?: number;
  met_label?: string;
  unmet_label?: string;
  unmet_tone?: M3eGoalUnmetTone;
  breakdown_title?: string;
  breakdown_legend?: string;
  breakdown?: M3eGoalBreakdownItem[];
  popup_header?: M3EPopupHeaderConfig;
  popup_fullscreen?: boolean;
  show_history_bar?: boolean;
  show_device_entities?: boolean;
  show_device_selectors?: boolean;
  tap_action?: 'popup' | 'more-info' | 'navigate' | 'none';
  hold_action?: 'popup' | 'more-info' | 'navigate' | 'none';
  navigation_path?: string;
}

export interface M3eGoalStatusResult {
  current: number | null;
  target: number;
  targetMax: number | null;
  ratio: number;
  isMet: boolean;
  isUnavailable: boolean;
  isDuration: boolean;
  unit: string;
  /** Native unit multiplier to convert target_entity values <-> display/internal unit */
  targetEntityUnit: string;
  minBound: number;
  maxBound: number;
  step: number;
  formattedCurrent: string;
  formattedTarget: string;
}

export type M3eBreakdownRangeStatus = 'typical' | 'low' | 'high' | null;

export interface M3eGoalBreakdownResolved {
  item: M3eGoalBreakdownItem;
  label: string;
  rawValue: number | null;
  formattedValue: string;
  percent: number | null;
  barPct: number;
  typicalMin: number | null;
  typicalMax: number | null;
  typicalLeftPct: number;
  typicalWidthPct: number;
  hasTypicalRange: boolean;
  status: M3eBreakdownRangeStatus;
  tone: M3eGoalBreakdownTone;
  minEntity?: HassEntity;
  maxEntity?: HassEntity;
}

const DURATION_UNITS = new Set([
  'min',
  'mins',
  'minute',
  'minutes',
  'm',
  'h',
  'hr',
  'hrs',
  'hour',
  'hours',
  's',
  'sec',
  'secs',
  'second',
  'seconds',
]);

function isUnavailableState(raw: unknown): boolean {
  if (raw === undefined || raw === null) return true;
  const s = String(raw).trim().toLowerCase();
  return s === '' || s === 'unavailable' || s === 'unknown' || s === 'none';
}

/**
 * Parses numeric or duration strings (`399`, `6.65`, `06:39`, `6h 39m`, `45 min`)
 * into a clean number. When `asDurationMinutes` is true, normalizes hours/seconds to minutes.
 */
export function parseGoalNumericValue(
  raw: unknown,
  unitHint = '',
  asDurationMinutes = false,
): number | null {
  if (isUnavailableState(raw)) return null;
  const str = String(raw).trim();

  // "6h 39m" / "6h" / "45m"
  const hmMatch = str.match(/^(?:(\d+(?:[.,]\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:[.,]\d+)?)\s*m(?:in(?:s|utes?)?)?)?$/i);
  if (hmMatch && (hmMatch[1] || hmMatch[2])) {
    const h = hmMatch[1] ? Number(hmMatch[1].replace(',', '.')) : 0;
    const m = hmMatch[2] ? Number(hmMatch[2].replace(',', '.')) : 0;
    if (Number.isFinite(h) && Number.isFinite(m)) {
      return h * 60 + m;
    }
  }

  // "HH:MM" or "HH:MM:SS"
  const colonMatch = str.match(/^(\d{1,3}):(\d{2})(?::(\d{2}))?$/);
  if (colonMatch) {
    const h = Number(colonMatch[1]);
    const m = Number(colonMatch[2]);
    const s = colonMatch[3] ? Number(colonMatch[3]) : 0;
    return h * 60 + m + s / 60;
  }

  const num = Number(str.replace(',', '.'));
  if (!Number.isFinite(num)) return null;

  if (!asDurationMinutes) return num;

  const u = unitHint.trim().toLowerCase();
  if (u === 'h' || u === 'hr' || u === 'hrs' || u === 'hour' || u === 'hours') {
    return num * 60;
  }
  if (u === 's' || u === 'sec' || u === 'secs' || u === 'second' || u === 'seconds') {
    return num / 60;
  }
  return num;
}

export function isDurationMetric(
  entity?: HassEntity,
  format: M3eGoalValueFormat = 'auto',
  unitOverride?: string,
): boolean {
  if (format === 'duration_hm') return true;
  if (format === 'number' || format === 'percent') return false;
  const dc = String(entity?.attributes?.device_class ?? '').toLowerCase();
  if (dc === 'duration') return true;
  const u = (unitOverride ?? String(entity?.attributes?.unit_of_measurement ?? '')).trim().toLowerCase();
  return DURATION_UNITS.has(u);
}

export function formatGoalDuration(minutes: number, padMinutes = false): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} min`;
  const mStr = padMinutes ? String(m).padStart(2, '0') : String(m);
  return `${h}h ${mStr}m`;
}

export function formatGoalValue(
  value: number | null,
  opts: {
    isDuration: boolean;
    format?: M3eGoalValueFormat;
    unit?: string;
    locale?: string;
    padMinutes?: boolean;
  },
): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (opts.isDuration) {
    return formatGoalDuration(value, opts.padMinutes);
  }
  const locale = opts.locale === 'en' ? 'en-US' : 'it-IT';
  const rounded = Number.isInteger(value) ? value : Number(value.toFixed(1));
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: Number.isInteger(rounded) ? 0 : 1,
  }).format(rounded);
  if (opts.format === 'percent' || opts.unit === '%') {
    return `${formatted}%`;
  }
  const u = (opts.unit ?? '').trim();
  if (!u) return formatted;
  return u === '°' || u === '°C' || u === '°F' ? `${formatted}${u}` : `${formatted} ${u}`;
}

/** Converts an internal minute value back to the target entity's native unit (h/s/min). */
export function convertFromInternalDuration(minutes: number, targetUnit: string): number {
  const u = targetUnit.trim().toLowerCase();
  if (u === 'h' || u === 'hr' || u === 'hrs' || u === 'hour' || u === 'hours') {
    return Number((minutes / 60).toFixed(2));
  }
  if (u === 's' || u === 'sec' || u === 'secs' || u === 'second' || u === 'seconds') {
    return Math.round(minutes * 60);
  }
  return Math.round(minutes);
}

export function evaluateGoalStatus(
  hass: HomeAssistant | undefined,
  config: M3eGoalCardConfig,
  optimisticTarget?: number | null,
  optimisticTargetMax?: number | null,
): M3eGoalStatusResult {
  const locale = getLocale(hass);
  const ent = config.entity ? hass?.states?.[config.entity] : undefined;
  const format = config.value_format ?? 'auto';
  const rawUnit = config.unit ?? String(ent?.attributes?.unit_of_measurement ?? '').trim();
  const isDuration = isDurationMetric(ent, format, config.unit);
  const isUnavailable = !ent || isUnavailableState(ent.state);
  const current = isUnavailable ? null : parseGoalNumericValue(ent?.state, rawUnit, isDuration);

  const targetEnt = config.target_entity ? hass?.states?.[config.target_entity] : undefined;
  const targetMaxEnt = config.target_max_entity
    ? hass?.states?.[config.target_max_entity]
    : undefined;
  const targetEntUnit = String(targetEnt?.attributes?.unit_of_measurement ?? rawUnit).trim();

  const parsedEntTarget = targetEnt
    ? parseGoalNumericValue(targetEnt.state, targetEntUnit, isDuration)
    : null;
  const target =
    optimisticTarget !== undefined && optimisticTarget !== null
      ? optimisticTarget
      : parsedEntTarget ??
        (typeof config.target_value === 'number' && Number.isFinite(config.target_value)
          ? config.target_value
          : isDuration
            ? 480
            : 100);

  const parsedEntMax = targetMaxEnt
    ? parseGoalNumericValue(
        targetMaxEnt.state,
        String(targetMaxEnt.attributes?.unit_of_measurement ?? rawUnit),
        isDuration,
      )
    : null;
  const direction: M3eGoalDirection = config.goal_direction ?? 'at_least';
  const targetMax =
    direction === 'range'
      ? optimisticTargetMax !== undefined && optimisticTargetMax !== null
        ? optimisticTargetMax
        : parsedEntMax ??
          (typeof config.target_max_value === 'number' && Number.isFinite(config.target_max_value)
            ? config.target_max_value
            : target + (isDuration ? 60 : 20))
      : null;

  // Resolve min/max bounds and step (in internal units)
  const rawStep =
    typeof config.target_step === 'number' && config.target_step > 0
      ? config.target_step
      : typeof targetEnt?.attributes?.step === 'number' && targetEnt.attributes.step > 0
        ? parseGoalNumericValue(targetEnt.attributes.step, targetEntUnit, isDuration) ?? 1
        : isDuration
          ? 15
          : 1;
  const step = Math.max(0.01, rawStep);

  const rawMin =
    typeof config.target_min_bound === 'number'
      ? config.target_min_bound
      : typeof targetEnt?.attributes?.min === 'number'
        ? parseGoalNumericValue(targetEnt.attributes.min, targetEntUnit, isDuration) ?? 0
        : isDuration
          ? 60
          : 0;
  const rawMax =
    typeof config.target_max_bound === 'number'
      ? config.target_max_bound
      : typeof targetEnt?.attributes?.max === 'number'
        ? parseGoalNumericValue(targetEnt.attributes.max, targetEntUnit, isDuration) ??
          Math.max(target * 2, 100)
        : isDuration
          ? 720
          : Math.max(target * 2, 100);

  const minBound = Math.min(rawMin, target);
  const maxBound = Math.max(rawMax, targetMax ?? target, minBound + step);

  let isMet = false;
  if (current !== null) {
    if (direction === 'at_most') {
      isMet = current <= target;
    } else if (direction === 'range' && targetMax !== null) {
      isMet = current >= target && current <= targetMax;
    } else {
      isMet = current >= target;
    }
  }

  const ratio =
    current !== null && target > 0 ? Math.max(0, Math.min(1, current / target)) : 0;

  const formattedCurrent = formatGoalValue(current, {
    isDuration,
    format,
    unit: rawUnit,
    locale,
    padMinutes: false,
  });
  const formattedTarget =
    direction === 'range' && targetMax !== null
      ? `${formatGoalValue(target, { isDuration, format, unit: rawUnit, locale, padMinutes: true })} – ${formatGoalValue(targetMax, { isDuration, format, unit: rawUnit, locale, padMinutes: true })}`
      : formatGoalValue(target, {
          isDuration,
          format,
          unit: rawUnit,
          locale,
          padMinutes: true,
        });

  return {
    current,
    target,
    targetMax,
    ratio,
    isMet,
    isUnavailable,
    isDuration,
    unit: rawUnit,
    targetEntityUnit: targetEntUnit,
    minBound,
    maxBound,
    step,
    formattedCurrent,
    formattedTarget,
  };
}

export function evaluateBreakdownItems(
  hass: HomeAssistant | undefined,
  config: M3eGoalCardConfig,
  status: M3eGoalStatusResult,
): M3eGoalBreakdownResolved[] {
  const items = Array.isArray(config.breakdown) ? config.breakdown : [];
  if (items.length === 0) return [];
  const locale = getLocale(hass);
  const primaryEnt = config.entity ? hass?.states?.[config.entity] : undefined;

  // First pass: extract raw values so we can auto-compute percentages if omitted
  const extracted = items.map((item) => {
    const srcEnt = item.entity ? hass?.states?.[item.entity] : primaryEnt;
    const rawField = item.attribute ? srcEnt?.attributes?.[item.attribute] : srcEnt?.state;
    const u = String(srcEnt?.attributes?.unit_of_measurement ?? status.unit ?? '').trim();
    const isDur = status.isDuration || isDurationMetric(srcEnt, 'auto');
    const rawValue = parseGoalNumericValue(rawField, u, isDur);

    const pctEnt = item.percentage_entity ? hass?.states?.[item.percentage_entity] : srcEnt;
    const rawPct = item.percentage_attribute
      ? pctEnt?.attributes?.[item.percentage_attribute]
      : item.percentage_entity
        ? pctEnt?.state
        : undefined;
    const explicitPct =
      rawPct !== undefined ? parseGoalNumericValue(rawPct, '%', false) : null;

    return { item, srcEnt, rawValue, explicitPct, u, isDur };
  });

  const sumRaw = extracted.reduce((acc, x) => acc + (x.rawValue !== null && x.rawValue > 0 ? x.rawValue : 0), 0);
  const denom = sumRaw > 0 ? sumRaw : status.current && status.current > 0 ? status.current : 0;

  return extracted.map(({ item, rawValue, explicitPct, u, isDur }) => {
    const scaleMax = typeof item.scale_max === 'number' && item.scale_max > 0 ? item.scale_max : 100;
    let percent: number | null = explicitPct;
    if (percent === null && rawValue !== null) {
      if (u === '%' || (!isDur && scaleMax !== 100)) {
        percent = Math.round((rawValue / scaleMax) * 100);
      } else if (denom > 0) {
        percent = Math.round((rawValue / denom) * 100);
      }
    }

    const metricValForRange = percent !== null ? percent : rawValue;
    const barPct =
      metricValForRange !== null
        ? Math.max(0, Math.min(100, (metricValForRange / (percent !== null ? 100 : scaleMax)) * 100))
        : 0;

    const minEntity = item.min_entity ? hass?.states?.[item.min_entity] : undefined;
    const maxEntity = item.max_entity ? hass?.states?.[item.max_entity] : undefined;
    const typMin =
      (minEntity ? parseGoalNumericValue(minEntity.state, '', false) : null) ??
      (typeof item.typical_min === 'number' ? item.typical_min : null);
    const typMax =
      (maxEntity ? parseGoalNumericValue(maxEntity.state, '', false) : null) ??
      (typeof item.typical_max === 'number' ? item.typical_max : null);

    const hasTypicalRange = typMin !== null && typMax !== null && typMax > typMin;
    let rangeStatus: M3eBreakdownRangeStatus = null;
    if (hasTypicalRange && metricValForRange !== null) {
      if (metricValForRange < typMin!) rangeStatus = 'low';
      else if (metricValForRange > typMax!) rangeStatus = 'high';
      else rangeStatus = 'typical';
    }

    const rangeDenom = percent !== null ? 100 : scaleMax;
    const typicalLeftPct = hasTypicalRange
      ? Math.max(0, Math.min(96, (typMin! / rangeDenom) * 100))
      : 0;
    const typicalWidthPct = hasTypicalRange
      ? Math.max(4, Math.min(100 - typicalLeftPct, ((typMax! - typMin!) / rangeDenom) * 100))
      : 0;

    const formattedValue = formatGoalValue(rawValue, {
      isDuration: isDur,
      format: isDur ? 'duration_hm' : 'number',
      unit: u,
      locale,
      padMinutes: false,
    });

    return {
      item,
      label: item.label || '—',
      rawValue,
      formattedValue,
      percent,
      barPct,
      typicalMin: typMin,
      typicalMax: typMax,
      typicalLeftPct,
      typicalWidthPct,
      hasTypicalRange,
      status: rangeStatus,
      tone: item.tone ?? 'primary',
      minEntity,
      maxEntity,
    };
  });
}

export function resolveGoalSubtitle(
  hass: HomeAssistant | undefined,
  config: M3eGoalCardConfig,
): string {
  if (config.subtitle_entity) {
    const ent = hass?.states?.[config.subtitle_entity];
    const raw = config.subtitle_attribute
      ? ent?.attributes?.[config.subtitle_attribute]
      : ent?.state;
    if (!isUnavailableState(raw)) return String(raw).trim();
  }
  return (config.subtitle ?? '').trim();
}

export function getSleepStagesPreset(isIt: boolean): M3eGoalBreakdownItem[] {
  return [
    {
      label: isIt ? 'Sveglio' : 'Awake',
      typical_min: 5,
      typical_max: 20,
      tone: 'tertiary',
    },
    {
      label: 'REM',
      typical_min: 15,
      typical_max: 28,
      tone: 'secondary',
    },
    {
      label: isIt ? 'Sonno leggero' : 'Light sleep',
      typical_min: 40,
      typical_max: 59,
      tone: 'primary',
    },
    {
      label: isIt ? 'Sonno profondo' : 'Deep sleep',
      typical_min: 13,
      typical_max: 26,
      tone: 'primary-container',
    },
  ];
}
