import { a as u, n as l, r as g, i as f, A as p, b as d, t as m } from "./index-8ItjXPFf.js";
var b = Object.defineProperty, v = Object.getOwnPropertyDescriptor, c = (e, s, a, i) => {
  for (var t = i > 1 ? void 0 : i ? v(s, a) : s, o = e.length - 1, r; o >= 0; o--)
    (r = e[o]) && (t = (i ? r(s, a, t) : r(t)) || t);
  return i && t && b(s, a, t), t;
};
let n = class extends f {
  constructor() {
    super(...arguments), this._mountedType = "", this._goBack = () => {
      this.dispatchEvent(new CustomEvent("go-back", { bubbles: !0, composed: !0 }));
    };
  }
  updated() {
    const e = this.config?.elementConfig, s = e?.type ?? "", a = typeof customElements < "u" && !!customElements.get("hui-sub-element-editor"), i = typeof customElements < "u" && !!customElements.get("hui-card-feature-editor");
    if (!a && !i && s && s !== this._mountedType && (this._mountedType = s, this._lastFeatureCfg = void 0, this._mountDirectCustomEditor(s, e)), this._customEditorEl) {
      const t = this._customEditorEl;
      t.hass = this.hass, t.lovelace = this.lovelace, t.context = this.context, this.context?.entity_id && this.hass?.states && (t.stateObj = this.hass.states[this.context.entity_id]), e && e !== this._lastFeatureCfg && (this._lastFeatureCfg = e, t.setConfig?.(e));
    }
  }
  async _mountDirectCustomEditor(e, s) {
    if (!e.startsWith("custom:") || typeof customElements > "u") return;
    const a = e.slice(7), i = customElements.get(a);
    if (i?.getConfigElement)
      try {
        const o = await i.getConfigElement();
        o.hass = this.hass, o.lovelace = this.lovelace, o.context = this.context, this.context?.entity_id && this.hass?.states && (o.stateObj = this.hass.states[this.context.entity_id]), this._lastFeatureCfg = s, o.setConfig?.(s), o.addEventListener("config-changed", (r) => {
          r.stopPropagation();
          const h = r.detail;
          this._emitConfigChanged(h?.config);
        }), this._customEditorEl = o;
      } catch {
        this._customEditorEl = void 0;
      }
  }
  _emitConfigChanged(e) {
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        bubbles: !0,
        composed: !0,
        detail: { config: e }
      })
    );
  }
  render() {
    if (!this.hass || !this.config) return p;
    if (typeof customElements < "u" && !!customElements.get("hui-sub-element-editor"))
      return d`
        <hui-sub-element-editor
          .hass=${this.hass}
          .lovelace=${this.lovelace}
          .config=${this.config}
          .context=${this.context}
          @go-back=${this._goBack}
          @config-changed=${(t) => {
        t.stopPropagation(), this._emitConfigChanged(t.detail?.config);
      }}
        ></hui-sub-element-editor>
      `;
    const s = this.config.elementConfig, a = typeof customElements < "u" && !!customElements.get("hui-card-feature-editor"), i = this.context?.entity_id && this.hass.states ? this.hass.states[this.context.entity_id] : void 0;
    return d`
      <div class="sub-editor-shell">
        <div class="sub-header">
          <button type="button" class="back-btn" @click=${this._goBack} aria-label="Back">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2Z"
              />
            </svg>
          </button>
          <span class="sub-title">Feature</span>
        </div>

        <div class="sub-body">
          ${a && s ? d`
                <hui-card-feature-editor
                  .hass=${this.hass}
                  .lovelace=${this.lovelace}
                  .context=${this.context}
                  .stateObj=${i}
                  .config=${s}
                  @config-changed=${(t) => {
      t.stopPropagation(), this._emitConfigChanged(t.detail?.config);
    }}
                ></hui-card-feature-editor>
              ` : this._customEditorEl ? d`${this._customEditorEl}` : d`
                  <div class="fallback-msg">
                    Editor visuale non disponibile per questa feature. Usa <strong>Show code editor</strong> per modificarla in YAML.
                  </div>
                `}
        </div>
      </div>
    `;
  }
};
n.styles = u`:host{display:block}.sub-editor-shell{display:flex;flex-direction:column;gap:12px}.sub-header{display:flex;align-items:center;gap:8px;padding-bottom:8px;border-bottom:1px solid var(--divider-color,rgba(128,128,128,0.2))}.back-btn{width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:var(--primary-text-color);display:grid;place-items:center;cursor:pointer;padding:0}.back-btn:hover{background:rgba(128,128,128,0.14)}.back-btn svg{width:22px;height:22px}.sub-title{font-size:16px;font-weight:500;color:var(--primary-text-color)}.fallback-msg{font-size:13px;color:var(--secondary-text-color);padding:12px 4px}`;
c([
  l({ attribute: !1 })
], n.prototype, "hass", 2);
c([
  l({ attribute: !1 })
], n.prototype, "lovelace", 2);
c([
  l({ attribute: !1 })
], n.prototype, "config", 2);
c([
  l({ attribute: !1 })
], n.prototype, "context", 2);
c([
  g()
], n.prototype, "_customEditorEl", 2);
n = c([
  m("m3e-feature-sub-editor")
], n);
