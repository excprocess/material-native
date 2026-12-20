import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EAlarmCardConfig } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';

@customElement('m3e-alarm-card-editor')
export class M3EAlarmCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EAlarmCardConfig;

  public setConfig(config: M3EAlarmCardConfig): void {
    const hasExplicit = Boolean(
      config.entity?.trim() || (Array.isArray(config.entities) && config.entities.length > 0),
    );
    this._config = {
      tap_action: 'popup',
      auto_detect: config.auto_detect ?? !hasExplicit,
      show_disabled: config.show_disabled !== false,
      ...config,
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _onChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    const next: M3EAlarmCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3EAlarmCardConfig>),
    };
    if (!next.entity) delete next.entity;
    if (!next.entities || next.entities.length === 0) delete next.entities;
    if (!next.name) delete next.name;
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _computeLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    const labels: Record<string, string> = isIt
      ? {
          auto_detect: 'Rilevamento automatico sveglie Alexa (*_next_alarm)',
          show_disabled: 'Mostra anche le sveglie disattivate',
          entity: 'Sensore sveglie principale (opzionale con autodetect)',
          entities: 'Sensori sveglie aggiuntivi (opzionale)',
          name: 'Nome personalizzato (stato vuoto)',
          tap_action: 'Azione al tap sulla sveglia',
        }
      : {
          auto_detect: 'Auto-detect Alexa alarms (*_next_alarm)',
          show_disabled: 'Show disabled alarms as well',
          entity: 'Primary alarm sensor (optional with auto-detect)',
          entities: 'Additional alarm sensors (optional)',
          name: 'Custom title (empty state)',
          tap_action: 'Alarm card tap action',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const isIt = this._isIt;

    const sourcesSchema = [
      { name: 'auto_detect', selector: { boolean: {} } },
      { name: 'show_disabled', selector: { boolean: {} } },
      { name: 'entity', selector: { entity: { domain: ['sensor'] } } },
      { name: 'entities', selector: { entity: { domain: ['sensor'], multiple: true } } },
    ];

    const appearanceSchema = [
      { name: 'name', selector: { text: {} } },
      {
        name: 'tap_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              {
                value: 'popup',
                label: isIt
                  ? 'Popup Sveglia M3E (attiva, salta, elimina, crea)'
                  : 'M3E Alarm Popup (toggle, skip, delete, create)',
              },
              { value: 'more-info', label: isIt ? 'Dettagli (More-info)' : 'More info' },
              { value: 'none', label: isIt ? 'Nessuna azione' : 'None' },
            ],
          },
        },
      },
    ];

    const data = {
      auto_detect: this._config.auto_detect !== false,
      show_disabled: this._config.show_disabled !== false,
      entity: this._config.entity ?? '',
      entities: this._config.entities ?? [],
      name: this._config.name ?? '',
      tap_action: this._config.tap_action ?? 'popup',
    };

    return html`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:alarm"></ha-icon>
          <span slot="header">
            ${isIt ? 'Sorgenti Sveglie (Alexa Media Player)' : 'Alarm Sources (Alexa Media Player)'}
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
          @m3e-header-changed=${(e: CustomEvent<{ value: M3EAlarmCardConfig['header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next: M3EAlarmCardConfig = { ...this._config, header: e.detail.value };
            this._config = next;
            this.dispatchEvent(
              new CustomEvent('config-changed', {
                detail: { config: next },
                bubbles: true,
                composed: true,
              }),
            );
          }}
        ></m3e-popup-header-editor>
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
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-alarm-card-editor': M3EAlarmCardEditor;
  }
}
