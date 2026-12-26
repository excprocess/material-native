import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HomeAssistant,
  M3EStatusCardConfig,
  M3EStatusPopupType,
} from '../types/home-assistant';
import type { M3ERemoteCardConfig } from '../cards/m3e-remote-card';
import {
  ensureCardFeaturesEditorLoaded,
  type LovelaceCardFeatureConfig,
  type M3EFeaturesPosition,
  type SubElementEditorConfig,
} from '../utils/ha-card-features';
import { findSiblingEntityId } from '../utils/remote-commands';
import '../utils/m3e-feature-sub-editor';
import './m3e-remote-card-editor';
import './m3e-custom-popup-editor';
import './m3e-popup-header-editor';
import './m3e-dynamic-icon-editor';
import type { M3eDynamicIconConfig } from '../utils/dynamic-icon-paths';
import './m3e-alert-mode-editor';
import './m3e-optional-settings-editor';
import '../utils/confirm-action';
import { supportsConfirmToggle, type M3eConfirmConfig } from '../utils/confirm-action';
import {
  STATUS_POPUP_TYPE_FIELD,
  buildMediaProgressStyleField,
  normalizeCardStyle,
  resolveStatusPopupType,
  renderSharedPopupHeaderControls,
  renderSharedOptionalControls,
  renderSharedSliderControls,
  supportsBinaryOnOffIcons,
} from '../utils/status-popup-shared';
import { m3eEditorStyles } from '../styles/m3e-editor-styles';

