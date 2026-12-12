import { i as _, g as u, A as f, b as m, a as g, n as p, r as b, t as y } from "./index-a8CnVCab.js";
var v = Object.defineProperty, $ = Object.getOwnPropertyDescriptor, d = (e, t, o, a) => {
  for (var i = a > 1 ? void 0 : a ? $(t, o) : t, r = e.length - 1, n; r >= 0; r--)
    (n = e[r]) && (i = (a ? n(t, o, i) : n(i)) || i);
  return a && i && v(t, o, i), i;
};
function h(e) {
  return Array.isArray(e) ? e.map((t) => typeof t == "string" ? { entity: t } : { ...t }) : [];
}
let c = class extends _ {
  constructor() {
    super(...arguments), this.embedded = !1, this._onGeneralChanged = (e) => {
      if (!this._config) return;
      const t = {
        ...this._config,
        ...e.detail.value
      };
      for (const o of ["media_player_entity", "icon", "remote_entity", "remote_device"])
        t[o] || delete t[o];
      this._emit(t);
    }, this._computeLabel = (e) => (this._isIt ? {
      entity: "Entità telecomando (remote.* o media_player.*)",
      media_player_entity: "Media player associato (opzionale)",
      name: "Nome",
      icon: "Icona",
      show_source_chips: "Mostra selettori Sorgente / Audio in basso",
      show_media_controls: "Mostra controlli riproduzione (Play/Pause)",
      show_channel_rocker: "Mostra bilanciere canali (CH)",
      show_assistant: "Mostra tasto Assistente",
      on_label: "Etichetta On (sinistra)",
      off_label: "Etichetta Off (destra)",
      on_command: "Comando o script On (opzionale)",
      off_command: "Comando o script Off (opzionale)",
      command: "Comando remoto (es. KEY_MENU)",
      pad_mode: "Stile pad direzionale",
      transparent: "Sfondo trasparente",
      remote_entity: "Entità trasmettitore IR / Remote separata (opzionale)",
      remote_device: "Device ID IR (opzionale)"
    } : {
      entity: "Remote entity (remote.* or media_player.*)",
      media_player_entity: "Companion media player (optional)",
      name: "Name",
      icon: "Icon",
      show_source_chips: "Show bottom Source / Sound selectors",
      show_media_controls: "Show media transport row",
      show_channel_rocker: "Show channel rocker (CH)",
      show_assistant: "Show Assistant button",
      on_label: "On label (left)",
      off_label: "Off label (right)",
      on_command: "On command or script (optional)",
      off_command: "Off command or script (optional)",
      command: "Remote command (e.g. KEY_MENU)",
      pad_mode: "Directional pad style",
      transparent: "Transparent background",
      remote_entity: "Separate IR / Remote entity (optional)",
      remote_device: "IR Device ID (optional)"
    })[e.name] ?? e.name;
  }
  set remoteConfig(e) {
    e && this.setConfig(e);
  }
  setConfig(e) {
    this._config = {
      pad_mode: "touchpad",
      show_source_chips: !0,
      show_media_controls: !0,
      show_channel_rocker: !1,
      show_assistant: !0,
      ...e,
      extra_buttons: Array.isArray(e.extra_buttons) ? [...e.extra_buttons] : [],
      toggles: Array.isArray(e.toggles) ? [...e.toggles] : [],
      selectors: h(e.selectors)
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
  _updateToggle(e, t) {
    if (!this._config) return;
    const o = [...this._config.toggles ?? []], a = { ...o[e], ...t };
    for (const i of ["name", "entity", "on_label", "off_label", "on_command", "off_command"])
      a[i] || delete a[i];
    o[e] = a, this._emit({ ...this._config, toggles: o });
  }
  _updateSelector(e, t) {
    if (!this._config) return;
    const o = h(this._config.selectors), a = { ...o[e], ...t };
    a.name || delete a.name, a.icon || delete a.icon, o[e] = a, this._emit({ ...this._config, selectors: o });
  }
  _updateButton(e, t) {
    if (!this._config) return;
    const o = [...this._config.extra_buttons ?? []], a = { ...o[e], ...t };
    for (const i of ["name", "icon", "command", "entity"])
      a[i] || delete a[i];
    o[e] = a, this._emit({ ...this._config, extra_buttons: o });
  }
  render() {
    if (!this.hass || !this._config) return f;
    const e = this._isIt, t = this._config.toggles ?? [], o = h(this._config.selectors), a = this._config.extra_buttons ?? [], i = [
      ...this.embedded ? [] : [{ name: "entity", required: !0, selector: { entity: { domain: ["remote", "media_player"] } } }],
      { name: "media_player_entity", selector: { entity: { domain: "media_player" } } },
      ...this.embedded ? [] : [
        {
          type: "grid",
          name: "",
          schema: [
            { name: "name", selector: { entity_name: {} }, context: { entity: "entity" } },
            { name: "icon", selector: { icon: {} } }
          ]
        }
      ],
      {
        type: "grid",
        name: "",
        schema: [
          { name: "show_source_chips", selector: { boolean: {} } },
          { name: "show_media_controls", selector: { boolean: {} } }
        ]
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "show_channel_rocker", selector: { boolean: {} } },
          { name: "show_assistant", selector: { boolean: {} } }
        ]
      }
    ], r = [
      ...this.embedded ? [
        {
          name: "pad_mode",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "touchpad", label: "Touchpad (Google Home)" },
                { value: "dpad", label: "D-Pad (Frecce + OK)" }
              ]
            }
          }
        }
      ] : [
        {
          type: "grid",
          name: "",
          schema: [
            {
              name: "pad_mode",
              selector: {
                select: {
                  mode: "dropdown",
                  options: [
                    { value: "touchpad", label: "Touchpad (Google Home)" },
                    { value: "dpad", label: "D-Pad (Frecce + OK)" }
                  ]
                }
              }
            },
            { name: "transparent", selector: { boolean: {} } }
          ]
        }
      ],
      { name: "remote_entity", selector: { entity: { domain: ["remote", "media_player"] } } },
      { name: "remote_device", selector: { text: {} } }
    ];
    return m`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${i}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onGeneralChanged}
        ></ha-form>

        <!-- Extra Buttons -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
          <span slot="header">
            ${e ? "Bottoni extra (opzionali)" : "Extra buttons (optional)"} (${a.length})
          </span>
          <div class="panel-body stack">
            ${a.map((n, l) => m`
              <div class="item-box">
                <div class="item-head">
                  <span>#${l + 1} · ${n.name || n.command || n.entity || "Button"}</span>
                  <ha-icon-button
                    class="del-btn"
                    .label=${e ? "Rimuovi" : "Remove"}
                    @click=${() => {
      const s = [...a];
      s.splice(l, 1), this._emit({ ...this._config, extra_buttons: s });
    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </ha-icon-button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${n}
                  .schema=${[
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      },
      { name: "command", selector: { text: {} } },
      { name: "entity", selector: { entity: { domain: ["button", "input_button", "script", "scene", "switch"] } } }
    ]}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(s) => this._updateButton(l, s.detail.value)}
                ></ha-form>
              </div>
            `)}
            <ha-button
              appearance="filled"
              size="small"
              @click=${() => this._emit({
      ...this._config,
      extra_buttons: [...a, { name: "", icon: "mdi:apps", command: "" }]
    })}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${e ? "Aggiungi bottone" : "Add button"}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <!-- Penultimate: Dual On/Off Toggles (e.g. Art Mode) -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:toggle-switch-outline"></ha-icon>
          <span slot="header">
            ${e ? "Selettori On/Off (penultimi, es. Art Mode)" : "On/Off pill toggles (penultimate)"} (${t.length})
          </span>
          <div class="panel-body stack">
            ${t.map((n, l) => m`
              <div class="item-box">
                <div class="item-head">
                  <span>#${l + 1} · ${n.name || `${n.on_label || "On"} / ${n.off_label || "Off"}`}</span>
                  <ha-icon-button
                    class="del-btn"
                    .label=${e ? "Rimuovi" : "Remove"}
                    @click=${() => {
      const s = [...t];
      s.splice(l, 1), this._emit({ ...this._config, toggles: s });
    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </ha-icon-button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${n}
                  .schema=${[
      { name: "entity", selector: { entity: { domain: ["switch", "input_boolean"] } } },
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
          { name: "on_command", selector: { text: {} } },
          { name: "off_command", selector: { text: {} } }
        ]
      }
    ]}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(s) => this._updateToggle(l, s.detail.value)}
                ></ha-form>
              </div>
            `)}
            <ha-button
              appearance="filled"
              size="small"
              @click=${() => this._emit({
      ...this._config,
      toggles: [...t, { on_label: "Art On", off_label: "Art Off" }]
    })}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${e ? "Aggiungi selettore On/Off" : "Add On/Off toggle"}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <!-- Last (Always Bottom): GUI-Addable Selectors -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
          <span slot="header">
            ${e ? "Selettori in fondo (select / input_select)" : "Bottom selectors (select / input_select)"} (${o.length})
          </span>
          <div class="panel-body stack">
            ${o.map((n, l) => m`
              <div class="item-box">
                <div class="item-head">
                  <span>#${l + 1} · ${n.name || n.entity || (e ? "Selettore" : "Selector")}</span>
                  <ha-icon-button
                    class="del-btn"
                    .label=${e ? "Rimuovi" : "Remove"}
                    @click=${() => {
      const s = [...o];
      s.splice(l, 1), this._emit({ ...this._config, selectors: s });
    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </ha-icon-button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${n}
                  .schema=${[
      { name: "entity", required: !0, selector: { entity: { domain: ["select", "input_select"] } } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } }
        ]
      }
    ]}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(s) => this._updateSelector(l, s.detail.value)}
                ></ha-form>
              </div>
            `)}
            <ha-button
              appearance="filled"
              size="small"
              @click=${() => this._emit({
      ...this._config,
      selectors: [...o, { entity: "" }]
    })}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${e ? "Aggiungi selettore" : "Add selector"}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <!-- Advanced / IR -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:remote"></ha-icon>
          <span slot="header">${e ? "Avanzate e IR" : "Advanced & IR"}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${r}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onGeneralChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }
};
c.styles = g`:host{display:block}.editor-root{display:flex;flex-direction:column;gap:12px}ha-expansion-panel{display:block;--expansion-panel-content-padding:0}.panel-body{padding:12px 16px 16px}.stack{display:flex;flex-direction:column;gap:12px}.item-box{padding:12px;border-radius:var(--ha-border-radius-lg,16px);border:1px solid var(--divider-color,var(--outline-color));display:flex;flex-direction:column;gap:10px}.item-head{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:600;color:var(--secondary-text-color)}.del-btn{color:var(--error-color,#ba1a1a)}`;
d([
  p({ attribute: !1 })
], c.prototype, "hass", 2);
d([
  p({ type: Boolean })
], c.prototype, "embedded", 2);
d([
  p({ attribute: !1 })
], c.prototype, "remoteConfig", 1);
d([
  b()
], c.prototype, "_config", 2);
c = d([
  y("m3e-remote-card-editor")
], c);
export {
  c as M3ERemoteCardEditor
};
