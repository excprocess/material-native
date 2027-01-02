import { LitElement, html, svg, css, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import type { HassEntity, HomeAssistant, M3ETimerCardConfig } from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { openModalDialog, closeModalDialog, forceCloseDialog } from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { ScrollFadeController } from '../utils/scroll-fade';
import { PendingActionController, PENDING_PROP } from '../utils/pending-action';
import { getLocale } from '../utils/i18n';
import { triggerM3EPress } from '../utils/m3e-press';
import { onM3ESwitchPointerDown } from '../utils/m3e-switch-drag';
import '../components/m3e-loading-indicator';
import '../components/m3e-popup-header';
import '../components/m3e-dynamic-icon';
import '../components/m3e-circular-progress';
import '../components/m3e-confirm-dialog';
import { normalizeTimerIconLevel } from '../utils/dynamic-icon-levels';
import { hasAlexaDeleteTimer, resolveAlexaMediaPlayer } from '../utils/alexa-helpers';

export type TimerSourceKind = 'ha_timer' | 'voice_assist' | 'alexa' | 'google_home';

interface ResolvedTimer {
  id: string;
  rawTimerId?: string;
  entityId: string;
  mediaPlayerId?: string;
  source: TimerSourceKind;
  timerName?: string;
  deviceName: string;
  state: 'active' | 'paused' | 'ringing' | 'idle' | 'unavailable';
  durationSec: number;
  remainingSec: number;
  finishesAtMs: number | null;
  nativeControllable: boolean;
  canDeleteNative: boolean;
}

const TIMER_ICONS = [
  'mdi:timer-outline',
  'mdi:pasta',
  'mdi:tea-outline',
  'mdi:stove',
  'mdi:washing-machine',
  'mdi:dumbbell',
  'mdi:meditation',
  'mdi:sprout-outline',
];

function buildFlatArcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const sweep = endDeg - startDeg;
  if (sweep <= 0.1) return '';
  if (sweep >= 359.5) {
    const rad0 = (startDeg * Math.PI) / 180;
    const radMid = ((startDeg + 180) * Math.PI) / 180;
    const x0 = cx + r * Math.cos(rad0);
    const y0 = cy + r * Math.sin(rad0);
    const xm = cx + r * Math.cos(radMid);
    const ym = cy + r * Math.sin(radMid);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 1 1 ${xm.toFixed(2)} ${ym.toFixed(2)} A ${r} ${r} 0 1 1 ${x0.toFixed(2)} ${y0.toFixed(2)}`;
  }
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function buildWavyArcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
  amplitude: number,
  waves: number,
  phaseRad: number,
): string {
  const sweep = endDeg - startDeg;
  if (sweep <= 0.5) return '';
  if (amplitude <= 0.05) return buildFlatArcPath(cx, cy, r, startDeg, endDeg);

  const steps = Math.max(12, Math.round(sweep / 2.5));
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const deg = startDeg + t * sweep;
    const theta = (deg * Math.PI) / 180;
    const rad = r + amplitude * Math.sin(waves * theta + phaseRad);
    const x = cx + rad * Math.cos(theta);
    const y = cy + rad * Math.sin(theta);
    parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return parts.join(' ');
}

function formatTimerDisplay(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

function parseHmsToSeconds(val?: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 100_000 ? Math.round(val / 1000) : Math.max(0, val);
  }
  if (typeof val !== 'string' || !val.trim()) return 0;
  const trimmed = val.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    return n > 100_000 ? Math.round(n / 1000) : Math.max(0, n);
  }
  const parts = trimmed.split(':').map((n) => Number(n) || 0);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function secondsToHms(totalSec: number): string {
  const clamped = Math.max(0, Math.round(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function formatSeconds(totalSec: number): string {
  const clamped = Math.max(0, Math.ceil(totalSec));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function parseEpochMs(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return val > 1e12 ? val : val * 1000;
  }
  if (typeof val === 'string' && val.trim()) {
    const num = Number(val);
    if (Number.isFinite(num) && num > 1e9) {
      return num > 1e12 ? num : num * 1000;
    }
    const ms = Date.parse(val);
    if (!Number.isNaN(ms)) return ms;
  }
  return null;
}

function cleanDeviceLabel(entity: HassEntity): string {
  const raw = String(entity.attributes.friendly_name || entity.entity_id);
  return raw.replace(/\s*(next timer|timers|timer|prossimo timer)\s*$/i, '').trim() || raw;
}

function isAlexaTimerEntity(entity: HassEntity): boolean {
  const id = entity.entity_id.toLowerCase();
  if (!id.startsWith('sensor.')) return false;
  // Strictly exclude Alexa alarm & reminder sensors (they also expose sorted_active / sorted_all)
  if (
    id.includes('alarm') ||
    id.includes('allarme') ||
    id.includes('sveglia') ||
    id.includes('reminder') ||
    id.includes('promemoria')
  ) {
    return false;
  }
  const attrs = entity.attributes;
  if (id.endsWith('_next_timer') || id.includes('timer')) {
    return (
      attrs.sorted_active !== undefined ||
      attrs.sorted_all !== undefined ||
      id.endsWith('_next_timer')
    );
  }
  if (attrs.sorted_active !== undefined || attrs.sorted_all !== undefined) {
    const raw = String(attrs.sorted_active ?? attrs.sorted_all ?? '');
    if (raw.includes('"ALARM"') || raw.includes('"REMINDER"')) return false;
    if (raw.includes('"TIMER"')) return true;
  }
  return false;
}

function isGoogleHomeTimerEntity(entity: HassEntity): boolean {
  const attrs = entity.attributes;
  if (Array.isArray(attrs.timers)) {
    const first = attrs.timers[0] as Record<string, unknown> | undefined;
    if (!first || 'fire_time' in first || 'timer_id' in first || 'local_time_iso' in first) {
      return true;
    }
  }
  const id = entity.entity_id.toLowerCase();
  return id.startsWith('sensor.') && id.endsWith('_timers') && attrs.timers !== undefined;
}

function isVoiceAssistTimerEntity(entity: HassEntity): boolean {
  const id = entity.entity_id.toLowerCase();
  const attrs = entity.attributes;
  if (Array.isArray(attrs.active_timers)) return true;
  if (
    id.startsWith('assist_satellite.') &&
    (attrs.timers !== undefined || attrs.finishes_at !== undefined)
  ) {
    return true;
  }
  if (
    id.startsWith('sensor.') &&
    (id.includes('assist') || id.includes('voice') || id.includes('satellite')) &&
    (id.includes('timer') || attrs.finishes_at !== undefined || Array.isArray(attrs.timers))
  ) {
    return true;
  }
  return false;
}

@customElement('m3e-timer-card')
export class M3eTimerCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETimerCardConfig;
  @state() private _pressedId: string | null = null;
  @state() private _nowMs = Date.now();
  @state() private _ringingIds: Record<string, number> = {};

  // M3E Native Timer Popup state
  @state() private _popupOpen = false;
  @state() private _isClosing = false;
  @state() private _popupMode: 'edit' | 'create' = 'edit';
  @state() private _popupTimer: ResolvedTimer | null = null;
  @state() private _confirmDeleteId: string | null = null;
  @state() private _confirmDeleteOpen = false;
  @state() private _confirmDeleteTimer: ResolvedTimer | null = null;
  @state() private _deleteError: string | null = null;
  @state() private _editName = '';
  @state() private _editIcon = 'mdi:timer-outline';
  @state() private _editRestore = true;
  @state() private _kpDigits = '1000';
  @state() private _durationDirty = false;
  @state() private _saving = false;

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;
  @query('.timer-carousel') private _trackEl?: HTMLDivElement;
  private readonly _scrollFade = new ScrollFadeController(this);

  private readonly _pending = new PendingActionController(this);
  private _tickTimer?: number;
  private _ringCleanTimer?: number;
  private _prevStates = new Map<string, { state: string; finishesAtMs: number | null }>();
  private _dragActive = false;
  private _dragMoved = false;
  private _dragStartX = 0;
  private _dragScrollLeft = 0;
  private _waveRafId?: number;
  private _wavePhase = 0;
  private _waveLastTs = 0;

  public setConfig(config: M3ETimerCardConfig): void {
    if (!config) {
      throw new Error('m3e-timer-card: invalid configuration');
    }
    const hasExplicitEntity = Boolean(
      config.entity?.trim() || (Array.isArray(config.entities) && config.entities.length > 0),
    );
    this._config = {
      tap_action: 'popup',
      auto_detect: config.auto_detect ?? !hasExplicitEntity,
      include_ha_timers: config.include_ha_timers !== false,
      include_voice_assist: config.include_voice_assist !== false,
      include_alexa: config.include_alexa !== false,
      include_google_home: config.include_google_home !== false,
      progress_style: config.progress_style ?? 'wavy',
      size: config.size ?? 'medium',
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

  public static getStubConfig(hass?: HomeAssistant): M3ETimerCardConfig {
    const timerEntity = hass
      ? Object.keys(hass.states).find(
          (id) =>
            id.startsWith('timer.') ||
            id.endsWith('_next_timer') ||
            id.endsWith('_timers'),
        )
      : undefined;
    return {
      type: 'custom:m3e-timer-card',
      entity: timerEntity,
      auto_detect: !timerEntity,
      tap_action: 'popup',
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-timer-card-editor');
    return document.createElement('m3e-timer-card-editor');
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._syncTicker();
    this._syncWaveAnimation();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopTicker();
    this._stopWaveAnimation();
    if (this._ringCleanTimer) {
      window.clearTimeout(this._ringCleanTimer);
      this._ringCleanTimer = undefined;
    }
    forceCloseDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
    this._stopPopupRingRaf();
      this._isClosing = false;
    });
  }

  private _collectWatchedEntityIds(hass: HomeAssistant): string[] {
    if (!this._config) return [];
    const ids = new Set<string>();
    if (this._config.entity?.trim()) ids.add(this._config.entity.trim());
    for (const extra of this._config.entities ?? []) {
      if (extra?.trim()) ids.add(extra.trim());
    }
    if (this._config.auto_detect) {
      for (const [id, ent] of Object.entries(hass.states)) {
        if (this._config.include_ha_timers !== false && id.startsWith('timer.')) {
          ids.add(id);
        } else if (this._config.include_alexa !== false && isAlexaTimerEntity(ent)) {
          ids.add(id);
        } else if (this._config.include_google_home !== false && isGoogleHomeTimerEntity(ent)) {
          ids.add(id);
        } else if (this._config.include_voice_assist !== false && isVoiceAssistTimerEntity(ent)) {
          ids.add(id);
        }
      }
    }
    return Array.from(ids);
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('_config') ||
      changedProps.has('_pressedId') ||
      changedProps.has('_nowMs') ||
      changedProps.has('_ringingIds') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_isClosing') ||
      changedProps.has('_popupMode') ||
      changedProps.has('_popupTimer') ||
      changedProps.has('_confirmDeleteId') ||
      changedProps.has('_confirmDeleteOpen') ||
      changedProps.has('_confirmDeleteTimer') ||
      changedProps.has('_deleteError') ||
      changedProps.has('_editName') ||
      changedProps.has('_editIcon') ||
      changedProps.has('_editRestore') ||
      changedProps.has('_kpDigits') ||
      changedProps.has('_durationDirty') ||
      changedProps.has('_saving') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }
    if (changedProps.has('hass') && this._config && this.hass && !this._isClosing) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass) return true;
      if (oldHass.language !== this.hass.language) return true;
      const watched = this._collectWatchedEntityIds(this.hass);
      for (const id of watched) {
        if (oldHass.states[id] !== this.hass.states[id]) return true;
      }
      if (this._config.auto_detect) {
        if (Object.keys(oldHass.states).length !== Object.keys(this.hass.states).length) {
          return true;
        }
      }
    }
    return false;
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    this._scrollFade.attach(this._trackEl);
    if (changedProps.has('hass') || changedProps.has('_config')) {
      const timers = this._resolveAllTimers();
      for (const t of timers) {
        this._pending.sync(`primary:${t.id}`, t.state);
        const prev = this._prevStates.get(t.id);
        if (
          prev &&
          prev.state === 'active' &&
          t.state === 'idle' &&
          prev.finishesAtMs !== null &&
          Date.now() >= prev.finishesAtMs - 1500
        ) {
          this._triggerRinging(t.id);
        }
        this._prevStates.set(t.id, { state: t.state, finishesAtMs: t.finishesAtMs });
      }
      if (this._popupOpen && this._popupTimer) {
        const refreshed = timers.find((t) => t.id === this._popupTimer!.id);
        if (refreshed) this._popupTimer = refreshed;
      }
      this._syncTicker();
    }
    this._syncWaveAnimation();
  }

  private _stopWaveAnimation(): void {
    if (this._waveRafId !== undefined) {
      window.cancelAnimationFrame(this._waveRafId);
      this._waveRafId = undefined;
    }
    this._waveLastTs = 0;
  }

  private _syncWaveAnimation(): void {
    if (
      !this.isConnected ||
      (this._config?.progress_style ?? 'wavy') !== 'wavy' ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    ) {
      this._stopWaveAnimation();
      return;
    }

    const activePaths = this.renderRoot.querySelectorAll<SVGPathElement>(
      'path.ring-progress-wavy[data-active="1"]',
    );
    if (activePaths.length === 0) {
      this._stopWaveAnimation();
      return;
    }

    if (this._waveRafId !== undefined) return;
    const step = (ts: number) => {
      if (!this.isConnected) {
        this._stopWaveAnimation();
        return;
      }
      if (this._waveLastTs > 0) {
        const dt = Math.min(0.1, (ts - this._waveLastTs) / 1000);
        this._wavePhase = (this._wavePhase + dt * 2.2) % (Math.PI * 2);
      }
      this._waveLastTs = ts;

      const paths = this.renderRoot.querySelectorAll<SVGPathElement>(
        'path.ring-progress-wavy[data-active="1"]',
      );
      if (paths.length === 0) {
        this._stopWaveAnimation();
        return;
      }
      paths.forEach((p) => {
        const sweep = Number(p.dataset.sweep ?? '0');
        if (sweep > 0.5) {
          p.setAttribute(
            'd',
            buildWavyArcPath(50, 50, 40, -90, -90 + sweep, 2.8, 10, this._wavePhase),
          );
        }
      });
      this._waveRafId = window.requestAnimationFrame(step);
    };
    this._waveRafId = window.requestAnimationFrame(step);
  }

  private _isItalian(): boolean {
    const lang = this.hass ? getLocale(this.hass) : 'en';
    return lang.toLowerCase().startsWith('it');
  }

  private _syncTicker(): void {
    const timers = this._resolveAllTimers();
    const hasActive = timers.some((t) => t.state === 'active');
    if (hasActive && !this._tickTimer) {
      this._nowMs = Date.now();
      this._tickTimer = window.setInterval(() => {
        this._nowMs = Date.now();
        const curTimers = this._resolveAllTimers();
        let stillActive = false;
        for (const t of curTimers) {
          if (t.state === 'active') {
            if (t.finishesAtMs !== null && this._nowMs >= t.finishesAtMs) {
              this._triggerRinging(t.id);
            } else {
              stillActive = true;
            }
          }
        }
        if (!stillActive) this._stopTicker();
      }, 250);
    } else if (!hasActive && this._tickTimer) {
      this._stopTicker();
    }
    this._syncPopupRingRaf(timers);
  }

  private _popupRingRafId: number | null = null;

  private _stopPopupRingRaf(): void {
    if (this._popupRingRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._popupRingRafId);
      this._popupRingRafId = null;
    }
  }

  private _syncPopupRingRaf(timers: ResolvedTimer[]): void {
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const activePopupTimer =
      this._popupOpen && !reducedMotion
        ? timers.find((t) => t.id === this._popupTimer?.id && t.state === 'active' && t.finishesAtMs !== null)
        : undefined;
    if (!activePopupTimer) {
      this._stopPopupRingRaf();
      return;
    }
    if (this._popupRingRafId !== null || typeof requestAnimationFrame === 'undefined') return;
    const tick = () => {
      if (!this._popupOpen) {
        this._popupRingRafId = null;
        return;
      }
      const latest = this._resolveAllTimers().find(
        (t) => t.id === this._popupTimer?.id && t.state === 'active' && t.finishesAtMs !== null,
      );
      if (!latest || latest.finishesAtMs === null) {
        this._popupRingRafId = null;
        return;
      }
      const remSec = Math.max(0, (latest.finishesAtMs - Date.now()) / 1000);
      const ring = this.shadowRoot?.querySelector('m3e-circular-progress.popup-ring-progress') as
        | (HTMLElement & { value: number; max: number })
        | null;
      if (ring) {
        ring.max = Math.max(1, latest.durationSec);
        ring.value = remSec;
      }
      if (remSec > 0) {
        this._popupRingRafId = requestAnimationFrame(tick);
      } else {
        this._popupRingRafId = null;
      }
    };
    this._popupRingRafId = requestAnimationFrame(tick);
  }

  private _stopTicker(): void {
    if (this._tickTimer) {
      window.clearInterval(this._tickTimer);
      this._tickTimer = undefined;
    }
    this._stopPopupRingRaf();
  }

  private _triggerRinging(timerId: string): void {
    const expires = Date.now() + 15_000;
    this._ringingIds = { ...this._ringingIds, [timerId]: expires };
    if (this._ringCleanTimer) window.clearTimeout(this._ringCleanTimer);
    this._ringCleanTimer = window.setTimeout(() => {
      const now = Date.now();
      const next: Record<string, number> = {};
      for (const [k, exp] of Object.entries(this._ringingIds)) {
        if (exp > now) next[k] = exp;
      }
      this._ringingIds = next;
    }, 15_200);
  }

  private _isRingingId(timerId: string): boolean {
    const exp = this._ringingIds[timerId];
    return typeof exp === 'number' && exp > Date.now();
  }

  /* =========================================================================
     MULTI-SOURCE TIMER PARSERS (HA Native, Voice Assist, Alexa, Google Home)
     ========================================================================= */
  private _parseEntityTimers(entity: HassEntity): ResolvedTimer[] {
    const nowMs = this._nowMs;
    const deviceName = cleanDeviceLabel(entity);
    const attrs = entity.attributes;

    // 1. Native Home Assistant `timer.*`
    if (entity.entity_id.startsWith('timer.')) {
      const st = String(entity.state ?? 'unavailable').toLowerCase();
      const durationSec = Math.max(1, parseHmsToSeconds(attrs.duration));
      const id = `ha:${entity.entity_id}`;

      if (st === 'unavailable' || st === 'unknown') {
        return [{
          id,
          entityId: entity.entity_id,
          source: 'ha_timer',
          deviceName,
          state: 'unavailable',
          durationSec,
          remainingSec: durationSec,
          finishesAtMs: null,
          nativeControllable: true,
          canDeleteNative: false,
        }];
      }

      if (st === 'active') {
        const finishesAtMs = parseEpochMs(attrs.finishes_at);
        const rem =
          finishesAtMs !== null
            ? Math.max(0, (finishesAtMs - nowMs) / 1000)
            : parseHmsToSeconds(attrs.remaining);
        return [{
          id,
          entityId: entity.entity_id,
          source: 'ha_timer',
          deviceName,
          state: this._isRingingId(id) ? 'ringing' : 'active',
          durationSec: Math.max(durationSec, rem),
          remainingSec: rem,
          finishesAtMs,
          nativeControllable: true,
          canDeleteNative: false,
        }];
      }

      if (st === 'paused') {
        const rem = parseHmsToSeconds(attrs.remaining ?? attrs.paused_remaining);
        return [{
          id,
          entityId: entity.entity_id,
          source: 'ha_timer',
          deviceName,
          state: 'paused',
          durationSec: Math.max(durationSec, rem),
          remainingSec: rem,
          finishesAtMs: null,
          nativeControllable: true,
          canDeleteNative: false,
        }];
      }

      return [{
        id,
        entityId: entity.entity_id,
        source: 'ha_timer',
        deviceName,
        state: this._isRingingId(id) ? 'ringing' : 'idle',
        durationSec,
        remainingSec: this._isRingingId(id) ? 0 : durationSec,
        finishesAtMs: null,
        nativeControllable: true,
        canDeleteNative: false,
      }];
    }

    // 2. Alexa Media Player (`sorted_active` — AMP has NO native timer cancel)
    if (isAlexaTimerEntity(entity)) {
      const out: ResolvedTimer[] = [];
      let rawList: unknown = attrs.sorted_active;
      if (typeof rawList === 'string' && rawList.trim()) {
        try {
          rawList = JSON.parse(rawList);
        } catch {
          rawList = [];
        }
      }
      const mp = this.hass ? resolveAlexaMediaPlayer(this.hass, entity.entity_id) : null;
      const canDeleteAlexa = Boolean(hasAlexaDeleteTimer(this.hass) && mp?.resolved);
      if (Array.isArray(rawList)) {
        for (const entry of rawList) {
          let rawId = '';
          let obj: Record<string, unknown> | null = null;
          if (Array.isArray(entry) && entry.length >= 2 && typeof entry[1] === 'object') {
            rawId = String(entry[0] ?? '');
            obj = entry[1] as Record<string, unknown>;
          } else if (entry && typeof entry === 'object') {
            obj = entry as Record<string, unknown>;
            rawId = String(obj.id ?? obj.triggerTime ?? out.length);
          }
          if (!obj) continue;
          const status = String(obj.status ?? '').toUpperCase();
          if (status !== 'ON' && status !== 'PAUSED') continue;

          const triggerMs = parseEpochMs(obj.triggerTime);
          const origDurSec = Math.max(1, Math.round(Number(obj.originalDurationInMillis || 0) / 1000));
          const rawRem = obj.remainingTime;
          const hasValidRem =
            typeof rawRem === 'number' && Number.isFinite(rawRem) && rawRem >= 0;
          const timerLabel =
            typeof obj.timerLabel === 'string' && obj.timerLabel.trim()
              ? obj.timerLabel.trim()
              : undefined;
          const id = `alexa:${entity.entity_id}:${rawId}`;

          if (status === 'PAUSED') {
            // Defensive guard (#3940): reject malformed remainingTime (false, NaN, -Infinity, negative)
            const remSec = hasValidRem ? Math.max(0, Math.round(rawRem / 1000)) : origDurSec;
            out.push({
              id,
              rawTimerId: rawId || undefined,
              entityId: entity.entity_id,
              mediaPlayerId: mp?.resolved ? mp.entityId : undefined,
              source: 'alexa',
              timerName: timerLabel,
              deviceName,
              state: 'paused',
              durationSec: Math.max(origDurSec, remSec, 1),
              remainingSec: remSec,
              finishesAtMs: null,
              nativeControllable: false,
              canDeleteNative: canDeleteAlexa && Boolean(rawId),
            });
          } else if (triggerMs !== null) {
            // Ignore malformed remainingTime (#3940): compute strictly from valid triggerMs
            const remSec = Math.max(0, (triggerMs - nowMs) / 1000);
            const ringing = remSec <= 0 || this._isRingingId(id);
            out.push({
              id,
              rawTimerId: rawId || undefined,
              entityId: entity.entity_id,
              mediaPlayerId: mp?.resolved ? mp.entityId : undefined,
              source: 'alexa',
              timerName: timerLabel,
              deviceName,
              state: ringing ? 'ringing' : 'active',
              durationSec: Math.max(origDurSec, remSec, 1),
              remainingSec: ringing ? 0 : remSec,
              finishesAtMs: triggerMs,
              nativeControllable: false,
              canDeleteNative: canDeleteAlexa && Boolean(rawId),
            });
          } else if (hasValidRem && rawRem > 0) {
            const remSec = Math.max(1, Math.round(rawRem / 1000));
            out.push({
              id,
              rawTimerId: rawId || undefined,
              entityId: entity.entity_id,
              mediaPlayerId: mp?.resolved ? mp.entityId : undefined,
              source: 'alexa',
              timerName: timerLabel,
              deviceName,
              state: 'active',
              durationSec: Math.max(origDurSec, remSec, 1),
              remainingSec: remSec,
              finishesAtMs: nowMs + remSec * 1000,
              nativeControllable: false,
              canDeleteNative: canDeleteAlexa && Boolean(rawId),
            });
          }
        }
      }
      if (out.length === 0) {
        const stateMs = parseEpochMs(entity.state);
        if (stateMs !== null && stateMs > nowMs - 15_000) {
          const remSec = Math.max(0, (stateMs - nowMs) / 1000);
          out.push({
            id: `alexa:${entity.entity_id}:state`,
            entityId: entity.entity_id,
            source: 'alexa',
            deviceName,
            state: remSec <= 0 ? 'ringing' : 'active',
            durationSec: Math.max(1, remSec),
            remainingSec: remSec,
            finishesAtMs: stateMs,
            nativeControllable: false,
            canDeleteNative: false,
          });
        }
      }
      return out;
    }

    // 3. Google Home (`ha-google-home` — exposes native `google_home.delete_timer` with `timer_id`!)
    if (isGoogleHomeTimerEntity(entity)) {
      const out: ResolvedTimer[] = [];
      const list = Array.isArray(attrs.timers) ? (attrs.timers as Array<Record<string, unknown>>) : [];
      for (const item of list) {
        const st = String(item.status ?? '').toLowerCase();
        if (st === 'none' || st === 'inactive') continue;
        const fireMs =
          parseEpochMs(item.fire_time) ??
          parseEpochMs(item.local_time_iso) ??
          parseEpochMs(item.local_time);
        const durSec = Math.max(1, parseHmsToSeconds(item.duration));
        const label =
          typeof item.label === 'string' && item.label.trim() ? item.label.trim() : undefined;
        const rawTimerId =
          typeof item.timer_id === 'string' && item.timer_id.trim()
            ? item.timer_id.trim()
            : undefined;
        const id = `ghome:${entity.entity_id}:${rawTimerId ?? String(fireMs ?? out.length)}`;

        if (st === 'ringing' || this._isRingingId(id)) {
          out.push({
            id,
            rawTimerId,
            entityId: entity.entity_id,
            source: 'google_home',
            timerName: label,
            deviceName,
            state: 'ringing',
            durationSec: durSec,
            remainingSec: 0,
            finishesAtMs: fireMs,
            nativeControllable: false,
            canDeleteNative: Boolean(rawTimerId),
          });
        } else if (st === 'paused') {
          const rem = parseHmsToSeconds(item.remaining ?? item.duration);
          out.push({
            id,
            rawTimerId,
            entityId: entity.entity_id,
            source: 'google_home',
            timerName: label,
            deviceName,
            state: 'paused',
            durationSec: Math.max(durSec, rem, 1),
            remainingSec: rem,
            finishesAtMs: null,
            nativeControllable: false,
            canDeleteNative: Boolean(rawTimerId),
          });
        } else if (fireMs !== null) {
          const rem = Math.max(0, (fireMs - nowMs) / 1000);
          out.push({
            id,
            rawTimerId,
            entityId: entity.entity_id,
            source: 'google_home',
            timerName: label,
            deviceName,
            state: rem <= 0 ? 'ringing' : 'active',
            durationSec: Math.max(durSec, rem, 1),
            remainingSec: rem,
            finishesAtMs: fireMs,
            nativeControllable: false,
            canDeleteNative: Boolean(rawTimerId),
          });
        }
      }
      return out;
    }

    // 4. Home Assistant Voice Assistant / Assist Satellite native timers
    if (isVoiceAssistTimerEntity(entity)) {
      const out: ResolvedTimer[] = [];
      const arr = Array.isArray(attrs.active_timers)
        ? (attrs.active_timers as Array<Record<string, unknown>>)
        : Array.isArray(attrs.timers)
          ? (attrs.timers as Array<Record<string, unknown>>)
          : [];
      for (const item of arr) {
        const finishesMs =
          parseEpochMs(item.finishes_at) ??
          parseEpochMs(item.finish_time) ??
          (typeof item.seconds_left === 'number' ? nowMs + item.seconds_left * 1000 : null);
        const totalSec = Math.max(
          1,
          parseHmsToSeconds(item.total_seconds ?? item.start_seconds ?? item.duration),
        );
        const name =
          (typeof item.name === 'string' && item.name.trim()) ||
          (typeof item.label === 'string' && item.label.trim()) ||
          undefined;
        const rawId = typeof item.id === 'string' ? item.id : undefined;
        const id = `assist:${entity.entity_id}:${rawId ?? String(finishesMs ?? out.length)}`;
        const isPaused =
          item.is_active === false || String(item.status ?? '').toLowerCase() === 'paused';
        const remSec = isPaused
          ? parseHmsToSeconds(item.seconds_left ?? item.remaining)
          : finishesMs !== null
            ? Math.max(0, (finishesMs - nowMs) / 1000)
            : 0;
        out.push({
          id,
          rawTimerId: rawId,
          entityId: entity.entity_id,
          source: 'voice_assist',
          timerName: name,
          deviceName,
          state: isPaused ? 'paused' : remSec <= 0 ? 'ringing' : 'active',
          durationSec: Math.max(totalSec, remSec, 1),
          remainingSec: remSec,
          finishesAtMs: isPaused ? null : finishesMs,
          nativeControllable: false,
          canDeleteNative: false,
        });
      }
      if (out.length === 0) {
        const finishesMs = parseEpochMs(attrs.finishes_at) ?? parseEpochMs(entity.state);
        if (finishesMs !== null && finishesMs > nowMs - 15_000) {
          const remSec = Math.max(0, (finishesMs - nowMs) / 1000);
          const durSec = Math.max(1, parseHmsToSeconds(attrs.duration ?? attrs.total_seconds), remSec);
          const name =
            (typeof attrs.timer_name === 'string' && attrs.timer_name.trim()) ||
            (typeof attrs.name === 'string' && attrs.name.trim()) ||
            undefined;
          out.push({
            id: `assist:${entity.entity_id}:single`,
            entityId: entity.entity_id,
            source: 'voice_assist',
            timerName: name,
            deviceName,
            state: remSec <= 0 ? 'ringing' : 'active',
            durationSec: durSec,
            remainingSec: remSec,
            finishesAtMs: finishesMs,
            nativeControllable: false,
            canDeleteNative: false,
          });
        }
      }
      return out;
    }

    return [];
  }

  private _resolveAllTimers(): ResolvedTimer[] {
    if (!this.hass || !this._config) return [];
    const watched = this._collectWatchedEntityIds(this.hass);
    const all: ResolvedTimer[] = [];

    for (const id of watched) {
      const ent = this.hass.states[id];
      if (!ent) continue;
      all.push(...this._parseEntityTimers(ent));
    }

    // In auto_detect mode with no explicit entity, filter out idle HA timers if there are active ones
    const hasExplicit = Boolean(
      this._config.entity?.trim() || (this._config.entities && this._config.entities.length > 0),
    );
    const activeOnly = all.filter((t) => t.state === 'ringing' || t.state === 'active' || t.state === 'paused');
    const displayList =
      this._config.auto_detect && !hasExplicit && activeOnly.length > 0 ? activeOnly : all;

    const rank = (s: ResolvedTimer['state']) =>
      s === 'ringing' ? 0 : s === 'active' ? 1 : s === 'paused' ? 2 : s === 'idle' ? 3 : 4;

    displayList.sort((a, b) => {
      const rDiff = rank(a.state) - rank(b.state);
      if (rDiff !== 0) return rDiff;
      if (a.state === 'active' && b.state === 'active') {
        return a.remainingSec - b.remainingSec;
      }
      return 0;
    });

    return displayList;
  }

  /* =========================================================================
     ACTIONS (HA Native, Google Home delete_timer, Custom Action for AMP)
     ========================================================================= */
  private _hasCustomAction(): boolean {
    return Boolean(
      this._config?.custom_action_entity?.trim() || this._config?.custom_action_service?.trim(),
    );
  }

  private _applyPlaceholders(obj: unknown, timer: ResolvedTimer | null): unknown {
    if (typeof obj === 'string') {
      return obj
        .replace(/\{\{entity_id\}\}/g, timer?.entityId ?? this._config?.entity ?? '')
        .replace(/\{\{timer_id\}\}/g, timer?.rawTimerId ?? '')
        .replace(/\{\{timer_name\}\}/g, timer?.timerName ?? timer?.deviceName ?? '')
        .replace(/\{\{device_name\}\}/g, timer?.deviceName ?? '');
    }
    if (Array.isArray(obj)) return obj.map((v) => this._applyPlaceholders(v, timer));
    if (obj && typeof obj === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        out[k] = this._applyPlaceholders(v, timer);
      }
      return out;
    }
    return obj;
  }

  private async _executeCustomAction(timer: ResolvedTimer | null): Promise<void> {
    if (!this.hass || !this._config) return;
    const key = timer ? `primary:${timer.id}` : 'custom';
    this._pending.triggerStateless(key, 1000);
    try {
      const svcRaw = this._config.custom_action_service?.trim();
      const targetEnt = this._config.custom_action_entity?.trim();
      if (svcRaw && svcRaw.includes('.')) {
        const [domain, service] = svcRaw.split('.', 2);
        const data = (this._applyPlaceholders(
          this._config.custom_action_data ?? {},
          timer,
        ) as Record<string, unknown>) || {};
        if (targetEnt && !data.entity_id) data.entity_id = targetEnt;
        await this.hass.callService(domain, service, data);
      } else if (targetEnt) {
        const domain = targetEnt.split('.')[0];
        if (domain === 'button' || domain === 'input_button') {
          await this.hass.callService(domain, 'press', { entity_id: targetEnt });
        } else if (domain === 'script' || domain === 'scene') {
          await this.hass.callService(domain, 'turn_on', { entity_id: targetEnt });
        } else if (domain === 'automation') {
          await this.hass.callService('automation', 'trigger', { entity_id: targetEnt });
        } else {
          await this.hass.callService('homeassistant', 'toggle', { entity_id: targetEnt });
        }
      }
    } finally {
      this._pending.clear(key);
    }
  }

  private async _handlePrimaryAction(e: Event, timer: ResolvedTimer): Promise<void> {
    e.stopPropagation();
    if (!this.hass) return;

    // 1. Google Home native timer deletion via `google_home.delete_timer` + `timer_id`
    if (timer.source === 'google_home' && timer.canDeleteNative && timer.rawTimerId) {
      this._pending.triggerStateless(`primary:${timer.id}`, 1200);
      await this.hass.callService('google_home', 'delete_timer', {
        entity_id: timer.entityId,
        timer_id: timer.rawTimerId,
      });
      return;
    }

    // 1b. Alexa Media Player native timer deletion via `alexa_media.delete_timer` (#3820) + confirm dialog
    if (timer.source === 'alexa' && timer.canDeleteNative && timer.rawTimerId && timer.mediaPlayerId) {
      this._requestAlexaTimerDelete(timer);
      return;
    }

    // 2. Non-native (Alexa / Voice Assist): use Custom Action if configured
    if (!timer.nativeControllable) {
      if (this._hasCustomAction()) {
        await this._executeCustomAction(timer);
      } else if (timer.state === 'ringing') {
        const next = { ...this._ringingIds };
        delete next[timer.id];
        this._ringingIds = next;
      }
      return;
    }

    // 3. Native Home Assistant `timer.*`: Play / Pause on primary button!
    if (this._isRingingId(timer.id)) {
      const next = { ...this._ringingIds };
      delete next[timer.id];
      this._ringingIds = next;
      return;
    }

    this._pending.start(`primary:${timer.id}`, timer.state);
    if (timer.state === 'active') {
      await this.hass.callService('timer', 'pause', { entity_id: timer.entityId });
    } else {
      await this.hass.callService('timer', 'start', { entity_id: timer.entityId });
    }
  }

  private _requestAlexaTimerDelete(timer: ResolvedTimer): void {
    this._deleteError = null;
    this._confirmDeleteTimer = timer;
    this._confirmDeleteOpen = true;
  }

  private async _executeConfirmedAlexaDelete(): Promise<void> {
    const timer = this._confirmDeleteTimer;
    this._confirmDeleteOpen = false;
    if (!this.hass || !timer || !timer.rawTimerId || !timer.mediaPlayerId) return;
    const key = `primary:${timer.id}`;
    this._pending.triggerStateless(key, 1500);
    this._saving = true;
    this._deleteError = null;
    try {
      await this.hass.callService('alexa_media', 'delete_timer', {
        entity_id: timer.mediaPlayerId,
        timer_id: timer.rawTimerId,
      });
      if (this._popupOpen && this._popupTimer?.id === timer.id) {
        this._closePopup();
      }
    } catch (err) {
      const it = this._isItalian();
      const raw = err instanceof Error ? err.message : String(err ?? '');
      this._deleteError = raw
        ? it
          ? `Impossibile eliminare il timer: ${raw}`
          : `Could not delete timer: ${raw}`
        : it
          ? 'Impossibile eliminare il timer su Echo.'
          : 'Could not delete Echo timer.';
    } finally {
      this._saving = false;
      this._pending.clear(key);
    }
  }

  private async _handleDeleteTimer(timer: ResolvedTimer): Promise<void> {
    if (!this.hass) return;
    if (this._confirmDeleteId !== timer.id) {
      this._confirmDeleteId = timer.id;
      return;
    }
    this._saving = true;
    try {
      if (timer.source === 'google_home' && timer.canDeleteNative && timer.rawTimerId) {
        await this.hass.callService('google_home', 'delete_timer', {
          entity_id: timer.entityId,
          timer_id: timer.rawTimerId,
        });
      } else if (timer.nativeControllable && this.hass.callWS) {
        if (timer.state === 'active' || timer.state === 'paused') {
          await this.hass.callService('timer', 'cancel', { entity_id: timer.entityId });
        }
        const helperId = timer.entityId.replace(/^timer\./, '');
        await this.hass.callWS({
          type: 'timer/delete',
          timer_id: helperId,
        });
      }
      this._confirmDeleteId = null;
      this._closePopup();
    } finally {
      this._saving = false;
    }
  }

  /* =========================================================================
     POPUP (Create / Edit Native Home Assistant Timer)
     ========================================================================= */
  private _kpDigitsToSeconds(raw: string): number {
    const p = raw.padStart(6, '0');
    const h = Number(p.slice(0, 2)) || 0;
    const m = Number(p.slice(2, 4)) || 0;
    const s = Number(p.slice(4, 6)) || 0;
    return h * 3600 + m * 60 + s;
  }

  private _secondsToKpDigits(totalSec: number): string {
    const clamped = Math.max(0, Math.min(359999, Math.round(totalSec)));
    const h = Math.floor(clamped / 3600);
    const m = Math.floor((clamped % 3600) / 60);
    const s = clamped % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(h)}${pad(m)}${pad(s)}`.replace(/^0+/, '');
  }

  private _onKpKey(key: string): void {
    if (key === '⌫') {
      this._kpDigits = this._kpDigits.slice(0, -1);
    } else if (this._kpDigits.length + key.length <= 6) {
      this._kpDigits = (this._kpDigits + key).replace(/^0+/, '');
    }
    this._durationDirty = true;
  }

  private _seedPopup(mode: 'edit' | 'create', timer?: ResolvedTimer | null): void {
    this._popupMode = mode;
    this._popupTimer = timer ?? null;
    this._confirmDeleteId = null;
    this._deleteError = null;
    this._durationDirty = false;
    if (mode === 'create' || !timer) {
      this._editName = '';
      this._editIcon = 'mdi:timer-outline';
      this._editRestore = true;
      this._kpDigits = '1000';
      return;
    }
    const ent = this.hass?.states[timer.entityId];
    const baseSec =
      timer.state === 'active' || timer.state === 'paused'
        ? Math.ceil(timer.remainingSec)
        : Math.ceil(timer.durationSec);
    this._editName = timer.timerName || timer.deviceName || '';
    this._editIcon =
      (ent?.attributes.icon as string | undefined) || 'mdi:timer-outline';
    this._editRestore = (ent?.attributes.restore as boolean | undefined) ?? true;
    this._kpDigits = this._secondsToKpDigits(baseSec);
  }

  private async _openPopup(
    mode: 'edit' | 'create',
    timer?: ResolvedTimer | null,
    originRect?: DOMRect,
  ): Promise<void> {
    if (this._popupOpen && this._dialogEl?.open) {
      try {
        if (this._dialogEl.matches(':modal')) return;
      } catch {
        // ignore
      }
      this._popupOpen = false;
    this._stopPopupRingRaf();
    }
    this._seedPopup(mode, timer);
    this._popupOpen = true;
    this._syncTicker();
    this._isClosing = false;
    await this.updateComplete;
    if (this._dialogEl) {
      openModalDialog(this._dialogEl, this._surfaceEl ?? null, {
        originRect,
        onRequestClose: () => this._closePopup(),
        onForceReset: () => {
          this._popupOpen = false;
    this._stopPopupRingRaf();
          this._isClosing = false;
        },
      });
    }
  }

  private _closePopup(): void {
    if (!this._dialogEl || this._isClosing) return;
    this._isClosing = true;
    closeModalDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
    this._stopPopupRingRaf();
      this._isClosing = false;
    });
  }

  private async _handlePopupStartPause(): Promise<void> {
    const timer = this._popupTimer;
    if (!this.hass || !timer || !timer.nativeControllable) return;
    if (timer.state === 'active') {
      this._pending.start(`popup:${timer.id}`, timer.state);
      await this.hass.callService('timer', 'pause', { entity_id: timer.entityId });
    } else {
      const editedSec = this._kpDigitsToSeconds(this._kpDigits);
      const data: Record<string, unknown> = { entity_id: timer.entityId };
      if (this._durationDirty && editedSec > 0) {
        data.duration = secondsToHms(editedSec);
        this._durationDirty = false;
      }
      this._pending.start(`popup:${timer.id}`, timer.state);
      await this.hass.callService('timer', 'start', data);
    }
  }

  private async _handlePopupCancel(): Promise<void> {
    const timer = this._popupTimer;
    if (!this.hass || !timer) return;
    this._durationDirty = false;
    if (timer.source === 'google_home' && timer.canDeleteNative && timer.rawTimerId) {
      await this.hass.callService('google_home', 'delete_timer', {
        entity_id: timer.entityId,
        timer_id: timer.rawTimerId,
      });
      this._closePopup();
      return;
    }
    if (timer.nativeControllable) {
      await this.hass.callService('timer', 'cancel', { entity_id: timer.entityId });
    }
  }

  private async _adjustSeconds(deltaSec: number, absolute = false): Promise<void> {
    const timer = this._popupTimer;
    const current =
      this._durationDirty || !timer
        ? this._kpDigitsToSeconds(this._kpDigits)
        : timer.state === 'active' || timer.state === 'paused'
          ? Math.ceil(timer.remainingSec)
          : Math.ceil(timer.durationSec);
    const next = Math.max(1, Math.min(86399, absolute ? deltaSec : current + deltaSec));
    this._kpDigits = this._secondsToKpDigits(next);
    this._durationDirty = true;

    if (
      this._popupMode === 'edit' &&
      this.hass &&
      timer?.nativeControllable &&
      timer.state === 'active'
    ) {
      await this.hass.callService('timer', 'start', {
        entity_id: timer.entityId,
        duration: secondsToHms(next),
      });
      this._durationDirty = false;
    }
  }

  private async _handleSaveHelper(startImmediately = false): Promise<void> {
    if (!this.hass || this._saving) return;
    const it = this._isItalian();
    const totalSec = Math.max(1, this._kpDigitsToSeconds(this._kpDigits));
    const hms = secondsToHms(totalSec);
    const cleanName = this._editName.trim() || (it ? 'Nuovo Timer' : 'New Timer');

    this._saving = true;
    try {
      if (this._popupMode === 'create' && this.hass.callWS) {
        const created = await this.hass.callWS<{ id: string }>({
          type: 'timer/create',
          name: cleanName,
          icon: this._editIcon,
          duration: hms,
          restore: this._editRestore,
        });
        if (created?.id) {
          const newId = `timer.${created.id}`;
          if (startImmediately) {
            await this.hass.callService('timer', 'start', {
              entity_id: newId,
              duration: hms,
            });
          }
        }
      } else if (this._popupTimer?.nativeControllable && this.hass.callWS) {
        const helperId = this._popupTimer.entityId.replace(/^timer\./, '');
        await this.hass.callWS({
          type: 'timer/update',
          timer_id: helperId,
          name: cleanName,
          icon: this._editIcon,
          duration: hms,
          restore: this._editRestore,
        });
        if (this._durationDirty && this._popupTimer.state === 'active') {
          await this.hass.callService('timer', 'start', {
            entity_id: this._popupTimer.entityId,
            duration: hms,
          });
        }
      }
      this._durationDirty = false;
      this._closePopup();
    } catch {
      if (
        this._popupMode === 'edit' &&
        this._popupTimer?.nativeControllable &&
        this._durationDirty &&
        this._popupTimer.state === 'active'
      ) {
        await this.hass.callService('timer', 'start', {
          entity_id: this._popupTimer.entityId,
          duration: hms,
        });
      }
      this._closePopup();
    } finally {
      this._saving = false;
    }
  }

  /* =========================================================================
     CAROUSEL DRAG (mirrors m3e-gallery-card)
     ========================================================================= */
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

  private _handleCardClick(e: MouseEvent, timer: ResolvedTimer): void {
    if (this._dragMoved) {
      this._dragMoved = false;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, [role="button"]')) return;
    if (!this._config || !this.hass) return;

    const action = this._config.tap_action ?? 'popup';
    if (action === 'none') return;
    if (action === 'toggle') {
      void this._handlePrimaryAction(e, timer);
      return;
    }
    if (action === 'more-info' || (!timer.nativeControllable && !(timer.source === 'alexa' && timer.canDeleteNative))) {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          bubbles: true,
          composed: true,
          detail: { entityId: timer.entityId },
        }),
      );
      return;
    }
    const rect = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect();
    void this._openPopup('edit', timer, rect);
  }

  private _formatFinishTime(ms: number): string {
    const locale = this.hass ? getLocale(this.hass) : undefined;
    return new Date(ms).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  private _sourceIcon(source: TimerSourceKind, isRinging: boolean, isActive: boolean): string {
    if (isRinging) return 'mdi:bell-ring-outline';
    if (source === 'alexa') return 'mdi:alpha-a-circle-outline';
    if (source === 'google_home') return 'mdi:google-assistant';
    if (source === 'voice_assist') return 'mdi:microphone-outline';
    return isActive ? 'mdi:timer-sand' : 'mdi:timer-outline';
  }

  private _renderLeadingIcon(timer: ResolvedTimer, isSingleFull: boolean) {
    const dynCfg = (this._config as { dynamic_icon?: import('../utils/dynamic-icon-paths').M3eDynamicIconConfig } | undefined)?.dynamic_icon;
    const iconSize = this._config?.size === 'small' ? 18 : 20;
    const timerInfo = normalizeTimerIconLevel(timer.state, timer.remainingSec, timer.durationSec);

    if (dynCfg?.enabled) {
      const explicitDynIcon =
        dynCfg.icon && dynCfg.icon !== 'auto' ? dynCfg.icon : ('timer' as const);
      return html`
        <m3e-dynamic-icon
          class="leading-icon"
          .hass=${this.hass}
          .entityId=${timer.entityId}
          .config=${dynCfg}
          .icon=${explicitDynIcon}
          .level=${timerInfo.level}
          .size=${iconSize}
          .fallbackIcon=${this._config?.icon || 'mdi:timer-outline'}
        ></m3e-dynamic-icon>
      `;
    }
    if (isSingleFull && this._config?.icon) {
      return html`<ha-icon class="leading-icon" .icon=${this._config.icon}></ha-icon>`;
    }
    const entObj = this.hass?.states[timer.entityId];
    const entAttrIcon = String(entObj?.attributes.icon ?? '').trim();
    const isGenericTimerIcon =
      !entAttrIcon ||
      entAttrIcon === 'mdi:timer' ||
      entAttrIcon === 'mdi:timer-outline' ||
      entAttrIcon === 'mdi:timer-sand' ||
      entAttrIcon === 'mdi:timer-sand-empty' ||
      entAttrIcon === 'mdi:timer-sand-complete' ||
      entAttrIcon === 'mdi:av-timer';
    if (entAttrIcon && !isGenericTimerIcon) {
      return html`<ha-icon class="leading-icon" .icon=${entAttrIcon}></ha-icon>`;
    }

    const deviceId = this.hass?.entities?.[timer.entityId]?.device_id;
    if (deviceId && this.hass?.entities) {
      for (const [eid, reg] of Object.entries(this.hass.entities)) {
        if (
          reg.device_id === deviceId &&
          (eid.startsWith('media_player.') || eid.startsWith('assist_satellite.'))
        ) {
          const sibIcon = String(this.hass.states[eid]?.attributes.icon ?? '').trim();
          if (sibIcon) {
            return html`<ha-icon class="leading-icon" .icon=${sibIcon}></ha-icon>`;
          }
        }
      }
    }

    const isRinging = timer.state === 'ringing';
    const isActive = timer.state === 'active';
    if (!isRinging && timer.source !== 'voice_assist') {
      return html`
        <m3e-dynamic-icon
          class="leading-icon"
          icon="timer"
          .level=${timerInfo.level}
          .size=${iconSize}
        ></m3e-dynamic-icon>
      `;
    }

    if (entObj) {
      return html`<ha-state-icon
        class="leading-icon"
        .hass=${this.hass}
        .stateObj=${entObj}
      ></ha-state-icon>`;
    }

    return html`<ha-icon
      class="leading-icon"
      .icon=${this._sourceIcon(timer.source, isRinging, isActive)}
    ></ha-icon>`;
  }

  private _renderTimerTile(timer: ResolvedTimer, isSingleFull: boolean) {
    const it = this._isItalian();
    const isUnavailable = timer.state === 'unavailable';
    const isActive = timer.state === 'active';
    const isPaused = timer.state === 'paused';
    const isRinging = timer.state === 'ringing';
    const hasCustomAction = this._hasCustomAction();
    const canAct =
      timer.nativeControllable || timer.canDeleteNative || hasCustomAction || isRinging;

    const title = timer.timerName
      ? timer.timerName
      : this._config?.name && isSingleFull
        ? this._config.name
        : timer.deviceName;

    const progress =
      isUnavailable || isRinging
        ? 0
        : timer.state === 'idle'
          ? 1
          : Math.min(1, Math.max(0, timer.remainingSec / Math.max(1, timer.durationSec)));

    const progressStyle = this._config?.progress_style ?? 'wavy';
    const cardSize = this._config?.size ?? 'medium';
    const useWavy = progressStyle === 'wavy';

    const cx = 50;
    const cy = 50;
    const r = 40;
    const sweepDeg = progress * 360;
    const hasGap = progress > 0.01 && progress < 0.99;
    const gapDeg = hasGap ? 20 : 0;

    const activeStartDeg = -90;
    const activeEndDeg = activeStartDeg + sweepDeg;
    const activePath = useWavy
      ? buildWavyArcPath(
          cx,
          cy,
          r,
          activeStartDeg,
          activeEndDeg,
          isActive ? 2.8 : 0,
          10,
          this._wavePhase,
        )
      : buildFlatArcPath(cx, cy, r, activeStartDeg, activeEndDeg);

    const trackStartDeg = activeEndDeg + gapDeg;
    const trackEndDeg = activeStartDeg + 360 - gapDeg;
    const trackPath =
      progress <= 0.01
        ? buildFlatArcPath(cx, cy, r, -90, 270)
        : trackEndDeg > trackStartDeg + 1
          ? buildFlatArcPath(cx, cy, r, trackStartDeg, trackEndDeg)
          : '';

    const isLarge = cardSize === 'large';
    const sourceTag = !isLarge && timer.timerName && timer.deviceName ? `${timer.deviceName} · ` : '';
    let footerText = '';
    if (isUnavailable) {
      footerText = it ? 'Entità offline' : 'Entity offline';
    } else if (isRinging) {
      footerText = it ? `${sourceTag}Completato` : `${sourceTag}Completed`;
    } else if (isActive && timer.finishesAtMs !== null) {
      footerText = it
        ? `${sourceTag}Termina alle ${this._formatFinishTime(timer.finishesAtMs)}`
        : `${sourceTag}Ends ${this._formatFinishTime(timer.finishesAtMs)}`;
    } else if (isPaused) {
      footerText = it ? `${sourceTag}In pausa` : `${sourceTag}Paused`;
    } else {
      footerText = timer.timerName ? timer.deviceName : it ? 'Pronto' : 'Ready';
    }

    const useNativeDelete =
      (timer.source === 'google_home' || timer.source === 'alexa') && timer.canDeleteNative;
    const useCustom = !timer.nativeControllable && !useNativeDelete && hasCustomAction;
    const actionIcon = useCustom
      ? this._config?.custom_action_icon || 'mdi:stop-circle-outline'
      : useNativeDelete
        ? 'mdi:delete-outline'
        : isRinging
          ? 'mdi:stop'
          : isActive
            ? 'mdi:pause'
            : 'mdi:play';
    const actionLabel = useCustom
      ? this._config?.custom_action_label || (it ? 'Ferma' : 'Stop')
      : useNativeDelete
        ? it
          ? 'Elimina'
          : 'Delete'
        : isRinging
          ? it
            ? 'Ferma'
            : 'Stop'
          : isActive
            ? it
              ? 'Pausa'
              : 'Pause'
            : isPaused
              ? it
                ? 'Riprendi'
                : 'Resume'
              : it
                ? 'Avvia'
                : 'Start';

    const isPending = this._pending.isPending(`primary:${timer.id}`);

    const cardClasses = {
      'timer-root': true,
      [`size-${cardSize}`]: true,
      'is-active': isActive,
      'is-paused': isPaused,
      'is-ringing': isRinging,
      'is-unavailable': isUnavailable,
      'is-pressed': this._pressedId === timer.id,
      'is-wide-card': isSingleFull || Boolean(this._config?.wide),
    };

    const remainingText = isUnavailable ? '--:--' : formatTimerDisplay(timer.remainingSec);
    const isLongTime = remainingText.length > 5;
    const isCompactViewport =
      typeof window !== 'undefined' && window.matchMedia('(max-width: 600px)').matches;
    const largeRingSize = isCompactViewport ? 68 : 74;
    const slideWidthClass = isSingleFull
      ? 'is-full'
      : isLarge
        ? 'is-large-dynamic'
        : isLongTime || title.length > 12
          ? 'is-slide-wide'
          : 'is-slide-compact';

    return html`
      <div class="carousel-slide ${slideWidthClass}">
        <ha-card
          class=${classMap(cardClasses)}
          @pointerdown=${(e: PointerEvent) => {
            if ((e.target as HTMLElement)?.closest('button')) return;
            this._pressedId = timer.id;
          }}
          @pointerup=${() => {
            this._pressedId = null;
          }}
          @pointerleave=${() => {
            this._pressedId = null;
          }}
          @pointercancel=${() => {
            this._pressedId = null;
          }}
          @click=${(e: MouseEvent) => this._handleCardClick(e, timer)}
        >
          <div class="state-layer" aria-hidden="true"></div>

          ${isLarge
            ? html`
                <div class="large-layout">
                  <div class="large-header">
                    ${this._renderLeadingIcon(timer, isSingleFull)}
                    <span class="title">${title}</span>
                  </div>

                  <div class="large-body">
                    <div class="large-left">
                      <div class="time-value ${isLongTime ? 'is-long' : ''}">
                        ${remainingText}
                      </div>
                      ${footerText ? html`<div class="footer">${footerText}</div>` : nothing}
                    </div>

                    <div class="large-right">
                      ${useWavy
                        ? html`
                            <div
                              class="m3-progress-ring large-wavy-ring"
                              style="width: ${largeRingSize}px; height: ${largeRingSize}px;"
                            >
                              <svg class="ring-svg" viewBox="0 0 100 100" aria-hidden="true">
                                ${trackPath
                                  ? svg`<path class="ring-track" d=${trackPath}></path>`
                                  : nothing}
                                ${activePath
                                  ? svg`<path
                                      class="ring-progress ring-progress-wavy"
                                      d=${activePath}
                                      data-active=${isActive ? '1' : '0'}
                                      data-sweep=${sweepDeg.toFixed(2)}
                                    ></path>`
                                  : nothing}
                              </svg>
                              ${canAct
                                ? html`
                                    <button
                                      type="button"
                                      class="ring-center-btn"
                                      ?disabled=${isUnavailable}
                                      aria-label=${actionLabel}
                                      @click=${(e: Event) => this._handlePrimaryAction(e, timer)}
                                    >
                                      ${isPending
                                        ? html`<m3e-loading-indicator size="18" variant="default"></m3e-loading-indicator>`
                                        : html`<ha-icon .icon=${actionIcon}></ha-icon>`}
                                    </button>
                                  `
                                : nothing}
                            </div>
                          `
                        : html`
                            <m3e-circular-progress
                              class="large-ring-progress"
                              .value=${Math.round(progress * 1000) / 10}
                              .max=${100}
                              .size=${largeRingSize}
                              thickness="medium"
                              .strokeWidth=${6}
                            >
                              ${canAct
                                ? html`
                                    <button
                                      type="button"
                                      class="ring-center-btn"
                                      ?disabled=${isUnavailable}
                                      aria-label=${actionLabel}
                                      @click=${(e: Event) => this._handlePrimaryAction(e, timer)}
                                    >
                                      ${isPending
                                        ? html`<m3e-loading-indicator size="18" variant="default"></m3e-loading-indicator>`
                                        : html`<ha-icon .icon=${actionIcon}></ha-icon>`}
                                    </button>
                                  `
                                : nothing}
                            </m3e-circular-progress>
                          `}
                    </div>
                  </div>
                </div>
              `
            : html`
                <div class="pasta-layout">
                  <div class="pasta-left">
                    <div class="title-wrap">
                      ${this._renderLeadingIcon(timer, isSingleFull)}
                      <span class="title">${title}</span>
                    </div>
                    <div class="time-value ${isLongTime ? 'is-long' : ''}">
                      ${remainingText}
                    </div>
                    ${footerText ? html`<div class="footer">${footerText}</div>` : nothing}
                  </div>

                  <div class="pasta-right">
                    <div class="m3-progress-ring">
                      <svg class="ring-svg" viewBox="0 0 100 100" aria-hidden="true">
                        ${trackPath
                          ? svg`<path class="ring-track" d=${trackPath}></path>`
                          : nothing}
                        ${activePath
                          ? svg`<path
                              class="ring-progress ${useWavy ? 'ring-progress-wavy' : ''}"
                              d=${activePath}
                              data-active=${useWavy && isActive ? '1' : '0'}
                              data-sweep=${sweepDeg.toFixed(2)}
                            ></path>`
                          : nothing}
                      </svg>

                      ${canAct
                        ? html`
                            <button
                              type="button"
                              class="ring-center-btn"
                              ?disabled=${isUnavailable}
                              aria-label=${actionLabel}
                              @click=${(e: Event) => this._handlePrimaryAction(e, timer)}
                            >
                              ${isPending
                                ? html`<m3e-loading-indicator size="20" variant="default"></m3e-loading-indicator>`
                                : html`<ha-icon .icon=${actionIcon}></ha-icon>`}
                            </button>
                          `
                        : nothing}
                    </div>
                  </div>
                </div>
              `}
        </ha-card>
      </div>
    `;
  }

  private _renderAddSlide(it: boolean) {
    return html`
      <div class="carousel-slide is-add-slot">
        <button
          type="button"
          class="transparent-add-btn"
          title=${it ? 'Crea nuovo timer' : 'Create new timer'}
          aria-label=${it ? 'Crea nuovo timer' : 'Create new timer'}
          @pointerdown=${(e: PointerEvent) =>
            triggerM3EPress(
              (e.currentTarget as HTMLElement).querySelector('.add-fab-circle'),
              e,
            )}
          @click=${(e: MouseEvent) => {
            if (this._dragMoved) {
              this._dragMoved = false;
              return;
            }
            const rect = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect();
            void this._openPopup('create', null, rect);
          }}
        >
          <span class="add-fab-circle m3e-square-fab is-elevated">
            <ha-icon icon="mdi:plus"></ha-icon>
          </span>
        </button>
      </div>
    `;
  }

  private _renderEmptySlide(it: boolean) {
    return html`
      <div class="carousel-slide is-half">
        <ha-card class="timer-root empty-timer-card">
          <div class="header">
            <div class="title-wrap">
              <ha-icon class="leading-icon" icon="mdi:timer-outline"></ha-icon>
              <span class="title">${this._config?.name || 'Timer'}</span>
            </div>
            <span class="status-chip">${it ? 'Pronto' : 'Ready'}</span>
          </div>
          <div class="body is-centered">
            <div class="ring-container">
              <svg class="ring-svg" viewBox="0 0 112 112" aria-hidden="true">
                <circle class="ring-track" cx="56" cy="56" r="47"></circle>
              </svg>
              <div class="readout">
                <span class="time-value">--:--</span>
              </div>
            </div>
          </div>
          <div class="footer">
            ${it ? 'Nessun timer attivo' : 'No active timers'}
          </div>
        </ha-card>
      </div>
    `;
  }

  private _renderPopup() {
    const it = this._isItalian();
    const timer = this._popupTimer
      ? (this._resolveAllTimers().find((t) => t.id === this._popupTimer!.id) ?? this._popupTimer)
      : null;
    const isCreate = this._popupMode === 'create' || !timer;
    const isAlexaPopup = !isCreate && timer.source === 'alexa';
    const isActive = !isCreate && timer.state === 'active';
    const isPaused = !isCreate && timer.state === 'paused';

    const editedSec = this._kpDigitsToSeconds(this._kpDigits);
    const displaySec = isCreate || this._durationDirty ? editedSec : timer.remainingSec;
    const durationSec = isCreate ? Math.max(1, editedSec) : timer.durationSec;

    const popupTitle = isCreate
      ? it
        ? 'Nuovo timer'
        : 'New timer'
      : isAlexaPopup
        ? timer.timerName || timer.deviceName || 'Timer Echo'
        : this._editName || timer.deviceName || 'Timer';
    const popupSub = isCreate
      ? it
        ? 'Timer nativo Home Assistant'
        : 'Native Home Assistant timer'
      : isAlexaPopup
        ? timer.deviceName || 'Alexa Media Player'
        : isActive
          ? it
            ? 'In corso · Modificabile live'
            : 'Running · Editable live'
          : isPaused
            ? it
              ? 'In pausa'
              : 'Paused'
            : it
              ? 'Pronto'
              : 'Ready';

    const padded = this._kpDigits.padStart(6, '0');
    const kpH = padded.slice(0, 2);
    const kpM = padded.slice(2, 4);
    const kpS = padded.slice(4, 6);
    const kpKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'];

    return html`
      <dialog
        class="m3e-dialog ${isAlexaPopup ? '' : 'is-wide-2pane timer-wide-dialog'} ${this._config?.popup_fullscreen ? 'is-fullscreen' : ''}"
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closePopup();
        }}
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closePopup();
        }}
      >
        <div
          class="m3e-dialog-surface timer-sheet"
          @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
        >
          <m3e-popup-header
            .hass=${this.hass}
            .config=${this._config?.header}
            .fullscreen=${Boolean(this._config?.popup_fullscreen)}
            .defaultTitle=${popupTitle}
            .defaultSubtitle=${popupSub}
            .entityId=${isAlexaPopup ? timer.entityId : this._config?.entity}
            @m3e-close=${() => this._closePopup()}
          ></m3e-popup-header>

          ${isAlexaPopup
            ? html`
                <div class="popup-hero alexa-timer-hero">
                  <div class="popup-ring">
                    <m3e-circular-progress
                      class="popup-ring-progress"
                      .value=${displaySec}
                      .max=${Math.max(1, durationSec)}
                      .size=${148}
                      thickness="thick"
                      .strokeWidth=${10}
                      .continuous=${isActive}
                    >
                      <div class="readout">
                        <span class="popup-time">${formatSeconds(displaySec)}</span>
                        <span class="popup-sub">/ ${formatSeconds(durationSec)}</span>
                      </div>
                    </m3e-circular-progress>
                  </div>

                  ${this._deleteError
                    ? html`<div class="timer-error-banner" role="alert">${this._deleteError}</div>`
                    : nothing}

                  ${timer.canDeleteNative
                    ? html`
                        <div class="sheet-footer">
                          <button
                            type="button"
                            class="m3-squircle-btn is-danger alexa-delete-btn"
                            ?disabled=${this._saving}
                            @click=${() => this._requestAlexaTimerDelete(timer)}
                          >
                            ${this._saving
                              ? html`<m3e-loading-indicator size="18"></m3e-loading-indicator>`
                              : html`<ha-icon icon="mdi:delete-outline"></ha-icon>`}
                            <span>${it ? 'Elimina timer' : 'Delete timer'}</span>
                          </button>
                        </div>
                      `
                    : nothing}
                </div>
              `
            : html`
          <div class="m3e-adaptive-panes">
            <div class="m3e-pane">
              <!-- Live Ring + M3E Shape-Coded Transport (Edit Mode) -->
              ${!isCreate
            ? html`
                <div class="popup-hero">
                  <div class="popup-ring">
                    <m3e-circular-progress
                      class="popup-ring-progress"
                      .value=${displaySec}
                      .max=${Math.max(1, durationSec)}
                      .size=${148}
                      thickness="thick"
                      .strokeWidth=${10}
                      .continuous=${isActive}
                    >
                      <div class="readout">
                        <span class="popup-time">${formatSeconds(displaySec)}</span>
                        <span class="popup-sub">/ ${formatSeconds(durationSec)}</span>
                      </div>
                    </m3e-circular-progress>
                  </div>

                  <div class="transport-row">
                    <button
                      type="button"
                      class="m3-pill-btn ${isActive ? 'is-tonal' : 'is-primary'}"
                      @click=${() => this._handlePopupStartPause()}
                    >
                      <ha-icon icon=${isActive ? 'mdi:pause' : 'mdi:play'}></ha-icon>
                      <span>
                        ${isActive
                          ? it
                            ? 'Pausa'
                            : 'Pause'
                          : isPaused
                            ? it
                              ? 'Riprendi'
                              : 'Resume'
                            : it
                              ? 'Avvia'
                              : 'Start'}
                      </span>
                    </button>

                    <button
                      type="button"
                      class="m3-squircle-btn"
                      ?disabled=${!isActive && !isPaused}
                      @click=${() => this._handlePopupCancel()}
                    >
                      <ha-icon icon="mdi:restart"></ha-icon>
                      <span>${it ? 'Ripristina' : 'Reset'}</span>
                    </button>
                  </div>
                </div>
              `
            : nothing}

          <!-- Quick M3 Tonal Preset Chips -->
          <div class="quick-chips">
            <button type="button" class="assist-chip" @click=${() => this._adjustSeconds(60)}>
              +1 min
            </button>
            <button type="button" class="assist-chip" @click=${() => this._adjustSeconds(300)}>
              +5 min
            </button>
            <button type="button" class="assist-chip" @click=${() => this._adjustSeconds(600, true)}>
              10 min
            </button>
            <button type="button" class="assist-chip" @click=${() => this._adjustSeconds(900, true)}>
              15 min
            </button>
          </div>

          <!-- Redesigned Borderless M3E Settings Stack -->
          <div class="m3-settings-stack">
            <div class="m3-group">
              <label class="m3e-text-field">
                <span class="m3e-tf-label">${it ? 'Nome timer' : 'Timer name'}</span>
                <input
                  type="text"
                  class="m3e-tf-input"
                  .value=${this._editName}
                  placeholder=${it ? 'Es. Pasta, Lavatrice...' : 'e.g. Pasta, Laundry...'}
                  @input=${(e: InputEvent) => {
                    this._editName = (e.target as HTMLInputElement).value;
                  }}
                />
              </label>
            </div>

            <div class="m3-group">
              <span class="m3-group-label">${it ? 'Icona' : 'Icon'}</span>
              <div class="icon-grid">
                ${TIMER_ICONS.map(
                  (ic) => html`
                    <button
                      type="button"
                      class=${classMap({ 'icon-swatch': true, selected: this._editIcon === ic })}
                      aria-label=${ic}
                      @click=${() => {
                        this._editIcon = ic;
                      }}
                    >
                      <ha-icon .icon=${ic}></ha-icon>
                    </button>
                  `,
                )}
              </div>
            </div>

            <div
              class="m3-switch-tile"
              @click=${() => {
                this._editRestore = !this._editRestore;
              }}
            >
              <div class="switch-text">
                <span class="field-label">
                  ${it ? 'Ripristina al riavvio' : 'Restore on restart'}
                </span>
                <span class="field-hint">
                  ${it
                    ? 'Mantiene il timer attivo al riavvio di Home Assistant'
                    : 'Keep remaining time across Home Assistant restarts'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked=${String(this._editRestore)}
                class=${classMap({ 'm3e-switch': true, 'is-on': this._editRestore })}
                @pointerdown=${(e: PointerEvent) => {
                  e.stopPropagation();
                  onM3ESwitchPointerDown(e, this._editRestore, (next) => {
                    this._editRestore = next;
                  });
                }}
              >
                <span class="m3e-switch-thumb"></span>
              </button>
            </div>
          </div>
            </div>

            <div class="m3e-pane timer-keypad-pane">
              <!-- Native Google Clock Circular Keypad -->
              <div class="keypad-wrap">
                <div class="keypad-display">
                  <span class="kp-group ${Number(kpH) > 0 ? 'has-val' : ''}">
                    <span class="kp-num">${kpH}</span><span class="kp-unit">h</span>
                  </span>
                  <span class="kp-group ${Number(kpH) > 0 || Number(kpM) > 0 ? 'has-val' : ''}">
                    <span class="kp-num">${kpM}</span><span class="kp-unit">m</span>
                  </span>
                  <span class="kp-group ${Number(padded) > 0 ? 'has-val' : ''}">
                    <span class="kp-num">${kpS}</span><span class="kp-unit">s</span>
                  </span>
                </div>

                <div class="keypad-grid">
                  ${kpKeys.map(
                    (k) => html`
                      <button
                        type="button"
                        class="kp-key ${k === '⌫' ? 'is-action' : ''}"
                        aria-label=${k === '⌫' ? (it ? 'Cancella' : 'Backspace') : k}
                        @click=${() => this._onKpKey(k)}
                      >
                        ${k === '⌫' ? html`<ha-icon icon="mdi:backspace-outline"></ha-icon>` : k}
                      </button>
                    `,
                  )}
                </div>
              </div>
            </div>
          </div>

          <!-- Footer CTAs -->
          <div class="sheet-footer">
            ${isCreate
              ? html`
                  <button
                    type="button"
                    class="m3-squircle-btn footer-secondary"
                    ?disabled=${this._saving}
                    @click=${() => this._handleSaveHelper(false)}
                  >
                    <ha-icon icon="mdi:content-save-outline"></ha-icon>
                    <span>${it ? 'Salva' : 'Save'}</span>
                  </button>
                  <button
                    type="button"
                    class="m3-pill-btn is-primary footer-primary"
                    ?disabled=${this._saving}
                    @click=${() => this._handleSaveHelper(true)}
                  >
                    ${this._saving
                      ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                      : html`<ha-icon icon="mdi:play"></ha-icon>`}
                    <span>${it ? 'Crea e avvia' : 'Create & start'}</span>
                  </button>
                `
              : html`
                  <button
                    type="button"
                    class="m3-squircle-btn is-danger footer-secondary"
                    ?disabled=${this._saving}
                    @click=${() => timer && this._handleDeleteTimer(timer)}
                  >
                    <ha-icon icon="mdi:delete-outline"></ha-icon>
                    <span>
                      ${this._confirmDeleteId === timer?.id
                        ? it
                          ? 'Conferma'
                          : 'Confirm'
                        : it
                          ? 'Elimina'
                          : 'Delete'}
                    </span>
                  </button>
                  <button
                    type="button"
                    class="m3-pill-btn is-primary footer-primary"
                    ?disabled=${this._saving}
                    @click=${() => this._handleSaveHelper(false)}
                  >
                    ${this._saving
                      ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                      : html`<ha-icon icon="mdi:check"></ha-icon>`}
                    <span>${it ? 'Salva modifiche' : 'Save changes'}</span>
                  </button>
                `}
          </div>
            `}
        </div>
      </dialog>
    `;
  }

  protected render() {
    if (!this._config) return nothing;
    const it = this._isItalian();
    const timers = this._resolveAllTimers();
    const count = timers.length;
    const confirmTarget = this._confirmDeleteTimer;
    const confirmLabel = confirmTarget?.timerName || confirmTarget?.deviceName || 'Echo';

    return html`
      <div
        class="timer-carousel m3e-scroll-fade ${count === 1 ? 'is-single' : 'is-multi'}"
        @mousedown=${this._onTrackMouseDown}
        @mousemove=${this._onTrackMouseMove}
        @mouseup=${this._onTrackMouseUp}
        @mouseleave=${this._onTrackMouseUp}
      >
        ${count === 0
          ? html`${this._renderEmptySlide(it)}${this._renderAddSlide(it)}`
          : count === 1
            ? html`${this._renderTimerTile(timers[0], true)}${this._renderAddSlide(it)}`
            : html`
                ${timers.map((t) => this._renderTimerTile(t, false))}
                ${this._renderAddSlide(it)}
              `}
      </div>

      ${this._deleteError && !this._popupOpen
        ? html`<div class="timer-error-banner is-inline" role="alert">${this._deleteError}</div>`
        : nothing}

      ${this._popupOpen ? this._renderPopup() : nothing}

      ${confirmTarget
        ? html`
            <m3e-confirm-dialog
              .open=${this._confirmDeleteOpen}
              icon="mdi:delete-outline"
              tone="error"
              .title=${it ? 'Elimina timer Echo?' : 'Delete Echo timer?'}
              .message=${it
                ? `Vuoi eliminare il timer "${confirmLabel}"?`
                : `Delete the timer "${confirmLabel}"?`}
              .confirmLabel=${it ? 'Elimina' : 'Delete'}
              .cancelLabel=${it ? 'Annulla' : 'Cancel'}
              @m3e-confirm=${() => void this._executeConfirmedAlexaDelete()}
              @m3e-cancel=${() => {
                this._confirmDeleteOpen = false;
              }}
              @m3e-closed=${() => {
                if (!this._confirmDeleteOpen) {
                  this._confirmDeleteTimer = null;
                }
              }}
            ></m3e-confirm-dialog>
          `
        : nothing}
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

      .alexa-timer-hero {
        padding-top: 8px;
      }

      .alexa-delete-btn {
        width: 100%;
        justify-content: center;
      }

      .timer-error-banner {
        padding: 10px 14px;
        border-radius: 14px;
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
        font-size: 13px;
        line-height: 1.35;
        text-align: center;
      }

      .timer-error-banner.is-inline {
        margin-top: 8px;
      }

      /* M3 Horizontal Carousel Track (mirrors m3e-gallery-card) */
      .timer-carousel {
        display: flex;
        align-items: stretch;
        gap: 10px;
        width: 100%;
        padding: 4px 6px 10px;
        --m3e-scroll-fade-size: 12px;
        box-sizing: border-box;
        overflow-x: auto;
        overflow-y: visible;
        scroll-snap-type: x mandatory;
        scroll-padding-inline: 6px;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-x pan-y;
      }

      .timer-carousel::-webkit-scrollbar {
        display: none;
      }

      .timer-carousel.is-single {
        overflow: visible;
      }

      .carousel-slide {
        scroll-snap-align: start;
        flex-shrink: 0;
        display: flex;
      }

      .carousel-slide.is-full {
        flex: 1 1 auto;
        min-width: 0;
      }

      .carousel-slide.is-half {
        width: calc(50% - 5px);
        min-width: 220px;
      }

      .carousel-slide.is-slide-compact {
        width: clamp(216px, 66%, 272px);
      }

      .carousel-slide.is-slide-wide {
        width: clamp(256px, 80%, 320px);
      }

      .carousel-slide.is-large-dynamic {
        flex: 0 0 auto;
        width: max-content;
        min-width: 204px;
        max-width: 340px;
      }

      @media (max-width: 600px) {
        .carousel-slide.is-large-dynamic {
          min-width: 184px;
          max-width: min(308px, calc(100vw - 44px));
        }
      }

      .carousel-slide.is-add-slot {
        width: 58px;
        flex: 0 0 58px;
        align-items: center;
        justify-content: center;
      }

      .transparent-add-btn {
        appearance: none;
        border: 0;
        background: transparent;
        box-shadow: none;
        padding: 0;
        width: 100%;
        height: 100%;
        min-height: 120px;
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      @media (max-width: 520px) {
        .carousel-slide.is-half {
          width: calc(78% - 5px);
          min-width: 210px;
        }
      }

      ha-card.timer-root {
        position: relative;
        width: 100%;
        container-type: inline-size;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        min-height: 184px;
        padding: 16px 18px;
        box-sizing: border-box;
        overflow: hidden;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        color: var(--md-sys-color-on-surface);
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
          background-color var(--m3e-spring-effects-default, 250ms cubic-bezier(0.2, 0, 0, 1)),
          color var(--m3e-spring-effects-default, 250ms cubic-bezier(0.2, 0, 0, 1));
      }

      ha-card.timer-root.is-active {
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      ha-card.timer-root.is-ringing {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
        animation: m3e-ring-pulse 1.1s ease-in-out infinite alternate;
      }

      @keyframes m3e-ring-pulse {
        from {
          transform: scale(1);
        }
        to {
          transform: scale(1.012);
        }
      }

      ha-card.timer-root.is-pressed {
        transform: scale(var(--m3e-press-scale-tile, 0.965));
      }

      ha-card.timer-root.is-wide-card.is-pressed {
        transform: scale(var(--m3e-press-scale-card, 0.978));
      }

      .state-layer {
        position: absolute;
        inset: 0;
        background: transparent;
        pointer-events: none;
        transition: background-color var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1));
      }

      @media (hover: hover) {
        ha-card.timer-root:hover .state-layer {
          background-color: color-mix(in srgb, currentColor 8%, transparent);
        }
      }

      .header {
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .title-wrap {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }

      .leading-icon {
        --mdc-icon-size: 20px;
        flex-shrink: 0;
        color: var(--md-sys-color-primary);
      }

      ha-card.is-active .leading-icon {
        color: var(--md-sys-color-on-primary-container);
      }

      ha-card.is-ringing .leading-icon {
        color: var(--md-sys-color-on-error-container);
      }

      .title {
        font-size: 15px;
        font-weight: 500;
        line-height: 20px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* Pasta Horizontal Layout & 3 Size Presets */
      .pasta-layout {
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        width: 100%;
      }

      .pasta-left {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 4px;
        min-width: 0;
        flex: 1 1 auto;
        overflow: hidden;
      }

      .pasta-right {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .time-value {
        font-size: clamp(30px, 17cqi, 48px);
        font-weight: 600;
        line-height: 1.02;
        letter-spacing: -0.025em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .time-value.is-long {
        font-size: clamp(24px, 13cqi, 36px);
        letter-spacing: -0.03em;
      }

      .ring-container {
        position: relative;
        width: 104px;
        height: 104px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
      }

      .ring-container .ring-svg,
      .popup-ring .ring-svg {
        transform: rotate(-90deg);
      }

      .readout {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        pointer-events: none;
      }

      .m3-progress-ring {
        position: relative;
        width: 72px;
        height: 72px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
      }

      .ring-svg {
        width: 100%;
        height: 100%;
        overflow: visible;
      }

      .ring-track {
        fill: none;
        stroke: var(--md-sys-color-surface-container-highest);
        stroke-width: 7.5;
        stroke-linecap: round;
      }

      ha-card.is-active .ring-track {
        stroke: color-mix(in srgb, var(--md-sys-color-on-primary-container) 18%, transparent);
      }

      .ring-progress {
        fill: none;
        stroke: var(--md-sys-color-primary);
        stroke-width: 7.5;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      ha-card.is-paused .ring-progress {
        stroke: var(--md-sys-color-tertiary);
      }

      ha-card.is-ringing .ring-progress {
        stroke: var(--md-sys-color-error);
      }

      .ring-center-btn,
      .ring-center-icon {
        position: absolute;
        inset: 18%;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-primary);
        display: grid;
        place-items: center;
        padding: 0;
      }

      .ring-center-btn {
        cursor: pointer;
        transition: transform var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1));
      }

      .ring-center-btn:active:not(:disabled) {
        transform: scale(0.88);
      }

      .ring-center-btn:disabled {
        opacity: 0.38;
        cursor: not-allowed;
      }

      ha-card.is-active .ring-center-btn,
      ha-card.is-active .ring-center-icon {
        color: var(--md-sys-color-on-primary-container);
      }

      ha-card.is-ringing .ring-center-btn,
      ha-card.is-ringing .ring-center-icon {
        color: var(--md-sys-color-error);
      }

      .ring-center-btn ha-icon,
      .ring-center-icon ha-icon {
        --mdc-icon-size: 26px;
      }

      /* Size variants: small / medium / large */
      ha-card.timer-root.size-small {
        padding: 12px 14px;
        min-height: 92px;
      }

      ha-card.timer-root.size-small .leading-icon {
        --mdc-icon-size: 18px;
      }

      ha-card.timer-root.size-small .title {
        font-size: 13.5px;
      }

      ha-card.timer-root.size-small .time-value {
        font-size: clamp(24px, 14cqi, 34px);
      }

      ha-card.timer-root.size-small .time-value.is-long {
        font-size: clamp(20px, 11cqi, 26px);
      }

      ha-card.timer-root.size-small .m3-progress-ring {
        width: 56px;
        height: 56px;
      }

      ha-card.timer-root.size-small .ring-track,
      ha-card.timer-root.size-small .ring-progress {
        stroke-width: 7;
      }

      ha-card.timer-root.size-small .ring-center-btn ha-icon,
      ha-card.timer-root.size-small .ring-center-icon ha-icon {
        --mdc-icon-size: 20px;
      }

      ha-card.timer-root.size-medium {
        padding: 16px 18px;
        min-height: 120px;
      }

      ha-card.timer-root.size-large {
        container-type: normal;
        justify-content: center;
        padding: 15px 18px;
        min-height: 0;
        height: auto;
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
      }

      @media (max-width: 600px) {
        ha-card.timer-root.size-large {
          padding: 14px 16px;
        }
      }

      ha-card.timer-root.size-large .large-layout {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 8px;
        width: 100%;
        min-width: 0;
      }

      ha-card.timer-root.size-large .large-header {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
        min-width: 0;
      }

      ha-card.timer-root.size-large .leading-icon {
        flex: 0 0 auto;
        --mdc-icon-size: 20px;
      }

      ha-card.timer-root.size-large .title {
        flex: 1 1 auto;
        min-width: 0;
        font-size: 15px;
        font-weight: 500;
        line-height: 20px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      ha-card.timer-root.size-large .large-body {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        width: 100%;
        min-width: 0;
      }

      ha-card.timer-root.size-large .large-left {
        flex: 0 0 auto;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      ha-card.timer-root.size-large .time-value {
        font-size: 38px;
        font-weight: 600;
        line-height: 1.05;
        letter-spacing: -0.025em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: visible;
      }

      ha-card.timer-root.size-large .time-value.is-long {
        font-size: 34px;
        letter-spacing: -0.03em;
      }

      ha-card.timer-root.size-large .footer {
        font-size: 13px;
        line-height: 1.25;
        white-space: nowrap;
        overflow: visible;
        text-overflow: clip;
      }

      ha-card.timer-root.size-large .large-right {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      ha-card.timer-root.size-large .large-ring-progress {
        --m3e-circular-progress-color: var(--md-sys-color-primary);
        --m3e-circular-progress-track: var(--md-sys-color-surface-container-highest);
      }

      ha-card.timer-root.size-large.is-active .large-ring-progress {
        --m3e-circular-progress-color: var(--md-sys-color-on-primary-container);
        --m3e-circular-progress-track: color-mix(
          in srgb,
          var(--md-sys-color-on-primary-container) 18%,
          transparent
        );
      }

      ha-card.timer-root.size-large.is-paused .large-ring-progress {
        --m3e-circular-progress-color: var(--md-sys-color-tertiary);
      }

      ha-card.timer-root.size-large.is-ringing .large-ring-progress {
        --m3e-circular-progress-color: var(--md-sys-color-error);
      }

      ha-card.timer-root.size-large .large-ring-progress .ring-center-btn {
        position: static;
        width: 40px;
        height: 40px;
        margin: 0;
        padding: 0;
      }

      ha-card.timer-root.size-large .large-wavy-ring .ring-center-btn {
        position: absolute;
        inset: 0;
        margin: auto;
        width: 40px;
        height: 40px;
        padding: 0;
      }

      ha-card.timer-root.size-large.is-active .large-wavy-ring .ring-progress {
        stroke: var(--md-sys-color-on-primary-container);
      }

      ha-card.timer-root.size-large .ring-center-btn ha-icon {
        --mdc-icon-size: 22px;
      }

      @media (max-width: 600px) {
        ha-card.timer-root.size-large {
          padding: 15px 16px;
          min-height: 112px;
        }

        ha-card.timer-root.size-large .large-body {
          gap: 14px;
        }

        ha-card.timer-root.size-large .time-value {
          font-size: 32px;
        }

        ha-card.timer-root.size-large .time-value.is-long {
          font-size: 28px;
        }

        ha-card.timer-root.size-large .footer {
          font-size: 12.5px;
        }

        ha-card.timer-root.size-large .ring-center-btn {
          width: 38px;
          height: 38px;
        }

        ha-card.timer-root.size-large .ring-center-btn ha-icon {
          --mdc-icon-size: 20px;
        }
      }

      .reset-mini-btn {
        appearance: none;
        border: 0;
        width: 34px;
        height: 52px;
        border-radius: 17px;
        background: color-mix(in srgb, currentColor 12%, transparent);
        color: inherit;
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius var(--m3e-spring-spatial-fast);
      }

      .reset-mini-btn:active {
        transform: scale(0.92);
        border-radius: 10px;
      }

      .reset-mini-btn ha-icon {
        --mdc-icon-size: 18px;
      }

      .m3-squircle-btn.is-danger {
        background-color: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .footer {
        position: relative;
        z-index: 1;
        font-size: 12.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      ha-card.is-active .footer {
        color: var(--md-sys-color-on-primary-container);
        opacity: 0.88;
      }

      /* + Add Timer Carousel Card */
      .add-timer-card {
        justify-content: center;
        align-items: center;
      }

      .add-card-inner {
        position: relative;
        z-index: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        text-align: center;
      }

      .add-fab-circle {
        width: 56px;
        height: 56px;
        --m3e-fab-radius: 16px;
      }

      .add-fab-circle ha-icon {
        --mdc-icon-size: 28px;
      }

      .add-title {
        font-size: 15px;
        font-weight: 600;
      }

      .add-sub {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

      /* =====================================================================
         M3E NATIVE TIMER CREATE / EDIT POPUP
         ===================================================================== */
      .timer-sheet {
        display: flex;
        flex-direction: column;
        gap: 16px;
        max-width: 440px;
        width: 100%;
      }

      @media (min-width: 768px) {
        dialog.timer-wide-dialog.is-wide-2pane {
          --m3e-dialog-wide-width: 820px;
          --m3e-pane-cols: minmax(280px, 0.95fr) minmax(300px, 1.05fr);
          --m3e-pane-gap: 32px;
        }

        dialog.timer-wide-dialog.is-wide-2pane .timer-sheet {
          max-width: none;
        }

        dialog.timer-wide-dialog.is-wide-2pane .timer-keypad-pane {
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

      .icon-circle-btn {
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
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .icon-circle-btn:hover {
        background-color: color-mix(in srgb, currentColor 8%, transparent);
      }

      .icon-circle-btn.tonal {
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .popup-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 14px;
      }

      .popup-ring {
        position: relative;
        width: 148px;
        height: 148px;
        display: grid;
        place-items: center;
      }

      .popup-time {
        font-size: 30px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .popup-sub {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .transport-row {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
      }

      /* M3E Shape-Coded Buttons: exact-px border-radius for buttery smooth morph */
      .m3-pill-btn,
      .m3-squircle-btn {
        appearance: none;
        border: none;
        cursor: pointer;
        flex: 1 1 0;
        height: 50px;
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
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms ease;
      }

      .m3-pill-btn {
        border-radius: 25px;
      }

      .m3-pill-btn.is-primary {
        background-color: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
      }

      .m3-pill-btn.is-tonal {
        background-color: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .m3-pill-btn:active:not(:disabled) {
        transform: scale(0.96);
        border-radius: 14px;
      }

      .m3-squircle-btn {
        border-radius: 16px;
        background-color: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
      }

      .m3-squircle-btn:active:not(:disabled) {
        transform: scale(0.96);
        border-radius: 11px;
      }

      .m3-squircle-btn:disabled,
      .m3-pill-btn:disabled {
        opacity: 0.38;
        cursor: not-allowed;
      }

      .quick-chips {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }

      .assist-chip {
        appearance: none;
        border: 0;
        background-color: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        height: 36px;
        padding: 0 14px;
        border-radius: 12px;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        transition:
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1),
          background-color 160ms ease,
          color 160ms ease;
      }

      .assist-chip:active {
        transform: scale(0.94);
        border-radius: 18px;
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      /* Google Clock Circular Keypad */
      .keypad-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .keypad-display {
        display: flex;
        align-items: baseline;
        justify-content: center;
        gap: 10px;
        font-variant-numeric: tabular-nums;
      }

      .kp-group {
        display: inline-flex;
        align-items: baseline;
        gap: 2px;
        color: var(--md-sys-color-on-surface-variant);
        transition: color 180ms ease;
      }

      .kp-group.has-val {
        color: var(--md-sys-color-primary);
      }

      .kp-num {
        font-size: 40px;
        font-weight: 600;
        line-height: 1;
        letter-spacing: -0.02em;
      }

      .kp-unit {
        font-size: 14px;
        font-weight: 500;
      }

      .keypad-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
        max-width: 264px;
        width: 100%;
      }

      .kp-key {
        appearance: none;
        border: 0;
        height: 54px;
        border-radius: 27px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        font-family: inherit;
        font-size: 22px;
        font-weight: 500;
        cursor: pointer;
        display: grid;
        place-items: center;
        transition:
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1),
          background-color 140ms ease,
          color 140ms ease;
      }

      .kp-key:active {
        transform: scale(0.92);
        border-radius: 15px;
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .kp-key.is-action {
        background: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .kp-key.is-action ha-icon {
        --mdc-icon-size: 21px;
      }

      /* Borderless M3E Settings Stack */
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

      .icon-grid {
        display: grid;
        grid-template-columns: repeat(8, 1fr);
        gap: 6px;
      }

      .icon-swatch {
        appearance: none;
        border: none;
        cursor: pointer;
        aspect-ratio: 1;
        border-radius: 22px;
        display: grid;
        place-items: center;
        background-color: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
        transition:
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1),
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms ease,
          color 180ms ease;
      }

      .icon-swatch.selected {
        border-radius: 12px;
        background-color: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .icon-swatch:active {
        transform: scale(0.9);
      }

      .m3-switch-tile {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 14px;
        border-radius: 18px;
        background-color: var(--md-sys-color-surface-container-high);
        cursor: pointer;
      }

      .field-label {
        font-size: 13.5px;
        font-weight: 600;
      }

      .field-hint {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .switch-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .sheet-footer {
        display: flex;
        gap: 10px;
      }

      .footer-secondary {
        flex: 0.7 1 0;
      }

      .footer-primary {
        flex: 1.3 1 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-timer-card': M3eTimerCard;
  }
}
