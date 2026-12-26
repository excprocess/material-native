import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import type { M3EPlantCardConfig } from '../cards/m3e-plant-card';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';
import './m3e-dynamic-icon-editor';
import './m3e-optional-settings-editor';
import type { M3eOptionalSettingsConfig } from './m3e-optional-settings-editor';
import type { M3eDynamicIconConfig } from '../utils/dynamic-icon-paths';

@customElement('m3e-plant-card-editor')
export class M3EPlantCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EPlantCardConfig;

  public setConfig(config: M3EPlantCardConfig): void {
    this._config = {
      expanded: false,
      show_history: true,
      tap_action: 'popup',
      ...config,
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _onChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    const next: M3EPlantCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3EPlantCardConfig>),
    };
    const optionalKeys = [
      'entity',
      'species',
      'icon',
      'image',
      'moisture_entity',
      'illuminance_entity',
      'temperature_entity',
      'humidity_entity',
      'conductivity_entity',
      'dli_entity',
      'vpd_entity',
      'battery_entity',
      'next_watering_entity',
    ] as const;
    for (const k of optionalKeys) {
      if (!next[k]) delete next[k];
    }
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
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          entity: 'Entità pianta (Olen / HA) — lascia vuoto per sensori singoli',
          name: 'Nome',
          species: 'Specie / Sottotitolo personalizzato',
          icon: 'Icona personalizzata (vuoto = foglia M3)',
          image: 'URL foto personalizzata (opzionale)',
          expanded: 'Espansa di default',
          show_history: 'Mostra grafico storico nel popup',
          tap_action: 'Azione al tap sulla card',
          moisture_entity: 'Sensore umidità terreno',
          illuminance_entity: 'Sensore illuminazione',
          temperature_entity: 'Sensore temperatura',
          humidity_entity: 'Sensore umidità aria',
          conductivity_entity: 'Sensore conduttività',
          dli_entity: 'Sensore DLI',
          vpd_entity: 'Sensore VPD',
          battery_entity: 'Sensore batteria',
          next_watering_entity: 'Sensore prossima irrigazione',
        }
      : {
          entity: 'Plant entity (Olen / HA) — leave empty for individual sensors',
          name: 'Name',
          species: 'Custom species / subtitle',
          icon: 'Custom icon (empty = M3 leaf)',
          image: 'Custom photo URL (optional)',
          expanded: 'Expanded by default',
          show_history: 'Show inline history chart in popup',
          tap_action: 'Card tap action',
          moisture_entity: 'Soil moisture sensor',
          illuminance_entity: 'Illuminance sensor',
          temperature_entity: 'Temperature sensor',
          humidity_entity: 'Air humidity sensor',
          conductivity_entity: 'Conductivity sensor',
          dli_entity: 'DLI sensor',
          vpd_entity: 'VPD sensor',
          battery_entity: 'Battery sensor',
          next_watering_entity: 'Next watering sensor',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;
    const isPlantDomain = Boolean(this._config.entity?.startsWith('plant.'));

    const mainSchema = [
      {
        name: 'entity',
        selector: { entity: { domain: ['plant', 'sensor'] } },
      },
    ];

    const contentSchema = isPlantDomain
      ? [
          {
            name: 'name',
            selector: { entity_name: {} },
            context: { entity: 'entity' },
          },
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'species', selector: { text: {} } },
              { name: 'icon', selector: { icon: {} } },
            ],
          },
          { name: 'image', selector: { text: {} } },
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'expanded', selector: { boolean: {} } },
              { name: 'show_history', selector: { boolean: {} } },
            ],
          },
          {
            name: 'tap_action',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'popup', label: it ? 'Apri popup Pianta M3E' : 'Open M3E Plant Popup' },
                  { value: 'more-info', label: it ? 'Dettagli HA (More-info)' : 'More info' },
                  { value: 'none', label: it ? 'Nessuna azione' : 'None' },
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
              { name: 'name', selector: { text: {} } },
              { name: 'icon', selector: { icon: {} } },
            ],
          },
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'expanded', selector: { boolean: {} } },
              { name: 'show_history', selector: { boolean: {} } },
            ],
          },
          {
            name: 'tap_action',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'popup', label: it ? 'Apri popup Pianta M3E' : 'Open M3E Plant Popup' },
                  { value: 'more-info', label: it ? 'Dettagli HA (More-info)' : 'More info' },
                  { value: 'none', label: it ? 'Nessuna azione' : 'None' },
                ],
              },
            },
          },
        ];

    const sensorsSchema: unknown[] = [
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
      { name: 'next_watering_entity', selector: { entity: { domain: 'sensor' } } },
    ];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${mainSchema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onChanged}
        ></ha-form>

        <ha-expansion-panel outlined ?expanded=${!isPlantDomain}>
          <ha-icon slot="leading-icon" icon="mdi:sprout-outline"></ha-icon>
          <span slot="header">
            ${isPlantDomain
              ? it
                ? 'Sensori (Override opzionale)'
                : 'Sensors (Optional override)'
              : it
                ? 'Sensori singoli'
                : 'Individual sensors'}
          </span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${sensorsSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined ?expanded=${isPlantDomain}>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <span slot="header">${it ? 'Contenuto e Aspetto' : 'Content & Appearance'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${contentSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${(this._config as { header?: import('../types/popup-header').M3EPopupHeaderConfig }).header}
          @m3e-header-changed=${(e: CustomEvent<{ value: import('../types/popup-header').M3EPopupHeaderConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next = { ...this._config, header: e.detail.value };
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

        <m3e-dynamic-icon-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${(this._config as { dynamic_icon?: M3eDynamicIconConfig }).dynamic_icon}
          @m3e-dynamic-icon-changed=${(e: CustomEvent<{ value: M3eDynamicIconConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next = { ...this._config, dynamic_icon: e.detail.value };
            this._config = next;
            this.dispatchEvent(
              new CustomEvent('config-changed', {
                detail: { config: next },
                bubbles: true,
                composed: true,
              }),
            );
          }}
        ></m3e-dynamic-icon-editor>

        <m3e-optional-settings-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .options=${['show_env_charts', 'show_battery_chart']}
          .value=${{
            show_env_charts: Boolean(this._config.show_env_charts),
            show_battery_chart: Boolean(this._config.show_battery_chart),
          }}
          @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next = { ...this._config, ...e.detail.value };
            this._config = next;
            this.dispatchEvent(
              new CustomEvent('config-changed', {
                detail: { config: next },
                bubbles: true,
                composed: true,
              }),
            );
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
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-plant-card-editor': M3EPlantCardEditor;
  }
}
