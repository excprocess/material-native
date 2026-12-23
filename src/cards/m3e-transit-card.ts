import { LitElement, html, css, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { triggerHaptic } from '../utils/haptics';
import { styleMap } from 'lit/directives/style-map.js';
import type {
  HassEntity,
  HomeAssistant,
  M3ETransitCardConfig,
  M3ETransitLineEntry,
  M3ETransitStopEntry,
} from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import {
  openModalDialog,
  closeModalDialog,
  forceCloseDialog,
  handoffToNativeDialog,
} from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import '../components/m3e-loading-indicator';
import {
  cleanGtfsStr,
  fetchGtfsJsonShared,
  findStopIdx,
  isAnyGtfsSensor,
  isGtfsLocalStopSensor,
  parseLegGeoJson,
  parsePositionsGeoJson,
  parseRouteGeoJson,
  placeKey,
  placeResolver,
  planTrips,
  resolveGtfsSensorUrls,
  sliceRouteStops,
  type GtfsParsedLeg,
  type GtfsParsedRoute,
  type GtfsParsedVehicle,
  type TripRide,
} from '../utils/gtfs-transit';
import { buildM3BadgeTonalPalette } from '../utils/m3-color-harmony';

interface GtfsStopPoint {
  name: string;
  stopId?: string;
  lat?: number;
  lon?: number;
  time?: string;
  sequence?: number;
  isUserOrigin?: boolean;
  isUserDest?: boolean;
}

interface GtfsDepartureRaw {
  trip_id?: string;
  vehicle_id?: string | number;
  vehicle_label?: string | number;
  vehicle?: string | number;
  bus_id?: string | number;
  matricola?: string | number;
  route_short_name?: string;
  route_id?: string;
  route?: string;
  route_color?: string;
  route_text_color?: string;
  route_type?: number | string;
  headsign?: string;
  trip_headsign?: string;
  destination?: string;
  origin_stop?: string;
  origin_stop_name?: string;
  stop_name?: string;
  destination_stop?: string;
  destination_stop_name?: string;
  departure?: string;
  departure_datetime?: string;
  departure_time?: string;
  departure_realtime?: string;
  departure_realtime_datetime?: string;
  scheduled_time?: string;
  arrival?: string;
  arrival_time?: string;
  arrival_realtime?: string;
  duration_min?: number;
  delay?: number;
  delay_rt?: number;
  delay_realtime?: number;
  delay_minutes?: number;
  minutes?: number;
  real_time?: boolean;
  is_realtime?: boolean;
  cancelled?: boolean;
  not_stopping?: boolean;
  no_boarding?: boolean;
  no_alighting?: boolean;
  short_turn_stop?: string;
  alerts?: Array<string | { text?: string; header_text?: string; cause?: string }>;
  occupancy_status?: string | number;
  icon?: string;
  stops_count?: number;
  stop_id?: string;
  origin_lat?: number;
  origin_lon?: number;
  dest_lat?: number;
  dest_lon?: number;
  stops?: GtfsStopPoint[];
}

interface TransitLineMeta {
  entityId: string;
  routeKey: string;
  line: string;
  bg: string;
  fg: string;
  modeIcon: string;
  restingLabel?: string;
  hasAlert: boolean;
  alertText?: string;
  quietSource: boolean;
  stopName?: string;
  destName?: string;
  originLat?: number;
  originLon?: number;
  destLat?: number;
  destLon?: number;
  stopsCount?: number;
  positionsUrl?: string;
  routeUrl?: string;
}

interface NormalizedDeparture {
  id: string;
  entityId: string;
  tripId?: string;
  vehicleLabel?: string;
  line: string;
  lineBg: string;
  lineFg: string;
  modeIcon: string;
  origin: string;
  headsign: string;
  minutes: number;
  departureClock: string;
  scheduledClock: string;
  arrivalClock?: string;
  durationMin?: number;
  statusKind: 'on_time' | 'early' | 'delayed' | 'scheduled' | 'cancelled' | 'not_stopping';
  deltaMin: number; // positive magnitude in minutes
  signedDeltaMin: number; // negative = early, positive = delayed
  shortTurnStop?: string;
  alertText?: string;
  isRealtime: boolean;
  occupancyLevel: 0 | 1 | 2 | 3;
  stopsCount?: number;
  userOriginIdx?: number;
  userDestIdx?: number;
  originLat?: number;
  originLon?: number;
  destLat?: number;
  destLon?: number;
  stops: GtfsStopPoint[];
}

interface NormalizedJourney {
  id: string;
  name: string;
  from: string;
  to: string;
  legs: Array<{
    line: string;
    lineBg: string;
    lineFg: string;
    modeIcon: string;
    fromStop: string;
    toStop: string;
    departClock: string;
    scheduledClock: string;
    arriveClock: string;
    isRealtime: boolean;
    signedDeltaMin: number;
    vehicleLabel?: string;
    notStopping?: boolean;
    stopsCount?: number;
    stops: GtfsStopPoint[];
    walkMinAfter?: number;
    waitMinAfter?: number;
  }>;
  minutesUntilDepart: number;
  totalDurationMin: number;
  statusKind: 'on_time' | 'early' | 'delayed' | 'scheduled';
  deltaMin: number;
  entityId: string;
}

function getModeIcon(routeType?: number | string, fallbackIcon?: string): string {
  if (typeof routeType === 'string') {
    const s = routeType.trim().toLowerCase();
    if (s.includes('tram') || s.includes('light')) return 'mdi:tram';
    if (s.includes('subway') || s.includes('metro')) return 'mdi:subway-variant';
    if (s.includes('rail') || s.includes('train')) return 'mdi:train';
    if (s.includes('ferry') || s.includes('boat')) return 'mdi:ferry';
    if (s.includes('bus')) return 'mdi:bus';
  }
  switch (Number(routeType)) {
    case 0:
      return 'mdi:tram';
    case 1:
      return 'mdi:subway-variant';
    case 2:
      return 'mdi:train';
    case 4:
      return 'mdi:ferry';
    default:
      if (fallbackIcon && fallbackIcon.startsWith('mdi:')) return fallbackIcon;
      return 'mdi:bus';
  }
}

function parseTimestampMs(raw?: string, nowMs = Date.now()): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{1,2}:\d{2}/.test(s)) {
    const normalized = s.includes('T') ? s : s.replace(' ', 'T');
    const ms = Date.parse(normalized);
    if (!Number.isNaN(ms)) return ms;
  }

  const m = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([AaPp][Mm]))?$/);
  if (m) {
    let hh = Number(m[1]);
    const mm = Number(m[2]);
    const ss = Number(m[3] || 0);
    const ampm = m[4]?.toLowerCase();
    if (ampm === 'am' && hh === 12) hh = 0;
    else if (ampm === 'pm' && hh < 12) hh += 12;
    const target = new Date(nowMs);
    target.setHours(hh, mm, ss, 0);
    const diffMin = (target.getTime() - nowMs) / 60000;
    if (diffMin < -720) target.setDate(target.getDate() + 1);
    else if (diffMin > 720) target.setDate(target.getDate() - 1);
    return target.getTime();
  }

  return null;
}

function formatClock(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{1,2}:\d{2}/.test(s)) {
    const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  }
  const m = s.match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '';
}

function parseOccupancy(raw?: string | number): 0 | 1 | 2 | 3 {
  if (raw === undefined || raw === null) return 0;
  const s = String(raw).toUpperCase();
  if (s.includes('EMPTY') || s.includes('MANY') || raw === 0 || raw === 1) return 1;
  if (s.includes('FEW') || raw === 2) return 2;
  if (s.includes('STANDING') || s.includes('CRUSHED') || s.includes('FULL') || Number(raw) >= 3) {
    return 3;
  }
  return 0;
}

function normalizePlaceName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

function toFiniteCoord(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  const n = Number(val);
  return Number.isFinite(n) && Math.abs(n) > 0.0001 ? n : undefined;
}

interface HaMapPathPoint {
  point: [number, number];
  timestamp: Date;
}

interface HaMapPaths {
  points: HaMapPathPoint[];
  color?: string;
  name?: string;
  gradualOpacity?: number;
}

interface HaMapEditableLocation {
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

interface HaMapElement extends HTMLElement {
  hass?: HomeAssistant;
  entities?: string[];
  paths?: HaMapPaths[];
  editableLocations?: HaMapEditableLocation[];
  autoFit?: boolean;
  fitZones?: boolean;
  clusterMarkers?: boolean;
  themeMode?: 'auto' | 'light' | 'dark';
  darkMode?: boolean;
  interactiveZones?: boolean;
  fitBounds?: (
    pts: Array<[number, number]>,
    opts?: { zoom?: number; pad?: number; fly?: boolean },
  ) => void;
  fitMap?: (opts?: { zoom?: number; pad?: number }) => void;
}

const MAX_TRANSIT_STOPS = 5;

interface TransitStopGroup {
  key: string;
  entityId: string;
  title: string;
  subtitle: string;
  unavailable: boolean;
  departures: NormalizedDeparture[];
  collapsed: boolean;
}

@customElement('m3e-transit-card')
export class M3eTransitCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETransitCardConfig;
  @state() private _nowMs = Date.now();

  // Header & filtering state
  @state() private _viewMode: 'stops' | 'journeys' = 'journeys';
  @state() private _selectedLine: string | null = null;
  @state() private _selectedTripKey: string | null = null;
  @state() private _showPrevious = false;
  @state() private _stopCollapsed: Record<string, boolean> = {};

  // Modal Bottom Sheet state
  @state() private _popupOpen = false;
  @state() private _isClosing = false;
  @state() private _sheetMode: 'departure' | 'journey' | 'map' = 'departure';
  @state() private _activeDep: NormalizedDeparture | null = null;
  @state() private _activeDepId: string | null = null;
  @state() private _activeJourney: NormalizedJourney | null = null;
  @state() private _refreshState: 'idle' | 'loading' | 'done' | 'error' = 'idle';

  // Native HA Map & Live Data state
  @state() private _haMapReady = false;
  @state() private _mapFocusLine: string | null = null;
  @state() private _mapSelection: { kind: 'stop' | 'vehicle'; title: string; subtitle: string } | null = null;
  @state() private _liveVehicles: GtfsParsedVehicle[] = [];
  @state() private _routeMap: Map<string, GtfsParsedRoute> = new Map();
  @state() private _legMap: Map<string, GtfsParsedLeg> = new Map();
  @state() private _creepTick = 0;

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;

  private _identityCache = new Map<
    string,
    { line: string; bg: string; fg: string; modeIcon: string }
  >();
  private _clockTimer?: number;
  private _geoTimer?: number;
  private _creepTimer?: number;
  private _refreshResetTimer?: number;
  private _haMapZoomTimer?: number;
  private _gpsAnchorMap = new Map<
    string,
    { lat: number; lon: number; atMs: number; pos: number }
  >();
  private _lastGeoSig = '';
  private _lastRouteFetchAt = 0;
  private _scrolledDepKey: string | null = null;
  private _mapMarkerElCache = new Map<string, HTMLElement>();
  private _mapLocationMeta = new Map<
    string,
    { kind: 'stop' | 'vehicle'; title: string; subtitle: string }
  >();
  private _haMapFitted = false;
  private _latestLineMetas: TransitLineMeta[] = [];

  public setConfig(config: M3ETransitCardConfig): void {
    const entries = this._normalizeEntries(config);
    const stops = this._normalizeStops(config);
    if (!entries.length && !stops.length) {
      throw new Error('Please define at least one GTFS2 sensor in stops, lines or entities');
    }
    this._config = {
      max_departures: 4,
      max_transfer_wait: 120,
      show_duration: true,
      show_previous: false,
      show_map: true,
      mode_icons: true,
      wide: true,
      transparent: false,
      ...config,
    };
    this._showPrevious = Boolean(this._config.show_previous);
    const nextCollapsed: Record<string, boolean> = {};
    stops.forEach((s, idx) => {
      const key = `${s.entity}:${idx}`;
      nextCollapsed[key] =
        key in this._stopCollapsed ? this._stopCollapsed[key] : Boolean(s.collapsed);
    });
    this._stopCollapsed = nextCollapsed;
    if (stops.length > 0 && !entries.length) {
      this._viewMode = 'stops';
    } else if (this._config.trips && this._config.trips.length > 0) {
      this._viewMode = 'journeys';
    } else if (stops.length > 0) {
      this._viewMode = 'stops';
    } else {
      this._viewMode = 'journeys';
    }
  }

  private _normalizeStops(config?: M3ETransitCardConfig): M3ETransitStopEntry[] {
    if (!config) return [];
    if (Array.isArray(config.stops) && config.stops.length > 0) {
      return config.stops
        .map((item) => (typeof item === 'string' ? { entity: item } : item))
        .filter((s) => Boolean(s.entity))
        .slice(0, MAX_TRANSIT_STOPS);
    }
    return [];
  }

  private _resolveStopEntries(): M3ETransitStopEntry[] {
    const explicit = this._normalizeStops(this._config);
    if (explicit.length > 0) return explicit;
    if (!this.hass) return [];
    return this._normalizeEntries(this._config)
      .filter((e) => isGtfsLocalStopSensor(e.entity, this.hass!.states[e.entity]))
      .slice(0, MAX_TRANSIT_STOPS)
      .map((e) => ({ entity: e.entity }));
  }

  private _toggleStopCollapse(key: string, currentCollapsed: boolean): void {
    triggerHaptic('selection');
    this._stopCollapsed = {
      ...this._stopCollapsed,
      [key]: !currentCollapsed,
    };
  }

  private _normalizeEntries(config?: M3ETransitCardConfig): M3ETransitLineEntry[] {
    if (!config) return [];
    if (Array.isArray(config.lines) && config.lines.length) {
      return config.lines
        .map((item) => (typeof item === 'string' ? { entity: item } : item))
        .filter((e) => Boolean(e.entity));
    }
    if (Array.isArray(config.entities) && config.entities.length) {
      return config.entities.filter(Boolean).map((entity) => ({ entity }));
    }
    if (config.entity) {
      return [{ entity: config.entity }];
    }
    return [];
  }

