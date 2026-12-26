import { LitElement, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EStatusBadgeConfig } from '../types/home-assistant';
import { m3eEditorStyles } from '../styles/m3e-editor-styles';
import type { M3ERemoteCardConfig } from '../cards/m3e-remote-card';
import type { M3eDynamicIconConfig } from '../utils/dynamic-icon-paths';
import './m3e-popup-header-editor';
import './m3e-optional-settings-editor';
import './m3e-dynamic-icon-editor';
import './m3e-custom-popup-editor';
import './m3e-remote-card-editor';
import '../utils/confirm-action';
import { supportsConfirmToggle, type M3eConfirmConfig } from '../utils/confirm-action';
import {
  STATUS_POPUP_TYPE_FIELD,
  buildMediaProgressStyleField,
  resolveStatusPopupType,
  renderSharedPopupHeaderControls,
  renderSharedOptionalControls,
  renderSharedSliderControls,
} from '../utils/status-popup-shared';

const BADGE_ENTITY_SCHEMA = [
  { name: 'entity', required: true, selector: { entity: {} } },
  STATUS_POPUP_TYPE_FIELD,
];

const BADGE_CONTENT_SCHEMA = [
  {
    name: 'badge_style',
    selector: {
      select: {
        mode: 'dropdown',
        options: [
          { value: 'glance', label: 'Glance Mini (Cerchio · At a Glance)' },
          { value: 'glance_icon', label: 'Glance Mini Solo Icona (Cerchio compatto)' },
          { value: 'split', label: 'Split Tonal Pill (Fitbit Squircle · Telemetria)' },
          { value: 'dot', label: 'Minimal Dot Badge (Ultra-compatto con pallino)' },
        ],
      },
    },
  },
  {
    name: 'name',
    selector: { entity_name: {} },
    context: { entity: 'entity' },
  },
  { name: 'icon', selector: { icon: {} } },
  { name: 'use_entity_icon', selector: { boolean: {} } },
  { name: 'hide_state', selector: { boolean: {} } },
  {
    name: 'state_content',
    selector: { ui_state_content: { allow_name: false } },
    context: { filter_entity: 'entity' },
  },
  { name: 'active_state', selector: { text: {} } },
];

const BADGE_ALERT_SCHEMA = [
  {
    name: 'base_color',
    selector: { ui_color: { default_color: 'state', include_state: true } },
  },
  { name: 'alert_color', selector: { boolean: {} } },
  {
    name: 'alert_custom_color',
    selector: { ui_color: { default_color: 'red', include_none: true } },
  },
  {
    name: 'alert_attribute',
    selector: { attribute: {} },
    context: { filter_entity: 'entity' },
  },
  {
    type: 'grid',
    name: '',
    schema: [
      {
        name: 'alert_operator',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'equals', label: 'Uguale a (stato/valore)' },
              { value: 'not_equals', label: 'Diverso da' },
              { value: 'above', label: 'Maggiore di (>)' },
              { value: 'below', label: 'Minore di (<)' },
              { value: 'changed', label: 'Quando cambia (o diverso da)' },
            ],
          },
        },
      },
      { name: 'alert_value', selector: { text: {} } },
    ],
  },
];

const BADGE_PROGRESS_SCHEMA = [
  {
    type: 'grid',
    name: '',
    schema: [
      { name: 'progress_enabled', selector: { boolean: {} } },
      { name: 'progress_start_now', selector: { boolean: {} } },
    ],
  },
  { name: 'progress_start_last_changed', selector: { boolean: {} } },
  { name: 'progress_entity', selector: { entity: {} } },
  { name: 'progress_start_entity', selector: { entity: {} } },
  { name: 'progress_start_value', selector: { text: {} } },
  { name: 'progress_end_entity', selector: { entity: {} } },
  { name: 'progress_end_value', selector: { text: {} } },
  {
    type: 'grid',
    name: '',
    schema: [
      { name: 'progress_invert', selector: { boolean: {} } },
      { name: 'progress_show_percent', selector: { boolean: {} } },
    ],
  },
  { name: 'progress_show_entity_state', selector: { boolean: {} } },
];

const BADGE_INTERACTIONS_SCHEMA = [
  {
    name: 'tap_action',
    selector: {
      select: {
        mode: 'dropdown',
        options: [
          { value: 'popup', label: 'Apri popup M3E' },
          { value: 'more-info', label: 'Dettagli Home Assistant (More-info)' },
          { value: 'toggle', label: 'Toggle stato' },
          { value: 'navigate', label: 'Naviga / Apri Pop-up (#hash)' },
          { value: 'none', label: 'Nessuna azione' },
        ],
      },
    },
  },
  { name: 'navigation_path', selector: { navigation: {} } },
];

