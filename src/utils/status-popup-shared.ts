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
        { value: 'auto', label: 'Automatico' },
        { value: 'alarm', label: 'Allarme / Alarmo' },
        { value: 'container', label: 'Container / Docker' },
        { value: 'counter', label: 'Counter' },
        { value: 'input_number', label: 'Input Number' },
        { value: 'input_datetime', label: 'Input Datetime / Orario' },
        { value: 'power_strip', label: 'Power Strip' },
        { value: 'selector', label: 'Selettore' },
        { value: 'custom', label: 'Personalizzata' },
        { value: 'sensor', label: 'Sensore' },
        { value: 'update', label: 'Aggiornamento' },
        { value: 'climate', label: 'Clima / Termostato' },
        { value: 'lock', label: 'Serratura / Lock' },
        { value: 'plant', label: 'Pianta' },
        { value: 'remote', label: 'Telecomando / TV' },
        { value: 'media', label: 'Media / Speaker' },
        { value: 'none', label: 'Nessun popup' },
      ],
    },
  },
} as const;

export const BINARY_ON_OFF_ICON_DOMAINS = new Set([
  'light',
  'switch',
  'input_boolean',
  'binary_sensor',
  'fan',
  'lock',
  'cover',
  'automation',
  'valve',
  'siren',
  'humidifier',
  'vacuum',
  'script',
]);

/** Returns true only for domains with real binary active/inactive icon semantics. */
export function supportsBinaryOnOffIcons(
  _hass: HomeAssistant | undefined,
  entityId: string | undefined,
): boolean {
  if (!entityId) return false;
  const domain = entityId.split('.')[0]?.toLowerCase() ?? '';
  return BINARY_ON_OFF_ICON_DOMAINS.has(domain);
}

/** Normalizes legacy `'morph'` / `'google_home_morph'` card_style values to `'default'`. */
export function normalizeCardStyle(
  style: unknown,
): 'default' | 'pill' | 'expressive' | 'compact' {
  if (style === 'pill' || style === 'expressive' || style === 'compact') {
    return style;
  }
  return 'default';
}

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

const ENV_DEVICE_CLASSES = new Set(['temperature', 'humidity', 'moisture']);

const DISCRETE_HISTORY_DOMAINS = new Set([
  'binary_sensor',
  'switch',
  'input_boolean',
  'light',
  'lock',
  'cover',
  'person',
  'device_tracker',
  'climate',
  'alarm_control_panel',
  'media_player',
  'select',
  'input_select',
]);

/**
 * Capability-driven Optional toggles for Status Card & Status Badge editors.
 * Inspects real device siblings (`hass.entities`) and entity metadata so irrelevant
 * toggles are never shown, while preserving any toggle explicitly set to `true` in YAML.
 */
export function computeOptionalCapabilities(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  popupType?: M3EStatusPopupType,
  savedConfig?: Partial<M3eOptionalSettingsConfig & { auto_device_selectors?: boolean }>,
): OptionalSettingKey[] {
  const eid = entityId ?? '';
  const domain = eid.split('.')[0]?.toLowerCase() ?? '';
  const ent = eid ? hass?.states?.[eid] : undefined;
  const dc = String(ent?.attributes?.device_class ?? '').toLowerCase();
  const pt = resolveStatusPopupType(hass, eid, popupType);

  const reg = (
    hass as unknown as {
      entities?: Record<
        string,
        {
          device_id?: string | null;
          disabled_by?: string | null;
          hidden_by?: string | null;
          entity_category?: string | null;
        }
      >;
    }
  )?.entities;
  const deviceId = eid && reg ? reg[eid]?.device_id ?? null : null;

  let hasSiblingEntities = false;
  let hasDeviceSelectors = false;
  let hasEnvCharts = ENV_DEVICE_CLASSES.has(dc) || domain === 'plant' || domain === 'climate' || pt === 'plant';
  let hasBattery =
    dc === 'battery' ||
    typeof ent?.attributes?.battery_level === 'number' ||
    typeof ent?.attributes?.battery === 'number';

  if (deviceId && reg) {
    for (const [sibId, entry] of Object.entries(reg)) {
      if (sibId === eid || entry?.device_id !== deviceId) continue;
      if (entry?.disabled_by || entry?.hidden_by) continue;
      const sibState = hass?.states?.[sibId];
      if (!sibState) continue;
      hasSiblingEntities = true;

      const sibDomain = sibId.split('.')[0]?.toLowerCase() ?? '';
      const sibDc = String(sibState.attributes?.device_class ?? '').toLowerCase();
      if (
        sibDomain === 'select' ||
        sibDomain === 'number' ||
        (sibDomain === 'switch' && entry?.entity_category === 'config')
      ) {
        hasDeviceSelectors = true;
      }
      if (ENV_DEVICE_CLASSES.has(sibDc)) {
        hasEnvCharts = true;
      }
      if (
        sibDc === 'battery' ||
        typeof sibState.attributes?.battery_level === 'number'
      ) {
        hasBattery = true;
      }
    }
  }

  const isNumericSensor =
    domain === 'sensor' &&
    (Boolean(ent?.attributes?.unit_of_measurement) ||
      Boolean(ent?.attributes?.state_class) ||
      (ent?.state !== undefined && ent.state !== '' && Number.isFinite(Number(ent.state))));
  const supportsHistoryBar =
    DISCRETE_HISTORY_DOMAINS.has(domain) || (domain === 'sensor' && !isNumericSensor && Boolean(ent));

  const opts: OptionalSettingKey[] = [];
  if (hasDeviceSelectors || savedConfig?.show_device_selectors || savedConfig?.auto_device_selectors) {
    opts.push('show_device_selectors');
  }
  if (hasSiblingEntities || savedConfig?.show_device_entities) {
    opts.push('show_device_entities');
  }
  if (hasEnvCharts || savedConfig?.show_env_charts) {
    opts.push('show_env_charts');
  }
  if (hasBattery || savedConfig?.show_battery_chart) {
    opts.push('show_battery_chart');
  }
  if (supportsHistoryBar || savedConfig?.show_history_bar) {
    opts.push('show_history_bar');
  }
  return opts;
}

