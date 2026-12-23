import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3ETimerCardConfig } from '../types/home-assistant';
import './m3e-popup-header-editor';
import './m3e-dynamic-icon-editor';
import type { M3eDynamicIconConfig } from '../utils/dynamic-icon-paths';
import { getLocale } from '../utils/i18n';

@customElement('m3e-timer-card-editor')
export class M3ETimerCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETimerCardConfig;

  public setConfig(config: M3ETimerCardConfig): void {
    const hasExplicit = Boolean(
      config.entity?.trim() || (Array.isArray(config.entities) && config.entities.length > 0),
    );
    this._config = {
      tap_action: 'popup',
      auto_detect: config.auto_detect ?? !hasExplicit,
      include_ha_timers: config.include_ha_timers !== false,
      include_voice_assist: config.include_voice_assist !== false,
      include_alexa: config.include_alexa !== false,
      include_google_home: config.include_google_home !== false,
      progress_style: config.progress_style ?? 'wavy',
      size: config.size ?? 'medium',
      ...config,
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3ETimerCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    const next: M3ETimerCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3ETimerCardConfig>),
    };
    if (!next.entity) delete next.entity;
    if (!next.entities || next.entities.length === 0) delete next.entities;
    if (!next.name) delete next.name;
    if (!next.icon) delete next.icon;
    if (!next.custom_action_label) delete next.custom_action_label;
    if (!next.custom_action_icon) delete next.custom_action_icon;
    if (!next.custom_action_entity) delete next.custom_action_entity;
    if (!next.custom_action_service) delete next.custom_action_service;
    this._emit(next);
  };

  private _computeLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    const labels: Record<string, string> = isIt
      ? {
          auto_detect: 'Rilevamento automatico timer attivi',
          include_ha_timers: 'Timer nativi Home Assistant (timer.*)',
          include_voice_assist: 'Timer Voice Assistant / Assist Satellite',
          include_alexa: 'Timer Alexa Media Player (*_next_timer)',
          include_google_home: 'Timer Google Home (*_timers)',
          entity: 'Entità timer principale (opzionale con autodetect)',
          entities: 'Entità timer aggiuntive (opzionale)',
          custom_action_label: 'Nome pulsante azione',
          custom_action_icon: 'Icona pulsante azione',
          custom_action_entity: 'Entità azione (script, button, automation, switch...)',
          custom_action_service: 'Servizio personalizzato (es. script.ferma_timer)',
          name: 'Nome personalizzato (usato se il timer non ha etichetta)',
          icon: 'Icona personalizzata',
          progress_style: 'Stile indicatore di progresso',
          size: 'Dimensione card',
          tap_action: 'Azione al tap sulla card',
          wide: 'Scala pressione card larga (wide)',
        }
      : {
          auto_detect: 'Auto-detect active timers',
          include_ha_timers: 'Native Home Assistant timers (timer.*)',
          include_voice_assist: 'Voice Assistant / Assist Satellite timers',
          include_alexa: 'Alexa Media Player timers (*_next_timer)',
          include_google_home: 'Google Home timers (*_timers)',
          entity: 'Primary timer entity (optional with auto-detect)',
          entities: 'Additional timer entities (optional)',
          custom_action_label: 'Action button label',
          custom_action_icon: 'Action button icon',
          custom_action_entity: 'Action entity (script, button, automation, switch...)',
          custom_action_service: 'Custom service (e.g. script.stop_timer)',
          name: 'Custom name (fallback when timer has no label)',
          icon: 'Custom icon',
          progress_style: 'Progress indicator style',
          size: 'Card size',
          tap_action: 'Card tap action',
          wide: 'Wide card press scale',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const isIt = this._isIt;
    const autoDetect = this._config.auto_detect === true;

    const sourcesSchema: unknown[] = [
      { name: 'auto_detect', selector: { boolean: {} } },
    ];

    if (autoDetect) {
      sourcesSchema.push({
        type: 'grid',
        name: '',
        schema: [
          { name: 'include_ha_timers', selector: { boolean: {} } },
          { name: 'include_voice_assist', selector: { boolean: {} } },
          { name: 'include_alexa', selector: { boolean: {} } },
          { name: 'include_google_home', selector: { boolean: {} } },
        ],
      });
    }

    sourcesSchema.push(
      {
        name: 'entity',
        selector: { entity: { domain: ['timer', 'sensor', 'assist_satellite'] } },
      },
      {
        name: 'entities',
        selector: { entity: { domain: ['timer', 'sensor', 'assist_satellite'], multiple: true } },
      },
    );

    const customActionSchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'custom_action_label', selector: { text: {} } },
          { name: 'custom_action_icon', selector: { icon: {} } },
        ],
      },
      {
        name: 'custom_action_entity',
        selector: {
          entity: { domain: ['script', 'button', 'input_button', 'automation', 'scene', 'switch'] },
        },
      },
      { name: 'custom_action_service', selector: { text: {} } },
    ];

    const appearanceSchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'name', selector: { text: {} } },
          { name: 'icon', selector: { icon: {} } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'progress_style',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  {
                    value: 'wavy',
                    label: isIt ? 'Ondulato (M3 Expressive)' : 'Wavy (M3 Expressive)',
                  },
                  {
                    value: 'flat',
                    label: isIt ? 'Piatto (M3 Standard)' : 'Flat (M3 Standard)',
                  },
                ],
              },
            },
          },
          {
            name: 'size',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'small', label: isIt ? 'Piccola' : 'Small' },
                  { value: 'medium', label: isIt ? 'Media' : 'Medium' },
                  { value: 'large', label: isIt ? 'Grande' : 'Large' },
                ],
              },
            },
          },
        ],
      },
      {
        name: 'tap_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'popup', label: isIt ? 'Popup Timer M3E (crea / modifica)' : 'M3E Timer Popup (create / edit)' },
              { value: 'more-info', label: isIt ? 'Dettagli (More-info)' : 'More info' },
              { value: 'toggle', label: isIt ? 'Avvia / Annulla' : 'Start / Cancel' },
              { value: 'none', label: isIt ? 'Nessuna azione' : 'None' },
            ],
          },
        },
      },
      { name: 'wide', selector: { boolean: {} } },
    ];

    const data = {
      auto_detect: autoDetect,
      include_ha_timers: this._config.include_ha_timers !== false,
      include_voice_assist: this._config.include_voice_assist !== false,
      include_alexa: this._config.include_alexa !== false,
      include_google_home: this._config.include_google_home !== false,
      entity: this._config.entity ?? '',
      entities: this._config.entities ?? [],
      custom_action_label: this._config.custom_action_label ?? '',
      custom_action_icon: this._config.custom_action_icon ?? '',
      custom_action_entity: this._config.custom_action_entity ?? '',
      custom_action_service: this._config.custom_action_service ?? '',
      name: this._config.name ?? '',
      icon: this._config.icon ?? '',
      progress_style: this._config.progress_style ?? 'wavy',
      size: this._config.size ?? 'medium',
      tap_action: this._config.tap_action ?? 'more-info',
      wide: this._config.wide === true,
    };

    return html`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:timer-outline"></ha-icon>
          <span slot="header">
            ${isIt ? 'Sorgenti Timer & Autodetect' : 'Timer Sources & Auto-detect'}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${data}
              .schema=${sourcesSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap-button"></ha-icon>
          <span slot="header">
            ${isIt
              ? 'Azione personalizzata (Alexa / Google Home / Assist)'
              : 'Custom Stop / Cancel Action (Alexa / Google Home / Assist)'}
          </span>
          <div class="panel-body">
            <div class="hint">
              ${isIt
                ? 'Google Home usa automaticamente google_home.delete_timer con il timer_id. Alexa Media Player invece non espone un arresto nativo: configura qui uno script o servizio personalizzato.'
                : 'Google Home automatically uses google_home.delete_timer with timer_id. Alexa Media Player has no native cancel: configure a custom script or service here.'}
            </div>
            <ha-form
              .hass=${this.hass}
              .data=${data}
              .schema=${customActionSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${isIt ? 'Aspetto e Interazioni' : 'Appearance & Interactions'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${data}
              .schema=${appearanceSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3ETimerCardConfig['header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, header: e.detail.value });
          }}
        ></m3e-popup-header-editor>

        <m3e-dynamic-icon-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${(this._config as { dynamic_icon?: M3eDynamicIconConfig }).dynamic_icon}
          @m3e-dynamic-icon-changed=${(e: CustomEvent<{ value: M3eDynamicIconConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, dynamic_icon: e.detail.value });
          }}
        ></m3e-dynamic-icon-editor>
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
      --expansion-panel-summary-padding: 0 16px;
      --expansion-panel-content-padding: 0;
    }

    .panel-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .hint {
      font-size: 12.5px;
      line-height: 1.4;
      color: var(--secondary-text-color);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-timer-card-editor': M3ETimerCardEditor;
  }
}
