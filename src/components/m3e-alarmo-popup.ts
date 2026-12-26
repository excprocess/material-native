import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3EPopupHeaderConfig,
} from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import { formatLastChanged } from '../utils/time';
import { triggerHaptic } from '../utils/haptics';
import { m3ePress } from '../utils/m3e-press';
import './m3e-dialog';
import type { M3EDialog } from './m3e-dialog';
import './m3e-popup-header';
import './m3e-sub-sheet';
import './m3e-option-selector';
import './m3e-single-selector';
import './m3e-loading-indicator';
import './m3e-circular-progress';
import './m3e-confirm-dialog';

type AlarmModeKey =
  | 'armed_home'
  | 'armed_away'
  | 'armed_night'
  | 'armed_vacation'
  | 'armed_custom_bypass';

interface AlarmModeDef {
  mode: AlarmModeKey;
  alarmoMode: string;
  genericService: string;
  bit: number;
  icon: string;
  labelIt: string;
  labelEn: string;
}

const ALARM_MODES: AlarmModeDef[] = [
  {
    mode: 'armed_home',
    alarmoMode: 'home',
    genericService: 'alarm_arm_home',
    bit: 1,
    icon: 'mdi:shield-home',
    labelIt: 'In casa',
    labelEn: 'Home',
  },
  {
    mode: 'armed_away',
    alarmoMode: 'away',
    genericService: 'alarm_arm_away',
    bit: 2,
    icon: 'mdi:shield-lock',
    labelIt: 'Fuori',
    labelEn: 'Away',
  },
  {
    mode: 'armed_night',
    alarmoMode: 'night',
    genericService: 'alarm_arm_night',
    bit: 4,
    icon: 'mdi:weather-night',
    labelIt: 'Notte',
    labelEn: 'Night',
  },
  {
    mode: 'armed_vacation',
    alarmoMode: 'vacation',
    genericService: 'alarm_arm_vacation',
    bit: 32,
    icon: 'mdi:airplane',
    labelIt: 'Vacanza',
    labelEn: 'Vacation',
  },
  {
    mode: 'armed_custom_bypass',
    alarmoMode: 'custom',
    genericService: 'alarm_arm_custom_bypass',
    bit: 16,
    icon: 'mdi:shield',
    labelIt: 'Custom',
    labelEn: 'Custom',
  },
];

function normalizeModeToken(raw: string): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  return s.startsWith('armed_') ? s : `armed_${s}`;
}

