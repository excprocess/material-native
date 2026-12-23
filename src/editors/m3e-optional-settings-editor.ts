import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';

export interface M3eOptionalSettingsConfig {
  auto_device_selectors?: boolean;
  hide_env_charts?: boolean;
  hide_battery_chart?: boolean;
  hide_history_bar?: boolean;
}

export type OptionalSettingKey = keyof M3eOptionalSettingsConfig;

@customElement('m3e-optional-settings-editor')
export class M3EOptionalSettingsEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public value?: M3eOptionalSettingsConfig;
  @property({ attribute: false }) public options: OptionalSettingKey[] = [];

  private get _isIt(): boolean {
    return String(this.hass?.language ?? '').toLowerCase().startsWith('it');
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          auto_device_selectors: 'Auto-rileva selettori dello stesso dispositivo',
          hide_env_charts: 'Disattiva grafici Temp / Umidità / Suolo',
          hide_battery_chart: 'Disattiva grafici / sezione Batteria',
          hide_history_bar: 'Disattiva barra cronologia (History bar)',
        }
      : {
          auto_device_selectors: 'Auto-detect same-device selectors',
          hide_env_charts: 'Disable Temp / Humidity / Soil charts',
          hide_battery_chart: 'Disable Battery chart / section',
          hide_history_bar: 'Disable history bar',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3eOptionalSettingsConfig> }>): void => {
    e.stopPropagation();
    const cur = this.value ?? {};
    const v = e.detail.value ?? {};
    const next: M3eOptionalSettingsConfig = { ...cur };
    for (const key of this.options) {
      if (key in v) {
        next[key] = Boolean(v[key]);
      }
    }
    this.value = next;
    this.dispatchEvent(
      new CustomEvent<{ value: M3eOptionalSettingsConfig }>('m3e-optional-changed', {
        detail: { value: next },
        bubbles: true,
        composed: true,
      }),
    );
  };

  protected override render() {
    if (!Array.isArray(this.options) || this.options.length === 0) {
      return nothing;
    }
    const it = this._isIt;
    const cfg = this.value ?? {};
    const schema = this.options.map((name) => ({
      name,
      selector: { boolean: {} },
    }));
    const data: Record<string, boolean> = {};
    for (const key of this.options) {
      data[key] = Boolean(cfg[key]);
    }

    return html`
      <ha-expansion-panel
        outlined
        .header=${it ? 'Opzionali' : 'Optional'}
        @value-changed=${(e: Event) => e.stopPropagation()}
      >
        <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
        <div class="panel-body">
          <ha-form
            .hass=${this.hass}
            .data=${data}
            .schema=${schema}
            .computeLabel=${this._computeLabel}
            @value-changed=${this._onFormChanged}
          ></ha-form>
        </div>
      </ha-expansion-panel>
    `;
  }

  static override styles = css`
    :host {
      display: block;
    }

    .panel-body {
      padding: 12px 16px 16px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-optional-settings-editor': M3EOptionalSettingsEditor;
  }
}
