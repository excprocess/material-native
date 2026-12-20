import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type {
  HassEntity,
  HomeAssistant,
  M3EMultistateTimelineCardConfig,
} from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { resolveEntityName } from '../utils/entity-display';
import { triggerHaptic } from '../utils/haptics';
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

    return html`
      <ha-card class="ms-card ${this._config.transparent ? 'is-transparent' : ''}">
        <button
          type="button"
          class="ms-header"
          @pointerdown=${(e: PointerEvent) => triggerM3EPress(e.currentTarget as HTMLElement, e)}
          @click=${(e: MouseEvent) => this._onHeaderClick(e)}
        >
          <span class="ms-icon" style="color: ${currentColor || 'var(--md-sys-color-tertiary)'};">
            ${this._config.icon
              ? html`<ha-icon .icon=${this._config.icon}></ha-icon>`
              : ent
                ? html`<ha-state-icon .hass=${this.hass} .stateObj=${ent}></ha-state-icon>`
                : html`<ha-icon icon="mdi:timeline-text-outline"></ha-icon>`}
          </span>
          <span class="entity-name">${name}</span>
          <span class="current-state">${currentLabel}</span>
        </button>

        ${visible.length > 0
          ? html`
              <div class="v-timeline" role="listbox" aria-label=${name}>
                ${repeat(
                  visible,
                  (seg) => `${seg.startMs}:${seg.rawState}`,
                  (seg, idx) => {
                    const isSelected = this._selectedIdx === idx;
                    const rowMinH = Math.round(40 + (seg.durationMs / maxDur) * 24);
                    const pillBg = seg.isUnavailable
                      ? 'var(--md-sys-color-surface-container-highest)'
                      : seg.color;
                    return html`
                      <button
                        type="button"
                        class="v-row ${isSelected ? 'is-selected' : ''} ${seg.isUnavailable ? 'is-unavail' : ''}"
                        style="min-height: ${rowMinH}px;"
                        role="option"
                        aria-selected=${String(isSelected)}
                        @pointerdown=${(e: PointerEvent) =>
                          triggerM3EPress(e.currentTarget as HTMLElement, e)}
                        @click=${() => {
                          triggerHaptic('selection');
                          this._selectedIdx = isSelected ? null : idx;
                        }}
                      >
                        <span class="v-time">${formatClockTime(seg.startMs, lang)}</span>
                        <span class="v-bar-wrap" aria-hidden="true">
                          <span class="v-rail"></span>
                          <span class="v-bar" style="background: ${pillBg};"></span>
                        </span>
                        <span class="v-info">
                          <span class="v-state">${seg.label}</span>
                          <span class="v-dur">${formatShortDuration(seg.durationMs)}</span>
                        </span>
                      </button>
                    `;
                  },
                )}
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
        .headerConfig=${(this._config as { header?: import('../types/popup-header').M3EPopupHeaderConfig }).header}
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
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 12px;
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
        border-radius: 16px;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      .ms-icon {
        width: 26px;
        height: 26px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .ms-icon ha-icon,
      .ms-icon ha-state-icon {
        --mdc-icon-size: 26px;
      }

      .entity-name {
        flex: 1 1 auto;
        min-width: 0;
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        color: var(--md-sys-color-on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .current-state {
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        color: var(--md-sys-color-on-surface);
        white-space: nowrap;
        flex-shrink: 0;
      }

      .v-timeline {
        display: flex;
        flex-direction: column;
        gap: 0;
      }

      .v-row {
        position: relative;
        overflow: hidden;
        width: 100%;
        min-height: 40px;
        padding: 0 8px;
        border: 0;
        border-radius: 16px;
        background: transparent;
        color: inherit;
        font: inherit;
        display: flex;
        align-items: stretch;
        gap: 12px;
        text-align: left;
        cursor: pointer;
        touch-action: pan-y;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .v-row:hover,
      .v-row.is-pressed {
        background: color-mix(in srgb, var(--md-sys-color-on-surface) 6%, transparent);
      }

      .v-row:focus-visible {
        outline: 2px solid var(--md-sys-color-primary);
        outline-offset: -2px;
      }

      .v-time {
        width: 44px;
        flex: 0 0 44px;
        align-self: center;
        text-align: right;
        font-size: 12px;
        line-height: 16px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .v-bar-wrap {
        position: relative;
        width: 20px;
        flex: 0 0 20px;
        align-self: stretch;
        display: flex;
        align-items: stretch;
        justify-content: center;
      }

      .v-rail {
        position: absolute;
        inset-block: 0;
        width: 14px;
        background: var(--md-sys-color-surface-container-lowest);
        border-radius: 0;
      }

      .v-row:first-child .v-rail {
        border-radius: 9999px 9999px 0 0;
      }

      .v-row:last-child .v-rail {
        border-radius: 0 0 9999px 9999px;
      }

      .v-row:only-child .v-rail {
        border-radius: 9999px;
      }

      .v-bar {
        position: relative;
        z-index: 1;
        margin-block: 2px;
        width: 10px;
        border-radius: 9999px;
        transition:
          width 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          transform 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .v-row.is-selected .v-bar {
        width: 20px;
      }

      .v-info {
        flex: 1 1 auto;
        min-width: 0;
        align-self: center;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .v-state {
        font-size: 16px;
        font-weight: 600;
        line-height: 24px;
        color: var(--md-sys-color-on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .v-row.is-unavail .v-state {
        color: var(--md-sys-color-on-surface-variant);
      }

      .v-dur {
        font-family: var(--m3e-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
        font-size: 13px;
        line-height: 17px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }

      @media (prefers-reduced-motion: reduce) {
        .v-row,
        .v-bar {
          transition:
            width 120ms linear,
            transform 120ms linear,
            background-color 120ms linear,
            color 120ms linear;
        }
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
