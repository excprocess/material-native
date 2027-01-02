import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import {
  formatClockTime,
  formatMultiStateLabel,
  formatShortDuration,
  isUnavailableState,
  type MultiStateSegment,
} from './multistate-history';

export interface HaCameraStreamElement extends HTMLElement {
  hass?: HomeAssistant;
  stateObj?: HassEntity;
  controls?: boolean;
  muted?: boolean;
  fitMode?: 'cover' | 'contain';
}

export type CameraTimelineKind = 'detection' | 'state' | 'muted';
export type CameraTimelineTone = 'tertiary' | 'error' | 'primary' | 'secondary' | 'muted';

export interface CameraTimelineSegment extends MultiStateSegment {
  id: string;
  entityId: string;
  sourceName: string;
  kind: CameraTimelineKind;
  tone: CameraTimelineTone;
}

const DETECTION_DEVICE_CLASSES = new Set([
  'motion',
  'occupancy',
  'sound',
  'vibration',
  'opening',
]);

const DETECTION_NAME_RE =
  /(person|vehicle|car|pet|animal|motion|package|visitor|doorbell|cry|face|human|detect)/i;

// --- Lazy loader for <ha-camera-stream> ---

let cameraStreamLoadPromise: Promise<boolean> | null = null;

export function ensureHaCameraStreamLoaded(): Promise<boolean> {
  if (typeof customElements === 'undefined') return Promise.resolve(false);
  if (customElements.get('ha-camera-stream')) return Promise.resolve(true);
  if (!cameraStreamLoadPromise) {
    cameraStreamLoadPromise = (async () => {
      try {
        const loader = (
          window as unknown as {
            loadCardHelpers?: () => Promise<{ createCardElement: (cfg: Record<string, unknown>) => HTMLElement }>;
          }
        ).loadCardHelpers;
        if (typeof loader === 'function') {
          const helpers = await loader();
          helpers.createCardElement({
            type: 'picture-entity',
            entity: 'camera.dummy',
            camera_view: 'live',
          });
        }
        await Promise.race([
          customElements.whenDefined('ha-camera-stream'),
          new Promise<void>((resolve) => setTimeout(resolve, 3500)),
        ]);
        return Boolean(customElements.get('ha-camera-stream'));
      } catch {
        return Boolean(customElements.get('ha-camera-stream'));
      }
    })();
  }
  return cameraStreamLoadPromise;
}

// --- Sibling Detection Sensor Auto-Discovery ---

interface HassEntityRegistryEntry {
  entity_id?: string;
  device_id?: string | null;
  disabled_by?: string | null;
  hidden_by?: string | null;
}

const eventDiscoveryCache = new WeakMap<object, Map<string, string[]>>();

export function findCameraEventEntities(
  hass: HomeAssistant | undefined,
  cameraEntityId: string,
  manualOverrides?: string[],
): string[] {
  if (Array.isArray(manualOverrides) && manualOverrides.length > 0) {
    return Array.from(new Set(manualOverrides.filter((id) => typeof id === 'string' && id.trim())));
  }
  if (!hass?.states || !cameraEntityId) return [];

  const reg = (hass as unknown as { entities?: Record<string, HassEntityRegistryEntry> }).entities;
  const rootKey = (reg ?? hass.states) as object;
  let perCamera = eventDiscoveryCache.get(rootKey);
  if (!perCamera) {
    perCamera = new Map();
    eventDiscoveryCache.set(rootKey, perCamera);
  }
  const cached = perCamera.get(cameraEntityId);
  if (cached) return cached;

  const deviceId = reg?.[cameraEntityId]?.device_id ?? null;
  const found: string[] = [];

  if (deviceId && reg) {
    for (const [eid, entry] of Object.entries(reg)) {
      if (!eid.startsWith('binary_sensor.')) continue;
      if (entry?.device_id !== deviceId || entry?.disabled_by || entry?.hidden_by) continue;
      const st = hass.states[eid];
      if (!st) continue;
      const dc = String(st.attributes?.device_class ?? '').toLowerCase();
      const friendly = String(st.attributes?.friendly_name ?? '');
      if (DETECTION_DEVICE_CLASSES.has(dc) || DETECTION_NAME_RE.test(eid) || DETECTION_NAME_RE.test(friendly)) {
        found.push(eid);
      }
    }
  }

  found.sort();
  perCamera.set(cameraEntityId, found);
  return found;
}

