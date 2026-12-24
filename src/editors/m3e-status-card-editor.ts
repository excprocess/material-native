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
import type { M3eOptionalSettingsConfig, OptionalSettingKey } from './m3e-optional-settings-editor';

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
    };
  }

  private _resolvedType(): Exclude<M3EStatusPopupType, 'auto'> {
    const cfg = this._config?.popup_type ?? 'auto';
    if (cfg !== 'auto') return cfg;
    const id = this._config?.entity ?? '';
    if (id.startsWith('input_select.') || id.startsWith('select.')) return 'selector';
    if (id.startsWith('counter.')) return 'counter';
    if (id.startsWith('input_number.') || id.startsWith('number.')) return 'input_number';
    if (id.startsWith('input_datetime.') || id.startsWith('time.')) return 'input_datetime';
    if (id.startsWith('climate.')) return 'climate';
    if (id.startsWith('alarm_control_panel.')) return 'alarm';
    if (id.startsWith('plant.')) return 'plant';
    if (id.startsWith('update.')) return 'update';
    if (id.startsWith('media_player.')) return 'media';
    if (id.startsWith('remote.')) {
      const deviceId = this.hass?.entities?.[id]?.device_id;
      if (deviceId && this.hass?.entities) {
        for (const [eid, entry] of Object.entries(this.hass.entities)) {
          if (entry.device_id === deviceId && eid.startsWith('media_player.')) {
            return 'media';
          }
        }
      }
      return 'remote';
    }
    if (id && this.hass?.entities) {
      const deviceId = this.hass.entities[id]?.device_id;
      if (deviceId) {
        const targetDeviceIds = new Set<string>([deviceId]);
        if (
          this.hass.devices &&
          this.hass.devices[deviceId]?.model?.toLowerCase() !== 'endpoint'
        ) {
          for (const dev of Object.values(this.hass.devices)) {
            if (dev.via_device_id === deviceId) {
              targetDeviceIds.add(dev.id);
            }
          }
        }
        let hasRecreateOrKill = false;
        let hasDockerSig = false;
        let hasStackContainers = false;
        for (const [eid, entry] of Object.entries(this.hass.entities)) {
          if (!entry.device_id || !targetDeviceIds.has(entry.device_id)) continue;
          const low = eid.toLowerCase();
          if (
            low.startsWith('button.') &&
            (low.includes('recreate') ||
              low.includes('kill') ||
              low.includes('ricrea') ||
              low.includes('update_stack'))
          ) {
            hasRecreateOrKill = true;
          }
          if (
            low.includes('image_version') ||
            low.includes('docker_event') ||
            low.includes('out_of_memory')
          ) {
            hasDockerSig = true;
          }
          if (low.startsWith('sensor.') && low.endsWith('_containers')) {
            hasStackContainers = true;
          }
        }
        if (
          hasRecreateOrKill ||
          hasDockerSig ||
          (hasStackContainers && id.toLowerCase().endsWith('_stack'))
        ) {
          return 'container';
        }
      }
    }
    if (
      id.startsWith('sensor.') ||
      id.startsWith('binary_sensor.') ||
      id.startsWith('switch.') ||
      id.startsWith('input_boolean.') ||
      id.startsWith('light.') ||
      id.startsWith('fan.')
    ) {
      return 'sensor';
    }
    return 'none';
  }

  private _buildEntitySchema(): unknown[] {
    return [
      { name: 'entity', required: true, selector: { entity: {} } },
      {
        name: 'popup_type',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'auto', label: 'Automatico (in base al dispositivo)' },
              { value: 'alarm', label: 'Allarme / Alarmo (Pannello M3E)' },
              { value: 'container', label: 'Container / Docker (Portainer)' },
              { value: 'counter', label: 'Counter (3 pulsanti M3)' },
              { value: 'input_number', label: 'Input Number (Slider M3 nativo)' },
              { value: 'input_datetime', label: 'Input Datetime / Orario (Orologio M3 24h)' },
              { value: 'power_strip', label: 'Power Strip (Multipresa a 2 colonne)' },
              { value: 'selector', label: 'Selettore (Scelta opzioni M3 Expressive)' },
              { value: 'custom', label: 'Personalizzata (stato/attributi liberi)' },
              { value: 'sensor', label: 'Sensore (Anello di stato + Storico)' },
              { value: 'update', label: 'Aggiornamento (Later / Update)' },
              { value: 'climate', label: 'Clima / Termostato (Dial + Mode)' },
              { value: 'lock', label: 'Serratura / Lock (Sblocco sicuro)' },
              { value: 'plant', label: 'Pianta (Olen Plant / Sensori singoli)' },
              { value: 'remote', label: 'Telecomando / TV (Rocker + Pulsanti)' },
              { value: 'media', label: 'Media / Speaker (Player + Volume)' },
              { value: 'none', label: 'Nessun popup' },
            ],
          },
        },
      },
    ];
  }

  private _buildContentSchema(): unknown[] {
    const type = this._resolvedType();
    const attrEntityId =
      this._config?.subtitle_entity?.trim() || this._config?.entity || '';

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
              { value: 'default', label: 'Google Home (Default 28px)' },
              { value: 'morph', label: 'Google Home Morph (28px ↔ Pillola)' },
              { value: 'pill', label: 'Pillola piena (M3 Stadium)' },
              { value: 'expressive', label: 'M3 Expressive Morph (20px ↔ Pillola)' },
              { value: 'compact', label: 'Compatta (56px / 18px)' },
            ],
          },
        },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'icon_active', selector: { icon: {} } },
          { name: 'icon_inactive', selector: { icon: {} } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'use_entity_icon', selector: { boolean: {} } },
          { name: 'show_entity_picture', selector: { boolean: {} } },
        ],
      },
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

    const attributeSelector = {
      name: 'subtitle_attribute',
      selector: {
        attribute: {
          entity_id: attrEntityId,
        },
      },
    };

    const visibilitySelector = {
      name: 'subtitle_visibility',
      selector: {
        select: {
          mode: 'dropdown',
          options: [
            { value: 'both', label: 'Sempre (sia On che Off)' },
            { value: 'on', label: 'Solo quando acceso / attivo (On)' },
            { value: 'off', label: 'Solo quando spento / inattivo (Off)' },
          ],
        },
      },
    };

    const formatSelector = {
      name: 'subtitle_format',
      selector: {
        select: {
          mode: 'dropdown',
          options: [
            { value: 'auto', label: 'Automatico (HH:MM per orari ISO)' },
            { value: 'relative', label: 'Relativo (es. Tra 5h 40m / 10m fa)' },
            { value: 'time', label: 'Orario (HH:MM)' },
            { value: 'datetime', label: 'Giorno + Orario (es. Oggi 19:35)' },
            { value: 'raw', label: 'Testo originale (non formattato)' },
          ],
        },
      },
    };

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
        {
          type: 'expandable',
          name: '',
          flatten: true,
          title: 'Sottotitolo avanzato (altra entità / orari relativi)',
          icon: 'mdi:clock-outline',
          schema: [
            { name: 'subtitle_entity', selector: { entity: {} } },
            attributeSelector,
            visibilitySelector,
            formatSelector,
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'subtitle_prefix', selector: { text: {} } },
                { name: 'subtitle_suffix', selector: { text: {} } },
              ],
            },
          ],
        },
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
        {
          type: 'expandable',
          name: '',
          flatten: true,
          title: 'Sottotitolo avanzato (altra entità / attributi / orari relativi)',
          icon: 'mdi:clock-outline',
          schema: [
            { name: 'subtitle_entity', selector: { entity: {} } },
            attributeSelector,
            visibilitySelector,
            formatSelector,
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'subtitle_prefix', selector: { text: {} } },
                { name: 'subtitle_suffix', selector: { text: {} } },
              ],
            },
          ],
        },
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
        {
          type: 'expandable',
          name: '',
          flatten: true,
          title: 'Timeline Track (cronologia nel popup)',
          icon: 'mdi:chart-timeline-variant',
          schema: [
            {
              name: 'timeline_hours',
              selector: {
                number: {
                  min: 1,
                  max: 168,
                  step: 1,
                  mode: 'box',
                  unit_of_measurement: 'h',
                },
              },
            },
            {
              name: 'timeline_track_height',
              selector: {
                number: {
                  min: 8,
                  max: 24,
                  step: 1,
                  mode: 'slider',
                  unit_of_measurement: 'px',
                },
              },
            },
            {
              name: 'timeline_show_time_axis',
              selector: { boolean: {} },
            },
          ],
        },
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
    const labels: Record<string, string> = {
      entity: 'Entità principale',
      status_entity: 'Entità stato dispositivo (opzionale)',
      name: 'Nome',
      card_style: 'Design della pillola (Material 3)',
      use_entity_icon: 'Usa icona entità HA (al posto di Google Home)',
      show_entity_picture: 'Mostra entity picture (1:1 sfumata)',
      hide_state: 'Nascondi stato',
      show_chevron: 'Mostra freccia',
      state_content: 'Contenuto stato (stato / attributi)',
      icon_active: 'Icona attivo (vuoto = standard Google Home)',
      icon_inactive: 'Icona inattivo (vuoto = standard Google Home)',
      active_state: 'Stati attivi personalizzati (es. on,home,detected)',
      label_active: 'Testo stato attivo',
      label_inactive: 'Testo stato inattivo',
      subtitle_entity: 'Entità per testo stato (opzionale)',
      subtitle_attribute: 'Attributo del dispositivo da mostrare come stato',
      subtitle_visibility: 'Quando mostrare lo stato/attributo scelto',
      subtitle_format: 'Formato testo / orario',
      subtitle_prefix: 'Prefisso testo stato (es. Sveglia: )',
      subtitle_suffix: 'Suffisso testo stato',
      popup_type: 'Tipo card / Schermata popup',
      show_history: 'Mostra grafico storico nel popup',
      moisture_entity: 'Sensore umidità terreno',
      illuminance_entity: 'Sensore illuminazione',
      temperature_entity: 'Sensore temperatura',
      humidity_entity: 'Sensore umidità aria',
      conductivity_entity: 'Sensore conduttività',
      dli_entity: 'Sensore DLI',
      vpd_entity: 'Sensore VPD',
      battery_entity: 'Sensore batteria',
      tap_action: 'Azione al tocco (Tap)',
      hold_action: 'Azione pressione prolungata (Hold)',
      navigation_path: 'Percorso dashboard o #hash Pop-up',
      secondary_entity: 'Entità secondaria (auto-rilevata dal device se vuota)',
      extra_entities:
        this._resolvedType() === 'power_strip'
          ? 'Prese della multipresa (vuoto = auto-rileva dallo stesso dispositivo)'
          : 'Pillole entità aggiuntive nel popup (max 10)',
      outdoor_entity: 'Temperatura esterna',
      door_sensor_entity: 'Sensore porta/finestra collegato (opzionale)',
      timeline_hours: 'History window (ore)',
      timeline_track_height: 'Track thickness (px)',
      timeline_show_time_axis: 'Show labels (etichette orarie)',
      media_controls_action: 'Azione pulsante "Media & Controls"',
      features_position: 'Posizione Features',
      remote_entity: 'Entità Remote / Trasmettitore (opzionale)',
      remote_device: 'Device ID trasmettitore (multi-dispositivo)',
      remote_show_nav: 'Mostra Touchpad e tasti navigazione (Indietro · Home · Assist)',
      dpad_up: 'Pad Su (es. DPAD_UP)',
      dpad_down: 'Pad Giù (es. DPAD_DOWN)',
      dpad_left: 'Pad Sinistra (es. DPAD_LEFT)',
      dpad_right: 'Pad Destra (es. DPAD_RIGHT)',
      dpad_center: 'Pad Selezione / OK (es. DPAD_CENTER)',
      back: 'Indietro (Back)',
      home: 'Home',
      assist: 'Assistente / Ricerca (Assist)',
      volume_up: 'Volume + (es. button.tv_vol_up o VolumeUp)',
      volume_down: 'Volume − (es. button.tv_vol_down o VolumeDown)',
      mute: 'Mute',
      unmute: 'Unmute',
      power_on: 'Accensione (On)',
      power_off: 'Spegnimento (Off)',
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

    const contentData =
      this._resolvedType() === 'sensor'
        ? {
            ...this._config,
            timeline_hours: this._config.timeline_hours ?? 24,
            timeline_track_height: this._config.timeline_track_height ?? 14,
            timeline_show_time_axis: this._config.timeline_show_time_axis !== false,
          }
        : this._config;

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

        <ha-form
          .hass=${this.hass}
          .data=${{ popup_fullscreen: Boolean(this._config.popup_fullscreen) }}
          .schema=${[{ name: 'popup_fullscreen', selector: { boolean: {} } }]}
          .computeLabel=${() => 'Apri popup a schermo intero'}
          @value-changed=${(e: CustomEvent<{ value: { popup_fullscreen?: boolean } }>) => {
            if (!this._config) return;
            this._emitConfig({
              ...this._config,
              popup_fullscreen: e.detail.value.popup_fullscreen || undefined,
            });
          }}
        ></ha-form>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.header}
          .fullscreen=${Boolean(this._config.popup_fullscreen)}
          .cardActionOptions=${[
            { value: 'toggle_power', label: 'Accendi / Spegni entità', icon: 'mdi:power' },
            { value: 'history', label: 'Cronologia', icon: 'mdi:history' },
          ]}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3EStatusCardConfig['header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emitConfig({ ...this._config, header: e.detail.value });
          }}
        ></m3e-popup-header-editor>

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

        ${(() => {
          const eid = this._config.entity ?? '';
          const domain = eid.split('.')[0] ?? '';
          const dc = String(this.hass?.states?.[eid]?.attributes?.device_class ?? '').toLowerCase();
          const pt = this._config.popup_type ?? 'auto';
          const opts: OptionalSettingKey[] = [];
          if (pt === 'custom' || pt === 'sensor' || pt === 'auto' || domain === 'sensor' || domain === 'switch' || domain === 'binary_sensor') {
            opts.push('show_device_selectors', 'show_device_entities');
          }
          if (
            pt === 'sensor' ||
            pt === 'plant' ||
            pt === 'climate' ||
            domain === 'sensor' ||
            domain === 'plant' ||
            domain === 'climate'
          ) {
            opts.push('show_env_charts');
          }
          if (
            pt === 'sensor' ||
            pt === 'plant' ||
            dc === 'battery' ||
            domain === 'sensor' ||
            domain === 'plant' ||
            domain === 'binary_sensor'
          ) {
            opts.push('show_battery_chart');
          }
          if (
            pt === 'sensor' ||
            pt === 'auto' ||
            domain === 'binary_sensor' ||
            domain === 'lock' ||
            domain === 'cover' ||
            domain === 'switch' ||
            domain === 'input_boolean' ||
            domain === 'sensor'
          ) {
            opts.push('show_history_bar');
          }
          const optValue: M3eOptionalSettingsConfig = {
            show_device_selectors: Boolean(
              this._config.show_device_selectors ?? this._config.auto_device_selectors,
            ),
            show_device_entities: Boolean(this._config.show_device_entities),
            show_env_charts: Boolean(this._config.show_env_charts),
            show_battery_chart: Boolean(this._config.show_battery_chart),
            show_history_bar: Boolean(this._config.show_history_bar),
          };
          return html`
            <m3e-optional-settings-editor
              .hass=${this.hass}
              .options=${opts}
              .value=${optValue}
              @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
                e.stopPropagation();
                if (!this._config) return;
                const next: M3EStatusCardConfig = {
                  ...this._config,
                  ...e.detail.value,
                };
                delete next.auto_device_selectors;
                this._emitConfig(next);
              }}
            ></m3e-optional-settings-editor>
          `;
        })()}
      </div>
    `;
  }

  static styles = css`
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
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-status-card-editor': M3EStatusCardEditor;
  }
}
