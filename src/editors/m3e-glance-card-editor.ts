import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HomeAssistant,
  M3EGlanceCardConfig,
  M3EGlanceItemConfig,
} from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import type { M3eBadgeConfig } from '../utils/badge-engine';
import {
  STATUS_POPUP_TYPE_FIELD,
  computeOptionalCapabilities,
  extractOptionalValue,
  renderSharedPopupHeaderControls,
} from '../utils/status-popup-shared';
import type { M3eOptionalSettingsConfig } from './m3e-optional-settings-editor';
import './m3e-badge-config-editor';
import './m3e-optional-settings-editor';
import './m3e-popup-header-editor';

@customElement('m3e-glance-card-editor')
export class M3EGlanceCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EGlanceCardConfig;
  @state() private _expandedIndex = 0;

  public setConfig(config: M3EGlanceCardConfig): void {
    const items = Array.isArray(config.items) ? config.items.map((i) => ({ ...i })) : [];
    this._config = {
      ...config,
      items,
    };
    if (this._expandedIndex >= items.length) {
      this._expandedIndex = items.length > 0 ? items.length - 1 : -1;
    }
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emitConfig(next: M3EGlanceCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onAppearanceChanged(ev: CustomEvent<{ value: Record<string, unknown> }>): void {
    if (!this._config) return;
    const val = ev.detail.value;
    this._emitConfig({
      ...this._config,
      transparent: val.transparent as boolean,
    });
  }

  private _onItemChanged(index: number, ev: CustomEvent<{ value: Record<string, unknown> }>): void {
    if (!this._config) return;
    const items = [...(this._config.items ?? [])];
    const updated: M3EGlanceItemConfig = {
      ...items[index],
      ...(ev.detail.value as Partial<M3EGlanceItemConfig>),
    } as M3EGlanceItemConfig;

    // Clean empty optional fields so YAML stays tidy
    if (!updated.name) delete updated.name;
    if (!updated.attribute) delete updated.attribute;
    if (!updated.secondary_attribute) delete updated.secondary_attribute;
    if (!updated.icon) delete updated.icon;
    if (!updated.unit) delete updated.unit;
    if (!updated.navigation_path) delete updated.navigation_path;
    if (!updated.popup_type || updated.popup_type === 'auto') delete updated.popup_type;
    if (updated.tap_action !== 'popup') {
      delete updated.popup_type;
      delete updated.popup_fullscreen;
      delete updated.header;
      delete updated.show_device_selectors;
      delete updated.show_device_entities;
      delete updated.show_env_charts;
      delete updated.show_battery_chart;
      delete updated.show_history_bar;
    }

    items[index] = updated;
    this._emitConfig({ ...this._config, items });
  }

  private _addItem(): void {
    if (!this._config) return;
    const items = [...(this._config.items ?? []), { entity: '', tap_action: 'more-info' as const }];
    this._expandedIndex = items.length - 1;
    this._emitConfig({ ...this._config, items });
  }

  private _removeItem(index: number, ev: Event): void {
    ev.stopPropagation();
    if (!this._config) return;
    const items = [...(this._config.items ?? [])];
    items.splice(index, 1);
    if (this._expandedIndex === index) {
      this._expandedIndex = items.length > 0 ? Math.min(index, items.length - 1) : -1;
    } else if (this._expandedIndex > index) {
      this._expandedIndex -= 1;
    }
    this._emitConfig({ ...this._config, items });
  }

  private _onItemMoved = (ev: CustomEvent<{ oldIndex: number; newIndex: number }>): void => {
    ev.stopPropagation();
    if (!this._config) return;
    const { oldIndex, newIndex } = ev.detail;
    const items = [...(this._config.items ?? [])];
    if (
      oldIndex < 0 ||
      newIndex < 0 ||
      oldIndex >= items.length ||
      newIndex >= items.length ||
      oldIndex === newIndex
    ) {
      return;
    }
    const [moved] = items.splice(oldIndex, 1);
    items.splice(newIndex, 0, moved);
    if (this._expandedIndex === oldIndex) {
      this._expandedIndex = newIndex;
    } else if (this._expandedIndex > oldIndex && this._expandedIndex <= newIndex) {
      this._expandedIndex -= 1;
    } else if (this._expandedIndex < oldIndex && this._expandedIndex >= newIndex) {
      this._expandedIndex += 1;
    }
    this._emitConfig({ ...this._config, items });
  };

  private _toggleRow(idx: number): void {
    this._expandedIndex = this._expandedIndex === idx ? -1 : idx;
  }

  private _onHeaderKeyDown(idx: number, ev: KeyboardEvent): void {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      this._toggleRow(idx);
    }
  }

  private _buildItemSchema(item: M3EGlanceItemConfig): unknown[] {
    const isIt = this._isIt;
    const dataFields: unknown[] = [];

    if (item.entity) {
      dataFields.push({
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'attribute',
            selector: { attribute: { entity_id: item.entity } },
          },
          {
            name: 'secondary_attribute',
            selector: { attribute: { entity_id: item.entity } },
          },
        ],
      });
    }
    dataFields.push({ name: 'unit', selector: { text: {} } });

    const interactionFields: unknown[] = [
      {
        name: 'tap_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: isIt
              ? [
                  { value: 'popup', label: 'Apri popup M3E' },
                  { value: 'more-info', label: 'Dettagli entità (More-info)' },
                  { value: 'toggle', label: 'Toggle stato' },
                  { value: 'navigate', label: 'Naviga / Apri Pop-up (#hash)' },
                  { value: 'none', label: 'Nessuna azione' },
                ]
              : [
                  { value: 'popup', label: 'Open M3E popup' },
                  { value: 'more-info', label: 'More info' },
                  { value: 'toggle', label: 'Toggle' },
                  { value: 'navigate', label: 'Navigate / Open Popup (#hash)' },
                  { value: 'none', label: 'None' },
                ],
          },
        },
      },
    ];

    if (item.tap_action === 'navigate') {
      interactionFields.push({ name: 'navigation_path', selector: { navigation: {} } });
    }

    if (item.tap_action === 'popup') {
      interactionFields.push(STATUS_POPUP_TYPE_FIELD);
    }

    return [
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
        type: 'expandable',
        name: '',
        flatten: true,
        title: isIt ? 'Dati e formattazione' : 'Data & formatting',
        schema: dataFields,
      },
      {
        type: 'expandable',
        name: '',
        flatten: true,
        title: isIt ? 'Interazioni' : 'Interactions',
        schema: interactionFields,
      },
    ];
  }

  private _computeItemLabel = (schema: { name: string }): string => {
    const labels: Record<string, string> = this._isIt
      ? {
          entity: 'Entità',
          attribute: 'Attributo valore',
          secondary_attribute: 'Attributo extra etichetta',
          name: 'Nome personalizzato',
          unit: 'Unità o suffisso',
          icon: 'Icona personalizzata',
          tap_action: 'Azione al tap',
          popup_type: 'Tipo di popup M3E',
          navigation_path: 'Percorso di navigazione',
        }
      : {
          entity: 'Entity',
          attribute: 'Value attribute',
          secondary_attribute: 'Secondary label attribute',
          name: 'Custom name',
          unit: 'Unit or suffix',
          icon: 'Custom icon',
          tap_action: 'Tap action',
          popup_type: 'M3E popup type',
          navigation_path: 'Navigation path',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _computeAppearanceLabel = (schema: { name: string }): string => {
    if (schema.name === 'transparent') {
      return this._isIt ? 'Sfondo trasparente' : 'Transparent background';
    }
    return schema.name;
  };

  private _itemTitle(item: M3EGlanceItemConfig, index: number): string {
    if (item.name) return item.name;
    if (item.entity) {
      const st = this.hass?.states[item.entity];
      return (st?.attributes.friendly_name as string | undefined) || item.entity;
    }
    return this._isIt ? `Entità #${index + 1}` : `Entity #${index + 1}`;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const items = this._config.items ?? [];
    const isIt = this._isIt;

    return html`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:format-list-bulleted"></ha-icon>
          <span slot="header">${isIt ? `Entità (${items.length})` : `Entities (${items.length})`}</span>
          <div class="panel-body">
            ${items.length === 0
              ? html`
                  <div class="empty-hint">
                    ${isIt ? 'Nessuna entità aggiunta.' : 'No entities added yet.'}
                  </div>
                `
              : html`
                  <ha-sortable handle-selector=".drag-handle" @item-moved=${this._onItemMoved}>
                    <div class="items-list">
                      ${items.map((item, idx) => {
                        const expanded = this._expandedIndex === idx;
                        const stateObj = item.entity ? this.hass?.states[item.entity] : undefined;
                        const formData = {
                          entity: item.entity ?? '',
                          attribute: item.attribute ?? '',
                          secondary_attribute: item.secondary_attribute ?? '',
                          name: item.name ?? '',
                          unit: item.unit ?? '',
                          icon: item.icon ?? '',
                          tap_action: item.tap_action ?? 'more-info',
                          popup_type: item.popup_type ?? 'auto',
                          navigation_path: item.navigation_path ?? '',
                        };
                        const optionalKeys =
                          item.tap_action === 'popup'
                            ? computeOptionalCapabilities(
                                this.hass,
                                item.entity,
                                item.popup_type,
                                item,
                              )
                            : [];

                        return html`
                          <div class="item-row ${expanded ? 'is-expanded' : ''}">
                            <div
                              class="item-header"
                              role="button"
                              tabindex="0"
                              aria-expanded=${expanded ? 'true' : 'false'}
                              @click=${() => this._toggleRow(idx)}
                              @keydown=${(e: KeyboardEvent) => this._onHeaderKeyDown(idx, e)}
                            >
                              <div class="drag-handle" @click=${(e: Event) => e.stopPropagation()}>
                                <ha-icon icon="mdi:drag"></ha-icon>
                              </div>

                              <div class="item-icon" aria-hidden="true">
                                ${item.icon
                                  ? html`<ha-icon .icon=${item.icon}></ha-icon>`
                                  : stateObj
                                    ? html`<ha-state-icon
                                        .hass=${this.hass}
                                        .stateObj=${stateObj}
                                      ></ha-state-icon>`
                                    : html`<ha-icon icon="mdi:circle-outline"></ha-icon>`}
                              </div>

                              <div class="item-summary">
                                <span class="item-title">${this._itemTitle(item, idx)}</span>
                                <span class="item-sub">
                                  ${item.entity
                                    ? item.attribute
                                      ? `${item.entity} · ${item.attribute}`
                                      : item.entity
                                    : isIt
                                      ? 'Seleziona un’entità'
                                      : 'Select an entity'}
                                </span>
                              </div>

                              <div class="item-actions">
                                <ha-icon-button
                                  class="row-action"
                                  .label=${expanded
                                    ? isIt
                                      ? 'Comprimi'
                                      : 'Collapse'
                                    : isIt
                                      ? 'Modifica'
                                      : 'Edit'}
                                  @click=${(e: Event) => {
                                    e.stopPropagation();
                                    this._toggleRow(idx);
                                  }}
                                >
                                  <ha-icon
                                    icon=${expanded ? 'mdi:chevron-up' : 'mdi:chevron-down'}
                                  ></ha-icon>
                                </ha-icon-button>
                                <ha-icon-button
                                  class="row-action danger"
                                  .label=${isIt ? 'Rimuovi' : 'Remove'}
                                  @click=${(e: Event) => this._removeItem(idx, e)}
                                >
                                  <ha-icon icon="mdi:delete-outline"></ha-icon>
                                </ha-icon-button>
                              </div>
                            </div>

                            ${expanded
                              ? html`
                                  <div class="item-body">
                                    <ha-form
                                      .hass=${this.hass}
                                      .data=${formData}
                                      .schema=${this._buildItemSchema(item)}
                                      .computeLabel=${this._computeItemLabel}
                                      @value-changed=${(
                                        e: CustomEvent<{ value: Record<string, unknown> }>,
                                      ) => this._onItemChanged(idx, e)}
                                    ></ha-form>
                                    ${item.tap_action === 'popup' && optionalKeys.length > 0
                                      ? html`
                                          <m3e-optional-settings-editor
                                            .hass=${this.hass}
                                            .entityId=${item.entity}
                                            .value=${extractOptionalValue(item)}
                                            .options=${optionalKeys}
                                            @m3e-optional-changed=${(
                                              e: CustomEvent<{ value: M3eOptionalSettingsConfig }>,
                                            ) => {
                                              e.stopPropagation();
                                              if (!this._config) return;
                                              const nextItems = [...(this._config.items ?? [])];
                                              const upd = { ...nextItems[idx] };
                                              const v = e.detail.value;
                                              for (const key of [
                                                'show_device_selectors',
                                                'show_device_entities',
                                                'show_env_charts',
                                                'show_battery_chart',
                                                'show_history_bar',
                                              ] as const) {
                                                if (v[key]) upd[key] = true;
                                                else delete upd[key];
                                              }
                                              nextItems[idx] = upd;
                                              this._emitConfig({ ...this._config, items: nextItems });
                                            }}
                                          ></m3e-optional-settings-editor>
                                        `
                                      : nothing}
                                    ${item.tap_action === 'popup'
                                      ? html`
                                          <ha-expansion-panel outlined class="sub-panel">
                                            <ha-icon
                                              slot="leading-icon"
                                              icon="mdi:page-layout-header"
                                            ></ha-icon>
                                            <span slot="header">
                                              ${isIt ? 'Intestazione popup' : 'Popup header'}
                                            </span>
                                            <div class="sub-panel-body">
                                              ${renderSharedPopupHeaderControls({
                                                hass: this.hass,
                                                entityId: item.entity,
                                                header: item.header,
                                                fullscreen: item.popup_fullscreen,
                                                onFullscreenChanged: (fs) => {
                                                  if (!this._config) return;
                                                  const nextItems = [...(this._config.items ?? [])];
                                                  const upd = { ...nextItems[idx] };
                                                  if (fs) upd.popup_fullscreen = true;
                                                  else delete upd.popup_fullscreen;
                                                  nextItems[idx] = upd;
                                                  this._emitConfig({ ...this._config, items: nextItems });
                                                },
                                                onHeaderChanged: (hdr) => {
                                                  if (!this._config) return;
                                                  const nextItems = [...(this._config.items ?? [])];
                                                  const upd = { ...nextItems[idx] };
                                                  if (hdr) upd.header = hdr;
                                                  else delete upd.header;
                                                  nextItems[idx] = upd;
                                                  this._emitConfig({ ...this._config, items: nextItems });
                                                },
                                              })}
                                            </div>
                                          </ha-expansion-panel>
                                        `
                                      : nothing}
                                    <m3e-badge-config-editor
                                      context="glance"
                                      .hass=${this.hass}
                                      .value=${item.badge}
                                      .defaultEntity=${item.entity}
                                      .sectionTitle=${isIt ? 'Badge condizionale M3' : 'Conditional M3 badge'}
                                      @m3e-badge-changed=${(
                                        e: CustomEvent<{ value: M3eBadgeConfig | undefined }>,
                                      ) => {
                                        e.stopPropagation();
                                        if (!this._config) return;
                                        const nextItems = [...(this._config.items ?? [])];
                                        const upd = { ...nextItems[idx] };
                                        if (e.detail.value) upd.badge = e.detail.value;
                                        else delete upd.badge;
                                        nextItems[idx] = upd;
                                        this._emitConfig({ ...this._config, items: nextItems });
                                      }}
                                    ></m3e-badge-config-editor>
                                  </div>
                                `
                              : nothing}
                          </div>
                        `;
                      })}
                    </div>
                  </ha-sortable>
                `}

            <div class="add-row">
              <ha-button appearance="filled" size="small" @click=${this._addItem}>
                <ha-icon slot="start" icon="mdi:plus"></ha-icon>
                ${isIt ? 'Aggiungi entità' : 'Add entity'}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${isIt ? 'Aspetto' : 'Appearance'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${{ transparent: this._config.transparent !== false }}
              .schema=${[{ name: 'transparent', selector: { boolean: {} } }]}
              .computeLabel=${this._computeAppearanceLabel}
              @value-changed=${this._onAppearanceChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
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

    ha-expansion-panel {
      display: block;
      --expansion-panel-summary-padding: 0 16px;
      --expansion-panel-content-padding: 0;
    }

    .panel-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .empty-hint {
      font-size: 13px;
      color: var(--secondary-text-color);
      padding: 4px 2px;
    }

    .items-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .item-row {
      border-radius: var(--ha-border-radius-lg, 12px);
      border: 1px solid var(--outline-color, var(--divider-color));
      background: var(--card-background-color, transparent);
      overflow: hidden;
      transition: border-color 150ms ease;
    }

    .item-row.is-expanded {
      border-color: var(--primary-color);
    }

    .item-header {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 52px;
      padding: 4px 6px 4px 8px;
      cursor: pointer;
      user-select: none;
    }

    .item-header:hover {
      background: var(--secondary-background-color, rgba(128, 128, 128, 0.06));
    }

    .drag-handle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 36px;
      color: var(--secondary-text-color);
      cursor: grab;
      flex-shrink: 0;
      --mdc-icon-size: 20px;
    }

    .drag-handle:active {
      cursor: grabbing;
    }

    .item-icon {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: var(--secondary-background-color, rgba(128, 128, 128, 0.12));
      color: var(--secondary-text-color);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      --mdc-icon-size: 19px;
    }

    .item-summary {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1;
    }

    .item-title {
      font-size: 14px;
      font-weight: 500;
      line-height: 1.3;
      color: var(--primary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .item-sub {
      font-size: 12px;
      line-height: 1.3;
      color: var(--secondary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .item-actions {
      display: flex;
      align-items: center;
      flex-shrink: 0;
    }

    .row-action {
      color: var(--secondary-text-color);
      --mdc-icon-button-size: 36px;
      --mdc-icon-size: 20px;
    }

    .row-action.danger:hover {
      color: var(--error-color);
    }

    .item-body {
      padding: 12px 14px 14px;
      border-top: 1px solid var(--divider-color);
    }

    .add-row {
      display: flex;
      justify-content: flex-start;
      padding-top: 2px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-glance-card-editor': M3EGlanceCardEditor;
  }
}
