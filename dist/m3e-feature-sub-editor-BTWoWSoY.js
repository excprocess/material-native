import { i as u, n as l, r as g, a as f, A as p, b as d, t as m } from "./index-DeMBeV4V.js";
var b = Object.defineProperty, v = Object.getOwnPropertyDescriptor, c = (e, s, a, o) => {
  for (var t = o > 1 ? void 0 : o ? v(s, a) : s, i = e.length - 1, r; i >= 0; i--)
    (r = e[i]) && (t = (o ? r(s, a, t) : r(t)) || t);
  return o && t && b(s, a, t), t;
};
let n = class extends f {
  constructor() {
    super(...arguments), this._mountedType = "", this._goBack = () => {
      this.dispatchEvent(new CustomEvent("go-back", { bubbles: !0, composed: !0 }));
    };
  }
  updated() {
    const e = this.config?.elementConfig, s = e?.type ?? "", a = typeof customElements < "u" && !!customElements.get("hui-sub-element-editor"), o = typeof customElements < "u" && !!customElements.get("hui-card-feature-editor");
    if (!a && !o && s && s !== this._mountedType && (this._mountedType = s, this._lastFeatureCfg = void 0, this._mountDirectCustomEditor(s, e)), this._customEditorEl) {
      const t = this._customEditorEl;
      t.hass = this.hass, t.lovelace = this.lovelace, t.context = this.context, this.context?.entity_id && this.hass?.states && (t.stateObj = this.hass.states[this.context.entity_id]), e && e !== this._lastFeatureCfg && (this._lastFeatureCfg = e, t.setConfig?.(e));
    }
  }
  async _mountDirectCustomEditor(e, s) {
    if (!e.startsWith("custom:") || typeof customElements > "u") return;
    const a = e.slice(7), o = customElements.get(a);
    if (o?.getConfigElement)
      try {
        const i = await o.getConfigElement();
        i.hass = this.hass, i.lovelace = this.lovelace, i.context = this.context, this.context?.entity_id && this.hass?.states && (i.stateObj = this.hass.states[this.context.entity_id]), this._lastFeatureCfg = s, i.setConfig?.(s), i.addEventListener("config-changed", (r) => {
          r.stopPropagation();
          const h = r.detail;
          this._emitConfigChanged(h?.config);
        }), this._customEditorEl = i;
      } catch {
        this._customEditorEl = void 0;
      }
  }
  _emitConfigChanged(e) {
    this.dispatchEvent(
      new CustomEvent("m3e-sub-changed", {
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
    const s = this.config.elementConfig, a = typeof customElements < "u" && !!customElements.get("hui-card-feature-editor"), o = this.context?.entity_id && this.hass.states ? this.hass.states[this.context.entity_id] : void 0;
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
                  .stateObj=${o}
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
