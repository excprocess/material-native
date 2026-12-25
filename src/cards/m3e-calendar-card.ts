import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant, M3ECalendarCardConfig } from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { openModalDialog, closeModalDialog, forceCloseDialog } from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { onM3ESwitchPointerDown } from '../utils/m3e-switch-drag';
import { SwipeRowController } from '../utils/swipe-row';
import { m3eCollapsibleStyles } from '../utils/m3e-collapsible';
import '../components/m3e-popup-header';
import '../components/m3e-dialog';

// HA CalendarEntityFeature bitmask
const CAL_FEATURE_CREATE = 1;
const CAL_FEATURE_DELETE = 2;
const CAL_FEATURE_UPDATE = 4;

const SWIPE_OPEN_X = -108;
const SWIPE_OPEN_SINGLE_X = -56;

const CALENDAR_DOT_COLORS = [
  'var(--md-sys-color-primary, #B5C4FF)',
  'var(--md-sys-color-tertiary, #E3C36D)',
  '#4A8FD4',
  'var(--md-sys-color-secondary, #C0C5E0)',
  '#7BD389',
  '#FF8A80',
];

interface RawHaCalendarEvent {
  summary?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  description?: string;
  location?: string;
  uid?: string;
  recurrence_id?: string;
  rrule?: string;
  editable?: boolean;
  read_only?: boolean;
  readonly?: boolean;
}

interface CalendarEventItem {
  key: string;
  uid?: string;
  recurrenceId?: string;
  rrule?: string;
  entityId: string;
  title: string;
  location: string;
  description: string;
  allDay: boolean;
  startRaw: string;
  endRaw: string;
  startDateKey: string;
  endDateKey: string; // inclusive YYYY-MM-DD
  timeLabel: string;
  endTimeLabel: string;
  sortMinutes: number;
  editable?: boolean;
  readOnly?: boolean;
}

interface CalendarEventLike {
  entityId?: string;
  entity_id?: string;
  uid?: string;
  editable?: boolean;
  readOnly?: boolean;
  read_only?: boolean;
  readonly?: boolean;
}

interface CalendarReadOnlyConfig {
  editable?: boolean;
  read_only?: boolean;
  readonly?: boolean;
}

function checkCalendarEventCapability(
  hass: HomeAssistant | undefined,
  event: CalendarEventLike | null | undefined,
  calendarEntityId: string | undefined,
  featureCheck: (features: number) => boolean,
  cardConfig?: CalendarReadOnlyConfig,
): boolean {
  if (!hass?.states || !event) return false;
  if (
    event.editable === false ||
    event.readOnly === true ||
    event.read_only === true ||
    event.readonly === true ||
    cardConfig?.editable === false ||
    cardConfig?.read_only === true ||
    cardConfig?.readonly === true
  ) {
    return false;
  }
  const uid = typeof event.uid === 'string' ? event.uid.trim() : '';
  if (!uid) return false;

  const entityId = (event.entity_id || event.entityId || calendarEntityId || '').trim();
  if (!entityId) return false;

  const stateObj = hass.states[entityId];
  if (!stateObj) return false;
  const st = String(stateObj.state ?? '').toLowerCase();
  if (st === 'unavailable' || st === 'unknown') return false;
  if (
    stateObj.attributes?.read_only === true ||
    stateObj.attributes?.readonly === true ||
    stateObj.attributes?.editable === false
  ) {
    return false;
  }

  const features = Number(stateObj.attributes?.supported_features ?? 0);
  return featureCheck(features);
}

/**
 * Single source of truth: returns true when the event's source calendar supports
 * UPDATE_EVENT (bit 4) OR CREATE_EVENT + DELETE_EVENT (bits 1+2, delete+recreate flow)
 * and the event has a valid uid.
 */
export function canEditCalendarEvent(
  hass: HomeAssistant | undefined,
  event: CalendarEventLike | null | undefined,
  calendarEntityId?: string,
  cardConfig?: CalendarReadOnlyConfig,
): boolean {
  return checkCalendarEventCapability(
    hass,
    event,
    calendarEntityId,
    (features) =>
      (features & CAL_FEATURE_UPDATE) !== 0 ||
      ((features & CAL_FEATURE_CREATE) !== 0 && (features & CAL_FEATURE_DELETE) !== 0),
    cardConfig,
  );
}

/** Single source of truth: returns true only if the event's source calendar supports DELETE_EVENT and event has a valid uid. */
export function canDeleteCalendarEvent(
  hass: HomeAssistant | undefined,
  event: CalendarEventLike | null | undefined,
  calendarEntityId?: string,
  cardConfig?: CalendarReadOnlyConfig,
): boolean {
  return checkCalendarEventCapability(
    hass,
    event,
    calendarEntityId,
    (features) => (features & CAL_FEATURE_DELETE) !== 0,
    cardConfig,
  );
}

