import { i as d, n as m, r as p, a as c, g as h, A as _, b as u, t as f } from "./index-D_yk2ASN.js";
var g = Object.defineProperty, b = Object.getOwnPropertyDescriptor, l = (e, t, n, i) => {
  for (var a = i > 1 ? void 0 : i ? b(t, n) : t, r = e.length - 1, o; r >= 0; r--)
    (o = e[r]) && (a = (i ? o(t, n, a) : o(a)) || a);
  return i && a && g(t, n, a), a;
};
let s = class extends c {
  constructor() {
    super(...arguments), this._onChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      };
      delete t.sensor, t.arrivals_entity || delete t.arrivals_entity, t.name || delete t.name, t.subtitle || delete t.subtitle, t.icon || delete t.icon, this._config = t, this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: t },
          bubbles: !0,
          composed: !0
        })
      );
    }, this._computeLabel = (e) => (this._isIt ? {
      entity: "Sensore stazione / partenze (MyTreno / ViaggiaTreno)",
      arrivals_entity: "Sensore arrivi separato (opzionale)",
      name: "Nome stazione personalizzato",
      subtitle: "Sottotitolo / Linea",
      icon: "Icona intestazione",
      max_trains: "Numero massimo di treni",
      show_filters: "Mostra chip filtro destinazione / origine",
      show_departed: "Mostra treni già partiti/arrivati di default",
      imminent_minutes: "Soglia indicatore lampeggiante partenza/arrivo (min, 0 = disattivo)",
      wide: "Scala pressione card larga (wide)",
      transparent: "Sfondo trasparente (bypassa Material You Utilities)"
    } : {
      entity: "Station / departures sensor (MyTreno / ViaggiaTreno)",
      arrivals_entity: "Separate arrivals sensor (optional)",
      name: "Custom station title",
      subtitle: "Subtitle / Line name",
      icon: "Header icon",
      max_trains: "Maximum trains",
      show_filters: "Show destination / origin filter chips",
      show_departed: "Show departed/arrived trains by default",
      imminent_minutes: "Imminent departure/arrival blinker threshold (min, 0 = off)",
      wide: "Wide card press scale",
      transparent: "Transparent background (bypasses Material You Utilities)"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    this._config = {
      max_trains: e.max_trains ?? 6,
      show_filters: e.show_filters !== !1,
      show_departed: e.show_departed === !0,
      imminent_minutes: e.imminent_minutes ?? 5,
      wide: e.wide !== !1,
      transparent: e.transparent === !0,
      ...e,
      entity: e.entity || e.sensor || ""
    };
  }
  get _isIt() {
    return h(this.hass) === "it";
  }
  render() {
    if (!this.hass || !this._config) return _;
    const e = this._isIt, t = [
      {
        name: "entity",
        required: !0,
        selector: { entity: { domain: "sensor" } }
      },
      {
        name: "arrivals_entity",
        selector: { entity: { domain: "sensor" } }
      }
    ], n = [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "subtitle", selector: { text: {} } }
        ]
      },
      { name: "icon", selector: { icon: {} } },
      {
        name: "max_trains",
        selector: { number: { min: 2, max: 15, step: 1, mode: "slider" } }
      },
      {
        name: "imminent_minutes",
        selector: { number: { min: 0, max: 30, step: 1, mode: "slider", unit_of_measurement: "min" } }
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "show_filters", selector: { boolean: {} } },
          { name: "show_departed", selector: { boolean: {} } }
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
    ], i = {
      entity: this._config.entity ?? this._config.sensor ?? "",
      arrivals_entity: this._config.arrivals_entity ?? "",
      name: this._config.name ?? "",
      subtitle: this._config.subtitle ?? "",
      icon: this._config.icon ?? "",
      max_trains: this._config.max_trains ?? 6,
      imminent_minutes: this._config.imminent_minutes ?? 5,
      show_filters: this._config.show_filters !== !1,
      show_departed: this._config.show_departed === !0,
      transparent: this._config.transparent === !0,
      wide: this._config.wide !== !1
    };
    return u`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:train"></ha-icon>
          <span slot="header">
            ${e ? "Stazione (MyTreno / ViaggiaTreno)" : "Station (MyTreno / ViaggiaTreno)"}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${i}
              .schema=${t}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:tune"></ha-icon>
          <span slot="header">
            ${e ? "Aspetto e visualizzazione" : "Appearance & Display"}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${i}
              .schema=${n}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
s.styles = d`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}`;
l([
  m({ attribute: !1 })
], s.prototype, "hass", 2);
l([
  p()
], s.prototype, "_config", 2);
s = l([
  f("m3e-train-card-editor")
], s);
export {
  s as M3ETrainCardEditor
};
