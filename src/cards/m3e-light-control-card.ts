import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { onM3EGhSegPointerDown } from '../utils/m3e-press';
import type { HassEntity, HomeAssistant, M3ELightControlCardConfig } from '../types/home-assistant';

@customElement('m3e-light-control-card')
export class M3ELightControlCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ELightControlCardConfig;
  @state() private _optimisticOn: boolean | null = null;

  private _optimisticTimer: number | null = null;
  private _lastAnyOn?: boolean;
  private _lastDarkMode?: boolean;

  public static getStubConfig(): M3ELightControlCardConfig {
    return {
      type: 'custom:m3e-light-control-card',
      label_on: 'All on',
      label_off: 'All off',
    };
  }

  public static getConfigForm() {
    return {
      schema: [
        {
          name: 'entities',
          selector: { entity: { domain: 'light', multiple: true } },
        },
        {
          type: 'grid',
          name: '',
          schema: [
            { name: 'label_on', selector: { text: {} } },
            { name: 'label_off', selector: { text: {} } },
          ],
        },
        { name: 'use_theme_color', selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) => {
        const labels: Record<string, string> = {
          entities: 'Luci o gruppi da controllare (vuoto = tutte le luci di casa)',
          label_on: 'Testo sinistra (default: All on)',
          label_off: 'Testo destra (default: All off)',
          use_theme_color: 'Usa colore tema M3Y invece dell’ambra caldo',
        };
        return labels[schema.name] ?? schema.name;
      },
    };
  }

  public setConfig(config: M3ELightControlCardConfig): void {
    this._config = {
      label_on: 'All on',
      label_off: 'All off',
      use_theme_color: false,
      ...config,
    };
  }

  public getCardSize(): number {
    return 2;
  }

  public getGridOptions() {
    return { rows: 'auto' as const, min_rows: 1, columns: 12, min_columns: 6 };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._optimisticTimer !== null) {
      window.clearTimeout(this._optimisticTimer);
      this._optimisticTimer = null;
    }
  }

  private get _isDark(): boolean {
    if (typeof this.hass?.themes?.darkMode === 'boolean') {
      return this.hass.themes.darkMode;
    }
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }

  private _targetLightEntities(): HassEntity[] {
    if (!this.hass) return [];
    const configured = this._config?.entities;
    if (Array.isArray(configured) && configured.length > 0) {
      return configured
        .map((id) => this.hass!.states[id])
        .filter((e): e is HassEntity => Boolean(e));
    }
    return Object.values(this.hass.states).filter((e) => e.entity_id.startsWith('light.'));
  }

  private _computeAnyOn(): boolean {
    return this._targetLightEntities().some((e) => e.state === 'on');
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('_config') || changedProps.has('_optimisticOn')) {
      return true;
    }
    if (changedProps.has('hass')) {
      const nextAnyOn = this._computeAnyOn();
      const nextDark = this._isDark;
      if (nextAnyOn !== this._lastAnyOn || nextDark !== this._lastDarkMode) {
        this._lastAnyOn = nextAnyOn;
        this._lastDarkMode = nextDark;
        return true;
      }
      return false;
    }
    return false;
  }

  private _trigger(turnOn: boolean): void {
    if (!this.hass) return;
    const configured = this._config?.entities;
    const target =
      Array.isArray(configured) && configured.length > 0 ? configured : 'all';

    this._optimisticOn = turnOn;
    if (this._optimisticTimer !== null) {
      window.clearTimeout(this._optimisticTimer);
    }
    this._optimisticTimer = window.setTimeout(() => {
      this._optimisticOn = null;
      this._optimisticTimer = null;
    }, 1200);

    this.hass.callService('light', turnOn ? 'turn_on' : 'turn_off', {
      entity_id: target,
    });
  }

  protected render() {
    if (!this._config) return nothing;
    const isOn = this._optimisticOn !== null ? this._optimisticOn : this._computeAnyOn();
    const labelOn = this._config.label_on?.trim() || 'All on';
    const labelOff = this._config.label_off?.trim() || 'All off';
    const useTheme = Boolean(this._config.use_theme_color);
    const isDark = this._isDark;

    return html`
      <ha-card
        class="control-pill m3e-gh-segmented ${useTheme ? 'use-theme' : ''} ${isDark ? 'is-dark' : 'is-light'}"
        role="group"
        aria-label="Light control"
      >
        <button
          type="button"
          class="m3e-gh-seg-btn ${isOn ? 'is-selected' : ''}"
          aria-pressed=${String(isOn)}
          @pointerdown=${onM3EGhSegPointerDown}
          @click=${() => this._trigger(true)}
        >
          <span>${labelOn}</span>
        </button>

        <button
          type="button"
          class="m3e-gh-seg-btn ${!isOn ? 'is-selected' : ''}"
          aria-pressed=${String(!isOn)}
          @pointerdown=${onM3EGhSegPointerDown}
          @click=${() => this._trigger(false)}
        >
          <span>${labelOff}</span>
        </button>
      </ha-card>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      .control-pill {
        height: 100%;
        --m3e-gh-seg-height: 64px;
        --m3e-gh-seg-bg: var(--ha-card-background, var(--md-sys-color-surface-container, #efefef));
        /* Google Home Light Mode warm amber palette */
        --m3e-gh-seg-active-bg: #fae08d;
        --m3e-gh-seg-active-fg: #5c4900;
        --m3e-gh-seg-active-border: #6f5900;
      }

      /* Google Home Dark Mode warm amber container */
      .control-pill.is-dark:not(.use-theme) {
        --m3e-gh-seg-active-bg: #4d411c;
        --m3e-gh-seg-active-fg: #ffe082;
        --m3e-gh-seg-active-border: #d9be6c;
      }

      /* Optional M3Y theme override */
      .control-pill.use-theme {
        --m3e-gh-seg-active-bg: var(--md-sys-color-primary-container, #dbe1ff);
        --m3e-gh-seg-active-fg: var(--md-sys-color-on-primary-container, #1c1b18);
        --m3e-gh-seg-active-border: var(--md-sys-color-on-primary-container, #1c1b18);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-light-control-card': M3ELightControlCard;
  }
}
