import { i as x, n as v, a as $, A as d, b as m, t as S, r as b, e as C, f as E } from "./index-YL1i62uE.js";
import "./m3e-feature-sub-editor-DD_QhpY6.js";
import "./m3e-remote-card-editor-CFgVRyZM.js";
import "./m3e-popup-header-editor-DLt__m-s.js";
var I = Object.defineProperty, P = Object.getOwnPropertyDescriptor, y = (e, t, o, i) => {
  for (var a = i > 1 ? void 0 : i ? P(t, o) : t, r = e.length - 1, s; r >= 0; r--)
    (s = e[r]) && (a = (i ? s(t, o, a) : s(a)) || a);
  return i && a && I(t, o, a), a;
};
let f = class extends $ {
  constructor() {
    super(...arguments), this.config = {}, this._onFormChange = (e) => {
      e.stopPropagation(), this._emit({ ...this.config, ...e.detail.value });
    }, this._computeLabel = (e) => {
      const t = this._isIt, i = {
        remote_entity: ["Remote IR condiviso (opzionale)", "Shared IR Remote (optional)"],
        remote_device: ["Device IR (Broadlink / SmartIR)", "IR Device (Broadlink / SmartIR)"],
        show_start_stop: ["Abilita Start & Stop", "Enable Start & Stop"],
        start_stop_entity: ["Entità principale On/Off", "Main On/Off entity"],
        start_label: ["Etichetta Start", "Start label"],
        stop_label: ["Etichetta Stop", "Stop label"],
        start_stop_on_entity: ["Entità / Scena avvio (opz.)", "Start entity / scene (opt.)"],
        start_stop_on_service: ["Azione / Servizio avvio (es. script.x)", "Start action / service"],
        start_stop_on_ir: ["Comando IR avvio", "Start IR command"],
        start_stop_off_entity: ["Entità / Scena stop (opz.)", "Stop entity / scene (opt.)"],
        start_stop_off_service: ["Azione / Servizio stop", "Stop action / service"],
        start_stop_off_ir: ["Comando IR stop", "Stop IR command"],
        show_volume: ["Abilita Volume / Slider", "Enable Volume / Slider"],
        volume_mode: ["Stile controllo volume", "Volume control style"],
        volume_entity: ["Entità slider / media_player", "Slider / media_player entity"],
        volume_name: ["Nome personalizzato", "Custom name"],
        volume_icon: ["Icona personalizzata", "Custom icon"],
        volume_up_entity: ["Entità Volume Su (opz.)", "Volume Up entity (opt.)"],
        volume_up_service: ["Azione Volume Su", "Volume Up service"],
        volume_up_ir: ["Comando IR Volume Su", "Volume Up IR command"],
        volume_down_entity: ["Entità Volume Giù (opz.)", "Volume Down entity (opt.)"],
        volume_down_service: ["Azione Volume Giù", "Volume Down service"],
        volume_down_ir: ["Comando IR Volume Giù", "Volume Down IR command"],
        show_mute: ["Abilita bottone Mute / Azione", "Enable Mute / Action button"],
        mute_mode: ["Comportamento bottone", "Button behavior"],
        mute_label: ["Etichetta", "Label"],
        mute_active_label: ["Etichetta da attivo", "Active label"],
        mute_icon: ["Icona (opzionale)", "Icon (optional)"],
        mute_entity: ["Entità / Scena / Bottone", "Entity / Scene / Button"],
        mute_service: ["Azione / Servizio (opz.)", "Action / Service (opt.)"],
        mute_ir: ["Comando IR (opz.)", "IR command (opt.)"],
        show_state: ["Abilita testo stato", "Enable status text"],
        state_entity: ["Entità stato (vuoto = principale)", "Status entity (empty = main)"],
        state_attribute: ["Attributo (opzionale)", "Attribute (optional)"],
        state_prefix: ["Prefisso testo", "Text prefix"],
        show_on_off: ["Abilita On / Off segmentato", "Enable segmented On / Off"],
        power_entity: ["Entità On / Off", "Power entity"],
        on_label: ["Etichetta On", "On label"],
        off_label: ["Etichetta Off", "Off label"],
        on_entity: ["Entità / Scena On (opz.)", "On entity / scene (opt.)"],
        on_service: ["Azione On", "On action / service"],
        on_ir: ["Comando IR On", "On IR command"],
        off_entity: ["Entità / Scena Off (opz.)", "Off entity / scene (opt.)"],
        off_service: ["Azione Off", "Off action / service"],
        off_ir: ["Comando IR Off", "Off IR command"],
        show_player: ["Abilita pulsanti Media", "Enable Media controls"],
        media_player_entity: ["Entità media_player (opz.)", "Media player entity (opt.)"],
        prev_entity: ["Precedente: entità / scena", "Previous: entity / scene"],
        prev_service: ["Precedente: azione", "Previous: action"],
        prev_ir: ["Precedente: comando IR", "Previous: IR command"],
        play_entity: ["Play: entità / scena", "Play: entity / scene"],
        play_service: ["Play: azione", "Play: action"],
        play_ir: ["Play: comando IR", "Play: IR command"],
        pause_entity: ["Pausa: entità / scena", "Pause: entity / scene"],
        pause_service: ["Pausa: azione", "Pause: action"],
        pause_ir: ["Pausa: comando IR", "Pause: IR command"],
        next_entity: ["Successivo: entità / scena", "Next: entity / scene"],
        next_service: ["Successivo: azione", "Next: action"],
        next_ir: ["Successivo: comando IR", "Next: IR command"],
        show_single_selector: ["Abilita Selettore singolo (App/Scene/IR)", "Enable single Selector"],
        single_selector_name: ["Nome selettore", "Selector name"],
        single_selector_mode: ["Sorgente opzioni", "Options source"],
        single_selector_entity: ["Entità sorgente / selettore", "Source / selector entity"],
        single_selector_scenes: ["Elenco scene / script", "Scenes / scripts list"],
        show_selectors: ["Abilita griglia Selettori multipli (max 2/riga)", "Enable Multi-Selectors grid"],
        label: ["Nome voce", "Item label"],
        command: ["Comando IR", "IR command"],
        entity: ["Entità selettore", "Selector entity"],
        name: ["Nome personalizzato", "Custom name"]
      }[e.name];
      return i ? t ? i[0] : i[1] : e.name;
    };
  }
  get _isIt() {
    return String(this.hass?.language ?? "it").toLowerCase().startsWith("it");
  }
  _emit(e) {
    this.dispatchEvent(
      new CustomEvent("m3e-sub-changed", {
        detail: { config: e },
        bubbles: !0,
        composed: !0
      })
    );
  }
  _addIrItem() {
    const e = [...this.config.single_selector_ir_items ?? []];
    e.push({ label: "", command: "" }), this._emit({ ...this.config, single_selector_ir_items: e });
  }
  _updateIrItem(e, t) {
    const o = [...this.config.single_selector_ir_items ?? []];
    o[e] = { label: o[e]?.label ?? "", command: o[e]?.command ?? "", ...t }, this._emit({ ...this.config, single_selector_ir_items: o });
  }
  _removeIrItem(e) {
    const t = [...this.config.single_selector_ir_items ?? []];
    t.splice(e, 1), this._emit({ ...this.config, single_selector_ir_items: t });
  }
  _addSelector() {
    const e = [...this.config.selectors ?? []];
    e.push({ entity: "", name: "" }), this._emit({ ...this.config, selectors: e });
  }
  _updateSelector(e, t) {
    const o = [...this.config.selectors ?? []];
    o[e] = { entity: o[e]?.entity ?? "", name: o[e]?.name ?? "", ...t }, this._emit({ ...this.config, selectors: o });
  }
  _removeSelector(e) {
    const t = [...this.config.selectors ?? []];
    t.splice(e, 1), this._emit({ ...this.config, selectors: t });
  }
  render() {
    if (!this.hass) return d;
    const e = this._isIt, t = this.config ?? {}, o = t.volume_mode ?? "slider", i = t.single_selector_mode ?? "entity", a = t.single_selector_ir_items ?? [], r = t.selectors ?? [];
    return m`
      <div class="editor-root" @value-changed=${(s) => s.stopPropagation()}>
        <ha-form
          .hass=${this.hass}
          .data=${t}
          .schema=${[
      {
        type: "grid",
        name: "",
        schema: [
          { name: "remote_entity", selector: { entity: { domain: "remote" } } },
          { name: "remote_device", selector: { text: {} } }
        ]
      }
    ]}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onFormChange}
        ></ha-form>

        <!-- 1. Start & Stop -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:play-circle-outline"></ha-icon>
          <div slot="header">1. Start & Stop ${t.show_start_stop ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[
      { name: "show_start_stop", selector: { boolean: {} } },
      ...t.show_start_stop ? [
        { name: "start_stop_entity", selector: { entity: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "start_label", selector: { text: {} } },
            { name: "stop_label", selector: { text: {} } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "start_stop_on_entity", selector: { entity: {} } },
            { name: "start_stop_on_service", selector: { text: {} } },
            { name: "start_stop_on_ir", selector: { text: {} } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "start_stop_off_entity", selector: { entity: {} } },
            { name: "start_stop_off_service", selector: { text: {} } },
            { name: "start_stop_off_ir", selector: { text: {} } }
          ]
        }
      ] : []
    ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 2. Volume -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:volume-high"></ha-icon>
          <div slot="header">2. Volume / Slider ${t.show_volume ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[
      { name: "show_volume", selector: { boolean: {} } },
      ...t.show_volume ? [
        {
          name: "volume_mode",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "slider", label: e ? "Slider verticale (capsula)" : "Vertical slider" },
                { value: "buttons", label: e ? "Pulsanti Up / Down" : "Up / Down buttons" }
              ]
            }
          }
        },
        { name: "volume_entity", selector: { entity: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "volume_name", selector: { text: {} } },
            { name: "volume_icon", selector: { icon: {} } }
          ]
        },
        ...o === "buttons" ? [
          {
            type: "grid",
            name: "",
            schema: [
              { name: "volume_up_entity", selector: { entity: {} } },
              { name: "volume_up_service", selector: { text: {} } },
              { name: "volume_up_ir", selector: { text: {} } }
            ]
          },
          {
            type: "grid",
            name: "",
            schema: [
              { name: "volume_down_entity", selector: { entity: {} } },
              { name: "volume_down_service", selector: { text: {} } },
              { name: "volume_down_ir", selector: { text: {} } }
            ]
          }
        ] : []
      ] : []
    ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 3. Mute / Custom Action -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:volume-off"></ha-icon>
          <div slot="header">3. ${e ? "Bottone Mute / Azione" : "Mute / Action"} ${t.show_mute ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[
      { name: "show_mute", selector: { boolean: {} } },
      ...t.show_mute ? [
        {
          name: "mute_mode",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "toggle", label: "Toggle" },
                { value: "on", label: e ? "Solo On" : "On only" },
                { value: "off", label: e ? "Solo Off" : "Off only" },
                { value: "action", label: e ? "Azione / IR custom" : "Custom action / IR" }
              ]
            }
          }
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "mute_label", selector: { text: {} } },
            { name: "mute_active_label", selector: { text: {} } }
          ]
        },
        { name: "mute_icon", selector: { icon: {} } },
        { name: "mute_entity", selector: { entity: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "mute_service", selector: { text: {} } },
            { name: "mute_ir", selector: { text: {} } }
          ]
        }
      ] : []
    ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 4. Status -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:information-outline"></ha-icon>
          <div slot="header">4. ${e ? "Stato" : "Status"} ${t.show_state ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[
      { name: "show_state", selector: { boolean: {} } },
      ...t.show_state ? [
        { name: "state_entity", selector: { entity: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "state_attribute", selector: { text: {} } },
            { name: "state_prefix", selector: { text: {} } }
          ]
        }
      ] : []
    ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 5. On / Off Segmented -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:power"></ha-icon>
          <div slot="header">5. On / Off ${t.show_on_off ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[
      { name: "show_on_off", selector: { boolean: {} } },
      ...t.show_on_off ? [
        { name: "power_entity", selector: { entity: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "on_label", selector: { text: {} } },
            { name: "off_label", selector: { text: {} } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "on_entity", selector: { entity: {} } },
            { name: "on_service", selector: { text: {} } },
            { name: "on_ir", selector: { text: {} } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "off_entity", selector: { entity: {} } },
            { name: "off_service", selector: { text: {} } },
            { name: "off_ir", selector: { text: {} } }
          ]
        }
      ] : []
    ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 6. Media Transport -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:play-pause"></ha-icon>
          <div slot="header">6. ${e ? "Controlli Media" : "Media Controls"} ${t.show_player ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[
      { name: "show_player", selector: { boolean: {} } },
      ...t.show_player ? [
        { name: "media_player_entity", selector: { entity: { domain: "media_player" } } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "prev_entity", selector: { entity: {} } },
            { name: "prev_service", selector: { text: {} } },
            { name: "prev_ir", selector: { text: {} } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "play_entity", selector: { entity: {} } },
            { name: "play_service", selector: { text: {} } },
            { name: "play_ir", selector: { text: {} } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "pause_entity", selector: { entity: {} } },
            { name: "pause_service", selector: { text: {} } },
            { name: "pause_ir", selector: { text: {} } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "next_entity", selector: { entity: {} } },
            { name: "next_service", selector: { text: {} } },
            { name: "next_ir", selector: { text: {} } }
          ]
        }
      ] : []
    ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 7. Single App / Scene / IR Selector -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:apps"></ha-icon>
          <div slot="header">7. ${e ? "Selettore App / Scene / IR" : "Single Selector"} ${t.show_single_selector ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[
      { name: "show_single_selector", selector: { boolean: {} } },
      ...t.show_single_selector ? [
        { name: "single_selector_name", selector: { text: {} } },
        {
          name: "single_selector_mode",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "entity", label: e ? "Entità (select / media_player)" : "Entity" },
                { value: "scenes", label: e ? "Elenco Scene / Script" : "Scenes / Scripts list" },
                { value: "ir_commands", label: e ? "Comandi IR personalizzati" : "Custom IR commands" }
              ]
            }
          }
        },
        ...i === "entity" ? [{ name: "single_selector_entity", selector: { entity: {} } }] : i === "scenes" ? [{ name: "single_selector_scenes", selector: { entity: { multiple: !0 } } }] : []
      ] : []
    ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>

            ${t.show_single_selector && i === "ir_commands" ? m`
                  <div class="list-header">
                    <span>${e ? "Comandi IR" : "IR commands"}</span>
                    <button type="button" class="add-btn" @click=${this._addIrItem}>
                      + ${e ? "Aggiungi" : "Add"}
                    </button>
                  </div>
                  ${a.map(
      (s, n) => m`
                      <div class="list-row">
                        <ha-form
                          .hass=${this.hass}
                          .data=${s}
                          .schema=${[
        {
          type: "grid",
          name: "",
          schema: [
            { name: "label", selector: { text: {} } },
            { name: "command", selector: { text: {} } }
          ]
        }
      ]}
                          .computeLabel=${this._computeLabel}
                          @value-changed=${(l) => {
        l.stopPropagation(), this._updateIrItem(n, l.detail.value);
      }}
                        ></ha-form>
                        <button type="button" class="del-btn" @click=${() => this._removeIrItem(n)}>
                          ✕
                        </button>
                      </div>
                    `
    )}
                ` : d}
          </div>
        </ha-expansion-panel>

        <!-- 8. Multiple Selectors Grid -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:view-grid-outline"></ha-icon>
          <div slot="header">8. ${e ? "Selettori multipli (2/riga)" : "Multi Selectors"} ${t.show_selectors ? "✓" : ""}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${t}
              .schema=${[{ name: "show_selectors", selector: { boolean: {} } }]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>

            ${t.show_selectors ? m`
                  <div class="list-header">
                    <span>${e ? "Selettori collegati" : "Linked selectors"}</span>
                    <button type="button" class="add-btn" @click=${this._addSelector}>
                      + ${e ? "Aggiungi" : "Add"}
                    </button>
                  </div>
                  ${r.map(
      (s, n) => m`
                      <div class="list-row">
                        <ha-form
                          .hass=${this.hass}
                          .data=${s}
                          .schema=${[
        {
          type: "grid",
          name: "",
          schema: [
            {
              name: "entity",
              selector: {
                entity: { domain: ["select", "input_select", "media_player", "light"] }
              }
            },
            { name: "name", selector: { text: {} } }
          ]
        }
      ]}
                          .computeLabel=${this._computeLabel}
                          @value-changed=${(l) => {
        l.stopPropagation(), this._updateSelector(n, l.detail.value);
      }}
                        ></ha-form>
                        <button type="button" class="del-btn" @click=${() => this._removeSelector(n)}>
                          ✕
                        </button>
                      </div>
                    `
    )}
                ` : d}
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
f.styles = x`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}.panel-body{padding:12px;display:flex;flex-direction:column;gap:10px}.list-header{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:500;color:var(--secondary-text-color)}.add-btn{border:0;border-radius:9999px;padding:6px 12px;background:var(--primary-color);color:var(--text-primary-color,#fff);font:inherit;font-size:12px;font-weight:500;cursor:pointer}.list-row{display:flex;align-items:flex-start;gap:8px}.list-row ha-form{flex:1 1 auto;min-width:0}.del-btn{flex:0 0 32px;height:32px;margin-top:8px;border:0;border-radius:9999px;background:var(--secondary-background-color,rgba(127,127,127,0.14));color:var(--primary-text-color);cursor:pointer}`;
y([
  v({ attribute: !1 })
], f.prototype, "hass", 2);
y([
  v({ attribute: !1 })
], f.prototype, "config", 2);
f = y([
  S("m3e-custom-popup-editor")
], f);
var z = Object.defineProperty, O = Object.getOwnPropertyDescriptor, _ = (e, t, o, i) => {
  for (var a = i > 1 ? void 0 : i ? O(t, o) : t, r = e.length - 1, s; r >= 0; r--)
    (s = e[r]) && (a = (i ? s(t, o, a) : s(a)) || a);
  return i && a && z(t, o, a), a;
};
let u = class extends $ {
  constructor() {
    super(...arguments), this._featuresEditorReady = !1, this._computeLabel = (e) => ({
      entity: "Entità principale",
      status_entity: "Entità stato dispositivo (opzionale)",
      name: "Nome",
      card_style: "Design della pillola (Material 3)",
      use_entity_icon: "Usa icona entità HA (al posto di Google Home)",
      show_entity_picture: "Mostra entity picture (1:1 sfumata)",
      hide_state: "Nascondi stato",
      state_content: "Contenuto stato (stato / attributi)",
      icon_active: "Icona attivo (vuoto = standard Google Home)",
      icon_inactive: "Icona inattivo (vuoto = standard Google Home)",
      active_state: "Stati attivi personalizzati (es. on,home,detected)",
      label_active: "Testo stato attivo",
      label_inactive: "Testo stato inattivo",
      subtitle_entity: "Entità per testo stato (opzionale)",
      subtitle_attribute: "Attributo del dispositivo da mostrare come stato",
      subtitle_visibility: "Quando mostrare lo stato/attributo scelto",
      subtitle_format: "Formato testo / orario",
      subtitle_prefix: "Prefisso testo stato (es. Sveglia: )",
      subtitle_suffix: "Suffisso testo stato",
      popup_type: "Tipo card / Schermata popup",
      show_history: "Mostra grafico storico nel popup",
      moisture_entity: "Sensore umidità terreno",
      illuminance_entity: "Sensore illuminazione",
      temperature_entity: "Sensore temperatura",
      humidity_entity: "Sensore umidità aria",
      conductivity_entity: "Sensore conduttività",
      dli_entity: "Sensore DLI",
      vpd_entity: "Sensore VPD",
      battery_entity: "Sensore batteria",
      tap_action: "Azione al tocco (Tap)",
      hold_action: "Azione pressione prolungata (Hold)",
      navigation_path: "Percorso dashboard o #hash Pop-up",
      secondary_entity: "Entità secondaria (auto-rilevata dal device se vuota)",
      extra_entities: this._resolvedType() === "power_strip" ? "Prese della multipresa (vuoto = auto-rileva dallo stesso dispositivo)" : "Pillole entità aggiuntive nel popup (max 10)",
      outdoor_entity: "Temperatura esterna",
      door_sensor_entity: "Sensore porta/finestra collegato (opzionale)",
      timeline_hours: "History window (ore)",
      timeline_track_height: "Track thickness (px)",
      timeline_show_time_axis: "Show labels (etichette orarie)",
      media_controls_action: 'Azione pulsante "Media & Controls"',
      features_position: "Posizione Features",
      remote_entity: "Entità Remote / Trasmettitore (opzionale)",
      remote_device: "Device ID trasmettitore (multi-dispositivo)",
      remote_show_nav: "Mostra Touchpad e tasti navigazione (Indietro · Home · Assist)",
      dpad_up: "Pad Su (es. DPAD_UP)",
      dpad_down: "Pad Giù (es. DPAD_DOWN)",
      dpad_left: "Pad Sinistra (es. DPAD_LEFT)",
      dpad_right: "Pad Destra (es. DPAD_RIGHT)",
      dpad_center: "Pad Selezione / OK (es. DPAD_CENTER)",
      back: "Indietro (Back)",
      home: "Home",
      assist: "Assistente / Ricerca (Assist)",
      volume_up: "Volume + (es. button.tv_vol_up o VolumeUp)",
      volume_down: "Volume − (es. button.tv_vol_down o VolumeDown)",
      mute: "Mute",
      unmute: "Unmute",
      power_on: "Accensione (On)",
      power_off: "Spegnimento (Off)",
      play: "Play",
      pause: "Pause",
      prev: "Precedente",
      next: "Successivo",
      ch_up: "Canale +",
      ch_down: "Canale −"
    })[e.name] ?? e.name, this._onValueChanged = (e) => {
      if (!this._config) return;
      const t = { ...this._config, ...e.detail.value };
      Array.isArray(t.extra_entities) && (t.extra_entities = t.extra_entities.slice(0, 10), t.extra_entities.length === 0 && delete t.extra_entities), this._emitConfig(t);
    }, this._onFeaturesChanged = (e) => {
      if (e.stopPropagation(), !this._config) return;
      const t = e.detail.features ?? [], o = { ...this._config };
      t.length > 0 ? (o.features = t, o.features_position || (o.features_position = "bottom")) : (delete o.features, delete o.features_position), this._emitConfig(o);
    }, this._onFeaturesPositionChanged = (e) => {
      e.stopPropagation(), this._config && this._emitConfig({
        ...this._config,
        features_position: e.detail.value.features_position ?? "bottom"
      });
    }, this._onEditDetailElement = (e) => {
      e.stopPropagation(), this._subElementEditorConfig = e.detail.subElementConfig;
    }, this._onSubElementConfigChanged = (e) => {
      if (e.stopPropagation(), !this._config || !this._subElementEditorConfig) return;
      const t = this._subElementEditorConfig.index;
      if (typeof t != "number") return;
      const o = [...this._config.features ?? []], i = e.detail.config;
      i ? (o[t] = i, this._subElementEditorConfig = {
        ...this._subElementEditorConfig,
        elementConfig: i
      }) : (o.splice(t, 1), this._subElementEditorConfig = void 0);
      const a = { ...this._config };
      o.length > 0 ? a.features = o : (delete a.features, delete a.features_position), this._emitConfig(a);
    }, this._onGoBack = () => {
      this._subElementEditorConfig = void 0;
    };
  }
  connectedCallback() {
    super.connectedCallback(), C().then((e) => {
      e && (this._featuresEditorReady = !0);
    });
  }
  setConfig(e) {
    this._config = { ...e };
  }
  _resolvedType() {
    const e = this._config?.popup_type ?? "auto";
    if (e !== "auto") return e;
    const t = this._config?.entity ?? "";
    if (t.startsWith("input_select.") || t.startsWith("select.")) return "selector";
    if (t.startsWith("counter.")) return "counter";
    if (t.startsWith("input_number.") || t.startsWith("number.")) return "input_number";
    if (t.startsWith("input_datetime.") || t.startsWith("time.")) return "input_datetime";
    if (t.startsWith("climate.")) return "climate";
    if (t.startsWith("plant.")) return "plant";
    if (t.startsWith("update.")) return "update";
    if (t.startsWith("media_player.")) return "media";
    if (t.startsWith("remote.")) {
      const o = this.hass?.entities?.[t]?.device_id;
      if (o && this.hass?.entities) {
        for (const [i, a] of Object.entries(this.hass.entities))
          if (a.device_id === o && i.startsWith("media_player."))
            return "media";
      }
      return "remote";
    }
    if (t && this.hass?.entities) {
      const o = this.hass.entities[t]?.device_id;
      if (o) {
        const i = /* @__PURE__ */ new Set([o]);
        if (this.hass.devices && this.hass.devices[o]?.model?.toLowerCase() !== "endpoint")
          for (const n of Object.values(this.hass.devices))
            n.via_device_id === o && i.add(n.id);
        let a = !1, r = !1, s = !1;
        for (const [n, l] of Object.entries(this.hass.entities)) {
          if (!l.device_id || !i.has(l.device_id)) continue;
          const c = n.toLowerCase();
          c.startsWith("button.") && (c.includes("recreate") || c.includes("kill") || c.includes("ricrea") || c.includes("update_stack")) && (a = !0), (c.includes("image_version") || c.includes("docker_event") || c.includes("out_of_memory")) && (r = !0), c.startsWith("sensor.") && c.endsWith("_containers") && (s = !0);
        }
        if (a || r || s && t.toLowerCase().endsWith("_stack"))
          return "container";
      }
    }
    return t.startsWith("sensor.") || t.startsWith("binary_sensor.") || t.startsWith("switch.") || t.startsWith("input_boolean.") || t.startsWith("light.") || t.startsWith("fan.") ? "sensor" : "none";
  }
  _buildEntitySchema() {
    return [
      { name: "entity", required: !0, selector: { entity: {} } },
      {
        name: "popup_type",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: "Automatico (in base al dispositivo)" },
              { value: "container", label: "Container / Docker (Portainer)" },
              { value: "counter", label: "Counter (3 pulsanti M3)" },
              { value: "input_number", label: "Input Number (Slider M3 nativo)" },
              { value: "input_datetime", label: "Input Datetime / Orario (Orologio M3 24h)" },
              { value: "power_strip", label: "Power Strip (Multipresa a 2 colonne)" },
              { value: "selector", label: "Selettore (Scelta opzioni M3 Expressive)" },
              { value: "custom", label: "Personalizzata (stato/attributi liberi)" },
              { value: "sensor", label: "Sensore (Anello di stato + Storico)" },
              { value: "update", label: "Aggiornamento (Later / Update)" },
              { value: "climate", label: "Clima / Termostato (Dial + Mode)" },
              { value: "lock", label: "Serratura / Lock (Sblocco sicuro)" },
              { value: "plant", label: "Pianta (Olen Plant / Sensori singoli)" },
              { value: "remote", label: "Telecomando / TV (Rocker + Pulsanti)" },
              { value: "media", label: "Media / Speaker (Player + Volume)" },
              { value: "none", label: "Nessun popup" }
            ]
          }
        }
      }
    ];
  }
  _buildContentSchema() {
    const e = this._resolvedType(), t = this._config?.subtitle_entity?.trim() || this._config?.entity || "", o = [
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
          { name: "icon_active", selector: { icon: {} } },
          { name: "icon_inactive", selector: { icon: {} } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "use_entity_icon", selector: { boolean: {} } },
          { name: "show_entity_picture", selector: { boolean: {} } }
        ]
      },
      { name: "hide_state", selector: { boolean: {} } }
    ];
    this._config?.hide_state || o.push({
      name: "state_content",
      selector: { ui_state_content: { allow_name: !1 } },
      context: { filter_entity: "entity" }
    });
    const i = {
      name: "subtitle_attribute",
      selector: {
        attribute: {
          entity_id: t
        }
      }
    }, a = {
      name: "subtitle_visibility",
      selector: {
        select: {
          mode: "dropdown",
          options: [
            { value: "both", label: "Sempre (sia On che Off)" },
            { value: "on", label: "Solo quando acceso / attivo (On)" },
            { value: "off", label: "Solo quando spento / inattivo (Off)" }
          ]
        }
      }
    }, r = {
      name: "subtitle_format",
      selector: {
        select: {
          mode: "dropdown",
          options: [
            { value: "auto", label: "Automatico (HH:MM per orari ISO)" },
            { value: "relative", label: "Relativo (es. Tra 5h 40m / 10m fa)" },
            { value: "time", label: "Orario (HH:MM)" },
            { value: "datetime", label: "Giorno + Orario (es. Oggi 19:35)" },
            { value: "raw", label: "Testo originale (non formattato)" }
          ]
        }
      }
    };
    if (e === "plant") {
      const s = !!this._config?.entity?.startsWith("plant.");
      o.push({ name: "show_history", selector: { boolean: {} } }), s || o.push(
        {
          type: "grid",
          name: "",
          schema: [
            { name: "moisture_entity", selector: { entity: { domain: "sensor" } } },
            { name: "illuminance_entity", selector: { entity: { domain: "sensor" } } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "temperature_entity", selector: { entity: { domain: "sensor" } } },
            { name: "humidity_entity", selector: { entity: { domain: "sensor" } } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "conductivity_entity", selector: { entity: { domain: "sensor" } } },
            { name: "battery_entity", selector: { entity: { domain: "sensor" } } }
          ]
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "dli_entity", selector: { entity: { domain: "sensor" } } },
            { name: "vpd_entity", selector: { entity: { domain: "sensor" } } }
          ]
        }
      );
    } else e === "lock" ? o.push({
      name: "door_sensor_entity",
      selector: { entity: { domain: "binary_sensor" } }
    }) : e === "custom" ? o.push(
      {
        type: "expandable",
        name: "",
        flatten: !0,
        title: "Sottotitolo avanzato (altra entità / orari relativi)",
        icon: "mdi:clock-outline",
        schema: [
          { name: "subtitle_entity", selector: { entity: {} } },
          i,
          a,
          r,
          {
            type: "grid",
            name: "",
            schema: [
              { name: "subtitle_prefix", selector: { text: {} } },
              { name: "subtitle_suffix", selector: { text: {} } }
            ]
          }
        ]
      },
      { name: "active_state", selector: { text: {} } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "label_active", selector: { text: {} } },
          { name: "label_inactive", selector: { text: {} } }
        ]
      },
      { name: "status_entity", selector: { entity: {} } },
      { name: "extra_entities", selector: { entity: { multiple: !0 } } }
    ) : e === "sensor" ? o.push(
      {
        type: "expandable",
        name: "",
        flatten: !0,
        title: "Sottotitolo avanzato (altra entità / attributi / orari relativi)",
        icon: "mdi:clock-outline",
        schema: [
          { name: "subtitle_entity", selector: { entity: {} } },
          i,
          a,
          r,
          {
            type: "grid",
            name: "",
            schema: [
              { name: "subtitle_prefix", selector: { text: {} } },
              { name: "subtitle_suffix", selector: { text: {} } }
            ]
          }
        ]
      },
      { name: "active_state", selector: { text: {} } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "label_active", selector: { text: {} } },
          { name: "label_inactive", selector: { text: {} } }
        ]
      },
      { name: "secondary_entity", selector: { entity: {} } },
      { name: "extra_entities", selector: { entity: { multiple: !0 } } },
      {
        type: "expandable",
        name: "",
        flatten: !0,
        title: "Timeline Track (cronologia nel popup)",
        icon: "mdi:chart-timeline-variant",
        schema: [
          {
            name: "timeline_hours",
            selector: {
              number: {
                min: 1,
                max: 168,
                step: 1,
                mode: "box",
                unit_of_measurement: "h"
              }
            }
          },
          {
            name: "timeline_track_height",
            selector: {
              number: {
                min: 8,
                max: 24,
                step: 1,
                mode: "slider",
                unit_of_measurement: "px"
              }
            }
          },
          {
            name: "timeline_show_time_axis",
            selector: { boolean: {} }
          }
        ]
      }
    ) : e === "power_strip" || e === "container" ? (o.push({ name: "extra_entities", selector: { entity: { multiple: !0 } } }), e === "container" && o.push({ name: "status_entity", selector: { entity: {} } })) : e === "climate" ? o.push({
      name: "outdoor_entity",
      selector: { entity: { domain: "sensor" } }
    }) : (e === "media" || e === "remote") && o.push({ name: "status_entity", selector: { entity: {} } });
    return o;
  }
  _buildInteractionsSchema() {
    const e = this._resolvedType(), t = this._config?.tap_action === "navigate" || this._config?.hold_action === "navigate", o = [
      {
        type: "grid",
        name: "",
        schema: [
          {
            name: "tap_action",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "popup", label: "Apri popup M3E" },
                  { value: "toggle", label: "Toggle stato" },
                  { value: "navigate", label: "Naviga / Apri Pop-up (#hash)" },
                  { value: "more-info", label: "Schermata nativa HA" },
                  { value: "none", label: "Nessuna" }
                ]
              }
            }
          },
          {
            name: "hold_action",
            selector: {
              select: {
                mode: "dropdown",
                options: [
                  { value: "popup", label: "Apri popup M3E" },
                  { value: "more-info", label: "Schermata nativa HA" },
                  { value: "navigate", label: "Naviga / Apri Pop-up (#hash)" },
                  { value: "none", label: "Nessuna" }
                ]
              }
            }
          }
        ]
      }
    ];
    return t && o.push({ name: "navigation_path", selector: { navigation: {} } }), e === "media" ? o.push({
      name: "media_controls_action",
      selector: {
        select: {
          mode: "dropdown",
          options: [
            { value: "popup", label: "Popup Now Playing M3E (predefinito)" },
            { value: "more-info", label: "Dettagli nativi Home Assistant (More-info)" }
          ]
        }
      }
    }) : e === "remote" && o.push(
      {
        name: "remote_entity",
        selector: { entity: { domain: ["remote", "media_player"] } }
      },
      { name: "remote_device", selector: { text: {} } },
      { name: "remote_show_nav", selector: { boolean: {} } },
      {
        type: "expandable",
        title: "Pulsanti Telecomando (Entità button/script o comandi remote)",
        name: "remote_buttons",
        schema: [
          { name: "dpad_up", selector: { text: {} } },
          { name: "dpad_down", selector: { text: {} } },
          { name: "dpad_left", selector: { text: {} } },
          { name: "dpad_right", selector: { text: {} } },
          { name: "dpad_center", selector: { text: {} } },
          { name: "back", selector: { text: {} } },
          { name: "home", selector: { text: {} } },
          { name: "assist", selector: { text: {} } },
          { name: "volume_up", selector: { text: {} } },
          { name: "volume_down", selector: { text: {} } },
          { name: "mute", selector: { text: {} } },
          { name: "unmute", selector: { text: {} } },
          { name: "power_on", selector: { text: {} } },
          { name: "power_off", selector: { text: {} } },
          { name: "play", selector: { text: {} } },
          { name: "pause", selector: { text: {} } },
          { name: "prev", selector: { text: {} } },
          { name: "next", selector: { text: {} } },
          { name: "ch_up", selector: { text: {} } },
          { name: "ch_down", selector: { text: {} } }
        ]
      }
    ), o;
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
    const e = this._config.entity, t = e ? this.hass.states[e] : void 0, o = { entity_id: e };
    if (this._subElementEditorConfig)
      return m`
        <m3e-feature-sub-editor
          .hass=${this.hass}
          .lovelace=${this.lovelace}
          .config=${this._subElementEditorConfig}
          .context=${o}
          @go-back=${this._onGoBack}
          @m3e-sub-changed=${this._onSubElementConfigChanged}
        ></m3e-feature-sub-editor>
      `;
    const i = this._config.features ?? [], a = !!(e && E(this.hass, e, "media_player")), r = this._resolvedType() === "remote" ? {
      ...this._config,
      remote_show_nav: this._config.remote_show_nav ?? a
    } : this._config, s = this._resolvedType() === "sensor" ? {
      ...this._config,
      timeline_hours: this._config.timeline_hours ?? 24,
      timeline_track_height: this._config.timeline_track_height ?? 14,
      timeline_show_time_axis: this._config.timeline_show_time_axis !== !1
    } : this._config;
    return m`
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
              .data=${s}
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
              .data=${r}
              .schema=${this._buildInteractionsSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onValueChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        ${this._resolvedType() === "selector" ? (() => {
      const n = (this.hass?.language ?? "it").toLowerCase().startsWith("it");
      return m`
                <ha-expansion-panel outlined>
                  <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
                  <span slot="header">
                    ${n ? "Icone per opzioni" : "Option icons"}
                  </span>
                  <div class="panel-body">
                    <div class="opt-icons-section">
                      <div class="opt-icons-head">
                        <span>
                          ${n ? "Assegna un’icona a un’opzione" : "Assign icon to option"}
                        </span>
                        <button
                          type="button"
                          class="opt-add-btn"
                          @click=${() => {
        const l = [...this._config?.option_icons ?? [], { option: "", icon: "" }];
        this._emitConfig({ ...this._config, option_icons: l });
      }}
                        >
                          + ${n ? "Aggiungi" : "Add"}
                        </button>
                      </div>
                      ${(this._config.option_icons ?? []).map(
        (l, c) => m`
                          <div class="opt-icon-row">
                            <ha-form
                              .hass=${this.hass}
                              .data=${{
          option: l.option ?? "",
          icon: l.icon ?? ""
        }}
                              .schema=${[
          {
            type: "grid",
            name: "",
            schema: [
              { name: "option", selector: { text: {} } },
              { name: "icon", selector: { icon: {} } }
            ]
          }
        ]}
                              .computeLabel=${(p) => p.name === "option" ? n ? "Opzione" : "Option" : n ? "Icona" : "Icon"}
                              @value-changed=${(p) => {
          const h = [...this._config?.option_icons ?? []], g = h[c] ?? { option: "", icon: "" };
          h[c] = {
            option: String(p.detail.value.option ?? g.option ?? ""),
            icon: String(p.detail.value.icon ?? g.icon ?? "")
          }, this._emitConfig({ ...this._config, option_icons: h });
        }}
                            ></ha-form>
                            <button
                              type="button"
                              class="opt-del-btn"
                              aria-label=${n ? "Rimuovi" : "Remove"}
                              @click=${() => {
          const p = [...this._config?.option_icons ?? []];
          p.splice(c, 1);
          const h = { ...this._config, option_icons: p };
          p.length === 0 && delete h.option_icons, this._emitConfig(h);
        }}
                            >
                              ×
                            </button>
                          </div>
                        `
      )}
                    </div>
                  </div>
                </ha-expansion-panel>
              `;
    })() : d}

        ${this._resolvedType() === "remote" ? (() => {
      const n = (this.hass?.language ?? "it").toLowerCase().startsWith("it"), l = {
        type: "custom:m3e-remote-card",
        entity: this._config.entity,
        ...this._config.remote_entity ? { remote_entity: this._config.remote_entity } : {},
        ...this._config.remote_device ? { remote_device: this._config.remote_device } : {},
        ...this._config.remote_config ?? {}
      };
      return m`
                <ha-expansion-panel outlined>
                  <ha-icon slot="leading-icon" icon="mdi:remote"></ha-icon>
                  <span slot="header">
                    ${n ? "Configurazione Telecomando / TV" : "Remote / TV configuration"}
                  </span>
                  <div class="panel-body">
                    <m3e-remote-card-editor
                      .embedded=${!0}
                      .hass=${this.hass}
                      .remoteConfig=${l}
                      @config-changed=${(c) => {
        if (c.stopPropagation(), !this._config) return;
        const {
          type: p,
          entity: h,
          name: g,
          icon: A,
          transparent: R,
          ...w
        } = c.detail.config;
        this._emitConfig({
          ...this._config,
          remote_config: w
        });
      }}
                    ></m3e-remote-card-editor>
                  </div>
                </ha-expansion-panel>
              `;
    })() : d}

        ${this._resolvedType() === "custom" ? (() => {
      const n = (this.hass?.language ?? "it").toLowerCase().startsWith("it");
      return m`
                <ha-expansion-panel outlined>
                  <ha-icon slot="leading-icon" icon="mdi:widgets-outline"></ha-icon>
                  <span slot="header">
                    ${n ? "Moduli Popup Personalizzato (Google Home)" : "Modular Custom Popup"}
                  </span>
                  <div class="panel-body">
                    <m3e-custom-popup-editor
                      .hass=${this.hass}
                      .config=${this._config.custom_popup ?? {}}
                      @m3e-sub-changed=${(l) => {
        l.stopPropagation(), this._config && this._emitConfig({
          ...this._config,
          custom_popup: l.detail.config
        });
      }}
                    ></m3e-custom-popup-editor>
                  </div>
                </ha-expansion-panel>
              `;
    })() : d}

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:list-box"></ha-icon>
          <span slot="header">Features</span>
          <div class="panel-body features-panel">
            ${this._featuresEditorReady ? m`
                  <hui-card-features-editor
                    .hass=${this.hass}
                    .lovelace=${this.lovelace}
                    .context=${o}
                    .stateObj=${t}
                    .features=${i}
                    @features-changed=${this._onFeaturesChanged}
                    @edit-detail-element=${this._onEditDetailElement}
                  ></hui-card-features-editor>
                  ${i.length > 0 ? m`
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
                ` : m`<div class="loading-hint">Caricamento editor Features…</div>`}
          </div>
        </ha-expansion-panel>

        <ha-form
          .hass=${this.hass}
          .data=${{ popup_fullscreen: !!this._config.popup_fullscreen }}
          .schema=${[{ name: "popup_fullscreen", selector: { boolean: {} } }]}
          .computeLabel=${() => "Apri popup a schermo intero"}
          @value-changed=${(n) => {
      this._config && this._emitConfig({
        ...this._config,
        popup_fullscreen: n.detail.value.popup_fullscreen || void 0
      });
    }}
        ></ha-form>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.header}
          .fullscreen=${!!this._config.popup_fullscreen}
          .cardActionOptions=${[
      { value: "toggle_power", label: "Accendi / Spegni entità", icon: "mdi:power" },
      { value: "history", label: "Cronologia", icon: "mdi:history" }
    ]}
          @m3e-header-changed=${(n) => {
      n.stopPropagation(), this._config && this._emitConfig({ ...this._config, header: n.detail.value });
    }}
        ></m3e-popup-header-editor>
      </div>
    `;
  }
};
u.styles = x`:host{display:block}.opt-icons-section{display:flex;flex-direction:column;gap:8px}.opt-icons-head{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:500;color:var(--secondary-text-color)}.opt-add-btn{border:0;border-radius:9999px;padding:6px 12px;background:var(--primary-color);color:var(--text-primary-color,#fff);font:inherit;font-size:12px;font-weight:500;cursor:pointer}.opt-icon-row{display:grid;grid-template-columns:minmax(0,1fr) 36px;gap:8px;align-items:center}.opt-del-btn{width:36px;height:36px;border:0;border-radius:50%;background:transparent;color:var(--secondary-text-color);font-size:20px;cursor:pointer;display:grid;place-items:center}.opt-del-btn:hover{background:color-mix(in srgb,currentColor 10%,transparent)}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}.features-panel{display:flex;flex-direction:column;gap:16px}.features-pos-wrap{padding-top:4px}.loading-hint{font-size:13px;color:var(--secondary-text-color);padding:8px 0}`;
_([
  v({ attribute: !1 })
], u.prototype, "hass", 2);
_([
  v({ attribute: !1 })
], u.prototype, "lovelace", 2);
_([
  b()
], u.prototype, "_config", 2);
_([
  b()
], u.prototype, "_featuresEditorReady", 2);
_([
  b()
], u.prototype, "_subElementEditorConfig", 2);
u = _([
  S("m3e-status-card-editor")
], u);
export {
  u as M3EStatusCardEditor
};
