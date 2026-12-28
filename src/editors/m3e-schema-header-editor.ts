import { LitElement, css, html } from 'lit';
import { property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import type { M3EPopupHeaderConfig } from '../types/popup-header';
import type { M3eDynamicIconConfig } from '../utils/dynamic-icon-paths';
import './m3e-popup-header-editor';
import './m3e-dynamic-icon-editor';
import './m3e-optional-settings-editor';
import type { M3eOptionalSettingsConfig, OptionalSettingKey } from './m3e-optional-settings-editor';

export interface SchemaHeaderFormDef {
  schema: unknown[];
  computeLabel?: (schema: { name: string }) => string | undefined;
  computeHelper?: (schema: { name: string }) => string | undefined;
}

type SchemaHeaderConfig = Record<string, unknown> & {
  entity?: string;
  entities?: unknown[];
  popup_fullscreen?: boolean;
  fullscreen?: boolean;
  header?: M3EPopupHeaderConfig;
  dynamic_icon?: M3eDynamicIconConfig;
};

function resolveEntityId(cfg?: SchemaHeaderConfig): string | undefined {
  if (!cfg) return undefined;
  if (typeof cfg.entity === 'string' && cfg.entity.trim()) return cfg.entity.trim();
  if (Array.isArray(cfg.entities) && cfg.entities.length > 0) {
    const first = cfg.entities[0];
    if (typeof first === 'string' && first.trim()) return first.trim();
    if (first && typeof first === 'object') {
      const e = (first as { entity?: unknown }).entity;
      if (typeof e === 'string' && e.trim()) return e.trim();
    }
  }
  return undefined;
}

/**
 * Defines a lightweight schema-based visual editor combining `<ha-form>`
 * (reusing a card's `getConfigForm()` definition) with `<m3e-popup-header-editor>`.
 */
export interface SchemaHeaderEditorOptions {
  hideDynamicIcon?: boolean;
}

export function defineSchemaHeaderEditor(
  tagName: string,
  getForm: (config?: SchemaHeaderConfig, hass?: HomeAssistant) => SchemaHeaderFormDef,
  optionalKeys?: OptionalSettingKey[],
  options?: SchemaHeaderEditorOptions,
): void {
  if (customElements.get(tagName)) return;

  class M3ESchemaHeaderEditor extends LitElement {
    @property({ attribute: false }) public hass?: HomeAssistant;
    @state() private _config?: SchemaHeaderConfig;

    public setConfig(config: SchemaHeaderConfig): void {
      this._config = { ...config };
    }

    private _emitConfig(next: SchemaHeaderConfig): void {
      this._config = next;
      this.dispatchEvent(
        new CustomEvent('config-changed', {
          detail: { config: next },
          bubbles: true,
          composed: true,
        }),
      );
    }

    private _onFormValueChanged = (e: CustomEvent<{ value: SchemaHeaderConfig }>): void => {
      e.stopPropagation();
      if (!this._config) return;
      const next: SchemaHeaderConfig = { ...this._config, ...e.detail.value };
      if (this._config.header !== undefined && next.header === undefined) {
        next.header = this._config.header;
      }
      if (this._config.dynamic_icon !== undefined && next.dynamic_icon === undefined) {
        next.dynamic_icon = this._config.dynamic_icon;
      }
      this._emitConfig(next);
    };

    protected override render() {
      if (!this._config) return html``;
      const form = getForm(this._config, this.hass);
      const entityId = resolveEntityId(this._config);
      const isFullscreen = Boolean(this._config.popup_fullscreen ?? this._config.fullscreen);

      return html`
        <div class="editor-stack">
          <ha-form
            .hass=${this.hass}
            .data=${this._config}
            .schema=${form.schema}
            .computeLabel=${form.computeLabel}
            .computeHelper=${form.computeHelper}
            @value-changed=${this._onFormValueChanged}
          ></ha-form>
          <m3e-popup-header-editor
            .hass=${this.hass}
            .entityId=${entityId}
            .value=${this._config.header}
            .fullscreen=${isFullscreen}
            @m3e-header-changed=${(e: CustomEvent<{ value: M3EPopupHeaderConfig }>) => {
              e.stopPropagation();
              if (!this._config) return;
              this._emitConfig({ ...this._config, header: e.detail.value });
            }}
          ></m3e-popup-header-editor>
          ${options?.hideDynamicIcon
            ? ''
            : html`
                <m3e-dynamic-icon-editor
                  .hass=${this.hass}
                  .entityId=${entityId}
                  .entityIds=${Array.isArray(this._config.entities)
                    ? this._config.entities.filter((x): x is string => typeof x === 'string')
                    : undefined}
                  .value=${this._config.dynamic_icon}
                  @m3e-dynamic-icon-changed=${(e: CustomEvent<{ value: M3eDynamicIconConfig }>) => {
                    e.stopPropagation();
                    if (!this._config) return;
                    this._emitConfig({ ...this._config, dynamic_icon: e.detail.value });
                  }}
                ></m3e-dynamic-icon-editor>
              `}
          ${optionalKeys && optionalKeys.length > 0
            ? html`
                <m3e-optional-settings-editor
                  .hass=${this.hass}
                  .entityId=${entityId}
                  .options=${optionalKeys}
                  .value=${{
                    show_device_selectors: Boolean(
                      this._config.show_device_selectors ?? this._config.auto_device_selectors,
                    ),
                    show_device_entities: Boolean(this._config.show_device_entities),
                    show_env_charts: Boolean(this._config.show_env_charts),
                    show_battery_chart: Boolean(this._config.show_battery_chart),
                    show_history_bar: Boolean(this._config.show_history_bar),
                  }}
                  @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
                    e.stopPropagation();
                    if (!this._config) return;
                    this._emitConfig({ ...this._config, ...e.detail.value });
                  }}
                ></m3e-optional-settings-editor>
              `
            : ''}
        </div>
      `;
    }

    static override styles = css`
      .editor-stack {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
    `;
  }

  customElements.define(tagName, M3ESchemaHeaderEditor);
}
