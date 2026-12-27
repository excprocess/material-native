import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type { HomeAssistant } from '../types/home-assistant';
import type { M3EHeaderSubActionDetail } from '../types/popup-header';
import {
  detectHistoryStyle,
  resolveHistoryMetricKind,
  type ResolvedM3EHistoryStyle,
} from '../utils/history-style';
import './m3e-sub-sheet';
import './m3e-history-chart';
import './m3e-battery-chart';
import './m3e-multistate-popup';
import './m3e-device-selectors';
import './m3e-light-control';

/**
 * Single shared sub-sheet host mounted inside `<m3e-dialog>` to execute
 * all M3E header sub-popup actions (`m3e-history`, `m3e-device-selectors`,
 * `m3e-entity-popup`, `m3e-remote`, `m3e-cast`) by reusing 100% existing
 * primitives and cards with zero code duplication.
 */
@customElement('m3e-header-action-sheet')
export class M3EHeaderActionSheet extends LitElement {
  @property({ attribute: false }) public actionDetail: M3EHeaderSubActionDetail | null = null;
  @property({ type: Boolean }) public open = false;

  @state() private _renderedDetail: M3EHeaderSubActionDetail | null = null;
  @state() private _historyCardLoaded = false;
  @state() private _remoteCardLoaded = false;
  @state() private _mediaPopupLoaded = false;
  @state() private _statusCardLoaded = false;

  protected override willUpdate(changedProps: PropertyValues): void {
    if (changedProps.has('actionDetail') && this.actionDetail) {
      this._renderedDetail = this.actionDetail;
      this._ensureLazyModule(this.actionDetail);
    }
  }

  private _ensureLazyModule(detail: M3EHeaderSubActionDetail): void {
    if (detail.action === 'm3e-history') {
      const style = this._resolveHistoryStyle(detail);
      if (style === 'capsule' && !customElements.get('m3e-history-card')) {
        void import('../cards/m3e-history-card').then(() => {
          this._historyCardLoaded = true;
        });
      }
    } else if (detail.action === 'm3e-remote' && !customElements.get('m3e-remote-card')) {
      void import('../cards/m3e-remote-card').then(() => {
        this._remoteCardLoaded = true;
      });
    } else if (detail.action === 'm3e-cast' && !customElements.get('m3e-media-popup')) {
      void import('./m3e-media-popup').then(() => {
        this._mediaPopupLoaded = true;
      });
    } else if (detail.action === 'm3e-entity-popup' && !customElements.get('m3e-status-card')) {
      void import('../cards/m3e-status-card').then(() => {
        this._statusCardLoaded = true;
      });
    }
  }

  private _resolveHistoryStyle(detail: M3EHeaderSubActionDetail): ResolvedM3EHistoryStyle {
    const requested = detail.historyStyle ?? 'auto';
    if (requested !== 'auto') return requested;
    return detectHistoryStyle(detail.hass, detail.entityId);
  }

  private _sheetTitle(detail: M3EHeaderSubActionDetail): string {
    const isIt = String(detail.hass?.language ?? 'it').toLowerCase().startsWith('it');
    const ent = detail.hass?.states?.[detail.entityId];
    const friendly = String(ent?.attributes?.friendly_name || detail.entityId || '');
    switch (detail.action) {
      case 'm3e-history':
        return isIt ? 'Cronologia' : 'History';
      case 'm3e-device-selectors':
        return isIt ? 'Selettori dispositivo' : 'Device selectors';
      case 'm3e-entity-popup':
        return friendly || (isIt ? 'Dettagli' : 'Details');
      case 'm3e-remote':
        return isIt ? 'Telecomando' : 'Remote';
      case 'm3e-cast':
        return 'Cast';
    }
  }

  private _sheetSubtitle(detail: M3EHeaderSubActionDetail): string {
    if (detail.action === 'm3e-entity-popup') return '';
    const ent = detail.hass?.states?.[detail.entityId];
    return String(ent?.attributes?.friendly_name || detail.entityId || '');
  }

  private _renderHistoryBody(detail: M3EHeaderSubActionDetail) {
    const style = this._resolveHistoryStyle(detail);
    const hass = detail.hass;
    const entityId = detail.entityId;
    const stateObj = hass?.states?.[entityId];
    const unit = String(stateObj?.attributes?.unit_of_measurement ?? '');

    if (style === 'battery') {
      return html`
        <div class="sub-body-wrap" data-history-style="battery">
          <m3e-battery-chart .hass=${hass} .entityId=${entityId}></m3e-battery-chart>
        </div>
      `;
    }

    if (style === 'capsule') {
      void this._historyCardLoaded;
      return html`
        <div class="sub-body-wrap" data-history-style="capsule">
          <m3e-history-card
            ${ref((el?: Element) => {
              if (!el) return;
              const card = el as HTMLElement & {
                hass?: HomeAssistant;
                setConfig?: (cfg: Record<string, unknown>) => void;
              };
              card.hass = hass;
              if (card.dataset.m3eCfgEntity !== entityId) {
                card.dataset.m3eCfgEntity = entityId;
                card.setConfig?.({
                  type: 'custom:m3e-history-card',
                  entity: entityId,
                  chart_style: 'bar',
                  transparent: true,
                  show_env_charts: true,
                });
              }
            })}
          ></m3e-history-card>
        </div>
      `;
    }

    if (style === 'multistate') {
      return html`
        <div class="sub-body-wrap" data-history-style="multistate">
          <m3e-multistate-popup
            .inline=${true}
            .hass=${hass}
            .entityId=${entityId}
          ></m3e-multistate-popup>
        </div>
      `;
    }

    // Default: 'line' (Line & Dots D / W / M / 3M / Y)
    return html`
      <div class="sub-body-wrap" data-history-style="line">
        <m3e-history-chart
          .hass=${hass}
          .entityIds=${[entityId]}
          .metricKind=${resolveHistoryMetricKind(stateObj)}
          .unit=${unit}
        ></m3e-history-chart>
      </div>
    `;
  }