const LABELS: Record<string, string> = {
  entity: 'Entità',
  popup_type: 'Tipo di popup',
  badge_style: 'Stile Badge',
  name: 'Nome',
  icon: 'Icona personalizzata',
  use_entity_icon: 'Usa icona entità HA',
  hide_state: 'Nascondi stato',
  alert_color: 'Attiva modalità Alert',
  base_color: 'Colore base badge',
  alert_custom_color: 'Colore modalità Alert',
  alert_attribute: 'Attributo da monitorare per Alert',
  alert_operator: 'Condizione Alert',
  alert_value: 'Valore o soglia Alert',
  state_content: 'Contenuto stato',
  active_state: 'Stati attivi personalizzati',
  tap_action: 'Azione al tocco',
  navigation_path: 'Percorso di navigazione',
  progress_enabled: 'Abilita Entity Progress Badge',
  progress_start_now: 'Partenza da ora',
  progress_start_last_changed: 'Partenza da ultima modifica',
  progress_entity: 'Entità progresso',
  progress_start_entity: 'Entità valore iniziale',
  progress_start_value: 'Valore iniziale fisso',
  progress_end_entity: 'Entità valore finale',
  progress_end_value: 'Valore finale fisso',
  progress_invert: 'Inverti barra',
  progress_show_percent: 'Mostra percentuale',
  progress_show_entity_state: 'Mostra stato entità progresso',
};

@customElement('m3e-status-badge-editor')
export class M3EStatusBadgeEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EStatusBadgeConfig;

  public setConfig(config: M3EStatusBadgeConfig): void {
    this._config = {
      badge_style: 'glance',
      tap_action: 'more-info',
      alert_color: false,
      ...config,
    };
  }

  private _computeLabel = (schema: { name: string }): string => LABELS[schema.name] ?? schema.name;

  private _emitConfig(config: M3EStatusBadgeConfig): void {
    this._config = config;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3EStatusBadgeConfig> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    this._emitConfig({
      ...this._config,
      ...e.detail.value,
    });
  };

  protected override render() {
    if (!this._config) return nothing;
    const isIt = String(this.hass?.language ?? 'it').toLowerCase().startsWith('it');
    const resolvedType = resolveStatusPopupType(
      this.hass,
      this._config.entity,
      this._config.popup_type,
    );
    const activeHeader = this._config.header ?? this._config.popup_header;

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${BADGE_ENTITY_SCHEMA}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onFormChanged}
        ></ha-form>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <span slot="header">Content</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${resolveStatusPopupType(
                this.hass,
                this._config.entity,
                this._config.popup_type,
              ) === 'media'
                ? [...BADGE_CONTENT_SCHEMA, buildMediaProgressStyleField(isIt)]
                : BADGE_CONTENT_SCHEMA}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette"></ha-icon>
          <span slot="header">${isIt ? 'Colori & Modalità Alert' : 'Colors & Alert Mode'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${BADGE_ALERT_SCHEMA}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        ${renderSharedOptionalControls({
          hass: this.hass,
          entityId: this._config.entity,
          popupType: this._config.popup_type,
          config: this._config,
          onOptionalChanged: (value) => {
            if (!this._config) return;
            const next: M3EStatusBadgeConfig = {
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

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:progress-clock"></ha-icon>
          <span slot="header">Progress (Entity Progress Badge)</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${BADGE_PROGRESS_SCHEMA}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap"></ha-icon>
          <span slot="header">Interactions</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${BADGE_INTERACTIONS_SCHEMA}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
            ${supportsConfirmToggle(this._config.entity)
              ? html`
                  <m3e-confirm-action-editor
                    .hass=${this.hass}
                    .entityId=${this._config.entity}
                    .value=${this._config.confirm_toggle}
                    @m3e-confirm-changed=${(
                      e: CustomEvent<{ value: M3eConfirmConfig | undefined }>,
                    ) => {
                      e.stopPropagation();
                      if (!this._config) return;
                      const next: M3EStatusBadgeConfig = { ...this._config };
                      if (e.detail.value) next.confirm_toggle = e.detail.value;
                      else delete next.confirm_toggle;
                      this._emitConfig(next);
                    }}
                  ></m3e-confirm-action-editor>
                `
              : nothing}
          </div>
        </ha-expansion-panel>

        ${resolvedType === 'remote'
          ? (() => {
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

        ${resolvedType === 'custom'
          ? html`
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
            `
          : nothing}

        ${renderSharedPopupHeaderControls({
          hass: this.hass,
          entityId: this._config.entity,
          header: activeHeader,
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
            const next: M3EStatusBadgeConfig = { ...this._config, header };
            delete next.popup_header;
            this._emitConfig(next);
          },
        })}

        <m3e-dynamic-icon-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.dynamic_icon}
          @m3e-dynamic-icon-changed=${(e: CustomEvent<{ value: M3eDynamicIconConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emitConfig({ ...this._config, dynamic_icon: e.detail.value });
          }}
        ></m3e-dynamic-icon-editor>
      </div>
    `;
  }

  static override styles = [m3eEditorStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-status-badge-editor': M3EStatusBadgeEditor;
  }
}
