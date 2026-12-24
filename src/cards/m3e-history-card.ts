import { LitElement, css, html, svg, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import type { HassEntity, HomeAssistant, M3EHistoryCardConfig } from '../types/home-assistant';
import { buildM3BadgeTonalPalette } from '../utils/m3-color-harmony';
import { resolveEntityName } from '../utils/entity-display';
import { m3ePress } from '../utils/m3e-press';
import type { HistoryMetricKind } from '../components/m3e-history-chart';
import '../components/m3e-history-chart';
import '../components/m3e-battery-chart';
import '../components/m3e-loading-indicator';

export type BarHistoryRange = 'W' | 'M';
type EffectiveAggregation = 'sum' | 'max' | 'avg';

interface BarWindowSpec {
  range: BarHistoryRange;
  offset: number;
  start: number;
  end: number;
  bucketStarts: number[];
  bucketEnds: number[];
  periodLabel: string;
  xLabels: Array<{ index: number; text: string }>;
}

interface SlideSnapshot {
  spec: BarWindowSpec;
  values: Array<number | null>;
  isDuration: boolean;
  isAdditive: boolean;
  unit: string;
}

interface StatRow {
  start: number | string;
  mean?: number | null;
  max?: number | null;
  sum?: number | null;
  state?: number | null;
  change?: number | null;
}

interface RawHistoryRow {
  s?: string;
  lu?: number;
  state?: string;
  last_updated?: string;
}

const DURATION_UNITS = new Set(['ms', 's', 'sec', 'secs', 'm', 'min', 'mins', 'h', 'hr', 'hrs']);

function isItalian(hass?: HomeAssistant): boolean {
  return String(hass?.language ?? '').toLowerCase().startsWith('it');
}

function isDurationSensor(entity: HassEntity | undefined, unit: string): boolean {
  const dc = String(entity?.attributes.device_class ?? '').toLowerCase();
  if (dc === 'duration') return true;
  return DURATION_UNITS.has(unit.trim().toLowerCase());
}

function normalizeDurationToMinutes(value: number, unit: string): number {
  const u = unit.trim().toLowerCase();
  if (u === 'ms') return value / 60000;
  if (u === 's' || u === 'sec' || u === 'secs') return value / 60;
  if (u === 'h' || u === 'hr' || u === 'hrs') return value * 60;
  return value;
}

function formatHeroDuration(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 60) return `${rounded}min`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function formatSubtitleDuration(minutes: number, it: boolean): string {
  const rounded = Math.max(0, Math.round(minutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) {
    return it
      ? `${m} ${m === 1 ? 'minuto' : 'minuti'}`
      : `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  }
  const hPart = it ? `${h} ${h === 1 ? 'ora' : 'ore'}` : `${h} ${h === 1 ? 'hour' : 'hours'}`;
  if (m === 0) return hPart;
  const mPart = it
    ? `${m} ${m === 1 ? 'minuto' : 'minuti'}`
    : `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  return it ? `${hPart} e ${mPart}` : `${hPart} ${mPart}`;
}

function formatSmartNumber(val: number, hass?: HomeAssistant): string {
  const abs = Math.abs(val);
  const decimals = Number.isInteger(val) || abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  const locale = isItalian(hass) ? 'it-IT' : undefined;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(Number(val.toFixed(decimals)));
}

function formatNumericWithUnit(val: number, unit: string, hass?: HomeAssistant): string {
  const numStr = formatSmartNumber(val, hass);
  const u = unit.trim();
  if (!u) return numStr;
  return u === '%' ? `${numStr}%` : `${numStr} ${u}`;
}

function formatYTick(val: number, isDuration: boolean, unit: string, hass?: HomeAssistant): string {
  if (isDuration) {
    if (val >= 180) {
      const hrs = val / 60;
      return `${Number.isInteger(hrs) ? hrs : hrs.toFixed(1).replace(/\.0$/, '')}h`;
    }
    return `${Math.round(val)}m`;
  }
  const numStr = formatSmartNumber(val, hass);
  const u = unit.trim();
  if (u && u.length <= 3) {
    return u === '%' || u === '°C' || u === '°F' ? `${numStr}${u}` : `${numStr}${u}`;
  }
  return numStr;
}

function formatDateSpanLabel(
  startDate: Date,
  endDate: Date,
  locale: string,
  it: boolean,
): string {
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  if (
    startDate.getFullYear() === endDate.getFullYear() &&
    startDate.getMonth() === endDate.getMonth()
  ) {
    const mShort = cap(
      new Intl.DateTimeFormat(locale, { month: 'short' }).format(startDate).replace(/\.$/, ''),
    );
    return it
      ? `${startDate.getDate()}–${endDate.getDate()} ${mShort}`
      : `${mShort} ${startDate.getDate()}–${endDate.getDate()}`;
  }
  const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  return `${fmt.format(startDate)}–${fmt.format(endDate)}`;
}

function buildBarWindowSpec(
  range: BarHistoryRange,
  offset: number,
  hass?: HomeAssistant,
): BarWindowSpec {
  const it = isItalian(hass);
  const locale = it ? 'it-IT' : 'en-US';
  const now = new Date();
  const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  if (range === 'W') {
    // Rolling 7-day window ending on today (when offset === 0)
    const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset * 7);
    const startDay = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate() - 6);
    const bucketStarts: number[] = [];
    const bucketEnds: number[] = [];
    const xLabels: Array<{ index: number; text: string }> = [];
    const weekdayFmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });

    for (let d = 0; d < 7; d++) {
      const ds = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + d);
      const de = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + d + 1);
      bucketStarts.push(ds.getTime());
      bucketEnds.push(de.getTime());
      const rawDay = weekdayFmt.format(ds).replace(/\.$/, '');
      xLabels.push({ index: d, text: cap(rawDay.slice(0, 3)) });
    }

    const start = bucketStarts[0];
    const end = bucketEnds[6];
    const periodLabel =
      offset === 0
        ? it
          ? 'Ultimi 7 giorni'
          : 'Last 7 days'
        : formatDateSpanLabel(startDay, endDay, locale, it);

    return { range, offset, start, end, bucketStarts, bucketEnds, periodLabel, xLabels };
  }

  // Range 'M': Rolling 30-day window ending on today (when offset === 0)
  const endDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset * 30);
  const startDay = new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate() - 29);
  const bucketStarts: number[] = [];
  const bucketEnds: number[] = [];
  for (let d = 0; d < 30; d++) {
    bucketStarts.push(
      new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + d).getTime(),
    );
    bucketEnds.push(
      new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + d + 1).getTime(),
    );
  }

  const start = bucketStarts[0];
  const end = bucketEnds[29];
  const periodLabel =
    offset === 0
      ? it
        ? 'Ultimi 30 giorni'
        : 'Last 30 days'
      : formatDateSpanLabel(startDay, endDay, locale, it);

  const keyIndices = [0, 5, 10, 15, 20, 25, 29];
  const xLabels = keyIndices.map((idx) => ({
    index: idx,
    text: String(new Date(bucketStarts[idx]).getDate()),
  }));

  return { range, offset, start, end, bucketStarts, bucketEnds, periodLabel, xLabels };
}

function inferHistoryMetricKind(entity?: HassEntity): HistoryMetricKind {
  const dc = String(entity?.attributes.device_class ?? '').toLowerCase();
  const unit = String(entity?.attributes.unit_of_measurement ?? '').toLowerCase();
  if (dc === 'temperature' || unit === '°c' || unit === '°f') return 'temperature';
  if (dc === 'moisture') return 'moisture';
  if (dc === 'illuminance' || dc === 'energy' || dc === 'power' || unit === 'lx' || unit === 'lux') {
    return 'illuminance';
  }
  return 'humidity';
}

