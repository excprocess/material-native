import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3EMediaPlayerCardConfig,
} from '../types/home-assistant';
import { ArtworkPalette, extractArtworkPalette } from '../utils/artwork-color';
import { renderMediaBrandBadge } from '../utils/media-brand';
import type { M3EMediaPopup } from '../components/m3e-media-popup';
import '../components/m3e-media-popup';
import '../components/m3e-linear-progress';
import '../components/m3e-loading-indicator';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import { defineSchemaHeaderEditor } from '../editors/m3e-schema-header-editor';
import { m3ePress } from '../utils/m3e-press';
import {
  clamp,
  resolveIndicatorColors,
  type M3EPageIndicator,
} from '../utils/indicator-core';
import { LiquidBubbleIndicator } from '../utils/liquid-bubble-indicator';

const SUPPORT_SEEK = 2;
const SUPPORT_PREVIOUS = 16;
const SUPPORT_NEXT = 32;

const PLAY_LEFT_D = 'M 7.5 5.2 L 13.5 8.6 L 13.5 15.4 L 7.5 18.8 Z';
const PLAY_RIGHT_D = 'M 13.5 8.6 L 19.5 12 L 19.5 12 L 13.5 15.4 Z';
const PAUSE_LEFT_D = 'M 6.5 5.5 L 10.2 5.5 L 10.2 18.5 L 6.5 18.5 Z';
const PAUSE_RIGHT_D = 'M 13.8 5.5 L 17.5 5.5 L 17.5 18.5 L 13.8 18.5 Z';

const SWIPE_INTERACTIVE_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'BUTTON',
  'M3E-LINEAR-PROGRESS',
  'M3E-SLIDER',
]);

function isInteractiveMediaTarget(e: Event): boolean {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    if (SWIPE_INTERACTIVE_TAGS.has(node.tagName)) return true;
    const role = node.getAttribute('role');
    if (role === 'slider' || role === 'progressbar') return true;
    if (node.classList?.contains('mp-progress-wrap') || node.classList?.contains('mp-indicator-mount')) {
      return true;
    }
  }
  return false;
}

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

