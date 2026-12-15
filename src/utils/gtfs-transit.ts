import type { HassEntity, HomeAssistant, M3ETransitTripConfig } from '../types/home-assistant';

export interface GtfsParsedStop {
  id: string;
  name: string;
  seq?: number;
  lat: number;
  lon: number;
  timeSec: number | null;
  noBoard: boolean;
  noAlight: boolean;
}

export interface GtfsParsedRoute {
  key: string;
  url: string;
  line: string;
  coords: Array<[number, number]>; // [lat, lon]
  stops: GtfsParsedStop[];
}

export interface GtfsParsedVehicle {
  id: string;
  label: string;
  line: string;
  tripId?: string;
  lat: number;
  lon: number;
  bearing?: number;
  speed?: number;
  timestamp?: string;
  estimated?: boolean;
}

export interface GtfsLegStopTiming {
  scheduled?: string;
  expected?: string;
  skipped?: boolean;
  pickup_type?: number;
  drop_off_type?: number;
  sequence?: number;
}

export interface GtfsParsedLeg {
  trips: Record<string, { stops?: Record<string, GtfsLegStopTiming> }>;
  names: Map<string, string>;
}

export interface GtfsSensorUrls {
  routeUrl: string | null;
  positionsUrl: string | null;
  estimatedPositionsUrls?: string[];
  legUrl: string | null;
  routeKey: string;
  lineHint: string;
}

export interface TripRideStop {
  name: string;
  key: string;
  board: boolean;
  alight: boolean;
}

export interface TripRide {
  entity: string;
  stops: TripRideStop[];
}

export interface PlannedLeg {
  entity: string;
  getOn: string | null;
  getOff: string | null;
}

export interface PlannedWay {
  name: string | null;
  legs: PlannedLeg[];
  destColor: string | null;
  planned: true;
}

const EMPTY_STRINGS = new Set(['none', 'null', 'unknown', 'no info', '-', '—', 'n/a']);

/** Clean an attribute string, treating HA/GTFS sentinel placeholders as empty. */
export function cleanGtfsStr(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  const s = String(raw).trim();
  if (!s || EMPTY_STRINGS.has(s.toLowerCase())) return '';
  return s;
}

/** Exact gtfs2-live-card filename sanitization for `/local/gtfs2/<route>_<dir>.json`. */
export function safeFilePart(v: unknown): string {
  return String(v ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/\.\.+/g, '_');
}

export function isGtfsTripSensor(id: string, ent?: HassEntity): boolean {
  const attrs = ent?.attributes;
  if (!id.startsWith('sensor.') || !attrs) return false;
  return (
    ('origin_station_stop_id' in attrs || 'next_departures' in attrs) &&
    !('device_tracker_id' in attrs)
  );
}

export function isGtfsLocalStopSensor(id: string, ent?: HassEntity): boolean {
  const attrs = ent?.attributes;
  if (!id.startsWith('sensor.') || !attrs) return false;
  return 'device_tracker_id' in attrs && Array.isArray(attrs.next_departures_lines);
}

export function isAnyGtfsSensor(id: string, ent?: HassEntity): boolean {
  return (
    isGtfsTripSensor(id, ent) ||
    isGtfsLocalStopSensor(id, ent) ||
    (id.startsWith('sensor.') && id.toLowerCase().includes('gtfs'))
  );
}

function buildEstimatedUrls(baseUrl: string | null, explicitFile?: string): string[] {
  if (explicitFile) {
    return [`/local/gtfs2/${explicitFile}`];
  }
  if (!baseUrl || !baseUrl.endsWith('.json') || baseUrl.endsWith('estimated.json')) {
    return [];
  }
  const prefix = baseUrl.replace(/_route\.json$/, '').replace(/\.json$/, '');
  return [`${prefix}_estimated.json`, `${prefix}estimated.json`];
}

/**
 * Derive `/local/gtfs2/` GeoJSON URLs directly from `vingerha/gtfs2` sensor attributes,
 * matching `gtfs2-live-card` conventions with support for `local_stop` multi-route sensors.
 */
