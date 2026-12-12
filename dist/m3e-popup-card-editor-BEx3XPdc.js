import { i as l, c as p, u, A as f, b as _, a as g, n as d, r as m, t as b } from "./index-a8CnVCab.js";
import { o as c, e as C } from "./ha-native-card-dialog-CiXa1yNT.js";
var v = Object.defineProperty, y = Object.getOwnPropertyDescriptor, s = (e, t, n, o) => {
  for (var i = o > 1 ? void 0 : o ? y(t, n) : t, r = e.length - 1, h; r >= 0; r--)
    (h = e[r]) && (i = (o ? h(t, n, i) : h(i)) || i);
  return o && i && v(t, n, i), i;
};
let a = class extends l {
  constructor() {
    super(...arguments), this._bridgeHandle = {
      getConfig: () => this._config,
      updateCards: (e) => {
        this._config && this._emitConfig({ ...this._config, cards: e });
      },
      openAddCard: () => {
        !this.hass || !this._config || c({
          hass: this.hass,
          popupConfig: this._config,
          mode: "add",
          onCardsUpdated: (e) => {
            this._config && this._emitConfig({ ...this._config, cards: e });
          }
        });
      },
      openEditCard: (e) => {
        !this.hass || !this._config || c({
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
      show_state: "Mostra stato sotto il titolo"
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
    super.connectedCallback(), p(this._bridgeHandle), requestAnimationFrame(() => C());
  }
  disconnectedCallback() {
    super.disconnectedCallback(), u(this._bridgeHandle);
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
    if (!this.hass || !this._config) return f;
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
          }
        ]
      }
    ];
    return _`
      <div class="editor-stack">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${e}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onValueChanged}
        ></ha-form>
      </div>
    `;
  }
};
a.styles = g`.editor-stack{display:flex;flex-direction:column;gap:14px;min-height:min(480px,58dvh)}`;
s([
  d({ attribute: !1 })
], a.prototype, "hass", 2);
s([
  d({ attribute: !1 })
], a.prototype, "lovelace", 2);
s([
  m()
], a.prototype, "_config", 2);
a = s([
  b("m3e-popup-card-editor")
], a);
export {
  a as M3EPopupCardEditor
};
