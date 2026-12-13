import { i as d, n as c, r as u, a as h, g as p, A as f, b as m, t as _ } from "./index-CfR2Z7UY.js";
var g = Object.defineProperty, b = Object.getOwnPropertyDescriptor, l = (e, t, s, a) => {
  for (var o = a > 1 ? void 0 : a ? b(t, s) : t, n = e.length - 1, r; n >= 0; n--)
    (r = e[n]) && (o = (a ? r(t, s, o) : r(o)) || o);
  return a && o && g(t, s, o), o;
};
let i = class extends h {
  constructor() {
    super(...arguments), this._onChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value,
        type: "custom:m3e-todo-card"
      };
      t.title || delete t.title, (!t.entities || t.entities.length === 0) && delete t.entities, t.entity || delete t.entity, this._config = t, this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: t },
          bubbles: !0,
          composed: !0
        })
      );
    }, this._computeLabel = (e) => (this._isIt ? {
      title: "Titolo card (opzionale)",
      entities: "Liste To-do (lascia vuoto per rilevamento automatico)",
      show_add_button: 'Mostra pulsante "+" per nuova attività'
    } : {
      title: "Card title (optional)",
      entities: "To-do lists (leave empty for auto-detection)",
      show_add_button: 'Show "+" button to add task'
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    this._config = {
      show_add_button: !0,
      ...e,
      type: "custom:m3e-todo-card"
    };
  }
  get _isIt() {
    return p(this.hass) === "it";
  }
  render() {
    if (!this.hass || !this._config) return f;
    const e = [
      {
        name: "title",
        selector: { text: {} }
      },
      {
        name: "entities",
        selector: { entity: { domain: ["todo"], multiple: !0 } }
      },
      {
        name: "show_add_button",
        selector: { boolean: {} }
      }
    ];
    return m`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${e}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onChanged}
        ></ha-form>
      </div>
    `;
  }
};
i.styles = d`.editor-root{display:flex;flex-direction:column;gap:12px}`;
l([
  c({ attribute: !1 })
], i.prototype, "hass", 2);
l([
  u()
], i.prototype, "_config", 2);
i = l([
  _("m3e-todo-card-editor")
], i);
export {
  i as M3ETodoCardEditor
};
