import { LitElement, html, css, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { triggerHaptic } from '../utils/haptics';
import { styleMap } from 'lit/directives/style-map.js';
import type { HassEntity, HomeAssistant, M3ETrainCardConfig } from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import {
  openModalDialog,
  closeModalDialog,
  forceCloseDialog,
} from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import '../components/m3e-loading-indicator';

interface RawTrainStop {
  name?: string;
  station?: string;
  stazione?: string;
  time?: string | number;
  scheduled_time?: string | number;
  orario?: string | number;
  programmata?: string | number;
  partenza_teorica?: string | number;
  arrivo_teorico?: string | number;
  effettiva?: string | number | null;
  ritardo?: number | null;
  arrivato?: boolean;
  platform?: string | number;
  binario?: string | number;
  binarioEffettivoPartenzaDescrizione?: string | number;
  binarioProgrammatoPartenzaDescrizione?: string | number;
  binarioEffettivoArrivoDescrizione?: string | number;
  binarioProgrammatoArrivoDescrizione?: string | number;
  status?: 'passed' | 'current' | 'upcoming' | string;
  passed?: boolean;
  current?: boolean;
  actualFermataType?: number;
}

interface RawTrainRun {
  id?: string | number;
  treno?: string; // MyTreno format: "REG 20799"
  number?: string | number;
  train_number?: string | number;
  numero?: string | number;
  numeroTreno?: string | number;
  compNumeroTreno?: string;
  category?: string;
  categoria?: string;
  categoriaDescrizione?: string;
  destination?: string;
  destinazione?: string;
  origin?: string;
  origine?: string;
  provenienza?: string; // MyTreno arrivals format: "AVEZZANO"
  headsign?: string;
  orario?: string | number; // MyTreno format: "15:19"
  time?: string | number;
  scheduled_time?: string | number;
  departure_time?: string | number;
  arrival_time?: string | number;
  orarioPartenza?: string | number;
  orarioArrivo?: string | number;
  compOrarioPartenza?: string;
  compOrarioArrivo?: string;
  orarioPartenzaZero?: string;
  orarioArrivoZero?: string;
  delay?: number | string | null;
  ritardo?: number | string | null;
  platform?: string | number | null;
  binario?: string | number | null;
  binario_previsto?: string | number | null; // MyTreno format
  binario_effettivo?: string | number | null; // MyTreno format
  binarioEffettivo?: string | number | null;
  binarioProgrammato?: string | number | null;
  binarioEffettivoPartenzaDescrizione?: string | number | null;
  binarioProgrammatoPartenzaDescrizione?: string | number | null;
  binarioEffettivoArrivoDescrizione?: string | number | null;
  binarioProgrammatoArrivoDescrizione?: string | number | null;
  departed?: boolean;
  arrived?: boolean;
  partito?: boolean;
  inStazione?: boolean;
  circolante?: boolean;
  nonPartito?: boolean;
  cancelled?: boolean;
  soppresso?: boolean;
  provvedimento?: number;
  next_stop?: string;
  prossima_fermata?: string;
  current_location?: string;
  stazioneUltimoRilevamento?: string;
  oraUltimoRilevamento?: string | number;
  progress?: number;
  stops?: RawTrainStop[];
  fermate?: RawTrainStop[];
}

interface NormalizedStop {
  name: string;
  time: string;
  scheduledTime: string;
  platform: string;
  delayMin: number | null;
  status: 'passed' | 'current' | 'upcoming';
  isStationStop: boolean;
}

interface NormalizedTrain {
  id: string;
  entityId: string;
  direction: 'departures' | 'arrivals';
  category: string;
  number: string;
  displayTrain: string;
  origin: string;
  destination: string;
  endpointLabel: string;
  timeClock: string;
  minutesFromNow: number;
  delayMin: number | null; // null = scheduled (not yet departed / no RT)
  platform: string;
  platformActual: boolean;
  isPassed: boolean;
  isCancelled: boolean;
  nextStop: string;
  lastDetectionTime: string;
  progressPct: number;
  stops: NormalizedStop[];
}

function formatClock(raw?: string | number | null): string {
  if (raw === undefined || raw === null || raw === '') return '--:--';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw > 1e12 ? raw : raw * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return '--:--';
  }
  const s = String(raw).trim();
  if (!s) return '--:--';
  if (/^\d{10,13}$/.test(s)) {
    const n = Number(s);
    const d = new Date(n > 1e12 ? n : n * 1000);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  }
  if (/^\d{4}-\d{2}-\d{2}[T\s]\d{1,2}:\d{2}/.test(s)) {
    const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  }
  const m = s.match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : s;
}

function computeMinutesDiff(clock: string, nowMs: number): number {
  const m = clock.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 0;
  const target = new Date(nowMs);
  target.setHours(Number(m[1]), Number(m[2]), 0, 0);
  let diff = Math.round((target.getTime() - nowMs) / 60000);
  if (diff < -720) diff += 1440;
  return diff;
}

function normStation(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase();
}

function cleanStr(val: unknown): string {
  if (val === undefined || val === null) return '';
  const s = String(val).trim();
  return s.toLowerCase() === 'null' || s.toLowerCase() === 'none' ? '' : s;
}

/**
 * Clean duplicated MyTreno station names like "Stazione La Rustica Citta' La Rustica Citta'"
 * into "La Rustica Citta'".
 */
function cleanStationTitle(raw: string): string {
  let s = raw.replace(/^mytreno[\s_-]*/i, '').replace(/^stazione\s+/i, '').trim();
  const words = s.split(/\s+/);
  if (words.length >= 2 && words.length % 2 === 0) {
    const half = words.length / 2;
    const first = words.slice(0, half).join(' ');
    const second = words.slice(half).join(' ');
    if (normStation(first) === normStation(second)) {
      s = first;
    }
  }
  return s || raw;
}

function parseCategoryAndNumber(
  raw: RawTrainRun,
  fallbackIdx: number,
): { category: string; number: string; displayTrain: string } {
  const trenoStr = cleanStr(raw.treno ?? raw.compNumeroTreno);
  if (trenoStr) {
    const m = trenoStr.match(/^([A-Za-z]+)\s*(\d+.*)$/);
    if (m) {
      return {
        category: m[1].toUpperCase(),
        number: m[2].trim(),
        displayTrain: `${m[1].toUpperCase()} ${m[2].trim()}`,
      };
    }
    if (/^\d+$/.test(trenoStr)) {
      const cat = cleanStr(raw.categoriaDescrizione ?? raw.categoria ?? raw.category) || 'REG';
      return { category: cat, number: trenoStr, displayTrain: `${cat} ${trenoStr}` };
    }
    return { category: '', number: trenoStr, displayTrain: trenoStr };
  }
  const num =
    cleanStr(raw.numeroTreno ?? raw.train_number ?? raw.number ?? raw.numero ?? raw.id) ||
    `${fallbackIdx + 1}`;
  const cat = cleanStr(raw.categoriaDescrizione ?? raw.categoria ?? raw.category) || 'REG';
  return { category: cat, number: num, displayTrain: `${cat} ${num}`.trim() };
}