@customElement('m3e-alarmo-popup')
export class M3EAlarmoPopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ attribute: false }) public entityIds: string[] = [];
  @property({ attribute: false }) public headerConfig?: M3EPopupHeaderConfig;
  @property({ type: Boolean }) public fullscreen = false;

  @state() private _open = false;
  @state() private _activeEntityId = '';
  @state() private _force = false;
  @state() private _skipDelay = false;

  @state() private _subSheetOpen = false;
  @state() private _confirmDialogOpen = false;
  @state() private _subSheetKind: 'pin' | 'confirm' | 'area' = 'confirm';
  @state() private _pendingAction: 'disarm' | AlarmModeKey = 'armed_away';
  @state() private _pinValue = '';
  @state() private _pinError = '';
  @state() private _pinShake = false;
  @state() private _submitting = false;

  @state() private _blockedFeedbackMode: AlarmModeKey | null = null;
  @state() private _sensorsHighlighted = false;
  @state() private _countdownSec = 0;
  @state() private _wsReadyModes: string[] | null = null;
  @state() private _wsCountdownDelay = 0;
  @state() private _suppressToggleAnim = true;

  @query('m3e-dialog') private _dialogEl?: M3EDialog;

  private _originRect?: DOMRect | null;
  private _blockedTimer: number | null = null;
  private _highlightTimer: number | null = null;
  private _shakeTimer: number | null = null;
  private _countdownTimer: number | null = null;
  private _animUnlockTimer: number | null = null;
  private _alarmoUnsub?: (() => void) | Promise<() => void>;

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearTimers();
    this._unsubscribeAlarmo();
    this._dialogEl?.forceClose(() => {
      this._open = false;
      this._subSheetOpen = false;
    });
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (changedProps.has('entityId') && this.entityId) {
      if (!this._activeEntityId || !this._allAreaIds.includes(this._activeEntityId)) {
        this._activeEntityId = this.entityId;
      }
    }
    if (changedProps.has('hass') || changedProps.has('_activeEntityId') || changedProps.has('_open')) {
      this._syncCountdown();
    }
    if (this._open && (changedProps.has('_activeEntityId') || changedProps.has('_open'))) {
      void this._fetchReadyModes();
      void this._fetchCountdown();
    }
  }

  public open(originRect?: DOMRect | null): void {
    window.getSelection()?.removeAllRanges();
    this._originRect = originRect ?? null;
    this._activeEntityId = this.entityId || this._allAreaIds[0] || '';
    this._force = false;
    this._skipDelay = false;
    this._pinValue = '';
    this._pinError = '';
    this._blockedFeedbackMode = null;
    this._sensorsHighlighted = false;
    this._wsReadyModes = null;
    this._wsCountdownDelay = 0;
    this._subSheetOpen = false;
    this._suppressToggleAnim = true;
    this._open = true;
    this._subscribeAlarmo();
    this._syncCountdown();
    void this._fetchReadyModes();
    void this._fetchCountdown();
    this._scheduleToggleAnimUnlock();
  }

  private _scheduleToggleAnimUnlock(): void {
    if (this._animUnlockTimer !== null) {
      window.clearTimeout(this._animUnlockTimer);
      this._animUnlockTimer = null;
    }
    this._animUnlockTimer = window.setTimeout(() => {
      this._animUnlockTimer = null;
      if (this._open) {
        this._suppressToggleAnim = false;
      }
    }, 220);
  }

  public close(): void {
    this._clearTimers();
    this._unsubscribeAlarmo();
    this._suppressToggleAnim = true;
    this._open = false;
  }

  public forceClose(): void {
    this._clearTimers();
    this._unsubscribeAlarmo();
    this._dialogEl?.forceClose(() => {
      this._open = false;
      this._subSheetOpen = false;
    });
  }

  private get _isIt(): boolean {
    const lang = String(this.hass?.language ?? (this.hass ? getLocale(this.hass) : 'en'));
    return lang.toLowerCase().startsWith('it');
  }

  private get _allAreaIds(): string[] {
    return Array.from(new Set([this.entityId, ...(this.entityIds ?? [])].filter(Boolean)));
  }

  private get _resolvedEntityId(): string {
    return this._activeEntityId || this.entityId || this._allAreaIds[0] || '';
  }

  private get _entity(): HassEntity | undefined {
    const id = this._resolvedEntityId;
    return this.hass && id ? this.hass.states[id] : undefined;
  }

  private get _hassServices(): Record<string, Record<string, unknown>> | undefined {
    return (this.hass as unknown as { services?: Record<string, Record<string, unknown>> })
      ?.services;
  }

  private _isAlarmoEntity(ent?: HassEntity): boolean {
    if (!ent) return false;
    if (Boolean(this._hassServices?.alarmo?.arm)) return true;
    const a = ent.attributes ?? {};
    return (
      'arm_mode' in a ||
      'open_sensors' in a ||
      'bypassed_sensors' in a ||
      'delay' in a ||
      'next_state' in a ||
      'ready_to_arm_modes' in a ||
      'last_triggered' in a
    );
  }

  private async _fetchReadyModes(): Promise<void> {
    const entityId = this._resolvedEntityId;
    const ent = this._entity;
    if (!this.hass?.callWS || !entityId || !this._isAlarmoEntity(ent)) return;
    try {
      const res = (await this.hass.callWS({
        type: 'alarmo/ready_to_arm_modes',
        entity_id: entityId,
      })) as { modes?: unknown } | null;
      if (entityId !== this._resolvedEntityId) return;
      if (res && Array.isArray(res.modes)) {
        this._wsReadyModes = res.modes.map((m) => String(m));
      } else {
        this._wsReadyModes = null;
      }
    } catch {
      // Fallback silently to entity attributes when WS endpoint is unavailable
    }
  }

  private async _fetchCountdown(): Promise<void> {
    const entityId = this._resolvedEntityId;
    const ent = this._entity;
    const st = String(ent?.state ?? '').toLowerCase();
    if (!this.hass?.callWS || !entityId || !this._isAlarmoEntity(ent)) return;
    if (st !== 'arming' && st !== 'pending') return;
    try {
      const res = (await this.hass.callWS({
        type: 'alarmo/countdown',
        entity_id: entityId,
      })) as { delay?: number; remaining?: number } | null;
      if (entityId !== this._resolvedEntityId) return;
      if (res && typeof res.remaining === 'number' && res.remaining > 0) {
        this._countdownSec = Math.ceil(res.remaining);
        if (typeof res.delay === 'number' && res.delay > 0) {
          this._wsCountdownDelay = res.delay;
        }
      }
    } catch {
      // Fallback silently to attribute delay
    }
  }

  private _getSupportedModes(ent?: HassEntity): AlarmModeDef[] {
    const features = Number(ent?.attributes?.supported_features ?? 0);
    if (!features) {
      return ALARM_MODES.filter((m) =>
        m.mode === 'armed_home' || m.mode === 'armed_away' || m.mode === 'armed_night',
      );
    }
    const matched = ALARM_MODES.filter((m) => (features & m.bit) !== 0);
    return matched.length > 0 ? matched : ALARM_MODES.slice(0, 3);
  }

  private _getReadyModeSet(ent?: HassEntity): Set<string> | null {
    const raw =
      this._wsReadyModes !== null
        ? this._wsReadyModes
        : Array.isArray(ent?.attributes?.ready_to_arm_modes)
          ? (ent!.attributes.ready_to_arm_modes as unknown[])
          : null;
    if (!Array.isArray(raw)) return null;
    return new Set(raw.map((m) => normalizeModeToken(String(m))).filter(Boolean));
  }

  private _getOpenSensors(ent?: HassEntity): Array<{ id: string; label: string }> {
    const raw = ent?.attributes?.open_sensors;
    const ids: string[] = [];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (typeof item === 'string' && item.trim()) ids.push(item.trim());
      }
    } else if (raw && typeof raw === 'object') {
      for (const key of Object.keys(raw as Record<string, unknown>)) {
        if (key.trim()) ids.push(key.trim());
      }
    }
    return ids.map((id) => ({
      id,
      label: String(this.hass?.states[id]?.attributes?.friendly_name || id),
    }));
  }

  private _getBypassedSensors(ent?: HassEntity): Array<{ id: string; label: string }> {
    const raw = ent?.attributes?.bypassed_sensors;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((id) => ({
        id,
        label: String(this.hass?.states[id]?.attributes?.friendly_name || id),
      }));
  }

  private _clearTimers(): void {
    if (this._blockedTimer !== null) {
      window.clearTimeout(this._blockedTimer);
      this._blockedTimer = null;
    }
    if (this._highlightTimer !== null) {
      window.clearTimeout(this._highlightTimer);
      this._highlightTimer = null;
    }
    if (this._shakeTimer !== null) {
      window.clearTimeout(this._shakeTimer);
      this._shakeTimer = null;
    }
    if (this._countdownTimer !== null) {
      window.clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
    this._stopCountdownRaf();
    if (this._animUnlockTimer !== null) {
      window.clearTimeout(this._animUnlockTimer);
      this._animUnlockTimer = null;
    }
  }

  private _countdownRafId: number | null = null;
  private _countdownEndMs = 0;
  private _countdownTotalMs = 0;

  private _stopCountdownRaf(): void {
    if (this._countdownRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._countdownRafId);
      this._countdownRafId = null;
    }
  }

  private _syncCountdown(): void {
    const ent = this._entity;
    const st = String(ent?.state ?? '').toLowerCase();
    const attrDelay = Number(ent?.attributes?.delay ?? 0);
    const delay = attrDelay > 0 ? attrDelay : this._wsCountdownDelay;
    if (!this._open || (st !== 'arming' && st !== 'pending') || !Number.isFinite(delay) || delay <= 0) {
      if (this._countdownTimer !== null) {
        window.clearInterval(this._countdownTimer);
        this._countdownTimer = null;
      }
      this._stopCountdownRaf();
      this._countdownEndMs = 0;
      this._countdownTotalMs = 0;
      this._countdownSec = 0;
      return;
    }

    const updatedMs = ent?.last_changed ? Date.parse(ent.last_changed) : Date.now();
    const totalMs = delay * 1000;
    const endMs = updatedMs + totalMs;
    this._countdownTotalMs = totalMs;
    this._countdownEndMs = endMs;

    const computeRemMs = () => Math.max(0, this._countdownEndMs - Date.now());
    const remMs0 = computeRemMs();
    this._countdownSec = Math.ceil(remMs0 / 1000);

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      this._stopCountdownRaf();
      if (this._countdownTimer === null) {
        this._countdownTimer = window.setInterval(() => {
          const nextSec = Math.ceil(computeRemMs() / 1000);
          if (nextSec !== this._countdownSec) this._countdownSec = nextSec;
        }, 250);
      }
      return;
    }

    if (this._countdownTimer !== null) {
      window.clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }

    if (this._countdownRafId === null && typeof requestAnimationFrame !== 'undefined') {
      const tick = () => {
        if (!this._open || this._countdownTotalMs <= 0) {
          this._countdownRafId = null;
          return;
        }
        const remMs = computeRemMs();
        const nextSec = Math.ceil(remMs / 1000);
        if (nextSec !== this._countdownSec) {
          this._countdownSec = nextSec;
        }
        const ring = this.shadowRoot?.querySelector('m3e-circular-progress.countdown-ring') as
          | (HTMLElement & { value: number; max: number })
          | null;
        if (ring) {
          ring.max = 100;
          ring.value = Math.max(0, Math.min(100, (remMs / this._countdownTotalMs) * 100));
        }
        if (remMs > 0) {
          this._countdownRafId = requestAnimationFrame(tick);
        } else {
          this._countdownRafId = null;
        }
      };
      this._countdownRafId = requestAnimationFrame(tick);
    }
  }

  private _subscribeAlarmo(): void {
    this._unsubscribeAlarmo();
    const conn = this.hass?.connection as
      | {
          subscribeEvents?: (
            cb: (ev: unknown) => void,
            eventType: string,
          ) => (() => void) | Promise<() => void>;
        }
      | undefined;
    if (!conn || typeof conn.subscribeEvents !== 'function') return;
    try {
      this._alarmoUnsub = conn.subscribeEvents((ev: unknown) => {
        const eventObj = ev as { data?: Record<string, unknown> };
        const data = eventObj?.data;
        if (!data) return;
        const targetId = String(data.entity_id ?? '');
        if (targetId && targetId !== this._resolvedEntityId) return;
        const cmd = String(data.command ?? data.event ?? '').toLowerCase();
        const reason = String(data.reason ?? data.error ?? cmd).toLowerCase();
        if (reason.includes('ready_to_arm_modes')) {
          if (Array.isArray(data.modes)) {
            this._wsReadyModes = data.modes.map((m) => String(m));
          } else {
            void this._fetchReadyModes();
          }
          return;
        }
        if (
          reason.includes('invalid_code') ||
          reason.includes('no_code') ||
          reason.includes('failed_to_arm') ||
          reason.includes('command_not_allowed')
        ) {
          this._handleAlarmoError(reason);
        }
      }, 'alarmo_updated');
    } catch {
      // Ignore if mock/connection does not support subscribeEvents
    }
  }

  private _unsubscribeAlarmo(): void {
    if (!this._alarmoUnsub) return;
    const unsub = this._alarmoUnsub;
    this._alarmoUnsub = undefined;
    if (typeof unsub === 'function') {
      unsub();
    } else if (typeof (unsub as Promise<() => void>).then === 'function') {
      void (unsub as Promise<() => void>).then((fn) => fn?.()).catch(() => {});
    }
  }

  private _handleAlarmoError(reason: string): void {
    const it = this._isIt;
    this._submitting = false;
    triggerHaptic('failure');
    if (reason.includes('invalid_code')) {
      this._pinError = it ? 'Codice PIN non valido' : 'Invalid PIN code';
    } else if (reason.includes('no_code')) {
      this._pinError = it ? 'Inserisci il codice PIN' : 'PIN code required';
    } else if (reason.includes('command_not_allowed')) {
      this._pinError = it ? 'Comando non consentito' : 'Command not allowed';
    } else {
      this._pinError = it ? 'Impossibile attivare allarme' : 'Failed to arm alarm';
    }
    this._triggerPinShake();
  }

  private _triggerPinShake(): void {
    this._pinShake = false;
    window.requestAnimationFrame(() => {
      this._pinShake = true;
    });
    if (this._shakeTimer !== null) window.clearTimeout(this._shakeTimer);
    this._shakeTimer = window.setTimeout(() => {
      this._pinShake = false;
    }, 450);
  }

  private _triggerBlockedFeedback(mode: AlarmModeKey): void {
    triggerHaptic('failure');
    this._blockedFeedbackMode = mode;
    this._sensorsHighlighted = true;
    if (this._blockedTimer !== null) window.clearTimeout(this._blockedTimer);
    if (this._highlightTimer !== null) window.clearTimeout(this._highlightTimer);
    this._blockedTimer = window.setTimeout(() => {
      this._blockedFeedbackMode = null;
    }, 1400);
    this._highlightTimer = window.setTimeout(() => {
      this._sensorsHighlighted = false;
    }, 1600);
  }

  private _openSubSheet(kind: 'pin' | 'confirm' | 'area'): void {
    this._subSheetKind = kind;
    this._pinValue = '';
    this._pinError = '';
    this._pinShake = false;
    this._submitting = false;
    this._subSheetOpen = true;
  }

  private _closeSubSheet(): void {
    this._subSheetOpen = false;
  }

  private _requiresPin(action: 'disarm' | AlarmModeKey, ent?: HassEntity): boolean {
    const codeFormat = ent?.attributes?.code_format;
    if (codeFormat !== 'number' && codeFormat !== 'text') return false;
    if (action === 'disarm') return true;
    return Boolean(ent?.attributes?.code_arm_required);
  }

  private _onModeTap(modeDef: AlarmModeDef, isBlocked: boolean): void {
    if (isBlocked) {
      this._triggerBlockedFeedback(modeDef.mode);
      return;
    }
    triggerHaptic('selection');
    this._pendingAction = modeDef.mode;
    const needsPin = this._requiresPin(modeDef.mode, this._entity);
    if (needsPin) {
      this._openSubSheet('pin');
    } else {
      this._confirmDialogOpen = true;
    }
  }

  private _onDisarmTap(): void {
    triggerHaptic('selection');
    this._pendingAction = 'disarm';
    const needsPin = this._requiresPin('disarm', this._entity);
    if (needsPin) {
      this._openSubSheet('pin');
    } else {
      this._confirmDialogOpen = true;
    }
  }

  private _appendPinDigit(digit: string): void {
    triggerHaptic('selection');
    this._pinError = '';
    this._pinValue += digit;
  }

  private _backspacePin(): void {
    triggerHaptic('selection');
    this._pinError = '';
    this._pinValue = this._pinValue.slice(0, -1);
  }

  private _clearPin(): void {
    triggerHaptic('selection');
    this._pinError = '';
    this._pinValue = '';
  }

  private async _confirmAction(): Promise<void> {
    if (!this.hass || this._submitting) return;
    const ent = this._entity;
    const entityId = this._resolvedEntityId;
    if (!entityId) return;

    const needsPin = this._requiresPin(this._pendingAction, ent);
    if (needsPin && !this._pinValue.trim()) {
      this._pinError = this._isIt ? 'Inserisci il codice PIN' : 'Enter PIN code';
      triggerHaptic('failure');
      this._triggerPinShake();
      return;
    }

    const code = this._pinValue.trim() || undefined;
    const isAlarmo = this._isAlarmoEntity(ent);
    this._submitting = true;

    try {
      if (this._pendingAction === 'disarm') {
        if (isAlarmo && this._hassServices?.alarmo?.disarm) {
          await this.hass.callService('alarmo', 'disarm', {
            entity_id: entityId,
            ...(code ? { code } : {}),
          });
        } else {
          await this.hass.callService('alarm_control_panel', 'alarm_disarm', {
            entity_id: entityId,
            ...(code ? { code } : {}),
          });
        }
      } else {
        const modeDef = ALARM_MODES.find((m) => m.mode === this._pendingAction);
        if (!modeDef) return;
        if (isAlarmo) {
          await this.hass.callService('alarmo', 'arm', {
            entity_id: entityId,
            mode: modeDef.alarmoMode,
            ...(code ? { code } : {}),
            ...(this._force ? { force: true } : {}),
            ...(this._skipDelay ? { skip_delay: true } : {}),
          });
        } else {
          await this.hass.callService('alarm_control_panel', modeDef.genericService, {
            entity_id: entityId,
            ...(code ? { code } : {}),
          });
        }
      }
      triggerHaptic('success');
      this._submitting = false;
      this._closeSubSheet();
    } catch {
      this._submitting = false;
      this._pinError = this._isIt ? 'Operazione non riuscita' : 'Action failed';
      triggerHaptic('failure');
      this._triggerPinShake();
    }
  }

  private _localizeAlarmState(state: string): string {
    const it = this._isIt;
    const key = `component.alarm_control_panel.entity_component._.state.${state}`;
    const localizeFn = (this.hass as unknown as { localize?: (k: string) => string } | undefined)?.localize;
    const localized = typeof localizeFn === 'function' ? localizeFn(key) : '';
    if (localized && localized !== key && !localized.includes('_')) {
      return localized;
    }
    const fallbacks: Record<string, [string, string]> = {
      disarmed: ['Disinserito', 'Disarmed'],
      arming: ['Attivazione', 'Arming'],
      pending: ['In attesa', 'Pending'],
      triggered: ['Allarme attivo', 'Triggered'],
      armed_home: ['Inserito in casa', 'Armed home'],
      armed_away: ['Inserito fuori', 'Armed away'],
      armed_night: ['Inserito notte', 'Armed night'],
      armed_vacation: ['Inserito vacanza', 'Armed vacation'],
      armed_custom_bypass: ['Inserito custom', 'Armed custom bypass'],
    };
    const pair = fallbacks[state];
    if (pair) return it ? pair[0] : pair[1];
    const cleaned = state.replace(/_/g, ' ').trim();
    return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : it ? 'Disinserito' : 'Disarmed';
  }

  private _getStateVisuals(ent?: HassEntity): {
    icon: string;
    roleClass: string;
    headline: string;
  } {
    const it = this._isIt;
    const st = String(ent?.state ?? 'disarmed').toLowerCase();
    const supportedModes = this._getSupportedModes(ent);
    const modeShownInGrid = supportedModes.some((m) => m.mode === st);

    switch (st) {
      case 'armed_home':
        return {
          icon: 'mdi:shield-home',
          roleClass: 'is-armed',
          headline: modeShownInGrid ? (it ? 'Inserito' : 'Armed') : this._localizeAlarmState(st),
        };
      case 'armed_away':
        return {
          icon: 'mdi:shield-lock',
          roleClass: 'is-armed',
          headline: modeShownInGrid ? (it ? 'Inserito' : 'Armed') : this._localizeAlarmState(st),
        };
      case 'armed_night':
        return {
          icon: 'mdi:weather-night',
          roleClass: 'is-armed',
          headline: modeShownInGrid ? (it ? 'Inserito' : 'Armed') : this._localizeAlarmState(st),
        };
      case 'armed_vacation':
        return {
          icon: 'mdi:airplane',
          roleClass: 'is-armed',
          headline: modeShownInGrid ? (it ? 'Inserito' : 'Armed') : this._localizeAlarmState(st),
        };
      case 'armed_custom_bypass':
        return {
          icon: 'mdi:shield',
          roleClass: 'is-armed',
          headline: modeShownInGrid ? (it ? 'Inserito' : 'Armed') : this._localizeAlarmState(st),
        };
      case 'arming':
        return {
          icon: 'mdi:shield-sync',
          roleClass: 'is-transition',
          headline: this._localizeAlarmState('arming'),
        };
      case 'pending':
        return {
          icon: 'mdi:timer-sand',
          roleClass: 'is-pending',
          headline: this._localizeAlarmState('pending'),
        };
      case 'triggered':
        return {
          icon: 'mdi:alarm-light',
          roleClass: 'is-triggered',
          headline: this._localizeAlarmState('triggered'),
        };
      case 'disarmed':
        return {
          icon: 'mdi:shield-off',
          roleClass: 'is-disarmed',
          headline: this._localizeAlarmState('disarmed'),
        };
      default:
        return {
          icon: 'mdi:shield-off',
          roleClass: 'is-disarmed',
          headline: this._localizeAlarmState(st),
        };
    }
  }

  private _renderSubSheetContent(ent?: HassEntity) {
    const it = this._isIt;
    if (this._subSheetKind === 'area') {
      const options = this._allAreaIds.map((id) => ({
        value: id,
        label: String(this.hass?.states[id]?.attributes?.friendly_name || id),
      }));
      return html`
        <m3e-option-selector
          variant="standard"
          .headless=${true}
          .ariaLabel=${it ? 'Area allarme' : 'Alarm area'}
          .options=${options}
          .selectedValue=${this._resolvedEntityId}
          @m3e-select=${(e: CustomEvent<{ value: string }>) => {
            this._activeEntityId = e.detail.value;
            this._force = false;
            this._skipDelay = false;
            this._blockedFeedbackMode = null;
            this._sensorsHighlighted = false;
            this._closeSubSheet();
          }}
        ></m3e-option-selector>
      `;
    }

    const modeDef = ALARM_MODES.find((m) => m.mode === this._pendingAction);
    const actionTitle =
      this._pendingAction === 'disarm'
        ? it
          ? 'Disattiva'
          : 'Disarm'
        : modeDef
          ? it
            ? modeDef.labelIt
            : modeDef.labelEn
          : '';

    if (this._subSheetKind === 'confirm') {
      const actionIcon =
        this._pendingAction === 'disarm' ? 'mdi:shield-off' : modeDef?.icon || 'mdi:shield-lock';
      return html`
        <div class="sub-confirm-wrap">
          <div class="sub-confirm-hero">
            <ha-icon class="sub-confirm-icon" .icon=${actionIcon}></ha-icon>
            <div class="sub-confirm-title">${actionTitle}</div>
            ${this._pendingAction !== 'disarm' && (this._force || this._skipDelay)
              ? html`
                  <div class="sub-confirm-flags">
                    ${this._force
                      ? html`<span class="flag-chip is-tertiary">${it ? 'Bypassa aperti' : 'Bypass open'}</span>`
                      : nothing}
                    ${this._skipDelay
                      ? html`<span class="flag-chip is-primary">${it ? 'Salta ritardo' : 'Skip delay'}</span>`
                      : nothing}
                  </div>
                `
              : nothing}
          </div>
        </div>
      `;
    }

    // PIN sub-sheet
    const codeFormat = String(ent?.attributes?.code_format ?? 'number');
    const digits = Array.from({ length: this._pinValue.length });

    return html`
      <div class="pin-sheet-wrap">
        ${codeFormat === 'number'
          ? html`
              <div
                class="pin-dots ${this._pinShake ? 'is-shaking' : ''}"
                aria-live="polite"
                aria-label=${it ? `${this._pinValue.length} cifre inserite` : `${this._pinValue.length} digits`}
              >
                ${digits.length === 0
                  ? html`<span class="pin-placeholder">${it ? 'Inserisci PIN' : 'Enter PIN'}</span>`
                  : digits.map(() => html`<span class="pin-dot"></span>`)}
              </div>

              ${this._pinError ? html`<div class="pin-error">${this._pinError}</div>` : nothing}

              <div class="keypad-grid">
                ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(
                  (d) => html`
                    <button
                      type="button"
                      class="keypad-key"
                      @pointerdown=${m3ePress}
                      @click=${() => this._appendPinDigit(d)}
                    >
                      ${d}
                    </button>
                  `,
                )}
                <button
                  type="button"
                  class="keypad-key is-util"
                  aria-label=${it ? 'Cancella tutto' : 'Clear'}
                  @pointerdown=${m3ePress}
                  @click=${() => this._clearPin()}
                >
                  C
                </button>
                <button
                  type="button"
                  class="keypad-key"
                  @pointerdown=${m3ePress}
                  @click=${() => this._appendPinDigit('0')}
                >
                  0
                </button>
                <button
                  type="button"
                  class="keypad-key is-util"
                  aria-label=${it ? 'Indietro' : 'Backspace'}
                  @pointerdown=${m3ePress}
                  @click=${() => this._backspacePin()}
                >
                  <ha-icon icon="mdi:backspace-outline"></ha-icon>
                </button>
              </div>
            `
          : html`
              <div class="text-pin-wrap ${this._pinShake ? 'is-shaking' : ''}">
                <input
                  type="password"
                  class="text-pin-input"
                  autocomplete="off"
                  placeholder=${it ? 'Codice PIN' : 'PIN code'}
                  .value=${this._pinValue}
                  @input=${(e: Event) => {
                    this._pinError = '';
                    this._pinValue = (e.target as HTMLInputElement).value;
                  }}
                />
                ${this._pinError ? html`<div class="pin-error">${this._pinError}</div>` : nothing}
              </div>
            `}
      </div>
    `;
  }

  protected render() {
    const it = this._isIt;
    const ent = this._entity;
    const entityId = this._resolvedEntityId;
    const isAlarmo = this._isAlarmoEntity(ent);
    const stateStr = String(ent?.state ?? 'disarmed').toLowerCase();
    const delay = Number(ent?.attributes?.delay ?? 0);
    const title = String(ent?.attributes?.friendly_name || entityId || (it ? 'Allarme' : 'Alarm'));
    const changedBy = String(ent?.attributes?.changed_by ?? '').trim();
    const relTime = ent?.last_changed ? formatLastChanged(ent.last_changed) : '';
    const subtitleParts = [changedBy, relTime].filter(Boolean);
    const subtitle = subtitleParts.join(' • ');

    const { icon: heroIcon, roleClass: heroRole, headline } = this._getStateVisuals(ent);
    const openSensors = isAlarmo ? this._getOpenSensors(ent) : [];
    const bypassedSensors = isAlarmo ? this._getBypassedSensors(ent) : [];
    const hasSensors = openSensors.length > 0 || bypassedSensors.length > 0;

    const modes = this._getSupportedModes(ent);
    const readySet = isAlarmo ? this._getReadyModeSet(ent) : null;
    const hasAnyBlocked =
      isAlarmo &&
      readySet !== null &&
      modes.some((m) => !readySet.has(m.mode));
    const showForceChip = isAlarmo && (openSensors.length > 0 || hasAnyBlocked);
    const showSkipChip = isAlarmo && stateStr === 'disarmed';
    const nextStateNorm = normalizeModeToken(String(ent?.attributes?.next_state ?? ''));
    const effectiveDelay = delay > 0 ? delay : this._wsCountdownDelay;

    const showCountdown =
      (stateStr === 'arming' || stateStr === 'pending') && effectiveDelay > 0;
    const remMsNow =
      showCountdown && this._countdownEndMs > 0
        ? Math.max(0, this._countdownEndMs - Date.now())
        : this._countdownSec * 1000;
    const ratio =
      showCountdown && effectiveDelay > 0
        ? Math.max(0, Math.min(1, remMsNow / (effectiveDelay * 1000)))
        : 0;
    const ringSize = 128;
    const strokeW = 9;

    const areas = this._allAreaIds;
    const areaName = String(ent?.attributes?.friendly_name || entityId);

    const subSheetTitle =
      this._subSheetKind === 'area'
        ? it
          ? 'Seleziona area'
          : 'Select area'
        : this._pendingAction === 'disarm'
          ? it
            ? `Disattiva ${title}`
            : `Disarm ${title}`
          : it
            ? 'Attiva'
            : 'Arm';

    return html`
      <m3e-dialog
        .open=${this._open}
        .originRect=${this._originRect}
        .archetype=${this.fullscreen ? 'fullscreen' : 'single'}
        .hasSidePane=${this._subSheetOpen}
        @m3e-close=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this.close();
        }}
        @m3e-closed=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._open = false;
          this._subSheetOpen = false;
        }}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .config=${this.headerConfig}
          .fullscreen=${this.fullscreen}
          .defaultTitle=${title}
          .defaultSubtitle=${subtitle}
          .entityId=${entityId}
          @m3e-close=${() => this.close()}
        ></m3e-popup-header>

        <div slot="primary" class="alarmo-body ${this._suppressToggleAnim ? 'no-toggle-anim' : ''}">
          <!-- Hero Status & Optional Countdown Ring -->
          <div class="hero-stage ${heroRole}">
            <div class="hero-icon-wrap ${showCountdown ? 'has-countdown' : ''}">
              ${showCountdown
                ? html`
                    <m3e-circular-progress
                      class="countdown-ring"
                      .value=${ratio * 100}
                      .max=${100}
                      .size=${ringSize}
                      thickness="thick"
                      .strokeWidth=${strokeW}
                      .continuous=${true}
                    >
                      <ha-icon class="hero-icon" .icon=${heroIcon}></ha-icon>
                    </m3e-circular-progress>
                  `
                : html`<ha-icon class="hero-icon" .icon=${heroIcon}></ha-icon>`}
            </div>
            ${showCountdown
              ? html`<div class="countdown-sec">${this._countdownSec}s</div>`
              : nothing}
            <div class="hero-headline">${headline}</div>
          </div>

          <!-- Open & Bypassed Sensors (only if non-empty) -->
          ${hasSensors
            ? html`
                <div class="sensors-section ${this._sensorsHighlighted ? 'is-highlighted' : ''}">
                  ${openSensors.map(
                    (s) => html`
                      <span class="sensor-chip is-open">
                        <ha-icon icon="mdi:door-open"></ha-icon>
                        <span>${s.label}</span>
                      </span>
                    `,
                  )}
                  ${bypassedSensors.map(
                    (s) => html`
                      <span class="sensor-chip is-bypassed">
                        <ha-icon icon="mdi:shield-off-outline"></ha-icon>
                        <span>${s.label}</span>
                      </span>
                    `,
                  )}
                </div>
              `
            : nothing}

          <!-- Contextual Toggle Chips (Alarmo only) -->
          ${showForceChip || showSkipChip
            ? html`
                <div class="toggle-chips-row">
                  ${showForceChip
                    ? html`
                        <button
                          type="button"
                          class="ctx-chip is-force ${this._force ? 'is-active' : ''} ${this._sensorsHighlighted ? 'is-highlighted' : ''}"
                          aria-pressed=${String(this._force)}
                          @pointerdown=${m3ePress}
                          @click=${() => {
                            triggerHaptic('selection');
                            this._force = !this._force;
                            if (this._force) this._blockedFeedbackMode = null;
                          }}
                        >
                          <ha-icon icon="mdi:shield-alert-outline"></ha-icon>
                          <span>${it ? 'Bypassa aperti' : 'Bypass open'}</span>
                        </button>
                      `
                    : nothing}
                  ${showSkipChip
                    ? html`
                        <button
                          type="button"
                          class="ctx-chip is-skip ${this._skipDelay ? 'is-active' : ''}"
                          aria-pressed=${String(this._skipDelay)}
                          @pointerdown=${m3ePress}
                          @click=${() => {
                            triggerHaptic('selection');
                            this._skipDelay = !this._skipDelay;
                          }}
                        >
                          <ha-icon icon="mdi:fast-forward-outline"></ha-icon>
                          <span>${it ? 'Salta ritardo' : 'Skip delay'}</span>
                        </button>
                      `
                    : nothing}
                </div>
              `
            : nothing}

          <!-- Mode Buttons Grid (Portainer-style 4-col tonal morphing) -->
          <div
            class="modes-grid"
            data-count=${String(modes.length)}
            style="--alarmo-cols: ${Math.min(modes.length, 4)};"
          >
            ${modes.map((m) => {
              const isActive = stateStr === m.mode || nextStateNorm === m.mode;
              const isBlocked =
                !isActive &&
                isAlarmo &&
                readySet !== null &&
                !readySet.has(m.mode) &&
                !this._force;
              const showBadge = this._blockedFeedbackMode === m.mode;
              return html`
                <button
                  type="button"
                  class="mode-btn ${isActive ? 'is-active' : ''} ${isBlocked ? 'is-blocked' : ''} ${showBadge ? 'is-shaking' : ''}"
                  data-mode=${m.mode}
                  @pointerdown=${m3ePress}
                  @click=${() => this._onModeTap(m, isBlocked)}
                >
                  <span class="mode-label">${it ? m.labelIt : m.labelEn}</span>
                  ${showBadge
                    ? html`<span class="blocked-badge" aria-hidden="true">!</span>`
                    : nothing}
                </button>
              `;
            })}
          </div>

          <!-- Disarm Pill (only when not disarmed) -->
          ${stateStr !== 'disarmed'
            ? html`
                <button
                  type="button"
                  class="disarm-btn ${stateStr === 'triggered' ? 'is-triggered' : ''}"
                  @pointerdown=${m3ePress}
                  @click=${() => this._onDisarmTap()}
                >
                  <ha-icon icon="mdi:shield-off-outline"></ha-icon>
                  <span>${it ? 'Disattiva' : 'Disarm'}</span>
                </button>
              `
            : nothing}

          <!-- Multi-Area Single Selector (only when >1 area configured) -->
          ${areas.length > 1
            ? html`
                <m3e-single-selector
                  .label=${it ? 'Area allarme' : 'Alarm area'}
                  .value=${areaName}
                  icon="mdi:shield-home-outline"
                  @m3e-open=${() => this._openSubSheet('area')}
                ></m3e-single-selector>
              `
            : nothing}
        </div>

        <m3e-sub-sheet
          slot="side-pane"
          .open=${this._subSheetOpen}
          sheet-title=${subSheetTitle}
          body-mode=${this._subSheetKind === 'area' ? 'list' : 'hero'}
          @m3e-close=${() => {
            this._subSheetOpen = false;
          }}
          @m3e-sub-closed=${() => {
            this._subSheetOpen = false;
          }}
        >
          ${this._renderSubSheetContent(ent)}
          ${this._subSheetKind === 'pin' || this._subSheetKind === 'confirm'
            ? html`
                <div slot="footer" class="sub-footer-actions">
                  <button
                    type="button"
                    class="primary-confirm-btn"
                    ?disabled=${this._submitting}
                    @pointerdown=${m3ePress}
                    @click=${() => void this._confirmAction()}
                  >
                    ${this._submitting
                      ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                      : html`<span>${it ? 'Conferma' : 'Confirm'}</span>`}
                  </button>
                  ${this._subSheetKind === 'confirm'
                    ? html`
                        <button
                          type="button"
                          class="secondary-cancel-btn"
                          @pointerdown=${m3ePress}
                          @click=${() => this._closeSubSheet()}
                        >
                          ${it ? 'Annulla' : 'Cancel'}
                        </button>
                      `
                    : nothing}
                </div>
              `
            : nothing}
        </m3e-sub-sheet>
      </m3e-dialog>

      ${(() => {
        const modeDef = ALARM_MODES.find((m) => m.mode === this._pendingAction);
        const isDisarm = this._pendingAction === 'disarm';
        const confirmHeader = isDisarm
          ? it
            ? 'Disattiva'
            : 'Disarm'
          : it
            ? 'Attiva'
            : 'Arm';
        const confirmTitle = isDisarm
          ? title
          : modeDef
            ? it
              ? modeDef.labelIt
              : modeDef.labelEn
            : title;
        const flagParts: string[] = [];
        if (!isDisarm && this._force) flagParts.push(it ? 'Bypassa sensori aperti' : 'Bypass open sensors');
        if (!isDisarm && this._skipDelay) flagParts.push(it ? 'Salta ritardo' : 'Skip delay');
        return html`
          <m3e-confirm-dialog
            .hass=${this.hass}
            .open=${this._confirmDialogOpen}
            .headerTitle=${confirmHeader}
            .title=${confirmTitle}
            .message=${flagParts.join(' · ')}
            .icon=${isDisarm ? 'mdi:shield-off' : modeDef?.icon || 'mdi:shield-lock'}
            .tone=${isDisarm ? 'destructive' : 'default'}
            .busy=${this._submitting}
            @m3e-confirm=${async () => {
              await this._confirmAction();
              this._confirmDialogOpen = false;
            }}
            @m3e-cancel=${() => {
              this._confirmDialogOpen = false;
            }}
          ></m3e-confirm-dialog>
        `;
      })()}
    `;
  }

  public static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .alarmo-body {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: 100%;
      }

      /* Hero Status & Countdown */
      .hero-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        padding: 4px 0 2px;
        text-align: center;
      }

      .hero-icon-wrap {
        position: relative;
        width: 96px;
        height: 72px;
        display: grid;
        place-items: center;
        overflow: visible;
      }

      .hero-icon-wrap.has-countdown {
        width: 128px;
        height: 128px;
      }

      .hero-icon {
        --mdc-icon-size: 52px;
        color: var(--md-sys-color-on-surface-variant);
        transition: color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .hero-stage.is-armed .hero-icon {
        color: var(--md-sys-color-primary);
      }

      .hero-stage.is-transition .hero-icon {
        color: var(--md-sys-color-primary);
      }

      .hero-stage.is-pending .hero-icon,
      .hero-stage.is-triggered .hero-icon {
        color: var(--md-sys-color-error);
      }

      .countdown-svg {
        position: absolute;
        inset: 0;
        width: 128px;
        height: 128px;
        transform: rotate(-90deg);
        overflow: visible;
        pointer-events: none;
      }

      .cd-track {
        stroke: var(--md-sys-color-secondary-container, var(--md-sys-color-surface-container-highest));
      }

      .cd-arc {
        stroke: var(--md-sys-color-primary);
        transition: stroke-dashoffset 250ms linear;
      }

      .hero-stage.is-pending .cd-arc,
      .hero-stage.is-triggered .cd-arc {
        stroke: var(--md-sys-color-error);
      }

      .countdown-sec {
        font-family: var(--m3e-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
        font-size: 18px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-primary);
      }

      .hero-stage.is-pending .countdown-sec,
      .hero-stage.is-triggered .countdown-sec {
        color: var(--md-sys-color-error);
      }

      .alarmo-body.no-toggle-anim .mode-btn,
      .alarmo-body.no-toggle-anim .ctx-chip,
      .alarmo-body.no-toggle-anim .disarm-btn,
      .alarmo-body.no-toggle-anim .hero-icon {
        transition: none !important;
      }

      .hero-headline {
        font-size: 24px;
        line-height: 32px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface);
      }

      /* Open / Bypassed Sensors */
      .sensors-section {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
        padding: 4px;
        border-radius: 16px;
        transition:
          background-color 220ms cubic-bezier(0.2, 0, 0, 1),
          box-shadow 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .sensors-section.is-highlighted {
        background: color-mix(in srgb, var(--md-sys-color-tertiary) 14%, transparent);
        box-shadow: 0 0 0 1.5px var(--md-sys-color-tertiary);
        animation: alarmo-shake 360ms cubic-bezier(0.2, 0, 0, 1);
      }

      .sensor-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 9999px;
        font-size: 12px;
        line-height: 16px;
        font-weight: 500;
      }

      .sensor-chip ha-icon {
        --mdc-icon-size: 16px;
      }

      .sensor-chip.is-open {
        background: color-mix(in srgb, var(--md-sys-color-tertiary) 16%, transparent);
        color: var(--md-sys-color-tertiary);
      }

      .sensor-chip.is-bypassed {
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
      }

      /* Contextual Toggle Chips */
      .toggle-chips-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }

      .ctx-chip {
        position: relative;
        overflow: hidden;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 36px;
        padding: 0 14px;
        border-radius: 9999px;
        border: 1px solid var(--md-sys-color-outline-variant);
        background: var(--md-sys-color-surface-container);
        color: var(--md-sys-color-on-surface-variant);
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        touch-action: manipulation;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1),
          box-shadow 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .ctx-chip ha-icon {
        --mdc-icon-size: 16px;
      }

      .ctx-chip.is-force.is-active {
        background: var(--md-sys-color-tertiary-container);
        color: var(--md-sys-color-on-tertiary-container);
        border-color: transparent;
      }

      .ctx-chip.is-skip.is-active {
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        border-color: transparent;
      }

      .ctx-chip.is-highlighted {
        box-shadow: 0 0 0 1.5px var(--md-sys-color-tertiary);
      }

      /* Mode Grid (Portainer-style 4-per-row tonal morphing buttons) */
      .modes-grid {
        display: grid;
        gap: 8px;
        grid-template-columns: repeat(var(--alarmo-cols, 4), minmax(0, 1fr));
      }

      .mode-btn {
        position: relative;
        overflow: hidden;
        min-height: 42px;
        height: 44px;
        padding: 0 10px;
        border: 1.5px solid transparent;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: inherit;
        cursor: pointer;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transition:
          border-radius var(--m3e-spring-spatial-fast),
          transform var(--m3e-spring-spatial-fast),
          background-color 200ms cubic-bezier(0.2, 0, 0, 1),
          border-color 200ms cubic-bezier(0.2, 0, 0, 1),
          color 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .mode-btn:active,
      .mode-btn.is-pressed {
        border-radius: 14px;
        transform: scale(0.96);
      }

      .mode-btn.is-active {
        border-radius: 9999px;
        border-color: transparent;
        background: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
      }

      .mode-btn.is-active .mode-label {
        font-weight: 600;
      }

      .mode-btn.is-blocked {
        border-radius: 10px;
        background: color-mix(
          in srgb,
          var(--md-sys-color-error) 10%,
          var(--md-sys-color-surface-container)
        );
        color: color-mix(
          in srgb,
          var(--md-sys-color-error) 65%,
          var(--md-sys-color-on-surface-variant)
        );
        border: 1.5px dashed color-mix(in srgb, var(--md-sys-color-error) 55%, transparent);
      }

      .mode-btn.is-shaking {
        animation: alarmo-shake 360ms cubic-bezier(0.2, 0, 0, 1);
      }

      .mode-label {
        position: relative;
        z-index: 1;
        max-width: 100%;
        font-size: 13px;
        line-height: 18px;
        font-weight: 500;
        text-align: center;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .blocked-badge {
        position: absolute;
        top: 4px;
        right: 5px;
        z-index: 2;
        width: 16px;
        height: 16px;
        border-radius: 9999px;
        background: var(--md-sys-color-error);
        color: var(--md-sys-color-on-error);
        font-size: 10px;
        color: var(--md-sys-color-on-tertiary);
        display: grid;
        place-items: center;
        font-size: 12px;
        font-weight: 700;
        animation: alarmo-badge-pop var(--m3e-spring-spatial-fast);
      }

      /* Disarm Full-Width Pill */
      .disarm-btn {
        position: relative;
        overflow: hidden;
        width: 100%;
        min-height: 48px;
        padding: 0 20px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-family: inherit;
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
        touch-action: manipulation;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .disarm-btn.is-triggered {
        background: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .disarm-btn:active,
      .disarm-btn.is-pressed {
        transform: scale(0.98);
      }

      .disarm-btn ha-icon {
        --mdc-icon-size: 20px;
      }

      /* Sub-sheet PIN & Confirm */
      .pin-sheet-wrap,
      .sub-confirm-wrap {
        display: flex;
        flex-direction: column;
        gap: 18px;
        padding: 4px 0 8px;
      }

      .pin-dots {
        min-height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 10px;
      }

      .pin-dots.is-shaking,
      .text-pin-wrap.is-shaking {
        animation: alarmo-shake 360ms cubic-bezier(0.2, 0, 0, 1);
      }

      .pin-placeholder {
        font-size: 14px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .pin-dot {
        width: 14px;
        height: 14px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary);
        animation: alarmo-badge-pop var(--m3e-spring-spatial-fast);
      }

      .pin-error {
        text-align: center;
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-error);
      }

      .keypad-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 10px;
        max-width: 280px;
        width: 100%;
        margin: 0 auto;
      }

      .keypad-key {
        position: relative;
        overflow: hidden;
        height: 56px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        font-family: inherit;
        font-size: 22px;
        font-weight: 500;
        display: grid;
        place-items: center;
        cursor: pointer;
        touch-action: manipulation;
        transition:
          border-radius var(--m3e-spring-spatial-fast),
          transform var(--m3e-spring-spatial-fast),
          background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .keypad-key.is-util {
        background: var(--md-sys-color-surface-container);
        color: var(--md-sys-color-on-surface-variant);
        font-size: 18px;
      }

      .keypad-key:active,
      .keypad-key.is-pressed {
        border-radius: 16px;
        transform: scale(0.94);
      }

      .text-pin-wrap {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .text-pin-input {
        width: 100%;
        height: 52px;
        padding: 0 16px;
        border-radius: 16px;
        border: 1px solid var(--md-sys-color-outline);
        background: var(--md-sys-color-surface-container);
        color: var(--md-sys-color-on-surface);
        font-family: inherit;
        font-size: 16px;
        box-sizing: border-box;
      }

      .sub-confirm-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 12px 0;
      }

      .sub-confirm-icon {
        --mdc-icon-size: 44px;
        color: var(--md-sys-color-primary);
      }

      .sub-confirm-title {
        font-size: 20px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface);
      }

      .sub-confirm-flags {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 8px;
      }

      .flag-chip {
        padding: 4px 12px;
        border-radius: 9999px;
        font-size: 12px;
        font-weight: 500;
      }

      .flag-chip.is-tertiary {
        background: var(--md-sys-color-tertiary-container);
        color: var(--md-sys-color-on-tertiary-container);
      }

      .flag-chip.is-primary {
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .sub-confirm-actions {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .sub-footer-actions {
        display: flex;
        flex-direction: column;
        gap: 10px;
        width: 100%;
      }

      .primary-confirm-btn {
        position: relative;
        overflow: hidden;
        width: 100%;
        min-height: 48px;
        padding: 0 24px;
        box-sizing: border-box;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
        font-family: inherit;
        font-size: 15px;
        font-weight: 600;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        touch-action: manipulation;
      }

      .primary-confirm-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }

      .secondary-cancel-btn {
        position: relative;
        overflow: hidden;
        width: 100%;
        min-height: 48px;
        padding: 0 24px;
        box-sizing: border-box;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        font-family: inherit;
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        touch-action: manipulation;
      }

      @media (min-width: 768px) {
        m3e-sub-sheet[slot='side-pane'] {
          --m3e-sub-sheet-bg: var(--md-sys-color-surface-container-low);
          border-left: 1px solid var(--md-sys-color-outline-variant);
        }
      }

      @keyframes alarmo-shake {
        0%,
        100% {
          transform: translateX(0);
        }
        20% {
          transform: translateX(-6px);
        }
        40% {
          transform: translateX(6px);
        }
        60% {
          transform: translateX(-4px);
        }
        80% {
          transform: translateX(4px);
        }
      }

      @keyframes alarmo-badge-pop {
        from {
          transform: scale(0.4);
          opacity: 0;
        }
        to {
          transform: scale(1);
          opacity: 1;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .mode-btn,
        .keypad-key,
        .disarm-btn,
        .ctx-chip,
        .cd-arc {
          transition: none !important;
        }
        .sensors-section.is-highlighted,
        .mode-btn.is-shaking,
        .pin-dots.is-shaking,
        .text-pin-wrap.is-shaking,
        .blocked-badge,
        .pin-dot {
          animation: none !important;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-alarmo-popup': M3EAlarmoPopup;
  }
}
