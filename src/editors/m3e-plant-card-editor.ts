import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import type { M3EPlantCardConfig } from '../cards/m3e-plant-card';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';
import './m3e-optional-settings-editor';
import type { M3eOptionalSettingsConfig } from './m3e-optional-settings-editor';

@customElement('m3e-plant-card-editor')
export class M3EPlantCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EPlantCardConfig;

  public setConfig(config: M3EPlantCardConfig): void {
    this._config = {
      mode: 'auto',
      days: 7,
      show_filters: true,
      show_predictions: true,
      show_tasks: true,
      confirm_early: true,
      expanded: true,
      show_history: true,
      tap_action: 'popup',
      ...config,
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3EPlantCardConfig): void {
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
    const next: M3EPlantCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3EPlantCardConfig>),
    };
    const optionalKeys = [
      'entity',
      'title',
      'species',
      'icon',
      'image',
      'area',
      'floor',
      'label',
      'exclude_label',
      'todo_entity',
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
    this._emit(next);
  };

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          mode: 'Modalità card',
          entity: 'Entità pianta',
          entities: 'Piante da mostrare',
          title: 'Titolo card',
          name: 'Nome',
          species: 'Specie personalizzata',
          icon: 'Icona',
          image: 'URL foto',
          area: 'Filtra per area',
          floor: 'Filtra per piano',
          label: 'Filtra per etichetta',
          exclude_label: 'Escludi etichetta',
          todo_entity: 'Lista attività cure',
          days: 'Orizzonte giorni',
          show_filters: 'Mostra filtri area',
          show_predictions: 'Mostra previsioni annaffiatura',
          show_tasks: 'Mostra attività extra',
          confirm_early: 'Conferma completamento anticipato',
          expanded: 'Espansa di default',
          show_history: 'Mostra grafico storico nel popup',
          tap_action: 'Azione al tap',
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
          mode: 'Card mode',
          entity: 'Plant entity',
          entities: 'Plants to show',
          title: 'Card title',
          name: 'Name',
          species: 'Custom species',
          icon: 'Icon',
          image: 'Photo URL',
          area: 'Filter by area',
          floor: 'Filter by floor',
          label: 'Filter by label',
          exclude_label: 'Exclude label',
          todo_entity: 'Care to-do list',
          days: 'Days horizon',
          show_filters: 'Show area filters',
          show_predictions: 'Show watering predictions',
          show_tasks: 'Show extra tasks',
          confirm_early: 'Confirm early completion',
          expanded: 'Expanded by default',
          show_history: 'Show history chart in popup',
          tap_action: 'Tap action',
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
    const isAgenda =
      this._config.mode === 'agenda' ||
      (this._config.mode !== 'single' &&
        ((Array.isArray(this._config.entities) && this._config.entities.length > 1) ||
          Boolean(this._config.area || this._config.floor || this._config.label || this._config.exclude_label)));

    const modeSchema = [
      {
        name: 'mode',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'auto', label: it ? 'Automatico' : 'Automatic' },
              { value: 'single', label: it ? 'Singola pianta' : 'Single plant' },
              { value: 'agenda', label: it ? 'Agenda multi-pianta' : 'Multi-plant agenda' },
            ],
          },
        },
      },
      ...(isAgenda
        ? [
            { name: 'title', selector: { text: {} } },
            { name: 'entities', selector: { entity: { domain: 'plant', multiple: true } } },
            { name: 'todo_entity', selector: { entity: { domain: 'todo' } } },
            { name: 'days', selector: { number: { min: 1, max: 60, mode: 'box' } } },
          ]
        : [
            { name: 'entity', selector: { entity: { domain: ['plant', 'sensor'] } } },
            { name: 'name', selector: { entity_name: {} }, context: { entity: 'entity' } },
            { name: 'species', selector: { text: {} } },
            { name: 'icon', selector: { icon: {} } },
            { name: 'image', selector: { text: {} } },
          ]),
    ];

    const filtersSchema = [
      { name: 'area', selector: { area: { multiple: true } } },
      { name: 'floor', selector: { floor: { multiple: true } } },
      { name: 'label', selector: { label: { multiple: true } } },
      { name: 'exclude_label', selector: { label: { multiple: true } } },
    ];

    const togglesSchema = [
      { name: 'expanded', selector: { boolean: {} } },
      ...(isAgenda ? [{ name: 'show_filters', selector: { boolean: {} } }] : []),
      { name: 'show_predictions', selector: { boolean: {} } },
      { name: 'show_tasks', selector: { boolean: {} } },
      { name: 'confirm_early', selector: { boolean: {} } },
      { name: 'show_history', selector: { boolean: {} } },
      {
        name: 'tap_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'popup', label: it ? 'Apri popup Pianta M3E' : 'Open M3E Plant Popup' },
              { value: 'more-info', label: it ? 'Dettagli HA' : 'More info' },
              { value: 'none', label: it ? 'Nessuna azione' : 'None' },
            ],
          },
        },
      },
    ];

    const sensorsSchema = [
      { name: 'moisture_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'illuminance_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'temperature_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'humidity_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'conductivity_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'battery_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'dli_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'vpd_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'next_watering_entity', selector: { entity: { domain: 'sensor' } } },
    ];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${modeSchema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onChanged}
        ></ha-form>

        ${isAgenda
          ? html`
              <ha-expansion-panel outlined>
                <ha-icon slot="leading-icon" icon="mdi:filter-variant"></ha-icon>
                <span slot="header">${it ? 'Filtri auto-discovery' : 'Auto-discovery filters'}</span>
                <div class="panel-body">
                  <ha-form
                    .hass=${this.hass}
                    .data=${this._config}
                    .schema=${filtersSchema}
                    .computeLabel=${this._computeLabel}
                    @value-changed=${this._onChanged}
                  ></ha-form>
                </div>
              </ha-expansion-panel>
            `
          : nothing}

        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:tune"></ha-icon>
          <span slot="header">${it ? 'Comportamento e opzioni' : 'Behavior & options'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${togglesSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        ${!isAgenda
          ? html`
              <ha-expansion-panel outlined>
                <ha-icon slot="leading-icon" icon="mdi:sprout-outline"></ha-icon>
                <span slot="header">${it ? 'Override sensori' : 'Sensor overrides'}</span>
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
            `
          : nothing}

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.header}
          .fullscreen=${Boolean(this._config.popup_fullscreen)}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3EPlantCardConfig['header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, header: e.detail.value });
          }}
        ></m3e-popup-header-editor>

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
            this._emit({ ...this._config, ...e.detail.value });
          }}
        ></m3e-optional-settings-editor>
      </div>
    `;
  }

  static styles = css`
    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .panel-body {
      padding: 12px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-plant-card-editor': M3EPlantCardEditor;
  }
}
