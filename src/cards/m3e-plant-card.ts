import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type { HassEntity, HomeAssistant, LovelaceCardConfig } from '../types/home-assistant';
import type { EntityNameConfig } from '../utils/entity-display';
import { resolveEntityName } from '../utils/entity-display';
import { getLocale } from '../utils/i18n';
import {
  clampRangePct,
  discoverPlantData,
  formatPlantValue,
  getPlantMetricIcon,
  resolvePrimaryPlantEntityId,
  type PlantMetricKey,
  type PlantSensorOverrides,
} from '../utils/plant-data';
import type { M3EPlantPopup } from '../components/m3e-plant-popup';
import '../components/m3e-plant-popup';

export interface M3EPlantCardConfig extends LovelaceCardConfig, PlantSensorOverrides {
  name?: EntityNameConfig;
  icon?: string;
  /** Start expanded to reveal full rows & derived metrics (default: false) */
  expanded?: boolean;
  /** Show inline history chart inside the popup (default: true) */
  show_history?: boolean;
  /** Tap action on card body: popup (default), more-info, or none */
  tap_action?: 'popup' | 'more-info' | 'none';
}

@customElement('m3e-plant-card')
export class M3EPlantCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EPlantCardConfig;
  @state() private _expanded = false;
  @state() private _pressed = false;

  @query('.plant-glance-card') private _cardEl?: HTMLElement;
  @query('m3e-plant-popup') private _popupEl?: M3EPlantPopup;

  private _prevStates: Record<string, HassEntity | undefined> = {};

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-plant-card-editor');
    return document.createElement('m3e-plant-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3EPlantCardConfig {
    const plantId = hass
      ? Object.keys(hass.states).find((id) => id.startsWith('plant.')) ??
        Object.keys(hass.states).find(
          (id) =>
            id.startsWith('sensor.') &&
            (hass.states[id]?.attributes.device_class === 'moisture' ||
              id.toLowerCase().includes('moisture')),
        )
      : undefined;
    return {
      type: 'custom:m3e-plant-card',
      entity: plantId ?? 'plant.monstera',
      expanded: false,
      show_history: true,
      tap_action: 'popup',
    };
  }

  public static getEntitySuggestion(
    hass: HomeAssistant,
    entityId: string,
  ): { config: M3EPlantCardConfig } | null {
    if (entityId.startsWith('plant.')) {
      return { config: { type: 'custom:m3e-plant-card', entity: entityId } };
    }
    if (entityId.startsWith('sensor.')) {
      const dc = String(hass?.states?.[entityId]?.attributes?.device_class ?? '').toLowerCase();
      if (dc === 'moisture') {
        return { config: { type: 'custom:m3e-plant-card', entity: entityId } };
      }
    }
    return null;
  }

  public setConfig(config: M3EPlantCardConfig): void {
    if (!config) {
      throw new Error('m3e-plant-card: invalid configuration');
    }
    if (!resolvePrimaryPlantEntityId(config)) {
      throw new Error('m3e-plant-card: entity or at least one sensor is required');
    }
    this._config = {
      expanded: false,
      show_history: true,
      tap_action: 'popup',
      ...config,
    };
    this._expanded = Boolean(this._config.expanded);
  }

  public getCardSize(): number {
    return this._expanded ? 6 : 2;
  }

  public getGridOptions() {
    return { rows: 'auto' as const, min_rows: 2, columns: 12, min_columns: 6 };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._popupEl?.forceClose();
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('_config') ||
      changedProps.has('_expanded') ||
      changedProps.has('_pressed')
    ) {
      return true;
    }

    if (changedProps.has('hass') && this._config && this.hass) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass) return true;
      if (oldHass.language !== this.hass.language) return true;
      if (oldHass.themes?.darkMode !== this.hass.themes?.darkMode) return true;

      const data = discoverPlantData(this.hass, this._config);
      let changed = false;
      for (const id of data.watchedIds) {
        const next = this.hass.states[id];
        if (next !== this._prevStates[id]) {
          this._prevStates[id] = next;
          changed = true;
        }
      }
      return changed;
    }
    return false;
  }

  private _openPopup(initialMetric?: PlantMetricKey): void {
    if (!this._config) return;
    const action = this._config.tap_action ?? 'popup';
    if (action === 'none') return;
    const targetId = resolvePrimaryPlantEntityId(this._config);
    if (action === 'more-info') {
      if (!targetId) return;
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          bubbles: true,
          composed: true,
          detail: { entityId: targetId },
        }),
      );
      return;
    }
    void this._popupEl?.open(this._cardEl?.getBoundingClientRect() ?? null, initialMetric);
  }

  protected render() {
    if (!this._config) return nothing;
    const isIt = getLocale(this.hass) === 'it';
    const plant = discoverPlantData(this.hass, this._config);
    const isGeneric = plant.backend === 'generic';
    const primaryEnt = plant.primaryEntityId ? this.hass?.states[plant.primaryEntityId] : undefined;
    const title = resolveEntityName(
      this.hass,
      primaryEnt,
      this._config.name,
      plant.primaryEntityId || (isIt ? 'Pianta' : 'Plant'),
    );

    const subText = plant.isOffline
      ? 'Offline'
      : isGeneric
        ? `${plant.metrics.length} ${isIt ? 'sensori attivi' : 'active sensors'}`
        : plant.hasProblem
          ? plant.problemSummary
          : `${isIt ? 'Ottimale' : 'Optimal'} · ${plant.species}`;

    return html`
      <ha-card
        class="plant-glance-card is-wide-card ${plant.hasProblem ? 'is-problem' : ''} ${this._pressed ? 'is-pressed' : ''} ${plant.isOffline ? 'is-unavailable' : ''}"
        role="button"
        tabindex=${plant.isOffline ? -1 : 0}
        aria-label="${title}, ${subText}"
        @pointerdown=${(e: PointerEvent) => {
          if (plant.isOffline || e.button !== 0) return;
          if ((e.target as HTMLElement | null)?.closest('button')) return;
          this._pressed = true;
        }}
        @pointerup=${() => {
          this._pressed = false;
        }}
        @pointerleave=${() => {
          this._pressed = false;
        }}
        @pointercancel=${() => {
          this._pressed = false;
        }}
        @click=${(e: MouseEvent) => {
          if (plant.isOffline) return;
          if ((e.target as HTMLElement | null)?.closest('button')) return;
          this._openPopup();
        }}
        @keydown=${(e: KeyboardEvent) => {
          if ((e.key === 'Enter' || e.key === ' ') && !plant.isOffline) {
            e.preventDefault();
            this._openPopup();
          }
        }}
      >
        <div class="state-layer" aria-hidden="true"></div>

        <!-- Header Row -->
        <div class="pg-top">
          <div class="pg-avatar ${!isGeneric && plant.pictureUrl ? '' : 'icon-only'}">
            ${!isGeneric && plant.pictureUrl
              ? html`<img src=${plant.pictureUrl} alt="" loading="lazy" />`
              : (this._config as { dynamic_icon?: import('../utils/dynamic-icon-paths').M3eDynamicIconConfig }).dynamic_icon?.enabled
                ? html`
                    <m3e-dynamic-icon
                      .hass=${this.hass}
                      .entityId=${this._config.entity}
                      .config=${(this._config as { dynamic_icon?: import('../utils/dynamic-icon-paths').M3eDynamicIconConfig }).dynamic_icon}
                      .fallbackIcon=${this._config.icon || 'mdi:leaf'}
                    ></m3e-dynamic-icon>
                  `
                : html`<ha-icon icon=${this._config.icon || 'mdi:leaf'}></ha-icon>`}
          </div>

          <div class="pg-meta">
            <span class="pg-title">${title}</span>
            <span class="pg-sub ${plant.hasProblem ? 'is-problem' : ''}">${subText}</span>
          </div>

          ${plant.isOffline
            ? html`
                <span class="offline-badge" aria-hidden="true">
                  <ha-icon icon="mdi:alert-outline"></ha-icon>
                </span>
              `
            : plant.metrics.length > 0
              ? html`
                  <button
                    type="button"
                    class="pg-expand-btn ${this._expanded ? 'is-expanded' : ''}"
                    aria-expanded=${String(this._expanded)}
                    aria-label=${this._expanded
                      ? isIt
                        ? 'Comprimi dettagli'
                        : 'Collapse details'
                      : isIt
                        ? 'Espandi dettagli'
                        : 'Expand details'}
                    @click=${(e: Event) => {
                      e.stopPropagation();
                      this._expanded = !this._expanded;
                    }}
                  >
                    <ha-icon icon="mdi:chevron-down"></ha-icon>
                  </button>
                `
              : nothing}
        </div>

        <!-- Next Watering Row -->
        ${!plant.isOffline && plant.nextWatering
          ? html`
              <div class="pg-watering ${plant.nextWatering.isOverdue ? 'is-overdue' : ''}">
                <ha-icon icon="mdi:calendar-outline"></ha-icon>
                <span class="pg-watering-label">
                  ${isIt ? 'Prossima irrigazione' : 'Next watering'}
                </span>
                <span class="pg-watering-date">${plant.nextWatering.dateText}</span>
              </div>
            `
          : nothing}

        <!-- Smooth 0fr -> 1fr Expandable Section -->
        ${!plant.isOffline && plant.metrics.length > 0
          ? html`
              <div class="pg-collapse ${this._expanded ? 'is-open' : ''}">
                <div class="pg-collapse-inner">
                  <div class="pg-expanded-content">
                    <div class="seg-list">
                      ${plant.metrics.map((m) => {
                        const hasBounds = m.min !== null && m.max !== null;
                        const zL = m.min !== null ? clampRangePct(m.min, m.absMin, m.absMax) : 0;
                        const zR = m.max !== null ? clampRangePct(m.max, m.absMin, m.absMax) : 100;
                        const dot = m.value !== null ? clampRangePct(m.value, m.absMin, m.absMax) : 0;
                        return html`
                          <button
                            type="button"
                            class="range-row ${m.isProblem ? 'is-problem' : ''}"
                            @click=${(e: Event) => {
                              e.stopPropagation();
                              this._openPopup(m.key);
                            }}
                          >
                            <div class="range-row-head">
                              <span class="range-row-left">
                                <ha-icon .icon=${getPlantMetricIcon(m.key)}></ha-icon>
                                <span class="range-row-label">${m.label}</span>
                              </span>
                              <span class="range-row-right">
                                ${hasBounds
                                  ? html`<span class="range-bounds">${m.min}–${m.max}${m.unit}</span>`
                                  : nothing}
                                <span class="range-val">${formatPlantValue(m.value, m.unit)}</span>
                              </span>
                            </div>
                            ${hasBounds
                              ? html`
                                  <div class="range-track" aria-hidden="true">
                                    <div
                                      class="range-zone"
                                      style="left: ${zL.toFixed(1)}%; width: ${Math.max(4, zR - zL).toFixed(1)}%;"
                                    ></div>
                                    ${m.value !== null
                                      ? html`<div class="range-marker" style="left: ${dot.toFixed(1)}%;"></div>`
                                      : nothing}
                                  </div>
                                `
                              : nothing}
                          </button>
                        `;
                      })}
                    </div>

                    ${plant.extras.length > 0
                      ? html`
                          <div class="pg-extra-chips">
                            ${plant.extras.map(
                              (ext) => html`
                                <span class="pg-extra-chip">
                                  ${ext.label}: <strong>${ext.valueText}</strong>
                                </span>
                              `,
                            )}
                          </div>
                        `
                      : nothing}
                  </div>
                </div>
              </div>
            `
          : nothing}
      </ha-card>

      <m3e-plant-popup
        .hass=${this.hass}
        .plantConfig=${this._config}
        .titleText=${title}
        .showHistory=${this._config.show_history !== false}
        .headerConfig=${(this._config as { header?: import('../types/popup-header').M3EPopupHeaderConfig }).header}
        .fullscreen=${Boolean((this._config as { popup_fullscreen?: boolean }).popup_fullscreen)}
      ></m3e-plant-popup>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      .plant-glance-card {
        min-height: 72px;
        padding: 14px 16px;
        display: flex;
        flex-direction: column;
        cursor: pointer;
        outline: none;
      }

      .plant-glance-card:focus-visible,
      .pg-expand-btn:focus-visible,
      .range-row:focus-visible {
        outline: 2px solid var(--md-sys-color-primary);
        outline-offset: 2px;
      }

      .state-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: currentColor;
        opacity: 0;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .plant-glance-card:hover:not(.is-unavailable) > .state-layer {
        opacity: 0.08;
      }

      .plant-glance-card.is-pressed:not(.is-unavailable) > .state-layer {
        opacity: 0.12;
      }

      .pg-top {
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .pg-avatar {
        flex: 0 0 44px;
        width: 44px;
        height: 44px;
        border-radius: 14px;
        overflow: hidden;
        display: grid;
        place-items: center;
        background: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .plant-glance-card.is-problem .pg-avatar {
        background: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .pg-avatar img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .pg-avatar ha-icon {
        --mdc-icon-size: 22px;
      }

      .pg-meta {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .pg-title {
        font-size: 15.5px;
        font-weight: 600;
        line-height: 20px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pg-sub {
        font-size: 12.5px;
        font-weight: 500;
        line-height: 17px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pg-sub.is-problem {
        color: var(--md-sys-color-error);
      }

      .pg-expand-btn {
        position: relative;
        z-index: 2;
        flex: 0 0 36px;
        width: 36px;
        height: 36px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .pg-expand-btn:active {
        transform: scale(0.9);
      }

      .pg-expand-btn ha-icon {
        --mdc-icon-size: 20px;
        transition: transform var(--m3e-spring-spatial-default);
      }

      .pg-expand-btn.is-expanded ha-icon {
        transform: rotate(180deg);
      }

      /* Next Watering Row */
      .pg-watering {
        position: relative;
        z-index: 1;
        margin-top: 10px;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 14px;
        border-radius: 14px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
      }

      .pg-watering ha-icon {
        --mdc-icon-size: 18px;
        color: var(--md-sys-color-primary);
        flex-shrink: 0;
      }

      .pg-watering-label {
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .pg-watering-date {
        margin-inline-start: auto;
        font-size: 13.5px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .pg-watering.is-overdue {
        background: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .pg-watering.is-overdue ha-icon,
      .pg-watering.is-overdue .pg-watering-label {
        color: var(--md-sys-color-on-error-container);
      }

      /* Expandable Details */
      .pg-collapse {
        position: relative;
        z-index: 1;
        display: grid;
        grid-template-rows: 0fr;
        opacity: 0;
        margin-top: 0;
        transition:
          grid-template-rows var(--m3e-spring-spatial-default),
          opacity var(--m3e-spring-effects-default),
          margin-top var(--m3e-spring-spatial-default);
      }

      .pg-collapse.is-open {
        grid-template-rows: 1fr;
        opacity: 1;
        margin-top: 10px;
      }

      .pg-collapse-inner {
        overflow: hidden;
      }

      .pg-expanded-content {
        padding-top: 2px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .seg-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .range-row {
        appearance: none;
        border: 0;
        width: 100%;
        text-align: left;
        font: inherit;
        padding: 12px 14px;
        border-radius: 4px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: flex;
        flex-direction: column;
        gap: 8px;
        cursor: pointer;
        transition: background-color var(--m3e-spring-effects-fast);
      }

      .range-row:first-child {
        border-top-left-radius: 18px;
        border-top-right-radius: 18px;
      }

      .range-row:last-child {
        border-bottom-left-radius: 18px;
        border-bottom-right-radius: 18px;
      }

      .range-row:hover {
        background: var(--md-sys-color-surface-container-highest);
      }

      .range-row.is-problem {
        background: color-mix(
          in srgb,
          var(--md-sys-color-error-container) 52%,
          var(--md-sys-color-surface-container-high)
        );
      }

      .range-row-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .range-row-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .range-row-left ha-icon {
        --mdc-icon-size: 18px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .range-row.is-problem .range-row-left ha-icon {
        color: var(--md-sys-color-error);
      }

      .range-row-label {
        font-size: 13.5px;
        font-weight: 500;
      }

      .range-row-right {
        display: flex;
        align-items: center;
        gap: 8px;
        font-variant-numeric: tabular-nums;
      }

      .range-bounds {
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .range-val {
        font-size: 14px;
        font-weight: 600;
      }

      .range-row.is-problem .range-val {
        color: var(--md-sys-color-error);
      }

      .range-track {
        position: relative;
        width: 100%;
        height: 5px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest);
      }

      .range-zone {
        position: absolute;
        top: 0;
        bottom: 0;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-primary) 34%, transparent);
      }

      .range-marker {
        position: absolute;
        top: 50%;
        width: 10px;
        height: 10px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--md-sys-color-primary);
        border: 2px solid var(--md-sys-color-surface);
        transition: left var(--m3e-spring-spatial-fast);
      }

      .range-row.is-problem .range-marker {
        background: var(--md-sys-color-error);
      }

      .pg-extra-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .pg-extra-chip {
        height: 28px;
        padding: 0 10px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }

      .pg-extra-chip strong {
        color: var(--md-sys-color-on-surface);
        font-weight: 600;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-plant-card': M3EPlantCard;
  }
}