  public getCardSize(): number {
    const rows = this._config?.max_departures ?? 4;
    return Math.ceil((148 + rows * 68) / 50);
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: 4,
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-transit-card-editor');
    return document.createElement('m3e-transit-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3ETransitCardConfig {
    const gtfsSensors = hass
      ? Object.keys(hass.states)
          .filter((id) => isAnyGtfsSensor(id, hass.states[id]))
          .slice(0, 3)
      : [];
    return {
      type: 'custom:m3e-transit-card',
      entities: gtfsSensors.length ? gtfsSensors : ['sensor.gtfs2_stop'],
      max_departures: 4,
      show_duration: true,
      show_map: true,
      mode_icons: true,
      wide: true,
    };
  }

  public static getEntitySuggestion(
    hass: HomeAssistant,
    entityId: string,
  ): { config: M3ETransitCardConfig } | null {
    if (!isAnyGtfsSensor(entityId, hass.states[entityId])) return null;
    return {
      config: {
        type: 'custom:m3e-transit-card',
        entities: [entityId],
        max_departures: 4,
        show_duration: true,
        show_map: true,
        mode_icons: true,
        wide: true,
      },
    };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._clockTimer = window.setInterval(() => {
      this._nowMs = Date.now();
    }, 15000);
    this._geoTimer = window.setInterval(() => {
      void this._fetchGeoJsonFeeds(false);
    }, 30000);
    void this._fetchGeoJsonFeeds(false);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._clockTimer) {
      window.clearInterval(this._clockTimer);
      this._clockTimer = undefined;
    }
    if (this._geoTimer) {
      window.clearInterval(this._geoTimer);
      this._geoTimer = undefined;
    }
    if (this._refreshResetTimer) {
      window.clearTimeout(this._refreshResetTimer);
      this._refreshResetTimer = undefined;
    }
    this._stopCreepTimer();
    this._clearHaMapState();
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this._popupOpen = false;
      this._isClosing = false;
      this._activeDep = null;
      this._activeDepId = null;
      this._activeJourney = null;
      this._scrolledDepKey = null;
    });
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if ((changedProps.has('hass') || changedProps.has('_config')) && this.hass && this._config) {
      const entries: M3ETransitLineEntry[] = [...this._normalizeEntries(this._config)];
    const seenEntities = new Set(entries.map((e) => e.entity));
    for (const s of this._normalizeStops(this._config)) {
      if (s.entity && !seenEntities.has(s.entity)) {
        seenEntities.add(s.entity);
        entries.push({ entity: s.entity });
      }
    }
      const sig = entries
        .map((e) => {
          const urls = resolveGtfsSensorUrls(this.hass, e.entity, {
            positions_url: e.positions_url || this._config?.positions_url,
            route_url: e.route_url || this._config?.route_url,
          });
          return `${e.entity}:${urls.map((u) => `${u.routeUrl ?? ''}|${u.positionsUrl ?? ''}|${u.legUrl ?? ''}`).join(',')}`;
        })
        .join(';');
      if (sig && sig !== this._lastGeoSig) {
        this._lastGeoSig = sig;
        void this._fetchGeoJsonFeeds(true);
      }
    }

    if (this._popupOpen && this._sheetMode === 'map' && this._haMapReady) {
      this._hideHaMapZoomControls();
      if (!this._haMapFitted && this._collectMapPoints(this._latestLineMetas, this._mapFocusLine).length > 0) {
        this._haMapFitted = true;
        window.setTimeout(() => this._fitHaMapBounds(this._mapFocusLine), 120);
      }
    }

    if (this._popupOpen && this._sheetMode === 'departure') {
      const depKey = this._activeDepId || this._activeDep?.id || '';
      if (depKey && this._scrolledDepKey !== depKey) {
        this._scrollToBusPosition(true);
      }
    }
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('_config') ||
      changedProps.has('_nowMs') ||
      changedProps.has('_viewMode') ||
      changedProps.has('_stopCollapsed') ||
      changedProps.has('_selectedLine') ||
      changedProps.has('_selectedTripKey') ||
      changedProps.has('_showPrevious') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_isClosing') ||
      changedProps.has('_sheetMode') ||
      changedProps.has('_activeDep') ||
      changedProps.has('_activeDepId') ||
      changedProps.has('_activeJourney') ||
      changedProps.has('_refreshState') ||
      changedProps.has('_haMapReady') ||
      changedProps.has('_mapFocusLine') ||
      changedProps.has('_mapSelection') ||
      changedProps.has('_liveVehicles') ||
      changedProps.has('_routeMap') ||
      changedProps.has('_legMap') ||
      changedProps.has('_creepTick')
    ) {
      return true;
    }
    if (changedProps.has('hass') && this._config && this.hass && !this._isClosing) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass) return true;
      if (oldHass.language !== this.hass.language) return true;
      if (oldHass.themes?.darkMode !== this.hass.themes?.darkMode) return true;
      const entries: M3ETransitLineEntry[] = [...this._normalizeEntries(this._config)];
    const seenEntities = new Set(entries.map((e) => e.entity));
    for (const s of this._normalizeStops(this._config)) {
      if (s.entity && !seenEntities.has(s.entity)) {
        seenEntities.add(s.entity);
        entries.push({ entity: s.entity });
      }
    }
      const stops = this._normalizeStops(this._config);
      return (
        entries.some((e) => oldHass.states[e.entity] !== this.hass!.states[e.entity]) ||
        stops.some((s) => oldHass.states[s.entity] !== this.hass!.states[s.entity])
      );
    }
    return false;
  }

  private _isItalian(): boolean {
    const lang = this.hass ? getLocale(this.hass) : 'it';
    return lang.toLowerCase().startsWith('it');
  }

  private _resolvePlaceAlias(stopName: string): string {
    if (!this._config?.places || !stopName) return stopName;
    const norm = normalizePlaceName(stopName);
    for (const [place, aliases] of Object.entries(this._config.places)) {
      if (normalizePlaceName(place) === norm) return place;
      if (aliases.some((a) => normalizePlaceName(a) === norm)) return place;
    }
    return stopName;
  }

  private _resolveLineColor(
    line: string,
    entryColor?: string,
    attrColor?: string,
    _attrTextColor?: string,
  ): { bg: string; fg: string } {
    const raw = this._config?.line_colors?.[line] || entryColor || attrColor;
    const isDark = this.hass?.themes?.darkMode !== false;
    const pal = raw ? buildM3BadgeTonalPalette(raw, isDark) : null;
    if (pal) {
      return { bg: pal.accent, fg: pal.onAccent };
    }
    return {
      bg: 'var(--md-sys-color-primary-container)',
      fg: 'var(--md-sys-color-on-primary-container)',
    };
  }

  private async _fetchGeoJsonFeeds(force = false): Promise<void> {
    if (!this._config || !this.hass) return;
    const entries: M3ETransitLineEntry[] = [...this._normalizeEntries(this._config)];
    const seenEntities = new Set(entries.map((e) => e.entity));
    for (const s of this._normalizeStops(this._config)) {
      if (s.entity && !seenEntities.has(s.entity)) {
        seenEntities.add(s.entity);
        entries.push({ entity: s.entity });
      }
    }
    const posTasks = new Map<
      string,
      { lineHint: string; fallbacks: string[]; primaryIsEstimated: boolean }
    >(); // url -> task
    const routeTasks: Array<{ url: string; keys: string[]; lineHint: string }> = [];
    const legTasks: Array<{ url: string; entityId: string }> = [];

    for (const entry of entries) {
      const resolved = resolveGtfsSensorUrls(this.hass, entry.entity, {
        positions_url: entry.positions_url || this._config.positions_url,
        route_url: entry.route_url || this._config.route_url,
      });
      for (const item of resolved) {
        const lineHint = entry.line || item.lineHint;
        const estUrls = item.estimatedPositionsUrls ?? [];
        if (item.positionsUrl) {
          const existing = posTasks.get(item.positionsUrl);
          if (existing) {
            for (const fb of estUrls) {
              if (!existing.fallbacks.includes(fb)) existing.fallbacks.push(fb);
            }
          } else {
            posTasks.set(item.positionsUrl, {
              lineHint,
              fallbacks: [...estUrls],
              primaryIsEstimated: false,
            });
          }
        } else if (estUrls.length > 0 && !posTasks.has(estUrls[0])) {
          posTasks.set(estUrls[0], {
            lineHint,
            fallbacks: estUrls.slice(1),
            primaryIsEstimated: true,
          });
        }
        if (item.routeUrl) {
          const existing = routeTasks.find((t) => t.url === item.routeUrl);
          if (existing) {
            if (!existing.keys.includes(entry.entity)) existing.keys.push(entry.entity);
            if (!existing.keys.includes(item.routeKey)) existing.keys.push(item.routeKey);
          } else {
            routeTasks.push({
              url: item.routeUrl,
              keys: [entry.entity, item.routeKey],
              lineHint: entry.line || item.lineHint,
            });
          }
        }
        if (item.legUrl) {
          legTasks.push({ url: item.legUrl, entityId: entry.entity });
        }
      }
    }

    // 1. Live vehicle positions (30s refresh, fallback to GTFS2 0.6.0 *_estimated.json)
    if (posTasks.size > 0) {
      const allVehicles: GtfsParsedVehicle[] = [];
      const seenVeh = new Set<string>();
      const ttl = force ? 5000 : 25000;
      await Promise.all(
        Array.from(posTasks.entries()).map(async ([url, task]) => {
          const gj = await fetchGtfsJsonShared(url, ttl);
          let parsed = gj ? parsePositionsGeoJson(gj, task.lineHint, task.primaryIsEstimated) : [];
          if (parsed.length === 0 && task.fallbacks.length > 0) {
            for (const fbUrl of task.fallbacks) {
              const fbGj = await fetchGtfsJsonShared(fbUrl, ttl);
              if (!fbGj) continue;
              const fbParsed = parsePositionsGeoJson(fbGj, task.lineHint, true);
              if (fbParsed.length > 0) {
                parsed = fbParsed;
                break;
              }
            }
          }
          for (const v of parsed) {
            const vk = `${v.line}|${v.id}|${v.tripId ?? ''}`;
            if (seenVeh.has(vk)) continue;
            seenVeh.add(vk);
            allVehicles.push(v);
          }
        }),
      );
      this._liveVehicles = allVehicles;
    } else if (this._liveVehicles.length > 0) {
      this._liveVehicles = [];
    }

    // 2. Route shapes & stops (30m refresh unless forced)
    const now = Date.now();
    if (routeTasks.length > 0 && (force || now - this._lastRouteFetchAt > 30 * 60000 || this._routeMap.size === 0)) {
      this._lastRouteFetchAt = now;
      const nextRouteMap = new Map<string, GtfsParsedRoute>();
      await Promise.all(
        routeTasks.map(async (task) => {
          const gj = await fetchGtfsJsonShared(task.url, force ? 10000 : 30 * 60000);
          if (!gj) return;
          const parsed = parseRouteGeoJson(gj, task.keys[1] || task.keys[0], task.url, task.lineHint);
          if (!parsed) return;
          for (const k of task.keys) {
            if (k) nextRouteMap.set(k, parsed);
          }
          if (parsed.line && !nextRouteMap.has(parsed.line)) {
            nextRouteMap.set(parsed.line, parsed);
          }
        }),
      );
      if (nextRouteMap.size > 0 || this._routeMap.size > 0) {
        this._routeMap = nextRouteMap;
      }
    }

    // 3. Per-run leg stop timings (when gtfs2 provides leg_geojson_file)
    if (legTasks.length > 0) {
      const nextLegMap = new Map<string, GtfsParsedLeg>();
      await Promise.all(
        legTasks.map(async (task) => {
          const gj = await fetchGtfsJsonShared(task.url, force ? 5000 : 25000);
          const parsed = gj ? parseLegGeoJson(gj) : null;
          if (parsed) nextLegMap.set(task.entityId, parsed);
        }),
      );
      this._legMap = nextLegMap;
    }
  }

  /**
   * Extract normalized GtfsDepartureRaw[] from ANY real vingerha/gtfs2 sensor:
   * 1. Local Stop multi-line sensor (`next_departures_lines` as OBJECT[])
   * 2. Route sensor (`next_departures` string[] paired with `next_departures_realtime`, `next_delays_realtime`,
   *    `next_departures_destination_arrival_times`, `next_departures_trips`, `origin_station_stop_*`, `destination_station_stop_*`)
   * 3. Detailed object arrays (`next_departures_detailed` / `departures`)
   */
  private _extractRawDepartures(ent: HassEntity, fallbackLine: string): GtfsDepartureRaw[] {
    const attrs = ent.attributes as Record<string, unknown>;

    // 1. vingerha/gtfs2 Local Stop multi-line sensor (`next_departures_lines` containing objects)
    if (
      Array.isArray(attrs.next_departures_lines) &&
      attrs.next_departures_lines.length > 0 &&
      typeof attrs.next_departures_lines[0] === 'object' &&
      attrs.next_departures_lines[0] !== null
    ) {
      const stopLat = toFiniteCoord(attrs.latitude);
      const stopLon = toFiniteCoord(attrs.longitude);
      return attrs.next_departures_lines
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((row) => {
          const schedIso = cleanGtfsStr(
            row.departure_datetime ?? row.scheduled_time ?? row.departure_time ?? row.departure,
          );
          const rtIso = cleanGtfsStr(row.departure_realtime_datetime ?? row.departure_realtime);
          const hasDelayNum =
            typeof row.delay_realtime === 'number' && Number.isFinite(row.delay_realtime);
          const hasRt = Boolean(rtIso || hasDelayNum || row.real_time || row.is_realtime);

          let delaySec: number | undefined;
          if (hasDelayNum) {
            delaySec = row.delay_realtime as number;
          } else if (typeof row.delay_rt === 'number') {
            delaySec = row.delay_rt;
          } else if (typeof row.delay === 'number') {
            delaySec = row.delay;
          } else if (rtIso && schedIso) {
            const rMs = parseTimestampMs(rtIso, this._nowMs);
            const sMs = parseTimestampMs(schedIso, this._nowMs);
            if (rMs !== null && sMs !== null) {
              delaySec = Math.round((rMs - sMs) / 1000);
            }
          }

          const dirStr =
            row.direction_id !== undefined && row.direction_id !== null
              ? cleanGtfsStr(row.direction_id)
              : '';
          const rLine = cleanGtfsStr(row.route_short_name ?? row.route ?? row.route_id) || fallbackLine;

          return {
            ...(row as GtfsDepartureRaw),
            trip_id: cleanGtfsStr(row.trip_id) || undefined,
            vehicle_label:
              cleanGtfsStr(
                row.vehicle_label ?? row.vehicle_id ?? row.vehicle ?? row.bus_id ?? row.matricola,
              ) || undefined,
            route_short_name: rLine,
            route_id: dirStr !== '' ? `${rLine}:${dirStr}` : cleanGtfsStr(row.route_id) || undefined,
            departure_time: rtIso || schedIso,
            departure_realtime: rtIso || undefined,
            scheduled_time: schedIso,
            arrival_time:
              cleanGtfsStr(row.arrival_realtime ?? row.arrival_time ?? row.arrival) || undefined,
            origin_stop: cleanGtfsStr(row.stop_name ?? row.origin_stop ?? attrs.origin_station_stop_name),
            stop_id: cleanGtfsStr(row.stop_id ?? attrs.origin_station_stop_id) || undefined,
            headsign: cleanGtfsStr(row.headsign ?? row.trip_headsign ?? row.destination),
            delay_realtime: delaySec,
            real_time: hasRt,
            origin_lat: stopLat,
            origin_lon: stopLon,
          };
        });
    }

    // 2. vingerha/gtfs2 Route Sensor (`next_departures` ISO strings + parallel realtime/delay/arrival/trip arrays)
    const candidateArray =
      (Array.isArray(attrs.next_departures_detailed) && attrs.next_departures_detailed.length > 0
        ? attrs.next_departures_detailed
        : Array.isArray(attrs.next_departures) && attrs.next_departures.length > 0
          ? attrs.next_departures
          : Array.isArray(attrs.departures) && attrs.departures.length > 0
            ? attrs.departures
            : null) as unknown[] | null;

    if (candidateArray) {
      const originName = cleanGtfsStr(
        attrs.origin_station_stop_name ?? attrs.origin_stop_name ?? attrs.stop_name,
      );
      const destName = cleanGtfsStr(
        attrs.destination_station_stop_name ?? attrs.destination_stop_name,
      );
      const tripHeadsign = cleanGtfsStr(
        attrs.trip_trip_headsign ?? attrs.trip_headsign ?? attrs.headsign,
      );
      // Prefer destination_station_stop_name when distinct from origin (fixes ATAC loop headsign bug)
      const resolvedDest =
        destName && normalizePlaceName(destName) !== normalizePlaceName(originName)
          ? destName
          : tripHeadsign && normalizePlaceName(tripHeadsign) !== normalizePlaceName(originName)
            ? tripHeadsign
            : destName || tripHeadsign || fallbackLine;

      const originLat = toFiniteCoord(attrs.origin_station_stop_lat ?? attrs.latitude);
      const originLon = toFiniteCoord(attrs.origin_station_stop_lon ?? attrs.longitude);
      const destLat = toFiniteCoord(attrs.destination_station_stop_lat);
      const destLon = toFiniteCoord(attrs.destination_station_stop_lon);

      const origSeq = Number(attrs.origin_stop_sequence);
      const destSeq = Number(attrs.destination_stop_sequence);
      const stopsCount =
        Number.isFinite(origSeq) && Number.isFinite(destSeq) && destSeq > origSeq
          ? destSeq - origSeq
          : undefined;

      // If candidateArray contains rich objects already, return them directly
      if (typeof candidateArray[0] === 'object' && candidateArray[0] !== null) {
        return candidateArray.filter((x): x is GtfsDepartureRaw => Boolean(x && typeof x === 'object'));
      }

      // Check GTFS-RT freshness (ignore stale RT older than 45 min, matching gtfs2-live-card)
      const rtUpdatedMs = parseTimestampMs(cleanGtfsStr(attrs.gtfs_rt_updated_at), this._nowMs);
      const rtStale = rtUpdatedMs !== null && this._nowMs - rtUpdatedMs > 45 * 60000;

      const rtArray = rtStale
        ? []
        : Array.isArray(attrs.next_departures_realtime)
          ? (attrs.next_departures_realtime as unknown[])
          : [];
      const delayArray = Array.isArray(attrs.next_delays_realtime)
        ? (attrs.next_delays_realtime as unknown[])
        : [];
      const rtTripArray = Array.isArray(attrs.next_departures_realtime_trips)
        ? (attrs.next_departures_realtime_trips as unknown[])
        : [];
      const arrArray = Array.isArray(attrs.next_departures_destination_arrival_times)
        ? (attrs.next_departures_destination_arrival_times as unknown[])
        : [];
      const tripArray = Array.isArray(attrs.next_departures_trips)
        ? (attrs.next_departures_trips as unknown[])
        : [];
      const headsignArray = Array.isArray(attrs.next_departures_headsign)
        ? (attrs.next_departures_headsign as unknown[])
        : [];
      const lineArray = Array.isArray(attrs.next_departures_lines)
        ? (attrs.next_departures_lines as unknown[])
        : [];

      const routeLine =
        cleanGtfsStr(attrs.route_route_short_name ?? attrs.route_short_name ?? attrs.route_route_id) ||
        fallbackLine;
      const routeColor = cleanGtfsStr(attrs.route_route_color ?? attrs.route_color) || undefined;
      const routeTextColor =
        cleanGtfsStr(attrs.route_route_text_color ?? attrs.route_text_color) || undefined;
      const routeType = (attrs.route_route_type ?? attrs.route_type ?? attrs.route_type_name) as
        | number
        | string
        | undefined;

      interface TheoSlot {
        schedStr: string;
        schedMs: number;
        arrStr: string;
        durationMin?: number;
        tripId: string;
        itemLine: string;
        itemHeadsign: string;
      }

      const theoAll: TheoSlot[] = [];
      candidateArray.forEach((item, idx) => {
        if (typeof item !== 'string') return;
        const schedMs = parseTimestampMs(item, this._nowMs);
        if (schedMs === null) return;

        let itemLine = routeLine;
        const rawLineStr = cleanGtfsStr(lineArray[idx]);
        const lineMatch = rawLineStr.match(/\(([^/()]+)(?:\/[^)]*)?\)\s*$/);
        if (lineMatch && lineMatch[1] && lineMatch[1].trim().toLowerCase() !== 'none') {
          itemLine = lineMatch[1].trim();
        }

        let itemHeadsign = resolvedDest;
        if (!destName || normalizePlaceName(destName) === normalizePlaceName(originName)) {
          const rawHs = cleanGtfsStr(headsignArray[idx]);
          const hsMatch = rawHs.match(/\((.+)\)\s*$/);
          if (hsMatch && hsMatch[1] && normalizePlaceName(hsMatch[1]) !== normalizePlaceName(originName)) {
            itemHeadsign = hsMatch[1].trim();
          }
        }

        const arrStr = cleanGtfsStr(arrArray[idx]) || (idx === 0 ? cleanGtfsStr(attrs.arrival) : '');
        const arrMs = parseTimestampMs(arrStr, this._nowMs);
        const durationMin =
          arrMs !== null && arrMs > schedMs ? Math.round((arrMs - schedMs) / 60000) : undefined;
        const tripId =
          cleanGtfsStr(tripArray[idx]) || (idx === 0 ? cleanGtfsStr(attrs.trip_trip_id) : '');

        theoAll.push({
          schedStr: item,
          schedMs,
          arrStr,
          durationMin,
          tripId,
          itemLine,
          itemHeadsign,
        });
      });

      const results: GtfsDepartureRaw[] = [];
      const usedTheo = new Set<number>();
      const byTripId =
        rtTripArray.length === rtArray.length && theoAll.some((t) => Boolean(t.tripId));

      // Match each realtime entry to its theoretical slot by trip_id or nearest time (<= 10 min)
      rtArray.forEach((rawRt, i) => {
        const rtStr = cleanGtfsStr(rawRt);
        const rtMs = parseTimestampMs(rtStr, this._nowMs);
        if (rtMs === null) return;
        const tid = byTripId ? cleanGtfsStr(rtTripArray[i]) : '';

        let best = -1;
        let bestDiff = Infinity;
        theoAll.forEach((slot, j) => {
          if (usedTheo.has(j) || (byTripId && slot.tripId !== tid)) return;
          const d = Math.abs(slot.schedMs - rtMs);
          if (d < bestDiff) {
            bestDiff = d;
            best = j;
          }
        });
        if (best >= 0 && !byTripId && bestDiff > 10 * 60000) {
          best = -1;
        }

        const matched = best >= 0 ? theoAll[best] : undefined;
        if (best >= 0) usedTheo.add(best);

        const rawDelay =
          typeof delayArray[i] === 'number' && Number.isFinite(delayArray[i]) && delayArray[i] !== 0
            ? (delayArray[i] as number)
            : undefined;
        const delaySec = matched
          ? Math.round((rtMs - matched.schedMs) / 1000)
          : rawDelay ?? 0;

        results.push({
          trip_id: matched?.tripId || tid || undefined,
          route_short_name: matched?.itemLine || routeLine,
          route_color: routeColor,
          route_text_color: routeTextColor,
          route_type: routeType,
          origin_stop: originName,
          headsign: matched?.itemHeadsign || resolvedDest,
          departure_time: rtStr,
          departure_realtime: rtStr,
          scheduled_time: matched?.schedStr || undefined,
          arrival_time: matched?.arrStr || undefined,
          duration_min: matched?.durationMin,
          delay_realtime: delaySec,
          real_time: true,
          stops_count: stopsCount,
          origin_lat: originLat,
          origin_lon: originLon,
          dest_lat: destLat,
          dest_lon: destLon,
        });
      });

      // Add remaining unmatched scheduled departures
      theoAll.forEach((slot, j) => {
        if (usedTheo.has(j)) return;
        results.push({
          trip_id: slot.tripId || undefined,
          route_short_name: slot.itemLine,
          route_color: routeColor,
          route_text_color: routeTextColor,
          route_type: routeType,
          origin_stop: originName,
          headsign: slot.itemHeadsign,
          departure_time: slot.schedStr,
          scheduled_time: slot.schedStr,
          arrival_time: slot.arrStr || undefined,
          duration_min: slot.durationMin,
          real_time: false,
          stops_count: stopsCount,
          origin_lat: originLat,
          origin_lon: originLon,
          dest_lat: destLat,
          dest_lon: destLon,
        });
      });

      return results;
    }

    return [];
  }

  private _findRouteFor(entityId: string, line: string, routeKey?: string): GtfsParsedRoute | undefined {
    if (routeKey && this._routeMap.has(routeKey)) return this._routeMap.get(routeKey);
    if (this._routeMap.has(entityId)) return this._routeMap.get(entityId);
    if (line && this._routeMap.has(line)) return this._routeMap.get(line);
    return undefined;
  }

  private _buildStopListForDeparture(
    entityId: string,
    attrs: Record<string, unknown>,
    depLine: string,
    routeKey: string | undefined,
    tripId: string | undefined,
    depMs: number | null,
    originLabel: string,
    headsignLabel: string,
    departClock: string,
    arrClock: string | undefined,
    originLat: number | undefined,
    originLon: number | undefined,
    destLat: number | undefined,
    destLon: number | undefined,
    originStopId?: string,
  ): { stops: GtfsStopPoint[]; userOriginIdx: number; userDestIdx: number } {
    const route = this._findRouteFor(entityId, depLine, routeKey);
    if (route && route.stops.length > 0) {
      const fullStops = route.stops;
      const origSeq = attrs.origin_stop_sequence;
      const origId = cleanGtfsStr(
        originStopId ?? attrs.origin_station_stop_id ?? attrs.origin_stop_id,
      );
      const origName = cleanGtfsStr(
        originLabel || attrs.origin_station_stop_name || attrs.origin_stop_name || attrs.stop_name,
      );
      let userOriginIdx = findStopIdx(fullStops, origSeq, origId, origName);
      if (userOriginIdx < 0) userOriginIdx = 0;

      const destSeq = attrs.destination_stop_sequence;
      const destId = cleanGtfsStr(
        attrs.destination_station_stop_id ?? attrs.destination_stop_id,
      );
      const destName = cleanGtfsStr(
        headsignLabel || attrs.destination_station_stop_name || attrs.destination_stop_name,
      );
      let userDestIdx = findStopIdx(fullStops, destSeq, destId, destName, userOriginIdx);
      if (userDestIdx < 0) userDestIdx = fullStops.length - 1;

      const legDoc = this._legMap.get(entityId);
      const legTrip = tripId && legDoc ? legDoc.trips[tripId] : undefined;
      const refSec = fullStops[userOriginIdx]?.timeSec ?? null;

      // Cumulative distance along route for stop-time interpolation when schedule times are absent
      const cumDist: number[] = [0];
      for (let i = 1; i < fullStops.length; i++) {
        const a = fullStops[i - 1];
        const b = fullStops[i];
        let segM = 350;
        if (
          a.lat !== undefined &&
          a.lon !== undefined &&
          b.lat !== undefined &&
          b.lon !== undefined
        ) {
          const cosLat = Math.cos(((a.lat + b.lat) * Math.PI) / 360);
          segM = Math.max(80, Math.hypot((b.lat - a.lat) * 111320, (b.lon - a.lon) * 111320 * cosLat));
        }
        cumDist.push(cumDist[i - 1] + segM);
      }
      let msPerMeter = 200; // ~18 km/h urban bus fallback
      if (depMs !== null && arrClock && userDestIdx > userOriginIdx) {
        let arrMs = parseTimestampMs(arrClock, depMs);
        if (arrMs !== null && arrMs < depMs) arrMs += 86400000;
        const distSpan = cumDist[userDestIdx] - cumDist[userOriginIdx];
        if (arrMs !== null && arrMs > depMs && distSpan > 0) {
          msPerMeter = (arrMs - depMs) / distSpan;
        }
      }

      const stops: GtfsStopPoint[] = fullStops.map((st, i) => {
        let time: string | undefined;
        if (legTrip?.stops) {
          const legStop = legTrip.stops[st.id];
          if (legStop) {
            time = formatClock(legStop.expected || legStop.scheduled) || undefined;
          }
        }
        if (!time && depMs !== null && refSec !== null && st.timeSec !== null) {
          const offsetSec = st.timeSec - refSec;
          const d = new Date(depMs + offsetSec * 1000);
          time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        if (!time && i === userOriginIdx) time = departClock || undefined;
        if (!time && i === userDestIdx) time = arrClock || undefined;
        if (!time && depMs !== null) {
          const estMs = depMs + (cumDist[i] - cumDist[userOriginIdx]) * msPerMeter;
          time = new Date(estMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
        return {
          name: st.name,
          stopId: st.id,
          lat: st.lat,
          lon: st.lon,
          time,
          sequence: st.seq,
          isUserOrigin: i === userOriginIdx && fullStops.length > 2,
          isUserDest: i === userDestIdx && userDestIdx !== fullStops.length - 1,
        };
      });
      return { stops, userOriginIdx, userDestIdx };
    }

    const fallbackStops: GtfsStopPoint[] = [
      ...(originLabel
        ? [{ name: originLabel, time: departClock, lat: originLat, lon: originLon, isUserOrigin: true }]
        : []),
      ...(headsignLabel && normalizePlaceName(headsignLabel) !== normalizePlaceName(originLabel)
        ? [{ name: headsignLabel, time: arrClock, lat: destLat, lon: destLon, isUserDest: true }]
        : []),
    ];
    return {
      stops: fallbackStops,
      userOriginIdx: fallbackStops.length > 0 ? 0 : -1,
      userDestIdx: fallbackStops.length > 1 ? 1 : -1,
    };
  }

  private _collectData(): {
    lineMetas: TransitLineMeta[];
    departures: NormalizedDeparture[];
    journeys: NormalizedJourney[];
    alerts: string[];
    defaultTitle: string;
    hasRealtime: boolean;
  } {
    const entries: M3ETransitLineEntry[] = [...this._normalizeEntries(this._config)];
    const seenEntities = new Set(entries.map((e) => e.entity));
    for (const s of this._normalizeStops(this._config)) {
      if (s.entity && !seenEntities.has(s.entity)) {
        seenEntities.add(s.entity);
        entries.push({ entity: s.entity });
      }
    }
    const lineMetas: TransitLineMeta[] = [];
    const departures: NormalizedDeparture[] = [];
    const alertSet = new Set<string>();
    const seenChipLines = new Set<string>();
    let defaultTitle = '';
    let hasRealtime = false;

    if (!this.hass) {
      return { lineMetas, departures, journeys: [], alerts: [], defaultTitle, hasRealtime };
    }

    // Index live vehicles by trip_id for instant matricola enrichment
    const vehicleByTrip = new Map<string, GtfsParsedVehicle>();
    for (const v of this._liveVehicles) {
      if (v.tripId) vehicleByTrip.set(v.tripId, v);
    }

    for (const entry of entries) {
      const ent = this.hass.states[entry.entity];
      const attrs = (ent?.attributes ?? {}) as Record<string, unknown>;
      const cached = this._identityCache.get(entry.entity);

      const isUnavailable = !ent || ent.state === 'unavailable' || ent.state === 'unknown';
      const rawLine =
        entry.line ||
        cleanGtfsStr(attrs.route_route_short_name ?? attrs.route_short_name ?? attrs.route_route_id) ||
        cached?.line ||
        cleanGtfsStr(attrs.friendly_name).slice(0, 6) ||
        '?';
      const dirStr = cleanGtfsStr(attrs.trip_direction_id ?? attrs.direction_id);
      const entryRouteKey = rawLine && dirStr !== '' ? `${rawLine}:${dirStr}` : entry.entity;

      const { bg, fg } = this._resolveLineColor(
        rawLine,
        entry.color,
        cleanGtfsStr(attrs.route_route_color ?? attrs.route_color),
        cleanGtfsStr(attrs.route_route_text_color ?? attrs.route_text_color),
      );

      const modeIcon = getModeIcon(
        (attrs.route_route_type ?? attrs.route_type ?? attrs.route_type_name) as
          | number
          | string
          | undefined,
        cleanGtfsStr(attrs.icon) || cached?.modeIcon,
      );

      if (!isUnavailable) {
        this._identityCache.set(entry.entity, { line: rawLine, bg, fg, modeIcon });
      }

      const stopName =
        cleanGtfsStr(attrs.origin_station_stop_name ?? attrs.origin_stop_name ?? attrs.stop_name) ||
        undefined;
      const destName =
        cleanGtfsStr(attrs.destination_station_stop_name ?? attrs.destination_stop_name) ||
        undefined;
      if (!defaultTitle && stopName) defaultTitle = this._resolvePlaceAlias(stopName);

      // Operator alerts (ignoring "no info" / "None")
      let lineAlertText: string | undefined;
      const rawAlerts = attrs.alerts;
      if (Array.isArray(rawAlerts) && rawAlerts.length) {
        for (const al of rawAlerts) {
          const text =
            typeof al === 'string'
              ? cleanGtfsStr(al)
              : cleanGtfsStr(
                  (al as { text?: string; header_text?: string })?.text ||
                    (al as { text?: string; header_text?: string })?.header_text,
                );
          if (text) {
            if (!lineAlertText) lineAlertText = text;
            alertSet.add(`${rawLine}: ${text}`);
          }
        }
      }
      for (const k of ['origin_stop_alert', 'destination_stop_alert', 'alert']) {
        const t = cleanGtfsStr(attrs[k]);
        if (t) {
          if (!lineAlertText) lineAlertText = t;
          alertSet.add(`${rawLine}: ${t}`);
        }
      }

      const listToParse = isUnavailable ? [] : this._extractRawDepartures(ent, rawLine);

      let restingLabel: string | undefined;
      if (!isUnavailable && listToParse.length === 0) {
        const d = attrs.resumes_in_days ?? attrs.next_service_in_days;
        if (d === 1) restingLabel = this._isItalian() ? 'Domani' : 'Tomorrow';
        else if (typeof d === 'number' && d > 1) {
          restingLabel = this._isItalian() ? `Tra ${d}g` : `In ${d}d`;
        } else {
          restingLabel = this._isItalian() ? 'Nessuna corsa' : 'No service';
        }
      }

      const isMultiLineStopSensor = isGtfsLocalStopSensor(entry.entity, ent);

      const originLat = toFiniteCoord(attrs.origin_station_stop_lat ?? attrs.latitude);
      const originLon = toFiniteCoord(attrs.origin_station_stop_lon ?? attrs.longitude);
      const destLat = toFiniteCoord(attrs.destination_station_stop_lat);
      const destLon = toFiniteCoord(attrs.destination_station_stop_lon);

      const origSeq = Number(attrs.origin_stop_sequence);
      const destSeq = Number(attrs.destination_stop_sequence);
      const routeGeoForEntry = this._findRouteFor(entry.entity, rawLine, entryRouteKey);
      const slicedEntryStops = sliceRouteStops(routeGeoForEntry, attrs);
      const stopsCount =
        slicedEntryStops.length > 1
          ? slicedEntryStops.length - 1
          : Number.isFinite(origSeq) && Number.isFinite(destSeq) && destSeq > origSeq
            ? destSeq - origSeq
            : undefined;

      if (!isMultiLineStopSensor) {
        seenChipLines.add(rawLine);
        lineMetas.push({
          entityId: entry.entity,
          routeKey: entryRouteKey,
          line: rawLine,
          bg,
          fg,
          modeIcon,
          restingLabel,
          hasAlert: Boolean(lineAlertText),
          alertText: lineAlertText,
          quietSource: isUnavailable,
          stopName,
          destName,
          originLat,
          originLon,
          destLat,
          destLon,
          stopsCount,
          positionsUrl: entry.positions_url || cleanGtfsStr(attrs.positions_url) || undefined,
          routeUrl: entry.route_url || cleanGtfsStr(attrs.route_url) || undefined,
        });
      }

      if (isUnavailable) continue;

      listToParse.forEach((raw, idx) => {
        if (raw.no_boarding) return;

        const depLine =
          cleanGtfsStr(raw.route_short_name ?? raw.route ?? raw.route_id) || rawLine;
        const depRouteKey =
          raw.route_id && raw.route_id.includes(':') ? raw.route_id : entryRouteKey;
        const { bg: depBg, fg: depFg } = this._resolveLineColor(
          depLine,
          entry.color,
          raw.route_color,
          raw.route_text_color,
        );
        const depModeIcon = getModeIcon(
          raw.route_type ?? (attrs.route_route_type as number | string | undefined),
          raw.icon ?? cleanGtfsStr(attrs.icon),
        );

        if (isMultiLineStopSensor && !seenChipLines.has(depLine)) {
          seenChipLines.add(depLine);
          const lsRoute = this._findRouteFor(entry.entity, depLine, depRouteKey);
          const lsStops = sliceRouteStops(lsRoute, {
            origin_station_stop_name: raw.origin_stop || raw.stop_name || stopName,
          });
          lineMetas.push({
            entityId: entry.entity,
            routeKey: depRouteKey,
            line: depLine,
            bg: depBg,
            fg: depFg,
            modeIcon: depModeIcon,
            hasAlert: Boolean(lineAlertText),
            alertText: lineAlertText,
            quietSource: false,
            stopName: raw.origin_stop || raw.stop_name || stopName,
            destName: raw.headsign || destName,
            originLat: raw.origin_lat ?? originLat,
            originLon: raw.origin_lon ?? originLon,
            destLat: raw.dest_lat ?? destLat,
            destLon: raw.dest_lon ?? destLon,
            stopsCount: lsStops.length > 1 ? lsStops.length - 1 : undefined,
            positionsUrl: entry.positions_url || cleanGtfsStr(attrs.positions_url) || undefined,
            routeUrl: entry.route_url || cleanGtfsStr(attrs.route_url) || undefined,
          });
        }

        const depRawStr = raw.departure_realtime || raw.departure_time || raw.departure;
        const depMs = parseTimestampMs(depRawStr, this._nowMs);
        const minutes =
          typeof raw.minutes === 'number' && !Number.isNaN(raw.minutes)
            ? Math.round(raw.minutes)
            : depMs !== null
              ? Math.round((depMs - this._nowMs) / 60000)
              : 0;

        if ((raw.cancelled || raw.not_stopping) && minutes < -5) return;

        // Compute signed delay in minutes (negative = early, positive = delayed)
        let signedDeltaMin = 0;
        let hasDelayInfo = false;
        if (typeof raw.delay_minutes === 'number' && Number.isFinite(raw.delay_minutes)) {
          signedDeltaMin = Math.round(raw.delay_minutes);
          hasDelayInfo = true;
        } else if (typeof raw.delay_realtime === 'number' && Number.isFinite(raw.delay_realtime)) {
          signedDeltaMin = Math.round(raw.delay_realtime / 60);
          hasDelayInfo = true;
        } else if (typeof raw.delay_rt === 'number' && Number.isFinite(raw.delay_rt)) {
          signedDeltaMin =
            Math.abs(raw.delay_rt) > 60 ? Math.round(raw.delay_rt / 60) : Math.round(raw.delay_rt);
          hasDelayInfo = true;
        } else if (typeof raw.delay === 'number' && Number.isFinite(raw.delay)) {
          signedDeltaMin =
            Math.abs(raw.delay) > 60 ? Math.round(raw.delay / 60) : Math.round(raw.delay);
          hasDelayInfo = true;
        }

        const isRealtime = Boolean(
          raw.real_time || raw.is_realtime || raw.departure_realtime || hasDelayInfo,
        );
        if (isRealtime) hasRealtime = true;

        let statusKind: NormalizedDeparture['statusKind'] = 'scheduled';
        if (raw.cancelled) statusKind = 'cancelled';
        else if (raw.not_stopping) statusKind = 'not_stopping';
        else if (isRealtime && signedDeltaMin > 0) statusKind = 'delayed';
        else if (isRealtime && signedDeltaMin < 0) statusKind = 'early';
        else if (isRealtime) statusKind = 'on_time';

        const firstRawAlert = raw.alerts?.[0];
        const depAlert =
          typeof firstRawAlert === 'string'
            ? cleanGtfsStr(firstRawAlert)
            : cleanGtfsStr(firstRawAlert?.text || firstRawAlert?.header_text);
        if (depAlert) alertSet.add(`${depLine}: ${depAlert}`);

        const departClock = formatClock(depRawStr);
        const schedClock = formatClock(raw.scheduled_time || raw.departure_time || raw.departure);
        const arrClock = raw.no_alighting
          ? undefined
          : formatClock(raw.arrival_realtime || raw.arrival_time || raw.arrival);

        const originLabel = this._resolvePlaceAlias(
          raw.origin_stop || raw.stop_name || stopName || '',
        );
        const headsignLabel =
          raw.headsign ||
          raw.trip_headsign ||
          raw.destination_stop ||
          raw.destination_stop_name ||
          raw.destination ||
          destName ||
          depLine;

        const liveVeh = raw.trip_id ? vehicleByTrip.get(raw.trip_id) : undefined;
        const vehicleLabel =
          cleanGtfsStr(
            liveVeh?.label ??
              raw.vehicle_label ??
              raw.vehicle_id ??
              raw.vehicle ??
              raw.bus_id ??
              raw.matricola,
          ) || undefined;

        const builtStops =
          Array.isArray(raw.stops) && raw.stops.length > 0
            ? { stops: raw.stops, userOriginIdx: -1, userDestIdx: -1 }
            : this._buildStopListForDeparture(
                entry.entity,
                attrs,
                depLine,
                depRouteKey,
                raw.trip_id,
                depMs,
                originLabel,
                headsignLabel,
                departClock,
                arrClock,
                raw.origin_lat ?? originLat,
                raw.origin_lon ?? originLon,
                raw.dest_lat ?? destLat,
                raw.dest_lon ?? destLon,
                raw.stop_id,
              );
        const stops = builtStops.stops;

        departures.push({
          id: `${entry.entity}-${depLine}-${idx}-${departClock || minutes}`,
          entityId: entry.entity,
          tripId: raw.trip_id,
          vehicleLabel,
          line: depLine,
          lineBg: depBg,
          lineFg: depFg,
          modeIcon: depModeIcon,
          origin: originLabel,
          headsign: headsignLabel,
          minutes,
          departureClock: departClock,
          scheduledClock: schedClock,
          arrivalClock: arrClock,
          durationMin: raw.duration_min,
          statusKind,
          deltaMin: Math.abs(signedDeltaMin),
          signedDeltaMin,
          shortTurnStop: raw.short_turn_stop,
          alertText: depAlert || undefined,
          isRealtime,
          occupancyLevel: parseOccupancy(raw.occupancy_status),
          stopsCount:
            builtStops.userOriginIdx >= 0 && builtStops.userDestIdx > builtStops.userOriginIdx
              ? builtStops.userDestIdx - builtStops.userOriginIdx
              : stops.length > 1
                ? stops.length - 1
                : (raw.stops_count ?? stopsCount),
          userOriginIdx: builtStops.userOriginIdx,
          userDestIdx: builtStops.userDestIdx,
          originLat: raw.origin_lat ?? originLat,
          originLon: raw.origin_lon ?? originLon,
          destLat: raw.dest_lat ?? destLat,
          destLon: raw.dest_lon ?? destLon,
          stops,
        });
      });
    }

    departures.sort((a, b) => a.minutes - b.minutes);
    const journeys = this._buildJourneys(departures, lineMetas);

    return {
      lineMetas,
      departures,
      journeys,
      alerts: Array.from(alertSet),
      defaultTitle,
      hasRealtime,
    };
  }

  private _buildJourneys(
    departures: NormalizedDeparture[],
    lineMetas: TransitLineMeta[],
  ): NormalizedJourney[] {
    const journeys: NormalizedJourney[] = [];
    const configuredTrips = this._config?.trips ?? [];
    const maxWait = this._config?.max_transfer_wait ?? 120;
    const it = this._isItalian();

    if (!configuredTrips.length) {
      departures
        .filter((d) => d.minutes >= 0 && d.statusKind !== 'cancelled')
        .forEach((d) => {
          const fromLabel = d.origin || (it ? 'Fermata' : 'Origin');
          const sameEndpoint =
            normalizePlaceName(fromLabel) === normalizePlaceName(d.headsign);
          const midStop =
            sameEndpoint && d.stops.length > 4
              ? d.stops[Math.floor(d.stops.length / 2)]?.name
              : undefined;
          const toLabel = sameEndpoint
            ? midStop
              ? `${d.headsign} (via ${midStop})`
              : `${d.headsign} (${it ? 'Circolare' : 'Loop'})`
            : d.headsign;
          journeys.push({
            id: `direct-${d.id}`,
            name: d.headsign,
            from: fromLabel,
            to: toLabel,
            legs: [
              {
                line: d.line,
                lineBg: d.lineBg,
                lineFg: d.lineFg,
                modeIcon: d.modeIcon,
                fromStop: fromLabel,
                toStop: d.shortTurnStop || toLabel,
                departClock: d.departureClock,
                scheduledClock: d.scheduledClock,
                arriveClock: d.arrivalClock || '',
                isRealtime: d.isRealtime,
                signedDeltaMin: d.signedDeltaMin,
                vehicleLabel: d.vehicleLabel,
                notStopping: d.statusKind === 'not_stopping',
                stopsCount: d.stopsCount,
                stops: (() => {
                  const startIdx =
                    d.userOriginIdx !== undefined && d.userOriginIdx >= 0 ? d.userOriginIdx : 0;
                  const endIdx =
                    d.userDestIdx !== undefined && d.userDestIdx > startIdx
                      ? d.userDestIdx
                      : d.stops.length - 1;
                  return d.stops.slice(startIdx, endIdx + 1);
                })(),
              },
            ],
            minutesUntilDepart: d.minutes,
            totalDurationMin: d.durationMin ?? 0,
            statusKind:
              d.statusKind === 'not_stopping' || d.statusKind === 'cancelled'
                ? 'scheduled'
                : d.statusKind,
            deltaMin: d.deltaMin,
            entityId: d.entityId,
          });
        });
      return journeys;
    }

    // Build rides from all configured sensors' sliced stops for planTrips
    const placeOf = placeResolver(this._config?.places);
    const rides: TripRide[] = [];
    const seenRideEntities = new Set<string>();

    for (const meta of lineMetas) {
      if (seenRideEntities.has(meta.entityId)) continue;
      seenRideEntities.add(meta.entityId);
      const ent = this.hass?.states[meta.entityId];
      const attrs = (ent?.attributes ?? {}) as Record<string, unknown>;
      const route = this._findRouteFor(meta.entityId, meta.line, meta.routeKey);
      const sliced = sliceRouteStops(route, attrs);

      if (sliced.length >= 2) {
        rides.push({
          entity: meta.entityId,
          stops: sliced.map((st) => ({
            name: st.name,
            key: placeOf(st.name).key,
            board: !st.noBoard,
            alight: !st.noAlight,
          })),
        });
      } else if (meta.stopName && meta.destName) {
        rides.push({
          entity: meta.entityId,
          stops: [
            { name: meta.stopName, key: placeOf(meta.stopName).key, board: true, alight: true },
            { name: meta.destName, key: placeOf(meta.destName).key, board: true, alight: true },
          ],
        });
      }
    }

    const plannedWays = planTrips(
      configuredTrips,
      rides,
      placeOf,
      this._config?.max_changes ?? 3,
    );

    const sliceLegStops = (
      stops: GtfsStopPoint[],
      fromName: string,
      toName: string,
      preferredOriginIdx?: number,
    ): GtfsStopPoint[] => {
      if (stops.length < 2) return stops;
      const fk = placeKey(fromName);
      const tk = placeKey(toName);
      let start = 0;
      if (
        preferredOriginIdx !== undefined &&
        preferredOriginIdx >= 0 &&
        preferredOriginIdx < stops.length &&
        placeKey(stops[preferredOriginIdx].name) === fk
      ) {
        start = preferredOriginIdx;
      } else {
        const fi = stops.findIndex((s) => placeKey(s.name) === fk);
        start = fi >= 0 ? fi : 0;
      }
      const ti = stops.findIndex((s, i) => i > start && placeKey(s.name) === tk);
      const end = ti > start ? ti : stops.length - 1;
      return stops.slice(start, end + 1);
    };

    for (const way of plannedWays) {
      if (!way.legs.length) continue;
      const leg0 = way.legs[0];
      const leg0Deps = departures.filter(
        (d) => d.entityId === leg0.entity && d.minutes >= 0 && d.statusKind !== 'cancelled',
      );

      for (const d0 of leg0Deps) {
        const leg0Stops = sliceLegStops(
          d0.stops,
          leg0.getOn || d0.origin,
          leg0.getOff || d0.headsign,
          d0.userOriginIdx,
        );
        const leg0BoardClock = leg0Stops[0]?.time || d0.departureClock;
        const leg0ArriveClock = leg0Stops[leg0Stops.length - 1]?.time || d0.arrivalClock || '';
        const leg0BoardMs = parseTimestampMs(leg0BoardClock, this._nowMs);
        const leg0BoardMin =
          leg0BoardMs !== null ? Math.round((leg0BoardMs - this._nowMs) / 60000) : d0.minutes;
        if (leg0BoardMin < -1) continue;

        const leg0ArriveMs = parseTimestampMs(leg0ArriveClock, this._nowMs);
        const leg0DurMin =
          leg0BoardMs !== null && leg0ArriveMs !== null && leg0ArriveMs > leg0BoardMs
            ? Math.round((leg0ArriveMs - leg0BoardMs) / 60000)
            : d0.durationMin ?? Math.max(5, leg0Stops.length * 2);

        const builtLegs: NormalizedJourney['legs'] = [
          {
            line: d0.line,
            lineBg: d0.lineBg,
            lineFg: d0.lineFg,
            modeIcon: d0.modeIcon,
            fromStop: leg0.getOn || d0.origin,
            toStop: leg0.getOff || d0.headsign,
            departClock: leg0BoardClock,
            scheduledClock: d0.scheduledClock,
            arriveClock: leg0ArriveClock,
            isRealtime: d0.isRealtime,
            signedDeltaMin: d0.signedDeltaMin,
            vehicleLabel: d0.vehicleLabel,
            stopsCount: leg0Stops.length > 1 ? leg0Stops.length - 1 : d0.stopsCount,
            stops: leg0Stops,
          },
        ];

        let prevArrMin = leg0BoardMin + leg0DurMin;
        let broken = false;

        for (let k = 1; k < way.legs.length; k++) {
          const lk = way.legs[k];
          const candidates = departures.filter(
            (d) => d.entityId === lk.entity && d.statusKind !== 'cancelled',
          );
          let chosen: NormalizedDeparture | null = null;
          let chosenStops: GtfsStopPoint[] = [];
          let chosenBoardMin = 0;

          for (const cand of candidates) {
            const cStops = sliceLegStops(
              cand.stops,
              lk.getOn || cand.origin,
              lk.getOff || cand.headsign,
            );
            const cBoardClock = cStops[0]?.time || cand.departureClock;
            const cBoardMs = parseTimestampMs(cBoardClock, this._nowMs);
            const cBoardMin =
              cBoardMs !== null ? Math.round((cBoardMs - this._nowMs) / 60000) : cand.minutes;
            if (cBoardMin >= prevArrMin + 2 && cBoardMin - prevArrMin <= maxWait) {
              chosen = cand;
              chosenStops = cStops;
              chosenBoardMin = cBoardMin;
              break;
            }
          }

          if (!chosen) {
            broken = true;
            break;
          }

          const waitMin = Math.max(0, chosenBoardMin - prevArrMin - 2);
          builtLegs[builtLegs.length - 1].walkMinAfter = 2;
          builtLegs[builtLegs.length - 1].waitMinAfter = waitMin;

          const cBoardClock = chosenStops[0]?.time || chosen.departureClock;
          const cArriveClock =
            chosenStops[chosenStops.length - 1]?.time || chosen.arrivalClock || '';
          const cBoardMs = parseTimestampMs(cBoardClock, this._nowMs);
          const cArrMs = parseTimestampMs(cArriveClock, this._nowMs);
          const cDur =
            cBoardMs !== null && cArrMs !== null && cArrMs > cBoardMs
              ? Math.round((cArrMs - cBoardMs) / 60000)
              : chosen.durationMin ?? Math.max(5, chosenStops.length * 2);

          builtLegs.push({
            line: chosen.line,
            lineBg: chosen.lineBg,
            lineFg: chosen.lineFg,
            modeIcon: chosen.modeIcon,
            fromStop: lk.getOn || chosen.origin,
            toStop: lk.getOff || chosen.headsign,
            departClock: cBoardClock,
            scheduledClock: chosen.scheduledClock,
            arriveClock: cArriveClock,
            isRealtime: chosen.isRealtime,
            signedDeltaMin: chosen.signedDeltaMin,
            vehicleLabel: chosen.vehicleLabel,
            stopsCount: chosenStops.length > 1 ? chosenStops.length - 1 : chosen.stopsCount,
            stops: chosenStops,
          });
          prevArrMin = chosenBoardMin + cDur;
        }

        if (broken) continue;

        const firstFrom = builtLegs[0].fromStop;
        const lastTo = builtLegs[builtLegs.length - 1].toStop;
        const totalDur = Math.max(0, prevArrMin - leg0BoardMin);

        journeys.push({
          id: `trip-${way.legs.map((l) => l.entity).join('-')}-${d0.id}`,
          name: way.name || lastTo,
          from: firstFrom,
          to: lastTo,
          legs: builtLegs,
          minutesUntilDepart: Math.max(0, leg0BoardMin),
          totalDurationMin: totalDur,
          statusKind:
            d0.statusKind === 'not_stopping' || d0.statusKind === 'cancelled'
              ? 'scheduled'
              : d0.statusKind,
          deltaMin: d0.deltaMin,
          entityId: d0.entityId,
        });
      }
    }

    journeys.sort((a, b) => a.minutesUntilDepart - b.minutesUntilDepart);
    return journeys;
  }

  private _clearHaMapState(): void {
    if (this._haMapZoomTimer !== undefined) {
      window.clearTimeout(this._haMapZoomTimer);
      this._haMapZoomTimer = undefined;
    }
    this._mapMarkerElCache.clear();
    this._mapLocationMeta.clear();
    this._haMapFitted = false;
  }

  private async _ensureHaMapLoaded(): Promise<void> {
    if (typeof customElements === 'undefined') return;
    if (customElements.get('ha-map')) {
      this._haMapReady = true;
      return;
    }
    try {
      const loadHelpers = (
        window as unknown as {
          loadCardHelpers?: () => Promise<{
            createCardElement?: (cfg: Record<string, unknown>) => unknown;
          }>;
        }
      ).loadCardHelpers;
      if (typeof loadHelpers === 'function') {
        const helpers = await loadHelpers();
        if (typeof helpers?.createCardElement === 'function') {
          helpers.createCardElement({ type: 'map', entities: [] });
        }
        await Promise.race([
          customElements.whenDefined('ha-map'),
          new Promise((resolve) => window.setTimeout(resolve, 2500)),
        ]);
        if (customElements.get('ha-map')) {
          this._haMapReady = true;
        }
      }
    } catch {
      // ignore if loadCardHelpers unavailable
    }
  }

  private _resolveHexColor(color: string, fallback = '#2196f3'): string {
    if (!color) return fallback;
    let raw = color.trim();
    const varMatch = raw.match(/^var\((--[^,)]+)/);
    if (varMatch) {
      const resolved = getComputedStyle(this).getPropertyValue(varMatch[1]).trim();
      if (!resolved) return fallback;
      raw = resolved;
    }
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
    if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
      return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
    }
    const rgbMatch = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) {
      const hex = [rgbMatch[1], rgbMatch[2], rgbMatch[3]]
        .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
        .join('');
      return `#${hex}`;
    }
    const hslMatch = raw.match(/hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i);
    if (hslMatch) {
      const h = (((Number(hslMatch[1]) % 360) + 360) % 360) / 360;
      const s = Math.max(0, Math.min(1, Number(hslMatch[2]) / 100));
      const l = Math.max(0, Math.min(1, Number(hslMatch[3]) / 100));
      const hue2rgb = (p: number, q: number, t: number) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      const r = s === 0 ? l : hue2rgb(p, q, h + 1 / 3);
      const g = s === 0 ? l : hue2rgb(p, q, h);
      const b = s === 0 ? l : hue2rgb(p, q, h - 1 / 3);
      const hex = [r, g, b]
        .map((v) => Math.round(v * 255).toString(16).padStart(2, '0'))
        .join('');
      return `#${hex}`;
    }
    return fallback;
  }

  private _collectMapPoints(
    lineMetas: TransitLineMeta[],
    focusLine?: string | null,
  ): Array<[number, number]> {
    const pts: Array<[number, number]> = [];
    const targetMetas = focusLine ? lineMetas.filter((m) => m.line === focusLine) : lineMetas;
    for (const m of targetMetas) {
      if (m.originLat !== undefined && m.originLon !== undefined) pts.push([m.originLat, m.originLon]);
      if (m.destLat !== undefined && m.destLon !== undefined) pts.push([m.destLat, m.destLon]);
      const geo = this._findRouteFor(m.entityId, m.line, m.routeKey);
      if (geo) {
        for (const c of geo.coords) pts.push(c);
        for (const s of geo.stops) pts.push([s.lat, s.lon]);
      }
    }
    for (const v of this._liveVehicles) {
      if (!focusLine || v.line === focusLine) pts.push([v.lat, v.lon]);
    }
    return pts;
  }

  private _fitHaMapBounds(focusLine?: string | null): void {
    const haMap = this.renderRoot.querySelector('ha-map') as HaMapElement | null;
    if (!haMap) return;

    const pts = this._collectMapPoints(this._latestLineMetas, focusLine);
    if (pts.length === 0) {
      haMap.fitMap?.({ zoom: 14, pad: 0.25 });
      return;
    }
    try {
      haMap.fitBounds?.(pts, { zoom: 16, pad: 0.25, fly: false });
    } catch {
      haMap.fitMap?.({ zoom: 15, pad: 0.25 });
    }
  }

  private _inferVehicleBearing(v: GtfsParsedVehicle, geo?: GtfsParsedRoute): number | undefined {
    if (v.bearing !== undefined && Number.isFinite(v.bearing) && v.bearing !== 0) {
      return ((v.bearing % 360) + 360) % 360;
    }
    const pts: Array<[number, number]> =
      geo && geo.coords.length >= 2
        ? geo.coords
        : geo && geo.stops.length >= 2
          ? geo.stops.map((s) => [s.lat, s.lon] as [number, number])
          : [];
    if (pts.length < 2) return v.bearing;

    let bestDistSq = Infinity;
    let bestHeading: number | undefined;
    const cosLat = Math.cos((v.lat * Math.PI) / 180);

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const ax = a[1] * cosLat;
      const ay = a[0];
      const bx = b[1] * cosLat;
      const by = b[0];
      const px = v.lon * cosLat;
      const py = v.lat;
      const dx = bx - ax;
      const dy = by - ay;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-12) continue;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
      const projX = ax + t * dx;
      const projY = ay + t * dy;
      const distSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestHeading = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      }
    }
    return bestHeading;
  }

  private _hideHaMapZoomControls(): void {
    const haMap = this.renderRoot.querySelector('ha-map') as HaMapElement | null;
    const root = haMap?.shadowRoot;
    if (!root || root.querySelector('style[data-m3e-hide-zoom]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-m3e-hide-zoom', 'true');
    style.textContent = `
      .leaflet-control-zoom,
      .maplibregl-ctrl-zoom-in,
      .maplibregl-ctrl-zoom-out,
      .maplibregl-ctrl-compass,
      .maplibregl-ctrl-group:has(.maplibregl-ctrl-zoom-in),
      .leaflet-overlay-pane svg path[fill]:not([fill="none"]) {
        display: none !important;
      }
    `;
    root.appendChild(style);
  }

  private _watchHaMap(): void {
    if (this._haMapZoomTimer !== undefined) {
      window.clearTimeout(this._haMapZoomTimer);
    }
    this._hideHaMapZoomControls();
    this._haMapZoomTimer = window.setTimeout(() => {
      this._hideHaMapZoomControls();
      this._fitHaMapBounds(this._mapFocusLine);
    }, 280);
  }

  private _getOrCreateMarkerEl(
    cacheKey: string,
    build: () => HTMLElement,
  ): HTMLElement {
    const cached = this._mapMarkerElCache.get(cacheKey);
    if (cached) return cached;
    const el = build();
    this._mapMarkerElCache.set(cacheKey, el);
    return el;
  }

  private _buildHaMapData(lineMetas: TransitLineMeta[]): {
    paths: HaMapPaths[];
    editableLocations: HaMapEditableLocation[];
  } {
    const it = this._isItalian();
    const surfaceHex = this._resolveHexColor('var(--md-sys-color-surface)', '#1c1b1f');
    const primaryHex = this._resolveHexColor('var(--md-sys-color-primary)', '#2196f3');
    const baseTime = new Date();
    const paths: HaMapPaths[] = [];
    const editableLocations: HaMapEditableLocation[] = [];
    this._mapLocationMeta.clear();

    const activeKeys = new Set<string>();

    for (const meta of lineMetas) {
      if (this._mapFocusLine && this._mapFocusLine !== meta.line) continue;
      const strokeHex = this._resolveHexColor(meta.bg, primaryHex);
      const geo = this._findRouteFor(meta.entityId, meta.line, meta.routeKey);

      if (geo && geo.coords.length >= 2) {
        paths.push({
          color: strokeHex,
          name: `${it ? 'Linea' : 'Line'} ${meta.line}`,
          points: geo.coords.map((pt, i) => ({
            point: pt,
            timestamp: new Date(baseTime.getTime() + i * 1000),
          })),
        });

        geo.stops.forEach((st, sIdx) => {
          const isEnd = sIdx === 0 || sIdx === geo.stops.length - 1;
          const dotSize = isEnd ? 9 : 6;
          const border = isEnd ? 2.2 : 1.8;
          const hitSize = 18;
          const id = `stop:${meta.routeKey}:${sIdx}`;
          const cacheKey = `${id}|${strokeHex}|${surfaceHex}|${dotSize}|${border}|ring2`;
          activeKeys.add(cacheKey);
          const selMeta = {
            kind: 'stop' as const,
            title: st.name,
            subtitle: `${it ? 'Linea' : 'Line'} ${meta.line}`,
          };
          this._mapLocationMeta.set(id, selMeta);
          const element = this._getOrCreateMarkerEl(cacheKey, () => {
            const hit = document.createElement('div');
            hit.title = st.name;
            hit.style.cssText = `width:${hitSize}px;height:${hitSize}px;display:grid;place-items:center;cursor:pointer;`;
            const dot = document.createElement('div');
            dot.style.cssText = `width:${dotSize}px;height:${dotSize}px;border-radius:50%;background:${surfaceHex};border:${border}px solid ${strokeHex};box-sizing:border-box;box-shadow:0 1px 2px rgba(0,0,0,0.35);`;
            hit.appendChild(dot);
            hit.addEventListener('click', (ev) => {
              ev.stopPropagation();
              this._mapSelection = selMeta;
            });
            return hit;
          });
          editableLocations.push({
            id,
            location: [st.lat, st.lon],
            element,
            elementSize: [hitSize, hitSize],
            title: st.name,
            locationEditable: false,
            radiusEditable: false,
            activatable: true,
            fit: true,
          });
        });
      } else {
        const pins: Array<{ lat: number; lon: number; name?: string }> = [];
        if (meta.originLat !== undefined && meta.originLon !== undefined) {
          pins.push({ lat: meta.originLat, lon: meta.originLon, name: meta.stopName });
        }
        if (
          meta.destLat !== undefined &&
          meta.destLon !== undefined &&
          (meta.destLat !== meta.originLat || meta.destLon !== meta.originLon)
        ) {
          pins.push({ lat: meta.destLat, lon: meta.destLon, name: meta.destName });
        }
        pins.forEach((p, pIdx) => {
          const id = `pin:${meta.routeKey}:${pIdx}`;
          const cacheKey = `${id}|${strokeHex}|${surfaceHex}|10`;
          activeKeys.add(cacheKey);
          if (p.name) {
            this._mapLocationMeta.set(id, {
              kind: 'stop',
              title: p.name,
              subtitle: `${it ? 'Linea' : 'Line'} ${meta.line}`,
            });
          }
          const element = this._getOrCreateMarkerEl(cacheKey, () => {
            const dot = document.createElement('div');
            dot.style.cssText = `width:10px;height:10px;border-radius:50%;background:${strokeHex};border:2px solid ${surfaceHex};box-sizing:border-box;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,0.3);`;
            return dot;
          });
          editableLocations.push({
            id,
            location: [p.lat, p.lon],
            element,
            elementSize: [10, 10],
            title: p.name || meta.line,
            locationEditable: false,
            radiusEditable: false,
            activatable: Boolean(p.name),
            fit: true,
          });
        });
      }
    }

    const onSurfaceHex = this._resolveHexColor('var(--md-sys-color-on-surface)', '#e3e2e6');
    for (const v of this._liveVehicles) {
      if (this._mapFocusLine && v.line && this._mapFocusLine !== v.line) continue;
      const meta = lineMetas.find((m) => m.line === v.line);
      const geo = meta
        ? this._findRouteFor(meta.entityId, meta.line, meta.routeKey)
        : v.line
          ? this._routeMap.get(v.line)
          : undefined;
      const heading = this._inferVehicleBearing(v, geo);
      const bg = this._resolveHexColor(meta?.bg ?? '', primaryHex);
      const fg = meta?.fg || '#ffffff';
      const id = `veh:${v.line}:${v.id}`;
      const bear = heading !== undefined ? Math.round(heading) : 'none';
      const estTag = v.estimated ? 'est' : 'live';
      const badgeLabel =
        v.label && v.label !== 'Bus'
          ? v.label
          : v.line || v.id;
      const showLabel = Boolean(badgeLabel);
      const cacheKey = `${id}|${bg}|${fg}|${onSurfaceHex}|${bear}|${estTag}|${badgeLabel}|v4`;
      activeKeys.add(cacheKey);
      const vehMeta = {
        kind: 'vehicle' as const,
        title: `${it ? 'Linea' : 'Line'} ${v.line || '•'} · ${badgeLabel}`,
        subtitle: v.estimated
          ? `${v.tripId ? `Corsa ${v.tripId} · ` : ''}${it ? 'Posizione stimata' : 'Estimated position'}`
          : v.tripId
            ? `Corsa ${v.tripId}`
            : it
              ? 'Posizione live'
              : 'Live position',
      };
      this._mapLocationMeta.set(id, vehMeta);
      const element = this._getOrCreateMarkerEl(cacheKey, () => {
        const wrap = document.createElement('div');
        wrap.title = vehMeta.title;
        wrap.style.cssText =
          'display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;pointer-events:auto;';
        // Material 3 rounded directional pointer hugging the circular bus badge
        const arrowSvg =
          heading !== undefined
            ? `<path d="M16 1.5 L21.2 9.2 Q16 7.8 10.8 9.2 Z" fill="${bg}" stroke="${surfaceHex}" stroke-width="1.6" stroke-linejoin="round" transform="rotate(${heading.toFixed(0)} 16 18)"/>`
            : '';
        const dashAttr = v.estimated ? ' stroke-dasharray="2.5 2"' : '';
        const busIconSvg = `<path d="M12 13.5h8c.8 0 1.5.7 1.5 1.5v5c0 .5-.3 1-.8 1.2V22.5a.8.8 0 0 1-1.6 0v-1h-6.2v1a.8.8 0 0 1-1.6 0v-1.3c-.5-.2-.8-.7-.8-1.2v-5c0-.8.7-1.5 1.5-1.5Zm0 1.5v3h8v-3h-8Zm.9 4.2a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm6.2 0a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Z" fill="${fg}"/>`;
        const badgeHtml = `<svg width="32" height="34" viewBox="0 0 32 34" style="overflow:visible;display:block;filter:drop-shadow(0 2px 5px rgba(0,0,0,0.4))">${arrowSvg}<circle cx="16" cy="18" r="11" fill="${bg}" stroke="${surfaceHex}" stroke-width="2"${dashAttr}/>${busIconSvg}</svg>`;
        const labelHtml = showLabel
          ? `<span style="padding:1px 6px;border-radius:9999px;background:${surfaceHex};color:${onSurfaceHex};border:1px solid color-mix(in srgb, ${onSurfaceHex} 18%, transparent);font-size:9.5px;font-weight:700;line-height:13px;letter-spacing:0.01em;font-variant-numeric:tabular-nums;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.38);">${badgeLabel}</span>`
          : '';
        wrap.innerHTML = `${badgeHtml}${labelHtml}`;
        wrap.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this._mapSelection = vehMeta;
        });
        return wrap;
      });
      editableLocations.push({
        id,
        location: [v.lat, v.lon],
        element,
        elementSize: showLabel ? [54, 50] : [32, 34],
        title: vehMeta.title,
        locationEditable: false,
        radiusEditable: false,
        activatable: true,
        fit: true,
      });
    }

    for (const k of Array.from(this._mapMarkerElCache.keys())) {
      if (!activeKeys.has(k)) this._mapMarkerElCache.delete(k);
    }

    return { paths, editableLocations };
  }

  private _onHaMapLocationClicked = (e: CustomEvent<{ id?: string }>): void => {
    const id = e.detail?.id;
    if (!id) return;
    const meta = this._mapLocationMeta.get(id);
    if (meta) this._mapSelection = meta;
  };

  private async _openSheet(
    mode: 'departure' | 'journey' | 'map',
    dep?: NormalizedDeparture,
    journey?: NormalizedJourney,
    lineMetas?: TransitLineMeta[],
  ): Promise<void> {
    if (this._popupOpen && this._dialogEl) {
      if (this._dialogEl.open && this._dialogEl.matches(':modal')) return;
      this._popupOpen = false;
    }
    this._sheetMode = mode;
    this._activeDep = dep ?? null;
    this._activeDepId = dep?.id ?? null;
    this._activeJourney = journey ?? null;
    this._refreshState = 'idle';
    this._scrolledDepKey = null;
    this._mapFocusLine = null;
    this._mapSelection = null;
    if (mode === 'map') {
      if (lineMetas) this._latestLineMetas = lineMetas;
      this._clearHaMapState();
      void this._ensureHaMapLoaded();
      void this._fetchGeoJsonFeeds(true);
    } else if (mode === 'departure') {
      void this._fetchGeoJsonFeeds(false);
      this._startCreepTimer();
    }
    this._popupOpen = true;
    this._isClosing = false;
    await this.updateComplete;
    if (mode === 'map') {
      this._watchHaMap();
    }
    if (this._dialogEl && this._surfaceEl) {
      openModalDialog(this._dialogEl, this._surfaceEl, {
        onRequestClose: () => this._closeSheet(),
        onForceReset: () => {
          this._stopCreepTimer();
          this._clearHaMapState();
          this._popupOpen = false;
          this._isClosing = false;
          this._activeDep = null;
          this._activeDepId = null;
          this._activeJourney = null;
          this._scrolledDepKey = null;
        },
      });
      if (mode === 'departure') {
        this._scrollToBusPosition(false);
      }
    }
  }

  private _scrollToBusPosition(smooth = false): void {
    window.requestAnimationFrame(() => {
      if (!this._popupOpen || this._sheetMode !== 'departure' || !this._dialogEl?.open) return;
      const surface = this._surfaceEl;
      if (!surface) return;
      const surfRect = surface.getBoundingClientRect();
      if (surfRect.height <= 0) return;

      const list = this.renderRoot.querySelector('.dep-stops-list') as HTMLElement | null;
      const busEl = list?.querySelector('.dep-bus-marker') as HTMLElement | null;
      const targetEl =
        busEl ??
        (list?.querySelector('.dep-stop-row.is-current') as HTMLElement | null) ??
        (list?.querySelector('.dep-stop-row.is-user-origin') as HTMLElement | null);
      if (!targetEl) return;

      const targetRect = targetEl.getBoundingClientRect();
      const relTop = targetRect.top - surfRect.top + surface.scrollTop;
      const scrollTop = Math.max(0, relTop - surface.clientHeight / 2 + targetRect.height / 2);

      if (smooth && typeof surface.scrollTo === 'function') {
        surface.scrollTo({ top: scrollTop, behavior: 'smooth' });
      } else {
        surface.scrollTop = scrollTop;
      }

      if (busEl) {
        const depKey = this._activeDepId || this._activeDep?.id || '';
        if (depKey) this._scrolledDepKey = depKey;
      }
    });
  }

  private _startCreepTimer(): void {
    this._stopCreepTimer();
    this._creepTimer = window.setInterval(() => {
      if (this._popupOpen && this._sheetMode === 'departure') {
        this._creepTick += 1;
      }
    }, 2000);
  }

  private _stopCreepTimer(): void {
    if (this._creepTimer !== undefined) {
      window.clearInterval(this._creepTimer);
      this._creepTimer = undefined;
    }
  }

  private _closeSheet(): void {
    if (!this._dialogEl || !this._surfaceEl || this._isClosing) return;
    this._isClosing = true;
    this._stopCreepTimer();
    this._clearHaMapState();
    closeModalDialog(this._dialogEl, this._surfaceEl, () => {
      this._popupOpen = false;
      this._isClosing = false;
      this._activeDep = null;
      this._activeDepId = null;
      this._activeJourney = null;
      this._scrolledDepKey = null;
    });
  }

  private async _handleRefreshDeparture(dep: NormalizedDeparture): Promise<void> {
    if (!this.hass || this._refreshState === 'loading') return;
    this._refreshState = 'loading';
    if (this._refreshResetTimer) {
      window.clearTimeout(this._refreshResetTimer);
      this._refreshResetTimer = undefined;
    }
    try {
      triggerHaptic('selection');
      await Promise.allSettled([
        Promise.resolve(
          this.hass.callService('homeassistant', 'update_entity', { entity_id: dep.entityId }),
        ),
        this._fetchGeoJsonFeeds(true),
      ]);
      this._scrolledDepKey = null;
      this._refreshState = 'done';
    } catch {
      this._refreshState = 'error';
    }
    this._refreshResetTimer = window.setTimeout(() => {
      this._refreshState = 'idle';
      this._refreshResetTimer = undefined;
    }, 1800);
  }

  private _findCurrentBusPosition(
    dep: NormalizedDeparture,
  ): { stopIdx: number; frac: number; isLiveGps: boolean } | null {
    if (!dep.stops.length) return null;
    const lastIdx = dep.stops.length - 1;
    const uOrigin = dep.userOriginIdx !== undefined && dep.userOriginIdx >= 0 ? dep.userOriginIdx : 0;

    // Phase-aware segment range: before reaching user's stop (minutes > 0), only search [0, uOrigin - 1]
    // After/at user's stop (minutes <= 0), search [uOrigin, lastIdx - 1]
    let minSeg = 0;
    let maxSeg = Math.max(0, lastIdx - 1);
    if (uOrigin > 0) {
      if (dep.minutes > 0) {
        minSeg = 0;
        maxSeg = Math.max(0, uOrigin - 1);
      } else {
        minSeg = Math.min(uOrigin, Math.max(0, lastIdx - 1));
        maxSeg = Math.max(minSeg, lastIdx - 1);
      }
    }

    // 1. Compute arrival-time-anchored position FIRST within the active phase
    const searchStart = uOrigin > 0 && dep.minutes <= 0 ? uOrigin : 0;
    const searchEnd = uOrigin > 0 && dep.minutes > 0 ? uOrigin : lastIdx;
    const timed: { idx: number; ms: number }[] = [];
    for (let i = searchStart; i <= searchEnd; i++) {
      const st = dep.stops[i];
      if (!st?.time) continue;
      const tMs = parseTimestampMs(st.time, this._nowMs);
      if (tMs !== null) timed.push({ idx: i, ms: tMs });
    }

    const nowMs = Date.now();
    const veh = this._liveVehicles.find(
      (v) =>
        (dep.tripId && v.tripId === dep.tripId) ||
        (dep.vehicleLabel && v.label && v.label === dep.vehicleLabel),
    );

    // Hard gate: never move the bus before the first timed stop's departure time has passed
    if (timed.length > 0 && nowMs <= timed[0].ms) {
      const key = dep.tripId || dep.vehicleLabel || dep.id;
      this._gpsAnchorMap.delete(key);
      return { stopIdx: timed[0].idx, frac: 0, isLiveGps: Boolean(veh) };
    }

    // Compute per-stop departure gate: highest position allowed at nowMs
    let maxAllowedPos = maxSeg + 1;
    if (timed.length > 0) {
      let lastDepartedK = -1;
      for (let k = 0; k < timed.length; k++) {
        if (timed[k].ms <= nowMs) {
          lastDepartedK = k;
        } else {
          break;
        }
      }
      if (lastDepartedK < timed.length - 1) {
        const nextTimed = timed[lastDepartedK + 1];
        // Allow approaching the next stop, but never pass it before its departure time
        maxAllowedPos = Math.max(minSeg, nextTimed.idx - 0.06);
      }
    }

    let timePos: number | null = null;
    if (timed.length >= 2) {
      if (nowMs <= timed[0].ms) {
        timePos = timed[0].idx;
      } else if (nowMs >= timed[timed.length - 1].ms) {
        timePos = timed[timed.length - 1].idx;
      } else {
        for (let k = 0; k < timed.length - 1; k++) {
          const a = timed[k];
          const b = timed[k + 1];
          if (nowMs >= a.ms && nowMs <= b.ms) {
            const span = b.ms - a.ms;
            const t = span > 0 ? Math.max(0, Math.min(1, (nowMs - a.ms) / span)) : 0;
            timePos = a.idx + t * (b.idx - a.idx);
            break;
          }
        }
      }
    } else if (timed.length === 1) {
      timePos = timed[0].idx;
    }

    // 2. Refine with live GPS vehicle strictly within the arrival-time window
    if (veh && lastIdx > 0) {
      const gatedMaxSeg = Math.min(maxSeg, Math.max(minSeg, Math.floor(maxAllowedPos)));
      const gpsMinSeg =
        timePos !== null ? Math.max(minSeg, Math.floor(timePos) - 2) : minSeg;
      const gpsMaxSeg =
        timePos !== null ? Math.min(gatedMaxSeg, Math.ceil(timePos) + 2) : gatedMaxSeg;

      const cosLat = Math.cos((veh.lat * Math.PI) / 180);
      let bestSeg = -1;
      let bestT = 0;
      let bestScore = Infinity;
      let bestRawDist = Infinity;

      for (let i = gpsMinSeg; i <= gpsMaxSeg; i++) {
        const sA = dep.stops[i];
        const sB = dep.stops[i + 1];
        if (
          sA?.lat === undefined ||
          sA?.lon === undefined ||
          sB?.lat === undefined ||
          sB?.lon === undefined
        ) {
          continue;
        }
        const ax = (sA.lon - veh.lon) * 111320 * cosLat;
        const ay = (sA.lat - veh.lat) * 111320;
        const bx = (sB.lon - veh.lon) * 111320 * cosLat;
        const by = (sB.lat - veh.lat) * 111320;
        const dx = bx - ax;
        const dy = by - ay;
        const lenSq = dx * dx + dy * dy;
        const t = lenSq > 1 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
        const px = ax + t * dx;
        const py = ay + t * dy;
        const dist = Math.hypot(px, py);

        let penalty = 0;

        // Schedule-time consistency: hard-reject segments >4 min off expected arrival time
        const tA = sA.time ? parseTimestampMs(sA.time, this._nowMs) : null;
        const tB = sB.time ? parseTimestampMs(sB.time, this._nowMs) : null;
        if (tA !== null && tB !== null) {
          const segMidMs = tA + t * (tB - tA);
          const timeDiffMin = Math.abs(nowMs - segMidMs) / 60000;
          if (timePos !== null && timeDiffMin > 4) {
            continue;
          }
          penalty += timeDiffMin * 120;
        }

        // Bearing alignment penalty prevents matching same-named stops in the opposite direction
        if (veh.bearing !== undefined && lenSq > 25) {
          const segBearing = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
          const angDiff = Math.abs(((veh.bearing - segBearing + 540) % 360) - 180);
          if (angDiff > 105) {
            penalty += 1500;
          }
        }

        const score = dist + penalty;
        if (score < bestScore) {
          bestScore = score;
          bestRawDist = dist;
          bestSeg = i;
          bestT = t;
        }
      }

      const maxAcceptDist = timePos !== null ? 650 : 2500;
      if (bestSeg >= 0 && bestRawDist <= maxAcceptDist) {
        const key = dep.tripId || dep.vehicleLabel || dep.id;
        const rawPos = Math.min(
          maxAllowedPos,
          Math.max(gpsMinSeg, Math.min(gpsMaxSeg + 1, bestSeg + bestT)),
        );
        const prev = this._gpsAnchorMap.get(key);
        const sameGps =
          prev &&
          Math.abs(prev.lat - veh.lat) < 1e-6 &&
          Math.abs(prev.lon - veh.lon) < 1e-6;

        let pos = rawPos;
        if (sameGps && prev) {
          const sA = dep.stops[Math.floor(prev.pos)];
          const sB = dep.stops[Math.min(lastIdx, Math.floor(prev.pos) + 1)];
          const tA = sA?.time ? parseTimestampMs(sA.time, this._nowMs) : null;
          const tB = sB?.time ? parseTimestampMs(sB.time, this._nowMs) : null;
          if (tA !== null && nowMs < tA) {
            pos = Math.min(maxAllowedPos, prev.pos);
          } else {
            const segDurMs =
              tA !== null && tB !== null && tB > tA
                ? Math.max(35000, Math.min(180000, tB - tA))
                : 75000;
            const elapsedMs = Math.max(0, nowMs - prev.atMs);
            const creep = Math.min(0.85, (elapsedMs / segDurMs) * 0.82);
            pos = Math.min(maxAllowedPos, Math.min(gpsMaxSeg + 1, prev.pos + creep));
          }
        } else {
          // Guard against minor backward GPS jitter on opposite lanes
          if (prev && rawPos < prev.pos && prev.pos - rawPos < 2.5) {
            pos = Math.min(maxAllowedPos, prev.pos);
          }
          this._gpsAnchorMap.set(key, {
            lat: veh.lat,
            lon: veh.lon,
            atMs: nowMs,
            pos,
          });
        }

        const stopIdx = Math.min(lastIdx, Math.floor(pos));
        const frac = stopIdx < lastIdx ? pos - stopIdx : 0;
        if (frac > 0.92 && stopIdx < lastIdx && stopIdx + 1 <= maxAllowedPos) {
          return { stopIdx: stopIdx + 1, frac: 0, isLiveGps: true };
        }
        return { stopIdx, frac, isLiveGps: true };
      }

      // GPS snap rejected (noisy or opposite lane): trust arrival-time anchor while live vehicle reports
      if (timePos !== null) {
        const clamped = Math.min(maxAllowedPos, Math.max(minSeg, Math.min(maxSeg + 1, timePos)));
        const stopIdx = Math.min(lastIdx, Math.floor(clamped));
        const frac = stopIdx < lastIdx ? clamped - stopIdx : 0;
        if (frac > 0.92 && stopIdx < lastIdx && stopIdx + 1 <= maxAllowedPos) {
          return { stopIdx: stopIdx + 1, frac: 0, isLiveGps: true };
        }
        return { stopIdx, frac, isLiveGps: true };
      }
    }

    // 3. Fallback when no live GPS vehicle is reporting
    if (timePos !== null) {
      const stopIdx = Math.min(lastIdx, Math.floor(timePos));
      const frac = stopIdx < lastIdx ? timePos - stopIdx : 0;
      return { stopIdx, frac, isLiveGps: false };
    }

    if (dep.minutes <= 0) {
      return { stopIdx: uOrigin, frac: 0, isLiveGps: false };
    }

    return null;
  }

  private _openMoreInfo(entityId: string): void {
    this._clearHaMapState();
    handoffToNativeDialog(
      this._dialogEl,
      this._surfaceEl,
      () => {
        this._popupOpen = false;
        this._isClosing = false;
        this._activeDep = null;
        this._activeDepId = null;
        this._activeJourney = null;
        this._scrolledDepKey = null;
      },
      () => {
        this.dispatchEvent(
          new CustomEvent('hass-more-info', {
            bubbles: true,
            composed: true,
            detail: { entityId },
          }),
        );
      },
    );
  }

  private _renderNativeHaMap(lineMetas: TransitLineMeta[]) {
    const it = this._isItalian();
    const darkMode = Boolean(this.hass?.themes?.darkMode);
    const { paths, editableLocations } = this._buildHaMapData(lineMetas);

    return html`
      <div class="map-canvas">
        ${this._haMapReady
          ? html`
              <ha-map
                class="native-ha-map"
                .hass=${this.hass}
                .entities=${[]}
                .paths=${paths}
                .editableLocations=${editableLocations}
                .autoFit=${false}
                .fitZones=${false}
                .clusterMarkers=${false}
                .themeMode=${darkMode ? 'dark' : 'light'}
                .darkMode=${darkMode}
                .interactiveZones=${false}
                @editable-location-clicked=${this._onHaMapLocationClicked}
              ></ha-map>
            `
          : html`
              <div class="map-loading-box">
                <m3e-loading-indicator size="28" variant="contained"></m3e-loading-indicator>
              </div>
            `}

        <!-- Single Recenter FAB (no zoom buttons per user request) -->
        <div class="map-fabs">
          <button
            type="button"
            class="m3-small-fab"
            aria-label=${it ? 'Centra mappa' : 'Center map'}
            @click=${() => {
              this._mapFocusLine = null;
              this._fitHaMapBounds(null);
            }}
          >
            <ha-icon icon="mdi:crosshairs-gps"></ha-icon>
          </button>
        </div>
      </div>
    `;
  }

  private _renderSheet(lineMetas: TransitLineMeta[], liveDepartures: NormalizedDeparture[]) {
    const it = this._isItalian();
    this._latestLineMetas = lineMetas;
    const dep =
      this._sheetMode === 'departure'
        ? liveDepartures.find(
            (d) =>
              (this._activeDepId && d.id === this._activeDepId) ||
              (this._activeDep?.tripId && d.tripId === this._activeDep.tripId),
          ) ?? this._activeDep
        : null;
    const journey = this._activeJourney;
    const busPos = dep ? this._findCurrentBusPosition(dep) : null;

    const headerTitle =
      this._sheetMode === 'map'
        ? this._config?.title || this._config?.name || (it ? 'Mappa live' : 'Live map')
        : this._sheetMode === 'journey' && journey
          ? `${journey.from} → ${journey.to}`
          : dep
            ? dep.headsign
            : '';

    const headerSub =
      this._sheetMode === 'map'
        ? `${lineMetas.length} ${it ? 'linee monitorate' : 'tracked lines'}${
            this._liveVehicles.length
              ? ` · ${this._liveVehicles.length} ${
                  this._liveVehicles.every((v) => v.estimated)
                    ? it
                      ? 'mezzi stimati'
                      : 'estimated vehicles'
                    : it
                      ? 'mezzi live'
                      : 'live vehicles'
                }`
              : ''
          }`
        : this._sheetMode === 'journey' && journey
          ? `${journey.legs.length > 1 ? `${journey.legs.length - 1} ${it ? 'cambio' : 'transfer'}` : it ? 'Diretto' : 'Direct'}${journey.totalDurationMin ? ` · ${journey.totalDurationMin} min` : ''}`
          : dep
            ? dep.vehicleLabel || dep.tripId || ''
            : '';

    const moreInfoEntity = journey?.entityId || lineMetas[0]?.entityId;

    return html`
      <dialog
        class="m3e-dialog is-side-sheet"
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closeSheet();
        }}
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closeSheet();
        }}
      >
        <div
          class="m3e-dialog-surface transit-sheet"
          @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
        >
          <!-- Mandatory M3E Header: Bare Close Left | Left-aligned Title | Action Right -->
          <div class="sheet-header">
            <button
              type="button"
              class="m3e-close-btn"
              aria-label=${it ? 'Chiudi' : 'Close'}
              @click=${() => this._closeSheet()}
            >
              <ha-icon icon="mdi:close"></ha-icon>
            </button>

            ${this._sheetMode === 'departure' && dep
              ? html`
                  <span
                    class="line-monogram header-badge"
                    style=${styleMap({ backgroundColor: dep.lineBg, color: dep.lineFg })}
                  >
                    ${dep.line}
                  </span>
                `
              : nothing}

            <div class="sheet-title-col">
              <span class="sheet-title">${headerTitle}</span>
              ${headerSub ? html`<span class="sheet-subtitle">${headerSub}</span>` : nothing}
            </div>

            ${this._sheetMode === 'departure' && dep
              ? html`
                  <div class="header-eta">
                    <span
                      class=${classMap({
                        'header-eta-val': true,
                        [dep.statusKind]: true,
                      })}
                    >
                      ${dep.statusKind === 'cancelled'
                        ? it
                          ? 'Soppressa'
                          : 'Cancelled'
                        : dep.minutes <= 0
                          ? it
                            ? 'In arrivo'
                            : 'Due'
                          : `${dep.minutes} min`}
                    </span>
                    ${(() => {
                      let statusLine = '';
                      if (dep.statusKind === 'delayed' && dep.deltaMin > 0) {
                        statusLine = it
                          ? `Ritardo ${dep.deltaMin} min`
                          : `Delayed ${dep.deltaMin} min`;
                      } else if (dep.statusKind === 'early' && dep.deltaMin > 0) {
                        statusLine = it
                          ? `Anticipo ${dep.deltaMin} min`
                          : `Early by ${dep.deltaMin} min`;
                      } else if (dep.statusKind === 'on_time') {
                        statusLine = it ? 'In orario' : 'On time';
                      } else if (dep.statusKind === 'scheduled') {
                        statusLine = it ? 'Programmato' : 'Scheduled';
                      }
                      return statusLine
                        ? html`<span class=${classMap({ 'header-eta-status': true, [dep.statusKind]: true })}>
                            ${statusLine}
                          </span>`
                        : nothing;
                    })()}
                  </div>
                  <button
                    type="button"
                    class=${classMap({
                      'm3-icon-btn': true,
                      'is-success': this._refreshState === 'done',
                      'is-error': this._refreshState === 'error',
                    })}
                    ?disabled=${this._refreshState === 'loading'}
                    aria-label=${it ? 'Aggiorna posizione' : 'Refresh position'}
                    @click=${() => void this._handleRefreshDeparture(dep)}
                  >
                    ${this._refreshState === 'loading'
                      ? html`<m3e-loading-indicator size="20" variant="default"></m3e-loading-indicator>`
                      : this._refreshState === 'done'
                        ? html`<ha-icon icon="mdi:check"></ha-icon>`
                        : this._refreshState === 'error'
                          ? html`<ha-icon icon="mdi:alert-circle-outline"></ha-icon>`
                          : html`<ha-icon icon="mdi:refresh"></ha-icon>`}
                  </button>
                `
              : moreInfoEntity
                ? html`
                    <button
                      type="button"
                      class="m3-icon-btn"
                      aria-label="More info"
                      @click=${() => this._openMoreInfo(moreInfoEntity)}
                    >
                      <ha-icon icon="mdi:information-outline"></ha-icon>
                    </button>
                  `
                : nothing}
          </div>

          <!-- Native HA Map Pane -->
          ${this._sheetMode === 'map'
            ? html`
                ${this._renderNativeHaMap(lineMetas)}

                ${this._mapSelection
                  ? html`
                      <div class="map-selection-banner">
                        <ha-icon
                          icon=${this._mapSelection.kind === 'vehicle'
                            ? 'mdi:bus'
                            : 'mdi:map-marker-outline'}
                        ></ha-icon>
                        <div class="meta-text">
                          <span class="meta-primary">${this._mapSelection.title}</span>
                          <span class="meta-secondary">${this._mapSelection.subtitle}</span>
                        </div>
                        <button
                          type="button"
                          class="map-dismiss-btn"
                          aria-label=${it ? 'Chiudi dettaglio' : 'Dismiss'}
                          @click=${() => {
                            this._mapSelection = null;
                          }}
                        >
                          <ha-icon icon="mdi:close"></ha-icon>
                        </button>
                      </div>
                    `
                  : nothing}

                <div class="sheet-meta-list">
                  ${lineMetas.map((m) => {
                    const isFocused = this._mapFocusLine === m.line;
                    const vehCount = this._liveVehicles.filter((v) => v.line === m.line).length;
                    return html`
                      <button
                        type="button"
                        class=${classMap({ 'sheet-meta-row': true, 'is-focused': isFocused })}
                        @click=${() => {
                          this._mapFocusLine = isFocused ? null : m.line;
                          this._fitHaMapBounds(this._mapFocusLine);
                        }}
                      >
                        <span
                          class="line-monogram"
                          style=${styleMap({ backgroundColor: m.bg, color: m.fg })}
                        >
                          ${m.line}
                        </span>
                        <div class="meta-text">
                          <span class="meta-primary">
                            ${m.stopName || m.entityId}${m.destName && m.destName !== m.stopName ? ` → ${m.destName}` : ''}
                          </span>
                          <span class="meta-secondary">
                            ${m.quietSource
                              ? it
                                ? 'Sorgente silenziosa'
                                : 'Quiet source'
                              : m.restingLabel ||
                                `${
                                  m.stopsCount
                                    ? `${m.stopsCount} ${it ? 'fermate' : 'stops'}`
                                    : it
                                      ? 'Feed attivo'
                                      : 'Feed active'
                                }${vehCount ? ` · ${vehCount} ${it ? 'mezzi' : 'live'}` : ''}`}
                          </span>
                        </div>
                      </button>
                    `;
                  })}
                </div>
              `
            : nothing}

          <!-- Journey Stepper Timeline with Stops -->
          ${this._sheetMode === 'journey' && journey
            ? html`
                <div class="stepper-card">
                  ${journey.legs.map((leg, i) => {
                    const railColor =
                      leg.lineBg.startsWith('#') ||
                      leg.lineBg.startsWith('hsl') ||
                      leg.lineBg.startsWith('rgb') ||
                      (leg.lineBg.startsWith('var(') && !leg.lineBg.includes('-container'))
                        ? leg.lineBg
                        : 'var(--md-sys-color-primary)';
                    return html`
                      <div class="stepper-leg">
                        <div class="stepper-rail">
                          <span
                            class="rail-dot"
                            style=${styleMap({ backgroundColor: railColor })}
                          ></span>
                          <span
                            class="rail-line"
                            style=${styleMap({ backgroundColor: railColor })}
                          ></span>
                          <span
                            class="rail-dot hollow"
                            style=${styleMap({ borderColor: railColor })}
                          ></span>
                        </div>
                        <div class="stepper-content">
                          <div class="leg-row">
                            <span class="leg-stop">${leg.fromStop}</span>
                            <span class="leg-clock">${leg.departClock}</span>
                          </div>
                          <div class="leg-badge-row">
                            <span
                              class="mini-plate"
                              style=${styleMap({ backgroundColor: leg.lineBg, color: leg.lineFg })}
                            >
                              <ha-icon .icon=${leg.modeIcon}></ha-icon>
                              ${leg.line}
                            </span>
                            ${leg.isRealtime
                              ? html`<span class="rt-tag">${it ? 'Tempo reale' : 'Realtime'}</span>`
                              : html`<span class="sched-tag">${it ? 'Programmato' : 'Scheduled'}</span>`}
                            ${leg.stopsCount
                              ? html`<span class="stops-count-tag">
                                  · ${leg.stopsCount} ${it ? 'fermate' : 'stops'}
                                </span>`
                              : nothing}
                          </div>

                          ${leg.stops.length > 2
                            ? html`
                                <div class="intermediate-stops">
                                  ${leg.stops.slice(1, -1).map(
                                    (st) => html`
                                      <div class="inter-stop-row">
                                        <span
                                          class="inter-dot"
                                          style=${styleMap({ borderColor: railColor })}
                                        ></span>
                                        <span class="inter-name">${st.name}</span>
                                        ${st.time ? html`<span class="inter-time">${st.time}</span>` : nothing}
                                      </div>
                                    `,
                                  )}
                                </div>
                              `
                            : nothing}

                          <div class="leg-row">
                            <span class="leg-stop">${leg.toStop}</span>
                            <span class="leg-clock">
                              ${leg.notStopping
                                ? it
                                  ? 'Non ferma'
                                  : 'Not stopping'
                                : leg.arriveClock}
                            </span>
                          </div>
                        </div>
                      </div>

                      ${i < journey.legs.length - 1
                        ? html`
                            <div class="transfer-pill">
                              <ha-icon icon="mdi:walk"></ha-icon>
                              <span>
                                ${leg.walkMinAfter ?? 2} min ${it ? 'a piedi' : 'walk'} ·
                                ${leg.waitMinAfter ?? 3} min ${it ? 'attesa' : 'wait'}
                              </span>
                            </div>
                          `
                        : nothing}
                    `;
                  })}
                </div>
              `
            : nothing}

          <!-- Single Departure Detail + Route Stops Timeline -->
          ${this._sheetMode === 'departure' && dep
            ? html`
                <div class="dep-detail-card">
                  <!-- Vertical Stops Timeline (only when real-time GPS position is available) -->
                  ${!busPos?.isLiveGps
                    ? html`
                        <div class="dep-no-live-banner" role="status">
                          <ha-icon icon="mdi:map-marker-off-outline"></ha-icon>
                          <div class="dep-no-live-text">
                            <span class="dep-no-live-title">
                              ${it ? 'Posizione live non disponibile' : 'Live position unavailable'}
                            </span>
                            <span class="dep-no-live-sub">
                              ${it
                                ? 'Questo mezzo non sta trasmettendo la posizione GPS in tempo reale.'
                                : 'This vehicle is not reporting its real-time GPS location.'}
                            </span>
                          </div>
                        </div>
                      `
                    : dep.stops.length > 0
                      ? (() => {
                          const dotColor =
                            dep.lineBg.startsWith('#') ||
                            dep.lineBg.startsWith('hsl') ||
                            dep.lineBg.startsWith('rgb') ||
                            (dep.lineBg.startsWith('var(') && !dep.lineBg.includes('-container'))
                              ? dep.lineBg
                              : 'var(--md-sys-color-primary)';
                          const busTopPx = busPos
                            ? (busPos.stopIdx + busPos.frac) * 48 + 24 - 14
                            : null;
                          const railPassedColor = `color-mix(in srgb, ${dotColor} 28%, var(--md-sys-color-surface-container-highest))`;
                          return html`
                            <div class="dep-stops-list">
                              ${dep.stops.map((st, sIdx) => {
                                const isFirst = sIdx === 0;
                                const isEnd = sIdx === dep.stops.length - 1;
                                const isMajor = isFirst || isEnd || Boolean(st.isUserOrigin);
                                const isPassed =
                                  busPos !== null &&
                                  (sIdx < busPos.stopIdx ||
                                    (sIdx === busPos.stopIdx && busPos.frac > 0.08));
                                const isCurrent =
                                  busPos !== null && sIdx === busPos.stopIdx && busPos.frac < 0.15;
                                const isActiveSeg =
                                  busPos !== null && sIdx === busPos.stopIdx && busPos.frac > 0;
                                const splitPct = isActiveSeg
                                  ? Math.min(95, Math.round(50 + busPos.frac * 50))
                                  : 50;
                                const barBg = isActiveSeg
                                  ? `linear-gradient(to bottom, ${railPassedColor} ${splitPct}%, ${dotColor} ${splitPct}%)`
                                  : isPassed
                                    ? railPassedColor
                                    : dotColor;
                                const ringBorder = isPassed ? railPassedColor : dotColor;
                                return html`
                                  <div
                                    class=${classMap({
                                      'dep-stop-row': true,
                                      'is-first': isFirst,
                                      'is-last': isEnd,
                                      'is-major': isMajor,
                                      'is-passed': isPassed,
                                      'is-current': isCurrent,
                                      'is-user-origin': Boolean(st.isUserOrigin),
                                    })}
                                  >
                                    <div class="dep-stop-rail">
                                      <span
                                        class="dep-rail-bar"
                                        style=${styleMap({ background: barBg })}
                                        aria-hidden="true"
                                      ></span>
                                      <span
                                        class="dep-rail-dot"
                                        style=${styleMap({ '--rail-dot-border': ringBorder })}
                                        aria-hidden="true"
                                      ></span>
                                    </div>
                                    <div class="dep-stop-info">
                                      <span class="dep-stop-name">${st.name}</span>
                                    </div>
                                    ${st.time ? html`<span class="dep-stop-time">${st.time}</span>` : nothing}
                                  </div>
                                `;
                              })}
                              ${busTopPx !== null
                                ? html`
                                    <span
                                      class="dep-bus-marker"
                                      style=${styleMap({
                                        top: `${busTopPx}px`,
                                        borderColor: dotColor,
                                        color: dotColor,
                                      })}
                                      title=${it ? 'Posizione attuale' : 'Current position'}
                                    >
                                      <ha-icon class="static-bus-icon" icon="mdi:bus"></ha-icon>
                                    </span>
                                  `
                                : nothing}
                              ${dep.stopsCount && dep.stops.length <= 2
                                ? html`<div class="stops-count-hint">
                                    ${dep.stopsCount} ${it ? 'fermate lungo il percorso' : 'stops along route'}
                                  </div>`
                                : nothing}
                            </div>
                          `;
                        })()
                      : nothing}

                  ${dep.shortTurnStop
                    ? html`
                        <div class="detail-note">
                          <ha-icon icon="mdi:alert-circle-outline"></ha-icon>
                          <span>
                            ${it ? 'Corsa limitata a' : 'Terminates early at'} ${dep.shortTurnStop}
                          </span>
                        </div>
                      `
                    : nothing}
                  ${dep.alertText
                    ? html`
                        <div class="detail-note error">
                          <ha-icon icon="mdi:alert-outline"></ha-icon>
                          <span>${dep.alertText}</span>
                        </div>
                      `
                    : nothing}
                </div>
              `
            : nothing}
        </div>
      </dialog>
    `;
  }

  private _collectStopGroups(): TransitStopGroup[] {
    if (!this.hass) return [];
    const it = this._isItalian();
    const stopEntries = this._resolveStopEntries();
    const maxPerStop = this._config?.max_departures ?? 4;
    const vehicleByTrip = new Map<string, GtfsParsedVehicle>();
    for (const v of this._liveVehicles) {
      if (v.tripId) vehicleByTrip.set(v.tripId, v);
    }

    return stopEntries.map((stop, idx) => {
      const key = `${stop.entity}:${idx}`;
      const ent = this.hass!.states[stop.entity];
      const attrs = (ent?.attributes ?? {}) as Record<string, unknown>;
      const unavailable = !ent || ent.state === 'unavailable' || ent.state === 'unknown';
      const title =
        stop.name ||
        cleanGtfsStr(
          attrs.origin_station_stop_name ?? attrs.stop_name ?? attrs.friendly_name,
        ) ||
        stop.entity;

      const rawDeps = unavailable ? [] : this._extractRawDepartures(ent, '');
      const parsed: NormalizedDeparture[] = [];

      rawDeps.forEach((raw, rIdx) => {
        if (raw.no_boarding) return;
        const depLine =
          cleanGtfsStr(raw.route_short_name ?? raw.route ?? raw.route_id) || '?';
        const { bg: depBg, fg: depFg } = this._resolveLineColor(
          depLine,
          undefined,
          raw.route_color,
          raw.route_text_color,
        );
        const depModeIcon = getModeIcon(
          raw.route_type ?? (attrs.route_route_type as number | string | undefined),
          raw.icon ?? cleanGtfsStr(attrs.icon),
        );
        const depRawStr = raw.departure_realtime || raw.departure_time || raw.departure;
        const depMs = parseTimestampMs(depRawStr, this._nowMs);
        const minutes =
          typeof raw.minutes === 'number' && !Number.isNaN(raw.minutes)
            ? Math.round(raw.minutes)
            : depMs !== null
              ? Math.round((depMs - this._nowMs) / 60000)
              : 0;
        if (minutes < 0 && !(raw.cancelled || raw.not_stopping)) return;
        if ((raw.cancelled || raw.not_stopping) && minutes < -5) return;

        let signedDeltaMin = 0;
        let hasDelayInfo = false;
        if (typeof raw.delay_minutes === 'number' && Number.isFinite(raw.delay_minutes)) {
          signedDeltaMin = Math.round(raw.delay_minutes);
          hasDelayInfo = true;
        } else if (typeof raw.delay_realtime === 'number' && Number.isFinite(raw.delay_realtime)) {
          signedDeltaMin = Math.round(raw.delay_realtime / 60);
          hasDelayInfo = true;
        } else if (typeof raw.delay_rt === 'number' && Number.isFinite(raw.delay_rt)) {
          signedDeltaMin =
            Math.abs(raw.delay_rt) > 60 ? Math.round(raw.delay_rt / 60) : Math.round(raw.delay_rt);
          hasDelayInfo = true;
        } else if (typeof raw.delay === 'number' && Number.isFinite(raw.delay)) {
          signedDeltaMin =
            Math.abs(raw.delay) > 60 ? Math.round(raw.delay / 60) : Math.round(raw.delay);
          hasDelayInfo = true;
        }

        const isRealtime = Boolean(
          raw.real_time || raw.is_realtime || raw.departure_realtime || hasDelayInfo,
        );
        let statusKind: NormalizedDeparture['statusKind'] = 'scheduled';
        if (raw.cancelled) statusKind = 'cancelled';
        else if (raw.not_stopping) statusKind = 'not_stopping';
        else if (isRealtime && signedDeltaMin > 0) statusKind = 'delayed';
        else if (isRealtime && signedDeltaMin < 0) statusKind = 'early';
        else if (isRealtime) statusKind = 'on_time';

        const departClock = formatClock(depRawStr);
        const schedClock = formatClock(raw.scheduled_time || raw.departure_time || raw.departure);
        const arrClock = raw.no_alighting
          ? undefined
          : formatClock(raw.arrival_realtime || raw.arrival_time || raw.arrival);

        const originLabel = cleanGtfsStr(raw.origin_stop ?? raw.stop_name ?? title) || title;
        const headsignLabel =
          cleanGtfsStr(
            raw.headsign ??
              raw.trip_headsign ??
              raw.destination_stop ??
              raw.destination_stop_name ??
              raw.destination,
          ) || depLine;

        const tripId = cleanGtfsStr(raw.trip_id) || undefined;
        const liveVeh = tripId ? vehicleByTrip.get(tripId) : undefined;
        const vehicleLabel =
          cleanGtfsStr(
            liveVeh?.label ??
              raw.vehicle_label ??
              raw.vehicle_id ??
              raw.vehicle ??
              raw.bus_id ??
              raw.matricola,
          ) || undefined;
        const depRouteKey =
          raw.route_id && raw.route_id.includes(':') ? raw.route_id : undefined;
        const builtStops = this._buildStopListForDeparture(
          stop.entity,
          attrs,
          depLine,
          depRouteKey,
          tripId,
          depMs,
          originLabel,
          headsignLabel,
          departClock,
          arrClock,
          toFiniteCoord(raw.origin_lat ?? attrs.latitude),
          toFiniteCoord(raw.origin_lon ?? attrs.longitude),
          raw.dest_lat,
          raw.dest_lon,
          raw.stop_id,
        );

        parsed.push({
          id: `${stop.entity}-stop-${rIdx}-${tripId ?? depLine}-${depRawStr ?? minutes}`,
          entityId: stop.entity,
          tripId,
          vehicleLabel,
          line: depLine,
          lineBg: depBg,
          lineFg: depFg,
          modeIcon: depModeIcon,
          origin: originLabel,
          headsign: headsignLabel,
          minutes,
          departureClock: departClock,
          scheduledClock: schedClock,
          arrivalClock: arrClock,
          durationMin: raw.duration_min,
          statusKind,
          deltaMin: Math.abs(signedDeltaMin),
          signedDeltaMin,
          shortTurnStop: cleanGtfsStr(raw.short_turn_stop) || undefined,
          isRealtime,
          occupancyLevel: 0,
          stopsCount:
            builtStops.userOriginIdx >= 0 && builtStops.userDestIdx > builtStops.userOriginIdx
              ? builtStops.userDestIdx - builtStops.userOriginIdx
              : builtStops.stops.length > 1
                ? builtStops.stops.length - 1
                : raw.stops_count,
          userOriginIdx: builtStops.userOriginIdx,
          userDestIdx: builtStops.userDestIdx,
          originLat: toFiniteCoord(raw.origin_lat ?? attrs.latitude),
          originLon: toFiniteCoord(raw.origin_lon ?? attrs.longitude),
          destLat: raw.dest_lat,
          destLon: raw.dest_lon,
          stops: builtStops.stops,
        });
      });

      parsed.sort((a, b) => a.minutes - b.minutes);
      const upcoming = parsed.slice(0, maxPerStop);
      const collapsed =
        key in this._stopCollapsed ? this._stopCollapsed[key] : Boolean(stop.collapsed);

      const distVal = typeof attrs.distance === 'number' && Number.isFinite(attrs.distance)
        ? `${Math.round(attrs.distance)} m`
        : '';
      const countText = unavailable
        ? it
          ? 'Non disponibile'
          : 'Unavailable'
        : upcoming.length === 0
          ? it
            ? 'Nessuna partenza'
            : 'No departures'
          : `${upcoming.length} ${upcoming.length === 1 ? (it ? 'partenza' : 'departure') : it ? 'partenze' : 'departures'}`;
      const subtitle = distVal ? `${distVal} · ${countText}` : countText;

      return {
        key,
        entityId: stop.entity,
        title,
        subtitle,
        unavailable,
        departures: upcoming,
        collapsed,
      };
    });
  }

  private _renderDepartureRow(dep: NormalizedDeparture, it: boolean) {
    const isStruck = dep.statusKind === 'cancelled' || dep.statusKind === 'not_stopping';
    const struckLabel =
      dep.statusKind === 'cancelled'
        ? it
          ? 'Soppressa'
          : 'Cancelled'
        : dep.statusKind === 'not_stopping'
          ? it
            ? 'Non ferma qui'
            : 'Not stopping here'
          : '';
    const matricolaText = dep.vehicleLabel || dep.tripId || '';

    return html`
      <button
        type="button"
        class=${classMap({
          'seg-item': true,
          struck: isStruck,
          past: dep.minutes < 0 && !isStruck,
        })}
        @click=${() => this._openSheet('departure', dep)}
      >
        <span
          class="line-monogram"
          style=${styleMap({ backgroundColor: dep.lineBg, color: dep.lineFg })}
        >
          ${dep.line}
        </span>

        <div class="item-body">
          <div class="item-headline-row">
            <span class="item-headline">${dep.headsign}</span>
            ${matricolaText
              ? html`<span class="headline-matricola">${matricolaText}</span>`
              : nothing}
          </div>
          <div class="item-supporting">
            ${struckLabel
              ? html`<span class=${classMap({ 'st-label': true, [dep.statusKind]: true })}>
                  ${struckLabel}
                </span>`
              : nothing}
            ${dep.departureClock
              ? html`<span class=${classMap({ 'clock-val': true, struck: isStruck })}>
                  ${struckLabel ? `· ${dep.departureClock}` : dep.departureClock}
                </span>`
              : nothing}
            ${dep.signedDeltaMin !== 0 &&
            dep.scheduledClock &&
            dep.scheduledClock !== dep.departureClock &&
            !isStruck
              ? html`<span class="clock-val struck">(${dep.scheduledClock})</span>`
              : nothing}
            ${this._config?.show_duration && dep.arrivalClock && !isStruck
              ? html`<span>→ ${dep.arrivalClock}</span>`
              : nothing}
            ${dep.shortTurnStop
              ? html`<span class="short-turn">· ${dep.shortTurnStop}</span>`
              : nothing}
          </div>
        </div>

        <div
          class=${classMap({
            'item-trailing': true,
            [dep.statusKind]: !isStruck,
          })}
        >
          ${isStruck
            ? html`<ha-icon class="struck-icon" icon="mdi:cancel"></ha-icon>`
            : html`
                <span class="eta-val">
                  ${dep.minutes <= 0
                    ? dep.minutes < 0
                      ? `${Math.abs(dep.minutes)}`
                      : it
                        ? 'Ora'
                        : 'Now'
                    : dep.minutes}
                </span>
                ${dep.minutes !== 0
                  ? html`<span class="eta-unit">
                      ${dep.minutes < 0 ? (it ? 'fa' : 'ago') : 'min'}
                    </span>`
                  : nothing}
              `}
        </div>
      </button>
    `;
  }

  protected render() {
    const it = this._isItalian();
    const { lineMetas, departures, journeys, alerts, defaultTitle, hasRealtime } =
      this._collectData();
    const stopGroups = this._collectStopGroups();
    const allStopDeps = stopGroups.flatMap((g) => g.departures);
    const effectiveHasRealtime = hasRealtime || allStopDeps.some((d) => d.isRealtime);

    const title =
      this._config?.title ??
      this._config?.name ??
      (defaultTitle || stopGroups[0]?.title || (it ? 'Trasporti' : 'Transit'));

    const selectedTripDest = this._selectedTripKey
      ? normalizePlaceName(this._selectedTripKey.split('→').slice(1).join('→'))
      : '';
    const filteredDeps = departures.filter((d) => {
      if (this._selectedLine && d.line !== this._selectedLine) return false;
      if (selectedTripDest && normalizePlaceName(d.headsign) !== selectedTripDest) return false;
      return true;
    });

    const previousDeps = filteredDeps.filter((d) => d.minutes < 0);
    const upcomingDeps = filteredDeps
      .filter((d) => d.minutes >= 0)
      .slice(0, this._config?.max_departures ?? 4);

    const visibleDeps = this._showPrevious
      ? [...previousDeps.slice(-2), ...upcomingDeps]
      : upcomingDeps;

    const uniqueTripKeys = Array.from(
      new Map(journeys.map((j) => [`${j.from}→${j.to}`, j])).values(),
    );

    const visibleJourneys = (
      this._selectedTripKey
        ? journeys.filter((j) => `${j.from}→${j.to}` === this._selectedTripKey)
        : journeys
    ).slice(0, this._config?.max_departures ?? 4);

    const cardClasses = {
      'transit-root': true,
      'is-wide-card': this._config?.wide !== false,
      'is-transparent': this._config?.transparent === true,
    };

    return html`
      <ha-card class=${classMap(cardClasses)}>
        <!-- Header Row -->
        <div class="header-row">
          <div class="title-group">
            <ha-icon class="header-icon" icon=${this._config?.icon || 'mdi:bus-stop'}></ha-icon>
            <div class="title-col">
              <span class="card-title">${title}</span>
              <span class="feed-sub">
                ${effectiveHasRealtime
                  ? it
                    ? 'Tempo reale · GTFS-RT'
                    : 'Realtime · GTFS-RT'
                  : it
                    ? 'Orario programmato'
                    : 'Scheduled'}
              </span>
            </div>
          </div>

          ${this._config?.show_map !== false && (lineMetas.length > 0 || stopGroups.length > 0)
            ? html`
                <button
                  type="button"
                  class="m3-tonal-btn"
                  @click=${() => this._openSheet('map', undefined, undefined, lineMetas)}
                >
                  <ha-icon icon="mdi:map-outline"></ha-icon>
                  <span>${it ? 'Mappa' : 'Map'}</span>
                </button>
              `
            : nothing}
        </div>

        <!-- Official M3 Outlined Segmented Button (Fermate | Viaggi) -->
        <div
          class="m3e-segmented-btn"
          role="group"
          aria-label=${it ? 'Modalità visualizzazione' : 'View mode'}
        >
          <button
            type="button"
            class=${classMap({ 'm3e-seg-option': true, selected: this._viewMode === 'stops' })}
            aria-pressed=${String(this._viewMode === 'stops')}
            @pointerdown=${m3ePress}
            @click=${() => {
              this._viewMode = 'stops';
            }}
          >
            <span class="m3e-seg-check-wrap ${this._viewMode === 'stops' ? 'is-shown' : ''}">
              <ha-icon class="m3e-seg-check" icon="mdi:check"></ha-icon>
            </span>
            <span>${it ? 'Fermate' : 'Stops'}</span>
          </button>

          <button
            type="button"
            class=${classMap({ 'm3e-seg-option': true, selected: this._viewMode === 'journeys' })}
            aria-pressed=${String(this._viewMode === 'journeys')}
            @pointerdown=${m3ePress}
            @click=${() => {
              this._viewMode = 'journeys';
            }}
          >
            <span class="m3e-seg-check-wrap ${this._viewMode === 'journeys' ? 'is-shown' : ''}">
              <ha-icon class="m3e-seg-check" icon="mdi:check"></ha-icon>
            </span>
            <span>${it ? 'Viaggi' : 'Journeys'}</span>
          </button>
        </div>

        <!-- M3 Filter Chips Row (Journeys tab) -->
        ${this._viewMode === 'journeys' && (lineMetas.length > 0 || uniqueTripKeys.length > 1)
          ? html`
              <div class="chips-row">
                ${lineMetas.map((meta) => {
                  const selected = this._selectedLine === meta.line;
                  const disabled = Boolean(meta.restingLabel);
                  return html`
                    <button
                      type="button"
                      class=${classMap({
                        'm3-filter-chip': true,
                        selected,
                        disabled,
                      })}
                      @click=${() => {
                        this._selectedLine = selected ? null : meta.line;
                      }}
                    >
                      ${selected
                        ? html`<ha-icon class="chip-icon" icon="mdi:check"></ha-icon>`
                        : this._config?.mode_icons !== false
                          ? html`<ha-icon class="chip-icon" .icon=${meta.modeIcon}></ha-icon>`
                          : nothing}
                      <span
                        class="chip-dot"
                        style=${styleMap({ backgroundColor: meta.bg })}
                      ></span>
                      <span>${meta.line}</span>
                      ${meta.restingLabel
                        ? html`<span class="chip-rest">· ${meta.restingLabel}</span>`
                        : nothing}
                      ${meta.hasAlert
                        ? html`<span class="m3-small-badge" aria-label="Alert"></span>`
                        : nothing}
                    </button>
                  `;
                })}

                ${uniqueTripKeys.length > 1
                  ? uniqueTripKeys.map((j) => {
                      const key = `${j.from}→${j.to}`;
                      const selected = this._selectedTripKey === key;
                      return html`
                        <button
                          type="button"
                          class=${classMap({ 'm3-filter-chip': true, selected })}
                          @click=${() => {
                            this._selectedTripKey = selected ? null : key;
                          }}
                        >
                          <span class="chip-check-wrap ${selected ? 'is-shown' : ''}">
                            <ha-icon class="chip-icon" icon="mdi:check"></ha-icon>
                          </span>
                          <span>${j.name}</span>
                        </button>
                      `;
                    })
                  : nothing}

                ${previousDeps.length > 0
                  ? html`
                      <button
                        type="button"
                        class="m3-text-btn ${this._showPrevious ? 'is-expanded' : ''}"
                        @click=${() => {
                          this._showPrevious = !this._showPrevious;
                        }}
                      >
                        <ha-icon class="toggle-chevron" icon="mdi:chevron-down"></ha-icon>
                        <span>${it ? 'Precedenti' : 'Previous'}</span>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        <!-- M3 Filled Card Alert Banner -->
        ${alerts.length > 0
          ? html`
              <div class="m3-alert-card" role="status">
                <ha-icon icon="mdi:alert-circle-outline"></ha-icon>
                <span class="alert-text">${alerts[0]}</span>
              </div>
            `
          : nothing}

        <!-- Tab Content -->
        ${this._viewMode === 'stops'
          ? html`
              <div class="stops-stack">
                ${stopGroups.length === 0
                  ? html`
                      <div class="segmented-list">
                        <div class="seg-item empty">
                          <ha-icon icon="mdi:bus-stop-uncovered"></ha-icon>
                          <span>
                            ${it
                              ? 'Aggiungi fino a 5 fermate GTFS2 dall’editor della card'
                              : 'Add up to 5 GTFS2 stops in the card editor'}
                          </span>
                        </div>
                      </div>
                    `
                  : stopGroups.map((group) => {
                      const nextDep = group.departures[0];
                      const isExpanded = !group.collapsed;
                      return html`
                        <div class="m3e-collapse-group">
                          <button
                            type="button"
                            class="m3e-collapse-header ${isExpanded ? 'expanded' : 'collapsed'}"
                            aria-expanded=${String(isExpanded)}
                            @pointerdown=${m3ePress}
                            @click=${() => this._toggleStopCollapse(group.key, group.collapsed)}
                          >
                            <span class="m3e-collapse-title-wrap">
                              <ha-icon class="m3e-collapse-icon stop-icon" icon="mdi:bus-stop"></ha-icon>
                              <div class="stop-title-col">
                                <span class="stop-title">${group.title}</span>
                                <span class="stop-sub">${group.subtitle}</span>
                              </div>
                            </span>
                            ${!isExpanded && nextDep
                              ? html`
                                  <span
                                    class="stop-next-pill"
                                    style=${styleMap({
                                      backgroundColor: nextDep.lineBg,
                                      color: nextDep.lineFg,
                                    })}
                                  >
                                    ${nextDep.line} ·
                                    ${nextDep.minutes <= 0
                                      ? it
                                        ? 'Ora'
                                        : 'Now'
                                      : `${nextDep.minutes}m`}
                                  </span>
                                `
                              : nothing}
                            <span class="m3e-collapse-chevron-pill">
                              <ha-icon
                                class="m3e-collapse-chevron ${isExpanded ? 'rotated' : ''}"
                                icon="mdi:chevron-down"
                              ></ha-icon>
                            </span>
                          </button>

                          <div class="m3e-collapse ${isExpanded ? 'expanded' : ''}">
                            <div class="m3e-collapse-inner">
                              <div class="segmented-list stop-body">
                                ${group.departures.length === 0
                                  ? html`
                                      <div class="seg-item empty">
                                        <ha-icon icon="mdi:bus-clock"></ha-icon>
                                        <span>
                                          ${group.unavailable
                                            ? it
                                              ? 'Sensore fermata non disponibile'
                                              : 'Stop sensor unavailable'
                                            : it
                                              ? 'Nessuna partenza prevista'
                                              : 'No upcoming departures'}
                                        </span>
                                      </div>
                                    `
                                  : group.departures.map((dep) =>
                                      this._renderDepartureRow(dep, it),
                                    )}
                              </div>
                            </div>
                          </div>
                        </div>
                      `;
                    })}
              </div>
            `
          : html`
              <div class="segmented-list">
                ${visibleDeps.length === 0 && visibleJourneys.length === 0
                  ? html`
                      <div class="seg-item empty">
                        <ha-icon icon="mdi:bus-clock"></ha-icon>
                        <span>${it ? 'Nessuna partenza prevista' : 'No upcoming departures'}</span>
                      </div>
                    `
                  : visibleDeps.map((dep) => this._renderDepartureRow(dep, it))}
              </div>

              ${visibleJourneys.length > 0
                ? html`
                    <div class="segmented-list journeys-extra">
                      ${visibleJourneys.map(
                        (j) => html`
                          <button
                            type="button"
                            class="seg-item"
                            @click=${() => this._openSheet('journey', undefined, j)}
                          >
                            <span
                              class="line-monogram"
                              style=${styleMap({
                                backgroundColor: j.legs[0].lineBg,
                                color: j.legs[0].lineFg,
                              })}
                            >
                              ${j.legs[0].line}
                            </span>

                            <div class="item-body">
                              <span class="item-headline">${j.from} → ${j.to}</span>
                              <div class="item-supporting">
                                <span>${j.legs.map((l) => l.line).join(' → ')}</span>
                                ${j.totalDurationMin
                                  ? html`<span>· ${j.totalDurationMin} min</span>`
                                  : nothing}
                                ${j.legs.length > 1
                                  ? html`<span>· ${j.legs.length - 1} ${it ? 'cambio' : 'transfer'}</span>`
                                  : nothing}
                              </div>
                            </div>

                            <div class="item-trailing">
                              <span class="eta-val">${j.minutesUntilDepart}</span>
                              <span class="eta-unit">min</span>
                            </div>
                          </button>
                        `,
                      )}
                    </div>
                  `
                : nothing}
            `}
      </ha-card>

      ${this._popupOpen ? this._renderSheet(lineMetas, [...departures, ...allStopDeps]) : nothing}
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      :host {
        display: block;
        height: auto;
      }

      ha-card.transit-root {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-height: 200px;
        padding: 16px;
        box-sizing: border-box;
        overflow: hidden;
        color: var(--md-sys-color-on-surface);
      }

      ha-card.transit-root.is-transparent {
        background: transparent !important;
        box-shadow: none !important;
        border: 0 !important;
        padding: 4px 2px;
      }

      /* Header */
      .header-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .title-group {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }

      .header-icon {
        --mdc-icon-size: 24px;
        color: var(--md-sys-color-primary);
        flex-shrink: 0;
      }

      .title-col {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .card-title {
        font-size: 16px;
        font-weight: 600;
        line-height: 22px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .feed-sub {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .m3-tonal-btn {
        appearance: none;
        border: none;
        cursor: pointer;
        height: 40px;
        padding: 0 16px;
        border-radius: 20px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
        font-family: inherit;
        font-size: 13.5px;
        font-weight: 600;
        flex-shrink: 0;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-tonal-btn:active {
        transform: scale(0.95);
        border-radius: 12px;
      }

      .m3-tonal-btn ha-icon {
        --mdc-icon-size: 18px;
      }

      /* Official M3 Filter Chips (8px radius, smooth elevation/container & checkmark transition) */
      .chips-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .m3-filter-chip {
        position: relative;
        appearance: none;
        border: 1px solid var(--md-sys-color-outline);
        background-color: transparent;
        color: var(--md-sys-color-on-surface-variant);
        height: 32px;
        padding: 0 12px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          background-color 200ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1),
          padding 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-filter-chip:hover {
        background-color: color-mix(in srgb, var(--md-sys-color-on-surface) 8%, transparent);
      }

      .m3-filter-chip.selected {
        border-color: transparent;
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
        font-weight: 600;
      }

      .m3-filter-chip.disabled {
        opacity: 0.56;
      }

      .chip-check-wrap {
        display: inline-flex;
        align-items: center;
        width: 0;
        opacity: 0;
        margin-right: 0;
        overflow: hidden;
        transform: scale(0.5);
        transition:
          width 200ms cubic-bezier(0.2, 0, 0, 1),
          margin-right 200ms cubic-bezier(0.2, 0, 0, 1),
          opacity 160ms ease,
          transform 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .chip-check-wrap.is-shown {
        width: 16px;
        margin-right: 4px;
        opacity: 1;
        transform: scale(1);
      }

      .chip-icon {
        --mdc-icon-size: 16px;
      }

      .chip-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        flex-shrink: 0;
      }

      .chip-rest {
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .m3-small-badge {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: var(--md-sys-color-error);
        flex-shrink: 0;
      }

      .m3-text-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--md-sys-color-primary);
        height: 32px;
        padding: 0 10px;
        border-radius: 16px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        margin-left: auto;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 180ms ease;
      }

      .m3-text-btn.is-expanded {
        background-color: color-mix(in srgb, var(--md-sys-color-primary) 12%, transparent);
      }

      .toggle-chevron {
        --mdc-icon-size: 18px;
        transition: transform 240ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-text-btn.is-expanded .toggle-chevron {
        transform: rotate(180deg);
      }

      /* M3 Filled Alert Card */
      .m3-alert-card {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        border-radius: 12px;
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
        font-size: 13px;
        font-weight: 500;
      }

      .m3-alert-card ha-icon {
        --mdc-icon-size: 20px;
        flex-shrink: 0;
      }

      .alert-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* Collapsible Stops Tab (reuses .m3e-collapse* primitive) */
      .stops-stack {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .stop-icon {
        color: var(--md-sys-color-primary);
      }

      .stop-title-col {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .stop-title {
        font-size: 14.5px;
        font-weight: 500;
        line-height: 19px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .stop-sub {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .stop-next-pill {
        padding: 3px 9px;
        border-radius: 9999px;
        font-size: 11.5px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }

      .stop-body .seg-item:first-child {
        border-top-left-radius: 4px;
        border-top-right-radius: 4px;
      }

      .journeys-extra {
        margin-top: 8px;
      }

      /* M3 Expressive Segmented List Items */
      .segmented-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .seg-item {
        appearance: none;
        border: none;
        width: 100%;
        text-align: left;
        font-family: inherit;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 4px;
        background-color: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .seg-item:active:not(.empty) {
        transform: scale(0.985);
      }

      .seg-item:first-child {
        border-top-left-radius: 16px;
        border-top-right-radius: 16px;
      }

      .seg-item:last-child {
        border-bottom-left-radius: 16px;
        border-bottom-right-radius: 16px;
      }

      .seg-item.highlighted {
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .seg-item.struck,
      .seg-item.past {
        opacity: 0.65;
      }

      .seg-item.empty {
        justify-content: center;
        cursor: default;
        padding: 20px 14px;
        color: var(--md-sys-color-on-surface-variant);
        font-size: 13.5px;
      }

      .line-monogram {
        width: 40px;
        height: 40px;
        border-radius: 20px;
        display: grid;
        place-items: center;
        font-size: 13px;
        font-weight: 700;
        flex-shrink: 0;
      }

      .line-monogram.large {
        width: 48px;
        height: 48px;
        border-radius: 24px;
        font-size: 15px;
      }

      .item-body {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .item-headline-row {
        display: flex;
        align-items: baseline;
        gap: 6px;
        min-width: 0;
      }

      .item-headline {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 20px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .headline-matricola {
        font-size: 11.5px;
        font-weight: 400;
        font-style: italic;
        color: var(--md-sys-color-on-surface-variant);
        opacity: 0.78;
        flex-shrink: 0;
      }

      .seg-item.highlighted .headline-matricola {
        color: var(--md-sys-color-on-primary-container);
      }

      .item-supporting {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
        font-size: 12.5px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .seg-item.highlighted .item-supporting {
        color: var(--md-sys-color-on-primary-container);
        opacity: 0.9;
      }

      .st-label.on_time,
      .st-label.early {
        color: var(--success-color, #4caf50);
        font-weight: 600;
      }

      .st-label.delayed,
      .st-label.cancelled,
      .st-label.not_stopping {
        color: var(--md-sys-color-error);
        font-weight: 600;
      }

      .clock-val.struck {
        text-decoration: line-through;
        opacity: 0.7;
      }

      .matricola-chip {
        padding: 1px 6px;
        border-radius: 6px;
        font-size: 10.5px;
        font-weight: 600;
        background-color: color-mix(in srgb, currentColor 12%, transparent);
      }

      .short-turn {
        font-weight: 600;
      }

      .item-trailing {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      .item-trailing.on_time,
      .item-trailing.early {
        color: var(--success-color, #4caf50);
      }

      .item-trailing.delayed {
        color: var(--md-sys-color-error);
      }

      .eta-val {
        font-size: 20px;
        font-weight: 600;
        line-height: 1.1;
      }

      .eta-unit {
        font-size: 11px;
        opacity: 0.8;
      }

      .struck-icon {
        color: var(--md-sys-color-error);
        --mdc-icon-size: 22px;
      }

      /* Modal Bottom Sheet */
      .transit-sheet {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: var(--m3e-close-inset) var(--m3e-close-inset) calc(12px + env(safe-area-inset-bottom, 0px));
        background-color: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
      }

      .sheet-header {
        display: flex;
        align-items: flex-start;
        gap: 10px;
      }

      .line-monogram.header-badge {
        width: 32px;
        height: 32px;
        border-radius: 16px;
        font-size: 12px;
      }

      .header-eta {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      .header-eta-val {
        font-size: 16px;
        font-weight: 700;
        line-height: 1.15;
      }

      .header-eta-val.on_time,
      .header-eta-val.early,
      .header-eta-status.on_time,
      .header-eta-status.early {
        color: var(--success-color, #4caf50);
      }

      .header-eta-val.delayed,
      .header-eta-val.cancelled,
      .header-eta-status.delayed,
      .header-eta-status.cancelled {
        color: var(--md-sys-color-error);
      }

      .header-eta-status {
        font-size: 11px;
        font-weight: 600;
        line-height: 1.15;
        white-space: nowrap;
        color: var(--md-sys-color-on-surface-variant);
      }

      .sheet-title-col {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .sheet-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .sheet-subtitle {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        opacity: 0.85;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .m3-icon-btn {
        appearance: none;
        border: none;
        cursor: pointer;
        width: 44px;
        height: 44px;
        border-radius: 9999px;
        display: grid;
        place-items: center;
        background-color: transparent;
        color: var(--md-sys-color-on-surface);
        flex-shrink: 0;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1),
          background-color 200ms ease,
          color 200ms ease;
      }

      .m3-icon-btn:hover:not(:disabled) {
        background-color: color-mix(in srgb, currentColor 8%, transparent);
      }

      .m3-icon-btn:active:not(:disabled) {
        transform: scale(0.92);
        border-radius: 12px;
      }

      .m3-icon-btn.is-success {
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        border-radius: 14px;
      }

      .m3-icon-btn.is-error {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
        border-radius: 14px;
      }

      .map-dismiss-btn {
        appearance: none;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        flex: 0 0 32px;
        width: 32px;
        height: 32px;
        margin-left: auto;
      }

      .map-dismiss-btn ha-icon {
        --mdc-icon-size: 18px;
      }

      /* Native Home Assistant Map Canvas */
      .map-canvas {
        position: relative;
        width: 100%;
        height: 260px;
        border-radius: 20px;
        overflow: hidden;
        background-color: var(--md-sys-color-surface-container-highest);
      }

      .native-ha-map {
        display: block;
        width: 100%;
        height: 100%;
      }

      .map-loading-box {
        width: 100%;
        height: 100%;
        display: grid;
        place-items: center;
      }

      .map-overlay-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 450;
      }

      .map-interactive-dot {
        pointer-events: auto;
        cursor: pointer;
      }

      .map-selection-banner {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 16px;
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .map-selection-banner ha-icon {
        --mdc-icon-size: 20px;
        flex-shrink: 0;
      }

      .map-fabs {
        position: absolute;
        right: 12px;
        top: 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        z-index: 500;
      }

      .m3-small-fab {
        appearance: none;
        border: none;
        cursor: pointer;
        width: 36px;
        height: 36px;
        border-radius: 12px;
        display: grid;
        place-items: center;
        background-color: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
        -webkit-tap-highlight-color: transparent;
        transition:
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms ease;
      }

      .m3-small-fab:active {
        transform: scale(0.92);
      }

      .m3-small-fab.locked {
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .sheet-meta-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .sheet-meta-row {
        appearance: none;
        border: 1.5px solid transparent;
        width: 100%;
        text-align: left;
        font-family: inherit;
        color: var(--md-sys-color-on-surface);
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 12px;
        border-radius: 16px;
        background-color: var(--md-sys-color-surface-container-high);
        transition:
          border-color 180ms ease,
          background-color 180ms ease;
      }

      .sheet-meta-row.is-focused {
        border-color: var(--md-sys-color-primary);
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .meta-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .meta-primary {
        font-size: 13.5px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .meta-secondary {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

      /* Stepper & Departure Detail (no sub-card wrapper per M3E timeline rule) */
      .stepper-card,
      .dep-detail-card {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 0;
        background: transparent;
        border-radius: 0;
      }

      .stepper-leg {
        display: flex;
        gap: 12px;
      }

      .stepper-rail {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 4px 0;
      }

      .rail-dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
      }

      .rail-dot.hollow {
        background: transparent;
        border: 2px solid;
        box-sizing: border-box;
      }

      .rail-line {
        width: 3px;
        flex: 1;
        min-height: 36px;
        margin: 2px 0;
        border-radius: 2px;
      }

      .stepper-content {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .leg-row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        font-size: 14px;
        font-weight: 600;
      }

      .leg-clock {
        font-variant-numeric: tabular-nums;
      }

      .leg-badge-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }

      .mini-plate {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 8px;
        font-size: 12px;
        font-weight: 700;
      }

      .mini-plate ha-icon {
        --mdc-icon-size: 14px;
      }

      .rt-tag {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--success-color, var(--md-sys-color-primary));
      }

      .sched-tag,
      .stops-count-tag {
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .intermediate-stops {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 4px 0;
        max-height: 220px;
        overflow-y: auto;
      }

      .inter-stop-row {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .inter-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        border: 1.5px solid;
        flex-shrink: 0;
      }

      .inter-name {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .inter-time {
        font-variant-numeric: tabular-nums;
      }

      .inter-more {
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant);
        padding-left: 14px;
      }

      .transfer-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        align-self: flex-start;
        padding: 4px 12px;
        border-radius: 14px;
        background-color: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface-variant);
        font-size: 12px;
        font-weight: 600;
      }

      .detail-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .detail-eta {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
      }

      .detail-eta-val {
        font-size: 26px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .detail-eta-val.on_time,
      .detail-eta-val.early {
        color: var(--success-color, #4caf50);
      }

      .detail-eta-val.delayed,
      .detail-eta-val.cancelled {
        color: var(--md-sys-color-error);
      }

      .detail-eta-sub {
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .detail-status-line {
        font-size: 12.5px;
        font-weight: 600;
        margin-top: 2px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .detail-status-line.on_time,
      .detail-status-line.early {
        color: var(--success-color, #4caf50);
      }

      .detail-status-line.delayed,
      .detail-status-line.cancelled {
        color: var(--md-sys-color-error);
      }

      .dep-no-live-banner {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 14px 16px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
      }

      .dep-no-live-banner ha-icon {
        --mdc-icon-size: 22px;
        flex-shrink: 0;
      }

      .dep-no-live-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .dep-no-live-title {
        font-size: 13.5px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface);
      }

      .dep-no-live-sub {
        font-size: 12px;
        line-height: 1.35;
      }

      .dep-stops-list {
        position: relative;
        display: flex;
        flex-direction: column;
        padding-top: 0;
        max-height: none;
        overflow-y: visible;
      }

      .dep-stop-row {
        display: flex;
        align-items: center;
        gap: 14px;
        height: 48px;
        min-height: 48px;
        box-sizing: border-box;
        padding: 0 4px;
      }

      .dep-stop-row.is-passed .dep-stop-name,
      .dep-stop-row.is-passed .dep-stop-time {
        color: var(--md-sys-color-on-surface-variant);
        opacity: 0.6;
      }

      .dep-stop-rail {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        align-self: stretch;
        width: 32px;
        flex-shrink: 0;
      }

      .dep-rail-bar {
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
        top: 0;
        bottom: 0;
        width: 14px;
      }

      .dep-stop-row.is-first .dep-rail-bar {
        top: 50%;
        border-radius: 7px 7px 0 0;
      }

      .dep-stop-row.is-last .dep-rail-bar {
        bottom: 50%;
        border-radius: 0 0 7px 7px;
      }

      .dep-stop-row.is-first.is-last .dep-rail-bar {
        display: none;
      }

      .dep-rail-dot {
        position: relative;
        z-index: 1;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: color-mix(
          in srgb,
          var(--md-sys-color-surface, #ffffff) 78%,
          transparent
        );
        flex-shrink: 0;
      }

      .dep-stop-row.is-passed .dep-rail-dot:not(.is-first-dot) {
        opacity: 0.7;
      }

      .dep-stop-row.is-user-origin:not(.is-first):not(.is-last) .dep-rail-dot {
        width: 14px;
        height: 14px;
        background-color: var(--md-sys-color-surface, #ffffff);
        border: 3px solid var(--rail-dot-border, var(--md-sys-color-primary));
        box-sizing: border-box;
        opacity: 1;
      }

      .dep-stop-row.is-first .dep-rail-dot,
      .dep-stop-row.is-last .dep-rail-dot {
        width: 18px;
        height: 18px;
        background-color: var(--md-sys-color-surface, #ffffff);
        border: 4px solid var(--rail-dot-border, var(--md-sys-color-primary));
        box-sizing: border-box;
        opacity: 1;
      }

      .dep-bus-marker {
        position: absolute;
        left: 6px;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        box-sizing: border-box;
        background-color: var(--md-sys-color-surface, #ffffff);
        border: 2.5px solid;
        display: grid;
        place-items: center;
        z-index: 2;
        pointer-events: none;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
        transition: top 1.4s cubic-bezier(0.2, 0, 0, 1);
      }

      .static-bus-icon {
        --mdc-icon-size: 16px;
      }

      .dep-stop-info {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .dep-stop-name {
        font-size: 15px;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .dep-stop-row.is-current .dep-stop-name {
        font-weight: 600;
      }

      .dep-stop-time {
        font-size: 15px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant);
      }

      .stops-count-hint {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
        padding: 4px 0 0 24px;
      }

      .detail-note {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 12px;
        background-color: var(--md-sys-color-surface);
        font-size: 13px;
      }

      .detail-note.error {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-transit-card': M3eTransitCard;
  }
}
