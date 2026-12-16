import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HomeAssistant,
  M3ESettingButtonCardConfig,
} from '../types/home-assistant';

const SCHEMA = [
  {
    name: 'entity',
    required: true,
    selector: {
      entity: {
        domain: [
          'switch',
          'input_boolean',
          'light',
          'fan',
          'automation',
          'script',
        ],
      },
    },
  },
  {
    name: 'name',
    selector: { entity_name: {} },
    context: { entity: 'entity' },
  },
  {
    name: 'variant',
    selector: {
      select: {
        mode: 'dropdown',
        options: [
          {
            value: 'primary',
            label: 'Primary Container (Android Settings)',
          },
          {
            value: 'surface',
            label: 'Surface Container High',
          },
        ],
      },
    },
  },
];

@customElement('m3e-setting-button-editor')
export class M3ESettingButtonEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ESettingButtonCardConfig;

  public setConfig(config: M3ESettingButtonCardConfig): void {
    this._config = { variant: 'primary', ...config };
  }

  private _computeLabel = (schema: { name: string }): string => {
    const labels: Record<string, string> = {
      entity: 'Entity',
      name: 'Name',
      variant: 'Variant',
    };
    return labels[schema.name] ?? schema.name;
  };

  private _valueChanged(e: CustomEvent<{ value: M3ESettingButtonCardConfig }>): void {
    e.stopPropagation();
    if (!this._config || !e.detail?.value) return;
    this._config = { ...this._config, ...e.detail.value };
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: this._config },
        bubbles: true,
        composed: true,
      }),
    );
  }

  public static styles = css`
    :host {
      display: block;
    }
  `;

  protected render() {
    if (!this.hass || !this._config) return nothing;
    return html`
      <ha-form
        .hass=${this.hass}
        .data=${this._config}
        .schema=${SCHEMA}
        .computeLabel=${this._computeLabel}
        @value-changed=${this._valueChanged}
      ></ha-form>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-setting-button-editor': M3ESettingButtonEditor;
  }
}
