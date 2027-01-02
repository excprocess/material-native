import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant, M3EPopupHeaderConfig } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3eCollapsibleStyles } from '../utils/m3e-collapsible';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import {
  ensureHaCameraStreamLoaded,
  fetchCameraDayTimeline,
  filterCameraTimeline,
  findCameraEventEntities,
  formatClockTime,
  formatRelativeAge,
  getCameraSnapshotUrl,
  isCameraUnavailable,
  type CameraTimelineSegment,
  type HaCameraStreamElement,
} from '../utils/camera-core';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-device-selectors';
import './m3e-date-nav';
import './m3e-circular-progress';

const pad2 = (n: number): string => String(n).padStart(2, '0');
const toDateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export type CameraPopupStreamState = 'auto' | 'loading' | 'live' | 'unavailable';

@customElement('m3e-camera-popup')
export class M3ECameraPopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public open = false;
  @property({ type: String }) public entityId = '';
  @property({ type: String }) public titleOverride = '';
  @property({ attribute: false }) public eventEntities?: string[];
  @property({ attribute: false }) public headerConfig?: M3EPopupHeaderConfig;
  @property({ type: Boolean }) public showTimeline = true;
  @property({ type: Boolean }) public showDeviceSelectors = false;
  @property({ type: Boolean }) public showDeviceEntities = false;
  /** Optional explicit stream state override for diagnostics / preview */
  @property({ type: String }) public streamState: CameraPopupStreamState = 'auto';

  @state() private _selectedDateKey = toDateKey(new Date());
  @state() private _segments: CameraTimelineSegment[] = [];
  @state() private _loadingTimeline = false;
  @state() private _detectionsOnly = false;
  @state() private _compactDensity = false;
  @state() private _selectedSegId: string | null = null;
  @state() private _internalStreamPhase: 'loading' | 'live' | 'unavailable' = 'loading';
  @state() private _muted = true;
  @state() private _cacheBust = 0;
  @state() private _isFullscreen = false;

  @query('.cam-stream-slot') private _streamSlotEl?: HTMLElement;
  @query('.cam-viewport') private _viewportEl?: HTMLElement;

  private _streamEl: HaCameraStreamElement | null = null;
  private _loadToken = 0;
  private _streamTimer: number | null = null;

  private _onFullscreenChange = (): void => {
    const fsEl = document.fullscreenElement;
    const active = Boolean(fsEl && (fsEl === this._viewportEl || fsEl === this));
    this._isFullscreen = active;
    if (this._streamEl) {
      this._streamEl.fitMode = active ? 'contain' : 'cover';
    }
  };

  public override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('fullscreenchange', this._onFullscreenChange);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener('fullscreenchange', this._onFullscreenChange);
    this._loadToken++;
    this._clearStreamTimer();
    this._streamEl = null;
  }

  private _clearStreamTimer(): void {
    if (this._streamTimer !== null) {
      window.clearTimeout(this._streamTimer);
      this._streamTimer = null;
    }
  }

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  private get _entity(): HassEntity | undefined {
    return this.entityId ? this.hass?.states?.[this.entityId] : undefined;
  }

  private get _effectiveStreamPhase(): 'loading' | 'live' | 'unavailable' {
    if (this.streamState !== 'auto') return this.streamState;
    if (isCameraUnavailable(this._entity)) return 'unavailable';
    return this._internalStreamPhase;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open') && this.open) {
      this._selectedDateKey = toDateKey(new Date());
      this._selectedSegId = null;
      void this._initStream();
      if (this.showTimeline) void this._loadTimeline();
    } else if (this.open && (changed.has('entityId') || changed.has('_selectedDateKey'))) {
      if (this.showTimeline) void this._loadTimeline();
    }
    if (this.open && (changed.has('hass') || changed.has('_muted') || changed.has('streamState'))) {
      this._syncStreamElement();
    }
  }

  private async _initStream(): Promise<void> {
    this._clearStreamTimer();
    if (isCameraUnavailable(this._entity)) {
      this._internalStreamPhase = 'unavailable';
      return;
    }
    this._internalStreamPhase = 'loading';
    const loaded = await ensureHaCameraStreamLoaded();
    await this.updateComplete;
    if (!this.open) return;

    if (loaded) {
      this._mountStreamElement();
      this._streamTimer = window.setTimeout(() => {
        this._streamTimer = null;
        if (!isCameraUnavailable(this._entity)) {
          this._internalStreamPhase = 'live';
        }
      }, 280);
    } else {
      // Fallback: stay live via snapshot if entity_picture exists, else unavailable
      const snap = getCameraSnapshotUrl(this._entity, this._cacheBust);
      this._internalStreamPhase = snap ? 'live' : 'unavailable';
    }
  }

  private _mountStreamElement(): void {
    const slot = this._streamSlotEl;
    if (!slot || typeof customElements === 'undefined' || !customElements.get('ha-camera-stream')) {
      return;
    }
    if (!this._streamEl) {
      const el = document.createElement('ha-camera-stream') as HaCameraStreamElement;
      el.className = 'cam-ha-stream';
      el.controls = false;
      el.fitMode = 'cover';
      this._streamEl = el;
    }
    this._syncStreamElement();
    if (this._streamEl.parentElement !== slot) {
      slot.replaceChildren(this._streamEl);
    }
  }

  private _syncStreamElement(): void {
    if (!this._streamEl) return;
    if (this.hass) this._streamEl.hass = this.hass;
    if (this._entity) this._streamEl.stateObj = this._entity;
    this._streamEl.muted = this._muted;
  }

  private async _loadTimeline(): Promise<void> {
    if (!this.hass || !this.entityId) return;
    const token = ++this._loadToken;
    this._loadingTimeline = true;
    const [y, m, d] = this._selectedDateKey.split('-').map(Number);
    const dateObj = new Date(y, (m || 1) - 1, d || 1);
    const eventIds = findCameraEventEntities(this.hass, this.entityId, this.eventEntities);

    try {
      const segs = await fetchCameraDayTimeline(
        this.hass,
        this.entityId,
        eventIds,
        dateObj,
        this._locale,
      );
      if (token !== this._loadToken) return;
      this._segments = segs;
    } catch {
      if (token !== this._loadToken) return;
      this._segments = [];
    } finally {
      if (token === this._loadToken) this._loadingTimeline = false;
    }
  }

  private _retryStream(): void {
    this._cacheBust = Date.now();
    this.streamState = 'auto';
    void this._initStream();
  }

  private _toggleFullscreen(): void {
    const el = this._viewportEl;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  }

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onClosed(): void {
    this._loadToken++;
    this._clearStreamTimer();
    this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
  }

  private _getRelatedDeviceEntities(): HassEntity[] {
    if (!this.showDeviceEntities || !this.hass?.states || !this.entityId) return [];
    const reg = (
      this.hass as unknown as {
        entities?: Record<string, { device_id?: string | null; disabled_by?: string | null; hidden_by?: string | null }>;
      }
    ).entities;
    const deviceId = reg?.[this.entityId]?.device_id;
    if (!deviceId || !reg) return [];
    const out: HassEntity[] = [];
    for (const [eid, entry] of Object.entries(reg)) {
      if (eid === this.entityId || entry?.device_id !== deviceId) continue;
      if (entry?.disabled_by || entry?.hidden_by) continue;
      const st = this.hass.states[eid];
      if (st) out.push(st);
    }
    return out.slice(0, 8);
  }

  private _buildVerticalHistoryBars(segments: CameraTimelineSegment[]): {
    windowStartMs: number;
    windowEndMs: number;
    trackHeightPx: number;
    bands: Array<{
      id: string;
      label: string;
      startMs: number;
      endMs: number;
      topPx: number;
      heightPx: number;
      labelTopPx: number;
    }>;
  } {
    const [y, m, d] = this._selectedDateKey.split('-').map(Number);
    const dayStart = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
    const now = new Date();
    const isToday =
      dayStart.getFullYear() === now.getFullYear() &&
      dayStart.getMonth() === now.getMonth() &&
      dayStart.getDate() === now.getDate();
    const dayEnd = isToday
      ? now
      : new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
    const windowStartMs = dayStart.getTime();
    const windowEndMs = Math.max(windowStartMs + 60_000, dayEnd.getTime());
    const spanMs = windowEndMs - windowStartMs;

    // Keep only active motion/detection/state segments (neutral track represents idle/clear).
    const active = segments
      .filter((s) => s.kind !== 'muted')
      .map((s) => ({
        id: s.id,
        label: s.label,
        startMs: Math.max(windowStartMs, Math.min(windowEndMs, s.startMs)),
        endMs: Math.max(windowStartMs, Math.min(windowEndMs, s.endMs)),
      }))
      .sort((a, b) => a.startMs - b.startMs || b.endMs - a.endMs);

    // Merge overlapping or contiguous duplicate segments before rendering.
    const merged: Array<{ id: string; label: string; startMs: number; endMs: number }> = [];
    for (const seg of active) {
      const prev = merged[merged.length - 1];
      if (prev && seg.startMs <= prev.endMs + 1000 && prev.label === seg.label) {
        prev.endMs = Math.max(prev.endMs, seg.endMs);
      } else if (prev && seg.startMs <= prev.endMs && prev.startMs === seg.startMs && prev.endMs === seg.endMs) {
        continue;
      } else {
        merged.push({ ...seg });
      }
    }

    const baseTrackPx = this._compactDensity ? 220 : 280;
    const minLabelGap = 22;
    let prevLabelTop = -Infinity;

    const bands = merged.map((seg) => {
      const startRatio = Math.max(0, Math.min(1, (seg.startMs - windowStartMs) / spanMs));
      const endRatio = Math.max(startRatio, Math.min(1, (seg.endMs - windowStartMs) / spanMs));
      const topPx = Math.round(startRatio * baseTrackPx);
      const heightPx = Math.max(4, Math.round((endRatio - startRatio) * baseTrackPx));
      const rawLabelTop = Math.max(0, topPx - 2);
      const labelTopPx =
        prevLabelTop === -Infinity ? rawLabelTop : Math.max(rawLabelTop, prevLabelTop + minLabelGap);
      prevLabelTop = labelTopPx;
      return {
        ...seg,
        topPx,
        heightPx,
        labelTopPx,
      };
    });

    const lastLabelBottom = bands.length > 0 ? bands[bands.length - 1].labelTopPx + 22 : 0;
    const trackHeightPx = Math.max(baseTrackPx, lastLabelBottom + 4);

    return { windowStartMs, windowEndMs, trackHeightPx, bands };
  }

  protected override render() {
    const it = this._locale === 'it';
    const lang = this.hass?.language || (it ? 'it-IT' : 'en-US');
    const ent = this._entity;
    const title =
      this.titleOverride ||
      String(ent?.attributes?.friendly_name || this.entityId.replace(/^camera\./, ''));
    const phase = this._effectiveStreamPhase;
    const relAge = formatRelativeAge(ent, this._locale);
    const subtitle =
      phase === 'live'
        ? it
          ? 'Live'
          : 'Live'
        : phase === 'loading'
          ? it
            ? 'Connessione…'
            : 'Connecting…'
          : relAge || (it ? 'Non disponibile' : 'Unavailable');

    const snapUrl = getCameraSnapshotUrl(ent, this._cacheBust);
    const visibleSegments = filterCameraTimeline(this._segments, this._detectionsOnly);
    const relatedEntities = this._getRelatedDeviceEntities();
    const hasSecondary =
      this.showTimeline || this.showDeviceSelectors || relatedEntities.length > 0;
    const todayKey = toDateKey(new Date());

    return html`
      <m3e-dialog
        class="camera-popup-dialog"
        .open=${this.open}
        archetype=${hasSecondary ? 'two-pane' : 'single'}
        .splitScroll=${hasSecondary}
        .draggable=${false}
        @m3e-close=${this._requestClose}
        @m3e-closed=${this._onClosed}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .config=${this.headerConfig}
          .entityId=${this.entityId}
          .defaultTitle=${title}
          .subtitle=${subtitle}
          .defaultActions=${[
            {
              id: 'refresh',
              icon: 'mdi:refresh',
              label: it ? 'Aggiorna' : 'Refresh',
              tap_action: { action: 'card-action', card_action: 'refresh' },
            },
          ]}
          @m3e-close=${this._requestClose}
          @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
            if (e.detail.action === 'refresh') {
              this._retryStream();
              if (this.showTimeline) void this._loadTimeline();
            }
          }}
        ></m3e-popup-header>

        <!-- Primary pane: 16/9 Video Viewport + Controls -->
        <div slot="primary" class="cam-primary-pane">
          <div class="cam-viewport is-phase-${phase} ${this._isFullscreen ? 'is-fullscreen' : ''}">
            <div class="cam-stream-slot ${phase === 'live' ? 'is-visible' : ''}"></div>

            ${snapUrl
              ? html`<img
                  class="cam-snapshot-layer ${phase === 'loading' ? 'is-blurred' : phase === 'live' && this._streamEl ? 'is-underlay' : ''}"
                  src=${snapUrl}
                  alt=${title}
                />`
              : nothing}

            ${phase === 'live'
              ? html`
                  <div class="cam-live-badge">
                    <span class="cam-live-dot"></span>
                    <span>LIVE</span>
                  </div>
                  <div class="cam-player-controls">
                    <button
                      type="button"
                      class="cam-ctrl-btn"
                      aria-label=${this._muted
                        ? it
                          ? 'Attiva audio'
                          : 'Unmute'
                        : it
                          ? 'Disattiva audio'
                          : 'Mute'}
                      @pointerdown=${m3ePress}
                      @click=${() => {
                        this._muted = !this._muted;
                      }}
                    >
                      <ha-icon
                        icon=${this._muted ? 'mdi:volume-off' : 'mdi:volume-high'}
                      ></ha-icon>
                    </button>
                    <button
                      type="button"
                      class="cam-ctrl-btn"
                      aria-label=${this._isFullscreen
                        ? it
                          ? 'Esci da schermo intero'
                          : 'Exit fullscreen'
                        : it
                          ? 'Schermo intero'
                          : 'Fullscreen'}
                      @pointerdown=${m3ePress}
                      @click=${() => this._toggleFullscreen()}
                    >
                      <ha-icon
                        icon=${this._isFullscreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'}
                      ></ha-icon>
                    </button>
                  </div>
                `
              : phase === 'loading'
                ? html`
                    <div class="cam-state-overlay is-loading">
                      <div class="cam-loading-pill">
                        <m3e-circular-progress
                          indeterminate
                          size="34"
                          strokeWidth="3.5"
                        ></m3e-circular-progress>
                        <span class="cam-loading-text">
                          ${it ? 'Connessione alla videocamera…' : 'Connecting to camera…'}
                        </span>
                      </div>
                    </div>
                  `
                : html`
                    <div class="cam-state-overlay is-unavailable">
                      <ha-icon class="cam-unavail-icon" icon="mdi:video-off-outline"></ha-icon>
                      <span class="cam-unavail-title">
                        ${it ? 'Vista live non disponibile' : 'Live view unavailable'}
                      </span>
                      <span class="cam-unavail-sub">
                        ${it
                          ? 'La videocamera potrebbe non essere raggiungibile'
                          : 'The camera may be unreachable'}
                      </span>
                      <button
                        type="button"
                        class="cam-retry-btn"
                        @pointerdown=${m3ePress}
                        @click=${() => this._retryStream()}
                      >
                        <ha-icon icon="mdi:refresh"></ha-icon>
                        <span>${it ? 'Riprova' : 'Retry'}</span>
                      </button>
                    </div>
                  `}
          </div>
        </div>

        <!-- Secondary pane: Timeline + Optional device sections -->
        ${hasSecondary
          ? html`
              <div slot="secondary" class="cam-secondary-pane">
                ${this.showTimeline
                  ? html`
                      <div class="cam-timeline-controls">
                        <m3e-date-nav
                          .value=${this._selectedDateKey}
                          .maxDate=${todayKey}
                          .locale=${this._locale}
                          @m3e-date-change=${(e: CustomEvent<{ value: string }>) => {
                            this._selectedDateKey = e.detail.value;
                          }}
                        ></m3e-date-nav>

                        <div class="cam-filter-actions">
                          <button
                            type="button"
                            class="cam-filter-btn ${this._detectionsOnly ? 'is-active' : ''}"
                            aria-pressed=${String(this._detectionsOnly)}
                            aria-label=${it ? 'Solo rilevamenti' : 'Detections only'}
                            title=${it ? 'Solo rilevamenti' : 'Detections only'}
                            @pointerdown=${m3ePress}
                            @click=${() => {
                              this._detectionsOnly = !this._detectionsOnly;
                            }}
                          >
                            <ha-icon icon="mdi:creation"></ha-icon>
                          </button>
                          <button
                            type="button"
                            class="cam-filter-btn ${this._compactDensity ? 'is-active' : ''}"
                            aria-pressed=${String(this._compactDensity)}
                            aria-label=${it
                              ? 'Vista compatta / dettagliata'
                              : 'Compact / detailed view'}
                            title=${it ? 'Vista compatta / dettagliata' : 'Compact / detailed view'}
                            @pointerdown=${m3ePress}
                            @click=${() => {
                              this._compactDensity = !this._compactDensity;
                            }}
                          >
                            <ha-icon icon="mdi:view-agenda-outline"></ha-icon>
                          </button>
                        </div>
                      </div>

                      <div class="cam-divider"></div>

                      <div
                        class="cam-timeline-list ${this._compactDensity ? 'is-compact' : ''} ${this._loadingTimeline ? 'is-loading' : ''}"
                      >
                        ${this._loadingTimeline
                          ? html`<div class="cam-empty">
                              ${it ? 'Caricamento cronologia…' : 'Loading timeline…'}
                            </div>`
                          : (() => {
                              const barData = this._buildVerticalHistoryBars(visibleSegments);
                              if (barData.bands.length === 0) {
                                return html`<div class="cam-empty">
                                  <ha-icon icon="mdi:timeline-clock-outline"></ha-icon>
                                  <span>
                                    ${this._detectionsOnly
                                      ? it
                                        ? 'Nessun rilevamento in questo giorno'
                                        : 'No detections on this day'
                                      : it
                                        ? 'Nessun evento registrato'
                                        : 'No recorded events'}
                                  </span>
                                </div>`;
                              }
                              return html`
                                <div
                                  class="cam-hbar-wrap"
                                  style="height:${barData.trackHeightPx}px"
                                >
                                  <div class="cam-hbar-track" aria-hidden="true">
                                    ${barData.bands.map((b) => {
                                      const isSelected = this._selectedSegId === b.id;
                                      return html`<span
                                        class="cam-hbar-band ${isSelected ? 'is-selected' : ''}"
                                        data-segment-id=${b.id}
                                        style="top:${b.topPx}px;height:${b.heightPx}px"
                                      ></span>`;
                                    })}
                                  </div>
                                  <div class="cam-hbar-labels">
                                    ${barData.bands.map((b) => {
                                      const isSelected = this._selectedSegId === b.id;
                                      return html`
                                        <button
                                          type="button"
                                          class="cam-hbar-label-row ${isSelected ? 'is-selected' : ''}"
                                          data-segment-id=${b.id}
                                          style="top:${b.labelTopPx}px"
                                          @pointerdown=${m3ePress}
                                          @click=${() => {
                                            this._selectedSegId = isSelected ? null : b.id;
                                          }}
                                        >
                                          <span class="cam-hbar-state">${b.label}</span>
                                          <span class="cam-hbar-time">
                                            ${formatClockTime(b.startMs, lang)}
                                          </span>
                                        </button>
                                      `;
                                    })}
                                  </div>
                                </div>
                              `;
                            })()}
                      </div>
                    `
                  : nothing}

                ${this.showDeviceSelectors
                  ? html`
                      <m3e-device-selectors
                        .hass=${this.hass}
                        .entityId=${this.entityId}
                      ></m3e-device-selectors>
                    `
                  : nothing}

                ${relatedEntities.length > 0
                  ? html`
                      <div class="cam-related-entities">
                        ${relatedEntities.map(
                          (re) => html`
                            <div class="cam-related-pill">
                              <span class="cam-related-name">
                                ${String(re.attributes?.friendly_name || re.entity_id)}
                              </span>
                              <span class="cam-related-state">${re.state}</span>
                            </div>
                          `,
                        )}
                      </div>
                    `
                  : nothing}
              </div>
            `
          : nothing}
      </m3e-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    m3eCollapsibleStyles,
    css`
      :host {
        display: contents;
      }

      .cam-primary-pane {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: 100%;
      }

      .cam-viewport {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 9;
        border-radius: 20px;
        overflow: hidden;
        background: var(--md-sys-color-scrim, #000000);
      }

      .cam-viewport:fullscreen,
      .cam-viewport.is-fullscreen {
        width: 100%;
        height: 100%;
        aspect-ratio: auto;
        border-radius: 0;
        background: var(--md-sys-color-scrim, #000000);
      }

      .cam-viewport::backdrop {
        background: var(--md-sys-color-scrim, #000000);
      }

      .cam-viewport:fullscreen .cam-snapshot-layer,
      .cam-viewport.is-fullscreen .cam-snapshot-layer {
        object-fit: contain;
      }

      .cam-stream-slot,
      .cam-ha-stream {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
        opacity: 0;
        transition: opacity 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cam-stream-slot.is-visible {
        opacity: 1;
        z-index: 2;
      }

      .cam-snapshot-layer {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        z-index: 1;
        transition:
          filter 240ms ease,
          opacity 240ms ease;
      }

      .cam-snapshot-layer.is-blurred {
        filter: blur(12px);
        transform: scale(1.05);
        opacity: 0.25;
      }

      .cam-snapshot-layer.is-underlay {
        opacity: 0.9;
      }

      .cam-live-badge {
        position: absolute;
        top: 12px;
        left: 12px;
        z-index: 3;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000) 62%, transparent);
        backdrop-filter: blur(8px);
        color: #ffffff;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
      }

      .cam-live-dot {
        width: 7px;
        height: 7px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #a8c7fa);
        animation: cam-dot-pulse 1.5s ease-in-out infinite;
      }

      .cam-player-controls {
        position: absolute;
        right: 10px;
        bottom: 10px;
        z-index: 3;
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }

      .cam-ctrl-btn {
        appearance: none;
        border: 0;
        width: 36px;
        height: 36px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000) 62%, transparent);
        backdrop-filter: blur(8px);
        color: #ffffff;
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .cam-state-overlay {
        position: absolute;
        inset: 0;
        z-index: 3;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 16px;
        text-align: center;
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 68%, transparent);
        backdrop-filter: blur(8px);
      }

      .cam-loading-pill {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 14px 20px;
        border-radius: 20px;
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 76%, transparent);
        color: #ffffff;
        --m3e-progress-color: #ffffff;
        --m3e-progress-track-color: rgba(255, 255, 255, 0.24);
      }

      .cam-loading-text {
        font-size: 13px;
        font-weight: 500;
        color: #ffffff;
      }

      .cam-unavail-icon {
        --mdc-icon-size: 28px;
        color: rgba(255, 255, 255, 0.78);
      }

      .cam-unavail-title {
        font-size: 15px;
        font-weight: 600;
        color: #ffffff;
      }

      .cam-unavail-sub {
        font-size: 12px;
        color: rgba(255, 255, 255, 0.76);
        max-width: 260px;
      }

      .cam-retry-btn {
        appearance: none;
        border: 0;
        margin-top: 4px;
        min-height: 38px;
        padding: 0 18px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        --mdc-icon-size: 16px;
      }

      /* Secondary pane: timeline */
      .cam-secondary-pane {
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-height: 0;
        flex: 1 1 auto;
      }

      .cam-timeline-controls {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        flex-shrink: 0;
      }

      .cam-timeline-controls m3e-date-nav {
        flex: 1 1 auto;
        min-width: 0;
      }

      .cam-filter-actions {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .cam-filter-btn {
        appearance: none;
        border: 0;
        width: 36px;
        height: 36px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 18px;
        transition:
          background 180ms ease,
          color 180ms ease;
      }

      .cam-filter-btn.is-active {
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .cam-divider {
        height: 1px;
        width: 100%;
        background: color-mix(in srgb, var(--md-sys-color-primary, #a8c7fa) 50%, transparent);
        flex-shrink: 0;
      }

      .cam-timeline-list {
        display: flex;
        flex-direction: column;
        min-height: 220px;
        flex: 1 1 auto;
        overflow-y: auto;
        touch-action: pan-y;
        transition: opacity 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cam-timeline-list.is-loading {
        opacity: 0.55;
      }

      .cam-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 28px 16px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-size: 13px;
        text-align: center;
        --mdc-icon-size: 24px;
      }

      /* Vertical History Bar (HA history bar rotated 90 deg) */
      .cam-hbar-wrap {
        position: relative;
        display: flex;
        align-items: stretch;
        gap: 14px;
        padding: 6px 4px;
        box-sizing: border-box;
        flex-shrink: 0;
      }

      .cam-hbar-track {
        position: relative;
        width: 16px;
        min-width: 16px;
        height: 100%;
        border-radius: 8px;
        background: var(--md-sys-color-surface-container-highest, #343438);
        overflow: hidden;
        flex-shrink: 0;
      }

      .cam-hbar-band {
        position: absolute;
        left: 0;
        right: 0;
        min-height: 4px;
        border-radius: 4px;
        background: var(--md-sys-color-primary, #a8c7fa);
        transition: opacity 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cam-hbar-band.is-selected {
        box-shadow: inset 0 0 0 2px var(--md-sys-color-on-primary, #062e6f);
      }

      .cam-hbar-labels {
        position: relative;
        flex: 1 1 auto;
        min-width: 0;
        height: 100%;
      }

      .cam-hbar-label-row {
        position: absolute;
        left: 0;
        right: 0;
        appearance: none;
        border: 0;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
        height: 20px;
        padding: 0 8px;
        border-radius: 8px;
        text-align: left;
        font: inherit;
        cursor: pointer;
        transition: background-color 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cam-hbar-label-row:hover {
        background: color-mix(in srgb, var(--md-sys-color-on-surface, #e3e2e6) 8%, transparent);
      }

      .cam-hbar-label-row.is-selected {
        background: var(--md-sys-color-surface-container-high, #282a2f);
      }

      .cam-hbar-state {
        font-size: 13px;
        font-weight: 500;
        line-height: 20px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .cam-hbar-time {
        font-size: 12px;
        font-weight: 500;
        line-height: 20px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        flex-shrink: 0;
      }

      @media (prefers-reduced-motion: reduce) {
        .cam-hbar-band,
        .cam-hbar-label-row {
          transition: none;
        }
      }

      .cam-related-entities {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        padding-top: 4px;
      }

      .cam-related-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
        font-size: 12px;
      }

      .cam-related-state {
        font-weight: 600;
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      @keyframes cam-dot-pulse {
        0%,
        100% {
          opacity: 1;
        }
        50% {
          opacity: 0.35;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .cam-live-dot {
          animation: none;
        }
        .cam-tl-pill,
        .cam-timeline-list {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-camera-popup': M3ECameraPopup;
  }
}
