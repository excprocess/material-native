import { i as _, n as m, r as h, a as g, g as v, A as d, b as s, t as f } from "./index-D_yk2ASN.js";
var x = Object.defineProperty, b = Object.getOwnPropertyDescriptor, l = (e, t, a, i) => {
  for (var o = i > 1 ? void 0 : i ? b(t, a) : t, p = e.length - 1, r; p >= 0; p--)
    (r = e[p]) && (o = (i ? r(t, a, o) : r(o)) || o);
  return i && o && x(t, a, o), o;
};
let c = class extends g {
  constructor() {
    super(...arguments), this._expandedIndex = 0, this._onItemMoved = (e) => {
      if (e.stopPropagation(), !this._config) return;
      const { oldIndex: t, newIndex: a } = e.detail, i = [...this._config.items ?? []];
      if (t < 0 || a < 0 || t >= i.length || a >= i.length || t === a)
        return;
      const [o] = i.splice(t, 1);
      i.splice(a, 0, o), this._expandedIndex === t ? this._expandedIndex = a : this._expandedIndex > t && this._expandedIndex <= a ? this._expandedIndex -= 1 : this._expandedIndex < t && this._expandedIndex >= a && (this._expandedIndex += 1), this._emitConfig({ ...this._config, items: i });
    }, this._computeAppearanceLabel = (e) => (this._isIt ? {
      layout: "Layout visualizzazione",
      size: "Dimensione",
      transparent: "Sfondo trasparente (stile At a Glance)",
      show_presence_indicator: "Indicatore presenza (pallino quando in casa)"
    } : {
      layout: "Display layout",
      size: "Size",
      transparent: "Transparent background (At a Glance style)",
      show_presence_indicator: "Presence indicator dot when Home"
    })[e.name] ?? e.name, this._computeItemLabel = (e) => (this._isIt ? {
      entity: "Persona (person.* o device_tracker.*)",
      name: "Nome personalizzato",
      icon: "Icona personalizzata (sostituisce la foto)",
      image: "URL immagine personalizzata (opzionale)",
      tap_action: "Azione al tap",
      navigation_path: "Percorso (/lovelace/..., #popup, script.*)",
      popup_action_label: "Nome pulsante",
      popup_action_icon: "Icona pulsante",
      popup_action_entity: "Entità azione (button, script, scene, switch...)",
      popup_action_service: "Servizio personalizzato (es. notify.mobile_app_...)",
      popup_action_navigation: "Oppure percorso di navigazione (/lovelace/..., #hash)"
    } : {
      entity: "Person (person.* or device_tracker.*)",
      name: "Custom name",
      icon: "Custom icon (replaces photo)",
      image: "Custom image URL (optional)",
      tap_action: "Tap action",
      navigation_path: "Navigation path (/lovelace/..., #popup, script.*)",
      popup_action_label: "Button label",
      popup_action_icon: "Button icon",
      popup_action_entity: "Action entity (button, script, scene, switch...)",
      popup_action_service: "Custom service (e.g. notify.mobile_app_...)",
      popup_action_navigation: "Or navigation path (/lovelace/..., #hash)"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    const t = Array.isArray(e.items) ? e.items.map((a) => ({ ...a })) : [];
    this._config = {
      ...e,
      items: t
    }, this._expandedIndex >= t.length && (this._expandedIndex = t.length > 0 ? t.length - 1 : -1);
  }
  get _isIt() {
    return v(this.hass) === "it";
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
    const t = e.detail.value;
    this._emitConfig({
      ...this._config,
      layout: t.layout ?? "scroll",
      size: t.size ?? "default",
      transparent: t.transparent,
      show_presence_indicator: t.show_presence_indicator
    });
  }
  _onItemChanged(e, t) {
    if (!this._config) return;
    const a = [...this._config.items ?? []], i = {
      ...a[e],
      ...t.detail.value
    };
    i.name || delete i.name, i.icon || delete i.icon, i.image || delete i.image, i.navigation_path || delete i.navigation_path, i.popup_action_label || delete i.popup_action_label, i.popup_action_icon || delete i.popup_action_icon, i.popup_action_entity || delete i.popup_action_entity, i.popup_action_service || delete i.popup_action_service, i.popup_action_navigation || delete i.popup_action_navigation, a[e] = i, this._emitConfig({ ...this._config, items: a });
  }
  _addItem() {
    if (!this._config) return;
    const e = [...this._config.items ?? [], { entity: "", tap_action: "popup" }];
    this._expandedIndex = e.length - 1, this._emitConfig({ ...this._config, items: e });
  }
  _removeItem(e, t) {
    if (t.stopPropagation(), !this._config) return;
    const a = [...this._config.items ?? []];
    a.splice(e, 1), this._expandedIndex === e ? this._expandedIndex = a.length > 0 ? Math.min(e, a.length - 1) : -1 : this._expandedIndex > e && (this._expandedIndex -= 1), this._emitConfig({ ...this._config, items: a });
  }
  _toggleRow(e) {
    this._expandedIndex = this._expandedIndex === e ? -1 : e;
  }
  _onHeaderKeyDown(e, t) {
    (t.key === "Enter" || t.key === " ") && (t.preventDefault(), this._toggleRow(e));
  }
  _buildAppearanceSchema() {
    const e = this._isIt;
    return [
      {
        type: "grid",
        name: "",
        schema: [
          {
            name: "layout",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  {
                    value: "scroll",
                    label: e ? "Orizzontale scorrevole (At a Glance)" : "Horizontal scroll (At a Glance)"
                  },
                  {
                    value: "row",
                    label: e ? "Riga intera (senza scorrimento)" : "Full row (no scroll)"
                  },
                  {
                    value: "list",
                    label: e ? "Elenco verticale a tutta riga" : "Vertical full-width list"
                  }
                ]
              }
            }
          },
          {
            name: "size",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "default", label: e ? "Standard (46px)" : "Default (46px)" },
                  { value: "compact", label: e ? "Compatta (36px)" : "Compact (36px)" }
                ]
              }
            }
          }
        ]
      },
      { name: "transparent", selector: { boolean: {} } },
      { name: "show_presence_indicator", selector: { boolean: {} } }
    ];
  }
  _buildItemSchema(e) {
    const t = this._isIt, a = e.tap_action ?? "popup", i = [
      {
        name: "entity",
        required: !0,
        selector: { entity: { domain: ["person", "device_tracker"] } }
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      { name: "image", selector: { text: {} } },
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              {
                value: "popup",
                label: t ? "Popup Mappa M3E (se GPS disponibile)" : "M3E Map Popup (if GPS available)"
              },
              {
                value: "more-info",
                label: t ? "Dettagli persona (More-info)" : "Person details (More-info)"
              },
              {
                value: "navigate",
                label: t ? "Naviga / Apri Pop-up (#hash)" : "Navigate / Open Pop-up (#hash)"
              },
              { value: "none", label: t ? "Nessuna azione" : "None" }
            ]
          }
        }
      }
    ];
    return a === "navigate" && i.push({ name: "navigation_path", selector: { navigation: {} } }), a === "popup" && i.push({
      type: "expandable",
      name: "",
      flatten: !0,
      title: t ? "Pulsante azione in basso nel popup (facoltativo)" : "Bottom action button in popup (optional)",
      schema: [
        {
          type: "grid",
          name: "",
          schema: [
            { name: "popup_action_label", selector: { text: {} } },
            { name: "popup_action_icon", selector: { icon: {} } }
          ]
        },
        {
          name: "popup_action_entity",
          selector: {
            entity: {
              domain: ["button", "input_button", "script", "scene", "switch", "automation"]
            }
          }
        },
        { name: "popup_action_service", selector: { text: {} } },
        { name: "popup_action_navigation", selector: { navigation: {} } }
      ]
    }), i;
  }
  _itemTitle(e, t) {
    return e.name ? e.name : e.entity ? this.hass?.states[e.entity]?.attributes.friendly_name || e.entity : this._isIt ? `Persona #${t + 1}` : `Person #${t + 1}`;
  }
  render() {
    if (!this.hass || !this._config) return d;
    const e = this._config.items ?? [], t = this._isIt;
    return s`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:account-group-outline"></ha-icon>
          <span slot="header">
            ${t ? `Persone (${e.length})` : `People (${e.length})`}
          </span>

          <div class="panel-body">
            ${e.length === 0 ? s`
                  <div class="empty-hint">
                    ${t ? "Nessuna persona configurata. Aggiungi la prima persona qui sotto." : "No people configured. Add your first person below."}
                  </div>
                ` : s`
                  <ha-sortable
                    handle-selector=".drag-handle"
                    @item-moved=${this._onItemMoved}
                  >
                    <div class="items-list">
                      ${e.map((a, i) => {
      const o = this._expandedIndex === i, p = a.entity ? this.hass?.states[a.entity] : void 0, r = !a.icon && (a.image?.trim() || p?.attributes.entity_picture?.trim()), u = {
        entity: a.entity ?? "",
        name: a.name ?? "",
        icon: a.icon ?? "",
        image: a.image ?? "",
        tap_action: a.tap_action ?? "popup",
        navigation_path: a.navigation_path ?? "",
        popup_action_label: a.popup_action_label ?? "",
        popup_action_icon: a.popup_action_icon ?? "",
        popup_action_entity: a.popup_action_entity ?? "",
        popup_action_service: a.popup_action_service ?? "",
        popup_action_navigation: a.popup_action_navigation ?? ""
      };
      return s`
                          <div class="item-row ${o ? "is-expanded" : ""}">
                            <div
                              class="item-header"
                              role="button"
                              tabindex="0"
                              aria-expanded=${o ? "true" : "false"}
                              @click=${() => this._toggleRow(i)}
                              @keydown=${(n) => this._onHeaderKeyDown(i, n)}
                            >
                              <div class="drag-handle" @click=${(n) => n.stopPropagation()}>
                                <ha-icon icon="mdi:drag"></ha-icon>
                              </div>

                              <div class="item-avatar" aria-hidden="true">
                                ${r ? s`<img src=${r} alt="" />` : a.icon ? s`<ha-icon .icon=${a.icon}></ha-icon>` : p ? s`<ha-state-icon
                                          .hass=${this.hass}
                                          .stateObj=${p}
                                        ></ha-state-icon>` : s`<ha-icon icon="mdi:account-outline"></ha-icon>`}
                              </div>

                              <div class="item-summary">
                                <span class="item-title">${this._itemTitle(a, i)}</span>
                                <span class="item-sub">
                                  ${a.entity || (t ? "Seleziona una persona" : "Select a person")}
                                </span>
                              </div>

                              <div class="item-actions">
                                <ha-icon-button
                                  class="row-action"
                                  .label=${o ? t ? "Comprimi" : "Collapse" : t ? "Modifica" : "Edit"}
                                  @click=${(n) => {
        n.stopPropagation(), this._toggleRow(i);
      }}
                                >
                                  <ha-icon
                                    icon=${o ? "mdi:chevron-up" : "mdi:chevron-down"}
                                  ></ha-icon>
                                </ha-icon-button>
                                <ha-icon-button
                                  class="row-action danger"
                                  .label=${t ? "Rimuovi" : "Remove"}
                                  @click=${(n) => this._removeItem(i, n)}
                                >
                                  <ha-icon icon="mdi:delete-outline"></ha-icon>
                                </ha-icon-button>
                              </div>
                            </div>

                            ${o ? s`
                                  <div class="item-body">
                                    <ha-form
                                      .hass=${this.hass}
                                      .data=${u}
                                      .schema=${this._buildItemSchema(a)}
                                      .computeLabel=${this._computeItemLabel}
                                      @value-changed=${(n) => this._onItemChanged(i, n)}
                                    ></ha-form>
                                  </div>
                                ` : d}
                          </div>
                        `;
    })}
                    </div>
                  </ha-sortable>
                `}

            <div class="add-row">
              <ha-button appearance="filled" size="small" @click=${this._addItem}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${t ? "Aggiungi persona" : "Add person"}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${t ? "Aspetto e Layout" : "Appearance & Layout"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${{
      layout: this._config.layout ?? "scroll",
      size: this._config.size ?? "default",
      transparent: this._config.transparent !== !1,
      show_presence_indicator: this._config.show_presence_indicator !== !1
    }}
              .schema=${this._buildAppearanceSchema()}
              .computeLabel=${this._computeAppearanceLabel}
              @value-changed=${this._onAppearanceChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
c.styles = _`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-summary-padding:0 16px;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px;display:flex;flex-direction:column;gap:12px}.empty-hint{font-size:13px;color:var(--secondary-text-color);padding:4px 2px}.items-list{display:flex;flex-direction:column;gap:8px}.item-row{border-radius:var(--ha-card-border-radius,12px);border:1px solid var(--outline-color,var(--divider-color,rgba(128,128,128,0.25)));background:var(--card-background-color,transparent);overflow:hidden;transition:border-color 160ms ease}.item-row.is-expanded{border-color:var(--primary-color)}.item-header{display:flex;align-items:center;gap:8px;padding:6px 6px 6px 8px;min-height:52px;cursor:pointer;user-select:none}.item-header:hover{background:rgba(var(--rgb-primary-text-color,128,128,128),0.04)}.drag-handle{display:inline-flex;align-items:center;justify-content:center;width:28px;height:36px;color:var(--secondary-text-color);cursor:grab;flex-shrink:0}.drag-handle:active{cursor:grabbing}.item-avatar{width:34px;height:34px;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;background:var(--secondary-background-color,rgba(128,128,128,0.14));color:var(--secondary-text-color);flex-shrink:0}.item-avatar img{width:100%;height:100%;object-fit:cover;display:block}.item-avatar ha-icon,.item-avatar ha-state-icon{--mdc-icon-size:20px}.item-summary{display:flex;flex-direction:column;min-width:0;flex:1 1 auto}.item-title{font-size:14px;font-weight:500;color:var(--primary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.item-sub{font-size:12px;color:var(--secondary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.item-actions{display:inline-flex;align-items:center;flex-shrink:0}.row-action{--mdc-icon-button-size:36px;--mdc-icon-size:20px;color:var(--secondary-text-color)}.row-action.danger:hover{color:var(--error-color,#db4437)}.item-body{padding:12px 14px 16px;border-top:1px solid var(--divider-color,rgba(128,128,128,0.18))}.add-row{display:flex;justify-content:flex-start;padding-top:2px}`;
l([
  m({ attribute: !1 })
], c.prototype, "hass", 2);
l([
  h()
], c.prototype, "_config", 2);
l([
  h()
], c.prototype, "_expandedIndex", 2);
c = l([
  f("m3e-people-card-editor")
], c);
export {
  c as M3EPeopleCardEditor
};
