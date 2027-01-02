import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { guardDialogTouchMove, resetDialogTouch } from '../utils/scroll-lock';
import { startSheetDrag } from '../utils/sheet-drag';
import { SheetDetentController, type SheetDetentState } from '../utils/sheet-detents';
import {
  closeModalDialog,
  closeTopSubSheet,
  forceCloseDialog,
  handoffToNativeDialog,
  openModalDialog,
} from '../utils/dialog-motion';
import type { M3EHeaderSubActionDetail } from '../types/popup-header';
import './m3e-header-action-sheet';

export type M3EDialogArchetype =
  | 'single'
  | 'two-pane'
  | 'wide-grid'
  | 'side-sheet'
  | 'fullscreen';

/**
 * Mandatory M3 Expressive primary popup shell (`<m3e-dialog>`).
 *
 * Manages exclusively the outer `<dialog>`, backdrop, WAAPI animations,
 * Android Companion safe-area, LIFO Back-stack, Shadow-DOM-safe touch guard,
 * and macro slot layout (`header`, `primary`, `secondary`, `side-pane`).
 *
 * Never styles slotted internals across the Shadow DOM boundary.
 */
@customElement('m3e-dialog')
export class M3EDialog extends LitElement {
  @property({ type: Boolean, reflect: true }) public open = false;
  @property({ type: String }) public archetype: M3EDialogArchetype = 'single';
  @property({ type: Boolean, reflect: true }) public fullscreen = false;
  @property({ type: Boolean }) public draggable = false;
  @property({ type: Boolean }) public expandable = true;
  @property({ type: Boolean, attribute: 'disable-detent-collapse' }) public disableDetentCollapse = false;
  @property({ type: Boolean, attribute: 'has-side-pane' }) public hasSidePane = false;
  @property({ type: Boolean, attribute: 'keep-2pane-with-side' }) public keepTwoPaneWithSide = false;
  @property({ type: Boolean, attribute: 'unified-side-morph' }) public unifiedSideMorph = false;
  @property({ type: Boolean, attribute: 'split-scroll' }) public splitScroll = false;
  @property({ type: Boolean, attribute: 'mobile-fullscreen' }) public mobileFullscreen = false;
  @property({ type: String, attribute: 'mobile-mode' }) public mobileMode: 'auto' | 'fullscreen' | 'sheet' = 'auto';
  @property({ attribute: false }) public originRect?: DOMRect | null;

  @state() private _rendered = false;
  @state() private _hasSecondary = false;
  @state() private _hasCollapsingHeader = false;
  @state() private _autoPromotedFullscreen = false;
  @state() private _userCollapsedToResting = false;
  @state() private _detentState: SheetDetentState = 'resting';
  @state() private _headerSubAction: M3EHeaderSubActionDetail | null = null;
  @state() private _headerSubOpen = false;

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-stage') private _stageEl?: HTMLElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;
  @query('.m3e-dialog-side-slot') private _sideSlotEl?: HTMLElement;
  @query('.m3e-dialog-side-inner') private _sideInnerEl?: HTMLElement;

  @property({ type: Boolean, reflect: true }) public closing = false;
  @state() private _sideSlotOpen = false;
  @state() private _sideSlotClosing = false;
  private _frozenArchetype: M3EDialogArchetype | null = null;
  private _frozenHasSidePane: boolean | null = null;
  private _frozenMobileFullscreen: boolean | null = null;
  private _backdropPressStarted = false;
  private _autoPromoteRo: ResizeObserver | null = null;
  private _autoPromoteRaf: number | null = null;
  private _vvAttached = false;
  private _sidePaneRo: ResizeObserver | null = null;
  private _sidePaneMo: MutationObserver | null = null;
  private _lastStageHeight = 0;
  private _lastAnimatedTargetHeight = 0;
  private _lastSideScrollSig = 0;
  private _sideSlotOpenRaf: number | null = null;
  private _sideSlotCloseTimer: number | null = null;
  private _stageHeightTimer: number | null = null;
  private _stageStartHeight: number | null = null;
  private _pendingSideSlotExpand = false;
  private _prevWantSideOpen = false;

  private get _isFullscreen(): boolean {
    return this.fullscreen || this.archetype === 'fullscreen';
  }

  private _prefersReducedMotion(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  private _cancelSideSlotTimers(): void {
    if (this._sideSlotOpenRaf !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._sideSlotOpenRaf);
      this._sideSlotOpenRaf = null;
    }
    if (this._sideSlotCloseTimer !== null) {
      window.clearTimeout(this._sideSlotCloseTimer);
      this._sideSlotCloseTimer = null;
    }
    if (this._stageHeightTimer !== null) {
      window.clearTimeout(this._stageHeightTimer);
      this._stageHeightTimer = null;
    }
    this._stageStartHeight = null;
    this._pendingSideSlotExpand = false;
  }

  private _maxDesktopHeight(): number {
    if (typeof window === 'undefined') return 740;
    return Math.floor(Math.min(window.innerHeight * 0.86, 740, window.innerHeight - 48));
  }

  private _stageMorphAnim: Animation | null = null;
  private _morphChildAnims: Animation[] = [];
  private _morphSeq = 0;
  private _instantSideSlotToggle = false;

  private _cancelStageMorph(): void {
    if (this._stageMorphAnim) {
      try {
        this._stageMorphAnim.cancel();
      } catch {
        // ignore
      }
      this._stageMorphAnim = null;
    }
    for (const a of this._morphChildAnims) {
      try {
        a.cancel();
      } catch {
        // ignore
      }
    }
    this._morphChildAnims = [];
    this._stageEl?.removeAttribute('data-morphing');
  }

  private _animateStageHeight(fromH: number, toH: number, duration = 280): void {
    const stage = this._stageEl;
    if (!stage || this._instantSideSlotToggle) return;
    if (this._stageHeightTimer !== null) {
      window.clearTimeout(this._stageHeightTimer);
      this._stageHeightTimer = null;
    }
    this._cancelStageMorph();
    stage.style.height = '';
    this._lastStageHeight = toH;
    this._lastAnimatedTargetHeight = toH;
    if (this._prefersReducedMotion() || Math.abs(toH - fromH) <= 2 || typeof stage.animate !== 'function') {
      return;
    }
    const anim = stage.animate(
      [
        { height: `${Math.round(fromH)}px` },
        { height: `${Math.round(toH)}px` },
      ],
      {
        duration,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
      },
    );
    this._stageMorphAnim = anim;
    anim.onfinish = () => {
      if (this._stageMorphAnim !== anim) return;
      this._stageMorphAnim = null;
      const settledH = stage.getBoundingClientRect().height;
      if (settledH > 40) {
        if (this._canObserveSidePaneResize() && Math.abs(settledH - toH) > 2) {
          this._lastSideScrollSig = this._readSideContentScrollSignature();
          this._animateStageHeight(toH, settledH, 240);
        } else {
          this._lastStageHeight = settledH;
          this._lastAnimatedTargetHeight = settledH;
        }
      }
    };
    anim.oncancel = () => {
      if (this._stageMorphAnim === anim) this._stageMorphAnim = null;
    };
  }

