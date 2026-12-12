import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant, M3ECalendarCardConfig } from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { openModalDialog, closeModalDialog, forceCloseDialog } from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';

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
}

interface CalendarEventItem {
  key: string;
  uid?: string;
  recurrenceId?: string;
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
  @state() private _rangeStart = toDateKey(new Date());
  @state() private _rangeEnd = toDateKey(new Date());
  @state() private _pickingEnd = false;
  @state() private _groupByCalendar = true;
  @state() private _expandedCalendars: Record<string, boolean> = {};
  @state() private _openSwipeKey: string | null = null;

  @state() private _eventsByDate: Record<string, CalendarEventItem[]> = {};
  @state() private _loading = false;

  @state() private _popupOpen = false;
  @state() private _isClosing = false;
  @state() private _draft: PopupDraft | null = null;
  @state() private _saving = false;
  @state() private _confirmDelete = false;
  @state() private _popupError = '';

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;

  private _fetchedWindowKey = '';
  private _fetchPromise: Promise<void> | null = null;
  private _suppressNextClick = false;
  private _swipeDrag: {
    key: string;
    openX: number;
    startX: number;
    baseX: number;
    currentX: number;
    moved: boolean;
    lastX: number;
    lastTime: number;
    velocityX: number;
    rowEl: HTMLElement;
    liEl: HTMLElement;
  } | null = null;

