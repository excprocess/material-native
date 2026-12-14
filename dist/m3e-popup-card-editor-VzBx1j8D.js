import { i as p, n as d, r as l, a as f, c as u, u as _, A as g, b as m, t as C } from "./index-DMhMGYBb.js";
import "./m3e-popup-header-editor-B78871P_.js";
import { o as c, e as b } from "./ha-native-card-dialog-CiXa1yNT.js";
var v = Object.defineProperty, y = Object.getOwnPropertyDescriptor, n = (e, t, o, a) => {
  for (var i = a > 1 ? void 0 : a ? y(t, o) : t, r = e.length - 1, h; r >= 0; r--)
    (h = e[r]) && (i = (a ? h(t, o, i) : h(i)) || i);
  return a && i && v(t, o, i), i;
};
let s = class extends f {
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
    super.connectedCallback(), u(this._bridgeHandle), requestAnimationFrame(() => b());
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
        name: "fullscreen",
        selector: { boolean: {} }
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
          @m3e-header-changed=${(o) => {
      o.stopPropagation(), this._config && this._emitConfig({ ...this._config, header: o.detail.value });
    }}
        ></m3e-popup-header-editor>
      </div>
    `;
  }
};
s.styles = p`.editor-stack{display:flex;flex-direction:column;gap:14px;min-height:min(480px,58dvh)}`;
n([
  d({ attribute: !1 })
], s.prototype, "hass", 2);
n([
  d({ attribute: !1 })
], s.prototype, "lovelace", 2);
n([
  l()
], s.prototype, "_config", 2);
s = n([
  C("m3e-popup-card-editor")
], s);
export {
  s as M3EPopupCardEditor
};
