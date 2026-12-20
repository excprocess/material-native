import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import type { M3EPopupHeaderConfig } from '../types/popup-header';
import './m3e-popup-header-editor';
import type {
  M3EDistributionCardConfig,
  M3EDistributionEntityConfig,
} from '../cards/m3e-distribution-card';
import { getLocale } from '../utils/i18n';

function normalizeList(
  raw: Array<string | M3EDistributionEntityConfig> | undefined,
): M3EDistributionEntityConfig[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => (typeof item === 'string' ? { entity: item } : { ...item }));
}

@customElement('m3e-distribution-card-editor')
export class M3EDistributionCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EDistributionCardConfig;

  public setConfig(config: M3EDistributionCardConfig): void {
    this._config = {
      show_percentage: true,
      show_legend: true,
      show_free_segment: true,
      warn_threshold: 85,
      tap_action: 'popup',
      ...config,
      entities: normalizeList(config.entities),
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3EDistributionCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onGeneralChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    const next: M3EDistributionCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3EDistributionCardConfig>),
    };
    const optStrings = [
      'title',
      'subtitle',
      'icon',
      'total_entity',
      'total_display',
      'unit',
      'free_label',
    ] as const;
    for (const k of optStrings) {
      if (!next[k]) delete next[k];
    }
    if (next.total === undefined || next.total === null || Number.isNaN(Number(next.total))) {
      delete next.total;
    }
    this._emit(next);
  };

  private _updateEntity(idx: number, patch: Partial<M3EDistributionEntityConfig>): void {
    if (!this._config) return;
    const list = normalizeList(this._config.entities);
    const updated: M3EDistributionEntityConfig = { ...list[idx], ...patch };
    if (!updated.name) delete updated.name;
    if (!updated.color) delete updated.color;
    if (!updated.icon) delete updated.icon;
    if (!updated.group) delete updated.group;
    if (!updated.is_free) delete updated.is_free;
    list[idx] = updated;
    this._emit({ ...this._config, entities: list });
  }

  private _addEntity(): void {
    if (!this._config) return;
    const list = normalizeList(this._config.entities);
    list.push({ entity: '' });
    this._emit({ ...this._config, entities: list });
  }

  private _removeEntity(idx: number): void {
    if (!this._config) return;
    const list = normalizeList(this._config.entities);
    if (list.length <= 1) return;
    list.splice(idx, 1);
    this._emit({ ...this._config, entities: list });
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          title: 'Titolo',
          subtitle: 'Sottotitolo (nel popup)',
          icon: 'Icona',
          total: 'Capacità totale fissa (opzionale)',
          total_entity: 'Entità capacità totale (opzionale)',
          total_display: 'Testo capacità totale (es. "5 TB")',
          unit: 'Unità di misura (override)',
          free_label: 'Etichetta spazio disponibile',
          warn_threshold: 'Soglia avviso (%)',
          show_percentage: 'Mostra percentuali',
          show_legend: 'Mostra legenda sulla card',
          show_free_segment: 'Mostra quota libera residua',
          tap_action: 'Azione al tap',
          entity: 'Entità sensore',
          name: 'Nome personalizzato',
          color: 'Colore segmento',
          group: 'Gruppo (es. "Altro")',
          is_free: 'È lo spazio libero (escluso dall’usato)',
        }
      : {
          title: 'Title',
          subtitle: 'Subtitle (in popup)',
          icon: 'Icon',
          total: 'Fixed total capacity (optional)',
          total_entity: 'Total capacity entity (optional)',
          total_display: 'Total display text (e.g. "5 TB")',
          unit: 'Unit of measurement (override)',
          free_label: 'Available space label',
          warn_threshold: 'Warning threshold (%)',
          show_percentage: 'Show percentages',
          show_legend: 'Show legend on card',
          show_free_segment: 'Show implicit free segment',
          tap_action: 'Tap action',
          entity: 'Sensor entity',
          name: 'Custom name',
          color: 'Segment color',
          group: 'Group name (e.g. "Other")',
          is_free: 'Represents free space (excluded from used)',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;
    const entities = normalizeList(this._config.entities);

    const generalSchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'title', selector: { text: {} } },
          { name: 'icon', selector: { icon: {} } },
        ],
      },
      { name: 'subtitle', selector: { text: {} } },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'show_legend', selector: { boolean: {} } },
          { name: 'show_percentage', selector: { boolean: {} } },
        ],
      },
      {
        name: 'tap_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'popup', label: it ? 'Apri popup Distribuzione M3E' : 'Open M3E Distribution Popup' },
              { value: 'more-info', label: it ? 'Dettagli HA (More-info)' : 'More info' },
              { value: 'none', label: it ? 'Nessuna azione' : 'None' },
            ],
          },
        },
      },
    ];

    const capacitySchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'total', selector: { number: { min: 0, step: 'any', mode: 'box' } } },
          { name: 'total_display', selector: { text: {} } },
        ],
      },
      { name: 'total_entity', selector: { entity: { domain: 'sensor' } } },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'unit', selector: { text: {} } },
          { name: 'warn_threshold', selector: { number: { min: 1, max: 100, mode: 'box', unit_of_measurement: '%' } } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'free_label', selector: { text: {} } },
          { name: 'show_free_segment', selector: { boolean: {} } },
        ],
      },
    ];

    const toneOptions = [
      { value: '', label: it ? 'Automatico (M3)' : 'Auto (M3)' },
      { value: 'blue', label: it ? 'Blu' : 'Blue' },
      { value: 'amber', label: it ? 'Ambra' : 'Amber' },
      { value: 'coral', label: it ? 'Corallo' : 'Coral' },
      { value: 'green', label: it ? 'Verde' : 'Green' },
      { value: 'purple', label: it ? 'Viola' : 'Purple' },
      { value: 'teal', label: 'Teal' },
      { value: 'pink', label: it ? 'Rosa' : 'Pink' },
      { value: 'grey', label: it ? 'Grigio' : 'Grey' },
    ];

    return html`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:chart-donut"></ha-icon>
          <span slot="header">${it ? 'Aspetto e Comportamento' : 'Appearance & Behavior'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${generalSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onGeneralChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
          <span slot="header">${it ? 'Voci di distribuzione' : 'Distribution items'} (${entities.length})</span>
          <div class="panel-body items-body">
            ${entities.map((item, idx) => {
              const rowSchema = [
                { name: 'entity', required: true, selector: { entity: { domain: ['sensor', 'input_number', 'number'] } } },
                {
                  type: 'grid',
                  name: '',
                  schema: [
                    { name: 'name', selector: { text: {} } },
                    { name: 'color', selector: { select: { mode: 'dropdown', options: toneOptions } } },
                  ],
                },
                {
                  type: 'grid',
                  name: '',
                  schema: [
                    { name: 'icon', selector: { icon: {} } },
                    { name: 'group', selector: { text: {} } },
                  ],
                },
                { name: 'is_free', selector: { boolean: {} } },
              ];
              return html`
                <div class="item-card">
                  <div class="item-card-head">
                    <span>#${idx + 1} · ${item.name || item.entity || (it ? 'Nuova voce' : 'New item')}</span>
                    ${entities.length > 1
                      ? html`
                          <ha-icon-button
                            class="del-btn"
                            .label=${it ? 'Rimuovi' : 'Remove'}
                            @click=${() => this._removeEntity(idx)}
                          >
                            <ha-icon icon="mdi:delete-outline"></ha-icon>
                          </ha-icon-button>
                        `
                      : nothing}
                  </div>
                  <ha-form
                    .hass=${this.hass}
                    .data=${item}
                    .schema=${rowSchema}
                    .computeLabel=${this._computeLabel}
                    @value-changed=${(e: CustomEvent<{ value: Partial<M3EDistributionEntityConfig> }>) => {
                      this._updateEntity(idx, e.detail.value);
                    }}
                  ></ha-form>
                </div>
              `;
            })}

            <ha-button
              appearance="filled"
              size="small"
              @click=${() => this._addEntity()}
            >
              <ha-icon slot="start" icon="mdi:plus"></ha-icon>
              ${it ? 'Aggiungi entità' : 'Add entity'}
            </ha-button>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:database-outline"></ha-icon>
          <span slot="header">${it ? 'Capacità e Soglie (Opzionale)' : 'Capacity & Thresholds (Optional)'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${capacitySchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onGeneralChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .value=${this._config.header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3EPopupHeaderConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, header: e.detail.value });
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
      --expansion-panel-content-padding: 0;
    }

    .panel-body {
      padding: 12px 16px 16px;
    }

    .items-body {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .item-card {
      padding: 12px;
      border-radius: var(--ha-border-radius-lg, 16px);
      border: 1px solid var(--divider-color, var(--outline-color));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .item-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 600;
      color: var(--secondary-text-color);
    }

    .del-btn {
      color: var(--error-color, #ba1a1a);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-distribution-card-editor': M3EDistributionCardEditor;
  }
}
