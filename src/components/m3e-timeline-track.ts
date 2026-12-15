import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { triggerHaptic } from '../utils/haptics';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePress } from '../utils/m3e-press';
import './m3e-loading-indicator';

export type TimelineOrientation = 'horizontal' | 'vertical';
export type TimelineSegmentKind = 'active' | 'inactive' | 'unavailable' | 'other';

export interface TimelineSegment {
  start: number;
  end: number;
  state: string;
  kind: TimelineSegmentKind;
  variantIndex: number;
}

export interface TimelineSummaryDetail {
  activeMs: number;
  totalMs: number;
  segmentCount: number;
}

export interface TimelineScrubDetail {
  stateLabel: string;
  timeRange: string;
  duration: string;
  kind: TimelineSegmentKind;
  variantIndex: number;
}

const DEFAULT_ACTIVE_STATES = new Set([
  'on',
  'open',
  'opening',
  'detected',
  'home',
  'playing',
  'heat',
  'heating',
  'cool',
  'cooling',
  'auto',
  'heat_cool',
  'dry',
  'fan_only',
  'unlocked',
  'occupied',
  'wet',
  'problem',
  'running',
  'true',
  'active',
  'charging',
  'armed_home',
  'armed_away',
  'armed_night',
  'triggered',
]);

const DEFAULT_INACTIVE_STATES = new Set([
  'off',
  'closed',
  'closing',
  'clear',
  'not_home',
  'away',
  'idle',
  'standby',
  'paused',
  'locked',
  'false',
  'ok',
  'discharging',
  'disarmed',
]);

const UNAVAILABLE_STATES = new Set(['unavailable', 'unknown', '']);

interface RawHistoryEntry {
  s?: string;
  state?: string;
  lu?: number;
  last_updated?: string;
  lc?: number;
  last_changed?: string;
}

function parseEntryTime(entry: RawHistoryEntry): number {
  if (typeof entry.lu === 'number' && Number.isFinite(entry.lu)) {
    return entry.lu > 1e12 ? entry.lu : entry.lu * 1000;
  }
  if (typeof entry.lc === 'number' && Number.isFinite(entry.lc)) {
    return entry.lc > 1e12 ? entry.lc : entry.lc * 1000;
  }
  const iso = entry.last_updated || entry.last_changed;
  if (iso) {
    const t = Date.parse(iso);
    if (Number.isFinite(t)) return t;
  }
  return NaN;
}

function parseEntryState(entry: RawHistoryEntry): string {
  const raw = entry.s ?? entry.state ?? '';
  return String(raw).trim();
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatShortDate(ms: number, isIt: boolean): string {
  return new Intl.DateTimeFormat(isIt ? 'it-IT' : 'en-US', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(ms));
}

function formatWindowSpan(hours: number, isIt: boolean): string {
  if (hours >= 24 && hours % 24 === 0) {
    const days = hours / 24;
    if (days === 1) return '24h';
    return `${days}${isIt ? 'g' : 'd'} (${hours}h)`;
  }
  return `${hours}h`;
}

export function formatDurationShort(ms: number, isIt: boolean): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 24) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0 ? `${days}${isIt ? 'g' : 'd'} ${remH}h` : `${days}${isIt ? 'g' : 'd'}`;
}

