import { html, nothing, type TemplateResult } from 'lit';
import type {
  HomeAssistant,
  M3EStatusBadgeConfig,
  M3EStatusCardConfig,
  M3EStatusPopupType,
} from '../types/home-assistant';
import type { M3EPopupHeaderConfig } from '../types/popup-header';
import type {
  M3eOptionalSettingsConfig,
  OptionalSettingKey,
} from '../editors/m3e-optional-settings-editor';

export const STATUS_POPUP_TYPE_FIELD = {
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
} as const;

export const STATUS_HEADER_CARD_ACTIONS = [
  { value: 'toggle_power', label: 'Accendi / Spegni entità', icon: 'mdi:power' },
  { value: 'history', label: 'Cronologia', icon: 'mdi:history' },
];

/** Single source of truth for resolving `'auto'` popup_type across Status Card & Status Badge editors. */
export function resolveStatusPopupType(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  popupType?: M3EStatusPopupType,
): Exclude<M3EStatusPopupType, 'auto'> {
  const cfg = popupType ?? 'auto';
  if (cfg !== 'auto') return cfg;
  const id = entityId ?? '';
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
    const deviceId = hass?.entities?.[id]?.device_id;
    if (deviceId && hass?.entities) {
      for (const [eid, entry] of Object.entries(hass.entities)) {
        if (entry.device_id === deviceId && eid.startsWith('media_player.')) {
          return 'media';
        }
      }
    }
    return 'remote';
  }
  if (id && hass?.entities) {
    const deviceId = hass.entities[id]?.device_id;
    if (deviceId) {
      const targetDeviceIds = new Set<string>([deviceId]);
      if (hass.devices && hass.devices[deviceId]?.model?.toLowerCase() !== 'endpoint') {
        for (const dev of Object.values(hass.devices)) {
          if (dev.via_device_id === deviceId) {
            targetDeviceIds.add(dev.id);
          }
        }
      }
      let hasRecreateOrKill = false;
      let hasDockerSig = false;
      let hasStackContainers = false;
      for (const [eid, entry] of Object.entries(hass.entities)) {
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

/** Single source of truth for Optional toggles shown in Status Card & Status Badge editors. */
export function computeStatusOptionalKeys(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  popupType?: M3EStatusPopupType,
): OptionalSettingKey[] {
  const eid = entityId ?? '';
  const domain = eid.split('.')[0] ?? '';
  const dc = String(hass?.states?.[eid]?.attributes?.device_class ?? '').toLowerCase();
  const pt = popupType ?? 'auto';
  const opts: OptionalSettingKey[] = [];
  if (
    pt === 'custom' ||
    pt === 'sensor' ||
    pt === 'auto' ||
    domain === 'sensor' ||
    domain === 'switch' ||
    domain === 'binary_sensor'
  ) {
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
  return opts;
}

export function extractOptionalValue(
  cfg: Partial<M3eOptionalSettingsConfig & { auto_device_selectors?: boolean }> | undefined,
): M3eOptionalSettingsConfig {
  return {
    show_device_selectors: Boolean(cfg?.show_device_selectors ?? cfg?.auto_device_selectors),
    show_device_entities: Boolean(cfg?.show_device_entities),
    show_env_charts: Boolean(cfg?.show_env_charts),
    show_battery_chart: Boolean(cfg?.show_battery_chart),
    show_history_bar: Boolean(cfg?.show_history_bar),
  };
}

/** Shared renderer for `popup_fullscreen` + `<m3e-popup-header-editor>` used by Status Card & Status Badge editors. */
export function renderSharedPopupHeaderControls(params: {
  hass?: HomeAssistant;
  entityId?: string;
  header?: M3EPopupHeaderConfig;
  fullscreen?: boolean;
  onFullscreenChanged: (fullscreen: boolean) => void;
  onHeaderChanged: (header: M3EPopupHeaderConfig | undefined) => void;
}): TemplateResult {
  const isIt = String(params.hass?.language ?? 'it').toLowerCase().startsWith('it');
  return html`
    <ha-form
      .hass=${params.hass}
      .data=${{ popup_fullscreen: Boolean(params.fullscreen) }}
      .schema=${[{ name: 'popup_fullscreen', selector: { boolean: {} } }]}
      .computeLabel=${() =>
        isIt ? 'Apri popup a schermo intero' : 'Open popup fullscreen'}
      @value-changed=${(e: CustomEvent<{ value: { popup_fullscreen?: boolean } }>) => {
        e.stopPropagation();
        params.onFullscreenChanged(Boolean(e.detail.value?.popup_fullscreen));
      }}
    ></ha-form>

    <m3e-popup-header-editor
      .hass=${params.hass}
      .entityId=${params.entityId}
      .value=${params.header}
      .fullscreen=${Boolean(params.fullscreen)}
      .cardActionOptions=${STATUS_HEADER_CARD_ACTIONS}
      @m3e-header-changed=${(e: CustomEvent<{ value: M3EPopupHeaderConfig | undefined }>) => {
        e.stopPropagation();
        params.onHeaderChanged(e.detail.value);
      }}
    ></m3e-popup-header-editor>
  `;
}

/** Shared renderer for `<m3e-optional-settings-editor>` used by Status Card & Status Badge editors. */
export function renderSharedOptionalControls(params: {
  hass?: HomeAssistant;
  entityId?: string;
  popupType?: M3EStatusPopupType;
  config?: Partial<M3eOptionalSettingsConfig & { auto_device_selectors?: boolean }>;
  onOptionalChanged: (value: M3eOptionalSettingsConfig) => void;
}): TemplateResult | typeof nothing {
  const opts = computeStatusOptionalKeys(params.hass, params.entityId, params.popupType);
  if (opts.length === 0) return nothing;
  return html`
    <m3e-optional-settings-editor
      .hass=${params.hass}
      .options=${opts}
      .value=${extractOptionalValue(params.config)}
      @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
        e.stopPropagation();
        params.onOptionalChanged(e.detail.value);
      }}
    ></m3e-optional-settings-editor>
  `;
}

/**
 * Projects a `M3EStatusBadgeConfig` into the exact `M3EStatusCardConfig` consumed
 * by the delegated `<m3e-status-card>` popup host — single runtime bridge with zero duplication.
 */
export function buildDelegatedStatusCardConfig(
  cfg: M3EStatusBadgeConfig,
): M3EStatusCardConfig {
  const resolvedHeader = cfg.header ?? cfg.popup_header;
  const out: M3EStatusCardConfig = {
    type: 'custom:m3e-status-card',
    entity: cfg.entity,
    ...(cfg.name !== undefined ? { name: cfg.name } : {}),
    ...(cfg.active_state !== undefined ? { active_state: cfg.active_state } : {}),
    ...(cfg.popup_type !== undefined ? { popup_type: cfg.popup_type } : {}),
    ...(cfg.popup_fullscreen !== undefined ? { popup_fullscreen: cfg.popup_fullscreen } : {}),
    ...(resolvedHeader !== undefined ? { header: resolvedHeader } : {}),
    ...(cfg.custom_popup !== undefined ? { custom_popup: cfg.custom_popup } : {}),
    ...(cfg.extra_entities !== undefined ? { extra_entities: cfg.extra_entities } : {}),
    ...(cfg.secondary_entity !== undefined ? { secondary_entity: cfg.secondary_entity } : {}),
    ...(cfg.status_entity !== undefined ? { status_entity: cfg.status_entity } : {}),
    ...(cfg.door_sensor_entity !== undefined ? { door_sensor_entity: cfg.door_sensor_entity } : {}),
    ...(cfg.outdoor_entity !== undefined ? { outdoor_entity: cfg.outdoor_entity } : {}),
    ...(cfg.remote_entity !== undefined ? { remote_entity: cfg.remote_entity } : {}),
    ...(cfg.remote_device !== undefined ? { remote_device: cfg.remote_device } : {}),
    ...(cfg.remote_config !== undefined ? { remote_config: cfg.remote_config } : {}),
    ...(cfg.option_icons !== undefined ? { option_icons: cfg.option_icons } : {}),
    ...(cfg.show_device_selectors !== undefined
      ? { show_device_selectors: cfg.show_device_selectors }
      : {}),
    ...(cfg.auto_device_selectors !== undefined
      ? { auto_device_selectors: cfg.auto_device_selectors }
      : {}),
    ...(cfg.show_device_entities !== undefined
      ? { show_device_entities: cfg.show_device_entities }
      : {}),
    ...(cfg.show_env_charts !== undefined ? { show_env_charts: cfg.show_env_charts } : {}),
    ...(cfg.show_battery_chart !== undefined ? { show_battery_chart: cfg.show_battery_chart } : {}),
    ...(cfg.show_history_bar !== undefined ? { show_history_bar: cfg.show_history_bar } : {}),
  };
  return out;
}