export function resolveGtfsSensorUrls(
  hass: HomeAssistant | undefined,
  entityId: string,
  override?: { positions_url?: string; route_url?: string },
): GtfsSensorUrls[] {
  const at = (hass?.states?.[entityId]?.attributes ?? {}) as Record<string, unknown>;
  const ovPos = cleanGtfsStr(override?.positions_url);
  const ovRoute = cleanGtfsStr(override?.route_url);

  if (isGtfsLocalStopSensor(entityId, hass?.states?.[entityId])) {
    const out: GtfsSensorUrls[] = [];
    const seen = new Set<string>();
    if (ovPos || ovRoute) {
      const ovRouteUrl = ovRoute || (ovPos ? ovPos.replace(/\.json$/, '_route.json') : null);
      const ovPosUrl = ovPos || null;
      out.push({
        routeUrl: ovRouteUrl,
        positionsUrl: ovPosUrl,
        estimatedPositionsUrls: buildEstimatedUrls(ovPosUrl || ovRouteUrl),
        legUrl: null,
        routeKey: entityId,
        lineHint: '',
      });
    }
    const rows = Array.isArray(at.next_departures_lines) ? at.next_departures_lines : [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const r = row as Record<string, unknown>;
      const route = cleanGtfsStr(r.route_short_name ?? r.route ?? r.route_id);
      const dir = r.direction_id !== undefined && r.direction_id !== null ? cleanGtfsStr(r.direction_id) : '';
      if (!route || dir === '') continue;
      const routeKey = `${route}:${dir}`;
      if (seen.has(routeKey)) continue;
      seen.add(routeKey);
      const positionsUrl = `/local/gtfs2/${safeFilePart(route)}_${safeFilePart(dir)}.json`;
      const routeUrl = `/local/gtfs2/${safeFilePart(route)}_${safeFilePart(dir)}_route.json`;
      out.push({
        routeUrl,
        positionsUrl,
        estimatedPositionsUrls: buildEstimatedUrls(positionsUrl || routeUrl),
        legUrl: null,
        routeKey,
        lineHint: route,
      });
    }
    return out;
  }

  const rfile = cleanGtfsStr(at.route_geojson_file);
  const pfile = cleanGtfsStr(at.vehicle_positions_file);
  const efile = cleanGtfsStr(at.estimated_vehicle_positions_file);
  const lfile = cleanGtfsStr(at.leg_geojson_file);
  const rid = cleanGtfsStr(at.route_route_id ?? at.route_id);
  const dir = cleanGtfsStr(at.trip_direction_id ?? at.direction_id);
  const lineHint = cleanGtfsStr(at.route_route_short_name ?? at.route_short_name ?? rid);

  let positionsUrl: string | null = ovPos || null;
  if (!positionsUrl) {
    if (pfile) positionsUrl = `/local/gtfs2/${pfile}`;
    else if (!rfile && rid && dir !== '') {
      positionsUrl = `/local/gtfs2/${safeFilePart(rid)}_${safeFilePart(dir)}.json`;
    }
  }

  let routeUrl: string | null = ovRoute || null;
  if (!routeUrl) {
    if (rfile) routeUrl = `/local/gtfs2/${rfile}`;
    else if (pfile) routeUrl = `/local/gtfs2/${pfile.replace(/\.json$/, '_route.json')}`;
    else if (rid && dir !== '') {
      routeUrl = `/local/gtfs2/${safeFilePart(rid)}_${safeFilePart(dir)}_route.json`;
    } else if (ovPos) {
      routeUrl = ovPos.replace(/\.json$/, '_route.json');
    }
  }

  const estimatedPositionsUrls = buildEstimatedUrls(positionsUrl || routeUrl, efile);
  const legUrl = lfile ? `/local/gtfs2/${lfile}` : null;
  const routeKey = lineHint && dir !== '' ? `${lineHint}:${dir}` : entityId;

  if (!routeUrl && !positionsUrl && !legUrl && estimatedPositionsUrls.length === 0) return [];
  return [{ routeUrl, positionsUrl, estimatedPositionsUrls, legUrl, routeKey, lineHint }];
}

interface SharedJsonCacheEntry {
  at: number;
  ok: boolean;
  data: unknown | null;
  pending?: Promise<unknown | null>;
}

const SHARED_JSON_CACHE = new Map<string, SharedJsonCacheEntry>();

