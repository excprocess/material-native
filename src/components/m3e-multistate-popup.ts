import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { closeModalDialog, forceCloseDialog, openModalDialog } from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { resolveEntityName } from '../utils/entity-display';
import { triggerM3EPress } from '../utils/m3e-press';
import {
  fetchMultiStateHistory,
  formatClockTime,
  formatDayTitle,
  formatMultiStateLabel,
  formatShortDuration,
  getDayBoundsMs,
  type MultiStateSegment,
} from '../utils/multistate-history';
import './m3e-popup-header';
import './m3e-loading-indicator';

@customElement('m3e-multistate-popup')
export class M3EMultistatePopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ type: Boolean }) public inline = false;
  @property({ type: Boolean }) public hideUnavailable = false;

  @state() private _open = false;
  @state() private _dayOffset = 0;
  @state() private _segments: MultiStateSegment[] = [];
  @state() private _loading = false;

  @query('dialog.ms-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.ms-surface') private _surfaceEl?: HTMLElement;

  private _fetchSeq = 0;
  private _lastFetchedKey = '';

  private get _entity(): HassEntity | undefined {
    return this.hass && this.entityId ? this.hass.states[this.entityId] : undefined;
  }

  private get _lang(): string {
    return String(this.hass?.language ?? 'it');
  }

  private get _isIt(): boolean {
    return this._lang.toLowerCase().startsWith('it');
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (
      changedProps.has('entityId') ||
      changedProps.has('inline') ||
      changedProps.has('hideUnavailable') ||
      changedProps.has('_open') ||
      changedProps.has('_dayOffset') ||
      changedProps.has('_segments') ||
      changedProps.has('_loading')
    ) {
      return true;
    }
    if (changedProps.has('hass')) {
      const oldHass = changedProps.get('hass') as HomeAssistant | undefined;
      if (!oldHass || !this.hass) return true;
      return (
        oldHass.states[this.entityId] !== this.hass.states[this.entityId] ||
        oldHass.language !== this.hass.language ||
        oldHass.themes?.darkMode !== this.hass.themes?.darkMode
      );
    }
    return false;
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (!this.inline && !this._open) return;
    if (!this.hass || !this.entityId) return;
    const key = `${this.entityId}|${this._dayOffset}|${this.hideUnavailable ? 1 : 0}`;
    if (
      key !== this._lastFetchedKey ||
      changedProps.has('_open') ||
      changedProps.has('_dayOffset') ||
      changedProps.has('entityId') ||
      changedProps.has('hideUnavailable')
    ) {
      this._lastFetchedKey = key;
      void this._loadDay();
    }
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this._open = false;
    });
  }

  public async open(originRect?: DOMRect | null): Promise<void> {
    if (this.inline) return;
    this._dayOffset = 0;
    this._open = true;
    await this.updateComplete;
    if (!this._dialogEl) {
      this._open = false;
      return;
    }
    openModalDialog(this._dialogEl, this._surfaceEl, {
      originRect,
      onRequestClose: () => this.close(),
      onForceReset: () => {
        this._open = false;
      },
    });
  }

  public close(): void {
    closeModalDialog(this._dialogEl, this._surfaceEl, () => {
      this._open = false;
    });
  }

  private async _loadDay(): Promise<void> {
    if (!this.hass || !this.entityId) return;
    const seq = ++this._fetchSeq;
    this._loading = true;
    const { startMs, endMs } = getDayBoundsMs(this._dayOffset);
    try {
      const segs = await fetchMultiStateHistory(this.hass, this.entityId, startMs, endMs, {
        hideUnavailable: this.hideUnavailable,
      });
      if (seq === this._fetchSeq) {
        this._segments = segs;
      }
    } catch {
      if (seq === this._fetchSeq) {
        this._segments = [];
      }
    } finally {
      if (seq === this._fetchSeq) {
        this._loading = false;
      }
    }
  }

  private _shiftDay(delta: number): void {
    const next = Math.min(0, this._dayOffset + delta);
    if (next !== this._dayOffset) {
      this._dayOffset = next;
    }
  }

  private _resetToday(): void {
    if (this._dayOffset !== 0) {
      this._dayOffset = 0;
    }
  }

  private _renderBody() {
    const isIt = this._isIt;
    const lang = this._lang;
    const { startMs } = getDayBoundsMs(this._dayOffset);
    const dayTitle = formatDayTitle(this._dayOffset, startMs, lang);
    const changeCount = Math.max(0, this._segments.length - 1);
    const countLabel = isIt
      ? changeCount === 1
        ? '1 cambio stato'
        : `${changeCount} cambi stato`
      : changeCount === 1
        ? '1 state change'
        : `${changeCount} state changes`;

    return html`
      <div class="day-bar">
        <div class="day-meta">
          <span class="day-title">${dayTitle}</span>
          <span class="day-count">${countLabel}</span>
        </div>
        <div class="day-nav">
          <button
            type="button"
            class="nav-btn"
            aria-label=${isIt ? 'Giorno precedente' : 'Previous day'}
            @pointerdown=${(e: PointerEvent) => triggerM3EPress(e.currentTarget as HTMLElement, e)}
            @click=${() => this._shiftDay(-1)}
          >
            <ha-icon icon="mdi:chevron-left"></ha-icon>
          </button>
          <button
            type="button"
            class="nav-btn"
            aria-label=${isIt ? 'Giorno successivo' : 'Next day'}
            ?disabled=${this._dayOffset === 0}
            @pointerdown=${(e: PointerEvent) => triggerM3EPress(e.currentTarget as HTMLElement, e)}
            @click=${() => this._shiftDay(1)}
          >
            <ha-icon icon="mdi:chevron-right"></ha-icon>
          </button>
          <button
            type="button"
            class="nav-btn"
            aria-label=${isIt ? 'Oggi' : 'Today'}
            ?disabled=${this._dayOffset === 0}
            @pointerdown=${(e: PointerEvent) => triggerM3EPress(e.currentTarget as HTMLElement, e)}
            @click=${() => this._resetToday()}
          >
            <ha-icon icon="mdi:clock-outline"></ha-icon>
          </button>
        </div>
      </div>

      ${this._loading && this._segments.length === 0
        ? html`<div class="ms-empty"><m3e-loading-indicator size="28"></m3e-loading-indicator></div>`
        : this._segments.length === 0
          ? html`
              <div class="ms-empty">
                ${isIt ? 'Nessuna cronologia disponibile' : 'No history available'}
              </div>
            `
          : html`
              <div class="m3e-segmented-list ms-list">
                ${this._segments.map((seg) => {
                  const startStr = formatClockTime(seg.startMs, lang);
                  const endStr = seg.isCurrent
                    ? isIt
                      ? 'Ora'
                      : 'Now'
                    : formatClockTime(seg.endMs, lang);
                  const durStr = formatShortDuration(seg.durationMs);
                  const subLeft = seg.isCurrent
                    ? isIt
                      ? 'Stato attuale'
                      : 'Current state'
                    : seg.isUnavailable
                      ? isIt
                        ? 'Non disponibile'
                        : 'Unavailable'
                      : isIt
                        ? `Durata ${durStr}`
                        : `Duration ${durStr}`;
                  return html`
                    <div class="m3e-seg-item ms-item ${seg.isUnavailable ? 'is-unavail' : ''}">
                      <span
                        class="ms-bar"
                        style="background: ${seg.color};"
                        aria-hidden="true"
                      ></span>
                      <div class="ms-item-content">
                        <div class="ms-row-top">
                          <span class="ms-state">${seg.label}</span>
                          <span class="ms-dur">${durStr}</span>
                        </div>
                        <div class="ms-row-bottom">
                          <span class="ms-sub">${subLeft}</span>
                          <span class="ms-range">${startStr} – ${endStr}</span>
                        </div>
                      </div>
                    </div>
                  `;
                })}
              </div>
            `}
    `;
  }

  protected render() {
    if (this.inline) {
      return html`<div class="ms-inline-wrap">${this._renderBody()}</div>`;
    }

    const ent = this._entity;
    const title = resolveEntityName(this.hass, ent, undefined, this.entityId);
    const subtitle = this._isIt ? 'Cronologia multi-stato' : 'Multi-state history';
    const currentLabel = formatMultiStateLabel(this.hass, ent, String(ent?.state ?? ''));

    return html`
      <dialog
        class="m3e-dialog is-side-sheet ms-dialog"
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this.close();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          this.close();
        }}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
      >
        ${this._open
          ? html`
              <div class="m3e-dialog-surface ms-surface">
                <m3e-popup-header
                  .hass=${this.hass}
                  .fullscreen=${false}
                  .defaultTitle=${title}
                  .defaultSubtitle=${subtitle}
                  .entityId=${this.entityId}
                  @m3e-close=${() => this.close()}
                ></m3e-popup-header>
                ${currentLabel ? html`<div class="ms-hero-state">${currentLabel}</div>` : nothing}
                ${this._renderBody()}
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

      .ms-hero-state {
        width: 100%;
        box-sizing: border-box;
        text-align: left;
        padding-inline: 4px;
        margin: 8px 0 20px 0;
        font-family: var(--m3e-font-display, inherit);
        font-size: clamp(28px, 7vw, 36px);
        line-height: 1.15;
        font-weight: 500;
        letter-spacing: -0.25px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        overflow-wrap: break-word;
        word-break: normal;
      }

      .ms-inline-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .day-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .day-meta {
        display: flex;
        flex-direction: column;
        min-width: 0;
        gap: 2px;
      }

      .day-title {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 20px;
        color: var(--md-sys-color-on-surface);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .day-count {
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .day-nav {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .nav-btn {
        position: relative;
        overflow: hidden;
        width: 36px;
        height: 36px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        -webkit-tap-highlight-color: transparent;
      }

      .nav-btn:disabled {
        opacity: 0.38;
        cursor: default;
      }

      .nav-btn ha-icon {
        --mdc-icon-size: 20px;
      }

      .ms-empty {
        padding: 28px 12px;
        text-align: center;
        font-size: 13.5px;
        color: var(--md-sys-color-on-surface-variant);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .ms-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .ms-item {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 14px 16px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        border-radius: 4px;
      }

      .ms-item:first-child {
        border-top-left-radius: 20px;
        border-top-right-radius: 20px;
      }

      .ms-item:last-child {
        border-bottom-left-radius: 20px;
        border-bottom-right-radius: 20px;
      }

      .ms-item.is-unavail {
        opacity: 0.65;
      }

      .ms-bar {
        width: 8px;
        height: 32px;
        border-radius: 9999px;
        flex-shrink: 0;
      }

      .ms-item-content {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .ms-row-top,
      .ms-row-bottom {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 12px;
      }

      .ms-state {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 20px;
        color: var(--md-sys-color-on-surface);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ms-dur {
        font-size: 13px;
        font-weight: 600;
        line-height: 18px;
        color: var(--md-sys-color-on-surface);
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }

      .ms-sub,
      .ms-range {
        font-size: 12px;
        font-weight: 500;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant);
        font-variant-numeric: tabular-nums;
      }

      .ms-range {
        flex-shrink: 0;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-multistate-popup': M3EMultistatePopup;
  }
}
