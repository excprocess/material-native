import type { HassEntity, HomeAssistant } from '../types/home-assistant';

export interface HaMapPathPoint {
  latitude: number;
  longitude: number;
  timestamp?: number;
}

export interface HaMapPath {
  points: Array<{ point: [number, number]; timestamp: Date } | HaMapPathPoint>;
  color?: string;
  name?: string;
  gradualOpacity?: number;
}

/** Official HA 2026 `<ha-map>` editable location contract (MapLibre GL + Leaflet via MapEngine). */
export interface HaMapEditableLocation {
  id: string;
  location: [number, number];
  radius?: number;
  element?: HTMLElement;
  elementSize?: [number, number];
  title?: string;
  color?: string;
  locationEditable?: boolean;
  radiusEditable?: boolean;
  activatable?: boolean;
  fit?: boolean;
}

export interface HaMapElement extends HTMLElement {
  hass?: HomeAssistant;
  entities?: Array<string | { entity_id: string; focus?: boolean; name?: string }>;
  paths?: HaMapPath[];
  editableLocations?: HaMapEditableLocation[];
  autoFit?: boolean;
  fitZones?: boolean;
  themeMode?: 'auto' | 'light' | 'dark';
  darkMode?: boolean;
  clusterMarkers?: boolean;
  interactiveZones?: boolean;
  zoom?: number;
  setView?: (center: [number, number], zoom?: number) => void;
  fitMap?: (options?: { unpause_autofit?: boolean; zoom?: number; pad?: number }) => void;
  fitBounds?: (
    bounds: Array<[number, number]>,
    options?: { padding?: FitPadding; zoom?: number; pad?: number; fly?: boolean },
  ) => void;
  leafletMap?: {
    setView: (coords: [number, number], zoom: number, opts?: { animate?: boolean }) => void;
    fitBounds: (bounds: [[number, number], [number, number]], opts?: { padding?: [number, number]; maxZoom?: number }) => void;
    panBy?: (offset: [number, number], opts?: { animate?: boolean }) => void;
  };
}

export interface FitPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const FIT_PADDING_CARD: FitPadding = { top: 14, right: 56, bottom: 38, left: 14 };
export const FIT_PADDING_HISTORY: FitPadding = { top: 28, right: 28, bottom: 28, left: 28 };

export interface FindCompanionEntities {
  updateButton?: string;
  ringSwitch?: string;
  batterySensor?: string;
  leftBatterySensor?: string;
  rightBatterySensor?: string;
  directionSensor?: string;
  connectionSensor?: string;
  locationSensor?: string;
  mapsLinkSensor?: string;
}

export interface FindBatteryInfo {
  label: string;
  numericLevel: number | null;
  isDual: boolean;
  isLow: boolean;
}

export interface RawHistoryPoint {
  state: string;
  lat: number;
  lon: number;
  ts: number;
  zone?: string;
}

export interface FindStop {
  id: string;
  lat: number;
  lon: number;
  startTime: number;
  endTime: number;
  durationMs: number;
  zone: string | null;
  address: string | null;
  pointCount: number;
}

export interface GroupedLocationHistory {
  trailPoints: HaMapPathPoint[];
  stops: FindStop[];
  rawCount: number;
}

// --- Map helpers ---

let haMapLoadedPromise: Promise<boolean> | null = null;

export function ensureHaMapLoaded(): Promise<boolean> {
  if (typeof customElements === 'undefined') return Promise.resolve(false);
  if (customElements.get('ha-map')) return Promise.resolve(true);
  if (!haMapLoadedPromise) {
    haMapLoadedPromise = (async () => {
      try {
        const loader = (
          window as unknown as {
            loadCardHelpers?: () => Promise<{ createCardElement: (cfg: Record<string, unknown>) => HTMLElement }>;
          }
        ).loadCardHelpers;
        if (typeof loader === 'function') {
          const helpers = await loader();
          helpers.createCardElement({ type: 'map', entities: [] });
        }
        await Promise.race([
          customElements.whenDefined('ha-map'),
          new Promise<void>((resolve) => setTimeout(resolve, 4000)),
        ]);
        return Boolean(customElements.get('ha-map'));
      } catch {
        return Boolean(customElements.get('ha-map'));
      }
    })();
  }
  return haMapLoadedPromise;
}

