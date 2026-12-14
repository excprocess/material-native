import { i as m, n as g, r as _, a as b, g as f, A as d, b as c, t as y } from "./index-C4R4qbuo.js";
var v = Object.defineProperty, x = Object.getOwnPropertyDescriptor, p = (e, t, a, o) => {
  for (var i = o > 1 ? void 0 : o ? x(t, a) : t, n = e.length - 1, s; n >= 0; n--)
    (s = e[n]) && (i = (o ? s(t, a, i) : s(i)) || i);
  return o && i && v(t, a, i), i;
};
function l(e) {
  return Array.isArray(e) ? e.map((t) => typeof t == "string" ? { entity: t } : { ...t }) : [];
}
let r = class extends b {
  constructor() {
    super(...arguments), this._onGeneralChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      }, a = [
        "title",
        "subtitle",
        "icon",
        "total_entity",
        "total_display",
        "unit",
        "free_label"
      ];
      for (const o of a)
        t[o] || delete t[o];
      (t.total === void 0 || t.total === null || Number.isNaN(Number(t.total))) && delete t.total, this._emit(t);
    }, this._computeLabel = (e) => (this._isIt ? {
      title: "Titolo",
      subtitle: "Sottotitolo (nel popup)",
      icon: "Icona",
      total: "Capacità totale fissa (opzionale)",
      total_entity: "Entità capacità totale (opzionale)",
      total_display: 'Testo capacità totale (es. "5 TB")',
      unit: "Unità di misura (override)",
      free_label: "Etichetta spazio disponibile",
      warn_threshold: "Soglia avviso (%)",
      show_percentage: "Mostra percentuali",
      show_legend: "Mostra legenda sulla card",
      show_free_segment: "Mostra quota libera residua",
      tap_action: "Azione al tap",
      entity: "Entità sensore",
      name: "Nome personalizzato",
      color: "Colore segmento",
      group: 'Gruppo (es. "Altro")',
      is_free: "È lo spazio libero (escluso dall’usato)"
    } : {
      title: "Title",
      subtitle: "Subtitle (in popup)",
      icon: "Icon",
      total: "Fixed total capacity (optional)",
      total_entity: "Total capacity entity (optional)",
      total_display: 'Total display text (e.g. "5 TB")',
      unit: "Unit of measurement (override)",
      free_label: "Available space label",
      warn_threshold: "Warning threshold (%)",
      show_percentage: "Show percentages",
      show_legend: "Show legend on card",
      show_free_segment: "Show implicit free segment",
      tap_action: "Tap action",
      entity: "Sensor entity",
      name: "Custom name",
      color: "Segment color",
      group: 'Group name (e.g. "Other")',
      is_free: "Represents free space (excluded from used)"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    this._config = {
      show_percentage: !0,
      show_legend: !0,
      show_free_segment: !0,
      warn_threshold: 85,
      tap_action: "popup",
      ...e,
      entities: l(e.entities)
    };
  }
  get _isIt() {
    return f(this.hass) === "it";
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
  _updateEntity(e, t) {
    if (!this._config) return;
    const a = l(this._config.entities), o = { ...a[e], ...t };
    o.name || delete o.name, o.color || delete o.color, o.icon || delete o.icon, o.group || delete o.group, o.is_free || delete o.is_free, a[e] = o, this._emit({ ...this._config, entities: a });
  }
  _addEntity() {
    if (!this._config) return;
    const e = l(this._config.entities);
    e.push({ entity: "" }), this._emit({ ...this._config, entities: e });
  }
  _removeEntity(e) {
    if (!this._config) return;
    const t = l(this._config.entities);
    t.length <= 1 || (t.splice(e, 1), this._emit({ ...this._config, entities: t }));
  }
  render() {
    if (!this.hass || !this._config) return d;
    const e = this._isIt, t = l(this._config.entities), a = [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "title", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      { name: "subtitle", selector: { text: {} } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "show_legend", selector: { boolean: {} } },
          { name: "show_percentage", selector: { boolean: {} } }
        ]
      },
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "popup", label: e ? "Apri popup Distribuzione M3E" : "Open M3E Distribution Popup" },
              { value: "more-info", label: e ? "Dettagli HA (More-info)" : "More info" },
              { value: "none", label: e ? "Nessuna azione" : "None" }
            ]
          }
        }
      }
    ], o = [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "total", selector: { number: { min: 0, step: "any", mode: "box" } } },
          { name: "total_display", selector: { text: {} } }
        ]
      },
      { name: "total_entity", selector: { entity: { domain: "sensor" } } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "unit", selector: { text: {} } },
          { name: "warn_threshold", selector: { number: { min: 1, max: 100, mode: "box", unit_of_measurement: "%" } } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "free_label", selector: { text: {} } },
          { name: "show_free_segment", selector: { boolean: {} } }
        ]
      }
    ], i = [
      { value: "", label: e ? "Automatico (M3)" : "Auto (M3)" },
      { value: "blue", label: e ? "Blu" : "Blue" },
      { value: "amber", label: e ? "Ambra" : "Amber" },
      { value: "coral", label: e ? "Corallo" : "Coral" },
      { value: "green", label: e ? "Verde" : "Green" },
      { value: "purple", label: e ? "Viola" : "Purple" },
      { value: "teal", label: "Teal" },
      { value: "pink", label: e ? "Rosa" : "Pink" },
      { value: "grey", label: e ? "Grigio" : "Grey" }
    ];
    return c`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:chart-donut"></ha-icon>
          <span slot="header">${e ? "Aspetto e Comportamento" : "Appearance & Behavior"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${a}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onGeneralChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
          <span slot="header">${e ? "Voci di distribuzione" : "Distribution items"} (${t.length})</span>
          <div class="panel-body items-body">
            ${t.map((n, s) => {
      const h = [
        { name: "entity", required: !0, selector: { entity: { domain: ["sensor", "input_number", "number"] } } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "name", selector: { text: {} } },
            { name: "color", selector: { select: { mode: "dropdown", options: i } } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "icon", selector: { icon: {} } },
            { name: "group", selector: { text: {} } }
          ]
        },
        { name: "is_free", selector: { boolean: {} } }
      ];
      return c`
                <div class="item-card">
                  <div class="item-card-head">
                    <span>#${s + 1} · ${n.name || n.entity || (e ? "Nuova voce" : "New item")}</span>
                    ${t.length > 1 ? c`
                          <ha-icon-button
                            class="del-btn"
                            .label=${e ? "Rimuovi" : "Remove"}
                            @click=${() => this._removeEntity(s)}
                          >
                            <ha-icon icon="mdi:delete-outline"></ha-icon>
                          </ha-icon-button>
                        ` : d}
                  </div>
                  <ha-form
                    .hass=${this.hass}
                    .data=${n}
                    .schema=${h}
                    .computeLabel=${this._computeLabel}
                    @value-changed=${(u) => {
        this._updateEntity(s, u.detail.value);
      }}
                  ></ha-form>
                </div>
              `;
    })}

            <ha-button
              appearance="filled"
              size="small"
              @click=${() => this._addEntity()}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${e ? "Aggiungi entità" : "Add entity"}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:database-outline"></ha-icon>
          <span slot="header">${e ? "Capacità e Soglie (Opzionale)" : "Capacity & Thresholds (Optional)"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${o}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onGeneralChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
r.styles = m`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}.items-body{display:flex;flex-direction:column;gap:12px}.item-card{padding:12px;border-radius:var(--ha-border-radius-lg,16px);border:1px solid var(--divider-color,var(--outline-color));display:flex;flex-direction:column;gap:10px}.item-card-head{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:var(--secondary-text-color)}.del-btn{color:var(--error-color,#ba1a1a)}`;
p([
  g({ attribute: !1 })
], r.prototype, "hass", 2);
p([
  _()
], r.prototype, "_config", 2);
r = p([
  y("m3e-distribution-card-editor")
], r);
export {
  r as M3EDistributionCardEditor
};
