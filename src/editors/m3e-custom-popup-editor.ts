import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type {
  HomeAssistant,
  M3ECustomPopupConfig,
  M3ECustomPopupIrItem,
  M3ECustomPopupSelectorItem,
} from '../types/home-assistant';

@customElement('m3e-custom-popup-editor')
export class M3ECustomPopupEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public config: M3ECustomPopupConfig = {};

  private get _isIt(): boolean {
    return String(this.hass?.language ?? 'it').toLowerCase().startsWith('it');
  }

  private _emit(next: M3ECustomPopupConfig): void {
    this.dispatchEvent(
      new CustomEvent<{ config: M3ECustomPopupConfig }>('m3e-sub-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onFormChange = (e: CustomEvent<{ value: Partial<M3ECustomPopupConfig> }>): void => {
    e.stopPropagation();
    this._emit({ ...this.config, ...e.detail.value });
  };

  private _addIrItem(): void {
    const items = [...(this.config.single_selector_ir_items ?? [])];
    items.push({ label: '', command: '' });
    this._emit({ ...this.config, single_selector_ir_items: items });
  }

  private _updateIrItem(idx: number, patch: Partial<M3ECustomPopupIrItem>): void {
    const items = [...(this.config.single_selector_ir_items ?? [])];
    items[idx] = { label: items[idx]?.label ?? '', command: items[idx]?.command ?? '', ...patch };
    this._emit({ ...this.config, single_selector_ir_items: items });
  }

  private _removeIrItem(idx: number): void {
    const items = [...(this.config.single_selector_ir_items ?? [])];
    items.splice(idx, 1);
    this._emit({ ...this.config, single_selector_ir_items: items });
  }

  private _addSelector(): void {
    const list = [...(this.config.selectors ?? [])];
    list.push({ entity: '', name: '' });
    this._emit({ ...this.config, selectors: list });
  }

  private _updateSelector(idx: number, patch: Partial<M3ECustomPopupSelectorItem>): void {
    const list = [...(this.config.selectors ?? [])];
    list[idx] = { entity: list[idx]?.entity ?? '', name: list[idx]?.name ?? '', ...patch };
    this._emit({ ...this.config, selectors: list });
  }

  private _removeSelector(idx: number): void {
    const list = [...(this.config.selectors ?? [])];
    list.splice(idx, 1);
    this._emit({ ...this.config, selectors: list });
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, [string, string]> = {
      remote_entity: ['Remote IR condiviso (opzionale)', 'Shared IR Remote (optional)'],
      remote_device: ['Device IR (Broadlink / SmartIR)', 'IR Device (Broadlink / SmartIR)'],
      show_start_stop: ['Abilita Start & Stop', 'Enable Start & Stop'],
      start_stop_entity: ['Entità principale On/Off', 'Main On/Off entity'],
      start_label: ['Etichetta Start', 'Start label'],
      stop_label: ['Etichetta Stop', 'Stop label'],
      start_stop_on_entity: ['Entità / Scena avvio (opz.)', 'Start entity / scene (opt.)'],
      start_stop_on_service: ['Azione / Servizio avvio (es. script.x)', 'Start action / service'],
      start_stop_on_ir: ['Comando IR avvio', 'Start IR command'],
      start_stop_off_entity: ['Entità / Scena stop (opz.)', 'Stop entity / scene (opt.)'],
      start_stop_off_service: ['Azione / Servizio stop', 'Stop action / service'],
      start_stop_off_ir: ['Comando IR stop', 'Stop IR command'],
      show_volume: ['Abilita Volume / Slider', 'Enable Volume / Slider'],
      volume_mode: ['Stile controllo volume', 'Volume control style'],
      volume_entity: ['Entità slider / media_player', 'Slider / media_player entity'],
      volume_name: ['Nome personalizzato', 'Custom name'],
      volume_icon: ['Icona personalizzata', 'Custom icon'],
      volume_up_entity: ['Entità Volume Su (opz.)', 'Volume Up entity (opt.)'],
      volume_up_service: ['Azione Volume Su', 'Volume Up service'],
      volume_up_ir: ['Comando IR Volume Su', 'Volume Up IR command'],
      volume_down_entity: ['Entità Volume Giù (opz.)', 'Volume Down entity (opt.)'],
      volume_down_service: ['Azione Volume Giù', 'Volume Down service'],
      volume_down_ir: ['Comando IR Volume Giù', 'Volume Down IR command'],
      show_mute: ['Abilita bottone Mute / Azione', 'Enable Mute / Action button'],
      mute_mode: ['Comportamento bottone', 'Button behavior'],
      mute_label: ['Etichetta', 'Label'],
      mute_active_label: ['Etichetta da attivo', 'Active label'],
      mute_icon: ['Icona (opzionale)', 'Icon (optional)'],
      mute_entity: ['Entità / Scena / Bottone', 'Entity / Scene / Button'],
      mute_service: ['Azione / Servizio (opz.)', 'Action / Service (opt.)'],
      mute_ir: ['Comando IR (opz.)', 'IR command (opt.)'],
      show_state: ['Abilita testo stato', 'Enable status text'],
      state_entity: ['Entità stato (vuoto = principale)', 'Status entity (empty = main)'],
      state_attribute: ['Attributo (opzionale)', 'Attribute (optional)'],
      state_prefix: ['Prefisso testo', 'Text prefix'],
      show_on_off: ['Abilita On / Off segmentato', 'Enable segmented On / Off'],
      power_entity: ['Entità On / Off', 'Power entity'],
      on_label: ['Etichetta On', 'On label'],
      off_label: ['Etichetta Off', 'Off label'],
      on_entity: ['Entità / Scena On (opz.)', 'On entity / scene (opt.)'],
      on_service: ['Azione On', 'On action / service'],
      on_ir: ['Comando IR On', 'On IR command'],
      off_entity: ['Entità / Scena Off (opz.)', 'Off entity / scene (opt.)'],
      off_service: ['Azione Off', 'Off action / service'],
      off_ir: ['Comando IR Off', 'Off IR command'],
      show_player: ['Abilita pulsanti Media', 'Enable Media controls'],
      media_player_entity: ['Entità media_player (opz.)', 'Media player entity (opt.)'],
      prev_entity: ['Precedente: entità / scena', 'Previous: entity / scene'],
      prev_service: ['Precedente: azione', 'Previous: action'],
      prev_ir: ['Precedente: comando IR', 'Previous: IR command'],
      play_entity: ['Play: entità / scena', 'Play: entity / scene'],
      play_service: ['Play: azione', 'Play: action'],
      play_ir: ['Play: comando IR', 'Play: IR command'],
      pause_entity: ['Pausa: entità / scena', 'Pause: entity / scene'],
      pause_service: ['Pausa: azione', 'Pause: action'],
      pause_ir: ['Pausa: comando IR', 'Pause: IR command'],
      next_entity: ['Successivo: entità / scena', 'Next: entity / scene'],
      next_service: ['Successivo: azione', 'Next: action'],
      next_ir: ['Successivo: comando IR', 'Next: IR command'],
      show_single_selector: ['Abilita Selettore singolo (App/Scene/IR)', 'Enable single Selector'],
      single_selector_name: ['Nome selettore', 'Selector name'],
      single_selector_mode: ['Sorgente opzioni', 'Options source'],
      single_selector_entity: ['Entità sorgente / selettore', 'Source / selector entity'],
      single_selector_scenes: ['Elenco scene / script', 'Scenes / scripts list'],
      show_selectors: ['Abilita griglia Selettori multipli (max 2/riga)', 'Enable Multi-Selectors grid'],
      label: ['Nome voce', 'Item label'],
      command: ['Comando IR', 'IR command'],
      entity: ['Entità selettore', 'Selector entity'],
      name: ['Nome personalizzato', 'Custom name'],
    };
    const hit = labels[schema.name];
    return hit ? (it ? hit[0] : hit[1]) : schema.name;
  };

  protected render() {
    if (!this.hass) return nothing;
    const it = this._isIt;
    const cfg = this.config ?? {};
    const volMode = cfg.volume_mode ?? 'slider';
    const singleMode = cfg.single_selector_mode ?? 'entity';
    const irItems = cfg.single_selector_ir_items ?? [];
    const multiSelectors = cfg.selectors ?? [];

    return html`
      <div class="editor-root" @value-changed=${(e: Event) => e.stopPropagation()}>
        <ha-form
          .hass=${this.hass}
          .data=${cfg}
          .schema=${[
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'remote_entity', selector: { entity: { domain: 'remote' } } },
                { name: 'remote_device', selector: { text: {} } },
              ],
            },
          ]}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onFormChange}
        ></ha-form>

        <!-- 1. Start & Stop -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:play-circle-outline"></ha-icon>
          <div slot="header">1. Start & Stop ${cfg.show_start_stop ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[
                { name: 'show_start_stop', selector: { boolean: {} } },
                ...(cfg.show_start_stop
                  ? [
                      { name: 'start_stop_entity', selector: { entity: {} } },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'start_label', selector: { text: {} } },
                          { name: 'stop_label', selector: { text: {} } },
                        ],
                      },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'start_stop_on_entity', selector: { entity: {} } },
                          { name: 'start_stop_on_service', selector: { text: {} } },
                          { name: 'start_stop_on_ir', selector: { text: {} } },
                        ],
                      },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'start_stop_off_entity', selector: { entity: {} } },
                          { name: 'start_stop_off_service', selector: { text: {} } },
                          { name: 'start_stop_off_ir', selector: { text: {} } },
                        ],
                      },
                    ]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 2. Volume -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:volume-high"></ha-icon>
          <div slot="header">2. Volume / Slider ${cfg.show_volume ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[
                { name: 'show_volume', selector: { boolean: {} } },
                ...(cfg.show_volume
                  ? [
                      {
                        name: 'volume_mode',
                        selector: {
                          select: {
                            mode: 'dropdown',
                            options: [
                              { value: 'slider', label: it ? 'Slider verticale (capsula)' : 'Vertical slider' },
                              { value: 'buttons', label: it ? 'Pulsanti Up / Down' : 'Up / Down buttons' },
                            ],
                          },
                        },
                      },
                      { name: 'volume_entity', selector: { entity: {} } },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'volume_name', selector: { text: {} } },
                          { name: 'volume_icon', selector: { icon: {} } },
                        ],
                      },
                      ...(volMode === 'buttons'
                        ? [
                            {
                              type: 'grid',
                              name: '',
                              schema: [
                                { name: 'volume_up_entity', selector: { entity: {} } },
                                { name: 'volume_up_service', selector: { text: {} } },
                                { name: 'volume_up_ir', selector: { text: {} } },
                              ],
                            },
                            {
                              type: 'grid',
                              name: '',
                              schema: [
                                { name: 'volume_down_entity', selector: { entity: {} } },
                                { name: 'volume_down_service', selector: { text: {} } },
                                { name: 'volume_down_ir', selector: { text: {} } },
                              ],
                            },
                          ]
                        : []),
                    ]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 3. Mute / Custom Action -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:volume-off"></ha-icon>
          <div slot="header">3. ${it ? 'Bottone Mute / Azione' : 'Mute / Action'} ${cfg.show_mute ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[
                { name: 'show_mute', selector: { boolean: {} } },
                ...(cfg.show_mute
                  ? [
                      {
                        name: 'mute_mode',
                        selector: {
                          select: {
                            mode: 'dropdown',
                            options: [
                              { value: 'toggle', label: 'Toggle' },
                              { value: 'on', label: it ? 'Solo On' : 'On only' },
                              { value: 'off', label: it ? 'Solo Off' : 'Off only' },
                              { value: 'action', label: it ? 'Azione / IR custom' : 'Custom action / IR' },
                            ],
                          },
                        },
                      },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'mute_label', selector: { text: {} } },
                          { name: 'mute_active_label', selector: { text: {} } },
                        ],
                      },
                      { name: 'mute_icon', selector: { icon: {} } },
                      { name: 'mute_entity', selector: { entity: {} } },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'mute_service', selector: { text: {} } },
                          { name: 'mute_ir', selector: { text: {} } },
                        ],
                      },
                    ]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 4. Status -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:information-outline"></ha-icon>
          <div slot="header">4. ${it ? 'Stato' : 'Status'} ${cfg.show_state ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[
                { name: 'show_state', selector: { boolean: {} } },
                ...(cfg.show_state
                  ? [
                      { name: 'state_entity', selector: { entity: {} } },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'state_attribute', selector: { text: {} } },
                          { name: 'state_prefix', selector: { text: {} } },
                        ],
                      },
                    ]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 5. On / Off Segmented -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:power"></ha-icon>
          <div slot="header">5. On / Off ${cfg.show_on_off ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[
                { name: 'show_on_off', selector: { boolean: {} } },
                ...(cfg.show_on_off
                  ? [
                      { name: 'power_entity', selector: { entity: {} } },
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
                          { name: 'on_entity', selector: { entity: {} } },
                          { name: 'on_service', selector: { text: {} } },
                          { name: 'on_ir', selector: { text: {} } },
                        ],
                      },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'off_entity', selector: { entity: {} } },
                          { name: 'off_service', selector: { text: {} } },
                          { name: 'off_ir', selector: { text: {} } },
                        ],
                      },
                    ]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 6. Media Transport -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:play-pause"></ha-icon>
          <div slot="header">6. ${it ? 'Controlli Media' : 'Media Controls'} ${cfg.show_player ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[
                { name: 'show_player', selector: { boolean: {} } },
                ...(cfg.show_player
                  ? [
                      { name: 'media_player_entity', selector: { entity: { domain: 'media_player' } } },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'prev_entity', selector: { entity: {} } },
                          { name: 'prev_service', selector: { text: {} } },
                          { name: 'prev_ir', selector: { text: {} } },
                        ],
                      },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'play_entity', selector: { entity: {} } },
                          { name: 'play_service', selector: { text: {} } },
                          { name: 'play_ir', selector: { text: {} } },
                        ],
                      },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'pause_entity', selector: { entity: {} } },
                          { name: 'pause_service', selector: { text: {} } },
                          { name: 'pause_ir', selector: { text: {} } },
                        ],
                      },
                      {
                        type: 'grid',
                        name: '',
                        schema: [
                          { name: 'next_entity', selector: { entity: {} } },
                          { name: 'next_service', selector: { text: {} } },
                          { name: 'next_ir', selector: { text: {} } },
                        ],
                      },
                    ]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- 7. Single App / Scene / IR Selector -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:apps"></ha-icon>
          <div slot="header">7. ${it ? 'Selettore App / Scene / IR' : 'Single Selector'} ${cfg.show_single_selector ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[
                { name: 'show_single_selector', selector: { boolean: {} } },
                ...(cfg.show_single_selector
                  ? [
                      { name: 'single_selector_name', selector: { text: {} } },
                      {
                        name: 'single_selector_mode',
                        selector: {
                          select: {
                            mode: 'dropdown',
                            options: [
                              { value: 'entity', label: it ? 'Entità (select / media_player)' : 'Entity' },
                              { value: 'scenes', label: it ? 'Elenco Scene / Script' : 'Scenes / Scripts list' },
                              { value: 'ir_commands', label: it ? 'Comandi IR personalizzati' : 'Custom IR commands' },
                            ],
                          },
                        },
                      },
                      ...(singleMode === 'entity'
                        ? [{ name: 'single_selector_entity', selector: { entity: {} } }]
                        : singleMode === 'scenes'
                          ? [{ name: 'single_selector_scenes', selector: { entity: { multiple: true } } }]
                          : []),
                    ]
                  : []),
              ]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>

            ${cfg.show_single_selector && singleMode === 'ir_commands'
              ? html`
                  <div class="list-header">
                    <span>${it ? 'Comandi IR' : 'IR commands'}</span>
                    <button type="button" class="add-btn" @click=${this._addIrItem}>
                      + ${it ? 'Aggiungi' : 'Add'}
                    </button>
                  </div>
                  ${irItems.map(
                    (item, idx) => html`
                      <div class="list-row">
                        <ha-form
                          .hass=${this.hass}
                          .data=${item}
                          .schema=${[
                            {
                              type: 'grid',
                              name: '',
                              schema: [
                                { name: 'label', selector: { text: {} } },
                                { name: 'command', selector: { text: {} } },
                              ],
                            },
                          ]}
                          .computeLabel=${this._computeLabel}
                          @value-changed=${(e: CustomEvent<{ value: Partial<M3ECustomPopupIrItem> }>) => {
                            e.stopPropagation();
                            this._updateIrItem(idx, e.detail.value);
                          }}
                        ></ha-form>
                        <button type="button" class="del-btn" @click=${() => this._removeIrItem(idx)}>
                          ✕
                        </button>
                      </div>
                    `,
                  )}
                `
              : nothing}
          </div>
        </ha-expansion-panel>

        <!-- 8. Multiple Selectors Grid -->
        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:view-grid-outline"></ha-icon>
          <div slot="header">8. ${it ? 'Selettori multipli (2/riga)' : 'Multi Selectors'} ${cfg.show_selectors ? '✓' : ''}</div>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${[{ name: 'show_selectors', selector: { boolean: {} } }]}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChange}
            ></ha-form>

            ${cfg.show_selectors
              ? html`
                  <div class="list-header">
                    <span>${it ? 'Selettori collegati' : 'Linked selectors'}</span>
                    <button type="button" class="add-btn" @click=${this._addSelector}>
                      + ${it ? 'Aggiungi' : 'Add'}
                    </button>
                  </div>
                  ${multiSelectors.map(
                    (sel, idx) => html`
                      <div class="list-row">
                        <ha-form
                          .hass=${this.hass}
                          .data=${sel}
                          .schema=${[
                            {
                              type: 'grid',
                              name: '',
                              schema: [
                                {
                                  name: 'entity',
                                  selector: {
                                    entity: { domain: ['select', 'input_select', 'media_player', 'light'] },
                                  },
                                },
                                { name: 'name', selector: { text: {} } },
                              ],
                            },
                          ]}
                          .computeLabel=${this._computeLabel}
                          @value-changed=${(
                            e: CustomEvent<{ value: Partial<M3ECustomPopupSelectorItem> }>,
                          ) => {
                            e.stopPropagation();
                            this._updateSelector(idx, e.detail.value);
                          }}
                        ></ha-form>
                        <button type="button" class="del-btn" @click=${() => this._removeSelector(idx)}>
                          ✕
                        </button>
                      </div>
                    `,
                  )}
                `
              : nothing}
          </div>
        </ha-expansion-panel>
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

    .panel-body {
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .list-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 500;
      color: var(--secondary-text-color);
    }

    .add-btn {
      border: 0;
      border-radius: 9999px;
      padding: 6px 12px;
      background: var(--primary-color);
      color: var(--text-primary-color, #fff);
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .list-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }

    .list-row ha-form {
      flex: 1 1 auto;
      min-width: 0;
    }

    .del-btn {
      flex: 0 0 32px;
      height: 32px;
      margin-top: 8px;
      border: 0;
      border-radius: 9999px;
      background: var(--secondary-background-color, rgba(127, 127, 127, 0.14));
      color: var(--primary-text-color);
      cursor: pointer;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-custom-popup-editor': M3ECustomPopupEditor;
  }
}
