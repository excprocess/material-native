import { i as c, n as d, r as u, a as h, g as _, A as m, b as f, t as p } from "./index-C4R4qbuo.js";
var v = Object.defineProperty, g = Object.getOwnPropertyDescriptor, l = (t, e, o, n) => {
  for (var a = n > 1 ? void 0 : n ? g(e, o) : e, s = t.length - 1, r; s >= 0; s--)
    (r = t[s]) && (a = (n ? r(e, o, a) : r(a)) || a);
  return n && a && v(e, o, a), a;
};
let i = class extends h {
  constructor() {
    super(...arguments), this._onChanged = (t) => {
      if (!this._config) return;
      const e = {
        ...this._config,
        ...t.detail.value,
        type: "custom:m3e-calendar-card"
      };
      (!e.entities || e.entities.length === 0) && delete e.entities, e.entity || delete e.entity, this._config = e, this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: e },
          bubbles: !0,
          composed: !0
        })
      );
    }, this._computeLabel = (t) => (this._isIt ? {
      entities: "Calendari (lascia vuoto per rilevamento automatico)",
      default_view: "Vista predefinita elenco",
      initial_days: "Giorni selezionati all’apertura",
      show_create_button: 'Mostra pulsante "+" per nuovo evento'
    } : {
      entities: "Calendars (leave empty for auto-detection)",
      default_view: "Default event list view",
      initial_days: "Initial selected range (days)",
      show_create_button: 'Show "+" button to create event'
    })[t.name] ?? t.name;
  }
  setConfig(t) {
    this._config = {
      default_view: "calendar",
      initial_days: 1,
      show_create_button: !0,
      ...t,
      type: "custom:m3e-calendar-card"
    };
  }
  get _isIt() {
    return _(this.hass) === "it";
  }
  render() {
    if (!this.hass || !this._config) return m;
    const t = this._isIt, e = [
      {
        name: "entities",
        selector: { entity: { domain: ["calendar"], multiple: !0 } }
      },
      {
        name: "default_view",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "calendar", label: t ? "Per calendario" : "By calendar" },
              { value: "chronological", label: t ? "Cronologico" : "Chronological" }
            ]
          }
        }
      },
      {
        name: "initial_days",
        selector: { number: { min: 1, max: 31, mode: "box" } }
      },
      {
        name: "show_create_button",
        selector: { boolean: {} }
      }
    ];
    return f`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${e}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onChanged}
        ></ha-form>
      </div>
    `;
  }
};
i.styles = c`.editor-root{display:flex;flex-direction:column;gap:12px}`;
l([
  d({ attribute: !1 })
], i.prototype, "hass", 2);
l([
  u()
], i.prototype, "_config", 2);
i = l([
  p("m3e-calendar-card-editor")
], i);
export {
  i as M3ECalendarCardEditor
};
