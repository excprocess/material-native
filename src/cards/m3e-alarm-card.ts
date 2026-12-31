import { LitElement, html, css, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import type { HassEntity, HomeAssistant, M3EAlarmCardConfig } from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import {
  openModalDialog,
  closeModalDialog,
  forceCloseDialog,
  pushSubSheet,
  popSubSheet,
} from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { ScrollFadeController } from '../utils/scroll-fade';
import { PendingActionController, PENDING_PROP } from '../utils/pending-action';
import { getLocale } from '../utils/i18n';
import { m3ePress, onM3EGhSegPointerDown, triggerM3EPress } from '../utils/m3e-press';
import { onM3ESwitchPointerDown } from '../utils/m3e-switch-drag';
import {
  extractAlexaSoundCatalog,
  hasAlexaAlarmSoundId,
  hasAlexaUpdateAlarm,
  isDisabledAlarmEditTimeValid,
  resolveAlexaMediaPlayer,
} from '../utils/alexa-helpers';
import '../components/m3e-loading-indicator';
import '../components/m3e-clock-picker';
import '../components/m3e-option-selector';
import '../components/m3e-popup-header';
import type { ClockDialMode, ClockPickerChangeDetail } from '../components/m3e-clock-picker';

interface ResolvedAlarm {
  id: string;
  alarmId: string;
  sensorEntityId: string;
  mediaPlayerId: string;
  deviceName: string;
  label?: string;
  timeText: string;
  hour: number;
  minute: number;
  sortMinutes: number;
  recurrenceText: string;
  recurringPattern: string;
  days: string[];
  isMonthly: boolean;
  isRecurring: boolean;
  enabled: boolean;
  snoozed: boolean;
}

function isAlexaAlarmSensor(entity: HassEntity, hass?: HomeAssistant): boolean {
  const id = entity.entity_id.toLowerCase();
  if (!id.startsWith('sensor.')) return false;
  const attrs = entity.attributes;
  // Strictly exclude Android Companion App / WearOS next_alarm sensors
  if ('Package' in attrs || 'Time in Milliseconds' in attrs || 'Local Time' in attrs) {
    return false;
  }
  const reg = hass?.entities?.[entity.entity_id];
  if (reg?.platform) {
    if (reg.platform !== 'alexa_media') return false;
    return (
      attrs.sorted_all !== undefined ||
      attrs.sorted_active !== undefined ||
      id.includes('alarm') ||
      id.includes('allarme') ||
      id.includes('sveglia')
    );
  }
  if (attrs.sorted_all !== undefined || attrs.sorted_active !== undefined) {
    return id.includes('alarm') || id.includes('allarme') || id.includes('sveglia');
  }
  return false;
}

function formatRecurrence(
  pattern: unknown,
  originalDate: unknown,
  isIt: boolean,
): { text: string; recurring: boolean } {
  const p = typeof pattern === 'string' ? pattern.trim().toUpperCase() : '';
  if (p) {
    if (p === 'P1D') return { text: isIt ? 'Ogni giorno' : 'Every day', recurring: true };
    if (p === 'XXXX-WD') return { text: isIt ? 'Lun–Ven' : 'Weekdays', recurring: true };
    if (p === 'XXXX-WE') return { text: isIt ? 'Sab–Dom' : 'Weekends', recurring: true };
    const dayMapIt: Record<string, string> = {
      '1': 'Lun',
      '2': 'Mar',
      '3': 'Mer',
      '4': 'Gio',
      '5': 'Ven',
      '6': 'Sab',
      '7': 'Dom',
    };
    const dayMapEn: Record<string, string> = {
      '1': 'Mon',
      '2': 'Tue',
      '3': 'Wed',
      '4': 'Thu',
      '5': 'Fri',
      '6': 'Sat',
      '7': 'Sun',
    };
    const m = p.match(/WXX-([1-7])/);
    if (m) {
      return { text: (isIt ? dayMapIt : dayMapEn)[m[1]] ?? p, recurring: true };
    }
    return { text: p, recurring: true };
  }
  if (typeof originalDate === 'string' && originalDate.trim()) {
    return { text: originalDate.trim(), recurring: false };
  }
  return { text: isIt ? 'Una volta' : 'Once', recurring: false };
}

function parseRecurrenceDays(pattern: unknown): { days: string[]; isMonthly: boolean } {
  const p = typeof pattern === 'string' ? pattern.trim().toUpperCase() : '';
  if (!p) return { days: [], isMonthly: false };
  if (p === 'P1D') return { days: ['everyday'], isMonthly: false };
  if (p === 'XXXX-WD') return { days: ['weekdays'], isMonthly: false };
  if (p === 'XXXX-WE') return { days: ['weekends'], isMonthly: false };
  if (p.includes('P1M') || /^XXXX-XX-\d{2}/.test(p)) {
    return { days: [], isMonthly: true };
  }
  const dayTokenMap: Record<string, string> = {
    '1': 'mon',
    '2': 'tue',
    '3': 'wed',
    '4': 'thu',
    '5': 'fri',
    '6': 'sat',
    '7': 'sun',
  };
  const m = p.match(/WXX-([1-7])/);
  if (m && dayTokenMap[m[1]]) {
    return { days: [dayTokenMap[m[1]]], isMonthly: false };
  }
  return { days: [], isMonthly: false };
}

function parseAlarmTime(
  originalTime: unknown,
  triggerTime: unknown,
): { text: string; minutes: number; hour: number; minute: number } {
  if (typeof originalTime === 'string' && originalTime.includes(':')) {
    const parts = originalTime.split(':');
    const hh = Math.max(0, Math.min(23, Number(parts[0]) || 0));
    const mm = Math.max(0, Math.min(59, Number(parts[1]) || 0));
    return {
      text: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
      minutes: hh * 60 + mm,
      hour: hh,
      minute: mm,
    };
  }
  if (typeof triggerTime === 'number' && Number.isFinite(triggerTime) && triggerTime > 0) {
    const d = new Date(triggerTime > 1e12 ? triggerTime : triggerTime * 1000);
    const hh = d.getHours();
    const mm = d.getMinutes();
    return {
      text: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
      minutes: hh * 60 + mm,
      hour: hh,
      minute: mm,
    };
  }
  return { text: '--:--', minutes: 9999, hour: 7, minute: 30 };
}

@customElement('m3e-alarm-card')
export class M3EAlarmCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EAlarmCardConfig;
  @state() private _optimisticEnabled: Record<string, boolean> = {};

  // Popup state
  @state() private _popupOpen = false;
  @state() private _isClosing = false;
  @state() private _popupMode: 'detail' | 'create' | 'edit' = 'detail';
  @state() private _popupAlarm: ResolvedAlarm | null = null;
  @state() private _confirmDeleteId: string | null = null;
  private _initialEditDaysKey = '';

  // M3 24h Clock Dial & Create Alarm state
  @state() private _dialMode: 'h' | 'm' = 'h';
  @state() private _createHour = 7;
  @state() private _createMinute = 30;
  @state() private _createDays: string[] = [];
  @state() private _createAlarmType: 'default' | 'music' = 'default';
  @state() private _createMusicProvider = '';
  @state() private _createMusicEntity = '';
  @state() private _createTargetPlayer = '';
  @state() private _selectedSoundId = '';
  @state() private _formError: string | null = null;
  @state() private _saving = false;
  @state() private _soundSheetOpen = false;
  @state() private _soundSheetClosing = false;

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;
  @query('.alarm-carousel') private _trackEl?: HTMLDivElement;
  private readonly _scrollFade = new ScrollFadeController(this);

  private readonly _pending = new PendingActionController(this);
  private _dragActive = false;
  private _dragMoved = false;
  private _dragStartX = 0;
  private _dragScrollLeft = 0;
  public setConfig(config: M3EAlarmCardConfig): void {
    if (!config) {
      throw new Error('m3e-alarm-card: invalid configuration');
    }
    const hasExplicit = Boolean(
      config.entity?.trim() || (Array.isArray(config.entities) && config.entities.length > 0),
    );
    this._config = {
      tap_action: 'popup',
      auto_detect: config.auto_detect ?? !hasExplicit,
      show_disabled: config.show_disabled !== false,
      ...config,
    };
  }

  public getCardSize(): number {
    return 4;
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: 3,
    };
  }

  public static getStubConfig(hass?: HomeAssistant): M3EAlarmCardConfig {
    const alarmSensor = hass
      ? Object.values(hass.states).find((e) => isAlexaAlarmSensor(e, hass))?.entity_id
      : undefined;
    return {
      type: 'custom:m3e-alarm-card',
      entity: alarmSensor,
      auto_detect: true,
      show_disabled: true,
      tap_action: 'popup',
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-alarm-card-editor');
    return document.createElement('m3e-alarm-card-editor');
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    forceCloseDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
      this._isClosing = false;
    });
  }

  private get _isIt(): boolean {
    const lang = this.hass ? getLocale(this.hass) : 'en';
    return lang.toLowerCase().startsWith('it');
  }

  private _collectWatchedSensors(hass: HomeAssistant): string[] {
    if (!this._config) return [];
    const ids = new Set<string>();
    if (this._config.entity?.trim()) ids.add(this._config.entity.trim());
    for (const extra of this._config.entities ?? []) {
      if (extra?.trim()) ids.add(extra.trim());
    }
    if (this._config.auto_detect) {
      for (const [id, ent] of Object.entries(hass.states)) {
        if (isAlexaAlarmSensor(ent, hass)) ids.add(id);
      }
    }
    return Array.from(ids);
  }

  private _getEchoCompanionEntities(playerEntityId: string): {
    soundEntity?: HassEntity;
    ascendingEntity?: HassEntity;
  } {
    if (!this.hass || !playerEntityId) return {};
    const slug = playerEntityId.replace(/^media_player\./, '');
    const soundEntity = this.hass.states[`select.${slug}_alarm_sound`];
    const ascendingEntity = this.hass.states[`switch.${slug}_ascending_alarm`];
    return {
      soundEntity:
        soundEntity && Array.isArray(soundEntity.attributes.options) ? soundEntity : undefined,
      ascendingEntity,
    };
  }

  private _soundSheetId = 0;

  private _openSoundSheet(): void {
    this._soundSheetClosing = false;
    this._soundSheetOpen = true;
    this._soundSheetId = pushSubSheet(() => this._closeSoundSheet());
  }

  private _closeSoundSheet(): void {
    if (!this._soundSheetOpen || this._soundSheetClosing) return;
    popSubSheet(this._soundSheetId);
    this._soundSheetClosing = true;
    window.setTimeout(() => {
      this._soundSheetOpen = false;
      this._soundSheetClosing = false;
    }, 260);
  }

  private async _selectAlarmSound(entityId: string, option: string): Promise<void> {
    if (!this.hass) return;
    await this.hass.callService('select', 'select_option', {
      entity_id: entityId,
      option,
    });
    this._closeSoundSheet();
  }

  private async _toggleAscendingAlarm(entityId: string, turnOn: boolean): Promise<void> {
    if (!this.hass) return;
    await this.hass.callService('switch', turnOn ? 'turn_on' : 'turn_off', {
      entity_id: entityId,
    });
  }

  private _getAlexaPlayers(): Array<{ entityId: string; name: string }> {
    if (!this.hass) return [];
    const seen = new Map<string, string>();
    const registry = this.hass.entities;

    // 1. Discover ALL Alexa Media Player media_player.* entities directly from Device Registry
    if (registry) {
      for (const entry of Object.values(registry)) {
        if (
          entry.platform === 'alexa_media' &&
          entry.entity_id.startsWith('media_player.') &&
          this.hass.states[entry.entity_id]
        ) {
          const st = this.hass.states[entry.entity_id];
          if (st.state === 'unavailable') continue;
          seen.set(entry.entity_id, String(st.attributes.friendly_name || entry.entity_id));
        }
      }
    }

    // 2. Also include any Echo resolved from watched alarm sensors
    for (const sid of this._collectWatchedSensors(this.hass)) {
      const ent = this.hass.states[sid];
      if (!ent || !isAlexaAlarmSensor(ent, this.hass)) continue;
      const resolved = resolveAlexaMediaPlayer(this.hass, sid);
      if (this.hass.states[resolved.entityId] && !seen.has(resolved.entityId)) {
        seen.set(resolved.entityId, resolved.name);
      }
    }

    return Array.from(seen.entries()).map(([entityId, name]) => ({ entityId, name }));
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('_config') ||
      changedProps.has('_optimisticEnabled') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_isClosing') ||
      changedProps.has('_popupMode') ||
      changedProps.has('_popupAlarm') ||
      changedProps.has('_confirmDeleteId') ||
      changedProps.has('_dialMode') ||
      changedProps.has('_createHour') ||
      changedProps.has('_createMinute') ||
      changedProps.has('_createDays') ||
      changedProps.has('_createAlarmType') ||
      changedProps.has('_soundSheetOpen') ||
      changedProps.has('_soundSheetClosing') ||
      changedProps.has('_createMusicProvider') ||
      changedProps.has('_createMusicEntity') ||
      changedProps.has('_createTargetPlayer') ||
      changedProps.has('_selectedSoundId') ||
      changedProps.has('_formError') ||
      changedProps.has('_saving') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }
    if (changedProps.has('hass') && this._config && this.hass && !this._isClosing) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass) return true;
      if (oldHass.language !== this.hass.language) return true;
      for (const id of this._collectWatchedSensors(this.hass)) {
        if (oldHass.states[id] !== this.hass.states[id]) return true;
      }
    }
    return false;
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    this._scrollFade.attach(this._trackEl);
    if (changedProps.has('hass') || changedProps.has('_config')) {
      const alarms = this._resolveAllAlarms();
      let nextOpt: Record<string, boolean> | null = null;
      for (const a of alarms) {
        this._pending.sync(`toggle:${a.id}`, String(a.enabled));
        if (
          this._optimisticEnabled[a.id] !== undefined &&
          this._optimisticEnabled[a.id] === a.enabled
        ) {
          if (!nextOpt) nextOpt = { ...this._optimisticEnabled };
          delete nextOpt[a.id];
        }
      }
      if (nextOpt) {
        this._optimisticEnabled = nextOpt;
      }
      if (this._popupOpen && this._popupAlarm) {
        const refreshed = alarms.find((a) => a.id === this._popupAlarm!.id);
        if (refreshed) this._popupAlarm = refreshed;
      }
    }
  }

  private _parseRawAlarmList(raw: unknown): Array<[string, Record<string, unknown>]> {
    let parsed: unknown = raw;
    if (typeof parsed === 'string' && parsed.trim()) {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        return [];
      }
    }
    if (!Array.isArray(parsed)) return [];
    const out: Array<[string, Record<string, unknown>]> = [];
    for (const entry of parsed) {
      if (Array.isArray(entry) && entry.length >= 2 && entry[1] && typeof entry[1] === 'object') {
        out.push([String(entry[0] ?? ''), entry[1] as Record<string, unknown>]);
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        out.push([String(obj.id ?? ''), obj]);
      }
    }
    return out;
  }

  private _resolveAllAlarms(): ResolvedAlarm[] {
    if (!this.hass || !this._config) return [];
    const isIt = this._isIt;
    const showDisabled = this._config.show_disabled !== false;
    const sensors = this._collectWatchedSensors(this.hass);
    const map = new Map<string, ResolvedAlarm>();

    for (const sid of sensors) {
      const ent = this.hass.states[sid];
      if (!ent) continue;
      const resolvedMp = resolveAlexaMediaPlayer(this.hass, sid);

      const rawEntries = [
        ...this._parseRawAlarmList(ent.attributes.sorted_all),
        ...this._parseRawAlarmList(ent.attributes.sorted_active),
      ];

      for (const [rawId, obj] of rawEntries) {
        const alarmId = rawId || String(obj.id ?? '');
        if (!alarmId) continue;
        const typeStr = String(obj.type ?? 'Alarm').toLowerCase();
        if (typeStr && typeStr !== 'alarm' && typeStr !== 'musicalarm') continue;

        const status = String(obj.status ?? 'OFF').toUpperCase();
        const enabled = status === 'ON' || status === 'SNOOZED';
        const snoozed = status === 'SNOOZED';
        if (!enabled && !showDisabled) continue;

        const { text: timeText, minutes: sortMinutes, hour, minute } = parseAlarmTime(
          obj.originalTime,
          obj.triggerTime,
        );
        const rec = formatRecurrence(obj.recurringPattern, obj.originalDate, isIt);
        const recDays = parseRecurrenceDays(obj.recurringPattern);
        const label =
          typeof obj.alarmLabel === 'string' && obj.alarmLabel.trim()
            ? obj.alarmLabel.trim()
            : undefined;
        const key = `${sid}:${alarmId}`;

        map.set(key, {
          id: key,
          alarmId,
          sensorEntityId: sid,
          mediaPlayerId: resolvedMp.entityId,
          deviceName: resolvedMp.name,
          label,
          timeText,
          hour,
          minute,
          sortMinutes,
          recurrenceText: rec.text,
          recurringPattern:
            typeof obj.recurringPattern === 'string' ? obj.recurringPattern.trim() : '',
          days: recDays.days,
          isMonthly: recDays.isMonthly,
          isRecurring: rec.recurring,
          enabled,
          snoozed,
        });
      }
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
      return a.sortMinutes - b.sortMinutes;
    });
    return list;
  }

  /* =========================================================================
     ALEXA MEDIA PLAYER NATIVE ALARM ACTIONS
     ========================================================================= */
  private async _toggleAlarm(e: Event, alarm: ResolvedAlarm): Promise<void> {
    e.stopPropagation();
    if (!this.hass) return;
    triggerHaptic('selection');
    const currentEnabled = this._optimisticEnabled[alarm.id] ?? alarm.enabled;
    const nextEnabled = !currentEnabled;
    this._optimisticEnabled = { ...this._optimisticEnabled, [alarm.id]: nextEnabled };
    const service = currentEnabled ? 'disable_alarm' : 'enable_alarm';
    this._pending.start(`toggle:${alarm.id}`, String(alarm.enabled));
    await this.hass.callService('alexa_media', service, {
      entity_id: alarm.mediaPlayerId,
      alarm_id: alarm.alarmId,
    });
  }

  private get _hasUpdateAlarmService(): boolean {
    return hasAlexaUpdateAlarm(this.hass);
  }

  private async _skipNextAlarm(alarm: ResolvedAlarm): Promise<void> {
    if (!this.hass) return;
    triggerHaptic('selection');
    this._pending.triggerStateless(`skip:${alarm.id}`, 1200);
    await this.hass.callService('alexa_media', 'skip_next_alarm', {
      entity_id: alarm.mediaPlayerId,
      alarm_id: alarm.alarmId,
    });
  }

  private async _updateAlarm(): Promise<void> {
    if (!this.hass || this._saving || !this._popupAlarm) return;
    const alarm = this._popupAlarm;
    const it = this._isIt;
    if (!alarm.enabled && !isDisabledAlarmEditTimeValid(this._createHour, this._createMinute)) {
      this._formError = it
        ? 'Per modificare una sveglia disattivata scegli un orario distante più di 5 minuti.'
        : 'To edit a disabled alarm, choose a time more than 5 minutes ahead.';
      return;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeStr = `${pad(this._createHour)}:${pad(this._createMinute)}:00`;
    const payload: Record<string, unknown> = {
      entity_id: alarm.mediaPlayerId,
      alarm_id: alarm.alarmId,
      time: timeStr,
    };
    const nextDaysKey = [...this._createDays].sort().join(',');
    // Per AMP services.yaml: omit `days` when unchanged to preserve recurrence / future one-off date.
    if (nextDaysKey !== this._initialEditDaysKey) {
      payload.days = [...this._createDays];
    }
    if (this._selectedSoundId.trim() && hasAlexaAlarmSoundId(this.hass, 'update_alarm')) {
      payload.sound_id = this._selectedSoundId.trim();
    }
    this._saving = true;
    this._formError = null;
    try {
      await this.hass.callService('alexa_media', 'update_alarm', payload);
      triggerHaptic('success');
      this._closePopup();
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err ?? '');
      this._formError = raw
        ? it
          ? `Impossibile aggiornare la sveglia: ${raw}`
          : `Could not update alarm: ${raw}`
        : it
          ? 'Impossibile aggiornare la sveglia. Riprova tra qualche secondo.'
          : 'Could not update alarm. Please try again in a few seconds.';
    } finally {
      this._saving = false;
    }
  }

  private async _deleteAlarm(alarm: ResolvedAlarm): Promise<void> {
    if (!this.hass) return;
    if (this._confirmDeleteId !== alarm.id) {
      this._confirmDeleteId = alarm.id;
      return;
    }
    this._pending.triggerStateless(`delete:${alarm.id}`, 1200);
    try {
      await this.hass.callService('alexa_media', 'delete_alarm', {
        entity_id: alarm.mediaPlayerId,
        alarm_id: alarm.alarmId,
      });
      this._confirmDeleteId = null;
      this._closePopup();
    } finally {
      this._pending.clear(`delete:${alarm.id}`);
    }
  }

  private _toggleCreateDay(day: string): void {
    const presets = new Set(['everyday', 'weekdays', 'weekends', 'today', 'tomorrow']);
    if (presets.has(day)) {
      this._createDays = this._createDays.includes(day) ? [] : [day];
      return;
    }
    const base = this._createDays.filter((d) => !presets.has(d));
    if (base.includes(day)) {
      this._createDays = base.filter((d) => d !== day);
    } else {
      this._createDays = [...base, day];
    }
  }

  private async _createAlarm(): Promise<void> {
    if (!this.hass || this._saving) return;
    const target = this._createTargetPlayer || this._getAlexaPlayers()[0]?.entityId;
    if (!target) return;
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeStr = `${pad(this._createHour)}:${pad(this._createMinute)}:00`;
    const payload: Record<string, unknown> = {
      entity_id: target,
      time: timeStr,
    };
    if (this._createDays.length > 0) {
      payload.days = [...this._createDays];
    }
    if (this._createAlarmType === 'music') {
      payload.alarm_type = 'music';
      if (this._createMusicProvider.trim()) {
        payload.music_provider = this._createMusicProvider.trim();
      }
      if (this._createMusicEntity.trim()) {
        payload.music_entity = this._createMusicEntity.trim();
      }
    } else if (this._selectedSoundId.trim() && hasAlexaAlarmSoundId(this.hass, 'create_alarm')) {
      payload.sound_id = this._selectedSoundId.trim();
    }
    this._saving = true;
    this._formError = null;
    try {
      await this.hass.callService('alexa_media', 'create_alarm', payload);
      triggerHaptic('success');
      this._closePopup();
    } catch (err) {
      const it = this._isIt;
      const raw = err instanceof Error ? err.message : String(err ?? '');
      this._formError = raw
        ? it
          ? `Impossibile creare la sveglia: ${raw}`
          : `Could not create alarm: ${raw}`
        : it
          ? 'Impossibile creare la sveglia. Riprova tra qualche secondo.'
          : 'Could not create alarm. Please try again in a few seconds.';
    } finally {
      this._saving = false;
    }
  }

  /* =========================================================================
     POPUP & CAROUSEL GESTURES
     ========================================================================= */
  private async _openPopup(
    mode: 'detail' | 'create' | 'edit',
    alarm?: ResolvedAlarm | null,
    originRect?: DOMRect,
  ): Promise<void> {
    if (this._popupOpen && this._dialogEl?.open) {
      try {
        if (this._dialogEl.matches(':modal')) return;
      } catch {
        // ignore
      }
      this._popupOpen = false;
    }
    this._popupMode = mode;
    this._popupAlarm = alarm ?? null;
    this._confirmDeleteId = null;
    this._selectedSoundId = '';
    this._formError = null;
    if (mode === 'create') {
      const players = this._getAlexaPlayers();
      this._createTargetPlayer = alarm?.mediaPlayerId || players[0]?.entityId || '';
      this._dialMode = 'h';
      this._createDays = [];
      this._initialEditDaysKey = '';
      this._createAlarmType = 'default';
      this._createMusicProvider = '';
      this._createMusicEntity = '';
    } else if (mode === 'edit' && alarm) {
      this._createTargetPlayer = alarm.mediaPlayerId;
      this._dialMode = 'h';
      this._createHour = alarm.hour;
      this._createMinute = alarm.minute;
      this._createDays = [...alarm.days];
      this._initialEditDaysKey = [...alarm.days].sort().join(',');
    }
    this._popupOpen = true;
    this._isClosing = false;
    await this.updateComplete;
    if (this._dialogEl) {
      openModalDialog(this._dialogEl, this._surfaceEl ?? null, {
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
    this._confirmDeleteId = null;
    closeModalDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
      this._isClosing = false;
    });
  }

  private _onTrackMouseDown = (e: MouseEvent): void => {
    if (!this._trackEl || e.button !== 0) return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    this._dragActive = true;
    this._dragMoved = false;
    this._dragStartX = e.pageX - this._trackEl.offsetLeft;
    this._dragScrollLeft = this._trackEl.scrollLeft;
  };

  private _onTrackMouseMove = (e: MouseEvent): void => {
    if (!this._dragActive || !this._trackEl) return;
    const x = e.pageX - this._trackEl.offsetLeft;
    const walk = x - this._dragStartX;
    if (Math.abs(walk) > 6) {
      this._dragMoved = true;
      e.preventDefault();
      this._trackEl.scrollLeft = this._dragScrollLeft - walk;
    }
  };

  private _onTrackMouseUp = (): void => {
    this._dragActive = false;
  };

  private _handleCardClick(e: MouseEvent, alarm: ResolvedAlarm): void {
    if (this._dragMoved) {
      this._dragMoved = false;
      return;
    }
    if ((e.target as HTMLElement)?.closest('button')) return;
    const action = this._config?.tap_action ?? 'popup';
    if (action === 'none') return;
    if (action === 'more-info') {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          bubbles: true,
          composed: true,
          detail: { entityId: alarm.sensorEntityId },
        }),
      );
      return;
    }
    const rect = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect();
    void this._openPopup('detail', alarm, rect);
  }

  private _renderAlarmTile(alarm: ResolvedAlarm, isCompactWidth: boolean) {
    const it = this._isIt;
    const isEnabled = this._optimisticEnabled[alarm.id] ?? alarm.enabled;
    const isPending = this._pending.isPending(`toggle:${alarm.id}`);
    const metaLabel = `${alarm.recurrenceText} • ${alarm.label || alarm.deviceName}`;

    const cardClasses = {
      'alarm-root': true,
      'alarm-tile': true,
      'is-active': isEnabled,
      'is-compact-width': isCompactWidth,
    };

    return html`
      <ha-card
        class=${classMap(cardClasses)}
        data-active=${String(isEnabled)}
        @pointerdown=${(e: PointerEvent) => {
          if ((e.target as HTMLElement)?.closest('button')) return;
          triggerM3EPress(e.currentTarget as HTMLElement, e);
        }}
        @click=${(e: MouseEvent) => this._handleCardClick(e, alarm)}
      >
        <div class="tile-top-row">
          <ha-icon
            class="leading-icon"
            icon=${isEnabled ? 'mdi:alarm' : 'mdi:alarm-off'}
          ></ha-icon>

          <button
            type="button"
            role="switch"
            aria-checked=${String(isEnabled)}
            aria-label=${isEnabled
              ? it
                ? 'Disattiva sveglia'
                : 'Disable alarm'
              : it
                ? 'Attiva sveglia'
                : 'Enable alarm'}
            class=${classMap({ 'alarm-switch': true, 'is-on': isEnabled })}
            @pointerdown=${(e: PointerEvent) => {
              e.stopPropagation();
              triggerM3EPress(e.currentTarget as HTMLElement, e);
            }}
            @click=${(e: Event) => {
              e.stopPropagation();
              void this._toggleAlarm(e, alarm);
            }}
          >
            <span class="alarm-switch-thumb">
              ${isPending
                ? html`<m3e-loading-indicator size="12"></m3e-loading-indicator>`
                : nothing}
            </span>
          </button>
        </div>

        <div class="tile-bottom-col">
          <span class="alarm-time">${alarm.timeText}</span>
          <span class="alarm-meta">${metaLabel}</span>
        </div>
      </ha-card>
    `;
  }

  private _renderAddSlide(it: boolean) {
    return html`
      <button
        type="button"
        class="alarm-add-tile"
        title=${it ? 'Nuova sveglia Alexa' : 'New Alexa alarm'}
        aria-label=${it ? 'Nuova sveglia Alexa' : 'New Alexa alarm'}
        @pointerdown=${m3ePress}
        @click=${(e: MouseEvent) => {
          if (this._dragMoved) {
            this._dragMoved = false;
            return;
          }
          const rect = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect();
          void this._openPopup('create', null, rect);
        }}
      >
        <ha-icon class="add-icon" icon="mdi:plus"></ha-icon>
        <span class="add-label">${it ? 'Nuova' : 'New'}</span>
      </button>
    `;
  }

  private _renderEmptySlide(it: boolean) {
    return html`
      <ha-card class="alarm-root alarm-tile empty-alarm-card" data-active="false">
        <div class="tile-top-row">
          <ha-icon class="leading-icon" icon="mdi:alarm-off"></ha-icon>
        </div>
        <div class="tile-bottom-col">
          <span class="alarm-time">--:--</span>
          <span class="alarm-meta">${it ? 'Nessuna sveglia' : 'No alarms found'}</span>
        </div>
      </ha-card>
    `;
  }

  private _renderClockDial() {
    return html`
      <m3e-clock-picker
        .hour=${this._createHour}
        .minute=${this._createMinute}
        .mode=${this._dialMode}
        @time-changed=${(e: CustomEvent<ClockPickerChangeDetail>) => {
          this._createHour = e.detail.hour;
          this._createMinute = e.detail.minute;
        }}
        @mode-changed=${(e: CustomEvent<{ mode: ClockDialMode }>) => {
          this._dialMode = e.detail.mode;
        }}
      ></m3e-clock-picker>
    `;
  }

  private _renderPopup() {
    const it = this._isIt;
    const isEdit = this._popupMode === 'edit' && Boolean(this._popupAlarm);
    const isCreate = this._popupMode === 'create' || !this._popupAlarm;
    const isDialMode = isCreate || isEdit;
    const alarm = this._popupAlarm;
    const players = this._getAlexaPlayers();

    const activeTarget = this._createTargetPlayer || players[0]?.entityId || '';
    const { soundEntity, ascendingEntity } = this._getEchoCompanionEntities(activeTarget);
    const soundOptions = Array.isArray(soundEntity?.attributes.options)
      ? (soundEntity!.attributes.options as string[])
      : [];
    const soundCatalog = extractAlexaSoundCatalog(soundEntity);
    const usePerAlarmSoundId =
      soundCatalog.length > 0 &&
      hasAlexaAlarmSoundId(this.hass, isEdit ? 'update_alarm' : 'create_alarm');
    const hasSoundPicker = usePerAlarmSoundId || (Boolean(soundEntity) && soundOptions.length > 0);
    const selectedSoundLabel = usePerAlarmSoundId
      ? soundCatalog.find((s) => s.id === this._selectedSoundId)?.label ||
        (isEdit
          ? it
            ? 'Mantieni attuale'
            : 'Keep current'
          : it
            ? 'Predefinita Echo'
            : 'Echo default')
      : soundEntity?.state || soundOptions[0] || '';
    const ascendingOn = ascendingEntity?.state === 'on';
    const disabledTimeInvalid =
      isEdit &&
      Boolean(alarm) &&
      !alarm!.enabled &&
      !isDisabledAlarmEditTimeValid(this._createHour, this._createMinute);

    return html`
      <dialog
        class="m3e-dialog ${this._config?.popup_fullscreen ? 'is-fullscreen' : ''} ${isDialMode ? 'is-wide-2pane alarm-create-dialog' : ''} ${this._soundSheetOpen && hasSoundPicker ? 'has-side-pane' : ''}"
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closePopup();
        }}
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closePopup();
        }}
      >
        <div
          class="m3e-dialog-surface alarm-sheet"
          @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
        >
          <m3e-popup-header
            .hass=${this.hass}
            .config=${isDialMode ? { actions: [] } : this._config?.header}
            .fullscreen=${Boolean(this._config?.popup_fullscreen)}
            .defaultTitle=${isEdit
              ? it
                ? 'Modifica sveglia'
                : 'Edit alarm'
              : isCreate
                ? it
                  ? 'Nuova sveglia'
                  : 'New alarm'
                : alarm?.label || alarm?.deviceName || (it ? 'Sveglia' : 'Alarm')}
            .defaultSubtitle=${isEdit
              ? alarm?.deviceName || ''
              : isCreate
                ? 'Alexa Media Player'
                : alarm?.label && alarm?.deviceName && alarm.label !== alarm.deviceName
                  ? alarm.deviceName
                  : ''}
            .entityId=${alarm?.sensorEntityId ?? this._config?.entity}
            @m3e-close=${() => this._closePopup()}
          ></m3e-popup-header>

          ${isDialMode
            ? html`
                <div class="m3e-adaptive-panes">
                  <div class="m3e-pane alarm-dial-pane">
                    ${this._renderClockDial()}
                  </div>

                  <div class="m3e-pane">
                    <div class="m3-settings-stack">
                  <!-- Connected M3 Segmented Repeat Presets -->
                  <div class="m3-group">
                    <span class="m3-group-label">${it ? 'Ripetizione' : 'Repeat'}</span>
                    <div class="seg-group m3e-connected-group">
                      ${(
                        [
                          { id: '', label: it ? 'Una volta' : 'Once' },
                          { id: 'everyday', label: it ? 'Ogni giorno' : 'Daily' },
                          { id: 'weekdays', label: it ? 'Lun–Ven' : 'Weekdays' },
                          { id: 'weekends', label: it ? 'Weekend' : 'Weekend' },
                        ] as const
                      ).map((preset) => {
                        const selected =
                          preset.id === ''
                            ? this._createDays.length === 0
                            : this._createDays.includes(preset.id);
                        return html`
                          <button
                            type="button"
                            class="seg-btn m3e-connected-btn ${selected ? 'is-selected' : ''}"
                            @pointerdown=${m3ePress}
                            @click=${() => {
                              this._createDays = preset.id ? [preset.id] : [];
                            }}
                          >
                            <span>${preset.label}</span>
                          </button>
                        `;
                      })}
                    </div>

                    <div class="weekday-row">
                      ${(
                        [
                          { id: 'mon', it: 'L', en: 'M' },
                          { id: 'tue', it: 'M', en: 'T' },
                          { id: 'wed', it: 'M', en: 'W' },
                          { id: 'thu', it: 'G', en: 'T' },
                          { id: 'fri', it: 'V', en: 'F' },
                          { id: 'sat', it: 'S', en: 'S' },
                          { id: 'sun', it: 'D', en: 'S' },
                        ] as const
                      ).map((d) => {
                        const active = this._createDays.includes(d.id);
                        return html`
                          <button
                            type="button"
                            class="day-pill m3e-icon-btn ${active ? 'is-selected' : ''}"
                            @pointerdown=${m3ePress}
                            @click=${() => this._toggleCreateDay(d.id)}
                          >
                            <span>${it ? d.it : d.en}</span>
                          </button>
                        `;
                      })}
                    </div>
                  </div>

                  <!-- Native M3 Filter Chips for Echo Device (create only) -->
                  ${!isEdit && players.length > 0
                    ? html`
                        <div class="m3-group">
                          <span class="m3-group-label">${it ? 'Dispositivo Echo' : 'Echo device'}</span>
                          <div class="m3e-chips-row">
                            ${players.map((p) => {
                              const selected = activeTarget === p.entityId;
                              return html`
                                <button
                                  type="button"
                                  class="m3e-filter-chip ${selected ? 'selected' : ''}"
                                  aria-pressed=${String(selected)}
                                  @pointerdown=${m3ePress}
                                  @click=${() => {
                                    this._createTargetPlayer = p.entityId;
                                    this._selectedSoundId = '';
                                    this._formError = null;
                                  }}
                                >
                                  <ha-icon class="m3e-chip-icon" icon=${selected ? 'mdi:check' : 'mdi:speaker'}></ha-icon>
                                  <span>${p.name}</span>
                                </button>
                              `;
                            })}
                          </div>
                        </div>
                      `
                    : nothing}

                  ${isEdit
                    ? usePerAlarmSoundId
                      ? html`
                          <div class="m3-group">
                            <span class="m3-group-label">${it ? 'Suoneria' : 'Alarm sound'}</span>
                            <button
                              type="button"
                              class="amp-sound-picker"
                              @click=${() => this._openSoundSheet()}
                            >
                              <ha-icon icon="mdi:alarm-note"></ha-icon>
                              <span class="amp-sound-text">
                                <span class="amp-sound-label">${it ? 'Suono sveglia' : 'Alarm sound'}</span>
                                <span class="amp-sound-val">${selectedSoundLabel}</span>
                              </span>
                              <ha-icon class="amp-sound-chev" icon="mdi:chevron-right"></ha-icon>
                            </button>
                          </div>
                        `
                      : nothing
                    : html`
                        <!-- Google Home Segmented Alarm Type -->
                        <div class="m3-group">
                    <span class="m3-group-label">${it ? 'Suoneria' : 'Alarm sound'}</span>
                    <div class="m3e-gh-segmented">
                      <button
                        type="button"
                        class="m3e-gh-seg-btn ${this._createAlarmType === 'default' ? 'is-selected' : ''}"
                        @pointerdown=${onM3EGhSegPointerDown}
                        @click=${() => {
                          this._createAlarmType = 'default';
                        }}
                      >
                        <span>${it ? 'Predefinita' : 'Default'}</span>
                      </button>
                      <button
                        type="button"
                        class="m3e-gh-seg-btn ${this._createAlarmType === 'music' ? 'is-selected' : ''}"
                        @pointerdown=${onM3EGhSegPointerDown}
                        @click=${() => {
                          this._createAlarmType = 'music';
                        }}
                      >
                        <span>${it ? 'Musica' : 'Music'}</span>
                      </button>
                    </div>

                    ${this._createAlarmType === 'default' && hasSoundPicker
                      ? html`
                          <button
                            type="button"
                            class="amp-sound-picker"
                            @click=${() => this._openSoundSheet()}
                          >
                            <ha-icon icon="mdi:alarm-note"></ha-icon>
                            <span class="amp-sound-text">
                              <span class="amp-sound-label">
                                ${usePerAlarmSoundId
                                  ? it
                                    ? 'Suono sveglia'
                                    : 'Alarm sound'
                                  : it
                                    ? 'Suono predefinito'
                                    : 'Default sound'}
                              </span>
                              <span class="amp-sound-val">${selectedSoundLabel}</span>
                            </span>
                            <ha-icon class="amp-sound-chev" icon="mdi:chevron-right"></ha-icon>
                          </button>
                        `
                      : nothing}

                    ${this._createAlarmType === 'music'
                      ? html`
                          <div class="music-fields">
                            <label class="m3e-text-field">
                              <span class="m3e-tf-label">${it ? 'Provider' : 'Provider'}</span>
                              <input
                                type="text"
                                class="m3e-tf-input"
                                .value=${this._createMusicProvider}
                                placeholder="Spotify, TuneIn..."
                                @input=${(e: InputEvent) => {
                                  this._createMusicProvider = (e.target as HTMLInputElement).value;
                                }}
                              />
                            </label>
                            <label class="m3e-text-field">
                              <span class="m3e-tf-label">${it ? 'Stazione o playlist' : 'Station or playlist'}</span>
                              <input
                                type="text"
                                class="m3e-tf-input"
                                .value=${this._createMusicEntity}
                                placeholder=${it ? 'Es. Radio Deejay' : 'e.g. Chill Hits'}
                                @input=${(e: InputEvent) => {
                                  this._createMusicEntity = (e.target as HTMLInputElement).value;
                                }}
                              />
                            </label>
                          </div>
                        `
                      : nothing}
                  </div>

                  ${ascendingEntity
                    ? html`
                        <div class="amp-toggle-row">
                          <div class="amp-toggle-info">
                            <ha-icon icon="mdi:trending-up"></ha-icon>
                            <span>${it ? 'Sveglia graduale' : 'Ascending alarm'}</span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked=${String(ascendingOn)}
                            class="m3e-switch ${ascendingOn ? 'is-on' : ''}"
                            @pointerdown=${(e: PointerEvent) => {
                              onM3ESwitchPointerDown(
                                e,
                                ascendingOn,
                                (next) => void this._toggleAscendingAlarm(ascendingEntity.entity_id, next),
                              );
                            }}
                            @click=${() =>
                              void this._toggleAscendingAlarm(ascendingEntity.entity_id, !ascendingOn)}
                          >
                            <span class="m3e-switch-thumb"></span>
                          </button>
                        </div>
                      `
                    : nothing}
                      `}
                </div>

                ${disabledTimeInvalid
                  ? html`
                      <div class="alarm-form-warning" role="status">
                        ${it
                          ? 'Per modificare una sveglia disattivata scegli un orario distante più di 5 minuti.'
                          : 'To edit a disabled alarm, choose a time more than 5 minutes ahead.'}
                      </div>
                    `
                  : nothing}

                ${this._formError
                  ? html`<div class="alarm-form-error" role="alert">${this._formError}</div>`
                  : nothing}

                <button
                  type="button"
                  class="m3-pill-btn is-primary"
                  ?disabled=${this._saving ||
                  disabledTimeInvalid ||
                  (!isEdit && !this._createTargetPlayer && players.length === 0)}
                  @click=${() => (isEdit ? void this._updateAlarm() : void this._createAlarm())}
                >
                  ${this._saving
                    ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                    : html`<ha-icon icon="mdi:alarm-check"></ha-icon>`}
                  <span>
                    ${isEdit
                      ? it
                        ? 'Salva modifiche'
                        : 'Save changes'
                      : it
                        ? 'Crea sveglia'
                        : 'Create alarm'}
                  </span>
                </button>
                  </div>
                </div>
              `
            : alarm
              ? html`
                  <div class="detail-hero">
                    <span class="detail-clock">${alarm.timeText}</span>
                    <span class="detail-sub">${alarm.recurrenceText}</span>
                  </div>

                  <div class="detail-actions">
                    <button
                      type="button"
                      class="m3-pill-btn ${alarm.enabled ? 'is-tonal' : 'is-primary'}"
                      @click=${(e: Event) => this._toggleAlarm(e, alarm)}
                    >
                      <ha-icon icon=${alarm.enabled ? 'mdi:alarm-off' : 'mdi:alarm-check'}></ha-icon>
                      <span>
                        ${alarm.enabled
                          ? it
                            ? 'Disattiva'
                            : 'Disable'
                          : it
                            ? 'Attiva'
                            : 'Enable'}
                      </span>
                    </button>

                    ${!alarm.isMonthly && this._hasUpdateAlarmService
                      ? html`
                          <button
                            type="button"
                            class="m3-squircle-btn"
                            @click=${() => {
                              this._popupMode = 'edit';
                              this._createTargetPlayer = alarm.mediaPlayerId;
                              this._dialMode = 'h';
                              this._createHour = alarm.hour;
                              this._createMinute = alarm.minute;
                              this._createDays = [...alarm.days];
                              this._initialEditDaysKey = [...alarm.days].sort().join(',');
                              this._selectedSoundId = '';
                              this._formError = null;
                            }}
                          >
                            <ha-icon icon="mdi:pencil-outline"></ha-icon>
                            <span>${it ? 'Modifica sveglia' : 'Edit alarm'}</span>
                          </button>
                        `
                      : nothing}

                    ${alarm.enabled && alarm.isRecurring
                      ? html`
                          <button
                            type="button"
                            class="m3-squircle-btn"
                            @click=${() => this._skipNextAlarm(alarm)}
                          >
                            <ha-icon icon="mdi:skip-next"></ha-icon>
                            <span>${it ? 'Salta prossima' : 'Skip next'}</span>
                          </button>
                        `
                      : nothing}

                    <button
                      type="button"
                      class="m3-squircle-btn is-danger"
                      @click=${() => this._deleteAlarm(alarm)}
                    >
                      <ha-icon icon="mdi:delete-outline"></ha-icon>
                      <span>
                        ${this._confirmDeleteId === alarm.id
                          ? it
                            ? 'Conferma eliminazione'
                            : 'Confirm delete'
                          : it
                            ? 'Elimina sveglia'
                            : 'Delete alarm'}
                      </span>
                    </button>
                  </div>
                `
              : nothing}
        </div>

        ${this._soundSheetOpen && hasSoundPicker
          ? html`
              <div
                class="sound-sheet-backdrop m3e-side-pane-backdrop ${this._soundSheetClosing ? 'is-closing' : ''}"
                @click=${() => this._closeSoundSheet()}
              >
                <div
                  class="sound-sheet m3e-side-pane ${this._soundSheetClosing ? 'is-closing' : ''}"
                  @click=${(e: Event) => e.stopPropagation()}
                >
                  <m3e-option-selector
                    variant="standard"
                    .headless=${false}
                    .sheetTitle=${it ? 'Suoneria sveglia' : 'Alarm sound'}
                    .options=${usePerAlarmSoundId
                      ? [
                          {
                            value: '',
                            label: isEdit
                              ? it
                                ? 'Mantieni attuale'
                                : 'Keep current'
                              : it
                                ? 'Predefinita Echo'
                                : 'Echo default',
                          },
                          ...soundCatalog.map((s) => ({ value: s.id, label: s.label })),
                        ]
                      : soundOptions.map((opt) => ({ value: opt, label: opt }))}
                    .selectedValue=${usePerAlarmSoundId
                      ? this._selectedSoundId
                      : soundEntity?.state || ''}
                    @m3e-select=${(e: CustomEvent<{ value: string }>) => {
                      if (usePerAlarmSoundId) {
                        this._selectedSoundId = e.detail.value;
                        this._formError = null;
                        this._closeSoundSheet();
                      } else if (soundEntity) {
                        void this._selectAlarmSound(soundEntity.entity_id, e.detail.value);
                      }
                    }}
                    @m3e-close=${() => this._closeSoundSheet()}
                  ></m3e-option-selector>
                </div>
              </div>
            `
          : nothing}
      </dialog>
    `;
  }

  protected render() {
    if (!this._config) return nothing;
    const it = this._isIt;
    const alarms = this._resolveAllAlarms();
    const count = alarms.length;
    const isCompactWidth = count >= 3;
    const canCreate =
      this._getAlexaPlayers().length > 0 ||
      Boolean(this._config.entity) ||
      (this._config.entities?.length ?? 0) > 0 ||
      this._config.auto_detect !== false;
    const headerTitle =
      this._config.name ||
      (it
        ? count > 0
          ? `Prossime • ${count} ${count === 1 ? 'sveglia' : 'sveglie'}`
          : 'Sveglie'
        : count > 0
          ? `Upcoming • ${count} ${count === 1 ? 'alarm' : 'alarms'}`
          : 'Alarms');

    return html`
      <div class="alarm-section-header">${headerTitle}</div>
      <div
        class="alarm-carousel m3e-scroll-fade"
        @mousedown=${this._onTrackMouseDown}
        @mousemove=${this._onTrackMouseMove}
        @mouseup=${this._onTrackMouseUp}
        @mouseleave=${this._onTrackMouseUp}
      >
        ${count === 0
          ? this._renderEmptySlide(it)
          : alarms.map((a) => this._renderAlarmTile(a, isCompactWidth))}
        ${canCreate ? this._renderAddSlide(it) : nothing}
      </div>

      ${this._popupOpen ? this._renderPopup() : nothing}
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .alarm-form-warning {
        padding: 10px 14px;
        border-radius: 14px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        font-size: 12.5px;
        line-height: 1.35;
      }

      .alarm-form-error {
        padding: 10px 14px;
        border-radius: 14px;
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
        font-size: 12.5px;
        line-height: 1.35;
      }

      .alarm-section-header {
        font-size: 16px;
        line-height: 24px;
        font-weight: 600;
        padding-inline: 4px;
        margin-bottom: 10px;
        color: var(--md-sys-color-on-surface);
      }

      .alarm-carousel {
        display: flex;
        align-items: stretch;
        gap: 8px;
        width: calc(100% + 12px);
        margin-inline: -6px;
        padding: 4px 6px 8px;
        scroll-padding-inline: 6px;
        --m3e-scroll-fade-size: 12px;
        box-sizing: border-box;
        overflow-x: auto;
        overflow-y: hidden;
        scroll-snap-type: x proximity;
        scrollbar-width: none;
        touch-action: pan-x pan-y;
      }

      .alarm-carousel::-webkit-scrollbar {
        display: none;
      }

      ha-card.alarm-root.alarm-tile {
        position: relative;
        flex: 0 0 196px;
        width: 196px;
        min-height: 176px;
        height: auto;
        border-radius: 28px;
        padding: 20px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 16px;
        box-sizing: border-box;
        overflow: hidden;
        scroll-snap-align: start;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        background-color: var(--md-sys-color-surface-container-low);
        color: var(--md-sys-color-on-surface);
        transition:
          transform 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          background-color 220ms cubic-bezier(0.2, 0, 0, 1),
          color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      ha-card.alarm-root.alarm-tile.is-compact-width {
        flex: 0 0 184px;
        width: 184px;
      }

      ha-card.alarm-root.alarm-tile[data-active='true'] {
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      ha-card.alarm-root.alarm-tile:active,
      ha-card.alarm-root.alarm-tile.is-pressed {
        transform: scale(0.97);
      }

      .tile-top-row {
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .leading-icon {
        --mdc-icon-size: 24px;
        flex-shrink: 0;
        color: var(--md-sys-color-on-surface-variant);
        transition: color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      ha-card.alarm-root.alarm-tile[data-active='true'] .leading-icon {
        color: var(--md-sys-color-on-primary-container);
      }

      .tile-bottom-col {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .alarm-time {
        font-size: 32px;
        line-height: 40px;
        letter-spacing: -0.25px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }

      .alarm-meta {
        font-size: 12px;
        line-height: 16px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      ha-card.alarm-root.alarm-tile[data-active='true'] .alarm-meta {
        color: var(--md-sys-color-on-primary-container);
      }

      /* Compact M3 Expressive Switch (transform-based thumb, 48x28) */
      .alarm-switch {
        position: relative;
        width: 48px;
        height: 28px;
        border-radius: 9999px;
        border: 2px solid var(--md-sys-color-outline);
        background: var(--md-sys-color-surface-container-highest);
        padding: 0;
        box-sizing: border-box;
        cursor: pointer;
        flex-shrink: 0;
        -webkit-tap-highlight-color: transparent;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .alarm-switch.is-on {
        background: var(--md-sys-color-primary);
        border-color: var(--md-sys-color-primary);
      }

      .alarm-switch-thumb {
        --_sw-x: 4px;
        position: absolute;
        top: 50%;
        left: 0;
        width: 16px;
        height: 16px;
        border-radius: 9999px;
        display: grid;
        place-items: center;
        background: var(--md-sys-color-outline);
        color: var(--md-sys-color-primary);
        transform: translate3d(var(--_sw-x), -50%, 0);
        transition:
          transform 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          width 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          height 350ms cubic-bezier(0.34, 1.45, 0.64, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .alarm-switch.is-on .alarm-switch-thumb {
        --_sw-x: 22px;
        width: 20px;
        height: 20px;
        background: var(--md-sys-color-on-primary);
      }

      .alarm-switch:active .alarm-switch-thumb,
      .alarm-switch.is-pressed .alarm-switch-thumb {
        --_sw-x: 3px;
        width: 18px;
        height: 18px;
      }

      .alarm-switch.is-on:active .alarm-switch-thumb,
      .alarm-switch.is-on.is-pressed .alarm-switch-thumb {
        --_sw-x: 21px;
        width: 22px;
        height: 22px;
      }

      .alarm-add-tile {
        flex: 0 0 76px;
        width: 76px;
        min-height: 176px;
        border-radius: 28px;
        border: 0;
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
        scroll-snap-align: start;
        position: relative;
        overflow: hidden;
        padding: 0;
        font-family: inherit;
        -webkit-tap-highlight-color: transparent;
        transition: transform 350ms cubic-bezier(0.34, 1.45, 0.64, 1);
      }

      .alarm-add-tile:active,
      .alarm-add-tile.is-pressed {
        transform: scale(0.95);
      }

      .add-icon {
        --mdc-icon-size: 24px;
      }

      .add-label {
        font-size: 12px;
        line-height: 16px;
        font-weight: 500;
      }

      @media (prefers-reduced-motion: reduce) {
        ha-card.alarm-root.alarm-tile,
        .alarm-switch,
        .alarm-switch-thumb,
        .alarm-add-tile {
          transition:
            transform 120ms linear,
            width 120ms linear,
            height 120ms linear,
            background-color 120ms linear,
            border-color 120ms linear,
            color 120ms linear;
        }
      }

      /* =====================================================================
         POPUP SHEET + M3 24H CLOCK DIAL + TONAL SETTINGS
         ===================================================================== */
      .alarm-sheet {
        display: flex;
        flex-direction: column;
        gap: 16px;
        max-width: 420px;
        width: 100%;
      }

      @media (min-width: 768px) {
        dialog.alarm-create-dialog.is-wide-2pane {
          --m3e-pane-cols: 320px 1fr;
          --m3e-pane-gap: 32px;
        }

        dialog.alarm-create-dialog.is-wide-2pane .alarm-sheet {
          max-width: none;
        }

        dialog.alarm-create-dialog.is-wide-2pane .alarm-dial-pane {
          align-self: center;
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
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* Native M3E Tonal Settings Stack (zero harsh borders) */
      .m3-settings-stack {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .m3-group {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .m3-group-label {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.02em;
        color: var(--md-sys-color-on-surface-variant);
        padding-left: 4px;
      }

      /* Connected M3 Segmented Pill Bar */
      .seg-group {
        width: 100%;
      }

      .seg-btn {
        appearance: none;
        border: 0;
        flex: 1 1 0;
        height: 38px;
        --m3e-connected-outer-radius: 19px;
        padding: 0 8px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 500;
        display: grid;
        place-items: center;
        cursor: pointer;
        white-space: nowrap;
      }

      .seg-btn.is-selected {
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        font-weight: 600;
      }

      /* Borderless Tonal Weekday Circles (strict 40x40px geometry on all widths) */
      .weekday-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }

      .day-pill {
        appearance: none;
        border: 0;
        padding: 0;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
        width: 40px;
        height: 40px;
        aspect-ratio: 1;
        flex: 0 0 40px;
        border-radius: 50%;
        --m3e-icon-btn-pressed-radius: 12px;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .day-pill.is-selected {
        background: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
        border-radius: 50%;
      }

      .amp-sound-picker {
        appearance: none;
        border: 0;
        margin-top: 6px;
        width: 100%;
        min-height: 52px;
        padding: 8px 14px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: flex;
        align-items: center;
        gap: 12px;
        cursor: pointer;
        text-align: left;
        font-family: inherit;
      }

      .amp-sound-picker ha-icon {
        --mdc-icon-size: 20px;
        color: var(--md-sys-color-primary);
        flex-shrink: 0;
      }

      .amp-sound-text {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .amp-sound-label {
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .amp-sound-val {
        font-size: 14px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .amp-sound-chev {
        color: var(--md-sys-color-on-surface-variant) !important;
      }

      .amp-toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 4px 2px;
      }

      .amp-toggle-info {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 14px;
        font-weight: 500;
      }

      .amp-toggle-info ha-icon {
        --mdc-icon-size: 20px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .music-fields {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-top: 6px;
      }

      .detail-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 8px 0;
      }

      .detail-clock {
        font-size: 52px;
        font-weight: 600;
        line-height: 1.05;
        font-variant-numeric: tabular-nums;
      }

      .detail-sub {
        font-size: 14px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .detail-actions {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .sound-sheet-backdrop {
        position: fixed;
        inset: 0;
        z-index: 20;
        background: rgba(0, 0, 0, 0.45);
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }

      .sound-sheet {
        width: 100%;
        max-width: 460px;
        max-height: 85dvh;
        background: var(--md-sys-color-surface-container-low);
        border-radius: 28px 28px 0 0;
        padding: 12px 20px calc(24px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-sizing: border-box;
      }

      .m3-pill-btn,
      .m3-squircle-btn {
        appearance: none;
        border: none;
        cursor: pointer;
        width: 100%;
        height: 50px;
        flex-shrink: 0;
        padding: 0 18px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-family: inherit;
        font-size: 14px;
        font-weight: 600;
        transition:
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1),
          transform 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-pill-btn {
        border-radius: 25px;
      }

      .m3-pill-btn:active:not(:disabled) {
        border-radius: 14px;
        transform: scale(0.96);
      }

      .m3-pill-btn.is-primary {
        background-color: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
      }

      .m3-pill-btn.is-tonal {
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .m3-squircle-btn {
        border-radius: 16px;
        background-color: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
      }

      .m3-squircle-btn:active:not(:disabled) {
        border-radius: 11px;
        transform: scale(0.96);
      }

      .m3-squircle-btn.is-danger {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-alarm-card': M3EAlarmCard;
  }
}