@customElement('m3e-train-card')
export class M3eTrainCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETrainCardConfig;
  @state() private _nowMs = Date.now();

  // Board state
  @state() private _direction: 'departures' | 'arrivals' = 'departures';
  @state() private _selectedEndpoint: string | null = null;
  @state() private _showPassed = false;

  // Bottom Sheet state
  @state() private _popupOpen = false;
  @state() private _isClosing = false;
  @state() private _activeTrainId: string | null = null;
  @state() private _loadingDetailForNumber: string | null = null;
  @state() private _refreshState: 'idle' | 'loading' | 'done' | 'error' = 'idle';

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;

  private _clockTimer?: number;
  private _refreshResetTimer?: number;

  public setConfig(config: M3ETrainCardConfig): void {
    const primaryEntity = (config?.entity || config?.sensor || '').trim();
    if (!config || !primaryEntity) {
      throw new Error('Please define a station or train departures sensor entity');
    }
    this._config = {
      max_trains: 6,
      show_departed: false,
      show_filters: true,
      imminent_minutes: 5,
      wide: true,
      transparent: false,
      ...config,
      entity: primaryEntity,
    };
    this._showPassed = Boolean(this._config.show_departed);
  }

  private get _primaryEntityId(): string {
    return (this._config?.entity || this._config?.sensor || '').trim();
  }

  private _findSelectedTrainEntity(): HassEntity | undefined {
    if (!this.hass) return undefined;
    if (this.hass.states['sensor.mytreno_selected_train']) {
      return this.hass.states['sensor.mytreno_selected_train'];
    }
    const id = Object.keys(this.hass.states).find(
      (k) => k.startsWith('sensor.') && k.includes('selected_train'),
    );
    return id ? this.hass.states[id] : undefined;
  }

  public getCardSize(): number {
    const count = this._config?.max_trains ?? 6;
    return Math.ceil((150 + count * 64) / 50);
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: 4,
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-train-card-editor');
    return document.createElement('m3e-train-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3ETrainCardConfig {
    const trainSensor = hass
      ? Object.keys(hass.states).find((id) => {
          if (!id.startsWith('sensor.') || id.includes('selected_train')) return false;
          const attrs = (hass.states[id]?.attributes ?? {}) as Record<string, unknown>;
          return (
            /mytreno|viaggiatreno|trenitalia|treni|train/i.test(id) ||
            Array.isArray(attrs.partenze) ||
            Array.isArray(attrs.departures) ||
            Array.isArray(attrs.trains)
          );
        })
      : undefined;

    return {
      type: 'custom:m3e-train-card',
      entity: trainSensor || 'sensor.mytreno_stazione',
      max_trains: 6,
      show_filters: true,
      wide: true,
    };
  }

  public static getEntitySuggestion(
    hass: HomeAssistant,
    entityId: string,
  ): { config: M3ETrainCardConfig } | null {
    if (!entityId.startsWith('sensor.') || entityId.includes('selected_train')) return null;
    const attrs = (hass.states[entityId]?.attributes ?? {}) as Record<string, unknown>;
    const hasTrainAttrs =
      Array.isArray(attrs.partenze) ||
      Array.isArray(attrs.arrivi) ||
      Array.isArray(attrs.departures) ||
      Array.isArray(attrs.arrivals) ||
      Array.isArray(attrs.trains) ||
      /mytreno|train|treni|viaggiatreno|trenitalia/i.test(entityId);
    if (!hasTrainAttrs) return null;

    return {
      config: {
        type: 'custom:m3e-train-card',
        entity: entityId,
        max_trains: 6,
        show_filters: true,
        wide: true,
      },
    };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._clockTimer = window.setInterval(() => {
      this._nowMs = Date.now();
    }, 15000);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._clockTimer) {
      window.clearInterval(this._clockTimer);
      this._clockTimer = undefined;
    }
    if (this._refreshResetTimer) {
      window.clearTimeout(this._refreshResetTimer);
      this._refreshResetTimer = undefined;
    }
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this._popupOpen = false;
      this._isClosing = false;
      this._activeTrainId = null;
      this._loadingDetailForNumber = null;
    });
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('_config') ||
      changedProps.has('_nowMs') ||
      changedProps.has('_direction') ||
      changedProps.has('_selectedEndpoint') ||
      changedProps.has('_showPassed') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_isClosing') ||
      changedProps.has('_activeTrainId') ||
      changedProps.has('_loadingDetailForNumber') ||
      changedProps.has('_refreshState')
    ) {
      return true;
    }
    if (changedProps.has('hass') && this._config && this.hass && !this._isClosing) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass) return true;
      if (oldHass.language !== this.hass.language) return true;
      if (oldHass.themes?.darkMode !== this.hass.themes?.darkMode) return true;
      const primaryId = this._primaryEntityId;
      const primaryChanged = oldHass.states[primaryId] !== this.hass.states[primaryId];
      const arrivalsChanged = this._config.arrivals_entity
        ? oldHass.states[this._config.arrivals_entity] !==
          this.hass.states[this._config.arrivals_entity]
        : false;
      const selEnt = this._findSelectedTrainEntity();
      const selChanged = selEnt
        ? oldHass.states[selEnt.entity_id] !== this.hass.states[selEnt.entity_id]
        : false;
      return primaryChanged || arrivalsChanged || selChanged;
    }
    return false;
  }

  private _isItalian(): boolean {
    const lang = this.hass ? getLocale(this.hass) : 'it';
    return lang.toLowerCase().startsWith('it');
  }

  private _normalizeStops(rawStops: RawTrainStop[], stationName: string): NormalizedStop[] {
    const normCurrentStation = normStation(stationName);
    const stops: NormalizedStop[] = rawStops.map((st) => {
      const sName = cleanStr(st.stazione ?? st.station ?? st.name);
      const schedClock = formatClock(
        st.programmata ?? st.partenza_teorica ?? st.arrivo_teorico ?? st.scheduled_time ?? st.orario ?? st.time,
      );
      const effClock = st.effettiva ? formatClock(st.effettiva) : '';
      const displayTime = effClock && effClock !== '--:--' ? effClock : schedClock === '--:--' ? '' : schedClock;

      const sPlat = cleanStr(
        st.binarioEffettivoPartenzaDescrizione ??
          st.binarioEffettivoArrivoDescrizione ??
          st.binarioProgrammatoPartenzaDescrizione ??
          st.binarioProgrammatoArrivoDescrizione ??
          st.platform ??
          st.binario,
      );

      const delayMin =
        typeof st.ritardo === 'number' && Number.isFinite(st.ritardo) ? Math.round(st.ritardo) : null;

      let status: NormalizedStop['status'] = 'upcoming';
      if (st.arrivato === true || st.passed === true || st.status === 'passed' || st.actualFermataType === 1) {
        status = 'passed';
      } else if (st.current === true || st.status === 'current') {
        status = 'current';
      }

      return {
        name: sName,
        time: displayTime,
        scheduledTime: schedClock === '--:--' ? '' : schedClock,
        platform: sPlat,
        delayMin,
        status,
        isStationStop:
          Boolean(normCurrentStation) && normStation(sName) === normCurrentStation,
      };
    });

    // Mark the last passed stop as current when train is en route
    if (stops.length > 0 && !stops.some((s) => s.status === 'current')) {
      let lastPassedIdx = -1;
      stops.forEach((s, i) => {
        if (s.status === 'passed') lastPassedIdx = i;
      });
      if (lastPassedIdx >= 0 && lastPassedIdx < stops.length - 1) {
        stops[lastPassedIdx].status = 'current';
      }
    }

    return stops;
  }

  private _normalizeList(
    rawList: RawTrainRun[],
    entityId: string,
    direction: 'departures' | 'arrivals',
    stationName: string,
  ): NormalizedTrain[] {
    return rawList.map((raw, idx) => {
      const { category, number, displayTrain } = parseCategoryAndNumber(raw, idx);

      const origin = cleanStr(raw.provenienza ?? raw.origine ?? raw.origin);
      const destination = cleanStr(raw.destinazione ?? raw.destination ?? raw.headsign);

      const endpointLabel =
        direction === 'departures'
          ? destination || origin || displayTrain
          : origin || destination || displayTrain;

      const rawClock =
        direction === 'departures'
          ? raw.orario ??
            raw.compOrarioPartenza ??
            raw.orarioPartenzaZero ??
            raw.orarioPartenza ??
            raw.departure_time ??
            raw.time ??
            raw.scheduled_time
          : raw.orario ??
            raw.compOrarioArrivo ??
            raw.orarioArrivoZero ??
            raw.orarioArrivo ??
            raw.arrival_time ??
            raw.time ??
            raw.scheduled_time;
      const timeClock = formatClock(rawClock);
      const minutesFromNow = computeMinutesDiff(timeClock, this._nowMs);

      const rawDelay = raw.ritardo !== undefined ? raw.ritardo : raw.delay;
      const delayMin =
        rawDelay !== null && rawDelay !== undefined && rawDelay !== '' && Number.isFinite(Number(rawDelay))
          ? Math.round(Number(rawDelay))
          : null;

      const actualPlat =
        direction === 'departures'
          ? cleanStr(
              raw.binario_effettivo ??
                raw.binarioEffettivoPartenzaDescrizione ??
                raw.binarioEffettivo,
            )
          : cleanStr(
              raw.binario_effettivo ??
                raw.binarioEffettivoArrivoDescrizione ??
                raw.binarioEffettivo,
            );
      const scheduledPlat =
        direction === 'departures'
          ? cleanStr(
              raw.binario_previsto ??
                raw.binarioProgrammatoPartenzaDescrizione ??
                raw.binarioProgrammato ??
                raw.platform ??
                raw.binario,
            )
          : cleanStr(
              raw.binario_previsto ??
                raw.binarioProgrammatoArrivoDescrizione ??
                raw.binarioProgrammato ??
                raw.platform ??
                raw.binario,
            );
      const platform = actualPlat || scheduledPlat || '—';
      const platformActual = Boolean(actualPlat);

      const isCancelled = Boolean(raw.soppresso || raw.cancelled || raw.provvedimento === 1);
      const isPassed = Boolean(
        raw.departed ||
          raw.arrived ||
          raw.partito ||
          (timeClock !== '--:--' && minutesFromNow + Math.max(0, delayMin ?? 0) < -1 && !isCancelled),
      );

      const rawStops = Array.isArray(raw.fermate)
        ? raw.fermate
        : Array.isArray(raw.stops)
          ? raw.stops
          : [];
      const stops = this._normalizeStops(rawStops, stationName);

      const currentIdx = stops.findIndex((s) => s.status === 'current');
      const nextStop =
        cleanStr(
          raw.stazioneUltimoRilevamento ??
            raw.prossima_fermata ??
            raw.next_stop ??
            raw.current_location,
        ) ||
        (currentIdx >= 0 && stops[currentIdx + 1]
          ? stops[currentIdx + 1].name
          : endpointLabel);

      const lastDetectionTime = raw.oraUltimoRilevamento
        ? formatClock(raw.oraUltimoRilevamento)
        : '';

      let progressPct = typeof raw.progress === 'number' ? raw.progress : 0;
      if (!progressPct && stops.length > 1 && currentIdx >= 0) {
        progressPct = Math.round((currentIdx / (stops.length - 1)) * 100);
      }

      return {
        id: `${direction}-${number}-${timeClock}-${idx}`,
        entityId,
        direction,
        category,
        number,
        displayTrain,
        origin,
        destination,
        endpointLabel,
        timeClock,
        minutesFromNow,
        delayMin,
        platform,
        platformActual,
        isPassed,
        isCancelled,
        nextStop,
        lastDetectionTime: lastDetectionTime === '--:--' ? '' : lastDetectionTime,
        progressPct,
        stops,
      };
    });
  }

  private _collectTrains(): {
    stationTitle: string;
    lineSubtitle: string;
    departures: NormalizedTrain[];
    arrivals: NormalizedTrain[];
    hasArrivalsSource: boolean;
  } {
    if (!this.hass || !this._config) {
      return {
        stationTitle: 'Station',
        lineSubtitle: '',
        departures: [],
        arrivals: [],
        hasArrivalsSource: false,
      };
    }

    const primaryId = this._primaryEntityId;
    const primaryEnt: HassEntity | undefined = this.hass.states[primaryId];
    const arrivalsEnt: HassEntity | undefined = this._config.arrivals_entity
      ? this.hass.states[this._config.arrivals_entity]
      : undefined;
    const pAttrs = (primaryEnt?.attributes ?? {}) as Record<string, unknown>;
    const aAttrs = (arrivalsEnt?.attributes ?? {}) as Record<string, unknown>;

    const stationTitle =
      this._config.name ||
      cleanStationTitle(
        cleanStr(pAttrs.station_name ?? pAttrs.stazione ?? pAttrs.friendly_name) || primaryId,
      );

    const lineSubtitle =
      this._config.subtitle ||
      cleanStr(pAttrs.line_name ?? pAttrs.linea) ||
      (this._isItalian() ? 'ViaggiaTreno · Orario live' : 'ViaggiaTreno · Live timetable');

    const rawDeps = (
      Array.isArray(pAttrs.partenze)
        ? pAttrs.partenze
        : Array.isArray(pAttrs.departures)
          ? pAttrs.departures
          : Array.isArray(pAttrs.treni)
            ? pAttrs.treni
            : Array.isArray(pAttrs.trains)
              ? pAttrs.trains
              : Array.isArray(pAttrs.next_departures)
                ? pAttrs.next_departures
                : Array.isArray(pAttrs.data)
                  ? pAttrs.data
                  : []
    ) as RawTrainRun[];

    const rawArrs = (
      Array.isArray(aAttrs.arrivi)
        ? aAttrs.arrivi
        : Array.isArray(aAttrs.arrivals)
          ? aAttrs.arrivals
          : Array.isArray(aAttrs.trains)
            ? aAttrs.trains
            : Array.isArray(pAttrs.arrivi)
              ? pAttrs.arrivi
              : Array.isArray(pAttrs.arrivals)
                ? pAttrs.arrivals
                : []
    ) as RawTrainRun[];

    const departures = this._normalizeList(rawDeps, primaryId, 'departures', stationTitle);
    const arrivals = this._normalizeList(
      rawArrs,
      arrivalsEnt?.entity_id || primaryId,
      'arrivals',
      stationTitle,
    );

    return {
      stationTitle,
      lineSubtitle,
      departures,
      arrivals,
      hasArrivalsSource: Boolean(
        arrivalsEnt || Array.isArray(pAttrs.arrivi) || Array.isArray(pAttrs.arrivals),
      ),
    };
  }

  private _setDirection(dir: 'departures' | 'arrivals'): void {
    if (this._direction === dir) return;
    triggerHaptic('selection', { throttleMs: 40 });
    this._direction = dir;
    this._selectedEndpoint = null;
  }

  private _toggleEndpoint(label: string): void {
    triggerHaptic('selection', { throttleMs: 40 });
    this._selectedEndpoint = this._selectedEndpoint === label ? null : label;
  }

  private _togglePassed(): void {
    triggerHaptic('selection', { throttleMs: 40 });
    this._showPassed = !this._showPassed;
  }

  private async _openTrainPopup(train: NormalizedTrain): Promise<void> {
    if (this._popupOpen && this._dialogEl) {
      if (this._dialogEl.open && this._dialogEl.matches(':modal')) return;
      this._popupOpen = false;
    }
    this._activeTrainId = train.id;
    this._refreshState = 'idle';
    this._popupOpen = true;
    this._isClosing = false;

    // Trigger MyTreno live train tracking service (`mytreno.set_train`) so `sensor.mytreno_selected_train`
    // loads the full `fermate` list, live progress, and `ultima_stazione` / `prossima_stazione`!
    const selEnt = this._findSelectedTrainEntity();
    const currentSelectedNum = cleanStr(selEnt?.attributes?.train_number);
    if (this.hass && train.number && currentSelectedNum !== train.number) {
      this._loadingDetailForNumber = train.number;
      void Promise.resolve(
        this.hass.callService('mytreno', 'set_train', { train_number: train.number }),
      ).catch(() => {
        // Non-MyTreno sensor fallback: silently clear loading flag
        if (this._loadingDetailForNumber === train.number) {
          this._loadingDetailForNumber = null;
        }
      });
      window.setTimeout(() => {
        if (this._loadingDetailForNumber === train.number) {
          this._loadingDetailForNumber = null;
        }
      }, 6000);
    } else {
      this._loadingDetailForNumber = null;
    }

    await this.updateComplete;
    if (this._dialogEl && this._surfaceEl) {
      openModalDialog(this._dialogEl, this._surfaceEl, {
        onRequestClose: () => this._closeTrainPopup(),
        onForceReset: () => {
          this._popupOpen = false;
          this._isClosing = false;
          this._activeTrainId = null;
          this._loadingDetailForNumber = null;
        },
      });
    }
  }

  private _closeTrainPopup(): void {
    if (!this._dialogEl || !this._surfaceEl || this._isClosing) return;
    this._isClosing = true;
    closeModalDialog(this._dialogEl, this._surfaceEl, () => {
      this._popupOpen = false;
      this._isClosing = false;
      this._activeTrainId = null;
      this._loadingDetailForNumber = null;
    });
  }

  private async _handleRefreshEntity(train: NormalizedTrain): Promise<void> {
    if (!this.hass || this._refreshState === 'loading') return;
    this._refreshState = 'loading';
    if (this._refreshResetTimer) {
      window.clearTimeout(this._refreshResetTimer);
      this._refreshResetTimer = undefined;
    }
    try {
      triggerHaptic('selection');
      const selEnt = this._findSelectedTrainEntity();
      const tasks: Array<Promise<unknown>> = [
        Promise.resolve(
          this.hass.callService('homeassistant', 'update_entity', { entity_id: train.entityId }),
        ),
      ];
      if (selEnt && train.number) {
        tasks.push(
          Promise.resolve(
            this.hass.callService('mytreno', 'set_train', { train_number: train.number }),
          ),
        );
      }
      await Promise.allSettled(tasks);
      this._refreshState = 'done';
    } catch {
      this._refreshState = 'error';
    }
    this._refreshResetTimer = window.setTimeout(() => {
      this._refreshState = 'idle';
      this._refreshResetTimer = undefined;
    }, 1800);
  }

  private _renderPopup(allTrains: NormalizedTrain[], stationTitle: string) {
    const train = allTrains.find((t) => t.id === this._activeTrainId);
    if (!train) return nothing;

    const it = this._isItalian();

    // Merge live route stops & progress from `sensor.mytreno_selected_train` when matching this train!
    const selEnt = this._findSelectedTrainEntity();
    const selAttrs = (selEnt?.attributes ?? {}) as Record<string, unknown>;
    const selMatches = Boolean(
      selEnt && cleanStr(selAttrs.train_number) === train.number,
    );
    const isLoadingStops = !selMatches && this._loadingDetailForNumber === train.number;

    const liveStops: NormalizedStop[] =
      selMatches && Array.isArray(selAttrs.fermate)
        ? this._normalizeStops(selAttrs.fermate as RawTrainStop[], stationTitle)
        : train.stops;

    const effectiveDelay =
      selMatches && typeof selAttrs.ritardo === 'number'
        ? Math.round(selAttrs.ritardo)
        : train.delayMin;

    const lastStation = selMatches ? cleanStr(selAttrs.ultima_stazione) : '';
    const nextStation = selMatches ? cleanStr(selAttrs.prossima_stazione) : '';
    const lastDetTime = selMatches
      ? formatClock(selAttrs.ora_ultimo_rilevamento as string | undefined)
      : train.lastDetectionTime;
    const nextExpectedTime = selMatches
      ? formatClock(selAttrs.orario_previsto_prossima as string | undefined)
      : '';
    const statusDesc = selMatches ? cleanStr(selAttrs.stato) : '';

    // Real progress calculation from `fermate` (`arrivato: true`)
    let progressPct = train.progressPct;
    if (liveStops.length > 1) {
      let lastPassedIdx = -1;
      liveStops.forEach((st, i) => {
        if (st.status === 'passed' || st.status === 'current') lastPassedIdx = i;
      });
      progressPct =
        lastPassedIdx >= 0
          ? Math.round((lastPassedIdx / (liveStops.length - 1)) * 100)
          : 0;
    }

    // Clean route subtitle: origin → destination (never repeating station name!)
    const routeOrigin = liveStops[0]?.name || train.origin;
    const routeDest = liveStops[liveStops.length - 1]?.name || train.destination;
    const routeSubtitle =
      routeOrigin && routeDest && normStation(routeOrigin) !== normStation(routeDest)
        ? `${routeOrigin} → ${routeDest}`
        : train.direction === 'departures'
          ? `${it ? 'Per' : 'To'} ${train.endpointLabel}`
          : `${it ? 'Da' : 'From'} ${train.endpointLabel}`;

    const delayBadgeText = train.isCancelled
      ? it
        ? 'Soppresso'
        : 'Cancelled'
      : effectiveDelay === null
        ? it
          ? 'Programmato'
          : 'Scheduled'
        : effectiveDelay > 0
          ? `+${effectiveDelay} min`
          : it
            ? 'In orario'
            : 'On time';

    const heroLocationTitle = nextStation
      ? `${nextStation}${nextExpectedTime && nextExpectedTime !== '--:--' ? ` (${nextExpectedTime})` : ''}`
      : lastStation || train.nextStop;

    const heroLocationKicker = nextStation
      ? lastStation
        ? `${it ? 'Ultimo rilevamento' : 'Last seen'}: ${lastStation}${lastDetTime && lastDetTime !== '--:--' ? ` · ${lastDetTime}` : ''} · ${it ? 'Prossima' : 'Next'}`
        : it
          ? 'Prossima fermata'
          : 'Next stop'
      : statusDesc || (it ? 'Stato rilevamento' : 'Tracking status');

    return html`
      <dialog
        class="m3e-dialog is-side-sheet"
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closeTrainPopup();
        }}
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closeTrainPopup();
        }}
      >
        <div
          class="m3e-dialog-surface train-sheet"
          @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
        >
          <!-- Mandatory M3E Header: Bare Close Left | Left-aligned Title | In-Place Refresh Right -->
          <div class="sheet-header">
            <button
              type="button"
              class="m3e-close-btn"
              aria-label=${it ? 'Chiudi' : 'Close'}
              @click=${() => this._closeTrainPopup()}
            >
              <ha-icon icon="mdi:close"></ha-icon>
            </button>

            <div class="sheet-title-col">
              <span class="sheet-title">
                ${it ? 'Treno' : 'Train'} ${train.displayTrain}
              </span>
              <span class="sheet-subtitle">${routeSubtitle}</span>
            </div>

            <button
              type="button"
              class=${classMap({
                'm3-icon-btn': true,
                'is-success': this._refreshState === 'done',
                'is-error': this._refreshState === 'error',
              })}
              ?disabled=${this._refreshState === 'loading'}
              aria-label=${it ? 'Aggiorna' : 'Refresh'}
              @click=${() => void this._handleRefreshEntity(train)}
            >
              ${this._refreshState === 'loading'
                ? html`<m3e-loading-indicator size="20" variant="default"></m3e-loading-indicator>`
                : this._refreshState === 'done'
                  ? html`<ha-icon icon="mdi:check"></ha-icon>`
                  : this._refreshState === 'error'
                    ? html`<ha-icon icon="mdi:alert-circle-outline"></ha-icon>`
                    : html`<ha-icon icon="mdi:refresh"></ha-icon>`}
            </button>
          </div>

          <!-- Unified Hero Status Card + M3 Linear Progress Indicator -->
          <div class="hero-status-card">
            <div class="hero-status-top">
              <span
                class=${classMap({
                  'delay-badge': true,
                  delayed: (effectiveDelay ?? 0) > 0 || train.isCancelled,
                  early: (effectiveDelay ?? 0) < 0,
                  scheduled: effectiveDelay === null && !train.isCancelled,
                })}
              >
                <ha-icon
                  icon=${(effectiveDelay ?? 0) > 0 || train.isCancelled
                    ? 'mdi:clock-alert-outline'
                    : effectiveDelay === null
                      ? 'mdi:clock-outline'
                      : 'mdi:check-circle-outline'}
                ></ha-icon>
                <span>${delayBadgeText}</span>
              </span>

              <span class="platform-chip">
                ${it ? 'Binario' : 'Platform'} ${train.platform}
              </span>
            </div>

            <div class="next-stop-block">
              <span class="next-stop-kicker">${heroLocationKicker}</span>
              <span class="next-stop-name">${heroLocationTitle}</span>
            </div>

            <!-- Official M3 Linear Progress Indicator -->
            <div
              class="m3-linear-progress"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow=${String(progressPct)}
            >
              <div
                class="m3-linear-fill"
                style=${styleMap({ width: `${progressPct}%` })}
              ></div>
            </div>
          </div>

          <!-- Vertical Route Timeline -->
          <div class="route-section-label">
            ${it ? 'Fermate del percorso' : 'Route stops'}${liveStops.length
              ? ` (${liveStops.length})`
              : ''}
          </div>

          <div class="route-timeline">
            ${isLoadingStops
              ? html`
                  <div class="stops-loading">
                    <m3e-loading-indicator size="28" variant="contained"></m3e-loading-indicator>
                    <span>${it ? 'Caricamento fermate da ViaggiaTreno…' : 'Loading route stops…'}</span>
                  </div>
                `
              : liveStops.length === 0
                ? html`
                    <div class="stops-empty">
                      ${it
                        ? 'Nessun dettaglio fermate disponibile per questo treno.'
                        : 'No stop details available for this train.'}
                    </div>
                  `
                : liveStops.map(
                    (stop, idx) => {
                      const isFirst = idx === 0;
                      const isLast = idx === liveStops.length - 1;
                      const isMajor = isFirst || isLast || Boolean(stop.isStationStop);
                      return html`
                        <div
                          class=${classMap({
                            'stop-row': true,
                            [stop.status]: true,
                            'is-first': isFirst,
                            'is-last': isLast,
                            'is-major': isMajor,
                          })}
                        >
                          <div class="stop-rail">
                            <span class="rail-bar" aria-hidden="true"></span>
                            ${stop.status === 'current'
                              ? html`<span class="stop-train-badge" aria-hidden="true">
                                  <ha-icon icon="mdi:train"></ha-icon>
                                </span>`
                              : html`<span class="stop-node" aria-hidden="true"></span>`}
                          </div>

                          <div class="stop-main">
                            <span class="stop-name">${stop.name}</span>
                            ${stop.isStationStop
                              ? html`<span class="user-stop-tag">
                                  ${it ? 'Tua fermata' : 'Your stop'}
                                </span>`
                              : nothing}
                          </div>

                          <div class="stop-trailing">
                            ${stop.time ? html`<span class="stop-time">${stop.time}</span>` : nothing}
                            ${stop.platform
                              ? html`<span class="stop-bin">
                                  ${it ? 'bin' : 'pl'} ${stop.platform}
                                </span>`
                              : nothing}
                          </div>
                        </div>
                      `;
                    },
                  )}
          </div>
        </div>
      </dialog>
    `;
  }

  protected render() {
    const it = this._isItalian();
    const { stationTitle, lineSubtitle, departures, arrivals, hasArrivalsSource } =
      this._collectTrains();

    const activeList = this._direction === 'departures' ? departures : arrivals;

    const endpointCounts = new Map<string, number>();
    activeList.forEach((t) => {
      if (t.endpointLabel) {
        endpointCounts.set(t.endpointLabel, (endpointCounts.get(t.endpointLabel) || 0) + 1);
      }
    });
    const topEndpoints = Array.from(endpointCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([label]) => label);

    const endpointFiltered =
      this._selectedEndpoint && topEndpoints.includes(this._selectedEndpoint)
        ? activeList.filter((t) => t.endpointLabel === this._selectedEndpoint)
        : activeList;

    const passedList = endpointFiltered.filter((t) => t.isPassed);
    const upcomingList = endpointFiltered
      .filter((t) => !t.isPassed)
      .slice(0, this._config?.max_trains ?? 6);

    const visibleTrains = this._showPassed
      ? [...passedList.slice(-2), ...upcomingList]
      : upcomingList;

    const cardClasses = {
      'train-root': true,
      'is-wide-card': this._config?.wide !== false,
      'is-transparent': this._config?.transparent === true,
    };

    return html`
      <ha-card class=${classMap(cardClasses)}>
        <!-- Station Header -->
        <div class="header-row">
          <div class="station-avatar">
            <ha-icon icon=${this._config?.icon || 'mdi:train'}></ha-icon>
          </div>
          <div class="station-info">
            <span class="station-title">${stationTitle}</span>
            <span class="station-sub">${lineSubtitle}</span>
          </div>
        </div>

        <!-- Official M3 Outlined Segmented Button (Partenze | Arrivi) -->
        ${hasArrivalsSource
          ? html`
              <div
                class="m3e-segmented-btn"
                role="group"
                aria-label=${it ? 'Direzione treni' : 'Train direction'}
              >
                <button
                  type="button"
                  class=${classMap({
                    'm3e-seg-option': true,
                    selected: this._direction === 'departures',
                  })}
                  aria-pressed=${String(this._direction === 'departures')}
                  @pointerdown=${m3ePress}
                  @click=${() => this._setDirection('departures')}
                >
                  <span class="m3e-seg-check-wrap ${this._direction === 'departures' ? 'is-shown' : ''}">
                    <ha-icon class="m3e-seg-check" icon="mdi:check"></ha-icon>
                  </span>
                  <span>${it ? 'Partenze' : 'Departures'}</span>
                </button>

                <button
                  type="button"
                  class=${classMap({
                    'm3e-seg-option': true,
                    selected: this._direction === 'arrivals',
                  })}
                  aria-pressed=${String(this._direction === 'arrivals')}
                  @pointerdown=${m3ePress}
                  @click=${() => this._setDirection('arrivals')}
                >
                  <span class="m3e-seg-check-wrap ${this._direction === 'arrivals' ? 'is-shown' : ''}">
                    <ha-icon class="m3e-seg-check" icon="mdi:check"></ha-icon>
                  </span>
                  <span>${it ? 'Arrivi' : 'Arrivals'}</span>
                </button>
              </div>
            `
          : nothing}

        <!-- Official M3 Filter Chips + Animated Previous Toggle -->
        ${(this._config?.show_filters !== false && topEndpoints.length > 1) ||
        passedList.length > 0
          ? html`
              <div class="m3e-chips-row">
                ${this._config?.show_filters !== false && topEndpoints.length > 1
                  ? topEndpoints.map((label) => {
                      const selected = this._selectedEndpoint === label;
                      return html`
                        <button
                          type="button"
                          class=${classMap({ 'm3e-filter-chip': true, selected })}
                          aria-pressed=${String(selected)}
                          @pointerdown=${m3ePress}
                          @click=${() => this._toggleEndpoint(label)}
                        >
                          <span class="m3e-chip-check-wrap ${selected ? 'is-shown' : ''}">
                            <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                          </span>
                          <span>${label}</span>
                        </button>
                      `;
                    })
                  : nothing}

                ${passedList.length > 0
                  ? html`
                      <button
                        type="button"
                        class="m3-text-btn ${this._showPassed ? 'is-expanded' : ''}"
                        aria-expanded=${String(this._showPassed)}
                        @click=${() => this._togglePassed()}
                      >
                        <ha-icon class="toggle-chevron" icon="mdi:chevron-down"></ha-icon>
                        <span>
                          ${this._direction === 'departures'
                            ? it
                              ? 'Partiti'
                              : 'Departed'
                            : it
                              ? 'Arrivati'
                              : 'Arrived'}
                        </span>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        <!-- M3 Expressive Segmented Train List -->
        <div class="segmented-list">
          ${visibleTrains.length === 0
            ? html`
                <div class="train-item empty">
                  <ha-icon icon="mdi:train-variant"></ha-icon>
                  <span>${it ? 'Nessun treno in programma' : 'No scheduled trains'}</span>
                </div>
              `
            : visibleTrains.map((train, idx) => {
                const isNextUpcoming =
                  !train.isPassed &&
                  !train.isCancelled &&
                  idx === (this._showPassed ? passedList.slice(-2).length : 0);

                const isDelayed = (train.delayMin ?? 0) > 0 || train.isCancelled;
                const isEarly = (train.delayMin ?? 0) < 0;
                const imminentThreshold = this._config?.imminent_minutes ?? 5;
                const effectiveMin = train.minutesFromNow + Math.max(0, train.delayMin ?? 0);
                const isImminent =
                  !train.isPassed &&
                  !train.isCancelled &&
                  imminentThreshold > 0 &&
                  train.timeClock !== '--:--' &&
                  effectiveMin >= 0 &&
                  effectiveMin <= imminentThreshold;

                const statusPart = train.isCancelled
                  ? it
                    ? 'Soppresso'
                    : 'Cancelled'
                  : train.isPassed
                    ? this._direction === 'departures'
                      ? it
                        ? 'Partito'
                        : 'Departed'
                      : it
                        ? 'Arrivato'
                        : 'Arrived'
                    : train.delayMin === null
                      ? it
                        ? 'Programmato'
                        : 'Scheduled'
                      : train.delayMin > 0
                        ? `+${train.delayMin} min`
                        : it
                          ? 'In orario'
                          : 'On time';

                return html`
                  <button
                    type="button"
                    class=${classMap({
                      'train-item': true,
                      passed: train.isPassed,
                      cancelled: train.isCancelled,
                    })}
                    @click=${() => void this._openTrainPopup(train)}
                  >
                    <div class="train-avatar">
                      <ha-icon icon="mdi:train"></ha-icon>
                    </div>

                    <div class="train-main">
                      <span class="train-endpoint">${train.endpointLabel}</span>
                      <span
                        class=${classMap({
                          'train-sub': true,
                          delayed: isDelayed,
                          early: isEarly,
                        })}
                      >
                        ${train.displayTrain} · ${statusPart}
                      </span>
                    </div>

                    <div class="train-trailing">
                      ${isImminent
                        ? html`
                            <span
                              class="railway-signal"
                              title=${this._direction === 'departures'
                                ? it
                                  ? 'In partenza'
                                  : 'Departing soon'
                                : it
                                  ? 'In arrivo'
                                  : 'Arriving soon'}
                              aria-label=${this._direction === 'departures'
                                ? it
                                  ? 'In partenza'
                                  : 'Departing soon'
                                : it
                                  ? 'In arrivo'
                                  : 'Arriving soon'}
                            >
                              <span class="rw-dot rw-dot-a"></span>
                              <span class="rw-dot rw-dot-b"></span>
                            </span>
                          `
                        : nothing}

                      <span
                        class=${classMap({
                          'time-pill': true,
                          next: isNextUpcoming && !isDelayed,
                          early: isEarly && !isDelayed,
                          delayed: isDelayed,
                          passed: train.isPassed,
                        })}
                      >
                        ${train.timeClock}
                      </span>

                      <span
                        class="bin-pill ${train.platformActual ? 'is-actual' : ''}"
                        title=${it ? 'Binario' : 'Platform'}
                      >
                        <span class="bin-kicker">${it ? 'bin' : 'pl'}</span>
                        <span class="bin-num">${train.platform}</span>
                      </span>
                    </div>
                  </button>
                `;
              })}
        </div>
      </ha-card>

      ${this._popupOpen ? this._renderPopup([...departures, ...arrivals], stationTitle) : nothing}
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      :host {
        display: block;
        height: auto;
      }

      ha-card.train-root {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-height: 200px;
        padding: 16px;
        box-sizing: border-box;
        overflow: hidden;
        color: var(--md-sys-color-on-surface);
      }

      ha-card.train-root.is-transparent {
        background: transparent !important;
        box-shadow: none !important;
        border: 0 !important;
        padding: 4px 2px;
      }

      /* Station Header */
      .header-row {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .station-avatar {
        width: 40px;
        height: 40px;
        border-radius: 20px;
        display: grid;
        place-items: center;
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
        flex-shrink: 0;
      }

      .station-avatar ha-icon {
        --mdc-icon-size: 22px;
      }

      .station-info {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .station-title {
        font-size: 16px;
        font-weight: 600;
        line-height: 22px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .station-sub {
        font-size: 12.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .m3-text-btn {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--md-sys-color-primary);
        height: 32px;
        padding: 0 10px;
        border-radius: 16px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        margin-left: auto;
        -webkit-tap-highlight-color: transparent;
        transition:
          background-color 180ms ease,
          border-radius 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-text-btn.is-expanded {
        background-color: color-mix(in srgb, var(--md-sys-color-primary) 12%, transparent);
      }

      .toggle-chevron {
        --mdc-icon-size: 18px;
        transition: transform 240ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-text-btn.is-expanded .toggle-chevron {
        transform: rotate(180deg);
      }

      /* M3 Expressive Segmented Train List */
      .segmented-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .train-item {
        appearance: none;
        border: none;
        width: 100%;
        text-align: left;
        font-family: inherit;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 4px;
        background-color: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast, 240ms cubic-bezier(0.2, 0, 0, 1)),
          background-color var(--m3e-spring-effects-fast, 160ms ease);
      }

      .train-item:active:not(.empty) {
        transform: scale(0.985);
      }

      .train-item:first-child {
        border-top-left-radius: 16px;
        border-top-right-radius: 16px;
      }

      .train-item:last-child {
        border-bottom-left-radius: 16px;
        border-bottom-right-radius: 16px;
      }

      .train-item.passed,
      .train-item.cancelled {
        opacity: 0.6;
      }

      .train-item.empty {
        justify-content: center;
        cursor: default;
        padding: 20px 14px;
        color: var(--md-sys-color-on-surface-variant);
        font-size: 13.5px;
      }

      .train-avatar {
        width: 38px;
        height: 38px;
        border-radius: 19px;
        display: grid;
        place-items: center;
        background-color: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface-variant);
        flex-shrink: 0;
      }

      .train-avatar ha-icon {
        --mdc-icon-size: 20px;
      }

      .train-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .train-endpoint {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 20px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .train-sub {
        font-size: 12.5px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .train-sub.delayed {
        color: var(--md-sys-color-error);
        font-weight: 600;
      }

      .train-sub.early {
        color: var(--success-color, #4caf50);
        font-weight: 600;
      }

      .train-trailing {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      /* Classic alternating 2-dot railway departure/arrival indicator */
      .railway-signal {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 5px 7px;
        border-radius: 10px;
        background-color: var(--md-sys-color-surface-container-highest);
      }

      .rw-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background-color: var(--md-sys-color-primary);
      }

      .rw-dot-a {
        animation: m3e-rw-a 1s ease-in-out infinite;
      }

      .rw-dot-b {
        animation: m3e-rw-b 1s ease-in-out infinite;
      }

      @keyframes m3e-rw-a {
        0%,
        45% {
          opacity: 1;
        }
        55%,
        100% {
          opacity: 0.2;
        }
      }

      @keyframes m3e-rw-b {
        0%,
        45% {
          opacity: 0.2;
        }
        55%,
        100% {
          opacity: 1;
        }
      }

      .time-pill {
        min-width: 62px;
        height: 34px;
        padding: 0 10px;
        border-radius: 10px;
        display: grid;
        place-items: center;
        font-size: 14px;
        font-weight: 600;
        background-color: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface);
      }

      .time-pill.next {
        background-color: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
      }

      .time-pill.early {
        background-color: color-mix(in srgb, var(--success-color, #4caf50) 20%, transparent);
        color: var(--success-color, #4caf50);
      }

      .time-pill.next.early {
        background-color: var(--success-color, #4caf50);
        color: #ffffff;
      }

      .time-pill.delayed {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .time-pill.passed {
        text-decoration: line-through;
      }

      .bin-pill {
        min-width: 36px;
        height: 34px;
        padding: 2px 6px;
        border-radius: 10px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        background-color: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface-variant);
        line-height: 1;
      }

      .bin-pill.is-actual {
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .bin-kicker {
        font-size: 9.5px;
        font-weight: 600;
        text-transform: uppercase;
        opacity: 0.75;
      }

      .bin-num {
        font-size: 13px;
        font-weight: 700;
        color: var(--md-sys-color-on-surface);
      }

      .bin-pill.is-actual .bin-num {
        color: var(--md-sys-color-on-secondary-container);
      }

      /* Modal Bottom Sheet */
      .train-sheet {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: var(--m3e-close-inset) var(--m3e-close-inset) calc(12px + env(safe-area-inset-bottom, 0px));
        background-color: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
      }

      @media (max-width: 600px) {
        dialog.m3e-dialog.is-side-sheet[open] {
          inset: 0;
          margin: 0;
          width: 100vw;
          max-width: 100vw;
          height: 100dvh;
          max-height: 100dvh;
        }

        dialog.m3e-dialog.is-side-sheet[open] .train-sheet {
          height: 100dvh;
          max-height: 100dvh;
          border-radius: 0;
          clip-path: none;
          overflow-y: auto;
          overscroll-behavior: contain;
          --m3e-header-bleed-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
          padding-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
        }
      }

      .sheet-header {
        display: flex;
        align-items: flex-start;
        gap: 12px;
      }

      .sheet-title-col {
        flex: 1 1 auto;
        min-width: 0;
        min-height: var(--m3e-close-size);
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 1px;
      }

      .sheet-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .sheet-subtitle {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        opacity: 0.85;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .m3-icon-btn {
        appearance: none;
        border: none;
        cursor: pointer;
        width: 44px;
        height: 44px;
        border-radius: 9999px;
        display: grid;
        place-items: center;
        background-color: transparent;
        color: var(--md-sys-color-on-surface);
        flex-shrink: 0;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1),
          background-color 200ms ease,
          color 200ms ease;
      }

      .m3-icon-btn:hover:not(:disabled) {
        background-color: color-mix(in srgb, currentColor 8%, transparent);
      }

      .m3-icon-btn:active:not(:disabled) {
        transform: scale(0.92);
        border-radius: 12px;
      }

      .m3-icon-btn.is-success {
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        border-radius: 14px;
      }

      .m3-icon-btn.is-error {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
        border-radius: 14px;
      }

      /* Hero Status Card */
      .hero-status-card {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
        border-radius: 20px;
        background-color: var(--md-sys-color-surface-container-high);
      }

      .hero-status-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .delay-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 28px;
        padding: 0 10px;
        border-radius: 14px;
        font-size: 12.5px;
        font-weight: 600;
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .delay-badge ha-icon {
        --mdc-icon-size: 16px;
      }

      .delay-badge.early {
        background-color: color-mix(in srgb, var(--success-color, #4caf50) 20%, transparent);
        color: var(--success-color, #4caf50);
      }

      .delay-badge.delayed {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .delay-badge.scheduled {
        background-color: var(--md-sys-color-surface-container-highest);
        color: var(--md-sys-color-on-surface-variant);
      }

      .platform-chip {
        height: 28px;
        padding: 0 10px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        font-size: 12.5px;
        font-weight: 600;
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .next-stop-block {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .next-stop-kicker {
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .next-stop-name {
        font-size: 16px;
        font-weight: 600;
      }

      /* Official M3 Linear Progress Indicator */
      .m3-linear-progress {
        width: 100%;
        height: 4px;
        border-radius: 2px;
        background-color: var(--md-sys-color-surface-container-highest);
        overflow: hidden;
      }

      .m3-linear-fill {
        height: 100%;
        border-radius: 2px;
        background-color: var(--md-sys-color-primary);
        transition: width var(--m3e-spring-spatial-default, 500ms cubic-bezier(0.2, 0, 0, 1));
      }

      /* Vertical Route Timeline */
      .route-section-label {
        font-size: 12.5px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface-variant);
      }

      .route-timeline {
        display: flex;
        flex-direction: column;
        padding: 0;
        background: transparent;
        border-radius: 0;
      }

      .stops-loading,
      .stops-empty {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 20px 8px;
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .stop-row {
        display: flex;
        align-items: center;
        gap: 14px;
        min-height: 48px;
        padding: 0 4px;
      }

      .stop-rail {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        align-self: stretch;
        width: 32px;
        flex-shrink: 0;
      }

      .rail-bar {
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
        top: 0;
        bottom: 0;
        width: 14px;
        background-color: var(--md-sys-color-primary);
      }

      .stop-row.is-first .rail-bar {
        top: 50%;
        border-radius: 7px 7px 0 0;
      }

      .stop-row.is-last .rail-bar {
        bottom: 50%;
        border-radius: 0 0 7px 7px;
      }

      .stop-row.is-first.is-last .rail-bar {
        display: none;
      }

      .stop-row.passed .rail-bar {
        background-color: color-mix(
          in srgb,
          var(--md-sys-color-primary) 28%,
          var(--md-sys-color-surface-container-highest)
        );
      }

      .stop-row.current .rail-bar {
        background: linear-gradient(
          to bottom,
          color-mix(
            in srgb,
            var(--md-sys-color-primary) 28%,
            var(--md-sys-color-surface-container-highest)
          )
            50%,
          var(--md-sys-color-primary) 50%
        );
      }

      .stop-node {
        position: relative;
        z-index: 1;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background-color: color-mix(
          in srgb,
          var(--md-sys-color-surface, #ffffff) 78%,
          transparent
        );
        flex-shrink: 0;
      }

      .stop-row.passed .stop-node {
        opacity: 0.7;
      }

      .stop-row.is-major:not(.is-first):not(.is-last) .stop-node {
        width: 14px;
        height: 14px;
        background-color: var(--md-sys-color-surface, #ffffff);
        border: 3px solid var(--md-sys-color-primary);
        box-sizing: border-box;
        opacity: 1;
      }

      .stop-row.is-first .stop-node,
      .stop-row.is-last .stop-node {
        width: 18px;
        height: 18px;
        background-color: var(--md-sys-color-surface, #ffffff);
        border: 4px solid var(--md-sys-color-primary);
        box-sizing: border-box;
        opacity: 1;
      }

      .stop-row.passed.is-major .stop-node {
        border-color: color-mix(
          in srgb,
          var(--md-sys-color-primary) 28%,
          var(--md-sys-color-surface-container-highest)
        );
      }

      .stop-train-badge {
        position: relative;
        z-index: 2;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        flex-shrink: 0;
        box-sizing: border-box;
        background-color: var(--md-sys-color-surface, #ffffff);
        border: 2.5px solid var(--md-sys-color-primary);
        color: var(--md-sys-color-primary);
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
      }

      .stop-train-badge ha-icon {
        --mdc-icon-size: 16px;
      }

      .stop-main {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .stop-name {
        font-size: 15px;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .stop-row.passed .stop-name,
      .stop-row.passed .stop-trailing {
        color: var(--md-sys-color-on-surface-variant);
        opacity: 0.65;
      }

      .stop-row.current .stop-name {
        font-weight: 600;
        color: var(--md-sys-color-on-surface);
      }

      .user-stop-tag {
        flex-shrink: 0;
        padding: 2px 8px;
        border-radius: 10px;
        font-size: 10.5px;
        font-weight: 600;
        background-color: var(--md-sys-color-tertiary-container);
        color: var(--md-sys-color-on-tertiary-container);
      }

      .stop-trailing {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      .stop-time {
        font-size: 15px;
        font-weight: 500;
      }

      .stop-bin {
        padding: 2px 6px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 600;
        background-color: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface-variant);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-train-card': M3eTrainCard;
  }
}