@customElement('m3e-media-player-card')
export class M3EMediaPlayerCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EMediaPlayerCardConfig;
  @state() private _nowTick = Date.now();
  @state() private _scrubbing = false;
  @state() private _scrubPct: number | null = null;
  @state() private _activeEntityId?: string;
  @state() private _activeSlideIdx = 0;
  @state() private _pressed = false;

  @query('.media-player-card') private _cardEl?: HTMLElement;
  @query('.mp-swipe-track') private _trackEl?: HTMLElement;
  @query('.mp-indicator-mount') private _indicatorMountEl?: HTMLElement;
  @query('m3e-media-popup') private _popupEl?: M3EMediaPopup;
  private readonly _pending = new PendingActionController(this);

  private _palettes = new Map<string, ArtworkPalette | null>();
  private _paletteInFlight = new Set<string>();
  private _tickTimer: number | null = null;
  private _prevWatchedStates = new Map<string, HassEntity | undefined>();
  private _indicator: M3EPageIndicator | null = null;
  private _indicatorSig = '';
  private _stride = 0;
  private _scrollEndTimer: number | null = null;
  private _programmaticTarget: number | null = null;
  private _mouseDragging = false;
  private _mouseStartX = 0;
  private _mouseStartScroll = 0;
  private _mouseMoved = false;

  @property({ attribute: false })
  public set config(cfg: M3EMediaPlayerCardConfig | undefined) {
    if (!cfg || !cfg.entity) return;
    if (
      this._config &&
      this._config.entity === cfg.entity &&
      this._config.name === cfg.name &&
      this._config.dynamic_color === (cfg.dynamic_color !== false) &&
      this._config.show_device_chip === (cfg.show_device_chip !== false) &&
      this._config.tap_action === (cfg.tap_action ?? 'popup')
    ) {
      return;
    }
    this.setConfig(cfg);
  }

  public get config(): M3EMediaPlayerCardConfig | undefined {
    return this._config;
  }

  public setConfig(config: M3EMediaPlayerCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-media-player-card: devi specificare un’entità media_player.*');
    }
    this._config = {
      ...config,
      dynamic_color: config.dynamic_color !== false,
      show_device_chip: config.show_device_chip !== false,
      tap_action: config.tap_action ?? 'popup',
    };
  }

  public getCardSize(): number {
    return 4;
  }

  public getGridOptions() {
    return {
      rows: 'auto' as const,
      min_rows: 3,
      columns: 12,
      min_columns: 6,
    };
  }

  public static getStubConfig(hass?: HomeAssistant): M3EMediaPlayerCardConfig {
    const mpId = Object.keys(hass?.states ?? {}).find((id) => id.startsWith('media_player.'));
    return {
      type: 'custom:m3e-media-player-card',
      entity: mpId ?? 'media_player.salotto_speaker',
      dynamic_color: true,
      show_device_chip: true,
      progress_style: 'wavy',
      tap_action: 'popup',
    };
  }

  public static getConfigElement(): HTMLElement {
    defineSchemaHeaderEditor(
      'm3e-media-player-card-editor',
      () => M3EMediaPlayerCard.getConfigForm(),
      undefined,
      { hideDynamicIcon: true },
    );
    return document.createElement('m3e-media-player-card-editor');
  }

  public static getConfigForm() {
    return {
      schema: [
        {
          name: 'entity',
          required: true,
          selector: { entity: { domain: 'media_player' } },
        },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:text-short',
          title: 'Content',
          schema: [
            { name: 'name', selector: { text: {} } },
            {
              name: 'entities',
              selector: { entity: { domain: 'media_player', multiple: true } },
            },
            {
              name: 'progress_style',
              selector: {
                select: {
                  mode: 'dropdown',
                  options: [
                    { value: 'wavy', label: 'Ondulata (M3E) / Wavy' },
                    { value: 'flat', label: 'Lineare / Flat' },
                  ],
                },
              },
            },
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'dynamic_color', selector: { boolean: {} } },
                { name: 'show_device_chip', selector: { boolean: {} } },
              ],
            },
          ],
        },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:gesture-tap',
          title: 'Interactions',
          schema: [
            {
              name: 'tap_action',
              selector: {
                select: {
                  mode: 'dropdown',
                  options: [
                    { value: 'popup', label: 'Apri popup Now Playing M3E' },
                    { value: 'more-info', label: 'Apri dettagli nativi HA (More-info)' },
                    { value: 'none', label: 'Nessuna azione' },
                  ],
                },
              },
            },
          ],
        },
      ],
      computeLabel: (schema: { name: string }) => {
        const labels: Record<string, string> = {
          entity: 'Entità media player',
          entities: 'Altri media player (selezionabili dal foglio Cast)',
          name: 'Nome dispositivo personalizzato (opzionale)',
          dynamic_color: 'Colori dinamici estratti dalla copertina (M3 Expressive)',
          show_device_chip: 'Mostra chip dispositivo in alto a destra',
          tap_action: 'Azione al tap sulla card',
        };
        return labels[schema.name] ?? schema.name;
      },
    };
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this._config) return false;
    if (
      changedProps.has('_config') ||
      changedProps.has('_nowTick') ||
      changedProps.has('_scrubbing') ||
      changedProps.has('_scrubPct') ||
      changedProps.has('_activeEntityId') ||
      changedProps.has('_activeSlideIdx') ||
      changedProps.has('_pressed') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }

    if (changedProps.has('hass') && this.hass) {
      const watched = this._allConfiguredEntityIds();
      let changed = false;
      if (watched.length !== this._prevWatchedStates.size) {
        changed = true;
      } else {
        for (const eid of watched) {
          if (this.hass.states[eid] !== this._prevWatchedStates.get(eid)) {
            changed = true;
            break;
          }
        }
      }
      const nextCur = this.hass.states[this._currentEntityId];
      this._pending.sync('play', String(nextCur?.state ?? ''));
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (changed || oldHass?.themes?.darkMode !== this.hass.themes?.darkMode) {
        this._prevWatchedStates.clear();
        for (const eid of watched) {
          this._prevWatchedStates.set(eid, this.hass.states[eid]);
        }
        return true;
      }
      return false;
    }
    return false;
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopTicker();
    this._destroyIndicator();
    if (this._seekPendingTimer !== null) {
      window.clearTimeout(this._seekPendingTimer);
      this._seekPendingTimer = null;
    }
    if (this._scrollEndTimer !== null) {
      window.clearTimeout(this._scrollEndTimer);
      this._scrollEndTimer = null;
    }
    window.removeEventListener('pointermove', this._onMouseMove);
    window.removeEventListener('pointerup', this._onMouseUp);
    window.removeEventListener('pointercancel', this._onMouseUp);
    this._popupEl?.forceClose();
  }

  private _seekPendingTimer: number | null = null;
  private _seekBaseline = '';

  private _allConfiguredEntityIds(): string[] {
    if (!this._config) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of [this._config.entity, ...(this._config.entities ?? [])]) {
      const eid = typeof raw === 'string' ? raw.trim() : '';
      if (eid && !seen.has(eid)) {
        seen.add(eid);
        out.push(eid);
      }
    }
    return out;
  }

  private _resolveActivePlayers(): string[] {
    const all = this._allConfiguredEntityIds();
    if (!this.hass) return [];
    return all.filter((eid) => {
      const st = String(this.hass?.states[eid]?.state ?? '').toLowerCase();
      return st === 'playing' || st === 'paused' || st === 'buffering';
    });
  }

  private _getArtworkUrlFor(entity?: HassEntity): string {
    const st = String(entity?.state ?? '').toLowerCase();
    if (!entity || st === 'off' || st === 'idle' || st === 'unavailable' || st === 'unknown') {
      return '';
    }
    return String(
      entity.attributes.entity_picture_local || entity.attributes.entity_picture || '',
    ).trim();
  }

  private _ensurePalette(artwork: string): void {
    if (!artwork || this._config?.dynamic_color === false) return;
    if (this._palettes.has(artwork) || this._paletteInFlight.has(artwork)) return;
    this._paletteInFlight.add(artwork);
    void extractArtworkPalette(artwork).then((pal) => {
      this._paletteInFlight.delete(artwork);
      this._palettes.set(artwork, pal);
      this.requestUpdate();
    });
  }

  private _destroyIndicator(): void {
    if (this._indicator) {
      this._indicator.destroy();
      this._indicator = null;
    }
    this._indicatorSig = '';
  }

  private _resolveMultiIndicatorColors(hasArtwork: boolean): { activeColor: string; inactiveColor: string } {
    if (hasArtwork) {
      return {
        activeColor: '#ffffff',
        inactiveColor: 'rgba(255, 255, 255, 0.44)',
      };
    }
    return resolveIndicatorColors(this);
  }

  private _syncIndicator(activeCount: number, clampedIdx: number, hasArtwork: boolean): void {
    const mount = this._indicatorMountEl;
    if (activeCount <= 1 || !mount) {
      this._destroyIndicator();
      return;
    }
    const { activeColor, inactiveColor } = this._resolveMultiIndicatorColors(hasArtwork);
    const sig = `liquid:${activeCount}`;
    if (this._indicator && this._indicatorSig === sig) {
      this._indicator.updateColors(activeColor, inactiveColor);
      return;
    }
    this._destroyIndicator();
    this._indicator = new LiquidBubbleIndicator(mount, {
      count: activeCount,
      initialIndex: clampedIdx,
      dotRadius: 3.5,
      activeRadius: 5.5,
      gap: 14,
      activeColor,
      inactiveColor,
      onSelect: (index) => this.goToSlide(index, false),
    });
    this._indicatorSig = sig;
  }

  private _measureStride(): void {
    const track = this._trackEl;
    if (!track) return;
    const firstSlide = track.querySelector<HTMLElement>('.mp-swipe-slide');
    const w = firstSlide?.getBoundingClientRect().width || track.clientWidth;
    if (w > 0) this._stride = w;
  }

  public goToSlide(index: number, immediate = false): void {
    const activePlayers = this._resolveActivePlayers();
    const count = activePlayers.length;
    if (count <= 1) return;
    const clamped = clamp(Math.round(index), 0, count - 1);
    this._activeSlideIdx = clamped;
    this._activeEntityId = activePlayers[clamped];

    const track = this._trackEl;
    if (track) {
      this._measureStride();
      const targetLeft = clamped * this._stride;
      if (immediate) {
        this._programmaticTarget = null;
        track.scrollLeft = targetLeft;
        this._indicator?.setProgress(clamped, true);
      } else {
        this._programmaticTarget = clamped;
        track.scrollTo({ left: targetLeft, behavior: 'smooth' });
        this._indicator?.goTo(clamped);
      }
    } else {
      this._indicator?.setProgress(clamped, immediate);
    }
  }

  private _onTrackScroll = (): void => {
    const track = this._trackEl;
    const activePlayers = this._resolveActivePlayers();
    const count = activePlayers.length;
    if (!track || count <= 1) return;
    if (this._stride <= 0) this._measureStride();
    if (this._stride <= 0) return;

    const progress = clamp(track.scrollLeft / this._stride, 0, count - 1);
    if (this._programmaticTarget === null) {
      this._indicator?.setProgress(progress, false);
    }
    const nearest = clamp(Math.round(progress), 0, count - 1);
    if (this._programmaticTarget === null && nearest !== this._activeSlideIdx) {
      this._activeSlideIdx = nearest;
      this._activeEntityId = activePlayers[nearest];
    }

    if (this._scrollEndTimer !== null) {
      window.clearTimeout(this._scrollEndTimer);
    }
    this._scrollEndTimer = window.setTimeout(() => {
      this._scrollEndTimer = null;
      this._programmaticTarget = null;
      const curActive = this._resolveActivePlayers();
      if (curActive.length <= 1) return;
      const settled = clamp(Math.round(track.scrollLeft / Math.max(1, this._stride)), 0, curActive.length - 1);
      if (settled !== this._activeSlideIdx) {
        this._activeSlideIdx = settled;
        this._activeEntityId = curActive[settled];
      }
    }, 120);
  };

  private _onTrackPointerDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (isInteractiveMediaTarget(e)) return;
    const track = this._trackEl;
    if (!track) return;

    this._mouseDragging = true;
    this._mouseMoved = false;
    this._mouseStartX = e.clientX;
    this._mouseStartScroll = track.scrollLeft;
    track.classList.add('is-mouse-dragging');

    window.addEventListener('pointermove', this._onMouseMove, { passive: true });
    window.addEventListener('pointerup', this._onMouseUp, { passive: true });
    window.addEventListener('pointercancel', this._onMouseUp, { passive: true });
  };

  private _onMouseMove = (e: PointerEvent): void => {
    if (!this._mouseDragging || !this._trackEl) return;
    const dx = e.clientX - this._mouseStartX;
    if (Math.abs(dx) > 6) this._mouseMoved = true;
    if (this._mouseMoved) {
      this._trackEl.scrollLeft = this._mouseStartScroll - dx;
    }
  };

  private _onMouseUp = (): void => {
    if (!this._mouseDragging) return;
    this._mouseDragging = false;
    window.removeEventListener('pointermove', this._onMouseMove);
    window.removeEventListener('pointerup', this._onMouseUp);
    window.removeEventListener('pointercancel', this._onMouseUp);

    const track = this._trackEl;
    if (!track) return;
    track.classList.remove('is-mouse-dragging');

    if (this._mouseMoved) {
      this._measureStride();
      const count = this._resolveActivePlayers().length;
      if (this._stride > 0 && count > 1) {
        const targetIdx = clamp(Math.round(track.scrollLeft / this._stride), 0, count - 1);
        this.goToSlide(targetIdx, false);
      }
      const blockClick = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      track.addEventListener('click', blockClick, { capture: true, once: true });
      window.setTimeout(() => {
        track.removeEventListener('click', blockClick, { capture: true });
      }, 60);
    }
  };

  protected updated(): void {
    const activePlayers = this._resolveActivePlayers();
    const isMulti = activePlayers.length > 1;
    if (isMulti && this._activeSlideIdx >= activePlayers.length) {
      const clamped = Math.max(0, activePlayers.length - 1);
      this._activeSlideIdx = clamped;
      this._activeEntityId = activePlayers[clamped];
      requestAnimationFrame(() => this.goToSlide(clamped, true));
    }

    const entity = this._entity;
    if (entity && !this._scrubbing && this._scrubPct !== null) {
      const curPos = `${entity.attributes.media_position ?? ''}|${entity.attributes.media_position_updated_at ?? ''}`;
      if (curPos !== this._seekBaseline) {
        if (this._seekPendingTimer !== null) {
          window.clearTimeout(this._seekPendingTimer);
          this._seekPendingTimer = null;
        }
        this._scrubPct = null;
      }
    }

    const slideIds = isMulti ? activePlayers : [this._currentEntityId].filter(Boolean);
    const anyPlayingWithDuration = slideIds.some((eid) => {
      const ent = this.hass?.states[eid];
      const dur = ent?.attributes.media_duration;
      return ent?.state === 'playing' && typeof dur === 'number' && dur > 0;
    });

    if (anyPlayingWithDuration && !this._scrubbing) {
      this._startTicker();
    } else {
      this._stopTicker();
    }

    for (const eid of slideIds) {
      const art = this._getArtworkUrlFor(this.hass?.states[eid]);
      if (art) this._ensurePalette(art);
    }

    const clampedIdx = isMulti ? clamp(this._activeSlideIdx, 0, activePlayers.length - 1) : 0;
    const curArt = this._getArtworkUrlFor(this._entity);
    this._syncIndicator(activePlayers.length, clampedIdx, Boolean(curArt));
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

  private get _currentEntityId(): string {
    const activePlayers = this._resolveActivePlayers();
    if (activePlayers.length > 1) {
      const idx = clamp(this._activeSlideIdx, 0, activePlayers.length - 1);
      return activePlayers[idx];
    }
    return this._activeEntityId || this._config?.entity || '';
  }

  private get _entity(): HassEntity | undefined {
    if (!this.hass || !this._currentEntityId) return undefined;
    return this.hass.states[this._currentEntityId];
  }

  private _durationFor(entity?: HassEntity): number {
    const d = entity?.attributes.media_duration;
    return typeof d === 'number' && d > 0 ? d : 0;
  }

  private _positionFor(entity?: HassEntity): number {
    const duration = this._durationFor(entity);
    if (!entity || duration <= 0) return 0;

    const basePos =
      typeof entity.attributes.media_position === 'number' ? entity.attributes.media_position : 0;
    if (entity.state !== 'playing') {
      return Math.max(0, Math.min(duration, basePos));
    }

    const updatedAt = entity.attributes.media_position_updated_at;
    if (typeof updatedAt === 'string') {
      const ts = Date.parse(updatedAt);
      if (!Number.isNaN(ts)) {
        const elapsed = Math.max(0, (this._nowTick - ts) / 1000);
        return Math.max(0, Math.min(duration, basePos + elapsed));
      }
    }
    return Math.max(0, Math.min(duration, basePos));
  }

  private _callServiceFor(
    entityId: string,
    service: string,
    data: Record<string, unknown> = {},
    e?: Event,
  ): void {
    e?.stopPropagation();
    if (!this.hass || !entityId) return;
    this.hass.callService('media_player', service, {
      entity_id: entityId,
      ...data,
    });
  }

  private _onCardClickFor(entityId: string, cardEl?: HTMLElement | null): void {
    if (!this._config || this._config.tap_action === 'none') return;
    this._activeEntityId = entityId;
    if (this._config.tap_action === 'more-info') {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          detail: { entityId },
          bubbles: true,
          composed: true,
        }),
      );
      return;
    }
    void this._popupEl?.open((cardEl ?? this._cardEl)?.getBoundingClientRect(), false);
  }

  private _onDeviceChipClickFor(entityId: string, e: Event): void {
    e.stopPropagation();
    this._activeEntityId = entityId;
    const cardEl = (e.currentTarget as HTMLElement | null)?.closest('.media-player-card') as HTMLElement | null;
    void this._popupEl?.open((cardEl ?? this._cardEl)?.getBoundingClientRect(), true);
  }

  /* Scrubbing handled natively by <m3e-linear-progress> */

  private _renderAppBadge(entity?: HassEntity) {
    return renderMediaBrandBadge(this.hass, entity);
  }

  private _renderPlayerCard(entityId: string, isMulti: boolean) {
    if (!this._config) return nothing;
    const entity = this.hass?.states[entityId];
    const stateStr = String(entity?.state ?? 'unavailable').toLowerCase();
    const isUnavailable = !entity || stateStr === 'unavailable' || stateStr === 'unknown';
    const isPlaying = stateStr === 'playing';
    const isInactive = isUnavailable || stateStr === 'off' || stateStr === 'idle';
    const isPrimaryEntity = entityId === this._config.entity;

    const deviceName =
      (isPrimaryEntity ? this._config.name?.trim() : '') ||
      (entity?.attributes.friendly_name as string | undefined) ||
      entityId;
    const activeSource = String(entity?.attributes.source ?? '').trim();
    const chipLabel = activeSource || deviceName;
    const mediaTitle =
      String(entity?.attributes.media_title ?? '').trim() ||
      (isUnavailable ? 'Offline' : isInactive ? deviceName : 'In riproduzione');
    const mediaArtist =
      String(entity?.attributes.media_artist ?? '').trim() ||
      String(entity?.attributes.media_album_name ?? '').trim() ||
      (isUnavailable ? 'Non disponibile' : isInactive ? 'Nessuna riproduzione' : deviceName);

    const artwork = this._getArtworkUrlFor(entity);
    const duration = this._durationFor(entity);
    const curPos = this._positionFor(entity);
    const isCurrentSlide = entityId === this._currentEntityId;
    const scrubPct = isCurrentSlide ? this._scrubPct : null;
    const isScrubbingThis = isCurrentSlide && this._scrubbing;
    const pct =
      scrubPct !== null
        ? scrubPct
        : duration > 0
          ? Math.max(0, Math.min(100, (curPos / duration) * 100))
          : 0;
    const features = Number(entity?.attributes.supported_features ?? 0);
    const canPrev = !isUnavailable && (features === 0 || (features & SUPPORT_PREVIOUS) !== 0);
    const canNext = !isUnavailable && (features === 0 || (features & SUPPORT_NEXT) !== 0);
    const canSeek = !isUnavailable && duration > 0 && (features === 0 || (features & SUPPORT_SEEK) !== 0);

    const isWavy = isPlaying && !isScrubbingThis && duration > 0;
    const displaySec = scrubPct !== null ? (scrubPct / 100) * duration : curPos;

    const pal = artwork ? this._palettes.get(artwork) ?? null : null;
    const paletteStyle = pal
      ? `--mp-scrim: ${pal.scrim}; --mp-accent: ${pal.accent}; --mp-on-accent: ${pal.onAccent};`
      : '';

    return html`
      <ha-card
        class="media-player-card is-wide-card ${isPlaying ? 'is-playing' : 'is-paused'} ${artwork ? 'has-artwork' : 'no-artwork'} ${this._pressed && isCurrentSlide ? 'is-pressed' : ''} ${isUnavailable ? 'is-unavailable' : ''} ${isMulti ? 'is-multi-slide' : ''}"
        data-entity-id=${entityId}
        style=${paletteStyle}
        role="button"
        tabindex="0"
        aria-label="${mediaTitle}, ${mediaArtist}"
        @pointerdown=${(e: PointerEvent) => {
          if (isUnavailable || (e.pointerType === 'mouse' && e.button !== 0)) return;
          if ((e.target as HTMLElement | null)?.closest('button, [role="slider"], .mp-progress-wrap')) return;
          this._pressed = true;
        }}
        @pointerup=${() => (this._pressed = false)}
        @pointerleave=${() => (this._pressed = false)}
        @pointercancel=${() => (this._pressed = false)}
        @click=${(e: MouseEvent) => this._onCardClickFor(entityId, e.currentTarget as HTMLElement)}
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this._onCardClickFor(entityId, e.currentTarget as HTMLElement);
          }
        }}
      >
        <!-- Full-bleed Artwork + Tonal Scrim/Vignette -->
        ${artwork
          ? html`<img class="bg-artwork" src=${artwork} alt="" loading="lazy" />`
          : nothing}
        <div class="bg-scrim" aria-hidden="true"></div>

        <div class="card-content">
          <!-- Top Row: Output Device Chip with Integration Badge (top-left reserved for dots when multi) -->
          <div class="top-row ${isMulti ? 'has-multi-dots' : ''}">
            ${this._config.show_device_chip !== false
              ? html`
                  <button
                    type="button"
                    class="device-chip"
                    @click=${(e: Event) => this._onDeviceChipClickFor(entityId, e)}
                  >
                    ${this._renderAppBadge(entity)}
                    <span>${chipLabel}</span>
                  </button>
                `
              : nothing}
          </div>

          <!-- Middle Row: Bold Typography + Shape & Icon Morphing Play/Pause -->
          <div class="mid-row">
            <div class="track-meta">
              <div class="track-title">${mediaTitle}</div>
              <div class="track-artist">${mediaArtist}</div>
            </div>

            <button
              type="button"
              class="play-fab ${isPlaying ? 'is-playing' : 'is-paused'}"
              aria-label=${isPlaying ? 'Pausa' : 'Riproduci'}
              aria-pressed=${String(isPlaying)}
              ?disabled=${isUnavailable}
              @pointerdown=${m3ePress}
              @click=${(e: Event) => {
                this._pending.start('play', String(entity?.state ?? ''));
                this._callServiceFor(entityId, 'media_play_pause', {}, e);
              }}
            >
              ${this._pending.isPending('play') && isCurrentSlide
                ? html`<m3e-loading-indicator size="24"></m3e-loading-indicator>`
                : html`
                    <svg
                      class="play-pause-svg ${isPlaying ? 'is-playing' : 'is-paused'}"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path class="pp-half is-left" d=${isPlaying ? PAUSE_LEFT_D : PLAY_LEFT_D}></path>
                      <path class="pp-half is-right" d=${isPlaying ? PAUSE_RIGHT_D : PLAY_RIGHT_D}></path>
                    </svg>
                  `}
            </button>
          </div>

          <!-- Bottom Row: Prev + M3 Expressive Wavy/Squiggly Progress + Next -->
          <div class="bottom-row">
            <button
              type="button"
              class="transport-btn is-prev"
              aria-label="Traccia precedente"
              ?disabled=${!canPrev}
              @click=${(e: Event) => this._callServiceFor(entityId, 'media_previous_track', {}, e)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M6 6h2v12H6V6Zm3.5 6 8.5 6V6l-8.5 6Z" />
              </svg>
            </button>

            <div
              class="mp-progress-wrap"
              @click=${(e: Event) => e.stopPropagation()}
              @pointerdown=${(e: Event) => e.stopPropagation()}
              @touchstart=${(e: Event) => e.stopPropagation()}
            >
              ${isScrubbingThis && duration > 0
                ? html`
                    <span class="scrub-badge" style="left: ${pct}%;">
                      ${formatClock(displaySec)} / ${formatClock(duration)}
                    </span>
                  `
                : nothing}
              <m3e-linear-progress
                class="mp-progress"
                .variant=${this._config.progress_style === 'flat' ? 'flat' : 'wavy'}
                .value=${displaySec}
                .max=${Math.max(1, duration)}
                .animated=${isWavy}
                .interactive=${canSeek}
                .showStopIndicator=${true}
                @m3e-progress-input=${(e: CustomEvent<{ ratio: number }>) => {
                  if (!canSeek) return;
                  this._activeEntityId = entityId;
                  this._scrubbing = true;
                  this._scrubPct = e.detail.ratio * 100;
                }}
                @m3e-progress-change=${(e: CustomEvent<{ value: number; ratio: number }>) => {
                  this._scrubbing = false;
                  this._scrubPct = null;
                  if (!canSeek) return;
                  const targetSec = Math.max(0, Math.min(duration, e.detail.value));
                  this._callServiceFor(entityId, 'media_seek', { seek_position: targetSec });
                }}
              ></m3e-linear-progress>
            </div>

            <button
              type="button"
              class="transport-btn is-next"
              aria-label="Traccia successiva"
              ?disabled=${!canNext}
              @click=${(e: Event) => this._callServiceFor(entityId, 'media_next_track', {}, e)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M16 6h2v12h-2V6ZM6 18l8.5-6L6 6v12Z" />
              </svg>
            </button>
          </div>
        </div>
      </ha-card>
    `;
  }

  protected render() {
    if (!this._config) return nothing;
    const activePlayers = this._resolveActivePlayers();
    const isMulti = activePlayers.length > 1;
    const singleEntityId =
      activePlayers.length === 1 ? activePlayers[0] : this._activeEntityId || this._config.entity;

    return html`
      ${isMulti
        ? html`
            <div class="mp-carousel-shell">
              <div
                class="mp-indicator-mount"
                aria-label="Selezione media player attivo"
                @click=${(e: Event) => e.stopPropagation()}
                @pointerdown=${(e: Event) => e.stopPropagation()}
              ></div>
              <div
                class="mp-swipe-track"
                @scroll=${this._onTrackScroll}
                @pointerdown=${this._onTrackPointerDown}
              >
                ${activePlayers.map(
                  (eid) => html`
                    <div class="mp-swipe-slide" data-entity-id=${eid}>
                      ${this._renderPlayerCard(eid, true)}
                    </div>
                  `,
                )}
              </div>
            </div>
          `
        : this._renderPlayerCard(singleEntityId, false)}

      <m3e-media-popup
        .hass=${this.hass}
        .entityId=${this._currentEntityId}
        .playerIds=${this._allConfiguredEntityIds()}
        .progressStyle=${this._config.progress_style === 'flat' ? 'flat' : 'wavy'}
        .headerConfig=${this._config.header}
        .fullscreen=${Boolean(this._config.popup_fullscreen)}
        @m3e-player-selected=${(e: CustomEvent<{ entityId: string }>) => {
          const nextId = e.detail.entityId;
          this._activeEntityId = nextId;
          const curActive = this._resolveActivePlayers();
          const idx = curActive.indexOf(nextId);
          if (curActive.length > 1 && idx >= 0) {
            this.goToSlide(idx, true);
          }
        }}
      ></m3e-media-popup>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
        --m3e-spring-bouncy: 520ms linear(
          0, 0.168 7%, 0.618 18%, 0.962 31%, 1.072 43%,
          1.038 56%, 0.992 71%, 1.005 86%, 1
        );
      }

      /* =====================================================================
         1. FULL-BLEED EXPRESSIVE MEDIA CARD + MULTI-PLAYER SWIPE CAROUSEL
         ===================================================================== */
      .mp-carousel-shell {
        position: relative;
        width: 100%;
        border-radius: 28px;
        overflow: hidden;
      }

      .mp-indicator-mount {
        position: absolute;
        top: 14px;
        left: 14px;
        z-index: 4;
        display: inline-flex;
        align-items: center;
        min-height: 26px;
        padding: 0 4px;
        border-radius: 9999px;
        pointer-events: auto;
      }

      .mp-swipe-track {
        display: flex;
        flex-direction: row;
        width: 100%;
        overflow-x: auto;
        overflow-y: hidden;
        scroll-snap-type: x mandatory;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-y;
      }

      .mp-swipe-track::-webkit-scrollbar {
        display: none;
      }

      .mp-swipe-track.is-mouse-dragging {
        scroll-snap-type: none;
        user-select: none;
        cursor: grabbing;
      }

      .mp-swipe-slide {
        flex: 0 0 100%;
        width: 100%;
        min-width: 100%;
        scroll-snap-align: start;
        scroll-snap-stop: always;
        box-sizing: border-box;
      }

      .media-player-card {
        --mp-scrim: #181920;
        --mp-accent: var(--md-sys-color-primary-container, #e4e0de);
        --mp-on-accent: var(--md-sys-color-on-primary-container, #1b1b1f);
        --mp-fg: #ffffff;
        --mp-fg-muted: rgba(255, 255, 255, 0.84);
        --mp-track-active: var(--mp-accent, #ffffff);
        --mp-track-inactive: rgba(255, 255, 255, 0.28);

        position: relative;
        min-height: 196px;
        border-radius: 28px;
        --ha-card-border-radius: 28px;
        overflow: hidden;
        cursor: pointer;
        outline: none;
        background: var(--mp-scrim);
        color: var(--mp-fg);
        transition:
          background-color 420ms cubic-bezier(0.2, 0, 0, 1),
          transform var(--m3e-spring-spatial-fast);
      }

      /* No-artwork / Standby / Idle: follow M3 theme surface & on-surface tokens
         so Light Mode and Dark Mode both maintain high WCAG contrast. */
      .media-player-card.no-artwork {
        --mp-fg: var(--md-sys-color-on-surface, #1b1b1f);
        --mp-fg-muted: var(--md-sys-color-on-surface-variant, #444746);
        --mp-track-active: var(--md-sys-color-primary, #4285f4);
        --mp-track-inactive: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #1b1b1f) 18%,
          transparent
        );
        background: var(
          --ha-card-background,
          var(--md-sys-color-surface-container-low, #f3f3fa)
        );
      }

      .media-player-card.no-artwork.is-unavailable {
        --mp-fg: color-mix(in srgb, var(--md-sys-color-on-surface, #1b1b1f) 62%, transparent);
        --mp-fg-muted: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #1b1b1f) 48%,
          transparent
        );
        --mp-track-active: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #1b1b1f) 28%,
          transparent
        );
        --mp-track-inactive: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #1b1b1f) 14%,
          transparent
        );
      }

      .media-player-card:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #bac3ff);
        outline-offset: 2px;
      }

      .bg-artwork {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center;
        pointer-events: none;
        animation: m3e-fade-in 380ms cubic-bezier(0.2, 0, 0, 1);
      }

      /* Deep tonal vignette + bottom gradient derived from artwork palette */
      .bg-scrim {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background:
          radial-gradient(
            ellipse 78% 72% at 50% 42%,
            color-mix(in srgb, var(--mp-scrim) 22%, transparent) 0%,
            color-mix(in srgb, var(--mp-scrim) 78%, transparent) 100%
          ),
          linear-gradient(
            180deg,
            color-mix(in srgb, var(--mp-scrim) 46%, transparent) 0%,
            color-mix(in srgb, var(--mp-scrim) 28%, transparent) 44%,
            color-mix(in srgb, var(--mp-scrim) 88%, transparent) 100%
          );
        transition: background 450ms cubic-bezier(0.2, 0, 0, 1);
      }

      .media-player-card.no-artwork .bg-scrim {
        background: linear-gradient(
          135deg,
          color-mix(in srgb, var(--md-sys-color-primary-container, transparent) 26%, transparent) 0%,
          transparent 100%
        );
      }

      .media-player-card.no-artwork.is-unavailable .bg-scrim {
        display: none;
      }

      .card-content {
        position: relative;
        z-index: 1;
        min-height: 196px;
        padding: 16px 20px 18px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 16px;
      }

      /* =====================================================================
         2. TOP ROW (App Badge + Output Device Chip)
         ===================================================================== */
      .top-row {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        min-height: 28px;
        gap: 12px;
      }

      .top-row.has-multi-dots .device-chip {
        max-width: calc(100% - 92px);
      }

      .app-badge {
        width: 28px;
        height: 28px;
        border-radius: 50%;
        display: grid;
        place-items: center;
        flex-shrink: 0;
        overflow: hidden;
      }

      .app-badge .brand-icon-img {
        width: 26px;
        height: 26px;
        object-fit: contain;
        display: block;
        border-radius: 6px;
      }

      .app-badge .brand-fallback-svg {
        width: 17px;
        height: 17px;
      }

      .app-badge svg {
        width: 26px;
        height: 26px;
        display: block;
      }

      .app-badge.is-tonal {
        background: color-mix(in srgb, var(--mp-accent) 92%, transparent);
        color: var(--mp-on-accent);
      }

      .app-badge.is-tonal svg {
        width: 17px;
        height: 17px;
      }

      .device-chip {
        border: 0;
        font: inherit;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 68%;
        padding: 5px 12px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--mp-scrim) 72%, rgba(0, 0, 0, 0.38));
        color: rgba(255, 255, 255, 0.94);
        font-size: 12.5px;
        font-weight: 500;
        line-height: 16px;
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .media-player-card.no-artwork .device-chip {
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #1b1b1f) 10%,
          transparent
        );
        color: var(--mp-fg);
      }

      .device-chip:active {
        transform: scale(0.95);
      }

      .device-chip svg {
        width: 14px;
        height: 14px;
        flex-shrink: 0;
      }

      .device-chip .app-badge {
        width: 18px;
        height: 18px;
      }

      .device-chip .app-badge .brand-icon-img,
      .device-chip .app-badge svg {
        width: 18px;
        height: 18px;
      }

      .device-chip .app-badge.is-tonal svg {
        width: 12px;
        height: 12px;
      }

      .device-chip span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* =====================================================================
         3. MIDDLE ROW (Expressive Typography + Morphing Play/Pause FAB)
         ===================================================================== */
      .mid-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-top: 6px;
      }

      .track-meta {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .track-title {
        font-size: 21px;
        font-weight: 600;
        line-height: 1.2;
        letter-spacing: -0.02em;
        color: var(--mp-fg);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .track-artist {
        font-size: 14.5px;
        font-weight: 400;
        line-height: 1.28;
        color: var(--mp-fg-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* M3 Expressive Shape & Icon Morphing: Playing = Squircle (16px), Paused = Full Circle (50%) */
      .play-fab {
        position: relative;
        overflow: hidden;
        flex: 0 0 58px;
        width: 58px;
        height: 58px;
        border: 0;
        border-radius: 50%;
        background: var(--mp-accent);
        color: var(--mp-on-accent);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        transition:
          border-radius 280ms cubic-bezier(0.34, 1.56, 0.64, 1),
          background-color 300ms cubic-bezier(0.2, 0, 0, 1),
          color 300ms cubic-bezier(0.2, 0, 0, 1),
          transform var(--m3e-spring-spatial-fast);
        -webkit-tap-highlight-color: transparent;
      }

      .play-fab.is-playing {
        border-radius: 16px;
      }

      .play-fab:active:not(:disabled) {
        transform: scale(0.9);
      }

      .play-fab:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .media-player-card.no-artwork.is-unavailable .play-fab:disabled {
        opacity: 1;
        background: color-mix(in srgb, var(--md-sys-color-on-surface, #1b1b1f) 12%, transparent);
        color: color-mix(in srgb, var(--md-sys-color-on-surface, #1b1b1f) 38%, transparent);
      }

      .play-fab svg {
        width: 26px;
        height: 26px;
      }

      .play-pause-svg .pp-half {
        fill: currentColor;
        stroke: currentColor;
        stroke-width: 1.2;
        stroke-linejoin: round;
        transition: d 280ms cubic-bezier(0.2, 0, 0, 1);
      }

      .play-pause-svg.is-paused .pp-half.is-left {
        d: path("M 7.5 5.2 L 13.5 8.6 L 13.5 15.4 L 7.5 18.8 Z");
      }

      .play-pause-svg.is-paused .pp-half.is-right {
        d: path("M 13.5 8.6 L 19.5 12 L 19.5 12 L 13.5 15.4 Z");
      }

      .play-pause-svg.is-playing .pp-half.is-left {
        d: path("M 6.5 5.5 L 10.2 5.5 L 10.2 18.5 L 6.5 18.5 Z");
      }

      .play-pause-svg.is-playing .pp-half.is-right {
        d: path("M 13.8 5.5 L 17.5 5.5 L 17.5 18.5 L 13.8 18.5 Z");
      }

      @media (prefers-reduced-motion: reduce) {
        .play-fab,
        .play-pause-svg .pp-half {
          transition: none;
        }
      }

      /* =====================================================================
         4. BOTTOM ROW (Prev + M3 Expressive Wavy Slider + Next)
         ===================================================================== */
      .bottom-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .transport-btn {
        flex: 0 0 38px;
        width: 38px;
        height: 38px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--mp-fg);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
        -webkit-tap-highlight-color: transparent;
      }

      .transport-btn:hover:not(:disabled) {
        background: color-mix(in srgb, var(--mp-fg) 12%, transparent);
      }

      .transport-btn.is-prev:active:not(:disabled) {
        transform: translateX(-3px) scale(0.92);
      }

      .transport-btn.is-next:active:not(:disabled) {
        transform: translateX(3px) scale(0.92);
      }

      .transport-btn:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }

      .transport-btn svg {
        width: 24px;
        height: 24px;
      }

      /* Squiggly / Wavy Slider */
      .mp-progress-wrap {
        position: relative;
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
      }

      .mp-progress {
        --m3e-linear-progress-color: var(--mp-track-active, #ffffff);
        --m3e-linear-progress-track: var(--mp-track-inactive, rgba(255, 255, 255, 0.28));
      }

      .wavy-slider {
        position: relative;
        flex: 1 1 auto;
        height: 32px;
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
        min-width: 0;
        overflow: hidden;
        pointer-events: none;
      }

      .wavy-svg-scroller {
        position: absolute;
        inset: 0;
        opacity: 0;
        transform: scaleY(0.15);
        transition:
          opacity 240ms cubic-bezier(0.2, 0, 0, 1),
          transform 380ms var(--m3e-spring-spatial-default);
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
        stroke: var(--mp-track-active);
        stroke-width: 3.2;
        stroke-linecap: round;
        transition: stroke 360ms cubic-bezier(0.2, 0, 0, 1);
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
        background: var(--mp-track-active);
        opacity: 1;
        transition:
          opacity 200ms cubic-bezier(0.2, 0, 0, 1),
          background-color 360ms cubic-bezier(0.2, 0, 0, 1);
      }

      .wavy-slider.is-wavy .flat-active-line {
        opacity: 0;
      }

      /* Vertical Pill Thumb (M3 Expressive Media Handle) */
      .wavy-thumb {
        position: absolute;
        top: 50%;
        width: 4px;
        height: 18px;
        border-radius: 9999px;
        transform: translate(-50%, -50%);
        background: var(--mp-track-active);
        pointer-events: none;
        transition:
          height var(--m3e-spring-spatial-fast),
          width var(--m3e-spring-spatial-fast),
          background-color 360ms cubic-bezier(0.2, 0, 0, 1);
      }

      .wavy-slider.is-scrubbing .wavy-thumb {
        width: 5px;
        height: 24px;
      }

      .wavy-inactive-line {
        position: absolute;
        right: 0;
        top: 50%;
        height: 4px;
        border-radius: 9999px;
        transform: translateY(-50%);
        background: var(--mp-track-inactive);
        pointer-events: none;
      }

      .scrub-badge {
        position: absolute;
        bottom: 100%;
        margin-bottom: 6px;
        transform: translateX(-50%);
        padding: 4px 10px;
        border-radius: 9999px;
        background: var(--mp-accent, #ffffff);
        color: var(--mp-on-accent, #1b1b1f);
        font-size: 11.5px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        pointer-events: none;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-media-player-card': M3EMediaPlayerCard;
  }
}
