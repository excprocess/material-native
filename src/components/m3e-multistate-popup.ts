import { LitElement, css, html, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import type { M3EPopupHeaderConfig } from '../types/popup-header';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { resolveEntityName } from '../utils/entity-display';
import { m3ePress } from '../utils/m3e-press';
import {
  fetchMultiStateHistory,
  formatClockTime,
  formatShortDuration,
  getDayBoundsMs,
  type MultiStateSegment,
} from '../utils/multistate-history';
import './m3e-popup-header';
import './m3e-loading-indicator';
import './m3e-dialog';
import type { M3EDialog } from './m3e-dialog';

type ActivityPeriod = 'today' | 'yesterday' | '7d' | '30d';

const DOMAIN_ICONS: Record<string, string> = {
  light: 'mdi:lightbulb-outline',
  switch: 'mdi:power-plug-outline',
  input_boolean: 'mdi:toggle-switch-outline',
  binary_sensor: 'mdi:radiobox-marked',
  sensor: 'mdi:chart-line',
  climate: 'mdi:thermostat',
  media_player: 'mdi:cast',
  cover: 'mdi:window-shutter',
  lock: 'mdi:lock-outline',
  fan: 'mdi:fan',
  alarm_control_panel: 'mdi:shield-home-outline',
  person: 'mdi:account-outline',
  device_tracker: 'mdi:map-marker-outline',
  select: 'mdi:format-list-bulleted',
  input_select: 'mdi:format-list-bulleted',
  weather: 'mdi:weather-partly-cloudy',
  vacuum: 'mdi:robot-vacuum',
};

function resolveEntityIcon(entity: HassEntity | undefined, entityId: string): string {
  const attrIcon = entity?.attributes?.icon;
  if (typeof attrIcon === 'string' && attrIcon.trim()) return attrIcon.trim();
  const domain = entityId.split('.')[0];
  return DOMAIN_ICONS[domain] ?? 'mdi:history';
}

function resolveAreaName(hass: HomeAssistant | undefined, entityId: string): string {
  if (!hass || !entityId) return '';
  const reg = hass.entities?.[entityId];
  const dev = reg?.device_id ? hass.devices?.[reg.device_id] : undefined;
  const areaId = reg?.area_id || dev?.area_id;
  if (!areaId) return '';
  return hass.areas?.[areaId]?.name?.trim() || '';
}

function dayKeyFromMs(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatActivityDayHeader(ms: number, lang: string, isIt: boolean): string {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const d = new Date(ms);
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / 86_400_000);
  if (diffDays === 0) return isIt ? 'Oggi' : 'Today';
  if (diffDays === 1) return isIt ? 'Ieri' : 'Yesterday';
  return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(d);
}

@customElement('m3e-multistate-popup')
export class M3EMultistatePopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ type: Boolean }) public inline = false;
  @property({ type: Boolean }) public hideUnavailable = false;
  @property({ type: Boolean }) public multiEntity = false;
  @property({ attribute: false }) public headerConfig?: M3EPopupHeaderConfig;

  @state() private _open = false;
  @state() private _period: ActivityPeriod = 'today';
  @state() private _segments: MultiStateSegment[] = [];
  @state() private _loading = false;

  @query('m3e-dialog') private _dialogEl?: M3EDialog;

  private _originRect?: DOMRect | null;
  private _fetchSeq = 0;
  private _lastFetchedKey = '';

  private get _entity(): HassEntity | undefined {
    return this.hass && this.entityId ? this.hass.states[this.entityId] : undefined;
  }

  private get _lang(): string {
    return String(this.hass?.language ?? 'it');
  }

  private get _isIt(): boolean {
    return this._lang.toLowerCase().startsWith('it');
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('entityId') ||
      changedProps.has('inline') ||
      changedProps.has('hideUnavailable') ||
      changedProps.has('multiEntity') ||
      changedProps.has('headerConfig') ||
      changedProps.has('_open') ||
      changedProps.has('_period') ||
      changedProps.has('_segments') ||
      changedProps.has('_loading')
    ) {
      return true;
    }
    if (changedProps.has('hass')) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass || !this.hass) return true;
      return (
        oldHass.states[this.entityId] !== this.hass.states[this.entityId] ||
        oldHass.language !== this.hass.language ||
        oldHass.themes?.darkMode !== this.hass.themes?.darkMode
      );
    }
    return false;
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (!this.inline && !this._open) return;
    if (!this.hass || !this.entityId) return;
    const key = `${this.entityId}|${this._period}|${this.hideUnavailable ? 1 : 0}`;
    if (
      key !== this._lastFetchedKey ||
      changedProps.has('_open') ||
      changedProps.has('_period') ||
      changedProps.has('entityId') ||
      changedProps.has('hideUnavailable')
    ) {
      this._lastFetchedKey = key;
      void this._loadPeriod();
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._dialogEl?.forceClose(() => {
      this._open = false;
    });
  }

  public open(originRect?: DOMRect | null): void {
    if (this.inline) return;
    this._period = 'today';
    this._originRect = originRect ?? null;
    this._open = true;
  }

  public close(): void {
    this._open = false;
  }

  private _periodBounds(): { startMs: number; endMs: number } {
    if (this._period === 'today') return getDayBoundsMs(0);
    if (this._period === 'yesterday') return getDayBoundsMs(-1);
    const endMs = Date.now();
    const days = this._period === '7d' ? 7 : 30;
    return { startMs: endMs - days * 86_400_000, endMs };
  }

  private async _loadPeriod(): Promise<void> {
    if (!this.hass || !this.entityId) return;
    const seq = ++this._fetchSeq;
    this._loading = true;
    const { startMs, endMs } = this._periodBounds();
    try {
      const segs = await fetchMultiStateHistory(this.hass, this.entityId, startMs, endMs, {
        hideUnavailable: this.hideUnavailable,
      });
      if (seq === this._fetchSeq) {
        this._segments = segs;
      }
    } catch {
      if (seq === this._fetchSeq) {
        this._segments = [];
      }
    } finally {
      if (seq === this._fetchSeq) {
        this._loading = false;
      }
    }
  }

  private _renderBody() {
    const isIt = this._isIt;
    const lang = this._lang;
    const ent = this._entity;
    const entityName = resolveEntityName(this.hass, ent, undefined, this.entityId);
    const iconName = resolveEntityIcon(ent, this.entityId);
    const areaName = resolveAreaName(this.hass, this.entityId);

    const periodChips: Array<{ id: ActivityPeriod; label: string }> = [
      { id: 'today', label: isIt ? 'Oggi' : 'Today' },
      { id: 'yesterday', label: isIt ? 'Ieri' : 'Yesterday' },
      { id: '7d', label: isIt ? '7 giorni' : '7 days' },
      { id: '30d', label: isIt ? '30 giorni' : '30 days' },
    ];

    // Group segments chronologically by day (newest first)
    const groups = new Map<string, { dayMs: number; items: MultiStateSegment[] }>();
    for (const seg of this._segments) {
      const k = dayKeyFromMs(seg.startMs);
      let g = groups.get(k);
      if (!g) {
        g = { dayMs: seg.startMs, items: [] };
        groups.set(k, g);
      }
      g.items.push(seg);
    }
    const orderedGroups = Array.from(groups.values()).sort((a, b) => b.dayMs - a.dayMs);

    return html`
      <div class="activity-filters" role="group" aria-label=${isIt ? 'Periodo' : 'Period'}>
        ${periodChips.map(
          (chip) => html`
            <button
              type="button"
              class="filter-chip ${this._period === chip.id ? 'is-selected' : ''}"
              aria-pressed=${String(this._period === chip.id)}
              @pointerdown=${m3ePress}
              @click=${() => {
                if (this._period !== chip.id) this._period = chip.id;
              }}
            >
              <span>${chip.label}</span>
            </button>
          `,
        )}
      </div>

      ${this._loading && this._segments.length === 0
        ? html`<div class="ms-empty"><m3e-loading-indicator size="28"></m3e-loading-indicator></div>`
        : orderedGroups.length === 0
          ? html`
              <div class="ms-empty">
                ${isIt ? 'Nessuna attività disponibile' : 'No activity available'}
              </div>
            `
          : html`
              <div class="activity-feed">
                ${orderedGroups.map((group) => {
                  const headerLabel = formatActivityDayHeader(group.dayMs, lang, isIt);
                  return html`
                    <section class="activity-day-group">
                      <h3 class="activity-day-header">${headerLabel}</h3>
                      <div class="activity-list">
                        ${group.items.map((seg) => {
                          const timeStr = formatClockTime(seg.startMs, lang);
                          const durStr = seg.durationMs >= 60_000 ? formatShortDuration(seg.durationMs) : '';
                          const titleStr = this.multiEntity && entityName ? `${seg.label} - ${entityName}` : seg.label;
                          const metaStr = this.multiEntity
                            ? `${timeStr} · ${areaName || formatShortDuration(seg.durationMs)}`
                            : durStr
                              ? `${timeStr} · ${durStr}`
                              : timeStr;
                          return html`
                            <div class="activity-card ${seg.isUnavailable ? 'is-unavail' : ''}">
                              <ha-icon class="activity-icon" .icon=${iconName}></ha-icon>
                              <div class="activity-text">
                                <span class="activity-title">${titleStr}</span>
                                <span class="activity-meta">${metaStr}</span>
                              </div>
                            </div>
                          `;
                        })}
                      </div>
                    </section>
                  `;
                })}
              </div>
            `}
    `;
  }

  protected render() {
    if (this.inline) {
      return html`<div class="ms-inline-wrap">${this._renderBody()}</div>`;
    }

    const ent = this._entity;
    const title = resolveEntityName(this.hass, ent, undefined, this.entityId);
    const subtitle = this._isIt ? 'Attività' : 'Activity';

    return html`
      <m3e-dialog
        .open=${this._open}
        .originRect=${this._originRect}
        archetype="single"
        @m3e-close=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._open = false;
        }}
        @m3e-closed=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._open = false;
        }}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .config=${this.headerConfig ?? { actions: [] }}
          .fullscreen=${false}
          .defaultTitle=${title}
          .defaultSubtitle=${subtitle}
          .entityId=${this.entityId}
          @m3e-close=${() => this.close()}
        ></m3e-popup-header>
        <div slot="primary" class="ms-primary">
          ${this._renderBody()}
        </div>
      </m3e-dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .ms-hero-state {
        width: 100%;
        box-sizing: border-box;
        text-align: left;
        padding-inline: 4px;
        margin: 4px 0 12px 0;
        font-family: var(--m3e-font-display, inherit);
        font-size: clamp(28px, 7vw, 36px);
        line-height: 1.15;
        font-weight: 500;
        letter-spacing: -0.25px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        overflow-wrap: break-word;
        word-break: normal;
      }

      .ms-inline-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .activity-filters {
        position: sticky;
        top: 0;
        z-index: 2;
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 8px;
        overflow-x: auto;
        scrollbar-width: none;
        background: var(--md-sys-color-surface, #131316);
        padding: 2px 0 8px;
      }

      .activity-filters::-webkit-scrollbar {
        display: none;
      }

      .filter-chip {
        position: relative;
        overflow: hidden;
        height: 32px;
        padding: 0 14px;
        border-radius: 8px;
        border: 1px solid var(--md-sys-color-outline-variant, #44474f);
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex: 0 0 auto;
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        white-space: nowrap;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      .filter-chip ha-icon {
        width: 16px;
        height: 16px;
        --mdc-icon-size: 16px;
      }

      .filter-chip.is-selected {
        border-color: transparent;
        background: var(--md-sys-color-secondary-container, #3e4659);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
      }

      .ms-empty {
        padding: 28px 12px;
        text-align: center;
        font-size: 13.5px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .activity-feed {
        display: flex;
        flex-direction: column;
      }

      .activity-day-group {
        display: flex;
        flex-direction: column;
      }

      .activity-day-header {
        margin: 16px 0 12px 4px;
        font-size: 16px;
        font-weight: 500;
        line-height: 1.3;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .activity-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .activity-card {
        width: 100%;
        min-height: 76px;
        padding: 16px 20px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: flex;
        align-items: center;
        gap: 16px;
        box-sizing: border-box;
      }

      .activity-card.is-unavail {
        opacity: 0.65;
      }

      .activity-icon {
        width: 24px;
        height: 24px;
        --mdc-icon-size: 24px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        flex-shrink: 0;
        background: transparent;
      }

      .activity-text {
        display: flex;
        flex-direction: column;
        gap: 3px;
        min-width: 0;
        flex: 1 1 auto;
      }

      .activity-title {
        font-size: 15px;
        font-weight: 500;
        line-height: 1.3;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .activity-meta {
        font-size: 13px;
        font-weight: 400;
        line-height: 1.3;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    `,
  ];
}

let overlayInstance: M3EMultistatePopup | null = null;

/** Opens the standalone Google Home Activity history popup as a top-layer overlay. */
export function openM3EHistoryOverlay(
  hass: HomeAssistant | undefined,
  entityId: string,
): void {
  if (typeof document === 'undefined' || !entityId) return;
  if (!overlayInstance || !overlayInstance.isConnected) {
    overlayInstance = document.createElement('m3e-multistate-popup') as M3EMultistatePopup;
    overlayInstance.dataset.m3eHistoryOverlay = '1';
    document.body.appendChild(overlayInstance);
  }
  overlayInstance.headerConfig = { actions: [] };
  overlayInstance.hass = hass;
  overlayInstance.entityId = entityId;
  overlayInstance.open();
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-multistate-popup': M3EMultistatePopup;
  }
}
