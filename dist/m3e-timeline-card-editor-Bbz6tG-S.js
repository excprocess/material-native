import { i as l, g as h, A as p, b as m, a as _, n as d, r as g, t as u } from "./index-a8CnVCab.js";
var f = Object.defineProperty, v = Object.getOwnPropertyDescriptor, c = (e, t, o, i) => {
  for (var a = i > 1 ? void 0 : i ? v(t, o) : t, s = e.length - 1, r; s >= 0; s--)
    (r = e[s]) && (a = (i ? r(t, o, a) : r(a)) || a);
  return i && a && f(t, o, a), a;
};
let n = class extends l {
  constructor() {
    super(...arguments), this._onChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      };
      t.icon || delete t.icon, t.active_states || delete t.active_states, this._emit(t);
    }, this._computeLabel = (e) => (this._isIt ? {
      entity: "Entità",
      name: "Nome personalizzato",
      icon: "Icona personalizzata",
      hours_to_show: "Intervallo storico (ore)",
      compact: "Modalità compatta",
      track_height: "Spessore barra (px)",
      show_time_axis: "Mostra etichette orarie",
      show_legend: "Mostra legenda On / Off",
      active_states: "Stati attivi personalizzati (separati da virgola)",
      tap_action: "Azione al tap sull’intestazione",
      transparent: "Sfondo trasparente (bypassa Material You Utilities)"
    } : {
      entity: "Entity",
      name: "Custom name",
      icon: "Custom icon",
      hours_to_show: "History window (hours)",
      compact: "Compact mode",
      track_height: "Track thickness (px)",
      show_time_axis: "Show time labels",
      show_legend: "Show On / Off legend",
      active_states: "Custom active states (comma-separated)",
      tap_action: "Header tap action",
      transparent: "Transparent background (bypasses Material You Utilities)"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    this._config = {
      hours_to_show: 24,
      compact: !1,
      track_height: 14,
      show_time_axis: !0,
      show_legend: !0,
      tap_action: "more-info",
      transparent: !1,
      ...e
    };
  }
  get _isIt() {
    return h(this.hass) === "it";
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
  render() {
    if (!this.hass || !this._config) return p;
    const e = this._isIt, t = [
      {
        name: "entity",
        required: !0,
        selector: { entity: {} }
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      }
    ], o = [
      {
        type: "grid",
        name: "",
        schema: [
          {
            name: "hours_to_show",
            selector: {
              number: { min: 1, max: 168, step: 1, mode: "box", unit_of_measurement: "h" }
            }
          },
          {
            name: "track_height",
            selector: {
              number: { min: 8, max: 24, step: 1, mode: "slider", unit_of_measurement: "px" }
            }
          }
        ]
      },
      { name: "compact", selector: { boolean: {} } },
      { name: "show_time_axis", selector: { boolean: {} } },
      { name: "show_legend", selector: { boolean: {} } },
      { name: "active_states", selector: { text: {} } }
    ], i = [
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "more-info", label: e ? "Dettagli (More-info)" : "More info" },
              { value: "toggle", label: e ? "Toggle (se supportato)" : "Toggle (if supported)" },
              { value: "none", label: e ? "Nessuna azione" : "None" }
            ]
          }
        }
      },
      { name: "transparent", selector: { boolean: {} } }
    ], a = {
      entity: this._config.entity ?? "",
      name: typeof this._config.name == "string" ? this._config.name : "",
      icon: this._config.icon ?? "",
      hours_to_show: this._config.hours_to_show ?? 24,
      compact: this._config.compact === !0,
      track_height: this._config.track_height ?? 14,
      show_time_axis: this._config.show_time_axis !== !1,
      show_legend: this._config.show_legend !== !1,
      active_states: Array.isArray(this._config.active_states) ? this._config.active_states.join(", ") : this._config.active_states ?? "",
      tap_action: this._config.tap_action ?? "more-info",
      transparent: this._config.transparent === !0
    };
    return m`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:timeline-clock-outline"></ha-icon>
          <span slot="header">${e ? "Entità" : "Entity"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${a}
              .schema=${t}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
          <span slot="header">${e ? "Barra Timeline" : "Timeline Track"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${a}
              .schema=${o}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${e ? "Aspetto e Interazione" : "Appearance & Behavior"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${a}
              .schema=${i}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
n.styles = _`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-summary-padding:0 16px;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}`;
c([
  d({ attribute: !1 })
], n.prototype, "hass", 2);
c([
  g()
], n.prototype, "_config", 2);
n = c([
  u("m3e-timeline-card-editor")
], n);
export {
  n as M3ETimelineCardEditor
};
