import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HomeAssistant,
  M3EMultistateTimelineCardConfig,
} from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';

@customElement('m3e-multistate-timeline-card-editor')
export class M3EMultistateTimelineCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EMultistateTimelineCardConfig;

  public setConfig(config: M3EMultistateTimelineCardConfig): void {
    this._config = {
      hours_to_show: 24,
      max_items: 5,
      hide_unavailable: false,
      tap_action: 'popup',
      transparent: false,
      ...config,
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3EMultistateTimelineCardConfig): void {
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
    const next: M3EMultistateTimelineCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3EMultistateTimelineCardConfig>),
    };
    if (!next.icon) delete next.icon;
    this._emit(next);
  };

  private _computeLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    const labels: Record<string, string> = isIt
      ? {
          entity: 'Entità',
          name: 'Nome personalizzato',
          icon: 'Icona personalizzata',
          hours_to_show: 'Finestra temporale (ore)',
          max_items: 'Numero massimo righe',
          hide_unavailable: 'Nascondi stati unavailable / unknown',
          tap_action: 'Azione al tap sull’intestazione',
          transparent: 'Sfondo trasparente',
        }
      : {
          entity: 'Entity',
          name: 'Custom name',
          icon: 'Custom icon',
          hours_to_show: 'History window (hours)',
          max_items: 'Max rows',
          hide_unavailable: 'Hide unavailable / unknown states',
          tap_action: 'Header tap action',
          transparent: 'Transparent background',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const isIt = this._isIt;

    const schema = [
      { name: 'entity', required: true, selector: { entity: {} } },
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
            name: 'hours_to_show',
            selector: {
              number: { min: 1, max: 168, step: 1, mode: 'box', unit_of_measurement: 'h' },
            },
          },
          {
            name: 'max_items',
            selector: { number: { min: 2, max: 12, step: 1, mode: 'box' } },
          },
        ],
      },
      {
        name: 'tap_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'popup', label: isIt ? 'Popup cronologia multi-stato' : 'Multi-state history popup' },
              { value: 'more-info', label: isIt ? 'Dettagli nativi HA' : 'HA more-info' },
              { value: 'none', label: isIt ? 'Nessuna' : 'None' },
            ],
          },
        },
      },
      { name: 'hide_unavailable', selector: { boolean: {} } },
      { name: 'transparent', selector: { boolean: {} } },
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
          .entityId=${this._config.entity}
          .value=${(this._config as { header?: import('../types/popup-header').M3EPopupHeaderConfig }).header}
          @m3e-header-changed=${(e: CustomEvent<{ value: import('../types/popup-header').M3EPopupHeaderConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, header: e.detail.value } as typeof this._config);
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
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-multistate-timeline-card-editor': M3EMultistateTimelineCardEditor;
  }
}
