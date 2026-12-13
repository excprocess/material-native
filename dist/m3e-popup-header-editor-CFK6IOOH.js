import { a as m, n as v, r as f, i as _, A as d, b as s, t as x } from "./index-8ItjXPFf.js";
const $ = /* @__PURE__ */ new Set([
  "switch",
  "pill_text",
  "extended_pill"
]), y = /* @__PURE__ */ new Set([
  "power_circle",
  "morph_toggle",
  "switch"
]);
var A = Object.defineProperty, w = Object.getOwnPropertyDescriptor, u = (e, t, i, n) => {
  for (var l = n > 1 ? void 0 : n ? w(t, i) : t, o = e.length - 1, c; o >= 0; o--)
    (c = e[o]) && (l = (n ? c(t, i, l) : c(l)) || l);
  return n && l && A(t, i, l), l;
};
const b = [
  { value: "icon_transparent", labelIt: "Icona trasparente", labelEn: "Transparent icon" },
  { value: "power_circle", labelIt: "Cerchio Power (On/Off)", labelEn: "Power circle (On/Off)" },
  { value: "morph_toggle", labelIt: "Toggle morphing", labelEn: "Morphing toggle" },
  { value: "switch", labelIt: "Switch M3", labelEn: "M3 Switch" },
  { value: "filled_circle", labelIt: "Cerchio pieno", labelEn: "Filled circle" },
  { value: "outlined_circle", labelIt: "Cerchio con bordo", labelEn: "Outlined circle" },
  { value: "pill_text", labelIt: "Pillola testo", labelEn: "Text pill" },
  { value: "extended_pill", labelIt: "Pillola icona + testo", labelEn: "Extended pill" }
], g = [
  { value: "toggle", labelIt: "Attiva/Disattiva (toggle)", labelEn: "Toggle" },
  { value: "more-info", labelIt: "Dettagli (more-info)", labelEn: "More info" },
  { value: "navigate", labelIt: "Naviga (navigate)", labelEn: "Navigate" },
  { value: "url", labelIt: "Apri URL", labelEn: "Open URL" },
  { value: "perform-action", labelIt: "Esegui azione / servizio", labelEn: "Perform action" },
  { value: "assist", labelIt: "Assist", labelEn: "Assist" },
  { value: "card-action", labelIt: "Azione interna card", labelEn: "Card action" },
  { value: "none", labelIt: "Nessuna", labelEn: "None" }
];
let p = class extends _ {
  constructor() {
    super(...arguments), this.fullscreen = !1, this.defaultActions = [], this.cardActionOptions = [], this._open = !1, this._expandedIdx = null;
  }
  get _isIt() {
    return String(this.hass?.language ?? "").toLowerCase().startsWith("it");
  }
  get _actions() {
    return this.value?.actions !== void 0 ? this.value.actions : this.defaultActions ?? [];
  }
  _emit(e) {
    const t = { ...e };
    t.title === "" && delete t.title, t.subtitle === "" && delete t.subtitle, t.hide_subtitle || delete t.hide_subtitle, this.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: t },
        bubbles: !0,
        composed: !0
      })
    );
  }
  _updateField(e, t) {
    this._emit({ ...this.value ?? {}, [e]: t });
  }
  _updateActions(e) {
    this._emit({ ...this.value ?? {}, actions: e });
  }
  _cloneActions() {
    return this._actions.map((e) => ({
      ...e,
      tap_action: e.tap_action ? { ...e.tap_action } : { action: "none" },
      hold_action: e.hold_action ? { ...e.hold_action } : void 0
    }));
  }
  _addAction() {
    const e = this._cloneActions();
    e.push({
      shape: "icon_transparent",
      icon: "mdi:star-outline",
      tap_action: { action: "toggle" }
    }), this._expandedIdx = e.length - 1, this._updateActions(e);
  }
  _removeAction(e) {
    const t = this._cloneActions();
    t.splice(e, 1), this._expandedIdx === e ? this._expandedIdx = null : this._expandedIdx !== null && this._expandedIdx > e && (this._expandedIdx -= 1), this._updateActions(t);
  }
  _moveAction(e, t) {
    const i = this._cloneActions(), n = e + t;
    n < 0 || n >= i.length || ([i[e], i[n]] = [i[n], i[e]], this._expandedIdx = n, this._updateActions(i));
  }
  _resetDefaults() {
    const e = { ...this.value ?? {} };
    delete e.actions, this._expandedIdx = null, this._emit(e);
  }
  _patchAction(e, t) {
    const i = this._cloneActions();
    i[e] = { ...i[e], ...t }, this._updateActions(i);
  }
  _renderActionTargetFields(e, t, i) {
    const n = String(e.action ?? "none");
    if (n === "none" || n === "assist") return d;
    if (n === "card-action") {
      const l = String(e.card_action ?? "");
      return this.cardActionOptions.length > 0 ? s`
          <label class="field">
            <span>${i ? "Azione interna" : "Card action"}</span>
            <select
              .value=${l}
              @change=${(o) => t({ action: "card-action", card_action: o.target.value })}
            >
              <option value="">${i ? "Seleziona…" : "Select…"}</option>
              ${this.cardActionOptions.map(
        (o) => s`<option value=${o.value} ?selected=${l === o.value}>${o.label}</option>`
      )}
            </select>
          </label>
        ` : s`
        <label class="field">
          <span>${i ? "ID azione card" : "Card action ID"}</span>
          <input
            type="text"
            .value=${l}
            @change=${(o) => t({ action: "card-action", card_action: o.target.value })}
          />
        </label>
      `;
    }
    if (n === "navigate")
      return s`
        <label class="field">
          <span>${i ? "Percorso / #hash" : "Path / #hash"}</span>
          <input
            type="text"
            placeholder="/lovelace/home"
            .value=${String(e.navigation_path ?? "")}
            @change=${(l) => t({ ...e, navigation_path: l.target.value })}
          />
        </label>
      `;
    if (n === "url")
      return s`
        <label class="field">
          <span>URL</span>
          <input
            type="url"
            placeholder="https://..."
            .value=${String(e.url_path ?? "")}
            @change=${(l) => t({ ...e, url_path: l.target.value })}
          />
        </label>
      `;
    if (n === "perform-action" || n === "call-service") {
      const l = e.target ?? {};
      return s`
        <label class="field">
          <span>${i ? "Servizio (dominio.azione)" : "Service (domain.action)"}</span>
          <input
            type="text"
            placeholder="light.toggle"
            .value=${String(e.perform_action ?? e.service ?? "")}
            @change=${(o) => t({
        ...e,
        action: "perform-action",
        perform_action: o.target.value
      })}
          />
        </label>
        <div class="field">
          <span>${i ? "Entità target (opzionale)" : "Target entity (optional)"}</span>
          <ha-entity-picker
            .hass=${this.hass}
            .value=${typeof l.entity_id == "string" ? l.entity_id : ""}
            allow-custom-entity
            @value-changed=${(o) => t({
        ...e,
        target: o.detail.value ? { ...l, entity_id: o.detail.value } : void 0
      })}
          ></ha-entity-picker>
        </div>
      `;
    }
    return s`
      <div class="field">
        <span>${i ? "Entità (opzionale, default card)" : "Entity (optional, defaults to card)"}</span>
        <ha-entity-picker
          .hass=${this.hass}
          .value=${String(e.entity ?? "")}
          allow-custom-entity
          @value-changed=${(l) => t({ ...e, entity: l.detail.value || void 0 })}
        ></ha-entity-picker>
      </div>
    `;
  }
  _renderActionEditor(e, t) {
    const i = this._isIt, n = this._expandedIdx === t, l = y.has(e.shape), o = b.find((a) => a.value === e.shape)?.[i ? "labelIt" : "labelEn"] ?? e.shape, c = e.tap_action ?? { action: "none" }, r = e.hold_action ?? { action: "none" };
    return s`
      <div class="action-item">
        <div class="action-summary" @click=${() => this._expandedIdx = n ? null : t}>
          <ha-icon class="sum-icon" .icon=${e.icon || "mdi:circle-outline"}></ha-icon>
          <div class="sum-text">
            <span class="sum-title">${e.label || o}</span>
            <span class="sum-sub">${o} · ${String(c.action ?? "none")}</span>
          </div>
          <button
            type="button"
            class="mini-btn"
            aria-label="Up"
            ?disabled=${t === 0}
            @click=${(a) => {
      a.stopPropagation(), this._moveAction(t, -1);
    }}
          >
            <ha-icon icon="mdi:chevron-up"></ha-icon>
          </button>
          <button
            type="button"
            class="mini-btn"
            aria-label="Down"
            ?disabled=${t === this._actions.length - 1}
            @click=${(a) => {
      a.stopPropagation(), this._moveAction(t, 1);
    }}
          >
            <ha-icon icon="mdi:chevron-down"></ha-icon>
          </button>
          <button
            type="button"
            class="mini-btn danger"
            aria-label="Delete"
            @click=${(a) => {
      a.stopPropagation(), this._removeAction(t);
    }}
          >
            <ha-icon icon="mdi:delete-outline"></ha-icon>
          </button>
        </div>

        ${n ? s`
              <div class="action-body">
                <label class="field">
                  <span>${i ? "Forma pulsante" : "Button shape"}</span>
                  <select
                    .value=${e.shape}
                    @change=${(a) => this._patchAction(t, {
      shape: a.target.value
    })}
                  >
                    ${b.map(
      (a) => s`<option value=${a.value} ?selected=${e.shape === a.value}>
                          ${i ? a.labelIt : a.labelEn}
                        </option>`
    )}
                  </select>
                </label>

                <div class="row-2">
                  <div class="field">
                    <span>${i ? "Icona" : "Icon"}</span>
                    <ha-icon-picker
                      .hass=${this.hass}
                      .value=${e.icon ?? ""}
                      @value-changed=${(a) => this._patchAction(t, { icon: a.detail.value || void 0 })}
                    ></ha-icon-picker>
                  </div>
                  <label class="field">
                    <span>${i ? "Etichetta" : "Label"}</span>
                    <input
                      type="text"
                      .value=${e.label ?? ""}
                      @change=${(a) => this._patchAction(t, {
      label: a.target.value || void 0
    })}
                    />
                  </label>
                </div>

                ${l ? s`
                      <div class="field">
                        <span>${i ? "Entità stato (opzionale)" : "State entity (optional)"}</span>
                        <ha-entity-picker
                          .hass=${this.hass}
                          .value=${e.state_entity ?? ""}
                          allow-custom-entity
                          @value-changed=${(a) => this._patchAction(t, { state_entity: a.detail.value || void 0 })}
                        ></ha-entity-picker>
                      </div>
                    ` : d}

                <label class="field">
                  <span>${i ? "Azione al tocco" : "Tap action"}</span>
                  <select
                    .value=${String(c.action ?? "none")}
                    @change=${(a) => {
      const h = a.target.value;
      this._patchAction(t, {
        tap_action: h === "card-action" ? { action: "card-action", card_action: "" } : { action: h }
      });
    }}
                  >
                    ${g.map(
      (a) => s`<option
                          value=${a.value}
                          ?selected=${String(c.action ?? "none") === a.value}
                        >
                          ${i ? a.labelIt : a.labelEn}
                        </option>`
    )}
                  </select>
                </label>
                ${this._renderActionTargetFields(
      c,
      (a) => this._patchAction(t, { tap_action: a }),
      i
    )}

                <label class="field">
                  <span>${i ? "Azione pressione lunga" : "Hold action"}</span>
                  <select
                    .value=${String(r.action ?? "none")}
                    @change=${(a) => {
      const h = a.target.value;
      this._patchAction(t, {
        hold_action: h === "none" ? void 0 : h === "card-action" ? { action: "card-action", card_action: "" } : { action: h }
      });
    }}
                  >
                    ${g.map(
      (a) => s`<option
                          value=${a.value}
                          ?selected=${String(r.action ?? "none") === a.value}
                        >
                          ${i ? a.labelIt : a.labelEn}
                        </option>`
    )}
                  </select>
                </label>
                ${this._renderActionTargetFields(
      r,
      (a) => this._patchAction(t, { hold_action: a }),
      i
    )}
              </div>
            ` : d}
      </div>
    `;
  }
  render() {
    const e = this._isIt, t = this.value?.format ?? "small", i = this.fullscreen ? t : "small", n = this.value?.actions !== void 0, l = this._actions, o = l.filter((r) => $.has(r.shape)).length, c = i === "small" ? l.length > 3 || o > 2 || o > 0 && l.length > 2 : l.length > 3;
    return s`
      <div class="section">
        <button type="button" class="section-toggle" @click=${() => this._open = !this._open}>
          <ha-icon icon="mdi:page-layout-header"></ha-icon>
          <span class="section-title">${e ? "Header popup" : "Popup header"}</span>
          <ha-icon .icon=${this._open ? "mdi:chevron-up" : "mdi:chevron-down"}></ha-icon>
        </button>

        ${this._open ? s`
              <div class="section-body">
                <label class="field">
                  <span>${e ? "Formato header" : "Header format"}</span>
                  <select
                    .value=${t}
                    @change=${(r) => this._updateField(
      "format",
      r.target.value
    )}
                  >
                    <option value="small" ?selected=${t === "small"}>
                      Small (64px)
                    </option>
                    <option value="large" ?selected=${t === "large"}>
                      Large (152px · Fullscreen)
                    </option>
                    <option value="fullscreen_tonal" ?selected=${t === "fullscreen_tonal"}>
                      Fullscreen Tonal (← + Collapse)
                    </option>
                  </select>
                </label>

                ${!this.fullscreen && t !== "small" ? s`
                      <div class="banner info">
                        ${e ? "Fullscreen disattivo: verrà mostrato temporaneamente Small (× a sinistra). Il valore salvato resta conservato." : "Fullscreen is off: visually falling back to Small (× left). Your saved format is preserved."}
                      </div>
                    ` : d}

                <div class="row-2">
                  <label class="field">
                    <span>${e ? "Titolo personalizzato" : "Custom title"}</span>
                    <input
                      type="text"
                      placeholder=${e ? "Automatico" : "Auto"}
                      .value=${this.value?.title ?? ""}
                      @change=${(r) => this._updateField("title", r.target.value)}
                    />
                  </label>
                  <label class="field">
                    <span>${e ? "Sottotitolo personalizzato" : "Custom subtitle"}</span>
                    <input
                      type="text"
                      placeholder=${e ? "Automatico" : "Auto"}
                      .value=${this.value?.subtitle ?? ""}
                      @change=${(r) => this._updateField("subtitle", r.target.value)}
                    />
                  </label>
                </div>

                <label class="toggle-row">
                  <span>${e ? "Nascondi sottotitolo" : "Hide subtitle"}</span>
                  <input
                    type="checkbox"
                    .checked=${!!this.value?.hide_subtitle}
                    @change=${(r) => this._updateField("hide_subtitle", r.target.checked)}
                  />
                </label>

                <div class="actions-header">
                  <span>
                    ${e ? "Pulsanti header" : "Header buttons"}
                    ${n ? d : s`<em class="default-tag">${e ? "(predefiniti)" : "(defaults)"}</em>`}
                  </span>
                  ${n ? s`
                        <button type="button" class="link-btn" @click=${() => this._resetDefaults()}>
                          ${e ? "Ripristina" : "Reset"}
                        </button>
                      ` : d}
                </div>

                ${c ? s`
                      <div class="banner warn">
                        ${i === "small" ? e ? "Spazio ridotto su Small: consigliati max 3 pulsanti compatti o max 2 pulsanti larghi." : "Tight space on Small: recommend max 3 compact buttons or max 2 wide buttons." : e ? "Consigliati max 3 pulsanti nell’header." : "Recommend max 3 buttons in the header."}
                      </div>
                    ` : d}

                <div class="actions-list">
                  ${l.map((r, a) => this._renderActionEditor(r, a))}
                </div>

                <button type="button" class="add-btn" @click=${() => this._addAction()}>
                  <ha-icon icon="mdi:plus"></ha-icon>
                  <span>${e ? "Aggiungi pulsante" : "Add button"}</span>
                </button>
              </div>
            ` : d}
      </div>
    `;
  }
};
p.styles = m`:host{display:block;margin-top:12px}.section{border:1px solid var(--divider-color,rgba(255,255,255,0.14));border-radius:16px;overflow:hidden;background:var(--card-background-color,transparent)}.section-toggle{width:100%;display:flex;align-items:center;gap:10px;padding:12px 14px;border:0;background:transparent;color:var(--primary-text-color,#e3e2e6);font-size:14px;font-weight:500;cursor:pointer;text-align:left}.section-title{flex:1 1 auto}.section-body{padding:0 14px 14px;display:flex;flex-direction:column;gap:12px}.row-2{display:grid;grid-template-columns:1fr 1fr;gap:8px}.field{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--secondary-text-color,#b0b3be)}.field input,.field select{padding:8px 10px;border-radius:10px;border:1px solid var(--divider-color,rgba(255,255,255,0.18));background:var(--input-fill-color,rgba(255,255,255,0.05));color:var(--primary-text-color,#e3e2e6);font-size:13px;font-family:inherit}.toggle-row{display:flex;align-items:center;justify-content:space-between;font-size:13px;color:var(--primary-text-color,#e3e2e6)}.banner{padding:8px 10px;border-radius:10px;font-size:12px;line-height:16px}.banner.info{background:color-mix(in srgb,var(--primary-color,#6b8cff) 14%,transparent);color:var(--primary-text-color,#e3e2e6)}.banner.warn{background:color-mix(in srgb,var(--warning-color,#ffb300) 18%,transparent);color:var(--primary-text-color,#e3e2e6)}.actions-header{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;font-weight:500;color:var(--primary-text-color,#e3e2e6)}.default-tag{font-style:normal;font-weight:400;color:var(--secondary-text-color,#b0b3be);margin-left:4px}.link-btn{border:0;background:transparent;color:var(--primary-color,#6b8cff);font-size:12px;cursor:pointer}.actions-list{display:flex;flex-direction:column;gap:8px}.action-item{border:1px solid var(--divider-color,rgba(255,255,255,0.12));border-radius:12px;overflow:hidden}.action-summary{display:flex;align-items:center;gap:8px;padding:8px 10px;cursor:pointer}.sum-icon{--mdc-icon-size:20px;color:var(--secondary-text-color,#b0b3be)}.sum-text{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}.sum-title{font-size:13px;font-weight:500;color:var(--primary-text-color,#e3e2e6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sum-sub{font-size:11px;color:var(--secondary-text-color,#b0b3be)}.mini-btn{width:28px;height:28px;border:0;border-radius:50%;background:transparent;color:var(--secondary-text-color,#b0b3be);display:grid;place-items:center;cursor:pointer}.mini-btn:disabled{opacity:0.35;cursor:default}.mini-btn.danger{color:var(--error-color,#ff6b6b)}.mini-btn ha-icon{--mdc-icon-size:18px}.action-body{padding:10px;border-top:1px solid var(--divider-color,rgba(255,255,255,0.1));display:flex;flex-direction:column;gap:10px}.add-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:8px 14px;border-radius:9999px;border:1px dashed var(--divider-color,rgba(255,255,255,0.28));background:transparent;color:var(--primary-text-color,#e3e2e6);font-size:13px;cursor:pointer}`;
u([
  v({ attribute: !1 })
], p.prototype, "hass", 2);
u([
  v({ attribute: !1 })
], p.prototype, "value", 2);
u([
  v({ type: Boolean })
], p.prototype, "fullscreen", 2);
u([
  v({ attribute: !1 })
], p.prototype, "defaultActions", 2);
u([
  v({ attribute: !1 })
], p.prototype, "cardActionOptions", 2);
u([
  f()
], p.prototype, "_open", 2);
u([
  f()
], p.prototype, "_expandedIdx", 2);
p = u([
  x("m3e-popup-header-editor")
], p);
