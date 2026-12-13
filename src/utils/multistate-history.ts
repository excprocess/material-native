import type { HassEntity, HomeAssistant } from '../types/home-assistant';

export interface MultiStateSegment {
  rawState: string;
  label: string;
  startMs: number;
  endMs: number;
  durationMs: number;
  isCurrent: boolean;
  isUnavailable: boolean;
  color: string;
}

interface RawHistoryEntry {
  s?: string;
  state?: string;
  lu?: number;
  last_changed?: string;
  last_updated?: string;
}

const BINARY_DOMAINS = new Set(['binary_sensor', 'switch', 'input_boolean']);

const MULTISTATE_DOMAINS = new Set([
  'weather',
  'person',
  'device_tracker',
  'select',
  'input_select',
  'alarm_control_panel',
  'vacuum',
  'lawn_mower',
  'cover',
  'valve',
  'media_player',
  'climate',
  'water_heater',
]);

const M3_STATE_PALETTE = [
  'var(--md-sys-color-tertiary)',
  'var(--md-sys-color-primary)',
  'var(--md-sys-color-secondary)',
  'var(--md-sys-color-outline)',
  'var(--md-sys-color-error)',
  'var(--md-sys-color-primary-container)',
];

function slugifyState(raw: string): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function stableHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function isUnavailableState(rawState: string): boolean {
  const low = String(rawState ?? '').trim().toLowerCase();
  return low === 'unknown' || low === 'unavailable' || low === '';
}

export function isMultiStateEntity(stateObj?: HassEntity): boolean {
  if (!stateObj?.entity_id) return false;
  const domain = stateObj.entity_id.split('.')[0] ?? '';
  if (BINARY_DOMAINS.has(domain)) return false;

  const attrs = stateObj.attributes ?? {};
  const deviceClass = String(attrs.device_class ?? '').trim().toLowerCase();
  if (deviceClass === 'timestamp' || deviceClass === 'date') return false;

  const hasUnit =
    typeof attrs.unit_of_measurement === 'string' && attrs.unit_of_measurement.trim() !== '';
  const hasStateClass =
    typeof attrs.state_class === 'string' && attrs.state_class.trim() !== '';
  const raw = String(stateObj.state ?? '').trim();
  const isNumeric = raw !== '' && !Number.isNaN(Number(raw)) && Number.isFinite(Number(raw));
  if (hasUnit || hasStateClass || isNumeric) return false;

  if (deviceClass === 'enum') return true;
  if (Array.isArray(attrs.options) && attrs.options.length > 2) return true;
  if (MULTISTATE_DOMAINS.has(domain)) return true;

  if (domain === 'sensor') {
    const low = raw.toLowerCase();
    return low !== '' && low !== 'on' && low !== 'off';
  }
  return false;
}

export function resolveMultiStateColor(stateObj: HassEntity | undefined, rawState: string): string {
  if (isUnavailableState(rawState)) return 'var(--md-sys-color-outline)';
  const domain = stateObj?.entity_id?.split('.')[0] ?? 'sensor';
  const slug = slugifyState(rawState) || 'state';
  const options = Array.isArray(stateObj?.attributes?.options)
    ? (stateObj!.attributes.options as unknown[]).map((o) => String(o).trim().toLowerCase())
    : [];
  const low = String(rawState ?? '').trim().toLowerCase();
  const optIdx = options.indexOf(low);
  const idx = optIdx >= 0 ? optIdx : stableHash(low);
  const fallback = M3_STATE_PALETTE[idx % M3_STATE_PALETTE.length];
  return `var(--state-${domain}-${slug}-color, ${fallback})`;
}