  private _resolveInheritedProgressStyle(): 'flat' | 'wavy' {
    const root = this.getRootNode();
    const host = root instanceof ShadowRoot ? root.host : null;
    const raw =
      (host as HTMLElement | null)?.getAttribute('data-progress-style') ||
      (host as unknown as { progressStyle?: string } | null)?.progressStyle;
    return raw === 'flat' ? 'flat' : 'wavy';
  }

  private _renderEntityPopupBody(detail: M3EHeaderSubActionDetail) {
    const hass = detail.hass;
    const entityId = detail.entityId;
    const domain = entityId.split('.')[0];
    const stateObj = hass?.states?.[entityId];
    const modes = stateObj?.attributes?.supported_color_modes;
    const isDimmableLight =
      domain === 'light' &&
      (!Array.isArray(modes) ||
        modes.length === 0 ||
        modes.some((m) => String(m).toLowerCase() !== 'onoff') ||
        stateObj?.attributes?.brightness !== undefined);

    if (isDimmableLight) {
      return html`
        <div class="sub-body-wrap is-center" data-sub-action="m3e-entity-popup">
          <m3e-light-control .hass=${hass} .entityId=${entityId}></m3e-light-control>
        </div>
      `;
    }

    void this._statusCardLoaded;
    return html`
      <div class="sub-body-wrap" data-sub-action="m3e-entity-popup">
        <m3e-status-card
          .embeddedPopup=${true}
          ${ref((el?: Element) => {
            if (!el) return;
            const card = el as HTMLElement & {
              hass?: HomeAssistant;
              setConfig?: (cfg: Record<string, unknown>) => void;
            };
            card.hass = hass;
            if (card.dataset.m3eCfgEntity !== entityId) {
              card.dataset.m3eCfgEntity = entityId;
              card.setConfig?.({
                type: 'custom:m3e-status-card',
                entity: entityId,
                progress_style: this._resolveInheritedProgressStyle(),
              });
            }
          })}
        ></m3e-status-card>
      </div>
    `;
  }

  private _renderBody(detail: M3EHeaderSubActionDetail) {
    const hass = detail.hass;
    const entityId = detail.entityId;

    if (detail.action === 'm3e-history') {
      return this._renderHistoryBody(detail);
    }

    if (detail.action === 'm3e-device-selectors') {
      return html`
        <div class="sub-body-wrap" data-sub-action="m3e-device-selectors">
          <m3e-device-selectors
            .hass=${hass}
            .entityId=${entityId}
            .showEmptyState=${true}
          ></m3e-device-selectors>
        </div>
      `;
    }

    if (detail.action === 'm3e-entity-popup') {
      return this._renderEntityPopupBody(detail);
    }

    if (detail.action === 'm3e-remote') {
      void this._remoteCardLoaded;
      const remoteCfg = {
        type: 'custom:m3e-remote-card',
        entity: entityId,
        transparent: true,
      };
      return html`
        <div class="sub-body-wrap" data-sub-action="m3e-remote">
          <m3e-remote-card
            .hass=${hass}
            .hideHeader=${true}
            .remoteConfig=${remoteCfg}
          ></m3e-remote-card>
        </div>
      `;
    }

    // 'm3e-cast'
    void this._mediaPopupLoaded;
    return html`
      <div class="sub-body-wrap" data-sub-action="m3e-cast">
        <m3e-media-popup
          .castOnly=${true}
          .hass=${hass}
          .entityId=${entityId}
          .progressStyle=${this._resolveInheritedProgressStyle()}
        ></m3e-media-popup>
      </div>
    `;
  }

  private _onNestedSubAction = (e: CustomEvent<M3EHeaderSubActionDetail>): void => {
    // Recursion cap = 1: replace active sub-sheet content in-place instead of nesting infinitely
    e.preventDefault();
    e.stopPropagation();
    if (e.detail) {
      this._renderedDetail = e.detail;
      this._ensureLazyModule(e.detail);
    }
  };

  protected override render() {
    const detail = this._renderedDetail;
    if (!detail && !this.open) return nothing;
    return html`
      <m3e-sub-sheet
        .open=${this.open && Boolean(detail)}
        .sheetTitle=${detail ? this._sheetTitle(detail) : ''}
        .subtitle=${detail ? this._sheetSubtitle(detail) : ''}
        .backIcon=${true}
        body-mode="list"
        @m3e-header-sub-action=${this._onNestedSubAction}
        @m3e-close=${(e: Event) => {
          e.stopPropagation();
          this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: false, composed: false }));
        }}
        @m3e-sub-closed=${(e: Event) => {
          e.stopPropagation();
          if (!this.open) {
            this._renderedDetail = null;
          }
          this.dispatchEvent(new CustomEvent('m3e-sub-closed', { bubbles: false, composed: false }));
        }}
      >
        ${detail ? this._renderBody(detail) : nothing}
      </m3e-sub-sheet>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .sub-body-wrap {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: 100%;
        min-width: 0;
      }

      .sub-body-wrap.is-center {
        align-items: center;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-header-action-sheet': M3EHeaderActionSheet;
  }
}
