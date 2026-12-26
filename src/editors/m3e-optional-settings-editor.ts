import { LitElement, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eEditorStyles } from '../styles/m3e-editor-styles';
import { computeOptionalCapabilities } from '../utils/status-popup-shared';

export interface M3eOptionalSettingsConfig {
  show_device_selectors?: boolean;
  show_device_entities?: boolean;
  show_env_charts?: boolean;
  show_battery_chart?: boolean;
  show_history_bar?: boolean;
  show_timeline?: boolean;
}

export type OptionalSettingKey = keyof M3eOptionalSettingsConfig;

@customElement('m3e-optional-settings-editor')
export class M3EOptionalSettingsEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId?: string;
  @property({ attribute: false }) public value?: M3eOptionalSettingsConfig;
  @property({ attribute: false }) public options: OptionalSettingKey[] = [];

  private get _effectiveOptions(): OptionalSettingKey[] {
    if (!Array.isArray(this.options) || this.options.length === 0) return [];
    if (!this.entityId || !this.hass) return this.options;
    const caps = new Set(computeOptionalCapabilities(this.hass, this.entityId, undefined, this.value));
    return this.options.filter((k) => k === 'show_timeline' || caps.has(k));
  }

  private get _isIt(): boolean {
    const lang =
      (this.hass as unknown as { locale?: { language?: string } })?.locale?.language ??
      this.hass?.language ??
      '';
    return String(lang).toLowerCase().startsWith('it');
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          show_device_selectors: 'Selettori dispositivo',
          show_device_entities: 'Entità del dispositivo',
          show_env_charts: 'Grafici Temp / Umidità / Suolo',
          show_battery_chart: 'Sezione batteria',
          show_history_bar: 'Barra cronologia',
          show_timeline: 'Cronologia stati',
        }
      : {
          show_device_selectors: 'Device selectors',
          show_device_entities: 'Device entities',
          show_env_charts: 'Temp / Humidity / Soil charts',
          show_battery_chart: 'Battery section',
          show_history_bar: 'History bar',
          show_timeline: 'State timeline',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3eOptionalSettingsConfig> }>): void => {
    e.stopPropagation();
    const cur = this.value ?? {};
    const v = e.detail.value ?? {};
    const next: M3eOptionalSettingsConfig = { ...cur };
    for (const key of this._effectiveOptions) {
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
    const opts = this._effectiveOptions;
    if (opts.length === 0) {
      return nothing;
    }
    const it = this._isIt;
    const cfg = this.value ?? {};
    const schema = opts.map((name) => ({
      name,
      selector: { boolean: {} },
    }));
    const data: Record<string, boolean> = {};
    for (const key of opts) {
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

  static override styles = [m3eEditorStyles];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-optional-settings-editor': M3EOptionalSettingsEditor;
  }
}
