import { i as x, n as h, r as A, a as I, A as b, b as p, t as E } from "./index-DeMBeV4V.js";
const S = /* @__PURE__ */ new Set([
  "switch",
  "pill_text",
  "extended_pill"
]), $ = /* @__PURE__ */ new Set([
  "power",
  "power_circle",
  "morph_toggle",
  "switch"
]);
var T = Object.defineProperty, O = Object.getOwnPropertyDescriptor, d = (e, t, a, l) => {
  for (var n = l > 1 ? void 0 : l ? O(t, a) : t, o = e.length - 1, i; o >= 0; o--)
    (i = e[o]) && (n = (l ? i(t, a, n) : i(n)) || n);
  return l && n && T(t, a, n), n;
};
const v = [
  { value: "icon_transparent", labelIt: "Icona trasparente", labelEn: "Transparent icon" },
  { value: "power_circle", labelIt: "Cerchio Power (On/Off)", labelEn: "Power circle (On/Off)" },
  { value: "morph_toggle", labelIt: "Toggle morphing", labelEn: "Morphing toggle" },
  { value: "switch", labelIt: "Switch M3", labelEn: "M3 Switch" },
  { value: "filled_circle", labelIt: "Cerchio pieno", labelEn: "Filled circle" },
  { value: "outlined_circle", labelIt: "Cerchio con bordo", labelEn: "Outlined circle" },
  { value: "pill_text", labelIt: "Pillola testo", labelEn: "Text pill" },
  { value: "extended_pill", labelIt: "Pillola icona + testo", labelEn: "Extended pill" }
], f = [
  { value: "toggle", labelIt: "Attiva/Disattiva (toggle)", labelEn: "Toggle" },
  { value: "more-info", labelIt: "Dettagli (more-info)", labelEn: "More info" },
  { value: "navigate", labelIt: "Naviga (navigate)", labelEn: "Navigate" },
  { value: "url", labelIt: "Apri URL", labelEn: "Open URL" },
  { value: "perform-action", labelIt: "Esegui azione / servizio", labelEn: "Perform action" },
  { value: "assist", labelIt: "Assist", labelEn: "Assist" },
  { value: "card-action", labelIt: "Azione interna card", labelEn: "Card action" },
  { value: "none", labelIt: "Nessuna", labelEn: "None" }
];
let c = class extends I {
  constructor() {
    super(...arguments), this.fullscreen = !1, this.defaultActions = [], this.cardActionOptions = [], this._expandedIdx = null, this._onHeaderFormChanged = (e) => {
      e.stopPropagation();
      const t = this.value ?? {}, a = e.detail.value ?? {}, l = this.entityId || "", n = typeof a.title_entity == "string" ? a.title_entity.trim() : "", o = typeof a.subtitle_entity == "string" ? a.subtitle_entity.trim() : "", i = {
        ...t,
        format: a.format ?? t.format,
        title_mode: a.title_mode ?? t.title_mode,
        title: a.title,
        title_entity: n && n !== l ? n : void 0,
        title_attribute: typeof a.title_attribute == "string" ? a.title_attribute : t.title_attribute,
        title_template: typeof a.title_template == "string" ? a.title_template : t.title_template,
        hide_subtitle: !!a.hide_subtitle,
        subtitle_mode: a.subtitle_mode ?? t.subtitle_mode,
        subtitle: typeof a.subtitle == "string" ? a.subtitle : t.subtitle,
        subtitle_entity: o && o !== l ? o : void 0,
        subtitle_state_content: a.subtitle_state_content,
        subtitle_attribute: typeof a.subtitle_attribute == "string" ? a.subtitle_attribute : t.subtitle_attribute,
        subtitle_template: typeof a.subtitle_template == "string" ? a.subtitle_template : t.subtitle_template
      };
      i.title_mode !== "entity_name" && delete i.title, i.title_mode !== "attribute" && delete i.title_attribute, i.title_mode !== "template" && delete i.title_template, i.title_mode !== "entity_name" && i.title_mode !== "attribute" && delete i.title_entity, i.hide_subtitle ? (delete i.subtitle_mode, delete i.subtitle, delete i.subtitle_entity, delete i.subtitle_state_content, delete i.subtitle_attribute, delete i.subtitle_template) : (i.subtitle_mode !== "text" && delete i.subtitle, i.subtitle_mode !== "state_content" && delete i.subtitle_state_content, i.subtitle_mode !== "attribute" && delete i.subtitle_attribute, i.subtitle_mode !== "template" && delete i.subtitle_template, i.subtitle_mode !== "state_content" && i.subtitle_mode !== "attribute" && delete i.subtitle_entity), this._emit(i);
    }, this._computeHeaderLabel = (e) => {
      const t = this._isIt;
      return {
        format: t ? "Formato header" : "Header format",
        title_mode: t ? "Origine titolo" : "Title source",
        title_entity: t ? "Entità titolo (opzionale)" : "Title entity (optional)",
        title: t ? "Titolo / Nome entità" : "Title / Entity name",
        title_attribute: t ? "Attributo titolo" : "Title attribute",
        title_template: t ? "Template titolo (Jinja2)" : "Title template (Jinja2)",
        hide_subtitle: t ? "Nascondi sottotitolo" : "Hide subtitle",
        subtitle_mode: t ? "Origine sottotitolo" : "Subtitle source",
        subtitle_entity: t ? "Entità sottotitolo (opzionale)" : "Subtitle entity (optional)",
        subtitle_state_content: t ? "Contenuto stato / attributi" : "State / attribute content",
        subtitle_attribute: t ? "Attributo sottotitolo" : "Subtitle attribute",
        subtitle: t ? "Testo sottotitolo" : "Subtitle text",
        subtitle_template: t ? "Template sottotitolo (Jinja2)" : "Subtitle template (Jinja2)"
      }[e.name] ?? e.name;
    }, this._computeActionLabel = (e) => {
      const t = this._isIt;
      return {
        shape: t ? "Forma pulsante" : "Button shape",
        icon: t ? "Icona" : "Icon",
        label: t ? "Etichetta" : "Label",
        aria_label: t ? "Etichetta accessibilità" : "ARIA label",
        state_entity: t ? "Entità stato (on/off)" : "State entity (on/off)",
        tap_action_type: t ? "Azione tocco (tap)" : "Tap action",
        tap_entity: t ? "Entità azione" : "Action entity",
        tap_navigation_path: t ? "Percorso / #hash" : "Path / #hash",
        tap_url_path: "URL",
        tap_service: t ? "Servizio (dominio.azione)" : "Service (domain.action)",
        tap_service_entity: t ? "Entità target (opzionale)" : "Target entity (optional)",
        tap_card_action: t ? "Azione interna card" : "Card action",
        hold_action_type: t ? "Azione pressione lunga (hold)" : "Hold action",
        hold_entity: t ? "Entità azione (hold)" : "Action entity (hold)",
        hold_navigation_path: t ? "Percorso / #hash (hold)" : "Path / #hash (hold)",
        hold_url_path: "URL (hold)",
        hold_service: t ? "Servizio hold (dominio.azione)" : "Hold service (domain.action)",
        hold_service_entity: t ? "Entità target hold (opzionale)" : "Hold target entity (optional)",
        hold_card_action: t ? "Azione interna card (hold)" : "Card action (hold)"
      }[e.name] ?? e.name;
    };
  }
  get _isIt() {
    return String(this.hass?.language ?? "").toLowerCase().startsWith("it");
  }
  get _actions() {
    return this.value?.actions !== void 0 ? this.value.actions : this.defaultActions ?? [];
  }
  _effectiveTitleMode(e) {
    return e.title_mode ? e.title_mode : e.title_template?.trim() ? "template" : e.title_attribute?.trim() ? "attribute" : e.title !== void 0 ? "entity_name" : "auto";
  }
  _effectiveSubtitleMode(e) {
    return e.subtitle_mode ? e.subtitle_mode : e.subtitle_template?.trim() ? "template" : e.subtitle_attribute?.trim() ? "attribute" : e.subtitle_state_content ? "state_content" : e.subtitle?.trim() ? "text" : "auto";
  }
  _emit(e) {
    const t = { ...e };
    t.title === "" && delete t.title, t.subtitle === "" && delete t.subtitle, t.title_attribute === "" && delete t.title_attribute, t.subtitle_attribute === "" && delete t.subtitle_attribute, t.title_template === "" && delete t.title_template, t.subtitle_template === "" && delete t.subtitle_template, t.title_entity || delete t.title_entity, t.subtitle_entity || delete t.subtitle_entity, t.hide_subtitle || delete t.hide_subtitle, this.dispatchEvent(
      new CustomEvent("m3e-header-changed", {
        detail: { value: t },
        bubbles: !0,
        composed: !0
      })
    );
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
    const a = this._cloneActions(), l = e + t;
    l < 0 || l >= a.length || ([a[e], a[l]] = [a[l], a[e]], this._expandedIdx = l, this._updateActions(a));
  }
  _resetDefaults() {
    const e = { ...this.value ?? {} };
    delete e.actions, this._expandedIdx = null, this._emit(e);
  }
  _actionToFormRow(e) {
    const t = e.tap_action ?? { action: "none" }, a = e.hold_action ?? { action: "none" }, l = t.target ?? {}, n = a.target ?? {}, o = (i) => {
      const s = String(i ?? "none");
      return s === "call-service" ? "perform-action" : s;
    };
    return {
      shape: e.shape,
      icon: e.icon ?? "",
      label: e.label ?? "",
      aria_label: e.aria_label ?? "",
      state_entity: e.state_entity ?? "",
      tap_action_type: o(t.action),
      tap_entity: String(t.entity ?? ""),
      tap_navigation_path: String(t.navigation_path ?? ""),
      tap_url_path: String(t.url_path ?? ""),
      tap_service: String(t.perform_action ?? t.service ?? ""),
      tap_service_entity: typeof l.entity_id == "string" ? l.entity_id : "",
      tap_card_action: String(t.card_action ?? ""),
      hold_action_type: o(a.action),
      hold_entity: String(a.entity ?? ""),
      hold_navigation_path: String(a.navigation_path ?? ""),
      hold_url_path: String(a.url_path ?? ""),
      hold_service: String(a.perform_action ?? a.service ?? ""),
      hold_service_entity: typeof n.entity_id == "string" ? n.entity_id : "",
      hold_card_action: String(a.card_action ?? "")
    };
  }
  _buildActionObject(e, t, a, l, n, o, i, s) {
    if (e === "card-action")
      return { action: "card-action", card_action: i };
    if (e === "none" || e === "assist")
      return { action: e };
    if (e === "navigate")
      return { action: "navigate", navigation_path: a };
    if (e === "url")
      return { action: "url", url_path: l };
    if (e === "perform-action") {
      const r = {
        ...s?.action === "perform-action" || s?.action === "call-service" ? s : {},
        action: "perform-action",
        perform_action: n
      };
      return delete r.service, o ? r.target = { ...r.target, entity_id: o } : delete r.target, r;
    }
    return t ? { action: e, entity: t } : { action: e };
  }
  _onActionFormChanged(e, t) {
    const a = this._actions[e];
    if (!a) return;
    const l = t.hold_action_type && t.hold_action_type !== "none" ? this._buildActionObject(
      t.hold_action_type,
      t.hold_entity,
      t.hold_navigation_path,
      t.hold_url_path,
      t.hold_service,
      t.hold_service_entity,
      t.hold_card_action,
      a.hold_action
    ) : void 0, n = {
      ...a,
      shape: t.shape,
      icon: t.icon || void 0,
      label: t.label || void 0,
      aria_label: t.aria_label || void 0,
      state_entity: t.state_entity || void 0,
      tap_action: this._buildActionObject(
        t.tap_action_type,
        t.tap_entity,
        t.tap_navigation_path,
        t.tap_url_path,
        t.tap_service,
        t.tap_service_entity,
        t.tap_card_action,
        a.tap_action
      ),
      hold_action: l
    }, o = this._actions.map(
      (i, s) => s === e ? n : {
        ...i,
        tap_action: i.tap_action ? { ...i.tap_action } : { action: "none" },
        hold_action: i.hold_action ? { ...i.hold_action } : void 0
      }
    );
    this._updateActions(o);
  }
  _buildActionSchema(e) {
    const t = this._isIt, a = e.shape === "pill_text" || e.shape === "extended_pill", l = $.has(e.shape), n = [
      {
        name: "shape",
        selector: {
          select: {
            mode: "dropdown",
            options: v.map((i) => ({
              value: i.value,
              label: t ? i.labelIt : i.labelEn
            }))
          }
        }
      },
      {
        name: "icon",
        selector: { icon: {} }
      }
    ];
    a && n.push({ name: "label", selector: { text: {} } }), l && n.push({ name: "state_entity", selector: { entity: {} } });
    const o = (i, s) => {
      s === "card-action" ? this.cardActionOptions.length > 0 ? n.push({
        name: `${i}_card_action`,
        selector: {
          select: {
            mode: "dropdown",
            options: this.cardActionOptions.map((r) => ({ value: r.value, label: r.label }))
          }
        }
      }) : n.push({ name: `${i}_card_action`, selector: { text: {} } }) : s === "navigate" ? n.push({ name: `${i}_navigation_path`, selector: { navigation: {} } }) : s === "url" ? n.push({ name: `${i}_url_path`, selector: { text: { type: "url" } } }) : s === "perform-action" ? n.push(
        { name: `${i}_service`, selector: { text: {} } },
        { name: `${i}_service_entity`, selector: { entity: {} } }
      ) : (s === "toggle" || s === "more-info") && n.push({ name: `${i}_entity`, selector: { entity: {} } });
    };
    return n.push({
      name: "tap_action_type",
      selector: {
        select: {
          mode: "dropdown",
          options: f.map((i) => ({
            value: i.value,
            label: t ? i.labelIt : i.labelEn
          }))
        }
      }
    }), o("tap", e.tap_action_type), n.push({
      name: "hold_action_type",
      selector: {
        select: {
          mode: "dropdown",
          options: f.map((i) => ({
            value: i.value,
            label: t ? i.labelIt : i.labelEn
          }))
        }
      }
    }), o("hold", e.hold_action_type), n;
  }
  _buildHeaderSchema(e) {
    const t = this._isIt, a = this._effectiveTitleMode(e), l = this._effectiveSubtitleMode(e), n = e.title_entity || this.entityId || "", o = e.subtitle_entity || this.entityId || "", i = [
      {
        name: "format",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "small", label: t ? "Small (64px — × a sinistra)" : "Small (64px — × left)" },
              {
                value: "large",
                label: t ? "Large (152px — richiede fullscreen)" : "Large (152px — requires fullscreen)"
              },
              {
                value: "fullscreen_tonal",
                label: t ? "Fullscreen Tonale (152px — freccia ←)" : "Fullscreen Tonal (152px — arrow ←)"
              }
            ]
          }
        }
      },
      {
        name: "title_mode",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: t ? "Automatico (card)" : "Automatic (card)" },
              { value: "entity_name", label: t ? "Nome entità / testo" : "Entity name / text" },
              { value: "attribute", label: t ? "Attributo entità" : "Entity attribute" },
              { value: "template", label: "Template (Jinja2)" }
            ]
          }
        }
      }
    ];
    a === "entity_name" ? i.push(
      { name: "title_entity", selector: { entity: {} } },
      {
        name: "title",
        selector: { entity_name: {} },
        context: { entity: "title_entity" }
      }
    ) : a === "attribute" ? i.push(
      { name: "title_entity", selector: { entity: {} } },
      {
        name: "title_attribute",
        selector: { attribute: { entity_id: n } }
      }
    ) : a === "template" && i.push({ name: "title_template", selector: { template: {} } }), i.push({ name: "hide_subtitle", selector: { boolean: {} } }), e.hide_subtitle || (i.push({
      name: "subtitle_mode",
      selector: {
        select: {
          mode: "dropdown",
          options: [
            { value: "auto", label: t ? "Automatico (card)" : "Automatic (card)" },
            {
              value: "state_content",
              label: t ? "Contenuto stato / attributi" : "State / attribute content"
            },
            { value: "attribute", label: t ? "Attributo entità" : "Entity attribute" },
            { value: "text", label: t ? "Testo libero" : "Custom text" },
            { value: "template", label: "Template (Jinja2)" }
          ]
        }
      }
    }), l === "state_content" ? i.push(
      { name: "subtitle_entity", selector: { entity: {} } },
      {
        name: "subtitle_state_content",
        selector: { ui_state_content: { allow_name: !1 } },
        context: { filter_entity: "subtitle_entity" }
      }
    ) : l === "attribute" ? i.push(
      { name: "subtitle_entity", selector: { entity: {} } },
      {
        name: "subtitle_attribute",
        selector: { attribute: { entity_id: o } }
      }
    ) : l === "text" ? i.push({ name: "subtitle", selector: { text: {} } }) : l === "template" && i.push({ name: "subtitle_template", selector: { template: {} } }));
    const s = {
      format: e.format ?? "small",
      title_mode: a,
      title_entity: n,
      title: e.title,
      title_attribute: e.title_attribute ?? "",
      title_template: e.title_template ?? "",
      hide_subtitle: !!e.hide_subtitle,
      subtitle_mode: l,
      subtitle_entity: o,
      subtitle_state_content: e.subtitle_state_content,
      subtitle_attribute: e.subtitle_attribute ?? "",
      subtitle: e.subtitle ?? "",
      subtitle_template: e.subtitle_template ?? ""
    };
    return { schema: i, data: s };
  }
  render() {
    const e = this._isIt, t = this.value ?? {}, a = t.format ?? "small", l = this._actions, n = l.filter((r) => S.has(r.shape)).length, o = (!this.fullscreen || a === "small") && (l.length > 3 || n > 0 && l.length > 2), { schema: i, data: s } = this._buildHeaderSchema(t);
    return p`
      <ha-expansion-panel
        outlined
        .header=${e ? "Header Pop-up" : "Popup Header"}
        @value-changed=${(r) => r.stopPropagation()}
      >
        <ha-icon slot="leading-icon" icon="mdi:page-layout-header"></ha-icon>
        <div class="panel-body">
          <ha-form
            .hass=${this.hass}
            .data=${s}
            .schema=${i}
            .computeLabel=${this._computeHeaderLabel}
            @value-changed=${this._onHeaderFormChanged}
          ></ha-form>

          ${!this.fullscreen && a !== "small" ? p`<p class="hint">
                ${e ? 'Attiva "Apri popup a schermo intero" per usare questo formato. In modale/sheet viene usato "small".' : 'Enable "Open popup fullscreen" to use this format. Falls back to "small" otherwise.'}
              </p>` : b}

          <div class="actions-header">
            <span class="section-label">
              ${e ? `Pulsanti header (${l.length})` : `Header buttons (${l.length})`}
            </span>
            <div class="actions-toolbar">
              ${this.value?.actions !== void 0 && this.defaultActions.length > 0 ? p`
                    <ha-button @click=${() => this._resetDefaults()}>
                      ${e ? "Ripristina predefiniti" : "Reset defaults"}
                    </ha-button>
                  ` : b}
              <ha-button @click=${() => this._addAction()}>
                <ha-icon slot="icon" icon="mdi:plus"></ha-icon>
                ${e ? "Aggiungi" : "Add"}
              </ha-button>
            </div>
          </div>

          ${o ? p`<p class="hint">
                ${e ? 'Su header "small" si consigliano max 3 pulsanti compatti o 2 larghi (switch/pillola).' : 'On "small" header, use max 3 compact icons or 2 wide buttons (switch/pill).'}
              </p>` : b}

          ${l.length === 0 ? p`<p class="hint">
                ${e ? "Nessun pulsante configurato." : "No buttons configured."}
              </p>` : p`
                <div class="actions-list">
                  ${l.map((r, u) => {
      const m = this._actionToFormRow(r), y = v.find((_) => _.value === r.shape)?.[e ? "labelIt" : "labelEn"] ?? r.shape, g = r.label || y;
      return p`
                      <ha-expansion-panel
                        outlined
                        .expanded=${this._expandedIdx === u}
                        .header=${g}
                        @expanded-changed=${(_) => {
        _.stopPropagation(), this._expandedIdx = _.detail.value ? u : this._expandedIdx === u ? null : this._expandedIdx;
      }}
                      >
                        <ha-icon
                          slot="leading-icon"
                          icon=${r.icon || "mdi:gesture-tap-button"}
                        ></ha-icon>
                        <div slot="icons" class="row-controls" @click=${(_) => _.stopPropagation()}>
                          <ha-icon-button
                            .disabled=${u === 0}
                            .label=${e ? "Sposta su" : "Move up"}
                            @click=${() => this._moveAction(u, -1)}
                          >
                            <ha-icon icon="mdi:chevron-up"></ha-icon>
                          </ha-icon-button>
                          <ha-icon-button
                            .disabled=${u === l.length - 1}
                            .label=${e ? "Sposta giù" : "Move down"}
                            @click=${() => this._moveAction(u, 1)}
                          >
                            <ha-icon icon="mdi:chevron-down"></ha-icon>
                          </ha-icon-button>
                          <ha-icon-button
                            .label=${e ? "Rimuovi" : "Remove"}
                            @click=${() => this._removeAction(u)}
                          >
                            <ha-icon icon="mdi:delete-outline"></ha-icon>
                          </ha-icon-button>
                        </div>
                        <div class="action-body">
                          <ha-form
                            .hass=${this.hass}
                            .data=${m}
                            .schema=${this._buildActionSchema(m)}
                            .computeLabel=${this._computeActionLabel}
                            @value-changed=${(_) => {
        _.stopPropagation(), this._onActionFormChanged(u, _.detail.value);
      }}
                          ></ha-form>
                        </div>
                      </ha-expansion-panel>
                    `;
    })}
                </div>
              `}
        </div>
      </ha-expansion-panel>
    `;
  }
};
c.styles = x`:host{display:block}.panel-body{padding:12px 16px 16px;display:flex;flex-direction:column;gap:14px}.actions-header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding-top:4px;border-top:1px solid var(--divider-color,rgba(255,255,255,0.12))}.section-label{font-size:13px;font-weight:500;color:var(--secondary-text-color)}.actions-toolbar{display:flex;align-items:center;gap:4px}.actions-list{display:flex;flex-direction:column;gap:8px}.action-body{padding:8px 16px 16px}.row-controls{display:flex;align-items:center}.hint{margin:0;font-size:12px;line-height:16px;color:var(--secondary-text-color)}`;
d([
  h({ attribute: !1 })
], c.prototype, "hass", 2);
d([
  h({ attribute: !1 })
], c.prototype, "value", 2);
d([
  h({ type: Boolean })
], c.prototype, "fullscreen", 2);
d([
  h({ type: String })
], c.prototype, "entityId", 2);
d([
  h({ attribute: !1 })
], c.prototype, "defaultActions", 2);
d([
  h({ attribute: !1 })
], c.prototype, "cardActionOptions", 2);
d([
  A()
], c.prototype, "_expandedIdx", 2);
c = d([
  E("m3e-popup-header-editor")
], c);