// --- Tone & Label Classification ---

function toneToCssColor(tone: CameraTimelineTone): string {
  switch (tone) {
    case 'primary':
      return 'var(--md-sys-color-primary, #a8c7fa)';
    case 'tertiary':
      return 'var(--md-sys-color-tertiary, #debcdf)';
    case 'error':
      return 'var(--md-sys-color-error, #f2b8b5)';
    case 'secondary':
      return 'var(--md-sys-color-secondary, #bec6dc)';
    default:
      return 'var(--md-sys-color-outline, #8e9099)';
  }
}

function classifyDetectionTone(entityId: string, stateObj?: HassEntity): CameraTimelineTone {
  const dc = String(stateObj?.attributes?.device_class ?? '').toLowerCase();
  const hay = `${entityId} ${String(stateObj?.attributes?.friendly_name ?? '')}`.toLowerCase();
  if (/sound|cry|alarm|glass/.test(hay) || dc === 'sound') return 'error';
  if (/person|human|visitor|face|doorbell/.test(hay)) return 'primary';
  return 'tertiary';
}

function classifyDetectionLabel(
  entityId: string,
  stateObj: HassEntity | undefined,
  locale: 'it' | 'en',
): string {
  const hay = `${entityId} ${String(stateObj?.attributes?.friendly_name ?? '')}`.toLowerCase();
  if (/person|human/.test(hay)) return locale === 'it' ? 'Persona rilevata' : 'Person detected';
  if (/vehicle|car/.test(hay)) return locale === 'it' ? 'Veicolo rilevato' : 'Vehicle detected';
  if (/pet|animal/.test(hay)) return locale === 'it' ? 'Animale rilevato' : 'Pet detected';
  if (/package/.test(hay)) return locale === 'it' ? 'Pacco rilevato' : 'Package detected';
  if (/doorbell|visitor/.test(hay)) return locale === 'it' ? 'Campanello' : 'Doorbell';
  if (/cry|sound/.test(hay)) return locale === 'it' ? 'Suono rilevato' : 'Sound detected';
  if (/motion/.test(hay) || stateObj?.attributes?.device_class === 'motion') {
    return locale === 'it' ? 'Movimento' : 'Motion';
  }
  return String(stateObj?.attributes?.friendly_name || entityId.replace(/^binary_sensor\./, ''));
}

function classifyCameraState(
  hass: HomeAssistant,
  stateObj: HassEntity | undefined,
  rawState: string,
  locale: 'it' | 'en',
): { label: string; kind: CameraTimelineKind; tone: CameraTimelineTone } {
  const low = rawState.trim().toLowerCase();
  if (isUnavailableState(low)) {
    return {
      label: locale === 'it' ? 'Non disponibile' : 'Unavailable',
      kind: 'muted',
      tone: 'muted',
    };
  }
  if (low === 'recording') {
    return {
      label: locale === 'it' ? 'Registrazione' : 'Recording',
      kind: 'state',
      tone: 'error',
    };
  }
  if (low === 'streaming') {
    return {
      label: locale === 'it' ? 'Streaming live' : 'Live streaming',
      kind: 'state',
      tone: 'primary',
    };
  }
  if (low === 'idle') {
    return {
      label: locale === 'it' ? 'Inattiva' : 'Idle',
      kind: 'muted',
      tone: 'muted',
    };
  }
  return {
    label: formatMultiStateLabel(hass, stateObj, rawState),
    kind: 'state',
    tone: 'secondary',
  };
}

