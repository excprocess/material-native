import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant, M3EFindCardConfig } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { ScrollFadeController } from '../utils/scroll-fade';
import {
  ensureHaMapLoaded,
  findCompanionEntities,
  FIT_PADDING_CARD,
  formatBatteryInfo,
  formatLastUpdated,
  getSmartThingsFindTrackers,
  hasValidCoords,
  recenterCardMap,
  syncMapLockedVisuals,
  toggleRingAction,
  triggerRefreshAction,
  type FindCompanionEntities,
  type HaMapElement,
} from '../utils/find-core';
import '../components/m3e-dynamic-icon';
import '../components/m3e-find-history-dialog';

@customElement('m3e-find-card')
export class M3EFindCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3EFindCardConfig;
  @state() private _selectedIdx = 0;
  @state() private _refreshing = false;
  @state() private _historyMounted = false;
  @state() private _historyOpen = false;

  @query('.find-map-slot') private _mapSlotEl?: HTMLElement;
  @query('.device-strip') private _stripEl?: HTMLElement;

  private _mapEl: HaMapElement | null = null;
  private _lastMapSig = '';
  private _lastRenderSig = '';
  private _refreshTimer: number | null = null;
  private readonly _scrollFade = new ScrollFadeController(this);

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-find-card-editor');
    return document.createElement('m3e-find-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3EFindCardConfig {
    const trackers = getSmartThingsFindTrackers(hass);
    return {
      type: 'custom:m3e-find-card',
      mode: 'auto',
      ...(trackers.length === 1 ? { entity: trackers[0] } : { entities: trackers.slice(0, 4) }),
      default_zoom: 15,
      interactive_map: false,
      show_ring: true,
      show_history: true,
      show_badges: true,
    };
  }

  public setConfig(config: M3EFindCardConfig): void {
    if (!config) throw new Error('m3e-find-card: invalid config');
    this._config = {
      mode: 'auto',
      default_zoom: 15,
      interactive_map: false,
      show_ring: true,
      show_history: true,
      show_badges: true,
      ...config,
      type: 'custom:m3e-find-card',
    };
    this._lastMapSig = '';
    this._lastRenderSig = '';
  }

  public getCardSize(): number {
    return this._resolveEffectiveMode() === 'carousel' ? 5 : 4;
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
    void ensureHaMapLoaded().then(() => {
      this._syncMapElement();
    });
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._refreshTimer !== null) {
      window.clearTimeout(this._refreshTimer);
      this._refreshTimer = null;
    }
    this._mapEl = null;
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (
      changed.has('_config') ||
      changed.has('_selectedIdx') ||
      changed.has('_refreshing') ||
      changed.has('_historyOpen') ||
      changed.has('_historyMounted')
    ) {
      return true;
    }
    if (changed.has('hass')) {
      const nextSig = this._computeRenderSig();
      if (nextSig !== this._lastRenderSig) {
        this._lastRenderSig = nextSig;
        return true;
      }
      return false;
    }
    return true;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this._lastRenderSig = this._computeRenderSig();
    this._syncMapElement();
    if (this._stripEl) {
      this._scrollFade.attach(this._stripEl);
    }
    if (changed.has('_selectedIdx')) {
      this._centerSelectedPill();
    }
  }

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  private _getResolvedEntities(): string[] {
    const cfg = this._config;
    if (!cfg) return [];
    const list: string[] = [];
    if (cfg.entity && typeof cfg.entity === 'string') {
      list.push(cfg.entity);
    }
    if (Array.isArray(cfg.entities)) {
      for (const item of cfg.entities) {
        const eid = typeof item === 'string' ? item : item?.entity;
        if (eid && !list.includes(eid)) list.push(eid);
      }
    }
    if (list.length > 0) return list;
    return getSmartThingsFindTrackers(this.hass);
  }

  private _resolveEffectiveMode(): 'single' | 'carousel' {
    const cfgMode = this._config?.mode ?? 'auto';
    if (cfgMode === 'single' || cfgMode === 'carousel') return cfgMode;
    const cfg = this._config;
    if (cfg?.entity && (!Array.isArray(cfg.entities) || cfg.entities.length === 0)) {
      return 'single';
    }
    if (Array.isArray(cfg?.entities) && cfg.entities.length === 1) {
      return 'single';
    }
    return 'carousel';
  }

  private _getActiveEntityId(): string | null {
    const entities = this._getResolvedEntities();
    if (entities.length === 0) return null;
    const idx = Math.max(0, Math.min(this._selectedIdx, entities.length - 1));
    return entities[idx];
  }

  private _computeRenderSig(): string {
    if (!this.hass || !this._config) return '';
    const entities = this._getResolvedEntities();
    const dark = this.hass.themes?.darkMode ? '1' : '0';
    const lang = this.hass.language ?? '';
    const parts = [dark, lang, String(this._selectedIdx), entities.join(',')];
    for (const eid of entities) {
      const st = this.hass.states[eid];
      const comp = findCompanionEntities(this.hass, eid);
      parts.push(
        eid,
        st?.state ?? '',
        String(st?.attributes?.latitude ?? ''),
        String(st?.attributes?.longitude ?? ''),
        String(st?.attributes?.last_seen_local ?? st?.last_updated ?? ''),
        String(st?.attributes?.battery_level ?? ''),
        comp.ringSwitch ? (this.hass.states[comp.ringSwitch]?.state ?? '') : '',
        comp.batterySensor ? (this.hass.states[comp.batterySensor]?.state ?? '') : '',
        comp.leftBatterySensor ? (this.hass.states[comp.leftBatterySensor]?.state ?? '') : '',
        comp.rightBatterySensor ? (this.hass.states[comp.rightBatterySensor]?.state ?? '') : '',
        comp.connectionSensor ? (this.hass.states[comp.connectionSensor]?.state ?? '') : '',
        comp.directionSensor ? (this.hass.states[comp.directionSensor]?.state ?? '') : '',
      );
    }
    return parts.join('|');
  }

  private _syncMapElement(): void {
    const host = this._mapSlotEl;
    const activeId = this._getActiveEntityId();
    if (!host || !activeId || !this.hass) return;

    if (!this._mapEl) {
      const el = document.createElement('ha-map') as HaMapElement;
      el.className = 'find-ha-map';
      el.autoFit = true;
      el.fitZones = false;
      this._mapEl = el;
    }

    if (this._mapEl.parentElement !== host) {
      host.replaceChildren(this._mapEl);
    }

    const stateObj = this.hass.states[activeId];
    const zoom = Math.max(5, Math.min(19, Number(this._config?.default_zoom ?? 15)));
    const interactive = Boolean(this._config?.interactive_map);
    const dark = Boolean(this.hass.themes?.darkMode);
    const lat = Number(stateObj?.attributes?.latitude);
    const lon = Number(stateObj?.attributes?.longitude);

    this._mapEl.hass = this.hass;
    this._mapEl.darkMode = dark;
    this._mapEl.zoom = zoom;
    syncMapLockedVisuals(this._mapEl, !interactive);

    const mapSig = `${activeId}|${lat}|${lon}|${zoom}|${interactive ? 1 : 0}`;
    if (mapSig !== this._lastMapSig) {
      this._lastMapSig = mapSig;
      const mapEl = this._mapEl;
      const applyEntities = () => {
        if (!this.isConnected || this._mapEl !== mapEl || !this.hass) return;
        mapEl.hass = this.hass;
        mapEl.darkMode = Boolean(this.hass.themes?.darkMode);
        mapEl.zoom = zoom;
        mapEl.entities = [{ entity: activeId, focus: true }];
        if (hasValidCoords(stateObj)) {
          requestAnimationFrame(() => {
            recenterCardMap(mapEl, lat, lon, zoom, FIT_PADDING_CARD);
          });
        }
      };
      applyEntities();
      const uc = (mapEl as unknown as { updateComplete?: Promise<unknown> }).updateComplete;
      if (uc) {
        void uc.then(() => {
          if (this._lastMapSig === mapSig) applyEntities();
        });
      } else if (typeof customElements !== 'undefined' && !customElements.get('ha-map')) {
        void customElements.whenDefined('ha-map').then(() => {
          if (this._lastMapSig === mapSig) applyEntities();
        });
      }
    }
  }

  private _centerSelectedPill(): void {
    const strip = this._stripEl;
    if (!strip) return;
    const pill = strip.querySelector<HTMLElement>(`[data-device-index="${this._selectedIdx}"]`);
    if (!pill) return;
    // NEVER use scrollIntoView() — compute scrollLeft strictly on strip
    const targetLeft = Math.max(
      0,
      pill.offsetLeft - (strip.clientWidth - pill.offsetWidth) / 2,
    );
    strip.scrollTo({ left: targetLeft, behavior: 'smooth' });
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

  private async _onRefresh(entityId: string, companions: FindCompanionEntities): Promise<void> {
    if (this._refreshing) return;
    this._refreshing = true;
    try {
      await triggerRefreshAction(this.hass, entityId, companions);
    } finally {
      if (this._refreshTimer !== null) window.clearTimeout(this._refreshTimer);
      this._refreshTimer = window.setTimeout(() => {
        this._refreshing = false;
        this._refreshTimer = null;
      }, 900);
    }
  }

  private async _onToggleRing(companions: FindCompanionEntities): Promise<void> {
    await toggleRingAction(this.hass, companions);
  }

  private _openHistory(): void {
    this._historyMounted = true;
    this._historyOpen = true;
  }

  private _renderBadges(
    stateObj: HassEntity | undefined,
    companions: FindCompanionEntities,
  ) {
    if (this._config?.show_badges === false || !this.hass) return nothing;
    const it = this._locale === 'it';
    const connState = companions.connectionSensor
      ? String(this.hass.states[companions.connectionSensor]?.state ?? '').toLowerCase()
      : '';
    const isOffline =
      connState === 'offline' ||
      connState === 'disconnected' ||
      stateObj?.state === 'unavailable';
    const zoneRaw = stateObj?.state;
    const zoneLabel =
      zoneRaw &&
      zoneRaw !== 'not_home' &&
      zoneRaw !== 'unknown' &&
      zoneRaw !== 'unavailable'
        ? zoneRaw === 'home'
          ? it
            ? 'Casa'
            : 'Home'
          : zoneRaw
        : null;
    const bat = formatBatteryInfo(this.hass, stateObj, companions);
    const dir = companions.directionSensor
      ? this.hass.states[companions.directionSensor]?.state
      : undefined;
    const dirLabel =
      dir && dir !== 'unknown' && dir !== 'unavailable' ? dir : null;

    if (!isOffline && !zoneLabel && !bat && !dirLabel) return nothing;

    return html`
      <div class="find-badges">
        ${isOffline
          ? html`<span class="find-chip is-error">
              <ha-icon icon="mdi:cloud-off-outline"></ha-icon>
              <span>Offline</span>
            </span>`
          : nothing}
        ${zoneLabel
          ? html`<span class="find-chip">
              <ha-icon icon="mdi:map-marker-outline"></ha-icon>
              <span>${zoneLabel}</span>
            </span>`
          : nothing}
        ${bat
          ? html`<span class="find-chip ${bat.isLow ? 'is-error' : ''}">
              ${bat.numericLevel !== null
                ? html`<m3e-dynamic-icon
                    class="chip-dyn-icon"
                    icon="battery"
                    .level=${bat.numericLevel / 100}
                  ></m3e-dynamic-icon>`
                : html`<ha-icon icon="mdi:battery-outline"></ha-icon>`}
              <span>${bat.label}</span>
            </span>`
          : nothing}
        ${dirLabel
          ? html`<span class="find-chip">
              <ha-icon icon="mdi:compass-outline"></ha-icon>
              <span>${dirLabel}</span>
            </span>`
          : nothing}
      </div>
    `;
  }

  protected override render() {
    if (!this._config) return nothing;
    const it = this._locale === 'it';
    const entities = this._getResolvedEntities();

    if (entities.length === 0) {
      return html`
        <ha-card class="m3e-find-card is-empty">
          <div class="find-empty-state">
            <ha-icon icon="mdi:radar"></ha-icon>
            <span>
              ${it
                ? 'Nessun dispositivo SmartThings Find trovato'
                : 'No SmartThings Find devices found'}
            </span>
          </div>
        </ha-card>
      `;
    }

    const mode = this._resolveEffectiveMode();
    const activeIdx = Math.max(0, Math.min(this._selectedIdx, entities.length - 1));
    const activeId = entities[activeIdx];
    const stateObj = this.hass?.states?.[activeId];
    const companions = findCompanionEntities(this.hass, activeId);
    const deviceName = String(
      stateObj?.attributes?.friendly_name || activeId.replace(/^device_tracker\./, ''),
    );
    const lastUpdated = formatLastUpdated(stateObj, this._locale);
    const hasRing = Boolean(
      this._config.show_ring !== false &&
        companions.ringSwitch &&
        this.hass?.states?.[companions.ringSwitch],
    );
    const isRinging = Boolean(
      hasRing && this.hass?.states?.[companions.ringSwitch!]?.state === 'on',
    );
    const showHistory = this._config.show_history !== false;
    const defaultH = mode === 'carousel' ? 210 : 200;
    const mapHeight = Math.max(140, Math.min(500, Number(this._config.map_height ?? defaultH)));
    const interactive = Boolean(this._config.interactive_map);

    return html`
      <ha-card class="m3e-find-card is-mode-${mode}">
        <div
          class="find-map-wrap ${interactive ? 'is-interactive' : 'is-locked'}"
          style="height: ${mapHeight}px"
        >
          <div class="find-map-slot"></div>
          ${!interactive ? html`<div class="find-map-shield" aria-hidden="true"></div>` : nothing}
          <div class="find-map-scrim" aria-hidden="true"></div>

          <!-- Top-right M3E tonal action stack -->
          <div class="find-top-actions">
            ${showHistory
              ? html`
                  <button
                    type="button"
                    class="tonal-icon-btn"
                    aria-label=${it ? 'Cronologia posizioni' : 'Location history'}
                    title=${it ? 'Cronologia posizioni' : 'Location history'}
                    @pointerdown=${m3ePress}
                    @click=${() => this._openHistory()}
                  >
                    <ha-icon icon="mdi:history"></ha-icon>
                  </button>
                `
              : nothing}
            <button
              type="button"
              class="tonal-icon-btn"
              aria-label=${it ? 'Dettagli dispositivo' : 'Device details'}
              title=${it ? 'Dettagli dispositivo' : 'Device details'}
              @pointerdown=${m3ePress}
              @click=${() => this._openMoreInfo(activeId)}
            >
              <ha-icon icon="mdi:information-outline"></ha-icon>
            </button>
            ${mode === 'single'
              ? html`
                  <button
                    type="button"
                    class="tonal-icon-btn ${this._refreshing ? 'is-spinning' : ''}"
                    aria-label=${it ? 'Aggiorna posizione' : 'Refresh location'}
                    title=${it ? 'Aggiorna posizione' : 'Refresh location'}
                    @pointerdown=${m3ePress}
                    @click=${() => void this._onRefresh(activeId, companions)}
                  >
                    <ha-icon icon="mdi:refresh"></ha-icon>
                  </button>
                `
              : nothing}
          </div>

          ${mode === 'single'
            ? html`
                <div class="single-bottom-overlay">
                  <button
                    type="button"
                    class="single-info-card"
                    @pointerdown=${m3ePress}
                    @click=${() => this._openMoreInfo(activeId)}
                  >
                    <div class="info-head">
                      <span class="device-name">${deviceName}</span>
                      ${lastUpdated
                        ? html`<span class="device-updated">${lastUpdated}</span>`
                        : nothing}
                    </div>
                    ${this._renderBadges(stateObj, companions)}
                  </button>

                  ${hasRing
                    ? html`
                        <button
                          type="button"
                          class="ring-fab ${isRinging ? 'is-ringing' : ''}"
                          aria-label=${isRinging
                            ? it
                              ? 'Ferma squillo'
                              : 'Stop ring'
                            : it
                              ? 'Fai squillare'
                              : 'Ring device'}
                          aria-pressed=${String(isRinging)}
                          @pointerdown=${m3ePress}
                          @click=${() => void this._onToggleRing(companions)}
                        >
                          <ha-icon
                            icon=${isRinging ? 'mdi:stop' : 'mdi:bell-ring-outline'}
                          ></ha-icon>
                        </button>
                      `
                    : nothing}
                </div>
              `
            : nothing}
        </div>

        ${mode === 'carousel'
          ? html`
              <div class="carousel-dock">
                <div class="carousel-info-bar">
                  <button
                    type="button"
                    class="carousel-info-main"
                    @pointerdown=${m3ePress}
                    @click=${() => this._openMoreInfo(activeId)}
                  >
                    <div class="info-head">
                      <span class="device-name">${deviceName}</span>
                      ${lastUpdated
                        ? html`<span class="device-updated">${lastUpdated}</span>`
                        : nothing}
                    </div>
                    ${this._renderBadges(stateObj, companions)}
                  </button>

                  <div class="carousel-quick-actions">
                    ${hasRing
                      ? html`
                          <button
                            type="button"
                            class="tonal-icon-btn ring-inline-btn ${isRinging ? 'is-ringing' : ''}"
                            aria-label=${isRinging
                              ? it
                                ? 'Ferma squillo'
                                : 'Stop ring'
                              : it
                                ? 'Fai squillare'
                                : 'Ring device'}
                            aria-pressed=${String(isRinging)}
                            @pointerdown=${m3ePress}
                            @click=${() => void this._onToggleRing(companions)}
                          >
                            <ha-icon
                              icon=${isRinging ? 'mdi:stop' : 'mdi:bell-ring-outline'}
                            ></ha-icon>
                          </button>
                        `
                      : nothing}
                    <button
                      type="button"
                      class="tonal-icon-btn ${this._refreshing ? 'is-spinning' : ''}"
                      aria-label=${it ? 'Aggiorna posizione' : 'Refresh location'}
                      @pointerdown=${m3ePress}
                      @click=${() => void this._onRefresh(activeId, companions)}
                    >
                      <ha-icon icon="mdi:refresh"></ha-icon>
                    </button>
                  </div>
                </div>

                <div
                  class="device-strip m3e-scroll-fade"
                  role="tablist"
                  aria-label=${it ? 'Dispositivi SmartThings Find' : 'SmartThings Find devices'}
                >
                  ${entities.map((eid, idx) => {
                    const st = this.hass?.states?.[eid];
                    const name = String(
                      st?.attributes?.friendly_name || eid.replace(/^device_tracker\./, ''),
                    );
                    const pic = st?.attributes?.entity_picture as string | undefined;
                    const isSelected = idx === activeIdx;
                    return html`
                      <button
                        type="button"
                        role="tab"
                        aria-selected=${String(isSelected)}
                        aria-label=${name}
                        title=${name}
                        data-device-index=${String(idx)}
                        class="device-pill ${isSelected ? 'is-active' : ''}"
                        @pointerdown=${m3ePress}
                        @click=${() => {
                          this._selectedIdx = idx;
                        }}
                      >
                        ${pic
                          ? html`<img class="device-pill-img" src=${pic} alt=${name} />`
                          : html`<ha-icon icon="mdi:map-marker-outline"></ha-icon>`}
                      </button>
                    `;
                  })}
                </div>
              </div>
            `
          : nothing}
      </ha-card>

      ${this._historyMounted
        ? html`
            <m3e-find-history-dialog
              .hass=${this.hass}
              .open=${this._historyOpen}
              .entityId=${activeId}
              .deviceName=${deviceName}
              .headerConfig=${this._config.popup_header}
              @m3e-close=${() => {
                this._historyOpen = false;
              }}
              @m3e-closed=${() => {
                this._historyMounted = false;
              }}
            ></m3e-find-history-dialog>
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

      ha-card.m3e-find-card {
        position: relative;
        background: var(--md-sys-color-surface-container-low, #1d1b20);
        color: var(--md-sys-color-on-surface, #e6e0e9);
        border-radius: var(--md-sys-shape-corner-extra-large, 28px);
        overflow: hidden;
        isolation: isolate;
        contain: layout paint;
        border: var(--ha-card-border-width, 0px) solid var(--ha-card-border-color, transparent);
        box-shadow: var(--ha-card-box-shadow, none);
      }

      .find-empty-state {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        min-height: 112px;
        padding: 20px;
        color: var(--md-sys-color-on-surface-variant, #cac4d0);
        font-size: 14px;
        font-weight: 500;
        --mdc-icon-size: 22px;
      }

      .find-map-wrap {
        position: relative;
        width: 100%;
        background: var(--md-sys-color-surface-container, #211f26);
        overflow: hidden;
      }

      .find-map-slot,
      .find-ha-map {
        display: block;
        width: 100%;
        height: 100%;
      }

      .find-map-shield {
        position: absolute;
        inset: 0;
        z-index: 1;
        touch-action: pan-y;
      }

      .find-map-scrim {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 52px;
        z-index: 2;
        pointer-events: none;
        background: linear-gradient(
          to bottom,
          transparent 0%,
          var(--md-sys-color-surface-container-low, #1d1b20) 100%
        );
      }

      .find-top-actions {
        position: absolute;
        top: 12px;
        right: 12px;
        z-index: 3;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .tonal-icon-btn {
        appearance: none;
        border: 0;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #2b2930);
        color: var(--md-sys-color-on-surface, #e6e0e9);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        --mdc-icon-size: 20px;
        transition:
          background 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .tonal-icon-btn.is-spinning ha-icon {
        animation: m3e-find-spin 0.8s linear infinite;
      }

      .tonal-icon-btn.ring-inline-btn {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .tonal-icon-btn.ring-inline-btn.is-ringing {
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        animation: m3e-find-ring-pulse 1.4s ease-in-out infinite;
      }

      .single-bottom-overlay {
        position: absolute;
        left: 12px;
        right: 12px;
        bottom: 12px;
        z-index: 3;
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 10px;
        pointer-events: none;
      }

      .single-info-card {
        pointer-events: auto;
        appearance: none;
        border: 0;
        text-align: left;
        flex: 1 1 auto;
        min-width: 0;
        max-width: calc(100% - 58px);
        padding: 10px 14px;
        border-radius: 18px;
        background: var(--md-sys-color-surface-container-high, #2b2930);
        color: var(--md-sys-color-on-surface, #e6e0e9);
        display: flex;
        flex-direction: column;
        gap: 6px;
        cursor: pointer;
      }

      .ring-fab {
        pointer-events: auto;
        appearance: none;
        border: 0;
        flex-shrink: 0;
        width: 48px;
        height: 48px;
        border-radius: 16px;
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 22px;
        transition:
          background 200ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms cubic-bezier(0.34, 1.45, 0.64, 1);
      }

      .ring-fab.is-ringing {
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        border-radius: 24px;
        animation: m3e-find-ring-pulse 1.4s ease-in-out infinite;
      }

      .carousel-dock {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 10px 16px 16px;
      }

      .carousel-info-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .carousel-info-main {
        appearance: none;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: left;
        padding: 0;
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
        cursor: pointer;
      }

      .carousel-quick-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .info-head {
        display: flex;
        align-items: baseline;
        gap: 8px;
        min-width: 0;
      }

      .device-name {
        font-size: 16px;
        font-weight: 600;
        line-height: 21px;
        color: var(--md-sys-color-on-surface, #e6e0e9);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .device-updated {
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #cac4d0);
        white-space: nowrap;
        flex-shrink: 0;
      }

      .find-badges {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      .find-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 24px;
        padding: 0 9px;
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        font-size: 12px;
        font-weight: 500;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        --mdc-icon-size: 14px;
      }

      .find-chip.is-error {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .chip-dyn-icon {
        width: 14px;
        height: 14px;
        --mdc-icon-size: 14px;
      }

      .device-strip {
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 10px;
        overflow-x: auto;
        scrollbar-width: none;
        padding: 2px 0;
        touch-action: pan-x;
      }

      .device-strip::-webkit-scrollbar {
        display: none;
      }

      .device-pill {
        appearance: none;
        border: 2px solid transparent;
        flex: 0 0 56px;
        width: 56px;
        height: 56px;
        padding: 4px;
        border-radius: 18px;
        background: var(--md-sys-color-surface-container-high, #2b2930);
        color: var(--md-sys-color-on-surface-variant, #cac4d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        overflow: hidden;
        --mdc-icon-size: 24px;
        transition:
          border-radius 260ms cubic-bezier(0.34, 1.45, 0.64, 1),
          background 200ms cubic-bezier(0.2, 0, 0, 1),
          border-color 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .device-pill.is-active {
        border-radius: 28px;
        border-color: var(--md-sys-color-primary, #a8c7fa);
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .device-pill-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: inherit;
      }

      @keyframes m3e-find-spin {
        from {
          transform: rotate(0deg);
        }
        to {
          transform: rotate(360deg);
        }
      }

      @keyframes m3e-find-ring-pulse {
        0%,
        100% {
          box-shadow: 0 0 0 0 color-mix(in srgb, var(--md-sys-color-primary, #a8c7fa) 45%, transparent);
        }
        50% {
          box-shadow: 0 0 0 8px transparent;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .tonal-icon-btn.is-spinning ha-icon,
        .tonal-icon-btn.ring-inline-btn.is-ringing,
        .ring-fab.is-ringing {
          animation: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-find-card': M3EFindCard;
  }
}
