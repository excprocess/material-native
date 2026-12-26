import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EToggleCardConfig } from '../types/home-assistant';
import {
  ensureCardFeaturesEditorLoaded,
  type LovelaceCardFeatureConfig,
  type M3EFeaturesPosition,
  type SubElementEditorConfig,
} from '../utils/ha-card-features';
import './m3e-popup-header-editor';
import './m3e-dynamic-icon-editor';
import './m3e-optional-settings-editor';
import type { M3eOptionalSettingsConfig } from './m3e-optional-settings-editor';
import type { M3eDynamicIconConfig } from '../utils/dynamic-icon-paths';
import type { M3EPopupHeaderConfig } from '../types/popup-header';
import '../utils/m3e-feature-sub-editor';
import '../utils/confirm-action';
import type { M3eConfirmConfig } from '../utils/confirm-action';
import { m3eEditorStyles } from '../styles/m3e-editor-styles';

@customElement('m3e-toggle-card-editor')
export class M3EToggleCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public lovelace?: unknown;
  @state() private _config?: M3EToggleCardConfig;
  @state() private _featuresEditorReady = false;
  @state() private _subElementEditorConfig?: SubElementEditorConfig;

  public connectedCallback(): void {
    super.connectedCallback();
    void ensureCardFeaturesEditorLoaded().then((ok) => {
      if (ok) this._featuresEditorReady = true;
    });
  }

  public setConfig(config: M3EToggleCardConfig): void {
    this._config = { ...config };
  }

  private _buildEntitySchema(): unknown[] {
    return [
      {
        name: 'entity',
        required: true,
        selector: {
          entity: {
            domain: [
              'switch',
              'input_boolean',
              'fan',
              'light',
              'automation',
              'humidifier',
              'lock',
              'cover',
              'scene',
              'script',
              'button',
            ],
          },
        },
      },
    ];
  }

  private _buildContentSchema(): unknown[] {
    const schema: unknown[] = [
      {
        name: 'name',
        selector: { entity_name: {} },
        context: { entity: 'entity' },
      },
      {
        name: 'card_style',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'default', label: 'Google Home' },
              { value: 'pill', label: 'Pillola piena' },
              { value: 'expressive', label: 'M3 Expressive' },
              { value: 'compact', label: 'Compatta' },
            ],
          },
        },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'icon_on', selector: { icon: {} } },
          { name: 'icon_off', selector: { icon: {} } },
        ],
      },
      { name: 'use_entity_icon', selector: { boolean: {} } },
      { name: 'hide_state', selector: { boolean: {} } },
    ];

    if (!this._config?.hide_state) {
      schema.push(
        {
          name: 'state_content',
          selector: { ui_state_content: { allow_name: false } },
          context: { filter_entity: 'entity' },
        },
        {
          type: 'grid',
          name: '',
          schema: [
            { name: 'label_on', selector: { text: {} } },
            { name: 'label_off', selector: { text: {} } },
          ],
        },
      );
    }

    return schema;
  }

  private _buildInteractionsSchema(): unknown[] {
    const schema: unknown[] = [
      {
        name: 'hold_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'popup', label: 'Apri popup Material 3 Expressive' },
              { value: 'more-info', label: 'Schermata nativa Home Assistant' },
              { value: 'navigate', label: 'Naviga / Apri Pop-up (#hash)' },
              { value: 'none', label: 'Nessuna azione' },
            ],
          },
        },
      },
    ];

    if (this._config?.hold_action === 'navigate') {
      schema.push({ name: 'navigation_path', selector: { navigation: {} } });
    }

    return schema;
  }

  private _buildFeaturesPositionSchema(): unknown[] {
    return [
      {
        name: 'features_position',
        selector: {
          select: {
            mode: 'box',
            options: [
              {
                value: 'bottom',
                label: 'Bottom',
                description: 'Mostra tutte le feature impilate sotto la tile',
              },
              {
                value: 'inline',
                label: 'Inline',
                description: 'Mostra le feature affiancate a destra del titolo',
              },
            ],
          },
        },
      },
    ];
  }

  private _computeLabel = (schema: { name: string }): string => {
    const labels: Record<string, string> = {
      entity: 'Entità',
      name: 'Nome',
      card_style: 'Design della pillola',
      icon_on: 'Icona acceso',
      icon_off: 'Icona spento',
      use_entity_icon: 'Usa icona entità HA',
      hide_state: 'Nascondi stato',
      state_content: 'Contenuto stato',
      label_on: 'Testo acceso',
      label_off: 'Testo spento',
      hold_action: 'Azione pressione prolungata',
      navigation_path: 'Percorso di navigazione',
      features_position: 'Posizione Features',
    };
    return labels[schema.name] ?? schema.name;
  };

  private _emitConfig(next: M3EToggleCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        bubbles: true,
        composed: true,
        detail: { config: next },
      }),
    );
  }

  private _onValueChanged = (e: CustomEvent<{ value: Partial<M3EToggleCardConfig> }>): void => {
    if (!this._config) return;
    this._emitConfig({ ...this._config, ...e.detail.value });
  };

  private _onFeaturesChanged = (
    e: CustomEvent<{ features: LovelaceCardFeatureConfig[] }>,
  ): void => {
    e.stopPropagation();
    if (!this._config) return;
    const features = e.detail.features ?? [];
    const next: M3EToggleCardConfig = { ...this._config };
    if (features.length > 0) {
      next.features = features;
      if (!next.features_position) {
        next.features_position = 'bottom';
      }
    } else {
      delete next.features;
      delete next.features_position;
    }
    this._emitConfig(next);
  };

  private _onFeaturesPositionChanged = (
    e: CustomEvent<{ value: { features_position?: M3EFeaturesPosition } }>,
  ): void => {
    e.stopPropagation();
    if (!this._config) return;
    this._emitConfig({
      ...this._config,
      features_position: e.detail.value.features_position ?? 'bottom',
    });
  };

  private _onEditDetailElement = (
    e: CustomEvent<{ subElementConfig: SubElementEditorConfig }>,
  ): void => {
    e.stopPropagation();
    this._subElementEditorConfig = e.detail.subElementConfig;
  };

  private _onSubElementConfigChanged = (
    e: CustomEvent<{ config?: LovelaceCardFeatureConfig }>,
  ): void => {
    e.stopPropagation();
    if (!this._config || !this._subElementEditorConfig) return;
    const idx = this._subElementEditorConfig.index;
    if (typeof idx !== 'number') return;

    const features = [...(this._config.features ?? [])];
    const updated = e.detail.config;
    if (!updated) {
      features.splice(idx, 1);
      this._subElementEditorConfig = undefined;
    } else {
      features[idx] = updated;
      this._subElementEditorConfig = {
        ...this._subElementEditorConfig,
        elementConfig: updated,
      };
    }

    const next: M3EToggleCardConfig = { ...this._config };
    if (features.length > 0) {
      next.features = features;
    } else {
      delete next.features;
      delete next.features_position;
    }
    this._emitConfig(next);
  };

  private _onGoBack = (): void => {
    this._subElementEditorConfig = undefined;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;

    const entityId = this._config.entity;
    const stateObj = entityId ? this.hass.states[entityId] : undefined;
    const featureContext = { entity_id: entityId };

    if (this._subElementEditorConfig) {
      return html`
        <m3e-feature-sub-editor
          .hass=${this.hass}
          .lovelace=${this.lovelace}
          .config=${this._subElementEditorConfig}
          .context=${featureContext}
          @go-back=${this._onGoBack}
          @m3e-sub-changed=${this._onSubElementConfigChanged}
        ></m3e-feature-sub-editor>
      `;
    }

    const features = this._config.features ?? [];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${this._buildEntitySchema()}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onValueChanged}
        ></ha-form>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:text-short"></ha-icon>
          <span slot="header">Content</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${this._buildContentSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onValueChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:gesture-tap"></ha-icon>
          <span slot="header">Interactions</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${this._buildInteractionsSchema()}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onValueChanged}
            ></ha-form>
            <m3e-confirm-action-editor
              .hass=${this.hass}
              .entityId=${entityId}
              .value=${this._config.confirm_toggle}
              @m3e-confirm-changed=${(e: CustomEvent<{ value: M3eConfirmConfig | undefined }>) => {
                e.stopPropagation();
                if (!this._config) return;
                const next = { ...this._config };
                if (e.detail.value) next.confirm_toggle = e.detail.value;
                else delete next.confirm_toggle;
                this._emitConfig(next);
              }}
            ></m3e-confirm-action-editor>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:list-box"></ha-icon>
          <span slot="header">Features</span>
          <div class="panel-body features-panel">
            ${this._featuresEditorReady
              ? html`
                  <hui-card-features-editor
                    .hass=${this.hass}
                    .lovelace=${this.lovelace}
                    .context=${featureContext}
                    .stateObj=${stateObj}
                    .features=${features}
                    @features-changed=${this._onFeaturesChanged}
                    @edit-detail-element=${this._onEditDetailElement}
                  ></hui-card-features-editor>
                  ${features.length > 0
                    ? html`
                        <div class="features-pos-wrap">
                          <ha-form
                            .hass=${this.hass}
                            .data=${{
                              features_position: this._config.features_position ?? 'bottom',
                            }}
                            .schema=${this._buildFeaturesPositionSchema()}
                            .computeLabel=${this._computeLabel}
                            @value-changed=${this._onFeaturesPositionChanged}
                          ></ha-form>
                        </div>
                      `
                    : nothing}
                `
              : html`<div class="loading-hint">Caricamento editor Features…</div>`}
          </div>
        </ha-expansion-panel>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${this._config.header}
          .fullscreen=${Boolean(this._config.popup_fullscreen)}
          .hideDefaultPower=${true}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3EPopupHeaderConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emitConfig({ ...this._config, header: e.detail.value });
          }}
        ></m3e-popup-header-editor>

        <m3e-dynamic-icon-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .value=${(this._config as { dynamic_icon?: M3eDynamicIconConfig }).dynamic_icon}
          @m3e-dynamic-icon-changed=${(e: CustomEvent<{ value: M3eDynamicIconConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emitConfig({ ...this._config, dynamic_icon: e.detail.value });
          }}
        ></m3e-dynamic-icon-editor>

        <m3e-optional-settings-editor
          .hass=${this.hass}
          .entityId=${this._config.entity}
          .options=${['show_device_selectors', 'show_device_entities']}
          .value=${{
            show_device_selectors: Boolean(
              this._config.show_device_selectors ?? this._config.auto_device_selectors,
            ),
            show_device_entities: Boolean(this._config.show_device_entities),
          }}
          @m3e-optional-changed=${(e: CustomEvent<{ value: M3eOptionalSettingsConfig }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next = { ...this._config, ...e.detail.value };
            delete next.auto_device_selectors;
            this._emitConfig(next);
          }}
        ></m3e-optional-settings-editor>
      </div>
    `;
  }

  static styles = [
    m3eEditorStyles,
    css`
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

    .features-panel {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .features-pos-wrap {
      padding-top: 4px;
    }

    .loading-hint {
      font-size: 13px;
      color: var(--secondary-text-color);
      padding: 8px 0;
    }
  `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-toggle-card-editor': M3EToggleCardEditor;
  }
}