@customElement('m3e-timeline-track')
export class M3ETimelineTrack extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ type: Number }) public hoursToShow = 24;
  @property({ type: String }) public orientation: TimelineOrientation = 'horizontal';
  @property({ type: Number }) public trackHeight = 14;
  @property({ type: Number }) public gap = 3.5;
  @property({ type: Boolean }) public showTimeAxis = true;
  @property({ type: Boolean }) public compact = false;
  @property({ type: Boolean }) public navigable = false;
  @property({ attribute: false }) public activeStates?: string[];

  @state() private _segments: TimelineSegment[] = [];
  @state() private _loading = false;
  @state() private _windowStart = Date.now() - 24 * 3600 * 1000;
  @state() private _windowEnd = Date.now();
  @state() private _activeIndex: number | null = null;
  @state() private _offset = 0;
  @state() private _activeMs = 0;

  private _fetchToken = 0;
  private _refreshTimer: number | null = null;
  private _lastFetchedKey = '';
  private _dragging = false;

  public connectedCallback(): void {
    super.connectedCallback();
    this._startRefreshTimer();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._refreshTimer !== null) {
      window.clearInterval(this._refreshTimer);
      this._refreshTimer = null;
    }
  }

  private _startRefreshTimer(): void {
    if (this._refreshTimer !== null) window.clearInterval(this._refreshTimer);
    this._refreshTimer = window.setInterval(() => {
      if (this.hass && this.entityId && this._offset === 0) {
        void this._fetchHistory(true);
      }
    }, 60_000);
  }

  protected updated(changedProps: PropertyValues): void {
    if (
      (changedProps.has('entityId') || changedProps.has('hoursToShow')) &&
      this._offset !== 0
    ) {
      this._offset = 0;
    }
    const key = `${this.entityId}|${this.hoursToShow}|${this._offset}|${(this.activeStates ?? []).join(',')}`;
    if (
      this.hass &&
      this.entityId &&
      (key !== this._lastFetchedKey ||
        (changedProps.has('hass') && this._segments.length === 0 && !this._loading))
    ) {
      this._lastFetchedKey = key;
      void this._fetchHistory(false);
    } else if (
      this._offset === 0 &&
      changedProps.has('hass') &&
      this.hass &&
      this.entityId &&
      this._segments.length > 0
    ) {
      // Live-update the tail segment if the entity's current state changed
      const curState = String(this.hass.states[this.entityId]?.state ?? '').trim();
      const last = this._segments[this._segments.length - 1];
      if (last && last.state !== curState) {
        void this._fetchHistory(true);
      }
    }
  }

  private get _isIt(): boolean {
    return (this.hass?.language ?? 'it').toLowerCase().startsWith('it');
  }

  private _classifyState(
    rawState: string,
    otherMap: Map<string, number>,
  ): { kind: TimelineSegmentKind; variantIndex: number } {
    const low = rawState.toLowerCase();
    if (UNAVAILABLE_STATES.has(low)) {
      return { kind: 'unavailable', variantIndex: 0 };
    }
    if (this.activeStates && this.activeStates.length > 0) {
      const match = this.activeStates.some((s) => s.trim().toLowerCase() === low);
      return { kind: match ? 'active' : 'inactive', variantIndex: 0 };
    }
    if (DEFAULT_ACTIVE_STATES.has(low)) {
      return { kind: 'active', variantIndex: 0 };
    }
    if (DEFAULT_INACTIVE_STATES.has(low)) {
      return { kind: 'inactive', variantIndex: 0 };
    }
    let idx = otherMap.get(low);
    if (idx === undefined) {
      idx = otherMap.size % 4;
      otherMap.set(low, idx);
    }
    return { kind: 'other', variantIndex: idx };
  }

  private async _fetchHistory(silent: boolean): Promise<void> {
    if (!this.hass || !this.entityId) return;
    const token = ++this._fetchToken;
    const hours = Math.max(0.5, Math.min(168, Number(this.hoursToShow) || 24));
    const winMs = hours * 3600 * 1000;
    const endMs = Date.now() + this._offset * winMs;
    const startMs = endMs - winMs;

    if (!silent) {
      this._loading = true;
    }

    let rawEntries: RawHistoryEntry[] = [];
    try {
      const wsResult = await this.hass.callWS?.<Record<string, RawHistoryEntry[]>>({
        type: 'history/history_during_period',
        start_time: new Date(startMs).toISOString(),
        end_time: new Date(endMs).toISOString(),
        entity_ids: [this.entityId],
        minimal_response: true,
        significant_changes_only: false,
        no_attributes: true,
      });
      if (wsResult && Array.isArray(wsResult[this.entityId])) {
        rawEntries = wsResult[this.entityId];
      }
    } catch {
      try {
        const restUrl =
          `history/period/${encodeURIComponent(new Date(startMs).toISOString())}` +
          `?filter_entity_id=${encodeURIComponent(this.entityId)}` +
          `&end_time=${encodeURIComponent(new Date(endMs).toISOString())}` +
          `&minimal_response&no_attributes`;
        const restRes = await this.hass.callApi?.<RawHistoryEntry[][]>('GET', restUrl);
        if (Array.isArray(restRes) && Array.isArray(restRes[0])) {
          rawEntries = restRes[0];
        }
      } catch {
        // Fall through to current entity state fallback
      }
    }

    if (token !== this._fetchToken) return;

    const segments = this._buildSegments(rawEntries, startMs, endMs);
    const activeMs = segments.reduce(
      (acc, seg) => (seg.kind === 'active' ? acc + (seg.end - seg.start) : acc),
      0,
    );
    this._windowStart = startMs;
    this._windowEnd = endMs;
    this._segments = segments;
    this._activeMs = activeMs;
    this._loading = false;

    this.dispatchEvent(
      new CustomEvent<TimelineSummaryDetail>('m3e-timeline-summary', {
        detail: { activeMs, totalMs: endMs - startMs, segmentCount: segments.length },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _buildSegments(
    rawEntries: RawHistoryEntry[],
    startMs: number,
    endMs: number,
  ): TimelineSegment[] {
    const otherMap = new Map<string, number>();
    const points: Array<{ t: number; state: string }> = [];

    for (const entry of rawEntries) {
      const t = parseEntryTime(entry);
      if (!Number.isFinite(t)) continue;
      points.push({ t, state: parseEntryState(entry) });
    }
    points.sort((a, b) => a.t - b.t);

    if (points.length === 0) {
      const curState = String(this.hass?.states[this.entityId]?.state ?? 'unknown').trim();
      const { kind, variantIndex } = this._classifyState(curState, otherMap);
      return [{ start: startMs, end: endMs, state: curState, kind, variantIndex }];
    }

    const rawSegs: TimelineSegment[] = [];
    for (let i = 0; i < points.length; i++) {
      const segStart = Math.max(startMs, i === 0 ? startMs : points[i].t);
      const segEnd = Math.min(endMs, i + 1 < points.length ? points[i + 1].t : endMs);
      if (segEnd <= segStart) continue;
      const st = points[i].state;
      const { kind, variantIndex } = this._classifyState(st, otherMap);
      const prev = rawSegs[rawSegs.length - 1];
      if (prev && prev.state === st) {
        prev.end = segEnd;
      } else {
        rawSegs.push({ start: segStart, end: segEnd, state: st, kind, variantIndex });
      }
    }

    if (rawSegs.length === 0) {
      const st = points[points.length - 1].state;
      const { kind, variantIndex } = this._classifyState(st, otherMap);
      return [{ start: startMs, end: endMs, state: st, kind, variantIndex }];
    }

    // If an ultra-noisy sensor has > 48 transitions, gently absorb sub-0.25% micro-flickers
    // while keeping genuine active pulses visible
    if (rawSegs.length > 48) {
      const totalSpan = endMs - startMs;
      const minKeep = totalSpan * 0.0025;
      const compacted: TimelineSegment[] = [];
      for (const seg of rawSegs) {
        const dur = seg.end - seg.start;
        const prev = compacted[compacted.length - 1];
        if (prev && dur < minKeep && seg.kind !== 'active') {
          prev.end = seg.end;
        } else if (prev && prev.state === seg.state) {
          prev.end = seg.end;
        } else {
          compacted.push({ ...seg });
        }
      }
      return compacted;
    }

    return rawSegs;
  }

  private _formatStateLabel(stateStr: string): string {
    const low = stateStr.toLowerCase();
    const isIt = this._isIt;
    if (UNAVAILABLE_STATES.has(low)) return isIt ? 'Non disponibile' : 'Unavailable';
    if (this.hass && typeof this.hass.formatEntityState === 'function' && this.entityId) {
      const baseEnt = this.hass.states[this.entityId];
      if (baseEnt) {
        const synthetic: HassEntity = { ...baseEnt, state: stateStr };
        const formatted = this.hass.formatEntityState(synthetic);
        if (formatted) return formatted;
      }
    }
    if (low === 'on') return 'On';
    if (low === 'off') return 'Off';
    if (low === 'home') return isIt ? 'In casa' : 'Home';
    if (low === 'not_home') return isIt ? 'Fuori casa' : 'Away';
    return stateStr.charAt(0).toUpperCase() + stateStr.slice(1);
  }

  private _resolveSegmentAtPointer(e: PointerEvent, trackEl: HTMLElement): number | null {
    if (this._segments.length === 0) return null;
    const pills = Array.from(trackEl.querySelectorAll<HTMLElement>('.timeline-seg'));
    const vertical = this.orientation === 'vertical';
    const coord = vertical ? e.clientY : e.clientX;
    let nearestIdx = 0;
    let nearestDist = Infinity;

    for (let i = 0; i < pills.length; i++) {
      const rect = pills[i].getBoundingClientRect();
      const start = vertical ? rect.top : rect.left;
      const end = vertical ? rect.bottom : rect.right;
      if (coord >= start && coord <= end) return i;
      const dist = coord < start ? start - coord : coord - end;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestIdx = i;
      }
    }
    return nearestIdx;
  }

  private _setActiveIndex(idx: number | null): void {
    if (this._activeIndex === idx) return;
    this._activeIndex = idx;
    const seg = idx !== null ? this._segments[idx] : undefined;
    const detail: TimelineScrubDetail | null = seg
      ? {
          stateLabel: this._formatStateLabel(seg.state),
          timeRange: `${formatClock(seg.start)}–${formatClock(seg.end)}`,
          duration: formatDurationShort(seg.end - seg.start, this._isIt),
          kind: seg.kind,
          variantIndex: seg.variantIndex,
        }
      : null;
    this.dispatchEvent(
      new CustomEvent<TimelineScrubDetail | null>('m3e-timeline-scrub', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onTrackPointerDown = (e: PointerEvent): void => {
    const el = e.currentTarget as HTMLElement;
    e.stopPropagation();
    this._dragging = true;
    el.setPointerCapture(e.pointerId);
    this._setActiveIndex(this._resolveSegmentAtPointer(e, el));
  };

  private _onTrackPointerMove = (e: PointerEvent): void => {
    const el = e.currentTarget as HTMLElement;
    if (this._dragging || (e.pointerType === 'mouse' && !this.navigable)) {
      this._setActiveIndex(this._resolveSegmentAtPointer(e, el));
    }
  };

  private _onTrackPointerUp = (e: PointerEvent): void => {
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    this._dragging = false;
    if (!this.navigable && e.pointerType !== 'mouse') {
      window.setTimeout(() => {
        if (!this._dragging) this._setActiveIndex(null);
      }, 2200);
    }
  };

  private _onTrackPointerLeave = (): void => {
    if (!this._dragging && !this.navigable) {
      this._setActiveIndex(null);
    }
  };

  private _stepOffset(delta: number): void {
    const next = Math.min(0, this._offset + delta);
    if (next === this._offset) return;
    triggerHaptic('selection', { throttleMs: 40 });
    this._setActiveIndex(null);
    this._offset = next;
  }

  private _resetToPresent(): void {
    if (this._offset === 0) return;
    triggerHaptic('selection');
    this._setActiveIndex(null);
    this._offset = 0;
  }

  private _formatPeriodLabel(): string {
    const isIt = this._isIt;
    const hours = Math.max(0.5, Math.min(168, Number(this.hoursToShow) || 24));
    if (this._offset === 0) {
      if (hours === 24) return isIt ? 'Oggi' : 'Today';
      return isIt ? `Ultime ${formatWindowSpan(hours, true)}` : `Last ${formatWindowSpan(hours, false)}`;
    }
    if (hours === 24 && this._offset === -1) {
      return isIt ? 'Ieri' : 'Yesterday';
    }
    const startDate = formatShortDate(this._windowStart, isIt);
    const endDate = formatShortDate(this._windowEnd, isIt);
    if (startDate === endDate) {
      return `${startDate} · ${formatClock(this._windowStart)}–${formatClock(this._windowEnd)}`;
    }
    return `${startDate} – ${endDate}`;
  }

  private _buildTimeTicks(): string[] {
    const isIt = this._isIt;
    const span = this._windowEnd - this._windowStart;
    const isMultiDay = span > 26 * 3600 * 1000;
    const fmt = (ms: number) => (isMultiDay ? formatShortDate(ms, isIt) : formatClock(ms));
    const endLabel = this._offset === 0 ? (isIt ? 'Ora' : 'Now') : fmt(this._windowEnd);
    if (this.compact) {
      return [fmt(this._windowStart), endLabel];
    }
    return [fmt(this._windowStart), fmt(this._windowStart + span * 0.5), endLabel];
  }

  protected render() {
    const vertical = this.orientation === 'vertical';
    const thickness = Math.max(8, Math.min(24, Number(this.trackHeight) || 14));
    const gapPx = Math.max(2, Math.min(6, Number(this.gap) || 3.5));
    const count = this._segments.length;
    // Render brief single openings as a small rounded vertical dash instead of a wide circular dot
    const minSegPx = count > 36 ? 3 : 4;
    const activeSeg =
      this._activeIndex !== null ? this._segments[this._activeIndex] : undefined;
    const isIt = this._isIt;
    const ticks = this._buildTimeTicks();
    const hours = Math.max(0.5, Math.min(168, Number(this.hoursToShow) || 24));
    const windowMeta = isIt
      ? `Finestra: ${formatWindowSpan(hours, true)}`
      : `Window: ${formatWindowSpan(hours, false)}`;
    const activeSummary =
      this._activeMs > 0
        ? isIt
          ? `${formatDurationShort(this._activeMs, true)} attivo`
          : `${formatDurationShort(this._activeMs, false)} active`
        : isIt
          ? 'Nessuna attività'
          : 'No activity';

    return html`
      <div
        class="timeline-root ${vertical ? 'is-vertical' : 'is-horizontal'} ${this.compact ? 'is-compact' : ''} ${this.navigable ? 'is-navigable' : ''}"
        style="--track-thickness: ${thickness}px; --track-gap: ${gapPx}px; --seg-min: ${minSegPx}px;"
      >
        ${this.navigable
          ? html`
              <div class="nav-header">
                <div class="period-info">
                  ${activeSeg
                    ? html`
                        <span class="period-label is-scrubbing">
                          <span
                            class="scrub-dot kind-${activeSeg.kind} var-${activeSeg.variantIndex}"
                          ></span>
                          <span>${this._formatStateLabel(activeSeg.state)}</span>
                        </span>
                        <span class="window-meta">
                          ${formatClock(activeSeg.start)}–${formatClock(activeSeg.end)}
                          (${formatDurationShort(activeSeg.end - activeSeg.start, isIt)})
                        </span>
                      `
                    : html`
                        <span class="period-label">${this._formatPeriodLabel()}</span>
                        <span class="window-meta">
                          ${windowMeta}${count > 0 ? html` · ${activeSummary}` : nothing}
                        </span>
                      `}
                </div>
                <div class="nav-group">
                  ${activeSeg
                    ? html`
                        <button
                          type="button"
                          class="nav-btn m3e-icon-btn"
                          aria-label=${isIt ? 'Chiudi selezione' : 'Clear selection'}
                          @pointerdown=${m3ePress}
                          @click=${() => {
                            triggerHaptic('selection', { throttleMs: 40 });
                            this._setActiveIndex(null);
                          }}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41Z"
                            />
                          </svg>
                        </button>
                      `
                    : html`
                        <button
                          type="button"
                          class="nav-btn m3e-icon-btn"
                          aria-label=${isIt ? 'Periodo precedente' : 'Previous period'}
                          @pointerdown=${m3ePress}
                          @click=${() => this._stepOffset(-1)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12l4.58-4.59Z"
                            />
                          </svg>
                        </button>
                        <button
                          type="button"
                          class="nav-btn m3e-icon-btn"
                          ?disabled=${this._offset === 0}
                          aria-label=${isIt ? 'Periodo successivo' : 'Next period'}
                          @pointerdown=${m3ePress}
                          @click=${() => this._stepOffset(1)}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6-6-6Z"
                            />
                          </svg>
                        </button>
                        <button
                          type="button"
                          class="nav-btn m3e-icon-btn ${this._offset < 0 ? 'is-highlighted' : ''}"
                          ?disabled=${this._offset === 0}
                          aria-label=${isIt ? 'Torna al presente' : 'Jump to present'}
                          @pointerdown=${m3ePress}
                          @click=${() => this._resetToPresent()}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18Zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12Z"
                            />
                          </svg>
                        </button>
                      `}
                </div>
              </div>
            `
          : nothing}

        <div class="track-and-axis">

          <div
            class="timeline-track ${this._loading ? 'is-loading' : ''}"
            role="img"
            aria-label=${this.entityId}
            @pointerdown=${this._onTrackPointerDown}
            @pointermove=${this._onTrackPointerMove}
            @pointerup=${this._onTrackPointerUp}
            @pointercancel=${this._onTrackPointerUp}
            @pointerleave=${this._onTrackPointerLeave}
            @click=${(e: Event) => e.stopPropagation()}
          >
            ${this._loading && count === 0
              ? html`
                  <div class="track-loading">
                    <m3e-loading-indicator size="20"></m3e-loading-indicator>
                  </div>
                `
              : this._segments.map((seg, idx) => {
                  const weight = Math.max(1, seg.end - seg.start);
                  const isHovered = this._activeIndex === idx;
                  return html`
                    <span
                      class="timeline-seg kind-${seg.kind} var-${seg.variantIndex} ${isHovered ? 'is-hovered' : ''}"
                      style="flex-grow: ${weight};"
                    ></span>
                  `;
                })}
          </div>

          ${this.showTimeAxis
            ? html`
                <div class="time-axis" aria-hidden="true">
                  ${ticks.map((lbl) => html`<span class="axis-tick">${lbl}</span>`)}
                </div>
              `
            : nothing}
        </div>
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .timeline-root {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 100%;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }

      .timeline-root.is-navigable {
        gap: 12px;
      }

      /* History Navigation Header (matches m3e-history-chart) */
      .nav-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .period-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .period-label {
        font-size: 1.05rem;
        font-weight: 500;
        line-height: 1.25;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .period-label.is-scrubbing {
        display: inline-flex;
        align-items: center;
        gap: 7px;
      }

      .scrub-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        flex-shrink: 0;
      }

      .window-meta {
        font-size: 12px;
        font-weight: 500;
        line-height: 1.25;
        color: var(--md-sys-color-on-surface-variant, var(--secondary-text-color, #9aa0a6));
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .nav-group {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .nav-btn {
        width: 36px;
        height: 36px;
        border: 0;
        padding: 0;
        --m3e-icon-btn-pressed-radius: 12px;
        background: var(--md-sys-color-surface-container-high, #23262a);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .nav-btn:disabled {
        opacity: 0.35;
        cursor: default;
      }

      .nav-btn.is-highlighted {
        background: color-mix(
          in srgb,
          var(--md-sys-color-primary, #a8c7fa) 22%,
          var(--md-sys-color-surface-container-high, #23262a)
        );
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .nav-btn:not(:disabled):hover {
        filter: brightness(1.08);
      }

      .nav-btn svg {
        width: 20px;
        height: 20px;
      }

      .timeline-root.is-vertical {
        height: 100%;
        min-height: 180px;
      }

      /* Track + Axis Wrapper */
      .track-and-axis {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 100%;
      }

      .is-vertical .track-and-axis {
        flex-direction: row;
        align-items: stretch;
        gap: 10px;
        height: 100%;
        min-height: 180px;
      }

      /* Segmented Capsule Track */
      .timeline-track {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: var(--track-gap, 3.5px);
        width: 100%;
        height: var(--track-thickness, 14px);
        cursor: pointer;
        touch-action: pan-y;
        position: relative;
        transition: opacity 180ms ease;
      }

      .timeline-track.is-loading {
        opacity: 0.52;
      }

      .is-vertical .timeline-track {
        flex-direction: column;
        width: var(--track-thickness, 14px);
        height: 100%;
        min-height: 180px;
        touch-action: pan-x;
      }

      .track-loading {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      /* Individual Capsule Segment */
      .timeline-seg {
        display: block;
        flex-shrink: 1;
        flex-basis: 0px;
        min-width: var(--seg-min, 4px);
        height: 100%;
        border-radius: 9999px;
        box-sizing: border-box;
        transition:
          transform 160ms cubic-bezier(0.2, 0, 0, 1),
          filter 140ms ease,
          opacity 140ms ease;
      }

      .is-vertical .timeline-seg {
        min-width: 100%;
        width: 100%;
        height: auto;
        min-height: var(--seg-min, 4px);
      }

      .timeline-seg.is-hovered {
        transform: scaleY(1.22);
        filter: brightness(1.12);
        z-index: 1;
      }

      .is-vertical .timeline-seg.is-hovered {
        transform: scaleX(1.22);
      }

      /* Material You Color Roles */
      .kind-active,
      .scrub-dot.kind-active {
        background: var(--md-sys-color-primary, var(--state-active-color, #a8c7fa));
      }

      .kind-inactive,
      .scrub-dot.kind-inactive {
        background: var(
          --md-sys-color-surface-container-highest,
          var(--secondary-background-color, #363942)
        );
      }

      .kind-unavailable {
        background: transparent;
        border: 1.5px solid var(--md-sys-color-outline-variant, #44474f);
      }

      .scrub-dot.kind-unavailable {
        background: transparent;
        border: 1.5px solid currentColor;
      }

      .kind-other.var-0,
      .scrub-dot.kind-other.var-0 {
        background: var(--md-sys-color-tertiary, #d8b9f8);
      }

      .kind-other.var-1,
      .scrub-dot.kind-other.var-1 {
        background: var(--md-sys-color-secondary, #bcc7dc);
      }

      .kind-other.var-2,
      .scrub-dot.kind-other.var-2 {
        background: var(--md-sys-color-primary-container, #2d4473);
      }

      .kind-other.var-3,
      .scrub-dot.kind-other.var-3 {
        background: var(--md-sys-color-tertiary-container, #523b68);
      }

      /* Time Axis Labels */
      .time-axis {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 11px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, var(--secondary-text-color, #9aa0a6));
        font-variant-numeric: tabular-nums;
        line-height: 1;
      }

      .is-vertical .time-axis {
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-timeline-track': M3ETimelineTrack;
  }
}