/** Shared JSON fetch cache across card & editor; returns null cleanly on 404/network errors. */
export async function fetchGtfsJsonShared<T = unknown>(
  url: string,
  maxAgeMs = 60000,
): Promise<T | null> {
  if (!url) return null;
  const now = Date.now();
  const hit = SHARED_JSON_CACHE.get(url);
  if (hit?.pending) {
    return (await hit.pending) as T | null;
  }
  const ttl = hit?.ok ? maxAgeMs : Math.min(maxAgeMs, 60000);
  if (hit && now - hit.at < ttl) {
    return hit.data as T | null;
  }

  const pending = (async () => {
    try {
      const sep = url.includes('?') ? '&' : '?';
      const fetchUrl = maxAgeMs <= 30000 ? `${url}${sep}_t=${now}` : url;
      const res = await fetch(fetchUrl, maxAgeMs <= 30000 ? { cache: 'no-store' } : undefined);
      if (!res.ok) {
        SHARED_JSON_CACHE.set(url, { at: Date.now(), ok: false, data: null });
        return null;
      }
      const data = await res.json();
      SHARED_JSON_CACHE.set(url, { at: Date.now(), ok: true, data });
      return data;
    } catch {
      SHARED_JSON_CACHE.set(url, { at: Date.now(), ok: false, data: null });
      return null;
    }
  })();

  SHARED_JSON_CACHE.set(url, {
    at: hit?.at ?? now,
    ok: hit?.ok ?? false,
    data: hit?.data ?? null,
    pending,
  });

  return (await pending) as T | null;
}

/** Parse GTFS clock `"HH:MM:SS"` (including `>= 24:00` after midnight) to seconds since midnight. */
export function gtfsSecs(v: unknown): number | null {
  if (v === undefined || v === null) return null;
  const m = String(v).trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] || 0) : null;
}

export function parseRouteGeoJson(
  gj: unknown,
  key: string,
  url: string,
  lineHint: string,
): GtfsParsedRoute | null {
  if (!gj || typeof gj !== 'object') return null;
  const features = (gj as { features?: Array<Record<string, unknown>> }).features;
  if (!Array.isArray(features)) return null;

  let detectedLine = lineHint;
  const lineFeatures = features.filter(
    (f) => (f.geometry as { type?: string } | undefined)?.type === 'LineString',
  );
  const pointFeatures = features.filter(
    (f) => (f.geometry as { type?: string } | undefined)?.type === 'Point',
  );

  const stops: GtfsParsedStop[] = pointFeatures
    .slice()
    .sort((a, b) => {
      const pa = (a.properties as Record<string, unknown> | undefined) ?? {};
      const pb = (b.properties as Record<string, unknown> | undefined) ?? {};
      return Number(pa.stop_sequence ?? 0) - Number(pb.stop_sequence ?? 0);
    })
    .map((f): GtfsParsedStop | null => {
      const p = (f.properties as Record<string, unknown> | undefined) ?? {};
      if (!detectedLine) {
        detectedLine = cleanGtfsStr(p.route_short_name ?? p.route_id ?? p.line);
      }
      const coords = (f.geometry as { coordinates?: unknown } | undefined)?.coordinates;
      if (!Array.isArray(coords) || coords.length < 2) return null;
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      const name = cleanGtfsStr(p.stop_name ?? p.name ?? p.title);
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const seqNum = Number(p.stop_sequence);
      return {
        id: cleanGtfsStr(p.stop_id),
        name,
        seq: Number.isFinite(seqNum) ? seqNum : undefined,
        lat,
        lon,
        timeSec: gtfsSecs(p.departure_time),
        noBoard: p.boards === false,
        noAlight: p.alights === false,
      };
    })
    .filter((s): s is GtfsParsedStop => s !== null);

  let coords: Array<[number, number]> = [];
  const primaryLine = lineFeatures[0];
  const rawCoords = (primaryLine?.geometry as { coordinates?: unknown } | undefined)?.coordinates;
  if (Array.isArray(rawCoords) && rawCoords.length >= 2) {
    const lp = (primaryLine?.properties as Record<string, unknown> | undefined) ?? {};
    if (!detectedLine) {
      detectedLine = cleanGtfsStr(lp.route_short_name ?? lp.route_id ?? lp.line);
    }
    coords = rawCoords
      .filter((pt): pt is number[] => Array.isArray(pt) && pt.length >= 2)
      .map((pt) => [Number(pt[1]), Number(pt[0])] as [number, number])
      .filter(([lat, lon]) => Number.isFinite(lat) && Number.isFinite(lon));
  } else if (stops.length >= 2) {
    // Newer gtfs2 exports may omit LineString; rebuild polyline from ordered stops
    coords = stops.map((s) => [s.lat, s.lon]);
  }

  if (coords.length === 0 && stops.length === 0) return null;
  return { key, url, line: detectedLine, coords, stops };
}