  public static getConfigElement(): HTMLElement {
    void import('../editors/m3e-calendar-card-editor');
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
      initial_days: span,
      show_create_button: true,
      ...config,
    };
    this._groupByCalendar = this._config.default_view !== 'chronological';
    this._rangeStart = today;
    this._rangeEnd = addDaysKey(today, span - 1);
    this._fetchedWindowKey = '';
  }

  public getCardSize(): number {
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
    if (changed.has('hass') || changed.has('_config') || changed.has('_viewYear') || changed.has('_viewMonth')) {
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

    const minD = new Date(Math.min(monthStart.getTime(), rangeStartD.getTime()));
    const maxD = new Date(Math.max(monthEnd.getTime(), rangeEndD.getTime()));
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
    this._openSwipeKey = null;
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

  private _toggleCalendarGroup(entityId: string): void {
    const current = this._expandedCalendars[entityId] !== false;
    this._expandedCalendars = {
      ...this._expandedCalendars,
      [entityId]: !current,
    };
  }

  // --- Swipe Quick Actions (60fps direct transform + spring release) ---

  private _onRowPointerDown(e: PointerEvent, rowKey: string, openX: number): void {
    if (e.button !== 0) return;
    const rowEl = e.currentTarget as HTMLElement;
    const liEl = rowEl.parentElement as HTMLElement | null;
    if (!liEl) return;

    const isOpen = this._openSwipeKey === rowKey;
    const baseX = isOpen ? openX : 0;
    rowEl.style.transition = 'none';
    rowEl.setPointerCapture(e.pointerId);

    this._swipeDrag = {
      key: rowKey,
      openX,
      startX: e.clientX,
      baseX,
      currentX: baseX,
      moved: false,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      rowEl,
      liEl,
    };
  }

  private _onRowPointerMove(e: PointerEvent): void {
    const drag = this._swipeDrag;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 6) drag.moved = true;

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    let nextX = drag.baseX + dx;
    if (nextX > 0) {
      nextX = nextX * 0.15; // slight rubber-band resistance right
    } else if (nextX < drag.openX) {
      const overshot = nextX - drag.openX;
      nextX = drag.openX + overshot * 0.25;
    }

    drag.currentX = nextX;
    drag.rowEl.style.transform = `translate3d(${nextX.toFixed(1)}px, 0, 0)`;
    const progress = Math.max(0, Math.min(1, -nextX / Math.abs(drag.openX)));
    drag.liEl.style.setProperty('--swipe-progress', progress.toFixed(3));
  }

  private _onRowPointerUp(_e: PointerEvent): void {
    const drag = this._swipeDrag;
    if (!drag) return;
    this._swipeDrag = null;
    drag.rowEl.style.transition = '';

    const wasOpen = this._openSwipeKey === drag.key;
    if (!drag.moved) {
      if (wasOpen) {
        this._openSwipeKey = null;
        this._suppressNextClick = true;
      }
      return;
    }

    this._suppressNextClick = true;
    const shouldOpen = drag.currentX < drag.openX * 0.45 || drag.velocityX < -0.35;
    this._openSwipeKey = shouldOpen ? drag.key : null;
    const targetX = shouldOpen ? drag.openX : 0;
    drag.rowEl.style.transform = `translate3d(${targetX}px, 0, 0)`;
    drag.liEl.style.setProperty('--swipe-progress', shouldOpen ? '1' : '0');
  }

  private _onRowPointerCancel(): void {
    const drag = this._swipeDrag;
    if (!drag) return;
    this._swipeDrag = null;
    drag.rowEl.style.transition = '';
    const isOpen = this._openSwipeKey === drag.key;
    drag.rowEl.style.transform = `translate3d(${isOpen ? drag.openX : 0}px, 0, 0)`;
    drag.liEl.style.setProperty('--swipe-progress', isOpen ? '1' : '0');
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
      this._openSwipeKey = null;
      await this._ensureEventsFetched(true);
      if (this._popupOpen) this._closePopup();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      this._popupError = msg || (it ? 'Impossibile eliminare l’evento' : 'Failed to delete event');
    } finally {
      this._saving = false;
    }
  }

  private _computeDateTimeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    if (schema.name === 'start_date' || schema.name === 'start_datetime') {
      return it ? 'Inizio' : 'Start';
    }
    if (schema.name === 'end_date' || schema.name === 'end_datetime') {
      return it ? 'Fine' : 'End';
    }
    return schema.name;
  };

  private _onPopupDateTimeChanged(e: CustomEvent<{ value: Record<string, string> }>): void {
    if (!this._draft) return;
    const val = e.detail.value;
    if (this._draft.allDay) {
      const startDate = val.start_date || this._draft.startDate;
      let endDate = val.end_date || this._draft.endDate;
      if (endDate < startDate) endDate = startDate;
      this._draft = { ...this._draft, startDate, endDate };
    } else {
      const startDatetime = val.start_datetime || this._draft.startDatetime;
      let endDatetime = val.end_datetime || this._draft.endDatetime;
      if (endDatetime < startDatetime) endDatetime = startDatetime;
      this._draft = { ...this._draft, startDatetime, endDatetime };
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

    return html`
      <ha-card class="m3e-card">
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
            <span class="cal-month-label">${this._formatMonthHeader(this._viewYear, this._viewMonth)}</span>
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
                      this._openCreatePopup((e.currentTarget as HTMLElement).getBoundingClientRect())}
                  >
                    <ha-icon icon="mdi:plus"></ha-icon>
                  </button>
                `
              : nothing}
          </div>
        </header>

        <section class="cal-grid-wrap" aria-label=${it ? 'Selettore intervallo date' : 'Date range picker'}>
          <div class="cal-weekdays">
            ${(it ? ['L', 'M', 'M', 'G', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S']).map(
              (d) => html`<span class="cal-weekday">${d}</span>`,
            )}
          </div>
          <div class="cal-days-grid" role="grid">
            ${this._renderMonthDays(metaMap)}
          </div>
        </section>

        <section class="events-section" aria-label=${it ? 'Impegni nel periodo' : 'Events in range'}>
          <div class="mode-bar">
            <span class="events-count">${this._loading ? '...' : countLabel}</span>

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
          </div>

          <div class="events-list-container">
            ${this._renderEventsList(events, metas, metaMap)}
          </div>
        </section>
      </ha-card>

      ${this._renderPopup(metas)}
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
    const isSwiped = this._openSwipeKey === rowKey;
    const canDelete = Boolean(meta?.canDelete && ev.uid);
    const openX = canDelete ? SWIPE_OPEN_X : SWIPE_OPEN_SINGLE_X;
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
        class="swipe-li ${isSwiped ? 'is-swiped' : ''}"
        style="--swipe-progress: ${isSwiped ? 1 : 0}"
      >
        <div class="swipe-actions">
          <button
            type="button"
            class="swipe-action-btn edit"
            aria-label=${it ? `Modifica ${ev.title}` : `Edit ${ev.title}`}
            @click=${(e: MouseEvent) => {
              e.stopPropagation();
              this._openSwipeKey = null;
              this._openEditPopup(ev, (e.currentTarget as HTMLElement).getBoundingClientRect());
            }}
          >
            <ha-icon icon="mdi:pencil"></ha-icon>
          </button>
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

        <div
          class="event-row ${radiusClass}"
          style="transform: translate3d(${isSwiped ? openX : 0}px, 0, 0)"
          @pointerdown=${(e: PointerEvent) => this._onRowPointerDown(e, rowKey, openX)}
          @pointermove=${(e: PointerEvent) => this._onRowPointerMove(e)}
          @pointerup=${(e: PointerEvent) => this._onRowPointerUp(e)}
          @pointercancel=${() => this._onRowPointerCancel()}
          @click=${(e: MouseEvent) => {
            if (this._suppressNextClick) {
              this._suppressNextClick = false;
              return;
            }
            if (this._openSwipeKey === rowKey) {
              this._openSwipeKey = null;
              return;
            }
            this._openEditPopup(ev, (e.currentTarget as HTMLElement).getBoundingClientRect());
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
    const meta = metas.find((m) => m.entityId === draft.entityId);
    const writableMetas = metas.filter((m) => m.canCreate);
    const canDelete = draft.mode === 'edit' && Boolean(meta?.canDelete && draft.uid);

    const dtSchema = draft.allDay
      ? [
          { name: 'start_date', selector: { date: {} } },
          { name: 'end_date', selector: { date: {} } },
        ]
      : [
          { name: 'start_datetime', selector: { datetime: {} } },
          { name: 'end_datetime', selector: { datetime: {} } },
        ];

    const dtData = draft.allDay
      ? { start_date: draft.startDate, end_date: draft.endDate }
      : { start_datetime: draft.startDatetime, end_datetime: draft.endDatetime };

    return html`
      <dialog
        class="m3e-dialog"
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
          <header class="popup-header">
            <div class="popup-header-left">
              <button
                type="button"
                class="popup-close-btn"
                aria-label=${it ? 'Chiudi' : 'Close'}
                @click=${() => this._closePopup()}
              >
                <ha-icon icon="mdi:close"></ha-icon>
              </button>
              <h2 class="popup-title">
                ${draft.mode === 'create'
                  ? it
                    ? 'Nuovo evento'
                    : 'New event'
                  : it
                    ? 'Modifica evento'
                    : 'Edit event'}
              </h2>
            </div>

            <button
              type="button"
              class="popup-save-btn"
              ?disabled=${this._saving}
              @click=${() => this._saveDraft()}
            >
              ${this._saving
                ? it
                  ? 'Salvo...'
                  : 'Saving...'
                : it
                  ? 'Salva'
                  : 'Save'}
            </button>
          </header>

          ${draft.mode === 'create' && writableMetas.length > 1
            ? html`
                <div class="cal-pills-row">
                  ${writableMetas.map(
                    (m) => html`
                      <button
                        type="button"
                        class="cal-select-pill ${draft.entityId === m.entityId ? 'active' : ''}"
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
              placeholder=${it ? 'Aggiungi titolo' : 'Add title'}
              @input=${(e: InputEvent) => {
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
                class="m3-switch ${draft.allDay ? 'checked' : ''}"
                aria-checked=${String(draft.allDay)}
                aria-label=${it ? 'Tutto il giorno' : 'All day'}
                @click=${() => {
                  this._draft = { ...draft, allDay: !draft.allDay };
                }}
              >
                <span class="m3-switch-thumb"></span>
              </button>
            </div>

            <div class="native-datetime-box">
              <ha-form
                .hass=${this.hass}
                .data=${dtData}
                .schema=${dtSchema}
                .computeLabel=${this._computeDateTimeLabel}
                @value-changed=${(e: CustomEvent<{ value: Record<string, string> }>) =>
                  this._onPopupDateTimeChanged(e)}
              ></ha-form>
            </div>
          </section>

          <label class="m3-filled-field with-icon">
            <ha-icon icon="mdi:map-marker-outline"></ha-icon>
            <div class="m3-field-col">
              <span class="m3-field-label">${it ? 'Luogo o link' : 'Location or link'}</span>
              <input
                type="text"
                .value=${draft.location}
                placeholder=${it ? 'Aggiungi luogo' : 'Add location'}
                @input=${(e: InputEvent) => {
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

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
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
      }

      .cal-events-ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      /* Swipe Row + Quick Actions */
      .swipe-li {
        position: relative;
        overflow: hidden;
        user-select: none;
        --swipe-progress: 0;
      }

      .swipe-actions {
        position: absolute;
        top: 0;
        bottom: 0;
        right: 0;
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

      /* Close X button: strictly NO animation */
      .popup-close-btn {
        appearance: none;
        border: none;
        width: 44px;
        height: 44px;
        margin-left: -8px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
      }

      .popup-close-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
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

      .m3-switch {
        appearance: none;
        position: relative;
        width: 52px;
        height: 32px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest, #343438);
        border: 2px solid var(--md-sys-color-outline, #8f909a);
        padding: 0 4px;
        display: flex;
        align-items: center;
        cursor: pointer;
        flex-shrink: 0;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-switch.checked {
        background: var(--md-sys-color-primary, #b5c4ff);
        border-color: var(--md-sys-color-primary, #b5c4ff);
      }

      .m3-switch-thumb {
        width: 16px;
        height: 16px;
        border-radius: 9999px;
        background: var(--md-sys-color-outline, #8f909a);
        transform: translateX(2px);
        transition:
          transform var(--m3e-spring-bouncy, 520ms cubic-bezier(0.34, 1.56, 0.64, 1)),
          width 180ms cubic-bezier(0.2, 0, 0, 1),
          height 180ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-switch.checked .m3-switch-thumb {
        width: 24px;
        height: 24px;
        background: var(--md-sys-color-on-primary, #1c2d60);
        transform: translateX(18px);
      }

      .native-datetime-box {
        padding: 12px 16px;
        border-radius: 4px 4px 20px 20px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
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
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-calendar-card': M3ECalendarCard;
  }
}
