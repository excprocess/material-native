import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3ECalendarCardConfig } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';

@customElement('m3e-calendar-card-editor')
export class M3ECalendarCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ECalendarCardConfig;

  public setConfig(config: M3ECalendarCardConfig): void {
    this._config = {
      default_view: 'calendar',
      date_picker_mode: 'full',
      initial_days: 1,
      show_create_button: true,
      ...config,
      type: 'custom:m3e-calendar-card',
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _onChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    const next: M3ECalendarCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3ECalendarCardConfig>),
      type: 'custom:m3e-calendar-card',
    };
    if (!next.entities || next.entities.length === 0) delete next.entities;
    if (!next.entity) delete next.entity;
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
          entities: 'Calendari (lascia vuoto per rilevamento automatico)',
          default_view: 'Vista predefinita elenco',
          date_picker_mode: 'Selezionatore date',
          initial_days: 'Giorni selezionati all’apertura',
          show_create_button: 'Mostra pulsante "+" per nuovo evento',
        }
      : {
          entities: 'Calendars (leave empty for auto-detection)',
          default_view: 'Default event list view',
          date_picker_mode: 'Date picker',
          initial_days: 'Initial selected range (days)',
          show_create_button: 'Show "+" button to create event',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const isIt = this._isIt;

    const schema = [
      {
        name: 'entities',
        selector: { entity: { domain: ['calendar'], multiple: true } },
      },
      {
        name: 'default_view',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'calendar', label: isIt ? 'Per calendario' : 'By calendar' },
              { value: 'chronological', label: isIt ? 'Cronologico' : 'Chronological' },
            ],
          },
        },
      },
      {
        name: 'date_picker_mode',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'full', label: isIt ? 'Completo' : 'Full' },
              { value: 'compact', label: isIt ? 'Compatto' : 'Compact' },
              { value: 'hidden', label: isIt ? 'Nascosto' : 'Hidden' },
            ],
          },
        },
      },
      {
        name: 'initial_days',
        selector: { number: { min: 1, max: 31, mode: 'box' } },
      },
      {
        name: 'show_create_button',
        selector: { boolean: {} },
      },
    ];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onChanged}
        ></ha-form>
        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity || this._config.entities?.[0]}
          .value=${this._config.header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3ECalendarCardConfig['header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next: M3ECalendarCardConfig = { ...this._config, header: e.detail.value };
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
    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-calendar-card-editor': M3ECalendarCardEditor;
  }
}