export function formatMultiStateLabel(
  hass: HomeAssistant | undefined,
  stateObj: HassEntity | undefined,
  rawState: string,
): string {
  const clean = String(rawState ?? '').trim();
  if (!clean) return '—';
  if (stateObj && hass && typeof hass.formatEntityState === 'function') {
    try {
      const formatted = hass.formatEntityState(stateObj, clean);
      if (formatted) return formatted;
    } catch {
      // fall through
    }
  }
  const normalized = clean.replace(/_/g, ' ');
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

export function getDayBoundsMs(dayOffset = 0): { startMs: number; endMs: number } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
  const end =
    dayOffset === 0
      ? now
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset + 1);
  return { startMs: start.getTime(), endMs: end.getTime() };
}

export function formatClockTime(ms: number, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

export function formatShortDuration(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

export function formatDayTitle(dayOffset: number, startMs: number, lang: string): string {
  const isIt = lang.toLowerCase().startsWith('it');
  const datePart = new Intl.DateTimeFormat(lang, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(startMs));
  if (dayOffset === 0) return `${isIt ? 'Oggi' : 'Today'} • ${datePart}`;
  if (dayOffset === -1) return `${isIt ? 'Ieri' : 'Yesterday'} • ${datePart}`;
  return datePart;
}

function parseEntryTimeMs(entry: RawHistoryEntry): number | null {
  if (typeof entry.lu === 'number' && Number.isFinite(entry.lu)) {
    return entry.lu * 1000;
  }
  const iso = entry.last_changed ?? entry.last_updated;
  if (typeof iso === 'string') {
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export async function fetchMultiStateHistory(
  hass: HomeAssistant,
  entityId: string,
  startMs: number,
  endMs: number,
  opts?: { hideUnavailable?: boolean },
): Promise<MultiStateSegment[]> {
  if (!hass?.callWS || !entityId) return [];
  const stateObj = hass.states[entityId];

  const resp = await hass.callWS<Record<string, RawHistoryEntry[]>>({
    type: 'history/history_during_period',
    start_time: new Date(startMs).toISOString(),
    end_time: new Date(endMs).toISOString(),
    entity_ids: [entityId],
    minimal_response: true,
    no_attributes: true,
    significant_changes_only: false,
  });

  const rows = resp?.[entityId] ?? [];
  if (!Array.isArray(rows) || rows.length === 0) {
    if (!stateObj) return [];
    const rawState = String(stateObj.state ?? '');
    if (opts?.hideUnavailable && isUnavailableState(rawState)) return [];
    return [
      {
        rawState,
        label: formatMultiStateLabel(hass, stateObj, rawState),
        startMs,
        endMs,
        durationMs: Math.max(0, endMs - startMs),
        isCurrent: endMs >= Date.now() - 60_000,
        isUnavailable: isUnavailableState(rawState),
        color: resolveMultiStateColor(stateObj, rawState),
      },
    ];
  }

  const parsed: Array<{ rawState: string; tMs: number }> = [];
  for (const row of rows) {
    const tMs = parseEntryTimeMs(row);
    const rawState = String(row.s ?? row.state ?? '');
    if (tMs === null) continue;
    const clampedMs = Math.max(startMs, Math.min(endMs, tMs));
    if (parsed.length > 0 && parsed[parsed.length - 1].rawState === rawState) {
      continue;
    }
    parsed.push({ rawState, tMs: clampedMs });
  }

  if (parsed.length === 0) return [];

  const isToday = endMs >= Date.now() - 60_000;
  const segments: MultiStateSegment[] = [];
  for (let i = 0; i < parsed.length; i++) {
    const cur = parsed[i];
    const nextMs = i + 1 < parsed.length ? parsed[i + 1].tMs : endMs;
    const unavail = isUnavailableState(cur.rawState);
    if (opts?.hideUnavailable && unavail) continue;
    segments.push({
      rawState: cur.rawState,
      label: formatMultiStateLabel(hass, stateObj, cur.rawState),
      startMs: cur.tMs,
      endMs: nextMs,
      durationMs: Math.max(0, nextMs - cur.tMs),
      isCurrent: isToday && i === parsed.length - 1,
      isUnavailable: unavail,
      color: resolveMultiStateColor(stateObj, cur.rawState),
    });
  }

  segments.reverse();
  return segments;
}
