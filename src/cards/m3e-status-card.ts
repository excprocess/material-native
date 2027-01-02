import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import { GestureController } from '../controllers/gesture-controller';
import type {
  HassEntity,
  HomeAssistant,
  M3EHeaderActionConfig,
  M3EStatusCardConfig,
  M3EStatusPopupType,
  M3ESubtitleFormat,
} from '../types/home-assistant';
import '../components/m3e-popup-header';
import '../components/m3e-dynamic-icon';
import { normalizeVolumeIconLevel } from '../utils/dynamic-icon-levels';
import '../components/m3e-device-selectors';
import { renderM3EntityIcon } from '../utils/icons';
import { executeNavigationTarget } from '../utils/navigation';
import { formatLastChanged } from '../utils/time';
import { clearSubSheet } from '../utils/dialog-motion';
import { isToggleableBooleanEntity } from '../utils/entity-helpers';
import { getAlertClasses, isAlertActive } from '../utils/alert-mode';
import { m3eAlertStyles } from '../styles/m3e-primitives';
import {
  ensureCardFeaturesLoaded,
  stopFeatureEventPropagation,
} from '../utils/ha-card-features';
import {
  formatElapsedDuration,
  formatRelativeTimestamp,
  isUptimeEntity,
  resolveEntityName,
  resolveStateContent,
} from '../utils/entity-display';
import { ArtworkPalette, extractArtworkPalette } from '../utils/artwork-color';
import {
  findAssociatedRemoteEntity,
  launchAndroidCastSettings,
  resolveCastAction,
  resolveIntegrationInfo,
  stopCastPlayback,
} from '../utils/cast-support';
import { getLocale, t } from '../utils/i18n';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import { M3eTemplateSubscription } from '../utils/badge-engine';
import { normalizeCardStyle } from '../utils/status-popup-shared';
import '../components/m3e-loading-indicator';
import '../components/m3e-custom-popup';
import '../components/m3e-lock-popup';
import { openM3EDatePicker } from '../utils/datetime-pickers';
import '../components/m3e-sub-sheet';
import '../components/m3e-dialog';
import type { M3EDialog, M3EDialogArchetype } from '../components/m3e-dialog';
import {
  remoteCustomControlStyles,
  type RemoteSelectorRequest,
} from '../utils/remote-custom-controls';
import './m3e-media-player-card';
import './m3e-remote-card';
import type { M3ERemoteCardConfig } from './m3e-remote-card';
import type { M3EMediaPopup } from '../components/m3e-media-popup';
import '../components/m3e-media-popup';
import type { M3EPlantPopup } from '../components/m3e-plant-popup';
import '../components/m3e-plant-popup';
import type { M3EAlarmoPopup } from '../components/m3e-alarmo-popup';
import '../components/m3e-alarmo-popup';
import '../components/m3e-camera-popup';
import '../components/m3e-confirm-dialog';
import { buildToggleConfirmCopy, shouldConfirmToggle } from '../utils/confirm-action';
import '../components/m3e-linear-progress';
import type { HistoryMetricKind } from '../components/m3e-history-chart';
import '../components/m3e-history-chart';
import '../components/m3e-battery-chart';
import '../components/m3e-timeline-track';
import '../components/m3e-multistate-popup';
import '../components/m3e-toggle-control';
import '../components/m3e-slider';
import '../components/m3e-climate-dial';
import { isMultiStateEntity } from '../utils/multistate-history';
import '../components/m3e-clock-picker';
import type { ClockDialMode, ClockPickerChangeDetail } from '../components/m3e-clock-picker';
import '../components/m3e-option-selector';
import { m3ePress } from '../utils/m3e-press';
import { onM3ESwitchPointerDown } from '../utils/m3e-switch-drag';
import { resolveOptionIcon } from '../features/m3e-selector-feature';

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
const TIME_ONLY_RE = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

function formatDisplayValue(rawVal: string, format: M3ESubtitleFormat): string {
  if (format === 'raw') return rawVal;
  const trimmed = rawVal.trim();

  let date: Date | null = null;
  const timeMatch = TIME_ONLY_RE.exec(trimmed);
  if (timeMatch) {
    const h = Number(timeMatch[1]);
    const m = Number(timeMatch[2]);
    const s = Number(timeMatch[3] ?? '0');
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      const now = new Date();
      date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, s);
      if (date.getTime() <= now.getTime()) {
        date.setDate(date.getDate() + 1);
      }
    }
  } else if (ISO_TIMESTAMP_RE.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      date = parsed;
    }
  }

  if (!date) return rawVal;

  const hhmm = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (format === 'time' || format === 'auto') {
    return hhmm;
  }

  if (format === 'datetime') {
    const now = new Date();
    const sameDay = (a: Date, b: Date) =>
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);

    if (sameDay(date, now)) return `Oggi ${hhmm}`;
    if (sameDay(date, tomorrow)) return `Domani ${hhmm}`;
    if (sameDay(date, yesterday)) return `Ieri ${hhmm}`;
    const dayStr = date.toLocaleDateString([], { day: 'numeric', month: 'short' });
    return `${dayStr} ${hhmm}`;
  }

  // format === 'relative'
  const diffMs = date.getTime() - Date.now();
  const future = diffMs >= 0;
  const totalMin = Math.round(Math.abs(diffMs) / 60000);
  if (totalMin < 1) return 'Ora';

  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;

  let parts: string;
  if (days > 0) {
    parts = hours > 0 ? `${days}g ${hours}h` : `${days}g`;
  } else if (hours > 0) {
    parts = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  } else {
    parts = `${mins}m`;
  }

  return future ? `Tra ${parts}` : `${parts} fa`;
}

type ClimateSheetKind = 'mode' | 'preset' | 'fan' | 'swing' | null;

const NUMERIC_HISTORY_CLASSES = new Set(['moisture', 'temperature', 'humidity', 'illuminance']);
const HARDWARE_TEMP_RE =
  /\b(cpu|gpu|soc|processor|core|board|motherboard|disk|ssd|nvme|hdd|chipset|internal|system|router|device|battery)\b|temp[_-]?cpu|cpu[_-]?temp/i;

const DEFAULT_ACTIVE_STATES = new Set([
  'on',
  'home',
  'detected',
  'open',
  'unlocked',
  'playing',
  'heat',
  'cool',
  'heat_cool',
  'auto',
  'dry',
  'fan_only',
  'heating',
  'cooling',
  'running',
  'true',
]);

interface ContainerDeviceEntities {
  powerSwitch?: HassEntity;
  status?: HassEntity;
  image?: HassEntity;
  imageVersion?: HassEntity;
  imageCreated?: HassEntity;
  started?: HassEntity;
  restartCount?: HassEntity;
  cpuPct?: HassEntity;
  memPct?: HassEntity;
  memUsed?: HassEntity;
  memLimit?: HassEntity;
  oom?: HassEntity;
  update?: HassEntity;
  dockerEvent?: HassEntity;
  btnRestart?: HassEntity;
  btnPause?: HassEntity;
  btnResume?: HassEntity;
  btnRecreate?: HassEntity;
  btnKill?: HassEntity;
  allCpuPct?: HassEntity[];
  allMemUsed?: HassEntity[];
  allMemLimit?: HassEntity[];
  allOom?: HassEntity[];
  allUpdate?: HassEntity[];
  allRestartCount?: HassEntity[];
  allIds: string[];
}

const CHEVRON_DOWN_SVG = html`<svg viewBox="0 0 24 24" class="m3-chevron" aria-hidden="true"><path fill="currentColor" d="M7.41 8.59a1 1 0 0 1 1.41 0L12 11.77l3.18-3.18a1 1 0 1 1 1.41 1.41l-3.88 3.88a1 1 0 0 1-1.42 0L7.41 10a1 1 0 0 1 0-1.41Z"/></svg>`;

