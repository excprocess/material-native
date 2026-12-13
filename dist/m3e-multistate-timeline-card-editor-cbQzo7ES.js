import { i as m, n as c, r as u, a as h, g as p, A as _, b as d, t as b } from "./index-BIj1UXlw.js";
var f = Object.defineProperty, g = Object.getOwnPropertyDescriptor, l = (e, t, n, s) => {
  for (var a = s > 1 ? void 0 : s ? g(t, n) : t, i = e.length - 1, r; i >= 0; i--)
    (r = e[i]) && (a = (s ? r(t, n, a) : r(a)) || a);
  return s && a && f(t, n, a), a;
};
let o = class extends h {
  constructor() {
    super(...arguments), this._onChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      };
      t.icon || delete t.icon, this._emit(t);
    }, this._computeLabel = (e) => (this._isIt ? {
      entity: "Entità",
      name: "Nome personalizzato",
      icon: "Icona personalizzata",
      hours_to_show: "Finestra temporale (ore)",
      max_items: "Numero massimo righe",
      hide_unavailable: "Nascondi stati unavailable / unknown",
      tap_action: "Azione al tap sull’intestazione",
      transparent: "Sfondo trasparente"
    } : {
      entity: "Entity",
      name: "Custom name",
      icon: "Custom icon",
      hours_to_show: "History window (hours)",
      max_items: "Max rows",
      hide_unavailable: "Hide unavailable / unknown states",
      tap_action: "Header tap action",
      transparent: "Transparent background"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    this._config = {
      hours_to_show: 24,
      max_items: 5,
      hide_unavailable: !1,
      tap_action: "popup",
      transparent: !1,
      ...e
    };
  }
  get _isIt() {
    return p(this.hass) === "it";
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
    if (!this.hass || !this._config) return _;
    const e = this._isIt, t = [
      { name: "entity", required: !0, selector: { entity: {} } },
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
          {
            name: "hours_to_show",
            selector: {
              number: { min: 1, max: 168, step: 1, mode: "box", unit_of_measurement: "h" }
            }
          },
          {
            name: "max_items",
            selector: { number: { min: 2, max: 12, step: 1, mode: "box" } }
          }
        ]
      },
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "popup", label: e ? "Popup cronologia multi-stato" : "Multi-state history popup" },
              { value: "more-info", label: e ? "Dettagli nativi HA" : "HA more-info" },
              { value: "none", label: e ? "Nessuna" : "None" }
            ]
          }
        }
      },
      { name: "hide_unavailable", selector: { boolean: {} } },
      { name: "transparent", selector: { boolean: {} } }
    ];
    return d`
      <ha-form
        .hass=${this.hass}
        .data=${this._config}
        .schema=${t}
        .computeLabel=${this._computeLabel}
        @value-changed=${this._onChanged}
      ></ha-form>
    `;
  }
};
o.styles = m`:host{display:block}`;
l([
  c({ attribute: !1 })
], o.prototype, "hass", 2);
l([
  u()
], o.prototype, "_config", 2);
o = l([
  b("m3e-multistate-timeline-card-editor")
], o);
export {
  o as M3EMultistateTimelineCardEditor
};
