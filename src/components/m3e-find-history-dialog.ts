import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EPopupHeaderConfig } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import {
  ensureHaMapLoaded,
  fetchDayLocationHistory,
  FIT_PADDING_HISTORY,
  formatStopDuration,
  groupIntoStops,
  resolveAccentHex,
  reverseGeocode,
  type FindStop,
  type HaMapEditableLocation,
  type HaMapElement,
  type HaMapPathPoint,
} from '../utils/find-core';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-date-nav';

const pad2 = (n: number): string => String(n).padStart(2, '0');
const toDateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

@customElement('m3e-find-history-dialog')
export class M3EFindHistoryDialog extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public open = false;
  @property({ type: String }) public entityId = '';
  @property({ type: String }) public deviceName = '';
  @property({ attribute: false }) public headerConfig?: M3EPopupHeaderConfig;

  @state() private _selectedDateKey = toDateKey(new Date());
  @state() private _loading = false;
  @state() private _error = '';
  @state() private _stops: FindStop[] = [];
  @state() private _trailPoints: HaMapPathPoint[] = [];
  @state() private _selectedStopIdx: number | null = null;
  @state() private _indicatorTop = 0;
  @state() private _indicatorReady = false;
  @state() private _indicatorPopSeq = 0;
  @state() private _mapReady = false;

  @query('.history-map-slot') private _mapSlotEl?: HTMLElement;
  @query('.history-timeline') private _timelineEl?: HTMLElement;

  private _mapEl: HaMapElement | null = null;
  private _loadToken = 0;
  private _loadedKey = '';

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._loadToken++;
    this._mapEl = null;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open') && this.open) {
      this._selectedDateKey = toDateKey(new Date());
      this._selectedStopIdx = null;
      void this._initMapAndLoad();
    } else if (this.open && (changed.has('entityId') || changed.has('_selectedDateKey'))) {
      void this._loadDayHistory();
    }
    if (changed.has('hass') && this._mapEl && this.hass) {
      this._mapEl.hass = this.hass;
      this._mapEl.darkMode = Boolean(this.hass.themes?.darkMode);
    }
  }

  private async _initMapAndLoad(): Promise<void> {
    const ready = await ensureHaMapLoaded();
    this._mapReady = ready;
    await this.updateComplete;
    this._mountMapElement();
    await this._loadDayHistory();
  }

  private _mountMapElement(): void {
    const host = this._mapSlotEl;
    if (!host) return;
    if (!this._mapEl) {
      const el = document.createElement('ha-map') as HaMapElement;
      el.className = 'history-ha-map';
      el.autoFit = false;
      el.fitZones = false;
      this._mapEl = el;
    }
    if (this.hass) {
      this._mapEl.hass = this.hass;
      this._mapEl.darkMode = Boolean(this.hass.themes?.darkMode);
    }
    if (this._mapEl.parentElement !== host) {
      host.replaceChildren(this._mapEl);
    }
  }

  private async _loadDayHistory(): Promise<void> {
    if (!this.hass || !this.entityId) return;
    const reqKey = `${this.entityId}|${this._selectedDateKey}`;
    const isSameDay = reqKey === this._loadedKey && this._stops.length > 0;
    const token = ++this._loadToken;
    // Never flash white/clear timeline when refreshing the already-loaded day
    if (!isSameDay) {
      this._loading = true;
      this._selectedStopIdx = null;
    }
    this._error = '';

    const [y, m, d] = this._selectedDateKey.split('-').map(Number);
    const dateObj = new Date(y, (m || 1) - 1, d || 1);

    try {
      const rawPoints = await fetchDayLocationHistory(this.hass, this.entityId, dateObj);
      if (token !== this._loadToken) return;
      const grouped = groupIntoStops(rawPoints);
      this._loadedKey = reqKey;
      this._trailPoints = grouped.trailPoints;
      this._stops = grouped.stops;
      this._loading = false;

      await this.updateComplete;
      this._mountMapElement();
      this._syncMapData();
      this._fitFullRoute();

      // Background reverse geocoding (max 8 stops without known HA zone)
      void this._geocodeStops(token);
    } catch (err: unknown) {
      if (token !== this._loadToken) return;
      this._loading = false;
      this._stops = [];
      this._trailPoints = [];
      this._error =
        err instanceof Error && err.message
          ? err.message
          : this._locale === 'it'
            ? 'Errore nel caricamento della cronologia'
            : 'Failed to load location history';
    }
  }

  private async _geocodeStops(token: number): Promise<void> {
    let budget = 8;
    for (let i = 0; i < this._stops.length && budget > 0; i++) {
      if (token !== this._loadToken) return;
      const stop = this._stops[i];
      if (stop.zone || stop.address) continue;
      budget--;
      const addr = await reverseGeocode(stop.lat, stop.lon);
      if (token !== this._loadToken) return;
      if (addr) {
        const next = [...this._stops];
        next[i] = { ...next[i], address: addr };
        this._stops = next;
      }
    }
  }

  private _syncMapData(): void {
    const mapEl = this._mapEl;
    if (!mapEl) return;
    const accent = resolveAccentHex(this);

    if (this.hass) {
      const dark = Boolean(this.hass.themes?.darkMode);
      mapEl.hass = this.hass;
      mapEl.themeMode = dark ? 'dark' : 'light';
      mapEl.darkMode = dark;
    }
    mapEl.entities = [];
    mapEl.clusterMarkers = false;

    const nextPaths =
      this._trailPoints.length >= 2
        ? [
            {
              points: this._trailPoints.map((p, idx) => ({
                point: [p.latitude, p.longitude] as [number, number],
                timestamp: new Date(p.timestamp ?? Date.now() + idx * 1000),
              })),
              color: accent,
              ...(this._trailPoints.length >= 3 ? { gradualOpacity: 0.6 } : {}),
            },
          ]
        : [];
    mapEl.paths = nextPaths;

    const locations: HaMapEditableLocation[] = this._stops.map((stop, idx) => {
      const isSelected = this._selectedStopIdx === idx;
      const sz = isSelected ? 32 : 26;
      const marker = document.createElement('div');
      marker.className = `m3e-find-marker${isSelected ? ' is-active' : ''}`;
      // Never set `position` on outer wrapper (HA 2026 MapEngine marker contract)
      marker.style.display = 'grid';
      marker.style.placeItems = 'center';
      marker.style.width = `${sz}px`;
      marker.style.height = `${sz}px`;
      marker.style.borderRadius = '9999px';
      marker.style.background = accent;
      marker.style.color = '#ffffff';
      marker.style.fontSize = '12px';
      marker.style.fontWeight = '600';
      marker.style.boxShadow = isSelected
        ? `0 0 0 4px color-mix(in srgb, ${accent} 32%, transparent)`
        : '0 2px 6px rgba(0, 0, 0, 0.35)';
      marker.style.cursor = 'pointer';
      marker.textContent = String(idx + 1);
      if (isSelected && typeof marker.animate === 'function') {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (!reduced) {
          marker.animate(
            [
              { transform: 'scale(0.8)' },
              { transform: 'scale(1.22)', offset: 0.52 },
              { transform: 'scale(0.96)', offset: 0.78 },
              { transform: 'scale(1)' },
            ],
            { duration: 360, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
          );
        }
      }
      marker.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this._selectStop(idx, true);
      });

      return {
        id: stop.id,
        location: [stop.lat, stop.lon],
        elementSize: [sz, sz],
        title: stop.zone || stop.address || `${stop.lat.toFixed(4)}, ${stop.lon.toFixed(4)}`,
        color: accent,
        element: marker,
        locationEditable: false,
        radiusEditable: false,
        activatable: true,
        fit: true,
      };
    });
    mapEl.editableLocations = [...locations];

    // Re-assert fresh array references once ha-map finishes upgrading/rendering
    const uc = (mapEl as unknown as { updateComplete?: Promise<unknown> }).updateComplete;
    if (uc) {
      void uc.then(() => {
        if (!this.open || this._mapEl !== mapEl) return;
        mapEl.paths = [...nextPaths];
        mapEl.editableLocations = [...locations];
      });
    }
  }

  private _fitFullRoute(): void {
    const mapEl = this._mapEl;
    if (!mapEl) return;
    const coords =
      this._trailPoints.length > 0
        ? this._trailPoints
        : this._stops.map((s) => ({ latitude: s.lat, longitude: s.lon }));
    if (coords.length === 0) return;

    if (coords.length === 1) {
      const c = coords[0];
      if (typeof mapEl.setView === 'function') {
        mapEl.setView([c.latitude, c.longitude], 16);
      } else if (typeof mapEl.fitBounds === 'function') {
        mapEl.fitBounds(
          [
            [c.latitude - 0.001, c.longitude - 0.001],
            [c.latitude + 0.001, c.longitude + 0.001],
          ],
          { padding: FIT_PADDING_HISTORY, zoom: 16 },
        );
      } else if (mapEl.leafletMap?.setView) {
        mapEl.leafletMap.setView([c.latitude, c.longitude], 16, { animate: false });
      }
      return;
    }

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const c of coords) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLon) minLon = c.longitude;
      if (c.longitude > maxLon) maxLon = c.longitude;
    }

    const bounds: [[number, number], [number, number]] = [
      [minLat, minLon],
      [maxLat, maxLon],
    ];
    if (typeof mapEl.fitBounds === 'function') {
      mapEl.fitBounds(bounds, { padding: FIT_PADDING_HISTORY, zoom: 16 });
    } else if (mapEl.leafletMap?.fitBounds) {
      mapEl.leafletMap.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
    }
  }

  private _syncIndicatorPosition(): void {
    const idx = this._selectedStopIdx;
    const list = this._timelineEl;
    if (idx === null || !list) {
      this._indicatorReady = false;
      return;
    }
    const dot = list.querySelector<HTMLElement>(`[data-stop-index="${idx}"] .timeline-dot`);
    if (!dot) return;
    const listRect = list.getBoundingClientRect();
    const dotRect = dot.getBoundingClientRect();
    const targetTop = Math.round(dotRect.top - listRect.top + list.scrollTop + dotRect.height / 2 - 11);
    this._indicatorTop = targetTop;
    this._indicatorReady = true;
  }

  private _selectStop(idx: number, fromMarker = false): void {
    if (idx < 0 || idx >= this._stops.length) return;
    this._selectedStopIdx = idx;
    this._indicatorPopSeq += 1;
    this._syncMapData();
    void this.updateComplete.then(() => this._syncIndicatorPosition());

    const stop = this._stops[idx];
    const mapEl = this._mapEl as
      | (HaMapElement & {
          flyTo?: (center: [number, number], zoom?: number, opts?: Record<string, unknown>) => void;
          easeTo?: (opts: Record<string, unknown>) => void;
          leafletMap?: {
            flyTo?: (center: [number, number], zoom?: number, opts?: Record<string, unknown>) => void;
            setView?: (center: [number, number], zoom?: number, opts?: Record<string, unknown>) => void;
          };
        })
      | null;
    if (mapEl && stop) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!reduced && typeof mapEl.flyTo === 'function') {
        mapEl.flyTo([stop.lat, stop.lon], 17, { duration: 0.45 });
      } else if (!reduced && typeof mapEl.easeTo === 'function') {
        mapEl.easeTo({ center: [stop.lon, stop.lat], zoom: 17, duration: 450 });
      } else if (typeof mapEl.setView === 'function') {
        mapEl.setView([stop.lat, stop.lon], 17);
      } else if (typeof mapEl.fitBounds === 'function') {
        mapEl.fitBounds(
          [
            [stop.lat - 0.0008, stop.lon - 0.0008],
            [stop.lat + 0.0008, stop.lon + 0.0008],
          ],
          { padding: FIT_PADDING_HISTORY, zoom: 17 },
        );
      } else if (!reduced && typeof mapEl.leafletMap?.flyTo === 'function') {
        mapEl.leafletMap.flyTo([stop.lat, stop.lon], 17, { duration: 0.45 });
      } else if (mapEl.leafletMap?.setView) {
        mapEl.leafletMap.setView([stop.lat, stop.lon], 17, { animate: !reduced });
      }
    }

    if (fromMarker && this._timelineEl) {
      // NEVER use scrollIntoView() — compute scrollTop relative to timeline container only
      const row = this._timelineEl.querySelector<HTMLElement>(`[data-stop-index="${idx}"]`);
      if (row) {
        const list = this._timelineEl;
        const targetTop = Math.max(0, row.offsetTop - list.offsetTop - 16);
        list.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
    }
  }

  private _formatTime(ts: number): string {
    const dt = new Date(ts);
    return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  }

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onClosed(): void {
    this._loadToken++;
    this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
  }

  protected override render() {
    const it = this._locale === 'it';
    const todayKey = toDateKey(new Date());

    return html`
      <m3e-dialog
        class="find-history-dialog"
        .open=${this.open}
        archetype="two-pane"
        mobileMode="fullscreen"
        .splitScroll=${true}
        .draggable=${false}
        @m3e-close=${this._requestClose}
        @m3e-closed=${this._onClosed}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .config=${this.headerConfig}
          .defaultTitle=${it ? 'Cronologia posizioni' : 'Location history'}
          .subtitle=${this.deviceName}
          @m3e-close=${this._requestClose}
        ></m3e-popup-header>

        <div slot="primary" class="history-map-pane">
          <div class="history-map-box">
            <div class="history-map-slot"></div>
            ${!this._mapReady && !this._mapEl
              ? html`<div class="history-map-fallback">
                  <ha-icon icon="mdi:map-outline"></ha-icon>
                </div>`
              : nothing}
            ${this._stops.length > 0
              ? html`
                  <button
                    type="button"
                    class="fit-route-btn"
                    aria-label=${it ? 'Mostra percorso completo' : 'Fit full route'}
                    title=${it ? 'Mostra percorso completo' : 'Fit full route'}
                    @pointerdown=${m3ePress}
                    @click=${() => {
                      this._selectedStopIdx = null;
                      this._syncMapData();
                      this._fitFullRoute();
                    }}
                  >
                    <ha-icon icon="mdi:fit-to-screen-outline"></ha-icon>
                  </button>
                `
              : nothing}
          </div>
        </div>

        <div slot="secondary" class="history-list-pane">
          <div class="history-day-bar">
            <m3e-date-nav
              .value=${this._selectedDateKey}
              .maxDate=${todayKey}
              .locale=${this._locale}
              @m3e-date-change=${(e: CustomEvent<{ value: string }>) => {
                if (e.detail?.value && e.detail.value <= todayKey) {
                  this._selectedDateKey = e.detail.value;
                }
              }}
            ></m3e-date-nav>
          </div>

          <div class="history-timeline">
            ${this._stops.length > 0
              ? html`
                  <div
                    class="timeline-active-indicator ${this._indicatorReady && this._selectedStopIdx !== null ? 'is-visible' : ''}"
                    data-pop-seq=${String(this._indicatorPopSeq)}
                    style="transform: translate3d(0, ${this._indicatorTop}px, 0)"
                    aria-hidden="true"
                  >
                    <span class="timeline-active-ring"></span>
                  </div>
                `
              : nothing}
            ${this._loading
              ? html`<div class="history-empty">
                  ${it ? 'Caricamento cronologia...' : 'Loading history...'}
                </div>`
              : this._error
                ? html`<div class="history-empty is-error">${this._error}</div>`
                : this._stops.length === 0
                  ? html`<div class="history-empty">
                      <ha-icon icon="mdi:map-marker-off-outline"></ha-icon>
                      <span>${it ? 'Nessuna posizione registrata' : 'No recorded locations'}</span>
                    </div>`
                  : this._stops.map((stop, idx) => {
                      const isActive = this._selectedStopIdx === idx;
                      const label =
                        stop.zone ||
                        stop.address ||
                        `${stop.lat.toFixed(4)}, ${stop.lon.toFixed(4)}`;
                      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                        `${stop.lat},${stop.lon}`,
                      )}`;
                      return html`
                        <div
                          class="timeline-row ${isActive ? 'is-active' : ''}"
                          data-stop-index=${String(idx)}
                          @click=${() => this._selectStop(idx, false)}
                        >
                          <div class="timeline-time">${this._formatTime(stop.startTime)}</div>
                          <div class="timeline-rail" aria-hidden="true">
                            <span class="timeline-dot ${isActive ? 'is-active' : ''}"></span>
                            ${idx < this._stops.length - 1
                              ? html`<span class="timeline-line"></span>`
                              : nothing}
                          </div>
                          <div class="timeline-card ${isActive ? 'is-active' : ''}">
                            <div class="timeline-card-head">
                              <span class="timeline-title">${label}</span>
                              ${stop.durationMs >= 60000
                                ? html`<span class="timeline-dur">
                                    ${formatStopDuration(stop.durationMs, this._locale)}
                                  </span>`
                                : nothing}
                            </div>
                            <div class="timeline-card-meta">
                              <span class="timeline-range">
                                ${this._formatTime(stop.startTime)} – ${this._formatTime(stop.endTime)}
                              </span>
                              <a
                                class="timeline-maps-chip"
                                href=${mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                @click=${(e: MouseEvent) => e.stopPropagation()}
                              >
                                <ha-icon icon="mdi:google-maps"></ha-icon>
                                <span>${it ? 'Apri Maps' : 'Open Maps'}</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      `;
                    })}
          </div>
        </div>
      </m3e-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .history-map-pane {
        display: flex;
        flex-direction: column;
        width: 100%;
      }

      .history-map-box {
        position: relative;
        width: 100%;
        height: 38dvh;
        min-height: 220px;
        max-height: 340px;
        border-radius: 20px;
        overflow: hidden;
        background: var(--md-sys-color-surface-container, #1e1f24);
      }

      .history-map-slot,
      .history-ha-map {
        display: block;
        width: 100%;
        height: 100%;
      }

      .history-map-fallback {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-on-surface-variant);
        --mdc-icon-size: 32px;
      }

      .fit-route-btn {
        position: absolute;
        top: 12px;
        right: 12px;
        z-index: 2;
        appearance: none;
        border: 0;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 20px;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
      }

      .history-list-pane {
        display: flex;
        flex-direction: column;
        gap: 12px;
        min-height: 0;
        flex: 1 1 auto;
      }

      .history-day-bar {
        display: flex;
        align-items: center;
        justify-content: stretch;
        width: 100%;
        flex-shrink: 0;
      }

      .history-day-bar m3e-date-nav {
        width: 100%;
      }

      .history-timeline {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-height: 0;
        flex: 1 1 auto;
        overflow-y: auto;
        touch-action: pan-y;
        padding-bottom: 12px;
      }

      /* Sliding spring active indicator along the timeline rail */
      .timeline-active-indicator {
        position: absolute;
        left: 51px;
        top: 0;
        width: 22px;
        height: 22px;
        z-index: 2;
        pointer-events: none;
        display: grid;
        place-items: center;
        opacity: 0;
        transition:
          transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1),
          opacity 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .timeline-active-indicator.is-visible {
        opacity: 1;
      }

      .timeline-active-ring {
        width: 22px;
        height: 22px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-primary, #a8c7fa) 24%, transparent);
        border: 2.5px solid var(--md-sys-color-primary, #a8c7fa);
        box-sizing: border-box;
        animation: m3e-indicator-pop 340ms cubic-bezier(0.34, 1.56, 0.64, 1);
      }

      @keyframes m3e-indicator-pop {
        0% {
          transform: scale(0.85);
        }
        55% {
          transform: scale(1.14);
        }
        100% {
          transform: scale(1);
        }
      }

      @keyframes m3e-stop-card-pop {
        0% {
          transform: scale(0.985);
        }
        55% {
          transform: scale(1.01);
        }
        100% {
          transform: scale(1);
        }
      }

      .history-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 32px 16px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        font-size: 14px;
        text-align: center;
        --mdc-icon-size: 28px;
      }

      .history-empty.is-error {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .timeline-row {
        display: grid;
        grid-template-columns: 44px 20px 1fr;
        gap: 8px;
        align-items: stretch;
        cursor: pointer;
      }

      .timeline-time {
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        padding-top: 15px;
        text-align: right;
      }

      .timeline-rail {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        padding-top: 16px;
      }

      .timeline-dot {
        position: relative;
        z-index: 1;
        width: 12px;
        height: 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-outline, #8e9099);
        box-shadow: 0 0 0 3px var(--md-sys-color-surface, #131316);
        flex-shrink: 0;
        transition:
          background 180ms ease,
          box-shadow 180ms ease,
          transform 180ms ease;
      }

      .timeline-dot.is-active {
        background: var(--md-sys-color-primary, #a8c7fa);
        box-shadow:
          0 0 0 3px var(--md-sys-color-surface, #131316),
          0 0 0 6px var(--md-sys-color-primary-container, rgba(168, 199, 250, 0.3));
        transform: scale(1.1);
      }

      .timeline-line {
        position: absolute;
        top: 22px;
        bottom: -26px;
        left: 50%;
        width: 2px;
        transform: translateX(-50%);
        background: var(--md-sys-color-outline-variant, #44474e);
        pointer-events: none;
      }

      .timeline-card {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 12px 14px;
        border-radius: 18px;
        background: var(--md-sys-color-surface-container, #1e1f24);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        transition:
          background-color 220ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 280ms cubic-bezier(0.34, 1.56, 0.64, 1);
      }

      .timeline-card.is-active {
        border-radius: 22px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        animation: m3e-stop-card-pop 280ms cubic-bezier(0.34, 1.56, 0.64, 1);
      }

      @media (prefers-reduced-motion: reduce) {
        .timeline-active-indicator,
        .timeline-card {
          transition: none;
        }
        .timeline-active-ring,
        .timeline-card.is-active {
          animation: none;
        }
      }
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .timeline-card-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 8px;
      }

      .timeline-title {
        font-size: 14px;
        font-weight: 500;
        line-height: 19px;
        overflow-wrap: anywhere;
      }

      .timeline-dur {
        flex-shrink: 0;
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        font-variant-numeric: tabular-nums;
      }

      .timeline-card-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .timeline-range {
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        opacity: 0.78;
      }

      .timeline-maps-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3px 10px;
        border-radius: 9999px;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        color: inherit;
        text-decoration: none;
        font-size: 12px;
        font-weight: 500;
        --mdc-icon-size: 14px;
      }

      @media (min-width: 840px) {
        .history-map-box {
          height: 460px;
          max-height: none;
        }

        .history-list-pane {
          max-height: 460px;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-find-history-dialog': M3EFindHistoryDialog;
  }
}
