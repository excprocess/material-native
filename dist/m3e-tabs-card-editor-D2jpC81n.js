import { i as f, n as _, r as m, a as u, d as v, h as x, A as h, b as d, t as T } from "./index-DMhMGYBb.js";
import { e as y, a as g } from "./ha-native-card-dialog-CiXa1yNT.js";
var w = Object.defineProperty, C = Object.getOwnPropertyDescriptor, p = (a, t, e, i) => {
  for (var o = i > 1 ? void 0 : i ? C(t, e) : t, n = a.length - 1, c; n >= 0; n--)
    (c = a[n]) && (o = (i ? c(t, e, o) : c(o)) || o);
  return i && o && w(t, e, o), o;
};
const b = 4, s = [
  "mdi:heart-outline",
  "mdi:view-grid-outline",
  "mdi:lightbulb-outline",
  "mdi:thermometer"
];
let r = class extends u {
  constructor() {
    super(...arguments), this._activeTab = 0, this._bridgeHandle = {
      getConfig: () => this._config,
      getActiveTab: () => this._activeTab,
      setActiveTab: (a) => {
        const t = Math.max(0, (this._config?.tabs?.length ?? 1) - 1);
        this._activeTab = Math.max(0, Math.min(t, a));
      },
      updateTabCards: (a, t) => this._updateTabCards(a, t),
      openAddCard: (a) => {
        this._openAddCard(a);
      },
      openEditCard: (a, t) => {
        this._openEditCard(a, t);
      }
    }, this._onTabMoved = (a) => {
      if (a.stopPropagation(), !this._config) return;
      const { oldIndex: t, newIndex: e } = a.detail, i = [...this._config.tabs];
      if (t === e || t < 0 || e < 0 || t >= i.length || e >= i.length)
        return;
      const [o] = i.splice(t, 1);
      i.splice(e, 0, o), this._activeTab === t ? this._activeTab = e : this._activeTab > t && this._activeTab <= e ? this._activeTab -= 1 : this._activeTab < t && this._activeTab >= e && (this._activeTab += 1), this._emit({ ...this._config, tabs: i });
    }, this._onOptionsChanged = (a) => {
      if (a.stopPropagation(), !this._config) return;
      const t = a.detail.value, e = t.default_tab !== void 0 ? Number(t.default_tab) : this._config.default_tab;
      this._emit({
        ...this._config,
        ...t,
        default_tab: Number.isFinite(e) ? e : 0
      });
    }, this._computeTabLabel = (a) => ({
      title: "Titolo tab",
      icon: "Icona"
    })[a.name] ?? a.name, this._computeOptionLabel = (a) => ({
      tabs_alignment: "Allineamento tab",
      default_tab: "Tab predefinita all’apertura",
      remember_tab: "Ricorda l’ultima tab selezionata"
    })[a.name] ?? a.name;
  }
  connectedCallback() {
    super.connectedCallback(), v(this._bridgeHandle), requestAnimationFrame(() => y());
  }
  disconnectedCallback() {
    super.disconnectedCallback(), x(this._bridgeHandle);
  }
  setConfig(a) {
    const t = Array.isArray(a.tabs) ? a.tabs.slice(0, b) : [], e = t.length > 0 ? t.map((i, o) => ({
      title: i.title ?? `Tab ${o + 1}`,
      icon: i.icon || s[o % s.length],
      cards: Array.isArray(i.cards) ? i.cards : []
    })) : [{ title: "Tab 1", icon: s[0], cards: [] }];
    this._config = {
      tabs_alignment: "center",
      default_tab: 0,
      remember_tab: !1,
      ...a,
      tabs: e
    }, this._activeTab >= e.length && (this._activeTab = Math.max(0, e.length - 1));
  }
  _emit(a) {
    this._config = a, this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: !0,
        composed: !0,
        detail: { config: a }
      })
    );
  }
  _updateTabCards(a, t) {
    if (!this._config) return;
    const e = this._config.tabs.map((i, o) => o === a ? { ...i, cards: t } : i);
    this._emit({ ...this._config, tabs: e });
  }
  async _openAddCard(a) {
    !this.hass || !this._config || (this._activeTab = a, await g({
      hass: this.hass,
      parentConfig: this._config,
      cards: this._config.tabs[a]?.cards ?? [],
      applyCards: (t, e) => ({
        ...t,
        tabs: t.tabs.map((i, o) => o === a ? { ...i, cards: e } : i)
      }),
      mode: "add",
      onCardsUpdated: (t) => this._updateTabCards(a, t)
    }));
  }
  async _openEditCard(a, t) {
    !this.hass || !this._config || (this._activeTab = a, await g({
      hass: this.hass,
      parentConfig: this._config,
      cards: this._config.tabs[a]?.cards ?? [],
      applyCards: (e, i) => ({
        ...e,
        tabs: e.tabs.map((o, n) => n === a ? { ...o, cards: i } : o)
      }),
      mode: "edit",
      index: t,
      onCardsUpdated: (e) => this._updateTabCards(a, e)
    }));
  }
  _addTab() {
    if (!this._config || this._config.tabs.length >= b) return;
    const a = this._config.tabs.length, t = [
      ...this._config.tabs,
      {
        title: `Tab ${a + 1}`,
        icon: s[a % s.length],
        cards: []
      }
    ];
    this._activeTab = a, this._emit({ ...this._config, tabs: t });
  }
  _removeTab(a, t) {
    if (t.stopPropagation(), !this._config || this._config.tabs.length <= 1) return;
    const e = this._config.tabs.filter((o, n) => n !== a);
    this._activeTab >= e.length && (this._activeTab = e.length - 1);
    const i = Math.min(this._config.default_tab ?? 0, e.length - 1);
    this._emit({ ...this._config, tabs: e, default_tab: i });
  }
  _onTabFieldChanged(a, t) {
    if (t.stopPropagation(), !this._config) return;
    const e = t.detail.value, i = this._config.tabs.map(
      (o, n) => n === a ? {
        ...o,
        title: e.title ?? o.title,
        icon: e.icon ?? o.icon
      } : o
    );
    this._emit({ ...this._config, tabs: i });
  }
  render() {
    if (!this.hass || !this._config) return h;
    const a = this._config.tabs, t = [
      {
        name: "tabs_alignment",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "center", label: "Centrato (stile Google Home)" },
              { value: "start", label: "Sinistra" },
              { value: "end", label: "Destra" }
            ]
          }
        }
      },
      {
        name: "default_tab",
        selector: {
          select: {
            mode: "dropdown",
            options: a.map((e, i) => ({
              value: String(i),
              label: `${i + 1}. ${e.title || `Tab ${i + 1}`}`
            }))
          }
        }
      },
      { name: "remember_tab", selector: { boolean: {} } }
    ];
    return d`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:tab"></ha-icon>
          <span slot="header">Tab (${a.length} / ${b})</span>
          <div class="panel-body">
            <ha-sortable handle-selector=".drag-handle" @item-moved=${this._onTabMoved}>
              <div class="tabs-list">
                ${a.map((e, i) => {
      const o = i === this._activeTab, n = e.cards?.length ?? 0, c = e.icon || s[i % s.length];
      return d`
                    <div class="tab-row ${o ? "is-active" : ""}">
                      <div
                        class="tab-row-header"
                        role="button"
                        tabindex="0"
                        @click=${() => {
        this._activeTab = i, this._emit({ ...this._config });
      }}
                      >
                        <div class="drag-handle" @click=${(l) => l.stopPropagation()}>
                          <ha-icon icon="mdi:drag"></ha-icon>
                        </div>

                        <div class="tab-row-icon" aria-hidden="true">
                          <ha-icon .icon=${c}></ha-icon>
                        </div>

                        <div class="tab-row-summary">
                          <span class="tab-row-title">${e.title || `Tab ${i + 1}`}</span>
                          <span class="tab-row-sub">
                            ${n === 1 ? "1 card" : `${n} card`}
                            ${o ? " · In anteprima" : ""}
                          </span>
                        </div>

                        <div class="tab-row-actions">
                          ${a.length > 1 ? d`
                                <ha-icon-button
                                  class="row-action danger"
                                  .label=${"Elimina tab"}
                                  @click=${(l) => this._removeTab(i, l)}
                                >
                                  <ha-icon icon="mdi:delete-outline"></ha-icon>
                                </ha-icon-button>
                              ` : h}
                        </div>
                      </div>

                      ${o ? d`
                            <div class="tab-row-body">
                              <ha-form
                                .hass=${this.hass}
                                .data=${{
        title: e.title ?? "",
        icon: e.icon ?? ""
      }}
                                .schema=${[
        {
          type: "grid",
          name: "",
          schema: [
            { name: "title", selector: { text: {} } },
            { name: "icon", selector: { icon: {} } }
          ]
        }
      ]}
                                .computeLabel=${this._computeTabLabel}
                                @value-changed=${(l) => this._onTabFieldChanged(i, l)}
                              ></ha-form>
                            </div>
                          ` : h}
                    </div>
                  `;
    })}
              </div>
            </ha-sortable>

            ${a.length < b ? d`
                  <div class="add-row">
                    <ha-button appearance="filled" size="small" @click=${this._addTab}>
                      <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                      Aggiungi tab
                    </ha-button>
                  </div>
                ` : h}

            <div class="preview-hint">
              Seleziona una tab qui o nell’anteprima a destra per aggiungere, trascinare,
              ridimensionare o modificare le card al suo interno.
            </div>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:tune"></ha-icon>
          <span slot="header">Aspetto e Comportamento</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${{
      tabs_alignment: this._config.tabs_alignment ?? "center",
      default_tab: String(this._config.default_tab ?? 0),
      remember_tab: !!this._config.remember_tab
    }}
              .schema=${t}
              .computeLabel=${this._computeOptionLabel}
              @value-changed=${this._onOptionsChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
r.styles = f`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-summary-padding:0 16px;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px;display:flex;flex-direction:column;gap:12px}.tabs-list{display:flex;flex-direction:column;gap:8px}.tab-row{border-radius:var(--ha-border-radius-lg,12px);border:1px solid var(--outline-color,var(--divider-color));background:var(--card-background-color,transparent);overflow:hidden;transition:border-color 150ms ease}.tab-row.is-active{border-color:var(--primary-color)}.tab-row-header{display:flex;align-items:center;gap:8px;min-height:52px;padding:4px 6px 4px 8px;cursor:pointer;user-select:none}.tab-row-header:hover{background:var(--secondary-background-color,rgba(128,128,128,0.06))}.drag-handle{display:inline-flex;align-items:center;justify-content:center;width:28px;height:36px;color:var(--secondary-text-color);cursor:grab;flex-shrink:0;--mdc-icon-size:20px}.drag-handle:active{cursor:grabbing}.tab-row-icon{width:34px;height:34px;border-radius:50%;background:var(--secondary-background-color,rgba(128,128,128,0.12));color:var(--secondary-text-color);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;--mdc-icon-size:19px;transition:background-color 150ms ease,color 150ms ease,border-radius 220ms ease}.tab-row.is-active .tab-row-icon{border-radius:10px;background:var(--md-sys-color-secondary-container,var(--primary-color));color:var(--md-sys-color-on-secondary-container,#ffffff)}.tab-row-summary{display:flex;flex-direction:column;min-width:0;flex:1}.tab-row-title{font-size:14px;font-weight:500;line-height:1.3;color:var(--primary-text-color);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tab-row-sub{font-size:12px;line-height:1.3;color:var(--secondary-text-color)}.tab-row-actions{display:flex;align-items:center;flex-shrink:0}.row-action{color:var(--secondary-text-color);--mdc-icon-button-size:36px;--mdc-icon-size:20px}.row-action.danger:hover{color:var(--error-color)}.tab-row-body{padding:12px 14px 14px;border-top:1px solid var(--divider-color)}.add-row{display:flex;justify-content:flex-start;padding-top:2px}.preview-hint{font-size:12.5px;line-height:1.4;color:var(--secondary-text-color)}`;
p([
  _({ attribute: !1 })
], r.prototype, "hass", 2);
p([
  m()
], r.prototype, "_config", 2);
p([
  m()
], r.prototype, "_activeTab", 2);
r = p([
  T("m3e-tabs-card-editor")
], r);
export {
  r as M3ETabsCardEditor
};
