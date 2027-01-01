import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant, M3ECameraCardConfig } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import {
  ensureHaCameraStreamLoaded,
  findCameraEventEntities,
  formatRelativeAge,
  getCameraSnapshotUrl,
  normalizeCameraState,
  type CameraNormalizedState,
  type HaCameraStreamElement,
} from '../utils/camera-core';
import '../components/m3e-camera-popup';

@customElement('m3e-camera-card')
export class M3ECameraCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3ECameraCardConfig;
  @state() private _popupMounted = false;
  @state() private _popupOpen = false;
  @state() private _liveReady = false;
  @state() private _cacheBust = 0;

  @query('.card-stream-slot') private _streamSlotEl?: HTMLElement;

  private _streamEl: HaCameraStreamElement | null = null;
  private _refreshTimer: number | null = null;

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-camera-card-editor');
    return document.createElement('m3e-camera-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3ECameraCardConfig {
    const cam = hass
      ? Object.keys(hass.states).find((id) => id.startsWith('camera.')) ?? 'camera.front_door'
      : 'camera.front_door';
    return {
      type: 'custom:m3e-camera-card',
      entity: cam,
      camera_view: 'auto',
      aspect_ratio: '4/3',
      show_status_pill: true,
      show_expand_button: true,
      show_timeline: true,
      show_device_selectors: false,
      show_device_entities: false,
    };
  }

  public setConfig(config: M3ECameraCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-camera-card: define a camera entity');
    }
    this._config = {
      camera_view: 'auto',
      aspect_ratio: '4/3',
      show_status_pill: true,
      show_expand_button: true,
      show_timeline: true,
      show_device_selectors: false,
      show_device_entities: false,
      ...config,
      type: 'custom:m3e-camera-card',
    };
  }

  public getCardSize(): number {
    return this._config?.aspect_ratio === '16/9' ? 4 : 5;
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: 3,
    };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this._startSnapshotTicker();
    void this._maybeInitLiveStream();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._refreshTimer !== null) {
      window.clearInterval(this._refreshTimer);
      this._refreshTimer = null;
    }
    this._streamEl = null;
  }

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  private get _entity(): HassEntity | undefined {
    return this._config?.entity ? this.hass?.states?.[this._config.entity] : undefined;
  }

  private _startSnapshotTicker(): void {
    if (this._refreshTimer !== null) window.clearInterval(this._refreshTimer);
    this._refreshTimer = window.setInterval(() => {
      const st = normalizeCameraState(this._entity);
      if (st === 'unavailable' || st === 'off') return;
      const view = this._config?.camera_view ?? 'auto';
      // Refresh snapshot with cache-buster in 'auto' and 'snapshot' modes, and while 'live' stream is not yet ready
      if (view !== 'live' || !this._liveReady) {
        this._cacheBust = Date.now();
      }
    }, 10_000);
  }

  private async _maybeInitLiveStream(): Promise<void> {
    const st = normalizeCameraState(this._entity);
    if (!this._config || this._config.camera_view !== 'live' || st === 'unavailable' || st === 'off') {
      this._liveReady = false;
      return;
    }
    const ok = await ensureHaCameraStreamLoaded();
    if (!ok || !this.isConnected) return;
    await this.updateComplete;
    this._mountStreamElement();
    this._liveReady = true;
  }

  private _mountStreamElement(): void {
    const slot = this._streamSlotEl;
    if (!slot || typeof customElements === 'undefined' || !customElements.get('ha-camera-stream')) {
      return;
    }
    if (!this._streamEl) {
      const el = document.createElement('ha-camera-stream') as HaCameraStreamElement;
      el.className = 'card-ha-stream';
      el.controls = false;
      el.muted = true;
      el.fitMode = 'cover';
      this._streamEl = el;
    }
    if (this.hass) this._streamEl.hass = this.hass;
    if (this._entity) this._streamEl.stateObj = this._entity;
    if (this._streamEl.parentElement !== slot) {
      slot.replaceChildren(this._streamEl);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('_config') || changed.has('hass')) {
      const st = normalizeCameraState(this._entity);
      if (this._config?.camera_view === 'live' && st !== 'unavailable' && st !== 'off' && !this._liveReady) {
        void this._maybeInitLiveStream();
      } else if (st === 'unavailable' || st === 'off') {
        this._liveReady = false;
      }
    }
    if (changed.has('hass') && this._streamEl) {
      if (this.hass) this._streamEl.hass = this.hass;
      if (this._entity) this._streamEl.stateObj = this._entity;
    }
  }

  public openPopup(): void {
    this._popupMounted = true;
    this._popupOpen = true;
  }

  private _resolveSubtitle(camState: CameraNormalizedState, isLiveActive: boolean): string {
    const it = this._locale === 'it';
    if (camState === 'unavailable') return it ? 'Non disponibile' : 'Unavailable';
    if (camState === 'off') return it ? 'Spenta' : 'Off';
    if (camState === 'recording') return it ? 'Registrazione in corso' : 'Recording';
    if (isLiveActive) return it ? 'Streaming attivo' : 'Live streaming';

    // Check if any sibling detection sensor is currently 'on'
    if (this.hass && this._config?.entity) {
      const siblings = findCameraEventEntities(
        this.hass,
        this._config.entity,
        this._config.event_entities,
      );
      const activeDet = siblings.find((id) => this.hass?.states?.[id]?.state === 'on');
      if (activeDet) {
        const st = this.hass.states[activeDet];
        const lbl = String(st?.attributes?.friendly_name || activeDet.replace(/^binary_sensor\./, ''));
        const age = formatRelativeAge(st, this._locale);
        return it
          ? `Ultimo evento: ${lbl}${age ? ` • ${age}` : ''}`
          : `Last event: ${lbl}${age ? ` • ${age}` : ''}`;
      }
    }

    const age = formatRelativeAge(this._entity, this._locale);
    return it
      ? age
        ? `Inattiva • ${age}`
        : 'Inattiva'
      : age
        ? `Idle • ${age}`
        : 'Idle';
  }

  protected override render() {
    if (!this._config) return nothing;
    const it = this._locale === 'it';
    const ent = this._entity;
    const title =
      this._config.name ||
      String(ent?.attributes?.friendly_name || this._config.entity.replace(/^camera\./, ''));
    const camState = normalizeCameraState(ent);
    const isUnavail = camState === 'unavailable' || camState === 'off';
    const isRecording = camState === 'recording';
    const isLiveActive =
      !isUnavail &&
      (camState === 'streaming' || (this._config.camera_view === 'live' && this._liveReady));
    const snapUrl = getCameraSnapshotUrl(ent, this._cacheBust);
    const subtitle = this._resolveSubtitle(camState, isLiveActive);
    const ratio = this._config.aspect_ratio ?? '4/3';
    const aspectStyle =
      ratio === '16/9' ? 'aspect-ratio: 16 / 9' : ratio === 'auto' ? '' : 'aspect-ratio: 4 / 3';

    const pillClass =
      camState === 'unavailable'
        ? 'is-error'
        : camState === 'off'
          ? 'is-off'
          : isRecording
            ? 'is-recording'
            : isLiveActive
              ? 'is-live'
              : 'is-idle';

    return html`
      <ha-card
        class="m3e-camera-card ${isUnavail ? 'is-unavailable' : ''} ${isLiveActive ? 'is-live' : `is-${camState}`}"
        data-camera-state=${camState}
        role="button"
        tabindex="0"
        aria-label=${title}
        @click=${() => this.openPopup()}
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.openPopup();
          }
        }}
      >
        <div class="media-stage" style=${aspectStyle}>
          ${isUnavail
            ? html`
                <div class="media-unavail">
                  <ha-icon icon="mdi:video-off-outline"></ha-icon>
                  <span>
                    ${camState === 'off'
                      ? it
                        ? 'Videocamera spenta'
                        : 'Camera off'
                      : it
                        ? 'Videocamera non disponibile'
                        : 'Camera unavailable'}
                  </span>
                </div>
              `
            : html`
                ${snapUrl
                  ? html`<img class="media-img" src=${snapUrl} alt=${title} />`
                  : html`<div class="media-placeholder">
                      <ha-icon icon="mdi:cctv"></ha-icon>
                    </div>`}
                ${this._config.camera_view === 'live'
                  ? html`<div
                      class="card-stream-slot ${this._liveReady ? 'is-ready' : ''}"
                    ></div>`
                  : nothing}
              `}

          <div class="scrim-top" aria-hidden="true"></div>
          <div class="scrim-bottom" aria-hidden="true"></div>

          ${this._config.show_status_pill !== false
            ? html`
                <div class="status-pill ${pillClass}">
                  ${camState === 'unavailable'
                    ? html`<ha-icon icon="mdi:alert-circle-outline"></ha-icon>
                        <span>Offline</span>`
                    : camState === 'off'
                      ? html`<ha-icon icon="mdi:video-off-outline"></ha-icon>
                          <span>${it ? 'Spenta' : 'Off'}</span>`
                      : isRecording
                        ? html`<span class="rec-dot"></span><span>${it ? 'REC' : 'REC'}</span>`
                        : isLiveActive
                          ? html`<span class="live-dot"></span><span>LIVE</span>`
                          : html`<ha-icon icon="mdi:video-outline"></ha-icon>
                              <span class="idle-label">${it ? 'Inattiva' : 'Idle'}</span>`}
                </div>
              `
            : nothing}

          <div class="bottom-overlay">
            <div class="title-col">
              <span class="cam-title">${title}</span>
              <span class="cam-subtitle">${subtitle}</span>
            </div>

            ${this._config.show_expand_button !== false
              ? html`
                  <button
                    type="button"
                    class="expand-btn"
                    aria-label=${it ? 'Espandi videocamera' : 'Expand camera'}
                    @pointerdown=${m3ePress}
                    @click=${(e: MouseEvent) => {
                      e.stopPropagation();
                      this.openPopup();
                    }}
                  >
                    <ha-icon icon="mdi:arrow-expand"></ha-icon>
                  </button>
                `
              : nothing}
          </div>
        </div>
      </ha-card>

      ${this._popupMounted
        ? html`
            <m3e-camera-popup
              .hass=${this.hass}
              .open=${this._popupOpen}
              .entityId=${this._config.entity}
              .titleOverride=${this._config.name || ''}
              .eventEntities=${this._config.event_entities}
              .headerConfig=${this._config.popup_header}
              .showTimeline=${this._config.show_timeline !== false}
              .showDeviceSelectors=${Boolean(this._config.show_device_selectors)}
              .showDeviceEntities=${Boolean(this._config.show_device_entities)}
              @m3e-close=${() => {
                this._popupOpen = false;
              }}
              @m3e-closed=${() => {
                this._popupMounted = false;
              }}
            ></m3e-camera-popup>
          `
        : nothing}
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      ha-card.m3e-camera-card {
        position: relative;
        background: var(--md-sys-color-surface-container-low, #1d1b20);
        color: var(--md-sys-color-on-surface, #e6e0e9);
        border-radius: var(--md-sys-shape-corner-extra-large, 28px);
        overflow: hidden;
        isolation: isolate;
        contain: layout paint;
        cursor: pointer;
        border: var(--ha-card-border-width, 0px) solid var(--ha-card-border-color, transparent);
        box-shadow: var(--ha-card-box-shadow, none);
      }

      .media-stage {
        position: relative;
        width: 100%;
        min-height: 180px;
        background: var(--md-sys-color-surface-container-lowest, #0e0e11);
        overflow: hidden;
      }

      .media-img,
      .card-stream-slot,
      .card-ha-stream {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .card-stream-slot {
        opacity: 0;
        transition: opacity 220ms ease;
      }

      .card-stream-slot.is-ready {
        opacity: 1;
      }

      .media-unavail,
      .media-placeholder {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        color: var(--md-sys-color-on-surface-variant, #cac4d0);
        font-size: 13px;
        --mdc-icon-size: 32px;
      }

      .scrim-top {
        position: absolute;
        inset: 0 0 auto 0;
        height: 76px;
        pointer-events: none;
        z-index: 2;
        background: linear-gradient(
          to bottom,
          color-mix(in srgb, var(--md-sys-color-scrim, #000000) 58%, transparent) 0%,
          transparent 100%
        );
      }

      .scrim-bottom {
        position: absolute;
        inset: auto 0 0 0;
        height: 112px;
        pointer-events: none;
        z-index: 2;
        background: linear-gradient(
          to top,
          color-mix(in srgb, var(--md-sys-color-scrim, #000000) 76%, transparent) 0%,
          transparent 100%
        );
      }

      .status-pill {
        position: absolute;
        top: 14px;
        left: 14px;
        z-index: 3;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 28px;
        padding: 0 11px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 58%, transparent);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        color: #ffffff;
        font-size: 12px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        --mdc-icon-size: 14px;
      }

      .status-pill.is-error,
      .status-pill.is-recording {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .live-dot {
        width: 7px;
        height: 7px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #a8c7fa);
        animation: cam-card-pulse 1.5s ease-in-out infinite;
      }

      .rec-dot {
        width: 7px;
        height: 7px;
        border-radius: 9999px;
        background: var(--md-sys-color-error, #ffb4ab);
        animation: cam-card-pulse 1.1s ease-in-out infinite;
      }

      .bottom-overlay {
        position: absolute;
        left: 16px;
        right: 16px;
        bottom: 14px;
        z-index: 3;
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 12px;
      }

      .title-col {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        flex: 1 1 auto;
      }

      .cam-title {
        font-size: 18px;
        font-weight: 600;
        line-height: 24px;
        color: #ffffff;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .cam-subtitle {
        font-size: 13px;
        line-height: 18px;
        color: rgba(255, 255, 255, 0.84);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .expand-btn {
        appearance: none;
        border: 0;
        flex-shrink: 0;
        width: 48px;
        height: 48px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #2b2930);
        color: var(--md-sys-color-on-surface, #e6e0e9);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 22px;
      }

      @keyframes cam-card-pulse {
        0%,
        100% {
          opacity: 1;
        }
        50% {
          opacity: 0.35;
        }
      }

      @keyframes cam-card-spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .live-dot,
        .stale-spinner {
          animation: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-camera-card': M3ECameraCard;
  }
}
