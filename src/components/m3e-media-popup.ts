import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3EHeaderActionConfig,
  M3EPopupHeaderConfig,
} from '../types/home-assistant';
import {
  clearSubSheet,
  closeModalDialog,
  forceCloseDialog,
  handoffToNativeDialog,
  openModalDialog,
  popSubSheet,
  pushSubSheet,
} from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { renderMediaBrandBadge } from '../utils/media-brand';
import { ArtworkPalette, extractArtworkPalette } from '../utils/artwork-color';
import { t } from '../utils/i18n';
import { PendingActionController } from '../utils/pending-action';
import { startSheetDrag } from '../utils/sheet-drag';
import { m3ePress } from '../utils/m3e-press';
import './m3e-loading-indicator';
import './m3e-option-selector';
import './m3e-popup-header';
import './m3e-slider';

const SUPPORT_VOLUME_SET = 4;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s < 10 ? `0${s}` : String(s);
  if (h > 0) {
    const mm = m < 10 ? `0${m}` : String(m);
    return `${h}:${mm}:${ss}`;
  }
  return `${m}:${ss}`;
}

@customElement('m3e-media-popup')
export class M3EMediaPopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ attribute: false }) public playerIds: string[] = [];
  @property({ attribute: false }) public headerConfig?: M3EPopupHeaderConfig;
  @property({ type: Boolean }) public fullscreen = false;

  @state() private _open = false;
  @state() private _castSheetOpen = false;
  @state() private _castSheetClosing = false;
  @state() private _pendingSource: string | null = null;
  @state() private _nowTick = Date.now();
  @state() private _scrubbing = false;
  @state() private _scrubPct: number | null = null;
  @state() private _volDragging = false;
  @state() private _volPct: number | null = null;
  @state() private _palette: ArtworkPalette | null = null;

  @query('dialog.media-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.dialog-surface') private _dialogSurfaceEl?: HTMLDivElement;
  @query('.artwork-frame') private _artworkFrameEl?: HTMLDivElement;
  @query('.meta-block') private _metaBlockEl?: HTMLDivElement;

  private _tickTimer: number | null = null;
  private _volPendingTimer: number | null = null;
  private _seekPendingTimer: number | null = null;
  private _castSheetCloseTimer: number | null = null;
  private _pendingSourceTimer: number | null = null;
  private _volBaseline: unknown = undefined;
  private _seekBaseline: unknown = undefined;
  private _lastArtworkUrl = '';
  private _lastTrackKey = '';
  private _pendingTrackDir: 'next' | 'prev' = 'next';
  private _castSheetToken: number | null = null;
  private readonly _pending = new PendingActionController(this);

  private _clearCastCloseTimer(): void {
    if (this._castSheetCloseTimer !== null) {
      window.clearTimeout(this._castSheetCloseTimer);
      this._castSheetCloseTimer = null;
    }
  }

  private _clearPendingSource(): void {
    if (this._pendingSourceTimer !== null) {
      window.clearTimeout(this._pendingSourceTimer);
      this._pendingSourceTimer = null;
    }
    this._pendingSource = null;
  }

  private _openCastSheet(): void {
    this._clearCastCloseTimer();
    this._castSheetClosing = false;
    if (!this._castSheetOpen) {
      clearSubSheet(this._castSheetToken);
      this._castSheetToken = pushSubSheet(() => this._closeCastSheet(true));
    }
    this._castSheetOpen = true;
  }

  private _closeCastSheet(fromBack = false): void {
    if (!this._castSheetOpen || this._castSheetClosing) return;
    if (!fromBack) {
      popSubSheet(this._castSheetToken);
    }
    this._castSheetToken = null;
    this._castSheetClosing = true;
    this._clearCastCloseTimer();
    this._castSheetCloseTimer = window.setTimeout(() => {
      this._castSheetCloseTimer = null;
      this._castSheetClosing = false;
      this._castSheetOpen = false;
    }, 320);
  }

  public async open(originRect?: DOMRect, openCastSheet = false): Promise<void> {
    if (this._open && this._dialogEl?.open) {
      let isModal = true;
      try {
        isModal = this._dialogEl.matches(':modal');
      } catch {
        // ignore
      }
      if (isModal) {
        if (openCastSheet) this._openCastSheet();
        return;
      }
      this._open = false;
    }
    window.getSelection()?.removeAllRanges();
    this._clearCastCloseTimer();
    clearSubSheet(this._castSheetToken);
    this._castSheetToken = null;
    this._castSheetClosing = false;
    this._castSheetOpen = openCastSheet;
    this._open = true;
    this._nowTick = Date.now();
    await this.updateComplete;

    const dialog = this._dialogEl;
    if (!dialog) {
      this._open = false;
      this._castSheetOpen = false;
      return;
    }
    openModalDialog(dialog, this._dialogSurfaceEl, {
      originRect,
      onRequestClose: () => this.close(),
      onForceReset: () => {
        this._stopTicker();
        this._clearCastCloseTimer();
        clearSubSheet(this._castSheetToken);
        this._castSheetToken = null;
        this._castSheetClosing = false;
        this._open = false;
        this._castSheetOpen = false;
      },
    });
    if (openCastSheet) {
      this._castSheetToken = pushSubSheet(() => this._closeCastSheet(true));
    }
  }

  public close(): void {
    this._stopTicker();
    this._clearCastCloseTimer();
    this._clearPendingSource();
    clearSubSheet(this._castSheetToken);
    this._castSheetToken = null;
    this._castSheetClosing = false;
    closeModalDialog(this._dialogEl, this._dialogSurfaceEl, () => {
      this._open = false;
      this._castSheetOpen = false;
    });
  }

  public forceClose(): void {
    this._stopTicker();
    this._clearCastCloseTimer();
    this._clearPendingSource();
    clearSubSheet(this._castSheetToken);
    this._castSheetToken = null;
    this._castSheetClosing = false;
    forceCloseDialog(this._dialogEl, this._dialogSurfaceEl, () => {
      this._open = false;
      this._castSheetOpen = false;
    });
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this.forceClose();
    if (this._volPendingTimer !== null) {
      window.clearTimeout(this._volPendingTimer);
      this._volPendingTimer = null;
    }
    if (this._seekPendingTimer !== null) {
      window.clearTimeout(this._seekPendingTimer);
      this._seekPendingTimer = null;
    }
  }

  protected updated(_changedProps: PropertyValues): void {
    const entity = this._entity;
    if (entity) {
      this._pending.sync('play', String(entity.state ?? ''));
      this._pending.sync('mute', String(entity.attributes.is_volume_muted === true));
      this._pending.sync('shuffle', String(Boolean(entity.attributes.shuffle)));
      this._pending.sync('repeat', String(entity.attributes.repeat ?? 'off'));
      this._pending.sync('source', String(entity.attributes.source ?? ''));
      if (this._pendingSource !== null && String(entity.attributes.source ?? '') === this._pendingSource) {
        this._clearPendingSource();
      }
      if (!this._volDragging && this._volPct !== null) {
        const curVol = entity.attributes.volume_level;
        if (curVol !== this._volBaseline) {
          if (this._volPendingTimer !== null) {
            window.clearTimeout(this._volPendingTimer);
            this._volPendingTimer = null;
          }
          this._volPct = null;
        }
      }
      if (!this._scrubbing && this._scrubPct !== null) {
        const curPos = `${entity.attributes.media_position ?? ''}|${entity.attributes.media_position_updated_at ?? ''}`;
        if (curPos !== this._seekBaseline) {
          if (this._seekPendingTimer !== null) {
            window.clearTimeout(this._seekPendingTimer);
            this._seekPendingTimer = null;
          }
          this._scrubPct = null;
        }
      }
    }
    const isPlaying = this._open && entity?.state === 'playing';
    if (isPlaying && this._duration > 0 && !this._scrubbing) {
      this._startTicker();
    } else {
      this._stopTicker();
    }

    if (this._open && entity) {
      const trackKey = `${entity.entity_id}|${String(entity.attributes.media_title ?? '')}|${String(entity.attributes.entity_picture ?? '')}`;
      if (this._lastTrackKey && trackKey !== this._lastTrackKey) {
        this._animateTrackTransition(this._pendingTrackDir);
      }
      this._lastTrackKey = trackKey;

      const artUrl = String(
        entity.attributes.entity_picture_local || entity.attributes.entity_picture || '',
      ).trim();
      if (artUrl !== this._lastArtworkUrl) {
        this._lastArtworkUrl = artUrl;
        if (artUrl) {
          void extractArtworkPalette(artUrl).then((pal) => {
            if (this._lastArtworkUrl === artUrl) this._palette = pal;
          });
        } else {
          this._palette = null;
        }
      }
    } else {
      this._lastTrackKey = '';
    }
  }

  private _animateTrackTransition(dir: 'next' | 'prev'): void {
    const offset = dir === 'next' ? 28 : -28;
    const easing = 'cubic-bezier(0.05, 0.7, 0.1, 1.0)';
    this._artworkFrameEl?.animate(
      [
        { transform: `translateX(${offset}px) scale(0.92)`, opacity: 0.35 },
        { transform: 'translateX(0px) scale(1)', opacity: 1 },
      ],
      { duration: 340, easing },
    );
    this._metaBlockEl?.animate(
      [
        { transform: `translateX(${offset * 0.65}px)`, opacity: 0.25 },
        { transform: 'translateX(0px)', opacity: 1 },
      ],
      { duration: 300, easing },
    );
  }

  private _skipTrack(dir: 'next' | 'prev'): void {
    this._pendingTrackDir = dir;
    this._call(dir === 'next' ? 'media_next_track' : 'media_previous_track');
  }

  private _startTicker(): void {
    if (this._tickTimer !== null) return;
    this._tickTimer = window.setInterval(() => {
      this._nowTick = Date.now();
    }, 1000);
  }

  private _stopTicker(): void {
    if (this._tickTimer !== null) {
      window.clearInterval(this._tickTimer);
      this._tickTimer = null;
    }
  }

  private get _entity(): HassEntity | undefined {
    if (!this.hass || !this.entityId) return undefined;
    return this.hass.states[this.entityId];
  }

  private get _duration(): number {
    const d = this._entity?.attributes.media_duration;
    return typeof d === 'number' && d > 0 ? d : 0;
  }

  private get _currentPosition(): number {
    const entity = this._entity;
    const dur = this._duration;
    if (!entity || dur <= 0) return 0;
    const base =
      typeof entity.attributes.media_position === 'number' ? entity.attributes.media_position : 0;
    if (entity.state !== 'playing') return Math.max(0, Math.min(dur, base));
    const updatedAt = entity.attributes.media_position_updated_at;
    if (typeof updatedAt === 'string') {
      const ts = Date.parse(updatedAt);
      if (!Number.isNaN(ts)) {
        return Math.max(0, Math.min(dur, base + Math.max(0, (this._nowTick - ts) / 1000)));
      }
    }
    return Math.max(0, Math.min(dur, base));
  }

  private get _progressPct(): number {
    if (this._scrubPct !== null) return this._scrubPct;
    if (this._duration <= 0) return 0;
    return Math.max(0, Math.min(100, (this._currentPosition / this._duration) * 100));
  }

  private get _volumePct(): number {
    if (this._volPct !== null) return this._volPct;
    const v = this._entity?.attributes.volume_level;
    return typeof v === 'number' ? Math.round(v * 100) : 0;
  }

  private _call(service: string, data: Record<string, unknown> = {}, targetId?: string): void {
    const eid = targetId || this.entityId;
    if (!this.hass || !eid) return;
    this.hass.callService('media_player', service, { entity_id: eid, ...data });
  }

  private _openMoreInfo(view?: 'info' | 'history' | 'settings'): void {
    const eid = this.entityId;
    if (!eid) return;
    handoffToNativeDialog(
      this._dialogEl,
      this._dialogSurfaceEl ?? null,
      () => {
        this.forceClose();
      },
      () => {
        this.dispatchEvent(
          new CustomEvent('hass-more-info', {
            detail: view ? { entityId: eid, view } : { entityId: eid },
            bubbles: true,
            composed: true,
          }),
        );
      },
    );
  }

  private _cycleRepeat(): void {
    const cur = String(this._entity?.attributes.repeat ?? 'off').toLowerCase();
    const next = cur === 'off' ? 'all' : cur === 'all' ? 'one' : 'off';
    this._pending.start('repeat', String(this._entity?.attributes.repeat ?? 'off'));
    this._call('repeat_set', { repeat: next });
  }

  private _toggleShuffle(): void {
    const cur = Boolean(this._entity?.attributes.shuffle);
    this._pending.start('shuffle', String(cur));
    this._call('shuffle_set', { shuffle: !cur });
  }

  /* Seek slider pointer handlers */
  private _pctFromX(clientX: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
  }

  private _onSeekDown = (e: PointerEvent): void => {
    if (this._duration <= 0 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    if (this._seekPendingTimer !== null) {
      window.clearTimeout(this._seekPendingTimer);
      this._seekPendingTimer = null;
    }
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this._scrubbing = true;
    this._scrubPct = this._pctFromX(e.clientX, el);
  };

  private _onSeekMove = (e: PointerEvent): void => {
    if (!this._scrubbing) return;
    e.preventDefault();
    this._scrubPct = this._pctFromX(e.clientX, e.currentTarget as HTMLElement);
  };

  private _onSeekUp = (e: PointerEvent): void => {
    if (!this._scrubbing) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const pct = this._scrubPct;
    this._scrubbing = false;
    if (pct !== null && this._duration > 0) {
      const entity = this._entity;
      this._seekBaseline = `${entity?.attributes.media_position ?? ''}|${entity?.attributes.media_position_updated_at ?? ''}`;
      this._call('media_seek', { seek_position: Math.round((pct / 100) * this._duration) });
      if (this._seekPendingTimer !== null) {
        window.clearTimeout(this._seekPendingTimer);
      }
      this._seekPendingTimer = window.setTimeout(() => {
        this._scrubPct = null;
        this._seekPendingTimer = null;
      }, 10000);
    } else {
      this._scrubPct = null;
    }
  };

  /* Volume pill slider pointer handlers */
  private _onVolDown = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    if (this._volPendingTimer !== null) {
      window.clearTimeout(this._volPendingTimer);
      this._volPendingTimer = null;
    }
    this._volDragging = true;
    this._volPct = Math.round(this._pctFromX(e.clientX, el));
  };

  private _onVolMove = (e: PointerEvent): void => {
    if (!this._volDragging) return;
    e.preventDefault();
    this._volPct = Math.round(this._pctFromX(e.clientX, e.currentTarget as HTMLElement));
  };

  private _onVolUp = (e: PointerEvent): void => {
    if (!this._volDragging) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const pct = this._volPct ?? this._volumePct;
    this._volDragging = false;
    this._volBaseline = this._entity?.attributes.volume_level;
    this._call('volume_set', { volume_level: Number((pct / 100).toFixed(2)) });
    if (this._volPendingTimer !== null) {
      window.clearTimeout(this._volPendingTimer);
    }
    this._volPendingTimer = window.setTimeout(() => {
      this._volPct = null;
      this._volPendingTimer = null;
    }, 10000);
  };

  private _selectPlayer(id: string): void {
    this.entityId = id;
    this.dispatchEvent(
      new CustomEvent('m3e-player-selected', {
        detail: { entityId: id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _selectSource(source: string): void {
    const current = String(this._entity?.attributes.source ?? '');
    if (source !== current) {
      this._clearPendingSource();
      this._pendingSource = source;
      this._pendingSourceTimer = window.setTimeout(() => {
        this._pendingSourceTimer = null;
        this._pendingSource = null;
      }, 6000);
    }
    this._call('select_source', { source });
  }

  private _renderAppBadge(entity?: HassEntity) {
    return renderMediaBrandBadge(this.hass, entity);
  }

  protected render() {
    const entity = this._entity;
    const stateStr = String(entity?.state ?? 'off').toLowerCase();
    const isPlaying = stateStr === 'playing';
    const isMuted = Boolean(entity?.attributes.is_volume_muted);
    const deviceName =
      (entity?.attributes.friendly_name as string | undefined) || this.entityId || 'Media';
    const mediaTitle = String(entity?.attributes.media_title ?? '').trim() || deviceName;
    const mediaArtist =
      String(entity?.attributes.media_artist ?? '').trim() ||
      String(entity?.attributes.media_album_name ?? '').trim() ||
      (isPlaying ? 'In riproduzione' : stateStr.charAt(0).toUpperCase() + stateStr.slice(1));
    const artwork = String(
      entity?.attributes.entity_picture_local || entity?.attributes.entity_picture || '',
    ).trim();

    const duration = this._duration;
    const pct = this._progressPct;
    const displaySec = this._scrubPct !== null ? (this._scrubPct / 100) * duration : this._currentPosition;
    const isWavy = isPlaying && !this._scrubbing && duration > 0;
    const vol = this._volumePct;
    const shuffleOn = Boolean(entity?.attributes.shuffle);
    const repeatMode = String(entity?.attributes.repeat ?? 'off').toLowerCase();

    const allPlayers = Array.from(
      new Set([this.entityId, ...(this.playerIds ?? [])].filter(Boolean)),
    );
    const sourceList = Array.isArray(entity?.attributes.source_list)
      ? Array.from(
          new Set(
            (entity!.attributes.source_list as unknown[])
              .map((s) => String(s ?? '').trim())
              .filter(Boolean),
          ),
        )
      : [];
    const currentSource = String(entity?.attributes.source ?? '');
    const isUnavailable = !entity || stateStr === 'unavailable' || stateStr === 'unknown';
    const features = Number(entity?.attributes.supported_features ?? 0);
    const supportsVolume =
      !isUnavailable &&
      (features === 0 ||
        (features & SUPPORT_VOLUME_SET) !== 0 ||
        typeof entity?.attributes.volume_level === 'number');
    const hasCastOptions = sourceList.length > 0 || allPlayers.length > 1;
    const displayVol = isMuted ? 0 : vol;
    const paletteVars = this._palette
      ? `--mp-accent: ${this._palette.accent}; --mp-on-accent: ${this._palette.onAccent};`
      : '';

    return html`
      <dialog
        class="media-dialog is-wide-2pane ${this.fullscreen ? 'is-fullscreen' : ''} ${this._castSheetOpen ? 'has-side-pane' : ''}"
        style=${paletteVars}
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this.close();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          if (this._castSheetOpen) {
            this._closeCastSheet();
          } else {
            this.close();
          }
        }}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
      >
        ${this._open
          ? html`
              <div class="dialog-surface">
                <m3e-popup-header
                  .hass=${this.hass}
                  .config=${this.headerConfig}
                  .fullscreen=${this.fullscreen}
                  .defaultTitle=${t(this.hass, 'now_playing')}
                  .entityId=${this.entityId}
                  .defaultActions=${([
                    {
                      id: 'toggle_power',
                      shape: 'power_circle',
                      icon: 'mdi:power',
                      aria_label: 'Power',
                      state_entity: this.entityId,
                      tap_action: { action: 'card-action', card_action: 'toggle_power' },
                    },
                    {
                      id: 'history',
                      shape: 'icon_transparent',
                      icon: 'mdi:history',
                      aria_label: t(this.hass, 'history'),
                      tap_action: { action: 'card-action', card_action: 'history' },
                    },
                    {
                      id: 'more_info',
                      shape: 'icon_transparent',
                      icon: 'mdi:dots-vertical',
                      aria_label: t(this.hass, 'more_options'),
                      tap_action: { action: 'card-action', card_action: 'more_info' },
                    },
                  ] as M3EHeaderActionConfig[])}
                  @m3e-close=${() => this.close()}
                  @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
                    if (e.detail.action === 'toggle_power') {
                      const st = String(this.hass?.states[this.entityId]?.state ?? '').toLowerCase();
                      const isOn =
                        st !== 'off' && st !== 'standby' && st !== 'unavailable' && st !== 'unknown';
                      this.hass?.callService('media_player', isOn ? 'turn_off' : 'turn_on', {
                        entity_id: this.entityId,
                      });
                    } else if (e.detail.action === 'history') this._openMoreInfo('history');
                    else if (e.detail.action === 'more_info') this._openMoreInfo();
                  }}
                ></m3e-popup-header>

                <div class="m3e-adaptive-panes">
                  <div class="m3e-pane">
                    <!-- Centered Squircle Artwork -->
                    <div class="artwork-stage">
                      <div class="artwork-frame">
                        ${artwork
                          ? html`<img class="artwork-img" src=${artwork} alt="" />`
                          : html`
                              <svg viewBox="0 0 24 24" class="artwork-fallback" aria-hidden="true">
                                <path fill="currentColor" d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z" />
                              </svg>
                            `}
                      </div>
                    </div>
                  </div>

                  <div class="m3e-pane media-controls-pane">
                    <!-- Centered Track Title & Artist -->
                    <div class="meta-block">
                  <div class="meta-title">${mediaTitle}</div>
                  <div class="meta-artist">${mediaArtist}</div>
                </div>

                <!-- M3 Expressive Wavy Progress Slider + Clocks -->
                <div class="progress-block">
                  <div
                    class="wavy-slider ${isWavy ? 'is-wavy' : 'is-flat'} ${this._scrubbing ? 'is-scrubbing' : ''} ${duration > 0 ? 'is-seekable' : ''}"
                    role="slider"
                    aria-label="Avanzamento"
                    aria-valuemin="0"
                    aria-valuemax=${duration}
                    aria-valuenow=${Math.round(displaySec)}
                    @pointerdown=${this._onSeekDown}
                    @pointermove=${this._onSeekMove}
                    @pointerup=${this._onSeekUp}
                    @pointercancel=${this._onSeekUp}
                  >
                    <div class="wavy-active-wrap" style="width: max(0px, calc(${pct}% - 7px));">
                      <div class="wavy-svg-scroller">
                        <svg class="wavy-svg" aria-hidden="true">
                          <defs>
                            <pattern
                              id="m3e-popup-wave"
                              width="28"
                              height="14"
                              patternUnits="userSpaceOnUse"
                            >
                              <path
                                class="wavy-path"
                                d="M 0 7 Q 7 2, 14 7 T 28 7"
                              />
                            </pattern>
                          </defs>
                          <rect width="100%" height="14" fill="url(#m3e-popup-wave)" />
                        </svg>
                      </div>
                      <div class="flat-active-line"></div>
                    </div>
                    <div class="wavy-thumb" style="left: ${pct}%;"></div>
                    <div class="wavy-inactive-line" style="left: calc(${pct}% + 7px);"></div>
                  </div>

                  <div class="time-row">
                    <span>${formatClock(displaySec)}</span>
                    <span>${formatClock(duration)}</span>
                  </div>
                </div>

                <!-- M3 Expressive 5-Button Transport Cluster (Toggle Squircle Morph + Tonal Skip + Filled Hero Play) -->
                <div class="transport-row">
                  <button
                    type="button"
                    class="ctrl-btn m3e-icon-btn toggle-ctrl ${shuffleOn ? 'is-active' : ''}"
                    aria-label=${t(this.hass, 'shuffle')}
                    aria-pressed=${String(shuffleOn)}
                    title=${shuffleOn ? 'Casuale attivo' : 'Attiva casuale'}
                    @pointerdown=${m3ePress}
                    @click=${() => this._toggleShuffle()}
                  >
                    ${this._pending.isPending('shuffle')
                      ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                      : html`
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41ZM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5Zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13Z"
                            />
                          </svg>
                        `}
                  </button>

                  <button
                    type="button"
                    class="ctrl-btn m3e-icon-btn skip-ctrl is-prev"
                    aria-label=${t(this.hass, 'previous')}
                    @pointerdown=${m3ePress}
                    @click=${() => this._skipTrack('prev')}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="currentColor" d="M6 6h2v12H6V6Zm3.5 6 8.5 6V6l-8.5 6Z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    class="play-hero m3e-icon-btn ${isPlaying ? 'is-playing' : 'is-paused'}"
                    aria-label=${isPlaying ? t(this.hass, 'pause') : t(this.hass, 'play')}
                    @pointerdown=${m3ePress}
                    @click=${() => {
                      this._pending.start('play', String(entity?.state ?? ''));
                      this._call('media_play_pause');
                    }}
                  >
                    ${this._pending.isPending('play')
                      ? html`<m3e-loading-indicator size="28"></m3e-loading-indicator>`
                      : isPlaying
                        ? html`
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <rect x="6.5" y="5" width="3.8" height="14" rx="1.6" fill="currentColor" />
                              <rect x="13.7" y="5" width="3.8" height="14" rx="1.6" fill="currentColor" />
                            </svg>
                          `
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
                    class="ctrl-btn m3e-icon-btn skip-ctrl is-next"
                    aria-label=${t(this.hass, 'next')}
                    @pointerdown=${m3ePress}
                    @click=${() => this._skipTrack('next')}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="currentColor" d="M16 6h2v12h-2V6ZM6 18l8.5-6L6 6v12Z" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    class="ctrl-btn m3e-icon-btn toggle-ctrl ${repeatMode !== 'off' ? 'is-active' : ''}"
                    aria-label=${t(this.hass, 'repeat')}
                    aria-pressed=${String(repeatMode !== 'off')}
                    title=${repeatMode === 'one'
                      ? 'Ripeti brano'
                      : repeatMode === 'all'
                        ? 'Ripeti tutto'
                        : 'Ripetizione spenta'}
                    @pointerdown=${m3ePress}
                    @click=${() => this._cycleRepeat()}
                  >
                    ${this._pending.isPending('repeat')
                      ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                      : html`
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d=${repeatMode === 'one'
                                ? 'M7 7h10v3l4-4-4-4v3H5v6h2V7Zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4Zm-4-2V9h-1l-2 1v1h1.5v4H13Z'
                                : 'M7 7h10v3l4-4-4-4v3H5v6h2V7Zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4Z'}
                            />
                          </svg>
                        `}
                  </button>
                </div>

                <!-- Google Home Native Full-Pill Volume Slider (with Mute button preserved on the left) -->
                <div class="vol-cast-row">
                  ${supportsVolume
                  ? html`
                      <m3e-slider
                        class="gh-vol-pill ${isMuted ? 'is-muted' : ''}"
                        variant="pill"
                        label="Volume"
                        .min=${0}
                        .max=${100}
                        .step=${1}
                        .value=${displayVol}
                        .valueLabel=${isMuted ? t(this.hass, 'muted') : `${displayVol}%`}
                        @m3e-slider-commit=${(e: CustomEvent<{ value: number }>) => {
                          this._call('volume_set', { volume_level: e.detail.value / 100 });
                        }}
                      >
                        <button
                          slot="leading"
                          type="button"
                          class="gh-vol-mute-btn ${isMuted ? 'is-muted' : ''}"
                          aria-label=${isMuted ? t(this.hass, 'unmute') : t(this.hass, 'mute')}
                          @pointerdown=${(e: Event) => e.stopPropagation()}
                          @click=${(e: Event) => {
                            e.stopPropagation();
                            this._pending.start('mute', String(isMuted));
                            this._call('volume_mute', { is_volume_muted: !isMuted });
                          }}
                        >
                          ${this._pending.isPending('mute')
                            ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                            : html`
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  <path
                                    fill="currentColor"
                                    d=${isMuted || vol === 0
                                      ? 'M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63Zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.8 8.8 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71ZM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3ZM12 4 9.91 6.09 12 8.18V4Z'
                                      : vol < 50
                                        ? 'M5 9v6h4l5 5V4L9 9H5Zm11.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02Z'
                                        : 'M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77Z'}
                                  />
                                </svg>
                              `}
                        </button>
                      </m3e-slider>
                    `
                  : nothing}

                  <!-- Google Home Native Centered Dynamic-Width Source / Output Pill -->
                  <div class="cast-pill-wrap">
                    <button
                      type="button"
                      class="cast-pill-btn ${isUnavailable ? 'is-disabled' : ''}"
                      ?disabled=${isUnavailable}
                      @click=${() => {
                        if (hasCastOptions) {
                          this._openCastSheet();
                        } else {
                          this._openMoreInfo();
                        }
                      }}
                    >
                      ${this._renderAppBadge(entity)}
                      <span class="cast-pill-label">
                        ${currentSource || deviceName}
                      </span>
                    </button>
                  </div>
                </div>
                  </div>
                </div>
              </div>

              <!-- Cast / Source Bottom Sheet (direct sibling of .dialog-surface so height is independent of parent popup) -->
              ${this._castSheetOpen
                  ? html`
                      <div
                        class="cast-sheet-backdrop m3e-side-pane-backdrop ${this._castSheetClosing ? 'is-closing' : ''}"
                        @click=${() => this._closeCastSheet()}
                      >
                        <div
                          class="cast-sheet m3e-side-pane ${this._castSheetClosing ? 'is-closing' : ''}"
                          @click=${(e: Event) => e.stopPropagation()}
                        >
                          <div
                            class="sheet-handle-zone"
                            role="button"
                            tabindex="0"
                            aria-label="Chiudi Cast"
                            @pointerdown=${(e: PointerEvent) => {
                              const sheetEl = (e.currentTarget as HTMLElement).closest(
                                '.cast-sheet',
                              ) as HTMLElement | null;
                              startSheetDrag(e, sheetEl, () => this._closeCastSheet());
                            }}
                            @keydown=${(e: KeyboardEvent) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                this._closeCastSheet();
                              }
                            }}
                          >
                            <div class="sheet-handle" aria-hidden="true"></div>
                          </div>

                          <div class="cast-sheet-header">
                            <button
                              type="button"
                              class="icon-btn"
                              @click=${() => this._closeCastSheet()}
                              aria-label="Chiudi Cast"
                            >
                              <svg class="icon-mobile" viewBox="0 0 24 24" aria-hidden="true">
                                <path
                                  fill="currentColor"
                                  d="M7.41 8.59a1 1 0 0 1 1.41 0L12 11.77l3.18-3.18a1 1 0 1 1 1.41 1.41l-3.88 3.88a1 1 0 0 1-1.42 0L7.41 10a1 1 0 0 1 0-1.41Z"
                                />
                              </svg>
                              <svg class="icon-desktop" viewBox="0 0 24 24" aria-hidden="true">
                                <path
                                  fill="currentColor"
                                  d="M18.3 5.71a1 1 0 0 0-1.41 0L12 10.59 7.11 5.7A1 1 0 0 0 5.7 7.11L10.59 12 5.7 16.89a1 1 0 1 0 1.41 1.41L12 13.41l4.89 4.89a1 1 0 0 0 1.41-1.41L13.41 12l4.89-4.89a1 1 0 0 0 0-1.4Z"
                                />
                              </svg>
                            </button>
                            <span class="cast-sheet-title">Cast</span>
                          </div>

                          <div class="cast-sheet-body">
                            <!-- Mini Now Playing Preview -->
                            <div class="cast-now-preview">
                              <div class="cast-mini-art">
                                ${artwork
                                  ? html`<img src=${artwork} alt="" />`
                                  : html`
                                      <svg viewBox="0 0 24 24">
                                        <path
                                          fill="currentColor"
                                          d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6Z"
                                        />
                                      </svg>
                                    `}
                              </div>
                              <div class="cast-mini-meta">
                                <div class="cast-mini-top">${this._renderAppBadge(entity)}</div>
                                <div class="cast-mini-title">${mediaTitle}</div>
                                <div class="cast-mini-artist">${mediaArtist}</div>
                              </div>
                            </div>

                            <!-- Output Devices (M3 Expressive Pill = Selected, 20px = Unselected) -->
                            <div class="cast-list" role="radiogroup" aria-label="Dispositivi Cast">
                            ${allPlayers.map((pid) => {
                              const st = this.hass?.states[pid];
                              const selected = pid === this.entityId;
                              const friendlyName =
                                (st?.attributes.friendly_name as string | undefined) || pid;
                              const activeSrc = String(st?.attributes.source ?? '').trim();
                              const name = activeSrc || friendlyName;
                              const pVol =
                                typeof st?.attributes.volume_level === 'number'
                                  ? Math.round(st.attributes.volume_level * 100)
                                  : null;
                              const isTv =
                                st?.attributes.device_class === 'tv' ||
                                pid.toLowerCase().includes('tv') ||
                                pid.toLowerCase().includes('chromecast') ||
                                activeSrc.toLowerCase().includes('tv') ||
                                activeSrc.toLowerCase().includes('chromecast');

                              const displayVol =
                                selected && this._volPct !== null ? this._volPct : pVol;

                              if (selected && displayVol !== null) {
                                return html`
                                  <div
                                    class="cast-row is-selected is-vol-slider ${this._volDragging ? 'is-dragging' : ''}"
                                    role="slider"
                                    tabindex="0"
                                    aria-label="${name} volume"
                                    aria-valuemin="0"
                                    aria-valuemax="100"
                                    aria-valuenow=${String(displayVol)}
                                    @pointerdown=${this._onVolDown}
                                    @pointermove=${this._onVolMove}
                                    @pointerup=${this._onVolUp}
                                    @pointercancel=${this._onVolUp}
                                  >
                                    <span
                                      class="cast-row-fill"
                                      style="transform: scaleX(${(displayVol / 100).toFixed(4)});"
                                    ></span>
                                    <span class="cast-row-inner">
                                      <span class="cast-row-left">
                                        <svg viewBox="0 0 24 24" class="cast-dev-icon" aria-hidden="true">
                                          <path
                                            fill="currentColor"
                                            d=${isTv
                                              ? 'M21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5v2h8v-2h5a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 14H3V5h18v12Z'
                                              : 'M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02Z'}
                                          />
                                        </svg>
                                        <span class="cast-row-text">
                                          <span class="cast-row-name">${name}</span>
                                          <span class="cast-row-sub">${displayVol}%</span>
                                        </span>
                                      </span>
                                      <span class="cast-check checked" aria-hidden="true">
                                        <svg viewBox="0 0 24 24">
                                          <path
                                            fill="currentColor"
                                            d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z"
                                          />
                                        </svg>
                                      </span>
                                    </span>
                                  </div>
                                `;
                              }

                              return html`
                                <button
                                  type="button"
                                  class="cast-row ${selected ? 'is-selected' : ''}"
                                  role="radio"
                                  aria-checked=${String(selected)}
                                  @click=${() => this._selectPlayer(pid)}
                                >
                                  <span class="cast-row-inner">
                                    <span class="cast-row-left">
                                      <svg viewBox="0 0 24 24" class="cast-dev-icon" aria-hidden="true">
                                        <path
                                          fill="currentColor"
                                          d=${isTv
                                            ? 'M21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5v2h8v-2h5a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Zm0 14H3V5h18v12Z'
                                            : 'M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02Z'}
                                        />
                                      </svg>
                                      <span class="cast-row-text">
                                        <span class="cast-row-name">${name}</span>
                                      </span>
                                    </span>
                                    <span class="cast-check ${selected ? 'checked' : ''}" aria-hidden="true">
                                      ${selected
                                        ? html`
                                            <svg viewBox="0 0 24 24">
                                              <path
                                                fill="currentColor"
                                                d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z"
                                              />
                                            </svg>
                                          `
                                        : nothing}
                                    </span>
                                  </span>
                                </button>
                              `;
                            })}
                          </div>

                          <!-- Sources (Unified M3 Option Selector - Variant A Standard) -->
                          ${sourceList.length > 0
                            ? html`
                                <div class="cast-section-label">${t(this.hass, 'sources')}</div>
                                <m3e-option-selector
                                  variant="standard"
                                  .ariaLabel=${t(this.hass, 'sources')}
                                  .caseInsensitive=${false}
                                  .options=${sourceList.map((src) => ({ value: src, label: src }))}
                                  .selectedValue=${currentSource}
                                  .pendingValue=${this._pendingSource ?? ''}
                                  @m3e-select=${(e: CustomEvent<{ value: string }>) =>
                                    this._selectSource(e.detail.value)}
                                ></m3e-option-selector>
                              `
                            : nothing}
                          </div>

                          <!-- Bottom Actions: Stop casting + Done -->
                          <div class="cast-sheet-footer">
                            <button
                              type="button"
                              class="stop-cast-btn"
                              @click=${() => {
                                this._call('media_stop');
                                this._closeCastSheet();
                              }}
                            >
                              ${t(this.hass, 'stop_casting')}
                            </button>
                            <button
                              type="button"
                              class="done-cast-btn"
                              @click=${() => this._closeCastSheet()}
                            >
                              ${t(this.hass, 'done')}
                            </button>
                          </div>
                        </div>
                      </div>
                    `
                  : nothing}
            `
          : nothing}
      </dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
        --m3e-spring-bouncy: 520ms linear(
          0, 0.168 7%, 0.618 18%, 0.962 31%, 1.072 43%,
          1.038 56%, 0.992 71%, 1.005 86%, 1
        );
      }

      dialog.media-dialog {
        margin: auto;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        overflow: visible;
        max-width: min(440px, calc(100vw - 24px));
        max-height: calc(100dvh - 24px);
        width: 100%;
        overscroll-behavior: contain;
        touch-action: none;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      dialog.media-dialog::backdrop {
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 58%, transparent);
      }

      .dialog-surface {
        position: relative;
        isolation: isolate;
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior: contain;
        touch-action: pan-y;
        max-height: calc(100dvh - 24px);
        background: var(--md-sys-color-surface, #131316);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 32px;
        clip-path: inset(0 round 32px);
        padding: 18px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 18px;
        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
      }

      @media (max-width: 600px) {
        dialog.media-dialog {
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
          --m3e-header-bleed-x: 18px;
          --m3e-header-bleed-top: 16px;
          padding: 16px 18px calc(24px + env(safe-area-inset-bottom, 0px));
        }

        dialog.media-dialog.is-fullscreen-sheet .dialog-surface {
          border-radius: 0;
          clip-path: none;
          --m3e-header-bleed-top: calc(16px + env(safe-area-inset-top, 0px));
          padding-top: var(--m3e-header-bleed-top);
        }
      }

      dialog.media-dialog.is-fullscreen {
        position: fixed;
        inset: 0;
        margin: 0;
        width: 100vw;
        max-width: 100vw;
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
      }

      dialog.media-dialog.is-fullscreen .dialog-surface {
        width: 100%;
        height: 100%;
        max-height: 100dvh;
        border-radius: 0;
        clip-path: none;
        box-shadow: none;
        --m3e-header-bleed-top: calc(16px + env(safe-area-inset-top, 0px));
        padding-top: var(--m3e-header-bleed-top);
      }

      @media (min-width: 768px) {
        dialog.media-dialog.is-fullscreen .dialog-surface > * {
          width: 100%;
          max-width: var(--m3e-fullscreen-content-max-width, 880px);
          margin-inline: auto;
          box-sizing: border-box;
        }
      }

      /* Header */
      .dialog-header {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .dialog-title {
        flex: 1 1 auto;
        font-size: 19px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .header-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .icon-btn {
        flex: 0 0 42px;
        width: 42px;
        height: 42px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
      }

      .icon-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .icon-btn svg {
        width: 22px;
        height: 22px;
      }

      .app-badge {
        width: 26px;
        height: 26px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        flex-shrink: 0;
        overflow: hidden;
      }

      .app-badge .brand-icon-img {
        width: 24px;
        height: 24px;
        object-fit: contain;
        display: block;
        border-radius: 6px;
      }

      .app-badge .brand-fallback-svg {
        width: 16px;
        height: 16px;
      }

      .app-badge svg {
        width: 24px;
        height: 24px;
      }

      .app-badge.is-tonal {
        background: var(--md-sys-color-primary-container, #364067);
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .app-badge.is-tonal svg {
        width: 16px;
        height: 16px;
      }

      /* Centered Squircle Artwork */
      .artwork-stage {
        display: flex;
        justify-content: center;
        padding: 4px 0;
      }

      .artwork-frame {
        width: clamp(168px, 48vw, 204px);
        height: clamp(168px, 48vw, 204px);
        border-radius: 36px;
        overflow: hidden;
        background: var(--md-sys-color-surface-container-highest, #2a2b34);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
      }

      .artwork-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .artwork-fallback {
        width: 64px;
        height: 64px;
      }

      /* Meta */
      .meta-block {
        text-align: center;
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 0 8px;
      }

      .meta-title {
        font-size: 24px;
        font-weight: 600;
        line-height: 1.2;
        letter-spacing: -0.02em;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .meta-artist {
        font-size: 15px;
        font-weight: 400;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      /* Wavy Progress Slider */
      .progress-block {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .wavy-slider {
        position: relative;
        height: 28px;
        display: flex;
        align-items: center;
        touch-action: none;
        user-select: none;
      }

      .wavy-slider.is-seekable {
        cursor: pointer;
      }

      .wavy-active-wrap {
        position: absolute;
        left: 0;
        top: 50%;
        transform: translateY(-50%);
        height: 14px;
        overflow: hidden;
        pointer-events: none;
      }

      .wavy-svg-scroller {
        position: absolute;
        inset: 0;
        opacity: 0;
        transform: scaleY(0.15);
        transition:
          opacity 220ms ease,
          transform 360ms var(--m3e-spring-spatial-default);
      }

      .wavy-slider.is-wavy .wavy-svg-scroller {
        opacity: 1;
        transform: scaleY(1);
      }

      .wavy-svg {
        width: calc(100% + 28px);
        height: 14px;
        display: block;
        will-change: transform;
        animation: m3e-wave-flow 1.4s linear infinite;
      }

      .wavy-slider.is-flat .wavy-svg {
        animation-play-state: paused;
      }

      .wavy-path {
        fill: none;
        stroke: var(--md-sys-color-primary, #4285f4);
        stroke-width: 3.2;
        stroke-linecap: round;
      }

      @keyframes m3e-wave-flow {
        from {
          transform: translateX(0px);
        }
        to {
          transform: translateX(-28px);
        }
      }

      .flat-active-line {
        position: absolute;
        left: 0;
        right: 0;
        top: 50%;
        height: 4px;
        border-radius: 9999px;
        transform: translateY(-50%);
        background: var(--md-sys-color-primary, #4285f4);
        opacity: 1;
        transition: opacity 200ms ease;
      }

      .wavy-slider.is-wavy .flat-active-line {
        opacity: 0;
      }

      .wavy-thumb {
        position: absolute;
        top: 50%;
        width: 4px;
        height: 18px;
        border-radius: 9999px;
        transform: translate(-50%, -50%);
        background: var(--md-sys-color-primary, #4285f4);
        pointer-events: none;
        transition: height var(--m3e-spring-spatial-fast);
      }

      .wavy-slider.is-scrubbing .wavy-thumb {
        height: 24px;
      }

      .wavy-inactive-line {
        position: absolute;
        right: 0;
        top: 50%;
        height: 4px;
        border-radius: 9999px;
        transform: translateY(-50%);
        background: var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.28));
        pointer-events: none;
      }

      .time-row {
        display: flex;
        justify-content: space-between;
        font-size: 12.5px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      /* 5-Button Transport Row */
      .transport-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 4px 6px;
      }

      /* =====================================================================
         M3 EXPRESSIVE TRANSPORT ROW (Toggle Squircle + Tonal Skip + Filled Hero)
         ===================================================================== */
      .ctrl-btn {
        width: 44px;
        height: 44px;
        border: 0;
        background: var(--md-sys-color-surface-container-high, #24252d);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        --m3e-icon-btn-pressed-radius: 12px;
      }

      .ctrl-btn::before {
        content: '';
        position: absolute;
        inset: 0;
        background: currentColor;
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .ctrl-btn:hover::before {
        opacity: 0.08;
      }

      .ctrl-btn svg {
        position: relative;
        z-index: 1;
        width: 22px;
        height: 22px;
      }

      /* Toggle Icon Buttons (Shuffle & Repeat): Round (off) -> Squircle 12px + Tonal Fill (on) */
      .ctrl-btn.toggle-ctrl.is-active {
        border-radius: 12px;
        background: var(--md-sys-color-tertiary-container, #573e5c);
        color: var(--md-sys-color-on-tertiary-container, #fad8fd);
      }

      .ctrl-btn.toggle-ctrl.is-pressed {
        border-radius: 10px;
      }

      /* Tonal Medium-Emphasis Skip Buttons (Previous / Next) */
      .ctrl-btn.skip-ctrl {
        width: 52px;
        height: 52px;
        --m3e-icon-btn-pressed-radius: 14px;
        background: var(--md-sys-color-secondary-container, #3b4858);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .ctrl-btn.skip-ctrl svg {
        width: 24px;
        height: 24px;
      }

      /* High-Emphasis Filled Hero Play/Pause (Circle when paused -> Squircle when playing) */
      .play-hero {
        width: 72px;
        height: 72px;
        border: 0;
        --m3e-icon-btn-pressed-radius: 16px;
        background: var(--mp-accent, var(--md-sys-color-primary, #a8c7fa));
        color: var(--mp-on-accent, var(--md-sys-color-on-primary, #062e6f));
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .play-hero.is-playing {
        border-radius: 22px;
      }

      .play-hero.is-pressed {
        border-radius: 16px;
      }

      .play-hero svg {
        width: 30px;
        height: 30px;
      }

      /* =====================================================================
         GOOGLE HOME NATIVE FULL-PILL VOLUME SLIDER (uses <m3e-slider>)
         ===================================================================== */
      .gh-vol-pill {
        width: 100%;
        --m3e-slider-height: 60px;
        --m3e-slider-track-color: color-mix(
          in srgb,
          var(--md-sys-color-primary-container, #284777) 42%,
          var(--md-sys-color-surface-container-high, #24252d)
        );
        --m3e-slider-active-color: var(--md-sys-color-primary-container, #284777);
      }

      .gh-vol-pill.is-muted {
        --m3e-slider-track-color: var(--md-sys-color-surface-container-high, #24252d);
      }

      .gh-vol-mute-btn {
        pointer-events: auto;
        width: 44px;
        height: 44px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: inherit;
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        flex-shrink: 0;
        transition:
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .gh-vol-mute-btn:hover {
        background: color-mix(in srgb, currentColor 12%, transparent);
      }

      .gh-vol-mute-btn:active {
        transform: scale(0.9);
      }

      .gh-vol-mute-btn.is-muted {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .gh-vol-mute-btn svg {
        width: 22px;
        height: 22px;
      }

      .gh-vol-readout {
        font-size: 15px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: inherit;
      }

      /* =====================================================================
         GOOGLE HOME NATIVE CENTERED DYNAMIC-WIDTH SOURCE / OUTPUT PILL
         ===================================================================== */
      .cast-pill-wrap {
        display: flex;
        justify-content: center;
        width: 100%;
      }

      .m3e-adaptive-panes,
      .m3e-pane,
      .vol-cast-row {
        display: contents;
      }

      @media (min-width: 768px) {
        dialog.media-dialog.is-wide-2pane:not(.is-fullscreen) {
          --m3e-dialog-wide-width: 820px;
          --m3e-pane-cols: 300px 1fr;
          --m3e-pane-gap: 32px;
          width: min(var(--m3e-dialog-wide-width, 820px), calc(100vw - 24px));
          max-width: min(var(--m3e-dialog-wide-width, 820px), calc(100vw - 24px));
        }

        dialog.media-dialog.is-wide-2pane .m3e-adaptive-panes {
          display: grid;
          grid-template-columns: var(--m3e-pane-cols, 300px 1fr);
          gap: var(--m3e-pane-gap, 32px);
          align-items: start;
        }

        dialog.media-dialog.is-wide-2pane .m3e-pane {
          display: flex;
          flex-direction: column;
          gap: 16px;
          min-width: 0;
        }

        dialog.media-dialog.is-wide-2pane .media-controls-pane {
          align-self: center;
        }

        dialog.media-dialog.is-wide-2pane .artwork-frame {
          width: 300px;
          height: 300px;
          border-radius: 40px;
        }

        dialog.media-dialog.is-wide-2pane .meta-block {
          text-align: left;
          padding: 0;
        }

        dialog.media-dialog.is-wide-2pane .meta-title {
          font-size: 28px;
        }

        dialog.media-dialog.is-wide-2pane .ctrl-btn.toggle-ctrl {
          width: 48px;
          height: 48px;
        }

        dialog.media-dialog.is-wide-2pane .ctrl-btn.skip-ctrl {
          width: 58px;
          height: 58px;
        }

        dialog.media-dialog.is-wide-2pane .play-hero {
          width: 82px;
          height: 82px;
          border-radius: 24px;
        }

        dialog.media-dialog.is-wide-2pane .vol-cast-row {
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
        }

        dialog.media-dialog.is-wide-2pane .gh-vol-pill {
          flex: 1;
          height: 56px;
        }

        dialog.media-dialog.is-wide-2pane .cast-pill-wrap {
          width: auto;
          flex: 0 0 auto;
        }

        dialog.media-dialog.is-wide-2pane .cast-pill-btn {
          width: fit-content;
          height: 56px;
        }

        dialog.media-dialog:not(.is-fullscreen) {
          transition:
            width 360ms cubic-bezier(0.2, 0, 0, 1),
            max-width 360ms cubic-bezier(0.2, 0, 0, 1);
        }

        dialog.media-dialog[open].has-side-pane {
          display: flex;
          flex-direction: row;
          align-items: stretch;
          background: var(--md-sys-color-surface, #131316);
          border-radius: 32px;
          overflow: hidden;
          box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
        }

        dialog.media-dialog[open].is-wide-2pane.has-side-pane:not(.is-fullscreen) {
          --m3e-dialog-wide-width: min(860px, 94vw);
          width: min(860px, 94vw);
          max-width: min(860px, 94vw);
        }

        dialog.media-dialog[open].is-fullscreen.has-side-pane {
          border-radius: 0;
          box-shadow: none;
        }

        dialog.media-dialog[open].has-side-pane .dialog-surface {
          flex: 1 1 auto;
          min-width: 0;
          border-radius: 0;
          clip-path: none;
          box-shadow: none;
          max-height: 100%;
        }

        dialog.media-dialog[open].has-side-pane .m3e-adaptive-panes {
          grid-template-columns: 1fr;
          gap: 16px;
        }

        dialog.media-dialog[open].has-side-pane .artwork-frame {
          width: 190px;
          height: 190px;
          border-radius: 32px;
        }

        dialog.media-dialog[open].has-side-pane .meta-block {
          text-align: center;
        }

        dialog.media-dialog[open].has-side-pane .meta-title {
          font-size: 22px;
        }

        dialog.media-dialog[open].has-side-pane .cast-sheet-backdrop.m3e-side-pane-backdrop {
          display: contents;
          animation: none;
        }

        dialog.media-dialog[open].has-side-pane:not(.is-fullscreen) {
          min-height: min(480px, 82dvh);
          max-height: 88dvh;
        }

        dialog.media-dialog[open].has-side-pane .cast-sheet.m3e-side-pane {
          position: relative;
          align-self: stretch;
          width: 360px;
          flex: 0 0 360px;
          max-width: 360px;
          min-height: 0;
          max-height: 100%;
          height: auto;
          margin: 0;
          padding: 0;
          border-radius: 0;
          clip-path: none;
          box-shadow: none;
          background: var(--md-sys-color-surface, #131316);
          box-sizing: border-box;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          animation: m3eMediaSidePaneIn 360ms cubic-bezier(0.05, 0.7, 0.1, 1) both;
        }

        dialog.media-dialog[open].has-side-pane .cast-sheet.m3e-side-pane > * {
          position: absolute;
          inset: 0;
          padding: 20px 24px 24px 20px;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          min-height: 0;
          min-width: 360px;
          overflow-y: auto;
          overflow-x: hidden;
          overscroll-behavior: contain;
          animation: m3eMediaSidePaneContentIn 280ms cubic-bezier(0.2, 0, 0, 1) both;
        }

        dialog.media-dialog[open].has-side-pane .cast-sheet.m3e-side-pane.is-closing {
          animation: m3eMediaSidePaneOut 240ms cubic-bezier(0.3, 0, 0.8, 0.15) forwards;
        }

        dialog.media-dialog[open].has-side-pane .cast-sheet.m3e-side-pane.is-closing > * {
          animation: m3eMediaSidePaneContentOut 180ms cubic-bezier(0.3, 0, 0.8, 0.15) forwards;
        }

        dialog.media-dialog[open].is-wide-2pane.has-side-pane:has(.m3e-side-pane.is-closing):not(.is-fullscreen) {
          width: min(820px, calc(100vw - 32px));
          max-width: min(820px, calc(100vw - 32px));
          transition-duration: 240ms;
          transition-timing-function: cubic-bezier(0.3, 0, 0.8, 0.15);
        }

        dialog.media-dialog.is-closing .cast-sheet.m3e-side-pane,
        dialog.media-dialog.is-closing .cast-sheet.m3e-side-pane > * {
          animation: none;
        }

        dialog.media-dialog[open].has-side-pane .cast-sheet.m3e-side-pane .sheet-handle-zone {
          display: none;
        }
      }

      .cast-sheet-header .icon-btn .icon-desktop {
        display: none;
      }

      @media (min-width: 768px) {
        .cast-sheet-header .icon-btn .icon-mobile {
          display: none;
        }

        .cast-sheet-header .icon-btn .icon-desktop {
          display: block;
        }
      }

      @keyframes m3eMediaSidePaneIn {
        from { width: 0; flex-basis: 0; max-width: 0; padding-left: 0; padding-right: 0; opacity: 0; }
        to { width: 360px; flex-basis: 360px; max-width: 360px; padding-left: 20px; padding-right: 24px; opacity: 1; }
      }

      @keyframes m3eMediaSidePaneOut {
        from { width: 360px; flex-basis: 360px; max-width: 360px; padding-left: 20px; padding-right: 24px; opacity: 1; }
        to { width: 0; flex-basis: 0; max-width: 0; padding-left: 0; padding-right: 0; opacity: 0; }
      }

      @keyframes m3eMediaSidePaneContentIn {
        from { opacity: 0; transform: translateX(16px); }
        to { opacity: 1; transform: translateX(0); }
      }

      @keyframes m3eMediaSidePaneContentOut {
        from { opacity: 1; transform: translateX(0); }
        to { opacity: 0; transform: translateX(12px); }
      }

      .cast-pill-btn {
        width: fit-content;
        max-width: 100%;
        height: 52px;
        padding: 0 22px;
        border: 0;
        border-radius: 26px;
        background: var(--md-sys-color-surface-container-high, #24252d);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 15px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        transition:
          background-color var(--m3e-spring-effects-fast),
          border-radius var(--m3e-spring-spatial-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .cast-pill-btn:hover:not(:disabled) {
        background: color-mix(in srgb, currentColor 8%, var(--md-sys-color-surface-container-high, #24252d));
      }

      .cast-pill-btn:active:not(:disabled) {
        border-radius: 14px;
        transform: scale(0.97);
      }

      .cast-pill-btn.is-disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .cast-pill-icon {
        width: 20px;
        height: 20px;
        flex-shrink: 0;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .cast-pill-label {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* =====================================================================
         INLINE CAST / OUTPUT BOTTOM SHEET (Screen 2)
         ===================================================================== */
      .cast-sheet-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.48);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        z-index: 20;
        animation: m3e-fade-in 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cast-sheet-backdrop.is-closing {
        pointer-events: none;
        animation: m3e-fade-out 280ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .cast-sheet {
        width: 100%;
        max-width: 460px;
        max-height: 85dvh;
        overflow: hidden;
        isolation: isolate;
        background: var(--md-sys-color-surface-container-low, #1b1c22);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 28px 28px 0 0;
        clip-path: inset(0 round 28px 28px 0 0);
        padding: 12px 18px calc(22px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        gap: 12px;
        touch-action: pan-y;
        animation: m3e-sheet-up 260ms cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      @media (max-width: 600px) {
        .cast-sheet {
          max-width: 100%;
        }
      }

      .cast-sheet.is-closing {
        animation: m3e-sheet-down 320ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .sheet-handle-zone {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        padding: 4px 0 8px;
        cursor: grab;
        touch-action: none;
        -webkit-tap-highlight-color: transparent;
      }

      .sheet-handle-zone:active {
        cursor: grabbing;
      }

      .sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 9999px;
        background: var(--md-sys-color-outline-variant, #44464f);
      }

      .cast-sheet-header {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .cast-sheet-body {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior: contain;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-y;
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding-bottom: 4px;
      }

      .cast-sheet-body m3e-option-selector {
        max-height: none;
        overflow: visible;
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

      .cast-sheet-title {
        font-size: 20px;
        font-weight: 500;
      }

      .cast-now-preview {
        display: flex;
        align-items: center;
        gap: 14px;
      }

      .cast-mini-art {
        width: 56px;
        height: 56px;
        border-radius: 16px;
        overflow: hidden;
        flex-shrink: 0;
        background: var(--md-sys-color-surface-container-highest, #2d2e38);
        display: grid;
        place-items: center;
      }

      .cast-mini-art img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .cast-mini-art svg {
        width: 24px;
        height: 24px;
      }

      .cast-mini-meta {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .cast-mini-top .app-badge {
        width: 18px;
        height: 18px;
      }

      .cast-mini-top .app-badge .brand-icon-img,
      .cast-mini-top .app-badge svg {
        width: 18px;
        height: 18px;
      }

      .cast-pill-btn .app-badge {
        width: 20px;
        height: 20px;
      }

      .cast-pill-btn .app-badge .brand-icon-img,
      .cast-pill-btn .app-badge svg {
        width: 20px;
        height: 20px;
      }

      .cast-pill-btn .app-badge.is-tonal svg {
        width: 13px;
        height: 13px;
      }

      .cast-mini-title {
        font-size: 15.5px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .cast-mini-artist {
        font-size: 13.5px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .cast-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .cast-row {
        position: relative;
        width: 100%;
        min-height: 66px;
        padding: 0;
        border: 0;
        border-radius: 20px;
        overflow: hidden;
        background: var(--md-sys-color-surface-container-high, #25262e);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        cursor: pointer;
        text-align: left;
        transition:
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default),
          transform var(--m3e-spring-spatial-fast);
      }

      .cast-row.is-selected {
        border-radius: 9999px;
        background: color-mix(
          in srgb,
          var(--md-sys-color-primary-container, #364067) 42%,
          var(--md-sys-color-surface-container-high, #25262e)
        );
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .cast-row.is-vol-slider {
        cursor: ew-resize;
        touch-action: pan-y;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
      }

      .cast-row:not(.is-vol-slider):active {
        transform: scale(0.98);
      }

      .cast-row-fill {
        position: absolute;
        inset: 0;
        background: var(--md-sys-color-primary-container, #364067);
        transform-origin: left center;
        will-change: transform;
        pointer-events: none;
        transition: transform var(--m3e-spring-effects-fast);
      }

      .cast-row.is-dragging .cast-row-fill {
        transition: none;
      }

      .cast-row-inner {
        position: relative;
        z-index: 1;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 14px 18px;
      }

      .cast-row-left {
        display: flex;
        align-items: center;
        gap: 14px;
        min-width: 0;
      }

      .cast-dev-icon {
        width: 22px;
        height: 22px;
        flex-shrink: 0;
      }

      .cast-row-text {
        display: flex;
        flex-direction: column;
        gap: 1px;
        min-width: 0;
      }

      .cast-row-name {
        font-size: 15px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .cast-row.is-selected .cast-row-name {
        font-weight: 600;
      }

      .cast-row-sub {
        font-size: 13px;
        opacity: 0.8;
        font-variant-numeric: tabular-nums;
      }

      .cast-check {
        flex: 0 0 24px;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        border: 2px solid var(--md-sys-color-on-surface-variant, #8e9099);
        display: grid;
        place-items: center;
      }

      .cast-check.checked {
        border-color: transparent;
        background: var(--md-sys-color-on-primary-container, #1b1b1f);
        color: var(--md-sys-color-primary-container, #dce2ff);
      }

      .cast-check svg {
        width: 15px;
        height: 15px;
      }

      .cast-section-label {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .source-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .source-chip {
        height: 38px;
        padding: 0 14px;
        border-radius: 12px;
        border: 1px solid var(--md-sys-color-outline-variant, #44464f);
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        transition:
          border-radius var(--m3e-spring-bouncy),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1),
          transform var(--m3e-spring-spatial-fast);
      }

      .source-chip.is-selected {
        border-radius: 9999px;
        border-color: transparent;
        background: var(--md-sys-color-secondary-container, #364067);
        color: var(--md-sys-color-on-secondary-container, #dce2ff);
      }

      .source-chip:active {
        transform: scale(0.95);
      }

      .chip-check {
        width: 16px;
        height: 16px;
        flex-shrink: 0;
      }

      .cast-sheet-footer {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding-top: 6px;
      }

      .stop-cast-btn {
        border: 0;
        background: transparent;
        color: var(--md-sys-color-primary, #8ab4f8);
        font: inherit;
        font-size: 14.5px;
        font-weight: 600;
        padding: 10px 14px;
        border-radius: 9999px;
        cursor: pointer;
      }

      .stop-cast-btn:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }

      .done-cast-btn {
        border: 0;
        background: var(--md-sys-color-primary, #4285f4);
        color: var(--md-sys-color-on-primary, #ffffff);
        font: inherit;
        font-size: 14.5px;
        font-weight: 600;
        padding: 11px 26px;
        border-radius: 9999px;
        cursor: pointer;
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .done-cast-btn:active {
        transform: scale(0.95);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-media-popup': M3EMediaPopup;
  }
}
