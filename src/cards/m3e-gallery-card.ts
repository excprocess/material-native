import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, eventOptions, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3EGalleryActionConfig,
  M3EGalleryCardConfig,
  M3EGalleryFolderConfig,
} from '../types/home-assistant';
import {
  clearSubSheet,
  closeModalDialog,
  forceCloseDialog,
  openModalDialog,
  popSubSheet,
  pushSubSheet,
} from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { getLocale } from '../utils/i18n';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import '../components/m3e-loading-indicator';
import '../components/m3e-option-selector';

interface GalleryImage {
  path: string;
  file: string | null;
  filename: string;
  name: string;
  content_id: string;
  subfolder: string;
  isCurrentArtwork?: boolean;
}

interface GalleryFolderSet {
  key: string;
  label: string;
  images: GalleryImage[];
}

function basename(p: string): string {
  return String(p).match(/[^/]+$/)?.[0] || String(p);
}

function relPath(fullPath: string, base: string): string {
  const fp = String(fullPath);
  const b = String(base || '').replace(/\/+$/, '');
  if (b && fp.startsWith(b)) {
    const rel = fp.slice(b.length);
    return rel.startsWith('/') ? rel : `/${rel}`;
  }
  return `/${basename(fp)}`;
}

function subfolderOf(rel: string): string {
  const parts = String(rel).replace(/^\//, '').split('/');
  parts.pop();
  return parts.join('/');
}

function inferImageMime(path: string): string {
  const low = path.toLowerCase().split('?')[0];
  if (low.endsWith('.png')) return 'image/png';
  if (low.endsWith('.webp')) return 'image/webp';
  if (low.endsWith('.gif')) return 'image/gif';
  if (low.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

function toAbsoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path) || path.startsWith('data:')) return path;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${path.startsWith('/') ? path : `/${path}`}`;
  }
  return path;
}

@customElement('m3e-gallery-card')
export class M3EGalleryCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EGalleryCardConfig;
  @state() private _activeFolderKey: string | null = null;
  @state() private _selectedIndex: number | null = null;
  @state() private _popupOpen = false;
  @state() private _folderSheetOpen = false;
  @state() private _targetSheetOpen = false;
  @state() private _targetSheetClosing = false;
  @state() private _activeTargetOverride: string | null = null;
  @state() private _ctaFeedback: { kind: 'success' | 'error'; label: string } | null = null;
  @state() private _previewAspect = 4 / 3;

  @query('.carousel-track') private _trackEl?: HTMLDivElement;
  @query('dialog.gallery-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.gallery-dialog-surface') private _dialogSurfaceEl?: HTMLElement;
  @query('dialog.folder-dialog') private _folderDialogEl?: HTMLDialogElement;
  @query('.folder-dialog-surface') private _folderSurfaceEl?: HTMLElement;

  private readonly _pending = new PendingActionController(this);
  private _folderSets: GalleryFolderSet[] = [];
  private _images: GalleryImage[] = [];
  private _lastSensorKey = '';
  private _rafId: number | null = null;
  private _resizeObserver?: ResizeObserver;
  private _trackWidth = 0;
  private _lastItemWidths: number[] = [];
  private _lastLayoutKey = '';
  private _ctaFeedbackTimer: number | null = null;
  private _targetSheetCloseTimer: number | null = null;
  private _targetSheetToken: number | null = null;

  // Desktop mouse drag-to-scroll state
  private _mouseDown = false;
  private _mouseMoved = false;
  private _mouseStartX = 0;
  private _mouseStartScroll = 0;

  // Popup swipe-between-images state
  private _swipeStartX: number | null = null;

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-gallery-card-editor');
    return document.createElement('m3e-gallery-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3EGalleryCardConfig {
    const states = hass?.states ?? {};
    const folderSensor = Object.keys(states).find((id) => {
      if (!id.startsWith('sensor.')) return false;
      const a = states[id]?.attributes;
      return Boolean(a && (a.file_list !== undefined || a.images !== undefined));
    });
    const firstPlayer = Object.keys(states).find((id) => id.startsWith('media_player.'));
    return {
      type: 'custom:m3e-gallery-card',
      title: 'Photo Gallery',
      folder_sensor: folderSensor ?? '',
      carousel_layout: 'multi_browse',
      height: 220,
      action_mode: 'cast',
      target_entity: firstPlayer ?? '',
      tap_action: 'popup',
    };
  }

  public setConfig(config: M3EGalleryCardConfig): void {
    if (!config) {
      throw new Error('m3e-gallery-card: configuration required');
    }
    this._config = {
      carousel_layout: 'multi_browse',
      height: 220,
      show_filename: false,
      action_mode: config.action ? 'custom' : 'cast',
      tap_action: 'popup',
      server_thumbnails: false,
      thumbnail_width: 480,
      ...config,
    };
    this._lastSensorKey = '';
    this._rebuildImages();
  }

  public getCardSize(): number {
    const h = Number(this._config?.height ?? 220);
    const header = this._config?.title || this._folderSets.length > 1 ? 52 : 16;
    return Math.max(4, Math.ceil((h + header + 24) / 50));
  }

  public getGridOptions() {
    return {
      rows: 'auto' as const,
      min_rows: 4,
      columns: 12,
      min_columns: 6,
    };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._rafId !== null) {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._resizeObserver?.disconnect();
    this._resizeObserver = undefined;
    if (this._ctaFeedbackTimer !== null) {
      window.clearTimeout(this._ctaFeedbackTimer);
      this._ctaFeedbackTimer = null;
    }
    if (this._targetSheetCloseTimer !== null) {
      window.clearTimeout(this._targetSheetCloseTimer);
      this._targetSheetCloseTimer = null;
    }
    clearSubSheet(this._targetSheetToken);
    this._targetSheetToken = null;
    forceCloseDialog(this._dialogEl, this._dialogSurfaceEl, () => {
      this._popupOpen = false;
      this._selectedIndex = null;
      this._targetSheetOpen = false;
      this._targetSheetClosing = false;
    });
    forceCloseDialog(this._folderDialogEl, this._folderSurfaceEl, () => {
      this._folderSheetOpen = false;
    });
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _configuredSensors(): string[] {
    if (!this._config) return [];
    const out = new Set<string>();
    const add = (src: M3EGalleryFolderConfig) => {
      if (src.folder_sensor) out.add(src.folder_sensor);
      if (src.sensor) out.add(src.sensor);
    };
    add(this._config);
    if (Array.isArray(this._config.folders)) {
      this._config.folders.forEach(add);
    }
    return [...out];
  }

  private _resolveCurrentArtwork(): {
    contentId: string;
    sig: string;
  } | null {
    if (!this.hass || !this._config?.show_current_artwork) return null;
    const explicitId = this._config.current_artwork_entity?.trim();
    const targetPlayerId = this._resolveTargetEntity();
    const targetPlayer = targetPlayerId ? this.hass.states[targetPlayerId] : undefined;

    let artEnt: HassEntity | undefined = explicitId ? this.hass.states[explicitId] : undefined;
    if (!artEnt && targetPlayerId) {
      const slug = targetPlayerId.replace(/^media_player\./, '');
      const candidates = [
        `sensor.${slug}_frame_art`,
        `sensor.${slug}_art`,
        `sensor.${slug}_current_artwork`,
        `image.${slug}_art`,
        `image.${slug}_current_artwork`,
        `image.${slug}_artwork`,
      ];
      for (const cid of candidates) {
        if (this.hass.states[cid]) {
          artEnt = this.hass.states[cid];
          break;
        }
      }
    }

    const source = artEnt ?? targetPlayer;
    if (!source) return null;
    const a = source.attributes as Record<string, unknown>;
    const pa = (targetPlayer?.attributes ?? {}) as Record<string, unknown>;

    const artStatusRaw = a.art_mode_status ?? pa.art_mode_status;
    if (artStatusRaw !== undefined && artStatusRaw !== null && artStatusRaw !== '') {
      const isOn =
        artStatusRaw === true || String(artStatusRaw).trim().toLowerCase() === 'on';
      if (!isOn) return null;
    } else if (artEnt) {
      const eid = artEnt.entity_id;
      if (
        eid.startsWith('sensor.') ||
        eid.startsWith('binary_sensor.') ||
        eid.startsWith('switch.')
      ) {
        const stLow = String(artEnt.state ?? '').trim().toLowerCase();
        if (['off', 'unavailable', 'unknown', 'none', 'standby', 'idle', ''].includes(stLow)) {
          return null;
        }
      }
    } else {
      return null;
    }

    const stateFallback =
      artEnt &&
      artEnt.entity_id.startsWith('sensor.') &&
      !['on', 'off', 'unavailable', 'unknown', 'none', 'standby', 'idle', ''].includes(
        String(artEnt.state ?? '').trim().toLowerCase(),
      )
        ? String(artEnt.state).trim()
        : '';

    const rawCid =
      (typeof a.current_content_id === 'string' && a.current_content_id.trim()) ||
      (typeof a.art_content_id === 'string' && a.art_content_id.trim()) ||
      (typeof a.content_id === 'string' && a.content_id.trim()) ||
      (typeof pa.current_content_id === 'string' && pa.current_content_id.trim()) ||
      (typeof pa.art_content_id === 'string' && pa.art_content_id.trim()) ||
      stateFallback;

    if (!rawCid) return null;

    return {
      contentId: rawCid,
      sig: `on|${rawCid}`,
    };
  }

  private _applyCurrentArtworkFirst(list: GalleryImage[]): GalleryImage[] {
    const cur = this._resolveCurrentArtwork();
    if (!cur) return list;

    const normExact = cur.contentId.trim().toLowerCase();
    const normSep = normExact.replace(/[\s_-]+/g, '');
    const matchIdx = list.findIndex((img) => {
      const base = img.filename.replace(/\.[^/.]+$/, '');
      for (const candidate of [img.content_id, base, img.name]) {
        const c = candidate.trim().toLowerCase();
        if (!c) continue;
        if (c === normExact || c.replace(/[\s_-]+/g, '') === normSep) {
          return true;
        }
      }
      return false;
    });

    if (matchIdx >= 0) {
      const matched: GalleryImage = { ...list[matchIdx], isCurrentArtwork: true };
      const rest = list.filter((_, i) => i !== matchIdx);
      return [matched, ...rest];
    }

    return list;
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (!this._config) return false;
    let sensorChanged = false;
    if (changedProps.has('hass') && this.hass) {
      const sensors = this._configuredSensors();
      const curArtSig = this._resolveCurrentArtwork()?.sig ?? '';
      const key = JSON.stringify([
        curArtSig,
        ...sensors.map((id) => {
          const a = this.hass?.states[id]?.attributes;
          return a ? [a.file_list, a.file_urls, a.images, a.thumbnails, a.items, a.path] : null;
        }),
      ]);
      if (key !== this._lastSensorKey) {
        this._lastSensorKey = key;
        this._rebuildImages();
        sensorChanged = true;
      }
    }

    if (
      sensorChanged ||
      changedProps.has('_config') ||
      changedProps.has('_activeFolderKey') ||
      changedProps.has('_selectedIndex') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_folderSheetOpen') ||
      changedProps.has('_targetSheetOpen') ||
      changedProps.has('_targetSheetClosing') ||
      changedProps.has('_activeTargetOverride') ||
      changedProps.has('_ctaFeedback') ||
      changedProps.has('_previewAspect') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }

    if (changedProps.has('hass') && this.hass) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (oldHass?.themes?.darkMode !== this.hass.themes?.darkMode) {
        return true;
      }
    }
    return false;
  }

  protected updated(): void {
    this._ensureResizeObserver();
    this._scheduleCarouselSync();
  }

  private _ensureResizeObserver(): void {
    if (!this._trackEl || typeof ResizeObserver === 'undefined') return;
    if (!this._resizeObserver) {
      this._trackWidth = this._trackEl.clientWidth;
      this._resizeObserver = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width ?? this._trackEl?.clientWidth ?? 0;
        if (w > 0 && Math.abs(w - this._trackWidth) > 0.5) {
          this._trackWidth = w;
          this._lastItemWidths = [];
        }
        this._scheduleCarouselSync();
      });
      this._resizeObserver.observe(this._trackEl);
    }
  }

  private _folderUrlBase(src: M3EGalleryFolderConfig): string {
    let folder = (src.folder || '').replace(/\/+$/, '');
    if (folder.startsWith('/config/www/')) {
      folder = folder.replace(/^\/config\/www\//, '/local/');
    }
    if (!folder && this.hass) {
      const sensorId = src.folder_sensor || src.sensor;
      const sensorPath = sensorId ? this.hass.states[sensorId]?.attributes?.path : undefined;
      if (typeof sensorPath === 'string') {
        const cleaned = sensorPath.replace(/\/+$/, '');
        if (cleaned.startsWith('/config/www/')) {
          folder = cleaned.replace(/^\/config\/www\//, '/local/');
        }
      }
    }
    return folder;
  }

  private _sensorBasePath(src: M3EGalleryFolderConfig): string {
    if (!this.hass) return '';
    const sensorId = src.folder_sensor || src.sensor;
    const p = sensorId ? this.hass.states[sensorId]?.attributes?.path : undefined;
    return typeof p === 'string' ? p.replace(/\/+$/, '') : '';
  }

  private _normalizeGeneric(
    list: Array<string | Record<string, unknown>>,
    folder: string,
  ): GalleryImage[] {
    return list
      .map((img) => {
        if (typeof img === 'string') {
          const fn = basename(img);
          const cid = fn.replace(/\.[^/.]+$/, '');
          const isAbs =
            img.startsWith('/local') ||
            img.startsWith('/api/') ||
            /^https?:\/\//i.test(img) ||
            img.startsWith('data:');
          return {
            path: isAbs ? img : `${folder}/${fn}`,
            file: null,
            filename: fn,
            name: cid.replace(/[_-]+/g, ' '),
            content_id: cid,
            subfolder: '',
          };
        }
        const path = String(img.path || img.url || img.thumbnail || '').trim();
        const fn = String(img.filename || img.name || basename(path) || 'image');
        const cid = String(img.content_id || img.id || fn.replace(/\.[^/.]+$/, ''));
        return {
          path,
          file: typeof img.file === 'string' ? img.file : null,
          filename: fn,
          name: String(img.title || img.name || fn.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')),
          content_id: cid,
          subfolder: String(img.subfolder || ''),
        };
      })
      .filter((i) => Boolean(i.path));
  }

  private _imagesForSource(src: M3EGalleryFolderConfig): GalleryImage[] {
    const folder = this._folderUrlBase(src);
    const base = this._sensorBasePath(src);

    if (this.hass) {
      for (const sensorId of [src.folder_sensor, src.sensor]) {
        if (!sensorId) continue;
        const st = this.hass.states[sensorId];
        if (!st?.attributes) continue;
        const a = st.attributes as Record<string, unknown>;
        if (a.file_list !== undefined) {
          const rawList =
            typeof a.file_list === 'string'
              ? a.file_list
                  .split(',')
                  .map((f) => f.trim())
                  .filter(Boolean)
              : Array.isArray(a.file_list)
                ? (a.file_list as string[])
                : [];
          if (rawList.length > 0) {
            const urls =
              Array.isArray(a.file_urls) && a.file_urls.length === rawList.length
                ? (a.file_urls as string[])
                : null;
            return rawList.map((f, i) => {
              const rel = relPath(f, base);
              const fn = basename(rel);
              const cid = fn.replace(/\.[^/.]+$/, '');
              return {
                path: urls ? urls[i] : `${folder}${rel}`,
                file: typeof f === 'string' && f.startsWith('/') ? f : null,
                filename: fn,
                name: cid.replace(/[_-]+/g, ' '),
                content_id: cid,
                subfolder: subfolderOf(rel),
              };
            });
          }
        }
        const generic = (a.images || a.thumbnails || a.items) as
          | Array<string | Record<string, unknown>>
          | undefined;
        if (Array.isArray(generic) && generic.length > 0) {
          return this._normalizeGeneric(generic, folder);
        }
      }
    }

    if (Array.isArray(src.image_list) && src.image_list.length > 0) {
      return this._normalizeGeneric(src.image_list, folder);
    }
    return [];
  }

  private _rebuildImages(): void {
    if (!this._config) return;
    if (Array.isArray(this._config.folders) && this._config.folders.length > 0) {
      this._folderSets = this._config.folders.map((entry, idx) => ({
        key: `${entry.name || entry.folder_sensor || entry.sensor || 'folder'}-${idx}`,
        label: entry.name || entry.folder_sensor || entry.sensor || `Folder ${idx + 1}`,
        images: this._imagesForSource(entry),
      }));
    } else {
      const imgs = this._imagesForSource(this._config);
      if (this._config.group_by_subfolder) {
        const subs = Array.from(new Set(imgs.map((i) => i.subfolder).filter(Boolean))).sort();
        if (subs.length > 0) {
          const allLabel = this._isIt ? 'Tutte' : 'All';
          this._folderSets = [
            { key: '__all__', label: allLabel, images: imgs },
            ...subs.map((s) => ({
              key: s,
              label: s.split('/').pop() || s,
              images: imgs.filter((i) => i.subfolder === s),
            })),
          ];
        } else {
          this._folderSets = [{ key: '__single__', label: '', images: imgs }];
        }
      } else {
        this._folderSets = [{ key: '__single__', label: '', images: imgs }];
      }
    }

    if (this._activeFolderKey === null && this._config.default_folder) {
      const norm = (s: string) => s.trim().replace(/^\/+|\/+$/g, '').toLowerCase();
      const want = norm(this._config.default_folder);
      const hit = this._folderSets.find(
        (s) =>
          norm(s.key) === want ||
          norm(s.label) === want ||
          norm(s.key.split('/').pop() || '') === want,
      );
      if (hit) this._activeFolderKey = hit.key;
    }

    const active =
      this._folderSets.find((s) => s.key === this._activeFolderKey) ?? this._folderSets[0];
    this._activeFolderKey = active?.key ?? null;
    this._images = this._applyCurrentArtworkFirst(active?.images ?? []);
  }

  private _thumbUrl(img: GalleryImage): string {
    if (this._config?.server_thumbnails && img.path.startsWith('/local/')) {
      const w = Number(this._config.thumbnail_width) || 480;
      return `/api/samsungtv_smart/thumbnail?path=${encodeURIComponent(img.path)}&w=${w}`;
    }
    return img.path;
  }

  /* =========================================================================
     M3 EXPRESSIVE CAROUSEL DYNAMIC FOCAL WIDTH MASKING
     ========================================================================= */
  @eventOptions({ passive: true })
  private _onTrackScroll(): void {
    this._scheduleCarouselSync();
  }

  private _scheduleCarouselSync(): void {
    if (this._rafId !== null) return;
    this._rafId = window.requestAnimationFrame(() => {
      this._rafId = null;
      this._syncCarouselWidths();
    });
  }

  private _syncCarouselWidths(): void {
    const track = this._trackEl;
    if (!track) return;
    const layout = this._config?.carousel_layout ?? 'multi_browse';
    const items = Array.from(track.querySelectorAll<HTMLElement>('.carousel-item'));
    if (items.length === 0) return;

    if (layout === 'uncontained') {
      if (this._lastLayoutKey !== 'uncontained') {
        this._lastLayoutKey = 'uncontained';
        this._lastItemWidths = [];
        for (const el of items) {
          el.style.removeProperty('width');
          el.style.removeProperty('--m3-focal');
        }
      }
      return;
    }

    const trackWidth = this._trackWidth || track.clientWidth;
    if (trackWidth <= 0) return;

    const n = items.length;
    const layoutKey = `${layout}|${n}|${Math.round(trackWidth)}`;
    if (layoutKey !== this._lastLayoutKey) {
      this._lastLayoutKey = layoutKey;
      this._lastItemWidths = [];
    }

    const gap = 8;
    const padInline = 32;
    const smallW = Math.max(48, Math.min(64, Math.round(trackWidth * 0.14)));
    const largeW = Math.round(
      trackWidth * (layout === 'hero' ? 0.72 : layout === 'center_hero' ? 0.64 : 0.56),
    );
    const medW = layout === 'multi_browse' ? Math.round(trackWidth * 0.27) : smallW;

    const widths = new Array<number>(n).fill(smallW);
    const extraL = Math.max(0, largeW - smallW);
    const extraM = Math.max(0, medW - smallW);

    if (n === 1) {
      widths[0] = Math.max(smallW, Math.min(trackWidth - padInline, largeW));
    } else {
      const totalW = padInline + (n - 1) * gap + n * smallW + extraL + extraM;
      const maxScroll = Math.max(0, totalW - trackWidth);
      const u = maxScroll > 0 ? Math.max(0, Math.min(1, track.scrollLeft / maxScroll)) : 0;
      const p = u * (n - 1);

      if (n === 2) {
        widths[0] = smallW + extraL * (1 - p) + extraM * p;
        widths[1] = smallW + extraM * (1 - p) + extraL * p;
      } else {
        const k = Math.min(n - 2, Math.floor(p));
        const f = p - k;
        if (k < n - 2) {
          widths[k] += extraL * (1 - f);
          widths[k + 1] += extraM * (1 - f) + extraL * f;
          widths[k + 2] += extraM * f;
        } else {
          widths[n - 2] += extraL * (1 - f) + extraM * f;
          widths[n - 1] += extraM * (1 - f) + extraL * f;
        }
      }
    }

    const focalDenom = Math.max(1, extraL);
    for (let i = 0; i < n; i++) {
      const w = widths[i];
      if (Math.abs(w - (this._lastItemWidths[i] ?? -1)) > 0.15) {
        this._lastItemWidths[i] = w;
        const el = items[i];
        el.style.width = `${w.toFixed(1)}px`;
        const focal = Math.max(0, Math.min(1, (w - smallW) / focalDenom));
        el.style.setProperty('--m3-focal', focal.toFixed(3));
      }
    }
  }

  private _onTrackMouseDown = (ev: MouseEvent): void => {
    if (!this._trackEl || ev.button !== 0) return;
    this._mouseDown = true;
    this._mouseMoved = false;
    this._mouseStartX = ev.pageX;
    this._mouseStartScroll = this._trackEl.scrollLeft;
  };

  private _onTrackMouseMove = (ev: MouseEvent): void => {
    if (!this._mouseDown || !this._trackEl) return;
    const walk = ev.pageX - this._mouseStartX;
    if (Math.abs(walk) > 8) {
      this._mouseMoved = true;
      ev.preventDefault();
      this._trackEl.scrollLeft = this._mouseStartScroll - walk;
    }
  };

  private _onTrackMouseUp = (): void => {
    this._mouseDown = false;
  };

  /* =========================================================================
     FULLSCREEN PREVIEW POPUP & FOLDER/TARGET SELECTORS
     ========================================================================= */
  private _aspectFromImg(img?: HTMLImageElement | null): number | null {
    if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
    return Math.max(0.35, Math.min(3.2, img.naturalWidth / img.naturalHeight));
  }

  private _onPreviewImgLoad = (ev: Event): void => {
    const ar = this._aspectFromImg(ev.currentTarget as HTMLImageElement | null);
    if (ar !== null && Math.abs(ar - this._previewAspect) > 0.01) {
      this._previewAspect = ar;
    }
  };

  private async _openPreview(idx: number, originEl?: HTMLElement): Promise<void> {
    if (this._mouseMoved) {
      this._mouseMoved = false;
      return;
    }
    const img = this._images[idx];
    if (!img) return;
    if (this._config?.tap_action === 'none') return;
    if (this._config?.tap_action === 'action') {
      void this._executePrimaryAction(img);
      return;
    }

    const preAspect = this._aspectFromImg(originEl?.querySelector('img'));
    this._previewAspect = preAspect ?? 4 / 3;
    this._selectedIndex = idx;
    this._popupOpen = true;
    await this.updateComplete;

    const dialog = this._dialogEl;
    if (!dialog) {
      this._popupOpen = false;
      return;
    }
    openModalDialog(dialog, this._dialogSurfaceEl, {
      originRect: originEl?.getBoundingClientRect() ?? null,
      onRequestClose: () => this._closePreview(),
      onForceReset: () => {
        clearSubSheet(this._targetSheetToken);
        this._targetSheetToken = null;
        this._popupOpen = false;
        this._selectedIndex = null;
        this._targetSheetOpen = false;
        this._targetSheetClosing = false;
      },
    });
  }

  private _closePreview(): void {
    clearSubSheet(this._targetSheetToken);
    this._targetSheetToken = null;
    closeModalDialog(this._dialogEl, this._dialogSurfaceEl, () => {
      this._popupOpen = false;
      this._selectedIndex = null;
      this._targetSheetOpen = false;
      this._targetSheetClosing = false;
    });
  }

  private _stepPreview(delta: -1 | 1): void {
    if (this._selectedIndex === null || this._images.length < 2) return;
    const nextIdx =
      (this._selectedIndex + delta + this._images.length) % this._images.length;
    this._selectedIndex = nextIdx;
    const thumbImg = this._trackEl
      ?.querySelectorAll<HTMLElement>('.carousel-item')
      [nextIdx]?.querySelector<HTMLImageElement>('img');
    const preAspect = this._aspectFromImg(thumbImg);
    if (preAspect !== null) {
      this._previewAspect = preAspect;
    }
    void this.updateComplete.then(() => {
      const img = this.renderRoot.querySelector<HTMLElement>('.preview-img');
      if (!img || typeof img.animate !== 'function') return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const offset = delta > 0 ? 44 : -44;
      img.animate(
        [
          { transform: `translate3d(${offset}px, 0, 0) scale(0.95)`, opacity: 0.35 },
          { transform: 'translate3d(0, 0, 0) scale(1)', opacity: 1 },
        ],
        { duration: 320, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1.0)' },
      );
    });
  }

  private async _openFolderSheet(): Promise<void> {
    this._folderSheetOpen = true;
    await this.updateComplete;
    const dlg = this._folderDialogEl;
    if (!dlg) {
      this._folderSheetOpen = false;
      return;
    }
    openModalDialog(dlg, this._folderSurfaceEl, {
      onRequestClose: () => this._closeFolderSheet(),
      onForceReset: () => {
        this._folderSheetOpen = false;
      },
    });
  }

  private _closeFolderSheet(): void {
    closeModalDialog(this._folderDialogEl, this._folderSurfaceEl, () => {
      this._folderSheetOpen = false;
    });
  }

  private _openTargetSheet(): void {
    if (this._targetSheetCloseTimer !== null) {
      window.clearTimeout(this._targetSheetCloseTimer);
      this._targetSheetCloseTimer = null;
    }
    this._targetSheetClosing = false;
    if (!this._targetSheetOpen) {
      clearSubSheet(this._targetSheetToken);
      this._targetSheetToken = pushSubSheet(() => this._closeTargetSheet(true));
    }
    this._targetSheetOpen = true;
  }

  private _closeTargetSheet(fromBack = false): void {
    if (!this._targetSheetOpen || this._targetSheetClosing) return;
    if (!fromBack) popSubSheet(this._targetSheetToken);
    this._targetSheetToken = null;
    this._targetSheetClosing = true;
    this._targetSheetCloseTimer = window.setTimeout(() => {
      this._targetSheetCloseTimer = null;
      this._targetSheetClosing = false;
      this._targetSheetOpen = false;
    }, 320);
  }

  /* =========================================================================
     ACTIONS: CAST (DEFAULT), SAMSUNG FRAME ART, CUSTOM SERVICE
     ========================================================================= */
  private _getAvailablePlayers(): HassEntity[] {
    if (!this.hass) return [];
    const mode = this._config?.action_mode ?? 'cast';
    const all = Object.values(this.hass.states).filter((e) =>
      e.entity_id.startsWith('media_player.'),
    );
    if (mode === 'frame_select' || mode === 'frame_upload') {
      const frames = all.filter((e) =>
        Object.prototype.hasOwnProperty.call(e.attributes, 'art_mode_status'),
      );
      if (frames.length > 0) return frames;
    }
    return all.sort((a, b) =>
      String(a.attributes.friendly_name || a.entity_id).localeCompare(
        String(b.attributes.friendly_name || b.entity_id),
      ),
    );
  }

  private _resolveTargetEntity(): string {
    if (this._activeTargetOverride) return this._activeTargetOverride;
    const cfg = this._config;
    if (cfg?.target_entity) return cfg.target_entity;
    if (cfg?.frame_tv_entity) return cfg.frame_tv_entity;
    const actTarget = cfg?.action?.target?.entity_id ?? cfg?.action?.data?.entity_id;
    if (typeof actTarget === 'string' && actTarget) return actTarget;
    const players = this._getAvailablePlayers();
    return players.length === 1 ? players[0].entity_id : '';
  }

  private _resolveActionLabel(img: GalleryImage): string {
    if (this._config?.action_label?.trim()) return this._config.action_label.trim();
    const isIt = this._isIt;
    const mode = this._config?.action_mode ?? 'cast';
    const targetId = this._resolveTargetEntity();
    const targetName = targetId
      ? String(this.hass?.states[targetId]?.attributes.friendly_name || '').trim()
      : '';

    if (mode === 'frame_select') {
      return isIt ? 'Invia a The Frame' : 'Display on The Frame';
    }
    if (mode === 'frame_upload') {
      return isIt ? 'Carica su The Frame' : 'Upload to The Frame';
    }
    if (mode === 'custom') {
      return isIt ? 'Esegui azione' : 'Run action';
    }
    // Default: Cast
    if (targetName) {
      return isIt ? `Trasmetti a ${targetName}` : `Cast to ${targetName}`;
    }
    const cid = img.content_id.toUpperCase();
    if (cid.startsWith('SAM-') || cid.startsWith('MY-')) {
      return isIt ? 'Mostra su TV' : 'Display on TV';
    }
    return isIt ? 'Trasmetti a Chromecast' : 'Cast to device';
  }

  private _setCtaFeedback(kind: 'success' | 'error', label: string): void {
    this._ctaFeedback = { kind, label };
    if (this._ctaFeedbackTimer !== null) window.clearTimeout(this._ctaFeedbackTimer);
    this._ctaFeedbackTimer = window.setTimeout(() => {
      this._ctaFeedback = null;
      this._ctaFeedbackTimer = null;
    }, 2400);
  }

  private _applyTemplates(obj: unknown, img: GalleryImage): unknown {
    if (typeof obj === 'string') {
      return obj
        .replace(/\{\{image_path\}\}/g, img.path)
        .replace(/\{\{image_url\}\}/g, toAbsoluteUrl(img.path))
        .replace(/\{\{file_path\}\}/g, img.file || img.path.replace('/local/', '/config/www/'))
        .replace(/\{\{filename\}\}/g, img.filename)
        .replace(/\{\{name\}\}/g, img.name)
        .replace(/\{\{content_id\}\}/g, img.content_id);
    }
    if (Array.isArray(obj)) return obj.map((v) => this._applyTemplates(v, img));
    if (obj && typeof obj === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(obj)) {
        out[k] = this._applyTemplates(v, img);
      }
      return out;
    }
    return obj;
  }

  private _resolveFrameArtEntity(targetId: string): HassEntity | undefined {
    const explicitId = this._config?.current_artwork_entity?.trim();
    if (explicitId && this.hass?.states[explicitId]) {
      return this.hass.states[explicitId];
    }
    if (!targetId || !this.hass) return undefined;
    const slug = targetId.replace(/^media_player\./, '');
    const candidates = [
      `switch.${slug}_art_mode`,
      `sensor.${slug}_frame_art`,
      `sensor.${slug}_art`,
      `sensor.${slug}_current_artwork`,
    ];
    for (const cid of candidates) {
      if (this.hass.states[cid]) return this.hass.states[cid];
    }
    return undefined;
  }

  private _isFrameArtModeOn(targetId: string): boolean {
    const artEnt = this._resolveFrameArtEntity(targetId);
    const targetPlayer = targetId ? this.hass?.states[targetId] : undefined;
    const artStatusRaw =
      artEnt?.attributes?.art_mode_status ?? targetPlayer?.attributes?.art_mode_status;
    if (artStatusRaw !== undefined && artStatusRaw !== null && artStatusRaw !== '') {
      return artStatusRaw === true || String(artStatusRaw).trim().toLowerCase() === 'on';
    }
    if (artEnt) {
      const eid = artEnt.entity_id;
      if (
        eid.startsWith('switch.') ||
        eid.startsWith('binary_sensor.') ||
        eid.startsWith('input_boolean.')
      ) {
        return artEnt.state === 'on';
      }
    }
    return true;
  }

  private async _ensureFrameArtModeOn(targetId: string): Promise<void> {
    if (!this.hass || this._isFrameArtModeOn(targetId)) return;

    const artEnt = this._resolveFrameArtEntity(targetId);
    const artId = artEnt?.entity_id;
    if (artId && (artId.startsWith('switch.') || artId.startsWith('input_boolean.'))) {
      const [domain] = artId.split('.');
      await this.hass.callService(domain, 'turn_on', { entity_id: artId });
    } else if (targetId) {
      try {
        await this.hass.callService('samsungtv_smart', 'toggle_art_mode', {
          entity_id: targetId,
        });
      } catch {
        await this.hass.callService('media_player', 'select_source', {
          entity_id: targetId,
          source: 'Art',
        });
      }
    }

    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && this.isConnected) {
      if (this._isFrameArtModeOn(targetId)) {
        await new Promise((r) => window.setTimeout(r, 400));
        return;
      }
      await new Promise((r) => window.setTimeout(r, 300));
    }
  }

  private async _executePrimaryAction(img: GalleryImage): Promise<void> {
    if (!this.hass || !this._config) return;
    const mode = this._config.action_mode ?? 'cast';
    if (mode === 'none') return;

    // If no target is set and multiple media players exist, open the native M3E target selector!
    if (mode !== 'custom') {
      const targetId = this._resolveTargetEntity();
      if (!targetId) {
        const players = this._getAvailablePlayers();
        if (players.length > 0) {
          this._openTargetSheet();
          return;
        }
        this._setCtaFeedback(
          'error',
          this._isIt ? 'Nessun dispositivo' : 'No target device',
        );
        return;
      }
    }

    this._pending.triggerStateless('cta', 1200);
    const targetId = this._resolveTargetEntity();

    try {
      if (mode === 'custom' && this._config.action) {
        const act: M3EGalleryActionConfig = this._config.action;
        const svc = act.perform_action || act.service || '';
        const [domain, service] = svc.split('.');
        if (domain && service) {
          const data = (this._applyTemplates(act.data ?? {}, img) as Record<string, unknown>) || {};
          const target = act.target
            ? (this._applyTemplates(act.target, img) as Record<string, unknown>)
            : targetId
              ? { entity_id: targetId }
              : undefined;
          await this.hass.callService(domain, service, {
            ...(target && !data.entity_id ? target : {}),
            ...data,
          });
        }
      } else if (mode === 'frame_select') {
        if (!this._isFrameArtModeOn(targetId)) {
          this._pending.triggerStateless('cta', 12000);
          await this._ensureFrameArtModeOn(targetId);
        }
        await this.hass.callService('samsungtv_smart', 'art_select_image', {
          entity_id: targetId,
          content_id: img.content_id,
        });
      } else if (mode === 'frame_upload') {
        if (!this._isFrameArtModeOn(targetId)) {
          this._pending.triggerStateless('cta', 12000);
          await this._ensureFrameArtModeOn(targetId);
        }
        await this.hass.callService('samsungtv_smart', 'art_upload', {
          entity_id: targetId,
          file_path: img.file || img.path.replace('/local/', '/config/www/'),
        });
      } else {
        // Default: universal Chromecast / Google TV / media_player image cast
        await this.hass.callService('media_player', 'play_media', {
          entity_id: targetId,
          media_content_id: toAbsoluteUrl(img.path),
          media_content_type: inferImageMime(img.path),
        });
      }
      this._setCtaFeedback('success', this._isIt ? 'Inviato' : 'Sent');
    } catch {
      this._setCtaFeedback('error', this._isIt ? 'Errore invio' : 'Action failed');
    } finally {
      this._pending.clear('cta');
    }
  }

  /* =========================================================================
     RENDER
     ========================================================================= */
  protected render() {
    if (!this._config) return nothing;
    const isIt = this._isIt;
    const layout = this._config.carousel_layout ?? 'multi_browse';
    const height = Math.max(120, Math.min(480, Number(this._config.height) || 220));
    const showFolders = this._folderSets.length > 1;
    const activeFolder = this._folderSets.find((s) => s.key === this._activeFolderKey);
    const hasHeader = Boolean(this._config.title?.trim() || showFolders);
    const selectedImg =
      this._selectedIndex !== null ? this._images[this._selectedIndex] : undefined;
    const mode = this._config.action_mode ?? 'cast';
    const players = this._popupOpen ? this._getAvailablePlayers() : [];
    const currentTarget = this._resolveTargetEntity();

    return html`
      <ha-card class="gallery-card ${this._config.transparent ? 'is-transparent' : ''}">
        ${hasHeader
          ? html`
              <header class="card-header">
                <div class="header-left">
                  ${this._config.title
                    ? html`<span class="card-title">${this._config.title}</span>`
                    : nothing}
                  ${this._images.length > 0
                    ? html`<span class="card-count">${this._images.length}</span>`
                    : nothing}
                </div>
                ${showFolders
                  ? html`
                      <button
                        type="button"
                        class="folder-chip"
                        @click=${() => this._openFolderSheet()}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2Z"
                          />
                        </svg>
                        <span>${activeFolder?.label || (isIt ? 'Cartella' : 'Folder')}</span>
                        <svg viewBox="0 0 24 24" class="chip-chev" aria-hidden="true">
                          <path
                            fill="currentColor"
                            d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41Z"
                          />
                        </svg>
                      </button>
                    `
                  : nothing}
              </header>
            `
          : nothing}

        ${this._images.length === 0
          ? html`
              <div class="empty-state" style="min-height: ${Math.min(height, 160)}px;">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2ZM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5Z"
                  />
                </svg>
                <span>
                  ${isIt
                    ? 'Nessuna immagine trovata · Configura un sensore o una lista'
                    : 'No images found · Configure a folder sensor or image_list'}
                </span>
              </div>
            `
          : html`
              <div
                class="carousel-track layout-${layout}"
                style="--m3-carousel-h: ${height}px;"
                @scroll=${this._onTrackScroll}
                @mousedown=${this._onTrackMouseDown}
                @mousemove=${this._onTrackMouseMove}
                @mouseup=${this._onTrackMouseUp}
                @mouseleave=${this._onTrackMouseUp}
              >
                ${this._images.map(
                  (img, idx) => html`
                    <button
                      type="button"
                      class="carousel-item"
                      aria-label=${img.name}
                      @click=${(e: Event) =>
                        this._openPreview(idx, e.currentTarget as HTMLElement)}
                    >
                      <img
                        src=${this._thumbUrl(img)}
                        alt=${img.name}
                        loading="lazy"
                        decoding="async"
                        draggable="false"
                      />
                      ${img.isCurrentArtwork
                        ? html`
                            <span class="current-art-badge" aria-hidden="true">
                              <svg viewBox="0 0 24 24">
                                <path
                                  fill="currentColor"
                                  d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2Zm0 14H3V5h18v12Z"
                                />
                              </svg>
                              <span>${isIt ? 'In onda' : 'On TV'}</span>
                            </span>
                          `
                        : nothing}
                      ${this._config?.show_filename
                        ? html`
                            <span class="item-scrim" aria-hidden="true">
                              <span class="item-caption">${img.name}</span>
                            </span>
                          `
                        : nothing}
                    </button>
                  `,
                )}
              </div>
            `}
      </ha-card>

      <!-- Fullscreen Image Preview Popup (Universal M3E Dialog Shell) -->
      <dialog
        class="m3e-dialog gallery-dialog ${this._targetSheetOpen ? 'has-side-pane' : ''}"
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closePreview();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          if (this._targetSheetOpen) {
            this._closeTargetSheet();
          } else {
            this._closePreview();
          }
        }}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
      >
        ${this._popupOpen && selectedImg
          ? html`
              <div
                class="m3e-dialog-surface gallery-dialog-surface"
                style="--m3-preview-ar: ${this._previewAspect.toFixed(4)};"
                @pointerdown=${(e: PointerEvent) => {
                  if ((e.target as HTMLElement)?.closest('button')) return;
                  this._swipeStartX = e.clientX;
                }}
                @pointerup=${(e: PointerEvent) => {
                  if (this._swipeStartX !== null) {
                    const dx = e.clientX - this._swipeStartX;
                    this._swipeStartX = null;
                    if (Math.abs(dx) > 48) {
                      this._stepPreview(dx < 0 ? 1 : -1);
                    }
                  }
                }}
              >
                <div class="preview-stage">
                  <img
                    class="preview-img"
                    src=${selectedImg.path}
                    alt=${selectedImg.name}
                    @load=${this._onPreviewImgLoad}
                  />
                </div>

                <header class="popup-header">
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label=${isIt ? 'Chiudi' : 'Close'}
                    @click=${() => this._closePreview()}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41Z"
                      />
                    </svg>
                  </button>

                  <div class="popup-title-wrap">
                    <span class="popup-title">${selectedImg.name}</span>
                    <span class="popup-sub">
                      ${(this._selectedIndex ?? 0) + 1} / ${this._images.length}
                    </span>
                  </div>

                  ${mode !== 'none' && mode !== 'custom' && players.length > 1
                    ? html`
                        <button
                          type="button"
                          class="icon-btn"
                          aria-label=${isIt ? 'Scegli dispositivo' : 'Choose device'}
                          title=${isIt ? 'Scegli dispositivo' : 'Choose device'}
                          @click=${() => this._openTargetSheet()}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="currentColor"
                              d="M1 18v3h3a3 3 0 0 0-3-3Zm0-4v2a5 5 0 0 1 5 5h2a7 7 0 0 0-7-7Zm0-4v2a9 9 0 0 1 9 9h2A11 11 0 0 0 1 10Zm20-7H3a2 2 0 0 0-2 2v3h2V5h18v14h-7v2h7a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z"
                            />
                          </svg>
                        </button>
                      `
                    : html`<span class="header-spacer"></span>`}
                </header>

                ${mode !== 'none'
                  ? html`
                      <footer class="popup-footer">
                        <div class="popup-cta-row">
                          <button
                            type="button"
                            class="m3-filled-btn ${this._ctaFeedback ? `is-${this._ctaFeedback.kind}` : ''}"
                            ?disabled=${this._pending.isBusy('cta')}
                            @click=${() => this._executePrimaryAction(selectedImg)}
                          >
                            ${this._pending.isPending('cta')
                              ? html`<m3e-loading-indicator size="20"></m3e-loading-indicator>`
                              : this._ctaFeedback?.kind === 'success'
                                ? html`
                                    <svg viewBox="0 0 24 24" aria-hidden="true">
                                      <path
                                        fill="currentColor"
                                        d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17Z"
                                      />
                                    </svg>
                                  `
                                : this._ctaFeedback?.kind === 'error'
                                  ? html`
                                      <svg viewBox="0 0 24 24" aria-hidden="true">
                                        <path
                                          fill="currentColor"
                                          d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 15h-2v-2h2v2Zm0-4h-2V7h2v6Z"
                                        />
                                      </svg>
                                    `
                                  : html`
                                      <svg viewBox="0 0 24 24" aria-hidden="true">
                                        <path
                                          fill="currentColor"
                                          d=${mode === 'frame_upload'
                                            ? 'M9 16h6v-6h4l-7-7-7 7h4v6Zm-4 2h14v2H5v-2Z'
                                            : 'M1 18v3h3a3 3 0 0 0-3-3Zm0-4v2a5 5 0 0 1 5 5h2a7 7 0 0 0-7-7Zm0-4v2a9 9 0 0 1 9 9h2A11 11 0 0 0 1 10Zm20-7H3a2 2 0 0 0-2 2v3h2V5h18v14h-7v2h7a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z'}
                                        />
                                      </svg>
                                    `}
                            <span>
                              ${this._ctaFeedback
                                ? this._ctaFeedback.label
                                : this._resolveActionLabel(selectedImg)}
                            </span>
                          </button>
                        </div>
                      </footer>
                    `
                  : nothing}
              </div>

              <!-- Sub-popup Target Device Chooser (direct sibling of .dialog-surface, LIFO Back) -->
              ${this._targetSheetOpen
                ? html`
                    <div
                      class="sub-sheet-backdrop m3e-side-pane-backdrop ${this._targetSheetClosing ? 'is-closing' : ''}"
                      @click=${() => this._closeTargetSheet()}
                    >
                      <div
                        class="sub-sheet m3e-side-pane ${this._targetSheetClosing ? 'is-closing' : ''}"
                        @click=${(e: Event) => e.stopPropagation()}
                      >
                        <m3e-option-selector
                          variant="standard"
                          .headless=${false}
                          .sheetTitle=${isIt ? 'Trasmetti a' : 'Cast to'}
                          .options=${players.map((p) => ({
                            value: p.entity_id,
                            label: String(p.attributes.friendly_name || p.entity_id),
                          }))}
                          .selectedValue=${currentTarget}
                          @m3e-select=${(e: CustomEvent<{ value: string }>) => {
                            this._activeTargetOverride = e.detail.value;
                            this._closeTargetSheet();
                          }}
                          @m3e-close=${() => this._closeTargetSheet()}
                        ></m3e-option-selector>
                      </div>
                    </div>
                  `
                : nothing}
            `
          : nothing}
      </dialog>

      <!-- Folder Selector Dialog (Unified M3E Option Selector) -->
      <dialog
        class="m3e-dialog folder-dialog"
        @click=${(e: MouseEvent) => {
          if (e.target === this._folderDialogEl) this._closeFolderSheet();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closeFolderSheet();
        }}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._folderDialogEl)}
      >
        ${this._folderSheetOpen
          ? html`
              <div class="m3e-dialog-surface folder-dialog-surface">
                <m3e-option-selector
                  variant="standard"
                  .headless=${false}
                  .sheetTitle=${isIt ? 'Cartella' : 'Folder'}
                  .options=${this._folderSets.map((s) => ({
                    value: s.key,
                    label: `${s.label} (${s.images.length})`,
                  }))}
                  .selectedValue=${this._activeFolderKey ?? ''}
                  @m3e-select=${(e: CustomEvent<{ value: string }>) => {
                    this._activeFolderKey = e.detail.value;
                    const hit = this._folderSets.find((s) => s.key === e.detail.value);
                    this._images = this._applyCurrentArtworkFirst(hit?.images ?? []);
                    this._closeFolderSheet();
                    if (this._trackEl) this._trackEl.scrollLeft = 0;
                  }}
                  @m3e-close=${() => this._closeFolderSheet()}
                ></m3e-option-selector>
              </div>
            `
          : nothing}
      </dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      .gallery-card {
        display: flex;
        flex-direction: column;
        padding: 12px 0 14px;
        gap: 8px;
        overflow: hidden;
      }

      .gallery-card.is-transparent {
        background: transparent !important;
        box-shadow: none !important;
        border-width: 0 !important;
      }

      .card-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 2px 16px 0;
      }

      .header-left {
        display: flex;
        align-items: baseline;
        gap: 8px;
        min-width: 0;
      }

      .card-title {
        font-size: 16px;
        font-weight: 600;
        line-height: 22px;
        color: var(--md-sys-color-on-surface, #e2e2e9);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .card-count {
        font-size: 12.5px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .folder-chip {
        height: 34px;
        padding: 0 10px 0 12px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #262932);
        color: var(--md-sys-color-on-surface, #e2e2e9);
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        flex-shrink: 0;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius var(--m3e-spring-spatial-fast);
      }

      .folder-chip:active {
        transform: scale(0.95);
        border-radius: 10px;
      }

      .folder-chip svg {
        width: 16px;
        height: 16px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 24px 16px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        text-align: center;
        font-size: 13.5px;
      }

      .empty-state svg {
        width: 36px;
        height: 36px;
        opacity: 0.65;
      }

      /* =====================================================================
         MATERIAL 3 CAROUSEL (28dp corner radius, 8dp gap, 16dp edge padding)
         ===================================================================== */
      .carousel-track {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 16px;
        overflow-x: auto;
        overflow-y: hidden;
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-x pan-y;
        cursor: grab;
      }

      .carousel-track.layout-uncontained {
        scroll-snap-type: x proximity;
        scroll-padding-inline: 16px;
      }

      .carousel-track::-webkit-scrollbar {
        display: none;
      }

      .carousel-track:active {
        cursor: grabbing;
      }

      .carousel-item {
        position: relative;
        flex: 0 0 auto;
        width: 56%;
        height: var(--m3-carousel-h, 220px);
        padding: 0;
        border: 0;
        border-radius: 28px;
        overflow: hidden;
        contain: layout style paint;
        will-change: width;
        background: var(--md-sys-color-surface-container-high, #262932);
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: transform var(--m3e-spring-spatial-fast);
      }

      .carousel-track.layout-center_hero .carousel-item {
        scroll-snap-align: center;
      }

      .carousel-track.layout-uncontained .carousel-item {
        width: clamp(190px, 62%, 260px);
      }

      .carousel-item:active {
        transform: scale(0.975);
      }

      .carousel-item img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        pointer-events: none;
      }

      .current-art-badge {
        position: absolute;
        top: 10px;
        left: 10px;
        z-index: 2;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 9999px;
        background: rgba(18, 20, 24, 0.74);
        color: #ffffff;
        font-size: 11px;
        font-weight: 600;
        letter-spacing: 0.01em;
        pointer-events: none;
      }

      .current-art-badge svg {
        width: 13px;
        height: 13px;
        flex-shrink: 0;
      }

      .item-scrim {
        position: absolute;
        inset: auto 0 0 0;
        padding: 20px 14px 12px;
        background: linear-gradient(transparent, rgba(0, 0, 0, 0.72));
        display: flex;
        align-items: flex-end;
        opacity: var(--m3-focal, 1);
        pointer-events: none;
      }

      .item-caption {
        color: #ffffff;
        font-size: 13px;
        font-weight: 500;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* =====================================================================
         FULLSCREEN PREVIEW POPUP (Universal M3E Dialog Shell)
         ===================================================================== */
      dialog.m3e-dialog.gallery-dialog {
        position: fixed;
        inset: 0;
        margin: auto;
        width: fit-content;
        max-width: min(92vw, 880px);
        max-height: calc(100dvh - 32px);
      }

      .m3e-dialog-surface.gallery-dialog-surface {
        --preview-max-w: min(92vw, 880px);
        --preview-max-h: min(86dvh, 760px);
        position: relative;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 0;
        padding: 0;
        overflow: hidden;
        width: min(
          var(--preview-max-w),
          calc(var(--preview-max-h) * var(--m3-preview-ar, 1.3333))
        );
        height: min(
          var(--preview-max-h),
          calc(var(--preview-max-w) / var(--m3-preview-ar, 1.3333))
        );
        min-width: min(260px, var(--preview-max-w));
        min-height: 200px;
        max-width: var(--preview-max-w);
        max-height: var(--preview-max-h);
        border-radius: 28px;
        clip-path: inset(0 round 28px);
        background: #0c0e13;
        touch-action: pan-y;
        transition:
          width 260ms cubic-bezier(0.05, 0.7, 0.1, 1),
          height 260ms cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      .preview-stage {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        z-index: 0;
      }

      .preview-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .popup-header {
        position: relative;
        z-index: 2;
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: var(--m3e-close-inset) var(--m3e-close-inset) 22px;
        background: linear-gradient(
          to bottom,
          rgba(0, 0, 0, 0.54) 0%,
          rgba(0, 0, 0, 0.22) 62%,
          transparent 100%
        );
        pointer-events: none;
      }

      .icon-btn {
        pointer-events: auto;
        width: var(--m3e-close-size);
        height: var(--m3e-close-size);
        border: 0;
        border-radius: 50%;
        background: rgba(18, 20, 24, 0.62);
        color: #ffffff;
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .icon-btn svg {
        width: 22px;
        height: 22px;
      }

      .header-spacer {
        width: var(--m3e-close-size);
        flex-shrink: 0;
      }

      .popup-title-wrap {
        flex: 1 1 auto;
        min-width: 0;
        text-align: center;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .popup-title {
        font-size: 16px;
        font-weight: 600;
        color: #ffffff;
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .popup-sub {
        font-size: 12.5px;
        color: rgba(255, 255, 255, 0.85);
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
        font-variant-numeric: tabular-nums;
      }

      .popup-footer {
        position: relative;
        z-index: 2;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        padding: 22px 14px 14px;
        background: linear-gradient(
          to top,
          rgba(0, 0, 0, 0.58) 0%,
          rgba(0, 0, 0, 0.24) 62%,
          transparent 100%
        );
        pointer-events: none;
      }

      /* Standard Material 3 Filled Button with In-Place Feedback (no black toasts) */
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
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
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
          background-color 220ms cubic-bezier(0.2, 0, 0, 1),
          color 200ms cubic-bezier(0.2, 0, 0, 1),
          opacity 150ms ease;
      }

      .m3-filled-btn.is-success {
        background: var(--md-sys-color-primary-container, #2d4473);
        color: var(--md-sys-color-on-primary-container, #d8e2ff);
        border-radius: 16px;
      }

      .m3-filled-btn.is-error {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
        border-radius: 16px;
      }

      .m3-filled-btn:active:not(:disabled) {
        border-radius: 12px;
        transform: scale(0.97);
      }

      .m3-filled-btn:disabled {
        opacity: 0.65;
        cursor: default;
      }

      .m3-filled-btn svg {
        width: 20px;
        height: 20px;
        flex-shrink: 0;
      }

      /* Sub-popup Target Selector Sheet (direct sibling of .dialog-surface) */
      .sub-sheet-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.48);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        z-index: 20;
        animation: m3e-fade-in 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .sub-sheet-backdrop.is-closing {
        pointer-events: none;
        animation: m3e-fade-out 280ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .sub-sheet {
        width: 100%;
        max-width: 460px;
        max-height: 85dvh;
        overflow: hidden;
        isolation: isolate;
        background: var(--md-sys-color-surface-container, #1d2026);
        border-radius: 28px 28px 0 0;
        clip-path: inset(0 round 28px 28px 0 0);
        padding: 14px 18px calc(22px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        touch-action: pan-y;
        animation: m3e-sheet-up 260ms cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      .sub-sheet.is-closing {
        animation: m3e-sheet-down 320ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .sub-sheet m3e-option-selector,
      .folder-dialog-surface m3e-option-selector {
        flex: 1 1 auto;
        min-height: 0;
        max-height: 100%;
      }

      .folder-dialog-surface {
        max-height: 85dvh;
        overflow: hidden;
        padding: 14px 18px calc(22px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
      }

      @media (max-width: 600px) {
        dialog.m3e-dialog.gallery-dialog,
        dialog.m3e-dialog.gallery-dialog[open] {
          position: fixed;
          inset: 0;
          margin: 0;
          padding: 0;
          width: 100vw;
          max-width: 100vw;
          height: 100dvh;
          max-height: 100dvh;
        }

        dialog.m3e-dialog.gallery-dialog .m3e-dialog-surface.gallery-dialog-surface,
        dialog.m3e-dialog.gallery-dialog[open] .m3e-dialog-surface.gallery-dialog-surface {
          --preview-max-w: 100vw;
          --preview-max-h: 100dvh;
          width: 100%;
          height: 100dvh;
          min-height: 100dvh;
          max-width: 100vw;
          max-height: 100dvh;
          padding: var(--m3e-safe-top, 0px) 0 0 0;
          border-radius: 0;
          clip-path: none;
        }

        .preview-footer {
          padding-bottom: calc(18px + env(safe-area-inset-bottom, 0px));
        }

        .sub-sheet {
          max-width: 100%;
        }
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
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-gallery-card': M3EGalleryCard;
  }
}
