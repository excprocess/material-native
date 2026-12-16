import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3ESettingButtonCardConfig,
} from '../types/home-assistant';
import { resolveEntityName } from '../utils/entity-display';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import '../components/m3e-setting-button';

const SUPPORTED_DOMAINS = [
  'switch',
  'input_boolean',
  'light',
  'fan',
  'automation',
  'script',
];

@customElement('m3e-setting-button-card')
export class M3ESettingButtonCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ESettingButtonCardConfig;
  @state() private _optimisticChecked: boolean | null = null;

  private _prevEntityState?: HassEntity;
  private readonly _pending = new PendingActionController(this);

  public static getStubConfig(hass?: HomeAssistant): M3ESettingButtonCardConfig {
    const firstEntity = hass
      ? Object.keys(hass.states).find((id) =>
          SUPPORTED_DOMAINS.includes(id.split('.')[0] ?? ''),
        )
      : undefined;
    return {
      type: 'custom:m3e-setting-button-card',
      entity: firstEntity ?? 'switch.setting_button',
      variant: 'primary',
    };
  }

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-setting-button-editor');
    return document.createElement('m3e-setting-button-editor');
  }

  public setConfig(config: M3ESettingButtonCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-setting-button-card: you must define an entity');
    }
    this._config = {
      variant: 'primary',
      ...config,
    };
  }

  public getCardSize(): number {
    return 1;
  }

  public getGridOptions() {
    return {
      rows: 'auto' as const,
      min_rows: 1,
      columns: 12,
      min_columns: 6,
    };
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('hass') && this._config && this.hass) {
      const next = this.hass.states[this._config.entity];
      const nextStateStr = String(next?.state ?? '');
      this._pending.sync('toggle', nextStateStr);
      if (next !== this._prevEntityState) {
        this._optimisticChecked = null;
      }
    }

    if (changedProps.has(PENDING_PROP) && !this._pending.isPending('toggle')) {
      this._optimisticChecked = null;
    }

    if (
      changedProps.has('_config') ||
      changedProps.has('_optimisticChecked') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }

    if (changedProps.has('hass') && this._config && this.hass) {
      const next = this.hass.states[this._config.entity];
      if (next !== this._prevEntityState) {
        this._prevEntityState = next;
        return true;
      }
      return false;
    }

    return false;
  }

  private get _entity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    return this.hass.states[this._config.entity];
  }

  private get _isUnavailable(): boolean {
    const s = this._entity?.state;
    return !s || s === 'unavailable' || s === 'unknown';
  }

  private _onChange(e: CustomEvent<{ checked: boolean }>): void {
    if (!this.hass || !this._config || this._isUnavailable) return;
    const entityId = this._config.entity;
    const domain = entityId.split('.')[0] || 'homeassistant';
    const nextChecked = Boolean(e.detail?.checked);
    this._optimisticChecked = nextChecked;
    this._pending.start('toggle', String(this._entity?.state ?? ''));
    void this.hass.callService(domain, nextChecked ? 'turn_on' : 'turn_off', {
      entity_id: entityId,
    });
  }

  public static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }
    `,
  ];

  protected render() {
    if (!this._config) return nothing;
    const entity = this._entity;
    const label = resolveEntityName(
      this.hass,
      entity,
      this._config.name,
      this._config.entity,
    );
    const actualChecked = entity?.state === 'on';
    const checked =
      this._optimisticChecked !== null ? this._optimisticChecked : actualChecked;

    return html`
      <m3e-setting-button
        .label=${label}
        .checked=${checked}
        .disabled=${this._isUnavailable}
        .pending=${this._pending.isPending('toggle')}
        .variant=${this._config.variant ?? 'primary'}
        @m3e-change=${this._onChange}
      ></m3e-setting-button>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-setting-button-card': M3ESettingButtonCard;
  }
}