export function syncMapLockedVisuals(mapEl: HaMapElement | null | undefined, locked: boolean): void {
  if (!mapEl) return;
  const sr = mapEl.shadowRoot;
  if (!sr) return;
  let styleEl = sr.querySelector<HTMLStyleElement>('style[data-m3e-find-lock]');
  if (locked) {
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.setAttribute('data-m3e-find-lock', '1');
      sr.appendChild(styleEl);
    }
    styleEl.textContent = `
      .leaflet-control-zoom,
      .leaflet-top.leaflet-left,
      .maplibregl-ctrl-zoom-in,
      .maplibregl-ctrl-zoom-out,
      .maplibregl-ctrl-compass,
      .maplibregl-ctrl-group {
        display: none !important;
      }
    `;
  } else if (styleEl) {
    styleEl.remove();
  }
}

export function recenterCardMap(
  mapEl: HaMapElement | null | undefined,
  lat: number,
  lon: number,
  zoom: number,
  _fitPadding: FitPadding = FIT_PADDING_CARD,
  legacyLeafletOffset?: [number, number],
): void {
  if (!mapEl || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const z = Math.max(5, Math.min(19, Math.round(zoom || 15)));
  if (typeof mapEl.setView === 'function') {
    try {
      mapEl.setView([lat, lon], z);
      return;
    } catch {
      // Fallback below
    }
  }
  if (typeof mapEl.fitMap === 'function') {
    try {
      mapEl.fitMap({ unpause_autofit: true, zoom: z });
      return;
    } catch {
      // Fallback below
    }
  }
  // Legacy fallback for HA < 2026 (Leaflet direct)
  if (typeof mapEl.fitBounds !== 'function' && mapEl.leafletMap?.setView) {
    try {
      mapEl.leafletMap.setView([lat, lon], z, { animate: false });
      if (legacyLeafletOffset && typeof mapEl.leafletMap.panBy === 'function') {
        mapEl.leafletMap.panBy(legacyLeafletOffset, { animate: false });
      }
    } catch {
      // Ignore map timing errors
    }
  }
}

export function resolveAccentHex(el: Element | null | undefined, fallback = '#6750A4'): string {
  if (typeof window === 'undefined' || !el) return fallback;
  const raw = getComputedStyle(el).getPropertyValue('--md-sys-color-primary').trim();
  if (!raw) return fallback;
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  const rgbMatch = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return fallback;
}

// --- Discovery & Companion Entities ---

interface HassEntityRegistryEntry {
  entity_id?: string;
  device_id?: string | null;
  platform?: string;
  disabled_by?: string | null;
  hidden_by?: string | null;
}

const trackerDiscoveryCache = new WeakMap<object, string[]>();
const companionCache = new WeakMap<object, Map<string, FindCompanionEntities>>();

function getEntityRegistry(hass?: HomeAssistant): Record<string, HassEntityRegistryEntry> | null {
  const reg = (hass as unknown as { entities?: Record<string, HassEntityRegistryEntry> } | undefined)
    ?.entities;
  return reg && typeof reg === 'object' ? reg : null;
}

export function getSmartThingsFindTrackers(hass?: HomeAssistant): string[] {
  if (!hass?.states) return [];
  const reg = getEntityRegistry(hass);
  const cacheKey = (reg ?? hass.states) as object;
  const cached = trackerDiscoveryCache.get(cacheKey);
  if (cached) return cached;

  const found = new Set<string>();

  if (reg) {
    for (const [eid, entry] of Object.entries(reg)) {
      if (!eid.startsWith('device_tracker.')) continue;
      if (entry?.disabled_by || entry?.hidden_by) continue;
      if (entry?.platform === 'smartthings_find' && hass.states[eid]) {
        found.add(eid);
      }
    }
  }

  for (const [eid, st] of Object.entries(hass.states)) {
    if (!eid.startsWith('device_tracker.')) continue;
    if (found.has(eid)) continue;
    const attrs = st?.attributes ?? {};
    const locType = String(attrs.location_type ?? '').toUpperCase();
    if (locType === 'FMM' || locType === 'TRACKER' || 'last_seen_local' in attrs) {
      found.add(eid);
    }
  }

  const list = Array.from(found).sort();
  trackerDiscoveryCache.set(cacheKey, list);
  return list;
}

export function findCompanionEntities(
  hass: HomeAssistant | undefined,
  trackerEntityId: string,
): FindCompanionEntities {
  if (!hass?.states || !trackerEntityId) return {};
  const reg = getEntityRegistry(hass);
  const cacheRootKey = (reg ?? hass.states) as object;
  let perTracker = companionCache.get(cacheRootKey);
  if (!perTracker) {
    perTracker = new Map();
    companionCache.set(cacheRootKey, perTracker);
  }
  const hit = perTracker.get(trackerEntityId);
  if (hit) return hit;

  const out: FindCompanionEntities = {};
  const deviceId = reg?.[trackerEntityId]?.device_id ?? null;

  const classify = (eid: string) => {
    if (!hass.states[eid]) return;
    const lower = eid.toLowerCase();
    if (lower.startsWith('button.') && /(update|refresh|locate)/.test(lower)) {
      if (!out.updateButton) out.updateButton = eid;
    } else if (lower.startsWith('switch.') && /ring/.test(lower)) {
      if (!out.ringSwitch) out.ringSwitch = eid;
    } else if (lower.startsWith('sensor.')) {
      if (/left.*battery|battery.*left/.test(lower)) {
        if (!out.leftBatterySensor) out.leftBatterySensor = eid;
      } else if (/right.*battery|battery.*right/.test(lower)) {
        if (!out.rightBatterySensor) out.rightBatterySensor = eid;
      } else if (/battery/.test(lower)) {
        if (!out.batterySensor) out.batterySensor = eid;
      } else if (/direction|bearing/.test(lower)) {
        if (!out.directionSensor) out.directionSensor = eid;
      } else if (/connection|status|online/.test(lower)) {
        if (!out.connectionSensor) out.connectionSensor = eid;
      } else if (/maps_link|google_maps/.test(lower)) {
        if (!out.mapsLinkSensor) out.mapsLinkSensor = eid;
      } else if (/location|address/.test(lower)) {
        if (!out.locationSensor) out.locationSensor = eid;
      }
    }
  };

  if (deviceId && reg) {
    for (const [eid, entry] of Object.entries(reg)) {
      if (eid === trackerEntityId) continue;
      if (entry?.device_id !== deviceId || entry?.disabled_by || entry?.hidden_by) continue;
      classify(eid);
    }
  }

  // Slug fallback when registry device_id is absent or partial
  const slug = trackerEntityId.replace(/^device_tracker\./, '');
  const slugCandidates = [
    `button.${slug}_update_location`,
    `button.${slug}_update`,
    `switch.${slug}_ring`,
    `sensor.${slug}_battery`,
    `sensor.${slug}_battery_level`,
    `sensor.${slug}_left_battery`,
    `sensor.${slug}_right_battery`,
    `sensor.${slug}_direction`,
    `sensor.${slug}_connection`,
    `sensor.${slug}_location`,
    `sensor.${slug}_google_maps_link`,
    `sensor.${slug}_maps_link`,
  ];
  for (const cid of slugCandidates) {
    classify(cid);
  }

  perTracker.set(trackerEntityId, out);
  return out;
}

export async function triggerRefreshAction(
  hass: HomeAssistant | undefined,
  trackerEntityId: string,
  companions: FindCompanionEntities,
): Promise<void> {
  if (!hass?.callService) return;
  if (companions.updateButton && hass.states[companions.updateButton]) {
    await hass.callService('button', 'press', { entity_id: companions.updateButton });
  } else {
    await hass.callService('homeassistant', 'update_entity', { entity_id: trackerEntityId });
  }
}

export async function toggleRingAction(
  hass: HomeAssistant | undefined,
  companions: FindCompanionEntities,
): Promise<boolean> {
  if (!hass?.callService || !companions.ringSwitch) return false;
  const st = hass.states[companions.ringSwitch];
  if (!st) return false;
  const isRinging = st.state === 'on';
  await hass.callService('switch', isRinging ? 'turn_off' : 'turn_on', {
    entity_id: companions.ringSwitch,
  });
  return !isRinging;
}

export function hasValidCoords(stateObj: HassEntity | undefined): boolean {
  if (!stateObj?.attributes) return false;
  const lat = Number(stateObj.attributes.latitude);
  const lon = Number(stateObj.attributes.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);
}

export function formatLastUpdated(stateObj: HassEntity | undefined, locale: 'it' | 'en'): string {
  if (!stateObj) return '';
  const raw =
    (stateObj.attributes?.last_seen_local as string | undefined) ||
    (stateObj.attributes?.last_seen as string | undefined) ||
    stateObj.last_changed ||
    stateObj.last_updated;
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw);
  const diffSec = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 1000));
  if (diffSec < 60) return locale === 'it' ? 'Adesso' : 'Just now';
  if (diffSec < 3600) {
    const m = Math.floor(diffSec / 60);
    return locale === 'it' ? `${m} min fa` : `${m}m ago`;
  }
  if (diffSec < 86400) {
    const h = Math.floor(diffSec / 3600);
    return locale === 'it' ? `${h} h fa` : `${h}h ago`;
  }
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${dt.getDate()}/${dt.getMonth() + 1} ${hh}:${mm}`;
}

export function formatBatteryInfo(
  hass: HomeAssistant | undefined,
  trackerState: HassEntity | undefined,
  companions: FindCompanionEntities,
): FindBatteryInfo | null {
  if (!hass?.states) return null;

  const parseNum = (eid?: string): number | null => {
    if (!eid) return null;
    const raw = hass.states[eid]?.state;
    if (raw === undefined || raw === 'unknown' || raw === 'unavailable') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
  };

  const left = parseNum(companions.leftBatterySensor);
  const right = parseNum(companions.rightBatterySensor);
  if (left !== null || right !== null) {
    const parts: string[] = [];
    if (left !== null) parts.push(`L ${left}%`);
    if (right !== null) parts.push(`R ${right}%`);
    const minVal = Math.min(left ?? 100, right ?? 100);
    return {
      label: parts.join(' · '),
      numericLevel: null,
      isDual: true,
      isLow: minVal <= 20,
    };
  }

  let single = parseNum(companions.batterySensor);
  if (single === null && trackerState?.attributes?.battery_level !== undefined) {
    const n = Number(trackerState.attributes.battery_level);
    if (Number.isFinite(n)) single = Math.max(0, Math.min(100, Math.round(n)));
  }
  if (single === null) {
    const textBat = companions.batterySensor ? hass.states[companions.batterySensor]?.state : undefined;
    if (textBat && textBat !== 'unknown' && textBat !== 'unavailable') {
      return {
        label: textBat,
        numericLevel: null,
        isDual: false,
        isLow: /low|very_low|critical/i.test(textBat),
      };
    }
    return null;
  }

  return {
    label: `${single}%`,
    numericLevel: single,
    isDual: false,
    isLow: single <= 20,
  };
}

// --- Location History & Geocoding ---

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function fetchDayLocationHistory(
  hass: HomeAssistant | undefined,
  entityId: string,
  date: Date,
): Promise<RawHistoryPoint[]> {
  if (!hass || typeof hass.callApi !== 'function' || !entityId) return [];
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
  const path = `history/period/${encodeURIComponent(start.toISOString())}?filter_entity_id=${encodeURIComponent(
    entityId,
  )}&end_time=${encodeURIComponent(end.toISOString())}&significant_changes_only=0`;

  const res = await hass.callApi<Array<Array<Record<string, unknown>>>>('GET', path);
  const series = Array.isArray(res) && Array.isArray(res[0]) ? res[0] : [];
  const points: RawHistoryPoint[] = [];

  for (const row of series) {
    const attrs = (row.attributes ?? {}) as Record<string, unknown>;
    const lat = Number(attrs.latitude);
    const lon = Number(attrs.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue;
    const rawTs = (row.last_changed || row.last_updated || attrs.last_seen) as string | undefined;
    const ts = rawTs ? new Date(rawTs).getTime() : NaN;
    if (!Number.isFinite(ts)) continue;
    const st = String(row.state ?? '').trim();
    const zone = st && st !== 'not_home' && st !== 'unknown' && st !== 'unavailable' ? st : undefined;
    points.push({ state: st, lat, lon, ts, zone });
  }

  points.sort((a, b) => a.ts - b.ts);
  return points;
}

export function groupIntoStops(rawStates: RawHistoryPoint[]): GroupedLocationHistory {
  if (rawStates.length === 0) {
    return { trailPoints: [], stops: [], rawCount: 0 };
  }

  // Build filtered trail: >= 15 m between points, or final point >= 2 m
  const trailPoints: HaMapPathPoint[] = [];
  for (let i = 0; i < rawStates.length; i++) {
    const p = rawStates[i];
    if (trailPoints.length === 0) {
      trailPoints.push({ latitude: p.lat, longitude: p.lon });
      continue;
    }
    const prev = trailPoints[trailPoints.length - 1];
    const dist = haversineMeters(prev.latitude, prev.longitude, p.lat, p.lon);
    const isLast = i === rawStates.length - 1;
    if (dist >= 15 || (isLast && dist >= 2)) {
      trailPoints.push({ latitude: p.lat, longitude: p.lon });
    }
  }

  // Cluster consecutive points into stops (same non-not_home zone OR <= 120 m)
  const stops: FindStop[] = [];
  let clusterLatSum = 0;
  let clusterLonSum = 0;
  let clusterCount = 0;
  let current: FindStop | null = null;

  for (let i = 0; i < rawStates.length; i++) {
    const p = rawStates[i];
    if (!current) {
      clusterLatSum = p.lat;
      clusterLonSum = p.lon;
      clusterCount = 1;
      current = {
        id: `stop-0`,
        lat: p.lat,
        lon: p.lon,
        startTime: p.ts,
        endTime: p.ts,
        durationMs: 0,
        zone: p.zone ?? null,
        address: null,
        pointCount: 1,
      };
      continue;
    }

    const sameZone = Boolean(current.zone && p.zone && current.zone === p.zone);
    const dist = haversineMeters(current.lat, current.lon, p.lat, p.lon);
    if (sameZone || dist <= 120) {
      clusterLatSum += p.lat;
      clusterLonSum += p.lon;
      clusterCount += 1;
      current.lat = clusterLatSum / clusterCount;
      current.lon = clusterLonSum / clusterCount;
      current.endTime = p.ts;
      current.durationMs = Math.max(0, current.endTime - current.startTime);
      current.pointCount = clusterCount;
      if (!current.zone && p.zone) current.zone = p.zone;
    } else {
      stops.push(current);
      clusterLatSum = p.lat;
      clusterLonSum = p.lon;
      clusterCount = 1;
      current = {
        id: `stop-${stops.length}`,
        lat: p.lat,
        lon: p.lon,
        startTime: p.ts,
        endTime: p.ts,
        durationMs: 0,
        zone: p.zone ?? null,
        address: null,
        pointCount: 1,
      };
    }
  }
  if (current) stops.push(current);

  return { trailPoints, stops, rawCount: rawStates.length };
}

const geocodeMemCache = new Map<string, string>();
const GEOCODE_STORAGE_PREFIX = 'm3e_find_geo_v1:';

export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const mem = geocodeMemCache.get(key);
  if (mem) return mem;

  try {
    const stored = typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem(GEOCODE_STORAGE_PREFIX + key)
      : null;
    if (stored) {
      geocodeMemCache.set(key, stored);
      return stored;
    }
  } catch {
    // Ignore storage restrictions
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      String(lat),
    )}&lon=${encodeURIComponent(String(lon))}&zoom=17&addressdetails=1`;
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      display_name?: string;
      address?: Record<string, string | undefined>;
    };
    const a = data.address;
    let label = '';
    if (a) {
      const street = [a.road || a.pedestrian || a.neighbourhood, a.house_number]
        .filter(Boolean)
        .join(' ');
      const city = a.city || a.town || a.village || a.municipality || '';
      label = [street, city].filter(Boolean).join(', ');
    }
    if (!label && data.display_name) {
      label = data.display_name.split(',').slice(0, 2).join(',').trim();
    }
    if (!label) return null;
    geocodeMemCache.set(key, label);
    try {
      sessionStorage?.setItem(GEOCODE_STORAGE_PREFIX + key, label);
    } catch {
      // Ignore quota errors
    }
    return label;
  } catch {
    return null;
  }
}

export function formatStopDuration(ms: number, locale: 'it' | 'en'): string {
  const mins = Math.round(ms / 60000);
  if (mins < 1) return locale === 'it' ? '< 1 min' : '< 1 min';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}
