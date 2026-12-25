import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { triggerHaptic } from '../utils/haptics';
import {
  convertFromInternalDuration,
  evaluateBreakdownItems,
  evaluateGoalStatus,
  formatGoalValue,
  resolveGoalSubtitle,
  type M3eGoalBreakdownResolved,
  type M3eGoalCardConfig,
  type M3eGoalStatusResult,
} from '../utils/goal-core';
import './m3e-dialog';
import './m3e-sub-sheet';
import './m3e-popup-header';
import './m3e-slider';
import './m3e-device-selectors';
import './m3e-history-chart';

@customElement('m3e-goal-popup')
export class M3EGoalPopup extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public config?: M3eGoalCardConfig;
  @property({ type: Boolean }) public open = false;
  @property({ attribute: false }) public originRect?: DOMRect | null;

  @state() private _optimisticTarget: number | null = null;
  @state() private _optimisticTargetMax: number | null = null;
  @state() private _tuneMounted = false;
  @state() private _tuneOpen = false;

  private _commitTimer: number | null = null;
  private _clearOptimisticTimer: number | null = null;

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._commitTimer !== null) window.clearTimeout(this._commitTimer);
    if (this._clearOptimisticTimer !== null) window.clearTimeout(this._clearOptimisticTimer);
  }

  private _close(): void {
    this._tuneOpen = false;
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: false, composed: false }));
  }

  private _onClosed(): void {
    this._tuneMounted = false;
    this._tuneOpen = false;
    this._optimisticTarget = null;
    this._optimisticTargetMax = null;
    this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: false, composed: false }));
  }

  private _commitNumberEntity(
    entityId: string | undefined,
    internalVal: number,
    isDuration: boolean,
    targetUnit: string,
  ): void {
    if (!this.hass || !entityId) return;
    const domain = entityId.startsWith('input_number.') ? 'input_number' : 'number';
    const nativeVal = isDuration
      ? convertFromInternalDuration(internalVal, targetUnit)
      : Number(internalVal.toFixed(2));
    void this.hass.callService(domain, 'set_value', {
      entity_id: entityId,
      value: nativeVal,
    });
  }

  private _stepTarget(delta: number, status: M3eGoalStatusResult): void {
    if (!this.config) return;
    const next = Math.max(
      status.minBound,
      Math.min(status.maxBound, Number((status.target + delta * status.step).toFixed(4))),
    );
    if (next === status.target) return;
    triggerHaptic('selection');
    this._optimisticTarget = next;

    if (this.config.target_entity) {
      if (this._commitTimer !== null) window.clearTimeout(this._commitTimer);
      this._commitTimer = window.setTimeout(() => {
        this._commitTimer = null;
        this._commitNumberEntity(
          this.config?.target_entity,
          next,
          status.isDuration,
          status.targetEntityUnit,
        );
      }, 180);
      if (this._clearOptimisticTimer !== null) window.clearTimeout(this._clearOptimisticTimer);
      this._clearOptimisticTimer = window.setTimeout(() => {
        this._optimisticTarget = null;
        this._clearOptimisticTimer = null;
      }, 10000);
    }
  }

  private _openTuneSheet(): void {
    this._tuneMounted = true;
    this._tuneOpen = true;
  }

  private _renderBreakdownRow(row: M3eGoalBreakdownResolved, isIt: boolean) {
    const statusLabel =
      row.status === 'typical'
        ? isIt
          ? 'Tipico'
          : 'Typical'
        : row.status === 'low'
          ? isIt
            ? 'Basso'
            : 'Low'
          : row.status === 'high'
            ? isIt
              ? 'Alto'
              : 'High'
            : '';

    const metaParts: string[] = [row.label];
    if (row.percent !== null) metaParts.push(`${row.percent}%`);
    if (row.formattedValue && row.formattedValue !== '—') metaParts.push(row.formattedValue);

    return html`
      <div class="bd-row" data-breakdown-status=${row.status ?? 'none'}>
        <div class="bd-head">
          <span class="bd-meta">${metaParts.join(' • ')}</span>
          ${statusLabel
            ? html`<span class="bd-status-pill is-${row.status}">${statusLabel}</span>`
            : nothing}
        </div>
        <div class="bd-bar-wrap">
          <div class="bd-track">
            <div
              class="bd-fill tone-${row.tone}"
              style="width: ${Math.max(row.barPct > 0 ? 4 : 0, row.barPct).toFixed(1)}%;"
            ></div>
          </div>
          ${row.hasTypicalRange
            ? html`
                <div
                  class="bd-typical-overlay tone-${row.tone}"
                  style="left: ${row.typicalLeftPct.toFixed(1)}%; width: ${row.typicalWidthPct.toFixed(1)}%;"
                  aria-hidden="true"
                ></div>
              `
            : nothing}
        </div>
      </div>
    `;
  }

  private _renderTuneSubSheet(
    status: M3eGoalStatusResult,
    breakdown: M3eGoalBreakdownResolved[],
    isIt: boolean,
  ) {
    if (!this._tuneMounted || !this.config) return nothing;
    const cfg = this.config;
    const direction = cfg.goal_direction ?? 'at_least';
    const isRange = direction === 'range' && status.targetMax !== null;
    const editableRanges = breakdown.filter((b) => b.minEntity && b.maxEntity);
    const fmt = (v: number) =>
      formatGoalValue(v, {
        isDuration: status.isDuration,
        format: cfg.value_format ?? 'auto',
        unit: status.unit,
        locale: isIt ? 'it' : 'en',
        padMinutes: true,
      });

    return html`
      <m3e-sub-sheet
        slot="side-pane"
        .open=${this._tuneOpen}
        .sheetTitle=${isIt ? 'Impostazioni obiettivo' : 'Goal settings'}
        .subtitle=${cfg.name || (isIt ? 'Regola target e soglie' : 'Adjust target & thresholds')}
        @m3e-close=${() => {
          this._tuneOpen = false;
        }}
        @m3e-sub-closed=${() => {
          this._tuneMounted = false;
          this._tuneOpen = false;
        }}
      >
        <div class="tune-body">
          ${cfg.target_entity
            ? html`
                <div class="tune-block">
                  <div class="tune-row-head">
                    <span>${isIt ? 'Obiettivo principale' : 'Primary target'}</span>
                    <strong>${status.formattedTarget}</strong>
                  </div>
                  ${isRange
                    ? html`
                        <m3e-slider
                          mode="range"
                          size="standard"
                          .min=${status.minBound}
                          .max=${status.maxBound}
                          .step=${status.step}
                          .valueStart=${status.target}
                          .valueEnd=${status.targetMax!}
                          .showValueLabel=${true}
                          .formatValue=${fmt}
                          @m3e-slider-input=${(
                            e: CustomEvent<{ valueStart?: number; valueEnd?: number; changed?: 'start' | 'end' }>,
                          ) => {
                            if (e.detail.changed === 'start' && typeof e.detail.valueStart === 'number') {
                              this._optimisticTarget = e.detail.valueStart;
                            } else if (e.detail.changed === 'end' && typeof e.detail.valueEnd === 'number') {
                              this._optimisticTargetMax = e.detail.valueEnd;
                            }
                          }}
                          @m3e-slider-change=${(
                            e: CustomEvent<{ valueStart?: number; valueEnd?: number; changed?: 'start' | 'end' }>,
                          ) => {
                            if (e.detail.changed === 'start' && typeof e.detail.valueStart === 'number') {
                              this._commitNumberEntity(
                                cfg.target_entity,
                                e.detail.valueStart,
                                status.isDuration,
                                status.targetEntityUnit,
                              );
                            } else if (e.detail.changed === 'end' && typeof e.detail.valueEnd === 'number') {
                              this._commitNumberEntity(
                                cfg.target_max_entity,
                                e.detail.valueEnd,
                                status.isDuration,
                                status.targetEntityUnit,
                              );
                            }
                          }}
                        ></m3e-slider>
                      `
                    : html`
                        <m3e-slider
                          mode="standard"
                          size="standard"
                          .min=${status.minBound}
                          .max=${status.maxBound}
                          .step=${status.step}
                          .value=${status.target}
                          .showValueLabel=${true}
                          .formatValue=${fmt}
                          @m3e-slider-input=${(e: CustomEvent<{ value: number }>) => {
                            this._optimisticTarget = e.detail.value;
                          }}
                          @m3e-slider-change=${(e: CustomEvent<{ value: number }>) => {
                            this._optimisticTarget = e.detail.value;
                            this._commitNumberEntity(
                              cfg.target_entity,
                              e.detail.value,
                              status.isDuration,
                              status.targetEntityUnit,
                            );
                          }}
                        ></m3e-slider>
                      `}
                </div>
              `
            : html`
                <div class="tune-static-note">
                  <div class="tune-row-head">
                    <span>${isIt ? 'Obiettivo configurato' : 'Configured target'}</span>
                    <strong>${status.formattedTarget}</strong>
                  </div>
                  <p class="tune-hint">
                    ${isIt
                      ? 'Target statico da configurazione card. Collega una target_entity (input_number / number) per salvarlo direttamente in Home Assistant.'
                      : 'Static target from card config. Link a target_entity (input_number / number) to persist changes directly in Home Assistant.'}
                  </p>
                </div>
              `}

          ${editableRanges.map((b) => {
            const minEnt = b.minEntity!;
            const maxEnt = b.maxEntity!;
            const lo = Number(minEnt.attributes?.min ?? 0);
            const hi = Number(maxEnt.attributes?.max ?? 100);
            const st = Number(minEnt.attributes?.step ?? 1);
            return html`
              <div class="tune-block">
                <div class="tune-row-head">
                  <span>${b.label}</span>
                  <strong>${b.typicalMin}% – ${b.typicalMax}%</strong>
                </div>
                <m3e-slider
                  mode="range"
                  size="standard"
                  .min=${lo}
                  .max=${hi}
                  .step=${st}
                  .valueStart=${b.typicalMin ?? lo}
                  .valueEnd=${b.typicalMax ?? hi}
                  .unit=${'%'}
                  .showValueLabel=${true}
                  @m3e-slider-change=${(
                    e: CustomEvent<{ valueStart?: number; valueEnd?: number; changed?: 'start' | 'end' }>,
                  ) => {
                    if (e.detail.changed === 'start' && typeof e.detail.valueStart === 'number') {
                      this._commitNumberEntity(minEnt.entity_id, e.detail.valueStart, false, '%');
                    } else if (e.detail.changed === 'end' && typeof e.detail.valueEnd === 'number') {
                      this._commitNumberEntity(maxEnt.entity_id, e.detail.valueEnd, false, '%');
                    }
                  }}
                ></m3e-slider>
              </div>
            `;
          })}
        </div>
      </m3e-sub-sheet>
    `;
  }

  protected render() {
    if (!this.config) return nothing;
    const cfg = this.config;
    const isIt = getLocale(this.hass) === 'it';
    const ent = cfg.entity ? this.hass?.states?.[cfg.entity] : undefined;
    const status = evaluateGoalStatus(
      this.hass,
      cfg,
      this._optimisticTarget,
      this._optimisticTargetMax,
    );
    const breakdown = evaluateBreakdownItems(this.hass, cfg, status);
    const hasAnyTypical = breakdown.some((b) => b.hasTypicalRange);

    const title =
      cfg.name?.trim() ||
      (ent?.attributes?.friendly_name as string | undefined) ||
      cfg.entity ||
      (isIt ? 'Obiettivo' : 'Goal');
    const customSub = resolveGoalSubtitle(this.hass, cfg);
    const subtitle = customSub || `${isIt ? 'Obiettivo' : 'Target'} ${status.formattedTarget}`;

    const metLabel = cfg.met_label?.trim() || (isIt ? 'Obiettivo raggiunto' : 'Goal reached');
    const unmetLabel =
      cfg.unmet_label?.trim() || (isIt ? 'Obiettivo non raggiunto' : 'Goal not reached');
    const pillText = status.isUnavailable
      ? isIt
        ? 'Non disponibile'
        : 'Unavailable'
      : status.isMet
        ? metLabel
        : unmetLabel;

    const unmetTone = cfg.unmet_tone ?? 'tertiary';
    const hasHistory = Boolean(cfg.show_history_bar && cfg.entity);
    const hasSelectors = Boolean(cfg.show_device_selectors && cfg.entity);
    const hasRightPane = breakdown.length > 0 || hasHistory || hasSelectors;
    const isRangeGoal = (cfg.goal_direction ?? 'at_least') === 'range';
    const canDecrement = !isRangeGoal && status.target - status.step >= status.minBound - 0.001;
    const canIncrement = !isRangeGoal && status.target + status.step <= status.maxBound + 0.001;

    return html`
      <m3e-dialog
        .open=${this.open}
        .archetype=${hasRightPane ? 'two-pane' : 'single'}
        .draggable=${true}
        .hasSidePane=${this._tuneOpen}
        .mobileMode=${cfg.popup_fullscreen ? 'fullscreen' : 'auto'}
        .originRect=${this.originRect ?? null}
        @m3e-close=${() => this._close()}
        @m3e-closed=${() => this._onClosed()}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .entityId=${cfg.entity}
          .headerConfig=${cfg.popup_header}
          .defaultTitle=${title}
          .subtitle=${subtitle}
          @m3e-close=${() => this._close()}
        >
          <button
            slot="actions"
            type="button"
            class="tune-action-btn"
            aria-label=${isIt ? 'Impostazioni obiettivo' : 'Goal settings'}
            @pointerdown=${m3ePress}
            @click=${() => this._openTuneSheet()}
          >
            <ha-icon icon="mdi:tune"></ha-icon>
          </button>
        </m3e-popup-header>

        <div slot="primary" class="goal-primary-col">
          <div class="hero-block">
            <div class="hero-value">${status.formattedCurrent}</div>
            <span
              class="hero-status-pill ${status.isUnavailable ? 'is-unavail' : status.isMet ? 'is-met' : `is-unmet tone-${unmetTone}`}"
            >
              ${pillText}
            </span>
          </div>

          <!-- M3E Connected Button Group Goal Stepper -->
          <div class="goal-stepper" role="group" aria-label=${isIt ? 'Regola obiettivo' : 'Adjust goal'}>
            <button
              type="button"
              class="stepper-btn is-minus"
              aria-label=${isIt ? 'Diminuisci obiettivo' : 'Decrease goal'}
              ?disabled=${!canDecrement}
              @pointerdown=${m3ePress}
              @click=${() => this._stepTarget(-1, status)}
            >
              <ha-icon icon="mdi:minus"></ha-icon>
            </button>

            <button
              type="button"
              class="stepper-center"
              @pointerdown=${m3ePress}
              @click=${() => this._openTuneSheet()}
            >
              <ha-icon class="stepper-flag" icon="mdi:flag-outline"></ha-icon>
              <span class="stepper-label">
                ${isIt ? 'Obiettivo' : 'Goal'} ${status.formattedTarget}
              </span>
            </button>

            <button
              type="button"
              class="stepper-btn is-plus"
              aria-label=${isIt ? 'Aumenta obiettivo' : 'Increase goal'}
              ?disabled=${!canIncrement}
              @pointerdown=${m3ePress}
              @click=${() => this._stepTarget(1, status)}
            >
              <ha-icon icon="mdi:plus"></ha-icon>
            </button>
          </div>
        </div>

        ${hasRightPane
          ? html`
              <div slot="secondary" class="goal-secondary-col">
                ${breakdown.length > 0
                  ? html`
                      <section class="breakdown-section">
                        <div class="breakdown-header">
                          <h3 class="breakdown-title">
                            ${cfg.breakdown_title?.trim() || (isIt ? 'Dettaglio' : 'Breakdown')}
                          </h3>
                          ${hasAnyTypical
                            ? html`
                                <span class="breakdown-legend">
                                  ${cfg.breakdown_legend?.trim() ||
                                  (isIt ? 'Intervallo tipico tratteggiato' : 'Dashed typical range')}
                                </span>
                              `
                            : nothing}
                        </div>
                        <div class="breakdown-list">
                          ${breakdown.map((row) => this._renderBreakdownRow(row, isIt))}
                        </div>
                      </section>
                    `
                  : nothing}

                ${hasHistory
                  ? html`
                      <m3e-history-chart
                        .hass=${this.hass}
                        .entityIds=${[cfg.entity]}
                        .headerTitle=${title}
                        .compact=${true}
                      ></m3e-history-chart>
                    `
                  : nothing}

                ${hasSelectors
                  ? html`
                      <m3e-device-selectors
                        .hass=${this.hass}
                        .entityId=${cfg.entity}
                      ></m3e-device-selectors>
                    `
                  : nothing}
              </div>
            `
          : nothing}

        ${this._renderTuneSubSheet(status, breakdown, isIt)}
      </m3e-dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .tune-action-btn {
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        border: 0;
        padding: 0;
        display: grid;
        place-items: center;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        cursor: pointer;
      }

      .tune-action-btn ha-icon {
        --mdc-icon-size: 20px;
        width: 20px;
        height: 20px;
        display: inline-flex;
      }

      .goal-primary-col {
        display: flex;
        flex-direction: column;
        gap: 20px;
        min-width: 0;
      }

      .hero-block {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 12px;
      }

      .hero-value {
        font-size: clamp(40px, 9vw, 52px);
        line-height: 1;
        font-weight: 500;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .hero-status-pill {
        display: inline-flex;
        align-items: center;
        padding: 8px 16px;
        border-radius: 9999px;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.01em;
      }

      .hero-status-pill.is-met {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .hero-status-pill.is-unmet.tone-tertiary {
        background: var(--md-sys-color-tertiary-container, #523c73);
        color: var(--md-sys-color-on-tertiary-container, #eedbff);
      }

      .hero-status-pill.is-unmet.tone-error {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .hero-status-pill.is-unmet.tone-secondary {
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .hero-status-pill.is-unavail {
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      /* M3E Connected Button Group Goal Stepper */
      .goal-stepper {
        display: flex;
        align-items: center;
        gap: 2px;
        width: 100%;
      }

      .stepper-btn {
        flex: 0 0 56px;
        width: 56px;
        height: 48px;
        border: 0;
        padding: 0;
        display: grid;
        place-items: center;
        cursor: pointer;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        background: var(--md-sys-color-surface-container-high, #29292f);
      }

      .stepper-btn.is-minus {
        border-radius: 9999px 8px 8px 9999px;
      }

      .stepper-btn.is-plus {
        border-radius: 8px 9999px 9999px 8px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .stepper-btn:disabled {
        opacity: 0.38;
        cursor: default;
        pointer-events: none;
      }

      .stepper-btn ha-icon {
        --mdc-icon-size: 20px;
        width: 20px;
        height: 20px;
        display: inline-flex;
      }

      .stepper-center {
        flex: 1 1 auto;
        min-width: 0;
        height: 48px;
        border: 0;
        border-radius: 8px;
        padding: 0 14px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        font-family: inherit;
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .stepper-flag {
        --mdc-icon-size: 18px;
        width: 18px;
        height: 18px;
        display: inline-flex;
        color: var(--md-sys-color-primary, #a8c7fa);
        flex-shrink: 0;
      }

      /* Secondary / Breakdown section */
      .goal-secondary-col {
        display: flex;
        flex-direction: column;
        gap: 18px;
        min-width: 0;
      }

      .breakdown-section {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding-top: 16px;
        border-top: 1px solid var(--md-sys-color-outline-variant, rgba(128, 128, 128, 0.24));
      }

      @media (min-width: 840px) {
        .breakdown-section {
          padding-top: 0;
          border-top: 0;
        }
      }

      .breakdown-header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        flex-wrap: wrap;
      }

      .breakdown-title {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .breakdown-legend {
        font-size: 11.5px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .breakdown-list {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .bd-row {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .bd-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .bd-meta {
        font-size: 13.5px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .bd-status-pill {
        flex-shrink: 0;
        padding: 3px 10px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 600;
      }

      .bd-status-pill.is-typical {
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .bd-status-pill.is-low,
      .bd-status-pill.is-high {
        background: var(--md-sys-color-tertiary-container, #523c73);
        color: var(--md-sys-color-on-tertiary-container, #eedbff);
      }

      .bd-bar-wrap {
        position: relative;
        height: 32px;
        width: 100%;
      }

      .bd-track {
        position: relative;
        width: 100%;
        height: 32px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        overflow: hidden;
      }

      .bd-fill {
        height: 100%;
        border-radius: 9999px;
        transition: width 260ms var(--m3e-spring-spatial-fast, cubic-bezier(0.2, 0, 0, 1));
      }

      .bd-fill.tone-primary {
        background: var(--md-sys-color-primary, #a8c7fa);
      }
      .bd-fill.tone-primary-container {
        background: var(--md-sys-color-primary-container, #38497e);
      }
      .bd-fill.tone-secondary {
        background: var(--md-sys-color-secondary, #bbc7db);
      }
      .bd-fill.tone-tertiary {
        background: var(--md-sys-color-tertiary, #d7bafa);
      }
      .bd-fill.tone-error {
        background: var(--md-sys-color-error, #ffb4ab);
      }

      .bd-typical-overlay {
        position: absolute;
        top: -4px;
        bottom: -4px;
        border-radius: 9999px;
        border: 2px dashed color-mix(in srgb, var(--md-sys-color-on-surface, #e3e2e6) 75%, transparent);
        background: color-mix(in srgb, var(--md-sys-color-secondary-container, #3a485b) 42%, transparent);
        pointer-events: none;
        box-sizing: border-box;
      }

      .bd-typical-overlay.tone-tertiary {
        background: color-mix(in srgb, var(--md-sys-color-tertiary-container, #523c73) 42%, transparent);
      }

      .bd-typical-overlay.tone-primary,
      .bd-typical-overlay.tone-primary-container {
        background: color-mix(in srgb, var(--md-sys-color-primary-container, #38497e) 42%, transparent);
      }

      /* Tune Sub-Sheet */
      .tune-body {
        display: flex;
        flex-direction: column;
        gap: 20px;
        padding-top: 8px;
      }

      .tune-block {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .tune-row-head {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        font-size: 13.5px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .tune-row-head strong {
        font-size: 16px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .tune-static-note {
        padding: 16px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .tune-hint {
        margin: 0;
        font-size: 12.5px;
        line-height: 1.45;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      @media (prefers-reduced-motion: reduce) {
        .bd-fill {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-goal-popup': M3EGoalPopup;
  }
}
