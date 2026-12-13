import { i as p, n as c, r as m, a as d, g as y, A as h, b as u, t as _ } from "./index-BIj1UXlw.js";
var g = Object.defineProperty, f = Object.getOwnPropertyDescriptor, l = (e, t, o, n) => {
  for (var i = n > 1 ? void 0 : n ? f(t, o) : t, s = e.length - 1, r; s >= 0; s--)
    (r = e[s]) && (i = (n ? r(t, o, i) : r(i)) || i);
  return n && i && g(t, o, i), i;
};
let a = class extends d {
  constructor() {
    super(...arguments), this._onChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      }, o = [
        "entity",
        "species",
        "icon",
        "image",
        "moisture_entity",
        "illuminance_entity",
        "temperature_entity",
        "humidity_entity",
        "conductivity_entity",
        "dli_entity",
        "vpd_entity",
        "battery_entity",
        "next_watering_entity"
      ];
      for (const n of o)
        t[n] || delete t[n];
      this._config = t, this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: t },
          bubbles: !0,
          composed: !0
        })
      );
    }, this._computeLabel = (e) => (this._isIt ? {
      entity: "Entità pianta (Olen / HA) — lascia vuoto per sensori singoli",
      name: "Nome",
      species: "Specie / Sottotitolo personalizzato",
      icon: "Icona personalizzata (vuoto = foglia M3)",
      image: "URL foto personalizzata (opzionale)",
      expanded: "Espansa di default",
      show_history: "Mostra grafico storico nel popup",
      tap_action: "Azione al tap sulla card",
      moisture_entity: "Sensore umidità terreno",
      illuminance_entity: "Sensore illuminazione",
      temperature_entity: "Sensore temperatura",
      humidity_entity: "Sensore umidità aria",
      conductivity_entity: "Sensore conduttività",
      dli_entity: "Sensore DLI",
      vpd_entity: "Sensore VPD",
      battery_entity: "Sensore batteria",
      next_watering_entity: "Sensore prossima irrigazione"
    } : {
      entity: "Plant entity (Olen / HA) — leave empty for individual sensors",
      name: "Name",
      species: "Custom species / subtitle",
      icon: "Custom icon (empty = M3 leaf)",
      image: "Custom photo URL (optional)",
      expanded: "Expanded by default",
      show_history: "Show inline history chart in popup",
      tap_action: "Card tap action",
      moisture_entity: "Soil moisture sensor",
      illuminance_entity: "Illuminance sensor",
      temperature_entity: "Temperature sensor",
      humidity_entity: "Air humidity sensor",
      conductivity_entity: "Conductivity sensor",
      dli_entity: "DLI sensor",
      vpd_entity: "VPD sensor",
      battery_entity: "Battery sensor",
      next_watering_entity: "Next watering sensor"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    this._config = {
      expanded: !1,
      show_history: !0,
      tap_action: "popup",
      ...e
    };
  }
  get _isIt() {
    return y(this.hass) === "it";
  }
  render() {
    if (!this.hass || !this._config) return h;
    const e = this._isIt, t = !!this._config.entity?.startsWith("plant."), o = [
      {
        name: "entity",
        selector: { entity: { domain: ["plant", "sensor"] } }
      }
    ], n = t ? [
      {
        name: "name",
        selector: { entity_name: {} },
        context: { entity: "entity" }
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "species", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      { name: "image", selector: { text: {} } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "expanded", selector: { boolean: {} } },
          { name: "show_history", selector: { boolean: {} } }
        ]
      },
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "popup", label: e ? "Apri popup Pianta M3E" : "Open M3E Plant Popup" },
              { value: "more-info", label: e ? "Dettagli HA (More-info)" : "More info" },
              { value: "none", label: e ? "Nessuna azione" : "None" }
            ]
          }
        }
      }
    ] : [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "expanded", selector: { boolean: {} } },
          { name: "show_history", selector: { boolean: {} } }
        ]
      },
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "popup", label: e ? "Apri popup Pianta M3E" : "Open M3E Plant Popup" },
              { value: "more-info", label: e ? "Dettagli HA (More-info)" : "More info" },
              { value: "none", label: e ? "Nessuna azione" : "None" }
            ]
          }
        }
      }
    ], i = [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "moisture_entity", selector: { entity: { domain: "sensor" } } },
          { name: "illuminance_entity", selector: { entity: { domain: "sensor" } } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "temperature_entity", selector: { entity: { domain: "sensor" } } },
          { name: "humidity_entity", selector: { entity: { domain: "sensor" } } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "conductivity_entity", selector: { entity: { domain: "sensor" } } },
          { name: "battery_entity", selector: { entity: { domain: "sensor" } } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "dli_entity", selector: { entity: { domain: "sensor" } } },
          { name: "vpd_entity", selector: { entity: { domain: "sensor" } } }
        ]
      },
      { name: "next_watering_entity", selector: { entity: { domain: "sensor" } } }
    ];
    return u`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${o}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onChanged}
        ></ha-form>

        <ha-expansion-panel outlined ?expanded=${!t}>
          <ha-icon slot="leading-icon" icon="mdi:sprout-outline"></ha-icon>
          <span slot="header">
            ${t ? e ? "Sensori (Override opzionale)" : "Sensors (Optional override)" : e ? "Sensori singoli" : "Individual sensors"}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${i}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined ?expanded=${t}>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <span slot="header">${e ? "Contenuto e Aspetto" : "Content & Appearance"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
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
a.styles = p`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}`;
l([
  c({ attribute: !1 })
], a.prototype, "hass", 2);
l([
  m()
], a.prototype, "_config", 2);
a = l([
  _("m3e-plant-card-editor")
], a);
export {
  a as M3EPlantCardEditor
};
