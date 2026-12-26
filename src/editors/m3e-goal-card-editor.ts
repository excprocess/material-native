import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import {
  getSleepStagesPreset,
  type M3eGoalBreakdownItem,
  type M3eGoalBreakdownTone,
  type M3eGoalCardConfig,
} from '../utils/goal-core';
import './m3e-popup-header-editor';
import './m3e-optional-settings-editor';
import type { M3eOptionalSettingsConfig } from './m3e-optional-settings-editor';

@customElement('m3e-goal-card-editor')
export class M3EGoalCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3eGoalCardConfig;

  public setConfig(config: M3eGoalCardConfig): void {
    this._config = {
      ...config,
      breakdown: Array.isArray(config.breakdown)
        ? config.breakdown.map((b) => ({ ...b }))
        : [],
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3eGoalCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onMainFormChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    this._emit({ ...this._config, ...e.detail.value } as M3eGoalCardConfig);
  };

  private _addBreakdownRow(): void {
    if (!this._config) return;
    const rows = [...(this._config.breakdown ?? [])];
    rows.push({
      label: this._isIt ? `Voce ${rows.length + 1}` : `Item ${rows.length + 1}`,
      tone: 'primary',
    });
    this._emit({ ...this._config, breakdown: rows });
  }

  private _applySleepPreset(): void {
    if (!this._config) return;
    const isIt = this._isIt;
    this._emit({
      ...this._config,
      value_format: 'duration_hm',
      breakdown_title: this._config.breakdown_title || (isIt ? 'Fasi del sonno' : 'Sleep stages'),
      breakdown: getSleepStagesPreset(isIt),
    });
  }

  private _updateBreakdown(idx: number, patch: Partial<M3eGoalBreakdownItem>): void {
    if (!this._config) return;
    const rows = [...(this._config.breakdown ?? [])];
    rows[idx] = { ...rows[idx], ...patch };
    this._emit({ ...this._config, breakdown: rows });
  }

  private _removeBreakdown(idx: number): void {
    if (!this._config) return;
    const rows = [...(this._config.breakdown ?? [])];
    rows.splice(idx, 1);
    this._emit({ ...this._config, breakdown: rows });
  }

  protected render() {
    if (!this._config) return nothing;
    const cfg = this._config;
    const isIt = this._isIt;
    const rows = cfg.breakdown ?? [];

    const mainSchema = [
      { name: 'entity', required: true, selector: { entity: {} } },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'name', selector: { text: {} } },
          { name: 'subtitle', selector: { text: {} } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'subtitle_entity', selector: { entity: {} } },
          {
            name: 'value_format',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'auto', label: isIt ? 'Automatico' : 'Auto' },
                  { value: 'duration_hm', label: isIt ? 'Durata (6h 39m)' : 'Duration (6h 39m)' },
                  { value: 'number', label: isIt ? 'Numero' : 'Number' },
                  { value: 'percent', label: isIt ? 'Percentuale (%)' : 'Percent (%)' },
                ],
              },
            },
          },
        ],
      },
      { name: 'unit', selector: { text: {} } },
    ];

    const goalSchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'goal_direction',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'at_least', label: isIt ? 'Almeno (≥)' : 'At least (≥)' },
                  { value: 'at_most', label: isIt ? 'Al massimo (≤)' : 'At most (≤)' },
                  { value: 'range', label: isIt ? 'Intervallo' : 'Range' },
                ],
              },
            },
          },
          {
            name: 'unmet_tone',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'tertiary', label: isIt ? 'Terziario (M3E)' : 'Tertiary (M3E)' },
                  { value: 'error', label: isIt ? 'Errore' : 'Error' },
                  { value: 'secondary', label: isIt ? 'Secondario' : 'Secondary' },
                ],
              },
            },
          },
        ],
      },
      {
        name: 'target_entity',
        selector: { entity: { domain: ['number', 'input_number'] } },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'target_value', selector: { number: { mode: 'box', step: 'any' } } },
          { name: 'target_step', selector: { number: { mode: 'box', min: 0.01, step: 'any' } } },
        ],
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'met_label', selector: { text: {} } },
          { name: 'unmet_label', selector: { text: {} } },
        ],
      },
    ];

    const labels: Record<string, string> = isIt
      ? {
          entity: 'Entità principale',
          name: 'Titolo',
          subtitle: 'Sottotitolo statico popup',
          subtitle_entity: 'Entità sottotitolo (es. finestra sonno)',
          value_format: 'Formato valore',
          unit: 'Unità personalizzata',
          goal_direction: 'Direzione obiettivo',
          unmet_tone: 'Tono obiettivo non raggiunto',
          target_entity: 'Entità target (number / input_number)',
          target_value: 'Valore target (fallback)',
          target_step: 'Step stepper (- / +)',
          met_label: 'Etichetta raggiunto',
          unmet_label: 'Etichetta non raggiunto',
        }
      : {
          entity: 'Primary entity',
          name: 'Title',
          subtitle: 'Popup static subtitle',
          subtitle_entity: 'Subtitle entity (e.g. sleep window)',
          value_format: 'Value format',
          unit: 'Custom unit',
          goal_direction: 'Goal direction',
          unmet_tone: 'Unmet tone',
          target_entity: 'Target entity (number / input_number)',
          target_value: 'Target value (fallback)',
          target_step: 'Stepper step (- / +)',
          met_label: 'Goal met label',
          unmet_label: 'Goal unmet label',
        };

    const optionalValue: M3eOptionalSettingsConfig = {
      show_history_bar: Boolean(cfg.show_history_bar),
      show_device_entities: Boolean(cfg.show_device_entities),
      show_device_selectors: Boolean(cfg.show_device_selectors),
    };

    return html`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:flag-checkered"></ha-icon>
          <span slot="header">${isIt ? 'Principale & Obiettivo' : 'Main & Goal'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${mainSchema}
              .computeLabel=${(s: { name: string }) => labels[s.name] ?? s.name}
              @value-changed=${this._onMainFormChanged}
            ></ha-form>
            <ha-form
              .hass=${this.hass}
              .data=${cfg}
              .schema=${goalSchema}
              .computeLabel=${(s: { name: string }) => labels[s.name] ?? s.name}
              @value-changed=${this._onMainFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:chart-bar"></ha-icon>
          <span slot="header">
            ${isIt ? `Breakdown / Fasi (${rows.length})` : `Breakdown / Stages (${rows.length})`}
          </span>
          <div class="panel-body">
            <div class="preset-bar">
              <button
                type="button"
                class="preset-btn"
                data-preset="sleep-stages"
                @click=${() => this._applySleepPreset()}
              >
                ${isIt ? 'Preset Fasi del sonno' : 'Sleep stages preset'}
              </button>
              <button type="button" class="add-btn" @click=${() => this._addBreakdownRow()}>
                + ${isIt ? 'Aggiungi voce' : 'Add item'}
              </button>
            </div>

            ${rows.map(
              (row, idx) => html`
                <div class="bd-edit-card">
                  <div class="bd-edit-head">
                    <strong>${row.label || `#${idx + 1}`}</strong>
                    <button type="button" class="del-btn" @click=${() => this._removeBreakdown(idx)}>
                      ${isIt ? 'Rimuovi' : 'Remove'}
                    </button>
                  </div>
                  <div class="grid-2">
                    <label class="field">
                      <span>${isIt ? 'Etichetta' : 'Label'}</span>
                      <input
                        type="text"
                        .value=${row.label ?? ''}
                        @change=${(e: Event) =>
                          this._updateBreakdown(idx, { label: (e.target as HTMLInputElement).value })}
                      />
                    </label>
                    <label class="field">
                      <span>${isIt ? 'Tono M3' : 'M3 Tone'}</span>
                      <select
                        .value=${row.tone ?? 'primary'}
                        @change=${(e: Event) =>
                          this._updateBreakdown(idx, {
                            tone: (e.target as HTMLSelectElement).value as M3eGoalBreakdownTone,
                          })}
                      >
                        <option value="primary">Primary</option>
                        <option value="primary-container">Primary Container</option>
                        <option value="secondary">Secondary</option>
                        <option value="tertiary">Tertiary</option>
                        <option value="error">Error</option>
                      </select>
                    </label>
                  </div>
                  <div class="grid-2">
                    <label class="field">
                      <span>${isIt ? 'Entità' : 'Entity'}</span>
                      <input
                        type="text"
                        placeholder="sensor.sleep_deep"
                        .value=${row.entity ?? ''}
                        @change=${(e: Event) =>
                          this._updateBreakdown(idx, {
                            entity: (e.target as HTMLInputElement).value.trim() || undefined,
                          })}
                      />
                    </label>
                    <label class="field">
                      <span>${isIt ? 'Attributo' : 'Attribute'}</span>
                      <input
                        type="text"
                        .value=${row.attribute ?? ''}
                        @change=${(e: Event) =>
                          this._updateBreakdown(idx, {
                            attribute: (e.target as HTMLInputElement).value.trim() || undefined,
                          })}
                      />
                    </label>
                  </div>
                  <div class="grid-2">
                    <label class="field">
                      <span>${isIt ? 'Tipico min (%)' : 'Typical min (%)'}</span>
                      <input
                        type="number"
                        .value=${row.typical_min !== undefined ? String(row.typical_min) : ''}
                        @change=${(e: Event) => {
                          const v = (e.target as HTMLInputElement).value.trim();
                          this._updateBreakdown(idx, { typical_min: v ? Number(v) : undefined });
                        }}
                      />
                    </label>
                    <label class="field">
                      <span>${isIt ? 'Tipico max (%)' : 'Typical max (%)'}</span>
                      <input
                        type="number"
                        .value=${row.typical_max !== undefined ? String(row.typical_max) : ''}
                        @change=${(e: Event) => {
                          const v = (e.target as HTMLInputElement).value.trim();
                          this._updateBreakdown(idx, { typical_max: v ? Number(v) : undefined });
                        }}
                      />
                    </label>
                  </div>
                </div>
              `,
            )}
          </div>
        </ha-expansion-panel>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${cfg.entity}
          .value=${cfg.popup_header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3eGoalCardConfig['popup_header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, popup_header: e.detail.value });
          }}
        ></m3e-popup-header-editor>

        <m3e-optional-settings-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${optionalValue}
          .options=${['show_history_bar', 'show_device_selectors', 'show_device_entities']}
          @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({
              ...this._config,
              show_history_bar: e.detail.value.show_history_bar,
              show_device_selectors: e.detail.value.show_device_selectors,
              show_device_entities: e.detail.value.show_device_entities,
            });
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
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 12px 0 4px;
    }

    .preset-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .preset-btn,
    .add-btn {
      padding: 7px 14px;
      border-radius: 9999px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.35));
      background: var(--secondary-background-color, rgba(128, 128, 128, 0.1));
      color: var(--primary-text-color);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .bd-edit-card {
      padding: 10px 12px;
      border-radius: 14px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.25));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .bd-edit-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
    }

    .del-btn {
      border: 0;
      background: transparent;
      color: var(--error-color, #db4437);
      font-size: 12px;
      cursor: pointer;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      color: var(--secondary-text-color);
    }

    .field input,
    .field select {
      width: 100%;
      box-sizing: border-box;
      padding: 7px 9px;
      border-radius: 10px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.3));
      background: var(--card-background-color, transparent);
      color: var(--primary-text-color);
      font-family: inherit;
      font-size: 13px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-goal-card-editor': M3EGoalCardEditor;
  }
}
