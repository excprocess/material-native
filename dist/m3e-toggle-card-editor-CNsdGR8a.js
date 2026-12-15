import { i as p, n as u, r as h, a as f, e as m, A as d, b as l, t as _ } from "./index-YL1i62uE.js";
import "./m3e-feature-sub-editor-DD_QhpY6.js";
var g = Object.defineProperty, b = Object.getOwnPropertyDescriptor, s = (e, o, t, i) => {
  for (var a = i > 1 ? void 0 : i ? b(o, t) : o, r = e.length - 1, c; r >= 0; r--)
    (c = e[r]) && (a = (i ? c(o, t, a) : c(a)) || a);
  return i && a && g(o, t, a), a;
};
let n = class extends f {
  constructor() {
    super(...arguments), this._featuresEditorReady = !1, this._computeLabel = (e) => ({
      entity: "Entità (switch, presa, input_boolean…)",
      name: "Nome",
      card_style: "Design della pillola (Material 3)",
      icon_on: "Icona acceso (vuoto = standard Google Home)",
      icon_off: "Icona spento (vuoto = standard Google Home)",
      use_entity_icon: "Usa icona entità HA (al posto di Google Home)",
      hide_state: "Nascondi stato",
      state_content: "Contenuto stato (stato / attributi)",
      label_on: "Testo acceso (default: On)",
      label_off: "Testo spento (default: Off)",
      hold_action: "Azione pressione prolungata (Hold)",
      navigation_path: "Percorso dashboard o #hash Pop-up",
      features_position: "Posizione Features"
    })[e.name] ?? e.name, this._onValueChanged = (e) => {
      this._config && this._emitConfig({ ...this._config, ...e.detail.value });
    }, this._onFeaturesChanged = (e) => {
      if (e.stopPropagation(), !this._config) return;
      const o = e.detail.features ?? [], t = { ...this._config };
      o.length > 0 ? (t.features = o, t.features_position || (t.features_position = "bottom")) : (delete t.features, delete t.features_position), this._emitConfig(t);
    }, this._onFeaturesPositionChanged = (e) => {
      e.stopPropagation(), this._config && this._emitConfig({
        ...this._config,
        features_position: e.detail.value.features_position ?? "bottom"
      });
    }, this._onEditDetailElement = (e) => {
      e.stopPropagation(), this._subElementEditorConfig = e.detail.subElementConfig;
    }, this._onSubElementConfigChanged = (e) => {
      if (e.stopPropagation(), !this._config || !this._subElementEditorConfig) return;
      const o = this._subElementEditorConfig.index;
      if (typeof o != "number") return;
      const t = [...this._config.features ?? []], i = e.detail.config;
      i ? (t[o] = i, this._subElementEditorConfig = {
        ...this._subElementEditorConfig,
        elementConfig: i
      }) : (t.splice(o, 1), this._subElementEditorConfig = void 0);
      const a = { ...this._config };
      t.length > 0 ? a.features = t : (delete a.features, delete a.features_position), this._emitConfig(a);
    }, this._onGoBack = () => {
      this._subElementEditorConfig = void 0;
    };
  }
  connectedCallback() {
    super.connectedCallback(), m().then((e) => {
      e && (this._featuresEditorReady = !0);
    });
  }
  setConfig(e) {
    this._config = { ...e };
  }
  _buildEntitySchema() {
    return [
      {
        name: "entity",
        required: !0,
        selector: {
          entity: {
            domain: [
              "switch",
              "input_boolean",
              "fan",
              "light",
              "automation",
              "humidifier",
              "lock",
              "cover"
            ]
          }
        }
      }
    ];
  }
  _buildContentSchema() {
    const e = [
      {
        name: "name",
        selector: { entity_name: {} },
        context: { entity: "entity" }
      },
      {
        name: "card_style",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "default", label: "Google Home (Default 28px)" },
              { value: "morph", label: "Google Home Morph (28px ↔ Pillola)" },
              { value: "pill", label: "Pillola piena (M3 Stadium)" },
              { value: "expressive", label: "M3 Expressive Morph (20px ↔ Pillola)" },
              { value: "compact", label: "Compatta (56px / 18px)" }
            ]
          }
        }
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "icon_on", selector: { icon: {} } },
          { name: "icon_off", selector: { icon: {} } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "use_entity_icon", selector: { boolean: {} } },
          { name: "hide_state", selector: { boolean: {} } }
        ]
      }
    ];
    return this._config?.hide_state || e.push(
      {
        name: "state_content",
        selector: { ui_state_content: { allow_name: !1 } },
        context: { filter_entity: "entity" }
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "label_on", selector: { text: {} } },
          { name: "label_off", selector: { text: {} } }
        ]
      }
    ), e;
  }
  _buildInteractionsSchema() {
    const e = [
      {
        name: "hold_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "popup", label: "Apri popup Material 3 Expressive" },
              { value: "more-info", label: "Schermata nativa Home Assistant" },
              { value: "navigate", label: "Naviga / Apri Pop-up (#hash)" },
              { value: "none", label: "Nessuna azione" }
            ]
          }
        }
      }
    ];
    return this._config?.hold_action === "navigate" && e.push({ name: "navigation_path", selector: { navigation: {} } }), e;
  }
  _buildFeaturesPositionSchema() {
    return [
      {
        name: "features_position",
        selector: {
          select: {
            mode: "box",
            options: [
              {
                value: "bottom",
                label: "Bottom",
                description: "Mostra tutte le feature impilate sotto la tile"
              },
              {
                value: "inline",
                label: "Inline",
                description: "Mostra le feature affiancate a destra del titolo"
              }
            ]
          }
        }
      }
    ];
  }
  _emitConfig(e) {
    this._config = e, this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: !0,
        composed: !0,
        detail: { config: e }
      })
    );
  }
  render() {
    if (!this.hass || !this._config) return d;
    const e = this._config.entity, o = e ? this.hass.states[e] : void 0, t = { entity_id: e };
    if (this._subElementEditorConfig)
      return l`
        <m3e-feature-sub-editor
          .hass=${this.hass}
          .lovelace=${this.lovelace}
          .config=${this._subElementEditorConfig}
          .context=${t}
          @go-back=${this._onGoBack}
          @m3e-sub-changed=${this._onSubElementConfigChanged}
        ></m3e-feature-sub-editor>
      `;
    const i = this._config.features ?? [];
    return l`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${this._buildEntitySchema()}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onValueChanged}
        ></ha-form>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <span slot="header">Content</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${this._buildContentSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onValueChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap"></ha-icon>
          <span slot="header">Interactions</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${this._buildInteractionsSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onValueChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:list-box"></ha-icon>
          <span slot="header">Features</span>
          <div class="panel-body features-panel">
            ${this._featuresEditorReady ? l`
                  <hui-card-features-editor
                    .hass=${this.hass}
                    .lovelace=${this.lovelace}
                    .context=${t}
                    .stateObj=${o}
                    .features=${i}
                    @features-changed=${this._onFeaturesChanged}
                    @edit-detail-element=${this._onEditDetailElement}
                  ></hui-card-features-editor>
                  ${i.length > 0 ? l`
                        <div class="features-pos-wrap">
                          <ha-form
                            .hass=${this.hass}
                            .data=${{
      features_position: this._config.features_position ?? "bottom"
    }}
                            .schema=${this._buildFeaturesPositionSchema()}
                            .computeLabel=${this._computeLabel}
                            @value-changed=${this._onFeaturesPositionChanged}
                          ></ha-form>
                        </div>
                      ` : d}
                ` : l`<div class="loading-hint">Caricamento editor Features…</div>`}
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
n.styles = p`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}.features-panel{display:flex;flex-direction:column;gap:16px}.features-pos-wrap{padding-top:4px}.loading-hint{font-size:13px;color:var(--secondary-text-color);padding:8px 0}`;
s([
  u({ attribute: !1 })
], n.prototype, "hass", 2);
s([
  u({ attribute: !1 })
], n.prototype, "lovelace", 2);
s([
  h()
], n.prototype, "_config", 2);
s([
  h()
], n.prototype, "_featuresEditorReady", 2);
s([
  h()
], n.prototype, "_subElementEditorConfig", 2);
n = s([
  _("m3e-toggle-card-editor")
], n);
export {
  n as M3EToggleCardEditor
};
