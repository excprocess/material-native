import { i as P, n as T, r as A, a as j, g as N, j as R, k as F, p as E, s as M, l as B, m as p, o as C, A as S, q as J, b as d, v as I, w as U, t as D } from "./index-BzrQM_G-.js";
var W = Object.defineProperty, q = Object.getOwnPropertyDescriptor, x = (e, s, t, o) => {
  for (var a = o > 1 ? void 0 : o ? q(s, t) : s, n = e.length - 1, r; n >= 0; n--)
    (r = e[n]) && (a = (o ? r(s, t, a) : r(a)) || a);
  return o && a && W(s, t, a), a;
};
function y(e) {
  return Array.isArray(e) ? e.map(
    (s) => Array.isArray(s) ? { from: s[0] ?? "", to: s[1] ?? "" } : { ...s }
  ) : [];
}
let u = class extends j {
  constructor() {
    super(...arguments), this._stopsByEntity = {}, this._loadingStops = !1, this._lastLoadSig = "", this._onFormChanged = (e) => {
      if (e.stopPropagation(), !this._config) return;
      const s = {
        ...this._config,
        ...e.detail.value
      };
      s.title || delete s.title, delete s.name, s.icon || delete s.icon, s.positions_url || delete s.positions_url, s.route_url || delete s.route_url, Array.isArray(s.entities) && Array.isArray(s.lines) && (s.lines.some((o) => typeof o != "string") || delete s.lines), this._emit(s);
    }, this._onColorsChanged = (e) => {
      if (e.stopPropagation(), !this._config) return;
      const s = e.detail.value ?? {}, t = {};
      for (const [a, n] of Object.entries(s)) {
        if (!a.startsWith("line_")) continue;
        const r = a.slice(5);
        typeof n == "string" && n.trim() && n.trim().toLowerCase() !== "none" && (t[r] = n.trim());
      }
      const o = { ...this._config };
      Object.keys(t).length > 0 ? o.line_colors = t : delete o.line_colors, this._emit(o);
    }, this._computeLabel = (e) => {
      const s = this._isIt;
      if (e.name.startsWith("line_")) {
        const o = e.name.slice(5);
        return s ? `Linea ${o}` : `Line ${o}`;
      }
      return (s ? {
        entities: "Sensori GTFS2 (linee o fermate)",
        positions_url: "Override URL GeoJSON posizioni live (opzionale)",
        route_url: "Override URL GeoJSON percorso e fermate (opzionale)",
        title: "Titolo fermata / card",
        icon: "Icona intestazione",
        max_departures: "Numero massimo di partenze",
        max_transfer_wait: "Attesa massima cambio (minuti)",
        max_changes: "Numero massimo di cambi",
        show_duration: "Mostra orario di arrivo e durata",
        show_previous: "Mostra corse precedenti di default",
        show_map: "Mostra pulsante Mappa live",
        mode_icons: "Mostra icone mezzo sui chip filtro",
        wide: "Scala pressione card larga (wide)",
        transparent: "Sfondo trasparente (bypassa Material You Utilities)",
        from: "Fermata di partenza",
        to: "Fermata di arrivo",
        name: "Nome personalizzato",
        stops: "Fermate raggruppate"
      } : {
        entities: "GTFS2 sensors (routes or local stops)",
        positions_url: "Override live vehicle positions GeoJSON URL (optional)",
        route_url: "Override route & stops GeoJSON URL (optional)",
        title: "Stop / card title",
        icon: "Header icon",
        max_departures: "Maximum departures",
        max_transfer_wait: "Max transfer wait (minutes)",
        max_changes: "Max transfers",
        show_duration: "Show arrival time & duration",
        show_previous: "Show previous departures by default",
        show_map: "Show Live Map button",
        mode_icons: "Show transport mode icons on filter chips",
        wide: "Wide card press scale",
        transparent: "Transparent background (bypasses Material You Utilities)",
        from: "From stop",
        to: "To stop",
        name: "Custom name",
        stops: "Grouped stops"
      })[e.name] ?? e.name;
    };
  }
  setConfig(e) {
    const s = Array.isArray(e.entities) ? e.entities.filter(Boolean) : Array.isArray(e.lines) ? e.lines.map((t) => typeof t == "string" ? t : t.entity).filter(Boolean) : e.entity ? [e.entity] : [];
    this._config = {
      max_departures: e.max_departures ?? 4,
      max_transfer_wait: e.max_transfer_wait ?? 120,
      max_changes: e.max_changes ?? 3,
      show_duration: e.show_duration !== !1,
      show_previous: e.show_previous === !0,
      show_map: e.show_map !== !1,
      mode_icons: e.mode_icons !== !1,
      wide: e.wide !== !1,
      transparent: e.transparent === !0,
      ...e,
      entities: s,
      title: e.title ?? e.name
    };
  }
  updated(e) {
    if (super.updated(e), (e.has("hass") || e.has("_config")) && this.hass && this._config) {
      const t = `${(this._config.entities ?? []).join(",")}|${this._config.route_url ?? ""}|${this._config.positions_url ?? ""}`;
      t !== this._lastLoadSig && (this._lastLoadSig = t, this._loadEditorRoutes());
    }
  }
  get _isIt() {
    return N(this.hass).toLowerCase().startsWith("it");
  }
  _emit(e) {
    this._config = e, this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: e },
        bubbles: !0,
        composed: !0
      })
    );
  }
  async _loadEditorRoutes() {
    if (!this.hass || !this._config) return;
    const e = this._config.entities ?? [];
    if (!e.length) {
      this._stopsByEntity = {};
      return;
    }
    this._loadingStops = !0;
    const s = {};
    await Promise.all(
      e.map(async (t) => {
        const o = R(this.hass, t, {
          positions_url: this._config?.positions_url,
          route_url: this._config?.route_url
        }), a = this.hass?.states[t]?.attributes ?? {}, n = [], r = /* @__PURE__ */ new Set();
        for (const h of o) {
          if (!h.routeUrl) continue;
          const m = await F(h.routeUrl, 5 * 6e4);
          if (!m) continue;
          const f = E(m, h.routeKey, h.routeUrl, h.lineHint);
          if (!f) continue;
          const w = M(f, a);
          for (const b of w) {
            const g = b.name.toLowerCase();
            r.has(g) || (r.add(g), n.push(b));
          }
        }
        s[t] = n;
      })
    ), this._stopsByEntity = s, this._loadingStops = !1;
  }
  _gtfsCandidateEntities() {
    if (!this.hass) return;
    const e = this._config?.entities ?? [], s = Object.keys(this.hass.states).filter(
      (o) => B(o, this.hass.states[o])
    ), t = Array.from(/* @__PURE__ */ new Set([...s, ...e]));
    return t.length > 0 ? t.sort((o, a) => o.localeCompare(a)) : void 0;
  }
  _discoverLines() {
    const e = /* @__PURE__ */ new Set(), s = this._config?.entities ?? [];
    for (const t of s) {
      const o = this.hass?.states[t]?.attributes ?? {}, a = p(
        o.route_route_short_name ?? o.route_short_name ?? o.route_route_id
      );
      if (a && e.add(a), Array.isArray(o.next_departures_lines)) {
        for (const n of o.next_departures_lines)
          if (n && typeof n == "object") {
            const r = p(
              n.route_short_name ?? n.route
            );
            r && e.add(r);
          } else if (typeof n == "string") {
            const r = n.match(/\(([^/()]+)(?:\/[^)]*)?\)\s*$/);
            r && r[1] && r[1].trim().toLowerCase() !== "none" && e.add(r[1].trim());
          }
      }
    }
    for (const t of Object.keys(this._config?.line_colors ?? {}))
      t && e.add(t);
    return Array.from(e).sort((t, o) => t.localeCompare(o, void 0, { numeric: !0 }));
  }
  _editorRides() {
    const e = C(this._config?.places), s = [];
    for (const t of this._config?.entities ?? []) {
      const o = this.hass?.states[t]?.attributes ?? {}, a = this._stopsByEntity[t] ?? [];
      if (a.length >= 2)
        s.push({
          entity: t,
          stops: a.map((n) => ({
            name: n.name,
            key: e(n.name).key,
            board: !n.noBoard,
            alight: !n.noAlight
          }))
        });
      else {
        const n = p(o.origin_station_stop_name ?? o.stop_name), r = p(o.destination_station_stop_name);
        n && r && n.toLowerCase() !== r.toLowerCase() && s.push({
          entity: t,
          stops: [
            { name: n, key: e(n).key, board: !0, alight: !0 },
            { name: r, key: e(r).key, board: !0, alight: !0 }
          ]
        });
      }
    }
    return s;
  }
  _allStopOptions() {
    const e = /* @__PURE__ */ new Set(), s = (t) => {
      const o = p(t);
      o && e.add(o);
    };
    for (const t of Object.keys(this._config?.places ?? {}))
      s(t);
    for (const t of Object.values(this._stopsByEntity))
      for (const o of t) s(o.name);
    for (const t of this._config?.entities ?? []) {
      const o = this.hass?.states[t]?.attributes ?? {};
      if (s(o.origin_station_stop_name ?? o.stop_name), s(o.destination_station_stop_name), Array.isArray(o.next_departures_lines))
        for (const a of o.next_departures_lines)
          a && typeof a == "object" && (s(a.stop_name), s(a.headsign));
    }
    for (const t of y(this._config?.trips))
      s(t.from), s(t.to);
    return Array.from(e).sort((t, o) => t.localeCompare(o)).map((t) => ({ value: t, label: t }));
  }
  _addTrip() {
    if (!this._config) return;
    const e = y(this._config.trips);
    e.push({ from: "", to: "", name: "" }), this._emit({ ...this._config, trips: e });
  }
  _onTripChanged(e, s) {
    if (s.stopPropagation(), !this._config) return;
    const t = y(this._config.trips);
    if (!t[e]) return;
    const o = s.detail.value ?? {}, a = {
      from: p(o.from),
      to: p(o.to),
      ...p(o.name) ? { name: p(o.name) } : {}
    };
    t[e] = a, this._emit({ ...this._config, trips: t });
  }
  _removeTrip(e, s) {
    if (s.stopPropagation(), !this._config) return;
    const t = y(this._config.trips);
    t.splice(e, 1);
    const o = { ...this._config };
    t.length > 0 ? o.trips = t : delete o.trips, this._emit(o);
  }
  _placeRows() {
    const e = this._config?.places;
    return !e || typeof e != "object" || Array.isArray(e) ? [] : Object.entries(e).map(([s, t]) => ({
      name: s,
      stops: Array.isArray(t) ? t.map(String) : [String(t)]
    }));
  }
  _emitPlaces(e) {
    if (!this._config) return;
    const s = {};
    for (const o of e)
      o.name.trim() && o.stops.length > 0 && (s[o.name.trim()] = o.stops);
    const t = { ...this._config };
    Object.keys(s).length > 0 ? t.places = s : delete t.places, this._emit(t);
  }
  _addPlace() {
    const e = this._placeRows(), s = this._isIt ? `Interscambio ${e.length + 1}` : `Place ${e.length + 1}`;
    if (e.push({ name: s, stops: [] }), !this._config) return;
    const t = { ...this._config.places ?? {}, [s]: [] };
    this._emit({ ...this._config, places: t });
  }
  _onPlaceChanged(e, s) {
    s.stopPropagation();
    const t = this._placeRows();
    if (!t[e]) return;
    const o = s.detail.value ?? {};
    t[e] = {
      name: String(o.name ?? "").trim(),
      stops: Array.isArray(o.stops) ? o.stops.map(String).filter(Boolean) : []
    }, this._emitPlaces(t);
  }
  _removePlace(e, s) {
    s.stopPropagation();
    const t = this._placeRows();
    t.splice(e, 1), this._emitPlaces(t);
  }
  render() {
    if (!this.hass || !this._config) return S;
    const e = this._isIt, s = this._config.entities ?? [], t = this._gtfsCandidateEntities(), o = s.some(
      (i) => J(i, this.hass?.states[i])
    ), a = this._discoverLines(), n = this._allStopOptions(), r = this._editorRides(), h = C(this._config.places), m = y(this._config.trips), f = this._placeRows(), w = [
      {
        name: "entities",
        required: !0,
        selector: {
          entity: {
            domain: "sensor",
            multiple: !0,
            ...t ? { include_entities: t } : {}
          }
        }
      }
    ], b = a.length > 1 ? [
      {
        type: "grid",
        name: "",
        schema: a.map((i) => ({
          name: `line_${i}`,
          selector: { ui_color: { include_none: !0 } }
        }))
      }
    ] : a.map((i) => ({
      name: `line_${i}`,
      selector: { ui_color: { include_none: !0 } }
    })), g = {};
    for (const i of a) {
      const l = this._config.line_colors?.[i];
      g[`line_${i}`] = l || "none";
    }
    const O = [
      {
        name: "from",
        selector: { select: { mode: "dropdown", custom_value: !0, options: n } }
      },
      {
        name: "to",
        selector: { select: { mode: "dropdown", custom_value: !0, options: n } }
      },
      { name: "name", selector: { text: {} } }
    ], z = [
      { name: "name", selector: { text: {} } },
      {
        name: "stops",
        selector: {
          select: { mode: "dropdown", multiple: !0, custom_value: !0, options: n }
        }
      }
    ], k = [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "title", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      {
        name: "max_departures",
        selector: { number: { min: 2, max: 12, step: 1, mode: "slider" } }
      },
      {
        type: "grid",
        name: "",
        schema: [
          {
            name: "max_transfer_wait",
            selector: { number: { min: 5, max: 240, step: 5, mode: "box" } }
          },
          ...m.length > 0 ? [
            {
              name: "max_changes",
              selector: { number: { min: 0, max: 5, step: 1, mode: "box" } }
            }
          ] : []
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "show_duration", selector: { boolean: {} } },
          { name: "show_map", selector: { boolean: {} } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "mode_icons", selector: { boolean: {} } },
          { name: "show_previous", selector: { boolean: {} } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "transparent", selector: { boolean: {} } },
          { name: "wide", selector: { boolean: {} } }
        ]
      }
    ], G = [
      { name: "positions_url", selector: { text: {} } },
      { name: "route_url", selector: { text: {} } }
    ], $ = {
      entities: s,
      positions_url: this._config.positions_url ?? "",
      route_url: this._config.route_url ?? "",
      title: this._config.title ?? this._config.name ?? "",
      icon: this._config.icon ?? "",
      max_departures: this._config.max_departures ?? 4,
      max_transfer_wait: this._config.max_transfer_wait ?? 120,
      max_changes: this._config.max_changes ?? 3,
      show_duration: this._config.show_duration !== !1,
      show_previous: this._config.show_previous === !0,
      show_map: this._config.show_map !== !1,
      mode_icons: this._config.mode_icons !== !1,
      transparent: this._config.transparent === !0,
      wide: this._config.wide !== !1
    };
    return d`
      <div class="editor-root">
        <!-- 1. GTFS2 Sensors -->
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:bus-clock"></ha-icon>
          <span slot="header">${e ? "Sensori GTFS2" : "GTFS2 Sensors"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${$}
              .schema=${w}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>

            ${o ? d`
                  <ha-alert alert-type="info">
                    ${e ? "I sensori Local Stop mostrano le partenze alla fermata; i sensori Linea (Origine → Destinazione) abilitano il tracciato completo, le fermate su mappa e la pianificazione dei viaggi." : "Local Stop sensors show stop departures; Route sensors (Origin → Destination) provide full shapes, map stops, and trip planning."}
                  </ha-alert>
                ` : S}

            ${s.length > 0 ? d`
                  <div class="sensor-summary-list">
                    ${s.map((i) => {
      const l = this.hass?.states[i]?.attributes ?? {}, c = p(
        l.route_route_short_name ?? l.route_short_name
      ), v = p(
        l.origin_station_stop_name ?? l.stop_name
      ), _ = p(l.destination_station_stop_name), L = this._stopsByEntity[i]?.length ?? 0;
      return d`
                        <div class="sensor-summary-row">
                          <span class="summary-badge">${c || "GTFS"}</span>
                          <div class="summary-text">
                            <span class="summary-title">
                              ${v && _ ? `${v} → ${_}` : v || i}
                            </span>
                            <span class="summary-sub">
                              ${this._loadingStops ? e ? "Caricamento fermate…" : "Loading stops…" : L > 0 ? `${L} ${e ? "fermate GeoJSON" : "GeoJSON stops"}` : e ? "Nessun file _route.json rilevato in /local/gtfs2/" : "No _route.json found in /local/gtfs2/"}
                            </span>
                          </div>
                        </div>
                      `;
    })}
                  </div>
                ` : S}
          </div>
        </ha-expansion-panel>

        <!-- 2. Per-Line Native HA Color Pickers -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">
            ${e ? "Colori per linea" : "Line colors"}
          </span>
          <div class="panel-body">
            ${a.length === 0 ? d`
                  <ha-alert alert-type="info">
                    ${e ? "Seleziona prima i sensori GTFS2 per rilevare le linee." : "Select GTFS2 sensors first to detect lines."}
                  </ha-alert>
                ` : d`
                  <div class="helper-note">
                    ${e ? "Il colore scelto si applica solo al numero linea, al percorso/pallini sulla mappa e alla timeline fermate." : "Applied only to the line badge, map path/stop dots, and stop timeline."}
                  </div>
                  <div class="color-preview-strip">
                    ${a.map((i) => {
      const l = I(
        this._config?.line_colors?.[i],
        this.hass?.themes?.darkMode !== !1
      );
      return d`
                        <span
                          class="preview-pill"
                          style=${l ? `background:${l.accent};color:${l.onAccent};` : ""}
                        >
                          ${i}
                        </span>
                      `;
    })}
                  </div>
                  <ha-form
                    .hass=${this.hass}
                    .data=${g}
                    .schema=${b}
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
            ${e ? `Viaggi personalizzati (${m.length})` : `Custom trips (${m.length})`}
          </span>
          <div class="panel-body">
            <div class="helper-note">
              ${e ? "Scegli partenza e arrivo dalle fermate rilevate: la card trova automaticamente i percorsi diretti o con cambio." : "Pick origin and destination stops: the card automatically finds direct or transfer routes."}
            </div>

            <div class="nested-panels">
              ${m.map((i, l) => {
      const c = i.from && i.to ? U(
        [i],
        r,
        h,
        this._config?.max_changes ?? 3
      ).length : -1, v = c < 0 ? e ? "Seleziona partenza e arrivo" : "Select origin & destination" : c === 0 ? e ? "Nessun percorso trovato con le linee attuali" : "No route found with current lines" : c === 1 ? e ? "1 percorso trovato" : "1 route found" : e ? `${c} percorsi trovati` : `${c} routes found`;
      return d`
                  <ha-expansion-panel outlined expanded>
                    <span slot="header" class="nested-header">
                      <span>
                        ${i.name || (i.from && i.to ? `${i.from} → ${i.to}` : e ? `Viaggio #${l + 1}` : `Trip #${l + 1}`)}
                      </span>
                      <span class="nested-sub ${c === 0 ? "is-error" : ""}">
                        ${v}
                      </span>
                    </span>
                    <ha-icon-button
                      slot="icons"
                      .label=${e ? "Rimuovi" : "Remove"}
                      @click=${(_) => this._removeTrip(l, _)}
                    >
                      <ha-icon icon="mdi:delete-outline"></ha-icon>
                    </ha-icon-button>
                    <div class="panel-body">
                      <ha-form
                        .hass=${this.hass}
                        .data=${{
        from: i.from ?? "",
        to: i.to ?? "",
        name: i.name ?? ""
      }}
                        .schema=${O}
                        .computeLabel=${this._computeLabel}
                        @value-changed=${(_) => this._onTripChanged(l, _)}
                      ></ha-form>
                    </div>
                  </ha-expansion-panel>
                `;
    })}
            </div>

            <div class="action-row">
              <ha-button @click=${() => this._addTrip()}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${e ? "Aggiungi viaggio" : "Add trip"}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <!-- 4. Places / Stop Aliases -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:swap-horizontal"></ha-icon>
          <span slot="header">
            ${e ? `Nodi di interscambio / Alias fermate (${f.length})` : `Places / Stop aliases (${f.length})`}
          </span>
          <div class="panel-body">
            <div class="helper-note">
              ${e ? "Raggruppa fermate con nomi diversi che appartengono allo stesso nodo di cambio." : "Group differently named stops that represent the same interchange station."}
            </div>

            <div class="nested-panels">
              ${f.map(
      (i, l) => d`
                  <ha-expansion-panel outlined>
                    <span slot="header" class="nested-header">
                      <span>${i.name}</span>
                      <span class="nested-sub">${i.stops.join(", ")}</span>
                    </span>
                    <ha-icon-button
                      slot="icons"
                      .label=${e ? "Rimuovi" : "Remove"}
                      @click=${(c) => this._removePlace(l, c)}
                    >
                      <ha-icon icon="mdi:delete-outline"></ha-icon>
                    </ha-icon-button>
                    <div class="panel-body">
                      <ha-form
                        .hass=${this.hass}
                        .data=${{ name: i.name, stops: i.stops }}
                        .schema=${z}
                        .computeLabel=${this._computeLabel}
                        @value-changed=${(c) => this._onPlaceChanged(l, c)}
                      ></ha-form>
                    </div>
                  </ha-expansion-panel>
                `
    )}
            </div>

            <div class="action-row">
              <ha-button @click=${() => this._addPlace()}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${e ? "Aggiungi nodo" : "Add place"}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <!-- 5. Appearance & Display -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:tune"></ha-icon>
          <span slot="header">
            ${e ? "Aspetto e visualizzazione" : "Appearance & Display"}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${$}
              .schema=${k}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 6. Advanced GeoJSON Override (collapsed by default) -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:code-json"></ha-icon>
          <span slot="header">
            ${e ? "Avanzate: Override GeoJSON" : "Advanced: GeoJSON Overrides"}
          </span>
          <div class="panel-body">
            <ha-alert alert-type="info">
              ${e ? "I file /local/gtfs2/*.json vengono rilevati automaticamente dai sensori GTFS2. Compila questi campi solo per configurazioni personalizzate." : "GTFS2 /local/gtfs2/*.json feeds are auto-discovered from sensors. Fill these only for custom setups."}
            </ha-alert>
            <ha-form
              .hass=${this.hass}
              .data=${$}
              .schema=${G}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
u.styles = P`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px;display:flex;flex-direction:column;gap:12px}.helper-note{font-size:12.5px;color:var(--secondary-text-color);line-height:1.4}.sensor-summary-list{display:flex;flex-direction:column;gap:8px}.sensor-summary-row{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:var(--secondary-background-color)}.summary-badge{min-width:36px;height:26px;padding:0 8px;border-radius:13px;display:grid;place-items:center;font-size:12px;font-weight:700;background:var(--primary-color);color:var(--text-primary-color,#fff);flex-shrink:0}.summary-text{display:flex;flex-direction:column;min-width:0}.summary-title{font-size:13px;font-weight:500;color:var(--primary-text-color);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.summary-sub{font-size:11.5px;color:var(--secondary-text-color)}.color-preview-strip{display:flex;flex-wrap:wrap;gap:6px}.preview-pill{min-width:34px;height:26px;padding:0 10px;border-radius:13px;display:grid;place-items:center;font-size:12px;font-weight:700;background:var(--secondary-background-color);color:var(--primary-text-color)}.nested-panels{display:flex;flex-direction:column;gap:8px}.nested-header{display:flex;flex-direction:column;min-width:0}.nested-sub{font-size:11.5px;font-weight:400;color:var(--secondary-text-color)}.nested-sub.is-error{color:var(--error-color,#b3261e)}.action-row{display:flex;justify-content:flex-start}`;
x([
  T({ attribute: !1 })
], u.prototype, "hass", 2);
x([
  A()
], u.prototype, "_config", 2);
x([
  A()
], u.prototype, "_stopsByEntity", 2);
x([
  A()
], u.prototype, "_loadingStops", 2);
u = x([
  D("m3e-transit-card-editor")
], u);
export {
  u as M3ETransitCardEditor
};
