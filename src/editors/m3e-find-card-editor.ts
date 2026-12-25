import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EFindCardConfig } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';

@customElement('m3e-find-card-editor')
export class M3EFindCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EFindCardConfig;

  public setConfig(config: M3EFindCardConfig): void {
    const normalizedEntities = Array.isArray(config.entities)
      ? config.entities
          .map((e) => (typeof e === 'string' ? e : e?.entity))
          .filter((e): e is string => Boolean(e))
      : [];
    this._config = {
      mode: 'auto',
      default_zoom: 15,
      interactive_map: false,
      show_ring: true,
      show_history: true,
      show_badges: true,
      ...config,
      ...(normalizedEntities.length > 0 ? { entities: normalizedEntities } : {}),
      type: 'custom:m3e-find-card',
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3EFindCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3EFindCardConfig> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    const next: M3EFindCardConfig = {
      ...this._config,
      ...e.detail.value,
      type: 'custom:m3e-find-card',
    };
    if (!next.entity) delete next.entity;
    if (!next.entities || next.entities.length === 0) delete next.entities;
    if (!next.map_height) delete next.map_height;
    this._emit(next);
  };

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          mode: 'Modalità visualizzazione',
          entity: 'Dispositivo (device_tracker)',
          entities: 'Dispositivi (vuoto = auto-discover SmartThings Find)',
          map_height: 'Altezza mappa (px)',
          default_zoom: 'Zoom predefinito',
          interactive_map: 'Mappa interattiva (pan/zoom)',
          show_ring: 'Mostra Ring / Stop Ring',
          show_history: 'Mostra Cronologia posizioni',
          show_badges: 'Mostra badge batteria e direzione',
        }
      : {
          mode: 'Display mode',
          entity: 'Device (device_tracker)',
          entities: 'Devices (empty = auto-discover SmartThings Find)',
          map_height: 'Map height (px)',
          default_zoom: 'Default zoom',
          interactive_map: 'Interactive map (pan/zoom)',
          show_ring: 'Show Ring / Stop Ring',
          show_history: 'Show Location History',
          show_badges: 'Show battery & direction badges',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected override render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;
    const isSingle = this._config.mode === 'single';

    const schema = [
      {
        name: 'mode',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'auto', label: it ? 'Auto' : 'Auto' },
              { value: 'single', label: it ? 'Singolo dispositivo' : 'Single device' },
              {
                value: 'carousel',
                label: it ? 'Carosello multi-dispositivo' : 'Multi-device carousel',
              },
            ],
          },
        },
      },
      isSingle
        ? {
            name: 'entity',
            selector: { entity: { domain: ['device_tracker'] } },
          }
        : {
            name: 'entities',
            selector: { entity: { domain: ['device_tracker'], multiple: true } },
          },
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'map_height',
            selector: { number: { min: 140, max: 500, step: 10, mode: 'box' } },
          },
          {
            name: 'default_zoom',
            selector: { number: { min: 5, max: 19, step: 1, mode: 'slider' } },
          },
        ],
      },
      { name: 'interactive_map', selector: { boolean: {} } },
      { name: 'show_ring', selector: { boolean: {} } },
      { name: 'show_history', selector: { boolean: {} } },
      { name: 'show_badges', selector: { boolean: {} } },
    ];

    const primaryEntity =
      this._config.entity ||
      (Array.isArray(this._config.entities) && this._config.entities.length > 0
        ? typeof this._config.entities[0] === 'string'
          ? this._config.entities[0]
          : this._config.entities[0]?.entity
        : undefined);

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onFormChanged}
        ></ha-form>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${primaryEntity}
          .value=${this._config.popup_header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3EFindCardConfig['popup_header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, popup_header: e.detail.value });
          }}
        ></m3e-popup-header-editor>
      </div>
    `;
  }

  static override styles = css`
    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-find-card-editor': M3EFindCardEditor;
  }
}
