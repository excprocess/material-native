import { LitElement, css, html, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import { triggerHaptic } from '../utils/haptics';
import {
  OPTIMISTIC_PROP,
  OptimisticStateController,
} from '../controllers/optimistic-state-controller';
import './m3e-loading-indicator';

const ON_STATES = new Set(['on', 'open', 'unlocked', 'playing', 'active', 'home']);
const THUMB_TRAVEL_PX = 140;

@customElement('m3e-toggle-control')
export class M3EToggleControl extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId = '';
  @property({ type: String }) public icon?: string;
  @property({ type: String }) public stateLabel?: string;
  @property({ type: Boolean }) public disabled = false;
  @property({ type: Boolean }) public pending = false;

  @state() private _dragging = false;
  @state() private _dragY = 0;

  private _pointerId: number | null = null;
  private _startY = 0;
  private _baseY = 0;
  private _hasDragged = false;
  private _lastCrossedOn: boolean | null = null;
  private readonly _pending = new PendingActionController(this);
  private readonly _optimistic = new OptimisticStateController<boolean>(this);

  private get _entity(): HassEntity | undefined {
    return this.hass && this.entityId ? this.hass.states[this.entityId] : undefined;
  }

  private get _isOn(): boolean {
    const raw = String(this._entity?.state ?? '').toLowerCase();
    return this._optimistic.resolve(ON_STATES.has(raw));
  }

  private get _isUnavailable(): boolean {
    const ent = this._entity;
    return !ent || ent.state === 'unavailable' || ent.state === 'unknown';
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('hass') && this.entityId && this.hass) {
      const raw = String(this.hass.states[this.entityId]?.state ?? '').toLowerCase();
      this._pending.sync('toggle', raw);
      this._optimistic.syncFromHass(ON_STATES.has(raw));
    }
    if (
      changedProps.has('entityId') ||
      changedProps.has('icon') ||
      changedProps.has('stateLabel') ||
      changedProps.has('disabled') ||
      changedProps.has('pending') ||
      changedProps.has('_dragging') ||
      changedProps.has('_dragY') ||
      changedProps.has(PENDING_PROP) ||
      changedProps.has(OPTIMISTIC_PROP)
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

  private _commit(turnOn: boolean): void {
    if (this.disabled || this._isUnavailable) return;
    const raw = String(this._entity?.state ?? '').toLowerCase();
    this._optimistic.commit(turnOn, 10000, ON_STATES.has(raw));
    triggerHaptic('medium');
    const ev = new CustomEvent<{ entityId: string; turnOn: boolean }>('m3e-toggle-change', {
      bubbles: true,
      composed: true,
      cancelable: true,
      detail: { entityId: this.entityId, turnOn },
    });
    if (!this.dispatchEvent(ev)) return;
    if (!this.hass || !this.entityId) return;

    const curState = String(this._entity?.state ?? '');
    this._pending.start('toggle', curState);
    const domain = this.entityId.split('.')[0];
    if (domain === 'lock') {
      this.hass.callService('lock', turnOn ? 'unlock' : 'lock', { entity_id: this.entityId });
    } else if (domain === 'cover') {
      this.hass.callService('cover', turnOn ? 'open_cover' : 'close_cover', {
        entity_id: this.entityId,
      });
    } else if (domain === 'valve') {
      this.hass.callService('valve', turnOn ? 'open_valve' : 'close_valve', {
        entity_id: this.entityId,
      });
    } else {
      this.hass.callService(domain, turnOn ? 'turn_on' : 'turn_off', {
        entity_id: this.entityId,
      });
    }
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this.disabled || this._isUnavailable) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this._pointerId = e.pointerId;
    this._startY = e.clientY;
    this._baseY = this._isOn ? 0 : THUMB_TRAVEL_PX;
    this._dragY = this._baseY;
    this._lastCrossedOn = this._isOn;
    this._hasDragged = false;
    triggerHaptic('light');
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    const dy = e.clientY - this._startY;
    if (!this._hasDragged && Math.abs(dy) > 4) {
      this._hasDragged = true;
      this._dragging = true;
    }
    if (this._hasDragged) {
      this._dragY = Math.max(0, Math.min(THUMB_TRAVEL_PX, this._baseY + dy));
      const crossedOn = this._dragY < THUMB_TRAVEL_PX / 2;
      if (this._lastCrossedOn !== null && crossedOn !== this._lastCrossedOn) {
        this._lastCrossedOn = crossedOn;
        triggerHaptic('medium');
      }
    }
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const wasDrag = this._hasDragged;
    const finalY = this._dragY;
    this._pointerId = null;
    this._hasDragged = false;
    this._dragging = false;
    if (wasDrag) {
      this._commit(finalY < THUMB_TRAVEL_PX / 2);
    } else {
      this._commit(!this._isOn);
    }
  };

  private _onPointerCancel = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    this._pointerId = null;
    this._hasDragged = false;
    this._dragging = false;
  };

  private _resolveLabel(): string {
    if (this.stateLabel !== undefined) return this.stateLabel;
    const ent = this._entity;
    if (this._isUnavailable) return 'Offline';
    if (ent && this.hass && typeof this.hass.formatEntityState === 'function') {
      const formatted = this.hass.formatEntityState(ent);
      if (formatted) return formatted;
    }
    return this._isOn ? 'On' : 'Off';
  }

  protected render() {
    const isOn = this._isOn;
    const visualOn = this._dragging ? this._dragY < THUMB_TRAVEL_PX / 2 : isOn;
    const isPending = this.pending || this._pending.isPending('toggle');
    const isDisabled = this.disabled || this._isUnavailable;
    const label = this._resolveLabel();
    const thumbStyle = this._dragging ? `transform: translateY(${this._dragY}px);` : '';

    return html`
      <div class="switch-stage">
        <div
          class="vertical-switch ${visualOn ? 'is-on' : 'is-off'} ${this._dragging ? 'is-dragging' : ''} ${isDisabled ? 'is-disabled' : ''}"
          role="switch"
          tabindex=${isDisabled ? '-1' : '0'}
          aria-checked=${String(isOn)}
          aria-disabled=${String(isDisabled)}
          aria-label=${label}
          @pointerdown=${this._onPointerDown}
          @pointermove=${this._onPointerMove}
          @pointerup=${this._onPointerUp}
          @pointercancel=${this._onPointerCancel}
          @keydown=${(e: KeyboardEvent) => {
            if (isDisabled) return;
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              this._commit(!isOn);
            }
          }}
        >
          <div class="switch-thumb" style=${thumbStyle}>
            ${isPending
              ? html`<m3e-loading-indicator size="28"></m3e-loading-indicator>`
              : this.icon
                ? html`<ha-icon .icon=${this.icon}></ha-icon>`
                : html`
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M13 3h-2v10h2V3Zm4.83 2.17-1.42 1.42A6.92 6.92 0 0 1 19 12a7 7 0 1 1-11.41-5.41L6.17 5.17A8.93 8.93 0 0 0 3 12a9 9 0 0 0 18 0c0-2.74-1.23-5.18-3.17-6.83Z"
                      />
                    </svg>
                  `}
          </div>
        </div>

        <span class="switch-readout">${label}</span>
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
      }

      .switch-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 24px;
        padding: 8px 0;
      }

      /* Vertical Morphing Track: 28px rounded rect (Off) <-> 88px full pill (On) */
      .vertical-switch {
        position: relative;
        flex: 0 0 auto;
        margin-inline: auto;
        width: 176px;
        height: 316px;
        padding: 12px;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
        touch-action: none;
        outline: none;
        box-sizing: border-box;
        border-radius: 28px;
        background: var(--md-sys-color-surface-container-highest, #323236);
        transition:
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default);
      }

      .vertical-switch.is-on {
        border-radius: 88px;
        background: var(--md-sys-color-primary-container, #2c3554);
      }

      .vertical-switch.is-disabled {
        opacity: 0.45;
        cursor: default;
      }

      .vertical-switch:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 4px;
      }

      /* Sliding Morphing Thumb: 22px squircle at bottom (Off) <-> 50% circle at top (On) */
      .switch-thumb {
        width: 152px;
        height: 152px;
        display: grid;
        place-items: center;
        border-radius: 22px;
        background: var(--md-sys-color-surface-container, #1d1d20);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        transform: translateY(140px);
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.2, 0, 0, 1)),
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .vertical-switch.is-dragging .switch-thumb {
        transition:
          border-radius var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .vertical-switch.is-on .switch-thumb {
        border-radius: 50%;
        transform: translateY(0px);
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-primary-container, #dce2ff) 14%,
          var(--md-sys-color-primary-container, #2c3554)
        );
        color: var(--md-sys-color-on-primary-container, #dce2ff);
      }

      .switch-thumb svg,
      .switch-thumb ha-icon {
        width: 34px;
        height: 34px;
        --mdc-icon-size: 34px;
      }

      .switch-readout {
        font-size: 24px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-toggle-control': M3EToggleControl;
  }
}
