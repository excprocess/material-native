import { i as r, n as m, r as _, a as d, g as u, A as p, b as h, t as g } from "./index-RbkhE5IP.js";
var v = Object.defineProperty, f = Object.getOwnPropertyDescriptor, l = (e, t, a, n) => {
  for (var i = n > 1 ? void 0 : n ? f(t, a) : t, o = e.length - 1, c; o >= 0; o--)
    (c = e[o]) && (i = (n ? c(t, a, i) : c(i)) || i);
  return n && i && v(t, a, i), i;
};
let s = class extends d {
  constructor() {
    super(...arguments), this._onChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      };
      t.entity || delete t.entity, (!t.entities || t.entities.length === 0) && delete t.entities, t.name || delete t.name, t.icon || delete t.icon, t.custom_action_label || delete t.custom_action_label, t.custom_action_icon || delete t.custom_action_icon, t.custom_action_entity || delete t.custom_action_entity, t.custom_action_service || delete t.custom_action_service, this._emit(t);
    }, this._computeLabel = (e) => (this._isIt ? {
      auto_detect: "Rilevamento automatico timer attivi",
      include_ha_timers: "Timer nativi Home Assistant (timer.*)",
      include_voice_assist: "Timer Voice Assistant / Assist Satellite",
      include_alexa: "Timer Alexa Media Player (*_next_timer)",
      include_google_home: "Timer Google Home (*_timers)",
      entity: "Entità timer principale (opzionale con autodetect)",
      entities: "Entità timer aggiuntive (opzionale)",
      custom_action_label: "Nome pulsante azione",
      custom_action_icon: "Icona pulsante azione",
      custom_action_entity: "Entità azione (script, button, automation, switch...)",
      custom_action_service: "Servizio personalizzato (es. script.ferma_timer)",
      name: "Nome personalizzato (usato se il timer non ha etichetta)",
      icon: "Icona personalizzata",
      progress_style: "Stile indicatore di progresso",
      size: "Dimensione card",
      tap_action: "Azione al tap sulla card",
      wide: "Scala pressione card larga (wide)"
    } : {
      auto_detect: "Auto-detect active timers",
      include_ha_timers: "Native Home Assistant timers (timer.*)",
      include_voice_assist: "Voice Assistant / Assist Satellite timers",
      include_alexa: "Alexa Media Player timers (*_next_timer)",
      include_google_home: "Google Home timers (*_timers)",
      entity: "Primary timer entity (optional with auto-detect)",
      entities: "Additional timer entities (optional)",
      custom_action_label: "Action button label",
      custom_action_icon: "Action button icon",
      custom_action_entity: "Action entity (script, button, automation, switch...)",
      custom_action_service: "Custom service (e.g. script.stop_timer)",
      name: "Custom name (fallback when timer has no label)",
      icon: "Custom icon",
      progress_style: "Progress indicator style",
      size: "Card size",
      tap_action: "Card tap action",
      wide: "Wide card press scale"
    })[e.name] ?? e.name;
  }
  setConfig(e) {
    const t = !!(e.entity?.trim() || Array.isArray(e.entities) && e.entities.length > 0);
    this._config = {
      tap_action: "popup",
      auto_detect: e.auto_detect ?? !t,
      include_ha_timers: e.include_ha_timers !== !1,
      include_voice_assist: e.include_voice_assist !== !1,
      include_alexa: e.include_alexa !== !1,
      include_google_home: e.include_google_home !== !1,
      progress_style: e.progress_style ?? "wavy",
      size: e.size ?? "medium",
      ...e
    };
  }
  get _isIt() {
    return u(this.hass) === "it";
  }
  _emit(e) {
    this._config = e, this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: e },
        bubbles: !0,
        composed: !0
      })
    );
  }
  render() {
    if (!this.hass || !this._config) return p;
    const e = this._isIt, t = this._config.auto_detect === !0, a = [
      { name: "auto_detect", selector: { boolean: {} } }
    ];
    t && a.push({
      type: "grid",
      name: "",
      schema: [
        { name: "include_ha_timers", selector: { boolean: {} } },
        { name: "include_voice_assist", selector: { boolean: {} } },
        { name: "include_alexa", selector: { boolean: {} } },
        { name: "include_google_home", selector: { boolean: {} } }
      ]
    }), a.push(
      {
        name: "entity",
        selector: { entity: { domain: ["timer", "sensor", "assist_satellite"] } }
      },
      {
        name: "entities",
        selector: { entity: { domain: ["timer", "sensor", "assist_satellite"], multiple: !0 } }
      }
    );
    const n = [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "custom_action_label", selector: { text: {} } },
          { name: "custom_action_icon", selector: { icon: {} } }
        ]
      },
      {
        name: "custom_action_entity",
        selector: {
          entity: { domain: ["script", "button", "input_button", "automation", "scene", "switch"] }
        }
      },
      { name: "custom_action_service", selector: { text: {} } }
    ], i = [
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          {
            name: "progress_style",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  {
                    value: "wavy",
                    label: e ? "Ondulato (M3 Expressive)" : "Wavy (M3 Expressive)"
                  },
                  {
                    value: "flat",
                    label: e ? "Piatto (M3 Standard)" : "Flat (M3 Standard)"
                  }
                ]
              }
            }
          },
          {
            name: "size",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "small", label: e ? "Piccola" : "Small" },
                  { value: "medium", label: e ? "Media" : "Medium" },
                  { value: "large", label: e ? "Grande" : "Large" }
                ]
              }
            }
          }
        ]
      },
      {
        name: "tap_action",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "popup", label: e ? "Popup Timer M3E (crea / modifica)" : "M3E Timer Popup (create / edit)" },
              { value: "more-info", label: e ? "Dettagli (More-info)" : "More info" },
              { value: "toggle", label: e ? "Avvia / Annulla" : "Start / Cancel" },
              { value: "none", label: e ? "Nessuna azione" : "None" }
            ]
          }
        }
      },
      { name: "wide", selector: { boolean: {} } }
    ], o = {
      auto_detect: t,
      include_ha_timers: this._config.include_ha_timers !== !1,
      include_voice_assist: this._config.include_voice_assist !== !1,
      include_alexa: this._config.include_alexa !== !1,
      include_google_home: this._config.include_google_home !== !1,
      entity: this._config.entity ?? "",
      entities: this._config.entities ?? [],
      custom_action_label: this._config.custom_action_label ?? "",
      custom_action_icon: this._config.custom_action_icon ?? "",
      custom_action_entity: this._config.custom_action_entity ?? "",
      custom_action_service: this._config.custom_action_service ?? "",
      name: this._config.name ?? "",
      icon: this._config.icon ?? "",
      progress_style: this._config.progress_style ?? "wavy",
      size: this._config.size ?? "medium",
      tap_action: this._config.tap_action ?? "more-info",
      wide: this._config.wide === !0
    };
    return h`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:timer-outline"></ha-icon>
          <span slot="header">
            ${e ? "Sorgenti Timer & Autodetect" : "Timer Sources & Auto-detect"}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${o}
              .schema=${a}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
          <span slot="header">
            ${e ? "Azione personalizzata (Alexa / Google Home / Assist)" : "Custom Stop / Cancel Action (Alexa / Google Home / Assist)"}
          </span>
          <div class="panel-body">
            <div class="hint">
              ${e ? "Google Home usa automaticamente google_home.delete_timer con il timer_id. Alexa Media Player invece non espone un arresto nativo: configura qui uno script o servizio personalizzato." : "Google Home automatically uses google_home.delete_timer with timer_id. Alexa Media Player has no native cancel: configure a custom script or service here."}
            </div>
            <ha-form
              .hass=${this.hass}
              .data=${o}
              .schema=${n}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${e ? "Aspetto e Interazioni" : "Appearance & Interactions"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${o}
              .schema=${i}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
s.styles = r`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-summary-padding:0 16px;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px;display:flex;flex-direction:column;gap:10px}.hint{font-size:12.5px;line-height:1.4;color:var(--secondary-text-color)}`;
l([
  m({ attribute: !1 })
], s.prototype, "hass", 2);
l([
  _()
], s.prototype, "_config", 2);
s = l([
  g("m3e-timer-card-editor")
], s);
export {
  s as M3ETimerCardEditor
};
