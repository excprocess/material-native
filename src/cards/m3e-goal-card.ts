import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { executeNavigationTarget } from '../utils/navigation';
import {
  evaluateGoalStatus,
  getSleepStagesPreset,
  type M3eGoalCardConfig,
} from '../utils/goal-core';
import '../components/m3e-goal-popup';

@customElement('m3e-goal-card')
export class M3EGoalCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3eGoalCardConfig;
  @state() private _popupMounted = false;
  @state() private _popupOpen = false;
  @state() private _originRect: DOMRect | null = null;

  public setConfig(config: M3eGoalCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-goal-card: entity obbligatoria');
    }
    this._config = {
      ...config,
      value_format: config.value_format ?? 'auto',
      goal_direction: config.goal_direction ?? 'at_least',
      unmet_tone: config.unmet_tone ?? 'tertiary',
      tap_action: config.tap_action ?? 'popup',
    };
  }

  public getCardSize(): number {
    return 3;
  }

  public getGridOptions() {
    return {
      rows: 'auto' as const,
      min_rows: 2,
      columns: 6,
      min_columns: 4,
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-goal-card-editor');
    return document.createElement('m3e-goal-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3eGoalCardConfig {
    const isIt = getLocale(hass) === 'it';
    const states = hass?.states ?? {};
    const sleepEntity =
      Object.keys(states).find((id) => id.startsWith('sensor.') && id.includes('sleep')) ??
      Object.keys(states).find((id) => id.startsWith('sensor.')) ??
      'sensor.sleep_duration';
    return {
      type: 'custom:m3e-goal-card',
      entity: sleepEntity,
      name: isIt ? 'Durata sonno' : 'Sleep duration',
      value_format: 'auto',
      goal_direction: 'at_least',
      target_value: 480,
      unmet_tone: 'tertiary',
      breakdown_title: isIt ? 'Fasi del sonno' : 'Sleep stages',
      breakdown: getSleepStagesPreset(isIt),
    };
  }

  private _openPopup(origin?: DOMRect | null): void {
    this._originRect = origin ?? null;
    this._popupMounted = true;
    this._popupOpen = true;
  }

  private _handleAction(action: M3eGoalCardConfig['tap_action'], origin?: DOMRect | null): void {
    if (!this._config || action === 'none') return;
    if (action === 'navigate' && this._config.navigation_path && this.hass) {
      executeNavigationTarget(this, this.hass, this._config.navigation_path);
      return;
    }
    if (action === 'more-info') {
      this.dispatchEvent(
        new CustomEvent('hass-more-info', {
          bubbles: true,
          composed: true,
          detail: { entityId: this._config.entity },
        }),
      );
      return;
    }
    this._openPopup(origin);
  }

  protected render() {
    if (!this._config) return nothing;
    const cfg = this._config;
    const isIt = getLocale(this.hass) === 'it';
    const ent = cfg.entity ? this.hass?.states?.[cfg.entity] : undefined;
    const status = evaluateGoalStatus(this.hass, cfg);

    const title =
      cfg.name?.trim() ||
      (ent?.attributes?.friendly_name as string | undefined) ||
      cfg.entity;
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

    const stateClass = status.isUnavailable
      ? 'is-unavailable'
      : status.isMet
        ? 'is-met'
        : `is-unmet tone-${cfg.unmet_tone ?? 'tertiary'}`;
    const clickable = cfg.tap_action !== 'none';

    return html`
      <ha-card
        class="goal-card ${stateClass} ${clickable ? 'is-clickable' : ''}"
        role=${clickable ? 'button' : 'region'}
        tabindex=${clickable ? '0' : '-1'}
        aria-label=${`${title}: ${status.formattedCurrent}, ${pillText}`}
        @pointerdown=${clickable ? m3ePress : nothing}
        @click=${(e: Event) => {
          if (!clickable) return;
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          this._handleAction(cfg.tap_action ?? 'popup', rect);
        }}
        @keydown=${(e: KeyboardEvent) => {
          if (!clickable) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            this._handleAction(cfg.tap_action ?? 'popup', rect);
          }
        }}
      >
        <div class="goal-head">
          <span class="goal-title">${title}</span>
          <div class="goal-value">${status.formattedCurrent}</div>
        </div>

        <span class="goal-status-pill">${pillText}</span>
      </ha-card>

      ${this._popupMounted
        ? html`
            <m3e-goal-popup
              .hass=${this.hass}
              .config=${cfg}
              .open=${this._popupOpen}
              .originRect=${this._originRect}
              @m3e-close=${() => {
                this._popupOpen = false;
              }}
              @m3e-closed=${() => {
                this._popupMounted = false;
                this._popupOpen = false;
              }}
            ></m3e-goal-popup>
          `
        : nothing}
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
        container-type: inline-size;
      }

      .goal-card {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
        padding: 20px;
        border-radius: var(--md-sys-shape-corner-extra-large, 28px);
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        overflow: hidden;
        outline: none;
        transition:
          background-color 220ms cubic-bezier(0.2, 0, 0, 1),
          color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .goal-card.is-clickable {
        cursor: pointer;
      }

      .goal-card:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #a8c7fa);
        outline-offset: 2px;
      }

      /* State 1: Goal met (tonal calm) */
      .goal-card.is-met,
      .goal-card.is-unavailable {
        background: var(--md-sys-color-surface-container-low, #1b1b1f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .goal-card.is-met .goal-title,
      .goal-card.is-unavailable .goal-title {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .goal-card.is-met .goal-status-pill {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .goal-card.is-unavailable .goal-status-pill {
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      /* State 2: Goal NOT met (expressive emphasis + inverted high-contrast pill) */
      .goal-card.is-unmet.tone-tertiary {
        background: var(--md-sys-color-tertiary-container, #523c73);
        color: var(--md-sys-color-on-tertiary-container, #eedbff);
      }

      .goal-card.is-unmet.tone-tertiary .goal-status-pill {
        background: var(--md-sys-color-on-tertiary-container, #eedbff);
        color: var(--md-sys-color-tertiary-container, #523c73);
      }

      .goal-card.is-unmet.tone-error {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .goal-card.is-unmet.tone-error .goal-status-pill {
        background: var(--md-sys-color-on-error-container, #ffdad6);
        color: var(--md-sys-color-error-container, #93000a);
      }

      .goal-card.is-unmet.tone-secondary {
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .goal-card.is-unmet.tone-secondary .goal-status-pill {
        background: var(--md-sys-color-on-secondary-container, #d7e3f7);
        color: var(--md-sys-color-secondary-container, #3a485b);
      }

      .goal-head {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
        max-width: 100%;
      }

      .goal-title {
        font-size: 14px;
        font-weight: 500;
        line-height: 1.3;
        opacity: 0.9;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .goal-value {
        font-size: 40px;
        line-height: 1;
        font-weight: 500;
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .goal-status-pill {
        display: inline-flex;
        align-items: center;
        padding: 8px 16px;
        border-radius: 9999px;
        font-size: 13px;
        font-weight: 600;
        line-height: 1.2;
        max-width: 100%;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      @container (max-width: 240px) {
        .goal-card {
          padding: 16px;
          gap: 12px;
        }
        .goal-value {
          font-size: 32px;
        }
        .goal-status-pill {
          padding: 6px 12px;
          font-size: 12px;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .goal-card {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-goal-card': M3EGoalCard;
  }
}
