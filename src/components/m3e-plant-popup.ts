import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3EPopupHeaderConfig,
} from '../types/home-assistant';
import { formatLastChanged } from '../utils/time';
import { getLocale } from '../utils/i18n';
import {
  clearSubSheet,
  closeModalDialog,
  forceCloseDialog,
  handoffToNativeDialog,
  openModalDialog,
  popSubSheet,
  pushSubSheet,
} from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { startSheetDrag } from '../utils/sheet-drag';
import { onM3ESwitchPointerDown } from '../utils/m3e-switch-drag';
import {
  clampRangePct,
  discoverPlantData,
  formatPlantValue,
  getPlantMetricIcon,
  parsePlantNumber,
  type PlantMetricKey,
  type PlantSensorOverrides,
} from '../utils/plant-data';
import './m3e-history-chart';
import './m3e-popup-header';
import './m3e-slider';

/**
 * Reusable Material 3 Expressive Plant Popup (`<m3e-plant-popup>`).
 *
 * Shared by both `m3e-plant-card` (coplanar at-a-glance card)
 * and `m3e-status-card` (`popup_type: 'plant'`).
 */
@customElement('m3e-plant-popup')
export class M3EPlantPopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public plantConfig?: PlantSensorOverrides;
  @property({ type: String }) public titleText = '';
  @property({ type: Boolean }) public showHistory = true;
  @property({ attribute: false }) public headerConfig?: M3EPopupHeaderConfig;
  @property({ type: Boolean }) public fullscreen = false;

  @state() private _open = false;
  @state() private _isClosing = false;
  @state() private _selectedMetricKey: PlantMetricKey = 'moisture';
  @state() private _subSheetKey: PlantMetricKey | null = null;
  @state() private _subSheetClosing = false;
  @state() private _dragMinVal: number | null = null;
  @state() private _dragMaxVal: number | null = null;
  @state() private _pendingMin: { entityId: string; value: number; expiresAt: number } | null = null;
  @state() private _pendingMax: { entityId: string; value: number; expiresAt: number } | null = null;

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;

  private _subSheetTimer: number | null = null;
  private _subSheetToken: number | null = null;

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this.forceClose();
  }

  public async open(originRect?: DOMRect | null, initialMetric?: PlantMetricKey): Promise<void> {
    if (!this.plantConfig) return;
    if (this._open && this._dialogEl?.open) {
      let isModal = true;
      try {
        isModal = this._dialogEl.matches(':modal');
      } catch {
        // ignore
      }
      if (isModal) return;
      this._open = false;
    }

    const data = discoverPlantData(this.hass, this.plantConfig);
    if (data.isOffline) return;

    const firstProblem = data.metrics.find((m) => m.isProblem);
    this._selectedMetricKey =
      initialMetric ?? firstProblem?.key ?? data.metrics[0]?.key ?? 'moisture';
    this._subSheetKey = null;
    this._subSheetClosing = false;
    this._open = true;
    this._isClosing = false;
    await this.updateComplete;

    if (this._dialogEl) {
      openModalDialog(this._dialogEl, this._surfaceEl ?? null, {
        originRect: originRect ?? null,
        onRequestClose: () => this.close(),
        onForceReset: () => this._resetState(),
      });
    }
  }

  public close(): void {
    if (!this._dialogEl || this._isClosing) return;
    this._isClosing = true;
    clearSubSheet(this._subSheetToken);
    this._subSheetToken = null;
    closeModalDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._resetState();
    });
  }

  public forceClose(): void {
    if (this._subSheetTimer !== null) {
      window.clearTimeout(this._subSheetTimer);
      this._subSheetTimer = null;
    }
    clearSubSheet(this._subSheetToken);
    this._subSheetToken = null;
    forceCloseDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._resetState();
    });
  }

  private _resetState(): void {
    this._open = false;
    this._isClosing = false;
    this._subSheetKey = null;
    this._subSheetClosing = false;
    this._dragMinVal = null;
    this._dragMaxVal = null;
    this._pendingMin = null;
    this._pendingMax = null;
  }

  private _openSubSheet(key: PlantMetricKey): void {
    if (this._subSheetTimer !== null) {
      window.clearTimeout(this._subSheetTimer);
      this._subSheetTimer = null;
    }
    this._subSheetClosing = false;
    this._dragMinVal = null;
    this._dragMaxVal = null;
    this._pendingMin = null;
    this._pendingMax = null;
    if (!this._subSheetKey) {
      clearSubSheet(this._subSheetToken);
      this._subSheetToken = pushSubSheet(() => this._closeSubSheet(true));
    }
    this._subSheetKey = key;
  }

  private _closeSubSheet(fromBack = false): void {
    if (!this._subSheetKey || this._subSheetClosing) return;
    if (!fromBack) popSubSheet(this._subSheetToken);
    this._subSheetToken = null;
    this._subSheetClosing = true;
    this._subSheetTimer = window.setTimeout(() => {
      this._subSheetTimer = null;
      this._subSheetClosing = false;
      this._subSheetKey = null;
    }, 280);
  }

  private _openMoreInfo(entityId: string): void {
    if (!entityId) return;
    handoffToNativeDialog(
      this._dialogEl,
      this._surfaceEl ?? null,
      () => {
        this.forceClose();
      },
      () => {
        this.dispatchEvent(
          new CustomEvent('hass-more-info', {
            bubbles: true,
            composed: true,
            detail: { entityId },
          }),
        );
      },
    );
  }

  private _commitNumber(entityId: string, value: number): void {
    if (!this.hass) return;
    const domain = entityId.split('.')[0];
    this.hass.callService(domain === 'input_number' ? 'input_number' : 'number', 'set_value', {
      entity_id: entityId,
      value,
    });
  }

  private _toggleTrigger(ent: HassEntity): void {
    if (!this.hass) return;
    this.hass.callService('switch', ent.state === 'on' ? 'turn_off' : 'turn_on', {
      entity_id: ent.entity_id,
    });
  }

  private _resolveThresholdDisplay(
    ent: HassEntity,
    currentVal: number,
    isMin: boolean,
  ): number {
    const dragVal = isMin ? this._dragMinVal : this._dragMaxVal;
    if (dragVal !== null) return dragVal;
    const pending = isMin ? this._pendingMin : this._pendingMax;
    if (pending && pending.entityId === ent.entity_id) {
      if (Math.abs(currentVal - pending.value) < 1e-6 || Date.now() > pending.expiresAt) {
        if (isMin) this._pendingMin = null;
        else this._pendingMax = null;
      } else {
        return pending.value;
      }
    }
    return currentVal;
  }

  private _renderThresholdSlider(
    label: string,
    ent: HassEntity,
    currentVal: number,
    absMin: number,
    absMax: number,
    unit: string,
    isMin: boolean,
    peerVal: number | null,
  ) {
    const entMin = parsePlantNumber(ent.attributes.min) ?? absMin;
    const entMax = parsePlantNumber(ent.attributes.max) ?? absMax;
    const scaleMax = Math.max(absMax, entMax);
    const step = parsePlantNumber(ent.attributes.step) ?? (scaleMax > 500 ? 50 : 1);
    const liveVal = this._resolveThresholdDisplay(ent, currentVal, isMin);

    return html`
      <div class="slider-block">
        <div class="slider-label-row">
          <span>${label}</span>
          <strong>${formatPlantValue(liveVal, unit)}</strong>
        </div>
        <m3e-slider
          mode="standard"
          size="standard"
          .label=${label}
          .min=${entMin}
          .max=${entMax}
          .step=${step}
          .value=${liveVal}
          .unit=${unit}
          .showValueLabel=${true}
          .formatValue=${(v: number) => formatPlantValue(v, unit)}
          @m3e-slider-input=${(e: CustomEvent<{ value: number }>) => {
            let next = e.detail.value;
            if (peerVal !== null) {
              next = isMin ? Math.min(next, peerVal - step) : Math.max(next, peerVal + step);
            }
            next = Number(Math.max(entMin, Math.min(entMax, next)).toFixed(4));
            if (isMin) this._dragMinVal = next;
            else this._dragMaxVal = next;
          }}
          @m3e-slider-change=${(e: CustomEvent<{ value: number }>) => {
            let val = e.detail.value;
            if (peerVal !== null) {
              val = isMin ? Math.min(val, peerVal - step) : Math.max(val, peerVal + step);
            }
            val = Number(Math.max(entMin, Math.min(entMax, val)).toFixed(4));
            if (isMin) this._dragMinVal = null;
            else this._dragMaxVal = null;
            const pending = { entityId: ent.entity_id, value: val, expiresAt: Date.now() + 10000 };
            if (isMin) this._pendingMin = pending;
            else this._pendingMax = pending;
            this._commitNumber(ent.entity_id, val);
          }}
        ></m3e-slider>
      </div>
    `;
  }

  private _renderThresholdRangeSlider(
    minEnt: HassEntity,
    maxEnt: HassEntity,
    currentMin: number,
    currentMax: number,
    absMin: number,
    absMax: number,
    unit: string,
    referenceVal: number | null,
    isIt: boolean,
  ) {
    const scaleMin = Math.min(
      absMin,
      parsePlantNumber(minEnt.attributes.min) ?? absMin,
      parsePlantNumber(maxEnt.attributes.min) ?? absMin,
    );
    const scaleMax = Math.max(
      absMax,
      parsePlantNumber(minEnt.attributes.max) ?? absMax,
      parsePlantNumber(maxEnt.attributes.max) ?? absMax,
    );
    const step =
      parsePlantNumber(minEnt.attributes.step) ??
      parsePlantNumber(maxEnt.attributes.step) ??
      (scaleMax > 500 ? 50 : 1);
    const liveMin = this._resolveThresholdDisplay(minEnt, currentMin, true);
    const liveMax = this._resolveThresholdDisplay(maxEnt, currentMax, false);
    const fmt = (v: number) => formatPlantValue(v, unit);

    return html`
      <div class="slider-block is-range">
        <div class="slider-label-row">
          <span>${isIt ? 'Intervallo ottimale' : 'Optimal range'}</span>
          <strong>${fmt(liveMin)} – ${fmt(liveMax)}</strong>
        </div>
        <m3e-slider
          mode="range"
          size="standard"
          .label=${isIt ? 'Intervallo ottimale' : 'Optimal range'}
          .labelStart=${isIt ? 'Minimo ottimale' : 'Optimal minimum'}
          .labelEnd=${isIt ? 'Massimo ottimale' : 'Optimal maximum'}
          .min=${scaleMin}
          .max=${scaleMax}
          .step=${step}
          .minRange=${step}
          .valueStart=${liveMin}
          .valueEnd=${liveMax}
          .referenceValue=${referenceVal ?? undefined}
          .unit=${unit}
          .showValueLabel=${true}
          .formatValue=${fmt}
          @m3e-slider-input=${(
            e: CustomEvent<{ valueStart?: number; valueEnd?: number; changed?: 'start' | 'end' }>,
          ) => {
            if (e.detail.changed === 'start' && typeof e.detail.valueStart === 'number') {
              this._dragMinVal = e.detail.valueStart;
            } else if (e.detail.changed === 'end' && typeof e.detail.valueEnd === 'number') {
              this._dragMaxVal = e.detail.valueEnd;
            }
          }}
          @m3e-slider-change=${(
            e: CustomEvent<{ valueStart?: number; valueEnd?: number; changed?: 'start' | 'end' }>,
          ) => {
            if (e.detail.changed === 'start' && typeof e.detail.valueStart === 'number') {
              const val = e.detail.valueStart;
              this._dragMinVal = null;
              this._pendingMin = { entityId: minEnt.entity_id, value: val, expiresAt: Date.now() + 10000 };
              this._commitNumber(minEnt.entity_id, val);
            } else if (e.detail.changed === 'end' && typeof e.detail.valueEnd === 'number') {
              const val = e.detail.valueEnd;
              this._dragMaxVal = null;
              this._pendingMax = { entityId: maxEnt.entity_id, value: val, expiresAt: Date.now() + 10000 };
              this._commitNumber(maxEnt.entity_id, val);
            }
          }}
        ></m3e-slider>
        <div class="range-chips-row">
          <span class="range-chip">Min ${fmt(liveMin)}</span>
          ${referenceVal !== null
            ? html`<span class="range-chip is-current">${isIt ? 'Attuale' : 'Now'} ${fmt(referenceVal)}</span>`
            : nothing}
          <span class="range-chip">Max ${fmt(liveMax)}</span>
        </div>
      </div>
    `;
  }

  protected render() {
    if (!this._open || !this.plantConfig) return nothing;
    const isIt = getLocale(this.hass) === 'it';
    const plant = discoverPlantData(this.hass, this.plantConfig);
    const isGeneric = plant.backend === 'generic';
    const primaryEnt = plant.primaryEntityId ? this.hass?.states[plant.primaryEntityId] : undefined;
    const title =
      this.titleText ||
      String(primaryEnt?.attributes.friendly_name || plant.primaryEntityId || (isIt ? 'Pianta' : 'Plant'));
    const lastChanged = formatLastChanged(primaryEnt?.last_changed);
    const subParts = [plant.species, lastChanged].filter(Boolean);
    const activeMetric =
      plant.metrics.find((m) => m.key === this._selectedMetricKey) ?? plant.metrics[0];
    const subMetric = this._subSheetKey
      ? plant.metrics.find((m) => m.key === this._subSheetKey)
      : undefined;

    const sourceFooter =
      plant.backend === 'olen'
        ? 'Olen Plant Monitor'
        : plant.backend === 'native'
          ? 'Home Assistant Plant'
          : isIt
            ? 'Sensori dedicati'
            : 'Dedicated sensors';

    const showEnvCharts = Boolean(this.plantConfig?.show_env_charts);
    const hasHistoryPane = Boolean(this.showHistory && showEnvCharts && activeMetric?.historyKind);

    return html`
      <dialog
        class="m3e-dialog ${this.fullscreen ? 'is-fullscreen' : ''} ${hasHistoryPane ? 'is-wide-2pane' : ''} ${subMetric ? 'has-side-pane' : ''}"
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this.close();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          if (this._subSheetKey) this._closeSubSheet();
          else this.close();
        }}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
      >
        <div class="m3e-dialog-surface plant-sheet">
          <m3e-popup-header
            .hass=${this.hass}
            .config=${this.headerConfig}
            .fullscreen=${this.fullscreen}
            .defaultTitle=${title}
            .defaultSubtitle=${subParts.join(' · ')}
            .entityId=${plant.primaryEntityId}
            @m3e-close=${() => this.close()}
            @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
              if (e.detail.action === 'more_info' && plant.primaryEntityId) {
                this._openMoreInfo(plant.primaryEntityId);
              }
            }}
          ></m3e-popup-header>

          <div class="m3e-adaptive-panes">
            <div class="m3e-pane">
              <!-- 1. Botanical Health Banner -->
              <div class="plant-banner ${plant.hasProblem ? 'is-problem' : ''}">
            <div class="banner-photo">
              ${!isGeneric && plant.pictureUrl
                ? html`<img src=${plant.pictureUrl} alt="" />`
                : html`<ha-icon icon="mdi:leaf"></ha-icon>`}
            </div>
            <div class="banner-text">
              <span class="banner-state">
                ${isGeneric
                  ? isIt
                    ? 'Monitoraggio sensori'
                    : 'Sensor monitoring'
                  : plant.hasProblem
                    ? isIt
                      ? 'Attenzione richiesta'
                      : 'Attention needed'
                    : isIt
                      ? 'In salute'
                      : 'Healthy'}
              </span>
              <span class="banner-detail">
                ${isGeneric
                  ? `${plant.metrics.length} ${isIt ? 'parametri attivi' : 'active readings'}`
                  : plant.hasProblem
                    ? plant.problemSummary
                    : isIt
                      ? 'Tutti i parametri nella fascia ottimale'
                      : 'All readings within optimal range'}
              </span>
            </div>
            ${!isGeneric
              ? html`
                  <div class="banner-badge" aria-hidden="true">
                    <ha-icon icon=${plant.hasProblem ? 'mdi:alert-outline' : 'mdi:check'}></ha-icon>
                  </div>
                `
              : nothing}
          </div>

          <!-- 2. Segmented Sensor List (Range tracks shown only when Olen/HA thresholds exist) -->
          ${plant.metrics.length > 0
            ? html`
                <div class="seg-list">
                  ${plant.metrics.map((m) => {
                    const selected = activeMetric?.key === m.key;
                    const hasBounds = m.min !== null && m.max !== null;
                    const canTune = Boolean(m.minEntity || m.maxEntity || m.triggerEntity);
                    const zL = m.min !== null ? clampRangePct(m.min, m.absMin, m.absMax) : 0;
                    const zR = m.max !== null ? clampRangePct(m.max, m.absMin, m.absMax) : 100;
                    const dot =
                      m.value !== null ? clampRangePct(m.value, m.absMin, m.absMax) : 0;

                    return html`
                      <div
                        class="range-row ${m.isProblem ? 'is-problem' : ''} ${selected ? 'is-selected' : ''}"
                        role="button"
                        tabindex="0"
                        @click=${() => {
                          this._selectedMetricKey = m.key;
                        }}
                        @keydown=${(e: KeyboardEvent) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            this._selectedMetricKey = m.key;
                          }
                        }}
                      >
                        <div class="range-row-head">
                          <span class="range-row-left">
                            <ha-icon .icon=${getPlantMetricIcon(m.key)}></ha-icon>
                            <span class="range-row-label">${m.label}</span>
                          </span>
                          <span class="range-row-right">
                            ${hasBounds
                              ? html`<span class="range-bounds">${m.min}–${m.max}${m.unit}</span>`
                              : nothing}
                            <span class="range-val">${formatPlantValue(m.value, m.unit)}</span>
                            ${canTune
                              ? html`
                                  <button
                                    type="button"
                                    class="tune-mini-btn"
                                    aria-label=${isIt ? 'Modifica soglie' : 'Edit thresholds'}
                                    @click=${(e: Event) => {
                                      e.stopPropagation();
                                      this._selectedMetricKey = m.key;
                                      this._openSubSheet(m.key);
                                    }}
                                  >
                                    <ha-icon icon="mdi:tune-variant"></ha-icon>
                                  </button>
                                `
                              : nothing}
                          </span>
                        </div>

                        ${hasBounds
                          ? html`
                              <div class="range-track" aria-hidden="true">
                                <div
                                  class="range-zone"
                                  style="left: ${zL.toFixed(1)}%; width: ${Math.max(4, zR - zL).toFixed(1)}%;"
                                ></div>
                                ${m.value !== null
                                  ? html`<div class="range-marker" style="left: ${dot.toFixed(1)}%;"></div>`
                                  : nothing}
                              </div>
                            `
                          : nothing}
                      </div>
                    `;
                  })}
                </div>
              `
            : nothing}

          <!-- 3. Extra Derived Metrics (DLI, VPD, Battery) -->
          ${(() => {
            const showBattery = Boolean(this.plantConfig?.show_battery_chart);
            const visibleExtras = showBattery
              ? plant.extras
              : plant.extras.filter((ext) => ext.key !== 'battery');
            return visibleExtras.length > 0
              ? html`
                  <div class="extra-grid">
                    ${visibleExtras.map(
                      (ext) => html`
                        <button
                          type="button"
                          class="extra-pill ${ext.isProblem ? 'is-problem' : ''}"
                          @click=${() => this._openMoreInfo(ext.entity.entity_id)}
                        >
                          <span class="extra-pill-kicker">
                            <ha-icon .icon=${getPlantMetricIcon(ext.key)}></ha-icon>
                            <span>${ext.label}</span>
                          </span>
                          <span class="extra-pill-val">${ext.valueText}</span>
                        </button>
                      `,
                    )}
                  </div>
                `
              : nothing;
          })()}

          <!-- 4. Compact Shared M3E History Chart -->
            </div>
            ${hasHistoryPane && activeMetric?.historyKind
              ? html`
                  <div class="m3e-pane">
                    <m3e-history-chart
                      .hass=${this.hass}
                      .entityIds=${[activeMetric.entity.entity_id]}
                      .metricKind=${activeMetric.historyKind}
                      .unit=${activeMetric.unit}
                      .headerTitle=${activeMetric.label}
                      .compact=${true}
                    ></m3e-history-chart>
                  </div>
                `
              : nothing}
          </div>

          <footer class="c-footer">${sourceFooter}</footer>
        </div>

        <!-- Threshold Sub-Sheet (Direct sibling of .m3e-dialog-surface, functional drag handle) -->
        ${subMetric
          ? html`
              <div
                class="sub-sheet-backdrop m3e-side-pane-backdrop ${this._subSheetClosing ? 'is-closing' : ''}"
                @click=${() => this._closeSubSheet()}
              >
                <div
                  class="sub-sheet m3e-side-pane ${this._subSheetClosing ? 'is-closing' : ''}"
                  @click=${(e: Event) => e.stopPropagation()}
                >
                  <div
                    class="sheet-handle-zone"
                    role="button"
                    tabindex="0"
                    aria-label=${isIt ? 'Chiudi' : 'Close'}
                    @pointerdown=${(e: PointerEvent) => {
                      const sheet = (e.currentTarget as HTMLElement).closest('.sub-sheet') as HTMLElement | null;
                      startSheetDrag(e, sheet, () => this._closeSubSheet());
                    }}
                    @keydown=${(e: KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        this._closeSubSheet();
                      }
                    }}
                  >
                    <div class="sheet-handle" aria-hidden="true"></div>
                  </div>

                  <div class="sub-header">
                    <button
                      type="button"
                      class="icon-btn"
                      aria-label=${isIt ? 'Chiudi' : 'Close'}
                      @click=${() => this._closeSubSheet()}
                    >
                      <ha-icon icon="mdi:close"></ha-icon>
                    </button>
                    <span class="sub-title">
                      ${isIt ? 'Soglie' : 'Thresholds'} · ${subMetric.label}
                    </span>
                  </div>

                  ${(() => {
                    if (
                      subMetric.minEntity &&
                      subMetric.min !== null &&
                      subMetric.maxEntity &&
                      subMetric.max !== null
                    ) {
                      return this._renderThresholdRangeSlider(
                        subMetric.minEntity,
                        subMetric.maxEntity,
                        subMetric.min,
                        subMetric.max,
                        subMetric.absMin,
                        subMetric.absMax,
                        subMetric.unit,
                        subMetric.value,
                        isIt,
                      );
                    }
                    const liveMaxPeer =
                      subMetric.maxEntity && subMetric.max !== null
                        ? this._resolveThresholdDisplay(subMetric.maxEntity, subMetric.max, false)
                        : subMetric.max;
                    const liveMinPeer =
                      subMetric.minEntity && subMetric.min !== null
                        ? this._resolveThresholdDisplay(subMetric.minEntity, subMetric.min, true)
                        : subMetric.min;
                    return html`
                      ${subMetric.minEntity && subMetric.min !== null
                        ? this._renderThresholdSlider(
                            isIt ? 'Minimo ottimale' : 'Optimal minimum',
                            subMetric.minEntity,
                            subMetric.min,
                            subMetric.absMin,
                            subMetric.absMax,
                            subMetric.unit,
                            true,
                            liveMaxPeer,
                          )
                        : nothing}

                      ${subMetric.maxEntity && subMetric.max !== null
                        ? this._renderThresholdSlider(
                            isIt ? 'Massimo ottimale' : 'Optimal maximum',
                            subMetric.maxEntity,
                            subMetric.max,
                            subMetric.absMin,
                            subMetric.absMax,
                            subMetric.unit,
                            false,
                            liveMinPeer,
                          )
                        : nothing}
                    `;
                  })()}

                  ${subMetric.triggerEntity
                    ? html`
                        <div class="switch-row">
                          <div class="switch-text">
                            <span class="switch-title">
                              ${isIt ? 'Usa come trigger problema' : 'Use as problem trigger'}
                            </span>
                            <span class="switch-sub">
                              ${isIt
                                ? 'Segnala avviso sulla card quando fuori soglia'
                                : 'Highlight card when reading is out of range'}
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked=${String(subMetric.triggerEntity.state === 'on')}
                            class="m3e-switch ${subMetric.triggerEntity.state === 'on' ? 'is-on' : ''}"
                            @pointerdown=${(e: PointerEvent) => {
                              onM3ESwitchPointerDown(
                                e,
                                subMetric.triggerEntity!.state === 'on',
                                () => this._toggleTrigger(subMetric.triggerEntity!),
                              );
                            }}
                            @click=${() => this._toggleTrigger(subMetric.triggerEntity!)}
                          >
                            <span class="m3e-switch-thumb"></span>
                          </button>
                        </div>
                      `
                    : nothing}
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

      .dialog-header {
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .icon-btn {
        flex: 0 0 44px;
        width: 44px;
        height: 44px;
        border: 0;
        padding: 0;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface);
        display: grid;
        place-items: center;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .icon-btn:hover {
        background: color-mix(in srgb, currentColor 8%, transparent);
      }

      .icon-btn:focus-visible,
      .range-row:focus-visible,
      .tune-mini-btn:focus-visible,
      .extra-pill:focus-visible,
      .m3e-switch:focus-visible,
      .sheet-handle-zone:focus-visible {
        outline: 2px solid var(--md-sys-color-primary);
        outline-offset: 2px;
      }

      .dialog-title-wrap {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .dialog-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dialog-sub {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant);
        opacity: 0.85;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* 1. Botanical Health Banner */
      .plant-banner {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 14px;
        border-radius: 24px;
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
      }

      .plant-banner.is-problem {
        background: var(--md-sys-color-error-container);
        color: var(--md-sys-color-on-error-container);
      }

      .banner-photo {
        flex: 0 0 54px;
        width: 54px;
        height: 54px;
        border-radius: 16px;
        overflow: hidden;
        background: color-mix(in srgb, currentColor 12%, transparent);
        display: grid;
        place-items: center;
      }

      .banner-photo img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .banner-photo ha-icon {
        --mdc-icon-size: 26px;
      }

      .banner-text {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .banner-state {
        font-size: 16px;
        font-weight: 600;
        line-height: 21px;
      }

      .banner-detail {
        font-size: 13px;
        line-height: 18px;
        opacity: 0.88;
        font-variant-numeric: tabular-nums;
      }

      .banner-badge {
        flex: 0 0 32px;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background: color-mix(in srgb, currentColor 14%, transparent);
        display: grid;
        place-items: center;
      }

      .banner-badge ha-icon {
        --mdc-icon-size: 18px;
      }

      /* 2. Segmented Optimal Range List */
      .seg-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .range-row {
        width: 100%;
        padding: 13px 16px;
        border-radius: 4px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: flex;
        flex-direction: column;
        gap: 9px;
        cursor: pointer;
        transition:
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .range-row:first-child {
        border-top-left-radius: 20px;
        border-top-right-radius: 20px;
      }

      .range-row:last-child {
        border-bottom-left-radius: 20px;
        border-bottom-right-radius: 20px;
      }

      .range-row:hover {
        background: var(--md-sys-color-surface-container-highest);
      }

      .range-row.is-selected {
        background: color-mix(
          in srgb,
          var(--md-sys-color-primary-container) 48%,
          var(--md-sys-color-surface-container-high)
        );
      }

      .range-row.is-problem {
        background: color-mix(
          in srgb,
          var(--md-sys-color-error-container) 52%,
          var(--md-sys-color-surface-container-high)
        );
      }

      .range-row-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }

      .range-row-left {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }

      .range-row-left ha-icon {
        --mdc-icon-size: 20px;
        color: var(--md-sys-color-on-surface-variant);
        flex-shrink: 0;
      }

      .range-row.is-problem .range-row-left ha-icon {
        color: var(--md-sys-color-error);
      }

      .range-row-label {
        font-size: 14px;
        font-weight: 500;
      }

      .range-row-right {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
        font-variant-numeric: tabular-nums;
      }

      .range-bounds {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .range-val {
        font-size: 15px;
        font-weight: 600;
      }

      .range-row.is-problem .range-val {
        color: var(--md-sys-color-error);
      }

      .tune-mini-btn {
        width: 30px;
        height: 30px;
        border: 0;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        transition:
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast),
          color var(--m3e-spring-effects-fast);
      }

      .tune-mini-btn:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
        color: var(--md-sys-color-primary);
      }

      .tune-mini-btn:active {
        transform: scale(0.9);
      }

      .tune-mini-btn ha-icon {
        --mdc-icon-size: 17px;
      }

      .range-track {
        position: relative;
        width: 100%;
        height: 6px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest);
      }

      .range-zone {
        position: absolute;
        top: 0;
        bottom: 0;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-primary) 34%, transparent);
      }

      .range-marker {
        position: absolute;
        top: 50%;
        width: 12px;
        height: 12px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--md-sys-color-primary);
        border: 2px solid var(--md-sys-color-surface);
        transition: left var(--m3e-spring-spatial-fast);
      }

      .range-row.is-problem .range-marker {
        background: var(--md-sys-color-error);
      }

      /* 3. Extra Derived Metrics Grid */
      .extra-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
        gap: 8px;
      }

      .extra-pill {
        border: 0;
        text-align: left;
        font: inherit;
        padding: 12px 14px;
        border-radius: 18px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface);
        display: flex;
        flex-direction: column;
        gap: 3px;
        cursor: pointer;
        transition:
          background-color var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .extra-pill:hover {
        background: var(--md-sys-color-surface-container-highest);
      }

      .extra-pill:active {
        transform: scale(0.97);
      }

      .extra-pill.is-problem .extra-pill-val {
        color: var(--md-sys-color-error);
      }

      .extra-pill-kicker {
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .extra-pill-kicker ha-icon {
        --mdc-icon-size: 14px;
      }

      .extra-pill-val {
        font-size: 14.5px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      .c-footer {
        text-align: center;
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
        opacity: 0.82;
      }

      /* Threshold Sub-Sheet */
      .sub-sheet-backdrop {
        position: fixed;
        inset: 0;
        z-index: 40;
        background: rgba(0, 0, 0, 0.48);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        animation: m3e-fade-in 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .sub-sheet-backdrop.is-closing {
        pointer-events: none;
        animation: m3e-sub-fade-out 260ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      .sub-sheet {
        width: 100%;
        max-width: 440px;
        max-height: 85dvh;
        background: var(--md-sys-color-surface-container);
        color: var(--md-sys-color-on-surface);
        border-radius: 28px 28px 0 0;
        padding: 10px 20px calc(24px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        gap: 18px;
        animation: m3e-sheet-up 260ms cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      .sub-sheet.is-closing {
        animation: m3e-sub-down 280ms cubic-bezier(0.2, 0, 0, 1) forwards;
      }

      @keyframes m3e-sub-fade-out {
        from { opacity: 1; }
        to { opacity: 0; }
      }

      @keyframes m3e-sub-down {
        from { transform: translateY(0); opacity: 1; }
        to { transform: translateY(100%); opacity: 0; }
      }

      .sheet-handle-zone {
        display: flex;
        justify-content: center;
        padding: 4px 0 6px;
        cursor: grab;
        touch-action: none;
      }

      .sheet-handle-zone:active {
        cursor: grabbing;
      }

      .sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--md-sys-color-on-surface-variant) 42%, transparent);
      }

      .sub-header {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .sub-title {
        font-size: 19px;
        font-weight: 500;
      }

      .slider-block {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .slider-label-row {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        font-size: 13.5px;
        color: var(--md-sys-color-on-surface-variant);
      }

      .slider-label-row strong {
        font-size: 16px;
        color: var(--md-sys-color-on-surface);
        font-variant-numeric: tabular-nums;
      }

      .range-chips-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-top: 2px;
      }

      .range-chip {
        font-size: 11px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        padding: 3px 8px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
      }

      .range-chip.is-current {
        background: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }

      .switch-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 16px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high);
      }

      .switch-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .switch-title {
        font-size: 14px;
        font-weight: 500;
      }

      .switch-sub {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
      }

    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-plant-popup': M3EPlantPopup;
  }
}