  private _canObserveSidePaneResize(): boolean {
    return (
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 768px)').matches &&
      this.open &&
      !this.closing &&
      Boolean(this._dialogEl?.open) &&
      !this._isFullscreen &&
      !this.unifiedSideMorph &&
      this._sideSlotOpen &&
      !this._sideSlotClosing &&
      !this._pendingSideSlotExpand &&
      !this._instantSideSlotToggle
    );
  }

  private _collectSideSubSheets(): HTMLElement[] {
    const out: HTMLElement[] = [];
    const slot = this.shadowRoot?.querySelector('slot[name="side-pane"]') as HTMLSlotElement | null;
    if (slot) {
      for (const el of slot.assignedElements({ flatten: true })) {
        if (el.tagName === 'M3E-SUB-SHEET') {
          out.push(el as HTMLElement);
        } else {
          const nested = el.shadowRoot?.querySelector('m3e-sub-sheet') as HTMLElement | null;
          if (nested) out.push(nested);
        }
      }
    }
    const hdrSheet = this.shadowRoot?.querySelector('m3e-header-action-sheet') as HTMLElement | null;
    const hdrSub = hdrSheet?.shadowRoot?.querySelector('m3e-sub-sheet') as HTMLElement | null;
    if (hdrSub) out.push(hdrSub);
    return out;
  }

  private _readSideContentScrollSignature(): number {
    let total = 0;
    const subs = this._collectSideSubSheets();
    if (subs.length > 0) {
      for (const sub of subs) {
        const body = sub.shadowRoot?.querySelector('.sub-sheet-body') as HTMLElement | null;
        if (body) total += body.scrollHeight;
      }
      return total;
    }
    return this._sideInnerEl?.scrollHeight ?? 0;
  }

  private _detachSidePaneResizeObserver(): void {
    this._sidePaneRo?.disconnect();
    this._sidePaneRo = null;
    this._sidePaneMo?.disconnect();
    this._sidePaneMo = null;
  }

  private _observeSidePaneTargets(): void {
    if (!this._sidePaneRo) return;
    this._sidePaneRo.disconnect();
    const slot = this.shadowRoot?.querySelector('slot[name="side-pane"]') as HTMLSlotElement | null;
    const subs = this._collectSideSubSheets();
    if (subs.length > 0) {
      for (const sub of subs) {
        const body = sub.shadowRoot?.querySelector('.sub-sheet-body') as HTMLElement | null;
        if (body) this._sidePaneRo.observe(body);
        for (const child of Array.from(sub.children)) {
          if (child instanceof Element) this._sidePaneRo.observe(child);
        }
      }
    } else if (slot) {
      for (const el of slot.assignedElements({ flatten: true })) {
        this._sidePaneRo.observe(el);
      }
    }
  }

  private _syncSidePaneResizeObserver(): void {
    if (!this.isConnected || !this._canObserveSidePaneResize()) {
      this._detachSidePaneResizeObserver();
      return;
    }
    const stage = this._stageEl;
    if (stage && this._lastStageHeight <= 40) {
      const h = stage.getBoundingClientRect().height;
      if (h > 40) {
        this._lastStageHeight = h;
        this._lastAnimatedTargetHeight = h;
      }
    }
    this._lastSideScrollSig = this._readSideContentScrollSignature();

    if (!this._sidePaneRo && typeof ResizeObserver !== 'undefined') {
      this._sidePaneRo = new ResizeObserver(() => {
        this._handleSidePaneContentResize(false);
      });
    }
    this._observeSidePaneTargets();

    if (!this._sidePaneMo && typeof MutationObserver !== 'undefined') {
      this._sidePaneMo = new MutationObserver(() => {
        this._observeSidePaneTargets();
        this._handleSidePaneContentResize(true);
      });
      const slot = this.shadowRoot?.querySelector('slot[name="side-pane"]') as HTMLSlotElement | null;
      if (slot) {
        for (const el of slot.assignedElements({ flatten: true })) {
          this._sidePaneMo.observe(el, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['style', 'class', 'hidden'],
          });
        }
      }
      const hdrSheet = this.shadowRoot?.querySelector('m3e-header-action-sheet') as HTMLElement | null;
      if (hdrSheet?.shadowRoot) {
        this._sidePaneMo.observe(hdrSheet.shadowRoot, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden'],
        });
      }
    }
  }

  private _handleSidePaneContentResize(fromMutation: boolean): void {
    const stage = this._stageEl;
    if (!stage || !this._canObserveSidePaneResize()) return;

    const sig = this._readSideContentScrollSignature();
    const sigChanged = Math.abs(sig - this._lastSideScrollSig) > 1;
    const isAnimating = Boolean(this._stageMorphAnim);

    if (isAnimating && !fromMutation && !sigChanged) {
      return;
    }

    let fromH: number;
    let toH: number;

    if (isAnimating) {
      fromH = stage.getBoundingClientRect().height;
      this._cancelStageMorph();
      stage.style.height = '';
      toH = stage.getBoundingClientRect().height;
    } else {
      toH = stage.getBoundingClientRect().height;
      fromH = this._lastStageHeight > 40 ? this._lastStageHeight : toH;
    }

    this._lastSideScrollSig = sig;
    if (fromH <= 40 || toH <= 40) return;

    if (Math.abs(toH - fromH) <= 2 || Math.abs(toH - this._lastAnimatedTargetHeight) <= 2) {
      if (isAnimating && Math.abs(this._lastAnimatedTargetHeight - fromH) > 2) {
        this._animateStageHeight(fromH, this._lastAnimatedTargetHeight, 180);
      } else {
        this._lastStageHeight = toH;
        this._lastAnimatedTargetHeight = toH;
      }
      return;
    }

    this._animateStageHeight(fromH, toH, 240);
  }

  private _onSidePaneSlotChange = (): void => {
    this._detachSidePaneResizeObserver();
    if (this._canObserveSidePaneResize()) {
      this._syncSidePaneResizeObserver();
      this._handleSidePaneContentResize(true);
    }
  };

  public clearHeaderSubAction(): void {
    this._headerSubOpen = false;
    this._headerSubAction = null;
    this._emitHeaderSubChange(false);
  }

  private _emitHeaderSubChange(open: boolean): void {
    this.dispatchEvent(
      new CustomEvent<{ open: boolean }>('m3e-header-sub-change', {
        detail: { open },
        bubbles: false,
        composed: false,
      }),
    );
  }

  private _closeHeaderSubAction(): void {
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
    if (this.unifiedSideMorph && isDesktop && this._dialogEl?.open && !this.closing) {
      void this.morphDesktopLayout(() => {
        this._headerSubOpen = false;
        this._headerSubAction = null;
        this._emitHeaderSubChange(false);
      });
    } else {
      this._headerSubOpen = false;
    }
  }

  /**
   * Scoped desktop layout morph for multi-layout dialogs (e.g. Media Player Horizontal <-> Split + Cast/History).
   * Measures firstRect -> applies mutation with instant side-slot switch -> measures lastRect -> runs
   * a single WAAPI width/height transition on `.m3e-dialog-stage` (zero fill: 'forwards', zero narrow phase).
   */
  public async morphDesktopLayout(mutate: () => void | Promise<void>): Promise<void> {
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
    const stage = this._stageEl;
    if (!isDesktop || !this._dialogEl?.open || this.closing || !stage) {
      await mutate();
      return;
    }
    const seq = ++this._morphSeq;
    const wasAnySideOpen = Boolean(this.hasSidePane || this._headerSubOpen);
    this._cancelStageMorph();
    this._cancelSideSlotTimers();
    const firstRect = stage.getBoundingClientRect();
    stage.setAttribute('data-morph-measure', '');
    this._instantSideSlotToggle = true;
    await mutate();
    await this.updateComplete;
    if (seq !== this._morphSeq) return;

    this._dialogEl?.style.removeProperty('--m3e-primary-height');
    const lastRect = stage.getBoundingClientRect();
    stage.removeAttribute('data-morph-measure');
    this._instantSideSlotToggle = false;
    const isAnySideOpen = Boolean(this.hasSidePane || this._headerSubOpen);
    const isSwitchBetweenSides = wasAnySideOpen && isAnySideOpen;
    if (this._prefersReducedMotion() || typeof stage.animate !== 'function') {
      return;
    }

    const sizeChanged =
      firstRect.width >= 40 &&
      lastRect.width >= 40 &&
      (Math.abs(lastRect.width - firstRect.width) > 2 || Math.abs(lastRect.height - firstRect.height) > 2);

    if (isSwitchBetweenSides) {
      if (sizeChanged) {
        const anim = stage.animate(
          [
            { width: `${Math.round(firstRect.width)}px`, height: `${Math.round(firstRect.height)}px` },
            { width: `${Math.round(lastRect.width)}px`, height: `${Math.round(lastRect.height)}px` },
          ],
          { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
        );
        this._stageMorphAnim = anim;
        const clear = () => {
          if (this._stageMorphAnim === anim) {
            this._stageMorphAnim = null;
            this._morphChildAnims = [];
          }
        };
        anim.onfinish = clear;
        anim.oncancel = clear;
      }
      if (this._sideInnerEl && typeof this._sideInnerEl.animate === 'function') {
        this._morphChildAnims.push(
          this._sideInnerEl.animate(
            [
              { opacity: 0, transform: 'translateX(6px)' },
              { opacity: 1, transform: 'translateX(0px)' },
            ],
            { duration: 160, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
          ),
        );
      }
      return;
    }

    if (!sizeChanged) {
      return;
    }

    const isOpeningSide = isAnySideOpen;
    stage.setAttribute('data-morphing', isOpeningSide ? 'open-side' : 'close-side');

    const anim = stage.animate(
      [
        { width: `${Math.round(firstRect.width)}px`, height: `${Math.round(firstRect.height)}px` },
        { width: `${Math.round(lastRect.width)}px`, height: `${Math.round(lastRect.height)}px` },
      ],
      {
        duration: 240,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
      },
    );
    this._stageMorphAnim = anim;

    const bodyEl = this._surfaceEl?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    if (bodyEl && typeof bodyEl.animate === 'function') {
      this._morphChildAnims.push(
        isOpeningSide
          ? bodyEl.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 160,
              delay: 40,
              easing: 'cubic-bezier(0.2, 0, 0, 1)',
              fill: 'backwards',
            })
          : bodyEl.animate([{ opacity: 0.82 }, { opacity: 1 }], {
              duration: 120,
              delay: 0,
              easing: 'cubic-bezier(0.2, 0, 0, 1)',
            }),
      );
    }
    if (isOpeningSide && this._sideInnerEl && typeof this._sideInnerEl.animate === 'function') {
      this._morphChildAnims.push(
        this._sideInnerEl.animate(
          [
            { opacity: 0, transform: 'translateX(8px)' },
            { opacity: 1, transform: 'translateX(0px)' },
          ],
          {
            duration: 180,
            delay: 60,
            easing: 'cubic-bezier(0.2, 0, 0, 1)',
            fill: 'backwards',
          },
        ),
      );
    }

    const clear = () => {
      if (this._stageMorphAnim === anim) {
        this._stageMorphAnim = null;
        this._morphChildAnims = [];
        stage.removeAttribute('data-morphing');
      }
    };
    anim.onfinish = clear;
    anim.oncancel = clear;
  }

  private _detents = new SheetDetentController({
    getSurface: () => this._surfaceEl ?? null,
    getBackdrop: () =>
      (this.shadowRoot?.querySelector('.m3e-dialog-backdrop') as HTMLElement | null) ?? null,
    getScroller: () =>
      (this._surfaceEl?.querySelector('.m3e-dialog-body') as HTMLElement | null) ?? null,
    isExpandable: () =>
      this.draggable &&
      this.expandable &&
      !this.disableDetentCollapse &&
      !this._isFullscreen,
    isLockedFullscreen: () => this.disableDetentCollapse || this._isFullscreen,
    onDismiss: (fromY) => this._requestClose(fromY),
    onDetentChange: (detent) => {
      this._detentState = detent;
      if (detent === 'resting' && (this._autoPromotedFullscreen || this.mobileMode === 'fullscreen' || this.mobileFullscreen)) {
        this._userCollapsedToResting = true;
        this._autoPromotedFullscreen = false;
        this._detachAutoPromote();
      } else if (detent === 'expanded') {
        this._userCollapsedToResting = false;
      }
    },
  });

  private _detachAutoPromote(): void {
    if (this._autoPromoteRaf !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this._autoPromoteRaf);
      this._autoPromoteRaf = null;
    }
    this._autoPromoteRo?.disconnect();
    this._autoPromoteRo = null;
  }

  private _checkMobileAutoPromotion(): void {
    if (
      typeof window === 'undefined' ||
      !this.open ||
      this.closing ||
      this.mobileMode !== 'auto' ||
      this.mobileFullscreen ||
      this._isFullscreen ||
      this._autoPromotedFullscreen ||
      this._detentState === 'expanded' ||
      this._userCollapsedToResting ||
      !window.matchMedia('(max-width: 600px)').matches
    ) {
      return;
    }
    // Skip auto-promotion while a form input is focused so mobile virtual keyboard resize never fights layout.
    let activeEl: Element | null = document.activeElement;
    while (activeEl && activeEl.shadowRoot && activeEl.shadowRoot.activeElement) {
      activeEl = activeEl.shadowRoot.activeElement;
    }
    if (
      activeEl &&
      (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')
    ) {
      return;
    }
    const dialog = this._dialogEl;
    const surface = this._surfaceEl;
    if (!dialog || !surface || !dialog.open) return;
    // Never auto-promote while the user or spring controller is actively resizing the sheet.
    if (
      surface.getAttribute('data-dragging') === 'true' ||
      surface.classList.contains('is-detent-active') ||
      surface.classList.contains('is-detent-expanded')
    ) {
      return;
    }
    const cs = window.getComputedStyle(dialog);
    const safeTop =
      parseFloat(cs.getPropertyValue('--m3e-safe-top')) ||
      parseFloat(dialog.style.getPropertyValue('--m3e-runtime-safe-top')) ||
      0;
    const maxSheetHeight = Math.max(0, window.innerHeight - safeTop - 24);
    if (maxSheetHeight <= 0) return;
    const bodyEl = surface.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const bodyOverflow = bodyEl ? Math.max(0, bodyEl.scrollHeight - bodyEl.clientHeight) : 0;
    const naturalHeight =
      Math.max(surface.scrollHeight, surface.getBoundingClientRect().height) + bodyOverflow;
    if (naturalHeight > maxSheetHeight) {
      // One-way hysteresis: never revert back to bottom sheet while open (unless user drags down).
      this._autoPromotedFullscreen = true;
      this._detachAutoPromote();
      this._detents.initForOpen(true);
    }
  }

  private _attachAutoPromote(): void {
    if (
      typeof window === 'undefined' ||
      this.mobileMode !== 'auto' ||
      this.mobileFullscreen ||
      this._isFullscreen ||
      this._autoPromotedFullscreen
    ) {
      return;
    }
    const surface = this._surfaceEl;
    if (!surface) return;
    if (!this._autoPromoteRo && typeof ResizeObserver !== 'undefined') {
      this._autoPromoteRo = new ResizeObserver(() => {
        if (this._autoPromoteRaf !== null) return;
        this._autoPromoteRaf = requestAnimationFrame(() => {
          this._autoPromoteRaf = null;
          this._checkMobileAutoPromotion();
        });
      });
      this._autoPromoteRo.observe(surface);
      const primaryEl = surface.querySelector('.m3e-dialog-primary');
      if (primaryEl) this._autoPromoteRo.observe(primaryEl);
      const secondaryEl = surface.querySelector('.m3e-dialog-secondary');
      if (secondaryEl) this._autoPromoteRo.observe(secondaryEl);
    }
    this._checkMobileAutoPromotion();
    if (this._autoPromoteRaf === null && typeof requestAnimationFrame !== 'undefined') {
      this._autoPromoteRaf = requestAnimationFrame(() => {
        this._autoPromoteRaf = null;
        this._checkMobileAutoPromotion();
      });
    }
  }

  private _clearFreeze(): void {
    this._frozenArchetype = null;
    this._frozenHasSidePane = null;
    this._frozenMobileFullscreen = null;
    this._autoPromotedFullscreen = false;
    this._userCollapsedToResting = false;
    this._detentState = 'resting';
    this._backdropPressStarted = false;
    this._headerSubAction = null;
    this._headerSubOpen = false;
    this._sideSlotOpen = false;
    this._sideSlotClosing = false;
    this._prevWantSideOpen = false;
    this._detachVisualViewport();
    this._detachAutoPromote();
    this._detachSidePaneResizeObserver();
    this._lastStageHeight = 0;
    this._lastAnimatedTargetHeight = 0;
    this._lastSideScrollSig = 0;
    this._detents.reset();
    this._cancelSideSlotTimers();
    this._cancelStageMorph();
    this._instantSideSlotToggle = false;
    if (this._stageEl) {
      this._stageEl.style.height = '';
    }
    if (this._dialogEl) {
      this._dialogEl.style.width = '';
      this._dialogEl.style.removeProperty('--m3e-dialog-primary-width');
      this._dialogEl.style.removeProperty('--m3e-primary-height');
      this._dialogEl.style.removeProperty('--m3e-side-pane-width');
    }
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (this.open && !this.closing) {
      this._attachAutoPromote();
      this._syncSidePaneResizeObserver();
    }
  }

  private _onVisualViewportChange = (): void => {
    const dialog = this._dialogEl;
    if (!dialog || typeof window === 'undefined') return;
    if (!window.matchMedia('(max-width: 600px)').matches) {
      dialog.style.removeProperty('--m3e-vv-height');
      return;
    }
    const vvH = Math.round(window.visualViewport?.height || window.innerHeight || 0);
    if (vvH > 0) {
      dialog.style.setProperty('--m3e-vv-height', `${vvH}px`);
    }
  };

  private _attachVisualViewport(): void {
    if (typeof window === 'undefined') return;
    this._onVisualViewportChange();
    if (this._vvAttached) return;
    this._vvAttached = true;
    window.visualViewport?.addEventListener('resize', this._onVisualViewportChange);
    window.visualViewport?.addEventListener('scroll', this._onVisualViewportChange);
    window.addEventListener('resize', this._onVisualViewportChange);
  }

  private _detachVisualViewport(): void {
    if (typeof window !== 'undefined' && this._vvAttached) {
      this._vvAttached = false;
      window.visualViewport?.removeEventListener('resize', this._onVisualViewportChange);
      window.visualViewport?.removeEventListener('scroll', this._onVisualViewportChange);
      window.removeEventListener('resize', this._onVisualViewportChange);
    }
    this._dialogEl?.style.removeProperty('--m3e-vv-height');
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._detachVisualViewport();
    this._detachSidePaneResizeObserver();
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this.closing = false;
      this._rendered = false;
      this._clearFreeze();
    });
  }

  public getScrollContainer(): HTMLElement | null {
    const surface = this._surfaceEl;
    if (!surface) return null;
    if (this._hasCollapsingHeader) return surface;
    return (surface.querySelector('.m3e-dialog-body') as HTMLElement | null) ?? surface;
  }

  public handoffToNative(onReset: () => void, onOpenNative: () => void): void {
    handoffToNativeDialog(
      this._dialogEl,
      this._surfaceEl,
      () => {
        this.closing = false;
        this._rendered = false;
        this._clearFreeze();
        onReset();
      },
      onOpenNative,
    );
  }

  public forceClose(onReset?: () => void): void {
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this.closing = false;
      this._rendered = false;
      this._clearFreeze();
      onReset?.();
    });
  }

  protected willUpdate(changedProps: PropertyValues): void {
    if (!this.open && (changedProps.has('archetype') || changedProps.has('mobileMode'))) {
      this._autoPromotedFullscreen = false;
    }
    if (changedProps.has('open') && this.open) {
      this.closing = false;
      this._rendered = true;
      this._clearFreeze();
    }

    const wantSideOpen = Boolean(this.hasSidePane || this._headerSubOpen);
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;

    if (wantSideOpen !== this._prevWantSideOpen) {
      const wasWant = this._prevWantSideOpen;
      this._prevWantSideOpen = wantSideOpen;

      if (wantSideOpen && !wasWant) {
        const curStageH = this._stageEl?.getBoundingClientRect().height ?? 0;
        this._cancelSideSlotTimers();
        this._sideSlotClosing = false;
        const openingFresh = changedProps.has('open') && this.open;
        if (
          !openingFresh &&
          !this._instantSideSlotToggle &&
          isDesktop &&
          this._dialogEl?.open &&
          !this.closing &&
          !this._isFullscreen
        ) {
          if (curStageH > 40) {
            this._stageStartHeight = curStageH;
          }
          const primaryHNow = Math.ceil(this._surfaceEl?.getBoundingClientRect().height ?? 0);
          if (primaryHNow > 40) {
            this._dialogEl.style.setProperty('--m3e-primary-height', `${primaryHNow}px`);
          }
          if (this.archetype !== 'two-pane' && !this._dialogEl.style.getPropertyValue('--m3e-dialog-primary-width')) {
            const w = this._surfaceEl?.getBoundingClientRect().width ?? 0;
            if (w > 120) {
              this._dialogEl.style.setProperty('--m3e-dialog-primary-width', `${Math.round(w)}px`);
            }
          }
          if (this._prefersReducedMotion()) {
            this._sideSlotOpen = true;
          } else {
            this._sideSlotOpen = false;
            this._pendingSideSlotExpand = true;
          }
        } else {
          this._sideSlotOpen = true;
        }
      } else if (!wantSideOpen && wasWant) {
        this._detachSidePaneResizeObserver();
        const curStageH = this._stageEl?.getBoundingClientRect().height ?? 0;
        const primaryH = this._surfaceEl
          ? Math.min(this._maxDesktopHeight(), Math.ceil(this._surfaceEl.getBoundingClientRect().height))
          : 0;
        this._cancelSideSlotTimers();
        this._sideSlotOpen = false;
        if (
          !this._instantSideSlotToggle &&
          isDesktop &&
          this._dialogEl?.open &&
          !this.closing &&
          !this._isFullscreen
        ) {
          if (curStageH > 40 && primaryH > 40 && Math.abs(curStageH - primaryH) > 2) {
            this._animateStageHeight(curStageH, primaryH);
          }
          const ms = this._prefersReducedMotion() ? 0 : 290;
          if (ms === 0) {
            this._sideSlotClosing = false;
            this._dialogEl.style.removeProperty('--m3e-dialog-primary-width');
            this._dialogEl.style.removeProperty('--m3e-primary-height');
          } else {
            this._sideSlotClosing = true;
            this._sideSlotCloseTimer = window.setTimeout(() => {
              this._sideSlotCloseTimer = null;
              this._sideSlotClosing = false;
              this._dialogEl?.style.removeProperty('--m3e-dialog-primary-width');
              this._dialogEl?.style.removeProperty('--m3e-primary-height');
            }, ms);
          }
        } else {
          this._sideSlotClosing = false;
          this._dialogEl?.style.removeProperty('--m3e-dialog-primary-width');
          this._dialogEl?.style.removeProperty('--m3e-primary-height');
        }
      }
    }
  }

  protected updated(changedProps: PropertyValues): void {
    if (this._pendingSideSlotExpand && this._dialogEl?.open && !this.closing) {
      this._pendingSideSlotExpand = false;
      const startH = this._stageStartHeight ?? this._stageEl?.getBoundingClientRect().height ?? 0;
      this._stageStartHeight = null;
      // Force browser paint of width: 0px frame before expanding side-slot -> 360px
      void this._sideSlotEl?.offsetWidth;
      this._sideSlotOpenRaf = requestAnimationFrame(() => {
        this._sideSlotOpenRaf = null;
        if (this._prevWantSideOpen && this._dialogEl?.open && !this.closing) {
          this._sideSlotOpen = true;
          const maxH = this._maxDesktopHeight();
          const primaryH = Math.ceil(this._surfaceEl?.getBoundingClientRect().height ?? 0);
          if (primaryH > 40) {
            this._dialogEl?.style.setProperty('--m3e-primary-height', `${primaryH}px`);
          }
          const sideCap = Math.min(maxH, Math.max(200, window.innerHeight - 64), Math.max(primaryH, 520));
          const sideH = Math.min(sideCap, Math.ceil(this._sideInnerEl?.scrollHeight ?? 0));
          const targetH = Math.min(maxH, Math.max(primaryH, sideH));
          this._lastStageHeight = targetH;
          this._lastAnimatedTargetHeight = targetH;
          if (startH > 40 && targetH > 40 && Math.abs(targetH - startH) > 2) {
            this._animateStageHeight(startH, targetH);
          }
          this._syncSidePaneResizeObserver();
        }
      });
    }

    if (
      changedProps.has('_sideSlotOpen') ||
      changedProps.has('_headerSubOpen') ||
      changedProps.has('hasSidePane') ||
      changedProps.has('unifiedSideMorph') ||
      changedProps.has('fullscreen')
    ) {
      if (this._canObserveSidePaneResize()) {
        this._syncSidePaneResizeObserver();
      } else {
        this._detachSidePaneResizeObserver();
      }
    }

    if (!changedProps.has('open')) return;
    const wasOpen = Boolean(changedProps.get('open'));

    if (this.open && !wasOpen) {
      const startedFs =
        this._isFullscreen ||
        this.mobileFullscreen ||
        this.mobileMode === 'fullscreen' ||
        this._autoPromotedFullscreen;
      this._detents.initForOpen(startedFs);
      this._openNativeDialog();
      this._attachVisualViewport();
      this._attachAutoPromote();
    } else if (!this.open && wasOpen && this._rendered && !this.closing) {
      this._runClose(0);
    }
  }

  private _openNativeDialog(): void {
    const dialog = this._dialogEl;
    const surface = this._surfaceEl;
    if (!dialog) {
      this._rendered = false;
      return;
    }
    try {
      window.getSelection?.()?.removeAllRanges();
    } catch {
      // ignore selection errors
    }
    openModalDialog(dialog, surface, {
      originRect: this.originRect ?? undefined,
      onRequestClose: () => this._requestClose(0),
      onForceReset: () => {
        this.closing = false;
        this._rendered = false;
        this._clearFreeze();
        this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: false, composed: false }));
      },
    });
  }

  private _requestClose(fromY = 0): void {
    if (this.closing) return;
    this._backdropPressStarted = false;
    this.dispatchEvent(
      new CustomEvent<{ fromY: number }>('m3e-close', {
        bubbles: false,
        composed: false,
        detail: { fromY },
      }),
    );
    if (this._rendered) {
      this._runClose(fromY);
    }
  }

  private _runClose(fromY = 0): void {
    if (this.closing) return;
    this.closing = true;
    this._frozenArchetype = this._isFullscreen ? 'fullscreen' : this.archetype;
    this._frozenHasSidePane = this.hasSidePane;
    this._frozenMobileFullscreen =
      !this._userCollapsedToResting &&
      (this.mobileFullscreen ||
        this.mobileMode === 'fullscreen' ||
        (this.mobileMode === 'auto' && this._autoPromotedFullscreen) ||
        this._detentState === 'expanded');
    this._detachVisualViewport();
    this._detachAutoPromote();
    this._detachSidePaneResizeObserver();
    this._detents.cancelAnimation();
    this._cancelSideSlotTimers();
    if (
      this._dialogEl &&
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 768px)').matches &&
      this._dialogEl.open
    ) {
      const rect = this._dialogEl.getBoundingClientRect();
      if (rect.width > 0) {
        this._dialogEl.style.width = `${Math.round(rect.width)}px`;
      }
    }
    closeModalDialog(
      this._dialogEl,
      this._surfaceEl,
      () => {
        this.closing = false;
        this._rendered = false;
        this._clearFreeze();
        this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: false, composed: false }));
      },
      { fromY },
    );
  }

  private _onDialogPointerDown(e: PointerEvent): void {
    this._backdropPressStarted =
      e.target === e.currentTarget && e.composedPath()[0] === e.currentTarget;
  }

  private _onBackdropClick(e: MouseEvent): void {
    const startedOnBackdrop = this._backdropPressStarted;
    this._backdropPressStarted = false;
    if (!startedOnBackdrop) return;
    if (e.target !== e.currentTarget || e.composedPath()[0] !== e.currentTarget) return;
    this._requestClose(0);
  }

  private _onCancel(e: Event): void {
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    if (closeTopSubSheet()) return;
    this._requestClose(0);
  }

  private _onHandlePointerDown(e: PointerEvent): void {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(max-width: 600px)').matches) {
      this._detents.onHandlePointerDown(e, 'handle');
      return;
    }
    if (window.matchMedia('(min-width: 768px)').matches) return;
    startSheetDrag(
      e,
      this._surfaceEl ?? null,
      (dy) => {
        this._requestClose(dy ?? 0);
      },
      { deadZonePx: 6, allowTapDismiss: true },
    );
  }

  private _onHeaderPointerDown(e: PointerEvent): void {
    if (!this.draggable || typeof window === 'undefined') return;
    if (window.matchMedia('(max-width: 600px)').matches) {
      this._detents.onHandlePointerDown(e, 'header');
      return;
    }
    if (window.matchMedia('(min-width: 768px)').matches) return;
    const stopEl = e.currentTarget;
    for (const node of e.composedPath()) {
      if (node === stopEl) break;
      if (
        node instanceof HTMLElement &&
        node.matches('button, a, input, select, textarea, ha-icon-button, [role="button"], [role="switch"]')
      ) {
        return;
      }
    }
    startSheetDrag(
      e,
      this._surfaceEl ?? null,
      (dy) => {
        this._requestClose(dy ?? 0);
      },
      { deadZonePx: 6, allowTapDismiss: false },
    );
  }

  private _onBodyPointerDown(e: PointerEvent): void {
    if (!this.draggable || typeof window === 'undefined') return;
    if (!window.matchMedia('(max-width: 600px)').matches) return;
    this._detents.onBodyPointerDown(e);
  }

  private _onSecondarySlotChange = (e: Event): void => {
    const slot = e.target as HTMLSlotElement;
    this._hasSecondary = slot.assignedElements({ flatten: true }).length > 0;
  };

  private _onHeaderSlotChange = (e: Event): void => {
    const slot = e.target as HTMLSlotElement;
    const elements = slot.assignedElements({ flatten: true });
    let collapsing = false;
    for (const el of elements) {
      const header = (
        el.tagName === 'M3E-POPUP-HEADER'
          ? el
          : el.querySelector?.('m3e-popup-header')
      ) as (HTMLElement & { syncScrollListener?: () => void; isCollapsing?: boolean }) | null;
      if (header) {
        header.syncScrollListener?.();
        if (header.isCollapsing) collapsing = true;
      }
    }
    this._hasCollapsingHeader = collapsing;
  };

  private _onHeaderSubAction = (e: CustomEvent<M3EHeaderSubActionDetail>): void => {
    if (!e.detail?.entityId) return;
    e.preventDefault();
    e.stopPropagation();
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
    if (this.unifiedSideMorph && isDesktop && this._dialogEl?.open && !this.closing) {
      const sameAction =
        this._headerSubOpen &&
        this._headerSubAction?.action === e.detail.action &&
        this._headerSubAction?.entityId === e.detail.entityId;
      if (sameAction) {
        this._closeHeaderSubAction();
        return;
      }
      const nextDetail = { ...e.detail };
      void this.morphDesktopLayout(async () => {
        if (this.hasSidePane) {
          this.dispatchEvent(new CustomEvent('m3e-side-pane-yield', { bubbles: false, composed: false }));
        }
        this._headerSubAction = nextDetail;
        this._headerSubOpen = true;
        this._emitHeaderSubChange(true);
        await Promise.resolve();
      });
      return;
    }
    this._cancelSideSlotTimers();
    this._sideSlotClosing = false;
    this._headerSubAction = { ...e.detail };
    this._headerSubOpen = true;
    this._emitHeaderSubChange(true);
  };

  protected render() {
    const effectiveArchetype =
      this._frozenArchetype ?? (this.fullscreen ? 'fullscreen' : this.archetype);
    const effectiveHasSidePane =
      (this._frozenHasSidePane ?? (this.hasSidePane || this._sideSlotClosing)) ||
      Boolean(this._headerSubAction);
    const effectiveMobileFullscreen =
      this._frozenMobileFullscreen ??
      (!this._userCollapsedToResting &&
        (this.mobileFullscreen ||
          this.mobileMode === 'fullscreen' ||
          (this.mobileMode === 'auto' && this._autoPromotedFullscreen)));
    const dialogClasses = {
      'm3e-dialog': true,
      'is-fullscreen': effectiveArchetype === 'fullscreen',
      'is-wide-2pane': effectiveArchetype === 'two-pane',
      'is-wide-grid': effectiveArchetype === 'wide-grid',
      'is-side-sheet': effectiveArchetype === 'side-sheet',
      'has-side-pane': effectiveHasSidePane,
      'keep-2pane-with-side': this.keepTwoPaneWithSide,
      'is-mobile-fullscreen': effectiveMobileFullscreen,
      'is-sheet-mode':
        (this.mobileMode === 'sheet' || this._userCollapsedToResting) && !effectiveMobileFullscreen,
      'is-detent-resting-capped': this._userCollapsedToResting && !effectiveMobileFullscreen,
      'is-closing': this.closing,
    };

    const isTwoPane = effectiveArchetype === 'two-pane' && this._hasSecondary;

    return html`
      <dialog
        class=${classMap(dialogClasses)}
        @pointerdown=${(e: PointerEvent) => this._onDialogPointerDown(e)}
        @pointercancel=${() => {
          this._backdropPressStarted = false;
        }}
        @click=${(e: MouseEvent) => this._onBackdropClick(e)}
        @cancel=${(e: Event) => this._onCancel(e)}
        @touchstart=${(e: TouchEvent) => resetDialogTouch(this._dialogEl, e)}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
        @touchend=${() => resetDialogTouch(this._dialogEl)}
        @touchcancel=${() => resetDialogTouch(this._dialogEl)}
        @hass-more-info=${() => {
          if (this.open) this._requestClose();
        }}
        @m3e-header-sub-action=${this._onHeaderSubAction}
      >
        ${this._rendered
          ? html`
              <div class="m3e-dialog-backdrop" aria-hidden="true"></div>
              <div class="m3e-dialog-stage">
                <div class="m3e-dialog-surface ${this._hasCollapsingHeader ? 'has-collapsing-header' : ''} ${this.draggable ? 'is-draggable' : ''} ${this.closing ? 'is-closing' : ''}">
                  ${this.draggable
                    ? html`
                        <div
                          class="m3e-sheet-handle-zone"
                          role="button"
                          tabindex="0"
                          aria-label="Toggle sheet size"
                          aria-expanded=${String(this._detentState === 'expanded')}
                          @pointerdown=${(e: PointerEvent) => this._onHandlePointerDown(e)}
                          @touchstart=${(e: TouchEvent) => {
                            if (this.draggable) this._detents.onHandleTouchStart(e, 'handle');
                          }}
                          @keydown=${(e: KeyboardEvent) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              this._detents.toggleDetent();
                            }
                          }}
                        >
                          <div class="m3e-sheet-handle" aria-hidden="true"></div>
                        </div>
                      `
                    : nothing}
                  <div
                    class="m3e-dialog-header-slot ${this._hasCollapsingHeader ? 'is-collapsing-header' : ''}"
                    @pointerdown=${(e: PointerEvent) => this._onHeaderPointerDown(e)}
                    @touchstart=${(e: TouchEvent) => {
                      if (this.draggable) this._detents.onHandleTouchStart(e, 'header');
                    }}
                  >
                    <slot name="header" @slotchange=${this._onHeaderSlotChange}></slot>
                  </div>
                  <div
                    class="m3e-dialog-body ${isTwoPane && this._hasSecondary ? 'is-two-pane' : ''} ${this.splitScroll ? 'is-split-scroll' : ''}"
                    @pointerdown=${(e: PointerEvent) => this._onBodyPointerDown(e)}
                    @touchstart=${(e: TouchEvent) => {
                      if (this.draggable) this._detents.onBodyTouchStart(e);
                    }}
                  >
                    <div class="m3e-dialog-primary">
                      <slot name="primary"></slot>
                      <slot></slot>
                    </div>
                    <div class="m3e-dialog-secondary ${this._hasSecondary ? '' : 'is-empty'}">
                      <slot name="secondary" @slotchange=${this._onSecondarySlotChange}></slot>
                    </div>
                  </div>
                </div>
                <div
                  class="m3e-dialog-side-slot"
                  ?data-side-open=${this._sideSlotOpen}
                  ?data-side-collapsed=${!this._sideSlotOpen && !this._sideSlotClosing && !this._pendingSideSlotExpand}
                >
                  <div class="m3e-dialog-side-inner">
                    <slot name="side-pane" @slotchange=${this._onSidePaneSlotChange}></slot>
                    ${this._headerSubAction
                      ? html`
                          <m3e-header-action-sheet
                            .open=${this._headerSubOpen}
                            .actionDetail=${this._headerSubAction}
                            @m3e-close=${() => {
                              this._closeHeaderSubAction();
                            }}
                            @m3e-sub-closed=${() => {
                              // Only unmount if user did not already reopen another/same header sub-action
                              if (!this._headerSubOpen) {
                                this._headerSubAction = null;
                                this._emitHeaderSubChange(false);
                              }
                            }}
                          ></m3e-header-action-sheet>
                        `
                      : nothing}
                  </div>
                </div>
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
      :host {
        display: contents;
      }

      dialog.m3e-dialog:not([open]) {
        display: none !important;
      }

      dialog.m3e-dialog::backdrop {
        background: transparent;
      }

      .m3e-dialog-backdrop {
        position: fixed;
        inset: 0;
        z-index: 0;
        pointer-events: none;
        background: color-mix(in srgb, var(--md-sys-color-scrim, #000000) 52%, transparent);
      }

      dialog.m3e-dialog.is-fullscreen .m3e-dialog-backdrop {
        display: none;
      }

      .m3e-dialog-stage {
        position: relative;
        z-index: 1;
        display: contents;
      }

      .m3e-dialog-side-slot,
      .m3e-dialog-side-inner {
        display: contents;
      }

      .m3e-dialog-surface {
        position: relative;
        z-index: 1;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
      }

      ::slotted(input),
      ::slotted(textarea),
      input,
      textarea {
        user-select: text;
        -webkit-user-select: text;
      }

      .m3e-sheet-handle-zone {
        position: relative;
        z-index: 3;
        flex: 0 0 auto;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        width: 100%;
        height: var(--m3e-sheet-handle-clearance);
        min-height: var(--m3e-sheet-handle-clearance);
        padding: 0;
        touch-action: none;
        cursor: grab;
        outline: none;
        -webkit-tap-highlight-color: transparent;
      }

      .m3e-sheet-handle-zone:focus {
        outline: none;
      }

      .m3e-sheet-handle-zone:focus-visible .m3e-sheet-handle {
        outline: 2px solid var(--md-sys-color-primary, #a8c7fa);
        outline-offset: 3px;
      }

      .m3e-sheet-handle-zone::after {
        content: '';
        position: absolute;
        left: 0;
        right: 0;
        top: -12px;
        bottom: -16px;
        touch-action: none;
      }

      .m3e-sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 9999px;
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface-variant, #c4c6d0) 42%,
          transparent
        );
      }

      .m3e-dialog-header-slot {
        flex: 0 0 auto;
        min-width: 0;
      }

      .m3e-dialog-header-slot.is-collapsing-header {
        display: contents;
      }

      .m3e-dialog-surface:not(.has-collapsing-header) {
        overflow: hidden;
      }

      .m3e-dialog-body {
        display: flex;
        flex-direction: column;
        gap: 20px;
        flex: 1 1 auto;
        min-height: 0;
        min-width: 0;
        margin-inline: calc(-1 * var(--m3e-sheet-pad-x, 20px));
        padding-inline: var(--m3e-sheet-pad-x, 20px);
        --_m3e-bleed-x: var(--m3e-sheet-pad-x, 20px);
        justify-content: flex-start;
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior: contain;
        touch-action: pan-y;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
      }

      .m3e-dialog-body::-webkit-scrollbar {
        display: none;
      }

      .m3e-dialog-surface.has-collapsing-header .m3e-dialog-body {
        flex: 1 0 auto;
        overflow: visible;
      }

      .m3e-dialog-primary {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
        overflow: visible;
      }

      .m3e-dialog-secondary {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
        overflow: visible;
      }

      .m3e-dialog-secondary.is-empty {
        display: none;
      }

      @media (max-width: 767px) {
        dialog.m3e-dialog .m3e-dialog-surface {
          box-shadow: none;
        }

        dialog.m3e-dialog .m3e-dialog-surface:not(.has-collapsing-header) {
          padding-bottom: 0;
          gap: 0;
        }

        dialog.m3e-dialog:not(.is-fullscreen):not(.is-fullscreen-sheet):not([data-fullscreen-sheet]):not(.is-mobile-fullscreen) .m3e-dialog-surface.is-draggable {
          padding-top: var(--m3e-sheet-safe-pad, 0px);
        }

        dialog.m3e-dialog .m3e-dialog-surface.is-draggable .m3e-dialog-header-slot {
          margin-top: var(--m3e-close-inset);
        }

        dialog.m3e-dialog .m3e-dialog-surface.is-draggable .m3e-dialog-header-slot:not(.is-collapsing-header) {
          touch-action: none;
          cursor: grab;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface:not(.is-draggable),
        dialog.m3e-dialog[open].is-fullscreen-sheet .m3e-dialog-surface:not(.is-draggable),
        dialog.m3e-dialog[open][data-fullscreen-sheet] .m3e-dialog-surface:not(.is-draggable),
        dialog.m3e-dialog[open].is-mobile-fullscreen .m3e-dialog-surface:not(.is-draggable) {
          --m3e-header-bleed-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
          padding-top: calc(var(--m3e-safe-top) + var(--m3e-close-inset));
        }

        dialog.m3e-dialog[open].is-mobile-fullscreen .m3e-dialog-surface:not(.is-draggable) {
          height: var(--m3e-vv-height, 100dvh);
          max-height: var(--m3e-vv-height, 100dvh);
          border-radius: 0;
          clip-path: none;
        }

        dialog.m3e-dialog .m3e-dialog-surface:not(.has-collapsing-header) .m3e-dialog-header-slot {
          margin-bottom: 12px;
        }

        dialog.m3e-dialog .m3e-dialog-surface:not(.has-collapsing-header) .m3e-dialog-body {
          padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
        }
      }

      @media (max-width: 600px) {
        dialog.m3e-dialog[open]:has(.is-detent-active) {
          max-height: none !important;
        }

        dialog.m3e-dialog[open]:has(.is-detent-expanded:not(.is-detent-active)),
        dialog.m3e-dialog[open].is-fullscreen,
        dialog.m3e-dialog[open].is-mobile-fullscreen {
          max-height: var(--m3e-vv-height, 100dvh) !important;
        }

        dialog.m3e-dialog[open] .m3e-dialog-surface:not(.has-collapsing-header) {
          overflow: hidden;
        }

        dialog.m3e-dialog[open] .m3e-dialog-surface[data-dragging="true"] {
          transition: none !important;
        }

        /* Resting cap ONLY when not dragging/animating/expanded */
        dialog.m3e-dialog[open].is-sheet-mode .m3e-dialog-surface:not(.is-detent-active):not(.is-detent-expanded),
        dialog.m3e-dialog[open].is-detent-resting-capped .m3e-dialog-surface:not(.is-detent-active):not(.is-detent-expanded) {
          max-height: min(78dvh, calc(100dvh - var(--m3e-safe-top, 0px) - 56px));
        }

        dialog.m3e-dialog[open] .m3e-dialog-surface.is-draggable,
        dialog.m3e-dialog[open].is-fullscreen-sheet .m3e-dialog-surface.is-draggable,
        dialog.m3e-dialog[open][data-fullscreen-sheet] .m3e-dialog-surface.is-draggable {
          clip-path: none;
          border-top-left-radius: calc(var(--m3e-sheet-radius, 28px) * (1 - var(--m3e-sheet-corner-p, 0)));
          border-top-right-radius: calc(var(--m3e-sheet-radius, 28px) * (1 - var(--m3e-sheet-corner-p, 0)));
          --m3e-header-bleed-top: var(--m3e-sheet-safe-pad, 0px);
          padding-top: var(--m3e-sheet-safe-pad, 0px);
        }

        dialog.m3e-dialog[open] .m3e-dialog-surface.is-detent-active {
          clip-path: none;
          max-height: none !important;
        }

        dialog.m3e-dialog[open] .m3e-dialog-surface.is-detent-expanded:not(.is-detent-active) {
          clip-path: none;
          height: var(--m3e-vv-height, 100dvh);
          max-height: var(--m3e-vv-height, 100dvh) !important;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface:not(.has-collapsing-header) .m3e-dialog-body,
        dialog.m3e-dialog[open].is-mobile-fullscreen .m3e-dialog-surface:not(.has-collapsing-header) .m3e-dialog-body,
        dialog.m3e-dialog[open].is-fullscreen-sheet .m3e-dialog-surface:not(.has-collapsing-header) .m3e-dialog-body,
        dialog.m3e-dialog[open][data-fullscreen-sheet] .m3e-dialog-surface:not(.has-collapsing-header) .m3e-dialog-body,
        dialog.m3e-dialog[open] .m3e-dialog-surface.is-detent-active:not(.has-collapsing-header) .m3e-dialog-body,
        dialog.m3e-dialog[open] .m3e-dialog-surface.is-detent-expanded:not(.has-collapsing-header) .m3e-dialog-body {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
        }
      }

      @media (max-width: 839px) and (min-height: 600px) {
        dialog.m3e-dialog .m3e-dialog-surface:not(.has-collapsing-header) .m3e-dialog-body.is-split-scroll {
          overflow: hidden;
          padding-bottom: 0;
          gap: 16px;
        }

        dialog.m3e-dialog .m3e-dialog-body.is-split-scroll .m3e-dialog-primary {
          flex: 0 0 auto;
        }

        dialog.m3e-dialog .m3e-dialog-body.is-split-scroll .m3e-dialog-secondary {
          flex: 1 1 auto;
          min-height: 0;
          margin-inline: calc(-1 * var(--m3e-sheet-pad-x, 16px));
          padding-inline: var(--m3e-sheet-pad-x, 16px);
          --_m3e-bleed-x: var(--m3e-sheet-pad-x, 16px);
          overflow-y: auto;
          overflow-x: hidden;
          overscroll-behavior: contain;
          touch-action: pan-y;
          scrollbar-width: none;
          padding-bottom: calc(20px + env(safe-area-inset-bottom, 0px));
        }

        dialog.m3e-dialog .m3e-dialog-body.is-split-scroll .m3e-dialog-secondary::-webkit-scrollbar {
          display: none;
        }
      }

      @media (min-width: 768px) {
        dialog.m3e-dialog[open]:not(.is-fullscreen):not(.is-side-sheet),
        dialog.m3e-dialog[open].has-side-pane:not(.is-fullscreen):not(.is-side-sheet) {
          width: fit-content;
          max-width: calc(100vw - 48px);
          max-height: min(86dvh, 740px, calc(100vh - 48px));
          background: transparent;
          border-radius: var(--md-sys-shape-corner-dialog, 32px);
          box-shadow: none;
          overflow: visible;
        }

        dialog.m3e-dialog[open] .m3e-dialog-stage[data-morph-measure] .m3e-dialog-side-slot {
          transition: none !important;
        }

        dialog.m3e-dialog[open] .m3e-dialog-stage[data-morphing="close-side"] {
          align-items: stretch;
          justify-content: center;
          overflow: hidden;
        }

        dialog.m3e-dialog[open] .m3e-dialog-stage[data-morphing="close-side"] .m3e-dialog-surface {
          align-self: stretch;
          height: 100%;
        }

        dialog.m3e-dialog[open] .m3e-dialog-stage[data-morphing="close-side"] .m3e-dialog-body {
          justify-content: center;
        }

        dialog.m3e-dialog[open].is-side-sheet:not(.is-fullscreen) {
          width: fit-content;
          max-width: calc(100vw - 48px);
          overflow: hidden;
        }

        dialog.m3e-dialog[open] .m3e-dialog-stage {
          display: flex;
          flex-direction: row;
          align-items: stretch;
          flex: 0 0 auto;
          width: auto;
          min-width: 0;
          max-height: min(86dvh, 740px, calc(100vh - 48px));
          background: var(--md-sys-color-surface, #131316);
          border-radius: var(--md-sys-shape-corner-dialog, 32px);
          box-shadow: var(
            --m3e-dialog-elevation,
            0 8px 24px -4px rgba(0, 0, 0, 0.16),
            0 2px 8px rgba(0, 0, 0, 0.08)
          );
          overflow: hidden;
        }

        @media (prefers-color-scheme: light) {
          dialog.m3e-dialog[open] .m3e-dialog-stage {
            --m3e-dialog-elevation: 0 8px 24px -4px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.06);
          }
        }

        dialog.m3e-dialog[open].is-fullscreen {
          position: fixed;
          inset: 0;
          margin: 0;
          padding: 0;
          border: 0;
          width: 100vw;
          height: 100vh;
          height: 100dvh;
          max-width: none;
          max-height: none;
          border-radius: 0;
          background: transparent;
          box-shadow: none;
          display: flex;
          flex-direction: column;
          align-items: stretch;
          justify-content: stretch;
          overflow: hidden;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-stage {
          flex: 1 1 auto;
          align-items: stretch;
          width: 100%;
          height: 100%;
          max-width: none;
          max-height: none;
          min-height: 0;
          border-radius: 0;
          box-shadow: none;
          overflow: hidden;
        }

        dialog.m3e-dialog[open] .m3e-dialog-surface {
          flex: 0 0 auto;
          flex-shrink: 0;
          align-self: flex-start;
          max-height: min(86dvh, 740px, calc(100vh - 48px));
          border-radius: inherit;
          overflow: hidden;
          box-shadow: none;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface {
          flex: 1 1 auto;
          align-self: stretch;
          width: 100%;
          height: 100%;
          max-width: none;
          max-height: none;
          min-height: 0;
          box-sizing: border-box;
          border-radius: 0;
          clip-path: none;
          box-shadow: none;
          display: flex;
          flex-direction: column;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface:not(.has-collapsing-header) {
          overflow: hidden;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface.has-collapsing-header {
          overflow-y: auto;
          overflow-x: hidden;
          overscroll-behavior: contain;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface:not(.has-collapsing-header) > .m3e-dialog-body {
          flex: 1 1 auto;
          min-height: 0;
          width: 100%;
          max-width: none;
          overflow-y: auto;
          overscroll-behavior: contain;
        }

        dialog.m3e-dialog[open].is-fullscreen .m3e-dialog-surface.has-collapsing-header > .m3e-dialog-body {
          flex: 1 0 auto;
          width: 100%;
          max-width: none;
          overflow: visible;
        }

        dialog.m3e-dialog[open]:not(.is-fullscreen):not(.is-wide-2pane):not(.is-wide-grid) .m3e-dialog-surface {
          width: var(--m3e-dialog-primary-width, min(var(--m3e-dialog-max-width, 440px), calc(100vw - 48px)));
        }

        dialog.m3e-dialog[open].is-wide-2pane:not(.is-fullscreen):not(.has-side-pane) .m3e-dialog-surface,
        dialog.m3e-dialog[open].is-wide-2pane.keep-2pane-with-side:not(.is-fullscreen) .m3e-dialog-surface {
          width: min(var(--m3e-dialog-wide-width, 780px), calc(100vw - 48px));
        }

        dialog.m3e-dialog[open].is-wide-2pane.keep-2pane-with-side.has-side-pane:not(.is-fullscreen) .m3e-dialog-surface {
          width: min(var(--m3e-dialog-wide-width, 720px), calc(100vw - var(--m3e-side-pane-width, 360px) - 48px));
        }

        dialog.m3e-dialog[open].is-wide-grid:not(.is-fullscreen) .m3e-dialog-surface {
          width: min(var(--m3e-dialog-max-width, 680px), calc(100vw - 48px));
        }

        dialog.m3e-dialog[open] .m3e-dialog-side-slot {
          display: flex;
          flex-direction: column;
          flex: 0 0 auto;
          align-self: stretch;
          width: 0px;
          min-width: 0;
          max-height: var(--m3e-side-pane-max-height, min(max(var(--m3e-primary-height, 0px), 520px), calc(100dvh - 64px)));
          overflow: hidden;
          opacity: 0;
          pointer-events: none;
          border-left: 0;
          box-sizing: border-box;
          transition:
            width 280ms cubic-bezier(0.2, 0, 0, 1),
            opacity 180ms cubic-bezier(0.2, 0, 0, 1);
        }

        dialog.m3e-dialog[open] .m3e-dialog-side-slot[data-side-collapsed] {
          height: 0;
          max-height: 0;
          overflow: hidden;
        }

        dialog.m3e-dialog[open] .m3e-dialog-side-slot[data-side-open] {
          width: var(--m3e-side-pane-width, 360px);
          opacity: 1;
          pointer-events: auto;
          border-left: 0;
        }

        dialog.m3e-dialog[open] .m3e-dialog-side-inner {
          display: flex;
          flex-direction: column;
          flex: 1 1 auto;
          width: var(--m3e-side-pane-width, 360px);
          min-width: var(--m3e-side-pane-width, 360px);
          height: 100%;
          max-height: inherit;
          min-height: 0;
          overflow: hidden;
          box-sizing: border-box;
        }

        @media (prefers-reduced-motion: reduce) {
          dialog.m3e-dialog[open] .m3e-dialog-stage,
          dialog.m3e-dialog[open] .m3e-dialog-side-slot {
            transition: none;
          }
        }

        .m3e-sheet-handle-zone,
        .m3e-sheet-handle {
          display: none !important;
        }
      }

      @media (min-width: 840px) {
        .m3e-dialog-body.is-two-pane {
          display: grid;
          grid-template-columns: var(--m3e-pane-cols, minmax(0, 1fr) minmax(0, 1fr));
          gap: var(--m3e-pane-gap, 28px);
          align-items: start;
        }

        .m3e-dialog-secondary {
          margin-top: 0;
        }

        dialog.m3e-dialog[open].is-wide-2pane.has-side-pane:not(.keep-2pane-with-side) .m3e-dialog-body.is-two-pane {
          grid-template-columns: 1fr;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-dialog': M3EDialog;
  }
}
