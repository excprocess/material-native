import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type {
  HassEntity,
  HomeAssistant,
  M3EPeopleCardConfig,
  M3EPeopleItemConfig,
} from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { executeNavigationTarget } from '../utils/navigation';
import { m3ePress } from '../utils/m3e-press';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import { ScrollFadeController } from '../utils/scroll-fade';
import {
  M3eTemplateSubscription,
  collectBadgeWatchedEntities,
  evaluateBadgeConfig,
} from '../utils/badge-engine';
import { resolveAccentHex, type HaMapElement } from '../utils/find-core';
import '../components/m3e-badge';
import '../components/m3e-dialog';
import '../components/m3e-loading-indicator';
import '../components/m3e-popup-header';

interface ResolvedPersonCoords {
  lat: number;
  lon: number;
  mapEntityId: string;
}

@customElement('m3e-people-card')
export class M3EPeopleCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EPeopleCardConfig;
  @state() private _popupOpen = false;
  @state() private _activeItem: M3EPeopleItemConfig | null = null;
  @state() private _popupOriginRect: DOMRect | null = null;
  @state() private _haMapReady =
    typeof customElements !== 'undefined' && Boolean(customElements.get('ha-map'));
  @state() private _haMapChecked = false;
  @state() private _mapTilesLoaded = false;
  @state() private _toastMsg: string | null = null;

  @query('.people-container') private _containerEl?: HTMLDivElement;

  private readonly _pending = new PendingActionController(this);
  private readonly _scrollFade = new ScrollFadeController(this);
  private readonly _badgeTemplates = new M3eTemplateSubscription(this);

  protected updated(): void {
    this._scrollFade.attach(this._config?.layout === 'scroll' ? this._containerEl : null);
    this._syncBadgeTemplates();
    if (this._popupOpen && this._activeItem) {
      this._hideHaMapZoomControls();
      this._syncGeoMarker(false);
    }
  }

  private _syncBadgeTemplates(): void {
    const desired = new Map<string, string>();
    const items = this._config?.items ?? [];
    items.forEach((item, idx) => {
      const cfg = item.badge ?? this._config?.badge;
      if (cfg?.mode === 'template' && cfg.template?.trim()) {
        desired.set(`p_${idx}_${item.entity}`, cfg.template);
      }
    });
    this._badgeTemplates.sync(this.hass, desired);
  }
  private _toastTimer: number | null = null;
  private _mapPollTimer: number | null = null;
  private _mapFallbackTimer: number | null = null;
  private _leafletMarkerLayer: { remove?: () => void } | null = null;
  private _leafletAccuracyLayer: { remove?: () => void } | null = null;
  private _geoMarkerSig = '';
  private _isMouseDragging = false;
  private _dragMoved = false;
  private _dragStartX = 0;
  private _dragScrollLeft = 0;

  public setConfig(config: M3EPeopleCardConfig): void {
    if (!config) {
      throw new Error('m3e-people-card: configurazione mancante');
    }
    this._config = {
      ...config,
      layout: config.layout ?? 'scroll',
      size: config.size ?? 'default',
      transparent: config.transparent !== false,
      show_presence_indicator: config.show_presence_indicator !== false,
      items: Array.isArray(config.items) ? config.items : [],
    };
  }

  public getCardSize(): number {
    if (this._config?.layout === 'list') {
      const count = this._config.items?.length ?? 1;
      return Math.max(2, Math.ceil((count * 64 + 16) / 50));
    }
    return 2;
  }

  public getGridOptions() {
    return {
      rows: 'auto' as const,
      min_rows: 2,
      columns: 12,
      min_columns: 6,
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-people-card-editor');
    return document.createElement('m3e-people-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3EPeopleCardConfig {
    const states = hass?.states ?? {};
    const peopleIds = Object.keys(states)
      .filter((id) => id.startsWith('person.'))
      .slice(0, 6);

    const items: M3EPeopleItemConfig[] =
      peopleIds.length > 0
        ? peopleIds.map((entity) => ({ entity, tap_action: 'popup' }))
        : [{ entity: 'person.home', tap_action: 'popup' }];

    return {
      type: 'custom:m3e-people-card',
      layout: 'scroll',
      size: 'default',
      transparent: true,
      show_presence_indicator: true,
      items,
    };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof document !== 'undefined') {
      for (const href of ['https://basemaps.cartocdn.com', 'https://tile.openstreetmap.org']) {
        if (!document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
          const link = document.createElement('link');
          link.rel = 'preconnect';
          link.href = href;
          document.head.appendChild(link);
        }
      }
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearMapTimers();
    this._clearLeafletLayers();
    if (this._toastTimer !== null) {
      window.clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    this._popupOpen = false;
    this._activeItem = null;
    this._mapTilesLoaded = false;
  }

  protected shouldUpdate(changedProps: Map<string, unknown>): boolean {
    if (!this._config) return false;
    if (
      changedProps.has('_config') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_activeItem') ||
      changedProps.has('_haMapReady') ||
      changedProps.has('_haMapChecked') ||
      changedProps.has('_mapTilesLoaded') ||
      changedProps.has('_toastMsg') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }
    if (changedProps.has('hass')) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass || !this.hass) return true;
      for (const item of this._config.items) {
        if (!item.entity) continue;
        if (oldHass.states[item.entity] !== this.hass.states[item.entity]) {
          return true;
        }
        const src = this.hass.states[item.entity]?.attributes.source;
        if (typeof src === 'string' && oldHass.states[src] !== this.hass.states[src]) {
          return true;
        }
        const effBadge = item.badge ?? this._config.badge;
        for (const wid of collectBadgeWatchedEntities(effBadge)) {
          if (oldHass.states[wid] !== this.hass.states[wid]) return true;
        }
        if (effBadge?.mode === 'zone_icon') {
          for (const id of Object.keys(this.hass.states)) {
            if (id.startsWith('zone.') && oldHass.states[id] !== this.hass.states[id]) {
              return true;
            }
          }
        }
      }
      return oldHass.themes?.darkMode !== this.hass.themes?.darkMode;
    }
    return true;
  }

  private _formatLocation(entity?: HassEntity): string {
    if (!entity) return 'Offline';
    const raw = String(entity.state ?? '').trim();
    const low = raw.toLowerCase();

    if (!raw || low === 'unavailable' || low === 'unknown') return 'Offline';
    if (low === 'home') return 'Home';
    if (low === 'not_home') {
      const lang = (this.hass?.language ?? 'it').toLowerCase();
      return lang.startsWith('it') ? 'Fuori casa' : 'Away';
    }
    return raw;
  }

  private _onMouseDown(ev: MouseEvent): void {
    if (this._config?.layout !== 'scroll' || !this._containerEl || ev.button !== 0) return;
    this._isMouseDragging = true;
    this._dragMoved = false;
    this._dragStartX = ev.pageX - this._containerEl.offsetLeft;
    this._dragScrollLeft = this._containerEl.scrollLeft;
  }

  private _onMouseMove(ev: MouseEvent): void {
    if (!this._isMouseDragging || !this._containerEl) return;
    const x = ev.pageX - this._containerEl.offsetLeft;
    const walk = x - this._dragStartX;
    if (Math.abs(walk) > 6) {
      this._dragMoved = true;
      ev.preventDefault();
      this._containerEl.scrollLeft = this._dragScrollLeft - walk;
    }
  }

  private _onMouseUpOrLeave(): void {
    this._isMouseDragging = false;
  }

  private get _isIt(): boolean {
    return (this.hass?.language ?? 'it').toLowerCase().startsWith('it');
  }

  private _resolvePersonCoords(entity?: HassEntity): ResolvedPersonCoords | null {
    if (!entity) return null;
    const lat = Number(entity.attributes.latitude);
    const lon = Number(entity.attributes.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon, mapEntityId: entity.entity_id };
    }
    const sourceId = typeof entity.attributes.source === 'string' ? entity.attributes.source : '';
    if (sourceId && this.hass?.states[sourceId]) {
      const src = this.hass.states[sourceId];
      const slat = Number(src.attributes.latitude);
      const slon = Number(src.attributes.longitude);
      if (Number.isFinite(slat) && Number.isFinite(slon)) {
        return { lat: slat, lon: slon, mapEntityId: sourceId };
      }
    }
    // Fallback for Home / named Zone persons whose tracker doesn't publish raw GPS (e.g. Wi-Fi/router)
    const stateRaw = String(entity.state ?? '').trim();
    const stateLow = stateRaw.toLowerCase();
    if (
      stateRaw &&
      stateLow !== 'unavailable' &&
      stateLow !== 'unknown' &&
      stateLow !== 'not_home' &&
      stateLow !== 'away' &&
      this.hass?.states
    ) {
      let zoneEnt: HassEntity | undefined;
      if (stateLow === 'home') {
        zoneEnt = this.hass.states['zone.home'];
      } else {
        const slug = `zone.${stateLow.replace(/\s+/g, '_')}`;
        zoneEnt = this.hass.states[slug];
        if (!zoneEnt) {
          for (const [id, st] of Object.entries(this.hass.states)) {
            if (!id.startsWith('zone.')) continue;
            const fn = String(st.attributes.friendly_name ?? '').trim().toLowerCase();
            if (fn === stateLow) {
              zoneEnt = st;
              break;
            }
          }
        }
      }
      if (zoneEnt) {
        const zlat = Number(zoneEnt.attributes.latitude);
        const zlon = Number(zoneEnt.attributes.longitude);
        if (Number.isFinite(zlat) && Number.isFinite(zlon)) {
          return { lat: zlat, lon: zlon, mapEntityId: zoneEnt.entity_id };
        }
      }
    }
    return null;
  }

  private _clearMapTimers(): void {
    if (this._mapPollTimer !== null) {
      window.clearInterval(this._mapPollTimer);
      this._mapPollTimer = null;
    }
    if (this._mapFallbackTimer !== null) {
      window.clearTimeout(this._mapFallbackTimer);
      this._mapFallbackTimer = null;
    }
  }

  private _clearLeafletLayers(): void {
    try {
      this._leafletMarkerLayer?.remove?.();
    } catch {
      // ignore
    }
    try {
      this._leafletAccuracyLayer?.remove?.();
    } catch {
      // ignore
    }
    this._leafletMarkerLayer = null;
    this._leafletAccuracyLayer = null;
    this._geoMarkerSig = '';
  }

  private _buildAvatarMarkerHtml(item: M3EPeopleItemConfig, entity?: HassEntity): string {
    const personPicture =
      item.image?.trim() || (entity?.attributes.entity_picture as string | undefined)?.trim() || '';
    const personName =
      item.name ||
      (entity?.attributes.friendly_name as string | undefined) ||
      item.entity ||
      'P';
    const initial = personName.trim().charAt(0).toUpperCase() || 'P';
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (personPicture) {
      return `<div class="m3e-geo-pin"><img src="${esc(personPicture)}" alt="" /></div>`;
    }
    return `<div class="m3e-geo-pin"><span>${esc(initial)}</span></div>`;
  }

  private _buildAvatarMarkerElement(item: M3EPeopleItemConfig, entity?: HassEntity, accent = '#a8c7fa'): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'm3e-people-geo-marker';
    wrap.style.cssText = 'position:relative;display:grid;place-items:center;width:44px;height:44px;pointer-events:none;';

    const ring = document.createElement('span');
    ring.style.cssText = `position:absolute;width:88px;height:88px;border-radius:50%;background:color-mix(in srgb,${accent} 18%,transparent);border:1.5px solid color-mix(in srgb,${accent} 45%,transparent);box-sizing:border-box;`;
    wrap.appendChild(ring);

    const pin = document.createElement('span');
    pin.className = 'm3e-geo-pin';
    pin.style.cssText =
      'position:relative;width:40px;height:40px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:var(--md-sys-color-primary-container,#38497e);color:var(--md-sys-color-on-primary-container,#dbe1ff);border:3px solid var(--md-sys-color-surface,#131316);box-shadow:0 4px 12px rgba(0,0,0,0.34);box-sizing:border-box;font-size:15px;font-weight:600;';

    const personPicture =
      item.image?.trim() || (entity?.attributes.entity_picture as string | undefined)?.trim() || '';
    if (personPicture) {
      const img = document.createElement('img');
      img.src = personPicture;
      img.alt = '';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
      pin.appendChild(img);
    } else {
      const personName =
        item.name ||
        (entity?.attributes.friendly_name as string | undefined) ||
        item.entity ||
        'P';
      pin.textContent = personName.trim().charAt(0).toUpperCase() || 'P';
    }
    wrap.appendChild(pin);
    return wrap;
  }

  private _syncGeoMarker(recenter = false): void {
    const item = this._activeItem;
    const entity = item?.entity ? this.hass?.states[item.entity] : undefined;
    const coords = this._resolvePersonCoords(entity);
    if (!item || !coords) return;

    const haMap = this.renderRoot.querySelector('ha-map') as
      | (HaMapElement & {
          Leaflet?: {
            circle?: (
              latlng: [number, number],
              opts: Record<string, unknown>,
            ) => { addTo: (m: unknown) => { remove?: () => void } };
            marker?: (
              latlng: [number, number],
              opts: Record<string, unknown>,
            ) => { addTo: (m: unknown) => { remove?: () => void } };
            divIcon?: (opts: Record<string, unknown>) => unknown;
          };
          leafletMap?: {
            invalidateSize?: (animate?: boolean) => void;
            setView?: (center: [number, number], zoom: number, opts?: { animate?: boolean }) => void;
          };
          shadowRoot: ShadowRoot | null;
        })
      | null;
    if (!haMap) return;

    const sourceId = typeof entity?.attributes.source === 'string' ? entity.attributes.source : '';
    const src = sourceId ? this.hass?.states?.[sourceId] : undefined;
    const accuracyRaw = Number(entity?.attributes.gps_accuracy ?? src?.attributes.gps_accuracy ?? 35);
    const accuracy = Number.isFinite(accuracyRaw) && accuracyRaw > 0 ? Math.max(15, accuracyRaw) : 35;
    const pic =
      item.image?.trim() || (entity?.attributes.entity_picture as string | undefined)?.trim() || '';
    const sig = `${item.entity}|${coords.lat.toFixed(6)}|${coords.lon.toFixed(6)}|${Math.round(accuracy)}|${pic}`;
    const accent = resolveAccentHex(this, '#a8c7fa');

    const L =
      haMap.Leaflet ??
      (window as unknown as { L?: typeof haMap.Leaflet }).L;

    if (haMap.leafletMap && L?.marker && L?.divIcon) {
      if (this._geoMarkerSig !== sig || !this._leafletMarkerLayer) {
        this._clearLeafletLayers();
        this._geoMarkerSig = sig;
        if (L.circle) {
          this._leafletAccuracyLayer = L.circle([coords.lat, coords.lon], {
            radius: accuracy,
            color: accent,
            opacity: 0.45,
            weight: 1.5,
            fillColor: accent,
            fillOpacity: 0.18,
            interactive: false,
          }).addTo(haMap.leafletMap);
        }
        this._leafletMarkerLayer = L.marker([coords.lat, coords.lon], {
          interactive: false,
          icon: L.divIcon({
            className: 'm3e-people-geo-marker',
            html: this._buildAvatarMarkerHtml(item, entity),
            iconSize: [44, 44],
            iconAnchor: [22, 22],
          }),
        }).addTo(haMap.leafletMap);
        haMap.leafletMap.setView?.([coords.lat, coords.lon], 15, { animate: false });
      } else if (recenter) {
        haMap.leafletMap.setView?.([coords.lat, coords.lon], 15, { animate: true });
      }
      return;
    }

    // MapLibre / HA editableLocations path (zero duplicate native entity markers)
    if (this._geoMarkerSig !== sig) {
      this._geoMarkerSig = sig;
      const el = this._buildAvatarMarkerElement(item, entity, accent);
      haMap.editableLocations = [
        {
          id: item.entity,
          latitude: coords.lat,
          longitude: coords.lon,
          name: this._resolveZoneMeta(entity).label,
          color: accent,
          element: el,
        },
      ];
      if (typeof haMap.fitBounds === 'function') {
        haMap.fitBounds(
          [
            [coords.lat - 0.0025, coords.lon - 0.0025],
            [coords.lat + 0.0025, coords.lon + 0.0025],
          ],
          { maxZoom: 15 },
        );
      } else {
        haMap.fitMap?.({ unpause_autofit: true, zoom: 15 });
      }
    } else if (recenter) {
      if (typeof haMap.fitBounds === 'function') {
        haMap.fitBounds(
          [
            [coords.lat - 0.0025, coords.lon - 0.0025],
            [coords.lat + 0.0025, coords.lon + 0.0025],
          ],
          { maxZoom: 15 },
        );
      } else {
        haMap.fitMap?.({ unpause_autofit: true, zoom: 15 });
      }
    }
  }

  private _hideHaMapZoomControls(): void {
    const haMap = this.renderRoot.querySelector('ha-map') as
      | (HTMLElement & {
          leafletMap?: { zoomControl?: { remove?: () => void } };
          shadowRoot: ShadowRoot | null;
        })
      | null;
    if (!haMap) return;
    try {
      haMap.leafletMap?.zoomControl?.remove?.();
    } catch {
      // ignore if zoomControl already removed
    }
    const root = haMap.shadowRoot;
    if (!root || root.querySelector('style[data-m3e-hide-zoom]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-m3e-hide-zoom', 'true');
    style.textContent = `
      .leaflet-control-zoom,
      .maplibregl-ctrl-zoom-in,
      .maplibregl-ctrl-zoom-out,
      .maplibregl-ctrl-compass,
      .maplibregl-ctrl-group:has(.maplibregl-ctrl-zoom-in),
      .maplibregl-ctrl-attrib-button,
      ha-entity-marker {
        display: none !important;
      }
      .leaflet-bottom.leaflet-right,
      .maplibregl-ctrl-bottom-right {
        top: 6px !important;
        bottom: auto !important;
        right: 8px !important;
        pointer-events: none !important;
      }
      .leaflet-control-attribution,
      .maplibregl-ctrl-attrib {
        opacity: 0.34 !important;
        font-size: 9px !important;
        background: transparent !important;
        box-shadow: none !important;
        pointer-events: none !important;
      }
      .m3e-people-geo-marker {
        background: transparent !important;
        border: 0 !important;
      }
      .m3e-people-geo-marker .m3e-geo-pin {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        overflow: hidden;
        display: grid;
        place-items: center;
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
        border: 3px solid var(--md-sys-color-surface, #131316);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.34);
        box-sizing: border-box;
        font-size: 15px;
        font-weight: 600;
      }
      .m3e-people-geo-marker .m3e-geo-pin img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
    `;
    root.appendChild(style);
  }

  private _recenterMap(): void {
    const haMap = this.renderRoot.querySelector('ha-map') as
      | (HTMLElement & {
          leafletMap?: { invalidateSize?: (animate?: boolean) => void };
        })
      | null;
    try {
      haMap?.leafletMap?.invalidateSize?.(false);
    } catch {
      // ignore
    }
    this._syncGeoMarker(true);
  }

  private _resolveZoneMeta(entity?: HassEntity): { label: string; icon: string; isKnownZone: boolean } {
    const isIt = this._isIt;
    if (!entity) {
      return { label: 'Offline', icon: 'mdi:map-marker-off-outline', isKnownZone: false };
    }
    const raw = String(entity.state ?? '').trim();
    const low = raw.toLowerCase();
    if (!raw || low === 'unavailable' || low === 'unknown') {
      return { label: 'Offline', icon: 'mdi:map-marker-off-outline', isKnownZone: false };
    }
    if (low === 'home') {
      const homeZone = this.hass?.states?.['zone.home'];
      const icon = String(homeZone?.attributes?.icon || 'mdi:home');
      return { label: isIt ? 'In casa' : 'Home', icon, isKnownZone: true };
    }
    if (low === 'not_home' || low === 'away') {
      return {
        label: isIt ? 'Fuori casa' : 'Away',
        icon: 'mdi:map-marker-outline',
        isKnownZone: false,
      };
    }
    // Named zone
    let zoneIcon = 'mdi:map-marker';
    if (this.hass?.states) {
      const slug = `zone.${low.replace(/\s+/g, '_')}`;
      const direct = this.hass.states[slug];
      if (direct?.attributes?.icon) {
        zoneIcon = String(direct.attributes.icon);
      } else {
        for (const [id, st] of Object.entries(this.hass.states)) {
          if (!id.startsWith('zone.')) continue;
          const fn = String(st.attributes.friendly_name ?? '').trim().toLowerCase();
          if (fn === low && st.attributes.icon) {
            zoneIcon = String(st.attributes.icon);
            break;
          }
        }
      }
    }
    return { label: raw, icon: zoneIcon, isKnownZone: true };
  }

  private _resolveRelativeTime(entity?: HassEntity): string {
    const isIt = this._isIt;
    const sourceId = typeof entity?.attributes.source === 'string' ? entity.attributes.source : '';
    const src = sourceId ? this.hass?.states?.[sourceId] : undefined;
    const iso = src?.last_updated || entity?.last_updated || entity?.last_changed;
    if (!iso) return isIt ? 'Aggiornato ora' : 'Just now';
    const ts = Date.parse(iso);
    if (!Number.isFinite(ts)) return isIt ? 'Aggiornato ora' : 'Just now';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return isIt ? 'Adesso' : 'Just now';
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return isIt ? `${mins} min fa` : `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return isIt ? `${hours} ${hours === 1 ? 'ora' : 'ore'} fa` : `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return isIt ? `${days} ${days === 1 ? 'giorno' : 'giorni'} fa` : `${days}d ago`;
  }

  private _resolvePersonBattery(entity?: HassEntity): number | null {
    if (!entity) return null;
    const direct = Number(entity.attributes.battery_level ?? entity.attributes.battery);
    if (Number.isFinite(direct) && direct >= 0 && direct <= 100) return Math.round(direct);
    const sourceId = typeof entity.attributes.source === 'string' ? entity.attributes.source : '';
    const src = sourceId ? this.hass?.states?.[sourceId] : undefined;
    if (src) {
      const srcBat = Number(src.attributes.battery_level ?? src.attributes.battery);
      if (Number.isFinite(srcBat) && srcBat >= 0 && srcBat <= 100) return Math.round(srcBat);
      const devId = this.hass?.entities?.[sourceId]?.device_id;
      if (devId && this.hass?.entities && this.hass?.states) {
        for (const [eid, entry] of Object.entries(this.hass.entities)) {
          if (entry.device_id !== devId || !eid.startsWith('sensor.')) continue;
          const st = this.hass.states[eid];
          if (st?.attributes.device_class === 'battery') {
            const v = Number(st.state);
            if (Number.isFinite(v) && v >= 0 && v <= 100) return Math.round(v);
          }
        }
      }
    }
    return null;
  }

  private _batteryIcon(level: number): string {
    if (level <= 15) return 'mdi:battery-10';
    if (level <= 35) return 'mdi:battery-30';
    if (level <= 55) return 'mdi:battery-50';
    if (level <= 75) return 'mdi:battery-70';
    if (level <= 92) return 'mdi:battery-90';
    return 'mdi:battery';
  }

  private _nudgeHaMap(): void {
    window.dispatchEvent(new Event('resize'));
    const haMap = this.renderRoot.querySelector('ha-map') as
      | (HTMLElement & {
          leafletMap?: { invalidateSize?: (animate?: boolean) => void };
        })
      | null;
    try {
      haMap?.leafletMap?.invalidateSize?.(false);
    } catch {
      // ignore internal Leaflet timing errors
    }
    this._hideHaMapZoomControls();
    this._syncGeoMarker(false);
  }

  private _watchMapReady(): void {
    this._clearMapTimers();
    this._mapTilesLoaded = false;

    const checkLoaded = (): boolean => {
      this._hideHaMapZoomControls();
      this._syncGeoMarker(false);
      const haMap = this.renderRoot.querySelector('ha-map');
      const root = haMap?.shadowRoot;
      if (root) {
        const loadedTile = root.querySelector('.leaflet-tile-loaded');
        if (loadedTile) {
          this._mapTilesLoaded = true;
          this._clearMapTimers();
          return true;
        }
      }
      return false;
    };

    window.setTimeout(() => this._nudgeHaMap(), 120);
    window.setTimeout(() => this._nudgeHaMap(), 360);

    this._mapPollTimer = window.setInterval(() => {
      checkLoaded();
    }, 120);

    // Safety fallback so the loading indicator never stays stuck
    this._mapFallbackTimer = window.setTimeout(() => {
      this._mapTilesLoaded = true;
      this._clearMapTimers();
    }, 1800);
  }

  private async _ensureHaMapLoaded(): Promise<void> {
    if (typeof customElements === 'undefined') return;
    if (customElements.get('ha-map')) {
      this._haMapReady = true;
      this._haMapChecked = true;
      return;
    }
    try {
      const loadHelpers = (
        window as unknown as {
          loadCardHelpers?: () => Promise<{
            createCardElement?: (cfg: Record<string, unknown>) => unknown;
          }>;
        }
      ).loadCardHelpers;
      if (typeof loadHelpers === 'function') {
        const helpers = await loadHelpers();
        if (typeof helpers?.createCardElement === 'function') {
          helpers.createCardElement({ type: 'map', entities: [] });
        }
        await Promise.race([
          customElements.whenDefined('ha-map'),
          new Promise((resolve) => window.setTimeout(resolve, 2500)),
        ]);
        if (customElements.get('ha-map')) {
          this._haMapReady = true;
        }
      }
    } catch {
      // Fallback to OpenStreetMap embed if ha-map is unavailable
    } finally {
      this._haMapChecked = true;
    }
  }

  private _dispatchMoreInfo(entityId: string): void {
    this.dispatchEvent(
      new CustomEvent('hass-more-info', {
        detail: { entityId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private async _openMapPopup(item: M3EPeopleItemConfig, originRect?: DOMRect): Promise<void> {
    this._activeItem = item;
    this._popupOriginRect = originRect ?? null;
    this._popupOpen = true;
    this._mapTilesLoaded = false;
    this._toastMsg = null;
    void this._ensureHaMapLoaded();
    await this.updateComplete;
    this._watchMapReady();
  }

  private _closeMapPopup(): void {
    this._clearMapTimers();
    this._popupOpen = false;
  }

  private _onDialogClosed(): void {
    this._clearMapTimers();
    this._clearLeafletLayers();
    if (!this._popupOpen) {
      this._activeItem = null;
      this._popupOriginRect = null;
      this._mapTilesLoaded = false;
      this._toastMsg = null;
    }
  }

  private _showToast(msg: string): void {
    this._toastMsg = msg;
    if (this._toastTimer !== null) window.clearTimeout(this._toastTimer);
    this._toastTimer = window.setTimeout(() => {
      this._toastMsg = null;
      this._toastTimer = null;
    }, 2600);
  }

  private _hasPopupAction(item: M3EPeopleItemConfig): boolean {
    return Boolean(
      item.popup_action_entity?.trim() ||
        item.popup_action_service?.trim() ||
        item.popup_action_navigation?.trim(),
    );
  }

  private _resolvePopupActionLabel(item: M3EPeopleItemConfig): string {
    if (item.popup_action_label?.trim()) return item.popup_action_label.trim();
    if (item.popup_action_entity?.trim()) {
      const ent = this.hass?.states[item.popup_action_entity.trim()];
      if (ent?.attributes.friendly_name) return String(ent.attributes.friendly_name);
    }
    return this._isIt ? 'Esegui azione' : 'Run action';
  }

  private async _executePopupAction(item: M3EPeopleItemConfig): Promise<void> {
    if (!this.hass) return;
    const nav = item.popup_action_navigation?.trim();
    if (nav) {
      this._closeMapPopup();
      window.setTimeout(() => {
        if (this.hass) executeNavigationTarget(this, this.hass, nav);
      }, 180);
      return;
    }

    this._pending.triggerStateless('popup_cta', 1200);
    try {
      const svcRaw = item.popup_action_service?.trim();
      const targetEnt = item.popup_action_entity?.trim();

      if (svcRaw && svcRaw.includes('.')) {
        const [domain, service] = svcRaw.split('.', 2);
        const data: Record<string, unknown> = { ...(item.popup_action_data ?? {}) };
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
      this._showToast(this._isIt ? 'Azione eseguita' : 'Action executed');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this._showToast(`${this._isIt ? 'Errore' : 'Error'}: ${msg}`);
    } finally {
      this._pending.clear('popup_cta');
    }
  }

  private _onItemTap(item: M3EPeopleItemConfig, ev?: Event): void {
    if (this._dragMoved) {
      this._dragMoved = false;
      return;
    }
    if (!this.hass || !item.entity) return;

    const action = item.tap_action ?? 'popup';
    if (action === 'none') return;

    if (action === 'navigate' && item.navigation_path) {
      executeNavigationTarget(this, this.hass, item.navigation_path);
      return;
    }

    if (action === 'popup') {
      const entity = this.hass.states[item.entity];
      const coords = this._resolvePersonCoords(entity);
      if (coords) {
        const targetEl = ev?.currentTarget as HTMLElement | null;
        void this._openMapPopup(item, targetEl?.getBoundingClientRect());
        return;
      }
    }

    this._dispatchMoreInfo(item.entity);
  }

  private _renderAvatar(item: M3EPeopleItemConfig, entity?: HassEntity, isHome = false) {
    if (item.icon) {
      return html`<ha-icon .icon=${item.icon}></ha-icon>`;
    }

    const picture =
      item.image?.trim() || (entity?.attributes.entity_picture as string | undefined) || '';

    if (picture) {
      return html`<img class="avatar-img" src=${picture} alt="" loading="lazy" />`;
    }

    // Standard Material 3 Person SVG (filled when Home, outlined when away)
    return isHome
      ? html`
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-3.33 0-8 1.67-8 5v1h16v-1c0-3.33-4.67-5-8-5Z"
            />
          </svg>
        `
      : html`
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm0 10c2.7 0 5.8 1.29 6 2H6c.23-.72 3.31-2 6-2Zm0-12a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 10c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4Z"
            />
          </svg>
        `;
  }

  protected render() {
    if (!this._config) return nothing;
    const items = this._config.items ?? [];
    const layout = this._config.layout ?? 'scroll';
    const size = this._config.size ?? 'default';
    const transparent = this._config.transparent !== false;
    const showPresence = this._config.show_presence_indicator !== false;

    const content = html`
      <div
        class="people-container layout-${layout} size-${size} ${transparent ? 'is-transparent' : 'is-card'} ${layout === 'scroll' ? 'm3e-scroll-fade' : ''}"
        @mousedown=${this._onMouseDown}
        @mousemove=${this._onMouseMove}
        @mouseup=${this._onMouseUpOrLeave}
        @mouseleave=${this._onMouseUpOrLeave}
      >
        ${items.length === 0
          ? html`<div class="empty-hint">Aggiungi persone dalla configurazione della card</div>`
          : items.map((item, idx) => {
              const entity = item.entity ? this.hass?.states[item.entity] : undefined;
              const isUnavailable =
                !entity || entity.state === 'unavailable' || entity.state === 'unknown';
              const isHome = !isUnavailable && String(entity.state ?? '').toLowerCase() === 'home';
              const name =
                item.name ||
                (entity?.attributes.friendly_name as string | undefined) ||
                item.entity ||
                'Persona';
              const location = this._formatLocation(entity);
              const clickable = (item.tap_action ?? 'popup') !== 'none' && Boolean(item.entity);
              const hasPicture =
                !item.icon &&
                Boolean(
                  item.image?.trim() ||
                    (entity?.attributes.entity_picture as string | undefined)?.trim(),
                );
              const isLight = this.hass?.themes?.darkMode === false;

              const effBadge = item.badge ?? this._config?.badge;
              const resolvedBadge = effBadge
                ? evaluateBadgeConfig({
                    hass: this.hass,
                    config: effBadge,
                    defaultEntityId: item.entity,
                    defaultPlacement: 'bottom-right',
                    defaultCutout: true,
                    templateResult: this._badgeTemplates.getResult(`p_${idx}_${item.entity}`),
                  })
                : showPresence
                  ? {
                      visible: isHome,
                      variant: 'dot' as const,
                      placement: 'bottom-right' as const,
                      tone: 'primary' as const,
                      cutout: true,
                      text: '',
                      icon: '',
                      label: '',
                    }
                  : {
                      visible: false,
                      variant: 'dot' as const,
                      placement: 'bottom-right' as const,
                      tone: 'primary' as const,
                      cutout: true,
                      text: '',
                      icon: '',
                      label: '',
                    };

              return html`
                <button
                  type="button"
                  class="person-item ${isUnavailable ? 'is-dimmed' : ''} ${clickable ? 'is-clickable' : ''}"
                  @click=${(ev: Event) => this._onItemTap(item, ev)}
                >
                  <span class="avatar-wrap" aria-hidden="true">
                    <m3e-badge
                      anchor="avatar"
                      .visible=${resolvedBadge.visible}
                      .variant=${resolvedBadge.variant}
                      .placement=${resolvedBadge.placement}
                      .tone=${resolvedBadge.tone}
                      .cutout=${resolvedBadge.cutout}
                      .text=${resolvedBadge.text}
                      .icon=${resolvedBadge.icon}
                      .badgeLabel=${resolvedBadge.label}
                    >
                      <span
                        class="avatar-circle ${isHome ? 'is-home' : ''} ${hasPicture ? 'has-picture' : ''} ${isLight ? 'is-light' : 'is-dark'}"
                      >
                        ${this._renderAvatar(item, entity, isHome)}
                      </span>
                    </m3e-badge>
                  </span>

                  <span class="text-col">
                    <span class="primary-name">${name}</span>
                    <span class="secondary-location">${location}</span>
                  </span>
                </button>
              `;
            })}
      </div>
    `;

    const dialog = this._renderMapPopup();

    if (transparent) {
      return html`${content}${dialog}`;
    }

    return html`<ha-card>${content}</ha-card>${dialog}`;
  }

  private _renderMapPopup() {
    const item = this._activeItem;
    const entity = item?.entity ? this.hass?.states[item.entity] : undefined;
    const coords = this._resolvePersonCoords(entity);
    const isIt = this._isIt;
    const zoneMeta = this._resolveZoneMeta(entity);
    const relTime = this._resolveRelativeTime(entity);
    const battery = this._resolvePersonBattery(entity);
    const hasAction = item ? this._hasPopupAction(item) : false;
    const darkMode = this.hass?.themes?.darkMode ?? false;

    const osmDelta = 0.006;
    const osmUrl = coords
      ? `https://www.openstreetmap.org/export/embed.html?bbox=${coords.lon - osmDelta}%2C${coords.lat - osmDelta}%2C${coords.lon + osmDelta}%2C${coords.lat + osmDelta}&layer=mapnik&marker=${coords.lat}%2C${coords.lon}`
      : '';
    const mapsUrl = coords
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${coords.lat},${coords.lon}`)}`
      : '';

    return html`
      <m3e-dialog
        class="people-map-dialog"
        archetype="single"
        .open=${this._popupOpen}
        .originRect=${this._popupOriginRect}
        @m3e-close=${() => this._closeMapPopup()}
        @m3e-closed=${() => this._onDialogClosed()}
      >
        ${item && coords
          ? html`
              <m3e-popup-header
                slot="header"
                .hass=${this.hass}
                .entityId=${item.entity}
                .defaultTitle=${zoneMeta.label}
                .hideDefaultPower=${true}
                .defaultActions=${[
                  {
                    shape: 'icon_transparent',
                    icon: 'mdi:information-outline',
                    aria_label: isIt ? 'Dettagli' : 'More info',
                    tap_action: { action: 'more-info', entity: item.entity },
                  },
                ]}
                @m3e-close=${() => this._closeMapPopup()}
              ></m3e-popup-header>

              <div class="people-popup-stack">
                <div class="map-popup-frame ${darkMode ? 'is-dark' : 'is-light'}">
                  <div class="map-stage ${darkMode ? 'is-dark' : 'is-light'}">
                    ${this._haMapReady
                      ? html`
                          <ha-map
                            class="native-ha-map ${this._mapTilesLoaded ? 'is-loaded' : ''}"
                            .hass=${this.hass}
                            .entities=${[]}
                            .zoom=${15}
                            .autoFit=${false}
                            .fitZones=${false}
                            .darkMode=${darkMode}
                            .interactiveZones=${false}
                          ></ha-map>
                        `
                      : this._haMapChecked
                        ? html`
                            <iframe
                              class="fallback-map-frame ${this._mapTilesLoaded ? 'is-loaded' : ''}"
                              src=${osmUrl}
                              title=${zoneMeta.label}
                              loading="lazy"
                              referrerpolicy="no-referrer"
                              @load=${() => {
                                this._mapTilesLoaded = true;
                                this._clearMapTimers();
                              }}
                            ></iframe>
                          `
                        : nothing}
                    <div
                      class="map-loading-overlay ${this._mapTilesLoaded ? 'is-hidden' : ''}"
                      aria-hidden="true"
                    >
                      <m3e-loading-indicator size="40" variant="contained"></m3e-loading-indicator>
                    </div>
                  </div>

                  <div class="map-micro-footer">
                    <div class="map-meta-pill">
                      <span class="map-meta-time">${relTime}</span>
                      ${battery !== null
                        ? html`
                            <span class="map-meta-sep" aria-hidden="true">·</span>
                            <span class="map-meta-battery ${battery < 20 ? 'is-low' : ''}">
                              <ha-icon .icon=${this._batteryIcon(battery)}></ha-icon>
                              <span>${battery}%</span>
                            </span>
                          `
                        : nothing}
                    </div>

                    <div class="map-footer-actions">
                      ${mapsUrl
                        ? html`
                            <a
                              class="map-overlay-btn directions-btn"
                              href=${mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label=${isIt ? 'Indicazioni Google Maps' : 'Open in Google Maps'}
                              @pointerdown=${m3ePress}
                            >
                              <ha-icon icon="mdi:directions"></ha-icon>
                            </a>
                          `
                        : nothing}
                      <button
                        type="button"
                        class="map-overlay-btn recenter-btn"
                        aria-label=${isIt ? 'Ricentra mappa' : 'Recenter map'}
                        @pointerdown=${m3ePress}
                        @click=${() => this._recenterMap()}
                      >
                        <ha-icon icon="mdi:crosshairs-gps"></ha-icon>
                      </button>
                    </div>
                  </div>
                </div>

                ${this._toastMsg
                  ? html`<div class="popup-toast" role="status">${this._toastMsg}</div>`
                  : nothing}

                ${hasAction
                  ? html`
                      <div class="popup-cta-row">
                        <button
                          type="button"
                          class="m3-filled-btn"
                          ?disabled=${this._pending.isBusy('popup_cta')}
                          @pointerdown=${m3ePress}
                          @click=${() => this._executePopupAction(item)}
                        >
                          ${this._pending.isPending('popup_cta')
                            ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                            : item.popup_action_icon?.trim()
                              ? html`<ha-icon .icon=${item.popup_action_icon.trim()}></ha-icon>`
                              : html`<ha-icon icon="mdi:power"></ha-icon>`}
                          <span>${this._resolvePopupActionLabel(item)}</span>
                        </button>
                      </div>
                    `
                  : nothing}
              </div>
            `
          : nothing}
      </m3e-dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      ha-card {
        border-radius: var(--m3e-shape-card, 28px);
        overflow: hidden;
      }

      /* =====================================================================
         LAYOUT MODES: scroll | row | list
         ===================================================================== */
      .people-container.is-transparent {
        padding: 4px 0;
        --m3e-scroll-fade-size: 12px;
      }

      .people-container.is-card {
        padding: 14px 18px;
      }

      /* 1. Horizontal Scrollable (At a Glance mirror) */
      .people-container.layout-scroll {
        display: flex;
        align-items: center;
        gap: 26px;
        overflow-x: auto;
        overflow-y: hidden;
        scrollbar-width: none;
        -ms-overflow-style: none;
        scroll-snap-type: x proximity;
        touch-action: pan-x;
        -webkit-overflow-scrolling: touch;
      }

      .people-container.layout-scroll::-webkit-scrollbar {
        display: none;
      }

      .people-container.layout-scroll.size-compact {
        gap: 18px;
      }

      .people-container.layout-scroll .person-item {
        flex: 0 0 auto;
        scroll-snap-align: start;
      }

      /* 2. Full-Row Adaptive Grid (no horizontal scroll, occupies full width) */
      .people-container.layout-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(132px, 1fr));
        gap: 14px 16px;
        align-items: center;
      }

      .people-container.layout-row.size-compact {
        grid-template-columns: repeat(auto-fit, minmax(108px, 1fr));
        gap: 10px 12px;
      }

      .people-container.layout-row .person-item {
        width: 100%;
        min-width: 0;
      }

      /* 3. Vertical Full-Width List */
      .people-container.layout-list {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .people-container.layout-list.size-compact {
        gap: 6px;
      }

      .people-container.layout-list .person-item {
        width: 100%;
        padding: 8px 12px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-low, transparent);
      }

      .people-container.layout-list .person-item.is-clickable:hover {
        background: var(--md-sys-color-surface-container, rgba(128, 128, 128, 0.1));
      }

      /* =====================================================================
         PERSON ITEM (Image -> Name -> Location)
         ===================================================================== */
      .person-item {
        display: inline-flex;
        align-items: center;
        gap: 14px;
        border: none;
        background: transparent;
        padding: 4px 6px 4px 0;
        margin: 0;
        border-radius: 9999px;
        text-align: left;
        font-family: inherit;
        color: inherit;
        transition:
          transform 200ms var(--m3e-spring-fast, cubic-bezier(0.2, 0, 0, 1)),
          background-color 180ms ease;
        -webkit-tap-highlight-color: transparent;
      }

      .size-compact .person-item {
        gap: 10px;
        padding: 2px 4px 2px 0;
      }

      .person-item.is-clickable {
        cursor: pointer;
      }

      .person-item.is-clickable:active {
        transform: scale(0.96);
      }

      .person-item.is-dimmed {
        opacity: 0.6;
      }

      .avatar-wrap {
        position: relative;
        flex-shrink: 0;
        display: inline-flex;
      }

      .avatar-circle {
        width: 46px;
        height: 46px;
        border-radius: 50%;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(
          --md-sys-color-surface-container-highest,
          var(--secondary-background-color, rgba(128, 128, 128, 0.16))
        );
        color: var(--md-sys-color-on-surface-variant, var(--secondary-text-color, #444746));
        transition: background-color 180ms ease;
      }

      .size-compact .avatar-circle {
        width: 36px;
        height: 36px;
      }

      .avatar-circle.is-home {
        background: var(
          --md-sys-color-primary-container,
          var(--md-sys-color-surface-container-highest, rgba(128, 128, 128, 0.2))
        );
        color: var(--md-sys-color-on-primary-container, var(--primary-text-color));
      }

      /* Light mode: ensure transparent light-colored silhouette PNGs keep crisp contrast
         without affecting opaque user photos (which fully cover the circle background). */
      .avatar-circle.has-picture.is-light {
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface-variant, #444746) 72%,
          var(--md-sys-color-surface, #ffffff)
        );
      }

      .avatar-circle.has-picture.is-light.is-home {
        background: var(--md-sys-color-primary, #4285f4);
      }

      .avatar-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .avatar-circle svg {
        width: 24px;
        height: 24px;
        display: block;
      }

      .size-compact .avatar-circle svg {
        width: 20px;
        height: 20px;
      }

      .avatar-circle ha-icon {
        --mdc-icon-size: 23px;
        line-height: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .size-compact .avatar-circle ha-icon {
        --mdc-icon-size: 19px;
      }

      .presence-dot {
        position: absolute;
        right: -1px;
        bottom: -1px;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        background: var(--md-sys-color-primary, #4285f4);
        border: 2px solid var(--md-sys-color-surface, var(--lovelace-background, #141416));
        box-sizing: border-box;
      }

      .size-compact .presence-dot {
        width: 10px;
        height: 10px;
      }

      .text-col {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 2px;
        min-width: 0;
        flex: 1 1 auto;
      }

      .size-compact .text-col {
        gap: 1px;
      }

      .primary-name {
        font-size: 16px;
        font-weight: 500;
        line-height: 1.2;
        letter-spacing: -0.005em;
        color: var(--md-sys-color-on-surface, var(--primary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .size-compact .primary-name {
        font-size: 14px;
      }

      .secondary-location {
        font-size: 13.5px;
        font-weight: 400;
        line-height: 1.22;
        letter-spacing: 0.01em;
        color: var(--md-sys-color-on-surface-variant, var(--secondary-text-color));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .size-compact .secondary-location {
        font-size: 12px;
      }

      .empty-hint {
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant, var(--secondary-text-color));
        padding: 10px 6px;
      }

      /* =====================================================================
         1:1 M3 EXPRESSIVE MAP POPUP (Inside native <m3e-dialog archetype="single">)
         ===================================================================== */
      .people-map-dialog {
        --m3e-dialog-max-width: 440px;
      }

      .people-popup-stack {
        display: flex;
        flex-direction: column;
        gap: 14px;
        width: 100%;
      }

      .map-popup-frame {
        position: relative;
        width: 100%;
        aspect-ratio: 1 / 1;
        max-height: calc(100dvh - 88px);
        border-radius: 22px;
        overflow: hidden;
        background: var(--md-sys-color-surface-container, #1d2026);
        touch-action: none;
      }

      .map-stage {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        z-index: 0;
        background: #eef1f6;
      }

      .map-stage.is-dark {
        background: #1b1d22;
      }

      .native-ha-map,
      .fallback-map-frame {
        display: block;
        width: 100%;
        height: 100%;
        border: 0;
        opacity: 0;
        transition: opacity 280ms cubic-bezier(0.2, 0, 0, 1);
      }

      .native-ha-map.is-loaded,
      .fallback-map-frame.is-loaded {
        opacity: 1;
      }

      .map-loading-overlay {
        position: absolute;
        inset: 0;
        z-index: 1;
        display: grid;
        place-items: center;
        background: color-mix(
          in srgb,
          var(--md-sys-color-surface-container, #1d2026) 72%,
          transparent
        );
        pointer-events: none;
        opacity: 1;
        transform: scale(1);
        transition:
          opacity 240ms cubic-bezier(0.2, 0, 0, 1),
          transform 240ms cubic-bezier(0.2, 0, 0, 1);
      }

      .map-loading-overlay.is-hidden {
        opacity: 0;
        transform: scale(0.92);
      }

      .map-overlay-btn {
        pointer-events: auto;
        flex: 0 0 var(--m3e-close-size);
        width: var(--m3e-close-size);
        height: var(--m3e-close-size);
        border: 0;
        border-radius: 50%;
        background: color-mix(
          in srgb,
          var(--md-sys-color-surface-container-high, #28292e) 88%,
          transparent
        );
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.24);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        padding: 0;
        cursor: pointer;
        text-decoration: none;
        position: relative;
        overflow: hidden;
        -webkit-tap-highlight-color: transparent;
      }

      .map-overlay-btn:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #b5c4ff);
        outline-offset: 2px;
      }

      .map-overlay-btn ha-icon {
        --mdc-icon-size: 20px;
        line-height: 0;
      }

      /* Contextual Bottom Micro-Footer */
      .map-micro-footer {
        position: absolute;
        left: var(--m3e-close-inset, 14px);
        right: var(--m3e-close-inset, 14px);
        bottom: var(--m3e-close-inset, 14px);
        z-index: 4;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        pointer-events: none;
      }

      .map-meta-pill {
        pointer-events: auto;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-height: 32px;
        padding: 4px 12px;
        border-radius: 9999px;
        background: color-mix(
          in srgb,
          var(--md-sys-color-surface-container-high, #28292e) 88%,
          transparent
        );
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.24);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 12px;
        font-weight: 500;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
      }

      .map-meta-sep {
        opacity: 0.55;
      }

      .map-meta-battery {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        --mdc-icon-size: 15px;
      }

      .map-meta-battery.is-low {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .map-footer-actions {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        pointer-events: none;
      }

      .popup-toast {
        align-self: center;
        padding: 6px 14px;
        border-radius: 9999px;
        background: var(--md-sys-color-inverse-surface, #e2e2e9);
        color: var(--md-sys-color-inverse-on-surface, #1b1b1f);
        font-size: 13px;
        font-weight: 500;
      }

      .popup-cta-row {
        display: flex;
        justify-content: center;
        width: 100%;
      }

      .m3-filled-btn {
        pointer-events: auto;
        height: 48px;
        padding: 0 24px;
        border: 0;
        border-radius: 24px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font: inherit;
        font-size: 14px;
        font-weight: 500;
        letter-spacing: 0.1px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          border-radius var(--m3e-spring-spatial-fast),
          transform var(--m3e-spring-spatial-fast),
          opacity 150ms ease;
      }

      .m3-filled-btn:disabled {
        opacity: 0.65;
        cursor: default;
      }

      .m3-filled-btn ha-icon {
        --mdc-icon-size: 20px;
        flex-shrink: 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-people-card': M3EPeopleCard;
  }
}
