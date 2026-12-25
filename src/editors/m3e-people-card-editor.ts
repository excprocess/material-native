import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HomeAssistant,
  M3EPeopleCardConfig,
  M3EPeopleItemConfig,
} from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import type { M3eBadgeConfig } from '../utils/badge-engine';
import './m3e-badge-config-editor';

@customElement('m3e-people-card-editor')
export class M3EPeopleCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EPeopleCardConfig;
  @state() private _expandedIndex = 0;

  public setConfig(config: M3EPeopleCardConfig): void {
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

  private _emitConfig(next: M3EPeopleCardConfig): void {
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
      layout: (val.layout as M3EPeopleCardConfig['layout']) ?? 'scroll',
      size: (val.size as M3EPeopleCardConfig['size']) ?? 'default',
      transparent: val.transparent as boolean,
      show_presence_indicator: val.show_presence_indicator as boolean,
    });
  }

  private _onItemChanged(index: number, ev: CustomEvent<{ value: Record<string, unknown> }>): void {
    if (!this._config) return;
    const items = [...(this._config.items ?? [])];
    const updated: M3EPeopleItemConfig = {
      ...items[index],
      ...(ev.detail.value as Partial<M3EPeopleItemConfig>),
    } as M3EPeopleItemConfig;

    if (!updated.name) delete updated.name;
    if (!updated.icon) delete updated.icon;
    if (!updated.image) delete updated.image;
    if (!updated.navigation_path) delete updated.navigation_path;
    if (!updated.popup_action_label) delete updated.popup_action_label;
    if (!updated.popup_action_icon) delete updated.popup_action_icon;
    if (!updated.popup_action_entity) delete updated.popup_action_entity;
    if (!updated.popup_action_service) delete updated.popup_action_service;
    if (!updated.popup_action_navigation) delete updated.popup_action_navigation;

    items[index] = updated;
    this._emitConfig({ ...this._config, items });
  }

  private _addItem(): void {
    if (!this._config) return;
    const items = [...(this._config.items ?? []), { entity: '', tap_action: 'popup' as const }];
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

  private _buildAppearanceSchema(): unknown[] {
    const isIt = this._isIt;
    return [
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'layout',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  {
                    value: 'scroll',
                    label: isIt
                      ? 'Orizzontale scorrevole (At a Glance)'
                      : 'Horizontal scroll (At a Glance)',
                  },
                  {
                    value: 'row',
                    label: isIt ? 'Riga intera (senza scorrimento)' : 'Full row (no scroll)',
                  },
                  {
                    value: 'list',
                    label: isIt ? 'Elenco verticale a tutta riga' : 'Vertical full-width list',
                  },
                ],
              },
            },
          },
          {
            name: 'size',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'default', label: isIt ? 'Standard (46px)' : 'Default (46px)' },
                  { value: 'compact', label: isIt ? 'Compatta (36px)' : 'Compact (36px)' },
                ],
              },
            },
          },
        ],
      },
      { name: 'transparent', selector: { boolean: {} } },
      { name: 'show_presence_indicator', selector: { boolean: {} } },
    ];
  }

  private _buildItemSchema(item: M3EPeopleItemConfig): unknown[] {
    const isIt = this._isIt;
    const tapAction = item.tap_action ?? 'popup';
    const schema: unknown[] = [
      {
        name: 'entity',
        required: true,
        selector: { entity: { domain: ['person', 'device_tracker'] } },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'name', selector: { text: {} } },
          { name: 'icon', selector: { icon: {} } },
        ],
      },
      { name: 'image', selector: { text: {} } },
      {
        name: 'tap_action',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              {
                value: 'popup',
                label: isIt
                  ? 'Popup Mappa M3E (se GPS disponibile)'
                  : 'M3E Map Popup (if GPS available)',
              },
              {
                value: 'more-info',
                label: isIt ? 'Dettagli persona (More-info)' : 'Person details (More-info)',
              },
              {
                value: 'navigate',
                label: isIt ? 'Naviga / Apri Pop-up (#hash)' : 'Navigate / Open Pop-up (#hash)',
              },
              { value: 'none', label: isIt ? 'Nessuna azione' : 'None' },
            ],
          },
        },
      },
    ];

    if (tapAction === 'navigate') {
      schema.push({ name: 'navigation_path', selector: { navigation: {} } });
    }

    if (tapAction === 'popup') {
      schema.push({
        type: 'expandable',
        name: '',
        flatten: true,
        title: isIt
          ? 'Pulsante azione in basso nel popup (facoltativo)'
          : 'Bottom action button in popup (optional)',
        schema: [
          {
            type: 'grid',
            name: '',
            schema: [
              { name: 'popup_action_label', selector: { text: {} } },
              { name: 'popup_action_icon', selector: { icon: {} } },
            ],
          },
          {
            name: 'popup_action_entity',
            selector: {
              entity: {
                domain: ['button', 'input_button', 'script', 'scene', 'switch', 'automation'],
              },
            },
          },
          { name: 'popup_action_service', selector: { text: {} } },
          { name: 'popup_action_navigation', selector: { navigation: {} } },
        ],
      });
    }

    return schema;
  }

  private _computeAppearanceLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    const labels: Record<string, string> = isIt
      ? {
          layout: 'Layout visualizzazione',
          size: 'Dimensione',
          transparent: 'Sfondo trasparente (stile At a Glance)',
          show_presence_indicator: 'Indicatore presenza (pallino quando in casa)',
        }
      : {
          layout: 'Display layout',
          size: 'Size',
          transparent: 'Transparent background (At a Glance style)',
          show_presence_indicator: 'Presence indicator dot when Home',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _computeItemLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    const labels: Record<string, string> = isIt
      ? {
          entity: 'Persona (person.* o device_tracker.*)',
          name: 'Nome personalizzato',
          icon: 'Icona personalizzata (sostituisce la foto)',
          image: 'URL immagine personalizzata (opzionale)',
          tap_action: 'Azione al tap',
          navigation_path: 'Percorso (/lovelace/..., #popup, script.*)',
          popup_action_label: 'Nome pulsante',
          popup_action_icon: 'Icona pulsante',
          popup_action_entity: 'Entità azione (button, script, scene, switch...)',
          popup_action_service: 'Servizio personalizzato (es. notify.mobile_app_...)',
          popup_action_navigation: 'Oppure percorso di navigazione (/lovelace/..., #hash)',
        }
      : {
          entity: 'Person (person.* or device_tracker.*)',
          name: 'Custom name',
          icon: 'Custom icon (replaces photo)',
          image: 'Custom image URL (optional)',
          tap_action: 'Tap action',
          navigation_path: 'Navigation path (/lovelace/..., #popup, script.*)',
          popup_action_label: 'Button label',
          popup_action_icon: 'Button icon',
          popup_action_entity: 'Action entity (button, script, scene, switch...)',
          popup_action_service: 'Custom service (e.g. notify.mobile_app_...)',
          popup_action_navigation: 'Or navigation path (/lovelace/..., #hash)',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _itemTitle(item: M3EPeopleItemConfig, index: number): string {
    if (item.name) return item.name;
    if (item.entity) {
      const st = this.hass?.states[item.entity];
      return (st?.attributes.friendly_name as string | undefined) || item.entity;
    }
    return this._isIt ? `Persona #${index + 1}` : `Person #${index + 1}`;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const items = this._config.items ?? [];
    const isIt = this._isIt;

    return html`
      <div class="editor-root">
        <ha-expansion-panel outlined expanded>
          <ha-icon slot="leading-icon" icon="mdi:account-group-outline"></ha-icon>
          <span slot="header">
            ${isIt ? `Persone (${items.length})` : `People (${items.length})`}
          </span>

          <div class="panel-body">
            ${items.length === 0
              ? html`
                  <div class="empty-hint">
                    ${isIt
                      ? 'Nessuna persona configurata. Aggiungi la prima persona qui sotto.'
                      : 'No people configured. Add your first person below.'}
                  </div>
                `
              : html`
                  <ha-sortable
                    handle-selector=".drag-handle"
                    @item-moved=${this._onItemMoved}
                  >
                    <div class="items-list">
                      ${items.map((item, idx) => {
                        const expanded = this._expandedIndex === idx;
                        const stateObj = item.entity ? this.hass?.states[item.entity] : undefined;
                        const picture =
                          !item.icon &&
                          (item.image?.trim() ||
                            (stateObj?.attributes.entity_picture as string | undefined)?.trim());
                        const formData = {
                          entity: item.entity ?? '',
                          name: item.name ?? '',
                          icon: item.icon ?? '',
                          image: item.image ?? '',
                          tap_action: item.tap_action ?? 'popup',
                          navigation_path: item.navigation_path ?? '',
                          popup_action_label: item.popup_action_label ?? '',
                          popup_action_icon: item.popup_action_icon ?? '',
                          popup_action_entity: item.popup_action_entity ?? '',
                          popup_action_service: item.popup_action_service ?? '',
                          popup_action_navigation: item.popup_action_navigation ?? '',
                        };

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

                              <div class="item-avatar" aria-hidden="true">
                                ${picture
                                  ? html`<img src=${picture} alt="" />`
                                  : item.icon
                                    ? html`<ha-icon .icon=${item.icon}></ha-icon>`
                                    : stateObj
                                      ? html`<ha-state-icon
                                          .hass=${this.hass}
                                          .stateObj=${stateObj}
                                        ></ha-state-icon>`
                                      : html`<ha-icon icon="mdi:account-outline"></ha-icon>`}
                              </div>

                              <div class="item-summary">
                                <span class="item-title">${this._itemTitle(item, idx)}</span>
                                <span class="item-sub">
                                  ${item.entity ||
                                    (isIt ? 'Seleziona una persona' : 'Select a person')}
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
                                    <m3e-badge-config-editor
                                      context="people"
                                      .hass=${this.hass}
                                      .value=${item.badge}
                                      .defaultEntity=${item.entity}
                                      .sectionTitle=${isIt ? 'Badge persona (override)' : 'Person badge (override)'}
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
                ${isIt ? 'Aggiungi persona' : 'Add person'}
              </ha-button>
            </div>
          </div>
        </ha-expansion-panel>

        <ha-expansion-panel outlined>
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <span slot="header">${isIt ? 'Aspetto e Layout' : 'Appearance & Layout'}</span>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${{
                layout: this._config.layout ?? 'scroll',
                size: this._config.size ?? 'default',
                transparent: this._config.transparent !== false,
                show_presence_indicator: this._config.show_presence_indicator !== false,
              }}
              .schema=${this._buildAppearanceSchema()}
              .computeLabel=${this._computeAppearanceLabel}
              @value-changed=${this._onAppearanceChanged}
            ></ha-form>
            <m3e-badge-config-editor
              context="people"
              .hass=${this.hass}
              .value=${this._config.badge}
              .sectionTitle=${isIt ? 'Badge predefinito (tutte le persone)' : 'Default badge (all people)'}
              @m3e-badge-changed=${(e: CustomEvent<{ value: M3eBadgeConfig | undefined }>) => {
                e.stopPropagation();
                if (!this._config) return;
                const next: M3EPeopleCardConfig = { ...this._config };
                if (e.detail.value) next.badge = e.detail.value;
                else delete next.badge;
                this._emitConfig(next);
              }}
            ></m3e-badge-config-editor>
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
      border-radius: var(--ha-card-border-radius, 12px);
      border: 1px solid var(--outline-color, var(--divider-color, rgba(128, 128, 128, 0.25)));
      background: var(--card-background-color, transparent);
      overflow: hidden;
      transition: border-color 160ms ease;
    }

    .item-row.is-expanded {
      border-color: var(--primary-color);
    }

    .item-header {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 6px 6px 8px;
      min-height: 52px;
      cursor: pointer;
      user-select: none;
    }

    .item-header:hover {
      background: rgba(var(--rgb-primary-text-color, 128, 128, 128), 0.04);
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
    }

    .drag-handle:active {
      cursor: grabbing;
    }

    .item-avatar {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      overflow: hidden;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--secondary-background-color, rgba(128, 128, 128, 0.14));
      color: var(--secondary-text-color);
      flex-shrink: 0;
    }

    .item-avatar img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .item-avatar ha-icon,
    .item-avatar ha-state-icon {
      --mdc-icon-size: 20px;
    }

    .item-summary {
      display: flex;
      flex-direction: column;
      min-width: 0;
      flex: 1 1 auto;
    }

    .item-title {
      font-size: 14px;
      font-weight: 500;
      color: var(--primary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .item-sub {
      font-size: 12px;
      color: var(--secondary-text-color);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .item-actions {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .row-action {
      --mdc-icon-button-size: 36px;
      --mdc-icon-size: 20px;
      color: var(--secondary-text-color);
    }

    .row-action.danger:hover {
      color: var(--error-color, #db4437);
    }

    .item-body {
      padding: 12px 14px 16px;
      border-top: 1px solid var(--divider-color, rgba(128, 128, 128, 0.18));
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
    'm3e-people-card-editor': M3EPeopleCardEditor;
  }
}