interface CalendarMeta {
  entityId: string;
  name: string;
  color: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

interface PopupDraft {
  mode: 'create' | 'edit';
  entityId: string;
  uid?: string;
  recurrenceId?: string;
  title: string;
  location: string;
  description: string;
  allDay: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (inclusive)
  startDatetime: string; // YYYY-MM-DD HH:MM:SS (ha-form datetime)
  endDatetime: string; // YYYY-MM-DD HH:MM:SS (ha-form datetime)
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

const toDateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const parseDateKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const addDaysKey = (key: string, delta: number): string => {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + delta);
  return toDateKey(d);
};

const toHaDatetime = (d: Date): string =>
  `${toDateKey(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

const haDatetimeToIso = (val: string): string => {
  if (!val) return new Date().toISOString();
  const normalized = val.includes('T') ? val : val.replace(' ', 'T');
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
};

@customElement('m3e-calendar-card')
export class M3ECalendarCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ECalendarCardConfig;

  @state() private _viewYear = new Date().getFullYear();
  @state() private _viewMonth = new Date().getMonth();
  @state() private _weekAnchor = toDateKey(new Date());
  @state() private _compactExpanded = false;
  @state() private _rangeStart = toDateKey(new Date());
  @state() private _rangeEnd = toDateKey(new Date());
  @state() private _pickingEnd = false;
  @state() private _groupByCalendar = true;
  @state() private _expandedCalendars: Record<string, boolean> = {};

  @state() private _eventsByDate: Record<string, CalendarEventItem[]> = {};
  @state() private _loading = false;

  @state() private _popupOpen = false;
  @state() private _isClosing = false;
  @state() private _draft: PopupDraft | null = null;
  @state() private _saving = false;
  @state() private _confirmDelete = false;
  @state() private _popupError = '';

  // Dedicated M3E Event Detail sub-popup (Two-Phase Close Lifecycle)
  @state() private _detailOpen = false;
  @state() private _detailMounted = false;
  @state() private _detailEvent: CalendarEventItem | null = null;
  @state() private _detailConfirmDelete = false;

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;

  private _fetchedWindowKey = '';
  private _fetchPromise: Promise<void> | null = null;
  private readonly _swipe = new SwipeRowController(this);

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-calendar-card-editor');
    return document.createElement('m3e-calendar-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3ECalendarCardConfig {
    const calendars = hass
      ? Object.keys(hass.states).filter((id) => id.startsWith('calendar.')).slice(0, 3)
      : [];
    return {
      type: 'custom:m3e-calendar-card',
      entities: calendars,
      default_view: 'calendar',
      initial_days: 1,
      show_create_button: true,
    };
  }

  public setConfig(config: M3ECalendarCardConfig): void {
    const span = Math.max(1, Math.min(31, Number(config.initial_days ?? 1)));
    const today = toDateKey(new Date());
    this._config = {
      default_view: 'calendar',
      date_picker_mode: 'full',
      initial_days: span,
      show_create_button: true,
      ...config,
    };
    this._groupByCalendar = this._config.default_view !== 'chronological';
    this._rangeStart = today;
    this._rangeEnd = addDaysKey(today, span - 1);
    this._weekAnchor = today;
    this._compactExpanded = false;
    this._fetchedWindowKey = '';
  }

  private get _pickerMode(): 'full' | 'compact' | 'hidden' {
    const mode = this._config?.date_picker_mode;
    return mode === 'compact' || mode === 'hidden' ? mode : 'full';
  }

  public getCardSize(): number {
    const mode = this._pickerMode;
    if (mode === 'hidden') return 3;
    if (mode === 'compact') return 4;
    return 6;
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto',
    };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    forceCloseDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
      this._isClosing = false;
    });
  }

  protected updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (
      changed.has('hass') ||
      changed.has('_config') ||
      changed.has('_viewYear') ||
      changed.has('_viewMonth') ||
      changed.has('_weekAnchor')
    ) {
      this._ensureEventsFetched();
    }
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _getCalendarMetas(): CalendarMeta[] {
    if (!this.hass) return [];
    const configured = [
      ...(Array.isArray(this._config?.entities) ? this._config!.entities : []),
      ...(this._config?.entity ? [this._config.entity] : []),
    ].filter((id) => Boolean(id) && id.startsWith('calendar.'));

    const ids =
      configured.length > 0
        ? Array.from(new Set(configured))
        : Object.keys(this.hass.states)
            .filter((id) => id.startsWith('calendar.'))
            .sort();

    return ids.map((entityId, index) => {
      const stateObj: HassEntity | undefined = this.hass?.states[entityId];
      const features = Number(stateObj?.attributes?.supported_features ?? 0);
      return {
        entityId,
        name: String(stateObj?.attributes?.friendly_name || entityId.replace(/^calendar\./, '')),
        color: CALENDAR_DOT_COLORS[index % CALENDAR_DOT_COLORS.length],
        canCreate: (features & CAL_FEATURE_CREATE) !== 0,
        canUpdate: (features & CAL_FEATURE_UPDATE) !== 0,
        canDelete: (features & CAL_FEATURE_DELETE) !== 0,
      };
    });
  }

  private _computeFetchWindow(): { startIso: string; endIso: string; cacheKey: string } {
    const monthStart = new Date(this._viewYear, this._viewMonth, 1);
    const monthEnd = new Date(this._viewYear, this._viewMonth + 1, 0);
    const rangeStartD = parseDateKey(this._rangeStart);
    const rangeEndD = parseDateKey(this._rangeEnd || this._rangeStart);
    const weekAnchorD = parseDateKey(this._weekAnchor || this._rangeStart);

    const minD = new Date(
      Math.min(monthStart.getTime(), rangeStartD.getTime(), weekAnchorD.getTime()),
    );
    const maxD = new Date(
      Math.max(monthEnd.getTime(), rangeEndD.getTime(), weekAnchorD.getTime()),
    );
    minD.setDate(minD.getDate() - 7);
    maxD.setDate(maxD.getDate() + 8);

    const startIso = minD.toISOString();
    const endIso = maxD.toISOString();
    const ids = this._getCalendarMetas()
      .map((m) => m.entityId)
      .join(',');
    return {
      startIso,
      endIso,
      cacheKey: `${this._viewYear}-${this._viewMonth}|${toDateKey(minD)}..${toDateKey(maxD)}|${ids}`,
    };
  }

  private async _ensureEventsFetched(force = false): Promise<void> {
    if (!this.hass || typeof this.hass.callApi !== 'function') return;
    const metas = this._getCalendarMetas();
    if (metas.length === 0) {
      this._eventsByDate = {};
      return;
    }

    const { startIso, endIso, cacheKey } = this._computeFetchWindow();
    if (!force && cacheKey === this._fetchedWindowKey) return;
    if (this._fetchPromise && !force) return;

    this._fetchedWindowKey = cacheKey;
    this._loading = true;

    const run = async () => {
      try {
        const results = await Promise.all(
          metas.map(async (meta) => {
            try {
              const path = `calendars/${encodeURIComponent(meta.entityId)}?start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`;
              const rows = await this.hass!.callApi!<RawHaCalendarEvent[]>('GET', path);
              return { entityId: meta.entityId, rows: Array.isArray(rows) ? rows : [] };
            } catch {
              return { entityId: meta.entityId, rows: [] as RawHaCalendarEvent[] };
            }
          }),
        );

        const nextByDate: Record<string, CalendarEventItem[]> = {};
        for (const { entityId, rows } of results) {
          for (let idx = 0; idx < rows.length; idx++) {
            const parsed = this._normalizeEvent(entityId, rows[idx], idx);
            if (!parsed) continue;
            let cursor = parsed.startDateKey;
            let guard = 0;
            while (cursor <= parsed.endDateKey && guard < 62) {
              if (!nextByDate[cursor]) nextByDate[cursor] = [];
              nextByDate[cursor].push(parsed);
              cursor = addDaysKey(cursor, 1);
              guard++;
            }
          }
        }

        for (const key of Object.keys(nextByDate)) {
          nextByDate[key].sort((a, b) => a.sortMinutes - b.sortMinutes);
        }
        this._eventsByDate = nextByDate;
      } finally {
        this._loading = false;
        this._fetchPromise = null;
      }
    };

    this._fetchPromise = run();
    await this._fetchPromise;
  }

  private _normalizeEvent(
    entityId: string,
    raw: RawHaCalendarEvent,
    idx: number,
  ): CalendarEventItem | null {
    const startRaw = raw.start?.dateTime ?? raw.start?.date ?? '';
    const endRaw = raw.end?.dateTime ?? raw.end?.date ?? '';
    if (!startRaw) return null;

    const allDay = Boolean(raw.start?.date && !raw.start?.dateTime);
    const it = this._isIt;
    let startDateKey = '';
    let endDateKey = '';
    let timeLabel = '';
    let endTimeLabel = '';
    let sortMinutes = 0;

    if (allDay) {
      startDateKey = startRaw.slice(0, 10);
      const rawEnd = (endRaw || startRaw).slice(0, 10);
      // HA all-day end.date is exclusive
      endDateKey = rawEnd > startDateKey ? addDaysKey(rawEnd, -1) : startDateKey;
      timeLabel = it ? 'Tutto il g.' : 'All day';
      sortMinutes = -1;
    } else {
      const sd = new Date(startRaw);
      const ed = endRaw ? new Date(endRaw) : new Date(sd.getTime() + 3600000);
      if (Number.isNaN(sd.getTime())) return null;
      startDateKey = toDateKey(sd);
      endDateKey = !Number.isNaN(ed.getTime()) && toDateKey(ed) >= startDateKey ? toDateKey(ed) : startDateKey;
      // If event ends exactly at midnight 00:00 of next day, keep it on start day
      if (!Number.isNaN(ed.getTime()) && ed.getHours() === 0 && ed.getMinutes() === 0 && endDateKey > startDateKey) {
        endDateKey = addDaysKey(endDateKey, -1);
      }
      timeLabel = `${pad2(sd.getHours())}:${pad2(sd.getMinutes())}`;
      endTimeLabel = !Number.isNaN(ed.getTime()) ? `${pad2(ed.getHours())}:${pad2(ed.getMinutes())}` : '';
      sortMinutes = sd.getHours() * 60 + sd.getMinutes();
    }

    const uidPart = raw.uid || `${startRaw}-${raw.summary || idx}`;
    return {
      key: `${entityId}::${uidPart}`,
      uid: raw.uid,
      recurrenceId: raw.recurrence_id,
      rrule: raw.rrule,
      entityId,
      title: raw.summary || (it ? '(Senza titolo)' : '(Untitled)'),
      location: raw.location || '',
      description: raw.description || '',
      allDay,
      startRaw,
      endRaw,
      startDateKey,
      endDateKey,
      timeLabel,
      endTimeLabel,
      sortMinutes,
      editable: raw.editable,
      readOnly: raw.read_only === true || raw.readonly === true,
    };
  }

  private _formatShortDate(key: string): string {
    const it = this._isIt;
    const months = it
      ? ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const [, m, d] = key.split('-').map(Number);
    return `${d} ${months[(m || 1) - 1]}`;
  }

  private _formatMonthHeader(year: number, month: number): string {
    const it = this._isIt;
    const months = it
      ? ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[month]} ${year}`;
  }

  private _collectRangeEvents(): Array<CalendarEventItem & { dateKey: string }> {
    const start = this._rangeStart;
    const end = this._rangeEnd || this._rangeStart;
    const result: Array<CalendarEventItem & { dateKey: string }> = [];
    const seen = new Set<string>();

    let cursor = start;
    let guard = 0;
    while (cursor <= end && guard < 62) {
      const items = this._eventsByDate[cursor] || [];
      for (const ev of items) {
        if (seen.has(ev.key)) continue;
        seen.add(ev.key);
        result.push({ ...ev, dateKey: cursor });
      }
      cursor = addDaysKey(cursor, 1);
      guard++;
    }
    return result;
  }

  private _onDayClick(key: string): void {
    this._swipe.close();
    if (!this._pickingEnd) {
      this._rangeStart = key;
      this._rangeEnd = key;
      this._pickingEnd = true;
    } else {
      if (key < this._rangeStart) {
        this._rangeEnd = this._rangeStart;
        this._rangeStart = key;
      } else {
        this._rangeEnd = key;
      }
      this._pickingEnd = false;
    }
    this._ensureEventsFetched();
  }

  private _shiftMonth(delta: number): void {
    let m = this._viewMonth + delta;
    let y = this._viewYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    this._viewMonth = m;
    this._viewYear = y;
  }

  private _shiftWeek(deltaWeeks: number): void {
    const next = addDaysKey(this._weekAnchor || this._rangeStart, deltaWeeks * 7);
    this._weekAnchor = next;
    const d = parseDateKey(next);
    this._viewYear = d.getFullYear();
    this._viewMonth = d.getMonth();
  }

  private _jumpToToday(): void {
    const today = toDateKey(new Date());
    const span = Math.max(1, Math.min(31, Number(this._config?.initial_days ?? 1)));
    this._weekAnchor = today;
    this._rangeStart = today;
    this._rangeEnd = addDaysKey(today, span - 1);
    this._pickingEnd = false;
    const d = parseDateKey(today);
    this._viewYear = d.getFullYear();
    this._viewMonth = d.getMonth();
    this._ensureEventsFetched();
  }

  private _getWeekKeys(anchorKey: string): string[] {
    const d = parseDateKey(anchorKey);
    const mondayOffset = (d.getDay() + 6) % 7;
    const monday = addDaysKey(anchorKey, -mondayOffset);
    const out: string[] = [];
    for (let i = 0; i < 7; i++) {
      out.push(addDaysKey(monday, i));
    }
    return out;
  }

  private _openDetailPopup(ev: CalendarEventItem): void {
    this._detailEvent = ev;
    this._detailConfirmDelete = false;
    this._popupError = '';
    this._detailMounted = true;
    this._detailOpen = true;
  }

  private _transitionDetailToEdit(ev: CalendarEventItem): void {
    this._detailOpen = false;
    this._detailMounted = false;
    this._detailEvent = null;
    this._detailConfirmDelete = false;
    void this._openEditPopup(ev);
  }

  private _formatEventDetailSchedule(ev: CalendarEventItem): { primary: string; secondary?: string } {
    const it = this._isIt;
    const isMultiDay = ev.startDateKey !== ev.endDateKey;
    if (ev.allDay) {
      if (isMultiDay) {
        return {
          primary: `${this._formatShortDate(ev.startDateKey)} – ${this._formatShortDate(ev.endDateKey)}`,
          secondary: it ? 'Tutto il giorno' : 'All day',
        };
      }
      return {
        primary: `${this._formatShortDate(ev.startDateKey)} • ${it ? 'Tutto il giorno' : 'All day'}`,
      };
    }

    const sd = new Date(ev.startRaw);
    const ed = ev.endRaw ? new Date(ev.endRaw) : null;
    let durationLabel = '';
    if (!Number.isNaN(sd.getTime()) && ed && !Number.isNaN(ed.getTime())) {
      const mins = Math.round((ed.getTime() - sd.getTime()) / 60000);
      if (mins > 0 && mins < 24 * 60) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        durationLabel = h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
      }
    }

    if (isMultiDay) {
      return {
        primary: `${this._formatShortDate(ev.startDateKey)} ${ev.timeLabel} – ${this._formatShortDate(ev.endDateKey)} ${ev.endTimeLabel}`,
      };
    }

    const timeSpan = ev.endTimeLabel ? `${ev.timeLabel} – ${ev.endTimeLabel}` : ev.timeLabel;
    return {
      primary: this._formatShortDate(ev.startDateKey),
      secondary: durationLabel ? `${timeSpan} (${durationLabel})` : timeSpan,
    };
  }

  private _formatRecurrence(rrule?: string): string {
    const it = this._isIt;
    if (!rrule) return it ? 'Evento ricorrente' : 'Recurring event';
    const upper = rrule.toUpperCase();
    if (upper.includes('FREQ=DAILY')) return it ? 'Ogni giorno' : 'Repeats daily';
    if (upper.includes('FREQ=WEEKLY')) return it ? 'Ogni settimana' : 'Repeats weekly';
    if (upper.includes('FREQ=MONTHLY')) return it ? 'Ogni mese' : 'Repeats monthly';
    if (upper.includes('FREQ=YEARLY')) return it ? 'Ogni anno' : 'Repeats yearly';
    return it ? 'Evento ricorrente' : 'Recurring event';
  }

  private _toggleCalendarGroup(entityId: string): void {
    const current = this._expandedCalendars[entityId] !== false;
    this._expandedCalendars = {
      ...this._expandedCalendars,
      [entityId]: !current,
    };
  }

  // --- Popup Open / Close ---

  private async _openEditPopup(ev: CalendarEventItem, originRect?: DOMRect): Promise<void> {
    let startDatetime: string;
    let endDatetime: string;
    if (ev.allDay) {
      startDatetime = `${ev.startDateKey} 09:00:00`;
      endDatetime = `${ev.endDateKey} 10:00:00`;
    } else {
      const sd = new Date(ev.startRaw);
      const ed = ev.endRaw ? new Date(ev.endRaw) : new Date(sd.getTime() + 3600000);
      startDatetime = toHaDatetime(sd);
      endDatetime = toHaDatetime(ed);
    }

    this._draft = {
      mode: 'edit',
      entityId: ev.entityId,
      uid: ev.uid,
      recurrenceId: ev.recurrenceId,
      title: ev.title,
      location: ev.location,
      description: ev.description,
      allDay: ev.allDay,
      startDate: ev.startDateKey,
      endDate: ev.endDateKey,
      startDatetime,
      endDatetime,
    };
    this._popupError = '';
    this._confirmDelete = false;
    await this._showDialog(originRect);
  }

  private async _openCreatePopup(originRect?: DOMRect): Promise<void> {
    const metas = this._getCalendarMetas();
    const writable = metas.find((m) => m.canCreate) ?? metas[0];
    if (!writable) return;

    const baseDate = this._rangeStart || toDateKey(new Date());
    this._draft = {
      mode: 'create',
      entityId: writable.entityId,
      title: '',
      location: '',
      description: '',
      allDay: false,
      startDate: baseDate,
      endDate: baseDate,
      startDatetime: `${baseDate} 09:00:00`,
      endDatetime: `${baseDate} 10:00:00`,
    };
    this._popupError = '';
    this._confirmDelete = false;
    await this._showDialog(originRect);
  }

  private async _showDialog(originRect?: DOMRect): Promise<void> {
    this._popupOpen = true;
    this._isClosing = false;
    await this.updateComplete;
    if (this._dialogEl && this._surfaceEl) {
      openModalDialog(this._dialogEl, this._surfaceEl, {
        originRect,
        onRequestClose: () => this._closePopup(),
        onForceReset: () => {
          this._popupOpen = false;
          this._isClosing = false;
        },
      });
    }
  }

  private _closePopup(): void {
    if (!this._dialogEl || this._isClosing) return;
    this._isClosing = true;
    this._confirmDelete = false;
    closeModalDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
      this._isClosing = false;
      this._draft = null;
    });
  }

  // --- Save & Delete Event ---

  private async _saveDraft(): Promise<void> {
    if (!this.hass || !this._draft || this._saving) return;
    const it = this._isIt;
    const summary = this._draft.title.trim();
    if (!summary) {
      this._popupError = it ? 'Inserisci un titolo per l’evento' : 'Enter an event title';
      return;
    }

    this._saving = true;
    this._popupError = '';

    try {
      const dtstart = this._draft.allDay
        ? this._draft.startDate
        : haDatetimeToIso(this._draft.startDatetime);
      const dtend = this._draft.allDay
        ? addDaysKey(this._draft.endDate >= this._draft.startDate ? this._draft.endDate : this._draft.startDate, 1)
        : haDatetimeToIso(this._draft.endDatetime);

      const eventPayload: Record<string, unknown> = {
        summary,
        dtstart,
        dtend,
      };
      if (this._draft.location.trim()) eventPayload.location = this._draft.location.trim();
      if (this._draft.description.trim()) eventPayload.description = this._draft.description.trim();

      if (this._draft.mode === 'create') {
        if (typeof this.hass.callWS === 'function') {
          await this.hass.callWS({
            type: 'calendar/event/create',
            entity_id: this._draft.entityId,
            event: eventPayload,
          });
        } else {
          await this.hass.callService('calendar', 'create_event', {
            entity_id: this._draft.entityId,
            summary,
            ...(this._draft.allDay
              ? { start_date: dtstart, end_date: dtend }
              : { start_date_time: dtstart, end_date_time: dtend }),
            ...(this._draft.location.trim() ? { location: this._draft.location.trim() } : {}),
            ...(this._draft.description.trim() ? { description: this._draft.description.trim() } : {}),
          });
        }
      } else {
        const meta = this._getCalendarMetas().find((m) => m.entityId === this._draft!.entityId);
        if (!this._draft.uid || typeof this.hass.callWS !== 'function') {
          throw new Error(it ? 'Questo calendario non supporta la modifica' : 'This calendar does not support editing');
        }
        if (meta?.canUpdate) {
          await this.hass.callWS({
            type: 'calendar/event/update',
            entity_id: this._draft.entityId,
            uid: this._draft.uid,
            ...(this._draft.recurrenceId ? { recurrence_id: this._draft.recurrenceId } : {}),
            event: eventPayload,
          });
        } else if (meta?.canDelete && meta?.canCreate) {
          await this.hass.callWS({
            type: 'calendar/event/delete',
            entity_id: this._draft.entityId,
            uid: this._draft.uid,
            ...(this._draft.recurrenceId ? { recurrence_id: this._draft.recurrenceId } : {}),
          });
          await this.hass.callWS({
            type: 'calendar/event/create',
            entity_id: this._draft.entityId,
            event: eventPayload,
          });
        } else {
          throw new Error(it ? 'Questo calendario non supporta la modifica' : 'This calendar does not support editing');
        }
      }

      await this._ensureEventsFetched(true);
      this._closePopup();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      this._popupError = msg || (it ? 'Errore durante il salvataggio' : 'Failed to save event');
    } finally {
      this._saving = false;
    }
  }

  private async _deleteEvent(ev: { entityId: string; uid?: string; recurrenceId?: string }): Promise<void> {
    if (!this.hass || typeof this.hass.callWS !== 'function' || !ev.uid) return;
    const it = this._isIt;
    this._saving = true;
    this._popupError = '';
    try {
      await this.hass.callWS({
        type: 'calendar/event/delete',
        entity_id: ev.entityId,
        uid: ev.uid,
        ...(ev.recurrenceId ? { recurrence_id: ev.recurrenceId } : {}),
      });
      this._swipe.close();
      await this._ensureEventsFetched(true);
      if (this._popupOpen) this._closePopup();
      if (this._detailOpen) this._detailOpen = false;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      this._popupError = msg || (it ? 'Impossibile eliminare l’evento' : 'Failed to delete event');
    } finally {
      this._saving = false;
    }
  }

  // --- Rendering ---

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;
    const metas = this._getCalendarMetas();
    const metaMap = new Map(metas.map((m) => [m.entityId, m]));
    const canAnyCreate =
      this._config.show_create_button !== false && metas.some((m) => m.canCreate);

    const rangeLabel =
      this._rangeEnd && this._rangeEnd !== this._rangeStart
        ? `${this._formatShortDate(this._rangeStart)} – ${this._formatShortDate(this._rangeEnd)}`
        : this._formatShortDate(this._rangeStart);

    const events = this._collectRangeEvents();
    const countLabel = it
      ? events.length === 1
        ? '1 impegno'
        : `${events.length} impegni`
      : events.length === 1
        ? '1 event'
        : `${events.length} events`;

    const pickerMode = this._pickerMode;

    return html`
      <ha-card class="m3e-card ${pickerMode === 'hidden' ? 'is-picker-hidden' : ''}">
        ${pickerMode === 'full'
          ? html`
              <header class="cal-header">
                <div class="cal-range-col">
                  <span class="cal-eyebrow">
                    ${it ? 'Periodo selezionato' : 'Selected range'}
                  </span>
                  <h2 class="cal-range-title">${rangeLabel}</h2>
                </div>

                <div class="cal-nav">
                  <button
                    type="button"
                    class="nav-icon-btn"
                    aria-label=${it ? 'Mese precedente' : 'Previous month'}
                    @click=${() => this._shiftMonth(-1)}
                  >
                    <ha-icon icon="mdi:chevron-left"></ha-icon>
                  </button>
                  <span class="cal-month-label"
                    >${this._formatMonthHeader(this._viewYear, this._viewMonth)}</span
                  >
                  <button
                    type="button"
                    class="nav-icon-btn"
                    aria-label=${it ? 'Mese successivo' : 'Next month'}
                    @click=${() => this._shiftMonth(1)}
                  >
                    <ha-icon icon="mdi:chevron-right"></ha-icon>
                  </button>
                  ${canAnyCreate
                    ? html`
                        <button
                          type="button"
                          class="add-fab-btn"
                          aria-label=${it ? 'Nuovo evento' : 'New event'}
                          @pointerdown=${m3ePress}
                          @click=${(e: MouseEvent) =>
                            this._openCreatePopup(
                              (e.currentTarget as HTMLElement).getBoundingClientRect(),
                            )}
                        >
                          <ha-icon icon="mdi:plus"></ha-icon>
                        </button>
                      `
                    : nothing}
                </div>
              </header>

              <section
                class="cal-grid-wrap"
                aria-label=${it ? 'Selettore intervallo date' : 'Date range picker'}
              >
                <div class="cal-weekdays">
                  ${(it ? ['L', 'M', 'M', 'G', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']).map(
                    (d) => html`<span class="cal-weekday">${d}</span>`,
                  )}
                </div>
                <div class="cal-days-grid" role="grid">
                  ${this._renderMonthDays(metaMap)}
                </div>
              </section>
            `
          : pickerMode === 'compact'
            ? this._renderCompactDatePicker(metaMap, canAnyCreate)
            : nothing}

        <section class="events-section" aria-label=${it ? 'Impegni nel periodo' : 'Events in range'}>
          <div class="mode-bar">
            <span class="events-count">${this._loading ? '...' : countLabel}</span>

            <div class="mode-bar-actions">
              <div class="m3e-segmented-btn cal-mode-seg" role="group">
                <button
                  type="button"
                  class="m3e-seg-option ${this._groupByCalendar ? 'active' : ''}"
                  aria-pressed=${String(this._groupByCalendar)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._groupByCalendar = true;
                  }}
                >
                  <span class="m3e-seg-check-wrap ${this._groupByCalendar ? 'is-shown' : ''}">
                    <ha-icon class="m3e-seg-check" icon="mdi:check"></ha-icon>
                  </span>
                  <span>${it ? 'Calendari' : 'Calendars'}</span>
                </button>
                <button
                  type="button"
                  class="m3e-seg-option ${!this._groupByCalendar ? 'active' : ''}"
                  aria-pressed=${String(!this._groupByCalendar)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._groupByCalendar = false;
                  }}
                >
                  <span class="m3e-seg-check-wrap ${!this._groupByCalendar ? 'is-shown' : ''}">
                    <ha-icon class="m3e-seg-check" icon="mdi:check"></ha-icon>
                  </span>
                  <span>${it ? 'Cronologico' : 'Timeline'}</span>
                </button>
              </div>
              ${pickerMode === 'hidden' && canAnyCreate
                ? html`
                    <button
                      type="button"
                      class="add-fab-btn"
                      aria-label=${it ? 'Nuovo evento' : 'New event'}
                      @pointerdown=${m3ePress}
                      @click=${(e: MouseEvent) =>
                        this._openCreatePopup(
                          (e.currentTarget as HTMLElement).getBoundingClientRect(),
                        )}
                    >
                      <ha-icon icon="mdi:plus"></ha-icon>
                    </button>
                  `
                : nothing}
            </div>
          </div>

          <div class="events-list-container">
            ${this._renderEventsList(events, metas, metaMap)}
          </div>
        </section>
      </ha-card>

      ${this._renderPopup(metas)}
      ${this._renderDetailPopup(metaMap)}
    `;
  }

  private _renderCompactDatePicker(metaMap: Map<string, CalendarMeta>, canAnyCreate: boolean) {
    const it = this._isIt;
    const todayKey = toDateKey(new Date());
    const weekKeys = this._getWeekKeys(this._weekAnchor || this._rangeStart);
    const hasTodayInWeek = weekKeys.includes(todayKey);
    const midDate = parseDateKey(weekKeys[3]);
    const headerLabel = this._compactExpanded
      ? this._formatMonthHeader(this._viewYear, this._viewMonth)
      : this._formatMonthHeader(midDate.getFullYear(), midDate.getMonth());
    const weekdays = it ? ['L', 'M', 'M', 'G', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const endKey = this._rangeEnd || this._rangeStart;
    const hasRange = endKey !== this._rangeStart;

    return html`
      <section
        class="cal-compact-wrap"
        aria-label=${it ? 'Selettore settimanale compatto' : 'Compact week date picker'}
      >
        <header class="cal-compact-header">
          <div class="cal-compact-title-wrap">
            <span class="cal-compact-month">${headerLabel}</span>
            ${!hasTodayInWeek
              ? html`
                  <button
                    type="button"
                    class="compact-today-chip"
                    @pointerdown=${m3ePress}
                    @click=${() => this._jumpToToday()}
                  >
                    ${it ? 'Oggi' : 'Today'}
                  </button>
                `
              : nothing}
          </div>

          <div class="cal-nav">
            <button
              type="button"
              class="nav-icon-btn is-compact"
              aria-label=${this._compactExpanded
                ? it
                  ? 'Mese precedente'
                  : 'Previous month'
                : it
                  ? 'Settimana precedente'
                  : 'Previous week'}
              @click=${() =>
                this._compactExpanded ? this._shiftMonth(-1) : this._shiftWeek(-1)}
            >
              <ha-icon icon="mdi:chevron-left"></ha-icon>
            </button>
            <button
              type="button"
              class="nav-icon-btn is-compact"
              aria-label=${this._compactExpanded
                ? it
                  ? 'Mese successivo'
                  : 'Next month'
                : it
                  ? 'Settimana successiva'
                  : 'Next week'}
              @click=${() =>
                this._compactExpanded ? this._shiftMonth(1) : this._shiftWeek(1)}
            >
              <ha-icon icon="mdi:chevron-right"></ha-icon>
            </button>
            <button
              type="button"
              class="nav-icon-btn is-compact compact-expand-btn ${this._compactExpanded ? 'is-expanded' : ''}"
              aria-expanded=${String(this._compactExpanded)}
              aria-label=${this._compactExpanded
                ? it
                  ? 'Comprimi vista mensile'
                  : 'Collapse month view'
                : it
                  ? 'Espandi vista mensile'
                  : 'Expand month view'}
              @click=${() => {
                this._compactExpanded = !this._compactExpanded;
              }}
            >
              <ha-icon icon="mdi:chevron-down"></ha-icon>
            </button>
            ${canAnyCreate
              ? html`
                  <button
                    type="button"
                    class="add-fab-btn is-compact"
                    aria-label=${it ? 'Nuovo evento' : 'New event'}
                    @pointerdown=${m3ePress}
                    @click=${(e: MouseEvent) =>
                      this._openCreatePopup(
                        (e.currentTarget as HTMLElement).getBoundingClientRect(),
                      )}
                  >
                    <ha-icon icon="mdi:plus"></ha-icon>
                  </button>
                `
              : nothing}
          </div>
        </header>

        ${this._compactExpanded
          ? html`
              <div class="cal-grid-wrap">
                <div class="cal-weekdays">
                  ${weekdays.map((d) => html`<span class="cal-weekday">${d}</span>`)}
                </div>
                <div class="cal-days-grid" role="grid">
                  ${this._renderMonthDays(metaMap)}
                </div>
              </div>
            `
          : html`
              <div class="cal-week-strip" role="grid">
                ${weekKeys.map((key, colIndex) => {
                  const dayNum = Number(key.slice(8, 10));
                  const isStart = key === this._rangeStart;
                  const isEnd = key === endKey;
                  const isInRange = key > this._rangeStart && key < endKey;
                  const isToday = key === todayKey;
                  const dayEvents = this._eventsByDate[key] || [];
                  const uniqueCals = Array.from(new Set(dayEvents.map((e) => e.entityId))).slice(
                    0,
                    3,
                  );

                  let bandClass = '';
                  if (hasRange) {
                    if (isStart && !isEnd && colIndex !== 6) bandClass = 'band-start';
                    else if (isEnd && !isStart && colIndex !== 0) bandClass = 'band-end';
                    else if (isInRange) {
                      bandClass =
                        colIndex === 0
                          ? 'band-mid band-round-l'
                          : colIndex === 6
                            ? 'band-mid band-round-r'
                            : 'band-mid';
                    }
                  }

                  const btnClass =
                    isStart || isEnd
                      ? 'day-btn selected'
                      : isInRange
                        ? 'day-btn in-range'
                        : isToday
                          ? 'day-btn today'
                          : 'day-btn';

                  return html`
                    <div class="compact-day-col">
                      <span class="cal-weekday">${weekdays[colIndex]}</span>
                      <div class="day-cell">
                        ${bandClass ? html`<div class="range-band ${bandClass}"></div>` : nothing}
                        <button
                          type="button"
                          class=${btnClass}
                          aria-selected=${String(isStart || isEnd || isInRange)}
                          @click=${() => this._onDayClick(key)}
                        >
                          <span>${dayNum}</span>
                          ${uniqueCals.length > 0
                            ? html`
                                <span class="day-dots">
                                  ${uniqueCals.map((cid) => {
                                    const dotColor =
                                      isStart || isEnd
                                        ? 'var(--md-sys-color-on-primary, #1C2D60)'
                                        : metaMap.get(cid)?.color ||
                                          'var(--md-sys-color-primary, #B5C4FF)';
                                    return html`<span
                                      class="day-dot"
                                      style="background:${dotColor}"
                                    ></span>`;
                                  })}
                                </span>
                              `
                            : nothing}
                        </button>
                      </div>
                    </div>
                  `;
                })}
              </div>
            `}
      </section>
    `;
  }

  private _renderMonthDays(metaMap: Map<string, CalendarMeta>) {
    const firstDay = new Date(this._viewYear, this._viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(this._viewYear, this._viewMonth + 1, 0).getDate();
    const todayKey = toDateKey(new Date());
    const endKey = this._rangeEnd || this._rangeStart;
    const cells = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push(html`<div class="day-spacer"></div>`);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${this._viewYear}-${pad2(this._viewMonth + 1)}-${pad2(day)}`;
      const isStart = key === this._rangeStart;
      const isEnd = key === endKey;
      const isInRange = key > this._rangeStart && key < endKey;
      const hasRange = endKey !== this._rangeStart;
      const isToday = key === todayKey;
      const colIndex = (startOffset + day - 1) % 7;

      const dayEvents = this._eventsByDate[key] || [];
      const uniqueCals = Array.from(new Set(dayEvents.map((e) => e.entityId))).slice(0, 3);

      let bandClass = '';
      if (hasRange) {
        if (isStart && !isEnd && colIndex !== 6) bandClass = 'band-start';
        else if (isEnd && !isStart && colIndex !== 0) bandClass = 'band-end';
        else if (isInRange) {
          bandClass =
            colIndex === 0 ? 'band-mid band-round-l' : colIndex === 6 ? 'band-mid band-round-r' : 'band-mid';
        }
      }

      const btnClass =
        isStart || isEnd
          ? 'day-btn selected'
          : isInRange
            ? 'day-btn in-range'
            : isToday
              ? 'day-btn today'
              : 'day-btn';

      cells.push(html`
        <div class="day-cell">
          ${bandClass ? html`<div class="range-band ${bandClass}"></div>` : nothing}
          <button
            type="button"
            class=${btnClass}
            aria-selected=${String(isStart || isEnd || isInRange)}
            @click=${() => this._onDayClick(key)}
          >
            <span>${day}</span>
            ${uniqueCals.length > 0
              ? html`
                  <span class="day-dots">
                    ${uniqueCals.map((cid) => {
                      const dotColor =
                        isStart || isEnd
                          ? 'var(--md-sys-color-on-primary, #1C2D60)'
                          : metaMap.get(cid)?.color || 'var(--md-sys-color-primary, #B5C4FF)';
                      return html`<span class="day-dot" style="background:${dotColor}"></span>`;
                    })}
                  </span>
                `
              : nothing}
          </button>
        </div>
      `);
    }

    return cells;
  }

  private _renderEventsList(
    events: Array<CalendarEventItem & { dateKey: string }>,
    metas: CalendarMeta[],
    metaMap: Map<string, CalendarMeta>,
  ) {
    const it = this._isIt;
    if (events.length === 0) {
      return html`
        <div class="empty-state">
          <ha-icon icon="mdi:calendar-check-outline"></ha-icon>
          <span>${it ? 'Nessun impegno nel periodo selezionato' : 'No events in selected range'}</span>
        </div>
      `;
    }

    const isMultiDay = Boolean(this._rangeEnd && this._rangeEnd !== this._rangeStart);

    if (this._groupByCalendar) {
      return metas.map((meta) => {
        const groupItems = events.filter((ev) => ev.entityId === meta.entityId);
        if (groupItems.length === 0) return nothing;
        const isExpanded = this._expandedCalendars[meta.entityId] !== false;

        return html`
          <div class="cal-group">
            <button
              type="button"
              class="cal-group-header ${isExpanded ? 'expanded' : 'collapsed'}"
              aria-expanded=${String(isExpanded)}
              @click=${() => this._toggleCalendarGroup(meta.entityId)}
            >
              <span class="cal-group-title-wrap">
                <span class="cal-dot" style="background:${meta.color}"></span>
                <span class="cal-group-name">${meta.name}</span>
                <span class="cal-group-count">(${groupItems.length})</span>
              </span>
              <span class="cal-group-chevron-pill">
                <ha-icon class="cal-chevron ${isExpanded ? 'rotated' : ''}" icon="mdi:chevron-down"></ha-icon>
              </span>
            </button>

            <div class="cal-group-collapse ${isExpanded ? 'expanded' : ''}">
              <div class="cal-group-collapse-inner">
                <ul class="cal-events-ul">
                  ${groupItems.map((ev, idx) =>
                    this._renderSwipeRow(
                      ev,
                      metaMap.get(ev.entityId),
                      idx === groupItems.length - 1 ? 'radius-bottom' : 'radius-mid',
                      isMultiDay,
                    ),
                  )}
                </ul>
              </div>
            </div>
          </div>
        `;
      });
    }

    return html`
      <ul class="cal-events-ul">
        ${events.map((ev, idx) => {
          let rClass = 'radius-mid';
          if (events.length === 1) rClass = 'radius-single';
          else if (idx === 0) rClass = 'radius-top';
          else if (idx === events.length - 1) rClass = 'radius-bottom';
          return this._renderSwipeRow(ev, metaMap.get(ev.entityId), rClass, isMultiDay);
        })}
      </ul>
    `;
  }

  private _renderSwipeRow(
    ev: CalendarEventItem & { dateKey: string },
    meta: CalendarMeta | undefined,
    radiusClass: string,
    showDatePrefix: boolean,
  ) {
    const it = this._isIt;
    const rowKey = `${ev.dateKey}::${ev.key}`;
    const cfgFlags = this._config as CalendarReadOnlyConfig | undefined;
    const canEdit = canEditCalendarEvent(this.hass, ev, ev.entityId, cfgFlags);
    const canDelete = canDeleteCalendarEvent(this.hass, ev, ev.entityId, cfgFlags);
    const canSwipe = canEdit || canDelete;
    const isSwiped = canSwipe && this._swipe.openKey === rowKey;
    const openX = canEdit && canDelete ? SWIPE_OPEN_X : canSwipe ? SWIPE_OPEN_SINGLE_X : 0;
    const isMultiDayEvent = ev.startDateKey !== ev.endDateKey;
    const timeText = isMultiDayEvent
      ? ev.allDay
        ? `${this._formatShortDate(ev.startDateKey)} – ${this._formatShortDate(ev.endDateKey)}`
        : `${this._formatShortDate(ev.startDateKey)} ${ev.timeLabel} – ${this._formatShortDate(ev.endDateKey)} ${ev.endTimeLabel}`
      : showDatePrefix
        ? `${this._formatShortDate(ev.dateKey)} • ${ev.timeLabel}`
        : ev.timeLabel;

    return html`
      <li
        class="swipe-li ${radiusClass} ${isSwiped ? 'is-swiped' : ''} ${canSwipe ? '' : 'is-no-swipe'}"
        style="--swipe-progress: ${isSwiped ? 1 : 0}"
      >
        ${canSwipe
          ? html`
              <div class="swipe-actions">
                ${canEdit
                  ? html`
                      <button
                        type="button"
                        class="swipe-action-btn edit"
                        aria-label=${it ? `Modifica ${ev.title}` : `Edit ${ev.title}`}
                        @click=${(e: MouseEvent) => {
                          e.stopPropagation();
                          this._swipe.close();
                          this._openEditPopup(
                            ev,
                            (e.currentTarget as HTMLElement).getBoundingClientRect(),
                          );
                        }}
                      >
                        <ha-icon icon="mdi:pencil"></ha-icon>
                      </button>
                    `
                  : nothing}
                ${canDelete
                  ? html`
                      <button
                        type="button"
                        class="swipe-action-btn delete"
                        aria-label=${it ? `Elimina ${ev.title}` : `Delete ${ev.title}`}
                        @click=${(e: MouseEvent) => {
                          e.stopPropagation();
                          this._deleteEvent(ev);
                        }}
                      >
                        <ha-icon icon="mdi:delete-outline"></ha-icon>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        <div
          class="event-row ${radiusClass} ${canSwipe ? '' : 'is-readonly'}"
          style="transform: translate3d(${isSwiped ? openX : 0}px, 0, 0)"
          @pointerdown=${(e: PointerEvent) => {
            if (!canSwipe) return;
            this._swipe.onPointerDown(e, rowKey, openX);
          }}
          @pointermove=${(e: PointerEvent) => {
            if (!canSwipe) return;
            this._swipe.onPointerMove(e);
          }}
          @pointerup=${() => {
            if (!canSwipe) return;
            this._swipe.onPointerUp();
          }}
          @pointercancel=${() => {
            if (!canSwipe) return;
            this._swipe.onPointerCancel();
          }}
          @click=${() => {
            if (canSwipe && this._swipe.consumeSuppressedClick()) return;
            if (canSwipe && this._swipe.openKey === rowKey) {
              this._swipe.close();
              return;
            }
            this._openDetailPopup(ev);
          }}
        >
          <span
            class="cal-dot"
            style="background:${meta?.color || 'var(--md-sys-color-primary)'}"
            aria-hidden="true"
          ></span>
          <ha-icon class="event-icon" icon=${ev.allDay ? 'mdi:calendar-today' : 'mdi:calendar-clock'}></ha-icon>
          <div class="event-content">
            <span class="event-title">${ev.title}</span>
            <span class="event-time">${timeText}</span>
          </div>
        </div>
      </li>
    `;
  }

  private _renderPopup(metas: CalendarMeta[]) {
    if (!this._popupOpen || !this._draft) return nothing;
    const it = this._isIt;
    const draft = this._draft;
    const writableMetas = metas.filter((m) => m.canCreate);
    const cfgFlags = this._config as CalendarReadOnlyConfig | undefined;
    const canEdit =
      draft.mode === 'create' || canEditCalendarEvent(this.hass, draft, draft.entityId, cfgFlags);
    const canDelete =
      draft.mode === 'edit' && canDeleteCalendarEvent(this.hass, draft, draft.entityId, cfgFlags);

    const startDatePart = draft.allDay
      ? draft.startDate
      : draft.startDatetime.slice(0, 10) || draft.startDate;
    const endDatePart = draft.allDay
      ? draft.endDate
      : draft.endDatetime.slice(0, 10) || draft.endDate;
    const startTimePart = (draft.startDatetime.slice(11, 16) || '09:00').slice(0, 5);
    const endTimePart = (draft.endDatetime.slice(11, 16) || '10:00').slice(0, 5);

    const updateDateField = (which: 'start' | 'end', dateVal: string) => {
      if (!canEdit || !dateVal || !this._draft) return;
      const cur = this._draft;
      if (which === 'start') {
        const nextEndDate = cur.endDate < dateVal ? dateVal : cur.endDate;
        const sTime = (cur.startDatetime.slice(11, 16) || '09:00').slice(0, 5);
        const eTime = (cur.endDatetime.slice(11, 16) || '10:00').slice(0, 5);
        const nextStartDt = `${dateVal} ${sTime}:00`;
        let nextEndDt = `${nextEndDate} ${eTime}:00`;
        if (nextEndDt < nextStartDt) nextEndDt = nextStartDt;
        this._draft = {
          ...cur,
          startDate: dateVal,
          endDate: nextEndDate,
          startDatetime: nextStartDt,
          endDatetime: nextEndDt,
        };
      } else {
        const clampedEnd = dateVal < cur.startDate ? cur.startDate : dateVal;
        const eTime = (cur.endDatetime.slice(11, 16) || '10:00').slice(0, 5);
        let nextEndDt = `${clampedEnd} ${eTime}:00`;
        if (nextEndDt < cur.startDatetime) nextEndDt = cur.startDatetime;
        this._draft = {
          ...cur,
          endDate: clampedEnd,
          endDatetime: nextEndDt,
        };
      }
    };

    const updateTimeField = (which: 'start' | 'end', timeVal: string) => {
      if (!canEdit || !timeVal || !this._draft) return;
      const cleanTime = timeVal.slice(0, 5);
      const cur = this._draft;
      if (which === 'start') {
        const sDate = cur.startDatetime.slice(0, 10) || cur.startDate;
        const nextStartDt = `${sDate} ${cleanTime}:00`;
        let nextEndDt = cur.endDatetime;
        if (nextEndDt < nextStartDt) nextEndDt = nextStartDt;
        this._draft = { ...cur, startDatetime: nextStartDt, endDatetime: nextEndDt };
      } else {
        const eDate = cur.endDatetime.slice(0, 10) || cur.endDate;
        let nextEndDt = `${eDate} ${cleanTime}:00`;
        if (nextEndDt < cur.startDatetime) nextEndDt = cur.startDatetime;
        this._draft = { ...cur, endDatetime: nextEndDt };
      }
    };

    return html`
      <dialog
        class="m3e-dialog ${this._config?.popup_fullscreen ? 'is-fullscreen' : ''}"
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closePopup();
        }}
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closePopup();
        }}
      >
        <div
          class="m3e-dialog-surface cal-dialog-surface"
          @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
        >
          <m3e-popup-header
            .hass=${this.hass}
            .config=${this._config?.header}
            .fullscreen=${Boolean(this._config?.popup_fullscreen)}
            .defaultTitle=${draft.mode === 'create'
              ? it
                ? 'Nuovo evento'
                : 'New event'
              : canEdit
                ? it
                  ? 'Modifica evento'
                  : 'Edit event'
                : it
                  ? 'Dettagli evento'
                  : 'Event details'}
            .defaultActions=${canEdit
              ? [
                  {
                    id: 'save',
                    shape: 'pill_text',
                    label: this._saving ? (it ? 'Salvo...' : 'Saving...') : it ? 'Salva' : 'Save',
                    tap_action: { action: 'card-action', card_action: 'save' },
                  },
                ]
              : []}
            @m3e-close=${() => this._closePopup()}
            @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
              if (e.detail.action === 'save' && canEdit && !this._saving) this._saveDraft();
            }}
          ></m3e-popup-header>

          ${draft.mode === 'create' && writableMetas.length > 1
            ? html`
                <div class="cal-pills-row">
                  ${writableMetas.map(
                    (m) => html`
                      <button
                        type="button"
                        class="cal-select-pill ${draft.entityId === m.entityId ? 'active' : ''}"
                        @pointerdown=${m3ePress}
                        @click=${() => {
                          this._draft = { ...draft, entityId: m.entityId };
                        }}
                      >
                        <span class="cal-dot" style="background:${m.color}"></span>
                        <span>${m.name}</span>
                      </button>
                    `,
                  )}
                </div>
              `
            : nothing}

          <label class="m3-filled-field">
            <span class="m3-field-label">${it ? 'Titolo evento' : 'Event title'}</span>
            <input
              type="text"
              .value=${draft.title}
              ?readonly=${!canEdit}
              placeholder=${it ? 'Aggiungi titolo' : 'Add title'}
              @input=${(e: InputEvent) => {
                if (!canEdit) return;
                this._draft = { ...draft, title: (e.target as HTMLInputElement).value };
              }}
            />
          </label>

          <section class="datetime-segmented">
            <div class="allday-row">
              <span class="allday-label-wrap">
                <ha-icon icon="mdi:clock-outline"></ha-icon>
                <span>${it ? 'Tutto il giorno' : 'All day'}</span>
              </span>
              <button
                type="button"
                role="switch"
                class="m3e-switch ${draft.allDay ? 'is-on' : ''}"
                aria-checked=${String(draft.allDay)}
                aria-label=${it ? 'Tutto il giorno' : 'All day'}
                ?disabled=${!canEdit}
                @pointerdown=${(e: PointerEvent) => {
                  if (!canEdit) return;
                  onM3ESwitchPointerDown(e, draft.allDay, (next) => {
                    this._draft = { ...draft, allDay: next };
                  });
                }}
                @click=${() => {
                  if (!canEdit) return;
                  this._draft = { ...draft, allDay: !draft.allDay };
                }}
              >
                <span class="m3e-switch-thumb"></span>
              </button>
            </div>

            <div class="native-datetime-box">
              <div class="cal-dt-grid">
                <label class="cal-dt-field">
                  <span class="cal-dt-label">${it ? 'Data inizio' : 'Start date'}</span>
                  <input
                    type="date"
                    class="cal-dt-input"
                    .value=${startDatePart}
                    ?disabled=${!canEdit}
                    @change=${(e: Event) =>
                      updateDateField('start', (e.target as HTMLInputElement).value)}
                  />
                </label>
                <label class="cal-dt-field">
                  <span class="cal-dt-label">${it ? 'Data fine' : 'End date'}</span>
                  <input
                    type="date"
                    class="cal-dt-input"
                    .value=${endDatePart}
                    .min=${startDatePart}
                    ?disabled=${!canEdit}
                    @change=${(e: Event) =>
                      updateDateField('end', (e.target as HTMLInputElement).value)}
                  />
                </label>
              </div>

              <div class="m3e-collapsible ${!draft.allDay ? 'is-open' : ''}">
                <div class="m3e-collapsible-inner">
                  <div class="cal-dt-grid cal-time-grid">
                    <label class="cal-dt-field">
                      <span class="cal-dt-label">${it ? 'Ora inizio' : 'Start time'}</span>
                      <input
                        type="time"
                        step="60"
                        class="cal-dt-input"
                        .value=${startTimePart}
                        ?disabled=${!canEdit}
                        @change=${(e: Event) =>
                          updateTimeField('start', (e.target as HTMLInputElement).value)}
                      />
                    </label>
                    <label class="cal-dt-field">
                      <span class="cal-dt-label">${it ? 'Ora fine' : 'End time'}</span>
                      <input
                        type="time"
                        step="60"
                        class="cal-dt-input"
                        .value=${endTimePart}
                        ?disabled=${!canEdit}
                        @change=${(e: Event) =>
                          updateTimeField('end', (e.target as HTMLInputElement).value)}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <label class="m3-filled-field with-icon">
            <ha-icon icon="mdi:map-marker-outline"></ha-icon>
            <div class="m3-field-col">
              <span class="m3-field-label">${it ? 'Luogo o link' : 'Location or link'}</span>
              <input
                type="text"
                .value=${draft.location}
                ?readonly=${!canEdit}
                placeholder=${it ? 'Aggiungi luogo' : 'Add location'}
                @input=${(e: InputEvent) => {
                  if (!canEdit) return;
                  this._draft = { ...draft, location: (e.target as HTMLInputElement).value };
                }}
              />
            </div>
          </label>

          ${this._popupError
            ? html`<div class="popup-error">${this._popupError}</div>`
            : nothing}

          ${canDelete
            ? html`
                <footer class="popup-footer">
                  <button
                    type="button"
                    class="popup-delete-btn"
                    ?disabled=${this._saving}
                    @pointerdown=${m3ePress}
                    @click=${() => {
                      if (!this._confirmDelete) {
                        this._confirmDelete = true;
                        return;
                      }
                      this._deleteEvent({
                        entityId: draft.entityId,
                        uid: draft.uid,
                        recurrenceId: draft.recurrenceId,
                      });
                    }}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                    <span>
                      ${this._confirmDelete
                        ? it
                          ? 'Conferma eliminazione'
                          : 'Confirm delete'
                        : it
                          ? 'Elimina evento'
                          : 'Delete event'}
                    </span>
                  </button>
                </footer>
              `
            : nothing}
        </div>
      </dialog>
    `;
  }

  private _renderDetailPopup(metaMap: Map<string, CalendarMeta>) {
    if (!this._detailMounted || !this._detailEvent) return nothing;
    const it = this._isIt;
    const ev = this._detailEvent;
    const meta = metaMap.get(ev.entityId);
    const calName = meta?.name || ev.entityId.replace(/^calendar\./, '');
    const calColor = meta?.color || 'var(--md-sys-color-primary, #B5C4FF)';
    const cfgFlags = this._config as CalendarReadOnlyConfig | undefined;
    const canEdit = canEditCalendarEvent(this.hass, ev, ev.entityId, cfgFlags);
    const canDelete = canDeleteCalendarEvent(this.hass, ev, ev.entityId, cfgFlags);
    const schedule = this._formatEventDetailSchedule(ev);
    const hasLocation = Boolean(ev.location.trim());
    const hasDescription = Boolean(ev.description.trim());
    const hasRecurrence = Boolean(ev.rrule || ev.recurrenceId);

    const headerActions = [
      ...(canEdit
        ? [
            {
              id: 'edit',
              shape: 'circle' as const,
              icon: 'mdi:pencil',
              label: it ? 'Modifica' : 'Edit',
              tap_action: { action: 'card-action' as const, card_action: 'edit' },
            },
          ]
        : []),
      ...(canDelete
        ? [
            {
              id: 'delete',
              shape: 'circle' as const,
              icon: this._detailConfirmDelete ? 'mdi:check' : 'mdi:delete-outline',
              label: this._detailConfirmDelete
                ? it
                  ? 'Conferma eliminazione'
                  : 'Confirm delete'
                : it
                  ? 'Elimina'
                  : 'Delete',
              tap_action: { action: 'card-action' as const, card_action: 'delete' },
            },
          ]
        : []),
    ];

    return html`
      <m3e-dialog
        class="event-detail-dialog"
        .open=${this._detailOpen}
        archetype="compact"
        .draggable=${true}
        @m3e-close=${() => {
          this._detailOpen = false;
        }}
        @m3e-closed=${() => {
          this._detailMounted = false;
          this._detailEvent = null;
          this._detailConfirmDelete = false;
        }}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .defaultTitle=${''}
          .defaultActions=${headerActions}
          @m3e-close=${() => {
            this._detailOpen = false;
          }}
          @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
            if (e.detail.action === 'edit' && canEdit) {
              this._transitionDetailToEdit(ev);
            } else if (e.detail.action === 'delete' && canDelete && !this._saving) {
              if (!this._detailConfirmDelete) {
                this._detailConfirmDelete = true;
                return;
              }
              void this._deleteEvent({
                entityId: ev.entityId,
                uid: ev.uid,
                recurrenceId: ev.recurrenceId,
              });
            }
          }}
        ></m3e-popup-header>

        <div slot="primary" class="event-detail-body">
          <div class="event-detail-hero">
            <span class="event-detail-dot" style="background:${calColor}" aria-hidden="true"></span>
            <div class="event-detail-hero-col">
              <h2 class="event-detail-title">${ev.title}</h2>
              <span class="event-detail-cal-name">${calName}</span>
            </div>
          </div>

          <div class="event-detail-row">
            <ha-icon
              class="event-detail-icon"
              icon=${ev.allDay ? 'mdi:calendar-today' : 'mdi:clock-outline'}
            ></ha-icon>
            <div class="event-detail-col">
              <span class="event-detail-primary">${schedule.primary}</span>
              ${schedule.secondary
                ? html`<span class="event-detail-secondary">${schedule.secondary}</span>`
                : nothing}
            </div>
          </div>

          ${hasLocation
            ? html`
                <div class="event-detail-row">
                  <ha-icon class="event-detail-icon" icon="mdi:map-marker-outline"></ha-icon>
                  <div class="event-detail-col">
                    <span class="event-detail-text">${ev.location.trim()}</span>
                  </div>
                </div>
              `
            : nothing}

          ${hasRecurrence
            ? html`
                <div class="event-detail-row">
                  <ha-icon class="event-detail-icon" icon="mdi:repeat"></ha-icon>
                  <div class="event-detail-col">
                    <span class="event-detail-text">${this._formatRecurrence(ev.rrule)}</span>
                  </div>
                </div>
              `
            : nothing}

          ${hasDescription
            ? html`
                <div class="event-detail-row is-description">
                  <ha-icon class="event-detail-icon" icon="mdi:text-subject"></ha-icon>
                  <div class="event-detail-col">
                    <div class="event-detail-desc">${ev.description.trim()}</div>
                  </div>
                </div>
              `
            : nothing}

          ${this._detailConfirmDelete
            ? html`
                <div class="event-detail-confirm-bar">
                  <span>${it ? 'Tocca di nuovo elimina per confermare' : 'Tap delete again to confirm'}</span>
                  <button
                    type="button"
                    class="event-detail-cancel-del"
                    @pointerdown=${m3ePress}
                    @click=${() => {
                      this._detailConfirmDelete = false;
                    }}
                  >
                    ${it ? 'Annulla' : 'Cancel'}
                  </button>
                </div>
              `
            : nothing}

          ${this._popupError
            ? html`<div class="popup-error">${this._popupError}</div>`
            : nothing}
        </div>
      </m3e-dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    m3eCollapsibleStyles,
    css`
      ha-card.m3e-card {
        background: var(--ha-card-background, var(--md-sys-color-surface, #131317));
        color: var(--md-sys-color-on-surface, #e4e2e7);
        border-radius: var(--m3e-corner-xl, 28px);
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 16px;
        box-shadow: var(--ha-card-box-shadow, none);
        border: var(--ha-card-border-width, 0px) solid var(--ha-card-border-color, transparent);
      }

      /* Header */
      .cal-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
      }

      .cal-range-col {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .cal-eyebrow {
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .cal-range-title {
        margin: 0;
        font-size: 26px;
        font-weight: 500;
        line-height: 34px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }

      .cal-nav {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .cal-month-label {
        font-size: 14px;
        font-weight: 500;
        padding: 0 4px;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        white-space: nowrap;
      }

      .nav-icon-btn {
        appearance: none;
        border: none;
        width: 38px;
        height: 38px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1)),
          background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .nav-icon-btn:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }

      .nav-icon-btn:active {
        transform: scale(0.9);
      }

      .add-fab-btn {
        position: relative;
        overflow: hidden;
        user-select: none;
        appearance: none;
        width: 68px;
        height: 48px;
        border: 0;
        padding: 0;
        margin-left: 2px;
        border-radius: 24px;
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius 160ms cubic-bezier(0.2, 0, 0, 1),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .add-fab-btn:hover {
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-primary-container, #ced7ff) 8%,
          var(--md-sys-color-primary-container, #4c5c92)
        );
      }

      .add-fab-btn.is-pressed,
      .add-fab-btn:active {
        transform: scale(0.92);
        border-radius: 16px;
      }

      .add-fab-btn ha-icon {
        position: relative;
        z-index: 1;
        --mdc-icon-size: 26px;
        pointer-events: none;
      }

      /* Date Grid */
      .cal-grid-wrap {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .cal-weekdays {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        text-align: center;
      }

      .cal-weekday {
        font-size: 12px;
        font-weight: 500;
        padding: 4px 0;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .cal-days-grid {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        row-gap: 4px;
      }

      .day-spacer {
        height: 40px;
      }

      .day-cell {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        height: 40px;
      }

      .range-band {
        position: absolute;
        top: 0;
        bottom: 0;
        background: var(--md-sys-color-secondary-container, #40465c);
      }

      .band-start {
        left: 50%;
        right: 0;
      }

      .band-end {
        left: 0;
        right: 50%;
      }

      .band-mid {
        left: 0;
        right: 0;
      }

      .band-round-l {
        border-top-left-radius: 9999px;
        border-bottom-left-radius: 9999px;
      }

      .band-round-r {
        border-top-right-radius: 9999px;
        border-bottom-right-radius: 9999px;
      }

      .day-btn {
        appearance: none;
        border: none;
        position: relative;
        z-index: 1;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        font-size: 14px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1)),
          background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .day-btn:hover {
        background: var(--md-sys-color-surface-container-high, #292a2e);
      }

      .day-btn:active {
        transform: scale(0.9);
      }

      .day-btn.today {
        border: 1.5px solid var(--md-sys-color-primary, #b5c4ff);
        color: var(--md-sys-color-primary, #b5c4ff);
      }

      .day-btn.in-range {
        color: var(--md-sys-color-on-secondary-container, #afb4ce);
      }

      .day-btn.selected,
      .day-btn.selected:hover {
        background: var(--md-sys-color-primary, #b5c4ff);
        color: var(--md-sys-color-on-primary, #1c2d60);
      }

      .day-dots {
        position: absolute;
        bottom: 4px;
        display: flex;
        align-items: center;
        gap: 2px;
      }

      .day-dot {
        width: 4px;
        height: 4px;
        border-radius: 9999px;
      }

      /* Mode bar */
      .events-section {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .mode-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .events-count {
        font-size: 14px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .cal-mode-seg {
        flex: 1;
        max-width: 250px;
      }

      .cal-mode-seg .m3e-seg-option {
        font-size: 13px;
      }

      /* Expandable Calendar Groups (smooth CSS Grid collapse + spring chevron) */
      .events-list-container {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .cal-group {
        display: flex;
        flex-direction: column;
      }

      .cal-group-header {
        appearance: none;
        border: none;
        width: 100%;
        min-height: 54px;
        padding: 8px 16px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        cursor: pointer;
        transition:
          border-radius 320ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cal-group-header:hover {
        background: var(--md-sys-color-surface-container-highest, #343438);
      }

      .cal-group-header.expanded {
        border-radius: 20px 20px 4px 4px;
      }

      .cal-group-header.collapsed {
        border-radius: 20px;
      }

      .cal-group-title-wrap {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }

      .cal-dot {
        width: 10px;
        height: 10px;
        border-radius: 9999px;
        flex-shrink: 0;
      }

      .cal-group-name {
        font-size: 14.5px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .cal-group-count {
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .cal-group-chevron-pill {
        width: 32px;
        height: 32px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container, #1f1f23);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .cal-chevron {
        --mdc-icon-size: 20px;
        transition: transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1));
      }

      .cal-chevron.rotated {
        transform: rotate(180deg);
      }

      .cal-group-collapse {
        display: grid;
        grid-template-rows: 0fr;
        opacity: 0;
        transition:
          grid-template-rows 340ms cubic-bezier(0.2, 0, 0, 1),
          opacity 240ms cubic-bezier(0.2, 0, 0, 1),
          margin-top 340ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cal-group-collapse.expanded {
        grid-template-rows: 1fr;
        opacity: 1;
        margin-top: 2px;
      }

      .cal-group-collapse-inner {
        overflow: hidden;
        width: calc(100% + 40px);
        max-width: none;
        margin-inline: -20px;
        padding-inline: 0;
        box-sizing: border-box;
      }

      .cal-events-ul {
        list-style: none;
        width: calc(100% + 40px);
        max-width: none;
        margin: 0 -20px;
        padding: 0;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .cal-group-collapse-inner .cal-events-ul {
        width: 100%;
        margin: 0;
      }

      /* Swipe Row + Quick Actions */
      .swipe-li {
        position: relative;
        overflow: hidden;
        margin-inline: 0;
        width: 100%;
        padding-inline: 20px;
        box-sizing: border-box;
        user-select: none;
        --swipe-progress: 0;
      }

      .swipe-actions {
        position: absolute;
        top: 0;
        bottom: 0;
        right: 20px;
        display: flex;
        align-items: center;
        gap: 6px;
        padding-left: 8px;
      }

      .swipe-action-btn {
        appearance: none;
        border: none;
        width: 48px;
        height: 48px;
        border-radius: 9999px;
        display: grid;
        place-items: center;
        cursor: pointer;
        opacity: var(--swipe-progress, 0);
        transform: scale(calc(0.65 + 0.35 * var(--swipe-progress, 0)));
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1)),
          opacity 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .swipe-action-btn.edit {
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #afb4ce);
      }

      .swipe-action-btn.delete {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .event-row {
        position: relative;
        z-index: 1;
        min-height: 64px;
        padding: 12px 16px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        display: flex;
        align-items: center;
        gap: 12px;
        touch-action: pan-y;
        cursor: grab;
        transition:
          transform 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .event-row:hover {
        background: var(--md-sys-color-surface-container-highest, #343438);
      }

      .event-row:active {
        cursor: grabbing;
      }

      .event-row.is-readonly,
      .event-row.is-readonly:active {
        cursor: pointer;
      }

      .radius-single {
        border-radius: 20px;
      }
      .radius-top {
        border-radius: 20px 20px 4px 4px;
      }
      .radius-mid {
        border-radius: 4px;
      }
      .radius-bottom {
        border-radius: 4px 4px 20px 20px;
      }

      .event-icon {
        --mdc-icon-size: 20px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        flex-shrink: 0;
      }

      .event-content {
        display: flex;
        flex-direction: column;
        min-width: 0;
        flex: 1;
        gap: 4px;
      }

      .event-title {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 18px;
        letter-spacing: 0.1px;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }

      .event-time {
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        letter-spacing: 0.2px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        font-variant-numeric: tabular-nums;
      }

      .empty-state {
        min-height: 56px;
        padding: 12px 16px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-low, #1b1b1f);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 14px;
      }

      /* Edit / Create Event Popup */
      .cal-dialog-surface {
        padding: 20px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .popup-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .popup-header-left {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }

      .popup-close-btn {
        margin-left: -8px;
      }

      .popup-title {
        margin: 0;
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .popup-save-btn {
        appearance: none;
        border: none;
        min-height: 40px;
        padding: 0 18px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        transition: transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1));
      }

      .popup-save-btn:active:not(:disabled) {
        transform: scale(0.95);
      }

      .cal-pills-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .cal-select-pill {
        appearance: none;
        border: none;
        min-height: 36px;
        padding: 0 12px;
        border-radius: 12px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        font-size: 12.5px;
        font-weight: 500;
        display: flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
      }

      .cal-select-pill.active {
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #afb4ce);
      }

      .m3-filled-field {
        background: var(--md-sys-color-surface-container-highest, #343438);
        border-radius: 4px 4px 0 0;
        border-bottom: 1px solid var(--md-sys-color-on-surface-variant, #c5c6d1);
        padding: 8px 16px 6px;
        min-height: 56px;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }

      .m3-filled-field.with-icon {
        flex-direction: row;
        align-items: center;
        gap: 12px;
      }

      .m3-filled-field:focus-within {
        border-bottom: 2px solid var(--md-sys-color-primary, #b5c4ff);
      }

      .m3-field-col {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .m3-field-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .m3-filled-field:focus-within .m3-field-label {
        color: var(--md-sys-color-primary, #b5c4ff);
      }

      .m3-filled-field input {
        width: 100%;
        background: transparent;
        border: 0;
        outline: none;
        padding: 2px 0 0;
        font-size: 16px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        font-family: inherit;
      }

      .datetime-segmented {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .allday-row {
        min-height: 56px;
        padding: 8px 16px;
        border-radius: 20px 20px 4px 4px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .allday-label-wrap {
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 14.5px;
        font-weight: 600;
      }

      .native-datetime-box {
        padding: 12px 16px;
        border-radius: 4px 4px 20px 20px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
      }

      .cal-dt-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }

      .cal-time-grid {
        padding-top: 10px;
      }

      .cal-dt-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }

      .cal-dt-label {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        padding-left: 2px;
      }

      .cal-dt-input {
        width: 100%;
        min-height: 44px;
        padding: 8px 12px;
        box-sizing: border-box;
        border-radius: 14px;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        background: var(--md-sys-color-surface-container-highest, #343438);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        outline: none;
        transition:
          border-color 160ms cubic-bezier(0.2, 0, 0, 1),
          background-color 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cal-dt-input:focus {
        border-color: var(--md-sys-color-primary, #b5c4ff);
      }

      .popup-error {
        font-size: 13px;
        color: var(--md-sys-color-error, #ffb4ab);
        padding: 4px 4px 0;
      }

      .popup-footer {
        padding-top: 4px;
      }

      .popup-delete-btn {
        appearance: none;
        border: none;
        width: 100%;
        min-height: 48px;
        padding: 0 16px;
        border-radius: 9999px;
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
        font-size: 14px;
        font-weight: 500;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        transition: transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1));
      }

      .popup-delete-btn:active:not(:disabled) {
        transform: scale(0.96);
      }

      /* Date Picker Modes: Compact & Hidden */
      ha-card.m3e-card.is-picker-hidden {
        gap: 10px;
      }

      .mode-bar-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .cal-compact-wrap {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .cal-compact-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .cal-compact-title-wrap {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .cal-compact-month {
        font-size: 16px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        white-space: nowrap;
      }

      .compact-today-chip {
        appearance: none;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        background: var(--md-sys-color-surface-container-high, #282a2f);
        color: var(--md-sys-color-primary, #b5c4ff);
        height: 26px;
        padding: 0 10px;
        border-radius: 9999px;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }

      .nav-icon-btn.is-compact {
        width: 34px;
        height: 34px;
      }

      .add-fab-btn.is-compact {
        width: 34px;
        height: 34px;
      }

      .compact-expand-btn ha-icon {
        transition: transform 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .compact-expand-btn.is-expanded ha-icon {
        transform: rotate(180deg);
      }

      .cal-week-strip {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 2px 0;
      }

      .compact-day-col {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }

      .compact-day-col .day-cell {
        width: 100%;
      }

      /* Dedicated M3E Event Detail Sub-Popup (Google Calendar M3 plain surface layout) */
      .event-detail-body {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding-bottom: 8px;
      }

      .event-detail-hero {
        display: flex;
        align-items: flex-start;
        gap: 16px;
        padding: 4px 0 14px;
      }

      .event-detail-dot {
        width: 16px;
        height: 16px;
        border-radius: 5px;
        flex-shrink: 0;
        margin: 6px 4px 0;
      }

      .event-detail-hero-col {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1;
      }

      .event-detail-title {
        margin: 0;
        font-size: 22px;
        font-weight: 500;
        line-height: 28px;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        overflow-wrap: anywhere;
      }

      .event-detail-cal-name {
        font-size: 13px;
        font-weight: 500;
        line-height: 18px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .event-detail-row {
        display: flex;
        align-items: flex-start;
        gap: 16px;
        padding: 10px 0;
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }

      .event-detail-icon {
        width: 24px;
        height: 24px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        --mdc-icon-size: 20px;
      }

      .event-detail-col {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1;
      }

      .event-detail-primary {
        font-size: 15px;
        font-weight: 500;
        line-height: 22px;
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }

      .event-detail-secondary {
        font-size: 13.5px;
        line-height: 20px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .event-detail-text {
        font-size: 14.5px;
        line-height: 22px;
        overflow-wrap: anywhere;
      }

      .event-detail-desc {
        font-size: 14.5px;
        line-height: 22px;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .event-detail-confirm-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-top: 8px;
        padding: 10px 14px;
        border-radius: 16px;
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
        font-size: 13px;
        font-weight: 500;
      }

      .event-detail-cancel-del {
        appearance: none;
        border: none;
        padding: 6px 12px;
        border-radius: 9999px;
        background: color-mix(in srgb, currentColor 14%, transparent);
        color: inherit;
        font: inherit;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-calendar-card': M3ECalendarCard;
  }
}