/** Backwards-compatible alias for `computeOptionalCapabilities`. */
export function computeStatusOptionalKeys(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  popupType?: M3EStatusPopupType,
  savedConfig?: Partial<M3eOptionalSettingsConfig & { auto_device_selectors?: boolean }>,
): OptionalSettingKey[] {
  return computeOptionalCapabilities(hass, entityId, popupType, savedConfig);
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

export function buildMediaProgressStyleField(isIt: boolean) {
  return {
    name: 'progress_style',
    selector: {
      select: {
        mode: 'dropdown',
        options: [
          { value: 'wavy', label: isIt ? 'Ondulata (M3E)' : 'Wavy (M3E)' },
          { value: 'flat', label: isIt ? 'Lineare' : 'Flat' },
        ],
      },
    },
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
  const opts = computeOptionalCapabilities(
    params.hass,
    params.entityId,
    params.popupType,
    params.config,
  );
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

export interface M3ESliderEditorConfig {
  slider_style?: 'auto' | 'standard' | 'expressive';
  slider_ticks?: 'auto' | 'always' | 'never';
  slider_value_label?: boolean;
  slider_min?: number;
  slider_max?: number;
  slider_step?: number;
  slider_max_entity?: string;
}

const SLIDER_COMPATIBLE_DOMAINS = new Set([
  'number',
  'input_number',
]);

export function supportsSliderSettings(
  entityId?: string,
  popupType?: M3EStatusPopupType,
): boolean {
  const domain = String(entityId ?? '').split('.')[0];
  if (popupType === 'input_number') return true;
  return SLIDER_COMPATIBLE_DOMAINS.has(domain);
}

/** Shared collapsible Slider settings editor used by Status Card & Status Badge editors (zero duplication). */
export function renderSharedSliderControls(params: {
  hass?: HomeAssistant;
  entityId?: string;
  popupType?: M3EStatusPopupType;
  config?: Partial<M3ESliderEditorConfig>;
  onSliderChanged: (value: M3ESliderEditorConfig) => void;
}): TemplateResult | typeof nothing {
  if (!supportsSliderSettings(params.entityId, params.popupType)) return nothing;
  const isIt = String(params.hass?.language ?? 'it').toLowerCase().startsWith('it');
  const domain = String(params.entityId ?? '').split('.')[0];
  const isNumeric = domain === 'number' || domain === 'input_number';

  const schema: Record<string, unknown>[] = [
    {
      name: 'slider_style',
      selector: {
        select: {
          mode: 'dropdown',
          options: [
            { value: 'auto', label: isIt ? 'Automatico' : 'Auto' },
            { value: 'standard', label: isIt ? 'Standard (16px)' : 'Standard (16px)' },
            { value: 'expressive', label: isIt ? 'Espressivo (spesso con icona)' : 'Expressive (thick with icon)' },
          ],
        },
      },
    },
    {
      name: 'slider_ticks',
      selector: {
        select: {
          mode: 'dropdown',
          options: [
            { value: 'auto', label: isIt ? 'Automatico' : 'Auto' },
            { value: 'always', label: isIt ? 'Sempre visibili' : 'Always' },
            { value: 'never', label: isIt ? 'Mai' : 'Never' },
          ],
        },
      },
    },
    {
      name: 'slider_value_label',
      selector: { boolean: {} },
    },
  ];

  if (isNumeric) {
    schema.push(
      {
        name: 'slider_max_entity',
        selector: { entity: { domain: ['number', 'input_number'] } },
      },
      {
        type: 'grid',
        schema: [
          { name: 'slider_min', selector: { number: { mode: 'box', step: 'any' } } },
          { name: 'slider_max', selector: { number: { mode: 'box', step: 'any' } } },
          { name: 'slider_step', selector: { number: { mode: 'box', min: 0.001, step: 'any' } } },
        ],
      },
    );
  }

  const data: Record<string, unknown> = {
    slider_style: params.config?.slider_style ?? 'auto',
    slider_ticks: params.config?.slider_ticks ?? 'auto',
    slider_value_label: params.config?.slider_value_label !== false,
    ...(params.config?.slider_max_entity ? { slider_max_entity: params.config.slider_max_entity } : {}),
    ...(typeof params.config?.slider_min === 'number' ? { slider_min: params.config.slider_min } : {}),
    ...(typeof params.config?.slider_max === 'number' ? { slider_max: params.config.slider_max } : {}),
    ...(typeof params.config?.slider_step === 'number' ? { slider_step: params.config.slider_step } : {}),
  };

  const labels: Record<string, string> = isIt
    ? {
        slider_style: 'Stile slider',
        slider_ticks: 'Tacche discrete (Ticks)',
        slider_value_label: 'Mostra bolla valore al trascinamento',
        slider_max_entity: 'Entità massimo (attiva Range Selector)',
        slider_min: 'Minimo personalizzato',
        slider_max: 'Massimo personalizzato',
        slider_step: 'Step personalizzato',
      }
    : {
        slider_style: 'Slider style',
        slider_ticks: 'Discrete ticks',
        slider_value_label: 'Show value bubble on drag',
        slider_max_entity: 'Max entity (enables Range Selector)',
        slider_min: 'Custom min',
        slider_max: 'Custom max',
        slider_step: 'Custom step',
      };

  return html`
    <ha-expansion-panel outlined data-slider-settings-panel>
      <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
      <span slot="header">${isIt ? 'Slider (Stile, Tick & Range)' : 'Slider (Style, Ticks & Range)'}</span>
      <div class="panel-body">
        <ha-form
          .hass=${params.hass}
          .data=${data}
          .schema=${schema}
          .computeLabel=${(s: { name: string }) => labels[s.name] ?? s.name}
          @value-changed=${(e: CustomEvent<{ value: Record<string, unknown> }>) => {
            e.stopPropagation();
            const v = e.detail.value ?? {};
            const next: M3ESliderEditorConfig = {
              slider_style: (v.slider_style as M3ESliderEditorConfig['slider_style']) || 'auto',
              slider_ticks: (v.slider_ticks as M3ESliderEditorConfig['slider_ticks']) || 'auto',
              slider_value_label: v.slider_value_label !== false,
              slider_max_entity:
                typeof v.slider_max_entity === 'string' && v.slider_max_entity.trim()
                  ? v.slider_max_entity.trim()
                  : undefined,
              slider_min:
                typeof v.slider_min === 'number' && Number.isFinite(v.slider_min)
                  ? v.slider_min
                  : undefined,
              slider_max:
                typeof v.slider_max === 'number' && Number.isFinite(v.slider_max)
                  ? v.slider_max
                  : undefined,
              slider_step:
                typeof v.slider_step === 'number' && Number.isFinite(v.slider_step) && v.slider_step > 0
                  ? v.slider_step
                  : undefined,
            };
            params.onSliderChanged(next);
          }}
        ></ha-form>
      </div>
    </ha-expansion-panel>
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
    ...(cfg.progress_style !== undefined ? { progress_style: cfg.progress_style } : {}),
    ...(cfg.slider_style !== undefined ? { slider_style: cfg.slider_style } : {}),
    ...(cfg.slider_ticks !== undefined ? { slider_ticks: cfg.slider_ticks } : {}),
    ...(cfg.slider_value_label !== undefined ? { slider_value_label: cfg.slider_value_label } : {}),
    ...(cfg.slider_min !== undefined ? { slider_min: cfg.slider_min } : {}),
    ...(cfg.slider_max !== undefined ? { slider_max: cfg.slider_max } : {}),
    ...(cfg.slider_step !== undefined ? { slider_step: cfg.slider_step } : {}),
    ...(cfg.slider_max_entity !== undefined ? { slider_max_entity: cfg.slider_max_entity } : {}),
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
