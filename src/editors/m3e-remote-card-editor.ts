import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import './m3e-optional-settings-editor';
import type { M3eOptionalSettingsConfig } from './m3e-optional-settings-editor';
import type { HomeAssistant } from '../types/home-assistant';
import type {
  M3ERemoteButtonConfig,
  M3ERemoteCardConfig,
  M3ERemoteSelectorConfig,
  M3ERemoteToggleConfig,
} from '../cards/m3e-remote-card';
import { getLocale } from '../utils/i18n';

function normalizeSelectors(
  raw: Array<string | M3ERemoteSelectorConfig> | undefined,
): M3ERemoteSelectorConfig[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => (typeof item === 'string' ? { entity: item } : { ...item }));
}

@customElement('m3e-remote-card-editor')
export class M3ERemoteCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public embedded = false;
  @property({ attribute: false })
  public set remoteConfig(cfg: M3ERemoteCardConfig | undefined) {
    if (cfg) this.setConfig(cfg);
  }
  @state() private _config?: M3ERemoteCardConfig;

  public setConfig(config: M3ERemoteCardConfig): void {
    this._config = {
      pad_mode: 'touchpad',
      show_source_chips: true,
      show_media_controls: true,
      show_channel_rocker: false,
      show_assistant: true,
      ...config,
      extra_buttons: Array.isArray(config.extra_buttons) ? [...config.extra_buttons] : [],
      toggles: Array.isArray(config.toggles) ? [...config.toggles] : [],
      selectors: normalizeSelectors(config.selectors),
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3ERemoteCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onGeneralChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    const next: M3ERemoteCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3ERemoteCardConfig>),
    };
    for (const k of ['media_player_entity', 'icon', 'remote_entity', 'remote_device'] as const) {
      if (!next[k]) delete next[k];
    }
    this._emit(next);
  };

  private _updateToggle(idx: number, patch: Partial<M3ERemoteToggleConfig>): void {
    if (!this._config) return;
    const list = [...(this._config.toggles ?? [])];
    const updated: M3ERemoteToggleConfig = { ...list[idx], ...patch };
    for (const k of ['name', 'entity', 'on_label', 'off_label', 'on_command', 'off_command'] as const) {
      if (!updated[k]) delete updated[k];
    }
    list[idx] = updated;
    this._emit({ ...this._config, toggles: list });
  }

  private _updateSelector(idx: number, patch: Partial<M3ERemoteSelectorConfig>): void {
    if (!this._config) return;
    const list = normalizeSelectors(this._config.selectors);
    const updated: M3ERemoteSelectorConfig = { ...list[idx], ...patch };
    if (!updated.name) delete updated.name;
    if (!updated.icon) delete updated.icon;
    list[idx] = updated;
    this._emit({ ...this._config, selectors: list });
  }

  private _updateButton(idx: number, patch: Partial<M3ERemoteButtonConfig>): void {
    if (!this._config) return;
    const list = [...(this._config.extra_buttons ?? [])];
    const updated: M3ERemoteButtonConfig = { ...list[idx], ...patch };
    for (const k of ['name', 'icon', 'command', 'entity'] as const) {
      if (!updated[k]) delete updated[k];
    }
    list[idx] = updated;
    this._emit({ ...this._config, extra_buttons: list });
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          entity: 'Entità telecomando (remote.* o media_player.*)',
          media_player_entity: 'Media player associato (opzionale)',
          name: 'Nome',
          icon: 'Icona',
          show_source_chips: 'Mostra selettori Sorgente / Audio in basso',
          show_media_controls: 'Mostra controlli riproduzione (Play/Pause)',
          show_channel_rocker: 'Mostra bilanciere canali (CH)',
          show_assistant: 'Mostra tasto Assistente',
          on_label: 'Etichetta On (sinistra)',
          off_label: 'Etichetta Off (destra)',
          on_command: 'Comando o script On (opzionale)',
          off_command: 'Comando o script Off (opzionale)',
          command: 'Comando remoto (es. KEY_MENU)',
          pad_mode: 'Stile pad direzionale',
          transparent: 'Sfondo trasparente',
          remote_entity: 'Entità trasmettitore IR / Remote separata (opzionale)',
          remote_device: 'Device ID IR (opzionale)',
        }
      : {
          entity: 'Remote entity (remote.* or media_player.*)',
          media_player_entity: 'Companion media player (optional)',
          name: 'Name',
          icon: 'Icon',
          show_source_chips: 'Show bottom Source / Sound selectors',
          show_media_controls: 'Show media transport row',
          show_channel_rocker: 'Show channel rocker (CH)',
          show_assistant: 'Show Assistant button',
          on_label: 'On label (left)',
          off_label: 'Off label (right)',
          on_command: 'On command or script (optional)',
          off_command: 'Off command or script (optional)',
          command: 'Remote command (e.g. KEY_MENU)',
          pad_mode: 'Directional pad style',
          transparent: 'Transparent background',
          remote_entity: 'Separate IR / Remote entity (optional)',
          remote_device: 'IR Device ID (optional)',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;
    const toggles = this._config.toggles ?? [];
    const selectors = normalizeSelectors(this._config.selectors);
    const buttons = this._config.extra_buttons ?? [];

    const mainSchema = [
      ...(this.embedded
        ? []
        : [{ name: 'entity', required: true, selector: { entity: { domain: ['remote', 'media_player'] } } }]),
      { name: 'media_player_entity', selector: { entity: { domain: 'media_player' } } },
      ...(this.embedded
        ? []
        : [
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'name', selector: { entity_name: {} }, context: { entity: 'entity' } },
                { name: 'icon', selector: { icon: {} } },
              ],
            },
          ]),
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'show_source_chips', selector: { boolean: {} } },
          { name: 'show_media_controls', selector: { boolean: {} } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'show_channel_rocker', selector: { boolean: {} } },
          { name: 'show_assistant', selector: { boolean: {} } },
        ],
      },
    ];

    const advancedSchema = [
      ...(this.embedded
        ? [
            {
              name: 'pad_mode',
              selector: {
                select: {
                  mode: 'dropdown',
                  options: [
                    { value: 'touchpad', label: 'Touchpad (Google Home)' },
                    { value: 'dpad', label: 'D-Pad (Frecce + OK)' },
                  ],
                },
              },
            },
          ]
        : [
            {
              type: 'grid',
              name: '',
              schema: [
                {
                  name: 'pad_mode',
                  selector: {
                    select: {
                      mode: 'dropdown',
                      options: [
                        { value: 'touchpad', label: 'Touchpad (Google Home)' },
                        { value: 'dpad', label: 'D-Pad (Frecce + OK)' },
                      ],
                    },
                  },
                },
                { name: 'transparent', selector: { boolean: {} } },
              ],
            },
          ]),
      { name: 'remote_entity', selector: { entity: { domain: ['remote', 'media_player'] } } },
      { name: 'remote_device', selector: { text: {} } },
    ];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${mainSchema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onGeneralChanged}
        ></ha-form>

        <!-- Extra Buttons -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
          <span slot="header">
            ${it ? 'Bottoni extra (opzionali)' : 'Extra buttons (optional)'} (${buttons.length})
          </span>
          <div class="panel-body stack">
            ${buttons.map((btn, idx) => html`
              <div class="item-box">
                <div class="item-head">
                  <span>#${idx + 1} · ${btn.name || btn.command || btn.entity || 'Button'}</span>
                  <ha-icon-button
                    class="del-btn"
                    .label=${it ? 'Rimuovi' : 'Remove'}
                    @click=${() => {
                      const next = [...buttons];
                      next.splice(idx, 1);
                      this._emit({ ...this._config!, extra_buttons: next });
                    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </ha-icon-button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${btn}
                  .schema=${[
                    {
                      type: 'grid',
                      name: '',
                      schema: [
                        { name: 'name', selector: { text: {} } },
                        { name: 'icon', selector: { icon: {} } },
                      ],
                    },
                    { name: 'command', selector: { text: {} } },
                    { name: 'entity', selector: { entity: { domain: ['button', 'input_button', 'script', 'scene', 'switch'] } } },
                  ]}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(e: CustomEvent<{ value: Partial<M3ERemoteButtonConfig> }>) =>
                    this._updateButton(idx, e.detail.value)}
                ></ha-form>
              </div>
            `)}
            <ha-button
              appearance="filled"
              size="small"
              @click=${() =>
                this._emit({
                  ...this._config!,
                  extra_buttons: [...buttons, { name: '', icon: 'mdi:apps', command: '' }],
                })}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${it ? 'Aggiungi bottone' : 'Add button'}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <!-- Penultimate: Dual On/Off Toggles (e.g. Art Mode) -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:toggle-switch-outline"></ha-icon>
          <span slot="header">
            ${it ? 'Selettori On/Off (penultimi, es. Art Mode)' : 'On/Off pill toggles (penultimate)'} (${toggles.length})
          </span>
          <div class="panel-body stack">
            ${toggles.map((tog, idx) => html`
              <div class="item-box">
                <div class="item-head">
                  <span>#${idx + 1} · ${tog.name || `${tog.on_label || 'On'} / ${tog.off_label || 'Off'}`}</span>
                  <ha-icon-button
                    class="del-btn"
                    .label=${it ? 'Rimuovi' : 'Remove'}
                    @click=${() => {
                      const next = [...toggles];
                      next.splice(idx, 1);
                      this._emit({ ...this._config!, toggles: next });
                    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </ha-icon-button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${tog}
                  .schema=${[
                    { name: 'entity', selector: { entity: { domain: ['switch', 'input_boolean'] } } },
                    {
                      type: 'grid',
                      name: '',
                      schema: [
                        { name: 'on_label', selector: { text: {} } },
                        { name: 'off_label', selector: { text: {} } },
                      ],
                    },
                    {
                      type: 'grid',
                      name: '',
                      schema: [
                        { name: 'on_command', selector: { text: {} } },
                        { name: 'off_command', selector: { text: {} } },
                      ],
                    },
                  ]}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(e: CustomEvent<{ value: Partial<M3ERemoteToggleConfig> }>) =>
                    this._updateToggle(idx, e.detail.value)}
                ></ha-form>
              </div>
            `)}
            <ha-button
              appearance="filled"
              size="small"
              @click=${() =>
                this._emit({
                  ...this._config!,
                  toggles: [...toggles, { on_label: 'Art On', off_label: 'Art Off' }],
                })}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${it ? 'Aggiungi selettore On/Off' : 'Add On/Off toggle'}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <!-- Last (Always Bottom): GUI-Addable Selectors -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
          <span slot="header">
            ${it ? 'Selettori in fondo (select / input_select)' : 'Bottom selectors (select / input_select)'} (${selectors.length})
          </span>
          <div class="panel-body stack">
            ${selectors.map((sel, idx) => html`
              <div class="item-box">
                <div class="item-head">
                  <span>#${idx + 1} · ${sel.name || sel.entity || (it ? 'Selettore' : 'Selector')}</span>
                  <ha-icon-button
                    class="del-btn"
                    .label=${it ? 'Rimuovi' : 'Remove'}
                    @click=${() => {
                      const next = [...selectors];
                      next.splice(idx, 1);
                      this._emit({ ...this._config!, selectors: next });
                    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                  </ha-icon-button>
                </div>
                <ha-form
                  .hass=${this.hass}
                  .data=${sel}
                  .schema=${[
                    { name: 'entity', required: true, selector: { entity: { domain: ['select', 'input_select'] } } },
                    {
                      type: 'grid',
                      name: '',
                      schema: [
                        { name: 'name', selector: { text: {} } },
                        { name: 'icon', selector: { icon: {} } },
                      ],
                    },
                  ]}
                  .computeLabel=${this._computeLabel}
                  @value-changed=${(e: CustomEvent<{ value: Partial<M3ERemoteSelectorConfig> }>) =>
                    this._updateSelector(idx, e.detail.value)}
                ></ha-form>
              </div>
            `)}
            <ha-button
              appearance="filled"
              size="small"
              @click=${() =>
                this._emit({
                  ...this._config!,
                  selectors: [...selectors, { entity: '' }],
                })}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${it ? 'Aggiungi selettore' : 'Add selector'}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <!-- Advanced / IR -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:remote"></ha-icon>
          <span slot="header">${it ? 'Avanzate e IR' : 'Advanced & IR'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${advancedSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onGeneralChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <m3e-optional-settings-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .options=${['show_device_selectors']}
          .value=${{
            show_device_selectors: Boolean(
              this._config.show_device_selectors ?? this._config.auto_device_selectors,
            ),
          }}
          @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next = { ...this._config, ...e.detail.value };
            delete next.auto_device_selectors;
            this._emit(next);
          }}
        ></m3e-optional-settings-editor>
      </div>
    `;
  }

  static styles = css`
    :host {
      display: block;
    }

    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    ha-expansion-panel {
      display: block;
      --expansion-panel-content-padding: 0;
    }

    .panel-body {
      padding: 12px 16px 16px;
    }

    .stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .item-box {
      padding: 12px;
      border-radius: var(--ha-border-radius-lg, 16px);
      border: 1px solid var(--divider-color, var(--outline-color));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .item-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 600;
      color: var(--secondary-text-color);
    }

    .del-btn {
      color: var(--error-color, #ba1a1a);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-remote-card-editor': M3ERemoteCardEditor;
  }
}
