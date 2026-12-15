import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import type {
  HassEntity,
  HomeAssistant,
  M3ERemoteButtonConfig,
  M3ERemoteCardConfig,
  M3ERemoteSelectorConfig,
  M3ERemoteToggleConfig,
} from '../types/home-assistant';
export type {
  M3ERemoteButtonConfig,
  M3ERemoteCardConfig,
  M3ERemoteSelectorConfig,
  M3ERemoteToggleConfig,
};
import { resolveEntityName } from '../utils/entity-display';
import { t } from '../utils/i18n';
import { closeModalDialog, forceCloseDialog, openModalDialog } from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { m3ePress, onM3EGhSegPointerDown, pulseM3EGhSeg } from '../utils/m3e-press';
import {
  executeRemoteCommand,
  findSiblingEntityId,
  type RemoteActionKey,
} from '../utils/remote-commands';
import {
  remoteCustomControlStyles,
  renderRemoteCustomControls,
  type RemoteSelectorRequest,
} from '../utils/remote-custom-controls';
import '../components/m3e-loading-indicator';
import '../components/m3e-option-selector';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';

const CHEVRON_UP_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M7.41 15.41 12 10.83l4.59 4.58L18 14l-6-6-6 6 1.41 1.41Z" />
  </svg>
`;

const CHEVRON_DOWN_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41Z" />
  </svg>
`;

const CHEVRON_LEFT_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12l4.58-4.59Z" />
  </svg>
`;

const CHEVRON_RIGHT_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6-6-6Z" />
  </svg>
`;

