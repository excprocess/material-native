import { LitElement, css, html, svg, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { resolveEntityName } from '../utils/entity-display';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import './m3e-loading-indicator';

export type BatteryRange = 'D' | 'W' | 'M' | '3M' | 'Y';

interface BatteryPoint {
  t: number;
  label: string;
  pct: number;
}

interface ChartCoord {
  x: number;
  y: number;
  label: string;
  pct: number;
}

interface StatRow {
  start: number | string;
  mean?: number | null;
  min?: number | null;
  max?: number | null;
  state?: number | null;
}

const RANGES: Array<{ key: BatteryRange; labelIt: string; labelEn: string }> = [
  { key: 'D', labelIt: '24h', labelEn: 'D' },
  { key: 'W', labelIt: '7g', labelEn: 'W' },
  { key: 'M', labelIt: '30g', labelEn: 'M' },
  { key: '3M', labelIt: '3M', labelEn: '3M' },
  { key: 'Y', labelIt: '1A', labelEn: 'Y' },
];

const SVG_W = 392;
const X_MIN = 4;
const X_MAX = 344;
const Y_TOP = 14;
const Y_BOT = 138;

function getRangeHours(range: BatteryRange): number {
  switch (range) {
    case 'D':
      return 24;
    case 'W':
      return 24 * 7;
    case 'M':
      return 24 * 30;
    case '3M':
      return 24 * 90;
    case 'Y':
      return 24 * 365;
  }
}

function pctToY(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return Y_BOT - (clamped / 100) * (Y_BOT - Y_TOP);
}

function formatPointLabel(t: number, range: BatteryRange, locale: string): string {
  if (range === 'D') {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(t);
  }
  if (range === 'Y') {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(t);
  }
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(t);
}

function formatAxisTick(t: number, range: BatteryRange, locale: string): string {
  if (range === 'D') {
    return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(t);
  }
  if (range === 'Y') {
    return new Intl.DateTimeFormat(locale, { month: 'short' }).format(t);
  }
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(t);
}

@customElement('m3e-battery-chart')
export class M3EBatteryChart extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ type: String }) public defaultRange: BatteryRange = 'D';
  @property({ type: String }) public headerTitle = '';
  @property({ type: Boolean }) public compact = false;
  @property({ type: Boolean }) public showHeader = true;
  @property({ type: Boolean }) public showLegend = true;

  @state() private _range: BatteryRange = 'D';
  @state() private _offset = 0;
  @state() private _points: BatteryPoint[] = [];
  @state() private _windowStart = Date.now() - 24 * 3600_000;
  @state() private _windowEnd = Date.now();
  @state() private _loading = false;
  @state() private _scrubIdx: number | null = null;

  @query('#discharge-chart') private _svgEl?: SVGSVGElement;

  private _lastFetchedKey = '';
  private _lastEntitySig = '';
  private _fetchId = 0;

  protected willUpdate(changedProps: PropertyValues): void {
    if (changedProps.has('defaultRange') && this.defaultRange) {
      this._range = this.defaultRange;
      this._offset = 0;
    }
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('entityId') ||
      changedProps.has('defaultRange') ||
      changedProps.has('headerTitle') ||
      changedProps.has('compact') ||
      changedProps.has('showHeader') ||
      changedProps.has('showLegend') ||
      changedProps.has('_range') ||
      changedProps.has('_offset') ||
      changedProps.has('_points') ||
      changedProps.has('_windowStart') ||
      changedProps.has('_windowEnd') ||
      changedProps.has('_loading') ||
      changedProps.has('_scrubIdx')
    ) {
      return true;
    }
    if (changedProps.has('hass') && this.entityId && this.hass) {
      const entity = this.hass.states[this.entityId];
      const sig = entity ? `${entity.state}|${entity.last_updated ?? ''}` : 'missing';
      if (sig !== this._lastEntitySig) {
        this._lastEntitySig = sig;
        return true;
      }
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (
        oldHass?.language !== this.hass.language ||
        oldHass?.themes?.darkMode !== this.hass.themes?.darkMode
      ) {
        return true;
      }
    }
    return false;
  }

  protected updated(): void {
    const key = `${this.entityId}|${this._range}|${this._offset}`;
    if (this.hass && this.entityId && key !== this._lastFetchedKey) {
      this._lastFetchedKey = key;
      void this._loadHistory();
    }
  }

  private get _entity(): HassEntity | undefined {
    return this.entityId ? this.hass?.states[this.entityId] : undefined;
  }

  private async _loadHistory(): Promise<void> {
    if (!this.hass || !this.entityId) return;
    const reqId = ++this._fetchId;
    this._loading = true;
    this._scrubIdx = null;

    const hours = getRangeHours(this._range);
    const now = Date.now();
    const endMs = now + this._offset * hours * 3600_000;
    const startMs = endMs - hours * 3600_000;
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(endMs).toISOString();
    const isIt = getLocale(this.hass) === 'it';
    const locale = isIt ? 'it-IT' : 'en-US';

    try {
      let parsed: BatteryPoint[] = [];

      // Use Long-Term Statistics for M / 3M / Y so months & years of battery cycles render accurately
      if (this._range === 'M' || this._range === '3M' || this._range === 'Y') {
        const period = this._range === 'M' ? 'hour' : 'day';
        try {
          const statsRes = await this.hass.callWS?.<Record<string, StatRow[]>>({
            type: 'recorder/statistics_during_period',
            start_time: startIso,
            end_time: endIso,
            statistic_ids: [this.entityId],
            period,
            types: ['mean', 'min', 'max', 'state'],
          });
          const rows = statsRes?.[this.entityId] ?? [];
          for (const row of rows) {
            const rawVal = row.state ?? row.mean ?? row.max ?? row.min;
            if (rawVal === null || rawVal === undefined || !Number.isFinite(Number(rawVal))) {
              continue;
            }
            const t =
              typeof row.start === 'number'
                ? row.start > 1e12
                  ? row.start
                  : row.start * 1000
                : Date.parse(String(row.start));
            if (!Number.isFinite(t)) continue;
            parsed.push({
              t,
              label: formatPointLabel(t, this._range, locale),
              pct: Math.round(Math.max(0, Math.min(100, Number(rawVal)))),
            });
          }
        } catch {
          // Fall through to short-term history API
        }
      }

      if (reqId !== this._fetchId) return;

      // Short-term recorder history for D / W (or fallback if LTS unavailable)
      if (parsed.length === 0) {
        const resp = await this.hass.callApi?.<Array<Array<{ state: string; last_changed: string }>>>(
          'GET',
          `history/period/${startIso}?filter_entity_id=${encodeURIComponent(this.entityId)}&end_time=${endIso}&minimal_response&no_attributes`,
        );
        if (reqId !== this._fetchId) return;

        const raw = resp?.[0] ?? [];
        for (const row of raw) {
          const val = Number(row.state);
          if (!Number.isFinite(val)) continue;
          const t = Date.parse(row.last_changed);
          if (!Number.isFinite(t)) continue;
          parsed.push({
            t,
            label: formatPointLabel(t, this._range, locale),
            pct: Math.round(Math.max(0, Math.min(100, val))),
          });
        }
      }

      parsed.sort((a, b) => a.t - b.t);
      this._windowStart = startMs;
      this._windowEnd = endMs;
      this._points = this._downsamplePreserveExtrema(parsed, 96);
    } catch {
      if (reqId === this._fetchId) {
        this._windowStart = startMs;
        this._windowEnd = endMs;
        this._points = [];
      }
    } finally {
      if (reqId === this._fetchId) {
        this._loading = false;
      }
    }
  }

  private _downsamplePreserveExtrema(pts: BatteryPoint[], maxPts: number): BatteryPoint[] {
    if (pts.length <= maxPts) return pts;
    const out: BatteryPoint[] = [pts[0]];
    const bucketCount = Math.floor((maxPts - 2) / 2);
    const step = (pts.length - 2) / Math.max(1, bucketCount);
    for (let b = 0; b < bucketCount; b++) {
      const start = 1 + Math.floor(b * step);
      const end = Math.min(pts.length - 1, 1 + Math.floor((b + 1) * step));
      if (start >= end) continue;
      let minPt = pts[start];
      let maxPt = pts[start];
      for (let i = start + 1; i < end; i++) {
        if (pts[i].pct < minPt.pct) minPt = pts[i];
        if (pts[i].pct > maxPt.pct) maxPt = pts[i];
      }
      if (minPt.t <= maxPt.t) {
        out.push(minPt);
        if (maxPt !== minPt) out.push(maxPt);
      } else {
        out.push(maxPt);
        if (minPt !== maxPt) out.push(minPt);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  private _selectRange(range: BatteryRange): void {
    if (this._range === range) return;
    triggerHaptic('selection', { throttleMs: 40 });
    this._range = range;
    this._offset = 0;
  }

  private _shiftPeriod(delta: number): void {
    if (delta > 0 && this._offset >= 0) return;
    triggerHaptic('selection', { throttleMs: 40 });
    this._offset += delta;
  }

  private _resetPeriod(): void {
    triggerHaptic('selection');
    if (this._scrubIdx !== null) {
      this._scrubIdx = null;
      return;
    }
    if (this._offset !== 0) {
      this._offset = 0;
    }
  }

  private _buildCoords(): ChartCoord[] {
    const pts = this._points;
    if (pts.length === 0) return [];
    const span = Math.max(1, this._windowEnd - this._windowStart);
    return pts.map((p) => {
      const ratio = Math.max(0, Math.min(1, (p.t - this._windowStart) / span));
      return {
        x: X_MIN + ratio * (X_MAX - X_MIN),
        y: pctToY(p.pct),
        label: p.label,
        pct: p.pct,
      };
    });
  }

  private _onChartPointer = (e: PointerEvent): void => {
    if (e.type === 'pointermove' && e.buttons !== 1 && e.pointerType !== 'mouse') return;
    const svgEl = this._svgEl;
    const coords = this._buildCoords();
    if (!svgEl || coords.length === 0) return;

    if (e.type === 'pointerdown') {
      svgEl.setPointerCapture(e.pointerId);
    }

    const rect = svgEl.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * SVG_W;

    let bestIdx = 0;
    let bestDist = Math.abs(svgX - coords[0].x);
    for (let i = 1; i < coords.length; i++) {
      const d = Math.abs(svgX - coords[i].x);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (this._scrubIdx !== bestIdx) {
      triggerHaptic('selection', { throttleMs: 40 });
      this._scrubIdx = bestIdx;
    }
  };

  protected render() {
    const it = getLocale(this.hass) === 'it';
    const locale = it ? 'it-IT' : 'en-US';
    const entity = this._entity;
    const title = this.headerTitle || resolveEntityName(this.hass, entity, undefined, this.entityId);
    const currentPct = Number(entity?.state);
    const hasCurrent = Number.isFinite(currentPct);

    const coords = this._buildCoords();
    const activeCoord =
      this._scrubIdx !== null && coords[this._scrubIdx] ? coords[this._scrubIdx] : null;

    const heroPct = activeCoord
      ? `${activeCoord.pct}%`
      : hasCurrent
        ? `${Math.round(currentPct)}%`
        : '--%';
    const heroUnit = activeCoord ? activeCoord.label : it ? 'attuale' : 'current';

    const pcts = this._points.map((p) => p.pct);
    const minPct = pcts.length ? Math.min(...pcts) : null;
    const maxPct = pcts.length ? Math.max(...pcts) : null;
    const deltaPct =
      this._points.length >= 2 ? this._points[this._points.length - 1].pct - this._points[0].pct : 0;
    const spanHours =
      this._points.length >= 2
        ? Math.max(1, (this._points[this._points.length - 1].t - this._points[0].t) / 3600_000)
        : Math.max(1, getRangeHours(this._range));
    const ratePerHour = (deltaPct / spanHours).toFixed(1).replace('.', it ? ',' : '.');

    const summaryText =
      minPct !== null && maxPct !== null
        ? it
          ? `Scarica media ${ratePerHour}%/h (min ${minPct}% – max ${maxPct}%) nella finestra selezionata.`
          : `Average drain ${ratePerHour}%/h (min ${minPct}% – max ${maxPct}%) in the selected window.`
        : it
          ? 'Nessun dato storico disponibile per questa finestra.'
          : 'No history data available for this window.';

    let linePath = '';
    let areaPath = '';
    if (coords.length >= 2) {
      linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
      for (let i = 1; i < coords.length; i++) {
        linePath += ` L ${coords[i].x.toFixed(1)} ${coords[i].y.toFixed(1)}`;
      }
      areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${Y_BOT} L ${coords[0].x.toFixed(1)} ${Y_BOT} Z`;
    } else if (coords.length === 1) {
      linePath = `M ${X_MIN} ${coords[0].y.toFixed(1)} L ${X_MAX} ${coords[0].y.toFixed(1)}`;
      areaPath = `${linePath} L ${X_MAX} ${Y_BOT} L ${X_MIN} ${Y_BOT} Z`;
    }

    const spanMs = Math.max(1, this._windowEnd - this._windowStart);
    const axisTicks = [0, 0.25, 0.5, 0.75, 1].map((frac, pos) => ({
      x: X_MIN + frac * (X_MAX - X_MIN),
      label: formatAxisTick(this._windowStart + frac * spanMs, this._range, locale),
      anchor: pos === 0 ? 'start' : pos === 4 ? 'end' : 'middle',
    }));

    return html`
      <div class="battery-chart-root ${this.compact ? 'is-compact' : ''}">
        <div class="range-bar m3e-connected-group" role="tablist" aria-label=${it ? 'Intervallo storico' : 'History range'}>
          ${RANGES.map((r) => {
            const active = this._range === r.key;
            return html`
              <button
                type="button"
                role="tab"
                class="range-pill m3e-connected-btn ${active ? 'is-active is-selected' : ''}"
                aria-selected=${String(active)}
                @pointerdown=${m3ePress}
                @click=${() => this._selectRange(r.key)}
              >
                <span>${it ? r.labelIt : r.labelEn}</span>
              </button>
            `;
          })}
        </div>

        ${this.showHeader
          ? html`
              <header class="chart-header">
                <h2 class="chart-title">${title}</h2>
                <div class="nav-group">
                  <button
                    type="button"
                    class="nav-btn m3e-icon-btn"
                    aria-label=${it ? 'Periodo precedente' : 'Previous period'}
                    @pointerdown=${m3ePress}
                    @click=${() => this._shiftPeriod(-1)}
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
                    ?disabled=${this._offset >= 0}
                    aria-label=${it ? 'Periodo successivo' : 'Next period'}
                    @pointerdown=${m3ePress}
                    @click=${() => this._shiftPeriod(1)}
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
                    ?disabled=${this._offset === 0 && this._scrubIdx === null}
                    aria-label=${this._scrubIdx !== null
                      ? it
                        ? 'Cancella selezione'
                        : 'Clear selection'
                      : it
                        ? 'Torna a oggi'
                        : 'Reset to now'}
                    @pointerdown=${m3ePress}
                    @click=${() => this._resetPeriod()}
                  >
                    ${this._scrubIdx !== null
                      ? html`
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41Z"
                            />
                          </svg>
                        `
                      : html`
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18Zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12Z"
                            />
                          </svg>
                        `}
                  </button>
                </div>
              </header>
            `
          : nothing}

        <div class="hero-block">
          <div class="hero-row">
            <span class="hero-value">${heroPct}</span>
            <span class="hero-unit">${heroUnit}</span>
          </div>
          <p class="summary-text">${summaryText}</p>
        </div>

        <div class="chart-wrap ${this._loading ? 'is-loading' : ''}">
          ${this._loading && this._points.length === 0
            ? html`
                <div class="chart-loading">
                  <m3e-loading-indicator size="28"></m3e-loading-indicator>
                </div>
              `
            : html`
                <svg
                  id="discharge-chart"
                  viewBox="0 0 ${SVG_W} 172"
                  class="chart-svg"
                  @pointerdown=${this._onChartPointer}
                  @pointermove=${this._onChartPointer}
                >
                  <defs>
                    <linearGradient id="m3eBatteryGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stop-color="var(--md-sys-color-primary, #B5C4FF)"
                        stop-opacity="0.26"
                      />
                      <stop
                        offset="100%"
                        stop-color="var(--md-sys-color-primary, #B5C4FF)"
                        stop-opacity="0"
                      />
                    </linearGradient>
                  </defs>

                  <line x1="0" y1="${Y_BOT}" x2="348" y2="${Y_BOT}" class="axis-baseline" />
                  <text x="${SVG_W}" y="18" text-anchor="end" class="axis-label">100%</text>
                  <text x="${SVG_W}" y="80" text-anchor="end" class="axis-label">50%</text>
                  <text x="${SVG_W}" y="142" text-anchor="end" class="axis-label">0%</text>

                  ${areaPath ? svg`<path d=${areaPath} fill="url(#m3eBatteryGrad)" />` : nothing}
                  ${linePath ? svg`<path d=${linePath} class="chart-line" />` : nothing}

                  ${activeCoord
                    ? svg`
                        <g class="scrubber-group" pointer-events="none">
                          <line
                            x1=${activeCoord.x.toFixed(1)}
                            y1=${Y_TOP}
                            x2=${activeCoord.x.toFixed(1)}
                            y2=${activeCoord.y.toFixed(1)}
                            class="scrub-line"
                          />
                          <circle
                            cx=${activeCoord.x.toFixed(1)}
                            cy=${activeCoord.y.toFixed(1)}
                            r="4.5"
                            class="scrub-dot"
                          />
                        </g>
                      `
                    : nothing}

                  ${axisTicks.map(
                    (tick) => svg`
                      <text x=${tick.x.toFixed(1)} y="160" text-anchor=${tick.anchor} class="axis-label is-x">
                        ${tick.label}
                      </text>
                    `,
                  )}
                </svg>
              `}
        </div>

        ${this.showLegend
          ? html`
              <footer class="legend">
                <span class="legend-swatch" aria-hidden="true"></span>
                <span class="legend-label">${title}</span>
              </footer>
            `
          : nothing}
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

      .battery-chart-root {
        display: flex;
        flex-direction: column;
        gap: 14px;
        width: 100%;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }

      .battery-chart-root.is-compact {
        gap: 10px;
      }

      .range-bar {
        width: 100%;
      }

      .range-pill {
        flex: 1 1 0;
        height: 40px;
        --m3e-connected-outer-radius: 20px;
        border: 0;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      }

      .range-pill.is-active {
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
      }

      .chart-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding-top: 2px;
      }

      .chart-title {
        margin: 0;
        font-size: 18px;
        line-height: 22px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .nav-group {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .nav-btn {
        width: 36px;
        height: 36px;
        border: 0;
        padding: 0;
        --m3e-icon-btn-pressed-radius: 12px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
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
          var(--md-sys-color-surface-container-high, #292a2e)
        );
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .nav-btn svg {
        width: 20px;
        height: 20px;
      }

      .hero-block {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .hero-row {
        display: flex;
        align-items: baseline;
        gap: 8px;
      }

      .hero-value {
        font-size: 32px;
        line-height: 40px;
        font-weight: 500;
        letter-spacing: -0.25px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }

      .hero-unit,
      .summary-text {
        margin: 0;
        font-size: 13.5px;
        line-height: 19px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        font-variant-numeric: tabular-nums;
      }

      .chart-wrap {
        width: 100%;
        padding-top: 4px;
        transition: opacity 180ms ease;
      }

      .chart-wrap.is-loading {
        opacity: 0.6;
      }

      .chart-loading {
        height: 160px;
        display: grid;
        place-items: center;
      }

      .chart-svg {
        width: 100%;
        height: auto;
        display: block;
        overflow: visible;
        touch-action: pan-y;
        cursor: crosshair;
      }

      .axis-baseline {
        stroke: var(--md-sys-color-outline-variant, #45464f);
        stroke-width: 1;
      }

      .axis-label {
        fill: var(--md-sys-color-outline, #8e918f);
        font-family: inherit;
        font-size: 0.75rem;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }

      .axis-label.is-x {
        font-size: 0.72rem;
      }

      .chart-line {
        fill: none;
        stroke: var(--md-sys-color-primary, #b5c4ff);
        stroke-width: 2.25;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      .scrub-line {
        stroke: var(--md-sys-color-on-surface, #ffffff);
        stroke-width: 1.75;
        stroke-linecap: round;
      }

      .scrub-dot {
        fill: var(--scrubber-anchor-fill, var(--md-sys-color-surface-container-low, var(--card-background-color, #111315)));
        stroke: var(--md-sys-color-on-surface, #ffffff);
        stroke-width: 2;
      }

      .legend {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding-top: 2px;
      }

      .legend-swatch {
        width: 12px;
        height: 4px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #b5c4ff);
      }

      .legend-label {
        font-size: 13.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-battery-chart': M3EBatteryChart;
  }
}
