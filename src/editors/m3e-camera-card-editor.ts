import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3ECameraCardConfig } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';
import './m3e-optional-settings-editor';
import type { M3eOptionalSettingsConfig } from './m3e-optional-settings-editor';

@customElement('m3e-camera-card-editor')
export class M3ECameraCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ECameraCardConfig;

  public setConfig(config: M3ECameraCardConfig): void {
    this._config = {
      camera_view: 'auto',
      aspect_ratio: '4/3',
      show_status_pill: true,
      show_expand_button: true,
      show_timeline: true,
      show_device_selectors: false,
      show_device_entities: false,
      ...config,
      type: 'custom:m3e-camera-card',
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3ECameraCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3ECameraCardConfig> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    const next: M3ECameraCardConfig = {
      ...this._config,
      ...e.detail.value,
      type: 'custom:m3e-camera-card',
    };
    if (!next.name) delete next.name;
    if (!next.event_entities || next.event_entities.length === 0) delete next.event_entities;
    this._emit(next);
  };

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          entity: 'Videocamera',
          name: 'Nome personalizzato (opzionale)',
          camera_view: 'Modalità anteprima',
          aspect_ratio: 'Proporzioni',
          event_entities: 'Sensori rilevamento (binary_sensor)',
          show_status_pill: 'Mostra pillola stato in alto',
          show_expand_button: 'Mostra pulsante espandi',
        }
      : {
          entity: 'Camera (camera.*)',
          name: 'Custom name (optional)',
          camera_view: 'Preview mode',
          aspect_ratio: 'Aspect ratio',
          event_entities: 'Detection sensors (binary_sensor)',
          show_status_pill: 'Show top status pill',
          show_expand_button: 'Show expand button',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _computeHelper = (schema: { name: string }): string => {
    if (schema.name !== 'event_entities') return '';
    return this._isIt
      ? 'Lascia vuoto per rilevare automaticamente i sensori movimento/AI dello stesso dispositivo'
      : 'Leave empty to auto-detect motion/AI sensors on the same device';
  };

  protected override render() {
    if (!this.hass || !this._config) return nothing;

    const schema = [
      { name: 'entity', selector: { entity: { domain: ['camera'] } } },
      { name: 'name', selector: { text: {} } },
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'camera_view',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'auto', label: 'Auto' },
                  { value: 'live', label: 'Live' },
                  { value: 'snapshot', label: 'Snapshot' },
                ],
              },
            },
          },
          {
            name: 'aspect_ratio',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: '4/3', label: '4:3' },
                  { value: '16/9', label: '16:9' },
                  { value: 'auto', label: 'Auto' },
                ],
              },
            },
          },
        ],
      },
      {
        name: 'event_entities',
        selector: { entity: { domain: ['binary_sensor'], multiple: true } },
      },
      { name: 'show_status_pill', selector: { boolean: {} } },
      { name: 'show_expand_button', selector: { boolean: {} } },
    ];

    const optionalValue: M3eOptionalSettingsConfig = {
      show_timeline: this._config.show_timeline !== false,
      show_device_selectors: Boolean(this._config.show_device_selectors),
      show_device_entities: Boolean(this._config.show_device_entities),
    };

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          .computeHelper=${this._computeHelper}
          @value-changed=${this._onFormChanged}
        ></ha-form>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.popup_header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3ECameraCardConfig['popup_header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, popup_header: e.detail.value });
          }}
        ></m3e-popup-header-editor>

        <m3e-optional-settings-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${optionalValue}
          .options=${['show_timeline', 'show_device_selectors', 'show_device_entities']}
          @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({
              ...this._config,
              show_timeline: e.detail.value.show_timeline,
              show_device_selectors: e.detail.value.show_device_selectors,
              show_device_entities: e.detail.value.show_device_entities,
            });
          }}
        ></m3e-optional-settings-editor>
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
    'm3e-camera-card-editor': M3ECameraCardEditor;
  }
}