@customElement('m3e-status-card-editor')
export class M3EStatusCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public lovelace?: unknown;
  @state() private _config?: M3EStatusCardConfig;
  @state() private _featuresEditorReady = false;
  @state() private _subElementEditorConfig?: SubElementEditorConfig;

  public connectedCallback(): void {
    super.connectedCallback();
    void ensureCardFeaturesEditorLoaded().then((ok) => {
      if (ok) this._featuresEditorReady = true;
    });
  }

  public setConfig(config: M3EStatusCardConfig): void {
    this._config = {
      show_chevron: config.show_chevron !== false,
      ...config,
      card_style: normalizeCardStyle(config.card_style),
    };
  }

  private get _isIt(): boolean {
    const lang =
      (this.hass as unknown as { locale?: { language?: string } })?.locale?.language ??
      this.hass?.language ??
      'it';
    return String(lang).toLowerCase().startsWith('it');
  }

  private _resolvedType(): Exclude<M3EStatusPopupType, 'auto'> {
    return resolveStatusPopupType(this.hass, this._config?.entity, this._config?.popup_type);
  }

  private _buildEntitySchema(): unknown[] {
    const isIt = String(this.hass?.language ?? 'it').toLowerCase().startsWith('it');
    const isMedia = this._resolvedType() === 'media';
    return [
      { name: 'entity', required: true, selector: { entity: {} } },
      STATUS_POPUP_TYPE_FIELD,
      ...(isMedia ? [buildMediaProgressStyleField(isIt)] : []),
    ];
  }

  private _buildContentSchema(): unknown[] {
    const type = this._resolvedType();
    const isBinaryIcons = supportsBinaryOnOffIcons(this.hass, this._config?.entity);

    const schema: unknown[] = [
      {
        name: 'name',
        selector: { entity_name: {} },
        context: { entity: 'entity' },
      },
      {
        name: 'card_style',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'default', label: 'Google Home' },
              { value: 'pill', label: 'Pillola piena' },
              { value: 'expressive', label: 'M3 Expressive' },
              { value: 'compact', label: 'Compatta' },
            ],
          },
        },
      },
      ...(isBinaryIcons
        ? [
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'icon_active', selector: { icon: {} } },
                { name: 'icon_inactive', selector: { icon: {} } },
              ],
            },
          ]
        : [{ name: 'icon', selector: { icon: {} } }]),
      { name: 'use_entity_icon', selector: { boolean: {} } },
      { name: 'show_entity_picture', selector: { boolean: {} } },
      { name: 'hide_state', selector: { boolean: {} } },
      { name: 'show_chevron', selector: { boolean: {} } },
    ];

    if (!this._config?.hide_state) {
      schema.push({
        name: 'state_content',
        selector: { ui_state_content: { allow_name: false } },
        context: { filter_entity: 'entity' },
      });
    }

    if (type === 'plant') {
      const isPlantDomain = Boolean(this._config?.entity?.startsWith('plant.'));
      schema.push({ name: 'show_history', selector: { boolean: {} } });
      if (!isPlantDomain) {
        schema.push(
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'moisture_entity', selector: { entity: { domain: 'sensor' } } },
              { name: 'illuminance_entity', selector: { entity: { domain: 'sensor' } } },
            ],
          },
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'temperature_entity', selector: { entity: { domain: 'sensor' } } },
              { name: 'humidity_entity', selector: { entity: { domain: 'sensor' } } },
            ],
          },
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'conductivity_entity', selector: { entity: { domain: 'sensor' } } },
              { name: 'battery_entity', selector: { entity: { domain: 'sensor' } } },
            ],
          },
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'dli_entity', selector: { entity: { domain: 'sensor' } } },
              { name: 'vpd_entity', selector: { entity: { domain: 'sensor' } } },
            ],
          },
        );
      }
    } else if (type === 'lock') {
      schema.push({
        name: 'door_sensor_entity',
        selector: { entity: { domain: 'binary_sensor' } },
      });
    } else if (type === 'custom') {
      schema.push(
        { name: 'active_state', selector: { text: {} } },
        {
          type: 'grid',
          name: '',
          schema: [
            { name: 'label_active', selector: { text: {} } },
            { name: 'label_inactive', selector: { text: {} } },
          ],
        },
        { name: 'status_entity', selector: { entity: {} } },
        { name: 'extra_entities', selector: { entity: { multiple: true } } },
      );
    } else if (type === 'sensor') {
      schema.push(
        { name: 'active_state', selector: { text: {} } },
        {
          type: 'grid',
          name: '',
          schema: [
            { name: 'label_active', selector: { text: {} } },
            { name: 'label_inactive', selector: { text: {} } },
          ],
        },
        { name: 'secondary_entity', selector: { entity: {} } },
        { name: 'extra_entities', selector: { entity: { multiple: true } } },
      );
    } else if (type === 'power_strip' || type === 'container') {
      schema.push({ name: 'extra_entities', selector: { entity: { multiple: true } } });
      if (type === 'container') {
        schema.push({ name: 'status_entity', selector: { entity: {} } });
      }
    } else if (type === 'climate') {
      schema.push({
        name: 'outdoor_entity',
        selector: { entity: { domain: 'sensor' } },
      });
    } else if (type === 'media' || type === 'remote') {
      schema.push({ name: 'status_entity', selector: { entity: {} } });
    }

    return schema;
  }

  private _buildInteractionsSchema(): unknown[] {
    const type = this._resolvedType();
    const needsNav =
      this._config?.tap_action === 'navigate' || this._config?.hold_action === 'navigate';

    const schema: unknown[] = [
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'tap_action',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'popup', label: 'Apri popup M3E' },
                  { value: 'toggle', label: 'Toggle stato' },
                  { value: 'navigate', label: 'Naviga / Apri Pop-up (#hash)' },
                  { value: 'more-info', label: 'Schermata nativa HA' },
                  { value: 'none', label: 'Nessuna' },
                ],
              },
            },
          },
          {
            name: 'hold_action',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'popup', label: 'Apri popup M3E' },
                  { value: 'more-info', label: 'Schermata nativa HA' },
                  { value: 'navigate', label: 'Naviga / Apri Pop-up (#hash)' },
                  { value: 'none', label: 'Nessuna' },
                ],
              },
            },
          },
        ],
      },
    ];

    if (needsNav) {
      schema.push({ name: 'navigation_path', selector: { navigation: {} } });
    }

    if (type === 'media') {
      schema.push({
        name: 'media_controls_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'popup', label: 'Popup Now Playing M3E (predefinito)' },
              { value: 'more-info', label: 'Dettagli nativi Home Assistant (More-info)' },
            ],
          },
        },
      });
    } else if (type === 'remote') {
      schema.push(
        {
          name: 'remote_entity',
          selector: { entity: { domain: ['remote', 'media_player'] } },
        },
        { name: 'remote_device', selector: { text: {} } },
        { name: 'remote_show_nav', selector: { boolean: {} } },
        {
          type: 'expandable',
          title: 'Pulsanti Telecomando (Entità button/script o comandi remote)',
          name: 'remote_buttons',
          schema: [
            { name: 'dpad_up', selector: { text: {} } },
            { name: 'dpad_down', selector: { text: {} } },
            { name: 'dpad_left', selector: { text: {} } },
            { name: 'dpad_right', selector: { text: {} } },
            { name: 'dpad_center', selector: { text: {} } },
            { name: 'back', selector: { text: {} } },
            { name: 'home', selector: { text: {} } },
            { name: 'assist', selector: { text: {} } },
            { name: 'volume_up', selector: { text: {} } },
            { name: 'volume_down', selector: { text: {} } },
            { name: 'mute', selector: { text: {} } },
            { name: 'unmute', selector: { text: {} } },
            { name: 'power_on', selector: { text: {} } },
            { name: 'power_off', selector: { text: {} } },
            { name: 'play', selector: { text: {} } },
            { name: 'pause', selector: { text: {} } },
            { name: 'prev', selector: { text: {} } },
            { name: 'next', selector: { text: {} } },
            { name: 'ch_up', selector: { text: {} } },
            { name: 'ch_down', selector: { text: {} } },
          ],
        },
      );
    }

    return schema;
  }

  private _buildFeaturesPositionSchema(): unknown[] {
    return [
      {
        name: 'features_position',
        selector: {
          select: {
            mode: 'box',
            options: [
              {
                value: 'bottom',
                label: 'Bottom',
                description: 'Mostra tutte le feature impilate sotto la tile',
              },
              {
                value: 'inline',
                label: 'Inline',
                description: 'Mostra le feature affiancate a destra del titolo',
              },
            ],
          },
        },
      },
    ];
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = {
      entity: it ? 'Entità principale' : 'Primary entity',
      status_entity: it ? 'Entità stato dispositivo' : 'Device status entity',
      name: it ? 'Nome' : 'Name',
      card_style: it ? 'Design della pillola' : 'Pill design',
      use_entity_icon: it ? 'Usa icona entità HA' : 'Use HA entity icon',
      show_entity_picture: it ? 'Mostra entity picture' : 'Show entity picture',
      hide_state: it ? 'Nascondi stato' : 'Hide state',
      show_chevron: it ? 'Mostra freccia' : 'Show chevron',
      state_content: it ? 'Contenuto stato' : 'State content',
      icon: it ? 'Icona' : 'Icon',
      icon_active: it ? 'Icona attivo' : 'Active icon',
      icon_inactive: it ? 'Icona inattivo' : 'Inactive icon',
      active_state: it ? 'Stati attivi personalizzati' : 'Custom active states',
      label_active: it ? 'Testo stato attivo' : 'Active state text',
      label_inactive: it ? 'Testo stato inattivo' : 'Inactive state text',
      popup_type: it ? 'Tipo popup' : 'Popup type',
      show_history: it ? 'Mostra grafico storico nel popup' : 'Show history chart in popup',
      moisture_entity: it ? 'Sensore umidità terreno' : 'Soil moisture sensor',
      illuminance_entity: it ? 'Sensore illuminazione' : 'Illuminance sensor',
      temperature_entity: it ? 'Sensore temperatura' : 'Temperature sensor',
      humidity_entity: it ? 'Sensore umidità aria' : 'Air humidity sensor',
      conductivity_entity: it ? 'Sensore conduttività' : 'Conductivity sensor',
      dli_entity: it ? 'Sensore DLI' : 'DLI sensor',
      vpd_entity: it ? 'Sensore VPD' : 'VPD sensor',
      battery_entity: it ? 'Sensore batteria' : 'Battery sensor',
      tap_action: it ? 'Azione al tocco' : 'Tap action',
      hold_action: it ? 'Azione pressione prolungata' : 'Hold action',
      navigation_path: it ? 'Percorso di navigazione' : 'Navigation path',
      secondary_entity: it ? 'Entità secondaria' : 'Secondary entity',
      extra_entities:
        this._resolvedType() === 'power_strip'
          ? it
            ? 'Prese della multipresa'
            : 'Power strip outlets'
          : it
            ? 'Entità aggiuntive nel popup'
            : 'Extra popup entities',
      outdoor_entity: it ? 'Temperatura esterna' : 'Outdoor temperature',
      door_sensor_entity: it ? 'Sensore porta o finestra' : 'Door or window sensor',
      media_controls_action: it ? 'Azione controlli media' : 'Media controls action',
      features_position: it ? 'Posizione Features' : 'Features position',
      remote_entity: it ? 'Entità Remote' : 'Remote entity',
      remote_device: it ? 'Device ID trasmettitore' : 'Transmitter device ID',
      remote_show_nav: it ? 'Mostra Touchpad e navigazione' : 'Show Touchpad and navigation',
      dpad_up: 'Pad Su',
      dpad_down: 'Pad Giù',
      dpad_left: 'Pad Sinistra',
      dpad_right: 'Pad Destra',
      dpad_center: 'Pad OK',
      back: 'Indietro',
      home: 'Home',
      assist: 'Assistente',
      volume_up: 'Volume +',
      volume_down: 'Volume −',
      mute: 'Mute',
      unmute: 'Unmute',
      power_on: 'Accensione',
      power_off: 'Spegnimento',
      play: 'Play',
      pause: 'Pause',
      prev: 'Precedente',
      next: 'Successivo',
      ch_up: 'Canale +',
      ch_down: 'Canale −',
    };
    return labels[schema.name] ?? schema.name;
  };

  private _emitConfig(next: M3EStatusCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        bubbles: true,
        composed: true,
        detail: { config: next },
      }),
    );
  }

  private _onValueChanged = (e: CustomEvent<{ value: Partial<M3EStatusCardConfig> }>): void => {
    if (!this._config) return;
    const next: M3EStatusCardConfig = { ...this._config, ...e.detail.value };
    if (Array.isArray(next.extra_entities)) {
      next.extra_entities = next.extra_entities.slice(0, 10);
      if (next.extra_entities.length === 0) {
        delete next.extra_entities;
      }
    }
    this._emitConfig(next);
  };

  private _onFeaturesChanged = (
    e: CustomEvent<{ features: LovelaceCardFeatureConfig[] }>,
  ): void => {
    e.stopPropagation();
    if (!this._config) return;
    const features = e.detail.features ?? [];
    const next: M3EStatusCardConfig = { ...this._config };
    if (features.length > 0) {
      next.features = features;
      if (!next.features_position) {
        next.features_position = 'bottom';
      }
    } else {
      delete next.features;
      delete next.features_position;
    }
    this._emitConfig(next);
  };

  private _onFeaturesPositionChanged = (
    e: CustomEvent<{ value: { features_position?: M3EFeaturesPosition } }>,
  ): void => {
    e.stopPropagation();
    if (!this._config) return;
    this._emitConfig({
      ...this._config,
      features_position: e.detail.value.features_position ?? 'bottom',
    });
  };

  private _onEditDetailElement = (
    e: CustomEvent<{ subElementConfig: SubElementEditorConfig }>,
  ): void => {
    e.stopPropagation();
    this._subElementEditorConfig = e.detail.subElementConfig;
  };

  private _onSubElementConfigChanged = (
    e: CustomEvent<{ config?: LovelaceCardFeatureConfig }>,
  ): void => {
    e.stopPropagation();
    if (!this._config || !this._subElementEditorConfig) return;
    const idx = this._subElementEditorConfig.index;
    if (typeof idx !== 'number') return;

    const features = [...(this._config.features ?? [])];
    const updated = e.detail.config;
    if (!updated) {
      features.splice(idx, 1);
      this._subElementEditorConfig = undefined;
    } else {
      features[idx] = updated;
      this._subElementEditorConfig = {
        ...this._subElementEditorConfig,
        elementConfig: updated,
      };
    }

    const next: M3EStatusCardConfig = { ...this._config };
    if (features.length > 0) {
      next.features = features;
    } else {
      delete next.features;
      delete next.features_position;
    }
    this._emitConfig(next);
  };

  private _onGoBack = (): void => {
    this._subElementEditorConfig = undefined;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;

    const entityId = this._config.entity;
    const stateObj = entityId ? this.hass.states[entityId] : undefined;
    const featureContext = { entity_id: entityId };

    if (this._subElementEditorConfig) {
      return html`
        <m3e-feature-sub-editor
          .hass=${this.hass}
          .lovelace=${this.lovelace}
          .config=${this._subElementEditorConfig}
          .context=${featureContext}
          @go-back=${this._onGoBack}
          @m3e-sub-changed=${this._onSubElementConfigChanged}
        ></m3e-feature-sub-editor>
      `;
    }

    const features = this._config.features ?? [];

    const hasMediaPlayer = Boolean(
      entityId && findSiblingEntityId(this.hass, entityId, 'media_player'),
    );
    const interactionsData =
      this._resolvedType() === 'remote'
        ? {
            ...this._config,
            remote_show_nav: this._config.remote_show_nav ?? hasMediaPlayer,
          }
        : this._config;

    const contentData = {
      ...this._config,
      card_style: normalizeCardStyle(this._config.card_style),
    };
    const isIt = this._isIt;
    const hasHaCodeEditor =
      typeof customElements !== 'undefined' && Boolean(customElements.get('ha-code-editor'));

    return html`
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
              .data=${contentData}
              .schema=${this._buildContentSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onValueChanged}
            ></ha-form>

            ${!this._config.hide_state
              ? html`
                  <div class="m3e-editor-template-field">
                    <label class="m3e-editor-field-label" for="m3e-subtitle-tpl">
                      ${isIt ? 'Sottotitolo template' : 'Subtitle template'}
                    </label>
                    ${hasHaCodeEditor
                      ? html`
                          <ha-code-editor
                            id="m3e-subtitle-tpl"
                            mode="jinja2"
                            .hass=${this.hass}
                            .value=${this._config.subtitle_template ?? ''}
                            @value-changed=${(e: CustomEvent<{ value: string }>) => {
                              e.stopPropagation();
                              if (!this._config) return;
                              const val = e.detail.value ?? '';
                              const next: M3EStatusCardConfig = { ...this._config };
                              if (val.trim()) next.subtitle_template = val;
                              else delete next.subtitle_template;
                              this._emitConfig(next);
                            }}
                          ></ha-code-editor>
                        `
                      : html`
                          <textarea
                            id="m3e-subtitle-tpl"
                            class="m3e-editor-template-input"
                            .value=${this._config.subtitle_template ?? ''}
                            placeholder="{{ states('sensor.temp') }}°C • {{ relative_time(states.binary_sensor.porta.last_changed) }}"
                            @input=${(e: InputEvent) => {
                              if (!this._config) return;
                              const val = (e.target as HTMLTextAreaElement).value;
                              const next: M3EStatusCardConfig = { ...this._config };
                              if (val.trim()) next.subtitle_template = val;
                              else delete next.subtitle_template;
                              this._emitConfig(next);
                            }}
                          ></textarea>
                        `}
                    <span class="m3e-editor-helper">
                      ${isIt
                        ? 'Jinja2 opzionale. Vuoto usa il sottotitolo predefinito.'
                        : 'Optional Jinja2 template. Leave empty for default subtitle.'}
                    </span>
                  </div>
                `
              : nothing}
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap"></ha-icon>
          <span slot="header">Interactions</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${interactionsData}
              .schema=${this._buildInteractionsSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onValueChanged}
            ></ha-form>
            ${supportsConfirmToggle(this._config.entity)
              ? html`
                  <m3e-confirm-action-editor
                    .hass=${this.hass}
                    .entityId=${entityId}
                    .value=${this._config.confirm_toggle}
                    @m3e-confirm-changed=${(
                      e: CustomEvent<{ value: M3eConfirmConfig | undefined }>,
                    ) => {
                      e.stopPropagation();
                      if (!this._config) return;
                      const next: M3EStatusCardConfig = { ...this._config };
                      if (e.detail.value) next.confirm_toggle = e.detail.value;
                      else delete next.confirm_toggle;
                      this._emitConfig(next);
                    }}
                  ></m3e-confirm-action-editor>
                `
              : nothing}
          </div>
        </ha-expansion-panel>

        ${this._resolvedType() === 'selector'
          ? (() => {
              const isIt = (this.hass?.language ?? 'it').toLowerCase().startsWith('it');
              return html`
                <ha-expansion-panel outlined>
                  <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
                  <span slot="header">
                    ${isIt ? 'Icone per opzioni' : 'Option icons'}
                  </span>
                  <div class="panel-body">
                    <div class="opt-icons-section">
                      <div class="opt-icons-head">
                        <span>
                          ${isIt ? 'Assegna un’icona a un’opzione' : 'Assign icon to option'}
                        </span>
                        <button
                          type="button"
                          class="opt-add-btn"
                          @click=${() => {
                            const list = [...(this._config?.option_icons ?? []), { option: '', icon: '' }];
                            this._emitConfig({ ...this._config!, option_icons: list });
                          }}
                        >
                          + ${isIt ? 'Aggiungi' : 'Add'}
                        </button>
                      </div>
                      ${(this._config.option_icons ?? []).map(
                        (item, idx) => html`
                          <div class="opt-icon-row">
                            <ha-form
                              .hass=${this.hass}
                              .data=${{
                                option: item.option ?? '',
                                icon: item.icon ?? '',
                              }}
                              .schema=${[
                                {
                                  type: 'grid',
                                  name: '',
                                  schema: [
                                    { name: 'option', selector: { text: {} } },
                                    { name: 'icon', selector: { icon: {} } },
                                  ],
                                },
                              ]}
                              .computeLabel=${(s: { name: string }) =>
                                s.name === 'option'
                                  ? isIt
                                    ? 'Opzione'
                                    : 'Option'
                                  : isIt
                                    ? 'Icona'
                                    : 'Icon'}
                              @value-changed=${(e: CustomEvent<{ value: Record<string, unknown> }>) => {
                                const list = [...(this._config?.option_icons ?? [])];
                                const cur = list[idx] ?? { option: '', icon: '' };
                                list[idx] = {
                                  option: String(e.detail.value.option ?? cur.option ?? ''),
                                  icon: String(e.detail.value.icon ?? cur.icon ?? ''),
                                };
                                this._emitConfig({ ...this._config!, option_icons: list });
                              }}
                            ></ha-form>
                            <button
                              type="button"
                              class="opt-del-btn"
                              aria-label=${isIt ? 'Rimuovi' : 'Remove'}
                              @click=${() => {
                                const list = [...(this._config?.option_icons ?? [])];
                                list.splice(idx, 1);
                                const next = { ...this._config!, option_icons: list };
                                if (list.length === 0) delete (next as { option_icons?: unknown }).option_icons;
                                this._emitConfig(next);
                              }}
                            >
                              ×
                            </button>
                          </div>
                        `,
                      )}
                    </div>
                  </div>
                </ha-expansion-panel>
              `;
            })()
          : nothing}

        ${this._resolvedType() === 'remote'
          ? (() => {
              const isIt = (this.hass?.language ?? 'it').toLowerCase().startsWith('it');
              const remoteCfg: M3ERemoteCardConfig = {
                type: 'custom:m3e-remote-card',
                entity: this._config.entity,
                ...(this._config.remote_entity ? { remote_entity: this._config.remote_entity } : {}),
                ...(this._config.remote_device ? { remote_device: this._config.remote_device } : {}),
                ...((this._config.remote_config ?? {}) as Partial<M3ERemoteCardConfig>),
              };
              return html`
                <ha-expansion-panel outlined>
                  <ha-icon slot="leading-icon" icon="mdi:remote"></ha-icon>
                  <span slot="header">
                    ${isIt ? 'Configurazione Telecomando / TV' : 'Remote / TV configuration'}
                  </span>
                  <div class="panel-body">
                    <m3e-remote-card-editor
                      .embedded=${true}
                      .hass=${this.hass}
                      .remoteConfig=${remoteCfg}
                      @config-changed=${(e: CustomEvent<{ config: M3ERemoteCardConfig }>) => {
                        e.stopPropagation();
                        if (!this._config) return;
                        const {
                          type: _t,
                          entity: _e,
                          name: _n,
                          icon: _i,
                          transparent: _tr,
                          ...rest
                        } = e.detail.config;
                        this._emitConfig({
                          ...this._config,
                          remote_config: rest as Record<string, unknown>,
                        });
                      }}
                    ></m3e-remote-card-editor>
                  </div>
                </ha-expansion-panel>
              `;
            })()
          : nothing}

        ${this._resolvedType() === 'custom'
          ? (() => {
              const isIt = (this.hass?.language ?? 'it').toLowerCase().startsWith('it');
              return html`
                <ha-expansion-panel outlined>
                  <ha-icon slot="leading-icon" icon="mdi:widgets-outline"></ha-icon>
                  <span slot="header">
                    ${isIt ? 'Moduli Popup Personalizzato (Google Home)' : 'Modular Custom Popup'}
                  </span>
                  <div class="panel-body">
                    <m3e-custom-popup-editor
                      .hass=${this.hass}
                      .config=${this._config.custom_popup ?? {}}
                      @m3e-sub-changed=${(e: CustomEvent<{ config: Record<string, unknown> }>) => {
                        e.stopPropagation();
                        if (!this._config) return;
                        this._emitConfig({
                          ...this._config,
                          custom_popup: e.detail.config,
                        });
                      }}
                    ></m3e-custom-popup-editor>
                  </div>
                </ha-expansion-panel>
              `;
            })()
          : nothing}

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:list-box"></ha-icon>
          <span slot="header">Features</span>
          <div class="panel-body features-panel">
            ${this._featuresEditorReady
              ? html`
                  <hui-card-features-editor
                    .hass=${this.hass}
                    .lovelace=${this.lovelace}
                    .context=${featureContext}
                    .stateObj=${stateObj}
                    .features=${features}
                    @features-changed=${this._onFeaturesChanged}
                    @edit-detail-element=${this._onEditDetailElement}
                  ></hui-card-features-editor>
                  ${features.length > 0
                    ? html`
                        <div class="features-pos-wrap">
                          <ha-form
                            .hass=${this.hass}
                            .data=${{
                              features_position: this._config.features_position ?? 'bottom',
                            }}
                            .schema=${this._buildFeaturesPositionSchema()}
                            .computeLabel=${this._computeLabel}
                            @value-changed=${this._onFeaturesPositionChanged}
                          ></ha-form>
                        </div>
                      `
                    : nothing}
                `
              : html`<div class="loading-hint">Caricamento editor Features…</div>`}
          </div>
        </ha-expansion-panel>

        ${renderSharedPopupHeaderControls({
          hass: this.hass,
          entityId: this._config.entity,
          header: this._config.header,
          fullscreen: Boolean(this._config.popup_fullscreen),
          onFullscreenChanged: (full) => {
            if (!this._config) return;
            this._emitConfig({
              ...this._config,
              popup_fullscreen: full || undefined,
            });
          },
          onHeaderChanged: (header) => {
            if (!this._config) return;
            this._emitConfig({ ...this._config, header });
          },
        })}

        <m3e-dynamic-icon-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${(this._config as { dynamic_icon?: M3eDynamicIconConfig }).dynamic_icon}
          @m3e-dynamic-icon-changed=${(e: CustomEvent<{ value: M3eDynamicIconConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emitConfig({ ...this._config, dynamic_icon: e.detail.value });
          }}
        ></m3e-dynamic-icon-editor>

        <m3e-alert-mode-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.alert}
          @m3e-alert-changed=${(e: CustomEvent<{ value: M3EStatusCardConfig['alert'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emitConfig({ ...this._config, alert: e.detail.value });
          }}
        ></m3e-alert-mode-editor>

        ${renderSharedOptionalControls({
          hass: this.hass,
          entityId: this._config.entity,
          popupType: this._config.popup_type,
          config: this._config,
          onOptionalChanged: (value) => {
            if (!this._config) return;
            const next: M3EStatusCardConfig = {
              ...this._config,
              ...value,
            };
            delete next.auto_device_selectors;
            this._emitConfig(next);
          },
        })}

        ${renderSharedSliderControls({
          hass: this.hass,
          entityId: this._config.entity,
          popupType: this._config.popup_type,
          config: this._config,
          onSliderChanged: (value) => {
            if (!this._config) return;
            this._emitConfig({ ...this._config, ...value });
          },
        })}
      </div>
    `;
  }

  static styles = [
    m3eEditorStyles,
    css`
    :host {
      display: block;
    }

    .opt-icons-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .opt-icons-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 500;
      color: var(--secondary-text-color);
    }

    .opt-add-btn {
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

    .opt-icon-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 36px;
      gap: 8px;
      align-items: center;
    }

    .opt-del-btn {
      width: 36px;
      height: 36px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--secondary-text-color);
      font-size: 20px;
      cursor: pointer;
      display: grid;
      place-items: center;
    }

    .opt-del-btn:hover {
      background: color-mix(in srgb, currentColor 10%, transparent);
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

    .features-panel {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .features-pos-wrap {
      padding-top: 4px;
    }

    .loading-hint {
      font-size: 13px;
      color: var(--secondary-text-color);
      padding: 8px 0;
    }
  `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-status-card-editor': M3EStatusCardEditor;
  }
}
