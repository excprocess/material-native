import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import {
  clamp,
  resolveIndicatorColors,
  type M3EPageIndicator,
} from '../utils/indicator-core';
import { LiquidBubbleIndicator } from '../utils/liquid-bubble-indicator';
import { ElasticWormIndicator } from '../utils/elastic-worm-indicator';
import type {
  HomeAssistant,
  LovelaceCardConfig,
  M3ESwipeCardConfig,
} from '../types/home-assistant';

interface HACardElement extends HTMLElement {
  hass?: HomeAssistant;
  editMode?: boolean;
  setConfig?: (config: LovelaceCardConfig) => void;
  getCardSize?: () => number | Promise<number>;
}

interface CardHelpers {
  createCardElement: (config: LovelaceCardConfig) => HACardElement;
}

interface CachedSlideCard {
  key: string;
  el: HACardElement;
}

interface VisibilityCondition {
  condition?: string;
  entity?: string;
  state?: string | string[];
  state_not?: string | string[];
  above?: number;
  below?: number;
  users?: string[];
  media_query?: string;
  conditions?: VisibilityCondition[];
}

let sharedHelpersPromise: Promise<CardHelpers | null> | null = null;

function getCardHelpersCached(): Promise<CardHelpers | null> {
  if (!sharedHelpersPromise) {
    const loader = (window as unknown as { loadCardHelpers?: () => Promise<CardHelpers> })
      .loadCardHelpers;
    sharedHelpersPromise = loader ? loader().catch(() => null) : Promise.resolve(null);
  }
  return sharedHelpersPromise;
}

function evaluateVisibilityCondition(
  cond: VisibilityCondition,
  hass?: HomeAssistant,
): boolean {
  const kind = String(cond.condition ?? 'state').toLowerCase();
  if (kind === 'and') {
    const list = Array.isArray(cond.conditions) ? cond.conditions : [];
    return list.every((c) => evaluateVisibilityCondition(c, hass));
  }
  if (kind === 'or') {
    const list = Array.isArray(cond.conditions) ? cond.conditions : [];
    return list.some((c) => evaluateVisibilityCondition(c, hass));
  }
  if (kind === 'not') {
    const list = Array.isArray(cond.conditions) ? cond.conditions : [];
    return !list.every((c) => evaluateVisibilityCondition(c, hass));
  }
  if (kind === 'screen') {
    if (!cond.media_query || typeof window === 'undefined') return true;
    return window.matchMedia(cond.media_query).matches;
  }
  if (kind === 'user') {
    const uid = (hass as unknown as { user?: { id?: string } } | undefined)?.user?.id;
    if (!Array.isArray(cond.users) || cond.users.length === 0) return true;
    return Boolean(uid && cond.users.includes(uid));
  }
  if (!cond.entity || !hass?.states) return true;
  const st = hass.states[cond.entity];
  if (!st) return false;

  if (kind === 'numeric_state') {
    const val = Number(st.state);
    if (!Number.isFinite(val)) return false;
    if (typeof cond.above === 'number' && !(val > cond.above)) return false;
    if (typeof cond.below === 'number' && !(val < cond.below)) return false;
    return true;
  }

  // Default: 'state'
  if (cond.state !== undefined) {
    const allowed = Array.isArray(cond.state) ? cond.state.map(String) : [String(cond.state)];
    return allowed.includes(String(st.state));
  }
  if (cond.state_not !== undefined) {
    const blocked = Array.isArray(cond.state_not)
      ? cond.state_not.map(String)
      : [String(cond.state_not)];
    return !blocked.includes(String(st.state));
  }
  return true;
}

function isCardVisible(
  cfg: LovelaceCardConfig,
  hass: HomeAssistant | undefined,
  editMode: boolean,
): boolean {
  if (editMode) return true;
  const vis = (cfg as { visibility?: VisibilityCondition[] }).visibility;
  if (!Array.isArray(vis) || vis.length === 0) return true;
  return vis.every((c) => evaluateVisibilityCondition(c, hass));
}