function buildScallopedCookiePath(
  cx: number,
  cy: number,
  baseR: number,
  amp: number,
  lobes = 12,
  steps = 144,
): string {
  let d = '';
  for (let i = 0; i < steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    const r = baseR + amp * Math.cos(lobes * theta);
    const x = cx + r * Math.cos(theta);
    const y = cy + r * Math.sin(theta);
    d += `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  return `${d}Z`;
}

const COOKIE_OUTER_PATH = buildScallopedCookiePath(68, 68, 60, 4.5, 12, 144);
const COOKIE_INNER_PATH = buildScallopedCookiePath(34, 34, 30.5, 2.8, 12, 144);

@customElement('m3e-status-card')
export class M3EStatusCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public popupOnly = false;
  @property({ type: Boolean }) public embeddedPopup = false;
  @state() private _config?: M3EStatusCardConfig;
  @state() private _pressed = false;
  @state() private _dtHour = 7;
  @state() private _dtMinute = 30;
  @state() private _dtDate = '';
  @state() private _dtMode: ClockDialMode = 'h';
  @state() private _dtSaving = false;
  @state() private _updateBackup = false;
  @state() private _updateReleaseNotes: string | null = null;
  @state() private _updateNotesLoading = false;
  @state() private _tsCalWeekOffset = 0;
  @state() private _popupOpen = false;
  @state() private _confirmToggleOpen = false;
  @state() private _popupRendered = false;
  @state() private _activeSheet: ClimateSheetKind = null;
  @state() private _activeSheetClosing = false;
  @state() private _pendingClimateOpt: string | null = null;
  @state() private _pendingSelectorOpt: string | null = null;
  @state() private _remoteSelectorSheet: RemoteSelectorRequest | null = null;
  @state() private _remoteSheetClosing = false;
  private _activeSheetCloseTimer: number | null = null;
  private _remoteSheetCloseTimer: number | null = null;
  private _pendingClimateTimer: number | null = null;
  private _pendingSelectorTimer: number | null = null;
  private _activeSheetToken: number | null = null;
  private _remoteSheetToken: number | null = null;

  // Media volume slider interaction state
  @state() private _volDragging = false;
  @state() private _volPct: number | null = null;
  @state() private _mediaRemoteEntityId: string | null = null;
  @state() private _mediaRemoteClosing = false;
  private _pendingNavPath: string | null = null;
  private _volPendingTimer: number | null = null;
  private _volBaseline: unknown = undefined;

  // Input number native M3 slider interaction state
  @state() private _numDragging = false;
  @state() private _numVal: number | null = null;
  private _numPendingTimer: number | null = null;
  private _numBaseline: unknown = undefined;
  private _lastAnimatedNumVal: string | null = null;
  private _pendingNumAnimDir: 'up' | 'down' | 'reset' | null = null;

  // Portainer Container action confirmation, busy feedback, and clipboard state
  @state() private _armedContainerAction: 'recreate' | 'kill' | null = null;
  @state() private _busyContainerAction: string | null = null;
  @state() private _copiedImage = false;
  private _armedContainerTimer: number | null = null;
  private _busyContainerTimer: number | null = null;
  private _copiedImageTimer: number | null = null;

  @state() private _featuresLoaded = false;
  @state() private _artPalette: ArtworkPalette | null = null;
  private _lastArtUrl = '';

  @query('m3e-dialog') private _dialogEl?: M3EDialog;
  @query('.status-tile') private _tileEl?: HTMLElement;
  @query('m3e-media-popup') private _mediaPopupEl?: M3EMediaPopup;
  @query('m3e-plant-popup') private _plantPopupEl?: M3EPlantPopup;
  @state() private _cameraPopupMounted = false;
  @state() private _cameraPopupOpen = false;
  @query('m3e-alarmo-popup') private _alarmoPopupEl?: M3EAlarmoPopup;

  private _popupOriginRect?: DOMRect | null;

  private _prevStates: Record<string, HassEntity | undefined> = {};
  private readonly _pending = new PendingActionController(this);
  private readonly _subtitleTpl = new M3eTemplateSubscription(this);
  private _longPressTimer: number | null = null;
  private _longPressTriggered = false;
  private _relativeTimer: number | null = null;
  @state() private _relativeTick = 0;
  @state() private _inspectedSocketId: string | null = null;
  @state() private _socketPaneClosing = false;
  private _socketPaneToken: number | null = null;
  private readonly _socketGestures = new GestureController(this);

  public static getStubConfig(hass?: HomeAssistant): M3EStatusCardConfig {
    const entity = hass
      ? Object.keys(hass.states).find(
          (id) =>
            id.startsWith('binary_sensor.') ||
            id.startsWith('climate.') ||
            id.startsWith('media_player.') ||
            id.startsWith('sensor.'),
        )
      : undefined;
    return {
      type: 'custom:m3e-status-card',
      entity: entity ?? 'binary_sensor.motion',
      popup_type: 'auto',
      tap_action: 'popup',
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-status-card-editor');
    return document.createElement('m3e-status-card-editor');
  }

  public setConfig(config: M3EStatusCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-status-card: you must define an entity');
    }
    this._config = {
      popup_type: 'auto',
      tap_action: 'popup',
      hold_action: 'popup',
      subtitle_format: 'auto',
      ...config,
    };
    this._syncRelativeTimer();
    this._ensureFeatures();
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._syncRelativeTimer();
    this._ensureFeatures();
  }

  private _ensureFeatures(): void {
    if ((this._config?.features?.length ?? 0) > 0 && !this._featuresLoaded) {
      void ensureCardFeaturesLoaded().then((ok) => {
        if (ok) this._featuresLoaded = true;
      });
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resetSocketPane();
    this._clearSheetCloseTimers();
    this._clearPendingOptionTimers();
    this._activeSheetClosing = false;
    this._remoteSheetClosing = false;
    this._dialogEl?.forceClose(() => {
      this._popupOpen = false;
      this._popupRendered = false;
      this._activeSheet = null;
      this._remoteSelectorSheet = null;
    });
    this._mediaPopupEl?.forceClose();
    this._plantPopupEl?.forceClose();
    this._clearLongPress();
    this._clearContainerTimers();
    if (this._relativeTimer !== null) {
      window.clearInterval(this._relativeTimer);
      this._relativeTimer = null;
    }
  }

  private _clearContainerTimers(): void {
    if (this._armedContainerTimer !== null) {
      window.clearTimeout(this._armedContainerTimer);
      this._armedContainerTimer = null;
    }
    if (this._busyContainerTimer !== null) {
      window.clearTimeout(this._busyContainerTimer);
      this._busyContainerTimer = null;
    }
    if (this._copiedImageTimer !== null) {
      window.clearTimeout(this._copiedImageTimer);
      this._copiedImageTimer = null;
    }
    this._armedContainerAction = null;
    this._busyContainerAction = null;
    this._copiedImage = false;
  }

  private _syncRelativeTimer(): void {
    const wantsRelative = this._config?.subtitle_format === 'relative';
    if (wantsRelative && this._relativeTimer === null) {
      this._relativeTimer = window.setInterval(() => {
        this._relativeTick++;
      }, 30000);
    } else if (!wantsRelative && this._relativeTimer !== null) {
      window.clearInterval(this._relativeTimer);
      this._relativeTimer = null;
    }
  }

  private _clearLongPress(): void {
    if (this._longPressTimer !== null) {
      window.clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
  }

  public getCardSize(): number {
    const featuresCount = this._config?.features?.length ?? 0;
    const isInline = this._config?.features_position === 'inline';
    return featuresCount > 0 && !isInline ? 2 + featuresCount : 2;
  }

  public getGridOptions() {
    const featuresCount = this._config?.features?.length ?? 0;
    const isInline = this._config?.features_position === 'inline';
    if (featuresCount > 0) {
      if (isInline) {
        return { rows: 'auto' as const, min_rows: 1, columns: 12, min_columns: 6 };
      }
      return { rows: 'auto' as const, min_rows: 1 + featuresCount, columns: 6, min_columns: 3 };
    }
    return { rows: 'auto' as const, min_rows: 1, columns: 6, min_columns: 3 };
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.size === 0) return true;
    if (changedProps.has('hass') && this._config && this.hass) {
      const primary = this.hass.states[this._config.entity];
      this._pending.sync(`entity:${this._config.entity}`, String(primary?.state ?? ''));
      this._pending.sync('counter:decrement', String(primary?.state ?? ''));
      this._pending.sync('counter:reset', String(primary?.state ?? ''));
      this._pending.sync('counter:increment', String(primary?.state ?? ''));
      if (this._resolvedPopupType === 'power_strip') {
        for (const out of this._getPowerStripEntities()) {
          this._pending.sync(`entity:${out.entity_id}`, String(out.state ?? ''));
        }
      }
    }
    if (
      changedProps.has('_config') ||
      changedProps.has('_pressed') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_confirmToggleOpen') ||
      changedProps.has('_dialDragging') ||
      changedProps.has('_dialTemp') ||
      changedProps.has('_activeSheet') ||
      changedProps.has('_activeSheetClosing') ||
      changedProps.has('_pendingClimateOpt') ||
      changedProps.has('_pendingSelectorOpt') ||
      changedProps.has('_remoteSelectorSheet') ||
      changedProps.has('_remoteSheetClosing') ||
      changedProps.has('_volDragging') ||
      changedProps.has('_volPct') ||
      changedProps.has('_numDragging') ||
      changedProps.has('_numVal') ||
      changedProps.has('_armedContainerAction') ||
      changedProps.has('_busyContainerAction') ||
      changedProps.has('_copiedImage') ||
      changedProps.has('_relativeTick') ||
      changedProps.has('_featuresLoaded') ||
      changedProps.has('_artPalette') ||
      changedProps.has('_padOffsetX') ||
      changedProps.has('_padOffsetY') ||
      changedProps.has('_padActive') ||
      changedProps.has('_padTapPulse') ||
      changedProps.has('_inspectedSocketId') ||
      changedProps.has('_socketPaneClosing') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }

    if (changedProps.has('hass') && this._config && this.hass) {
      if ((this._config.features?.length ?? 0) > 0) {
        return true;
      }
      const customPopup = this._config.custom_popup;
      const customWatched = customPopup
        ? [
            customPopup.start_stop_entity,
            customPopup.volume_entity,
            customPopup.mute_entity,
            customPopup.state_entity,
            customPopup.power_entity,
            customPopup.media_player_entity,
            customPopup.single_selector_entity,
            ...(customPopup.selectors ?? []).map((s) => s.entity),
          ]
        : [];
      const watched = [
        this._config.entity,
        this._config.status_entity,
        this._config.alert?.entity,
        this._config.subtitle_entity,
        this._config.secondary_entity,
        this._config.outdoor_entity,
        ...(this._config.extra_entities ?? []).slice(0, 10),
        ...this._getSiblingEntityIds(),
        ...customWatched,
        ...(this._resolvedPopupType === 'power_strip'
          ? this._getPowerStripEntities().map((e) => e.entity_id)
          : []),
        ...(this._resolvedPopupType === 'container'
          ? this._discoverContainerDevice().allIds
          : []),
      ].filter(Boolean) as string[];

      let changed = false;
      for (const id of watched) {
        const next = this.hass.states[id];
        if (next !== this._prevStates[id]) {
          this._prevStates[id] = next;
          changed = true;
        }
      }
      return changed;
    }

    return false;
  }

  private get _entity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    return this.hass.states[this._config.entity];
  }

  /** Entity used to compute active/inactive state & subtitle (defaults to primary entity). */
  private get _statusEntity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    if (this._config.status_entity) {
      return this.hass.states[this._config.status_entity] ?? this._entity;
    }
    return this._entity;
  }

  /**
   * Resolves the media_player entity for Media popups (auto-discovers sibling media_player.*
   * on the same device_id when the card is configured with an Android TV remote.* entity).
   */
  private get _mediaEntity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    if (this._config.entity.startsWith('media_player.')) return this._entity;
    const deviceId = this.hass.entities?.[this._config.entity]?.device_id;
    if (deviceId && this.hass.entities) {
      for (const [id, entry] of Object.entries(this.hass.entities)) {
        if (entry.device_id === deviceId && id.startsWith('media_player.')) {
          const st = this.hass.states[id];
          if (st) return st;
        }
      }
    }
    return this._entity;
  }

  /**
   * Auto-discovers sibling sensor entities belonging to the exact same Home Assistant device_id
   * (e.g. humidity on a thermometer device, or temperature/illuminance/battery on a motion sensor).
   */
  private _getSiblingEntityIds(): string[] {
    if (!this.hass?.entities || !this._config) return [];
    const primaryId = this._config.entity;
    const deviceId = this.hass.entities[primaryId]?.device_id;
    if (!deviceId) return [];

    const siblings: string[] = [];
    for (const [id, entry] of Object.entries(this.hass.entities)) {
      if (
        id !== primaryId &&
        entry.device_id === deviceId &&
        (id.startsWith('sensor.') || id.startsWith('media_player.'))
      ) {
        siblings.push(id);
      }
    }
    return siblings;
  }

  private _getSiblingSensors(): HassEntity[] {
    if (!this.hass) return [];
    const results: HassEntity[] = [];
    const seen = new Set<string>();

    if (this._config?.secondary_entity) {
      const manual = this.hass.states[this._config.secondary_entity];
      if (manual) {
        results.push(manual);
        seen.add(manual.entity_id);
      }
    }

    const preferredClasses = [
      'power',
      'energy',
      'current',
      'voltage',
      'temperature',
      'humidity',
      'illuminance',
      'pressure',
      'atmospheric_pressure',
      'co2',
      'pm25',
      'battery',
    ];
    const skipAutoSiblings = this._shouldUseCompactSensorHero(this._entity);
    const showDeviceEntities = Boolean(this._config?.show_device_entities);
    const showBattery = Boolean(this._config?.show_battery_chart);
    if (!skipAutoSiblings && (showDeviceEntities || showBattery)) {
      const siblings = this._getSiblingEntityIds()
        .map((id) => this.hass!.states[id])
        .filter((e): e is HassEntity => Boolean(e) && !seen.has(e.entity_id));

      siblings.sort((a, b) => {
        const ia = preferredClasses.indexOf(String(a.attributes.device_class ?? ''));
        const ib = preferredClasses.indexOf(String(b.attributes.device_class ?? ''));
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

      for (const sib of siblings) {
        const dc = String(sib.attributes.device_class ?? '');
        if (!preferredClasses.includes(dc)) continue;
        if (dc === 'battery') {
          if (!showBattery) continue;
        } else if (!showDeviceEntities) {
          continue;
        }
        if (
          dc === 'temperature' &&
          (HARDWARE_TEMP_RE.test(sib.entity_id) ||
            HARDWARE_TEMP_RE.test(String(sib.attributes.friendly_name ?? '')))
        ) {
          continue;
        }
        results.push(sib);
        seen.add(sib.entity_id);
      }
    }

    if (Array.isArray(this._config?.extra_entities)) {
      for (const extraId of this._config.extra_entities.slice(0, 10)) {
        if (!extraId || seen.has(extraId)) continue;
        const extra = this.hass.states[extraId];
        if (extra) {
          results.push(extra);
          seen.add(extra.entity_id);
        }
      }
    }

    return results;
  }

  private get _secondaryEntity(): HassEntity | undefined {
    return this._getSiblingSensors()[0];
  }

  private get _outdoorEntity(): HassEntity | undefined {
    if (!this.hass || !this._config?.outdoor_entity) return undefined;
    return this.hass.states[this._config.outdoor_entity];
  }

  private _discoverContainerDevice(): ContainerDeviceEntities {
    const out: ContainerDeviceEntities = { allIds: [] };
    if (!this.hass || !this._config) return out;

    const seen = new Set<string>();
    const candidates: HassEntity[] = [];
    const pushId = (id?: string) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      const st = this.hass?.states[id];
      if (st) {
        candidates.push(st);
        out.allIds.push(id);
      }
    };

    pushId(this._config.entity);
    pushId(this._config.status_entity);
    for (const extra of (this._config.extra_entities ?? []).slice(0, 20)) {
      pushId(extra);
    }

    const deviceId = this.hass.entities?.[this._config.entity]?.device_id;
    if (deviceId && this.hass.entities) {
      for (const [eid, entry] of Object.entries(this.hass.entities)) {
        if (entry.device_id === deviceId) {
          pushId(eid);
        }
      }

      // Portainer Stack -> child Container devices linked via `via_device_id`
      if (
        this.hass.devices &&
        this.hass.devices[deviceId]?.model?.toLowerCase() !== 'endpoint'
      ) {
        const stackDev = this.hass.devices[deviceId];
        const stackName = String(stackDev?.name_by_user ?? stackDev?.name ?? '')
          .trim()
          .toLowerCase();
        const childDevices = Object.values(this.hass.devices).filter(
          (dev) => dev.via_device_id === deviceId,
        );
        childDevices.sort((a, b) => {
          const an = String(a.name_by_user ?? a.name ?? '').toLowerCase();
          const bn = String(b.name_by_user ?? b.name ?? '').toLowerCase();
          const aExact = stackName && an === stackName ? 0 : stackName && an.startsWith(stackName) ? 1 : 2;
          const bExact = stackName && bn === stackName ? 0 : stackName && bn.startsWith(stackName) ? 1 : 2;
          return aExact !== bExact ? aExact - bExact : an.localeCompare(bn);
        });
        for (const child of childDevices) {
          for (const [eid, entry] of Object.entries(this.hass.entities)) {
            if (entry.device_id === child.id) {
              pushId(eid);
            }
          }
        }
      }
    }

    // Prefix fallback if connected via `switch.*_stack` without linked child device registry metadata
    const hasContainerCandidate = candidates.some((ent) => {
      const low = `${ent.entity_id} ${ent.attributes.friendly_name ?? ''}`.toLowerCase();
      return (
        low.includes('cpu') ||
        low.includes('memory_usage') ||
        low.includes('utilizzo_della_memoria') ||
        low.includes('recreate') ||
        low.includes('kill') ||
        low.includes('restart') ||
        low.includes('riavvia') ||
        low.includes('image_version')
      );
    });
    const isStackEntity =
      /_stack$/i.test(this._config.entity) ||
      candidates.some((ent) => {
        const eid = ent.entity_id.toLowerCase();
        return eid.endsWith('_containers') || eid.endsWith('_update_stack');
      });
    if (!hasContainerCandidate && isStackEntity) {
      const base = this._config.entity
        .replace(/^[^.]+\./, '')
        .replace(/_stack$/i, '')
        .toLowerCase();
      const allowedDomains = new Set([
        'sensor',
        'binary_sensor',
        'button',
        'update',
        'event',
        'switch',
      ]);
      for (const eid of Object.keys(this.hass.states)) {
        const dot = eid.indexOf('.');
        if (dot <= 0) continue;
        const dom = eid.slice(0, dot);
        const obj = eid.slice(dot + 1).toLowerCase();
        if (allowedDomains.has(dom) && obj.startsWith(`${base}_`)) {
          pushId(eid);
        }
      }
    }

    const pickBetterStatus = (cur: HassEntity | undefined, next: HassEntity): HassEntity => {
      if (!cur) return next;
      const curLow = String(cur.state ?? '').toLowerCase();
      const nextLow = String(next.state ?? '').toLowerCase();
      if ((curLow === 'unknown' || curLow === 'unavailable') && nextLow !== 'unknown' && nextLow !== 'unavailable') {
        return next;
      }
      return cur;
    };

    for (const ent of candidates) {
      const eid = ent.entity_id.toLowerCase();
      const domain = eid.split('.')[0];
      const fn = String(ent.attributes.friendly_name ?? '').toLowerCase();
      const hay = `${eid} ${fn}`;

      if (domain === 'switch') {
        if (ent.entity_id === this._config.entity) {
          out.powerSwitch = ent;
        } else if (
          !out.powerSwitch ||
          (out.powerSwitch.entity_id !== this._config.entity &&
            (hay.includes('container') || hay.includes('contenitore')))
        ) {
          out.powerSwitch = ent;
        }
      } else if (domain === 'update') {
        out.update ??= ent;
        (out.allUpdate ??= []).push(ent);
      } else if (domain === 'event') {
        if (hay.includes('docker')) {
          out.dockerEvent ??= ent;
        }
      } else if (domain === 'binary_sensor') {
        if (
          hay.includes('out_of_memory') ||
          hay.includes('out of memory') ||
          hay.includes('oom')
        ) {
          out.oom ??= ent;
          (out.allOom ??= []).push(ent);
        }
      } else if (domain === 'button') {
        if (hay.includes('recreate') || hay.includes('ricrea')) {
          out.btnRecreate ??= ent;
        } else if (hay.includes('kill') || hay.includes('termina')) {
          out.btnKill ??= ent;
        } else if (hay.includes('resume') || hay.includes('riprendi')) {
          out.btnResume ??= ent;
        } else if (hay.includes('pause') || hay.includes('pausa')) {
          out.btnPause ??= ent;
        } else if (hay.includes('restart') || hay.includes('riavvia')) {
          out.btnRestart ??= ent;
        }
      } else if (domain === 'sensor') {
        const uom = String(ent.attributes.unit_of_measurement ?? '').trim().toLowerCase();
        if (
          hay.includes('image_version') ||
          hay.includes('image version') ||
          hay.includes('versione')
        ) {
          out.imageVersion ??= ent;
        } else if (hay.includes('image_created') || hay.includes('image created')) {
          out.imageCreated ??= ent;
        } else if (
          (hay.includes('image') || hay.includes('immagine')) &&
          !hay.includes('version') &&
          !hay.includes('created') &&
          !hay.includes('update')
        ) {
          out.image ??= ent;
        } else if (
          hay.includes('restart_count') ||
          hay.includes('restart count') ||
          hay.includes('riavvii')
        ) {
          out.restartCount ??= ent;
          (out.allRestartCount ??= []).push(ent);
        } else if (hay.includes('started') || hay.includes('avviato')) {
          out.started ??= ent;
        } else if (hay.includes('cpu')) {
          out.cpuPct ??= ent;
          (out.allCpuPct ??= []).push(ent);
        } else if (
          hay.includes('memory_limit') ||
          hay.includes('memory limit') ||
          hay.includes('limite_di_memoria') ||
          hay.includes('limite di memoria')
        ) {
          out.memLimit ??= ent;
          (out.allMemLimit ??= []).push(ent);
        } else if (
          hay.includes('memory_percentage') ||
          hay.includes('percentuale di utilizzo della memoria') ||
          hay.includes('percentuale_di_utilizzo_della_memoria') ||
          (uom === '%' && (hay.includes('mem') || hay.includes('ram')))
        ) {
          out.memPct ??= ent;
        } else if (
          (hay.includes('memory_usage') ||
            hay.includes('memory usage') ||
            hay.includes('utilizzo_della_memoria') ||
            hay.includes('utilizzo della memoria')) &&
          uom !== '%'
        ) {
          out.memUsed ??= ent;
          (out.allMemUsed ??= []).push(ent);
        } else if (hay.includes('status') || hay.includes('stato')) {
          out.status = pickBetterStatus(out.status, ent);
        }
      }
    }

    return out;
  }

  private get _resolvedPopupType(): Exclude<M3EStatusPopupType, 'auto'> {
    const cfg = this._config?.popup_type ?? 'auto';
    if (cfg !== 'auto') return cfg;
    const id = this._config?.entity ?? '';
    if (id.startsWith('input_select.') || id.startsWith('select.')) return 'selector';
    if (id.startsWith('counter.')) return 'counter';
    if (id.startsWith('input_number.') || id.startsWith('number.')) return 'input_number';
    if (id.startsWith('input_datetime.') || id.startsWith('time.')) return 'input_datetime';
    if (id.startsWith('climate.')) return 'climate';
    if (id.startsWith('lock.')) return 'lock';
    if (id.startsWith('alarm_control_panel.')) return 'alarm';
    if (id.startsWith('camera.')) return 'camera';
    if (id.startsWith('plant.')) return 'plant';
    if (id.startsWith('update.')) return 'update';
    if (id.startsWith('media_player.')) return 'media';
    if (id.startsWith('remote.')) {
      // If the same device has a media_player (e.g. Android TV / Chromecast), prefer the Media popup
      const media = this._mediaEntity;
      if (media && media.entity_id.startsWith('media_player.')) return 'media';
      return 'remote';
    }
    const container = this._discoverContainerDevice();
    if (
      container.btnRecreate ||
      container.btnKill ||
      container.imageVersion ||
      container.dockerEvent ||
      (container.cpuPct && container.memUsed && container.btnRestart)
    ) {
      return 'container';
    }
    if (
      id.startsWith('sensor.') ||
      id.startsWith('binary_sensor.') ||
      id.startsWith('switch.') ||
      id.startsWith('input_boolean.') ||
      id.startsWith('light.') ||
      id.startsWith('fan.')
    ) {
      return 'sensor';
    }
    return 'none';
  }

  /**
   * Resolves all toggleable outlets for the Power Strip popup:
   * - If `extra_entities` are explicitly configured, uses those (up to 10).
   * - Otherwise auto-discovers all switch.* / light.* / input_boolean.* entities on the same device_id.
   */
  private _getPowerStripEntities(): HassEntity[] {
    if (!this.hass || !this._config) return [];
    const results: HassEntity[] = [];
    const seen = new Set<string>();

    if (Array.isArray(this._config.extra_entities) && this._config.extra_entities.length > 0) {
      for (const id of this._config.extra_entities.slice(0, 10)) {
        if (!id || seen.has(id)) continue;
        const st = this.hass.states[id];
        if (st) {
          results.push(st);
          seen.add(id);
        }
      }
      return results;
    }

    const primaryId = this._config.entity;
    const primary = this.hass.states[primaryId];
    const isToggleDomain = (id: string) =>
      id.startsWith('switch.') || id.startsWith('light.') || id.startsWith('input_boolean.');

    if (primary && isToggleDomain(primaryId)) {
      results.push(primary);
      seen.add(primaryId);
    }

    const deviceId = this.hass.entities?.[primaryId]?.device_id;
    if (deviceId && this.hass.entities) {
      const siblings: HassEntity[] = [];
      for (const [id, entry] of Object.entries(this.hass.entities)) {
        if (entry.device_id === deviceId && !seen.has(id) && isToggleDomain(id)) {
          const st = this.hass.states[id];
          if (st) {
            siblings.push(st);
            seen.add(id);
          }
        }
      }
      siblings.sort((a, b) =>
        this._cleanSiblingLabel(a).localeCompare(this._cleanSiblingLabel(b), undefined, {
          numeric: true,
        }),
      );
      results.push(...siblings);
    }

    return results;
  }

  private get _isActive(): boolean {
    if (this._resolvedPopupType === 'power_strip') {
      const outlets = this._getPowerStripEntities();
      if (outlets.length > 0) {
        return outlets.some((o) => o.state === 'on');
      }
    }

    if (this._resolvedPopupType === 'container' && !this._config?.active_state?.trim()) {
      const container = this._discoverContainerDevice();
      const stLow = String(container.status?.state ?? '').toLowerCase();
      if (stLow && stLow !== 'unavailable' && stLow !== 'unknown') {
        return stLow === 'running';
      }
      if (container.powerSwitch) {
        return container.powerSwitch.state === 'on';
      }
    }

    const entity = this._statusEntity;
    const stateStr = String(entity?.state ?? '').toLowerCase();
    if (!stateStr || stateStr === 'unavailable' || stateStr === 'unknown') return false;

    if (this._config?.active_state?.trim()) {
      const allowed = this._config.active_state
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      return allowed.includes(stateStr);
    }

    // Passive numeric sensors (temperature, humidity, illuminance, etc.) stay neutral per M3Y rules
    if (entity?.entity_id.startsWith('sensor.') && !Number.isNaN(Number(stateStr))) {
      return false;
    }

    return DEFAULT_ACTIVE_STATES.has(stateStr);
  }

  private get _isUnavailable(): boolean {
    const s = this._statusEntity?.state;
    return !s || s === 'unavailable' || s === 'unknown';
  }

  private get _stateLabel(): string {
    if (this._resolvedPopupType === 'power_strip') {
      const outlets = this._getPowerStripEntities();
      if (outlets.length > 0) {
        const allOffline = outlets.every(
          (o) => o.state === 'unavailable' || o.state === 'unknown',
        );
        if (allOffline) return 'Offline';
        const onCount = outlets.filter((o) => o.state === 'on').length;
        if (onCount > 0) {
          return this._config?.label_active || `${onCount} on`;
        }
        return this._config?.label_inactive || 'Off';
      }
    }

    const entity = this._statusEntity;
    if (!entity) return 'Offline';
    const raw = entity.state;
    if (raw === 'unavailable' || raw === 'unknown') return 'Offline';

    const fmt: M3ESubtitleFormat = this._config?.subtitle_format ?? 'auto';

    // Custom subtitle from another entity and/or specific attribute
    const hasCustomSource = Boolean(
      this._config?.subtitle_entity?.trim() || this._config?.subtitle_attribute?.trim(),
    );
    const vis =
      this._config?.subtitle_visibility ??
      (this._config?.subtitle_only_when_active ? 'on' : 'both');
    const shouldShowCustom =
      vis === 'both' || (vis === 'on' && this._isActive) || (vis === 'off' && !this._isActive);

    if (hasCustomSource && shouldShowCustom) {
      const source = this._config?.subtitle_entity?.trim()
        ? this.hass?.states[this._config.subtitle_entity.trim()]
        : entity;
      if (source) {
        const attrName = this._config?.subtitle_attribute?.trim();
        let val: unknown;
        if (attrName) {
          val = source.attributes[attrName];
        } else {
          const s = source.state;
          if (s !== 'unavailable' && s !== 'unknown') {
            const unit = source.attributes.unit_of_measurement;
            val = unit ? `${s}${unit}` : s;
          }
        }
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          const formatted = formatDisplayValue(String(val), fmt);
          const prefix = this._config?.subtitle_prefix ?? '';
          const suffix = this._config?.subtitle_suffix ?? '';
          return `${prefix}${formatted}${suffix}`;
        }
      }
    }

    if (this._isActive && this._config?.label_active) return this._config.label_active;
    if (!this._isActive && this._config?.label_inactive) return this._config.label_inactive;

    const domain = entity.entity_id.split('.')[0];
    if (domain === 'climate') {
      const mode = raw.charAt(0).toUpperCase() + raw.slice(1);
      const t = entity.attributes.temperature;
      return raw !== 'off' && typeof t === 'number' ? `${mode} ${t}` : mode;
    }

    if (domain === 'sensor') {
      if (ISO_TIMESTAMP_RE.test(raw.trim())) {
        if (fmt === 'auto' && isUptimeEntity(entity)) {
          return formatElapsedDuration(raw, this.hass) ?? formatDisplayValue(raw, fmt);
        }
        return formatDisplayValue(raw, fmt);
      }
      const unit = entity.attributes.unit_of_measurement;
      const primaryText = unit ? `${raw}${unit}` : raw;
      const isTemp =
        entity.attributes.device_class === 'temperature' ||
        unit === '°C' ||
        unit === '°F';
      if (isTemp) {
        const hum = this._getSiblingSensors().find(
          (s) => s.attributes.device_class === 'humidity' || s.attributes.unit_of_measurement === '%',
        );
        if (hum && hum.state !== 'unavailable' && hum.state !== 'unknown') {
          return `${primaryText} • ${hum.state}${hum.attributes.unit_of_measurement ?? '%'}`;
        }
      }
      return primaryText;
    }

    if (domain === 'media_player') {
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    }

    if (domain === 'update') {
      const isIt = getLocale(this.hass) === 'it';
      const inProgress = entity.attributes.in_progress;
      const pct =
        typeof entity.attributes.update_percentage === 'number'
          ? entity.attributes.update_percentage
          : typeof inProgress === 'number'
            ? inProgress
            : null;
      if (inProgress) {
        return pct !== null
          ? `${Math.round(Math.max(0, Math.min(100, pct)))}%`
          : isIt
            ? 'Aggiornamento…'
            : 'Updating…';
      }
      if (raw === 'on') {
        const latest = String(entity.attributes.latest_version ?? '').trim();
        return latest || (isIt ? 'Aggiornamento' : 'Update available');
      }
      if (raw === 'off') {
        return isIt ? 'Aggiornato' : 'Up to date';
      }
    }

    if (ISO_TIMESTAMP_RE.test(raw.trim())) {
      if (fmt === 'auto' && isUptimeEntity(entity)) {
        return formatElapsedDuration(raw, this.hass) ?? formatDisplayValue(raw, fmt);
      }
      return formatDisplayValue(raw, fmt);
    }

    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }

  private _inferMetricKind(entity?: HassEntity): HistoryMetricKind | null {
    if (!entity || !entity.entity_id.startsWith('sensor.')) return null;
    const dc = String(entity.attributes.device_class ?? '').toLowerCase();
    const uom = String(entity.attributes.unit_of_measurement ?? '').trim().toLowerCase();
    const lowId = entity.entity_id.toLowerCase();
    const lowName = String(entity.attributes.friendly_name ?? '').toLowerCase();

    if (
      dc === 'moisture' ||
      ((lowId.includes('moisture') ||
        lowName.includes('moisture') ||
        lowName.includes('umidità terreno')) &&
        uom === '%')
    ) {
      return 'moisture';
    }
    if (dc === 'temperature' || uom === '°c' || uom === '°f') {
      return 'temperature';
    }
    if (dc === 'humidity') {
      return 'humidity';
    }
    if (dc === 'illuminance' || uom === 'lx' || uom === 'lux') {
      return 'illuminance';
    }
    return NUMERIC_HISTORY_CLASSES.has(dc) ? (dc as HistoryMetricKind) : null;
  }

  private _isNumericHistoryEntity(entity?: HassEntity): boolean {
    return this._inferMetricKind(entity) !== null;
  }

  private _resolveHistoryEntity(): HassEntity | undefined {
    if (this._shouldUseCompactSensorHero(this._entity)) return undefined;
    if (this._isNumericHistoryEntity(this._entity)) return this._entity;
    const siblings = this._getSiblingSensors();
    for (const kind of ['moisture', 'temperature', 'humidity', 'illuminance'] as const) {
      const found = siblings.find((s) => this._inferMetricKind(s) === kind);
      if (found) return found;
    }
    return undefined;
  }

  private _resolveHistoryTarget(): {
    entityIds: string[];
    metricKind: HistoryMetricKind;
    unit: string;
  } | null {
    if (!this.hass) return null;
    const target = this._resolveHistoryEntity();
    if (!target) return null;
    const metricKind = this._inferMetricKind(target);
    if (!metricKind) return null;

    const unit = String(target.attributes.unit_of_measurement ?? '').trim();
    const rawGroupMembers = target.attributes.entity_id;
    if (Array.isArray(rawGroupMembers)) {
      const validMembers = rawGroupMembers.filter(
        (id): id is string =>
          typeof id === 'string' && id.startsWith('sensor.') && Boolean(this.hass?.states[id]),
      );
      if (validMembers.length >= 2) {
        const firstUnit = String(
          this.hass.states[validMembers[0]]?.attributes.unit_of_measurement ?? '',
        ).trim();
        return {
          entityIds: validMembers,
          metricKind,
          unit: unit || firstUnit,
        };
      }
    }

    const entityIds = [target.entity_id];
    for (const extraId of this._config?.extra_entities ?? []) {
      if (!extraId || entityIds.includes(extraId)) continue;
      const extraEnt = this.hass.states[extraId];
      if (this._inferMetricKind(extraEnt) === metricKind) {
        entityIds.push(extraId);
      }
    }

    return { entityIds, metricKind, unit };
  }

  /* =========================================================================
     POPUP OPEN / CLOSE (Material You Container Transform / Bottom Sheet)
     ========================================================================= */
  public async openPopup(originRect?: DOMRect): Promise<void> {
    if (this._resolvedPopupType === 'none') {
      if (this._config?.popup_type === 'none') return;
      if (this._config?.entity) {
        this._openMoreInfo(this._config.entity);
      }
      return;
    }
    if (this._resolvedPopupType === 'plant') {
      void this._plantPopupEl?.open(originRect ?? this._tileEl?.getBoundingClientRect() ?? null);
      return;
    }
    if (this._resolvedPopupType === 'alarm') {
      this._alarmoPopupEl?.open(originRect ?? this._tileEl?.getBoundingClientRect() ?? null);
      return;
    }
    if (this._resolvedPopupType === 'camera') {
      this._cameraPopupMounted = true;
      this._cameraPopupOpen = true;
      return;
    }
    if (this._popupOpen) return;
    window.getSelection()?.removeAllRanges();
    this._popupOriginRect = originRect ?? this._tileEl?.getBoundingClientRect() ?? null;
    this._clearSheetCloseTimers();
    this._clearPendingOptionTimers();
    this._activeSheetClosing = false;
    this._remoteSheetClosing = false;
    this._activeSheet = null;
    this._remoteSelectorSheet = null;
    this._updateBackup = false;
    this._updateReleaseNotes = null;
    this._updateNotesLoading = false;
    this._tsCalWeekOffset = 0;
    this._clearContainerTimers();
    if (this._resolvedPopupType === 'input_datetime') {
      this._syncDatetimeFromEntity();
    } else if (this._resolvedPopupType === 'update') {
      void this._loadUpdateReleaseNotes();
    }
    this._popupRendered = true;
    this._popupOpen = true;
  }

  public closePopup(): void {
    this._popupOpen = false;
  }

  private _handleHoldAction(): void {
    if (!this._config) return;
    const action = this._config.hold_action ?? 'popup';
    if (action === 'none') return;
    window.getSelection()?.removeAllRanges();
    if (action === 'navigate') {
      executeNavigationTarget(this, this.hass, this._config.navigation_path);
      return;
    }
    if (action === 'more-info') {
      this._openMoreInfo(this._config.entity);
      return;
    }
    this.openPopup();
  }

  private _onTilePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this._pressed = true;
    this._longPressTriggered = false;
    this._clearLongPress();
    this._longPressTimer = window.setTimeout(() => {
      this._longPressTriggered = true;
      this._pressed = false;
      this._handleHoldAction();
    }, 420);
  };

  private _onTilePointerUp = (): void => {
    this._clearLongPress();
    this._pressed = false;
  };

  private _onTilePointerCancel = (): void => {
    this._clearLongPress();
    this._pressed = false;
  };

  private _onTileClick = (): void => {
    if (this._longPressTriggered) {
      this._longPressTriggered = false;
      return;
    }
    const action = this._config?.tap_action ?? 'popup';
    if (action === 'none') return;
    if (action === 'navigate') {
      executeNavigationTarget(this, this.hass, this._config?.navigation_path);
      return;
    }
    if (action === 'more-info' && this._config) {
      this._openMoreInfo(this._config.entity);
      return;
    }
    if (action === 'toggle' && this.hass && this._config && this._resolvedPopupType !== 'lock') {
      if (shouldConfirmToggle(this._config.confirm_toggle, this._isActive)) {
        this._confirmToggleOpen = true;
        return;
      }
      const domain = this._config.entity.split('.')[0];
      this.hass.callService(domain, 'toggle', { entity_id: this._config.entity });
      return;
    }
    this.openPopup();
  };

  /* =========================================================================
     CLIMATE DIAL INTERACTION (Arc Drag with Morphing Radial Thumb)
     ========================================================================= */
  private get _climateCurrent(): number | null {
    const cur = this._entity?.attributes.current_temperature;
    if (typeof cur === 'number') return cur;
    const sec = this._secondaryEntity?.state;
    if (sec && !Number.isNaN(Number(sec))) return Number(sec);
    return null;
  }

  private _clearSheetCloseTimers(): void {
    if (this._activeSheetCloseTimer !== null) {
      window.clearTimeout(this._activeSheetCloseTimer);
      this._activeSheetCloseTimer = null;
    }
    if (this._remoteSheetCloseTimer !== null) {
      window.clearTimeout(this._remoteSheetCloseTimer);
      this._remoteSheetCloseTimer = null;
    }
    clearSubSheet(this._activeSheetToken);
    this._activeSheetToken = null;
    clearSubSheet(this._remoteSheetToken);
    this._remoteSheetToken = null;
  }

  private _openActiveSheet(kind: Exclude<ClimateSheetKind, null>): void {
    this._activeSheetClosing = false;
    this._activeSheet = kind;
  }

  private _closeActiveSheet(): void {
    if (!this._activeSheet || this._activeSheetClosing) return;
    this._activeSheetClosing = true;
  }

  private _finishCloseActiveSheet(): void {
    this._activeSheetClosing = false;
    this._activeSheet = null;
    this._clearPendingClimateOpt();
  }

  private _clearPendingClimateOpt(): void {
    if (this._pendingClimateTimer !== null) {
      window.clearTimeout(this._pendingClimateTimer);
      this._pendingClimateTimer = null;
    }
    this._pendingClimateOpt = null;
  }

  private _clearPendingOptionTimers(): void {
    this._clearPendingClimateOpt();
    if (this._pendingSelectorTimer !== null) {
      window.clearTimeout(this._pendingSelectorTimer);
      this._pendingSelectorTimer = null;
    }
    this._pendingSelectorOpt = null;
  }

  private _startPendingClimateOpt(val: string, current: string): boolean {
    if (val.toLowerCase() === current.toLowerCase()) {
      this._closeActiveSheet();
      return false;
    }
    this._clearPendingClimateOpt();
    this._pendingClimateOpt = val;
    this._pendingClimateTimer = window.setTimeout(() => {
      this._pendingClimateTimer = null;
      this._pendingClimateOpt = null;
    }, 6000);
    return true;
  }

  private _openRemoteSelectorSheet(req: RemoteSelectorRequest): void {
    this._remoteSheetClosing = false;
    this._remoteSelectorSheet = req;
  }

  private _hasCustomPopupModules(): boolean {
    const c = this._config?.custom_popup;
    if (!c) return false;
    return Boolean(
      c.show_start_stop ||
        c.show_volume ||
        c.show_mute ||
        c.show_state ||
        c.show_on_off ||
        c.show_player ||
        c.show_single_selector ||
        c.show_selectors,
    );
  }

  private _closeRemoteSelectorSheet(): void {
    if (!this._remoteSelectorSheet || this._remoteSheetClosing) return;
    this._remoteSheetClosing = true;
  }

  private _finishCloseRemoteSelectorSheet(): void {
    this._remoteSheetClosing = false;
    this._remoteSelectorSheet = null;
  }

  private _setClimateMode(mode: string): void {
    if (!this.hass || !this._config) return;
    const current = String(this._entity?.state ?? '');
    if (!this._startPendingClimateOpt(mode, current)) return;
    this.hass.callService('climate', 'set_hvac_mode', {
      entity_id: this._config.entity,
      hvac_mode: mode,
    });
  }

  private _setClimatePreset(preset: string): void {
    if (!this.hass || !this._config) return;
    const current = String(this._entity?.attributes.preset_mode ?? '');
    if (!this._startPendingClimateOpt(preset, current)) return;
    this.hass.callService('climate', 'set_preset_mode', {
      entity_id: this._config.entity,
      preset_mode: preset,
    });
  }

  private _setClimateFan(fan: string): void {
    if (!this.hass || !this._config) return;
    const current = String(this._entity?.attributes.fan_mode ?? '');
    if (!this._startPendingClimateOpt(fan, current)) return;
    this.hass.callService('climate', 'set_fan_mode', {
      entity_id: this._config.entity,
      fan_mode: fan,
    });
  }

  private _setClimateSwing(swing: string): void {
    if (!this.hass || !this._config) return;
    const current = String(this._entity?.attributes.swing_mode ?? '');
    if (!this._startPendingClimateOpt(swing, current)) return;
    this.hass.callService('climate', 'set_swing_mode', {
      entity_id: this._config.entity,
      swing_mode: swing,
    });
  }

  /* =========================================================================
     MEDIA VOLUME PILL INTERACTION
     ========================================================================= */
  private get _mediaVolumePct(): number {
    if (this._volPct !== null) return this._volPct;
    const v = this._mediaEntity?.attributes.volume_level;
    return typeof v === 'number' ? Math.round(v * 100) : 0;
  }

  private _onVolPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer errors
    }
    if (this._volPendingTimer !== null) {
      window.clearTimeout(this._volPendingTimer);
      this._volPendingTimer = null;
    }
    this._volDragging = true;
    this._updateVolFromPointer(e.clientX, el, false);
  };

  private _onVolPointerMove = (e: PointerEvent): void => {
    if (!this._volDragging) return;
    this._updateVolFromPointer(e.clientX, e.currentTarget as HTMLElement, false);
  };

  private _onVolPointerUp = (e: PointerEvent): void => {
    if (!this._volDragging) return;
    const el = e.currentTarget as HTMLElement;
    try {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer errors
    }
    this._updateVolFromPointer(e.clientX, el, true);
    this._volDragging = false;
    this._volBaseline = this._mediaEntity?.attributes.volume_level;
    // Keep optimistic percentage for up to 10s until HA pushes updated volume_level
    this._volPendingTimer = window.setTimeout(() => {
      this._volPct = null;
      this._volPendingTimer = null;
    }, 10000);
  };

  private _updateVolFromPointer(clientX: number, el: HTMLElement, commit: boolean): void {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100);
    this._volPct = pct;
    const media = this._mediaEntity;
    if (commit && this.hass && media) {
      this.hass.callService('media_player', 'volume_set', {
        entity_id: media.entity_id,
        volume_level: Number((pct / 100).toFixed(2)),
      });
    }
  }

  private _openMoreInfo(entityId: string, view?: 'info' | 'history' | 'settings'): void {
    this._dialogEl?.handoffToNative(
      () => {
        this._popupOpen = false;
        this._activeSheet = null;
        this._remoteSelectorSheet = null;
      },
      () => {
        this.dispatchEvent(
          new CustomEvent('hass-more-info', {
            bubbles: true,
            composed: true,
            detail: view ? { entityId, view } : { entityId },
          }),
        );
      },
    );
  }

  /* =========================================================================
     ICONS (Native <ha-icon> in HA + clean SVG fallbacks in standalone preview)
     ========================================================================= */
  private _renderEntityIcon(iconName?: string) {
    const dynCfg = (this._config as { dynamic_icon?: import('../utils/dynamic-icon-paths').M3eDynamicIconConfig } | undefined)?.dynamic_icon;
    const targetEnt = this._statusEntity ?? this._entity;
    if (dynCfg?.enabled) {
      return html`
        <m3e-dynamic-icon
          .hass=${this.hass}
          .entityId=${targetEnt?.entity_id ?? this._config?.entity}
          .config=${dynCfg}
          .fallbackIcon=${iconName || (targetEnt?.attributes.icon as string | undefined)}
        ></m3e-dynamic-icon>
      `;
    }
    if (iconName && typeof customElements !== 'undefined' && customElements.get('ha-icon')) {
      return html`<ha-icon .icon=${iconName}></ha-icon>`;
    }
    if (this._config?.use_entity_icon && targetEnt && typeof customElements !== 'undefined') {
      if (customElements.get('ha-state-icon')) {
        return html`<ha-state-icon .hass=${this.hass} .stateObj=${targetEnt}></ha-state-icon>`;
      }
      const attrIcon = targetEnt.attributes.icon;
      if (attrIcon && customElements.get('ha-icon')) {
        return html`<ha-icon .icon=${attrIcon}></ha-icon>`;
      }
    }
    return renderM3EntityIcon(targetEnt, this._isActive, this._resolvedPopupType);
  }

  /* =========================================================================
     POPUP VARIANT RENDERERS (Hero Top + Modular Trait Stack Bottom)
     ========================================================================= */
  private _cleanSiblingLabel(sec: HassEntity): string {
    const dc = String(sec.attributes.device_class ?? '');
    const rawName = (sec.attributes.friendly_name || '').trim();
    if (!rawName) {
      return dc ? dc.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Sensor';
    }

    const stripPrefix = (text: string, prefix: string): string | null => {
      const p = prefix.trim();
      if (!p || text.length <= p.length) return null;
      if (text.toLowerCase().startsWith(p.toLowerCase())) {
        const rest = text.slice(p.length).replace(/^[\s\-–—:]+/, '').trim();
        if (rest) return rest.charAt(0).toUpperCase() + rest.slice(1);
      }
      return null;
    };

    // 1. Try exact HA Device Registry name (name_by_user or name)
    const deviceId = this.hass?.entities?.[sec.entity_id]?.device_id;
    const dev = deviceId ? this.hass?.devices?.[deviceId] : undefined;
    for (const candidate of [
      dev?.name_by_user,
      dev?.name,
      typeof this._config?.name === 'string' ? this._config.name : undefined,
      this._entity?.attributes.friendly_name,
    ]) {
      if (candidate) {
        const cleaned = stripPrefix(rawName, candidate);
        if (cleaned) return cleaned;
      }
    }

    // 2. Fallback: strip longest common word prefix with primary entity friendly_name
    const primaryName = (this._entity?.attributes.friendly_name || '').trim();
    if (primaryName) {
      const aWords = primaryName.split(/\s+/);
      const bWords = rawName.split(/\s+/);
      let i = 0;
      while (
        i < aWords.length &&
        i < bWords.length - 1 &&
        aWords[i].toLowerCase() === bWords[i].toLowerCase()
      ) {
        i++;
      }
      if (i > 0) {
        const rest = bWords.slice(i).join(' ').replace(/^[\s\-–—:]+/, '').trim();
        if (rest) return rest.charAt(0).toUpperCase() + rest.slice(1);
      }
    }

    return rawName;
  }

  private _renderSiblingIcon(sec: HassEntity) {
    if (typeof customElements !== 'undefined' && customElements.get('ha-state-icon')) {
      return html`<ha-state-icon class="mini-ha-icon" .hass=${this.hass} .stateObj=${sec}></ha-state-icon>`;
    }
    const dc = String(sec.attributes.device_class ?? '');
    if (dc === 'humidity') {
      return html`<svg viewBox="0 0 24 24" class="mini-svg"><path fill="currentColor" d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0L12 2.69Z"/></svg>`;
    }
    if (dc === 'illuminance') {
      return html`<svg viewBox="0 0 24 24" class="mini-svg"><path fill="currentColor" d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm-1-5h2v3h-2V2Zm0 17h2v3h-2v-3ZM2 11h3v2H2v-2Zm17 0h3v2h-3v-2ZM4.93 6.34l1.41-1.41 2.12 2.12-1.41 1.41-2.12-2.12Zm10.61 10.61 1.41-1.41 2.12 2.12-1.41 1.41-2.12-2.12ZM17.66 4.93l1.41 1.41-2.12 2.12-1.41-1.41 2.12-2.12ZM6.34 19.07l-1.41-1.41 2.12-2.12 1.41 1.41-2.12 2.12Z"/></svg>`;
    }
    if (dc === 'battery') {
      return html`<svg viewBox="0 0 24 24" class="mini-svg"><path fill="currentColor" d="M15.67 4H14V2h-4v2H8.33A1.33 1.33 0 0 0 7 5.33v15.33A1.34 1.34 0 0 0 8.33 22h7.33A1.34 1.34 0 0 0 17 20.67V5.33A1.33 1.33 0 0 0 15.67 4Z"/></svg>`;
    }
    return html`<svg viewBox="0 0 24 24" class="mini-svg"><path fill="currentColor" d="M15 13V5a3 3 0 0 0-6 0v8a5 5 0 1 0 6 0Zm-3-9a1 1 0 0 1 1 1v4h-2V5a1 1 0 0 1 1-1Z"/></svg>`;
  }

  private _syncDatetimeFromEntity(): void {
    const entity = this._entity;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    let h = now.getHours();
    let m = now.getMinutes();
    let dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    if (entity) {
      const attrs = entity.attributes;
      if (typeof attrs.hour === 'number' && Number.isFinite(attrs.hour)) {
        h = attrs.hour;
      }
      if (typeof attrs.minute === 'number' && Number.isFinite(attrs.minute)) {
        m = attrs.minute;
      }
      if (
        typeof attrs.year === 'number' &&
        typeof attrs.month === 'number' &&
        typeof attrs.day === 'number'
      ) {
        dateStr = `${attrs.year}-${pad(attrs.month)}-${pad(attrs.day)}`;
      }

      const raw = String(entity.state ?? '').trim();
      const timeMatch = raw.match(/(\d{1,2}):(\d{2})/);
      if (timeMatch && typeof attrs.hour !== 'number') {
        h = Math.min(23, Math.max(0, Number(timeMatch[1])));
        m = Math.min(59, Math.max(0, Number(timeMatch[2])));
      }
      const dateMatch = raw.match(/(\d{4}-\d{2}-\d{2})/);
      if (dateMatch && typeof attrs.year !== 'number') {
        dateStr = dateMatch[1];
      }
    }

    this._dtHour = ((Math.floor(h) % 24) + 24) % 24;
    this._dtMinute = ((Math.floor(m) % 60) + 60) % 60;
    this._dtDate = dateStr;
    this._dtMode = 'h';
    this._dtSaving = false;
  }

  private async _saveInputDatetime(): Promise<void> {
    const entity = this._entity;
    if (!this.hass || !entity || this._dtSaving) return;
    const domain = entity.entity_id.split('.')[0];
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeVal = `${pad(this._dtHour)}:${pad(this._dtMinute)}:00`;
    const hasTime = domain === 'time' || entity.attributes.has_time !== false;
    const hasDate = domain === 'input_datetime' && entity.attributes.has_date === true;

    this._dtSaving = true;
    try {
      triggerHaptic('light');
      if (domain === 'time') {
        await this.hass.callService('time', 'set_value', {
          entity_id: entity.entity_id,
          time: timeVal,
        });
      } else {
        const data: Record<string, unknown> = { entity_id: entity.entity_id };
        if (hasDate && this._dtDate) data.date = this._dtDate;
        if (hasTime) data.time = timeVal;
        await this.hass.callService('input_datetime', 'set_datetime', data);
      }
      this.closePopup();
    } finally {
      this._dtSaving = false;
    }
  }

  private _renderInputDatetimePopup() {
    const entity = this._entity;
    const domain = entity?.entity_id.split('.')[0] ?? 'input_datetime';
    const hasTime = domain === 'time' || entity?.attributes.has_time !== false;
    const hasDate = domain === 'input_datetime' && entity?.attributes.has_date === true;
    const isIt = (this.hass?.language ?? 'it').toLowerCase().startsWith('it');

    return html`
      <div class="dt-popup-body">
        ${hasDate
          ? html`
              <div class="dt-date-group">
                <span class="dt-date-label">${isIt ? 'Data' : 'Date'}</span>
                <button
                  type="button"
                  class="dt-date-input"
                  aria-label=${isIt ? 'Scegli data' : 'Pick date'}
                  @click=${async () => {
                    const picked = await openM3EDatePicker({
                      value: this._dtDate || undefined,
                      locale: isIt ? 'it' : 'en',
                    });
                    if (picked) this._dtDate = picked;
                  }}
                >
                  <span>${this._dtDate || (isIt ? 'Seleziona data' : 'Select date')}</span>
                  <ha-icon icon="mdi:calendar-outline" style="--mdc-icon-size:18px;margin-left:auto;opacity:0.75;"></ha-icon>
                </button>
              </div>
            `
          : nothing}
        ${hasTime
          ? html`
              <m3e-clock-picker
                .hour=${this._dtHour}
                .minute=${this._dtMinute}
                .mode=${this._dtMode}
                @time-changed=${(e: CustomEvent<ClockPickerChangeDetail>) => {
                  this._dtHour = e.detail.hour;
                  this._dtMinute = e.detail.minute;
                }}
                @mode-changed=${(e: CustomEvent<{ mode: ClockDialMode }>) => {
                  this._dtMode = e.detail.mode;
                }}
              ></m3e-clock-picker>
            `
          : nothing}

        <button
          type="button"
          class="dt-save-btn"
          ?disabled=${this._dtSaving}
          @click=${() => void this._saveInputDatetime()}
        >
          <svg viewBox="0 0 24 24" class="dt-save-icon" aria-hidden="true">
            <path
              fill="currentColor"
              d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17Z"
            />
          </svg>
          <span>${isIt ? 'Salva' : 'Save'}</span>
        </button>
      </div>
    `;
  }

  private _canRenderHistoryContent(): boolean {
    const entity = this._entity;
    if (!entity) return false;
    const isBinaryLike =
      entity.entity_id.startsWith('binary_sensor.') ||
      entity.entity_id.startsWith('lock.') ||
      entity.entity_id.startsWith('cover.');

    if (!isBinaryLike) {
      if (String(entity.attributes.device_class ?? '').toLowerCase() === 'battery') {
        return Boolean(this._config?.show_battery_chart);
      }
      if (this._resolveHistoryTarget()) {
        return Boolean(this._config?.show_env_charts);
      }
    }

    return Boolean(this._config?.show_history_bar);
  }

  private _renderHistoryChart() {
    if (!this._popupRendered) return nothing;
    const entity = this._entity;
    const isBinaryLike = Boolean(
      entity &&
        (entity.entity_id.startsWith('binary_sensor.') ||
          entity.entity_id.startsWith('lock.') ||
          entity.entity_id.startsWith('cover.')),
    );

    if (!isBinaryLike) {
      if (String(entity?.attributes.device_class ?? '').toLowerCase() === 'battery') {
        if (!this._config?.show_battery_chart) return nothing;
        return html`
          <m3e-battery-chart
            .hass=${this.hass}
            .entityId=${entity!.entity_id}
            .showHeader=${true}
            .showLegend=${false}
            .compact=${true}
          ></m3e-battery-chart>
        `;
      }
      const resolved = this._resolveHistoryTarget();
      if (resolved) {
        if (!this._config?.show_env_charts) return nothing;
        return html`
          <m3e-history-chart
            .hass=${this.hass}
            .entityIds=${resolved.entityIds}
            .metricKind=${resolved.metricKind}
            .unit=${resolved.unit}
          ></m3e-history-chart>
        `;
      }
    }

    if (!entity) return nothing;
    if (!this._config?.show_history_bar) return nothing;

    if (isMultiStateEntity(entity)) {
      return html`
        <m3e-multistate-popup
          .hass=${this.hass}
          .entityId=${entity.entity_id}
          .inline=${true}
        ></m3e-multistate-popup>
      `;
    }

    const parsedActiveStates = this._config?.active_state
      ? this._config.active_state
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;

    return html`
      <div class="timeline-popup-wrap">
        <m3e-timeline-track
          .hass=${this.hass}
          .entityId=${entity.entity_id}
          .hoursToShow=${Number(this._config?.timeline_hours) || 24}
          .trackHeight=${Number(this._config?.timeline_track_height) || 14}
          .showTimeAxis=${this._config?.timeline_show_time_axis !== false}
          .navigable=${true}
          .activeStates=${parsedActiveStates && parsedActiveStates.length > 0
            ? parsedActiveStates
            : undefined}
        ></m3e-timeline-track>
      </div>
    `;
  }

  private get _toggleablePowerEntity(): HassEntity | undefined {
    const candidates = [this._entity, this._statusEntity].filter(Boolean) as HassEntity[];
    for (const ent of candidates) {
      const domain = ent.entity_id.split('.')[0];
      if (domain === 'light' || domain === 'switch' || domain === 'input_boolean') {
        return ent;
      }
    }
    return undefined;
  }

  private get _defaultRingStateLabel(): string {
    const entity = this._entity ?? this._statusEntity;
    if (!entity) return 'Offline';
    const raw = String(entity.state ?? '').trim();
    const low = raw.toLowerCase();
    if (!raw || low === 'unavailable' || low === 'unknown') return 'Offline';

    const domain = entity.entity_id.split('.')[0];
    const dc = String(entity.attributes.device_class ?? '').toLowerCase();

    if (domain === 'sensor') {
      if (ISO_TIMESTAMP_RE.test(raw)) {
        if (isUptimeEntity(entity)) {
          return formatElapsedDuration(raw, this.hass) ?? formatDisplayValue(raw, 'auto');
        }
        if (dc === 'timestamp') {
          return formatRelativeTimestamp(raw, this.hass) ?? formatDisplayValue(raw, 'auto');
        }
        return formatDisplayValue(raw, 'auto');
      }
      const unit = entity.attributes.unit_of_measurement;
      return unit ? `${raw}${unit}` : raw;
    }

    if (domain === 'binary_sensor') {
      const isOn = low === 'on';
      if (dc === 'door' || dc === 'window' || dc === 'opening' || dc === 'garage_door') {
        return isOn ? 'Open' : 'Closed';
      }
      if (dc === 'motion' || dc === 'occupancy' || dc === 'presence') {
        return isOn ? 'Detected' : 'Clear';
      }
      if (dc === 'lock') {
        return isOn ? 'Unlocked' : 'Locked';
      }
      if (dc === 'connectivity' || dc === 'plug') {
        return isOn ? 'Connected' : 'Disconnected';
      }
      if (dc === 'moisture' || dc === 'smoke' || dc === 'gas') {
        return isOn ? 'Detected' : 'Clear';
      }
      return isOn ? 'On' : 'Off';
    }

    if (low === 'home') return 'Home';
    if (low === 'not_home') return 'Away';
    if (low === 'on') return 'On';
    if (low === 'off') return 'Off';
    return raw.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  }

  private _togglePowerEntity(ent: HassEntity): void {
    if (!this.hass) return;
    const domain = ent.entity_id.split('.')[0];
    const st = String(ent.state ?? '').toLowerCase();
    const isOn =
      domain === 'climate'
        ? st !== 'off' && st !== 'unavailable' && st !== 'unknown'
        : domain === 'media_player'
          ? st !== 'off' && st !== 'standby' && st !== 'unavailable' && st !== 'unknown'
          : domain === 'vacuum'
            ? st !== 'docked' && st !== 'idle' && st !== 'off'
            : st === 'on';
    this._pending.start(`entity:${ent.entity_id}`, String(ent.state ?? ''));
    if (domain === 'vacuum') {
      this.hass.callService('vacuum', isOn ? 'return_to_base' : 'start', {
        entity_id: ent.entity_id,
      });
      return;
    }
    this.hass.callService(domain, isOn ? 'turn_off' : 'turn_on', {
      entity_id: ent.entity_id,
    });
  }

  private _openEntityMoreInfo(entityId: string): void {
    this._dialogEl?.handoffToNative(
      () => {
        this._popupOpen = false;
        this._activeSheet = null;
        this._remoteSelectorSheet = null;
      },
      () => {
        this.dispatchEvent(
          new CustomEvent('hass-more-info', {
            detail: { entityId },
            bubbles: true,
            composed: true,
          }),
        );
      },
    );
  }

  private _callCounterService(service: 'increment' | 'decrement' | 'reset'): void {
    if (!this.hass || !this._config) return;
    this._pendingNumAnimDir =
      service === 'increment' ? 'up' : service === 'decrement' ? 'down' : 'reset';
    this._pending.start(`counter:${service}`, String(this._entity?.state ?? ''));
    void this.hass.callService('counter', service, {
      entity_id: this._config.entity,
    });
  }

  private _renderCounterPopup() {
    const ent = this._entity;
    const isIt = String(this.hass?.language ?? '').toLowerCase().startsWith('it');
    const rawVal = Number(ent?.state ?? 0);
    const valText = Number.isFinite(rawVal) ? String(rawVal) : String(ent?.state ?? '0');
    const step = Number(ent?.attributes.step ?? 1);
    const min = ent?.attributes.minimum as number | undefined;
    const max = ent?.attributes.maximum as number | undefined;
    const isUnavailable = !ent || ent.state === 'unavailable' || ent.state === 'unknown';
    const atMin = typeof min === 'number' && Number.isFinite(rawVal) && rawVal <= min;
    const atMax = typeof max === 'number' && Number.isFinite(rawVal) && rawVal >= max;

    const rangeParts: string[] = [];
    if (typeof min === 'number') rangeParts.push(`Min ${min}`);
    if (typeof max === 'number') rangeParts.push(`Max ${max}`);
    if (Number.isFinite(step) && step !== 1) rangeParts.push(`${isIt ? 'Passo' : 'Step'} ${step}`);

    return html`
      <div class="counter-popup-body">
        <div class="counter-hero">
          <div class="counter-hero-value">
            ${isUnavailable ? '—' : valText}
          </div>
          ${rangeParts.length > 0
            ? html`<div class="counter-hero-meta">${rangeParts.join(' · ')}</div>`
            : nothing}
        </div>

        <div class="counter-btn-group m3e-connected-group" role="group" aria-label=${isIt ? 'Controlli contatore' : 'Counter controls'}>
          <button
            type="button"
            class="counter-seg-btn m3e-connected-btn is-secondary"
            ?disabled=${isUnavailable || atMin}
            @pointerdown=${m3ePress}
            @click=${() => this._callCounterService('decrement')}
          >
            ${this._pending.isPending('counter:decrement')
              ? html`<m3e-loading-indicator size="18"></m3e-loading-indicator>`
              : html`
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M19 13H5v-2h14v2Z" />
                  </svg>
                `}
            <span>${isIt ? 'Decrementa' : 'Decrement'}</span>
          </button>

          <button
            type="button"
            class="counter-seg-btn m3e-connected-btn is-neutral"
            ?disabled=${isUnavailable}
            @pointerdown=${m3ePress}
            @click=${() => this._callCounterService('reset')}
          >
            ${this._pending.isPending('counter:reset')
              ? html`<m3e-loading-indicator size="18"></m3e-loading-indicator>`
              : html`
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35Z"
                    />
                  </svg>
                `}
            <span>${isIt ? 'Azzera' : 'Reset'}</span>
          </button>

          <button
            type="button"
            class="counter-seg-btn m3e-connected-btn is-primary"
            ?disabled=${isUnavailable || atMax}
            @pointerdown=${m3ePress}
            @click=${() => this._callCounterService('increment')}
          >
            ${this._pending.isPending('counter:increment')
              ? html`<m3e-loading-indicator size="18"></m3e-loading-indicator>`
              : html`
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2Z" />
                  </svg>
                `}
            <span>${isIt ? 'Incrementa' : 'Increment'}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _commitInputNumber(val: number, targetEntityId?: string): void {
    if (!this.hass || !this._config) return;
    const entityId = targetEntityId || this._config.entity;
    const domain = entityId.startsWith('number.') ? 'number' : 'input_number';
    void this.hass.callService(domain, 'set_value', {
      entity_id: entityId,
      value: val,
    });
  }

  private _renderInputNumberPopup() {
    const ent = this._entity;
    const cfg = this._config;
    const maxEntId = cfg?.slider_max_entity?.trim();
    const maxEnt = maxEntId ? this.hass?.states?.[maxEntId] : undefined;
    const isRange = Boolean(maxEntId && maxEnt);

    const min =
      typeof cfg?.slider_min === 'number' && Number.isFinite(cfg.slider_min)
        ? cfg.slider_min
        : Number(ent?.attributes.min ?? 0);
    const max =
      typeof cfg?.slider_max === 'number' && Number.isFinite(cfg.slider_max)
        ? cfg.slider_max
        : Number(maxEnt?.attributes.max ?? ent?.attributes.max ?? 100);
    const step =
      typeof cfg?.slider_step === 'number' && Number.isFinite(cfg.slider_step) && cfg.slider_step > 0
        ? cfg.slider_step
        : Number(ent?.attributes.step ?? 1);
    const unit = String(ent?.attributes.unit_of_measurement ?? '').trim();
    const isUnavailable = !ent || ent.state === 'unavailable' || ent.state === 'unknown';

    const entityVal = Number(ent?.state ?? min);
    const currentVal =
      this._numVal !== null
        ? this._numVal
        : Number.isFinite(entityVal)
          ? entityVal
          : min;
    const entityMaxVal = Number(maxEnt?.state ?? max);
    const currentMaxVal = Number.isFinite(entityMaxVal) ? entityMaxVal : max;

    const sliderSize = cfg?.slider_style === 'expressive' ? 'expressive' : 'standard';
    const sliderTicks = cfg?.slider_ticks ?? 'auto';
    const showValueLabel = cfg?.slider_value_label !== false;
    const sliderMode = isRange ? 'range' : min < 0 && max > 0 ? 'centered' : 'standard';

    return html`
      <div class="num-popup-body">
        <div class="num-hero">
          <div class="num-hero-value">
            ${isUnavailable
              ? '—'
              : isRange
                ? `${currentVal} – ${currentMaxVal}`
                : currentVal}${unit && !isUnavailable
              ? html`<span class="num-hero-unit">${unit}</span>`
              : nothing}
          </div>
          ${step !== 1
            ? html`<div class="num-hero-range">step ${step}</div>`
            : nothing}
        </div>

        <m3e-slider
          .mode=${sliderMode}
          .size=${sliderSize}
          .ticks=${sliderTicks}
          .showValueLabel=${showValueLabel}
          .min=${min}
          .max=${max}
          .step=${step}
          .unit=${unit}
          .value=${currentVal}
          .valueStart=${currentVal}
          .valueEnd=${currentMaxVal}
          .disabled=${isUnavailable}
          @m3e-slider-input=${(
            e: CustomEvent<{ value: number; valueStart?: number; changed?: 'start' | 'end' }>,
          ) => {
            if (!isRange || e.detail.changed === 'start') {
              this._numVal = e.detail.valueStart ?? e.detail.value;
            }
          }}
          @m3e-slider-change=${(
            e: CustomEvent<{
              value: number;
              valueStart?: number;
              valueEnd?: number;
              changed?: 'start' | 'end';
            }>,
          ) => {
            if (isRange) {
              if (e.detail.changed === 'start' && typeof e.detail.valueStart === 'number') {
                this._numVal = e.detail.valueStart;
                this._commitInputNumber(e.detail.valueStart, cfg?.entity);
              } else if (e.detail.changed === 'end' && typeof e.detail.valueEnd === 'number') {
                this._commitInputNumber(e.detail.valueEnd, maxEntId);
              }
              return;
            }
            const next = e.detail.value;
            this._numVal = next;
            this._numBaseline = this._entity?.state;
            this._commitInputNumber(next);
            if (this._numPendingTimer !== null) window.clearTimeout(this._numPendingTimer);
            this._numPendingTimer = window.setTimeout(() => {
              this._numVal = null;
              this._numPendingTimer = null;
            }, 10000);
          }}
        ></m3e-slider>

        <div class="num-bounds">
          <span>${min}${unit}</span>
          <span>${max}${unit}</span>
        </div>
      </div>
    `;
  }

  private _shouldUseCompactSensorHero(entity?: HassEntity): boolean {
    if (!entity || !entity.entity_id.startsWith('sensor.')) return false;
    const dc = String(entity.attributes.device_class ?? '').toLowerCase();
    const raw = String(entity.state ?? '').trim();
    return (
      isUptimeEntity(entity) ||
      ISO_TIMESTAMP_RE.test(raw) ||
      dc === 'timestamp' ||
      dc === 'uptime' ||
      dc === 'date' ||
      dc === 'duration' ||
      dc === 'enum'
    );
  }

  private _renderTimestampCalendar(date: Date) {
    const isIt = getLocale(this.hass) === 'it';
    const targetYear = date.getFullYear();
    const targetMonth = date.getMonth();
    const targetDay = date.getDate();
    const now = new Date();
    const nowYear = now.getFullYear();
    const nowMonth = now.getMonth();
    const nowDay = now.getDate();

    const weekStartMonday = isIt;
    const weekdays = isIt
      ? ['L', 'M', 'M', 'G', 'V', 'S', 'D']
      : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

    const targetDow = date.getDay(); // 0=Sun..6=Sat
    const daysSinceWeekStart = weekStartMonday ? (targetDow + 6) % 7 : targetDow;
    const windowStart = new Date(
      targetYear,
      targetMonth,
      targetDay - daysSinceWeekStart + (-2 + this._tsCalWeekOffset) * 7,
    );

    interface CalCell {
      year: number;
      month: number;
      day: number;
      isSelected: boolean;
      isToday: boolean;
    }

    const cells: CalCell[] = [];
    for (let i = 0; i < 35; i++) {
      const d = new Date(
        windowStart.getFullYear(),
        windowStart.getMonth(),
        windowStart.getDate() + i,
      );
      const y = d.getFullYear();
      const m = d.getMonth();
      const day = d.getDate();
      cells.push({
        year: y,
        month: m,
        day,
        isSelected: y === targetYear && m === targetMonth && day === targetDay,
        isToday: y === nowYear && m === nowMonth && day === nowDay,
      });
    }

    const focalMonth = cells[17].month;
    const firstCell = cells[0];
    const lastCell = cells[cells.length - 1];
    const locale = isIt ? 'it-IT' : 'en-US';

    let monthLabel: string;
    if (firstCell.year !== lastCell.year) {
      const startM = new Date(firstCell.year, firstCell.month, 1).toLocaleDateString(locale, {
        month: 'short',
      });
      const endM = new Date(lastCell.year, lastCell.month, 1).toLocaleDateString(locale, {
        month: 'short',
      });
      monthLabel = `${startM.charAt(0).toUpperCase() + startM.slice(1)} ${firstCell.year} – ${endM.charAt(0).toUpperCase() + endM.slice(1)} ${lastCell.year}`;
    } else if (firstCell.month !== lastCell.month) {
      const startM = new Date(firstCell.year, firstCell.month, 1).toLocaleDateString(locale, {
        month: 'short',
      });
      const endM = new Date(lastCell.year, lastCell.month, 1).toLocaleDateString(locale, {
        month: 'short',
      });
      monthLabel = `${startM.charAt(0).toUpperCase() + startM.slice(1)} – ${endM.charAt(0).toUpperCase() + endM.slice(1)} ${lastCell.year}`;
    } else {
      const fullM = new Date(firstCell.year, firstCell.month, 1).toLocaleDateString(locale, {
        month: 'long',
        year: 'numeric',
      });
      monthLabel = fullM.charAt(0).toUpperCase() + fullM.slice(1);
    }

    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const rawDayCaption = date.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    const dayCaption = rawDayCaption.charAt(0).toUpperCase() + rawDayCaption.slice(1);

    return html`
      <div class="ts-cal-wrap">
        <div class="ts-cal-header">
          <span class="ts-cal-month">${monthLabel}</span>
          <div class="ts-cal-nav">
            <button
              type="button"
              class="ts-cal-nav-btn"
              aria-label=${isIt ? 'Settimana precedente' : 'Previous week'}
              @click=${() => {
                this._tsCalWeekOffset -= 1;
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"
                />
              </svg>
            </button>
            ${this._tsCalWeekOffset !== 0
              ? html`
                  <button
                    type="button"
                    class="ts-cal-nav-btn"
                    aria-label=${isIt ? 'Torna alla data' : 'Back to date'}
                    @click=${() => {
                      this._tsCalWeekOffset = 0;
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="4" fill="currentColor" />
                    </svg>
                  </button>
                `
              : nothing}
            <button
              type="button"
              class="ts-cal-nav-btn"
              aria-label=${isIt ? 'Settimana successiva' : 'Next week'}
              @click=${() => {
                this._tsCalWeekOffset += 1;
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M8.59 16.59 10 18l6-6-6-6-1.41 1.41L13.17 12z"
                />
              </svg>
            </button>
          </div>
        </div>
        <div class="ts-cal-weekdays">
          ${weekdays.map((wd) => html`<span class="ts-cal-wd">${wd}</span>`)}
        </div>
        <div class="ts-cal-days">
          ${cells.map(
            (c) => html`
              <span
                class="ts-cal-cell ${c.month !== focalMonth ? 'is-outside' : ''} ${c.isToday && !c.isSelected ? 'is-today' : ''} ${c.isSelected ? 'is-selected' : ''}"
              >
                ${c.day}
              </span>
            `,
          )}
        </div>
        <div class="ts-cal-time-block">
          <span class="ts-cal-time">${timeStr}</span>
          <span class="ts-cal-caption">${dayCaption}</span>
        </div>
      </div>
    `;
  }

  private _hasSensorHistoryPane(): boolean {
    const entity = this._entity;
    if (!entity || this._resolvedPopupType !== 'sensor') return false;
    if (!this._canRenderHistoryContent()) return false;
    const hideRing = Boolean(this._toggleablePowerEntity);
    const useCompactHero = !hideRing && this._shouldUseCompactSensorHero(entity);
    const rawState = String(entity.state ?? '').trim();
    const parsedTs = ISO_TIMESTAMP_RE.test(rawState) ? new Date(rawState) : null;
    const hasValidTs = Boolean(parsedTs && !Number.isNaN(parsedTs.getTime()));
    if (useCompactHero && hasValidTs) return false;
    const isBinaryLike =
      entity.entity_id.startsWith('binary_sensor.') ||
      entity.entity_id.startsWith('lock.') ||
      entity.entity_id.startsWith('cover.');
    if (isBinaryLike) return false;
    return (
      String(entity.attributes.device_class ?? '').toLowerCase() === 'battery' ||
      Boolean(this._resolveHistoryTarget()) ||
      isMultiStateEntity(entity)
    );
  }

  private _getSensorAdaptiveMode(): 'single' | 'history-2pane' | 'auto-2pane' | 'auto-2col-grid' {
    if (this._resolvedPopupType !== 'sensor' && this._resolvedPopupType !== 'custom') return 'single';
    const siblings = this._getSiblingSensors();
    const isPrimaryToggle = isToggleableBooleanEntity(this._entity, this._resolvedPopupType);
    const hideRing = Boolean(this._toggleablePowerEntity);
    const hasHistory = this._hasSensorHistoryPane();
    const hasPrimary = isPrimaryToggle || !hideRing || hasHistory;
    if (!hasPrimary && siblings.length >= 7) {
      return 'auto-2col-grid';
    }
    if (hasHistory) {
      const isMultiState = isMultiStateEntity(this._entity);
      const useCompactHero =
        !isPrimaryToggle &&
        !hideRing &&
        !isMultiState &&
        this._shouldUseCompactSensorHero(this._entity);
      const heroW = isPrimaryToggle
        ? 260
        : !hideRing
          ? useCompactHero || isMultiState
            ? 90
            : 210
          : 0;
      const siblingsW = siblings.length * 62;
      const historyW = 360;
      const imbalanceHistoryRight = Math.abs(heroW + siblingsW - historyW);
      const imbalanceSiblingsRight = Math.abs(heroW + historyW - siblingsW);
      if (siblings.length >= 4 && imbalanceSiblingsRight < imbalanceHistoryRight) {
        return 'auto-2pane';
      }
      return 'history-2pane';
    }
    if (isPrimaryToggle && siblings.length >= 2) {
      return 'auto-2pane';
    }
    if (hasPrimary && siblings.length >= 3) {
      return 'auto-2pane';
    }
    return 'single';
  }

  private _renderSensorPopup(icon?: string) {
    const siblings = this._getSiblingSensors();
    const isPrimaryToggle = isToggleableBooleanEntity(this._entity, this._resolvedPopupType);
    const hideRing = Boolean(this._toggleablePowerEntity);
    const isMultiState = isMultiStateEntity(this._entity);
    const adaptiveMode = this._getSensorAdaptiveMode();
    const useCompactHero = !isPrimaryToggle && !hideRing && !isMultiState && this._shouldUseCompactSensorHero(this._entity);
    const multiStateHeroText =
      isMultiState && this._entity
        ? (typeof this.hass?.formatEntityState === 'function'
            ? this.hass.formatEntityState(this._entity)
            : this._defaultRingStateLabel) || this._defaultRingStateLabel
        : '';
    const rawState = String(this._entity?.state ?? '').trim();
    const parsedTs = ISO_TIMESTAMP_RE.test(rawState) ? new Date(rawState) : null;
    const hasValidTs = Boolean(parsedTs && !Number.isNaN(parsedTs.getTime()));
    const compactSubLabel = this._entity?.attributes.device_class
      ? String(this._entity.attributes.device_class).replace(/^./, (c) => c.toUpperCase())
      : 'Status';
    const showHistory = !(useCompactHero && hasValidTs) && this._canRenderHistoryContent();
    const renderSiblings = (isLong: boolean) =>
      siblings.length > 0
        ? html`
            <div class="modular-stack ${isLong ? 'is-long-list' : ''}">
              ${siblings.map((sec) => {
                const label = this._cleanSiblingLabel(sec);
                const rawSt = String(sec.state ?? '');
                const trimmedSt = rawSt.trim();
                const val =
                  rawSt === 'unavailable' || rawSt === 'unknown'
                    ? 'Offline'
                    : ISO_TIMESTAMP_RE.test(trimmedSt)
                      ? isUptimeEntity(sec)
                        ? formatElapsedDuration(trimmedSt, this.hass) ??
                          formatDisplayValue(rawSt, 'auto')
                        : String(sec.attributes.device_class ?? '').toLowerCase() === 'timestamp'
                          ? formatRelativeTimestamp(trimmedSt, this.hass) ??
                            formatDisplayValue(rawSt, 'auto')
                          : formatDisplayValue(rawSt, 'auto')
                      : TIME_ONLY_RE.test(trimmedSt)
                        ? formatDisplayValue(rawSt, 'auto')
                        : `${rawSt}${sec.attributes.unit_of_measurement ?? ''}`;
                return html`
                  <button
                    type="button"
                    class="info-pill is-clickable"
                    @click=${() => {
                      if (isToggleableBooleanEntity(sec)) {
                        this._openSocketPane(sec.entity_id);
                      } else {
                        this._openEntityMoreInfo(sec.entity_id);
                      }
                    }}
                  >
                    <span class="info-pill-left">
                      ${this._renderSiblingIcon(sec)}
                      <span class="info-pill-label">${label}</span>
                    </span>
                    <span class="info-pill-right">
                      <span class="info-pill-val">${val}</span>
                      <svg viewBox="0 0 24 24" class="info-pill-chevron" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M9.29 6.71a1 1 0 0 0 0 1.41L13.17 12l-3.88 3.88a1 1 0 1 0 1.41 1.41l4.59-4.59a1 1 0 0 0 0-1.41L10.7 6.7a1 1 0 0 0-1.41.01Z"
                        />
                      </svg>
                    </span>
                  </button>
                `;
              })}
            </div>
          `
        : nothing;

    if (adaptiveMode === 'auto-2pane') {
      return html`
        <div class="m3e-adaptive-panes auto-2pane-grid">
          <div class="m3e-pane ${isPrimaryToggle ? 'is-toggle-hero-pane' : ''}">
            ${isPrimaryToggle && this._entity
              ? html`
                  <div class="toggle-hero-wrap">
                    <m3e-toggle-control
                      .hass=${this.hass}
                      .entityId=${this._entity.entity_id}
                    ></m3e-toggle-control>
                  </div>
                `
              : hideRing
                ? nothing
                : isMultiState
                  ? html`<div class="ms-hero-state">${multiStateHeroText}</div>`
                  : useCompactHero && hasValidTs && parsedTs
                    ? this._renderTimestampCalendar(parsedTs)
                    : useCompactHero
                      ? html`
                          <div class="sensor-stat-card ${this._isActive ? 'is-active' : ''}">
                            <div class="sensor-stat-icon">${this._renderEntityIcon(icon)}</div>
                            <div class="sensor-stat-body">
                              <span class="sensor-stat-value">${this._defaultRingStateLabel}</span>
                              <span class="sensor-stat-sub">${compactSubLabel}</span>
                            </div>
                          </div>
                        `
                      : html`
                          <div class="sensor-hero">
                            <div class="m3e-status-ring sensor-ring ${this._isActive ? 'is-active' : ''}">
                              <span class="m3e-status-ring-icon sensor-ring-icon">${this._renderEntityIcon(icon)}</span>
                              <span class="m3e-status-ring-value">${this._defaultRingStateLabel}</span>
                              <span class="m3e-status-ring-label">
                                ${this._entity?.attributes.device_class
                                  ? String(this._entity.attributes.device_class).replace(/^./, (c) =>
                                      c.toUpperCase(),
                                    )
                                  : 'Status'}
                              </span>
                            </div>
                          </div>
                        `}
            ${showHistory ? this._renderHistoryChart() : nothing}
          </div>
          <div class="m3e-pane is-extras-pane">
            ${renderSiblings(false)}
          </div>
        </div>
      `;
    }

    if (adaptiveMode === 'auto-2col-grid') {
      return html`
        <div class="extras-grid-container">
          ${renderSiblings(true)}
        </div>
      `;
    }

    return html`
      <div class="m3e-adaptive-panes">
        <div class="m3e-pane">
      ${isPrimaryToggle && this._entity
        ? html`
            <div class="toggle-hero-wrap">
              <m3e-toggle-control
                .hass=${this.hass}
                .entityId=${this._entity.entity_id}
              ></m3e-toggle-control>
            </div>
          `
        : hideRing
          ? nothing
          : isMultiState
          ? html`<div class="ms-hero-state">${multiStateHeroText}</div>`
          : useCompactHero && hasValidTs && parsedTs
          ? this._renderTimestampCalendar(parsedTs)
          : useCompactHero
            ? html`
                <div class="sensor-stat-card ${this._isActive ? 'is-active' : ''}">
                  <div class="sensor-stat-icon">${this._renderEntityIcon(icon)}</div>
                  <div class="sensor-stat-body">
                    <span class="sensor-stat-value">${this._defaultRingStateLabel}</span>
                    <span class="sensor-stat-sub">${compactSubLabel}</span>
                  </div>
                </div>
              `
            : html`
              <div class="sensor-hero">
                <div class="m3e-status-ring sensor-ring ${this._isActive ? 'is-active' : ''}">
                  <span class="m3e-status-ring-icon sensor-ring-icon">${this._renderEntityIcon(icon)}</span>
                  <span class="m3e-status-ring-value">${this._defaultRingStateLabel}</span>
                  <span class="m3e-status-ring-label">
                    ${this._entity?.attributes.device_class
                      ? String(this._entity.attributes.device_class).replace(/^./, (c) =>
                          c.toUpperCase(),
                        )
                      : 'Status'}
                  </span>
                </div>
              </div>
            `}

      ${renderSiblings(false)}

        </div>
        ${showHistory ? html`<div class="m3e-pane">${this._renderHistoryChart()}</div>` : nothing}
      </div>
    `;
  }

  private async _loadUpdateReleaseNotes(): Promise<void> {
    const entity = this._entity;
    this._updateReleaseNotes = null;
    this._updateNotesLoading = false;
    if (!entity || !this.hass?.callWS) return;

    const raw = String(entity.state ?? 'off').toLowerCase();
    const skipped = Boolean(entity.attributes.skipped_version);
    const sf = entity.attributes.supported_features;
    const supportsReleaseNotes = typeof sf === 'number' && (sf & 16) !== 0;
    if ((raw !== 'on' && !skipped) || !supportsReleaseNotes) return;

    this._updateNotesLoading = true;
    try {
      const notes = await this.hass.callWS<string | null>({
        type: 'update/release_notes',
        entity_id: entity.entity_id,
      });
      if (this._entity?.entity_id === entity.entity_id && typeof notes === 'string') {
        const trimmed = notes.trim();
        if (trimmed) this._updateReleaseNotes = trimmed;
      }
    } catch {
      // Ignore release notes fetch errors silently
    } finally {
      if (this._entity?.entity_id === entity.entity_id) {
        this._updateNotesLoading = false;
      }
    }
  }

  private _cleanMarkdownLine(text: string): string {
    return text
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim();
  }

  private _renderUpdateChangelog(markdown: string) {
    const lines = markdown.replace(/\r\n/g, '\n').split('\n');
    const blocks: unknown[] = [];

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      const headingMatch = /^#{1,4}\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        const clean = this._cleanMarkdownLine(headingMatch[1]);
        if (clean) blocks.push(html`<h4 class="update-cl-heading">${clean}</h4>`);
        continue;
      }

      const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
      if (bulletMatch) {
        const clean = this._cleanMarkdownLine(bulletMatch[1]);
        if (clean) {
          blocks.push(
            html`<div class="update-cl-item">
              <span class="update-cl-bullet" aria-hidden="true">•</span>
              <span>${clean}</span>
            </div>`,
          );
        }
        continue;
      }

      const clean = this._cleanMarkdownLine(trimmed);
      if (clean) {
        blocks.push(html`<p class="update-cl-para">${clean}</p>`);
      }
    }

    return blocks;
  }

  private _renderUpdatePopup(_icon?: string) {
    const entity = this._entity;
    const isIt = getLocale(this.hass) === 'it';
    const raw = String(entity?.state ?? 'off').toLowerCase();
    const attrs = entity?.attributes ?? {};

    const installedVersion = String(attrs.installed_version ?? '').trim();
    const latestVersion = String(attrs.latest_version ?? '').trim();
    const skippedVersion = String(attrs.skipped_version ?? '').trim();
    const inProgress = attrs.in_progress;
    const rawPct =
      typeof attrs.update_percentage === 'number'
        ? attrs.update_percentage
        : typeof inProgress === 'number'
          ? inProgress
          : null;
    const progressPct = rawPct !== null ? Math.round(Math.max(0, Math.min(100, rawPct))) : null;

    const releaseSummary = String(attrs.release_summary ?? '').trim();
    const releaseUrl = String(attrs.release_url ?? '').trim();
    const supportedFeatures =
      typeof attrs.supported_features === 'number' ? attrs.supported_features : undefined;

    const isInProgress = Boolean(inProgress);
    const isAvailable = raw === 'on';
    const isSkipped = !isAvailable && Boolean(skippedVersion);
    const isUpToDate = !isAvailable && !isInProgress && !isSkipped;

    const canInstall =
      supportedFeatures === undefined || supportedFeatures === 0 || (supportedFeatures & 1) !== 0;
    const supportsBackup =
      typeof supportedFeatures === 'number' && (supportedFeatures & 8) !== 0;

    const handleLater = () => {
      if (this.hass && entity && isAvailable && !isInProgress) {
        this.hass.callService('update', 'skip', { entity_id: entity.entity_id });
      }
      this.closePopup();
    };

    const handleInstall = () => {
      if (!this.hass || !entity || isInProgress || (!isAvailable && !isSkipped) || !canInstall) {
        return;
      }
      const data: Record<string, unknown> = { entity_id: entity.entity_id };
      if (supportsBackup && this._updateBackup) {
        data.backup = true;
      }
      if (isSkipped && skippedVersion) {
        data.version = skippedVersion;
      }
      this.hass.callService('update', 'install', data);
    };

    const installDisabled = isInProgress || (!isAvailable && !isSkipped) || !canInstall;
    const changelogText = this._updateReleaseNotes || releaseSummary;
    const deltaLabel =
      installedVersion && latestVersion && installedVersion !== latestVersion
        ? `${installedVersion} → ${latestVersion}`
        : latestVersion || installedVersion;

    const statusLabel = isInProgress
      ? isIt
        ? 'Aggiornamento in corso'
        : 'Updating'
      : isSkipped
        ? isIt
          ? 'Aggiornamento posticipato'
          : 'Update skipped'
        : isIt
          ? 'Aggiornamento disponibile'
          : 'Update available';

    return html`
      ${isUpToDate
        ? html`
            <div class="update-clean-state">
              <div class="update-tick-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path
                    fill="currentColor"
                    d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2Zm-1.41 14.59-3.89-3.88 1.41-1.41 2.48 2.47 5.88-5.88 1.41 1.41-7.29 7.29Z"
                  />
                </svg>
              </div>
              <span class="update-clean-title">
                ${isIt ? 'Già aggiornato' : 'Already updated'}
              </span>
              ${installedVersion
                ? html`<span class="update-clean-version">
                    ${isIt ? 'Versione' : 'Version'} ${installedVersion}
                  </span>`
                : nothing}
            </div>
          `
        : html`
            <div class="update-avail-block">
              <div class="update-delta-row">
                <span class="update-avail-title">${statusLabel}</span>
                ${deltaLabel
                  ? html`<span class="update-version-chip">${deltaLabel}</span>`
                  : nothing}
              </div>

              ${isInProgress
                ? html`
                    <div class="update-progress-wrap">
                      <m3e-linear-progress
                        class="update-progress-bar"
                        variant="flat"
                        .value=${progressPct ?? 0}
                        .max=${100}
                        .indeterminate=${progressPct === null}
                        .showStopIndicator=${progressPct !== null}
                      ></m3e-linear-progress>
                      ${progressPct !== null
                        ? html`<span class="update-progress-pct">${progressPct}%</span>`
                        : nothing}
                    </div>
                  `
                : nothing}

              ${this._updateNotesLoading || changelogText || releaseUrl
                ? html`
                    <div class="update-changelog">
                      ${this._updateNotesLoading
                        ? html`<span class="update-cl-loading">
                            ${isIt ? 'Caricamento changelog…' : 'Loading changelog…'}
                          </span>`
                        : changelogText
                          ? html`
                              <div class="update-cl-label">
                                ${isIt ? 'Novità' : "What's new"}
                              </div>
                              <div class="update-cl-body">
                                ${this._renderUpdateChangelog(changelogText)}
                              </div>
                            `
                          : nothing}
                      ${releaseUrl
                        ? html`
                            <a
                              class="update-notes-link"
                              href=${releaseUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              ${isIt ? 'Note di rilascio ↗' : 'Release notes ↗'}
                            </a>
                          `
                        : nothing}
                    </div>
                  `
                : nothing}

              ${isAvailable && supportsBackup && !isInProgress
                ? html`
                    <div class="update-backup-row">
                      <span class="update-backup-label">
                        ${isIt ? 'Crea backup prima di aggiornare' : 'Create backup before updating'}
                      </span>
                      <button
                        type="button"
                        class="m3e-switch ${this._updateBackup ? 'is-on' : ''}"
                        role="switch"
                        aria-checked=${String(this._updateBackup)}
                        aria-label=${isIt ? 'Backup' : 'Backup'}
                        @pointerdown=${(e: PointerEvent) => {
                          onM3ESwitchPointerDown(e, this._updateBackup, (next) => {
                            this._updateBackup = next;
                          });
                        }}
                        @click=${() => {
                          this._updateBackup = !this._updateBackup;
                        }}
                      >
                        <span class="m3e-switch-thumb" aria-hidden="true"></span>
                      </button>
                    </div>
                  `
                : nothing}
            </div>
          `}

      <div class="update-actions">
        <button
          type="button"
          class="update-btn update-btn-later"
          @click=${handleLater}
        >
          ${isIt ? 'Più tardi' : 'Later'}
        </button>
        <button
          type="button"
          class="update-btn update-btn-install"
          ?disabled=${installDisabled}
          @click=${handleInstall}
        >
          ${isInProgress
            ? isIt
              ? 'In corso…'
              : 'Installing…'
            : isIt
              ? 'Aggiorna'
              : 'Update'}
        </button>
      </div>
    `;
  }

  private _renderClimatePopup() {
    const entity = this._entity;
    const mode = String(entity?.state ?? 'off').toLowerCase();
    const current = this._climateCurrent;
    const outdoor = this._outdoorEntity;

    const presetModes = Array.isArray(entity?.attributes.preset_modes)
      ? (entity.attributes.preset_modes as string[])
      : [];
    const fanModes = Array.isArray(entity?.attributes.fan_modes)
      ? (entity.attributes.fan_modes as string[])
      : [];
    const swingModes = Array.isArray(entity?.attributes.swing_modes)
      ? (entity.attributes.swing_modes as string[])
      : [];

    const currentPreset = String(entity?.attributes.preset_mode ?? 'none');
    const currentFan = String(entity?.attributes.fan_mode ?? 'auto');
    const currentSwing = String(entity?.attributes.swing_mode ?? 'off');
    const currentHumidity =
      typeof entity?.attributes.current_humidity === 'number'
        ? `${entity.attributes.current_humidity}%`
        : this._getSiblingSensors().find((s) => s.attributes.device_class === 'humidity')
          ? `${this._getSiblingSensors().find((s) => s.attributes.device_class === 'humidity')!.state}%`
          : null;

    const hasPreset = presetModes.length > 0;
    const hasFan = fanModes.length > 0;
    const hasSwing = swingModes.length > 0;

    const modeTone =
      mode === 'heat' || mode === 'heating'
        ? 'mode-heat'
        : mode === 'cool' || mode === 'cooling'
          ? 'mode-cool'
          : mode === 'auto' || mode === 'heat_cool'
            ? 'mode-auto'
            : mode === 'dry'
              ? 'mode-dry'
              : mode === 'fan_only' || mode === 'fan'
                ? 'mode-fan'
                : 'mode-off';

    const formatCap = (s: string) =>
      s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

    return html`
      <m3e-climate-dial
        .hass=${this.hass}
        .entityId=${this._config!.entity}
      ></m3e-climate-dial>

      <div class="modular-stack">
        <!-- Adaptive Row 1: Mode (full pill if alone, or 2-col with Preset like Daikin) -->
        <div class="${hasPreset ? 'climate-grid-2' : ''}">
          <button
            type="button"
            class="mode-pill ${hasPreset ? 'compact-trait' : ''} ${modeTone}"
            @click=${() => this._openActiveSheet('mode')}
          >
            <span class="mode-pill-icon">
              ${mode === 'heat'
                ? html`<svg viewBox="0 0 24 24"><path d="M7 19c1.5-2 1.5-4 0-6s-1.5-4 0-6M12 19c1.5-2 1.5-4 0-6s-1.5-4 0-6M17 19c1.5-2 1.5-4 0-6s-1.5-4 0-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>`
                : mode === 'cool'
                  ? html`<svg viewBox="0 0 24 24"><path fill="currentColor" d="M11 2h2v4.17l2.59-2.58L17 5l-4 4v2h2l4-4 1.41 1.41L17.83 11H22v2h-4.17l2.58 2.59L19 17l-4-4h-2v2l4 4-1.41 1.41L13 17.83V22h-2v-4.17l-2.59 2.58L7 19l4-4v-2H9l-4 4-1.41-1.41L6.17 13H2v-2h4.17L3.59 8.41 5 7l4 4h2V9L7 5l1.41-1.41L11 6.17V2Z"/></svg>`
                  : html`<svg viewBox="0 0 24 24"><path fill="currentColor" d="M13 3h-2v10h2V3Zm4.83 2.17-1.42 1.42A6.92 6.92 0 0 1 19 12a7 7 0 1 1-11.41-5.41L6.17 5.17A8.93 8.93 0 0 0 3 12a9 9 0 0 0 18 0c0-2.74-1.23-5.18-3.17-6.83Z"/></svg>`}
            </span>
            <span class="mode-pill-text">
              <span class="mode-pill-title">Mode</span>
              <span class="mode-pill-val">${formatCap(mode)}</span>
            </span>
          </button>

          ${hasPreset
            ? html`
                <button
                  type="button"
                  class="trait-card"
                  @click=${() => this._openActiveSheet('preset')}
                >
                  <span class="mode-pill-text">
                    <span class="mode-pill-title">Preset</span>
                    <span class="mode-pill-val">${formatCap(currentPreset)}</span>
                  </span>
                  <span class="trait-chevron">${CHEVRON_DOWN_SVG}</span>
                </button>
              `
            : nothing}
        </div>

        <!-- Adaptive Row 2: Fan speed & Swing (only rendered if entity exposes them) -->
        ${hasFan || hasSwing
          ? html`
              <div class="${hasFan && hasSwing ? 'climate-grid-2' : ''}">
                ${hasFan
                  ? html`
                      <button
                        type="button"
                        class="trait-card"
                        @click=${() => this._openActiveSheet('fan')}
                      >
                        <span class="trait-left">
                          <svg viewBox="0 0 24 24" class="mini-svg">
                            <path
                              fill="currentColor"
                              d="M12 11a1 1 0 1 0 1 1 1 1 0 0 0-1-1Zm.5-9C17 2 17.1 5.57 14.73 6.75a3.36 3.36 0 0 0-1.62 2.47 3.17 3.17 0 0 1 1.23.91C18 8.13 22 8.92 22 12.5c0 4.5-3.58 4.6-4.75 2.23a3.44 3.44 0 0 0-2.5-1.62 3.24 3.24 0 0 1-.91 1.23c2 3.69 1.2 7.66-2.38 7.66C7 22 6.89 18.42 9.26 17.24a3.46 3.46 0 0 0 1.62-2.45 3.17 3.17 0 0 1-1.25-.92C5.94 15.85 2 15.07 2 11.5 2 7 5.54 6.89 6.72 9.26a3.39 3.39 0 0 0 2.48 1.61 3.24 3.24 0 0 1 .92-1.22C8.16 5.95 8.92 2 12.5 2Z"
                            />
                          </svg>
                          <span class="mode-pill-text">
                            <span class="mode-pill-title">Fan speed</span>
                            <span class="mode-pill-val">${formatCap(currentFan)}</span>
                          </span>
                        </span>
                        <span class="trait-chevron">${CHEVRON_DOWN_SVG}</span>
                      </button>
                    `
                  : nothing}

                ${hasSwing
                  ? html`
                      <button
                        type="button"
                        class="trait-card"
                        @click=${() => this._openActiveSheet('swing')}
                      >
                        <span class="mode-pill-text">
                          <span class="mode-pill-title">Swing</span>
                          <span class="mode-pill-val">${formatCap(currentSwing)}</span>
                        </span>
                        <span class="trait-chevron">${CHEVRON_DOWN_SVG}</span>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        ${current !== null || outdoor || currentHumidity
          ? html`
              <div class="telemetry-card">
                ${current !== null
                  ? html`
                      <div class="telemetry-row">
                        <span>Indoor temperature</span>
                        <strong>${current}°</strong>
                      </div>
                    `
                  : nothing}
                ${currentHumidity
                  ? html`
                      <div class="telemetry-row">
                        <span>Humidity</span>
                        <strong>${currentHumidity}</strong>
                      </div>
                    `
                  : nothing}
                ${outdoor
                  ? html`
                      <div class="telemetry-row">
                        <span>${t(this.hass, 'outdoor_temperature')}</span>
                        <strong>${outdoor.state}${outdoor.attributes.unit_of_measurement ?? '°'}</strong>
                      </div>
                    `
                  : nothing}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  private _renderClimateOptionSelector(backMode: boolean, headless = false) {
    if (!this._activeSheet) return nothing;
    const ent = this._entity;
    if (!ent) return nothing;
    const mode = ent.state || 'off';
    const hvacModes = Array.isArray(ent.attributes.hvac_modes)
      ? (ent.attributes.hvac_modes as string[])
      : ['heat', 'cool', 'off'];
    const presetModes = Array.isArray(ent.attributes.preset_modes)
      ? (ent.attributes.preset_modes as string[])
      : [];
    const currentPreset = String(ent.attributes.preset_mode ?? '');
    const fanModes = Array.isArray(ent.attributes.fan_modes)
      ? (ent.attributes.fan_modes as string[])
      : [];
    const currentFan = String(ent.attributes.fan_mode ?? '');
    const swingModes = Array.isArray(ent.attributes.swing_modes)
      ? (ent.attributes.swing_modes as string[])
      : [];
    const currentSwing = String(ent.attributes.swing_mode ?? '');
    const formatCap = (s: string) =>
      s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

    const sheetConfig =
      this._activeSheet === 'mode'
        ? { title: 'Select a mode', options: hvacModes, current: mode, onSelect: (v: string) => this._setClimateMode(v) }
        : this._activeSheet === 'preset'
          ? { title: 'Select preset', options: presetModes, current: currentPreset, onSelect: (v: string) => this._setClimatePreset(v) }
          : this._activeSheet === 'fan'
            ? { title: 'Fan speed', options: fanModes, current: currentFan, onSelect: (v: string) => this._setClimateFan(v) }
            : this._activeSheet === 'swing'
              ? { title: 'Swing mode', options: swingModes, current: currentSwing, onSelect: (v: string) => this._setClimateSwing(v) }
              : null;

    if (!sheetConfig) return nothing;
    return html`
      <m3e-option-selector
        variant=${this._activeSheet === 'mode' ? 'climate' : 'standard'}
        .headless=${headless}
        .backMode=${backMode}
        .showHandle=${false}
        .sheetTitle=${sheetConfig.title}
        .options=${sheetConfig.options.map((opt) => ({
          value: opt,
          label: formatCap(opt),
          hvacMode: opt,
        }))}
        .selectedValue=${sheetConfig.current}
        .pendingValue=${this._pendingClimateOpt ?? ''}
        @m3e-select=${(e: CustomEvent<{ value: string }>) =>
          sheetConfig.onSelect(e.detail.value)}
        @m3e-close=${() => this._closeActiveSheet()}
      ></m3e-option-selector>
    `;
  }

  private _renderClimateSheetOverlay() {
    if (!this._activeSheet || !this._entity) {
      return nothing;
    }
    const title =
      this._activeSheet === 'mode'
        ? 'Select a mode'
        : this._activeSheet === 'preset'
          ? 'Select preset'
          : this._activeSheet === 'fan'
            ? 'Fan speed'
            : this._activeSheet === 'swing'
              ? 'Swing mode'
              : '';
    return html`
      <m3e-sub-sheet
        slot="side-pane"
        .open=${!this._activeSheetClosing}
        .sheetTitle=${title}
        .hideHeader=${false}
        body-mode="list"
        @m3e-close=${() => {
          this._activeSheetClosing = true;
        }}
        @m3e-sub-closed=${() => {
          this._finishCloseActiveSheet();
        }}
      >
        ${this._renderClimateOptionSelector(false, true)}
      </m3e-sub-sheet>
    `;
  }

  private _renderRemotePopup() {
    if (!this._config) return nothing;
    const remoteCfg = {
      type: 'custom:m3e-remote-card',
      entity: this._config.entity,
      transparent: true,
      ...(this._config.remote_entity ? { remote_entity: this._config.remote_entity } : {}),
      ...(this._config.remote_device ? { remote_device: this._config.remote_device } : {}),
      ...(this._config.remote_show_nav !== undefined
        ? { show_touchpad: this._config.remote_show_nav }
        : {}),
      ...(this._config.remote_buttons ? { remote_buttons: this._config.remote_buttons } : {}),
      ...(this._config.remote_custom_controls
        ? { remote_custom_controls: this._config.remote_custom_controls }
        : {}),
      ...(this._config.remote_config ?? {}),
    } as M3ERemoteCardConfig;

    return html`
      <m3e-remote-card
        .hass=${this.hass}
        .hideHeader=${true}
        .remoteConfig=${remoteCfg}
      ></m3e-remote-card>
    `;
  }

  private _renderRemoteSheetOverlay() {
    if (!this._remoteSelectorSheet) return nothing;
    return html`
      <m3e-sub-sheet
        slot="side-pane"
        .open=${!this._remoteSheetClosing}
        .sheetTitle=${this._remoteSelectorSheet.title}
        .hideHeader=${false}
        body-mode="list"
        @m3e-close=${() => {
          this._remoteSheetClosing = true;
        }}
        @m3e-sub-closed=${() => {
          this._finishCloseRemoteSelectorSheet();
        }}
      >
        <m3e-option-selector
          variant="standard"
          .headless=${true}
          .showHandle=${false}
          .sheetTitle=${this._remoteSelectorSheet.title}
          .options=${this._remoteSelectorSheet.options.map((opt) => ({
            value: opt,
            label: opt,
          }))}
          .selectedValue=${this._remoteSelectorSheet.current}
          @m3e-select=${(e: CustomEvent<{ value: string }>) => {
            this._remoteSelectorSheet?.onSelect(e.detail.value);
            this._closeRemoteSelectorSheet();
          }}
          @m3e-close=${() => this._closeRemoteSelectorSheet()}
        ></m3e-option-selector>
      </m3e-sub-sheet>
    `;
  }

  private _openMediaControls(entityId: string): void {
    if (this._config?.media_controls_action === 'more-info') {
      this._openMoreInfo(entityId);
      return;
    }
    this.closePopup();
    window.setTimeout(() => {
      void this._mediaPopupEl?.open(undefined, false);
    }, 220);
  }

  private _renderMediaPopup() {
    const entity = this._mediaEntity;
    const entityId = entity?.entity_id;
    const vol = this._mediaVolumePct;
    const isIt = getLocale(this.hass).toLowerCase().startsWith('it');

    const associatedRemote = findAssociatedRemoteEntity(
      this.hass,
      entityId,
      this._config?.remote_entity,
    );
    const castAction = resolveCastAction(this.hass, entityId);
    const integration = resolveIntegrationInfo(this.hass, entityId);

    return html`
      ${entity
        ? html`
            <m3e-media-player-card
              class="embedded-media-player"
              .hass=${this.hass}
              .config=${{
                type: 'custom:m3e-media-player-card',
                entity: entity.entity_id,
                dynamic_color: true,
                show_device_chip: false,
                tap_action: 'none',
              }}
              @click=${() => this._openMediaControls(entity.entity_id)}
            ></m3e-media-player-card>
          `
        : nothing}

      <div class="modular-stack">
        <!-- 2. Volume slider pill (9999px Google Home native style) -->
        <div
          class="volume-pill ${this._volDragging ? 'is-dragging' : ''}"
          style="--vol-pct: ${vol}%;"
          role="slider"
          tabindex="0"
          aria-label="Volume"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${vol}
          @pointerdown=${this._onVolPointerDown}
          @pointermove=${this._onVolPointerMove}
          @pointerup=${this._onVolPointerUp}
          @pointercancel=${this._onVolPointerUp}
        >
          <div class="volume-pill-fill"></div>
          <div class="volume-pill-content">
            <m3e-dynamic-icon
              class="mini-svg"
              icon="speaker"
              .level=${normalizeVolumeIconLevel(vol, Boolean(entity?.attributes?.is_volume_muted), true).level}
              .size=${22}
            ></m3e-dynamic-icon>
            <span>${vol}%</span>
          </div>
        </div>

        <!-- 3. Open remote (only when device has an active associated remote.* entity) -->
        ${associatedRemote
          ? html`
              <button
                type="button"
                class="gh-media-card-btn"
                data-media-action="open-remote"
                @pointerdown=${m3ePress}
                @click=${() => {
                  this._mediaRemoteClosing = false;
                  this._mediaRemoteEntityId = associatedRemote;
                }}
              >
                <ha-icon icon="mdi:remote"></ha-icon>
                <span>${isIt ? 'Apri telecomando' : 'Open remote'}</span>
              </button>
            `
          : nothing}

        <!-- 4. Smart Cast button (Stop casting pill when active Cast; Cast my audio card on idle Cast + Android) -->
        ${castAction === 'stop_casting' && entityId
          ? html`
              <button
                type="button"
                class="gh-media-pill-btn"
                data-media-action="stop-casting"
                @pointerdown=${m3ePress}
                @click=${() => stopCastPlayback(this.hass, entityId)}
              >
                <ha-icon icon="mdi:cast-connected"></ha-icon>
                <span>${isIt ? 'Interrompi trasmissione' : 'Stop casting'}</span>
              </button>
            `
          : castAction === 'cast_my_audio'
            ? html`
                <button
                  type="button"
                  class="gh-media-card-btn"
                  data-media-action="cast-my-audio"
                  @pointerdown=${m3ePress}
                  @click=${() => launchAndroidCastSettings()}
                >
                  <ha-icon icon="mdi:cast"></ha-icon>
                  <span>${isIt ? 'Trasmetti il mio audio' : 'Cast my audio'}</span>
                </button>
              `
            : nothing}

        <!-- 5. Open [Integration Name] -> in-app HA integration settings -->
        ${integration
          ? html`
              <button
                type="button"
                class="gh-media-card-btn"
                data-media-action="open-integration"
                @pointerdown=${m3ePress}
                @click=${() => {
                  this._pendingNavPath = integration.path;
                  this.closePopup();
                }}
              >
                <ha-icon icon="mdi:open-in-new"></ha-icon>
                <span>${isIt ? `Apri ${integration.name}` : `Open ${integration.name}`}</span>
              </button>
            `
          : nothing}
      </div>
    `;
  }

  private _renderMediaRemoteOverlay() {
    if (!this._mediaRemoteEntityId || !this._config) return nothing;
    const isIt = getLocale(this.hass).toLowerCase().startsWith('it');
    const remoteCfg = {
      type: 'custom:m3e-remote-card',
      entity: this._mediaEntity?.entity_id ?? this._config.entity,
      remote_entity: this._mediaRemoteEntityId,
      transparent: true,
    } as M3ERemoteCardConfig;

    return html`
      <m3e-sub-sheet
        slot="side-pane"
        .open=${!this._mediaRemoteClosing}
        .sheetTitle=${isIt ? 'Telecomando' : 'Remote'}
        body-mode="hero"
        @m3e-close=${() => {
          this._mediaRemoteClosing = true;
        }}
        @m3e-sub-closed=${() => {
          this._mediaRemoteClosing = false;
          this._mediaRemoteEntityId = null;
        }}
      >
        <m3e-remote-card
          .hass=${this.hass}
          .hideHeader=${true}
          .remoteConfig=${remoteCfg}
        ></m3e-remote-card>
      </m3e-sub-sheet>
    `;
  }

  private _selectOption(option: string): void {
    if (!this.hass || !this._config?.entity) return;
    const current = String(this._entity?.state ?? '');
    if (option === current) {
      this.closePopup();
      return;
    }
    if (this._pendingSelectorTimer !== null) {
      window.clearTimeout(this._pendingSelectorTimer);
    }
    this._pendingSelectorOpt = option;
    this._pendingSelectorTimer = window.setTimeout(() => {
      this._pendingSelectorTimer = null;
      this._pendingSelectorOpt = null;
    }, 6000);
    const domain = this._config.entity.split('.')[0];
    this.hass.callService(domain, 'select_option', {
      entity_id: this._config.entity,
      option,
    });
  }

  private _togglePowerStripAll(turnOn: boolean): void {
    if (!this.hass) return;
    const outlets = this._getPowerStripEntities();
    for (const ent of outlets) {
      if (ent.state === 'unavailable' || ent.state === 'unknown') continue;
      if ((ent.state === 'on') === turnOn) continue;
      const domain = ent.entity_id.split('.')[0];
      this.hass.callService(domain, turnOn ? 'turn_on' : 'turn_off', {
        entity_id: ent.entity_id,
      });
    }
  }

  private _openSocketPane(entityId: string): void {
    this._socketPaneClosing = false;
    this._inspectedSocketId = entityId;
  }

  private _resetSocketPane(): void {
    this._socketGestures.clearAll();
    this._socketPaneClosing = false;
    this._inspectedSocketId = null;
  }

  private _renderSocketPaneOverlay() {
    if (!this._inspectedSocketId || !this.hass) return nothing;
    const ent = this.hass.states[this._inspectedSocketId];
    if (!ent) return nothing;
    const isUnavailable = ent.state === 'unavailable' || ent.state === 'unknown';
    const label = this._cleanSiblingLabel(ent);
    const sub = isUnavailable ? 'Offline' : formatLastChanged(ent.last_changed) || '';
    const baseObj = ent.entity_id.split('.')[1] ?? '';
    const relatedSensors = Object.values(this.hass.states).filter((s) => {
      if (!s.entity_id.startsWith('sensor.')) return false;
      const dc = String(s.attributes.device_class ?? '').toLowerCase();
      if (!['power', 'energy', 'current', 'voltage'].includes(dc)) return false;
      const obj = s.entity_id.split('.')[1] ?? '';
      return baseObj.length >= 4 && obj.startsWith(baseObj);
    });

    return html`
      <m3e-sub-sheet
        slot="side-pane"
        .open=${!this._socketPaneClosing}
        .sheetTitle=${label}
        .subtitle=${sub}
        body-mode="hero"
        @m3e-close=${() => {
          this._socketPaneClosing = true;
        }}
        @m3e-sub-closed=${() => {
          this._resetSocketPane();
        }}
      >
        <button
          slot="header-actions"
          type="button"
          class="socket-pane-icon-btn"
          aria-label=${t(this.hass, 'history')}
          @click=${() => this._openMoreInfo(ent.entity_id, 'history')}
        >
          <ha-icon icon="mdi:history"></ha-icon>
        </button>

        <m3e-toggle-control
          .hass=${this.hass}
          .entityId=${ent.entity_id}
        ></m3e-toggle-control>

        ${relatedSensors.length > 0
          ? html`
              <div class="m3e-segmented-list socket-sensors-list">
                ${relatedSensors.map((sec) => {
                  const sLabel = this._cleanSiblingLabel(sec);
                  const val = `${sec.state}${sec.attributes.unit_of_measurement ?? ''}`;
                  return html`
                    <button
                      type="button"
                      class="m3e-seg-item socket-sensor-item"
                      @click=${() => this._openEntityMoreInfo(sec.entity_id)}
                    >
                      <span class="info-pill-left">
                        ${this._renderSiblingIcon(sec)}
                        <span class="info-pill-label">${sLabel}</span>
                      </span>
                      <span class="info-pill-right">
                        <span class="info-pill-val">${val}</span>
                      </span>
                    </button>
                  `;
                })}
              </div>
            `
          : nothing}
      </m3e-sub-sheet>
    `;
  }

  private _renderPowerStripPopup() {
    const outlets = this._getPowerStripEntities();
    const outletIds = new Set(outlets.map((o) => o.entity_id));
    const telemetry = this._getSiblingSensors().filter((s) => !outletIds.has(s.entity_id));

    return html`
      ${outlets.length === 0
        ? html`
            <div class="selector-empty">
              Nessuna presa rilevata. Seleziona le entità della multipresa nelle impostazioni della
              card.
            </div>
          `
        : html`
            <div class="power-strip-grid">
              ${outlets.map((ent) => {
                const isUnavailable = ent.state === 'unavailable' || ent.state === 'unknown';
                const isOn = ent.state === 'on';
                const label = this._cleanSiblingLabel(ent);
                const sub = isUnavailable ? 'Offline' : isOn ? 'On' : 'Off';

                const g = this._socketGestures.createHandlers({
                  disabled: isUnavailable,
                  holdDelayMs: 450,
                  moveThresholdPx: 10,
                  onTap: () => this._togglePowerEntity(ent),
                  onHold: () => this._openSocketPane(ent.entity_id),
                });
                return html`
                  <button
                    type="button"
                    class="ps-tile ${isOn ? 'is-on' : 'is-off'} ${isUnavailable ? 'is-unavailable' : ''}"
                    role="switch"
                    aria-checked=${String(isOn)}
                    ?disabled=${isUnavailable}
                    @pointerdown=${g.onPointerDown}
                    @pointermove=${g.onPointerMove}
                    @pointerup=${g.onPointerUp}
                    @pointercancel=${g.onPointerCancel}
                    @pointerleave=${g.onPointerCancel}
                    @click=${g.onClick}
                    @contextmenu=${g.onContextMenu}
                  >
                    <span class="ps-tile-icon" aria-hidden="true">
                      ${this._pending.isPending(`entity:${ent.entity_id}`)
                        ? html`<m3e-loading-indicator size="22"></m3e-loading-indicator>`
                        : renderM3EntityIcon(ent, isOn)}
                    </span>
                    <span class="ps-tile-meta">
                      <span class="ps-tile-title">${label}</span>
                      <span class="ps-tile-sub">${sub}</span>
                    </span>
                  </button>
                `;
              })}
            </div>
          `}
      ${telemetry.length > 0
        ? html`
            <div class="modular-stack">
              ${telemetry.map((sec) => {
                const label = this._cleanSiblingLabel(sec);
                const val = `${sec.state}${sec.attributes.unit_of_measurement ?? ''}`;
                return html`
                  <button
                    type="button"
                    class="info-pill is-clickable"
                    @click=${() => {
                      if (isToggleableBooleanEntity(sec)) {
                        this._openSocketPane(sec.entity_id);
                      } else {
                        this._openEntityMoreInfo(sec.entity_id);
                      }
                    }}
                  >
                    <span class="info-pill-left">
                      ${this._renderSiblingIcon(sec)}
                      <span class="info-pill-label">${label}</span>
                    </span>
                    <span class="info-pill-right">
                      <span class="info-pill-val">${val}</span>
                      <svg viewBox="0 0 24 24" class="info-pill-chevron" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M9.29 6.71a1 1 0 0 0 0 1.41L13.17 12l-3.88 3.88a1 1 0 1 0 1.41 1.41l4.59-4.59a1 1 0 0 0 0-1.41L10.7 6.7a1 1 0 0 0-1.41.01Z"
                        />
                      </svg>
                    </span>
                  </button>
                `;
              })}
            </div>
          `
        : nothing}
    `;
  }

  private _pressContainerButton(
    ent: HassEntity | undefined,
    actionKey: string,
    requiresArm?: 'recreate' | 'kill',
  ): void {
    if (!this.hass || !ent) return;
    const raw = String(ent.state ?? '').toLowerCase();
    const isButton = ent.entity_id.startsWith('button.');
    if (raw === 'unavailable' || (!isButton && raw === 'unknown')) return;

    if (requiresArm) {
      if (this._armedContainerAction !== requiresArm) {
        triggerHaptic('light');
        this._armedContainerAction = requiresArm;
        if (this._armedContainerTimer !== null) {
          window.clearTimeout(this._armedContainerTimer);
        }
        this._armedContainerTimer = window.setTimeout(() => {
          this._armedContainerAction = null;
          this._armedContainerTimer = null;
        }, 3500);
        return;
      }
      if (this._armedContainerTimer !== null) {
        window.clearTimeout(this._armedContainerTimer);
        this._armedContainerTimer = null;
      }
      this._armedContainerAction = null;
    }

    triggerHaptic('selection');
    this._busyContainerAction = actionKey;
    if (this._busyContainerTimer !== null) {
      window.clearTimeout(this._busyContainerTimer);
    }
    this._busyContainerTimer = window.setTimeout(() => {
      this._busyContainerAction = null;
      this._busyContainerTimer = null;
    }, 900);

    const domain = ent.entity_id.split('.')[0] || 'button';
    if (domain === 'switch') {
      this.hass.callService('switch', 'turn_off', { entity_id: ent.entity_id });
    } else {
      this.hass.callService(domain, 'press', { entity_id: ent.entity_id });
    }
  }

  private _copyContainerImage(text: string): void {
    if (!text) return;
    const finishCopy = () => {
      triggerHaptic('light');
      this._copiedImage = true;
      if (this._copiedImageTimer !== null) {
        window.clearTimeout(this._copiedImageTimer);
      }
      this._copiedImageTimer = window.setTimeout(() => {
        this._copiedImage = false;
        this._copiedImageTimer = null;
      }, 2000);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(finishCopy).catch(() => {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        } catch {
          // ignore fallback error
        }
        finishCopy();
      });
    } else {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        // ignore fallback error
      }
      finishCopy();
    }
  }

  private _renderContainerHeroIcon(iconName?: string) {
    const resolved =
      iconName ||
      this._config?.icon_active ||
      this._config?.icon ||
      String(this._entity?.attributes.icon ?? '');
    if (resolved && typeof customElements !== 'undefined' && customElements.get('ha-icon')) {
      return html`<ha-icon .icon=${resolved}></ha-icon>`;
    }
    if (
      this._config?.use_entity_icon &&
      this._entity &&
      typeof customElements !== 'undefined' &&
      customElements.get('ha-state-icon')
    ) {
      return html`<ha-state-icon .hass=${this.hass} .stateObj=${this._entity}></ha-state-icon>`;
    }
    const hint = `${resolved} ${this._entity?.entity_id ?? ''}`.toLowerCase();
    if (hint.includes('home-assistant') || hint.includes('home_assistant') || hint.includes('hass')) {
      return html`
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2.4 2.6 11.4a.8.8 0 0 0 .55 1.38H5v7.42c0 .66.54 1.2 1.2 1.2h4.2v-5.3l-2.3-2.3a1.55 1.55 0 1 1 1.06-1.06L11.2 14.8v-4.95a1.55 1.55 0 1 1 1.6 0v3.5l2.15-2.15a1.55 1.55 0 1 1 1.06 1.06L12.8 15.5v5.9h5a1.2 1.2 0 0 0 1.2-1.2v-7.42h1.85a.8.8 0 0 0 .55-1.38L12 2.4Z"
          />
        </svg>
      `;
    }
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M21.81 10.25c-.06-.04-.56-.43-1.64-.43-.28 0-.56.03-.84.08-.21-1.4-1.38-2.11-1.43-2.14l-.28-.17-.18.27c-.24.36-.41.77-.51 1.2-.22.92-.09 1.79.35 2.53-.51.29-1.33.36-1.5.37H2.27l-.07.38c-.17.99-.12 2 .27 2.95.67 1.63 1.7 2.86 3.07 3.66 1.37.8 3.04 1.15 4.86 1.04 2.18-.13 4.2-.88 5.83-2.17 1.22-.97 2.2-2.25 2.84-3.71h.25c1.56 0 2.52-.62 3.06-1.15.35-.35.62-.76.8-1.22l.11-.29-.38-.2Zm-16.25.57h1.95V8.93H5.56v1.89Zm2.52 0h1.95V8.93H8.08v1.89Zm2.53 0h1.95V8.93h-1.95v1.89Zm2.53 0h1.95V8.93h-1.95v1.89Zm-2.53-2.46h1.95V6.47h-1.95v1.89ZM8.08 8.36h1.95V6.47H8.08v1.89Zm5.06 0h1.95V6.47h-1.95v1.89ZM10.61 5.9h1.95V4h-1.95v1.9Zm-5.05 9.1c-.45 0-.81.36-.81.81 0 .44.36.8.81.8s.8-.36.8-.8c0-.45-.36-.81-.8-.81Z"
        />
      </svg>
    `;
  }

  private _formatContainerTimestamp(ent: HassEntity | undefined): string {
    if (!ent) return '—';
    const raw = String(ent.state ?? '').trim();
    const low = raw.toLowerCase();
    if (!raw || low === 'unavailable' || low === 'unknown') return 'Offline';
    const rel = formatRelativeTimestamp(raw, this.hass);
    return rel ?? raw;
  }

  private _formatContainerNumber(raw: string | undefined, decimals = 1): number | null {
    if (!raw) return null;
    const cleaned = raw.replace(/,/g, '').trim();
    const n = Number(cleaned);
    if (!Number.isFinite(n)) return null;
    return Number(n.toFixed(decimals));
  }

  private _renderContainerPopup(icon?: string) {
    const c = this._discoverContainerDevice();
    const isIt = String(this.hass?.language ?? '').toLowerCase().startsWith('it');
    const containerName = resolveEntityName(
      this.hass,
      this._entity,
      this._config?.name,
      this._config?.entity,
    );

    const rawStatus = String(
      c.status?.state ?? (c.powerSwitch?.state === 'on' ? 'running' : 'stopped'),
    ).trim();
    const statusLow = rawStatus.toLowerCase();
    const isRunning = statusLow === 'running';
    const isPaused = statusLow === 'paused';
    const isError =
      statusLow === 'dead' || statusLow === 'error' || statusLow === 'restarting';
    const isUnavailable = statusLow === 'unavailable' || statusLow === 'unknown' || !rawStatus;

    const statusTone = isUnavailable
      ? 'stopped'
      : isError
        ? 'error'
        : isPaused
          ? 'paused'
          : isRunning
            ? 'running'
            : 'stopped';

    const statusText = isUnavailable
      ? 'Offline'
      : isRunning
        ? isIt
          ? 'In esecuzione'
          : 'Running'
        : isPaused
          ? isIt
            ? 'In pausa'
            : 'Paused'
          : statusLow === 'exited' || statusLow === 'stopped' || statusLow === 'off'
            ? isIt
              ? 'Fermo'
              : 'Stopped'
            : rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1);

    const startedRel = c.started ? this._formatContainerTimestamp(c.started) : '';
    const startedValid = Boolean(startedRel && startedRel !== '—' && startedRel !== 'Offline');
    const stoppedRelRaw =
      !isRunning && !isPaused && !isUnavailable && c.status?.last_changed
        ? formatRelativeTimestamp(c.status.last_changed, this.hass)
        : null;
    const syntheticStatusLine = isRunning
      ? startedValid
        ? `${statusText} · ${isIt ? 'Avviato' : 'Started'} ${startedRel}`
        : statusText
      : !isPaused && !isUnavailable && stoppedRelRaw
        ? isIt
          ? `${statusText} · Arrestato ${stoppedRelRaw}`
          : `${statusText} · ${stoppedRelRaw}`
        : statusText;

    const updateOn = Boolean(
      c.allUpdate?.some((e) => e.state === 'on') || c.update?.state === 'on',
    );
    const versionStr = String(
      c.update?.attributes.installed_version ?? c.imageVersion?.state ?? '',
    ).trim();
    const latestStr = String(c.update?.attributes.latest_version ?? '').trim();
    const versionValid =
      Boolean(versionStr) &&
      versionStr.toLowerCase() !== 'unknown' &&
      versionStr.toLowerCase() !== 'unavailable';

    const oomOn = Boolean(c.allOom?.some((e) => e.state === 'on') || c.oom?.state === 'on');

    const sumMetric = (
      list: HassEntity[] | undefined,
      single: HassEntity | undefined,
      decimals = 1,
    ): number | null => {
      if ((list?.length ?? 0) > 1) {
        let total = 0;
        let count = 0;
        for (const item of list!) {
          const val = this._formatContainerNumber(item.state, 3);
          if (val !== null) {
            total += val;
            count++;
          }
        }
        return count > 0 ? Number(total.toFixed(decimals)) : null;
      }
      return this._formatContainerNumber(single?.state, decimals);
    };

    // CPU & RAM percentages + GB/MB subtext (supports single container and multi-container stacks)
    const rawCpuNum = sumMetric(c.allCpuPct, c.cpuPct, 1);
    const cpuNum =
      rawCpuNum !== null ? Number(Math.max(0, Math.min(100, rawCpuNum)).toFixed(1)) : null;
    const cpuPctClamped = cpuNum !== null ? cpuNum : 0;

    const memUsedNum = sumMetric(c.allMemUsed, c.memUsed, 1);
    let memLimitNum = this._formatContainerNumber(c.memLimit?.state, 1);
    if ((c.allMemLimit?.length ?? 0) > 1) {
      let maxLim = -Infinity;
      for (const item of c.allMemLimit!) {
        const val = this._formatContainerNumber(item.state, 1);
        if (val !== null && val > maxLim) maxLim = val;
      }
      if (Number.isFinite(maxLim) && maxLim > -Infinity) memLimitNum = maxLim;
    }

    let memPctNum =
      (c.allMemUsed?.length ?? 0) > 1 &&
      memUsedNum !== null &&
      memLimitNum !== null &&
      memLimitNum > 0
        ? Number(((memUsedNum / memLimitNum) * 100).toFixed(1))
        : this._formatContainerNumber(c.memPct?.state, 1);
    if (memPctNum === null && memUsedNum !== null && memLimitNum !== null && memLimitNum > 0) {
      memPctNum = Number(((memUsedNum / memLimitNum) * 100).toFixed(1));
    }
    const memPctClamped = memPctNum !== null ? Math.max(0, Math.min(100, memPctNum)) : 0;

    const rawMemUnit = String(
      c.memUsed?.attributes.unit_of_measurement ??
        c.memLimit?.attributes.unit_of_measurement ??
        'MB',
    ).trim();
    const useGb =
      (rawMemUnit.toUpperCase() === 'MB' || rawMemUnit.toUpperCase() === 'MIB') &&
      ((memLimitNum ?? 0) >= 1024 || (memUsedNum ?? 0) >= 1024);
    const fmtMemVal = (n: number) => (useGb ? (n / 1024).toFixed(1) : n.toFixed(n >= 100 ? 0 : 1));
    const displayMemUnit = useGb ? 'GB' : rawMemUnit;
    const memSubtext =
      memUsedNum !== null && memLimitNum !== null
        ? `${fmtMemVal(memUsedNum)} / ${fmtMemVal(memLimitNum)} ${displayMemUnit}`
        : memUsedNum !== null
          ? `${fmtMemVal(memUsedNum)} ${displayMemUnit}`
          : '';

    const getRingTone = (pct: number, hasVal: boolean, forceError = false) => {
      if (isUnavailable || !hasVal || (!isRunning && !isPaused && pct === 0)) return 'muted';
      if (forceError || pct >= 85) return 'error';
      if (pct >= 60) return 'warn';
      return 'normal';
    };
    const cpuTone = getRingTone(cpuPctClamped, cpuNum !== null);
    const memTone = getRingTone(memPctClamped, memPctNum !== null || memUsedNum !== null, oomOn);

    const semiCirc = Math.PI * 40;
    const semiOffset = (pct: number) => (semiCirc * (1 - pct / 100)).toFixed(2);

    // Actions resolution
    const btnAvail = (b?: HassEntity) =>
      Boolean(b && b.state !== 'unavailable' && (b.entity_id.startsWith('button.') || b.state !== 'unknown'));
    const isStoppedState = !isRunning && !isPaused;
    const showStart = isStoppedState && btnAvail(c.powerSwitch);
    const startOrRestartDisabled = isUnavailable || (showStart ? false : !btnAvail(c.btnRestart));

    const useResume = isPaused || (!btnAvail(c.btnPause) && btnAvail(c.btnResume));
    const pauseResumeEnt = useResume ? c.btnResume ?? c.btnPause : c.btnPause ?? c.btnResume;
    const pauseResumeDisabled = isUnavailable || !btnAvail(pauseResumeEnt);

    const recreateDisabled = isUnavailable || !btnAvail(c.btnRecreate);
    const stopKillEnt = btnAvail(c.btnKill) ? c.btnKill : c.powerSwitch;
    const stopKillDisabled =
      isUnavailable ||
      !stopKillEnt ||
      (stopKillEnt.entity_id.startsWith('switch.')
        ? stopKillEnt.state !== 'on'
        : !btnAvail(stopKillEnt));

    const imageStr = String(c.image?.state ?? '').trim();
    const restartSum = sumMetric(c.allRestartCount, c.restartCount, 0);
    const restartNum = restartSum !== null ? restartSum : Number(c.restartCount?.state ?? NaN);
    const restartHigh = Number.isFinite(restartNum) && restartNum > 0;
    const restartDisplay = Number.isFinite(restartNum)
      ? String(restartNum)
      : String(c.restartCount?.state ?? '0');
    const dockerEventRaw = String(c.dockerEvent?.state ?? '').trim();
    const showDockerEvent =
      Boolean(c.dockerEvent) &&
      dockerEventRaw !== '' &&
      dockerEventRaw.toLowerCase() !== 'unknown' &&
      dockerEventRaw.toLowerCase() !== 'unavailable';

    const usedInStructured = new Set<string>(
      [
        c.powerSwitch?.entity_id,
        c.status?.entity_id,
        c.image?.entity_id,
        c.imageVersion?.entity_id,
        c.imageCreated?.entity_id,
        c.started?.entity_id,
        c.restartCount?.entity_id,
        c.cpuPct?.entity_id,
        c.memPct?.entity_id,
        c.memUsed?.entity_id,
        c.memLimit?.entity_id,
        c.oom?.entity_id,
        c.update?.entity_id,
        c.dockerEvent?.entity_id,
        c.btnRestart?.entity_id,
        c.btnPause?.entity_id,
        c.btnResume?.entity_id,
        c.btnRecreate?.entity_id,
        c.btnKill?.entity_id,
      ].filter(Boolean) as string[],
    );

    const extraRows = (this._config?.extra_entities ?? [])
      .map((id) => this.hass?.states[id])
      .filter((st): st is HassEntity => Boolean(st && !usedInStructured.has(st.entity_id)));

    const footerMetaSegments = [
      c.imageCreated
        ? html`<span class="c-footer-seg"
            >${isIt ? 'Immagine creata' : 'Image created'}
            ${this._formatContainerTimestamp(c.imageCreated)}</span
          >`
        : null,
      c.restartCount
        ? html`<span class="c-footer-seg ${restartHigh ? 'is-error-txt' : ''}"
            >${isIt ? 'Riavvii' : 'Restarts'}: ${restartDisplay}</span
          >`
        : null,
      c.oom
        ? html`<span class="c-footer-seg ${oomOn ? 'is-error-txt' : ''}"
            >${oomOn
              ? isIt
                ? 'OOM rilevato'
                : 'OOM detected'
              : isIt
                ? 'Memoria OK'
                : 'Memory OK'}</span
          >`
        : null,
      showDockerEvent ? html`<span class="c-footer-seg">${dockerEventRaw}</span>` : null,
      ...extraRows.map(
        (ext) => html`
          <button
            type="button"
            class="c-footer-extra-btn"
            @click=${() => this._openEntityMoreInfo(ext.entity_id)}
          >
            ${this._cleanSiblingLabel(ext)}: ${ext.state}${ext.attributes.unit_of_measurement ?? ''}
          </button>
        `,
      ),
    ].filter((s): s is NonNullable<typeof s> => Boolean(s));

    return html`
      <div class="container-popup">
        <!-- 1. Find My Device Style Radar Hero (Cookie-12 Scalloped Rings) -->
        <div class="c-hero">
          <button
            type="button"
            class="c-radar-stage is-${statusTone}"
            aria-label=${`${containerName}: ${syntheticStatusLine}`}
            @click=${() =>
              (c.status ?? c.powerSwitch) &&
              this._openEntityMoreInfo((c.status ?? c.powerSwitch)!.entity_id)}
          >
            <svg class="c-radar-outer-svg" viewBox="0 0 136 136" aria-hidden="true">
              <path
                class="c-radar-outer-path"
                d=${COOKIE_OUTER_PATH}
                fill="none"
                stroke-width="2.5"
              />
            </svg>

            <svg class="c-radar-wave-svg" viewBox="0 0 136 136" aria-hidden="true">
              <path
                class="c-radar-wave-path"
                d=${COOKIE_OUTER_PATH}
                fill="none"
                stroke-width="2.5"
              />
            </svg>

            <div class="c-radar-core-wrap">
              <svg class="c-radar-core-svg" viewBox="0 0 68 68" aria-hidden="true">
                <path class="c-radar-core-path" d=${COOKIE_INNER_PATH} />
              </svg>
              <div class="c-radar-icon" aria-hidden="true">
                ${this._renderContainerHeroIcon(icon)}
              </div>
            </div>
          </button>

          <div class="c-hero-text">
            <h2 class="c-hero-title">${containerName}</h2>
            <p class="c-hero-subtitle">${syntheticStatusLine}</p>
          </div>
        </div>

        <!-- 2. Continuous 360° Load-Colored Telemetry Rings (CPU & RAM) -->
        ${c.cpuPct || c.memPct || c.memUsed
          ? html`
              <div class="c-rings-row">
                ${c.cpuPct
                  ? html`
                      <button
                        type="button"
                        class="c-ring-widget is-${cpuTone}"
                        @click=${() => c.cpuPct && this._openEntityMoreInfo(c.cpuPct.entity_id)}
                      >
                        <div class="c-semi-wrap">
                          <svg class="c-semi-svg" viewBox="0 0 100 60" aria-hidden="true">
                            <path
                              class="c-ring-track"
                              d="M 10 52 A 40 40 0 0 1 90 52"
                              fill="none"
                              stroke-width="6"
                              stroke-linecap="round"
                            />
                            <path
                              class="c-ring-arc ${cpuPctClamped <= 0 ? 'is-empty' : ''}"
                              d="M 10 52 A 40 40 0 0 1 90 52"
                              fill="none"
                              stroke-width="6"
                              stroke-linecap="round"
                              stroke-dasharray=${semiCirc.toFixed(2)}
                              stroke-dashoffset=${semiOffset(cpuPctClamped)}
                            />
                          </svg>
                          <svg class="c-semi-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M15 9H9v6h6V9Zm-2 4h-2v-2h2v2Zm8-2V9h-2V7c0-1.1-.9-2-2-2h-2V3h-2v2h-2V3H9v2H7c-1.1 0-2 .9-2 2v2H3v2h2v2H3v2h2v2c0 1.1.9 2 2 2h2v2h2v-2h2v2h2v-2h2c1.1 0 2-.9 2-2v-2h2v-2h-2v-2h2Zm-4 6H7V7h10v10Z"
                            />
                          </svg>
                        </div>
                        <span class="c-ring-label">
                          CPU: ${cpuNum !== null ? `${cpuNum}%` : '—'}
                        </span>
                      </button>
                    `
                  : nothing}

                ${c.memPct || c.memUsed
                  ? html`
                      <button
                        type="button"
                        class="c-ring-widget is-${memTone}"
                        @click=${() => {
                          const target = c.memUsed ?? c.memPct;
                          if (target) this._openEntityMoreInfo(target.entity_id);
                        }}
                      >
                        <div class="c-semi-wrap">
                          <svg class="c-semi-svg" viewBox="0 0 100 60" aria-hidden="true">
                            <path
                              class="c-ring-track"
                              d="M 10 52 A 40 40 0 0 1 90 52"
                              fill="none"
                              stroke-width="6"
                              stroke-linecap="round"
                            />
                            <path
                              class="c-ring-arc ${memPctClamped <= 0 ? 'is-empty' : ''}"
                              d="M 10 52 A 40 40 0 0 1 90 52"
                              fill="none"
                              stroke-width="6"
                              stroke-linecap="round"
                              stroke-dasharray=${semiCirc.toFixed(2)}
                              stroke-dashoffset=${semiOffset(memPctClamped)}
                            />
                          </svg>
                          <svg class="c-semi-icon" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M2 7c0-1.1.9-2 2-2h16c1.1 0 2 .9 2 2v8c0 1.1-.9 2-2 2h-1v2h-2v-2h-3v2h-2v-2H8v2H6v-2H4c-1.1 0-2-.9-2-2V7Zm2 0v8h16V7H4Zm2 2h3v4H6V9Zm4.5 0h3v4h-3V9ZM15 9h3v4h-3V9Z"
                            />
                          </svg>
                        </div>
                        <span class="c-ring-label">
                          RAM:
                          ${memPctNum !== null
                            ? `${memPctNum}%`
                            : memUsedNum !== null
                              ? `${fmtMemVal(memUsedNum)} ${displayMemUnit}`
                              : '—'}
                        </span>
                        ${memSubtext
                          ? html`<span class="c-ring-sublabel">${memSubtext}</span>`
                          : nothing}
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        <!-- 3. Pixel Buds Compact Oval Action Buttons (4-slot Horizontal Dock) -->
        ${c.powerSwitch || c.btnRestart || c.btnPause || c.btnResume || c.btnRecreate || c.btnKill
          ? html`
              <div class="c-action-dock">
                ${c.powerSwitch || c.btnRestart
                  ? html`
                      <button
                        type="button"
                        class="c-act-item ${this._busyContainerAction === 'restart' ? 'is-busy' : ''}"
                        ?disabled=${startOrRestartDisabled}
                        @click=${() =>
                          showStart
                            ? c.powerSwitch && this._togglePowerEntity(c.powerSwitch)
                            : this._pressContainerButton(c.btnRestart, 'restart')}
                      >
                        <span class="c-act-pill is-primary">
                          ${showStart
                            ? html`
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path fill="currentColor" d="M8 5v14l11-7-11-7Z" />
                                </svg>
                              `
                            : html`
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    fill="currentColor"
                                    d="M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35Z"
                                  />
                                </svg>
                              `}
                        </span>
                        <span class="c-act-label">
                          ${showStart
                            ? isIt
                              ? 'Avvia'
                              : 'Start'
                            : isIt
                              ? 'Riavvia'
                              : 'Restart'}
                        </span>
                      </button>
                    `
                  : nothing}

                ${c.btnPause || c.btnResume
                  ? html`
                      <button
                        type="button"
                        class="c-act-item ${this._busyContainerAction === 'pause_resume' ? 'is-busy' : ''}"
                        ?disabled=${pauseResumeDisabled}
                        @click=${() => this._pressContainerButton(pauseResumeEnt, 'pause_resume')}
                      >
                        <span class="c-act-pill is-secondary">
                          ${useResume
                            ? html`
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    fill="currentColor"
                                    d="M6 19h4V5H6v14Zm6-14v14l9-7-9-7Z"
                                  />
                                </svg>
                              `
                            : html`
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path fill="currentColor" d="M6 19h4V5H6v14Zm8-14v14h4V5h-4Z" />
                                </svg>
                              `}
                        </span>
                        <span class="c-act-label">
                          ${useResume
                            ? isIt
                              ? 'Riprendi'
                              : 'Resume'
                            : isIt
                              ? 'Pausa'
                              : 'Pause'}
                        </span>
                      </button>
                    `
                  : nothing}

                ${c.btnRecreate
                  ? html`
                      <button
                        type="button"
                        class="c-act-item ${this._armedContainerAction === 'recreate' ? 'is-armed' : ''} ${this._busyContainerAction === 'recreate' ? 'is-busy' : ''}"
                        ?disabled=${recreateDisabled}
                        @click=${() =>
                          this._pressContainerButton(c.btnRecreate, 'recreate', 'recreate')}
                      >
                        <span class="c-act-pill is-tertiary">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="m19 9 1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9Zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5Z"
                            />
                          </svg>
                        </span>
                        <span class="c-act-label">
                          ${this._armedContainerAction === 'recreate'
                            ? isIt
                              ? 'Conferma?'
                              : 'Confirm?'
                            : isIt
                              ? 'Ricrea'
                              : 'Recreate'}
                        </span>
                      </button>
                    `
                  : nothing}

                ${c.btnKill || c.powerSwitch
                  ? html`
                      <button
                        type="button"
                        class="c-act-item ${this._armedContainerAction === 'kill' ? 'is-armed' : ''} ${this._busyContainerAction === 'kill' ? 'is-busy' : ''}"
                        ?disabled=${stopKillDisabled}
                        @click=${() => this._pressContainerButton(stopKillEnt, 'kill', 'kill')}
                      >
                        <span class="c-act-pill is-danger">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="currentColor" d="M7 7h10v10H7V7Z" />
                          </svg>
                        </span>
                        <span class="c-act-label">
                          ${this._armedContainerAction === 'kill'
                            ? isIt
                              ? 'Conferma?'
                              : 'Confirm?'
                            : isIt
                              ? 'Arresta'
                              : 'Stop'}
                        </span>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        <!-- 4. Lightweight Assist Chip (Version / Update) & Minimal Typographic Footer -->
        ${c.update || versionValid
          ? html`
              <div class="c-assist-wrap">
                <button
                  type="button"
                  class="c-assist-chip ${updateOn ? 'is-update-available' : ''}"
                  @click=${() => {
                    const target = c.update ?? c.imageVersion;
                    if (target) this._openEntityMoreInfo(target.entity_id);
                  }}
                >
                  ${updateOn
                    ? html`
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M11 19V7.83l-4.59 4.58L5 11l7-7 7 7-1.41 1.41L13 7.83V19h-2Z"
                          />
                        </svg>
                      `
                    : html`
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17Z"
                          />
                        </svg>
                      `}
                  <span>
                    ${updateOn
                      ? latestStr
                        ? `${isIt ? 'Aggiornamento disponibile' : 'Update available'} · ${latestStr}`
                        : isIt
                          ? 'Aggiornamento disponibile'
                          : 'Update available'
                      : versionValid
                        ? `${versionStr} · ${isIt ? 'Aggiornata' : 'Up-to-date'}`
                        : isIt
                          ? 'Aggiornata'
                          : 'Up-to-date'}
                  </span>
                </button>
              </div>
            `
          : nothing}

        ${imageStr || footerMetaSegments.length > 0
          ? html`
              <footer class="c-footer">
                ${imageStr
                  ? html`
                      <button
                        type="button"
                        class="c-footer-img-btn ${this._copiedImage ? 'is-copied' : ''}"
                        title=${isIt ? 'Tocca per copiare immagine' : 'Tap to copy image'}
                        @click=${() => this._copyContainerImage(imageStr)}
                      >
                        ${this._copiedImage
                          ? html`
                              <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path
                                  fill="currentColor"
                                  d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17Z"
                                />
                              </svg>
                              <span>${isIt ? 'Copiato negli appunti' : 'Copied to clipboard'}</span>
                            `
                          : html`
                              <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path
                                  fill="currentColor"
                                  d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z"
                                />
                              </svg>
                              <span class="c-footer-img-text">${imageStr}</span>
                            `}
                      </button>
                    `
                  : nothing}
                ${footerMetaSegments.length > 0
                  ? html`
                      <div class="c-footer-meta">
                        ${footerMetaSegments.map(
                          (seg, i) =>
                            html`${i > 0
                              ? html`<span class="c-footer-dot" aria-hidden="true">·</span>`
                              : nothing}${seg}`,
                        )}
                      </div>
                    `
                  : nothing}
              </footer>
            `
          : nothing}
      </div>
    `;
  }

  private _renderSelectorPopup() {
    const entity = this._entity;
    const rawOptions = entity?.attributes.options;
    const options = Array.isArray(rawOptions) ? rawOptions.map(String) : [];
    const current = entity?.state ?? '';

    if (options.length === 0) {
      return html`
        <div class="selector-empty">
          Nessuna opzione disponibile per questa entità. Collega un <code>input_select</code> o
          <code>select</code>.
        </div>
      `;
    }

    return html`
      <m3e-option-selector
        variant="standard"
        .headless=${true}
        ariaLabel="Seleziona opzione"
        .caseInsensitive=${false}
        .options=${options.map((opt) => {
          const optIcon = resolveOptionIcon(this._config?.option_icons, opt);
          return {
            value: opt,
            label: opt,
            icon: optIcon ? html`<ha-icon .icon=${optIcon}></ha-icon>` : nothing,
          };
        })}
        .selectedValue=${current}
        .pendingValue=${this._pendingSelectorOpt ?? ''}
        @m3e-select=${(e: CustomEvent<{ value: string }>) => this._selectOption(e.detail.value)}
      ></m3e-option-selector>
    `;
  }

  private get _entityPictureUrl(): string {
    if (!this._config?.show_entity_picture) return '';
    const ent = this._entity;
    if (!ent) return '';
    const st = String(ent.state ?? '').toLowerCase();
    if (st === 'unavailable' || st === 'unknown') return '';
    if (ent.entity_id.startsWith('media_player.') && (st === 'off' || st === 'idle')) {
      return '';
    }
    return String(
      ent.attributes.entity_picture_local || ent.attributes.entity_picture || '',
    ).trim();
  }

  protected updated(): void {
    const subTpl = this._config?.subtitle_template?.trim() ?? '';
    this._subtitleTpl.sync(this.hass, subTpl ? new Map([['subtitle', subTpl]]) : new Map());

    // Close selector popup only once HA confirms the selected option
    if (this._pendingSelectorOpt !== null) {
      const current = String(this._entity?.state ?? '');
      if (current === this._pendingSelectorOpt) {
        if (this._pendingSelectorTimer !== null) {
          window.clearTimeout(this._pendingSelectorTimer);
          this._pendingSelectorTimer = null;
        }
        this._pendingSelectorOpt = null;
        if (this._popupOpen) {
          window.setTimeout(() => this.closePopup(), 120);
        }
      }
    }

    // Close climate option sheet once HA confirms the new mode/preset/fan/swing
    if (this._pendingClimateOpt !== null && this._activeSheet) {
      const ent = this._entity;
      const current =
        this._activeSheet === 'mode'
          ? String(ent?.state ?? '')
          : this._activeSheet === 'preset'
            ? String(ent?.attributes.preset_mode ?? '')
            : this._activeSheet === 'fan'
              ? String(ent?.attributes.fan_mode ?? '')
              : String(ent?.attributes.swing_mode ?? '');
      if (current.toLowerCase() === this._pendingClimateOpt.toLowerCase()) {
        this._clearPendingClimateOpt();
        window.setTimeout(() => this._closeActiveSheet(), 120);
      }
    }

    const art = this._entityPictureUrl;
    if (art !== this._lastArtUrl) {
      this._lastArtUrl = art;
      if (art) {
        void extractArtworkPalette(art).then((pal) => {
          if (this._lastArtUrl === art) {
            this._artPalette = pal;
          }
        });
      } else {
        this._artPalette = null;
      }
    }

    if (!this._volDragging && this._volPct !== null && this._mediaEntity) {
      if (this._mediaEntity.attributes.volume_level !== this._volBaseline) {
        if (this._volPendingTimer !== null) {
          window.clearTimeout(this._volPendingTimer);
          this._volPendingTimer = null;
        }
        this._volPct = null;
      }
    }
    if (!this._numDragging && this._numVal !== null && this._entity) {
      if (this._entity.state !== this._numBaseline) {
        if (this._numPendingTimer !== null) {
          window.clearTimeout(this._numPendingTimer);
          this._numPendingTimer = null;
        }
        this._numVal = null;
      }
    }

    // Trigger directional M3 Expressive WAAPI number-change animation on Counter & Input Number popups
    const popupType = this._resolvedPopupType;
    if (this._popupOpen && (popupType === 'counter' || popupType === 'input_number')) {
      const currentRaw =
        popupType === 'input_number' && this._numVal !== null
          ? String(this._numVal)
          : String(this._entity?.state ?? '');
      if (this._lastAnimatedNumVal !== null && currentRaw !== this._lastAnimatedNumVal) {
        const prevNum = Number(this._lastAnimatedNumVal);
        const nextNum = Number(currentRaw);
        let dir: 'up' | 'down' | 'reset' = this._pendingNumAnimDir ?? 'up';
        if (!this._pendingNumAnimDir && Number.isFinite(prevNum) && Number.isFinite(nextNum)) {
          dir = nextNum >= prevNum ? 'up' : 'down';
        }
        this._pendingNumAnimDir = null;
        this._animateHeroNumber(popupType, dir, this._numDragging);
      }
      this._lastAnimatedNumVal = currentRaw;
    } else {
      this._lastAnimatedNumVal = null;
      this._pendingNumAnimDir = null;
    }
  }

  private _animateHeroNumber(
    popupType: 'counter' | 'input_number',
    dir: 'up' | 'down' | 'reset',
    subtle: boolean,
  ): void {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const selector = popupType === 'counter' ? '.counter-hero-value' : '.num-hero-value';
    const el = this.renderRoot.querySelector<HTMLElement>(selector);
    if (!el || typeof el.animate !== 'function') return;

    const keyframes: Keyframe[] =
      dir === 'reset'
        ? [
            { transform: 'scale(0.84)', opacity: 0.45 },
            { transform: 'scale(1.05)', opacity: 1, offset: 0.65 },
            { transform: 'scale(1)', opacity: 1 },
          ]
        : subtle
          ? [
              { transform: `translateY(${dir === 'up' ? 5 : -5}px) scale(0.97)`, opacity: 0.78 },
              { transform: 'translateY(0) scale(1)', opacity: 1 },
            ]
          : [
              { transform: `translateY(${dir === 'up' ? 14 : -14}px) scale(0.92)`, opacity: 0.35 },
              { transform: 'translateY(0) scale(1)', opacity: 1 },
            ];

    el.animate(keyframes, {
      duration: subtle ? 160 : dir === 'reset' ? 320 : 280,
      easing: 'cubic-bezier(0.05, 0.7, 0.1, 1.0)',
    });
  }

  /* =========================================================================
     MAIN RENDER
     ========================================================================= */
  protected render() {
    if (!this._config) return nothing;
    const entity = this._entity;
    const name = resolveEntityName(this.hass, entity, this._config.name, this._config.entity);
    const isActive = this._isActive;
    // Only use custom icon if explicitly configured in settings; otherwise standard Google Home SVG
    const fallbackSingleIcon = this._config.icon?.trim() || undefined;
    const icon = isActive
      ? this._config.icon_active?.trim() || fallbackSingleIcon
      : this._config.icon_inactive?.trim() || this._config.icon_active?.trim() || fallbackSingleIcon;
    const popupType = this._resolvedPopupType;
    const hasAffordance =
      this._config.tap_action === 'navigate' ||
      this._config.tap_action === 'more-info' ||
      (this._config.tap_action !== 'toggle' &&
        this._config.tap_action !== 'none' &&
        this._config.popup_type !== 'none');

    const styleClass = `style-${normalizeCardStyle(this._config.card_style)}`;
    const lastChanged =
      this._popupOpen || this._popupRendered
        ? formatLastChanged(this._statusEntity?.last_changed)
        : null;

    const features = this._config.features ?? [];
    const hasFeatures = features.length > 0;
    const featuresPos = this._config.features_position ?? 'bottom';
    const hideState = Boolean(this._config.hide_state);
    const hasSubtitleTemplate = Boolean(this._config.subtitle_template?.trim());
    const renderedSubTpl = hasSubtitleTemplate ? this._subtitleTpl.getResult('subtitle') : null;
    const stateContentVal = !hideState
      ? resolveStateContent(this.hass, entity, this._config.state_content, this._stateLabel)
      : null;
    const displaySubtitle = hideState
      ? ''
      : hasSubtitleTemplate
        ? (renderedSubTpl ?? '')
        : (stateContentVal ?? this._stateLabel);

    const artUrl = this._entityPictureUrl;
    const hasArt = Boolean(artUrl);
    const isDark = this.hass?.themes?.darkMode !== false;
    const artStyle =
      hasArt && this._artPalette
        ? `--art-bg: ${isDark ? this._artPalette.containerDark : this._artPalette.containerLight}; --art-fg: ${isDark ? this._artPalette.onContainerDark : this._artPalette.onContainerLight};`
        : '';
    const alertActive = isAlertActive(this.hass, this._config.entity, this._config.alert);
    const alertClasses = getAlertClasses(alertActive, this._config.alert);
    const showChevron = hasAffordance && this._config.show_chevron !== false;

    const primaryContent = html`
      ${popupType === 'power_strip'
        ? this._renderPowerStripPopup()
        : popupType === 'container'
          ? this._renderContainerPopup(icon)
          : popupType === 'counter'
            ? this._renderCounterPopup()
            : popupType === 'input_number'
              ? this._renderInputNumberPopup()
              : popupType === 'input_datetime'
                ? this._renderInputDatetimePopup()
                : popupType === 'selector'
                  ? this._renderSelectorPopup()
                  : popupType === 'lock'
                    ? html`
                        <m3e-lock-popup
                          .hass=${this.hass}
                          .entityId=${this._config?.entity}
                          .doorSensorEntity=${this._config?.door_sensor_entity}
                        ></m3e-lock-popup>
                      `
                    : popupType === 'custom' && this._hasCustomPopupModules()
                      ? html`
                          <m3e-custom-popup
                            .hass=${this.hass}
                            .entityId=${this._config?.entity}
                            .config=${this._config?.custom_popup}
                            @m3e-open-selector=${(e: CustomEvent<RemoteSelectorRequest>) =>
                              this._openRemoteSelectorSheet(e.detail)}
                            @hass-more-info=${(e: CustomEvent<{ entityId?: string }>) => {
                              if (e.detail?.entityId) {
                                e.stopPropagation();
                                this._openEntityMoreInfo(e.detail.entityId);
                              }
                            }}
                          ></m3e-custom-popup>
                          ${this._config?.show_device_selectors ?? this._config?.auto_device_selectors
                            ? html`
                                <m3e-device-selectors
                                  .hass=${this.hass}
                                  .entityId=${this._config?.entity}
                                  .excludeIds=${[
                                    this._config?.custom_popup?.single_selector_entity,
                                    ...(this._config?.custom_popup?.selectors ?? []).map(
                                      (s) => s.entity,
                                    ),
                                  ].filter((id): id is string => Boolean(id))}
                                  @m3e-open-selector=${(e: CustomEvent<RemoteSelectorRequest>) => {
                                    e.preventDefault();
                                    this._openRemoteSelectorSheet(e.detail);
                                  }}
                                ></m3e-device-selectors>
                              `
                            : nothing}
                        `
                      : popupType === 'sensor' || popupType === 'custom'
                        ? html`
                            ${this._renderSensorPopup(icon)}
                            ${this._config?.show_device_selectors ?? this._config?.auto_device_selectors
                              ? html`
                                  <m3e-device-selectors
                                    .hass=${this.hass}
                                    .entityId=${this._config?.entity}
                                    @m3e-open-selector=${(e: CustomEvent<RemoteSelectorRequest>) => {
                                      e.preventDefault();
                                      this._openRemoteSelectorSheet(e.detail);
                                    }}
                                  ></m3e-device-selectors>
                                `
                              : nothing}
                          `
                        : popupType === 'update'
                          ? this._renderUpdatePopup(icon)
                          : popupType === 'climate'
                            ? this._renderClimatePopup()
                            : popupType === 'remote'
                              ? this._renderRemotePopup()
                              : this._renderMediaPopup()}
    `;

    if (this.embeddedPopup) {
      return html`
        <div class="status-dialog-primary">${primaryContent}</div>
        ${this._renderClimateSheetOverlay()}
        ${this._renderRemoteSheetOverlay()}
        ${this._renderMediaRemoteOverlay()}
        ${this._renderSocketPaneOverlay()}
      `;
    }

    const isArming = Boolean(
      this._config?.entity?.startsWith('alarm_control_panel.') && entity?.state === 'arming',
    );

    return html`
      ${this.popupOnly
        ? nothing
        : html`
            <ha-card
              class="status-tile ${styleClass} ${isActive || isArming ? 'is-active' : 'is-inactive'} ${isArming ? 'is-arming' : ''} ${alertClasses} ${this._pressed ? 'is-pressed' : ''} ${this._isUnavailable ? 'is-unavailable' : ''} ${hasFeatures ? `has-features features-${featuresPos}` : ''} ${hasArt ? 'has-entity-picture' : ''}"
              style=${artStyle}
              role="button"
              tabindex="0"
              aria-label="${name}${displaySubtitle ? `, ${displaySubtitle}` : ''}"
              @pointerdown=${this._onTilePointerDown}
              @pointerup=${this._onTilePointerUp}
              @pointerleave=${this._onTilePointerCancel}
              @pointercancel=${this._onTilePointerCancel}
              @click=${this._onTileClick}
              @contextmenu=${(e: MouseEvent) => {
                e.preventDefault();
                this._handleHoldAction();
              }}
              @keydown=${(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  this._onTileClick();
                }
              }}
            >
              ${hasArt
                ? html`
                    <div class="entity-picture-backdrop" aria-hidden="true">
                      <img class="entity-picture-img" src=${artUrl} alt="" loading="lazy" />
                    </div>
                  `
                : nothing}
              <div class="state-layer" aria-hidden="true"></div>
              <div class="tile-inner">
                ${hasArt ? nothing : html`<span class="tile-icon">${this._renderEntityIcon(icon)}</span>`}
                <div class="tile-meta">
                  <span class="tile-title">${name}</span>
                  ${displaySubtitle
                    ? html`<span class="tile-subtitle">${displaySubtitle}</span>`
                    : nothing}
                </div>
                ${this._isUnavailable
                  ? html`
                      <span class="offline-badge" aria-hidden="true">
                        <svg viewBox="0 0 24 24">
                          <path
                            fill="currentColor"
                            d="M4.47 21h15.06c1.54 0 2.5-1.67 1.73-3L13.73 4.99c-.77-1.33-2.69-1.33-3.46 0L2.74 18c-.77 1.33.19 3 1.73 3ZM12 14a1 1 0 0 1-1-1v-2a1 1 0 1 1 2 0v2a1 1 0 0 1-1 1Zm1 4h-2v-2h2v2Z"
                          />
                        </svg>
                      </span>
                    `
                  : showChevron
                    ? html`
                        <span class="tile-chevron" aria-hidden="true">
                          <svg viewBox="0 0 24 24">
                            <path
                              fill="currentColor"
                              d="M9.29 6.71a1 1 0 0 0 0 1.41L13.17 12l-3.88 3.88a1 1 0 1 0 1.41 1.41l4.59-4.59a1 1 0 0 0 0-1.41L10.7 6.7a1 1 0 0 0-1.41.01Z"
                            />
                          </svg>
                        </span>
                      `
                    : nothing}
              </div>
              ${hasFeatures
                ? html`
                    <div
                      class="features-wrap"
                      @click=${stopFeatureEventPropagation}
                      @pointerdown=${stopFeatureEventPropagation}
                      @pointerup=${stopFeatureEventPropagation}
                      @contextmenu=${stopFeatureEventPropagation}
                    >
                      <hui-card-features
                        .hass=${this.hass}
                        .context=${{ entity_id: this._config.entity }}
                        .stateObj=${this._entity}
                        .features=${features}
                        .position=${featuresPos}
                      ></hui-card-features>
                    </div>
                  `
                : nothing}
            </ha-card>
          `}

      ${(() => {
        const sensorAdaptive = this._getSensorAdaptiveMode();
        const isWideSelector =
          popupType === 'selector' &&
          Array.isArray(this._entity?.attributes.options) &&
          this._entity!.attributes.options.length >= 7;
        const dialogArchetype: M3EDialogArchetype = this._config?.popup_fullscreen
          ? 'fullscreen'
          : sensorAdaptive === 'auto-2pane' || sensorAdaptive === 'history-2pane'
            ? 'two-pane'
            : sensorAdaptive === 'auto-2col-grid' || isWideSelector
              ? 'wide-grid'
              : 'single';
        const isPowerStrip = popupType === 'power_strip';
        const isContainer = popupType === 'container';
        const isPrimaryToggle = isToggleableBooleanEntity(this._entity, popupType);
        const powerEnt = isPrimaryToggle
          ? undefined
          : popupType === 'climate'
            ? this._entity
            : popupType === 'media'
              ? this._mediaEntity ?? this._entity
              : popupType === 'remote'
                ? (this._config?.remote_entity
                    ? this.hass?.states[this._config.remote_entity]
                    : undefined) ?? this._entity
                : popupType === 'sensor' || popupType === 'custom'
                  ? this._toggleablePowerEntity
                  : undefined;
        const powerStripOutlets = isPowerStrip ? this._getPowerStripEntities() : [];
        const hasHeaderSwitch =
          (!isContainer && Boolean(powerEnt)) || (isPowerStrip && powerStripOutlets.length > 0);
        const powerOn = isPowerStrip
          ? powerStripOutlets.some((o) => o.state === 'on')
          : powerEnt?.state === 'on';
        const closeBtn = html`
          <button
            type="button"
            class="m3e-close-btn"
            @click=${() => this.closePopup()}
            aria-label="Close"
          >
            <svg viewBox="0 0 24 24">
              <path
                fill="currentColor"
                d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41Z"
              />
            </svg>
          </button>
        `;
        return html`
          <m3e-dialog
            .open=${this._popupOpen}
            .originRect=${this._popupOriginRect}
            .archetype=${dialogArchetype}
            .draggable=${popupType === 'selector'}
            .mobileMode=${popupType === 'selector' ? 'sheet' : 'auto'}
            .hasSidePane=${Boolean(
              (this._activeSheet && !this._activeSheetClosing) ||
                (this._remoteSelectorSheet && !this._remoteSheetClosing) ||
                this._inspectedSocketId ||
                (this._mediaRemoteEntityId && !this._mediaRemoteClosing),
            )}
            @m3e-close=${(e: Event) => {
              if (e.target !== e.currentTarget) return;
              this.closePopup();
            }}
            @m3e-closed=${(e: Event) => {
              if (e.target !== e.currentTarget) return;
              if (this._socketPaneToken !== null) {
                clearSubSheet(this._socketPaneToken);
                this._socketPaneToken = null;
              }
              this._clearSheetCloseTimers();
              this._clearPendingOptionTimers();
              this._activeSheetClosing = false;
              this._remoteSheetClosing = false;
              this._mediaRemoteClosing = false;
              this._mediaRemoteEntityId = null;
              this._resetSocketPane();
              this._activeSheet = null;
              this._remoteSelectorSheet = null;
              this._clearContainerTimers();
              this._popupOpen = false;
              this._popupRendered = false;
              const navPath = this._pendingNavPath;
              this._pendingNavPath = null;
              if (navPath && typeof window !== 'undefined') {
                window.history.pushState(null, '', navPath);
                window.dispatchEvent(
                  new CustomEvent('location-changed', { bubbles: true, composed: true }),
                );
              }
            }}
          >
            <div slot="header" style="display: contents;">
              ${isContainer
                ? html`<header class="m3e-dialog-header is-container-header">${closeBtn}</header>`
                : html`
                    <m3e-popup-header
                      .hass=${this.hass}
                      .config=${this._config?.header}
                      .fullscreen=${Boolean(this._config?.popup_fullscreen)}
                      .defaultTitle=${name}
                      .defaultSubtitle=${lastChanged || ''}
                      .entityId=${this._config?.entity}
                      .defaultActions=${(isPowerStrip && hasHeaderSwitch
                        ? [
                            {
                              id: 'toggle_power',
                              shape: 'switch',
                              aria_label: powerOn ? 'Spegni' : 'Accendi',
                              tap_action: { action: 'card-action', card_action: 'toggle_power' },
                            },
                          ]
                        : []) as M3EHeaderActionConfig[]}
                      @m3e-close=${() => this.closePopup()}
                      @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
                        const act = e.detail.action;
                        if (act === 'toggle_power') {
                          if (isPowerStrip) this._togglePowerStripAll(!powerOn);
                          else if (powerEnt) this._togglePowerEntity(powerEnt);
                        } else if (act === 'history') {
                          this._openMoreInfo(
                            popupType === 'media' && this._mediaEntity
                              ? this._mediaEntity.entity_id
                              : this._config!.entity,
                            'history',
                          );
                        }
                      }}
                    ></m3e-popup-header>
                  `}
            </div>

            <div
              slot="primary"
              class="status-dialog-primary ${sensorAdaptive === 'auto-2pane' || sensorAdaptive === 'history-2pane' ? 'is-status-2pane' : ''}"
            >
              ${primaryContent}
            </div>

            ${this._renderClimateSheetOverlay()}
            ${this._renderRemoteSheetOverlay()}
            ${this._renderMediaRemoteOverlay()}
            ${this._renderSocketPaneOverlay()}
          </m3e-dialog>
        `;
      })()}

      ${popupType === 'media' && this._mediaEntity
        ? (() => {
            const mediaPlayerIds = Array.from(
              new Set([
                this._mediaEntity.entity_id,
                ...(this._config?.extra_entities ?? []).filter(
                  (id) => typeof id === 'string' && id.startsWith('media_player.'),
                ),
              ]),
            );
            return html`
              <m3e-media-popup
                .hass=${this.hass}
                .entityId=${this._mediaEntity.entity_id}
                .playerIds=${mediaPlayerIds}
                .hideCastToggle=${mediaPlayerIds.length <= 1}
                .progressStyle=${this._config?.progress_style === 'flat' ? 'flat' : 'wavy'}
                .headerConfig=${this._config?.header}
                .fullscreen=${Boolean(this._config?.popup_fullscreen)}
              ></m3e-media-popup>
            `;
          })()
        : nothing}

      ${popupType === 'plant' && this._config
        ? html`
            <m3e-plant-popup
              .hass=${this.hass}
              .plantConfig=${this._config}
              .titleText=${name}
              .showHistory=${this._config.show_history !== false}
              .headerConfig=${this._config.header}
              .fullscreen=${Boolean(this._config.popup_fullscreen)}
            ></m3e-plant-popup>
          `
        : nothing}

      ${popupType === 'alarm' && this._entity
        ? (() => {
            const alarmIds = Array.from(
              new Set([
                this._entity.entity_id,
                ...(this._config?.extra_entities ?? []).filter(
                  (id) => typeof id === 'string' && id.startsWith('alarm_control_panel.'),
                ),
              ]),
            );
            return html`
              <m3e-alarmo-popup
                .hass=${this.hass}
                .entityId=${this._entity.entity_id}
                .entityIds=${alarmIds}
                .headerConfig=${this._config?.header}
                .fullscreen=${Boolean(this._config?.popup_fullscreen)}
              ></m3e-alarmo-popup>
            `;
          })()
        : nothing}

      ${popupType === 'camera' && this._entity && this._cameraPopupMounted
        ? html`
            <m3e-camera-popup
              .hass=${this.hass}
              .open=${this._cameraPopupOpen}
              .entityId=${this._entity.entity_id}
              .headerConfig=${this._config?.header}
              .showDeviceSelectors=${Boolean(
                this._config?.show_device_selectors ?? this._config?.auto_device_selectors,
              )}
              .showDeviceEntities=${Boolean(this._config?.show_device_entities)}
              @m3e-close=${() => {
                this._cameraPopupOpen = false;
              }}
              @m3e-closed=${() => {
                this._cameraPopupMounted = false;
              }}
            ></m3e-camera-popup>
          `
        : nothing}

      ${this._config?.confirm_toggle && this._config.confirm_toggle.mode !== 'never'
        ? (() => {
            const isIt = getLocale(this.hass) === 'it';
            const copy = buildToggleConfirmCopy(
              isIt,
              name,
              isActive,
              this._config?.confirm_toggle,
              this._config?.entity,
            );
            const confirmIcon =
              icon || String(this._entity?.attributes?.icon || 'mdi:power');
            return html`
              <m3e-confirm-dialog
                .hass=${this.hass}
                .open=${this._confirmToggleOpen}
                .title=${copy.title}
                .message=${copy.message}
                .icon=${confirmIcon}
                .tone=${copy.tone}
                @m3e-confirm=${() => {
                  this._confirmToggleOpen = false;
                  if (this.hass && this._config) {
                    const domain = this._config.entity.split('.')[0];
                    this.hass.callService(domain, 'toggle', { entity_id: this._config.entity });
                  }
                }}
                @m3e-cancel=${() => {
                  this._confirmToggleOpen = false;
                }}
              ></m3e-confirm-dialog>
            `;
          })()
        : nothing}
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eAlertStyles,
    remoteCustomControlStyles,
    css`

      .embedded-media-player {
        display: block;
        width: 100%;
        height: auto;
        margin-bottom: 14px;
      }

      /* Native HA Card Features Sub-Row */
      .status-tile.has-features.features-bottom {
        display: flex;
        flex-direction: column;
      }

      .status-tile.has-features.features-bottom .tile-inner {
        height: auto;
        min-height: 68px;
      }

      .status-tile.has-features.features-inline {
        display: flex;
        align-items: center;
      }

      .status-tile.has-features.features-inline .tile-inner {
        flex: 1 1 50%;
        min-width: 0;
      }

      .features-wrap {
        position: relative;
        z-index: 2;
        --feature-border-radius: 18px;
        --feature-color: var(--md-sys-color-primary, #4c5c92);
      }

      .status-tile.features-bottom .features-wrap {
        padding: 0 12px 12px;
      }

      .status-tile.features-inline .features-wrap {
        flex: 1 1 50%;
        min-width: 0;
        padding: 8px 12px 8px 0;
      }

      /* Left-side 1:1 radially dissolving Entity Picture with M3E artwork-derived tonal surface */
      ha-card.status-tile.has-entity-picture,
      ha-card.status-tile.has-entity-picture.is-active,
      ha-card.status-tile.has-entity-picture.is-inactive {
        background: var(
          --art-bg,
          var(--md-sys-color-primary-container, var(--ha-card-background, #24252d))
        );
        color: var(--art-fg, var(--md-sys-color-on-primary-container, #e3e2e6));
      }

      ha-card.status-tile.has-entity-picture .tile-title {
        color: var(--art-fg, var(--md-sys-color-on-primary-container, #e3e2e6));
        text-shadow: 0 1px 10px
          color-mix(
            in srgb,
            var(--art-bg, var(--md-sys-color-primary-container, #24252d)) 72%,
            transparent
          );
      }

      ha-card.status-tile.has-entity-picture .tile-subtitle,
      ha-card.status-tile.has-entity-picture .tile-chevron {
        color: color-mix(
          in srgb,
          var(--art-fg, var(--md-sys-color-on-primary-container, #e3e2e6)) 88%,
          transparent
        );
        text-shadow: 0 1px 8px
          color-mix(
            in srgb,
            var(--art-bg, var(--md-sys-color-primary-container, #24252d)) 68%,
            transparent
          );
      }

      ha-card.status-tile.has-entity-picture .tile-inner {
        padding-inline-start: 16px;
      }

      .entity-picture-backdrop {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        height: 100%;
        width: 164px;
        max-width: 72%;
        pointer-events: none;
        overflow: hidden;
        z-index: 0;
        -webkit-mask-image: linear-gradient(
          to right,
          rgba(0, 0, 0, 1) 0%,
          rgba(0, 0, 0, 0.94) 28%,
          rgba(0, 0, 0, 0.74) 48%,
          rgba(0, 0, 0, 0.44) 66%,
          rgba(0, 0, 0, 0.18) 82%,
          rgba(0, 0, 0, 0.05) 92%,
          rgba(0, 0, 0, 0) 100%
        );
        mask-image: linear-gradient(
          to right,
          rgba(0, 0, 0, 1) 0%,
          rgba(0, 0, 0, 0.94) 28%,
          rgba(0, 0, 0, 0.74) 48%,
          rgba(0, 0, 0, 0.44) 66%,
          rgba(0, 0, 0, 0.18) 82%,
          rgba(0, 0, 0, 0.05) 92%,
          rgba(0, 0, 0, 0) 100%
        );
      }

      .entity-picture-backdrop::after {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(
          to right,
          color-mix(
            in srgb,
            var(--art-bg, var(--md-sys-color-primary-container, #24252d)) 46%,
            transparent
          ) 0%,
          color-mix(
            in srgb,
            var(--art-bg, var(--md-sys-color-primary-container, #24252d)) 30%,
            transparent
          ) 58%,
          transparent 100%
        );
        pointer-events: none;
      }

      .status-tile.has-features.features-bottom .entity-picture-backdrop {
        height: 106px;
        bottom: auto;
        -webkit-mask-image:
          linear-gradient(
            to right,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.94) 28%,
            rgba(0, 0, 0, 0.74) 48%,
            rgba(0, 0, 0, 0.44) 66%,
            rgba(0, 0, 0, 0.18) 82%,
            rgba(0, 0, 0, 0.05) 92%,
            rgba(0, 0, 0, 0) 100%
          ),
          linear-gradient(
            to bottom,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.94) 36%,
            rgba(0, 0, 0, 0.7) 56%,
            rgba(0, 0, 0, 0.36) 74%,
            rgba(0, 0, 0, 0.12) 88%,
            rgba(0, 0, 0, 0) 100%
          ),
          radial-gradient(
            ellipse 108% 108% at 0% 0%,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.96) 44%,
            rgba(0, 0, 0, 0.62) 68%,
            rgba(0, 0, 0, 0.22) 86%,
            rgba(0, 0, 0, 0) 100%
          );
        -webkit-mask-composite: source-in, source-in;
        mask-image:
          linear-gradient(
            to right,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.94) 28%,
            rgba(0, 0, 0, 0.74) 48%,
            rgba(0, 0, 0, 0.44) 66%,
            rgba(0, 0, 0, 0.18) 82%,
            rgba(0, 0, 0, 0.05) 92%,
            rgba(0, 0, 0, 0) 100%
          ),
          linear-gradient(
            to bottom,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.94) 36%,
            rgba(0, 0, 0, 0.7) 56%,
            rgba(0, 0, 0, 0.36) 74%,
            rgba(0, 0, 0, 0.12) 88%,
            rgba(0, 0, 0, 0) 100%
          ),
          radial-gradient(
            ellipse 108% 108% at 0% 0%,
            rgba(0, 0, 0, 1) 0%,
            rgba(0, 0, 0, 0.96) 44%,
            rgba(0, 0, 0, 0.62) 68%,
            rgba(0, 0, 0, 0.22) 86%,
            rgba(0, 0, 0, 0) 100%
          );
        mask-composite: intersect;
      }

      .entity-picture-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center;
        display: block;
      }

      /* =====================================================================
         1. COMPACT DASHBOARD TILE (Shape Coding: Pill = Active, 28px = Off)
         ===================================================================== */
      .status-tile {
        height: 100%;
        min-height: 84px;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        outline: none;
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-default),
          border-color var(--m3e-spring-effects-default);
      }

      /* Uniform 28px form factor matching m3e-light-card (tonal primary fill indicates active) */
      .status-tile.is-active {
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .status-tile.is-pressed {
        transform: scale(0.965);
      }

      .status-tile:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 2px;
      }

      .state-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: currentColor;
        opacity: 0;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .status-tile:hover .state-layer {
        opacity: 0.06;
      }

      .status-tile.is-pressed .state-layer {
        opacity: 0.11;
      }

      .tile-inner {
        position: relative;
        z-index: 1;
        height: 100%;
        min-height: 84px;
        padding: 12px 12px 12px 14px;
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .tile-icon {
        flex: 0 0 auto;
        width: 24px;
        height: 24px;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        transition: color var(--m3e-spring-effects-default);
      }

      .status-tile.is-active .tile-icon {
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .tile-icon ha-icon,
      .tile-icon m3e-dynamic-icon,
      .tile-icon svg {
        width: 24px;
        height: 24px;
        --mdc-icon-size: 24px;
      }

      .tile-meta {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .tile-title {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 18px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        word-break: break-word;
      }

      .tile-subtitle {
        font-size: 13px;
        font-weight: 500;
        line-height: 17px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .status-tile.is-active .tile-title,
      .status-tile.is-active .tile-subtitle,
      .status-tile.is-active .tile-chevron {
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .status-tile.m3e-alert-active .tile-title,
      .status-tile.m3e-alert-active .tile-subtitle,
      .status-tile.m3e-alert-active .tile-icon,
      .status-tile.m3e-alert-active .tile-chevron {
        color: var(--m3e-alert-fg);
      }

      .tile-chevron {
        flex: 0 0 auto;
        width: 18px;
        height: 18px;
        margin-inline-start: -8px;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.78;
      }

      .tile-chevron svg {
        width: 18px;
        height: 18px;
      }

      /* =====================================================================
         2. MODULAR EXPANDED POPUP SHELL
         ===================================================================== */
      dialog.status-dialog {
        margin: auto;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        overflow: visible;
        max-width: min(440px, calc(100vw - 24px));
        max-height: calc(100dvh - 24px);
        width: 100%;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      dialog.status-dialog::backdrop {
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 58%, transparent);
      }

      .dialog-surface {
        position: relative;
        isolation: isolate;
        overflow-y: auto;
        overflow-x: hidden;
        touch-action: pan-y;
        max-height: calc(100dvh - 24px);
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        background: var(--md-sys-color-surface, #131316);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 32px;
        clip-path: inset(0 round 32px);
        --m3e-header-bleed-x: 20px;
        --m3e-header-bleed-top: var(--m3e-close-inset);
        padding: var(--m3e-close-inset) 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 18px;
        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
      }

      @media (max-width: 600px) {
        dialog.status-dialog {
          position: fixed;
          inset: auto 0 0 0;
          margin: auto 0 0 0;
          max-width: 100vw;
          max-height: 100dvh;
          border-radius: 0;
          overflow: visible;
        }

        .dialog-surface {
          border-radius: 28px 28px 0 0;
          clip-path: inset(0 round 28px 28px 0 0);
          max-height: 100dvh;
          box-shadow: none;
          --m3e-header-bleed-x: 16px;
          --m3e-header-bleed-top: var(--m3e-close-inset);
          padding: var(--m3e-close-inset) 16px calc(24px + env(safe-area-inset-bottom, 0px));
        }

        dialog.status-dialog.is-fullscreen-sheet .dialog-surface {
          border-radius: 0;
          clip-path: none;
          --m3e-header-bleed-top: calc(var(--m3e-close-inset) + var(--m3e-safe-top));
          padding-top: var(--m3e-header-bleed-top);
        }
      }

      dialog.status-dialog:not([open]) {
        display: none !important;
      }

      dialog.status-dialog[open].is-fullscreen {
        position: fixed;
        inset: 0;
        margin: 0;
        width: 100vw;
        max-width: 100vw;
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
      }

      dialog.status-dialog.is-fullscreen .dialog-surface {
        width: 100%;
        height: 100%;
        max-height: 100dvh;
        border-radius: 0;
        clip-path: none;
        box-shadow: none;
        --m3e-header-bleed-top: calc(var(--m3e-close-inset) + var(--m3e-safe-top));
        padding-top: var(--m3e-header-bleed-top);
      }

      .m3e-adaptive-panes,
      .m3e-pane {
        display: contents;
      }

      .status-dialog-primary {
        display: flex;
        flex-direction: column;
        gap: 20px;
        width: 100%;
        min-width: 0;
      }

      @media (min-width: 768px) {
        dialog.status-dialog.is-side-sheet:not(.is-fullscreen) {
          position: fixed;
          inset: 0 0 0 auto;
          margin: 0 0 0 auto;
          width: min(var(--m3e-side-sheet-width, 420px), 100vw);
          max-width: min(var(--m3e-side-sheet-width, 420px), 100vw);
          height: 100dvh;
          max-height: 100dvh;
        }

        dialog.status-dialog.is-side-sheet:not(.is-fullscreen) .dialog-surface {
          height: 100%;
          max-height: 100dvh;
          border-radius: 28px 0 0 28px;
          clip-path: inset(0 round 28px 0 0 28px);
        }

        dialog.status-dialog .sheet-handle-zone,
        dialog.status-dialog .sheet-handle,
        dialog.status-dialog .m3e-sheet-handle-zone,
        dialog.status-dialog .m3e-sheet-handle {
          display: none !important;
        }

        dialog.status-dialog.is-wide-selector:not(.is-fullscreen),
        dialog.status-dialog.is-wide-grid:not(.is-fullscreen) {
          width: min(680px, calc(100vw - 32px));
          max-width: min(680px, calc(100vw - 32px));
        }

        .extras-grid-container {
          container-type: inline-size;
          width: 100%;
          min-width: 0;
        }

        @container (min-width: 540px) {
          .modular-stack.is-long-list {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
          }
        }

        .status-dialog-primary.is-status-2pane .m3e-adaptive-panes {
          display: grid;
          grid-template-columns: var(--m3e-pane-cols, minmax(280px, 0.9fr) minmax(0, 1.1fr));
          gap: var(--m3e-pane-gap, 28px);
          align-items: start;
        }

        .status-dialog-primary.is-status-2pane .m3e-pane {
          display: flex;
          flex-direction: column;
          gap: 16px;
          min-width: 0;
        }

        dialog.status-dialog.is-wide-2pane:not(.is-fullscreen) {
          width: min(var(--m3e-dialog-wide-width, 840px), calc(100vw - 24px));
          max-width: min(var(--m3e-dialog-wide-width, 840px), calc(100vw - 24px));
        }

        dialog.status-dialog.is-wide-2pane .m3e-adaptive-panes {
          display: grid;
          grid-template-columns: var(--m3e-pane-cols, minmax(280px, 0.9fr) minmax(0, 1.1fr));
          gap: var(--m3e-pane-gap, 28px);
          align-items: start;
        }

        dialog.status-dialog.is-wide-2pane .m3e-pane {
          display: flex;
          flex-direction: column;
          gap: 16px;
          min-width: 0;
        }

        dialog.status-dialog.is-fullscreen .dialog-surface > * {
          width: 100%;
          max-width: var(--m3e-fullscreen-content-max-width, 880px);
          margin-inline: auto;
          box-sizing: border-box;
        }

        dialog.status-dialog:not(.is-fullscreen) {
          transition:
            width 360ms cubic-bezier(0.2, 0, 0, 1),
            max-width 360ms cubic-bezier(0.2, 0, 0, 1);
        }

        dialog.status-dialog[open].has-side-pane {
          display: flex;
          flex-direction: row;
          align-items: stretch;
          background: var(--md-sys-color-surface, #131316);
          border-radius: 32px;
          overflow: hidden;
          box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
        }

        dialog.status-dialog[open].has-side-pane:not(.is-fullscreen):not(.is-side-sheet):not(.is-wide-2pane) {
          width: min(800px, 92vw);
          max-width: min(800px, 92vw);
        }

        dialog.status-dialog[open].is-wide-2pane.has-side-pane:not(.is-fullscreen) {
          width: min(860px, 94vw);
          max-width: min(860px, 94vw);
        }

        dialog.status-dialog[open].is-wide-2pane.has-side-pane .m3e-adaptive-panes {
          grid-template-columns: 1fr;
        }

        dialog.status-dialog[open].is-side-sheet.has-side-pane:not(.is-fullscreen) {
          width: min(760px, 94vw);
          max-width: min(760px, 94vw);
          border-radius: 28px 0 0 28px;
        }

        dialog.status-dialog[open].is-fullscreen.has-side-pane {
          border-radius: 0;
          box-shadow: none;
        }

        dialog.status-dialog[open].has-side-pane .dialog-surface {
          flex: 1 1 auto;
          min-width: 0;
          border-radius: 0;
          clip-path: none;
          box-shadow: none;
          max-height: 100%;
        }

        dialog.status-dialog[open].has-side-pane .m3e-side-pane-backdrop {
          display: contents;
          animation: none;
        }

        dialog.status-dialog[open].has-side-pane:not(.is-fullscreen) {
          max-height: min(86dvh, 740px);
        }

        dialog.status-dialog[open].has-side-pane .m3e-side-pane {
          position: static;
          width: 360px;
          flex: 0 0 360px;
          max-width: 360px;
          min-height: 0;
          max-height: 100%;
          height: auto;
          margin: 0;
          padding: 20px 24px 24px 20px;
          border-radius: 0;
          clip-path: none;
          box-shadow: none;
          background: var(--md-sys-color-surface, #131316);
          box-sizing: border-box;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          animation: m3eStatusSidePaneOpen 360ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
        }

        dialog.status-dialog[open].has-side-pane .m3e-side-pane > * {
          min-width: 316px;
          animation: m3eStatusSidePaneContentIn 280ms cubic-bezier(0.2, 0, 0, 1) both;
        }

        dialog.status-dialog[open].has-side-pane .m3e-side-pane > m3e-option-selector {
          flex: 1 1 0;
          min-height: 240px;
          overflow-y: auto;
          touch-action: pan-y;
        }

        dialog.status-dialog[open].has-side-pane .m3e-side-pane.is-closing {
          animation: m3eStatusSidePaneClose 240ms cubic-bezier(0.3, 0, 0.8, 0.15) forwards;
        }

        dialog.status-dialog[open].has-side-pane .m3e-side-pane.is-closing > * {
          animation: m3eStatusSidePaneContentOut 180ms cubic-bezier(0.3, 0, 0.8, 0.15) forwards;
        }

        dialog.status-dialog[open].has-side-pane:has(.m3e-side-pane.is-closing):not(.is-fullscreen):not(.is-side-sheet):not(.is-wide-2pane) {
          width: min(440px, calc(100vw - 32px));
          max-width: min(440px, calc(100vw - 32px));
          transition-duration: 240ms;
          transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        }

        dialog.status-dialog[open].is-wide-2pane.has-side-pane:has(.m3e-side-pane.is-closing):not(.is-fullscreen) {
          width: min(840px, calc(100vw - 32px));
          max-width: min(840px, calc(100vw - 32px));
          transition-duration: 240ms;
          transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        }

        dialog.status-dialog[open].is-side-sheet.has-side-pane:has(.m3e-side-pane.is-closing):not(.is-fullscreen) {
          width: min(420px, 100vw);
          max-width: min(420px, 100vw);
          transition-duration: 240ms;
          transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        }

        dialog.status-dialog.is-closing .m3e-side-pane,
        dialog.status-dialog.is-closing .m3e-side-pane > * {
          animation: none;
        }

        dialog.status-dialog[open].has-side-pane .m3e-side-pane .sheet-handle-zone {
          display: none;
        }
      }

      /* Mobile default: hide desktop-only climate swap pane */
      .climate-swap-pane {
        display: none;
      }

      .climate-swap-pane.is-active-swap {
        display: flex;
        flex-direction: column;
        min-width: 0;
        animation: m3eClimateSwapIn 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      /* Auto-2-Pane Split for heterogeneous popups (primary + >= 3 extras, or >= 2 + history) */
      @media (min-width: 840px) {
        dialog.status-dialog.is-auto-2pane:not(.is-fullscreen) {
          width: min(860px, calc(100vw - 32px));
          max-width: min(860px, calc(100vw - 32px));
        }

        dialog.status-dialog.is-auto-2pane .auto-2pane-grid {
          grid-template-columns: minmax(0, 1.05fr) minmax(280px, 0.95fr);
          gap: 28px;
          align-items: start;
        }

        dialog.status-dialog.is-auto-2pane .is-extras-pane {
          max-height: min(560px, 76dvh);
          overflow-y: auto;
        }
      }

      @keyframes m3eStatusSidePaneOpen {
        from { width: 0; flex-basis: 0; max-width: 0; padding-left: 0; padding-right: 0; opacity: 0; }
        to { width: 360px; flex-basis: 360px; max-width: 360px; padding-left: 20px; padding-right: 24px; opacity: 1; }
      }

      @keyframes m3eStatusSidePaneClose {
        from { width: 360px; flex-basis: 360px; max-width: 360px; padding-left: 20px; padding-right: 24px; opacity: 1; }
        to { width: 0; flex-basis: 0; max-width: 0; padding-left: 0; padding-right: 0; opacity: 0; }
      }

      @keyframes m3eStatusSidePaneContentIn {
        from { opacity: 0; transform: translateX(16px); }
        to { opacity: 1; transform: translateX(0); }
      }

      @keyframes m3eStatusSidePaneContentOut {
        from { opacity: 1; transform: translateX(0); }
        to { opacity: 0; transform: translateX(12px); }
      }

      .socket-pane-header {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .socket-pane-icon-btn {
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .socket-pane-icon-btn:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }

      .socket-pane-icon-btn ha-icon {
        --mdc-icon-size: 22px;
      }

      .socket-pane-icon-btn .icon-desktop {
        display: none;
      }

      @media (min-width: 768px) {
        .socket-pane-icon-btn .icon-mobile {
          display: none;
        }

        .socket-pane-icon-btn .icon-desktop {
          display: block;
        }
      }

      .socket-pane-titles {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .socket-pane-title {
        font-size: 18px;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .socket-pane-sub {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .socket-pane-body {
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 20px;
        padding-top: 12px;
      }

      .socket-sensors-list {
        width: 100%;
      }

      .socket-sensor-item {
        width: 100%;
        border: 0;
        font: inherit;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        cursor: pointer;
        text-align: left;
      }

      .sheet-handle-zone {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        padding: 2px 0 8px;
        margin-top: -6px;
        cursor: grab;
        touch-action: none;
        flex-shrink: 0;
        -webkit-tap-highlight-color: transparent;
      }

      .sheet-handle-zone:active {
        cursor: grabbing;
      }

      .sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-on-surface-variant, #c4c6d0) 42%, transparent);
      }

      .dialog-header {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .dialog-title-wrap {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .dialog-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dialog-last-changed {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.85;
      }

      .icon-btn {
        flex: 0 0 auto;
        width: 44px;
        height: 44px;
        border: 0;
        border-radius: var(--m3e-corner-full);
        display: grid;
        place-items: center;
        cursor: pointer;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 20px;
      }

      .icon-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .icon-btn svg {
        width: 22px;
        height: 22px;
      }

      /* Material 3 Expressive Header Toggle Switch (for outlet / light in sensor popup) */
      .m3-header-switch {
        position: relative;
        flex: 0 0 52px;
        width: 52px;
        height: 32px;
        padding: 0;
        border-radius: 9999px;
        border: 2px solid var(--md-sys-color-outline, #8e9099);
        background: var(--md-sys-color-surface-container-highest, #2f313a);
        cursor: pointer;
        display: flex;
        align-items: center;
        transition:
          background-color var(--m3e-spring-effects-fast),
          border-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
        -webkit-tap-highlight-color: transparent;
      }

      .m3-header-switch.is-on {
        background: var(--md-sys-color-primary, #bac3ff);
        border-color: var(--md-sys-color-primary, #bac3ff);
      }

      .m3-header-switch:active {
        transform: scale(0.95);
      }

      .m3-header-switch-thumb {
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--md-sys-color-outline, #8e9099);
        transform: translateX(6px);
        transition:
          transform var(--m3e-spring-bouncy),
          width var(--m3e-spring-spatial-fast),
          height var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .m3-header-switch.is-on .m3-header-switch-thumb {
        width: 24px;
        height: 24px;
        background: var(--md-sys-color-on-primary, #1f2a56);
        transform: translateX(22px);
      }

      .modular-stack {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .mini-svg {
        width: 20px;
        height: 20px;
        flex: 0 0 auto;
      }

      .mini-ha-icon {
        --mdc-icon-size: 20px;
        width: 20px;
        height: 20px;
        line-height: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
      }

      /* =====================================================================
         VARIANT 1: SENSOR HERO + TELEMETRY PILL
         ===================================================================== */
      .toggle-hero-wrap {
        display: flex;
        justify-content: center;
        align-items: center;
        padding: 12px 0;
        width: 100%;
      }

      .ms-hero-state {
        width: 100%;
        box-sizing: border-box;
        text-align: left;
        padding-inline: 4px;
        margin: 8px 0 20px 0;
        font-family: var(--m3e-font-display, inherit);
        font-size: clamp(28px, 7vw, 36px);
        line-height: 1.15;
        font-weight: 500;
        letter-spacing: -0.25px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        overflow-wrap: break-word;
        word-break: normal;
      }

      .sensor-hero {
        display: flex;
        justify-content: center;
        padding: 12px 0;
      }

      .sensor-ring {
        --m3e-ring-size: clamp(190px, 52vw, 236px);
        border-width: 22px;
      }

      .sensor-ring-icon svg,
      .sensor-ring-icon ha-icon,
      .sensor-ring-icon m3e-dynamic-icon {
        width: 28px;
        height: 28px;
        --mdc-icon-size: 28px;
      }

      .sensor-stat-card {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 8px 4px;
        border-radius: 0;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .sensor-stat-card.is-active {
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .ts-cal-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 4px 0 8px;
      }

      .ts-cal-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 0 4px 0 8px;
      }

      .ts-cal-month {
        font-size: 15px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .ts-cal-nav {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .ts-cal-nav-btn {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: 0;
        padding: 0;
        background: var(--md-sys-color-surface-container-high, #24252d);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition: transform var(--m3e-spring-effects-fast);
      }

      .ts-cal-nav-btn:active {
        transform: scale(0.92);
      }

      .ts-cal-nav-btn svg {
        width: 18px;
        height: 18px;
      }

      .ts-cal-weekdays,
      .ts-cal-days {
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        place-items: center;
        row-gap: 4px;
      }

      .ts-cal-wd {
        width: 38px;
        height: 32px;
        display: grid;
        place-items: center;
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .ts-cal-cell {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        font-size: 14px;
        font-weight: 400;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        box-sizing: border-box;
      }

      .ts-cal-cell.is-outside {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.38;
      }

      .ts-cal-cell.is-today {
        border: 1.5px solid var(--md-sys-color-primary, #b2c5ff);
        color: var(--md-sys-color-primary, #b2c5ff);
        font-weight: 600;
        opacity: 1;
      }

      .ts-cal-cell.is-selected {
        background: var(--md-sys-color-primary, #b2c5ff);
        color: var(--md-sys-color-on-primary, #172b5e);
        font-weight: 600;
        border: 0;
        opacity: 1;
      }

      .ts-cal-time-block {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        padding-top: 8px;
      }

      .ts-cal-time {
        font-size: 32px;
        font-weight: 500;
        line-height: 1.15;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .ts-cal-caption {
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .sensor-stat-icon {
        width: 48px;
        height: 48px;
        flex: 0 0 48px;
        border-radius: 16px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--md-sys-color-surface-container-highest, #2f3038);
        color: var(--md-sys-color-primary, #b2c5ff);
      }

      .sensor-stat-card.is-active .sensor-stat-icon {
        background: var(--md-sys-color-primary, #b2c5ff);
        color: var(--md-sys-color-on-primary, #172b5e);
      }

      .sensor-stat-icon svg,
      .sensor-stat-icon ha-icon,
      .sensor-stat-icon m3e-dynamic-icon {
        width: 24px;
        height: 24px;
        --mdc-icon-size: 24px;
      }

      .sensor-stat-body {
        display: flex;
        flex-direction: column;
        gap: 4px;
        min-width: 0;
      }

      .sensor-stat-value {
        font-size: 28px;
        font-weight: 500;
        line-height: 1.15;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }

      .sensor-stat-sub {
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .sensor-stat-card.is-active .sensor-stat-sub {
        color: inherit;
        opacity: 0.85;
      }

      /* =====================================================================
         UPDATE ENTITY POPUP (no sub-card wrapping)
         ===================================================================== */
      .update-clean-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        gap: 8px;
        padding: 20px 8px 16px;
      }

      .update-tick-icon {
        width: 44px;
        height: 44px;
        color: var(--md-sys-color-primary, #b2c5ff);
        margin-bottom: 4px;
      }

      .update-tick-icon svg {
        width: 100%;
        height: 100%;
      }

      .update-clean-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 1.25;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .update-clean-version {
        font-size: 14px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .update-avail-block {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 4px 0;
      }

      .update-delta-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
      }

      .update-avail-title {
        font-size: 17px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .update-version-chip {
        padding: 4px 12px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .update-progress-wrap {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .update-progress-track {
        flex: 1;
        height: 8px;
        border-radius: 999px;
        overflow: hidden;
        background: var(--md-sys-color-surface-container-highest, #2f3038);
      }

      .update-progress-pct {
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .update-progress-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--md-sys-color-primary, #b2c5ff);
        transition: width 260ms cubic-bezier(0.2, 0, 0, 1);
      }

      .update-progress-fill.is-indeterminate {
        width: 40%;
        animation: m3e-update-indeterminate 1.4s ease-in-out infinite;
      }

      @keyframes m3e-update-indeterminate {
        0% {
          transform: translateX(-100%);
        }
        100% {
          transform: translateX(300%);
        }
      }

      .update-changelog {
        display: flex;
        flex-direction: column;
        gap: 8px;
        max-height: min(260px, 38dvh);
        overflow-y: auto;
        padding-right: 4px;
      }

      .update-cl-label {
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .update-cl-loading {
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .update-cl-body {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .update-cl-heading {
        margin: 4px 0 0;
        font-size: 14px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .update-cl-item {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        font-size: 13.5px;
        line-height: 1.45;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .update-cl-bullet {
        flex-shrink: 0;
        color: var(--md-sys-color-primary, #b2c5ff);
      }

      .update-cl-para {
        margin: 0;
        font-size: 13.5px;
        line-height: 1.45;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .update-notes-link {
        align-self: flex-start;
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-primary, #b2c5ff);
        text-decoration: none;
        margin-top: 2px;
      }

      .update-backup-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 4px 0;
      }

      .update-backup-label {
        font-size: 14px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .update-actions {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        margin-top: 4px;
      }

      .update-btn {
        min-height: 56px;
        height: 56px;
        padding: 0 20px;
        border: 0;
        border-radius: 28px;
        font: inherit;
        font-size: 15px;
        font-weight: 500;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        transition:
          transform var(--m3e-spring-effects-fast),
          filter var(--m3e-spring-effects-fast),
          opacity var(--m3e-spring-effects-fast);
      }

      .update-btn:active:not(:disabled) {
        transform: scale(0.97);
      }

      .update-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .update-btn-later {
        background: var(--md-sys-color-surface-container-high, #24252d);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .update-btn-install {
        background: var(--md-sys-color-primary, #b2c5ff);
        color: var(--md-sys-color-on-primary, #172b5e);
      }

      .info-pill {
        width: 100%;
        border: 0;
        font: inherit;
        text-align: left;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 18px 20px;
        border-radius: 24px;
        background: var(--md-sys-color-surface-container-high, #24252d);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 15px;
        transition:
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .info-pill.is-clickable {
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      .info-pill.is-clickable:hover {
        background: var(--md-sys-color-surface-container-highest, #2f313a);
      }

      .info-pill.is-clickable:active {
        transform: scale(0.98);
      }

      .info-pill-left {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        line-height: 20px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .info-pill-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .info-pill-right {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .info-pill-val {
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .info-pill-chevron {
        width: 18px;
        height: 18px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.7;
        flex-shrink: 0;
      }

      /* =====================================================================
         VARIANT 2: CLIMATE MODE SHEET (dial moved to <m3e-climate-dial>)
         ===================================================================== */
      .mode-pill {
        width: 100%;
        border: 0;
        padding: 16px 20px;
        border-radius: var(--m3e-corner-full);
        display: flex;
        align-items: center;
        gap: 14px;
        text-align: left;
        cursor: pointer;
        font: inherit;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        transition:
          background-color var(--m3e-spring-effects-default),
          transform var(--m3e-spring-spatial-fast);
      }

      .mode-pill:active {
        transform: scale(0.98);
      }

      .mode-pill.mode-heat {
        background: #5b3e31;
        color: #ffdbcd;
      }

      .mode-pill.mode-cool {
        background: #29475e;
        color: #cde5ff;
      }

      .mode-pill.mode-auto,
      .mode-pill.mode-fan {
        background: var(--md-sys-color-secondary-container, #384359);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
      }

      .mode-pill.mode-dry {
        background: var(--md-sys-color-tertiary-container, #573e5c);
        color: var(--md-sys-color-on-tertiary-container, #fbd7fc);
      }

      .mode-pill-icon svg {
        width: 22px;
        height: 22px;
        display: block;
      }

      .mode-pill-text {
        display: flex;
        flex-direction: column;
      }

      .mode-pill-title {
        font-size: 14px;
        font-weight: 600;
      }

      .mode-pill-val {
        font-size: 13px;
        opacity: 0.85;
      }

      .climate-grid-2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }

      .mode-pill.compact-trait {
        border-radius: var(--m3e-corner-full);
      }

      .trait-card {
        width: 100%;
        border: 0;
        padding: 16px 18px;
        border-radius: 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        text-align: left;
        cursor: pointer;
        font: inherit;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        transition:
          background-color var(--m3e-spring-effects-default),
          transform var(--m3e-spring-spatial-fast);
      }

      .trait-card:active {
        transform: scale(0.98);
      }

      .trait-left {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .trait-chevron {
        display: grid;
        place-items: center;
        opacity: 0.78;
      }

      .m3-chevron {
        width: 22px;
        height: 22px;
        display: block;
      }

      .telemetry-card {
        background: var(--md-sys-color-surface-container-high, #22232a);
        border-radius: 24px;
        padding: 14px 20px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .telemetry-row {
        display: flex;
        justify-content: space-between;
        font-size: 14px;
        font-variant-numeric: tabular-nums;
      }

      /* Inline Mode Selector Bottom Sheet */
      .mode-sheet-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.48);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        z-index: 40;
        animation: m3e-fade-in 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .mode-sheet-backdrop.is-closing {
        pointer-events: none;
        animation: m3e-fade-out 280ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .mode-sheet {
        width: 100%;
        max-width: 440px;
        max-height: 85dvh;
        isolation: isolate;
        background: var(--md-sys-color-surface-container, #1e1f26);
        border-radius: 28px 28px 0 0;
        clip-path: inset(0 round 28px 28px 0 0);
        padding: 14px 18px calc(22px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        overflow: hidden;
        touch-action: pan-y;
        animation: m3e-sheet-up 260ms cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      .mode-sheet.is-closing {
        animation: m3e-sheet-down 320ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      @media (max-width: 600px) {
        .mode-sheet {
          max-width: 100%;
        }
      }

      .mode-sheet m3e-option-selector {
        min-height: 0;
        max-height: 100%;
        flex: 1 1 auto;
      }

      @keyframes m3e-fade-out {
        from {
          opacity: 1;
        }
        to {
          opacity: 0;
        }
      }

      @keyframes m3e-sheet-down {
        from {
          transform: translate3d(0, 0, 0);
          opacity: 1;
        }
        to {
          transform: translate3d(0, 100%, 0);
          opacity: 0;
        }
      }

      .mode-sheet-header {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 18px;
        font-weight: 500;
      }

      .mode-sheet-list {
        flex: 1 1 auto;
        overflow-y: auto;
        overscroll-behavior: auto;
        max-height: 52vh;
        padding-bottom: 6px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .mode-option {
        width: 100%;
        border: 0;
        padding: 16px 20px;
        border-radius: 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        font: inherit;
        font-size: 15px;
        font-weight: 500;
        cursor: pointer;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        transition: border-radius var(--m3e-spring-spatial-fast);
      }

      .mode-option.selected {
        border-radius: var(--m3e-corner-full);
      }

      .mode-option.selected.mode-heat {
        background: #5e3d2e;
        color: #ffdbcc;
      }

      .mode-option.selected.mode-cool {
        background: #2f455c;
        color: #d2e4ff;
      }

      .mode-option.selected.mode-off {
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      /* =====================================================================
         VARIANT 3: REMOTE / TV (Touchpad + Essentials + Vertical Rocker + Split Pills)
         ===================================================================== */
      .remote-touchpad {
        position: relative;
        flex: 0 0 auto;
        width: 100%;
        height: 216px;
        min-height: 216px;
        border-radius: 28px;
        background: var(--md-sys-color-surface-container-high, #282930);
        display: grid;
        place-items: center;
        touch-action: none;
        user-select: none;
        cursor: grab;
        overflow: hidden;
        transition: background-color var(--m3e-spring-effects-fast);
        -webkit-tap-highlight-color: transparent;
      }

      .remote-touchpad.is-dragging {
        cursor: grabbing;
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #e3e2e6) 5%,
          var(--md-sys-color-surface-container-high, #282930)
        );
      }

      .touchpad-dot {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: var(--md-sys-color-on-surface, #e3e2e6);
        pointer-events: none;
        will-change: transform;
        transition:
          transform var(--m3e-spring-bouncy),
          width var(--m3e-spring-spatial-fast),
          height var(--m3e-spring-spatial-fast);
      }

      .touchpad-dot.is-dragging {
        transition:
          width var(--m3e-spring-spatial-fast),
          height var(--m3e-spring-spatial-fast);
      }

      .touchpad-dot.is-pulsing {
        width: 32px;
        height: 32px;
      }

      .remote-essential-row {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 2px 12px;
      }

      .essential-btn {
        width: 56px;
        height: 56px;
        border: 0;
        padding: 0;
        border-radius: 50%;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-fast);
        -webkit-tap-highlight-color: transparent;
      }

      .essential-btn.is-home {
        width: 68px;
        height: 68px;
      }

      .essential-btn.is-assist {
        background: var(--md-sys-color-on-surface, #e3e2e6);
        color: var(--md-sys-color-surface, #141418);
      }

      .essential-btn:hover {
        filter: brightness(1.06);
      }

      .essential-btn:active {
        transform: scale(0.92);
        border-radius: 18px;
      }

      .essential-btn svg {
        width: 24px;
        height: 24px;
      }

      .essential-btn.is-home svg {
        width: 26px;
        height: 26px;
      }

      .remote-hero {
        display: flex;
        justify-content: center;
        padding: 4px 0;
      }

      .rocker-pill {
        width: 124px;
        height: 176px;
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-surface-container-high, #282930);
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }

      .rocker-half {
        flex: 1;
        border: 0;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .rocker-half:hover {
        background: color-mix(in srgb, currentColor 7%, transparent);
      }

      .rocker-half svg {
        width: 24px;
        height: 24px;
      }

      .rocker-divider {
        height: 1px;
        background: var(--md-sys-color-outline-variant, #44464f);
      }

      .split-pill {
        position: relative;
        height: 56px;
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-surface-container-high, #282930);
        display: flex;
        overflow: hidden;
      }

      .split-pill.has-state {
        padding: 4px;
      }

      .split-indicator {
        position: absolute;
        top: 4px;
        bottom: 4px;
        left: 4px;
        width: calc(50% - 4px);
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-primary-container, #364067);
        transition: transform var(--m3e-spring-spatial-fast);
        pointer-events: none;
        z-index: 0;
      }

      .split-indicator.is-right {
        transform: translateX(100%);
      }

      .split-half {
        position: relative;
        z-index: 1;
        flex: 1;
        border: 0;
        border-radius: var(--m3e-corner-full);
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14.5px;
        font-weight: 500;
        cursor: pointer;
        transition:
          color var(--m3e-spring-effects-fast),
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .split-half.is-selected {
        color: var(--md-sys-color-on-primary-container, #dce2ff);
        font-weight: 600;
      }

      .split-half:hover:not(.is-selected) {
        background: color-mix(in srgb, currentColor 7%, transparent);
      }

      .split-half:active {
        transform: scale(0.96);
      }

      .split-vdivider {
        width: 1px;
        margin: 12px 0;
        background: var(--md-sys-color-outline-variant, #44464f);
      }

      .transport-row {
        display: flex;
        align-items: center;
        justify-content: space-evenly;
        gap: 10px;
        padding: 6px 0;
      }

      .transport-icon,
      .transport-circle {
        border: 0;
        padding: 0;
        cursor: pointer;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
        -webkit-tap-highlight-color: transparent;
      }

      .transport-icon {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background: transparent;
      }

      .transport-icon:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }

      .transport-icon.is-prev:active {
        transform: translateX(-3px) scale(0.92);
      }

      .transport-icon.is-next:active {
        transform: translateX(3px) scale(0.92);
      }

      .transport-icon svg {
        width: 24px;
        height: 24px;
      }

      .transport-circle {
        width: 58px;
        height: 58px;
        border-radius: 50%;
        background: var(--md-sys-color-surface-container-high, #282930);
      }

      .transport-circle.is-active {
        border-radius: 18px;
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .transport-circle:active {
        transform: scale(0.91);
      }

      .transport-circle svg {
        width: 26px;
        height: 26px;
      }

      .channel-pill {
        height: 56px;
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-surface-container-high, #282930);
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 12px;
      }

      .channel-btn {
        width: 44px;
        height: 44px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 20px;
        cursor: pointer;
      }

      .channel-label {
        font-size: 14px;
        font-weight: 600;
        letter-spacing: 0.04em;
      }

      /* =====================================================================
         VARIANT 4: MEDIA / SPEAKER (Media Card + Shape-Coded Volume & Actions)
         ===================================================================== */
      /* Full Pill Volume Slider */
      .volume-pill {
        position: relative;
        height: 64px;
        border-radius: var(--m3e-corner-full);
        overflow: hidden;
        cursor: ew-resize;
        user-select: none;
        touch-action: pan-y;
        background: color-mix(
          in srgb,
          var(--md-sys-color-primary-container, #364067) 48%,
          var(--md-sys-color-surface-container-high, #24252d)
        );
      }

      .volume-pill-fill {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        width: var(--vol-pct, 40%);
        background: var(--md-sys-color-primary-container, #364067);
        transition: width var(--m3e-spring-spatial-default);
      }

      .volume-pill.is-dragging .volume-pill-fill {
        transition: none;
      }

      .volume-pill-content {
        position: relative;
        z-index: 1;
        height: 100%;
        padding: 0 22px;
        display: flex;
        align-items: center;
        gap: 14px;
        font-size: 15px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-primary-container, #dce2ff);
        pointer-events: none;
      }

      /* Full Pill Active Primary Action */
      .primary-action-pill {
        height: 60px;
        border: 0;
        border-radius: var(--m3e-corner-full);
        padding: 0 22px;
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
        font: inherit;
        font-size: 15px;
        font-weight: 500;
        text-align: left;
        cursor: pointer;
      }

      /* 20px Rounded Rectangle Neutral Secondary Action */
      .remote-selector-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .remote-selector-grid > :only-child {
        grid-column: 1 / -1;
      }

      .gh-media-card-btn,
      .gh-media-pill-btn {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 0;
        width: 100%;
        min-height: 64px;
        padding: 0 20px;
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 16px;
        font: inherit;
        font-size: 15px;
        font-weight: 500;
        text-align: left;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .gh-media-card-btn {
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .gh-media-pill-btn {
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #dbe1ff);
      }

      .gh-media-card-btn ha-icon,
      .gh-media-pill-btn ha-icon {
        --mdc-icon-size: 24px;
        width: 24px;
        height: 24px;
        flex-shrink: 0;
        position: relative;
        z-index: 1;
      }

      .gh-media-card-btn > span:not(.m3e-ripple),
      .gh-media-pill-btn > span:not(.m3e-ripple) {
        position: relative;
        z-index: 1;
        flex: 1;
        min-width: 0;
        text-align: left;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .gh-media-card-btn:active,
      .gh-media-pill-btn:active {
        transform: scale(0.98);
      }

      /* =====================================================================
         SELECTOR POPUP (M3 Expressive Radio Option List)
         ===================================================================== */
      .selector-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-height: 58dvh;
        overflow-y: auto;
        padding: 2px 0;
      }

      .selector-row {
        width: 100%;
        min-height: 70px;
        padding: 15px 22px;
        border: 0;
        border-radius: 22px;
        background: var(--md-sys-color-surface-container-high, #ededf0);
        color: var(--md-sys-color-on-surface, #1b1b1f);
        font: inherit;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 18px;
        text-align: left;
        transition:
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default),
          transform var(--m3e-spring-spatial-fast);
      }

      .selector-row.is-selected {
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-primary-container, #dfe2ed);
        color: var(--md-sys-color-on-primary-container, #2b3248);
      }

      .selector-row:active {
        transform: scale(0.98);
      }

      .selector-row-icon {
        flex: 0 0 24px;
        width: 24px;
        height: 24px;
        display: grid;
        place-items: center;
      }

      .selector-row-icon svg {
        width: 24px;
        height: 24px;
      }

      .selector-row-label {
        flex: 1 1 auto;
        font-size: 16px;
        font-weight: 500;
      }

      .selector-row.is-selected .selector-row-label {
        font-weight: 600;
      }

      .m3-radio {
        flex: 0 0 22px;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        border: 2px solid var(--md-sys-color-on-surface-variant, #44464f);
        display: grid;
        place-items: center;
        transition: border-color var(--m3e-spring-effects-fast);
      }

      .m3-radio.checked {
        border-color: var(--md-sys-color-on-primary-container, #2b3248);
      }

      .m3-radio-dot {
        width: 11px;
        height: 11px;
        border-radius: 50%;
        background: var(--md-sys-color-on-primary-container, #2b3248);
        transform: scale(0);
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .m3-radio.checked .m3-radio-dot {
        transform: scale(1);
      }

      .selector-empty {
        padding: 20px 16px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-size: 14px;
        line-height: 1.45;
        text-align: center;
      }

      /* =====================================================================
         POWER STRIP POPUP (2-Column M3 Expressive Toggle Grid)
         ===================================================================== */
      .power-strip-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }

      .ps-tile {
        min-height: 76px;
        padding: 14px 16px;
        border: 0;
        border-radius: 22px;
        background: var(--md-sys-color-surface-container-high, #24252d);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        text-align: left;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        -webkit-tap-highlight-color: transparent;
        transition:
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default),
          transform var(--m3e-spring-spatial-fast);
      }

      .ps-tile.is-on {
        border-radius: 28px;
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .ps-tile:active:not(:disabled) {
        transform: scale(0.96);
      }

      .ps-tile.is-unavailable {
        opacity: 0.5;
        cursor: not-allowed;
      }

      .ps-tile-icon {
        flex: 0 0 24px;
        width: 24px;
        height: 24px;
        display: grid;
        place-items: center;
      }

      .ps-tile-icon svg {
        width: 24px;
        height: 24px;
      }

      .ps-tile-meta {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .ps-tile-title {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 19px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .ps-tile-sub {
        font-size: 12.5px;
        font-weight: 500;
        line-height: 16px;
        opacity: 0.78;
      }

      /* =====================================================================
         PORTAINER / DOCKER CONTAINER POPUP (Material 3 Expressive)
         ===================================================================== */
      .m3e-dialog-header.is-container-header {
        margin-inline: calc(var(--m3e-close-inset) - var(--m3e-header-bleed-x, 20px));
        padding-bottom: 0;
        margin-bottom: -4px;
        min-height: var(--m3e-close-size);
      }

      .container-popup {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 22px;
        padding-bottom: 4px;
      }

      /* --- 1. Find My Device Radar Hero (Cookie-12 Scalloped Rings) --- */
      .c-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 14px;
      }

      .c-radar-stage {
        position: relative;
        width: 136px;
        height: 136px;
        border: 0;
        padding: 0;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .c-radar-stage:active {
        transform: scale(0.96);
      }

      .c-radar-outer-svg,
      .c-radar-wave-svg {
        position: absolute;
        inset: 0;
        width: 136px;
        height: 136px;
        pointer-events: none;
        transform-origin: center center;
      }

      .c-radar-outer-path {
        stroke: var(--md-sys-color-outline-variant, #44474f);
        transition: stroke 0.4s cubic-bezier(0.2, 0, 0, 1);
      }

      .c-radar-stage.is-running .c-radar-outer-path {
        stroke: color-mix(in srgb, var(--md-sys-color-primary, #b1c5ff) 28%, transparent);
      }

      .c-radar-stage.is-error .c-radar-outer-path {
        stroke: color-mix(in srgb, var(--md-sys-color-error, #ffb4ab) 38%, transparent);
      }

      .c-radar-wave-svg {
        opacity: 0;
      }

      .c-radar-wave-path {
        stroke: color-mix(in srgb, var(--md-sys-color-primary, #b1c5ff) 42%, transparent);
      }

      .c-radar-stage.is-running .c-radar-wave-svg {
        animation: m3e-cookie-pulse 3.2s cubic-bezier(0.2, 0, 0, 1) infinite;
      }

      .c-radar-core-wrap {
        position: relative;
        width: 68px;
        height: 68px;
        display: flex;
        align-items: center;
        justify-content: center;
        transform-origin: center center;
        transition: transform 0.4s cubic-bezier(0.2, 0, 0, 1);
      }

      .c-radar-stage.is-running .c-radar-core-wrap {
        transform: scale(1);
      }

      .c-radar-stage.is-stopped .c-radar-core-wrap,
      .c-radar-stage.is-paused .c-radar-core-wrap {
        transform: scale(0.65);
      }

      .c-radar-stage.is-error .c-radar-core-wrap {
        transform: scale(0.88);
      }

      .c-radar-core-svg {
        position: absolute;
        inset: 0;
        width: 68px;
        height: 68px;
        transform-origin: center center;
        animation: m3e-cookie-spin 18s linear infinite;
        animation-play-state: paused;
      }

      .c-radar-stage.is-running .c-radar-core-svg {
        animation-play-state: running;
      }

      .c-radar-core-path {
        fill: var(--md-sys-color-surface-container-highest, #34353e);
        transition: fill 0.4s cubic-bezier(0.2, 0, 0, 1);
      }

      .c-radar-stage.is-running .c-radar-core-path {
        fill: var(--md-sys-color-primary, #b1c5ff);
      }

      .c-radar-stage.is-error .c-radar-core-path {
        fill: var(--md-sys-color-error-container, #93000a);
      }

      .c-radar-icon {
        position: relative;
        z-index: 1;
        width: 30px;
        height: 30px;
        display: flex;
        align-items: center;
        justify-content: center;
        pointer-events: none;
        --mdc-icon-size: 30px;
        color: var(--md-sys-color-outline, #8e9099);
        transition: color 0.4s cubic-bezier(0.2, 0, 0, 1);
      }

      .c-radar-icon svg,
      .c-radar-icon ha-icon,
      .c-radar-icon ha-state-icon {
        width: 30px;
        height: 30px;
      }

      .c-radar-stage.is-running .c-radar-icon {
        color: var(--md-sys-color-on-primary, #00285d);
      }

      .c-radar-stage.is-error .c-radar-icon {
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .c-hero-text {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }

      .c-hero-title {
        margin: 0;
        font-size: 22px;
        line-height: 28px;
        font-weight: 500;
        letter-spacing: -0.01em;
        color: var(--md-sys-color-on-surface, #e3e2e9);
      }

      .c-hero-subtitle {
        margin: 0;
        font-size: 14px;
        line-height: 20px;
        font-weight: 400;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      @keyframes m3e-cookie-spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      @keyframes m3e-cookie-pulse {
        0% {
          transform: scale(0.5);
          opacity: 0;
        }
        25% {
          opacity: 0.55;
        }
        100% {
          transform: scale(1.04);
          opacity: 0;
        }
      }

      /* --- 2. Continuous 360° Load-Colored Telemetry Rings --- */
      .c-rings-row {
        display: flex;
        align-items: flex-start;
        justify-content: center;
        gap: 32px;
        flex-wrap: nowrap;
        padding: 4px 0 2px;
      }

      .c-ring-widget {
        border: 0;
        padding: 0;
        background: transparent;
        font: inherit;
        color: var(--md-sys-color-on-surface, #e3e2e9);
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        min-width: 96px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        --c-ring-color: var(--success-color, #4CAF50);
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .c-ring-widget:active {
        transform: scale(0.95);
      }

      .c-ring-widget.is-normal {
        --c-ring-color: var(--success-color, #4CAF50);
      }

      .c-ring-widget.is-warn {
        --c-ring-color: var(--warning-color, #FF9800);
      }

      .c-ring-widget.is-error {
        --c-ring-color: var(--error-color, var(--md-sys-color-error, #F44336));
      }

      .c-ring-widget.is-muted {
        --c-ring-color: var(--md-sys-color-surface-container-highest, #34353e);
      }

      .c-semi-wrap {
        position: relative;
        width: 100px;
        height: 60px;
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }

      .c-semi-svg {
        position: absolute;
        inset: 0;
        width: 100px;
        height: 60px;
        overflow: visible;
      }

      .c-ring-track {
        stroke: var(--md-sys-color-surface-container-highest, #34353e);
      }

      .c-ring-arc {
        stroke: var(--c-ring-color);
        transition:
          stroke 0.35s ease,
          stroke-dashoffset 0.4s cubic-bezier(0.2, 0, 0, 1),
          opacity 0.2s ease;
      }

      .c-ring-arc.is-empty {
        opacity: 0;
      }

      .c-semi-icon {
        position: relative;
        width: 26px;
        height: 26px;
        margin-bottom: 6px;
        color: var(--md-sys-color-on-surface, #e3e2e9);
      }

      .c-ring-widget.is-error .c-duo-plate {
        fill: var(--md-sys-color-error-container, #93000a);
        stroke: var(--md-sys-color-error, #ffb4ab);
      }

      .c-ring-widget.is-error .c-duo-core {
        fill: var(--md-sys-color-error, #ffb4ab);
      }

      .c-ring-widget.is-muted .c-duo-plate {
        fill: var(--md-sys-color-surface-container-highest, #34353e);
        stroke: var(--md-sys-color-outline, #8e9099);
      }

      .c-ring-widget.is-muted .c-duo-core {
        fill: var(--md-sys-color-outline, #8e9099);
      }

      .c-ring-label {
        margin-top: 10px;
        font-size: 14px;
        font-weight: 600;
        line-height: 18px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e9);
      }

      .c-ring-sublabel {
        margin-top: 2px;
        font-size: 12px;
        font-weight: 400;
        line-height: 16px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
      }

      /* --- 3. Pixel Buds 4 Compact Oval Action Buttons --- */
      .c-action-dock {
        display: flex;
        align-items: flex-start;
        justify-content: center;
        gap: 16px;
        flex-wrap: nowrap;
        padding: 2px 0;
      }

      .c-act-item {
        border: 0;
        padding: 0;
        background: transparent;
        font: inherit;
        color: var(--md-sys-color-on-surface, #e3e2e9);
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        flex: 0 0 auto;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
      }

      .c-act-pill {
        width: 64px;
        height: 52px;
        border-radius: 26px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .c-act-pill svg {
        width: 22px;
        height: 22px;
      }

      .c-act-pill.is-primary {
        background: var(--md-sys-color-primary-container, #2e4379);
        color: var(--md-sys-color-on-primary-container, #dae2ff);
      }

      .c-act-pill.is-secondary {
        background: var(--md-sys-color-secondary-container, #3e4659);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
      }

      .c-act-pill.is-tertiary {
        background: var(--md-sys-color-tertiary-container, #5a3d58);
        color: var(--md-sys-color-on-tertiary-container, #ffd7f7);
      }

      .c-act-pill.is-danger {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .c-act-item.is-armed .c-act-pill.is-tertiary {
        border-radius: 18px;
        background: var(--md-sys-color-tertiary, #e2bbdb);
        color: var(--md-sys-color-on-tertiary, #422741);
      }

      .c-act-item.is-armed .c-act-pill.is-danger {
        border-radius: 18px;
        background: var(--md-sys-color-error, #ffb4ab);
        color: var(--md-sys-color-on-error, #690005);
      }

      .c-act-item:active:not(:disabled) .c-act-pill,
      .c-act-item.is-busy .c-act-pill {
        border-radius: 16px;
        transform: scale(0.95);
      }

      .c-act-item:disabled {
        opacity: 0.38;
        cursor: not-allowed;
      }

      .c-act-label {
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        color: var(--md-sys-color-on-surface, #e3e2e9);
        text-align: center;
        white-space: nowrap;
      }

      .c-act-item.is-armed .c-act-label {
        font-weight: 600;
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .c-act-item.is-armed:has(.c-act-pill.is-tertiary) .c-act-label {
        color: var(--md-sys-color-tertiary, #e2bbdb);
      }

      @media (max-width: 360px) {
        .c-action-dock {
          gap: 10px;
        }
        .c-act-pill {
          width: 58px;
          height: 48px;
        }
      }

      /* --- 4. Assist Chip & Minimal Typographic Footer --- */
      .c-assist-wrap {
        display: flex;
        justify-content: center;
      }

      .c-assist-chip {
        height: 32px;
        padding: 0 12px;
        border-radius: 8px;
        background: transparent;
        border: 1px solid var(--md-sys-color-outline-variant, #44474f);
        color: var(--md-sys-color-on-surface, #e3e2e9);
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 100%;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color 140ms ease;
      }

      .c-assist-chip svg {
        width: 16px;
        height: 16px;
        flex-shrink: 0;
        color: var(--md-sys-color-primary, #b1c5ff);
      }

      .c-assist-chip span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .c-assist-chip:hover {
        background: color-mix(in srgb, currentColor 6%, transparent);
      }

      .c-assist-chip:active {
        transform: scale(0.96);
      }

      .c-assist-chip.is-update-available {
        background: var(--md-sys-color-tertiary-container, #5a3d58);
        border-color: transparent;
        color: var(--md-sys-color-on-tertiary-container, #ffd7f7);
        font-weight: 600;
      }

      .c-assist-chip.is-update-available svg {
        color: inherit;
      }

      .c-assist-chip.is-update-available:hover {
        background: var(--md-sys-color-tertiary-container, #5a3d58);
        filter: brightness(1.06);
      }

      .c-footer {
        margin-top: -2px;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: 4px;
        font-size: 12px;
        line-height: 17px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .c-footer-img-btn {
        border: 0;
        padding: 2px 8px;
        border-radius: 8px;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 12px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        max-width: 100%;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          color 160ms ease,
          background-color 140ms ease;
      }

      .c-footer-img-btn:hover {
        background: color-mix(in srgb, currentColor 6%, transparent);
      }

      .c-footer-img-btn svg {
        width: 13px;
        height: 13px;
        flex-shrink: 0;
        opacity: 0.78;
      }

      .c-footer-img-text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .c-footer-img-btn.is-copied {
        color: var(--md-sys-color-primary, #b1c5ff);
        font-weight: 500;
      }

      .c-footer-meta {
        display: flex;
        align-items: center;
        justify-content: center;
        flex-wrap: wrap;
        gap: 2px 6px;
        font-variant-numeric: tabular-nums;
      }

      .c-footer-dot {
        opacity: 0.55;
      }

      .c-footer-seg.is-error-txt {
        color: var(--md-sys-color-error, #ffb4ab);
        font-weight: 600;
      }

      .c-footer-extra-btn {
        border: 0;
        padding: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        text-decoration: underline dotted color-mix(in srgb, currentColor 45%, transparent);
        text-underline-offset: 2px;
      }

      @media (prefers-reduced-motion: reduce) {
        .c-radar-stage.is-running .c-radar-core-svg,
        .c-radar-stage.is-running .c-radar-wave-svg {
          animation: none;
        }
      }

      /* --- Counter Popup (Connected M3 Button Group, No Ring) --- */
      .counter-popup-body {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
        padding: 16px 4px 10px;
      }

      .counter-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }

      .counter-hero-value {
        font-size: 56px;
        line-height: 62px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e9);
      }

      .counter-hero-meta {
        font-size: 13px;
        line-height: 18px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-variant-numeric: tabular-nums;
      }

      .counter-btn-group {
        width: 100%;
      }

      .counter-seg-btn {
        flex: 1 1 0;
        min-width: 0;
        height: 52px;
        --m3e-connected-outer-radius: 26px;
        padding: 0 12px;
        border: 0;
        font: inherit;
        font-size: 14px;
        font-weight: 500;
        letter-spacing: 0.1px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
      }

      .counter-seg-btn::before {
        content: '';
        position: absolute;
        inset: 0;
        background: currentColor;
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--m3e-spring-effects-fast, 150ms cubic-bezier(0.2, 0, 0, 1));
      }

      .counter-seg-btn:hover:not(:disabled)::before {
        opacity: 0.08;
      }

      .counter-seg-btn svg {
        width: 20px;
        height: 20px;
        flex-shrink: 0;
      }

      .counter-seg-btn span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .counter-seg-btn.is-primary {
        background: var(--md-sys-color-primary-container, #2e4379);
        color: var(--md-sys-color-on-primary-container, #dae2ff);
      }

      .counter-seg-btn.is-secondary {
        background: var(--md-sys-color-secondary-container, #3e4659);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
      }

      .counter-seg-btn.is-neutral {
        background: var(--md-sys-color-surface-container-highest, #33353b);
        color: var(--md-sys-color-on-surface, #e2e2e9);
      }

      .counter-seg-btn:disabled {
        opacity: 0.38;
        cursor: default;
      }

      /* --- Input Number Popup (Native M3 Expressive Segmented Slider) --- */
      .num-popup-body {
        display: flex;
        flex-direction: column;
        gap: 18px;
        padding: 16px 4px 10px;
      }

      .num-hero {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }

      .num-hero-value {
        font-size: 46px;
        line-height: 52px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e9);
      }

      .num-hero-unit {
        font-size: 22px;
        font-weight: 500;
        margin-left: 3px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .num-hero-range {
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-variant-numeric: tabular-nums;
      }

      .num-bounds {
        display: flex;
        justify-content: space-between;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        margin-top: -8px;
      }

      .timeline-popup-wrap {
        width: 100%;
        padding-top: 4px;
      }

      /* Input Datetime / Time M3 24h Clock Popup */
      .dt-popup-body {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 18px;
        width: 100%;
        padding-top: 4px;
      }

      .dt-date-group {
        display: flex;
        flex-direction: column;
        gap: 6px;
        width: 100%;
      }

      .dt-date-label {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.02em;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        padding-left: 4px;
      }

      .dt-date-input {
        width: 100%;
        min-height: 56px;
        padding: 8px 16px;
        border: 0;
        border-bottom: 1px solid var(--md-sys-color-on-surface-variant, #c4c6d0);
        border-radius: 4px 4px 0 0;
        background: var(--md-sys-color-surface-container-highest, #36343b);
        color: var(--md-sys-color-on-surface, #e6e1e5);
        caret-color: var(--md-sys-color-primary, #a8c7fa);
        font: inherit;
        font-size: 16px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        box-sizing: border-box;
        outline: none;
        color-scheme: dark;
      }

      .dt-date-input:focus-visible {
        border-bottom: 2px solid var(--md-sys-color-primary, #a8c7fa);
        padding-bottom: 7px;
      }

      .dt-save-btn {
        appearance: none;
        border: 0;
        width: 100%;
        height: 52px;
        border-radius: 26px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font: inherit;
        font-size: 15px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms cubic-bezier(0.2, 0, 0, 1),
          opacity 160ms ease;
      }

      .dt-save-btn:hover:not(:disabled) {
        filter: brightness(1.06);
      }

      .dt-save-btn:active:not(:disabled) {
        transform: scale(0.97);
        border-radius: 14px;
      }

      .dt-save-btn:disabled {
        opacity: 0.6;
        cursor: default;
      }

      .dt-save-icon {
        width: 20px;
        height: 20px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-status-card': M3EStatusCard;
  }
}
