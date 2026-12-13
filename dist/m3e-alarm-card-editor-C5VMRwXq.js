import { i as p, n as c, r as d, a as h, g as m, A as u, b as _, t as g } from "./index-CuMyEL6N.js";
var f = Object.defineProperty, b = Object.getOwnPropertyDescriptor, r = (e, t, n, a) => {
  for (var i = a > 1 ? void 0 : a ? b(t, n) : t, s = e.length - 1, l; s >= 0; s--)
    (l = e[s]) && (i = (a ? l(t, n, i) : l(i)) || i);
  return a && i && f(t, n, i), i;
};
let o = class extends h {
  constructor() {
    super(...arguments), this._onChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      };
      t.entity || delete t.entity, (!t.entities || t.entities.length === 0) && delete t.entities, t.name || delete t.name, this._config = t, this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: t },
          bubbles: !0,
          composed: !0
        })
      );
    }, this._computeLabel = (e) => (this._isIt ? {
      auto_detect: "Rilevamento automatico sveglie Alexa (*_next_alarm)",
      show_disabled: "Mostra anche le sveglie disattivate",
      entity: "Sensore sveglie principale (opzionale con autodetect)",
      entities: "Sensori sveglie aggiuntivi (opzionale)",
      name: "Nome personalizzato (stato vuoto)",
      tap_action: "Azione al tap sulla sveglia"
    } : {
      auto_detect: "Auto-detect Alexa alarms (*_next_alarm)",
      show_disabled: "Show disabled alarms as well",
      entity: "Primary alarm sensor (optional with auto-detect)",
      entities: "Additional alarm sensors (optional)",
      name: "Custom title (empty state)",
      tap_action: "Alarm card tap action"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    const t = !!(e.entity?.trim() || Array.isArray(e.entities) && e.entities.length > 0);
    this._config = {
      tap_action: "popup",
      auto_detect: e.auto_detect ?? !t,
      show_disabled: e.show_disabled !== !1,
      ...e
    };
  }
  get _isIt() {
    return m(this.hass) === "it";
  }
  render() {
    if (!this.hass || !this._config) return u;
    const e = this._isIt, t = [
      { name: "auto_detect", selector: { boolean: {} } },
      { name: "show_disabled", selector: { boolean: {} } },
      { name: "entity", selector: { entity: { domain: ["sensor"] } } },
      { name: "entities", selector: { entity: { domain: ["sensor"], multiple: !0 } } }
    ], n = [
      { name: "name", selector: { text: {} } },
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              {
                value: "popup",
                label: e ? "Popup Sveglia M3E (attiva, salta, elimina, crea)" : "M3E Alarm Popup (toggle, skip, delete, create)"
              },
              { value: "more-info", label: e ? "Dettagli (More-info)" : "More info" },
              { value: "none", label: e ? "Nessuna azione" : "None" }
            ]
          }
        }
      }
    ], a = {
      auto_detect: this._config.auto_detect !== !1,
      show_disabled: this._config.show_disabled !== !1,
      entity: this._config.entity ?? "",
      entities: this._config.entities ?? [],
      name: this._config.name ?? "",
      tap_action: this._config.tap_action ?? "popup"
    };
    return _`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:alarm"></ha-icon>
          <span slot="header">
            ${e ? "Sorgenti Sveglie (Alexa Media Player)" : "Alarm Sources (Alexa Media Player)"}
          </span>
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

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${e ? "Aspetto e Interazioni" : "Appearance & Interactions"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${a}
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
o.styles = p`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-summary-padding:0 16px;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}`;
r([
  c({ attribute: !1 })
], o.prototype, "hass", 2);
r([
  d()
], o.prototype, "_config", 2);
o = r([
  g("m3e-alarm-card-editor")
], o);
export {
  o as M3EAlarmCardEditor
};
