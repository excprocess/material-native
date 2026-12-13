import { i as u, n as g, r as h, a as m, g as f, A as p, b as s, t as x } from "./index-BIj1UXlw.js";
var _ = Object.defineProperty, v = Object.getOwnPropertyDescriptor, c = (e, i, t, a) => {
  for (var n = a > 1 ? void 0 : a ? v(i, t) : i, r = e.length - 1, d; r >= 0; r--)
    (d = e[r]) && (n = (a ? d(i, t, n) : d(n)) || n);
  return a && n && _(i, t, n), n;
};
let l = class extends m {
  constructor() {
    super(...arguments), this._expandedIndex = 0, this._onItemMoved = (e) => {
      if (e.stopPropagation(), !this._config) return;
      const { oldIndex: i, newIndex: t } = e.detail, a = [...this._config.items ?? []];
      if (i < 0 || t < 0 || i >= a.length || t >= a.length || i === t)
        return;
      const [n] = a.splice(i, 1);
      a.splice(t, 0, n), this._expandedIndex === i ? this._expandedIndex = t : this._expandedIndex > i && this._expandedIndex <= t ? this._expandedIndex -= 1 : this._expandedIndex < i && this._expandedIndex >= t && (this._expandedIndex += 1), this._emitConfig({ ...this._config, items: a });
    }, this._computeItemLabel = (e) => (this._isIt ? {
      entity: "Entità",
      attribute: "Attributo valore (vuoto = stato)",
      secondary_attribute: "Attributo extra etichetta (es. AQI • Valore)",
      name: "Nome personalizzato",
      unit: "Unità / Suffisso (es. °)",
      icon: "Icona personalizzata (vuoto = M3 auto)",
      tap_action: "Azione al tap",
      navigation_path: "Percorso (/lovelace/..., #popup, script.*)"
    } : {
      entity: "Entity",
      attribute: "Value attribute (empty = state)",
      secondary_attribute: "Secondary label attribute (e.g. AQI • Value)",
      name: "Custom name",
      unit: "Unit / Suffix (e.g. °)",
      icon: "Custom icon (empty = M3 auto)",
      tap_action: "Tap action",
      navigation_path: "Navigation path (/lovelace/..., #popup, script.*)"
    })[e.name] ?? e.name, this._computeAppearanceLabel = (e) => e.name === "transparent" ? this._isIt ? "Sfondo trasparente (integrato nella dashboard)" : "Transparent background (blend into dashboard)" : e.name;
  }
  setConfig(e) {
    const i = Array.isArray(e.items) ? e.items.map((t) => ({ ...t })) : [];
    this._config = {
      ...e,
      items: i
    }, this._expandedIndex >= i.length && (this._expandedIndex = i.length > 0 ? i.length - 1 : -1);
  }
  get _isIt() {
    return f(this.hass) === "it";
  }
  _emitConfig(e) {
    this._config = e, this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: e },
        bubbles: !0,
        composed: !0
      })
    );
  }
  _onAppearanceChanged(e) {
    if (!this._config) return;
    const i = e.detail.value;
    this._emitConfig({
      ...this._config,
      transparent: i.transparent
    });
  }
  _onItemChanged(e, i) {
    if (!this._config) return;
    const t = [...this._config.items ?? []], a = {
      ...t[e],
      ...i.detail.value
    };
    a.name || delete a.name, a.attribute || delete a.attribute, a.secondary_attribute || delete a.secondary_attribute, a.icon || delete a.icon, a.unit || delete a.unit, a.navigation_path || delete a.navigation_path, t[e] = a, this._emitConfig({ ...this._config, items: t });
  }
  _addItem() {
    if (!this._config) return;
    const e = [...this._config.items ?? [], { entity: "", tap_action: "more-info" }];
    this._expandedIndex = e.length - 1, this._emitConfig({ ...this._config, items: e });
  }
  _removeItem(e, i) {
    if (i.stopPropagation(), !this._config) return;
    const t = [...this._config.items ?? []];
    t.splice(e, 1), this._expandedIndex === e ? this._expandedIndex = t.length > 0 ? Math.min(e, t.length - 1) : -1 : this._expandedIndex > e && (this._expandedIndex -= 1), this._emitConfig({ ...this._config, items: t });
  }
  _toggleRow(e) {
    this._expandedIndex = this._expandedIndex === e ? -1 : e;
  }
  _onHeaderKeyDown(e, i) {
    (i.key === "Enter" || i.key === " ") && (i.preventDefault(), this._toggleRow(e));
  }
  _buildItemSchema(e) {
    const i = this._isIt, t = [];
    e.entity && t.push({
      type: "grid",
      name: "",
      schema: [
        {
          name: "attribute",
          selector: { attribute: { entity_id: e.entity } }
        },
        {
          name: "secondary_attribute",
          selector: { attribute: { entity_id: e.entity } }
        }
      ]
    }), t.push({ name: "unit", selector: { text: {} } });
    const a = [
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: i ? [
              { value: "popup", label: "Apri popup M3E" },
              { value: "more-info", label: "Dettagli entità (More-info)" },
              { value: "toggle", label: "Toggle stato" },
              { value: "navigate", label: "Naviga / Apri Pop-up (#hash)" },
              { value: "none", label: "Nessuna azione" }
            ] : [
              { value: "popup", label: "Open M3E popup" },
              { value: "more-info", label: "More info" },
              { value: "toggle", label: "Toggle" },
              { value: "navigate", label: "Navigate / Open Popup (#hash)" },
              { value: "none", label: "None" }
            ]
          }
        }
      }
    ];
    return e.tap_action === "navigate" && a.push({ name: "navigation_path", selector: { navigation: {} } }), [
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
        type: "expandable",
        name: "",
        flatten: !0,
        title: i ? "Dati e formattazione" : "Data & formatting",
        schema: t
      },
      {
        type: "expandable",
        name: "",
        flatten: !0,
        title: i ? "Interazioni" : "Interactions",
        schema: a
      }
    ];
  }
  _itemTitle(e, i) {
    return e.name ? e.name : e.entity ? this.hass?.states[e.entity]?.attributes.friendly_name || e.entity : this._isIt ? `Entità #${i + 1}` : `Entity #${i + 1}`;
  }
  render() {
    if (!this.hass || !this._config) return p;
    const e = this._config.items ?? [], i = this._isIt;
    return s`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
          <span slot="header">${i ? `Entità (${e.length})` : `Entities (${e.length})`}</span>
          <div class="panel-body">
            ${e.length === 0 ? s`
                  <div class="empty-hint">
                    ${i ? "Nessuna entità aggiunta." : "No entities added yet."}
                  </div>
                ` : s`
                  <ha-sortable handle-selector=".drag-handle" @item-moved=${this._onItemMoved}>
                    <div class="items-list">
                      ${e.map((t, a) => {
      const n = this._expandedIndex === a, r = t.entity ? this.hass?.states[t.entity] : void 0, d = {
        entity: t.entity ?? "",
        attribute: t.attribute ?? "",
        secondary_attribute: t.secondary_attribute ?? "",
        name: t.name ?? "",
        unit: t.unit ?? "",
        icon: t.icon ?? "",
        tap_action: t.tap_action ?? "more-info",
        navigation_path: t.navigation_path ?? ""
      };
      return s`
                          <div class="item-row ${n ? "is-expanded" : ""}">
                            <div
                              class="item-header"
                              role="button"
                              tabindex="0"
                              aria-expanded=${n ? "true" : "false"}
                              @click=${() => this._toggleRow(a)}
                              @keydown=${(o) => this._onHeaderKeyDown(a, o)}
                            >
                              <div class="drag-handle" @click=${(o) => o.stopPropagation()}>
                                <ha-icon icon="mdi:drag"></ha-icon>
                              </div>

                              <div class="item-icon" aria-hidden="true">
                                ${t.icon ? s`<ha-icon .icon=${t.icon}></ha-icon>` : r ? s`<ha-state-icon
                                        .hass=${this.hass}
                                        .stateObj=${r}
                                      ></ha-state-icon>` : s`<ha-icon icon="mdi:circle-outline"></ha-icon>`}
                              </div>

                              <div class="item-summary">
                                <span class="item-title">${this._itemTitle(t, a)}</span>
                                <span class="item-sub">
                                  ${t.entity ? t.attribute ? `${t.entity} · ${t.attribute}` : t.entity : i ? "Seleziona un’entità" : "Select an entity"}
                                </span>
                              </div>

                              <div class="item-actions">
                                <ha-icon-button
                                  class="row-action"
                                  .label=${n ? i ? "Comprimi" : "Collapse" : i ? "Modifica" : "Edit"}
                                  @click=${(o) => {
        o.stopPropagation(), this._toggleRow(a);
      }}
                                >
                                  <ha-icon
                                    icon=${n ? "mdi:chevron-up" : "mdi:chevron-down"}
                                  ></ha-icon>
                                </ha-icon-button>
                                <ha-icon-button
                                  class="row-action danger"
                                  .label=${i ? "Rimuovi" : "Remove"}
                                  @click=${(o) => this._removeItem(a, o)}
                                >
                                  <ha-icon icon="mdi:delete-outline"></ha-icon>
                                </ha-icon-button>
                              </div>
                            </div>

                            ${n ? s`
                                  <div class="item-body">
                                    <ha-form
                                      .hass=${this.hass}
                                      .data=${d}
                                      .schema=${this._buildItemSchema(t)}
                                      .computeLabel=${this._computeItemLabel}
                                      @value-changed=${(o) => this._onItemChanged(a, o)}
                                    ></ha-form>
                                  </div>
                                ` : p}
                          </div>
                        `;
    })}
                    </div>
                  </ha-sortable>
                `}

            <div class="add-row">
              <ha-button appearance="filled" size="small" @click=${this._addItem}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${i ? "Aggiungi entità" : "Add entity"}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${i ? "Aspetto" : "Appearance"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${{ transparent: this._config.transparent !== !1 }}
              .schema=${[{ name: "transparent", selector: { boolean: {} } }]}
              .computeLabel=${this._computeAppearanceLabel}
              @value-changed=${this._onAppearanceChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
l.styles = u`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-summary-padding:0 16px;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px;display:flex;flex-direction:column;gap:12px}.empty-hint{font-size:13px;color:var(--secondary-text-color);padding:4px 2px}.items-list{display:flex;flex-direction:column;gap:8px}.item-row{border-radius:var(--ha-border-radius-lg,12px);border:1px solid var(--outline-color,var(--divider-color));background:var(--card-background-color,transparent);overflow:hidden;transition:border-color 150ms ease}.item-row.is-expanded{border-color:var(--primary-color)}.item-header{display:flex;align-items:center;gap:8px;min-height:52px;padding:4px 6px 4px 8px;cursor:pointer;user-select:none}.item-header:hover{background:var(--secondary-background-color,rgba(128,128,128,0.06))}.drag-handle{display:inline-flex;align-items:center;justify-content:center;width:28px;height:36px;color:var(--secondary-text-color);cursor:grab;flex-shrink:0;--mdc-icon-size:20px}.drag-handle:active{cursor:grabbing}.item-icon{width:34px;height:34px;border-radius:50%;background:var(--secondary-background-color,rgba(128,128,128,0.12));color:var(--secondary-text-color);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;--mdc-icon-size:19px}.item-summary{display:flex;flex-direction:column;min-width:0;flex:1}.item-title{font-size:14px;font-weight:500;line-height:1.3;color:var(--primary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.item-sub{font-size:12px;line-height:1.3;color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.item-actions{display:flex;align-items:center;flex-shrink:0}.row-action{color:var(--secondary-text-color);--mdc-icon-button-size:36px;--mdc-icon-size:20px}.row-action.danger:hover{color:var(--error-color)}.item-body{padding:12px 14px 14px;border-top:1px solid var(--divider-color)}.add-row{display:flex;justify-content:flex-start;padding-top:2px}`;
c([
  g({ attribute: !1 })
], l.prototype, "hass", 2);
c([
  h()
], l.prototype, "_config", 2);
c([
  h()
], l.prototype, "_expandedIndex", 2);
l = c([
  x("m3e-glance-card-editor")
], l);
export {
  l as M3EGlanceCardEditor
};
