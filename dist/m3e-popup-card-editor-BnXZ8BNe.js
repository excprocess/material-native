import { i as l, n as d, r as p, a as u, c as f, u as _, A as g, b as m, t as b } from "./index-BvQQHrcN.js";
import "./m3e-popup-header-editor-0YmiHV1W.js";
import { o as h, e as C } from "./ha-native-card-dialog-CiXa1yNT.js";
var v = Object.defineProperty, y = Object.getOwnPropertyDescriptor, s = (e, t, a, n) => {
  for (var i = n > 1 ? void 0 : n ? y(t, a) : t, r = e.length - 1, c; r >= 0; r--)
    (c = e[r]) && (i = (n ? c(t, a, i) : c(i)) || i);
  return n && i && v(t, a, i), i;
};
let o = class extends u {
  constructor() {
    super(...arguments), this._bridgeHandle = {
      getConfig: () => this._config,
      updateCards: (e) => {
        this._config && this._emitConfig({ ...this._config, cards: e });
      },
      openAddCard: () => {
        !this.hass || !this._config || h({
          hass: this.hass,
          popupConfig: this._config,
          mode: "add",
          onCardsUpdated: (e) => {
            this._config && this._emitConfig({ ...this._config, cards: e });
          }
        });
      },
      openEditCard: (e) => {
        !this.hass || !this._config || h({
          hass: this.hass,
          popupConfig: this._config,
          mode: "edit",
          index: e,
          onCardsUpdated: (t) => {
            this._config && this._emitConfig({ ...this._config, cards: t });
          }
        });
      }
    }, this._onValueChanged = (e) => {
      this._config && this._emitConfig({ ...this._config, ...e.detail.value });
    }, this._computeLabel = (e) => ({
      hash: "Percorso / #hash del Pop-up",
      entity: "Entità header (pulsante a destra e titolo automatico)",
      name: "Titolo personalizzato (vuoto = nome entità)",
      icon: "Icona personalizzata pulsante header",
      use_entity_icon: "Usa icona nativa entità",
      show_header_button: "Mostra pulsante azione a destra",
      show_state: "Mostra stato sotto il titolo",
      fullscreen: "Apri popup a schermo intero"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    this._config = {
      show_header_button: !0,
      show_state: !0,
      ...e,
      hash: e.hash || "#popup"
    };
  }
  connectedCallback() {
    super.connectedCallback(), f(this._bridgeHandle), requestAnimationFrame(() => C());
  }
  disconnectedCallback() {
    super.disconnectedCallback(), _(this._bridgeHandle);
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
    if (!this.hass || !this._config) return g;
    const e = [
      {
        name: "hash",
        required: !0,
        selector: { navigation: {} }
      },
      {
        name: "entity",
        selector: { entity: {} }
      },
      {
        type: "expandable",
        name: "",
        flatten: !0,
        title: "Header (Titolo e Pulsante)",
        schema: [
          {
            name: "name",
            selector: { entity_name: {} },
            context: { entity: "entity" }
          },
          {
            type: "grid",
            name: "",
            schema: [
              { name: "icon", selector: { icon: {} } },
              { name: "use_entity_icon", selector: { boolean: {} } }
            ]
          },
          {
            type: "grid",
            name: "",
            schema: [
              { name: "show_header_button", selector: { boolean: {} } },
              { name: "show_state", selector: { boolean: {} } }
            ]
          },
          {
            name: "fullscreen",
            selector: { boolean: {} }
          }
        ]
      }
    ], t = this._config.entity && this._config.show_header_button !== !1 ? [
      {
        id: "header_action",
        shape: "power_circle",
        icon: this._config.icon || "mdi:power",
        state_entity: this._config.entity,
        tap_action: { action: "card-action", card_action: "header_action" }
      }
    ] : [];
    return m`
      <div class="editor-stack">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${e}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onValueChanged}
        ></ha-form>
        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.header}
          .fullscreen=${!!this._config.fullscreen}
          .defaultActions=${t}
          .cardActionOptions=${[
      { value: "header_action", label: "Azione entità header", icon: "mdi:power" }
    ]}
          @value-changed=${(a) => {
      this._config && this._emitConfig({ ...this._config, header: a.detail.value });
    }}
        ></m3e-popup-header-editor>
      </div>
    `;
  }
};
o.styles = l`.editor-stack{display:flex;flex-direction:column;gap:14px;min-height:min(480px,58dvh)}`;
s([
  d({ attribute: !1 })
], o.prototype, "hass", 2);
s([
  d({ attribute: !1 })
], o.prototype, "lovelace", 2);
s([
  p()
], o.prototype, "_config", 2);
o = s([
  b("m3e-popup-card-editor")
], o);
export {
  o as M3EPopupCardEditor
};