// --- Combined Day Timeline Aggregator ---

interface RawApiRow {
  entity_id?: string;
  state?: string;
  s?: string;
  last_changed?: string;
  last_updated?: string;
  lu?: number;
}

function parseRowTs(row: RawApiRow): number | null {
  if (typeof row.lu === 'number' && Number.isFinite(row.lu)) return row.lu * 1000;
  const iso = row.last_changed || row.last_updated;
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

export async function fetchCameraDayTimeline(
  hass: HomeAssistant | undefined,
  cameraEntityId: string,
  eventEntities: string[],
  date: Date,
  locale: 'it' | 'en' = 'it',
): Promise<CameraTimelineSegment[]> {
  if (!hass || !cameraEntityId) return [];

  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const end = isToday
    ? now
    : new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
  const startMs = start.getTime();
  const endMs = end.getTime();

  const allIds = Array.from(new Set([cameraEntityId, ...eventEntities]));
  const seriesByEntity = new Map<string, RawApiRow[]>();

  if (typeof hass.callApi === 'function') {
    const path = `history/period/${encodeURIComponent(start.toISOString())}?filter_entity_id=${encodeURIComponent(
      allIds.join(','),
    )}&end_time=${encodeURIComponent(end.toISOString())}&significant_changes_only=0`;
    const res = await hass.callApi<RawApiRow[][]>('GET', path);
    if (Array.isArray(res)) {
      for (const series of res) {
        if (!Array.isArray(series) || series.length === 0) continue;
        const eid = series[0]?.entity_id;
        if (eid) seriesByEntity.set(eid, series);
      }
    }
  } else if (typeof hass.callWS === 'function') {
    const res = await hass.callWS<Record<string, RawApiRow[]>>({
      type: 'history/history_during_period',
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      entity_ids: allIds,
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: false,
    });
    if (res && typeof res === 'object') {
      for (const [eid, rows] of Object.entries(res)) {
        if (Array.isArray(rows)) seriesByEntity.set(eid, rows);
      }
    }
  }

  const segments: CameraTimelineSegment[] = [];
  let seq = 0;

  // 1. Detection binary_sensors (only active 'on' intervals)
  for (const sensorId of eventEntities) {
    const rows = seriesByEntity.get(sensorId) ?? [];
    const stObj = hass.states[sensorId];
    const sourceName = String(stObj?.attributes?.friendly_name || sensorId.replace(/^binary_sensor\./, ''));
    const tone = classifyDetectionTone(sensorId, stObj);
    const label = classifyDetectionLabel(sensorId, stObj, locale);

    const parsed: Array<{ state: string; ts: number }> = [];
    for (const r of rows) {
      const ts = parseRowTs(r);
      if (ts === null) continue;
      const st = String(r.state ?? r.s ?? '').toLowerCase();
      const clamped = Math.max(startMs, Math.min(endMs, ts));
      if (parsed.length > 0 && parsed[parsed.length - 1].state === st) continue;
      parsed.push({ state: st, ts: clamped });
    }

    for (let i = 0; i < parsed.length; i++) {
      if (parsed[i].state !== 'on') continue;
      const sMs = parsed[i].ts;
      const eMs = i + 1 < parsed.length ? parsed[i + 1].ts : endMs;
      const dur = Math.max(0, eMs - sMs);
      segments.push({
        id: `det-${seq++}`,
        entityId: sensorId,
        sourceName,
        rawState: 'on',
        label,
        startMs: sMs,
        endMs: eMs,
        durationMs: dur,
        isCurrent: isToday && i === parsed.length - 1,
        isUnavailable: false,
        kind: 'detection',
        tone,
        color: toneToCssColor(tone),
      });
    }
  }

  // 2. Camera entity state intervals
  const camRows = seriesByEntity.get(cameraEntityId) ?? [];
  const camStateObj = hass.states[cameraEntityId];
  const camSourceName = String(
    camStateObj?.attributes?.friendly_name || cameraEntityId.replace(/^camera\./, ''),
  );
  const parsedCam: Array<{ state: string; ts: number }> = [];
  for (const r of camRows) {
    const ts = parseRowTs(r);
    if (ts === null) continue;
    const st = String(r.state ?? r.s ?? '');
    const clamped = Math.max(startMs, Math.min(endMs, ts));
    if (parsedCam.length > 0 && parsedCam[parsedCam.length - 1].state === st) continue;
    parsedCam.push({ state: st, ts: clamped });
  }

  for (let i = 0; i < parsedCam.length; i++) {
    const cur = parsedCam[i];
    const nextMs = i + 1 < parsedCam.length ? parsedCam[i + 1].ts : endMs;
    const info = classifyCameraState(hass, camStateObj, cur.state, locale);
    segments.push({
      id: `cam-${seq++}`,
      entityId: cameraEntityId,
      sourceName: camSourceName,
      rawState: cur.state,
      label: info.label,
      startMs: cur.ts,
      endMs: nextMs,
      durationMs: Math.max(0, nextMs - cur.ts),
      isCurrent: isToday && i === parsedCam.length - 1,
      isUnavailable: isUnavailableState(cur.state),
      kind: info.kind,
      tone: info.tone,
      color: toneToCssColor(info.tone),
    });
  }

  // Sort newest first; prioritize detection on equal timestamps
  segments.sort((a, b) => {
    if (b.startMs !== a.startMs) return b.startMs - a.startMs;
    if (a.kind === 'detection' && b.kind !== 'detection') return -1;
    if (b.kind === 'detection' && a.kind !== 'detection') return 1;
    return 0;
  });

  return segments;
}

export function filterCameraTimeline(
  segments: CameraTimelineSegment[],
  detectionsOnly: boolean,
): CameraTimelineSegment[] {
  if (!detectionsOnly) return segments;
  return segments.filter((s) => s.kind === 'detection');
}

// --- Card Status & Snapshot Helpers ---

export type CameraNormalizedState = 'unavailable' | 'off' | 'recording' | 'streaming' | 'idle';

export function normalizeCameraState(stateObj?: HassEntity): CameraNormalizedState {
  if (!stateObj) return 'unavailable';
  const low = String(stateObj.state ?? '').trim().toLowerCase();
  if (!low || low === 'unavailable' || low === 'unknown') return 'unavailable';
  if (low === 'off') return 'off';
  if (low === 'recording') return 'recording';
  if (low === 'streaming') return 'streaming';
  return 'idle';
}

export function isCameraUnavailable(stateObj?: HassEntity): boolean {
  const st = normalizeCameraState(stateObj);
  return st === 'unavailable' || st === 'off';
}

export function getCameraSnapshotUrl(stateObj: HassEntity | undefined, cacheBust = 0): string {
  const pic = String(stateObj?.attributes?.entity_picture ?? '').trim();
  if (!pic) return '';
  if (!cacheBust) return pic;
  const sep = pic.includes('?') ? '&' : '?';
  return `${pic}${sep}_m3e_cb=${cacheBust}`;
}

export function formatRelativeAge(stateObj: HassEntity | undefined, locale: 'it' | 'en'): string {
  if (!stateObj) return '';
  const raw = stateObj.last_updated || stateObj.last_changed;
  if (!raw) return '';
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return locale === 'it' ? 'Adesso' : 'Just now';
  if (diffSec < 3600) {
    const m = Math.floor(diffSec / 60);
    return locale === 'it' ? `${m}m fa` : `${m}m ago`;
  }
  const h = Math.floor(diffSec / 3600);
  if (h < 24) return locale === 'it' ? `${h}h fa` : `${h}h ago`;
  const d = Math.floor(h / 24);
  return locale === 'it' ? `${d}g fa` : `${d}d ago`;
}

export { formatClockTime, formatShortDuration };