export function parsePositionsGeoJson(
  gj: unknown,
  lineHint = '',
  estimated = false,
): GtfsParsedVehicle[] {
  if (!gj || typeof gj !== 'object') return [];
  const features = (gj as { features?: Array<Record<string, unknown>> }).features;
  if (!Array.isArray(features)) return [];

  const out: GtfsParsedVehicle[] = [];
  for (const f of features) {
    const geom = f.geometry as { type?: string; coordinates?: unknown } | undefined;
    if (geom?.type !== 'Point' || !Array.isArray(geom.coordinates) || geom.coordinates.length < 2) {
      continue;
    }
    const lon = Number(geom.coordinates[0]);
    const lat = Number(geom.coordinates[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const p = (f.properties as Record<string, unknown> | undefined) ?? {};
    const label =
      cleanGtfsStr(p.vehicle_label ?? p.label ?? p.vehicle_id ?? p.matricola ?? p.id) || 'Bus';
    const id = cleanGtfsStr(p.vehicle_id ?? p.id ?? label) || `${lat},${lon}`;
    const line =
      cleanGtfsStr(p.route_short_name ?? p.route_id ?? p.route ?? p.line) || lineHint;
    const bearing = typeof p.bearing === 'number' && Number.isFinite(p.bearing) ? p.bearing : undefined;
    const speed = typeof p.speed === 'number' && Number.isFinite(p.speed) ? p.speed : undefined;
    out.push({
      id,
      label,
      line,
      tripId: cleanGtfsStr(p.trip_id) || undefined,
      lat,
      lon,
      bearing,
      speed,
      timestamp: cleanGtfsStr(p.timestamp) || undefined,
      estimated: estimated || Boolean(p.estimated || p.is_estimated),
    });
  }
  return out;
}

export function parseLegGeoJson(gj: unknown): GtfsParsedLeg | null {
  if (!gj || typeof gj !== 'object') return null;
  const doc = gj as {
    trips?: Record<string, { stops?: Record<string, GtfsLegStopTiming> }>;
    features?: Array<{ properties?: Record<string, unknown> }>;
    stops?: Record<string, { name?: string }>;
  };
  const trips = doc.trips && typeof doc.trips === 'object' ? doc.trips : {};
  const names = new Map<string, string>();
  for (const f of doc.features ?? []) {
    const p = f?.properties;
    if (!p?.stop_id) continue;
    names.set(String(p.stop_id), cleanGtfsStr(p.stop_name).toLowerCase());
  }
  for (const [id, v] of Object.entries(doc.stops ?? {})) {
    names.set(String(id), cleanGtfsStr(v?.name ?? id).toLowerCase());
  }
  if (!Object.keys(trips).length && !names.size) return null;
  return { trips, names };
}

export function placeKey(v: unknown): string {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findStopIdx(
  stops: GtfsParsedStop[],
  seq?: unknown,
  id?: string,
  name?: string,
  from = 0,
): number {
  const sid = id ? String(id).trim() : '';
  const lname = name ? String(name).trim().toLowerCase() : '';
  const nm = (s: GtfsParsedStop) => (s.name || '').trim().toLowerCase();
  const tests: Array<((s: GtfsParsedStop) => boolean) | null> = [
    seq !== undefined && seq !== null && seq !== '' && Number.isFinite(Number(seq))
      ? (s) => s.seq !== undefined && Number(s.seq) === Number(seq)
      : null,
    sid ? (s) => s.id === sid : null,
    sid ? (s) => Boolean(s.id && (s.id.includes(sid) || sid.includes(s.id))) : null,
    lname ? (s) => nm(s) === lname : null,
    lname ? (s) => Boolean(nm(s).includes(lname) || (nm(s) && lname.includes(nm(s)))) : null,
  ];
  for (const test of tests) {
    if (!test) continue;
    for (let i = Math.max(0, from); i < stops.length; i++) {
      if (test(stops[i])) return i;
    }
  }
  return -1;
}

/**
 * Slice a parsed route's stops between a sensor's origin and destination,
 * handling circular/loop lines (`origin === destination`) via `from = oi + 1`.
 */
export function sliceRouteStops(
  route: GtfsParsedRoute | undefined,
  attrs: Record<string, unknown>,
): GtfsParsedStop[] {
  if (!route?.stops?.length) return [];
  const stops = route.stops;
  const oid = cleanGtfsStr(attrs.origin_station_stop_id).split(': ')[0];
  const oname = cleanGtfsStr(
    attrs.origin_station_stop_name ?? attrs.origin_stop_name ?? attrs.stop_name,
  );
  const oseq = attrs.origin_stop_sequence ?? attrs.origin_station_stop_sequence;

  const did = cleanGtfsStr(attrs.destination_station_stop_id).split(': ')[0];
  const dname = cleanGtfsStr(attrs.destination_station_stop_name ?? attrs.destination_stop_name);
  const dseq = attrs.destination_stop_sequence ?? attrs.destination_station_stop_sequence;

  // For local_stop sensors without destination, start from the local stop to the end
  if (!did && !dname && (oid || oname)) {
    const oi = findStopIdx(stops, undefined, oid, oname, 0);
    return oi >= 0 ? stops.slice(oi) : stops;
  }

  let oi = findStopIdx(stops, oseq, oid, oname, 0);
  if (oi < 0) oi = 0;

  let di = findStopIdx(stops, dseq, did, dname, oi + 1);
  if (di < 0) di = stops.length - 1;

  if (di <= oi) return stops;
  return stops.slice(oi, di + 1);
}

export function placeResolver(
  places?: Record<string, string[]>,
): (name: string) => { key: string; name: string } {
  const pmap = new Map<string, { key: string; name: string }>();
  if (places && typeof places === 'object' && !Array.isArray(places)) {
    for (const [name, stops] of Object.entries(places)) {
      const at = { key: `p:${placeKey(name)}`, name: String(name) };
      for (const st of [name, ...(Array.isArray(stops) ? stops : [stops])]) {
        const k = placeKey(st);
        if (k && !pmap.has(k)) pmap.set(k, at);
      }
    }
  }
  return (n: string) => pmap.get(placeKey(n)) || { key: placeKey(n), name: n };
}

/**
 * Port of `gtfs2-live-card` `planTrips`: searches bidirectional ways across
 * all sensors' sliced stops, supporting intermediate boarding/alighting and transfers.
 */
export function planTrips(
  rawTrips: Array<[string, string] | M3ETransitTripConfig>,
  rides: TripRide[],
  placeOf: (name: string) => { key: string; name: string },
  maxChanges = 3,
): PlannedWay[] {
  const boardAt = new Map<string, Array<{ r: TripRide; i: number }>>();
  for (const r of rides) {
    r.stops.forEach((st, i) => {
      if (i === r.stops.length - 1 || !st.board || !st.key) return;
      const list = boardAt.get(st.key) ?? [];
      list.push({ r, i });
      boardAt.set(st.key, list);
    });
  }

  const goesOn = (ride: { r: TripRide; i: number; j: number }, key: string) =>
    ride.r.stops.slice(ride.j + 1).some((st) => st.key === key);

  const ways = (fromKey: string, toKey: string) => {
    const found: Array<Array<{ r: TripRide; i: number; j: number }>> = [];
    const walk = (
      key: string,
      path: Array<{ r: TripRide; i: number; j: number }>,
      seen: Set<string>,
      used: Set<string>,
    ) => {
      for (const { r, i } of boardAt.get(key) || []) {
        if (used.has(r.entity)) continue;
        if (r.stops.slice(0, i).some((st) => seen.has(st.key))) continue;
        const prev = path[path.length - 1];
        const shared = new Set(
          prev ? prev.r.stops.slice(prev.i + 1, prev.j + 1).map((st) => st.key) : [],
        );
        const passed = new Set(seen);
        for (let j = i + 1; j < r.stops.length; j++) {
          const st = r.stops[j];
          if (!st.key) break;
          if (passed.has(st.key)) {
            if (shared.has(st.key)) continue;
            break;
          }
          passed.add(st.key);
          if (!st.alight) continue;
          if (prev && goesOn(prev, st.key)) continue;
          const next = [...path, { r, i, j }];
          if (st.key === toKey) {
            found.push(next);
            break;
          }
          if (next.length <= maxChanges) {
            walk(st.key, next, new Set(passed), new Set([...used, r.entity]));
          }
        }
      }
    };
    walk(fromKey, [], new Set([fromKey]), new Set());
    return found;
  };

  const out: PlannedWay[] = [];
  const sig = new Set<string>();

  for (const raw of rawTrips) {
    const t: M3ETransitTripConfig = Array.isArray(raw)
      ? { from: raw[0] ?? '', to: raw[1] ?? '' }
      : raw;
    if (!t?.from || !t?.to) continue;
    const a = placeOf(t.from).key;
    const b = placeOf(t.to).key;
    if (!a || !b || a === b) continue;
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as Array<[string, string]>) {
      for (const way of ways(from, to)) {
        const legs: PlannedLeg[] = way.map(({ r, i, j }) => ({
          entity: r.entity,
          getOn: i === 0 ? null : r.stops[i].name,
          getOff: j === r.stops.length - 1 ? null : r.stops[j].name,
        }));
        const k = legs.map((l) => `${l.entity}|${l.getOn}|${l.getOff}`).join('>');
        if (sig.has(k)) continue;
        sig.add(k);
        out.push({
          name: cleanGtfsStr(t.name) || null,
          legs,
          destColor: cleanGtfsStr(t.destination_color) || null,
          planned: true,
        });
      }
    }
  }

  return out;
}

/** Official Home Assistant `ui_color` palette mapped to Material hex values. */
export const HA_UI_COLORS: Record<string, string> = {
  red: '#f44336',
  pink: '#e91e63',
  purple: '#9c27b0',
  'deep-purple': '#673ab7',
  indigo: '#3f51b5',
  blue: '#2196f3',
  'light-blue': '#03a9f4',
  cyan: '#00bcd4',
  teal: '#009688',
  green: '#4caf50',
  'light-green': '#8bc34a',
  lime: '#cddc39',
  yellow: '#ffeb3b',
  amber: '#ffc107',
  orange: '#ff9800',
  'deep-orange': '#ff5722',
  brown: '#795548',
  grey: '#9e9e9e',
  'blue-grey': '#607d8b',
  black: '#111315',
  white: '#ffffff',
  disabled: '#bdbdbd',
};

export function contrastTextHex(hexBg: string): string {
  const c = hexBg.replace('#', '');
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 150 ? '#111315' : '#FFFFFF';
}

/**
 * Resolve a `#RRGGBB` hex string, `[r, g, b]` array, or HA `ui_color` name
 * into CSS `{ bg, fg, hex }`.
 */
export function resolveHaColor(
  raw?: string | number[] | null,
): { bg: string; fg: string; hex?: string } | null {
  if (!raw) return null;
  if (Array.isArray(raw) && raw.length >= 3) {
    const hex = `#${raw
      .slice(0, 3)
      .map((n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0'))
      .join('')}`;
    return { bg: hex, fg: contrastTextHex(hex), hex };
  }
  const s = String(raw).trim();
  if (!s || s.toLowerCase() === 'none') return null;

  const low = s.toLowerCase();
  if (low === 'primary') {
    return { bg: 'var(--md-sys-color-primary)', fg: 'var(--md-sys-color-on-primary)' };
  }
  if (low === 'accent') {
    return { bg: 'var(--md-sys-color-tertiary)', fg: 'var(--md-sys-color-on-tertiary)' };
  }
  const mappedHex = HA_UI_COLORS[low];
  if (mappedHex) {
    return { bg: mappedHex, fg: contrastTextHex(mappedHex), hex: mappedHex };
  }
  const cleanHex = s.replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleanHex)) {
    const hex = `#${cleanHex}`;
    return { bg: hex, fg: contrastTextHex(hex), hex };
  }
  return null;
}
