import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type {
  HassEntity,
  HomeAssistant,
  M3EMultistateTimelineCardConfig,
} from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { resolveEntityName } from '../utils/entity-display';
import { triggerM3EPress } from '../utils/m3e-press';
import {
  fetchMultiStateHistory,
  formatClockTime,
  formatMultiStateLabel,
  formatShortDuration,
  isMultiStateEntity,
  resolveMultiStateColor,
  type MultiStateSegment,
} from '../utils/multistate-history';
import '../components/m3e-multistate-popup';
import type { M3EMultistatePopup } from '../components/m3e-multistate-popup';

@customElement('m3e-multistate-timeline-card')
export class M3EMultistateTimelineCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EMultistateTimelineCardConfig;
  @state() private _segments: MultiStateSegment[] = [];
  @state() private _selectedIdx: number | null = null;
  @state() private _loading = false;

  @query('m3e-multistate-popup') private _popupEl?: M3EMultistatePopup;

  private _lastFetchMs = 0;
  private _lastFetchEntity = '';

  public static getStubConfig(hass?: HomeAssistant): M3EMultistateTimelineCardConfig {
    const entity = hass
      ? Object.values(hass.states).find((s) => isMultiStateEntity(s))?.entity_id
      : undefined;
    return {
      type: 'custom:m3e-multistate-timeline-card',
      entity: entity ?? 'weather.home',
      hours_to_show: 24,
      max_items: 5,
      hide_unavailable: false,
      tap_action: 'popup',
      transparent: false,
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-multistate-timeline-card-editor');
    return document.createElement('m3e-multistate-timeline-card-editor');
  }

  public setConfig(config: M3EMultistateTimelineCardConfig): void {
    if (!config?.entity) {
      throw new Error('m3e-multistate-timeline-card: you must define an entity');
    }
    this._config = {
      hours_to_show: 24,
      max_items: 5,
      hide_unavailable: false,
      tap_action: 'popup',
      transparent: false,
      ...config,
    };
    this._lastFetchMs = 0;
  }

  public getCardSize(): number {
    const maxItems = this._config?.max_items ?? 5;
    const count = this._segments.length > 0 ? Math.min(this._segments.length, maxItems) : 3;
    return Math.min(6, Math.max(2, Math.ceil((76 + count * 50) / 50)));
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: 2,
    };
  }

  private get _entity(): HassEntity | undefined {
    return this.hass && this._config?.entity ? this.hass.states[this._config.entity] : undefined;
  }

  private get _lang(): string {
    return String(this.hass?.language ?? 'it');
  }

  private get _isIt(): boolean {
    return this._lang.toLowerCase().startsWith('it');
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this._config) return false;
    if (
      changedProps.has('_config') ||
      changedProps.has('_segments') ||
      changedProps.has('_selectedIdx') ||
      changedProps.has('_loading')
    ) {
      return true;
    }
    if (changedProps.has('hass')) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass || !this.hass) return true;
      return (
        oldHass.states[this._config.entity] !== this.hass.states[this._config.entity] ||
        oldHass.language !== this.hass.language ||
        oldHass.themes?.darkMode !== this.hass.themes?.darkMode
      );
    }
    return false;
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (!this.hass || !this._config?.entity) return;
    const now = Date.now();
    const entityChanged = this._config.entity !== this._lastFetchEntity;
    if (entityChanged || changedProps.has('_config') || now - this._lastFetchMs > 60_000) {
      this._lastFetchMs = now;
      this._lastFetchEntity = this._config.entity;
      void this._fetchHistory();
    }
  }

  private async _fetchHistory(): Promise<void> {
    if (!this.hass || !this._config?.entity) return;
    const hours = Math.max(1, Math.min(168, Number(this._config.hours_to_show) || 24));
    const endMs = Date.now();
    const startMs = endMs - hours * 3_600_000;
    this._loading = true;
    try {
      const segs = await fetchMultiStateHistory(this.hass, this._config.entity, startMs, endMs, {
        hideUnavailable: Boolean(this._config.hide_unavailable),
      });
      this._segments = segs;
      if (this._selectedIdx !== null && this._selectedIdx >= segs.length) {
        this._selectedIdx = null;
      }
    } catch {
      this._segments = [];
    } finally {
      this._loading = false;
    }
  }

  private _onHeaderClick(e: MouseEvent): void {
    if (!this._config?.entity) return;
    const action = this._config.tap_action ?? 'popup';
    if (action === 'none') return;
    if (action === 'more-info') {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          detail: { entityId: this._config.entity },
          bubbles: true,
          composed: true,
        }),
      );
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    void this._popupEl?.open(rect);
  }

  protected render() {
    if (!this._config) return nothing;
    const ent = this._entity;
    const isIt = this._isIt;
    const lang = this._lang;
    const name = resolveEntityName(this.hass, ent, this._config.name, this._config.entity);
    const currentRaw = String(ent?.state ?? '');
    const currentLabel = formatMultiStateLabel(this.hass, ent, currentRaw);
    const currentColor = resolveMultiStateColor(ent, currentRaw);
    const maxItems = Math.max(2, Math.min(12, Number(this._config.max_items) || 5));
    const visible = this._segments.slice(0, maxItems);
    const maxDur = visible.reduce((m, s) => Math.max(m, s.durationMs), 1);

    const activeSeg =
      this._selectedIdx !== null && visible[this._selectedIdx]
        ? visible[this._selectedIdx]
        : visible[0];
    const subtitle = activeSeg
      ? `${formatClockTime(activeSeg.startMs, lang)} – ${
          activeSeg.isCurrent ? (isIt ? 'Ora' : 'Now') : formatClockTime(activeSeg.endMs, lang)
        } • ${formatShortDuration(activeSeg.durationMs)}`
      : isIt
        ? 'Cronologia multi-stato'
        : 'Multi-state history';

    return html`
      <ha-card class="ms-card ${this._config.transparent ? 'is-transparent' : ''}">
        <button
          type="button"
          class="ms-header"
          @pointerdown=${(e: PointerEvent) => triggerM3EPress(e.currentTarget as HTMLElement, e)}
          @click=${(e: MouseEvent) => this._onHeaderClick(e)}
        >
          <span class="icon-badge" style="color: ${currentColor};">
            ${this._config.icon
              ? html`<ha-icon .icon=${this._config.icon}></ha-icon>`
              : ent
                ? html`<ha-state-icon .hass=${this.hass} .stateObj=${ent}></ha-state-icon>`
                : html`<ha-icon icon="mdi:timeline-text-outline"></ha-icon>`}
          </span>
          <span class="header-text">
            <span class="entity-name">${name}</span>
            <span class="entity-sub">${subtitle}</span>
          </span>
          <span class="current-state">${currentLabel}</span>
        </button>

        ${visible.length > 0
          ? html`
              <div class="v-timeline" role="listbox" aria-label=${name}>
                ${visible.map((seg, idx) => {
                  const isSelected = this._selectedIdx === idx;
                  const barH = Math.round(24 + (seg.durationMs / maxDur) * 32);
                  return html`
                    <button
                      type="button"
                      class="v-row ${isSelected ? 'is-selected' : ''} ${seg.isUnavailable ? 'is-unavail' : ''}"
                      role="option"
                      aria-selected=${String(isSelected)}
                      @pointerdown=${(e: PointerEvent) =>
                        triggerM3EPress(e.currentTarget as HTMLElement, e)}
                      @click=${() => {
                        this._selectedIdx = isSelected ? null : idx;
                      }}
                    >
                      <span class="v-time">${formatClockTime(seg.startMs, lang)}</span>
                      <span class="v-bar-wrap" aria-hidden="true">
                        <span
                          class="v-bar"
                          style="height: ${barH}px; background: ${seg.color};"
                        ></span>
                      </span>
                      <span class="v-info">
                        <span class="v-state">${seg.label}</span>
                        <span class="v-dur">${formatShortDuration(seg.durationMs)}</span>
                      </span>
                    </button>
                  `;
                })}
              </div>
            `
          : this._loading
            ? nothing
            : html`
                <div class="empty-row">
                  ${isIt ? 'Nessun cambio stato recente' : 'No recent state changes'}
                </div>
              `}
      </ha-card>

      <m3e-multistate-popup
        .hass=${this.hass}
        .entityId=${this._config.entity}
        .hideUnavailable=${Boolean(this._config.hide_unavailable)}
      ></m3e-multistate-popup>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        height: auto;
      }

      ha-card.ms-card {
        height: auto;
        min-height: 100%;
        background: var(--ha-card-background, var(--md-sys-color-surface-container-low));
        color: var(--md-sys-color-on-surface);
        border-radius: var(--m3e-shape-xl, 28px);
        padding: 16px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        box-shadow: var(--ha-card-box-shadow, none);
        border: var(--ha-card-border-width, 0px) solid var(--ha-card-border-color, transparent);
        box-sizing: border-box;
      }

      ha-card.ms-card.is-transparent {
        background: transparent;
        box-shadow: none;
        border: 0;
        padding: 0;
      }

      .ms-header {
        position: relative;
        overflow: hidden;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 4px;
        border: 0;
        border-radius: 20px;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      .icon-badge {
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .icon-badge ha-icon,
      .icon-badge ha-state-icon {
        --mdc-icon-size: 22px;
      }

      .header-text {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .entity-name {
        font-size: 16px;
        font-weight: 600;
        line-height: 22px;
        color: var(--md-sys-color-on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .entity-sub {
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .current-state {
        font-size: 16px;
        font-weight: 600;
        line-height: 22px;
        color: var(--md-sys-color-on-surface);
        white-space: nowrap;
        flex-shrink: 0;
        padding-inline-end: 4px;
      }

      .v-timeline {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .v-row {
        position: relative;
        overflow: hidden;
        width: 100%;
        min-height: 48px;
        padding: 4px 10px 4px 6px;
        border: 0;
        border-radius: 16px;
        background: transparent;
        color: inherit;
        font: inherit;
        display: flex;
        align-items: center;
        gap: 12px;
        text-align: left;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .v-row:hover {
        background: var(--md-sys-color-surface-container);
      }

      .v-row.is-selected {
        background: var(--md-sys-color-surface-container-high);
      }

      .v-row.is-unavail {
        opacity: 0.65;
      }

      .v-time {
        width: 44px;
        flex: 0 0 44px;
        text-align: right;
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .v-bar-wrap {
        width: 16px;
        flex: 0 0 16px;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .v-bar {
        width: 8px;
        border-radius: 9999px;
        transition: width var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1));
      }

      .v-row.is-selected .v-bar {
        width: 14px;
      }

      .v-info {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
      }

      .v-state {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 20px;
        color: var(--md-sys-color-on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .v-dur {
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }

      .empty-row {
        padding: 12px 8px;
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant);
        text-align: center;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-multistate-timeline-card': M3EMultistateTimelineCard;
  }
}
