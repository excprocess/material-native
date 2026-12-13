import { i as p, A as c, b as s, a as m, n as u, r as h, t as x } from "./index-8ItjXPFf.js";
var g = Object.defineProperty, f = Object.getOwnPropertyDescriptor, l = (t, e, i, n) => {
  for (var o = n > 1 ? void 0 : n ? f(e, i) : e, d = t.length - 1, a; d >= 0; d--)
    (a = t[d]) && (o = (n ? a(e, i, o) : a(o)) || o);
  return n && o && g(e, i, o), o;
};
let r = class extends p {
  constructor() {
    super(...arguments), this._expandedIndex = 0, this._onItemMoved = (t) => {
      if (t.stopPropagation(), !this._config) return;
      const { oldIndex: e, newIndex: i } = t.detail, n = [...this._config.items ?? []];
      if (e < 0 || i < 0 || e >= n.length || i >= n.length || e === i)
        return;
      const [o] = n.splice(e, 1);
      n.splice(i, 0, o), this._expandedIndex === e ? this._expandedIndex = i : this._expandedIndex > e && this._expandedIndex <= i ? this._expandedIndex -= 1 : this._expandedIndex < e && this._expandedIndex >= i && (this._expandedIndex += 1), this._emitConfig({ ...this._config, items: n });
    }, this._computeTopLabel = (t) => ({
      title: "Titolo in alto a sinistra",
      icon: "Icona in alto a sinistra (vuoto = Casa M3)",
      show_unit: "Mostra unità di misura accanto ai valori"
    })[t.name] ?? t.name, this._computeItemLabel = (t) => ({
      entity: "Sensore / Entità",
      name: "Nome personalizzato (opzionale)",
      attribute: "Attributo (vuoto = stato / temp. attuale)"
    })[t.name] ?? t.name;
  }
  setConfig(t) {
    this._config = {
      ...t,
      items: Array.isArray(t.items) ? t.items.map((e) => ({ ...e })) : []
    };
  }
  _emitConfig(t) {
    this._config = t, this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: t },
        bubbles: !0,
        composed: !0
      })
    );
  }
  _onTopChanged(t) {
    if (!this._config) return;
    const e = t.detail.value, i = {
      ...this._config,
      title: e.title || "",
      icon: e.icon || "",
      show_unit: !!e.show_unit
    };
    i.title || delete i.title, i.icon || delete i.icon, this._emitConfig(i);
  }
  _onItemChanged(t, e) {
    if (!this._config) return;
    const i = [...this._config.items ?? []], n = {
      ...i[t],
      ...e.detail.value
    };
    n.name || delete n.name, n.attribute || delete n.attribute, i[t] = n, this._emitConfig({ ...this._config, items: i });
  }
  _addItem() {
    if (!this._config) return;
    const t = [...this._config.items ?? [], { entity: "" }];
    this._expandedIndex = t.length - 1, this._emitConfig({ ...this._config, items: t });
  }
  _removeItem(t, e) {
    if (e.stopPropagation(), !this._config) return;
    const i = [...this._config.items ?? []];
    i.splice(t, 1), this._expandedIndex >= i.length && (this._expandedIndex = Math.max(0, i.length - 1)), this._emitConfig({ ...this._config, items: i });
  }
  _buildTopSchema() {
    return [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "title", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      { name: "show_unit", selector: { boolean: {} } }
    ];
  }
  _buildItemSchema(t) {
    const e = [{ name: "entity", required: !0, selector: { entity: {} } }];
    return t.entity ? e.push({
      type: "grid",
      name: "",
      schema: [
        { name: "name", selector: { text: {} } },
        { name: "attribute", selector: { attribute: { entity_id: t.entity } } }
      ]
    }) : e.push({ name: "name", selector: { text: {} } }), e;
  }
  _itemTitle(t, e) {
    return t.name ? t.name : t.entity ? this.hass?.states[t.entity]?.attributes.friendly_name || t.entity : `Sensore #${e + 1}`;
  }
  render() {
    if (!this.hass || !this._config) return c;
    const t = this._config.items ?? [];
    return s`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <span slot="header">Content</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${{
      title: this._config.title ?? "",
      icon: this._config.icon ?? "",
      show_unit: !!this._config.show_unit
    }}
              .schema=${this._buildTopSchema()}
              .computeLabel=${this._computeTopLabel}
              @value-changed=${this._onTopChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
          <span slot="header">Sensori (${t.length})</span>
          <div class="panel-body">
            ${t.length === 0 ? s`<div class="empty-hint">Nessun sensore aggiunto.</div>` : s`
                  <ha-sortable
                    handle-selector=".drag-handle"
                    @item-moved=${this._onItemMoved}
                  >
                    <div class="items-list">
                      ${t.map((e, i) => {
      const n = this._expandedIndex === i, o = e.entity ? this.hass?.states[e.entity] : void 0, d = {
        entity: e.entity ?? "",
        name: e.name ?? "",
        attribute: e.attribute ?? ""
      };
      return s`
                          <div class="item-row ${n ? "is-expanded" : ""}">
                            <div
                              class="item-header"
                              role="button"
                              tabindex="0"
                              @click=${() => {
        this._expandedIndex = n ? -1 : i;
      }}
                            >
                              <div class="drag-handle" @click=${(a) => a.stopPropagation()}>
                                <ha-icon icon="mdi:drag"></ha-icon>
                              </div>

                              <div class="item-icon" aria-hidden="true">
                                ${o ? s`<ha-state-icon
                                      .hass=${this.hass}
                                      .stateObj=${o}
                                    ></ha-state-icon>` : s`<ha-icon icon="mdi:gauge"></ha-icon>`}
                              </div>

                              <div class="item-summary">
                                <span class="item-title">${this._itemTitle(e, i)}</span>
                                <span class="item-sub">
                                  ${e.entity ? e.attribute ? `${e.entity} · ${e.attribute}` : e.entity : "Seleziona un sensore"}
                                </span>
                              </div>

                              <div class="item-actions">
                                <ha-icon-button
                                  class="row-action"
                                  .label=${n ? "Comprimi" : "Modifica"}
                                  @click=${(a) => {
        a.stopPropagation(), this._expandedIndex = n ? -1 : i;
      }}
                                >
                                  <ha-icon
                                    icon=${n ? "mdi:chevron-up" : "mdi:chevron-down"}
                                  ></ha-icon>
                                </ha-icon-button>
                                <ha-icon-button
                                  class="row-action danger"
                                  .label=${"Rimuovi"}
                                  @click=${(a) => this._removeItem(i, a)}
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
                                      .schema=${this._buildItemSchema(e)}
                                      .computeLabel=${this._computeItemLabel}
                                      @value-changed=${(a) => this._onItemChanged(i, a)}
                                    ></ha-form>
                                  </div>
                                ` : c}
                          </div>
                        `;
    })}
                    </div>
                  </ha-sortable>
                `}

            <div class="add-row">
              <ha-button appearance="filled" size="small" @click=${this._addItem}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                Aggiungi sensore
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
r.styles = m`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-summary-padding:0 16px;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px;display:flex;flex-direction:column;gap:12px}.empty-hint{font-size:13px;color:var(--secondary-text-color);padding:4px 2px}.items-list{display:flex;flex-direction:column;gap:8px}.item-row{border-radius:var(--ha-border-radius-lg,12px);border:1px solid var(--outline-color,var(--divider-color));background:var(--card-background-color,transparent);overflow:hidden;transition:border-color 150ms ease}.item-row.is-expanded{border-color:var(--primary-color)}.item-header{display:flex;align-items:center;gap:8px;min-height:52px;padding:4px 6px 4px 8px;cursor:pointer;user-select:none}.item-header:hover{background:var(--secondary-background-color,rgba(128,128,128,0.06))}.drag-handle{display:inline-flex;align-items:center;justify-content:center;width:28px;height:36px;color:var(--secondary-text-color);cursor:grab;flex-shrink:0;--mdc-icon-size:20px}.drag-handle:active{cursor:grabbing}.item-icon{width:34px;height:34px;border-radius:50%;background:var(--secondary-background-color,rgba(128,128,128,0.12));color:var(--secondary-text-color);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;--mdc-icon-size:19px}.item-summary{display:flex;flex-direction:column;min-width:0;flex:1}.item-title{font-size:14px;font-weight:500;line-height:1.3;color:var(--primary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.item-sub{font-size:12px;line-height:1.3;color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.item-actions{display:flex;align-items:center;flex-shrink:0}.row-action{color:var(--secondary-text-color);--mdc-icon-button-size:36px;--mdc-icon-size:20px}.row-action.danger:hover{color:var(--error-color)}.item-body{padding:12px 14px 14px;border-top:1px solid var(--divider-color)}.add-row{display:flex;justify-content:flex-start;padding-top:2px}`;
l([
  u({ attribute: !1 })
], r.prototype, "hass", 2);
l([
  h()
], r.prototype, "_config", 2);
l([
  h()
], r.prototype, "_expandedIndex", 2);
r = l([
  x("m3e-stack-card-editor")
], r);
export {
  r as M3EStackCardEditor
};
