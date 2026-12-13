import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HassEntity,
  HomeAssistant,
  M3ETimelineCardConfig,
} from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { resolveEntityName } from '../utils/entity-display';

interface TimelineSegment {
  id: number;
  startMs: number;
  endMs: number;
  startLabel: string;
  endLabel: string;
  durationLabel: string;
  weight: number;
  active: boolean;
}

interface HistoryEntry {
  s?: string;
  state?: string;
  lu?: number;
  last_changed?: string;
  last_updated?: string;
}

const DEFAULT_ACTIVE_STATES = [
  'on',
  'true',
  'home',
  'open',
  'opening',
  'playing',
  'detected',
  'occupied',
  'heat',
  'heating',
  'cool',
  'cooling',
  'auto',
  'unlocked',
  'wet',
  'problem',
  'running',
  'active',
  'charging',
];

function isItalian(hass?: HomeAssistant): boolean {
  return String(hass?.language ?? 'it').toLowerCase().startsWith('it');
}

function formatTime(ms: number, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

function formatDayShort(ms: number, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    day: 'numeric',
    month: 'short',
  }).format(new Date(ms));
}

function formatDuration(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

@customElement('m3e-timeline-card')
export class M3ETimelineCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETimelineCardConfig & { hours?: number };
  @state() private _segments: TimelineSegment[] = [];
  @state() private _selectedId: number | null = null;
  @state() private _loading = false;

  private _lastFetchMs = 0;

  public static getStubConfig(hass?: HomeAssistant): M3ETimelineCardConfig {
    const entity = hass
      ? Object.keys(hass.states).find(
          (id) =>
            id.startsWith('binary_sensor.') ||
            id.startsWith('person.') ||
            id.startsWith('light.') ||
            id.startsWith('switch.'),
        )
      : undefined;
    return {
      type: 'custom:m3e-timeline-card',
      entity: entity ?? 'binary_sensor.motion',
      hours_to_show: 24,
      compact: false,
      track_height: 20,
      show_time_axis: true,
      show_legend: true,
      tap_action: 'more-info',
      transparent: false,
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-timeline-card-editor');
    return document.createElement('m3e-timeline-card-editor');
  }

  public setConfig(config: M3ETimelineCardConfig & { hours?: number }): void {
    if (!config || !config.entity) {
      throw new Error('m3e-timeline-card: you must define an entity');
    }
    this._config = {
      hours_to_show: config.hours_to_show ?? config.hours ?? 24,
      compact: false,
      track_height: 20,
      show_time_axis: true,
      show_legend: true,
      tap_action: 'more-info',
      transparent: false,
      ...config,
    };
    this._lastFetchMs = 0;
  }

  public getCardSize(): number {
    return this._config?.compact ? 2 : 3;
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: this._config?.compact ? 1 : 2,
    };
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this._config) return false;
    if (
      changedProps.has('_config') ||
      changedProps.has('_segments') ||
      changedProps.has('_selectedId') ||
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
    if (changedProps.has('_config') || changedProps.has('hass')) {
      const now = Date.now();
      if (this.hass && this._config?.entity && now - this._lastFetchMs > 60_000) {
        void this._fetchHistory();
      }
    }
  }

  private get _hours(): number {
    return this._config?.hours_to_show ?? this._config?.hours ?? 24;
  }

  private _parseActiveStates(): string[] {
    const raw = this._config?.active_states;
    if (Array.isArray(raw)) {
      const clean = raw.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
      if (clean.length > 0) return clean;
    } else if (typeof raw === 'string' && raw.trim()) {
      const clean = raw
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (clean.length > 0) return clean;
    }
    return DEFAULT_ACTIVE_STATES;
  }

  private _isStateActive(rawState: string): boolean {
    return this._parseActiveStates().includes(String(rawState ?? '').trim().toLowerCase());
  }

  private _handleHeaderTap(): void {
    if (!this.hass || !this._config?.entity) return;
    const action = this._config.tap_action ?? 'more-info';
    if (action === 'none') return;
    if (action === 'toggle') {
      const domain = this._config.entity.split('.')[0];
      if (['light', 'switch', 'fan', 'input_boolean', 'cover', 'lock'].includes(domain)) {
        this.hass.callService('homeassistant', 'toggle', { entity_id: this._config.entity });
        return;
      }
    }
    this.dispatchEvent(
      new CustomEvent('hass-more-info', {
        detail: { entityId: this._config.entity },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private async _fetchHistory(): Promise<void> {
    if (!this.hass || !this._config?.entity || this._loading || typeof this.hass.callWS !== 'function') {
      return;
    }
    this._loading = true;
    this._lastFetchMs = Date.now();

    const hours = this._hours;
    const endMs = Date.now();
    const startMs = endMs - hours * 3600_000;
    const lang = isItalian(this.hass) ? 'it-IT' : 'en-US';

    try {
      const result = await this.hass.callWS<Record<string, HistoryEntry[]>>({
        type: 'history/history_during_period',
        start_time: new Date(startMs).toISOString(),
        end_time: new Date(endMs).toISOString(),
        entity_ids: [this._config.entity],
        minimal_response: true,
        significant_changes_only: true,
      });

      const entries = result?.[this._config.entity] ?? [];
      this._segments = this._buildSegments(entries, startMs, endMs, lang);
      if (this._segments.length > 0 && this._selectedId === null) {
        const lastActive = [...this._segments].reverse().find((s) => s.active);
        this._selectedId = (lastActive ?? this._segments[this._segments.length - 1]).id;
      }
    } catch {
      // keep existing segments if history fetch fails
    } finally {
      this._loading = false;
    }
  }

  private _buildSegments(
    entries: HistoryEntry[],
    startMs: number,
    endMs: number,
    lang: string,
  ): TimelineSegment[] {
    if (!entries.length) {
      const currentRaw = this.hass?.states[this._config!.entity]?.state ?? 'off';
      return [
        {
          id: 0,
          startMs,
          endMs,
          startLabel: formatTime(startMs, lang),
          endLabel: formatTime(endMs, lang),
          durationLabel: formatDuration(endMs - startMs),
          weight: Math.max(1, endMs - startMs),
          active: this._isStateActive(currentRaw),
        },
      ];
    }

    const parsed = entries
      .map((e) => {
        const ts = e.lu
          ? e.lu * 1000
          : Date.parse(e.last_changed ?? e.last_updated ?? '');
        const raw = e.s ?? e.state ?? 'off';
        return { ts: Math.max(startMs, Math.min(endMs, ts)), active: this._isStateActive(raw) };
      })
      .filter((e) => !Number.isNaN(e.ts))
      .sort((a, b) => a.ts - b.ts);

    const merged: Array<{ startMs: number; endMs: number; active: boolean }> = [];
    for (let i = 0; i < parsed.length; i++) {
      const segStart = i === 0 ? startMs : parsed[i].ts;
      const segEnd = i < parsed.length - 1 ? parsed[i + 1].ts : endMs;
      if (segEnd <= segStart) continue;

      const prev = merged[merged.length - 1];
      if (prev && prev.active === parsed[i].active) {
        prev.endMs = segEnd;
      } else {
        merged.push({ startMs: segStart, endMs: segEnd, active: parsed[i].active });
      }
    }

    return merged.map((seg, idx) => ({
      id: idx,
      startMs: seg.startMs,
      endMs: seg.endMs,
      startLabel: formatTime(seg.startMs, lang),
      endLabel: formatTime(seg.endMs, lang),
      durationLabel: formatDuration(seg.endMs - seg.startMs),
      weight: Math.max(1, Math.round((seg.endMs - seg.startMs) / 60000)),
      active: seg.active,
    }));
  }

  private _selectSegment(id: number): void {
    this._selectedId = id;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;

    const entityObj: HassEntity | undefined = this.hass.states[this._config.entity];
    const it = isItalian(this.hass);
    const lang = it ? 'it-IT' : 'en-US';
    const title = resolveEntityName(
      this.hass,
      entityObj,
      this._config.name,
      this._config.entity,
    );
    const rawState = entityObj?.state ?? 'off';
    const isActive = this._isStateActive(rawState);
    const stateLabel =
      entityObj && typeof this.hass.formatEntityState === 'function'
        ? this.hass.formatEntityState(entityObj)
        : isActive
          ? it
            ? 'Attivo'
            : 'On'
          : 'Off';
    const icon = this._config.icon ?? (entityObj?.attributes.icon as string | undefined) ?? 'mdi:timeline-clock-outline';

    const hours = this._hours;
    const endMs = Date.now();
    const startMs = endMs - hours * 3600_000;
    const axisTicks = [
      formatDayShort(startMs, lang),
      formatTime(startMs + (endMs - startMs) * 0.25, lang),
      formatTime(startMs + (endMs - startMs) * 0.5, lang),
      formatTime(startMs + (endMs - startMs) * 0.75, lang),
      it ? 'Ora' : 'Now',
    ];

    const selected =
      this._segments.find((s) => s.id === this._selectedId) ??
      this._segments[this._segments.length - 1];

    const isCompact = Boolean(this._config.compact);
    const isTransparent = Boolean(this._config.transparent);
    const showAxis = this._config.show_time_axis !== false;
    const baseHeight = Math.max(8, Math.min(28, Number(this._config.track_height ?? 20)));
    const selectedHeight = Math.min(34, baseHeight + 8);
    const hoverHeight = Math.min(30, baseHeight + 4);
    const tapAction = this._config.tap_action ?? 'more-info';

    return html`
      <ha-card
        class="${isCompact ? 'is-compact' : ''} ${isTransparent ? 'is-transparent' : ''}"
        aria-label=${title}
        style=${`--tl-pill-h: ${baseHeight}px; --tl-pill-hover-h: ${hoverHeight}px; --tl-pill-selected-h: ${selectedHeight}px;`}
      >
        <header
          class="header ${tapAction !== 'none' ? 'is-interactive' : ''}"
          role=${tapAction !== 'none' ? 'button' : 'presentation'}
          tabindex=${tapAction !== 'none' ? '0' : '-1'}
          @click=${() => this._handleHeaderTap()}
          @keydown=${(e: KeyboardEvent) => {
            if (tapAction !== 'none' && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              this._handleHeaderTap();
            }
          }}
        >
          <div class="title-group">
            <div class="icon-badge ${isActive ? 'is-active' : ''}" aria-hidden="true">
              <ha-icon .icon=${icon}></ha-icon>
            </div>
            <div class="title-stack">
              <h2 class="entity-name">${title}</h2>
              ${selected
                ? html`<span class="selected-time" aria-live="polite">${selected.startLabel} – ${selected.endLabel}</span>`
                : nothing}
            </div>
          </div>
          <span class="entity-state">${stateLabel}</span>
        </header>

        <section class="timeline-section" aria-label=${it ? 'Cronologia attività' : 'Activity timeline'}>
          <div class="track" role="listbox" aria-label=${it ? 'Intervalli di attività' : 'Activity intervals'}>
            ${this._segments.map((seg) => {
              const isSelected = seg.id === selected?.id;
              return html`
                <button
                  type="button"
                  role="option"
                  class="segment-btn"
                  style=${`flex: ${seg.weight} 1 0%;`}
                  aria-selected=${String(isSelected)}
                  aria-label=${`${seg.startLabel} – ${seg.endLabel}, ${
                    seg.active ? (it ? 'Attivo' : 'Active') : it ? 'Inattivo' : 'Inactive'
                  }, ${seg.durationLabel}`}
                  @click=${() => this._selectSegment(seg.id)}
                >
                  <span
                    class="segment-pill ${seg.active ? 'is-active' : ''} ${isSelected ? 'is-selected' : ''}"
                  ></span>
                </button>
              `;
            })}
          </div>

          ${showAxis
            ? html`
                <div class="time-axis">
                  ${axisTicks.map((tick) => html`<span>${tick}</span>`)}
                </div>
              `
            : nothing}
        </section>
      </ha-card>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
      }

      ha-card {
        background: var(--ha-card-background, var(--md-sys-color-surface-container-low));
        color: var(--md-sys-color-on-surface);
        border-radius: var(--m3e-shape-xl, 28px);
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 12px;
        box-shadow: var(--ha-card-box-shadow, none);
        border: var(--ha-card-border-width, 0px) solid var(--ha-card-border-color, transparent);
      }

      ha-card.is-compact {
        padding: 14px 16px;
        gap: 8px;
      }

      ha-card.is-transparent {
        background: transparent;
        box-shadow: none;
        border: 0;
      }

      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .header.is-interactive {
        cursor: pointer;
        border-radius: 14px;
      }

      .title-group {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .icon-badge {
        width: 48px;
        height: 48px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .icon-badge ha-icon {
        --mdc-icon-size: 28px;
      }

      .icon-badge.is-active {
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .title-stack {
        display: flex;
        flex-direction: column;
        min-width: 0;
        gap: 2px;
      }

      .entity-name {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        line-height: 22px;
        letter-spacing: 0.15px;
        color: var(--md-sys-color-on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .selected-time {
        font-size: 13px;
        font-weight: 500;
        line-height: 18px;
        letter-spacing: 0.2px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .entity-state {
        font-size: 20px;
        font-weight: 600;
        line-height: 26px;
        color: var(--md-sys-color-on-surface);
        white-space: nowrap;
        flex-shrink: 0;
      }

      .timeline-section {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .track {
        display: flex;
        align-items: center;
        gap: 4px;
        width: 100%;
      }

      .segment-btn {
        min-width: 10px;
        height: 44px;
        padding: 0;
        border: 0;
        background: transparent;
        display: flex;
        align-items: center;
        cursor: pointer;
      }

      .segment-btn:focus-visible {
        outline: 2px solid var(--md-sys-color-primary);
        outline-offset: 2px;
        border-radius: 9999px;
      }

      .segment-pill {
        width: 100%;
        height: var(--tl-pill-h, 20px);
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest);
        transition:
          height 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .segment-btn:hover .segment-pill {
        height: var(--tl-pill-hover-h, 24px);
      }

      .segment-pill.is-active {
        background: var(--md-sys-color-primary);
      }

      .segment-pill.is-selected {
        height: var(--tl-pill-selected-h, 28px);
      }

      .segment-pill.is-selected:not(.is-active) {
        background: var(--md-sys-color-surface-variant);
      }

      .time-axis {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        letter-spacing: 0.2px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-timeline-card': M3ETimelineCard;
  }
}