@customElement('m3e-history-card')
export class M3EHistoryCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EHistoryCardConfig;
  @state() private _range: BarHistoryRange = 'M';
  @state() private _offset = 0;
  @state() private _loading = false;
  @state() private _showLoading = false;
  @state() private _values: Array<number | null> = [];
  @state() private _spec?: BarWindowSpec;
  @state() private _plotWidth = 320;
  @state() private _scrubIdx: number | null = null;
  @state() private _prevSlide?: SlideSnapshot;

  @query('.chart-stage') private _stageEl?: HTMLElement;
  @query('.chart-layer.outgoing') private _outgoingEl?: HTMLElement;
  @query('.chart-layer.incoming') private _incomingEl?: HTMLElement;

  private _prevEntity?: HassEntity;
  private _prevExtraSig = '';
  private _cache = new Map<string, Array<number | null>>();
  private _fetchSeq = 0;
  private _lastQueryKey = '';
  private _loadingDelayTimer: number | null = null;
  private _pendingAnimDir: -1 | 0 | 1 = 0;
  private _ro?: ResizeObserver;
  private _outgoingAnim?: Animation;
  private _incomingAnim?: Animation;
  private _animTimer: number | null = null;

  // Vertical scrubber pointer tracking
  private _scrubPointerId: number | null = null;
  private _scrubStartX = 0;
  private _scrubStartY = 0;
  private _scrubActive = false;

  public setConfig(config: M3EHistoryCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-history-card: entity is required');
    }
    const prev = this._config;
    const nextRange: BarHistoryRange = config.default_range === 'W' ? 'W' : 'M';
    if (!prev || prev.entity !== config.entity || prev.aggregation !== config.aggregation) {
      this._cache.clear();
      this._lastQueryKey = '';
      this._values = [];
      this._prevSlide = undefined;
      this._scrubIdx = null;
    }
    if (!prev || prev.default_range !== config.default_range) {
      this._range = nextRange;
      this._offset = 0;
    }
    this._config = {
      default_range: 'M',
      aggregation: 'auto',
      ...config,
    };
  }

  public getCardSize(): number {
    return this._config?.compact ? 5 : 6;
  }

  public getGridOptions() {
    return {
      rows: 'auto' as const,
      min_rows: this._config?.compact ? 4 : 5,
      columns: 12,
      min_columns: 6,
    };
  }

  public static getStubConfig(hass?: HomeAssistant): M3EHistoryCardConfig {
    const states = hass?.states ?? {};
    const numericSensors = Object.keys(states).filter((id) => {
      if (!id.startsWith('sensor.') && !id.startsWith('counter.')) return false;
      const st = states[id];
      if (!st) return false;
      if (typeof st.attributes?.unit_of_measurement === 'string' && st.attributes.unit_of_measurement) {
        return true;
      }
      const n = Number(st.state);
      return st.state !== '' && Number.isFinite(n);
    });

    const preferred =
      numericSensors.find((id) => {
        const dc = String(states[id]?.attributes.device_class ?? '').toLowerCase();
        return (
          dc === 'duration' ||
          dc === 'energy' ||
          dc === 'power' ||
          dc === 'temperature' ||
          dc === 'humidity'
        );
      }) ??
      numericSensors[0] ??
      'sensor.example';

    return {
      type: 'custom:m3e-history-card',
      entity: preferred,
      chart_style: 'bar',
      default_range: 'M',
    };
  }

  public static getConfigForm() {
    return {
      schema: [
        {
          name: 'entity',
          required: true,
          selector: { entity: { domain: ['sensor', 'counter'] } },
        },
        {
          name: 'chart_style',
          selector: {
            select: {
              mode: 'box',
              options: [
                { value: 'bar', label: 'Capsule Bars (Week / Month)' },
                { value: 'line', label: 'Line & Dots (D / W / M / 3M / Y)' },
                { value: 'battery', label: 'Battery Discharge (D / W / M / 3M / Y)' },
              ],
            },
          },
        },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:chart-bar',
          title: 'Content & Data',
          schema: [
            {
              name: 'name',
              selector: { entity_name: {} },
              context: { entity: 'entity' },
            },
            {
              type: 'grid',
              name: '',
              schema: [
                {
                  name: 'default_range',
                  selector: {
                    select: {
                      mode: 'dropdown',
                      options: [
                        { value: 'M', label: 'Month / Mese' },
                        { value: 'W', label: 'Week / Settimana' },
                      ],
                    },
                  },
                },
                {
                  name: 'aggregation',
                  selector: {
                    select: {
                      mode: 'dropdown',
                      options: [
                        { value: 'auto', label: 'Auto (sensor type)' },
                        { value: 'sum', label: 'Daily Total / Delta (sum)' },
                        { value: 'avg', label: 'Daily Average (mean)' },
                        { value: 'max', label: 'Daily Peak (max)' },
                      ],
                    },
                  },
                },
              ],
            },
            { name: 'metric_label', selector: { text: {} } },
            {
              name: 'entities',
              selector: { entity: { multiple: true, domain: ['sensor', 'counter'] } },
            },
          ],
        },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:palette',
          title: 'Appearance',
          schema: [
            {
              name: 'accent_color',
              selector: { ui_color: { default_color: 'state', include_state: true } },
            },
            { name: 'transparent', selector: { boolean: {} } },
            { name: 'compact', selector: { boolean: {} } },
            { name: 'collapsible_legend', selector: { boolean: {} } },
          ],
        },
      ],
      computeLabel: (schema: { name: string }, hass?: HomeAssistant) => {
        const it = isItalian(hass);
        const labels: Record<string, string> = it
          ? {
              entity: 'Entità sensore o contatore',
              chart_style: 'Stile grafico',
              name: 'Nome entità',
              default_range: 'Vista predefinita (Settimana / Mese)',
              aggregation: 'Aggregazione giornaliera',
              metric_label: 'Etichetta unità (es. al giorno (media))',
              entities: 'Sensori extra (per modalità Line & Dots multi-sensore)',
              accent_color: 'Colore tema (controlli e grafico)',
              transparent: 'Sfondo trasparente (ignora stile Material You)',
              compact: 'Modalità compatta (barre più basse)',
              collapsible_legend: 'Nascondi legenda entità (espandibile con freccia)',
            }
          : {
              entity: 'Sensor or Counter Entity',
              chart_style: 'Chart Style',
              name: 'Entity Name',
              default_range: 'Default View (Week / Month)',
              aggregation: 'Daily Aggregation',
              metric_label: 'Metric Label (e.g. per day (avg))',
              entities: 'Extra Sensors (for multi-sensor Line & Dots mode)',
              accent_color: 'Theme Color (Controls & Chart)',
              transparent: 'Transparent background (bypass Material You card style)',
              compact: 'Compact mode (shorter bars)',
              collapsible_legend: 'Collapse entities legend (expand with arrow)',
            };
        return labels[schema.name] ?? schema.name;
      },
    };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.round(entry.contentRect.width);
          if (w > 120 && Math.abs(w - this._plotWidth) > 2) {
            this._plotWidth = w;
          }
        }
      });
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._ro?.disconnect();
    this._cancelSlideAnims();
  }

  protected firstUpdated(): void {
    if (this._stageEl && this._ro) {
      this._ro.observe(this._stageEl);
    }
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this._config) return false;
    if (
      changedProps.has('_config') ||
      changedProps.has('_range') ||
      changedProps.has('_offset') ||
      changedProps.has('_loading') ||
      changedProps.has('_showLoading') ||
      changedProps.has('_values') ||
      changedProps.has('_spec') ||
      changedProps.has('_plotWidth') ||
      changedProps.has('_scrubIdx') ||
      changedProps.has('_prevSlide')
    ) {
      return true;
    }

    if (changedProps.has('hass') && this.hass) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass) return true;
      const nextEnt = this.hass.states[this._config.entity];
      const extraSig = (this._config.entities ?? [])
        .map((id) => `${id}:${this.hass?.states[id]?.state ?? ''}`)
        .join('|');
      if (
        nextEnt !== this._prevEntity ||
        extraSig !== this._prevExtraSig ||
        oldHass.language !== this.hass.language ||
        oldHass.themes?.darkMode !== this.hass.themes?.darkMode
      ) {
        return true;
      }
      return false;
    }

    return true;
  }

  protected updated(changedProps: PropertyValues): void {
    if (this._config && this.hass) {
      this._prevEntity = this.hass.states[this._config.entity];
      this._prevExtraSig = (this._config.entities ?? [])
        .map((id) => `${id}:${this.hass?.states[id]?.state ?? ''}`)
        .join('|');
    }

    if (this._stageEl && this._ro) {
      this._ro.observe(this._stageEl);
    }

    if (this._config?.chart_style !== 'line' && this.hass && this._config?.entity) {
      const queryKey = `${this._config.entity}|${this._config.aggregation ?? 'auto'}|${this._range}|${this._offset}`;
      if (queryKey !== this._lastQueryKey) {
        this._lastQueryKey = queryKey;
        void this._loadBarWindow(this._range, this._offset);
      }
    }

    if (
      this._pendingAnimDir !== 0 &&
      this._incomingEl &&
      (changedProps.has('_values') || changedProps.has('_prevSlide') || changedProps.has('_spec'))
    ) {
      const dir = this._pendingAnimDir;
      this._pendingAnimDir = 0;
      this._runCarouselSlide(dir);
    }
  }

  private get _entity(): HassEntity | undefined {
    return this._config?.entity ? this.hass?.states[this._config.entity] : undefined;
  }

  private _getEffectiveMode(entity: HassEntity | undefined): {
    agg: EffectiveAggregation;
    isAdditive: boolean;
    isDuration: boolean;
    unit: string;
  } {
    const unit = String(entity?.attributes.unit_of_measurement ?? '').trim();
    const isDuration = isDurationSensor(entity, unit);
    const configured = this._config?.aggregation ?? 'auto';
    const domain = (this._config?.entity ?? '').split('.')[0];
    const stateClass = String(entity?.attributes.state_class ?? '').toLowerCase();
    const dc = String(entity?.attributes.device_class ?? '').toLowerCase();

    if (configured === 'sum') {
      return { agg: 'sum', isAdditive: true, isDuration, unit };
    }
    if (configured === 'max') {
      return { agg: 'max', isAdditive: isDuration, isDuration, unit };
    }
    if (configured === 'avg') {
      return { agg: 'avg', isAdditive: false, isDuration, unit };
    }

    // Auto-detect
    if (domain === 'counter' || stateClass === 'total_increasing' || stateClass === 'total') {
      return { agg: 'sum', isAdditive: true, isDuration, unit };
    }
    if (dc === 'duration' || isDuration) {
      return { agg: 'max', isAdditive: true, isDuration: true, unit };
    }
    return { agg: 'avg', isAdditive: false, isDuration: false, unit };
  }

  private _cacheKey(range: BarHistoryRange, offset: number): string {
    return `${this._config?.entity ?? ''}|${this._config?.aggregation ?? 'auto'}|${range}|${offset}`;
  }

  private _captureCurrentSlide(): SlideSnapshot | undefined {
    if (!this._spec) return undefined;
    const { isAdditive, isDuration, unit } = this._getEffectiveMode(this._entity);
    return {
      spec: this._spec,
      values: [...this._values],
      isDuration,
      isAdditive,
      unit,
    };
  }

  private _navigate(nextRange: BarHistoryRange, nextOffset: number, dir: -1 | 1): void {
    const clampedOffset = Math.min(0, nextOffset);
    if (nextRange === this._range && clampedOffset === this._offset) return;

    triggerHaptic('selection');
    this._scrubIdx = null;
    this._cancelSlideAnims();
    this._prevSlide = this._captureCurrentSlide();

    const nextKey = this._cacheKey(nextRange, clampedOffset);
    const cached = this._cache.get(nextKey);

    this._range = nextRange;
    this._offset = clampedOffset;

    if (cached) {
      // Instant synchronous swap for 0ms silky carousel transition
      this._spec = buildBarWindowSpec(nextRange, clampedOffset, this.hass);
      this._values = [...cached];
      this._setLoading(false);
      this._lastQueryKey = nextKey;
      this._pendingAnimDir = dir;
    } else {
      this._pendingAnimDir = dir;
    }
  }

  private _setRange(next: BarHistoryRange): void {
    if (this._range === next) return;
    const dir: -1 | 1 = next === 'M' ? 1 : -1;
    this._navigate(next, 0, dir);
  }

  private _stepOffset(delta: -1 | 1): void {
    const next = Math.min(0, this._offset + delta);
    if (next === this._offset) return;
    this._navigate(this._range, next, delta);
  }

  private _resetToPresent(): void {
    if (this._offset === 0) return;
    this._navigate(this._range, 0, 1);
  }

  private _cancelSlideAnims(): void {
    if (this._animTimer !== null) {
      window.clearTimeout(this._animTimer);
      this._animTimer = null;
    }
    this._outgoingAnim?.cancel();
    this._incomingAnim?.cancel();
    this._outgoingAnim = undefined;
    this._incomingAnim = undefined;
  }

  private _runCarouselSlide(dir: -1 | 1): void {
    this._cancelSlideAnims();
    const outEl = this._outgoingEl;
    const inEl = this._incomingEl;
    if (!inEl || typeof inEl.animate !== 'function') {
      this._prevSlide = undefined;
      return;
    }

    const easing = 'cubic-bezier(0.2, 0, 0, 1)';
    const duration = 280;
    const shift = 36;

    if (outEl && typeof outEl.animate === 'function') {
      this._outgoingAnim = outEl.animate(
        [
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
          { transform: `translate3d(${-dir * shift}%, 0, 0)`, opacity: 0 },
        ],
        { duration, easing, fill: 'forwards' },
      );
    }

    this._incomingAnim = inEl.animate(
      [
        { transform: `translate3d(${dir * shift}%, 0, 0)`, opacity: 0 },
        { transform: 'translate3d(0, 0, 0)', opacity: 1 },
      ],
      { duration, easing, fill: 'both' },
    );

    const finish = () => {
      this._prevSlide = undefined;
      this._outgoingAnim = undefined;
      this._incomingAnim = undefined;
      if (this._animTimer !== null) {
        window.clearTimeout(this._animTimer);
        this._animTimer = null;
      }
    };

    this._incomingAnim.onfinish = finish;
    this._animTimer = window.setTimeout(finish, duration + 40);
  }

  private async _fetchDailyBuckets(
    entityId: string,
    spec: BarWindowSpec,
    mode: EffectiveAggregation,
    isDuration: boolean,
    isAdditive: boolean,
    unit: string,
  ): Promise<Array<number | null>> {
    const nowMs = Date.now();
    const n = spec.bucketStarts.length;
    if (!this.hass || spec.start > nowMs) {
      return Array.from({ length: n }, () => null);
    }

    const startIso = new Date(spec.start).toISOString();
    const endIso = new Date(Math.min(spec.end, nowMs)).toISOString();
    let values: Array<number | null> | null = null;

    if (typeof this.hass.callWS === 'function') {
      try {
        const useHourly = mode === 'max' || (isDuration && mode === 'sum');
        const res = await this.hass.callWS<Record<string, StatRow[]>>({
          type: 'recorder/statistics_during_period',
          start_time: startIso,
          end_time: endIso,
          statistic_ids: [entityId],
          period: useHourly ? 'hour' : 'day',
          types: ['mean', 'max', 'sum', 'state', 'change'],
        });
        const rows = res?.[entityId];
        if (Array.isArray(rows) && rows.length > 0) {
          const hasCumulativeSum =
            mode === 'sum' && rows.some((r) => r.change != null || r.sum != null);
          values =
            useHourly && !hasCumulativeSum
              ? this._bucketHourlyMaxRows(rows, spec, isDuration, isAdditive, unit, nowMs, entityId)
              : this._bucketStatRows(rows, spec, mode, isDuration, isAdditive, unit, nowMs);
        }
      } catch {
        // fallback below
      }
    }

    if (!values && (spec.offset === 0 || spec.range === 'W')) {
      const raw = await this._fetchRawHistory(entityId, startIso, endIso);
      if (raw.length > 0) {
        values = this._bucketRawRows(raw, spec, mode, isDuration, isAdditive, unit, nowMs);
      }
    }

    if (!values) {
      values = spec.bucketStarts.map((bs) => {
        if (bs > nowMs) return null;
        return isAdditive ? 0 : null;
      });
    }

    return values;
  }

  private async _fetchRawHistory(
    entityId: string,
    startIso: string,
    endIso: string,
  ): Promise<RawHistoryRow[]> {
    if (!this.hass) return [];
    if (typeof this.hass.callWS === 'function') {
      try {
        const res = await this.hass.callWS<Record<string, RawHistoryRow[]>>({
          type: 'history/history_during_period',
          start_time: startIso,
          end_time: endIso,
          entity_ids: [entityId],
          minimal_response: true,
          no_attributes: true,
          significant_changes_only: false,
        });
        const list = res?.[entityId];
        if (Array.isArray(list)) return list;
      } catch {
        // ignore
      }
    }
    if (typeof this.hass.callApi === 'function') {
      try {
        const res = await this.hass.callApi<RawHistoryRow[][]>(
          'GET',
          `history/period/${startIso}?end_time=${encodeURIComponent(endIso)}&filter_entity_id=${encodeURIComponent(entityId)}&minimal_response&no_attributes`,
        );
        if (Array.isArray(res) && Array.isArray(res[0])) return res[0];
      } catch {
        // ignore
      }
    }
    return [];
  }

  /**
   * Aggregates hourly recorder statistics into daily maxima while filtering out
   * Home Assistant's midnight-reset carryover spike (`00:00–01:00` holding
   * yesterday's final value for a few ms before a `history_stats` sensor resets
   * to 0), and merges the live entity state into today's bucket.
   */
  private _bucketHourlyMaxRows(
    rows: StatRow[],
    spec: BarWindowSpec,
    isDuration: boolean,
    isAdditive: boolean,
    unit: string,
    nowMs: number,
    entityId: string,
  ): Array<number | null> {
    const n = spec.bucketStarts.length;
    const perDay: Array<number | null> = Array.from({ length: n }, () => null);

    for (const row of rows) {
      const t = typeof row.start === 'number' ? row.start : Date.parse(String(row.start));
      if (!Number.isFinite(t) || t < spec.start || t >= spec.end || t > nowMs) continue;

      const rawMax = row.max ?? row.state ?? row.mean;
      if (rawMax === null || rawMax === undefined || !Number.isFinite(Number(rawMax))) continue;

      const normMax = isDuration ? normalizeDurationToMinutes(Number(rawMax), unit) : Number(rawMax);
      const rawMean = row.mean;
      const normMean =
        rawMean !== null && rawMean !== undefined && Number.isFinite(Number(rawMean))
          ? isDuration
            ? normalizeDurationToMinutes(Number(rawMean), unit)
            : Number(rawMean)
          : null;

      // Filter out 00:00–01:00 midnight-reset carryover from the previous day
      const localHour = new Date(t).getHours();
      if (localHour === 0) {
        if (
          isDuration &&
          (normMax > 62 || (normMean !== null && normMax > normMean * 3 && normMean < 60))
        ) {
          continue;
        }
        if (!isDuration && normMean !== null && normMax > 0 && normMax > normMean * 3) {
          continue;
        }
      }

      for (let i = 0; i < n; i++) {
        if (t >= spec.bucketStarts[i] && t < spec.bucketEnds[i]) {
          perDay[i] = perDay[i] === null ? normMax : Math.max(perDay[i]!, normMax);
          break;
        }
      }
    }

    // Merge live state into today's bucket so the current in-progress hour shows immediately
    const liveRaw = Number(this.hass?.states[entityId]?.state);
    if (Number.isFinite(liveRaw) && liveRaw >= 0) {
      const liveNorm = isDuration ? normalizeDurationToMinutes(liveRaw, unit) : liveRaw;
      for (let i = 0; i < n; i++) {
        if (spec.bucketStarts[i] <= nowMs && nowMs < spec.bucketEnds[i]) {
          perDay[i] = perDay[i] === null ? liveNorm : Math.max(perDay[i]!, liveNorm);
          break;
        }
      }
    }

    return spec.bucketStarts.map((bs, i) => {
      if (bs > nowMs) return null;
      if (perDay[i] !== null) return perDay[i];
      return isAdditive ? 0 : null;
    });
  }

  private _bucketStatRows(
    rows: StatRow[],
    spec: BarWindowSpec,
    mode: EffectiveAggregation,
    isDuration: boolean,
    isAdditive: boolean,
    unit: string,
    nowMs: number,
  ): Array<number | null> {
    const n = spec.bucketStarts.length;
    const perDay: Array<number | null> = Array.from({ length: n }, () => null);
    let prevSum: number | null = null;

    for (const row of rows) {
      const t = typeof row.start === 'number' ? row.start : Date.parse(String(row.start));
      if (!Number.isFinite(t)) continue;

      let chosen: number | null = null;
      if (mode === 'sum') {
        if (row.change !== null && row.change !== undefined && Number.isFinite(Number(row.change))) {
          chosen = Math.max(0, Number(row.change));
        } else if (row.sum !== null && row.sum !== undefined && Number.isFinite(Number(row.sum))) {
          const curSum = Number(row.sum);
          if (prevSum !== null) {
            chosen = Math.max(0, curSum - prevSum);
          }
          prevSum = curSum;
        } else {
          const fb = row.state ?? row.max ?? row.mean;
          if (fb !== null && fb !== undefined && Number.isFinite(Number(fb))) {
            chosen = Math.max(0, Number(fb));
          }
        }
      } else if (mode === 'max') {
        const v = row.max ?? row.state ?? row.mean;
        if (v !== null && v !== undefined && Number.isFinite(Number(v))) {
          chosen = Number(v);
        }
      } else {
        const v = row.mean ?? row.state ?? row.max;
        if (v !== null && v !== undefined && Number.isFinite(Number(v))) {
          chosen = Number(v);
        }
      }

      if (row.sum !== null && row.sum !== undefined && Number.isFinite(Number(row.sum))) {
        prevSum = Number(row.sum);
      }

      if (chosen === null || t < spec.start || t >= spec.end || t > nowMs) continue;

      const normalized = isDuration ? normalizeDurationToMinutes(chosen, unit) : chosen;
      for (let i = 0; i < n; i++) {
        if (t >= spec.bucketStarts[i] && t < spec.bucketEnds[i]) {
          perDay[i] = isAdditive
            ? (perDay[i] ?? 0) + Math.max(0, normalized)
            : normalized;
          break;
        }
      }
    }

    return spec.bucketStarts.map((bs, i) => {
      if (bs > nowMs) return null;
      if (perDay[i] !== null) return perDay[i];
      return isAdditive ? 0 : null;
    });
  }

  private _bucketRawRows(
    rows: RawHistoryRow[],
    spec: BarWindowSpec,
    mode: EffectiveAggregation,
    isDuration: boolean,
    isAdditive: boolean,
    unit: string,
    nowMs: number,
  ): Array<number | null> {
    const n = spec.bucketStarts.length;
    const perDayRaw: number[][] = Array.from({ length: n }, () => []);

    for (const item of rows) {
      const num = Number(item.s ?? item.state);
      if (!Number.isFinite(num)) continue;
      const t =
        typeof item.lu === 'number'
          ? item.lu * 1000
          : item.last_updated
            ? Date.parse(item.last_updated)
            : NaN;
      if (!Number.isFinite(t) || t < spec.start || t >= spec.end || t > nowMs) continue;

      const normalized = isDuration ? normalizeDurationToMinutes(num, unit) : num;
      for (let i = 0; i < n; i++) {
        if (t >= spec.bucketStarts[i] && t < spec.bucketEnds[i]) {
          perDayRaw[i].push(normalized);
          break;
        }
      }
    }

    return spec.bucketStarts.map((bs, i) => {
      if (bs > nowMs) return null;
      const arr = perDayRaw[i];
      if (arr.length === 0) return isAdditive ? 0 : null;
      if (mode === 'sum') {
        let delta = 0;
        for (let k = 1; k < arr.length; k++) {
          const d = arr[k] - arr[k - 1];
          delta += d >= 0 ? d : arr[k];
        }
        return Math.max(0, delta || arr[arr.length - 1]);
      }
      if (mode === 'max') {
        return Math.max(...arr);
      }
      return arr.reduce((a, b) => a + b, 0) / arr.length;
    });
  }

  private _setLoading(active: boolean): void {
    this._loading = active;
    if (this._loadingDelayTimer !== null) {
      window.clearTimeout(this._loadingDelayTimer);
      this._loadingDelayTimer = null;
    }
    if (!active) {
      this._showLoading = false;
      return;
    }
    this._loadingDelayTimer = window.setTimeout(() => {
      this._loadingDelayTimer = null;
      if (this._loading) this._showLoading = true;
    }, 220);
  }

  private async _loadBarWindow(range: BarHistoryRange, offset: number): Promise<void> {
    if (!this.hass || !this._config?.entity) return;

    const key = this._cacheKey(range, offset);
    const seq = ++this._fetchSeq;
    const spec = buildBarWindowSpec(range, offset, this.hass);
    const { agg, isAdditive, isDuration, unit } = this._getEffectiveMode(this._entity);

    this._spec = spec;
    this._setLoading(true);

    try {
      const values = await this._fetchDailyBuckets(
        this._config.entity,
        spec,
        agg,
        isDuration,
        isAdditive,
        unit,
      );
      if (seq !== this._fetchSeq) return;
      this._cache.set(key, values);
      this._values = values;
      this._setLoading(false);

      // Silent prefetch of adjacent previous window for zero-latency swiping
      const prevKey = this._cacheKey(range, offset - 1);
      if (!this._cache.has(prevKey)) {
        const prevSpec = buildBarWindowSpec(range, offset - 1, this.hass);
        void this._fetchDailyBuckets(
          this._config.entity,
          prevSpec,
          agg,
          isDuration,
          isAdditive,
          unit,
        ).then((pv) => {
          this._cache.set(prevKey, pv);
        });
      }
    } catch {
      if (seq !== this._fetchSeq) return;
      this._values = spec.bucketStarts.map(() => null);
      this._setLoading(false);
    }
  }

  /* =========================================================================
     VERTICAL SNAPPING SCRUBBER ON CHART STAGE (touch-action: pan-y)
     ========================================================================= */
  private _snapIndexFromClientX(clientX: number): number | null {
    if (!this._stageEl || !this._spec) return null;
    const rect = this._stageEl.getBoundingClientRect();
    if (rect.width <= 0) return null;

    const W = Math.max(240, this._plotWidth);
    const padL = 6;
    const padR = 46;
    const plotW = Math.max(120, W - padL - padR);
    const n = Math.max(1, this._spec.bucketStarts.length);
    const slotW = plotW / n;

    const relSvgX = ((clientX - rect.left) / rect.width) * W;
    let bestIdx: number | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < this._values.length; i++) {
      const v = this._values[i];
      if (v === null || v <= 0) continue;
      const cx = padL + (i + 0.5) * slotW;
      const dist = Math.abs(relSvgX - cx);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private _onStagePointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this._scrubPointerId = e.pointerId;
    this._scrubStartX = e.clientX;
    this._scrubStartY = e.clientY;
    this._scrubActive = false;

    const snapped = this._snapIndexFromClientX(e.clientX);
    if (snapped !== null) {
      if (snapped !== this._scrubIdx) {
        triggerHaptic('selection', { throttleMs: 40 });
      }
      this._scrubIdx = snapped;
    }
  }

  private _onStagePointerMove(e: PointerEvent): void {
    if (this._scrubPointerId !== e.pointerId) return;
    const dx = e.clientX - this._scrubStartX;
    const dy = e.clientY - this._scrubStartY;

    if (!this._scrubActive) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.4) {
        this._scrubPointerId = null;
        return;
      }
      if (Math.abs(dx) > 6 && Math.abs(dx) >= Math.abs(dy)) {
        this._scrubActive = true;
        this._stageEl?.setPointerCapture?.(e.pointerId);
      }
    }

    if (this._scrubActive || e.pointerType === 'mouse') {
      const snapped = this._snapIndexFromClientX(e.clientX);
      if (snapped !== null && snapped !== this._scrubIdx) {
        triggerHaptic('selection', { throttleMs: 40 });
        this._scrubIdx = snapped;
      }
    }
  }

  private _onStagePointerEnd(e: PointerEvent): void {
    if (this._scrubPointerId !== e.pointerId) return;
    if (this._stageEl?.hasPointerCapture?.(e.pointerId)) {
      this._stageEl.releasePointerCapture(e.pointerId);
    }
    this._scrubPointerId = null;
    this._scrubActive = false;
  }

  private _formatScrubDate(tsMs: number): string {
    const it = isItalian(this.hass);
    const locale = it ? 'it-IT' : 'en-US';
    const dt = new Date(tsMs);
    const now = new Date();
    const startOfDay = (d: Date) =>
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startOfDay(now) - startOfDay(dt)) / 86400000);
    if (diffDays === 0) return it ? 'Oggi' : 'Today';
    if (diffDays === 1) return it ? 'Ieri' : 'Yesterday';
    const raw = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(dt);
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
  }

  /* =========================================================================
     SUMMARY STATS & SVG LAYER RENDERING
     ========================================================================= */
  private _computeWindowSummary(
    spec: BarWindowSpec,
    values: Array<number | null>,
    isDuration: boolean,
    isAdditive: boolean,
    unit: string,
  ): {
    heroText: string;
    heroLabel: string;
    subtitleText: string;
    hasPositiveBars: boolean;
    maxBarVal: number;
  } {
    const it = isItalian(this.hass);
    const nowMs = Date.now();
    const customLabel = this._config?.metric_label?.trim();
    const { agg } = this._getEffectiveMode(this._entity);

    if (isAdditive) {
      let total = 0;
      let maxVal = 0;
      let elapsedDays = 0;

      for (let i = 0; i < spec.bucketStarts.length; i++) {
        if (spec.bucketStarts[i] <= nowMs) {
          elapsedDays++;
        }
        const v = values[i];
        if (v !== null && v > 0) {
          total += v;
          if (v > maxVal) maxVal = v;
        }
      }

      const denom = Math.max(1, elapsedDays);
      const avgPerDay = total / denom;
      const hasPositiveBars = maxVal > 0;

      const heroText = isDuration
        ? formatHeroDuration(total)
        : formatNumericWithUnit(total, unit, this.hass);
      const heroLabel = customLabel || (it ? 'totale' : 'total');

      let subtitleText: string;
      if (!hasPositiveBars) {
        subtitleText = it
          ? 'Nessun dato registrato in questo periodo'
          : 'No data tracked in this period';
      } else {
        const avgStr = isDuration
          ? formatSubtitleDuration(avgPerDay, it)
          : formatNumericWithUnit(avgPerDay, unit, this.hass);
        if (spec.offset === 0) {
          subtitleText = it
            ? `Media di ${avgStr} al giorno negli ultimi ${spec.range === 'M' ? '30 giorni' : '7 giorni'}`
            : `Average of ${avgStr} per day in the last ${spec.range === 'M' ? '30 days' : '7 days'}`;
        } else {
          subtitleText = it
            ? `Media di ${avgStr} al giorno in questo periodo`
            : `Average of ${avgStr} per day in this period`;
        }
      }

      return { heroText, heroLabel, subtitleText, hasPositiveBars, maxBarVal: maxVal };
    }

    // Intensive measurement (mean / max)
    const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
    if (valid.length === 0) {
      return {
        heroText: it ? 'Nessun dato' : 'No data',
        heroLabel: customLabel || '',
        subtitleText: it
          ? 'Nessun dato registrato in questo periodo'
          : 'No data tracked in this period',
        hasPositiveBars: false,
        maxBarVal: 0,
      };
    }

    const avg = valid.reduce((a, b) => a + b, 0) / valid.length;
    const minVal = Math.min(...valid);
    const maxVal = Math.max(...valid);
    const hasPositiveBars = maxVal > 0;

    const isPeak = agg === 'max';
    const heroNum = isPeak ? maxVal : avg;
    const heroText = isDuration
      ? formatHeroDuration(heroNum)
      : formatNumericWithUnit(heroNum, unit, this.hass);
    const heroLabel =
      customLabel ||
      (isPeak ? (it ? 'picco (max)' : 'peak (max)') : it ? 'al giorno (media)' : 'per day (avg)');
    const minStr = isDuration
      ? formatHeroDuration(minVal)
      : formatNumericWithUnit(minVal, unit, this.hass);
    const maxStr = isDuration
      ? formatHeroDuration(maxVal)
      : formatNumericWithUnit(maxVal, unit, this.hass);
    const subtitleText = it
      ? `Escursione da ${minStr} a ${maxStr} nel periodo`
      : `Range from ${minStr} to ${maxStr} in this period`;

    return { heroText, heroLabel, subtitleText, hasPositiveBars, maxBarVal: maxVal };
  }

  private _renderCapsuleSvg(slide: SlideSnapshot, interactive: boolean) {
    const { spec, values, isDuration, unit } = slide;
    const isCompact = Boolean(this._config?.compact);
    const n = Math.max(1, spec.bucketStarts.length);
    const W = Math.max(240, this._plotWidth);
    const H = isCompact ? 152 : 228;
    const padL = 6;
    const padR = 46;
    const padT = isCompact ? 14 : 18;
    const dotY = H - (isCompact ? 20 : 22);
    const xLabelY = H - 4;
    const barBottomY = dotY - (isCompact ? 6 : 7);
    const plotW = Math.max(120, W - padL - padR);
    const plotH = Math.max(48, barBottomY - padT);
    const slotW = plotW / n;

    const barW =
      spec.range === 'W'
        ? Math.max(18, Math.min(28, slotW * 0.54))
        : Math.max(5, Math.min(8, slotW * 0.62));
    const rx = barW / 2;

    const positiveVals = values.filter((v): v is number => v !== null && v > 0);
    const hasPositive = positiveVals.length > 0;
    const rawMax = hasPositive ? Math.max(...positiveVals) : 0;
    const yMax = rawMax > 0 ? Math.max(rawMax * 1.08, isDuration ? Math.ceil(rawMax) : rawMax) : 1;

    const yTicks = hasPositive
      ? [0, 1, 2, 3].map((i) => {
          const ratio = i / 3;
          const val = ratio * yMax;
          return {
            y: barBottomY - ratio * plotH,
            label: formatYTick(val, isDuration, unit, this.hass),
          };
        })
      : [];

    const xCenter = (i: number) => padL + (i + 0.5) * slotW;
    const scrubIdx = interactive ? this._scrubIdx : null;
    const hasScrubPoint =
      scrubIdx !== null &&
      scrubIdx >= 0 &&
      scrubIdx < values.length &&
      values[scrubIdx] !== null &&
      (values[scrubIdx] as number) > 0;

    return svg`
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label=${spec.periodLabel}>
        <!-- Top max horizontal reference line while scrubbing -->
        ${hasScrubPoint && hasPositive
          ? svg`
              <line
                x1=${padL}
                y1=${padT}
                x2=${Math.max(padL + 40, W - padR - 4)}
                y2=${padT}
                class="scrubber-top-line"
              />
            `
          : nothing}

        <!-- Minimal right-aligned Y-axis labels (completely hidden when no data) -->
        ${yTicks.map(
          (tick) => svg`
            <text
              x=${W - 2}
              y=${(tick.y + 4).toFixed(1)}
              text-anchor="end"
              class="y-tick-label"
            >${tick.label}</text>
          `,
        )}

        <!-- X-axis scan dots & day labels -->
        ${spec.bucketStarts.map((_, idx) => {
          const cx = xCenter(idx);
          return svg`<circle cx=${cx.toFixed(1)} cy=${dotY} r="1.35" class="x-scan-dot" />`;
        })}

        ${spec.xLabels.map((lbl) => {
          const tx = xCenter(lbl.index);
          return svg`
            <text
              x=${tx.toFixed(1)}
              y=${xLabelY}
              text-anchor="middle"
              class="x-tick-label"
            >${lbl.text}</text>
          `;
        })}

        <!-- Floating Vertical Capsule Bars (Stadium ends) -->
        ${values.map((val, idx) => {
          if (val === null || val <= 0) return nothing;
          const cx = xCenter(idx);
          const scaledH = (val / yMax) * plotH;
          const barH = Math.max(barW, Math.min(plotH, scaledH));
          const yTop = barBottomY - barH;
          const isScrubbed = hasScrubPoint && scrubIdx === idx;

          return svg`
            <g class="bar-group ${isScrubbed ? 'is-hovered' : ''}">
              <rect
                class="capsule-bar"
                x=${(cx - barW / 2).toFixed(2)}
                y=${yTop.toFixed(2)}
                width=${barW.toFixed(2)}
                height=${barH.toFixed(2)}
                rx=${rx.toFixed(2)}
                ry=${rx.toFixed(2)}
                style="transform-origin: ${cx.toFixed(1)}px ${barBottomY}px;"
              />
            </g>
          `;
        })}

        <!-- Native Vertical Snap Scrubber + Hollow Anchor Circle -->
        ${hasScrubPoint && scrubIdx !== null
          ? (() => {
              const v = values[scrubIdx] as number;
              const cx = xCenter(scrubIdx);
              const scaledH = (v / yMax) * plotH;
              const barH = Math.max(barW, Math.min(plotH, scaledH));
              const yTop = Math.max(padT + 2, barBottomY - barH);
              return svg`
                <g class="scrubber-group" pointer-events="none">
                  <line
                    x1=${cx.toFixed(2)}
                    y1=${padT}
                    x2=${cx.toFixed(2)}
                    y2=${yTop.toFixed(2)}
                    class="scrubber-line"
                  />
                  <circle
                    cx=${cx.toFixed(2)}
                    cy=${yTop.toFixed(2)}
                    r="4.5"
                    class="scrubber-anchor"
                  />
                </g>
              `;
            })()
          : nothing}
      </svg>
    `;
  }

  private _renderBarMode() {
    const it = isItalian(this.hass);
    const entity = this._entity;
    const { isAdditive, isDuration, unit } = this._getEffectiveMode(entity);
    const spec = this._spec ?? buildBarWindowSpec(this._range, this._offset, this.hass);
    const summary = this._computeWindowSummary(spec, this._values, isDuration, isAdditive, unit);
    const isDark = this.hass?.themes?.darkMode !== false;

    const colorInput = this._config?.accent_color ?? this._config?.bar_color;
    const themePal = colorInput ? buildM3BadgeTonalPalette(colorInput, isDark) : null;

    const tabAccent = themePal?.accent ?? (isDark ? '#97D0F9' : '#BFE4FF');
    const tabOnAccent = themePal?.onAccent ?? '#003351';
    const barColor = themePal?.accent ?? (isDark ? '#2CE0D0' : '#00BFA5');

    const activeSlide: SlideSnapshot = {
      spec,
      values: this._values,
      isDuration,
      isAdditive,
      unit,
    };

    const weekLabel = it ? 'Settimana' : 'Week';
    const monthLabel = it ? 'Mese' : 'Month';
    const entityTitle = resolveEntityName(
      this.hass,
      entity,
      this._config?.name,
      this._config?.entity,
    );

    const scrubVal =
      this._scrubIdx !== null && this._scrubIdx >= 0 && this._scrubIdx < this._values.length
        ? this._values[this._scrubIdx]
        : null;
    const isScrubbing = scrubVal !== null && scrubVal > 0 && this._scrubIdx !== null;

    return html`
      <div
        class="history-root"
        style="--history-tab-accent: ${tabAccent}; --history-tab-on-accent: ${tabOnAccent}; --history-bar-color: ${barColor};"
      >
        <!-- 1. Top M3 Expressive Connected Button Group (Week | Month) -->
        <div
          class="dual-tabs m3e-connected-group"
          role="tablist"
          aria-label=${it ? 'Intervallo temporale' : 'Time range'}
        >
          ${(['W', 'M'] as const).map((r) => {
            const selected = this._range === r;
            const label = r === 'W' ? weekLabel : monthLabel;
            return html`
              <button
                type="button"
                role="tab"
                class="dual-tab m3e-connected-btn ${selected ? 'is-selected' : ''}"
                aria-selected=${String(selected)}
                @pointerdown=${m3ePress}
                @click=${() => this._setRange(r)}
              >
                <span class="dual-tab-label">${label}</span>
              </button>
            `;
          })}
        </div>

        <!-- 2. Contextual Header (title stays visible; right controls swap to × while scrubbing) -->
        <div class="header-block">
          <div class="period-row">
            <span class="period-title">
              ${this._offset === 0
                ? entityTitle
                : html`${entityTitle}<span class="period-suffix"> · ${spec.periodLabel}</span>`}
            </span>
            <div class="nav-controls">
              ${isScrubbing
                ? html`
                    <button
                      type="button"
                      class="nav-circle"
                      aria-label=${it ? 'Chiudi selezione' : 'Clear selection'}
                      @click=${() => {
                        triggerHaptic('selection', { throttleMs: 40 });
                        this._scrubIdx = null;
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
                      class="nav-circle"
                      aria-label=${it ? 'Periodo precedente' : 'Previous period'}
                      @click=${() => this._stepOffset(-1)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="currentColor" d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12l4.58-4.59Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="nav-circle"
                      ?disabled=${this._offset === 0}
                      aria-label=${it ? 'Periodo successivo' : 'Next period'}
                      @click=${() => this._stepOffset(1)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="currentColor" d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6-6-6Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="nav-circle ${this._offset < 0 ? 'is-highlighted' : ''}"
                      ?disabled=${this._offset === 0}
                      aria-label=${it ? 'Torna al presente' : 'Jump to present'}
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

          ${isScrubbing
            ? html`
                <div class="hero-row">
                  ${isDuration
                    ? html`<span class="hero-val">${formatHeroDuration(scrubVal)}</span>`
                    : html`
                        <span class="hero-val">${formatSmartNumber(scrubVal, this.hass)}</span>
                        ${unit ? html`<span class="hero-lbl">${unit}</span>` : nothing}
                      `}
                </div>

                <div class="hero-subtitle">
                  ${this._formatScrubDate(spec.bucketStarts[this._scrubIdx as number])}
                </div>
              `
            : html`
                <div class="hero-row">
                  <span class="hero-val">${summary.heroText}</span>
                  ${summary.heroLabel
                    ? html`<span class="hero-lbl">${summary.heroLabel}</span>`
                    : nothing}
                </div>

                <div class="hero-subtitle">${summary.subtitleText}</div>
              `}
        </div>

        <!-- 3. Dual-Layer Carousel Capsule Bar Chart -->
        <div
          class="chart-stage ${this._showLoading && !this._prevSlide ? 'is-loading' : ''}"
          @pointerdown=${this._onStagePointerDown}
          @pointermove=${this._onStagePointerMove}
          @pointerup=${this._onStagePointerEnd}
          @pointercancel=${this._onStagePointerEnd}
        >
          ${this._prevSlide
            ? html`<div class="chart-layer outgoing">${this._renderCapsuleSvg(this._prevSlide, false)}</div>`
            : nothing}
          <div class="chart-layer incoming">${this._renderCapsuleSvg(activeSlide, true)}</div>
          ${this._showLoading && !this._prevSlide
            ? html`
                <div class="chart-loading-overlay" aria-hidden="true">
                  <m3e-loading-indicator size="38" variant="contained"></m3e-loading-indicator>
                </div>
              `
            : nothing}
        </div>
      </div>
    `;
  }

  private _renderLineMode() {
    const primary = this._config?.entity;
    if (!primary || !this.hass) return nothing;

    const ent = this.hass.states[primary];
    const ids: string[] = [];

    const rawGroup = ent?.attributes.entity_id;
    if (Array.isArray(rawGroup) && rawGroup.length > 0) {
      for (const m of rawGroup) {
        if (typeof m === 'string' && this.hass.states[m] && !ids.includes(m)) {
          ids.push(m);
        }
      }
    }
    if (ids.length === 0) ids.push(primary);

    for (const extra of this._config?.entities ?? []) {
      if (extra && !ids.includes(extra)) ids.push(extra);
    }

    const firstEnt = this.hass.states[ids[0]] ?? ent;
    const metricKind = inferHistoryMetricKind(firstEnt);
    const unit = String(firstEnt?.attributes.unit_of_measurement ?? '').trim();

    const colorInput = this._config?.accent_color ?? this._config?.bar_color;
    const entityTitle = resolveEntityName(this.hass, ent, this._config?.name, primary);

    return html`
      <m3e-history-chart
        .hass=${this.hass}
        .entityIds=${ids}
        .metricKind=${metricKind}
        .unit=${unit}
        .customColor=${colorInput}
        .headerTitle=${entityTitle}
        .compact=${Boolean(this._config?.compact)}
        .genericLabels=${true}
        .metricLabel=${this._config?.metric_label ?? ''}
        .collapsibleLegend=${Boolean(this._config?.collapsible_legend)}
      ></m3e-history-chart>
    `;
  }

  private _effectiveChartStyle(): 'bar' | 'line' | 'battery' {
    const explicit = this._config?.chart_style;
    if (explicit === 'bar' || explicit === 'line' || explicit === 'battery') {
      return explicit;
    }
    const ent = this._config?.entity ? this.hass?.states[this._config.entity] : undefined;
    if (String(ent?.attributes.device_class ?? '').toLowerCase() === 'battery') {
      return 'battery';
    }
    return 'bar';
  }

  private _renderBatteryMode() {
    if (!this.hass || !this._config?.entity) return nothing;
    const primary = this._config.entity;
    const ent = this.hass.states[primary];
    const entityTitle = resolveEntityName(this.hass, ent, this._config?.name, primary);
    return html`
      <m3e-battery-chart
        .hass=${this.hass}
        .entityId=${primary}
        .headerTitle=${entityTitle}
        .compact=${Boolean(this._config?.compact)}
        .showHeader=${true}
        .showLegend=${true}
      ></m3e-battery-chart>
    `;
  }

  protected render() {
    if (!this._config) return nothing;
    const style = this._effectiveChartStyle();
    if (style === 'battery' && this._config.show_battery_chart === false) return nothing;
    if (style !== 'battery' && this._config.show_env_charts === false) return nothing;
    return html`
      <ha-card
        class="history-card ${this._config.transparent ? 'is-transparent' : ''} ${this._config.compact ? 'is-compact' : ''}"
      >
        ${style === 'battery'
          ? this._renderBatteryMode()
          : style === 'line'
            ? this._renderLineMode()
            : this._renderBarMode()}
      </ha-card>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      /* Strictly preserve M3Y --ha-card-* tokens unless user explicitly opts into transparent */
      .history-card {
        padding: 18px 18px 16px;
        display: flex;
        flex-direction: column;
      }

      ha-card.history-card.is-transparent {
        --ha-card-background: transparent;
        --ha-card-box-shadow: none;
        --ha-card-border-width: 0px;
        --ha-card-border-color: transparent;
        --scrubber-anchor-fill: var(--md-sys-color-background, var(--primary-background-color, #111315));
        background: transparent;
        box-shadow: none;
        border-width: 0;
        border-color: transparent;
        padding: 6px 4px 4px;
      }

      .history-root {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      /* 1. Dual Segmented Control (Week | Month) */
      .dual-tabs {
        width: 100%;
      }

      .dual-tab {
        flex: 1 1 0;
        height: 40px;
        --m3e-connected-outer-radius: 20px;
        border: 0;
        padding: 0 12px;
        background: var(--md-sys-color-surface-container-high, #23262a);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 0.9375rem;
        font-weight: 500;
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .dual-tab.is-selected {
        background: var(--history-tab-accent);
        color: var(--history-tab-on-accent);
        font-weight: 600;
      }

      .dual-tab:hover:not(.is-selected):not(.is-pressed) {
        filter: brightness(1.08);
      }

      .dual-tab-label {
        position: relative;
        z-index: 1;
        pointer-events: none;
      }

      /* 2. Contextual Header */
      .header-block {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-height: 92px;
      }

      .scrub-value-row {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-top: 2px;
      }

      .scrub-val-group {
        display: flex;
        align-items: baseline;
        gap: 4px;
      }

      .scrub-close-btn {
        width: 28px;
        height: 28px;
        border: 0;
        padding: 0;
        border-radius: 50%;
        background: var(--md-sys-color-surface-container-high, #23262a);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .scrub-close-btn:hover {
        filter: brightness(1.1);
      }

      .scrub-close-btn svg {
        width: 16px;
        height: 16px;
      }

      .scrub-date {
        font-size: 0.9375rem;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        line-height: 1.3;
      }

      .period-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .period-title {
        font-size: 1.15rem;
        font-weight: 500;
        line-height: 1.25;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .period-suffix {
        font-weight: 400;
        color: var(--md-sys-color-on-surface-variant, #c4c7c5);
      }

      .nav-controls {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .nav-circle {
        width: 36px;
        height: 36px;
        border: 0;
        padding: 0;
        border-radius: 50%;
        background: var(--md-sys-color-surface-container-high, #23262a);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          opacity 180ms ease,
          background-color 180ms ease,
          color 180ms ease,
          transform var(--m3e-spring-spatial-fast, 200ms ease);
      }

      .nav-circle:disabled {
        opacity: 0.35;
        cursor: default;
      }

      .nav-circle.is-highlighted {
        background: color-mix(
          in srgb,
          var(--history-tab-accent) 22%,
          var(--md-sys-color-surface-container-high, #23262a)
        );
        color: var(--history-tab-accent);
      }

      .nav-circle:not(:disabled):active {
        transform: scale(0.9);
      }

      .nav-circle svg {
        width: 20px;
        height: 20px;
      }

      .hero-row {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 2px;
      }

      .hero-val {
        font-size: 2.4rem;
        font-weight: 600;
        line-height: 1.08;
        letter-spacing: -0.025em;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .hero-lbl {
        font-size: 1rem;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c7c5);
      }

      .hero-subtitle {
        font-size: 0.875rem;
        line-height: 1.38;
        color: var(--md-sys-color-on-surface-variant, #c4c7c5);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      /* 3. Carousel Capsule Chart Stage */
      .chart-stage {
        position: relative;
        width: 100%;
        height: 228px;
        overflow: hidden;
        touch-action: pan-y;
        cursor: pointer;
      }

      .chart-stage.is-loading .chart-layer {
        opacity: 0.35;
      }

      .chart-loading-overlay {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        pointer-events: none;
        z-index: 2;
        --m3e-loader-container: color-mix(
          in srgb,
          var(--bar-color, #2ce0d0) 22%,
          var(--md-sys-color-surface-container-high, #262932)
        );
        --m3e-loader-color: var(--bar-color, #2ce0d0);
      }

      .chart-layer {
        width: 100%;
        height: 100%;
        will-change: transform, opacity;
        transition: opacity 180ms ease;
      }

      .chart-layer.outgoing {
        position: absolute;
        inset: 0;
        pointer-events: none;
      }

      .chart-layer.outgoing .capsule-bar {
        animation: none;
      }

      .chart-layer.incoming {
        position: relative;
      }

      .chart-svg {
        width: 100%;
        height: 100%;
        display: block;
        overflow: visible;
      }

      .y-tick-label {
        font-size: 0.75rem;
        font-weight: 500;
        fill: var(--md-sys-color-outline, #8e918f);
        font-variant-numeric: tabular-nums;
      }

      .x-scan-dot {
        fill: var(--md-sys-color-outline-variant, #5c5f5e);
      }

      .x-tick-label {
        font-size: 0.75rem;
        font-weight: 500;
        fill: var(--md-sys-color-outline, #8e918f);
        font-variant-numeric: tabular-nums;
      }

      @keyframes m3e-capsule-rise {
        from {
          transform: scaleY(0.18);
          opacity: 0.5;
        }
        to {
          transform: scaleY(1);
          opacity: 1;
        }
      }

      .bar-group {
        transition: opacity 160ms ease;
      }

      .capsule-bar {
        fill: var(--history-bar-color);
        animation: m3e-capsule-rise 360ms var(--m3e-spring-spatial-default, cubic-bezier(0.2, 0, 0, 1)) both;
        transition: filter 160ms ease;
      }

      .bar-group.is-hovered .capsule-bar {
        filter: brightness(1.08);
      }

      /* Vertical Snap Scrubber */
      .scrubber-top-line {
        stroke: var(--history-bar-color);
        stroke-width: 1.5;
        stroke-linecap: round;
      }

      .scrubber-line {
        stroke: var(--md-sys-color-on-surface, #ffffff);
        stroke-width: 1.75;
        stroke-linecap: round;
      }

      .scrubber-anchor {
        fill: var(--scrubber-anchor-fill, var(--md-sys-color-surface-container-low, var(--card-background-color, #111315)));
        stroke: var(--md-sys-color-on-surface, #ffffff);
        stroke-width: 2;
      }

      /* Compact Mode (shorter bars & tighter vertical rhythm) */
      .history-card.is-compact:not(.is-transparent) {
        padding: 14px 16px 12px;
      }

      .history-card.is-compact .history-root {
        gap: 10px;
      }

      .history-card.is-compact .header-block {
        min-height: 82px;
      }

      .history-card.is-compact .dual-tab {
        height: 36px;
      }

      .history-card.is-compact .dual-tab.is-selected {
        border-radius: 18px;
      }

      .history-card.is-compact .hero-val {
        font-size: 2rem;
      }

      .history-card.is-compact .chart-stage {
        height: 152px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-history-card': M3EHistoryCard;
  }
}
