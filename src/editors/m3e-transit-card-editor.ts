import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HomeAssistant,
  M3ETransitCardConfig,
  M3ETransitStopEntry,
  M3ETransitTripConfig,
} from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import {
  cleanGtfsStr,
  fetchGtfsJsonShared,
  isAnyGtfsSensor,
  isGtfsLocalStopSensor,
  parseRouteGeoJson,
  placeResolver,
  planTrips,
  resolveGtfsSensorUrls,
  sliceRouteStops,
  type GtfsParsedStop,
  type TripRide,
} from '../utils/gtfs-transit';
import { buildM3BadgeTonalPalette } from '../utils/m3-color-harmony';

interface PlaceRow {
  name: string;
  stops: string[];
}

const MAX_STOPS = 5;

function normalizeStops(
  raw?: Array<string | M3ETransitStopEntry>,
): M3ETransitStopEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((s) => (typeof s === 'string' ? { entity: s } : { ...s }))
    .slice(0, MAX_STOPS);
}

function normalizeTrips(
  raw?: Array<[string, string] | M3ETransitTripConfig>,
): M3ETransitTripConfig[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((t) =>
    Array.isArray(t) ? { from: t[0] ?? '', to: t[1] ?? '' } : { ...t },
  );
}

@customElement('m3e-transit-card-editor')
export class M3ETransitCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETransitCardConfig;
  @state() private _stopsByEntity: Record<string, GtfsParsedStop[]> = {};
  @state() private _loadingStops = false;

  private _lastLoadSig = '';

  public setConfig(config: M3ETransitCardConfig): void {
    const list = Array.isArray(config.entities)
      ? config.entities.filter(Boolean)
      : Array.isArray(config.lines)
        ? config.lines
            .map((l) => (typeof l === 'string' ? l : l.entity))
            .filter(Boolean)
        : config.entity
          ? [config.entity]
          : [];

    this._config = {
      max_departures: config.max_departures ?? 4,
      max_transfer_wait: config.max_transfer_wait ?? 120,
      max_changes: config.max_changes ?? 3,
      show_duration: config.show_duration !== false,
      show_previous: config.show_previous === true,
      show_map: config.show_map !== false,
      mode_icons: config.mode_icons !== false,
      wide: config.wide !== false,
      transparent: config.transparent === true,
      ...config,
      entities: list,
      title: config.title ?? config.name,
    };
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if ((changedProps.has('hass') || changedProps.has('_config')) && this.hass && this._config) {
      const entities = this._config.entities ?? [];
      const sig = `${entities.join(',')}|${this._config.route_url ?? ''}|${this._config.positions_url ?? ''}`;
      if (sig !== this._lastLoadSig) {
        this._lastLoadSig = sig;
        void this._loadEditorRoutes();
      }
    }
  }

  private get _isIt(): boolean {
    return getLocale(this.hass).toLowerCase().startsWith('it');
  }

  private _emit(next: M3ETransitCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private async _loadEditorRoutes(): Promise<void> {
    if (!this.hass || !this._config) return;
    const entities = this._config.entities ?? [];
    if (!entities.length) {
      this._stopsByEntity = {};
      return;
    }

    this._loadingStops = true;
    const nextStops: Record<string, GtfsParsedStop[]> = {};

    await Promise.all(
      entities.map(async (entityId) => {
        const urls = resolveGtfsSensorUrls(this.hass, entityId, {
          positions_url: this._config?.positions_url,
          route_url: this._config?.route_url,
        });
        const attrs = (this.hass?.states[entityId]?.attributes ?? {}) as Record<string, unknown>;
        const collected: GtfsParsedStop[] = [];
        const seenNames = new Set<string>();

        for (const item of urls) {
          if (!item.routeUrl) continue;
          const gj = await fetchGtfsJsonShared(item.routeUrl, 5 * 60000);
          if (!gj) continue;
          const parsed = parseRouteGeoJson(gj, item.routeKey, item.routeUrl, item.lineHint);
          if (!parsed) continue;
          const sliced = sliceRouteStops(parsed, attrs);
          for (const st of sliced) {
            const key = st.name.toLowerCase();
            if (seenNames.has(key)) continue;
            seenNames.add(key);
            collected.push(st);
          }
        }
        nextStops[entityId] = collected;
      }),
    );

    this._stopsByEntity = nextStops;
    this._loadingStops = false;
  }

  private _gtfsCandidateEntities(): string[] | undefined {
    if (!this.hass) return undefined;
    const selected = this._config?.entities ?? [];
    const found = Object.keys(this.hass.states).filter((id) =>
      isAnyGtfsSensor(id, this.hass!.states[id]),
    );
    const merged = Array.from(new Set([...found, ...selected]));
    return merged.length > 0 ? merged.sort((a, b) => a.localeCompare(b)) : undefined;
  }

  private _discoverLines(): string[] {
    const set = new Set<string>();
    const ids = this._config?.entities ?? [];
    for (const id of ids) {
      const attrs = (this.hass?.states[id]?.attributes ?? {}) as Record<string, unknown>;
      const routeShort = cleanGtfsStr(
        attrs.route_route_short_name ?? attrs.route_short_name ?? attrs.route_route_id,
      );
      if (routeShort) set.add(routeShort);
      if (Array.isArray(attrs.next_departures_lines)) {
        for (const item of attrs.next_departures_lines) {
          if (item && typeof item === 'object') {
            const r = cleanGtfsStr(
              (item as Record<string, unknown>).route_short_name ??
                (item as Record<string, unknown>).route,
            );
            if (r) set.add(r);
          } else if (typeof item === 'string') {
            const m = item.match(/\(([^/()]+)(?:\/[^)]*)?\)\s*$/);
            if (m && m[1] && m[1].trim().toLowerCase() !== 'none') {
              set.add(m[1].trim());
            }
          }
        }
      }
    }
    for (const k of Object.keys(this._config?.line_colors ?? {})) {
      if (k) set.add(k);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  private _editorRides(): TripRide[] {
    const placeOf = placeResolver(this._config?.places);
    const out: TripRide[] = [];
    for (const entityId of this._config?.entities ?? []) {
      const attrs = (this.hass?.states[entityId]?.attributes ?? {}) as Record<string, unknown>;
      const stops = this._stopsByEntity[entityId] ?? [];
      if (stops.length >= 2) {
        out.push({
          entity: entityId,
          stops: stops.map((s) => ({
            name: s.name,
            key: placeOf(s.name).key,
            board: !s.noBoard,
            alight: !s.noAlight,
          })),
        });
      } else {
        const o = cleanGtfsStr(attrs.origin_station_stop_name ?? attrs.stop_name);
        const d = cleanGtfsStr(attrs.destination_station_stop_name);
        if (o && d && o.toLowerCase() !== d.toLowerCase()) {
          out.push({
            entity: entityId,
            stops: [
              { name: o, key: placeOf(o).key, board: true, alight: true },
              { name: d, key: placeOf(d).key, board: true, alight: true },
            ],
          });
        }
      }
    }
    return out;
  }

  private _allStopOptions(): Array<{ value: string; label: string }> {
    const set = new Set<string>();
    const add = (v: unknown) => {
      const s = cleanGtfsStr(v);
      if (s) set.add(s);
    };

    for (const placeName of Object.keys(this._config?.places ?? {})) {
      add(placeName);
    }
    for (const stops of Object.values(this._stopsByEntity)) {
      for (const s of stops) add(s.name);
    }
    for (const id of this._config?.entities ?? []) {
      const attrs = (this.hass?.states[id]?.attributes ?? {}) as Record<string, unknown>;
      add(attrs.origin_station_stop_name ?? attrs.stop_name);
      add(attrs.destination_station_stop_name);
      if (Array.isArray(attrs.next_departures_lines)) {
        for (const row of attrs.next_departures_lines) {
          if (row && typeof row === 'object') {
            add((row as Record<string, unknown>).stop_name);
            add((row as Record<string, unknown>).headsign);
          }
        }
      }
    }
    for (const t of normalizeTrips(this._config?.trips)) {
      add(t.from);
      add(t.to);
    }

    return Array.from(set)
      .sort((a, b) => a.localeCompare(b))
      .map((s) => ({ value: s, label: s }));
  }

  private _onFormChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    const next: M3ETransitCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3ETransitCardConfig>),
    };
    if (!next.title) delete next.title;
    delete next.name;
    if (!next.icon) delete next.icon;
    if (!next.positions_url) delete next.positions_url;
    if (!next.route_url) delete next.route_url;
    if (Array.isArray(next.entities) && Array.isArray(next.lines)) {
      const hasComplexLine = next.lines.some((l) => typeof l !== 'string');
      if (!hasComplexLine) delete next.lines;
    }
    this._emit(next);
  };

  private _onColorsChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    const raw = e.detail.value ?? {};
    const nextColors: Record<string, string> = {};
    for (const [k, val] of Object.entries(raw)) {
      if (!k.startsWith('line_')) continue;
      const lineName = k.slice(5);
      if (typeof val === 'string' && val.trim() && val.trim().toLowerCase() !== 'none') {
        nextColors[lineName] = val.trim();
      }
    }
    const next: M3ETransitCardConfig = { ...this._config };
    if (Object.keys(nextColors).length > 0) {
      next.line_colors = nextColors;
    } else {
      delete next.line_colors;
    }
    this._emit(next);
  };

  private _stopCandidateEntities(): string[] | undefined {
    if (!this.hass) return undefined;
    const selected = normalizeStops(this._config?.stops).map((s) => s.entity).filter(Boolean);
    const localStops = Object.keys(this.hass.states).filter((id) =>
      isGtfsLocalStopSensor(id, this.hass!.states[id]),
    );
    const anyGtfs = Object.keys(this.hass.states).filter((id) =>
      isAnyGtfsSensor(id, this.hass!.states[id]),
    );
    const merged = Array.from(
      new Set([...(localStops.length > 0 ? localStops : anyGtfs), ...anyGtfs, ...selected]),
    );
    return merged.length > 0 ? merged.sort((a, b) => a.localeCompare(b)) : undefined;
  }

  private _addStop(): void {
    if (!this._config) return;
    const stops = normalizeStops(this._config.stops);
    if (stops.length >= MAX_STOPS) return;
    stops.push({ entity: '' });
    this._emit({ ...this._config, stops });
  }

  private _onStopChanged(idx: number, e: CustomEvent<{ value: Record<string, unknown> }>): void {
    e.stopPropagation();
    if (!this._config) return;
    const stops = normalizeStops(this._config.stops);
    if (!stops[idx]) return;
    const v = e.detail.value ?? {};
    const entry: M3ETransitStopEntry = {
      entity: cleanGtfsStr(v.entity),
      ...(cleanGtfsStr(v.name) ? { name: cleanGtfsStr(v.name) } : {}),
      ...(v.collapsed === true ? { collapsed: true } : {}),
    };
    stops[idx] = entry;
    this._emit({ ...this._config, stops });
  }

  private _removeStop(idx: number, ev: Event): void {
    ev.stopPropagation();
    if (!this._config) return;
    const stops = normalizeStops(this._config.stops);
    stops.splice(idx, 1);
    const next: M3ETransitCardConfig = { ...this._config };
    if (stops.length > 0) next.stops = stops;
    else delete next.stops;
    this._emit(next);
  }

  private _addTrip(): void {
    if (!this._config) return;
    const trips = normalizeTrips(this._config.trips);
    trips.push({ from: '', to: '', name: '' });
    this._emit({ ...this._config, trips });
  }

  private _onTripChanged(idx: number, e: CustomEvent<{ value: Record<string, unknown> }>): void {
    e.stopPropagation();
    if (!this._config) return;
    const trips = normalizeTrips(this._config.trips);
    if (!trips[idx]) return;
    const v = e.detail.value ?? {};
    const updated: M3ETransitTripConfig = {
      from: cleanGtfsStr(v.from),
      to: cleanGtfsStr(v.to),
      ...(cleanGtfsStr(v.name) ? { name: cleanGtfsStr(v.name) } : {}),
    };
    trips[idx] = updated;
    this._emit({ ...this._config, trips });
  }

  private _removeTrip(idx: number, ev: Event): void {
    ev.stopPropagation();
    if (!this._config) return;
    const trips = normalizeTrips(this._config.trips);
    trips.splice(idx, 1);
    const next: M3ETransitCardConfig = { ...this._config };
    if (trips.length > 0) next.trips = trips;
    else delete next.trips;
    this._emit(next);
  }

  private _placeRows(): PlaceRow[] {
    const pl = this._config?.places;
    if (!pl || typeof pl !== 'object' || Array.isArray(pl)) return [];
    return Object.entries(pl).map(([name, stops]) => ({
      name,
      stops: Array.isArray(stops) ? stops.map(String) : [String(stops)],
    }));
  }

  private _emitPlaces(rows: PlaceRow[]): void {
    if (!this._config) return;
    const out: Record<string, string[]> = {};
    for (const r of rows) {
      if (r.name.trim() && r.stops.length > 0) {
        out[r.name.trim()] = r.stops;
      }
    }
    const next: M3ETransitCardConfig = { ...this._config };
    if (Object.keys(out).length > 0) next.places = out;
    else delete next.places;
    this._emit(next);
  }

  private _addPlace(): void {
    const rows = this._placeRows();
    const label = this._isIt ? `Interscambio ${rows.length + 1}` : `Place ${rows.length + 1}`;
    rows.push({ name: label, stops: [] });
    if (!this._config) return;
    const out: Record<string, string[]> = { ...(this._config.places ?? {}), [label]: [] };
    this._emit({ ...this._config, places: out });
  }

  private _onPlaceChanged(idx: number, e: CustomEvent<{ value: Record<string, unknown> }>): void {
    e.stopPropagation();
    const rows = this._placeRows();
    if (!rows[idx]) return;
    const v = e.detail.value ?? {};
    rows[idx] = {
      name: String(v.name ?? '').trim(),
      stops: Array.isArray(v.stops) ? v.stops.map(String).filter(Boolean) : [],
    };
    this._emitPlaces(rows);
  }

  private _removePlace(idx: number, ev: Event): void {
    ev.stopPropagation();
    const rows = this._placeRows();
    rows.splice(idx, 1);
    this._emitPlaces(rows);
  }

  private _computeLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    if (schema.name.startsWith('line_')) {
      const lineName = schema.name.slice(5);
      return isIt ? `Linea ${lineName}` : `Line ${lineName}`;
    }
    const labels: Record<string, string> = isIt
      ? {
          entities: 'Sensori GTFS2 (linee o fermate)',
          positions_url: 'Override URL GeoJSON posizioni live (opzionale)',
          route_url: 'Override URL GeoJSON percorso e fermate (opzionale)',
          title: 'Titolo fermata / card',
          icon: 'Icona intestazione',
          max_departures: 'Numero massimo di partenze',
          max_transfer_wait: 'Attesa massima cambio (minuti)',
          max_changes: 'Numero massimo di cambi',
          show_duration: 'Mostra orario di arrivo e durata',
          show_previous: 'Mostra corse precedenti di default',
          show_map: 'Mostra pulsante Mappa live',
          mode_icons: 'Mostra icone mezzo sui chip filtro',
          wide: 'Scala pressione card larga (wide)',
          transparent: 'Sfondo trasparente (bypassa Material You Utilities)',
          from: 'Fermata di partenza',
          to: 'Fermata di arrivo',
          name: 'Nome personalizzato',
          stops: 'Fermate raggruppate',
          entity: 'Sensore fermata GTFS2',
          collapsed: 'Comprimi di default',
        }
      : {
          entities: 'GTFS2 sensors (routes or local stops)',
          positions_url: 'Override live vehicle positions GeoJSON URL (optional)',
          route_url: 'Override route & stops GeoJSON URL (optional)',
          title: 'Stop / card title',
          icon: 'Header icon',
          max_departures: 'Maximum departures',
          max_transfer_wait: 'Max transfer wait (minutes)',
          max_changes: 'Max transfers',
          show_duration: 'Show arrival time & duration',
          show_previous: 'Show previous departures by default',
          show_map: 'Show Live Map button',
          mode_icons: 'Show transport mode icons on filter chips',
          wide: 'Wide card press scale',
          transparent: 'Transparent background (bypasses Material You Utilities)',
          from: 'From stop',
          to: 'To stop',
          name: 'Custom name',
          stops: 'Grouped stops',
          entity: 'GTFS2 stop sensor',
          collapsed: 'Collapsed by default',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const isIt = this._isIt;
    const entities = this._config.entities ?? [];
    const gtfsCandidates = this._gtfsCandidateEntities();
    const hasLocalStop = entities.some((id) =>
      isGtfsLocalStopSensor(id, this.hass?.states[id]),
    );
    const detectedLines = this._discoverLines();
    const stopOptions = this._allStopOptions();
    const rides = this._editorRides();
    const placeOf = placeResolver(this._config.places);
    const trips = normalizeTrips(this._config.trips);
    const stops = normalizeStops(this._config.stops);
    const stopCandidates = this._stopCandidateEntities();
    const places = this._placeRows();

    const sourceSchema = [
      {
        name: 'entities',
        required: stops.length === 0,
        selector: {
          entity: {
            domain: 'sensor',
            multiple: true,
            ...(gtfsCandidates ? { include_entities: gtfsCandidates } : {}),
          },
        },
      },
    ];

    const stopSchema = [
      {
        name: 'entity',
        selector: {
          entity: {
            domain: 'sensor',
            ...(stopCandidates ? { include_entities: stopCandidates } : {}),
          },
        },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'name', selector: { text: {} } },
          { name: 'collapsed', selector: { boolean: {} } },
        ],
      },
    ];

    const colorsSchema =
      detectedLines.length > 1
        ? [
            {
              type: 'grid',
              name: '',
              schema: detectedLines.map((line) => ({
                name: `line_${line}`,
                selector: { ui_color: { include_none: true } },
              })),
            },
          ]
        : detectedLines.map((line) => ({
            name: `line_${line}`,
            selector: { ui_color: { include_none: true } },
          }));

    const colorsData: Record<string, string> = {};
    for (const line of detectedLines) {
      const saved = this._config.line_colors?.[line];
      colorsData[`line_${line}`] = saved || 'none';
    }

    const tripSchema = [
      {
        name: 'from',
        selector: { select: { mode: 'dropdown', custom_value: true, options: stopOptions } },
      },
      {
        name: 'to',
        selector: { select: { mode: 'dropdown', custom_value: true, options: stopOptions } },
      },
      { name: 'name', selector: { text: {} } },
    ];

    const placeSchema = [
      { name: 'name', selector: { text: {} } },
      {
        name: 'stops',
        selector: {
          select: { mode: 'dropdown', multiple: true, custom_value: true, options: stopOptions },
        },
      },
    ];

    const displaySchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'title', selector: { text: {} } },
          { name: 'icon', selector: { icon: {} } },
        ],
      },
      {
        name: 'max_departures',
        selector: { number: { min: 2, max: 12, step: 1, mode: 'slider' } },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'max_transfer_wait',
            selector: { number: { min: 5, max: 240, step: 5, mode: 'box' } },
          },
          ...(trips.length > 0
            ? [
                {
                  name: 'max_changes',
                  selector: { number: { min: 0, max: 5, step: 1, mode: 'box' } },
                },
              ]
            : []),
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'show_duration', selector: { boolean: {} } },
          { name: 'show_map', selector: { boolean: {} } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'mode_icons', selector: { boolean: {} } },
          { name: 'show_previous', selector: { boolean: {} } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'transparent', selector: { boolean: {} } },
          { name: 'wide', selector: { boolean: {} } },
        ],
      },
    ];

    const advancedSchema = [
      { name: 'positions_url', selector: { text: {} } },
      { name: 'route_url', selector: { text: {} } },
    ];

    const formData = {
      entities,
      positions_url: this._config.positions_url ?? '',
      route_url: this._config.route_url ?? '',
      title: this._config.title ?? this._config.name ?? '',
      icon: this._config.icon ?? '',
      max_departures: this._config.max_departures ?? 4,
      max_transfer_wait: this._config.max_transfer_wait ?? 120,
      max_changes: this._config.max_changes ?? 3,
      show_duration: this._config.show_duration !== false,
      show_previous: this._config.show_previous === true,
      show_map: this._config.show_map !== false,
      mode_icons: this._config.mode_icons !== false,
      transparent: this._config.transparent === true,
      wide: this._config.wide !== false,
    };

    return html`
      <div class="editor-root">
        <!-- 1. GTFS2 Sensors -->
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:bus-clock"></ha-icon>
          <span slot="header">${isIt ? 'Sensori GTFS2' : 'GTFS2 Sensors'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${formData}
              .schema=${sourceSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>

            ${hasLocalStop
              ? html`
                  <ha-alert alert-type="info">
                    ${isIt
                      ? 'I sensori Local Stop mostrano le partenze alla fermata; i sensori Linea (Origine → Destinazione) abilitano il tracciato completo, le fermate su mappa e la pianificazione dei viaggi.'
                      : 'Local Stop sensors show stop departures; Route sensors (Origin → Destination) provide full shapes, map stops, and trip planning.'}
                  </ha-alert>
                `
              : nothing}

            ${entities.length > 0
              ? html`
                  <div class="sensor-summary-list">
                    ${entities.map((id) => {
                      const attrs = (this.hass?.states[id]?.attributes ?? {}) as Record<
                        string,
                        unknown
                      >;
                      const line = cleanGtfsStr(
                        attrs.route_route_short_name ?? attrs.route_short_name,
                      );
                      const orig = cleanGtfsStr(
                        attrs.origin_station_stop_name ?? attrs.stop_name,
                      );
                      const dest = cleanGtfsStr(attrs.destination_station_stop_name);
                      const stopsCount = this._stopsByEntity[id]?.length ?? 0;
                      return html`
                        <div class="sensor-summary-row">
                          <span class="summary-badge">${line || 'GTFS'}</span>
                          <div class="summary-text">
                            <span class="summary-title">
                              ${orig && dest ? `${orig} → ${dest}` : orig || id}
                            </span>
                            <span class="summary-sub">
                              ${this._loadingStops
                                ? isIt
                                  ? 'Caricamento fermate…'
                                  : 'Loading stops…'
                                : stopsCount > 0
                                  ? `${stopsCount} ${isIt ? 'fermate GeoJSON' : 'GeoJSON stops'}`
                                  : isIt
                                    ? 'Nessun file _route.json rilevato in /local/gtfs2/'
                                    : 'No _route.json found in /local/gtfs2/'}
                            </span>
                          </div>
                        </div>
                      `;
                    })}
                  </div>
                `
              : nothing}
          </div>
        </ha-expansion-panel>

        <!-- 2. Stops Tab (max 5 GTFS2 local stop / vicinity sensors) -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:bus-stop"></ha-icon>
          <span slot="header">
            ${isIt
              ? `Fermate (${stops.length}/${MAX_STOPS})`
              : `Stops (${stops.length}/${MAX_STOPS})`}
          </span>
          <div class="panel-body">
            <div class="helper-note">
              ${isIt
                ? 'Aggiungi fino a 5 sensori fermata / vicinanza GTFS2 per il tab Fermate. Ogni fermata mostra i prossimi arrivi e si può espandere o comprimere.'
                : 'Add up to 5 GTFS2 stop / vicinity sensors for the Stops tab. Each stop lists upcoming departures and can be expanded or collapsed.'}
            </div>

            <div class="nested-panels">
              ${stops.map((stop, idx) => {
                const ent = stop.entity ? this.hass?.states[stop.entity] : undefined;
                const attrs = (ent?.attributes ?? {}) as Record<string, unknown>;
                const stopLabel =
                  stop.name ||
                  cleanGtfsStr(
                    attrs.origin_station_stop_name ?? attrs.stop_name ?? attrs.friendly_name,
                  ) ||
                  stop.entity ||
                  (isIt ? `Fermata #${idx + 1}` : `Stop #${idx + 1}`);
                return html`
                  <ha-expansion-panel outlined expanded>
                    <span slot="header" class="nested-header">
                      <span>${stopLabel}</span>
                      ${stop.entity
                        ? html`<span class="nested-sub">${stop.entity}</span>`
                        : nothing}
                    </span>
                    <ha-icon-button
                      slot="icons"
                      .label=${isIt ? 'Rimuovi' : 'Remove'}
                      @click=${(ev: Event) => this._removeStop(idx, ev)}
                    >
                      <ha-icon icon="mdi:delete-outline"></ha-icon>
                    </ha-icon-button>
                    <div class="panel-body">
                      <ha-form
                        .hass=${this.hass}
                        .data=${{
                          entity: stop.entity ?? '',
                          name: stop.name ?? '',
                          collapsed: stop.collapsed === true,
                        }}
                        .schema=${stopSchema}
                        .computeLabel=${this._computeLabel}
                        @value-changed=${(e: CustomEvent<{ value: Record<string, unknown> }>) =>
                          this._onStopChanged(idx, e)}
                      ></ha-form>
                    </div>
                  </ha-expansion-panel>
                `;
              })}
            </div>

            <div class="action-row">
              <ha-button
                ?disabled=${stops.length >= MAX_STOPS}
                @click=${() => this._addStop()}
              >
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${isIt ? 'Aggiungi fermata' : 'Add stop'}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <!-- 3. Per-Line Native HA Color Pickers -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">
            ${isIt ? 'Colori per linea' : 'Line colors'}
          </span>
          <div class="panel-body">
            ${detectedLines.length === 0
              ? html`
                  <ha-alert alert-type="info">
                    ${isIt
                      ? 'Seleziona prima i sensori GTFS2 per rilevare le linee.'
                      : 'Select GTFS2 sensors first to detect lines.'}
                  </ha-alert>
                `
              : html`
                  <div class="helper-note">
                    ${isIt
                      ? 'Il colore scelto si applica solo al numero linea, al percorso/pallini sulla mappa e alla timeline fermate.'
                      : 'Applied only to the line badge, map path/stop dots, and stop timeline.'}
                  </div>
                  <div class="color-preview-strip">
                    ${detectedLines.map((line) => {
                      const pal = buildM3BadgeTonalPalette(
                        this._config?.line_colors?.[line],
                        this.hass?.themes?.darkMode !== false,
                      );
                      return html`
                        <span
                          class="preview-pill"
                          style=${pal ? `background:${pal.accent};color:${pal.onAccent};` : ''}
                        >
                          ${line}
                        </span>
                      `;
                    })}
                  </div>
                  <ha-form
                    .hass=${this.hass}
                    .data=${colorsData}
                    .schema=${colorsSchema}
                    .computeLabel=${this._computeLabel}
                    @value-changed=${this._onColorsChanged}
                  ></ha-form>
                `}
          </div>
        </ha-expansion-panel>

        <!-- 3. Custom Trips Builder (Native Dropdown Stop Selectors) -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:map-marker-path"></ha-icon>
          <span slot="header">
            ${isIt ? `Viaggi personalizzati (${trips.length})` : `Custom trips (${trips.length})`}
          </span>
          <div class="panel-body">
            <div class="helper-note">
              ${isIt
                ? 'Scegli partenza e arrivo dalle fermate rilevate: la card trova automaticamente i percorsi diretti o con cambio.'
                : 'Pick origin and destination stops: the card automatically finds direct or transfer routes.'}
            </div>

            <div class="nested-panels">
              ${trips.map((trip, idx) => {
                const waysCount =
                  trip.from && trip.to
                    ? planTrips(
                        [trip],
                        rides,
                        placeOf,
                        this._config?.max_changes ?? 3,
                      ).length
                    : -1;
                const matchLabel =
                  waysCount < 0
                    ? isIt
                      ? 'Seleziona partenza e arrivo'
                      : 'Select origin & destination'
                    : waysCount === 0
                      ? isIt
                        ? 'Nessun percorso trovato con le linee attuali'
                        : 'No route found with current lines'
                      : waysCount === 1
                        ? isIt
                          ? '1 percorso trovato'
                          : '1 route found'
                        : isIt
                          ? `${waysCount} percorsi trovati`
                          : `${waysCount} routes found`;

                return html`
                  <ha-expansion-panel outlined expanded>
                    <span slot="header" class="nested-header">
                      <span>
                        ${trip.name ||
                        (trip.from && trip.to
                          ? `${trip.from} → ${trip.to}`
                          : isIt
                            ? `Viaggio #${idx + 1}`
                            : `Trip #${idx + 1}`)}
                      </span>
                      <span class="nested-sub ${waysCount === 0 ? 'is-error' : ''}">
                        ${matchLabel}
                      </span>
                    </span>
                    <ha-icon-button
                      slot="icons"
                      .label=${isIt ? 'Rimuovi' : 'Remove'}
                      @click=${(ev: Event) => this._removeTrip(idx, ev)}
                    >
                      <ha-icon icon="mdi:delete-outline"></ha-icon>
                    </ha-icon-button>
                    <div class="panel-body">
                      <ha-form
                        .hass=${this.hass}
                        .data=${{
                          from: trip.from ?? '',
                          to: trip.to ?? '',
                          name: trip.name ?? '',
                        }}
                        .schema=${tripSchema}
                        .computeLabel=${this._computeLabel}
                        @value-changed=${(e: CustomEvent<{ value: Record<string, unknown> }>) =>
                          this._onTripChanged(idx, e)}
                      ></ha-form>
                    </div>
                  </ha-expansion-panel>
                `;
              })}
            </div>

            <div class="action-row">
              <ha-button @click=${() => this._addTrip()}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${isIt ? 'Aggiungi viaggio' : 'Add trip'}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <!-- 4. Places / Stop Aliases -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:swap-horizontal"></ha-icon>
          <span slot="header">
            ${isIt
              ? `Nodi di interscambio / Alias fermate (${places.length})`
              : `Places / Stop aliases (${places.length})`}
          </span>
          <div class="panel-body">
            <div class="helper-note">
              ${isIt
                ? 'Raggruppa fermate con nomi diversi che appartengono allo stesso nodo di cambio.'
                : 'Group differently named stops that represent the same interchange station.'}
            </div>

            <div class="nested-panels">
              ${places.map(
                (place, idx) => html`
                  <ha-expansion-panel outlined>
                    <span slot="header" class="nested-header">
                      <span>${place.name}</span>
                      <span class="nested-sub">${place.stops.join(', ')}</span>
                    </span>
                    <ha-icon-button
                      slot="icons"
                      .label=${isIt ? 'Rimuovi' : 'Remove'}
                      @click=${(ev: Event) => this._removePlace(idx, ev)}
                    >
                      <ha-icon icon="mdi:delete-outline"></ha-icon>
                    </ha-icon-button>
                    <div class="panel-body">
                      <ha-form
                        .hass=${this.hass}
                        .data=${{ name: place.name, stops: place.stops }}
                        .schema=${placeSchema}
                        .computeLabel=${this._computeLabel}
                        @value-changed=${(e: CustomEvent<{ value: Record<string, unknown> }>) =>
                          this._onPlaceChanged(idx, e)}
                      ></ha-form>
                    </div>
                  </ha-expansion-panel>
                `,
              )}
            </div>

            <div class="action-row">
              <ha-button @click=${() => this._addPlace()}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${isIt ? 'Aggiungi nodo' : 'Add place'}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <!-- 5. Appearance & Display -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:tune"></ha-icon>
          <span slot="header">
            ${isIt ? 'Aspetto e visualizzazione' : 'Appearance & Display'}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${formData}
              .schema=${displaySchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 6. Advanced GeoJSON Override (collapsed by default) -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:code-json"></ha-icon>
          <span slot="header">
            ${isIt ? 'Avanzate: Override GeoJSON' : 'Advanced: GeoJSON Overrides'}
          </span>
          <div class="panel-body">
            <ha-alert alert-type="info">
              ${isIt
                ? 'I file /local/gtfs2/*.json vengono rilevati automaticamente dai sensori GTFS2. Compila questi campi solo per configurazioni personalizzate.'
                : 'GTFS2 /local/gtfs2/*.json feeds are auto-discovered from sensors. Fill these only for custom setups.'}
            </ha-alert>
            <ha-form
              .hass=${this.hass}
              .data=${formData}
              .schema=${advancedSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }

  static styles = css`
    :host {
      display: block;
    }

    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    ha-expansion-panel {
      display: block;
      --expansion-panel-content-padding: 0;
    }

    .panel-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .helper-note {
      font-size: 12.5px;
      color: var(--secondary-text-color);
      line-height: 1.4;
    }

    .sensor-summary-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sensor-summary-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 10px;
      background: var(--secondary-background-color);
    }

    .summary-badge {
      min-width: 36px;
      height: 26px;
      padding: 0 8px;
      border-radius: 13px;
      display: grid;
      place-items: center;
      font-size: 12px;
      font-weight: 700;
      background: var(--primary-color);
      color: var(--text-primary-color, #fff);
      flex-shrink: 0;
    }

    .summary-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .summary-title {
      font-size: 13px;
      font-weight: 500;
      color: var(--primary-text-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .summary-sub {
      font-size: 11.5px;
      color: var(--secondary-text-color);
    }

    .color-preview-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .preview-pill {
      min-width: 34px;
      height: 26px;
      padding: 0 10px;
      border-radius: 13px;
      display: grid;
      place-items: center;
      font-size: 12px;
      font-weight: 700;
      background: var(--secondary-background-color);
      color: var(--primary-text-color);
    }

    .nested-panels {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .nested-header {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .nested-sub {
      font-size: 11.5px;
      font-weight: 400;
      color: var(--secondary-text-color);
    }

    .nested-sub.is-error {
      color: var(--error-color, #b3261e);
    }

    .action-row {
      display: flex;
      justify-content: flex-start;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-transit-card-editor': M3ETransitCardEditor;
  }
}