@customElement('m3e-remote-card')
export class M3ERemoteCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public hideHeader = false;
  @property({ attribute: false })
  public set remoteConfig(cfg: M3ERemoteCardConfig | undefined) {
    if (cfg) this.setConfig(cfg);
  }
  @state() private _config?: M3ERemoteCardConfig;

  @state() private _padOffsetX = 0;
  @state() private _padOffsetY = 0;
  @state() private _padActive = false;
  @state() private _padTapPulse = false;
  @state() private _selectorSheet: RemoteSelectorRequest | null = null;
  @state() private _pendingSelectorOpt: string | null = null;
  private _pendingSelectorKind: 'source' | 'sound_mode' | 'other' | null = null;
  private _pendingSelectorTimer: number | null = null;

  @query('dialog.source-dialog') private _sourceDialogEl?: HTMLDialogElement;
  @query('.source-dialog-surface') private _sourceSurfaceEl?: HTMLElement;

  private _padPointerId: number | null = null;
  private _padStartX = 0;
  private _padStartY = 0;
  private _padSwiped = false;
  private _padDir: 'dpad_up' | 'dpad_down' | 'dpad_left' | 'dpad_right' | null = null;
  private _padHoldTimer: number | null = null;
  private _padRepeatTimer: number | null = null;
  private _padPulseTimer: number | null = null;
  private readonly _pending = new PendingActionController(this);
  private _prevStates: Record<string, HassEntity | undefined> = {};

  public static getStubConfig(hass?: HomeAssistant): M3ERemoteCardConfig {
    const entity = hass
      ? Object.keys(hass.states).find(
          (id) => id.startsWith('media_player.') || id.startsWith('remote.'),
        )
      : undefined;
    return {
      type: 'custom:m3e-remote-card',
      entity: entity ?? 'media_player.living_room_tv',
      pad_mode: 'touchpad',
      show_touchpad: true,
      show_volume: true,
      show_essentials: true,
      show_transport: true,
      show_channels: false,
      show_source: true,
      show_power: true,
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-remote-card-editor');
    return document.createElement('m3e-remote-card-editor');
  }

  public setConfig(config: M3ERemoteCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-remote-card: you must define an entity');
    }
    this._config = {
      pad_mode: 'touchpad',
      show_volume: true,
      show_transport: true,
      show_channels: false,
      show_source: true,
      show_power: true,
      ...config,
    };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearPendingSelector();
    forceCloseDialog(this._sourceDialogEl, this._sourceSurfaceEl ?? null, () => {
      this._selectorSheet = null;
    });
    this._clearPadTimers();
  }

  public getCardSize(): number {
    return 6;
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: 5,
    };
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('hass') && this.hass && this._config) {
      const status = this._statusEntity;
      const media = this._mediaEntity ?? this._entity;
      this._pending.sync('power', String(status?.state ?? ''));
      this._pending.sync('mute', String(media?.attributes.is_volume_muted === true));
      this._pending.sync('play', String(media?.state ?? ''));
      this._pending.sync('pause', String(media?.state ?? ''));
      this._pending.sync('source', String(media?.attributes.source ?? ''));
      this._pending.sync('sound_mode', String(media?.attributes.sound_mode ?? ''));
    }
    if (
      changedProps.has('_config') ||
      changedProps.has('hideHeader') ||
      changedProps.has('_padOffsetX') ||
      changedProps.has('_padOffsetY') ||
      changedProps.has('_padActive') ||
      changedProps.has('_padTapPulse') ||
      changedProps.has('_selectorSheet') ||
      changedProps.has('_pendingSelectorOpt') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }

    if (changedProps.has('hass') && this.hass && this._config) {
      const watched = new Set<string>([this._config.entity]);
      if (this._config.media_player_entity) watched.add(this._config.media_player_entity);
      if (this._config.status_entity) watched.add(this._config.status_entity);
      if (this._config.remote_entity) watched.add(this._config.remote_entity);
      const mediaId = findSiblingEntityId(this.hass, this._config.entity, 'media_player');
      if (mediaId) watched.add(mediaId);
      for (const btn of this._config.extra_buttons ?? []) {
        if (btn.entity) watched.add(btn.entity);
      }
      for (const tog of this._config.toggles ?? []) {
        if (tog.entity) watched.add(tog.entity);
      }
      for (const sel of this._config.selectors ?? []) {
        const eid = typeof sel === 'string' ? sel : sel.entity;
        if (eid) watched.add(eid);
      }
      for (const ctrl of this._config.remote_custom_controls ?? []) {
        if (ctrl.entity) watched.add(ctrl.entity);
        if (ctrl.state_entity) watched.add(ctrl.state_entity);
        for (const seg of ctrl.segments ?? []) {
          if (seg.entity) watched.add(seg.entity);
        }
      }

      let changed = false;
      for (const id of watched) {
        const next = this.hass.states[id];
        if (this._prevStates[id] !== next) {
          this._prevStates[id] = next;
          changed = true;
        }
      }
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (oldHass?.themes?.darkMode !== this.hass.themes?.darkMode) {
        changed = true;
      }
      return changed;
    }
    return false;
  }

  private get _entity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    return this.hass.states[this._config.entity];
  }

  private get _mediaEntity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    if (
      this._config.media_player_entity &&
      this.hass.states[this._config.media_player_entity]
    ) {
      return this.hass.states[this._config.media_player_entity];
    }
    const id = findSiblingEntityId(this.hass, this._config.entity, 'media_player');
    return id ? this.hass.states[id] : undefined;
  }

  private _runCustomButton(btn: M3ERemoteButtonConfig): void {
    if (!this.hass || !this._config) return;
    triggerHaptic('light');
    if (btn.command?.trim()) {
      const target = this._config.remote_entity || this._config.entity;
      this.hass.callService('remote', 'send_command', {
        entity_id: target,
        command: btn.command.trim(),
        ...(this._config.remote_device ? { device: this._config.remote_device } : {}),
      });
      return;
    }
    const eid = btn.entity?.trim();
    if (!eid) return;
    const domain = eid.split('.')[0];
    if (domain === 'button' || domain === 'input_button') {
      this.hass.callService(domain, 'press', { entity_id: eid });
    } else if (domain === 'script' || domain === 'scene') {
      this.hass.callService(domain, 'turn_on', { entity_id: eid });
    } else if (domain === 'switch' || domain === 'input_boolean') {
      this.hass.callService(domain, 'toggle', { entity_id: eid });
    }
  }

  private _runToggleAction(tog: M3ERemoteToggleConfig, turnOn: boolean): void {
    if (!this.hass || !this._config) return;
    triggerHaptic('light');
    const cmd = (turnOn ? tog.on_command : tog.off_command)?.trim();
    if (cmd) {
      if (cmd.startsWith('script.')) {
        this.hass.callService('script', 'turn_on', { entity_id: cmd });
      } else {
        const target = this._config.remote_entity || this._config.entity;
        this.hass.callService('remote', 'send_command', {
          entity_id: target,
          command: cmd,
          ...(this._config.remote_device ? { device: this._config.remote_device } : {}),
        });
      }
      return;
    }
    const eid = tog.entity?.trim();
    if (!eid) return;
    const domain = eid.split('.')[0];
    this.hass.callService(domain, turnOn ? 'turn_on' : 'turn_off', { entity_id: eid });
  }

  private get _statusEntity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    if (this._config.status_entity && this.hass.states[this._config.status_entity]) {
      return this.hass.states[this._config.status_entity];
    }
    return this._mediaEntity ?? this._entity;
  }

  private _triggerKey(key: RemoteActionKey): void {
    if (!this.hass || !this._config) return;
    triggerHaptic('light');
    executeRemoteCommand(
      this.hass,
      this._config.entity,
      key,
      this._config.remote_buttons,
      this._config.remote_device,
      this._config.remote_entity,
    );
  }

  private _openMoreInfo(entityId: string): void {
    this.dispatchEvent(
      new CustomEvent('hass-more-info', {
        bubbles: true,
        composed: true,
        detail: { entityId },
      }),
    );
  }

  private _clearPendingSelector(): void {
    if (this._pendingSelectorTimer !== null) {
      window.clearTimeout(this._pendingSelectorTimer);
      this._pendingSelectorTimer = null;
    }
    this._pendingSelectorOpt = null;
    this._pendingSelectorKind = null;
  }

  protected updated(): void {
    if (this._pendingSelectorOpt !== null && this._selectorSheet) {
      const targetEnt = this._mediaEntity ?? this._entity;
      const liveVal =
        this._pendingSelectorKind === 'source'
          ? String(targetEnt?.attributes.source ?? '').trim()
          : this._pendingSelectorKind === 'sound_mode'
            ? String(targetEnt?.attributes.sound_mode ?? '').trim()
            : null;
      if (liveVal !== null && liveVal === this._pendingSelectorOpt) {
        this._selectorSheet = { ...this._selectorSheet, current: liveVal };
        this._clearPendingSelector();
        window.setTimeout(() => this._closeSourceDialog(), 120);
      }
    }
  }

  private async _openSelectorDialog(
    req: RemoteSelectorRequest,
    kind: 'source' | 'sound_mode' | 'other' = 'other',
  ): Promise<void> {
    if (this._sourceDialogEl?.open) {
      let isModal = true;
      try {
        isModal = this._sourceDialogEl.matches(':modal');
      } catch {
        // ignore
      }
      if (isModal) return;
    }
    this._clearPendingSelector();
    this._pendingSelectorKind = kind;
    this._selectorSheet = req;
    await this.updateComplete;
    const dlg = this._sourceDialogEl;
    if (!dlg) {
      this._selectorSheet = null;
      return;
    }
    openModalDialog(dlg, this._sourceSurfaceEl ?? null, {
      onRequestClose: () => this._closeSourceDialog(),
      onForceReset: () => {
        this._clearPendingSelector();
        this._selectorSheet = null;
      },
    });
  }

  private _closeSourceDialog(): void {
    this._clearPendingSelector();
    const dlg = this._sourceDialogEl;
    closeModalDialog(dlg, this._sourceSurfaceEl ?? null, () => {
      this._selectorSheet = null;
    });
  }

  private _clearPadTimers(): void {
    if (this._padHoldTimer !== null) {
      window.clearTimeout(this._padHoldTimer);
      this._padHoldTimer = null;
    }
    if (this._padRepeatTimer !== null) {
      window.clearInterval(this._padRepeatTimer);
      this._padRepeatTimer = null;
    }
    if (this._padPulseTimer !== null) {
      window.clearTimeout(this._padPulseTimer);
      this._padPulseTimer = null;
    }
  }

  private _startPadRepeat(dir: 'dpad_up' | 'dpad_down' | 'dpad_left' | 'dpad_right'): void {
    if (this._padHoldTimer !== null) window.clearTimeout(this._padHoldTimer);
    if (this._padRepeatTimer !== null) window.clearInterval(this._padRepeatTimer);
    this._padHoldTimer = window.setTimeout(() => {
      this._padHoldTimer = null;
      this._padRepeatTimer = window.setInterval(() => {
        if (this._padDir === dir) {
          this._triggerKey(dir);
        }
      }, 220);
    }, 420);
  }

  private _onPadPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this._padPointerId = e.pointerId;
    this._padStartX = e.clientX;
    this._padStartY = e.clientY;
    this._padSwiped = false;
    this._padDir = null;
    this._padActive = true;
    this._padOffsetX = 0;
    this._padOffsetY = 0;
  };

  private _onPadPointerMove = (e: PointerEvent): void => {
    if (this._padPointerId !== e.pointerId) return;
    const el = e.currentTarget as HTMLElement;
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - this._padStartX;
    const dy = e.clientY - this._padStartY;

    const maxX = Math.max(24, rect.width / 2 - 28);
    const maxY = Math.max(20, rect.height / 2 - 28);
    this._padOffsetX = Math.max(-maxX, Math.min(maxX, dx * 0.85));
    this._padOffsetY = Math.max(-maxY, Math.min(maxY, dy * 0.85));

    const dist = Math.hypot(dx, dy);
    if (dist >= 24) {
      const dir: 'dpad_up' | 'dpad_down' | 'dpad_left' | 'dpad_right' =
        Math.abs(dx) >= Math.abs(dy)
          ? dx > 0
            ? 'dpad_right'
            : 'dpad_left'
          : dy > 0
            ? 'dpad_down'
            : 'dpad_up';

      if (!this._padSwiped || this._padDir !== dir) {
        this._padSwiped = true;
        this._padDir = dir;
        this._triggerKey(dir);
        this._startPadRepeat(dir);
      }
    }
  };

  private _onPadPointerUp = (e: PointerEvent): void => {
    if (this._padPointerId !== e.pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    const wasSwiped = this._padSwiped;
    this._padPointerId = null;
    this._padActive = false;
    this._padDir = null;
    this._padOffsetX = 0;
    this._padOffsetY = 0;
    if (this._padHoldTimer !== null) {
      window.clearTimeout(this._padHoldTimer);
      this._padHoldTimer = null;
    }
    if (this._padRepeatTimer !== null) {
      window.clearInterval(this._padRepeatTimer);
      this._padRepeatTimer = null;
    }

    if (!wasSwiped && e.type === 'pointerup') {
      this._triggerKey('dpad_center');
      this._padTapPulse = true;
      if (this._padPulseTimer !== null) window.clearTimeout(this._padPulseTimer);
      this._padPulseTimer = window.setTimeout(() => {
        this._padTapPulse = false;
        this._padPulseTimer = null;
      }, 180);
    }
  };

  private _renderHeaderIcon() {
    const ent = this._mediaEntity ?? this._statusEntity ?? this._entity;
    const artUrl = String(
      ent?.attributes.entity_picture_local || ent?.attributes.entity_picture || '',
    ).trim();
    if (artUrl) {
      return html`<img class="header-avatar" src=${artUrl} alt="" />`;
    }
    const customIcon = this._config?.icon;
    if (customIcon && typeof customElements !== 'undefined' && customElements.get('ha-icon')) {
      return html`<ha-icon .icon=${customIcon}></ha-icon>`;
    }
    if (this._config?.use_entity_icon && ent && typeof customElements !== 'undefined') {
      if (customElements.get('ha-state-icon')) {
        return html`<ha-state-icon .hass=${this.hass} .stateObj=${ent}></ha-state-icon>`;
      }
      if (ent.attributes.icon && customElements.get('ha-icon')) {
        return html`<ha-icon .icon=${ent.attributes.icon}></ha-icon>`;
      }
    }
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2Zm0 14H3V5h18v12Z"
        />
      </svg>
    `;
  }

  protected render() {
    if (!this._config) return nothing;
    const ent = this._entity;
    const media = this._mediaEntity;
    const targetEnt = media ?? ent;
    const statusEnt = this._statusEntity;

    const rawState = String(statusEnt?.state ?? '').toLowerCase();
    const isPowerOn =
      Boolean(rawState) &&
      rawState !== 'off' &&
      rawState !== 'standby' &&
      rawState !== 'unavailable' &&
      rawState !== 'unknown';

    const isMuted = targetEnt?.attributes.is_volume_muted === true;
    const mediaState = String(media?.state ?? '').toLowerCase();
    const isPlaying = mediaState === 'playing';
    const isPaused = mediaState === 'paused';

    const currentSource = String(targetEnt?.attributes.source ?? '').trim();
    const appName = String(media?.attributes.app_name ?? '').trim();
    const sourceList = Array.isArray(targetEnt?.attributes.source_list)
      ? Array.from(
          new Set(
            (targetEnt!.attributes.source_list as unknown[])
              .map((s) => String(s ?? '').trim())
              .filter(Boolean),
          ),
        )
      : [];
    const currentSoundMode = String(targetEnt?.attributes.sound_mode ?? '').trim();
    const soundModeList = Array.isArray(targetEnt?.attributes.sound_mode_list)
      ? Array.from(
          new Set(
            (targetEnt!.attributes.sound_mode_list as unknown[])
              .map((s) => String(s ?? '').trim())
              .filter(Boolean),
          ),
        )
      : [];

    const title = resolveEntityName(this.hass, ent, this._config.name) || this._config.entity;
    const stateLabel =
      this.hass && statusEnt?.state && typeof this.hass.formatEntityState === 'function'
        ? this.hass.formatEntityState(statusEnt)
        : rawState
          ? rawState.charAt(0).toUpperCase() + rawState.slice(1)
          : t(this.hass, 'off');
    const subtitle =
      isPowerOn && (appName || currentSource)
        ? `${stateLabel} · ${appName || currentSource}`
        : stateLabel;

    const sf = Number(media?.attributes.supported_features ?? 0);
    const rb = this._config.remote_buttons ?? {};
    const hasRemote = Boolean(
      this._config.remote_entity || this._config.entity.startsWith('remote.'),
    );
    const hasMediaPlayer = Boolean(media);
    const showTouchpad =
      this._config.show_touchpad ??
      (hasRemote || hasMediaPlayer || Boolean(rb.dpad_up || rb.dpad_center));
    const showVolume =
      this._config.show_volume !== false &&
      (hasRemote || Boolean(rb.volume_up || rb.volume_down || (sf & 1024) || (sf & 4) || !hasMediaPlayer));
    const showEssentials = this._config.show_essentials ?? (hasRemote || hasMediaPlayer);
    const showAssist = this._config.show_assistant !== false && (hasRemote || Boolean(rb.assist));
    const showTransport =
      (this._config.show_media_controls ?? this._config.show_transport) !== false &&
      (!hasMediaPlayer || Boolean(rb.play || rb.pause || rb.prev || rb.next || (sf & (1 | 16 | 32 | 16384))));
    const showChannels =
      (this._config.show_channel_rocker ?? this._config.show_channels) === true ||
      Boolean(rb.ch_up || rb.ch_down);
    const showSource =
      (this._config.show_source_chips ?? this._config.show_source) !== false;
    const showPower = this._config.show_power !== false;

    const extraButtons = this._config.extra_buttons ?? [];
    const toggles = this._config.toggles ?? [];
    const guiSelectors: M3ERemoteSelectorConfig[] = (this._config.selectors ?? [])
      .map((s) => (typeof s === 'string' ? { entity: s } : s))
      .filter((s) => Boolean(s.entity));

    return html`
      <ha-card
        class="remote-card is-wide-card ${this._config.transparent ? 'is-transparent' : ''}"
      >
        <!-- Header -->
        ${this.hideHeader
          ? nothing
          : html`
              <div class="remote-header">
                <button
                  type="button"
                  class="header-id"
                  @click=${() => targetEnt && this._openMoreInfo(targetEnt.entity_id)}
                >
                  <span class="header-icon ${isPowerOn ? 'is-on' : ''}">${this._renderHeaderIcon()}</span>
                  <span class="header-meta">
                    <span class="header-title">${title}</span>
                    <span class="header-sub">${subtitle}</span>
                  </span>
                </button>

                <div class="header-actions">
                  ${showPower
                    ? html`
                        <button
                          type="button"
                          class="power-btn ${isPowerOn ? 'is-on' : ''}"
                          aria-label=${isPowerOn ? t(this.hass, 'off') : t(this.hass, 'on')}
                          aria-pressed=${String(isPowerOn)}
                          @click=${() => {
                            this._pending.start('power', String(statusEnt?.state ?? ''));
                            this._triggerKey(isPowerOn ? 'power_off' : 'power_on');
                          }}
                        >
                          ${this._pending.isPending('power')
                            ? html`<m3e-loading-indicator size="22"></m3e-loading-indicator>`
                            : html`
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    fill="currentColor"
                                    d="M13 3h-2v10h2V3Zm4.83 2.17-1.42 1.42A6.92 6.92 0 0 1 19 12c0 3.87-3.13 7-7 7s-7-3.13-7-7c0-2.16.98-4.09 2.58-5.41L6.17 5.17A8.932 8.932 0 0 0 3 12a9 9 0 0 0 18 0c0-2.74-1.23-5.18-3.17-6.83Z"
                                  />
                                </svg>
                              `}
                        </button>
                      `
                    : nothing}
                </div>
              </div>
            `}

        <!-- Hero Zone: Touchpad / D-Pad + Vertical Volume Rocker (dashboard only; popup uses horizontal rows below) -->
        ${showTouchpad || (!this.hideHeader && showVolume)
          ? html`
              <div
                class="hero-grid ${showTouchpad && !this.hideHeader && showVolume ? '' : 'is-single'} ${!showTouchpad && !this.hideHeader && showVolume ? 'is-volume-only' : ''}"
              >
                ${showTouchpad
                  ? this._config.pad_mode === 'dpad'
                    ? html`
                        <div class="dpad-surface" role="group" aria-label="Directional pad">
                          <button
                            type="button"
                            class="dpad-btn is-up"
                            aria-label="Up"
                            @click=${() => this._triggerKey('dpad_up')}
                          >
                            ${CHEVRON_UP_SVG}
                          </button>
                          <button
                            type="button"
                            class="dpad-btn is-left"
                            aria-label="Left"
                            @click=${() => this._triggerKey('dpad_left')}
                          >
                            ${CHEVRON_LEFT_SVG}
                          </button>
                          <button
                            type="button"
                            class="dpad-center"
                            aria-label="Select"
                            @click=${() => this._triggerKey('dpad_center')}
                          >
                            OK
                          </button>
                          <button
                            type="button"
                            class="dpad-btn is-right"
                            aria-label="Right"
                            @click=${() => this._triggerKey('dpad_right')}
                          >
                            ${CHEVRON_RIGHT_SVG}
                          </button>
                          <button
                            type="button"
                            class="dpad-btn is-down"
                            aria-label="Down"
                            @click=${() => this._triggerKey('dpad_down')}
                          >
                            ${CHEVRON_DOWN_SVG}
                          </button>
                        </div>
                      `
                    : html`
                        <div
                          class="remote-touchpad ${this._padActive ? 'is-dragging' : ''}"
                          role="application"
                          aria-label="Navigation touchpad"
                          @pointerdown=${this._onPadPointerDown}
                          @pointermove=${this._onPadPointerMove}
                          @pointerup=${this._onPadPointerUp}
                          @pointercancel=${this._onPadPointerUp}
                        >
                          <span
                            class="touchpad-dot ${this._padActive ? 'is-dragging' : ''} ${this._padTapPulse ? 'is-pulsing' : ''}"
                            style="transform: translate3d(${this._padOffsetX}px, ${this._padOffsetY}px, 0)"
                            aria-hidden="true"
                          ></span>
                        </div>
                      `
                  : nothing}

                ${!this.hideHeader && showVolume
                  ? html`
                      <div class="volume-rocker m3e-connected-group is-vertical" role="group" aria-label="Volume">
                        <button
                          type="button"
                          class="vol-btn m3e-connected-btn"
                          aria-label="Volume up"
                          @pointerdown=${m3ePress}
                          @click=${() => this._triggerKey('volume_up')}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="currentColor" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2Z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          class="vol-btn m3e-connected-btn is-mute ${isMuted ? 'is-muted is-selected' : ''}"
                          aria-label=${isMuted ? t(this.hass, 'unmute') : t(this.hass, 'mute')}
                          aria-pressed=${String(isMuted)}
                          @pointerdown=${m3ePress}
                          @click=${() => {
                            this._pending.start('mute', String(isMuted));
                            this._triggerKey(isMuted ? 'unmute' : 'mute');
                          }}
                        >
                          ${this._pending.isPending('mute')
                            ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                            : isMuted
                              ? html`
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                      fill="currentColor"
                                      d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63Zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71ZM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3ZM12 4 9.91 6.09 12 8.18V4Z"
                                    />
                                  </svg>
                                `
                              : html`
                                  <svg viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                      fill="currentColor"
                                      d="M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02Z"
                                    />
                                  </svg>
                                `}
                        </button>
                        <button
                          type="button"
                          class="vol-btn m3e-connected-btn"
                          aria-label="Volume down"
                          @pointerdown=${m3ePress}
                          @click=${() => this._triggerKey('volume_down')}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="currentColor" d="M19 13H5v-2h14v2Z" />
                          </svg>
                        </button>
                      </div>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        <!-- 3 Essential Navigation Buttons: Back | Home | Assist -->
        ${showEssentials
          ? this.hideHeader
            ? html`
                <div class="popup-nav-row" role="group" aria-label="Navigation">
                  <button
                    type="button"
                    class="popup-circle-btn is-back"
                    aria-label="Back"
                    @pointerdown=${m3ePress}
                    @click=${() => this._triggerKey('back')}
                  >
                    <ha-icon icon="mdi:arrow-left"></ha-icon>
                  </button>

                  <button
                    type="button"
                    class="popup-circle-btn is-home"
                    aria-label="Home"
                    @pointerdown=${m3ePress}
                    @click=${() => this._triggerKey('home')}
                  >
                    <ha-icon icon="mdi:home-outline"></ha-icon>
                  </button>

                  ${showAssist
                    ? html`
                        <button
                          type="button"
                          class="popup-circle-btn is-assist"
                          aria-label="Assistant"
                          @pointerdown=${m3ePress}
                          @click=${() => this._triggerKey('assist')}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="9.2" cy="10.2" r="3.4" fill="currentColor" />
                            <circle cx="16.4" cy="8.4" r="1.7" fill="currentColor" />
                            <circle cx="15.4" cy="13.4" r="2.1" fill="currentColor" />
                            <circle cx="19.5" cy="11.2" r="1" fill="currentColor" />
                          </svg>
                        </button>
                      `
                    : nothing}
                </div>
              `
            : html`
              <div class="essential-row m3e-connected-group">
                <button
                  type="button"
                  class="essential-btn m3e-connected-btn"
                  aria-label="Back"
                  @pointerdown=${m3ePress}
                  @click=${() => this._triggerKey('back')}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2Z"
                    />
                  </svg>
                </button>

                <button
                  type="button"
                  class="essential-btn m3e-connected-btn is-home"
                  aria-label="Home"
                  @pointerdown=${m3ePress}
                  @click=${() => this._triggerKey('home')}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M12 5.69 17 10.19V18h-2v-6H9v6H7v-7.81l5-4.5M12 3 2 12h3v8h6v-6h2v6h6v-8h3L12 3Z"
                    />
                  </svg>
                </button>

                ${showAssist
                  ? html`
                      <button
                        type="button"
                        class="essential-btn m3e-connected-btn is-assist"
                        aria-label="Assistant"
                        @pointerdown=${m3ePress}
                        @click=${() => this._triggerKey('assist')}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <circle cx="9.2" cy="10.2" r="3.4" fill="currentColor" />
                          <circle cx="16.4" cy="8.4" r="1.7" fill="currentColor" />
                          <circle cx="15.4" cy="13.4" r="2.1" fill="currentColor" />
                          <circle cx="19.5" cy="11.2" r="1" fill="currentColor" />
                        </svg>
                      </button>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        ${this.hideHeader && showVolume
          ? html`
              <div class="popup-vol-row" role="group" aria-label="Volume">
                <button
                  type="button"
                  class="popup-circle-btn popup-mute-btn ${isMuted ? 'is-muted' : ''}"
                  aria-label=${isMuted ? t(this.hass, 'unmute') : t(this.hass, 'mute')}
                  aria-pressed=${String(isMuted)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._pending.start('mute', String(isMuted));
                    this._triggerKey(isMuted ? 'unmute' : 'mute');
                  }}
                >
                  ${this._pending.isPending('mute')
                    ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                    : html`<ha-icon icon="mdi:volume-off"></ha-icon>`}
                </button>

                <div class="popup-vol-rocker">
                  <button
                    type="button"
                    class="popup-vol-half is-down"
                    aria-label="Volume down"
                    @pointerdown=${m3ePress}
                    @click=${() => this._triggerKey('volume_down')}
                  >
                    <ha-icon icon="mdi:volume-medium"></ha-icon>
                  </button>
                  <button
                    type="button"
                    class="popup-vol-half is-up"
                    aria-label="Volume up"
                    @pointerdown=${m3ePress}
                    @click=${() => this._triggerKey('volume_up')}
                  >
                    <ha-icon icon="mdi:volume-high"></ha-icon>
                  </button>
                </div>
              </div>
            `
          : nothing}

        <!-- M3 Expressive Transport Row -->
        ${showTransport
          ? html`
              <div class="transport-row m3e-connected-group">
                <button
                  type="button"
                  class="transport-icon m3e-connected-btn is-prev"
                  aria-label=${t(this.hass, 'previous')}
                  @pointerdown=${m3ePress}
                  @click=${() => this._triggerKey('prev')}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M6 6h2v12H6V6Zm3.5 6 8.5 6V6l-8.5 6Z" />
                  </svg>
                </button>

                <button
                  type="button"
                  class="transport-circle m3e-connected-btn ${isPlaying ? 'is-active is-selected' : ''}"
                  aria-label=${t(this.hass, 'play')}
                  aria-pressed=${String(isPlaying)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._pending.start('play', String(media?.state ?? ''));
                    this._triggerKey('play');
                  }}
                >
                  ${this._pending.isPending('play')
                    ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                    : html`
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M8 5.8v12.4c0 .86.94 1.38 1.66.92l9.7-6.2a1.09 1.09 0 0 0 0-1.84l-9.7-6.2C8.94 4.42 8 4.94 8 5.8Z"
                          />
                        </svg>
                      `}
                </button>

                <button
                  type="button"
                  class="transport-circle m3e-connected-btn ${isPaused ? 'is-active is-selected' : ''}"
                  aria-label=${t(this.hass, 'pause')}
                  aria-pressed=${String(isPaused)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._pending.start('pause', String(media?.state ?? ''));
                    this._triggerKey('pause');
                  }}
                >
                  ${this._pending.isPending('pause')
                    ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                    : html`
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <rect x="6.5" y="5" width="3.8" height="14" rx="1.6" fill="currentColor" />
                          <rect x="13.7" y="5" width="3.8" height="14" rx="1.6" fill="currentColor" />
                        </svg>
                      `}
                </button>

                <button
                  type="button"
                  class="transport-icon m3e-connected-btn is-next"
                  aria-label=${t(this.hass, 'next')}
                  @pointerdown=${m3ePress}
                  @click=${() => this._triggerKey('next')}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="currentColor" d="M16 6h2v12h-2V6ZM6 18l8.5-6L6 6v12Z" />
                  </svg>
                </button>
              </div>
            `
          : nothing}

        <!-- Optional Channel Rocker -->
        ${showChannels
          ? html`
              <div class="channel-pill">
                <button
                  type="button"
                  class="channel-btn"
                  aria-label="Channel down"
                  @click=${() => this._triggerKey('ch_down')}
                >
                  ${CHEVRON_DOWN_SVG}
                </button>
                <span class="channel-label">CH</span>
                <button
                  type="button"
                  class="channel-btn"
                  aria-label="Channel up"
                  @click=${() => this._triggerKey('ch_up')}
                >
                  ${CHEVRON_UP_SVG}
                </button>
              </div>
            `
          : nothing}

        <!-- Extra Buttons -->
        ${extraButtons.length > 0
          ? html`
              <div class="extra-btn-grid">
                ${extraButtons.map(
                  (btn) => html`
                    <button
                      type="button"
                      class="extra-btn"
                      @click=${() => this._runCustomButton(btn)}
                    >
                      ${btn.icon ? html`<ha-icon .icon=${btn.icon}></ha-icon>` : nothing}
                      <span>${btn.name || btn.command || btn.entity}</span>
                    </button>
                  `,
                )}
              </div>
            `
          : nothing}

        <!-- Penultimate: Dual On/Off Pill Toggles -->
        ${toggles.length > 0
          ? html`
              <div class="toggles-stack">
                ${toggles.map((tog) => {
                  const tEnt = tog.entity ? this.hass?.states[tog.entity] : undefined;
                  const hasState = Boolean(
                    tEnt && tEnt.state !== 'unavailable' && tEnt.state !== 'unknown',
                  );
                  const isOn = hasState && tEnt!.state === 'on';
                  return html`
                    <div class="m3e-gh-segmented toggle-split-gh" role="group">
                      <button
                        type="button"
                        class="m3e-gh-seg-btn ${hasState && isOn ? 'is-selected' : ''}"
                        aria-pressed=${String(hasState && isOn)}
                        @pointerdown=${onM3EGhSegPointerDown}
                        @click=${(e: MouseEvent) => {
                          if (!hasState) pulseM3EGhSeg(e.currentTarget as HTMLElement, 650);
                          this._runToggleAction(tog, true);
                        }}
                      >
                        <span>${tog.on_label || t(this.hass, 'on')}</span>
                      </button>
                      <button
                        type="button"
                        class="m3e-gh-seg-btn ${hasState && !isOn ? 'is-selected' : ''}"
                        aria-pressed=${String(hasState && !isOn)}
                        @pointerdown=${onM3EGhSegPointerDown}
                        @click=${(e: MouseEvent) => {
                          if (!hasState) pulseM3EGhSeg(e.currentTarget as HTMLElement, 650);
                          this._runToggleAction(tog, false);
                        }}
                      >
                        <span>${tog.off_label || t(this.hass, 'off')}</span>
                      </button>
                    </div>
                  `;
                })}
              </div>
            `
          : nothing}

        <!-- Custom Native Buttons, Segmented Pills & Selectors -->
        ${renderRemoteCustomControls(
          this.hass,
          this._config.entity,
          this._config.remote_custom_controls,
          this._config.remote_buttons,
          this._config.remote_device,
          (req) => this._openSelectorDialog(req),
          (eid) => this._openMoreInfo(eid),
          this._config.remote_entity,
        )}

        <!-- Bottom Selectors Grid (max 2 per row: built-in player + GUI selectors) -->
        ${(() => {
          const builtInSources = showSource && sourceList.length > 0 && Boolean(media);
          const builtInSound = showSource && soundModeList.length > 0 && Boolean(media);
          if (!builtInSources && !builtInSound && guiSelectors.length === 0) return nothing;
          return html`
            <div class="bottom-selector-grid">
              ${builtInSources
                ? html`
                    <button
                      type="button"
                      class="bottom-selector-chip"
                      @click=${() => {
                        this._openSelectorDialog(
                          {
                            title: t(this.hass, 'sources'),
                            options: sourceList,
                            current: currentSource,
                            onSelect: (src: string) => {
                              this.hass?.callService('media_player', 'select_source', {
                                entity_id: media!.entity_id,
                                source: src,
                              });
                            },
                          },
                          'source',
                        );
                      }}
                    >
                      <ha-icon icon="mdi:import"></ha-icon>
                      <span class="bottom-sel-label">${currentSource || t(this.hass, 'sources')}</span>
                      <span class="source-chip-chevron">${CHEVRON_DOWN_SVG}</span>
                    </button>
                  `
                : nothing}

              ${builtInSound
                ? html`
                    <button
                      type="button"
                      class="bottom-selector-chip"
                      @click=${() => {
                        this._openSelectorDialog(
                          {
                            title: 'Sound mode',
                            options: soundModeList,
                            current: currentSoundMode,
                            onSelect: (mode: string) => {
                              this.hass?.callService('media_player', 'select_sound_mode', {
                                entity_id: media!.entity_id,
                                sound_mode: mode,
                              });
                            },
                          },
                          'sound_mode',
                        );
                      }}
                    >
                      <ha-icon icon="mdi:equalizer"></ha-icon>
                      <span class="bottom-sel-label">${currentSoundMode || 'Sound mode'}</span>
                      <span class="source-chip-chevron">${CHEVRON_DOWN_SVG}</span>
                    </button>
                  `
                : nothing}

              ${guiSelectors.map((sel) => {
                const sEnt = this.hass?.states[sel.entity];
                const opts = Array.isArray(sEnt?.attributes.options)
                  ? (sEnt!.attributes.options as unknown[]).map((o) => String(o))
                  : [];
                const cur = String(sEnt?.state ?? '');
                const label =
                  sel.name || String(sEnt?.attributes.friendly_name || sel.entity);
                return html`
                  <button
                    type="button"
                    class="bottom-selector-chip"
                    ?disabled=${opts.length === 0}
                    @click=${() => {
                      if (!opts.length) return;
                      this._openSelectorDialog(
                        {
                          title: label,
                          options: opts,
                          current: cur,
                          onSelect: (val: string) => {
                            const domain = sel.entity.split('.')[0];
                            this.hass?.callService(domain, 'select_option', {
                              entity_id: sel.entity,
                              option: val,
                            });
                          },
                        },
                        'other',
                      );
                    }}
                  >
                    <ha-icon icon=${sel.icon || 'mdi:tune-variant'}></ha-icon>
                    <span class="bottom-sel-label">${cur && cur !== 'unknown' ? cur : label}</span>
                    <span class="source-chip-chevron">${CHEVRON_DOWN_SVG}</span>
                  </button>
                `;
              })}
            </div>
          `;
        })()}
      </ha-card>

      <!-- Unified Selector Sheet Dialog (Sources, Sound Mode & Custom Selectors) -->
      <dialog
        class="m3e-dialog source-dialog"
        @click=${(e: MouseEvent) => {
          if (e.target === this._sourceDialogEl) this._closeSourceDialog();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closeSourceDialog();
        }}
        @touchmove=${guardDialogTouchMove}
      >
        <div class="m3e-dialog-surface source-dialog-surface">
          <m3e-option-selector
            variant="standard"
            .sheetTitle=${this._selectorSheet?.title ?? t(this.hass, 'sources')}
            .options=${(this._selectorSheet?.options ?? []).map((opt) => ({
              value: opt,
              label: opt,
            }))}
            .selectedValue=${this._selectorSheet?.current ?? ''}
            .pendingValue=${this._pendingSelectorOpt ?? ''}
            @m3e-select=${(e: CustomEvent<{ value: string }>) => {
              const val = e.detail.value;
              if (val === this._selectorSheet?.current) {
                this._closeSourceDialog();
                return;
              }
              this._selectorSheet?.onSelect(val);
              if (this._pendingSelectorKind === 'source' || this._pendingSelectorKind === 'sound_mode') {
                if (this._pendingSelectorTimer !== null) {
                  window.clearTimeout(this._pendingSelectorTimer);
                }
                this._pendingSelectorOpt = val;
                this._pendingSelectorTimer = window.setTimeout(() => {
                  this._pendingSelectorTimer = null;
                  this._pendingSelectorOpt = null;
                }, 6000);
              } else {
                this._closeSourceDialog();
              }
            }}
            @m3e-close=${() => this._closeSourceDialog()}
          ></m3e-option-selector>
        </div>
      </dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    remoteCustomControlStyles,
    css`
      :host {
        display: block;
      }

      ha-card.remote-card {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
        overflow: hidden;
        /* Singular design choice: disable outer card press bounce for the Remote card */
        transform: none !important;
      }

      ha-card.remote-card.is-transparent {
        --ha-card-background: transparent;
        --ha-card-box-shadow: none;
        --ha-card-border-width: 0px;
        --ha-card-border-color: transparent;
        background: transparent !important;
        box-shadow: none !important;
        border: 0 !important;
        padding: 4px 0;
      }

      /* Header */
      .remote-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .header-id {
        flex: 1 1 auto;
        min-width: 0;
        border: 0;
        padding: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        text-align: left;
        display: flex;
        align-items: center;
        gap: 12px;
        cursor: pointer;
      }

      .header-icon {
        flex: 0 0 46px;
        width: 46px;
        height: 46px;
        border-radius: 50%;
        overflow: hidden;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        transition:
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .header-avatar {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .header-icon.is-on {
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .header-icon svg,
      .header-icon ha-icon,
      .header-icon ha-state-icon {
        width: 24px;
        height: 24px;
        --mdc-icon-size: 24px;
      }

      .header-meta {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .header-title {
        font-size: 16px;
        font-weight: 600;
        line-height: 1.25;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .header-sub {
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .header-actions {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .power-btn {
        width: 68px;
        height: 48px;
        border: 0;
        padding: 0;
        border-radius: 24px;
        background: var(--md-sys-color-surface-container-highest, #33353b);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius 160ms cubic-bezier(0.2, 0, 0, 1),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .power-btn.is-on {
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
        border-radius: 24px;
      }

      .power-btn:hover:not(.is-on) {
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #e3e2e6) 8%,
          var(--md-sys-color-surface-container-highest, #33353b)
        );
      }

      .power-btn:active {
        transform: scale(0.92);
        border-radius: 16px;
      }

      .power-btn svg {
        width: 26px;
        height: 26px;
      }

      /* Unified Selector Chips Row right below entity header */
      .selector-strip {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
      }

      .source-chip {
        flex: 1 1 0;
        min-width: 0;
        height: 40px;
        padding: 0 12px 0 14px;
        border: 0;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius 160ms cubic-bezier(0.2, 0, 0, 1),
          background-color var(--m3e-spring-effects-fast);
      }

      .source-chip:only-child {
        flex: 0 1 auto;
        max-width: 100%;
      }

      .source-chip:hover {
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #e3e2e6) 8%,
          var(--md-sys-color-surface-container-high, #282930)
        );
      }

      .source-chip:active {
        transform: scale(0.96);
        border-radius: 12px;
      }

      .source-chip-icon {
        width: 18px;
        height: 18px;
        flex: 0 0 18px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .source-chip-label {
        flex: 1 1 auto;
        min-width: 0;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .source-chip-chevron {
        display: inline-flex;
        width: 18px;
        height: 18px;
        flex: 0 0 18px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .source-chip-chevron svg {
        width: 18px;
        height: 18px;
      }

      /* Extra Buttons & Toggles & Bottom Selectors (max 2 per row) */
      .extra-btn-grid,
      .bottom-selector-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        width: 100%;
      }

      .extra-btn-grid > :only-child,
      .bottom-selector-grid > :only-child {
        grid-column: 1 / -1;
      }

      .extra-btn,
      .bottom-selector-chip {
        height: 44px;
        padding: 0 14px;
        border: 0;
        border-radius: 22px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .bottom-selector-chip {
        justify-content: flex-start;
      }

      .extra-btn:active,
      .bottom-selector-chip:active {
        transform: scale(0.96);
      }

      .extra-btn ha-icon,
      .bottom-selector-chip ha-icon {
        --mdc-icon-size: 18px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        flex-shrink: 0;
      }

      .bottom-sel-label {
        flex: 1 1 auto;
        min-width: 0;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .toggles-stack {
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: 100%;
      }

      .toggle-split-gh {
        --m3e-gh-seg-height: 48px;
      }

      /* Hero 2-Column Zone */
      .hero-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 68px;
        gap: 12px;
        align-items: stretch;
      }

      .hero-grid.is-single {
        grid-template-columns: 1fr;
      }

      .hero-grid.is-volume-only {
        display: flex;
        justify-content: center;
        padding: 4px 0;
      }

      .hero-grid.is-volume-only .volume-rocker {
        width: 112px;
        height: 224px;
      }

      .hero-grid.is-volume-only .vol-btn {
        --m3e-connected-outer-radius: 56px;
      }

      /* Gesture Touchpad */
      .remote-touchpad {
        position: relative;
        width: 100%;
        height: 204px;
        min-height: 204px;
        border-radius: 26px;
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
          transform 160ms cubic-bezier(0.2, 0, 0, 1),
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

      /* Alternative 4-Way D-Pad */
      .dpad-surface {
        height: 204px;
        border-radius: 26px;
        background: var(--md-sys-color-surface-container-high, #282930);
        display: grid;
        grid-template-columns: 1fr 56px 1fr;
        grid-template-rows: 1fr 56px 1fr;
        place-items: center;
        padding: 8px;
      }

      .dpad-btn {
        width: 100%;
        height: 100%;
        border: 0;
        border-radius: 18px;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .dpad-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .dpad-btn:active {
        transform: scale(0.92);
      }

      .dpad-btn svg {
        width: 26px;
        height: 26px;
      }

      .dpad-btn.is-up {
        grid-column: 2;
        grid-row: 1;
      }
      .dpad-btn.is-left {
        grid-column: 1;
        grid-row: 2;
      }
      .dpad-btn.is-right {
        grid-column: 3;
        grid-row: 2;
      }
      .dpad-btn.is-down {
        grid-column: 2;
        grid-row: 3;
      }

      .dpad-center {
        grid-column: 2;
        grid-row: 2;
        width: 54px;
        height: 54px;
        border: 0;
        border-radius: 50%;
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
        font: inherit;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .dpad-center:active {
        transform: scale(0.9);
        border-radius: 16px;
      }

      /* Vertical Connected M3 Expressive Volume Rocker */
      .volume-rocker {
        height: 204px;
        background: transparent;
        display: flex;
        flex-direction: column;
        padding: 0;
      }

      .vol-btn {
        flex: 1 1 0;
        border: 0;
        --m3e-connected-outer-radius: 34px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .vol-btn::before {
        content: '';
        position: absolute;
        inset: 0;
        background: currentColor;
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .vol-btn:hover::before {
        opacity: 0.08;
      }

      .vol-btn.is-muted {
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .vol-btn svg {
        position: relative;
        z-index: 1;
        width: 22px;
        height: 22px;
      }

      /* Connected M3 Expressive Navigation Group (Back | Home | Assist) */
      .essential-row {
        width: 100%;
      }

      .essential-btn {
        flex: 1 1 0;
        height: 54px;
        border: 0;
        padding: 0;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .essential-btn::before {
        content: '';
        position: absolute;
        inset: 0;
        background: currentColor;
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .essential-btn:hover::before {
        opacity: 0.08;
      }

      .essential-btn.is-home {
        flex: 1.25 1 0;
        background: var(--md-sys-color-secondary-container, #3b4858);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .essential-btn.is-assist {
        background: var(--md-sys-color-tertiary-container, #573e5c);
        color: var(--md-sys-color-on-tertiary-container, #fad8fd);
      }

      .essential-btn svg {
        position: relative;
        z-index: 1;
        width: 22px;
        height: 22px;
      }

      .essential-btn.is-home svg {
        width: 24px;
        height: 24px;
      }

      /* Connected M3 Expressive Transport Group (Prev | Play | Pause | Next) */
      .transport-row {
        width: 100%;
      }

      .transport-icon,
      .transport-circle {
        flex: 1 1 0;
        height: 48px;
        border: 0;
        padding: 0;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        cursor: pointer;
        display: grid;
        place-items: center;
      }

      .transport-icon::before,
      .transport-circle::before {
        content: '';
        position: absolute;
        inset: 0;
        background: currentColor;
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .transport-icon:hover::before,
      .transport-circle:hover::before {
        opacity: 0.08;
      }

      .transport-icon {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .transport-circle.is-active {
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .transport-icon svg,
      .transport-circle svg {
        position: relative;
        z-index: 1;
        width: 22px;
        height: 22px;
      }

      /* Channel Pill */
      .channel-pill {
        height: 50px;
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-surface-container-high, #282930);
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 8px;
      }

      .channel-btn {
        width: 42px;
        height: 42px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .channel-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .channel-btn:active {
        transform: scale(0.9);
      }

      .channel-btn svg {
        width: 22px;
        height: 22px;
      }

      .channel-label {
        font-size: 14px;
        font-weight: 600;
        letter-spacing: 0.04em;
      }

      /* Source Sheet Dialog (inherits universal desktop modal + mobile bottom sheet) */
      dialog.source-dialog {
        --m3e-dialog-max-width: 400px;
        --m3e-dialog-mobile-max-height: 100dvh;
      }

      .source-dialog-surface {
        padding: 16px;
        gap: 12px;
        overflow: hidden;
      }

      .source-dialog-surface m3e-option-selector {
        flex: 1 1 auto;
        min-height: 0;
      }

      @media (max-width: 600px) {
        .source-dialog-surface {
          padding: 18px 16px calc(22px + env(safe-area-inset-bottom, 0px));
        }

        dialog.source-dialog.is-fullscreen-sheet .source-dialog-surface {
          padding-top: calc(18px + env(safe-area-inset-top, 0px));
        }
      }

      .source-dialog-header {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 16px;
        font-weight: 600;
      }

      .dialog-close-btn {
        width: 36px;
        height: 36px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: inherit;
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .dialog-close-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .dialog-close-btn svg {
        width: 22px;
        height: 22px;
      }

      .source-list {
        display: flex;
        flex-direction: column;
        gap: 8px;
        overflow-y: auto;
      }

      .source-option {
        min-height: 48px;
        padding: 0 18px;
        border: 0;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: inherit;
        font: inherit;
        font-size: 14.5px;
        font-weight: 500;
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius 160ms cubic-bezier(0.2, 0, 0, 1),
          background-color var(--m3e-spring-effects-fast);
      }

      .source-option:active {
        transform: scale(0.98);
      }

      .source-option.is-selected {
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
        font-weight: 600;
      }

      .check-mark {
        font-weight: 700;
      }

      /* Google Home Native Remote Popup Rows (circular nav + mute + 1px divided volume rocker) */
      .popup-nav-row {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 18px;
        width: 100%;
        padding-block: 4px;
      }

      .popup-circle-btn {
        flex: 0 0 64px;
        width: 64px;
        height: 64px;
        border: 0;
        padding: 0;
        border-radius: 50%;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        position: relative;
        overflow: hidden;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .popup-circle-btn ha-icon {
        --mdc-icon-size: 24px;
      }

      .popup-circle-btn svg {
        width: 24px;
        height: 24px;
      }

      .popup-circle-btn.is-home {
        flex: 0 0 88px;
        width: 88px;
        height: 88px;
      }

      .popup-circle-btn.is-home ha-icon {
        --mdc-icon-size: 28px;
      }

      .popup-circle-btn.is-assist {
        background: var(--md-sys-color-inverse-surface, #f2f0f4);
        color: var(--md-sys-color-inverse-on-surface, #1b1b1f);
      }

      .popup-circle-btn.is-muted {
        background: var(--md-sys-color-secondary-container, #384359);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
      }

      .popup-vol-row {
        display: flex;
        align-items: center;
        gap: 16px;
        width: 100%;
      }

      .popup-vol-rocker {
        flex: 1 1 auto;
        min-width: 0;
        height: 64px;
        border-radius: 9999px;
        overflow: hidden;
        display: grid;
        grid-template-columns: 1fr 1fr;
        background: var(--md-sys-color-surface-container-high, #282930);
      }

      .popup-vol-half {
        border: 0;
        padding: 0;
        margin: 0;
        height: 100%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        position: relative;
        overflow: hidden;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }

      .popup-vol-half ha-icon {
        --mdc-icon-size: 24px;
      }

      .popup-vol-half.is-down {
        border-radius: 9999px 0 0 9999px;
        border-right: 1px solid var(--md-sys-color-outline-variant, #44464f);
      }

      .popup-vol-half.is-up {
        border-radius: 0 9999px 9999px 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-remote-card': M3ERemoteCard;
  }
}