const INTERACTIVE_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'HA-SLIDER',
  'M3E-SLIDER',
  'M3E-LIGHT-CONTROL',
  'M3E-CLIMATE-DIAL',
  'M3E-TOGGLE-CONTROL',
  'M3E-TIMELINE-TRACK',
]);

function isInteractiveSwipeTarget(e: Event): boolean {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    if (INTERACTIVE_TAGS.has(node.tagName)) return true;
    const role = node.getAttribute('role');
    if (role === 'slider' || role === 'progressbar') return true;
    if (node.hasAttribute('data-no-swipe')) return true;
    const cls = typeof node.className === 'string' ? node.className : '';
    if (
      cls &&
      /\b(slider|wavy-slider|volume-pill|tile-slider|brightness-capsule|dial-hit)\b/.test(cls)
    ) {
      return true;
    }
  }
  return false;
}

@customElement('m3e-swipe-card')
export class M3ESwipeCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public editMode = false;

  @state() private _config?: M3ESwipeCardConfig;
  @state() private _activeIndex = 0;
  @state() private _visibleIndices: number[] = [];
  @state() private _trackHeight: number | null = null;
  @state() private _indicatorHidden = false;

  @query('.swipe-track') private _trackEl?: HTMLElement;
  @query('.indicator-mount') private _indicatorMountEl?: HTMLElement;

  private _cardCache = new Map<number, CachedSlideCard>();
  private _indicator: M3EPageIndicator | null = null;
  private _indicatorSig = '';
  private _lastDarkMode?: boolean;
  private _hasInitialScrolled = false;
  private _stride = 0;

  private _resizeObserver: ResizeObserver | null = null;
  private _slideHeightObserver: ResizeObserver | null = null;
  private _scrollEndTimer: number | null = null;
  private _resetTimer: number | null = null;
  private _autoHideTimer: number | null = null;
  private _suppressStateSync = false;
  private _programmaticTarget: number | null = null;

  // Desktop mouse drag state
  private _mouseDragging = false;
  private _mouseStartX = 0;
  private _mouseStartScroll = 0;
  private _mouseMoved = false;

  public setConfig(config: M3ESwipeCardConfig): void {
    if (!config || !Array.isArray(config.cards)) {
      throw new Error('m3e-swipe-card: define a "cards" array');
    }
    this._config = {
      indicator_style: 'liquid',
      indicator_position: 'bottom',
      transition_style: 'none',
      card_spacing: 12,
      peek: 0,
      start_card: 1,
      auto_height: false,
      reset_after: 0,
      enable_mouse_drag: true,
      auto_hide_indicator: false,
      auto_hide_delay: 3,
      ...config,
      cards: config.cards,
    };
    this._hasInitialScrolled = false;
    this._indicatorHidden = false;
    this._clearAutoHideTimer();
    this._recomputeVisibleIndices();
    void this._syncCardElements();
  }

  public getCardSize(): number {
    return 4;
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
    await import('../editors/m3e-swipe-card-editor');
    return document.createElement('m3e-swipe-card-editor');
  }

  public static getStubConfig(): M3ESwipeCardConfig {
    return {
      type: 'custom:m3e-swipe-card',
      indicator_style: 'liquid',
      indicator_position: 'bottom',
      card_spacing: 12,
      cards: [],
    };
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (this._config) {
      this._recomputeVisibleIndices();
      void this._syncCardElements();
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._destroyIndicator();
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._slideHeightObserver?.disconnect();
    this._slideHeightObserver = null;
    if (this._scrollEndTimer !== null) {
      window.clearTimeout(this._scrollEndTimer);
      this._scrollEndTimer = null;
    }
    if (this._resetTimer !== null) {
      window.clearTimeout(this._resetTimer);
      this._resetTimer = null;
    }
    this._clearAutoHideTimer();
    window.removeEventListener('pointermove', this._onMouseMove);
    window.removeEventListener('pointerup', this._onMouseUp);
    window.removeEventListener('pointercancel', this._onMouseUp);
  }

  protected override updated(changedProps: PropertyValues): void {
    super.updated(changedProps);

    if (changedProps.has('hass') || changedProps.has('editMode') || changedProps.has('_config')) {
      this._recomputeVisibleIndices();
      this._propagateHassToChildren();
      this._syncFromStateEntity();

      const dark = this.hass?.themes?.darkMode;
      if (dark !== this._lastDarkMode) {
        this._lastDarkMode = dark;
        this._syncIndicatorColors();
      }
    }

    this._mountSlideElements();
    this._ensureResizeObserver();
    this._syncIndicator();
    this._syncAutoHeightObserver();
    this._syncAutoHideState(changedProps);

    if (!this._hasInitialScrolled && this._visibleIndices.length > 0 && this._trackEl) {
      this._hasInitialScrolled = true;
      const startIdx = this._resolveStartIndex();
      this._activeIndex = startIdx;
      requestAnimationFrame(() => {
        this._measureStride();
        if (startIdx > 0) {
          this.goToSlide(startIdx, true);
        } else {
          this._indicator?.setProgress(0, true);
        }
      });
    }
  }

  /** Public helper: smoothly scroll to a specific visible slide index. */
  public goToSlide(index: number, immediate = false): void {
    const count = this._visibleIndices.length;
    if (count === 0) return;
    const clamped = clamp(Math.round(index), 0, count - 1);
    this._activeIndex = clamped;

    const track = this._trackEl;
    if (track) {
      this._measureStride();
      const targetLeft = clamped * this._stride;
      if (immediate) {
        this._programmaticTarget = null;
        track.scrollLeft = targetLeft;
        this._indicator?.setProgress(clamped, true);
        this._clearSlideTransforms();
      } else {
        this._programmaticTarget = clamped;
        track.scrollTo({ left: targetLeft, behavior: 'smooth' });
        this._indicator?.goTo(clamped);
      }
    } else {
      this._indicator?.setProgress(clamped, immediate);
    }

    this._syncAutoHeightObserver();
    this._scheduleResetTimer();
    this._pushToStateEntity(clamped);
    this._revealIndicatorAndScheduleHide();
  }

  /** Exposed for testing / diagnostics. */
  public getIndicatorInstance(): M3EPageIndicator | null {
    return this._indicator;
  }

  private _resolveStartIndex(): number {
    const count = this._visibleIndices.length;
    if (count <= 1) return 0;
    const raw = Number(this._config?.start_card ?? 1);
    const zeroBased = Number.isFinite(raw) ? Math.round(raw) - 1 : 0;
    return clamp(zeroBased, 0, count - 1);
  }

  private _recomputeVisibleIndices(): void {
    const cards = this._config?.cards ?? [];
    const next: number[] = [];
    for (let i = 0; i < cards.length; i++) {
      if (isCardVisible(cards[i], this.hass, this.editMode)) {
        next.push(i);
      }
    }
    const prev = this._visibleIndices;
    const same =
      prev.length === next.length && prev.every((v, idx) => v === next[idx]);
    if (!same) {
      this._visibleIndices = next;
      if (this._activeIndex >= next.length) {
        this._activeIndex = Math.max(0, next.length - 1);
      }
    }
  }

  private async _syncCardElements(): Promise<void> {
    const cards = this._config?.cards ?? [];
    const helpers = await getCardHelpersCached();

    for (let i = 0; i < cards.length; i++) {
      const cfg = cards[i];
      const key = JSON.stringify(cfg);
      const cached = this._cardCache.get(i);
      if (cached && cached.key === key) {
        if (this.hass) cached.el.hass = this.hass;
        cached.el.editMode = this.editMode;
        continue;
      }

      let el: HACardElement | null = null;
      if (helpers) {
        try {
          el = helpers.createCardElement(cfg);
        } catch {
          el = null;
        }
      }
      if (!el && typeof cfg.type === 'string') {
        const tag = cfg.type.startsWith('custom:')
          ? cfg.type.slice(7)
          : `hui-${cfg.type}-card`;
        try {
          el = document.createElement(tag) as HACardElement;
          el.setConfig?.(cfg);
        } catch {
          el = null;
        }
      }

      if (el) {
        if (this.hass) el.hass = this.hass;
        el.editMode = this.editMode;
        this._cardCache.set(i, { key, el });
      }
    }

    // Prune removed indices
    for (const k of Array.from(this._cardCache.keys())) {
      if (k >= cards.length) {
        this._cardCache.delete(k);
      }
    }

    this.requestUpdate();
  }

  private _propagateHassToChildren(): void {
    for (const entry of this._cardCache.values()) {
      if (this.hass) entry.el.hass = this.hass;
      entry.el.editMode = this.editMode;
    }
  }

  private _mountSlideElements(): void {
    const track = this._trackEl;
    if (!track) return;
    const slots = track.querySelectorAll<HTMLElement>('.swipe-slide');
    slots.forEach((slotEl) => {
      const rawIdx = Number(slotEl.dataset.cardIndex);
      const entry = this._cardCache.get(rawIdx);
      if (entry && entry.el.parentElement !== slotEl) {
        slotEl.replaceChildren(entry.el);
      }
    });
  }

  private _ensureResizeObserver(): void {
    const track = this._trackEl;
    if (!track || this._resizeObserver || typeof ResizeObserver === 'undefined') return;
    this._resizeObserver = new ResizeObserver(() => {
      this._measureStride();
    });
    this._resizeObserver.observe(track);
    this._measureStride();
  }

  private _measureStride(): void {
    const track = this._trackEl;
    if (!track) return;
    const slides = track.querySelectorAll<HTMLElement>('.swipe-slide');
    if (slides.length >= 2) {
      const dist = slides[1].offsetLeft - slides[0].offsetLeft;
      if (dist > 0) {
        this._stride = dist;
        return;
      }
    }
    const firstSlide = slides[0];
    const gap = Math.max(0, Number(this._config?.card_spacing ?? 12));
    if (firstSlide && firstSlide.offsetWidth > 0) {
      this._stride = firstSlide.offsetWidth + gap;
    } else if (track.clientWidth > 0) {
      this._stride = track.clientWidth + gap;
    }
  }

  private _syncAutoHeightObserver(): void {
    if (!this._config?.auto_height) {
      this._slideHeightObserver?.disconnect();
      this._slideHeightObserver = null;
      if (this._trackHeight !== null) this._trackHeight = null;
      return;
    }
    const track = this._trackEl;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const slides = track.querySelectorAll<HTMLElement>('.swipe-slide');
    const activeSlide = slides[this._activeIndex];
    if (!activeSlide) return;

    this._slideHeightObserver?.disconnect();
    this._slideHeightObserver = new ResizeObserver(() => {
      const child = activeSlide.firstElementChild as HTMLElement | null;
      const h = child?.offsetHeight || activeSlide.scrollHeight;
      if (h > 0 && Math.abs((this._trackHeight ?? 0) - h) > 1) {
        this._trackHeight = h;
      }
    });
    const child = activeSlide.firstElementChild as HTMLElement | null;
    this._slideHeightObserver.observe(child || activeSlide);
    const initialH = child?.offsetHeight || activeSlide.scrollHeight;
    if (initialH > 0) this._trackHeight = initialH;
  }

  private _syncIndicator(): void {
    const mount = this._indicatorMountEl;
    const count = this._visibleIndices.length;
    const pos = this._config?.indicator_position ?? 'bottom';
    const style = this._config?.indicator_style ?? 'liquid';

    if (!mount || count <= 1 || pos === 'none') {
      this._destroyIndicator();
      return;
    }

    const sig = `${style}::${count}`;
    if (this._indicator && this._indicatorSig === sig) {
      return;
    }

    this._destroyIndicator();
    const { activeColor, inactiveColor } = resolveIndicatorColors(this);
    const opts = {
      count,
      initialIndex: clamp(this._activeIndex, 0, count - 1),
      activeColor,
      inactiveColor,
      onSelect: (idx: number) => {
        triggerHaptic('selection');
        this.goToSlide(idx, false);
      },
    };

    this._indicator =
      style === 'worm'
        ? new ElasticWormIndicator(mount, opts)
        : new LiquidBubbleIndicator(mount, opts);
    this._indicatorSig = sig;
  }

  private _syncIndicatorColors(): void {
    if (!this._indicator) return;
    const { activeColor, inactiveColor } = resolveIndicatorColors(this);
    this._indicator.updateColors(activeColor, inactiveColor);
  }

  private _destroyIndicator(): void {
    if (this._indicator) {
      this._indicator.destroy();
      this._indicator = null;
    }
    this._indicatorSig = '';
  }

  private _onTrackScroll = (): void => {
    this._revealIndicatorAndScheduleHide();
    const track = this._trackEl;
    const count = this._visibleIndices.length;
    if (!track || count <= 1) return;
    if (this._stride <= 0) this._measureStride();
    if (this._stride <= 0) return;

    const progress = clamp(track.scrollLeft / this._stride, 0, count - 1);
    if (this._programmaticTarget === null) {
      this._indicator?.setProgress(progress, false);
    }
    this._applyTransientSlideTransition(progress);

    const nearest = clamp(Math.round(progress), 0, count - 1);
    if (this._programmaticTarget === null && nearest !== this._activeIndex) {
      this._activeIndex = nearest;
      this._syncAutoHeightObserver();
    }

    if (this._scrollEndTimer !== null) {
      window.clearTimeout(this._scrollEndTimer);
    }
    this._scrollEndTimer = window.setTimeout(() => {
      this._scrollEndTimer = null;
      this._programmaticTarget = null;
      const settledIdx = clamp(Math.round(track.scrollLeft / Math.max(1, this._stride)), 0, count - 1);
      if (settledIdx !== this._activeIndex) {
        this._activeIndex = settledIdx;
        this._syncAutoHeightObserver();
      }
      this._clearSlideTransforms();
      this._scheduleResetTimer();
      this._pushToStateEntity(this._activeIndex);
    }, 140);
  };

  private _applyTransientSlideTransition(progress: number): void {
    const mode = this._config?.transition_style ?? 'none';
    const track = this._trackEl;
    if (!track || mode === 'none') return;

    const distToSnap = Math.abs(progress - Math.round(progress));
    if (distToSnap <= 0.004) {
      // Never leave a resting transform on slides (prevents trapping child <m3e-dialog>)
      this._clearSlideTransforms();
      return;
    }

    const slides = track.querySelectorAll<HTMLElement>('.swipe-slide');
    slides.forEach((slide, idx) => {
      const d = clamp(Math.abs(progress - idx), 0, 1);
      if (mode === 'scale') {
        const sc = 1 - d * 0.03;
        const op = 1 - d * 0.15;
        slide.style.transform = `scale(${sc.toFixed(4)})`;
        slide.style.opacity = op.toFixed(3);
      } else if (mode === 'depth') {
        const sc = 1 - d * 0.05;
        const op = 1 - d * 0.25;
        slide.style.transform = `scale(${sc.toFixed(4)})`;
        slide.style.opacity = op.toFixed(3);
      }
    });
  }

  private _clearSlideTransforms(): void {
    const track = this._trackEl;
    if (!track) return;
    const slides = track.querySelectorAll<HTMLElement>('.swipe-slide');
    slides.forEach((slide) => {
      if (slide.style.transform) slide.style.transform = '';
      if (slide.style.opacity) slide.style.opacity = '';
    });
  }

  private _onTrackPointerDown = (e: PointerEvent): void => {
    if (this._config?.enable_mouse_drag === false) return;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (isInteractiveSwipeTarget(e)) return;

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
      if (this._stride > 0) {
        const targetIdx = clamp(
          Math.round(track.scrollLeft / this._stride),
          0,
          Math.max(0, this._visibleIndices.length - 1),
        );
        this.goToSlide(targetIdx, false);
      }
      // Prevent accidental click on child card right after drag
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

  private _scheduleResetTimer(): void {
    if (this._resetTimer !== null) {
      window.clearTimeout(this._resetTimer);
      this._resetTimer = null;
    }
    const secs = Number(this._config?.reset_after ?? 0);
    if (!Number.isFinite(secs) || secs <= 0 || this._visibleIndices.length <= 1) return;
    const startIdx = this._resolveStartIndex();
    if (this._activeIndex === startIdx) return;

    this._resetTimer = window.setTimeout(() => {
      this._resetTimer = null;
      this.goToSlide(this._resolveStartIndex(), false);
    }, Math.round(secs * 1000));
  }

  private _syncFromStateEntity(): void {
    const eid = this._config?.state_entity?.trim();
    if (!eid || !this.hass?.states || this._suppressStateSync) return;
    const st = this.hass.states[eid];
    if (!st) return;
    const count = this._visibleIndices.length;
    if (count <= 1) return;

    let idx = -1;
    if (eid.startsWith('input_number.') || eid.startsWith('number.')) {
      const n = Number(st.state);
      if (Number.isFinite(n)) idx = clamp(Math.round(n) - 1, 0, count - 1);
    } else if (eid.startsWith('input_select.') || eid.startsWith('select.')) {
      const opts = Array.isArray(st.attributes?.options)
        ? (st.attributes.options as unknown[]).map(String)
        : [];
      const found = opts.indexOf(String(st.state));
      if (found >= 0) idx = clamp(found, 0, count - 1);
    }

    if (idx >= 0 && idx !== this._activeIndex) {
      this._suppressStateSync = true;
      this.goToSlide(idx, false);
      window.setTimeout(() => {
        this._suppressStateSync = false;
      }, 250);
    }
  }

  private _pushToStateEntity(index: number): void {
    const eid = this._config?.state_entity?.trim();
    if (!eid || !this.hass || this._suppressStateSync) return;
    const st = this.hass.states?.[eid];
    if (!st) return;

    if (eid.startsWith('input_number.')) {
      const targetVal = index + 1;
      if (Number(st.state) !== targetVal) {
        void this.hass.callService('input_number', 'set_value', {
          entity_id: eid,
          value: targetVal,
        });
      }
    } else if (eid.startsWith('input_select.')) {
      const opts = Array.isArray(st.attributes?.options)
        ? (st.attributes.options as unknown[]).map(String)
        : [];
      const opt = opts[index];
      if (opt && st.state !== opt) {
        void this.hass.callService('input_select', 'select_option', {
          entity_id: eid,
          option: opt,
        });
      }
    }
  }

  private _isAutoHideActive(): boolean {
    const pos = this._config?.indicator_position ?? 'bottom';
    return Boolean(
      this._config?.auto_hide_indicator &&
        !this.editMode &&
        pos !== 'none' &&
        this._visibleIndices.length > 1,
    );
  }

  private _clearAutoHideTimer(): void {
    if (this._autoHideTimer !== null) {
      window.clearTimeout(this._autoHideTimer);
      this._autoHideTimer = null;
    }
  }

  private _syncAutoHideState(changedProps: PropertyValues): void {
    if (!this._isAutoHideActive()) {
      this._clearAutoHideTimer();
      if (this._indicatorHidden) this._indicatorHidden = false;
      return;
    }
    if (
      changedProps.has('_config') ||
      changedProps.has('editMode') ||
      changedProps.has('_visibleIndices') ||
      (this._autoHideTimer === null && !this._indicatorHidden)
    ) {
      this._revealIndicatorAndScheduleHide();
    }
  }

  private _revealIndicatorAndScheduleHide = (): void => {
    if (!this._isAutoHideActive()) {
      this._clearAutoHideTimer();
      if (this._indicatorHidden) this._indicatorHidden = false;
      return;
    }
    if (this._indicatorHidden) this._indicatorHidden = false;
    this._clearAutoHideTimer();
    const rawSec = Number(this._config?.auto_hide_delay ?? 3);
    const delayMs = Math.round(clamp(Number.isFinite(rawSec) ? rawSec : 3, 1, 30) * 1000);
    this._autoHideTimer = window.setTimeout(() => {
      this._autoHideTimer = null;
      if (this._isAutoHideActive()) {
        this._indicatorHidden = true;
      }
    }, delayMs);
  };

  private _renderIndicatorBar() {
    const count = this._visibleIndices.length;
    const pos = this._config?.indicator_position ?? 'bottom';
    if (count <= 1 || pos === 'none') return nothing;

    const isOverlay = pos === 'overlay_bottom';
    const isHidden = this._indicatorHidden && this._isAutoHideActive();
    return html`
      <div
        class="indicator-bar ${isOverlay ? 'is-overlay' : ''} ${isHidden ? 'is-hidden' : ''}"
        @mouseenter=${this._revealIndicatorAndScheduleHide}
        @focusin=${this._revealIndicatorAndScheduleHide}
      >
        ${this.editMode
          ? html`
              <button
                type="button"
                class="edit-nav-btn"
                aria-label="Previous slide"
                ?disabled=${this._activeIndex <= 0}
                @click=${() => this.goToSlide(this._activeIndex - 1, false)}
              >
                <ha-icon icon="mdi:chevron-left"></ha-icon>
              </button>
            `
          : nothing}
        <div class="indicator-mount"></div>
        ${this.editMode
          ? html`
              <button
                type="button"
                class="edit-nav-btn"
                aria-label="Next slide"
                ?disabled=${this._activeIndex >= count - 1}
                @click=${() => this.goToSlide(this._activeIndex + 1, false)}
              >
                <ha-icon icon="mdi:chevron-right"></ha-icon>
              </button>
            `
          : nothing}
      </div>
    `;
  }

  protected override render() {
    if (!this._config) return nothing;
    const count = this._visibleIndices.length;
    if (count === 0) {
      return html`
        <div class="empty-swipe">
          <ha-icon icon="mdi:gesture-swipe-horizontal"></ha-icon>
          <span>M3E Swipe Card</span>
        </div>
      `;
    }

    const pos = this._config.indicator_position ?? 'bottom';
    const gap = Math.max(0, Number(this._config.card_spacing ?? 12));
    const peek = Math.max(0, Number(this._config.peek ?? 0));
    const trackStyle = [
      `--_swipe-gap: ${gap}px`,
      `--_swipe-peek: ${peek}px`,
      this._config.auto_height && this._trackHeight !== null
        ? `height: calc(${this._trackHeight}px + var(--m3e-swipe-bleed-top) + var(--m3e-swipe-bleed-bottom))`
        : '',
    ]
      .filter(Boolean)
      .join('; ');

    return html`
      <div
        class="swipe-shell ${pos === 'overlay_bottom' ? 'has-overlay-indicator' : ''}"
        @touchstart=${this._revealIndicatorAndScheduleHide}
        @pointerdown=${this._revealIndicatorAndScheduleHide}
      >
        ${pos === 'top' ? this._renderIndicatorBar() : nothing}

        <div
          class="swipe-track ${this._config.auto_height ? 'is-auto-height' : ''} ${peek > 0 ? 'has-peek' : ''}"
          style=${trackStyle}
          @scroll=${this._onTrackScroll}
          @pointerdown=${this._onTrackPointerDown}
        >
          ${this._visibleIndices.map(
            (cardIdx) => html`
              <div class="swipe-slide" data-card-index=${String(cardIdx)}></div>
            `,
          )}
        </div>

        ${pos === 'bottom' || pos === 'overlay_bottom' ? this._renderIndicatorBar() : nothing}
      </div>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
        --m3e-swipe-bleed-x: 6px;
        --m3e-swipe-bleed-top: 6px;
        --m3e-swipe-bleed-bottom: 12px;
      }

      .swipe-shell {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: 100%;
      }

      .swipe-track {
        display: flex;
        flex-direction: row;
        align-items: stretch;
        gap: var(--_swipe-gap, 12px);
        width: calc(100% + var(--m3e-swipe-bleed-x) * 2);
        margin: calc(-1 * var(--m3e-swipe-bleed-top)) calc(-1 * var(--m3e-swipe-bleed-x))
          calc(-1 * var(--m3e-swipe-bleed-bottom));
        padding: var(--m3e-swipe-bleed-top)
          calc(var(--m3e-swipe-bleed-x) + var(--_swipe-peek, 0px))
          var(--m3e-swipe-bleed-bottom);
        scroll-padding-inline: calc(var(--m3e-swipe-bleed-x) + var(--_swipe-peek, 0px));
        overflow-x: auto;
        overflow-y: visible;
        scroll-snap-type: x mandatory;
        overscroll-behavior-x: contain;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
        box-sizing: border-box;
      }

      .swipe-track::-webkit-scrollbar {
        display: none;
      }

      .swipe-track.is-auto-height {
        align-items: flex-start;
        overflow-y: hidden;
        transition: height 320ms cubic-bezier(0.2, 0, 0, 1);
      }

      .swipe-track.is-mouse-dragging {
        scroll-snap-type: none;
        cursor: grabbing;
        user-select: none;
      }

      .swipe-slide {
        flex: 0 0 100%;
        width: 100%;
        min-width: 0;
        scroll-snap-align: start;
        scroll-snap-stop: always;
        box-sizing: border-box;
      }

      .indicator-bar {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        width: 100%;
        min-height: 24px;
        opacity: 1;
        pointer-events: auto;
        transition:
          opacity 150ms cubic-bezier(0.2, 0, 0, 1),
          transform 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .indicator-bar.is-hidden {
        opacity: 0;
        transform: scale(0.94);
        pointer-events: none;
        transition:
          opacity 220ms cubic-bezier(0.2, 0, 0, 1),
          transform 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .indicator-bar.is-overlay {
        position: absolute;
        left: 50%;
        bottom: 10px;
        transform: translateX(-50%);
        width: auto;
        padding: 2px 8px;
        border-radius: 9999px;
        background: color-mix(
          in srgb,
          var(--md-sys-color-surface-container, #1e1f24) 76%,
          transparent
        );
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        z-index: 1;
      }

      .indicator-bar.is-overlay.is-hidden {
        transform: translateX(-50%) scale(0.94);
      }

      .indicator-mount {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
      }

      .edit-nav-btn {
        appearance: none;
        border: 0;
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        --mdc-icon-size: 18px;
      }

      .edit-nav-btn:disabled {
        opacity: 0.35;
        cursor: default;
      }

      .empty-swipe {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        min-height: 88px;
        border-radius: 28px;
        background: var(--md-sys-color-surface-container-low);
        color: var(--md-sys-color-on-surface-variant);
        font-size: 14px;
        font-weight: 500;
      }

      @media (prefers-reduced-motion: reduce) {
        .swipe-track.is-auto-height,
        .indicator-bar {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-swipe-card': M3ESwipeCard;
  }
}
