import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type { HomeAssistant } from '../types/home-assistant';
import type {
  M3ECardInternalAction,
  M3EHeaderActionConfig,
  M3EHeaderFormat,
  M3EPopupHeaderConfig,
} from '../types/popup-header';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';
import { onM3ESwitchPointerDown } from '../utils/m3e-switch-drag';
import { executeHeaderAction, isHeaderActionActive } from '../utils/ha-action';
import { resolveDefaultHeaderButtons } from '../utils/header-defaults';
import { resolveEntityName, resolveStateContent } from '../utils/entity-display';

const COLLAPSE_DISTANCE = 88;
const HOLD_DELAY_MS = 500;

@customElement('m3e-popup-header')
export class M3EPopupHeader extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public config?: M3EPopupHeaderConfig;
  @property({ type: Boolean }) public fullscreen = false;
  @property({ type: String }) public defaultTitle = '';
  @property({ type: String }) public defaultSubtitle = '';
  @property({ attribute: false }) public defaultActions: M3EHeaderActionConfig[] = [];
  @property({ type: String }) public entityId?: string;
  @property({ type: Boolean }) public preview = false;
  @property({ type: Boolean }) public hideClose = false;
  @property({ type: Boolean }) public hideDefaultPower = false;
  @property({ type: Boolean, attribute: 'over-media' }) public overMedia = false;

  @state() private _renderedTitleTemplate = '';
  @state() private _renderedSubtitleTemplate = '';

  @query('.m3e-ph-sticky-bar') private _stickyBarEl?: HTMLElement;
  @query('.m3e-ph-compact-title') private _compactTitleEl?: HTMLElement;
  @query('.m3e-ph-large-block') private _largeBlockEl?: HTMLElement;

  private _scrollEl: HTMLElement | null = null;
  private _scrollRaf: number | null = null;
  private _holdTimer: number | null = null;
  private _holdFired = false;
  private _unsubTitleTpl: (() => void) | null = null;
  private _unsubSubtitleTpl: (() => void) | null = null;
  private _subTitleTplStr = '';
  private _subSubtitleTplStr = '';
  private _frozenTitle = '';
  private _frozenSubtitle = '';

  private _isDialogClosing(): boolean {
    let node: Node | null = this;
    while (node) {
      if (node instanceof HTMLElement) {
        if (
          (node.tagName === 'M3E-DIALOG' &&
            (node.hasAttribute('closing') || (node as { closing?: boolean }).closing === true)) ||
          (node.tagName === 'DIALOG' && node.classList.contains('is-closing'))
        ) {
          return true;
        }
      }
      const parent: Node | null = node.parentNode;
      if (parent) {
        node = parent;
      } else if (node instanceof ShadowRoot) {
        node = node.host;
      } else {
        break;
      }
    }
    return false;
  }

  private get _effectiveFormat(): M3EHeaderFormat {
    if (!this.fullscreen) return 'small';
    const raw = this.config?.format;
    if (raw === 'large' || raw === 'fullscreen_tonal') return raw;
    return 'small';
  }

  private get _resolvedTitleMode() {
    const cfg = this.config;
    if (cfg?.title_mode) return cfg.title_mode;
    if (cfg?.title_template?.trim()) return 'template';
    if (cfg?.title_attribute?.trim()) return 'attribute';
    if (cfg?.title !== undefined) return 'entity_name';
    return 'auto';
  }

  private get _resolvedSubtitleMode() {
    const cfg = this.config;
    if (cfg?.subtitle_mode) return cfg.subtitle_mode;
    if (cfg?.subtitle_template?.trim()) return 'template';
    if (cfg?.subtitle_attribute?.trim()) return 'attribute';
    if (cfg?.subtitle_state_content) return 'state_content';
    if (cfg?.subtitle?.trim()) return 'text';
    return 'auto';
  }

  private _readAttribute(targetEntityId: string | undefined, attr: string | undefined): string {
    if (!targetEntityId || !attr || !this.hass) return '';
    const entity = this.hass.states[targetEntityId];
    if (!entity) return '';
    const raw = entity.attributes[attr];
    if (raw === undefined || raw === null || raw === '') return '';
    if (typeof this.hass.formatEntityAttributeValue === 'function') {
      try {
        const formatted = this.hass.formatEntityAttributeValue(entity, attr);
        if (formatted && formatted.trim()) return formatted.trim();
      } catch {
        // Fallback to raw string
      }
    }
    return String(raw).trim();
  }

  private get _resolvedTitle(): string {
    const cfg = this.config;
    const mode = this._resolvedTitleMode;
    if (mode === 'template') {
      return this._renderedTitleTemplate || this.defaultTitle || '';
    }
    if (mode === 'attribute') {
      const targetId = cfg?.title_entity || this.entityId;
      return this._readAttribute(targetId, cfg?.title_attribute?.trim()) || this.defaultTitle || '';
    }
    if (mode === 'entity_name') {
      const targetId = cfg?.title_entity || this.entityId;
      const entity = targetId ? this.hass?.states[targetId] : undefined;
      return resolveEntityName(this.hass, entity, cfg?.title, this.defaultTitle || '');
    }
    return this.defaultTitle || '';
  }

  private get _resolvedSubtitle(): string {
    const cfg = this.config;
    if (cfg?.hide_subtitle) return '';
    const mode = this._resolvedSubtitleMode;
    if (mode === 'template') {
      return this._renderedSubtitleTemplate || this.defaultSubtitle || '';
    }
    if (mode === 'attribute') {
      const targetId = cfg?.subtitle_entity || this.entityId;
      return (
        this._readAttribute(targetId, cfg?.subtitle_attribute?.trim()) || this.defaultSubtitle || ''
      );
    }
    if (mode === 'state_content') {
      const targetId = cfg?.subtitle_entity || this.entityId;
      const entity = targetId ? this.hass?.states[targetId] : undefined;
      return (
        resolveStateContent(this.hass, entity, cfg?.subtitle_state_content) ||
        this.defaultSubtitle ||
        ''
      );
    }
    if (mode === 'text') {
      return cfg?.subtitle?.trim() || this.defaultSubtitle || '';
    }
    return this.defaultSubtitle || '';
  }

  private _syncTemplateSubscriptions(): void {
    const sub = this.hass?.connection?.subscribeMessage;
    const wantTitle =
      this._resolvedTitleMode === 'template' ? this.config?.title_template?.trim() ?? '' : '';
    const wantSubtitle =
      !this.config?.hide_subtitle && this._resolvedSubtitleMode === 'template'
        ? this.config?.subtitle_template?.trim() ?? ''
        : '';

    if (wantTitle !== this._subTitleTplStr) {
      this._unsubTitleTpl?.();
      this._unsubTitleTpl = null;
      this._subTitleTplStr = wantTitle;
      this._renderedTitleTemplate = '';
      if (wantTitle && typeof sub === 'function') {
        void sub(
          (msg: { result?: unknown }) => {
            if (this._subTitleTplStr !== wantTitle) return;
            this._renderedTitleTemplate =
              msg?.result !== undefined && msg?.result !== null ? String(msg.result).trim() : '';
          },
          { type: 'render_template', template: wantTitle },
        )
          .then((unsub) => {
            if (this._subTitleTplStr !== wantTitle) {
              unsub();
            } else {
              this._unsubTitleTpl = unsub;
            }
          })
          .catch(() => {
            if (this._subTitleTplStr === wantTitle) this._renderedTitleTemplate = '';
          });
      }
    }

    if (wantSubtitle !== this._subSubtitleTplStr) {
      this._unsubSubtitleTpl?.();
      this._unsubSubtitleTpl = null;
      this._subSubtitleTplStr = wantSubtitle;
      this._renderedSubtitleTemplate = '';
      if (wantSubtitle && typeof sub === 'function') {
        void sub(
          (msg: { result?: unknown }) => {
            if (this._subSubtitleTplStr !== wantSubtitle) return;
            this._renderedSubtitleTemplate =
              msg?.result !== undefined && msg?.result !== null ? String(msg.result).trim() : '';
          },
          { type: 'render_template', template: wantSubtitle },
        )
          .then((unsub) => {
            if (this._subSubtitleTplStr !== wantSubtitle) {
              unsub();
            } else {
              this._unsubSubtitleTpl = unsub;
            }
          })
          .catch(() => {
            if (this._subSubtitleTplStr === wantSubtitle) this._renderedSubtitleTemplate = '';
          });
      }
    }
  }

  private _detachTemplateSubscriptions(): void {
    this._unsubTitleTpl?.();
    this._unsubTitleTpl = null;
    this._subTitleTplStr = '';
    this._unsubSubtitleTpl?.();
    this._unsubSubtitleTpl = null;
    this._subSubtitleTplStr = '';
  }

  private get _resolvedActions(): M3EHeaderActionConfig[] {
    const explicit = this.config?.actions ?? this.config?.buttons;
    if (explicit !== undefined) return explicit;
    return resolveDefaultHeaderButtons(this.hass, this.entityId, this.defaultActions, {
      hidePower: this.hideDefaultPower,
    });
  }

  private _isIt(): boolean {
    return String(this.hass?.language ?? '').toLowerCase().startsWith('it');
  }

  public override connectedCallback(): void {
    super.connectedCallback();
    this._syncScrollListener();
    this._syncTemplateSubscriptions();
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._detachScrollListener();
    this._detachTemplateSubscriptions();
    this._clearHoldTimer();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('config') || changed.has('fullscreen') || changed.has('preview')) {
      this._syncScrollListener();
    }
    if (changed.has('config') || changed.has('hass')) {
      this._syncTemplateSubscriptions();
    }
  }

  public get isCollapsing(): boolean {
    return this._effectiveFormat !== 'small';
  }

  public syncScrollListener(): void {
    this._syncScrollListener();
  }

  private _findScrollContainer(): HTMLElement | null {
    let node: Node | null = this;
    while (node) {
      if (node instanceof HTMLElement) {
        if (
          node.classList.contains('m3e-dialog-surface') ||
          node.classList.contains('dialog-surface')
        ) {
          return node;
        }
        if (node.assignedSlot) {
          node = node.assignedSlot;
          continue;
        }
      }
      if (node instanceof ShadowRoot) {
        node = node.host;
      } else {
        node = node.parentNode;
      }
    }
    return null;
  }

  private _syncScrollListener(): void {
    const fmt = this._effectiveFormat;
    if (fmt === 'small' || this.preview) {
      this._detachScrollListener();
      return;
    }
    const target = this._findScrollContainer();
    if (target === this._scrollEl) {
      this._applyCollapseProgress();
      return;
    }
    this._detachScrollListener();
    if (target) {
      this._scrollEl = target;
      target.addEventListener('scroll', this._onScroll, { passive: true });
      this._applyCollapseProgress();
    }
  }

  private _detachScrollListener(): void {
    if (this._scrollEl) {
      this._scrollEl.removeEventListener('scroll', this._onScroll);
      this._scrollEl = null;
    }
    if (this._scrollRaf !== null) {
      window.cancelAnimationFrame(this._scrollRaf);
      this._scrollRaf = null;
    }
  }

  private _onScroll = (): void => {
    if (this._scrollRaf !== null) return;
    this._scrollRaf = window.requestAnimationFrame(() => {
      this._scrollRaf = null;
      this._applyCollapseProgress();
    });
  };

  private _applyCollapseProgress(): void {
    const fmt = this._effectiveFormat;
    if (fmt === 'small') return;
    const scrollTop = this._scrollEl?.scrollTop ?? 0;
    const p = Math.max(0, Math.min(1, scrollTop / COLLAPSE_DISTANCE));
    const barT = Math.max(0, Math.min(1, p / 0.55));
    const largeOpacity = 1 - barT;
    const t = Math.max(0, Math.min(1, (p - 0.55) / 0.45));

    if (this._largeBlockEl) {
      this._largeBlockEl.style.opacity = largeOpacity.toFixed(3);
    }
    if (this._compactTitleEl) {
      this._compactTitleEl.style.opacity = t.toFixed(3);
      this._compactTitleEl.style.transform = `translateY(${((1 - t) * 4).toFixed(2)}px)`;
      this._compactTitleEl.style.pointerEvents = t > 0.05 ? 'auto' : 'none';
    }
    if (this._stickyBarEl) {
      this._stickyBarEl.style.background =
        barT <= 0.001
          ? 'var(--md-sys-color-surface, #131316)'
          : `color-mix(in srgb, var(--md-sys-color-surface-container, #1e1f23) ${(barT * 100).toFixed(1)}%, var(--md-sys-color-surface, #131316))`;
    }
  }

  private _clearHoldTimer(): void {
    if (this._holdTimer !== null) {
      window.clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  private _emitClose(): void {
    if (this.preview) return;
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _hasExecutableAction(
    raw?: Record<string, unknown> | M3ECardInternalAction,
  ): boolean {
    if (!raw || typeof raw !== 'object') return false;
    const type = (raw as Record<string, unknown>).action;
    return typeof type === 'string' && type !== 'none';
  }

  private _onActionPointerDown(action: M3EHeaderActionConfig, e: PointerEvent): void {
    m3ePress(e);
    this._holdFired = false;
    this._clearHoldTimer();
    if (this.preview || !this._hasExecutableAction(action.hold_action)) return;
    this._holdTimer = window.setTimeout(() => {
      this._holdTimer = null;
      this._holdFired = true;
      const holdAct =
        action.hold_action && action.hold_history_style && !('history_style' in action.hold_action)
          ? { ...action.hold_action, history_style: action.hold_history_style }
          : action.hold_action;
      executeHeaderAction(this, this.hass, holdAct, this.entityId);
    }, HOLD_DELAY_MS);
  }

  private _onActionPointerEnd = (): void => {
    this._clearHoldTimer();
  };

  private _onActionClick(action: M3EHeaderActionConfig): void {
    if (this._holdFired) {
      this._holdFired = false;
      return;
    }
    if (this.preview) return;
    if (action.shape === 'power' || action.shape === 'power_circle') {
      triggerHaptic('medium');
    }
    const tapAct =
      action.tap_action && action.history_style && !('history_style' in action.tap_action)
        ? { ...action.tap_action, history_style: action.history_style }
        : action.tap_action;
    executeHeaderAction(this, this.hass, tapAct, this.entityId);
  }

  private _renderAction(action: M3EHeaderActionConfig) {
    const shape = action.shape ?? 'icon_transparent';
    const active = isHeaderActionActive(this.hass, action, this.entityId);
    const label = action.label?.trim() || '';
    const ariaLabel = action.aria_label?.trim() || label || (this._isIt() ? 'Azione' : 'Action');
    const icon = action.icon?.trim() || '';

    const commonDown = (e: PointerEvent) => this._onActionPointerDown(action, e);
    const commonClick = () => this._onActionClick(action);

    if (shape === 'switch') {
      return html`
        <button
          type="button"
          class="m3e-switch ${icon ? 'has-icon' : ''} ${active ? 'is-on' : ''}"
          role="switch"
          aria-checked=${String(active)}
          aria-label=${ariaLabel}
          @pointerdown=${(e: PointerEvent) => {
            onM3ESwitchPointerDown(e, active, () => this._onActionClick(action));
          }}
          @click=${commonClick}
        >
          <span class="m3e-switch-thumb" aria-hidden="true">
            ${icon ? html`<ha-icon .icon=${icon}></ha-icon>` : nothing}
          </span>
        </button>
      `;
    }

    if (shape === 'pill_text') {
      return html`
        <button
          type="button"
          class="m3e-ph-btn shape-pill-text ${active ? 'is-active' : ''}"
          aria-label=${ariaLabel}
          @pointerdown=${commonDown}
          @pointerup=${this._onActionPointerEnd}
          @pointerleave=${this._onActionPointerEnd}
          @pointercancel=${this._onActionPointerEnd}
          @click=${commonClick}
        >
          <span class="m3e-ph-label">${label || ariaLabel}</span>
        </button>
      `;
    }

    if (shape === 'extended_pill') {
      return html`
        <button
          type="button"
          class="m3e-ph-btn shape-extended-pill ${active ? 'is-active' : ''}"
          aria-label=${ariaLabel}
          @pointerdown=${commonDown}
          @pointerup=${this._onActionPointerEnd}
          @pointerleave=${this._onActionPointerEnd}
          @pointercancel=${this._onActionPointerEnd}
          @click=${commonClick}
        >
          ${icon ? html`<ha-icon .icon=${icon}></ha-icon>` : nothing}
          ${label ? html`<span class="m3e-ph-label">${label}</span>` : nothing}
        </button>
      `;
    }

    const isPower = shape === 'power' || shape === 'power_circle';
    const isLightTheme = this.hass?.themes?.darkMode === false;
    const shapeClass = isPower ? 'shape-power-circle' : `shape-${shape.replace('_', '-')}`;
    const isStateful = isPower || shape === 'morph_toggle';
    return html`
      <button
        type="button"
        class="m3e-ph-btn ${shapeClass} ${active ? 'is-active' : ''} ${isPower && isLightTheme ? 'is-light' : ''}"
        aria-label=${ariaLabel}
        aria-pressed=${isStateful ? String(active) : nothing}
        @pointerdown=${commonDown}
        @pointerup=${this._onActionPointerEnd}
        @pointerleave=${this._onActionPointerEnd}
        @pointercancel=${this._onActionPointerEnd}
        @click=${commonClick}
      >
        <ha-icon .icon=${icon || (isPower ? 'mdi:power' : 'mdi:dots-horizontal')}></ha-icon>
      </button>
    `;
  }

  protected override render() {
    const fmt = this._effectiveFormat;
    const isLarge = fmt === 'large' || fmt === 'fullscreen_tonal';
    const isTonalBack = fmt === 'fullscreen_tonal';
    const closing = this._isDialogClosing();
    const rawTitle = this._resolvedTitle;
    const rawSubtitle = this._resolvedSubtitle;
    if (!closing) {
      this._frozenTitle = rawTitle;
      this._frozenSubtitle = rawSubtitle;
    }
    const title = closing ? rawTitle || this._frozenTitle : rawTitle;
    const subtitle = closing ? rawSubtitle || this._frozenSubtitle : rawSubtitle;
    const actions = this._resolvedActions;
    const closeLabel = this._isIt()
      ? isTonalBack
        ? 'Indietro'
        : 'Chiudi'
      : isTonalBack
        ? 'Back'
        : 'Close';

    return html`
      <header class="m3e-ph-sticky-bar fmt-${fmt} ${this.fullscreen ? 'is-fullscreen' : ''}">
        ${!this.hideClose
          ? html`
              <button
                type="button"
                class="m3e-ph-lead-btn ${isTonalBack ? 'is-tonal-back' : 'is-close'} ${!isTonalBack && this.overMedia ? 'is-over-media' : ''}"
                aria-label=${closeLabel}
                @pointerdown=${m3ePress}
                @click=${() => this._emitClose()}
              >
                <ha-icon .icon=${isTonalBack ? 'mdi:arrow-left' : 'mdi:close'}></ha-icon>
              </button>
            `
          : nothing}

        <div class="m3e-ph-title-block ${isLarge ? 'm3e-ph-compact-title' : ''}">
          ${title ? html`<span class="m3e-ph-title">${title}</span>` : nothing}
          ${!isLarge && subtitle ? html`<span class="m3e-ph-subtitle">${subtitle}</span>` : nothing}
        </div>

        ${actions.length > 0
          ? html`
              <div class="m3e-ph-actions">
                ${actions.map((a) => this._renderAction(a))}
              </div>
            `
          : nothing}
      </header>

      ${isLarge
        ? html`
            <div class="m3e-ph-large-block fmt-${fmt} ${this.fullscreen ? 'is-fullscreen' : ''}">
              ${title ? html`<h2 class="m3e-ph-large-title">${title}</h2>` : nothing}
              ${subtitle ? html`<span class="m3e-ph-large-subtitle">${subtitle}</span>` : nothing}
            </div>
          `
        : nothing}
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .m3e-ph-sticky-bar {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        min-height: var(--m3e-close-size);
        flex: 0 0 auto;
        box-sizing: border-box;
      }

      .m3e-ph-sticky-bar.fmt-small {
        min-height: var(--m3e-close-size);
        margin-inline: calc(var(--m3e-close-inset) - var(--m3e-header-bleed-x, 20px));
      }

      .m3e-ph-sticky-bar.fmt-large,
      .m3e-ph-sticky-bar.fmt-fullscreen_tonal {
        position: sticky;
        top: calc(-1 * var(--m3e-header-bleed-top, var(--m3e-close-inset)));
        z-index: 10;
        margin-inline: calc(-1 * var(--m3e-header-bleed-x, 20px));
        margin-top: calc(-1 * var(--m3e-header-bleed-top, var(--m3e-close-inset)));
        padding-inline: var(--m3e-close-inset);
        padding-top: var(--m3e-header-bleed-top, var(--m3e-close-inset));
        padding-bottom: 4px;
        background: var(--md-sys-color-surface, #131316);
        box-shadow: none;
      }

      .m3e-ph-sticky-bar.fmt-fullscreen_tonal {
        gap: 12px;
      }

      @media (min-width: 768px) {
        .m3e-ph-sticky-bar.is-fullscreen.fmt-large,
        .m3e-ph-sticky-bar.is-fullscreen.fmt-fullscreen_tonal {
          width: auto;
          max-width: none;
          margin-inline: calc(-1 * var(--m3e-header-bleed-x, 20px));
          padding-inline: max(
            var(--m3e-header-bleed-x, 20px),
            calc((100% - var(--m3e-fullscreen-content-max-width, 880px)) / 2)
          );
        }

        .m3e-ph-sticky-bar.is-fullscreen.fmt-small,
        .m3e-ph-large-block.is-fullscreen {
          width: 100%;
          max-width: var(--m3e-fullscreen-content-max-width, 880px);
          margin-inline: auto;
        }
      }

      .m3e-ph-lead-btn {
        position: relative;
        overflow: hidden;
        flex: 0 0 var(--m3e-close-size);
        width: var(--m3e-close-size);
        height: var(--m3e-close-size);
        align-self: flex-start;
        border: 0;
        padding: 0;
        border-radius: 9999px;
        background: transparent;
        display: grid;
        place-items: center;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3e-ph-lead-btn:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #b5c4ff);
        outline-offset: 2px;
      }

      .m3e-ph-lead-btn ha-icon,
      .m3e-ph-lead-btn svg {
        width: var(--m3e-close-icon-size, 20px);
        height: var(--m3e-close-icon-size, 20px);
        --mdc-icon-size: var(--m3e-close-icon-size, 20px);
        flex-shrink: 0;
      }

      .m3e-ph-lead-btn.is-close {
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .m3e-ph-lead-btn.is-close:hover {
        background: color-mix(in srgb, var(--md-sys-color-on-surface, #e3e2e6) 8%, transparent);
      }

      .m3e-ph-lead-btn.is-close.is-over-media {
        background: var(--md-sys-color-surface-container-high, #28292e);
      }

      .m3e-ph-lead-btn.is-close.is-over-media:hover {
        background: var(--md-sys-color-surface-container-highest, #343438);
      }

      .m3e-ph-lead-btn.is-tonal-back {
        background: var(--md-sys-color-surface-container-highest, #343438);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .m3e-ph-lead-btn.is-tonal-back:hover {
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #ced7ff);
      }

      .m3e-ph-title-block {
        flex: 1 1 auto;
        min-width: 110px;
        min-height: var(--m3e-close-size);
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 1px;
        overflow: hidden;
      }

      .m3e-ph-compact-title {
        opacity: 0;
        transform: translateY(4px);
        pointer-events: none;
        will-change: opacity, transform;
      }

      .m3e-ph-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .m3e-ph-subtitle {
        font-size: 12px;
        font-weight: 400;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .m3e-ph-large-block {
        flex: 0 0 auto;
        min-height: 84px;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        gap: 4px;
        padding: 4px 4px 8px;
        will-change: opacity;
      }

      .m3e-ph-large-title {
        margin: 0;
        font-size: 32px;
        font-weight: 500;
        line-height: 40px;
        letter-spacing: -0.01em;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .m3e-ph-large-subtitle {
        font-size: 14px;
        font-weight: 400;
        line-height: 20px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .m3e-ph-actions {
        flex: 0 0 auto;
        min-height: var(--m3e-close-size);
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .m3e-ph-btn {
        position: relative;
        overflow: hidden;
        border: 0;
        padding: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        font-family: inherit;
        white-space: nowrap;
        flex: 0 0 auto;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1));
      }

      /* 1. icon_transparent */
      .m3e-ph-btn.shape-icon-transparent {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }
      .m3e-ph-btn.shape-icon-transparent:hover {
        color: var(--md-sys-color-on-surface, #e3e2e6);
        background: color-mix(in srgb, var(--md-sys-color-on-surface, #e3e2e6) 8%, transparent);
      }
      .m3e-ph-btn.shape-icon-transparent ha-icon {
        --mdc-icon-size: 22px;
      }

      /* 2. power / power_circle (Google Home green ON / transparent OFF) */
      .m3e-ph-btn.shape-power-circle {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: transparent;
        border: none;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }
      .m3e-ph-btn.shape-power-circle:hover {
        background: color-mix(in srgb, var(--md-sys-color-on-surface, #e3e2e6) 8%, transparent);
      }
      .m3e-ph-btn.shape-power-circle.is-active {
        background: #1c3d26;
        color: #6dd58c;
      }
      .m3e-ph-btn.shape-power-circle.is-active.is-light {
        background: #bcefd0;
        color: #072711;
      }
      .m3e-ph-btn.shape-power-circle ha-icon {
        --mdc-icon-size: 22px;
      }

      /* 3. morph_toggle */
      .m3e-ph-btn.shape-morph-toggle {
        width: 44px;
        height: 44px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-highest, #343438);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }
      .m3e-ph-btn.shape-morph-toggle.is-active {
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
      }
      .m3e-ph-btn.shape-morph-toggle ha-icon {
        --mdc-icon-size: 22px;
      }

      /* 5. filled_circle */
      .m3e-ph-btn.shape-filled-circle {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: var(--md-sys-color-primary-container, #3f4f85);
        color: var(--md-sys-color-on-primary-container, #dce1ff);
      }
      .m3e-ph-btn.shape-filled-circle ha-icon {
        --mdc-icon-size: 20px;
      }

      /* 6. outlined_circle */
      .m3e-ph-btn.shape-outlined-circle {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: transparent;
        border: 1px solid var(--md-sys-color-outline, #8e9099);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }
      .m3e-ph-btn.shape-outlined-circle ha-icon {
        --mdc-icon-size: 20px;
      }

      /* 7. pill_text */
      .m3e-ph-btn.shape-pill-text {
        min-height: 40px;
        padding: 0 16px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary-container, #3f4f85);
        color: var(--md-sys-color-on-primary-container, #dce1ff);
        font-size: 14px;
        font-weight: 500;
      }

      /* 8. extended_pill */
      .m3e-ph-btn.shape-extended-pill {
        min-height: 40px;
        padding: 0 12px;
        gap: 6px;
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
        font-size: 13px;
        font-weight: 500;
      }
      .m3e-ph-btn.shape-extended-pill ha-icon {
        --mdc-icon-size: 18px;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-popup-header': M3EPopupHeader;
  }
}
