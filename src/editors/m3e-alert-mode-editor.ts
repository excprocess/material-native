import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import type {
  M3eAlertModeConfig,
  M3eAlertOperator,
  M3eAlertTone,
} from '../utils/alert-mode';

const OPERATOR_OPTIONS: Array<{ value: M3eAlertOperator; labelIt: string; labelEn: string }> = [
  { value: '==', labelIt: 'Uguale a (==)', labelEn: 'Equals (==)' },
  { value: '!=', labelIt: 'Diverso da (!=)', labelEn: 'Not equals (!=)' },
  { value: '>', labelIt: 'Maggiore di (>)', labelEn: 'Greater than (>)' },
  { value: '>=', labelIt: 'Maggiore o uguale (>=)', labelEn: 'Greater or equal (>=)' },
  { value: '<', labelIt: 'Minore di (<)', labelEn: 'Less than (<)' },
  { value: '<=', labelIt: 'Minore o uguale (<=)', labelEn: 'Less or equal (<=)' },
];

const TONE_OPTIONS: Array<{
  value: M3eAlertTone;
  labelIt: string;
  labelEn: string;
  bgVar: string;
  accentVar: string;
}> = [
  {
    value: 'error',
    labelIt: 'Errore',
    labelEn: 'Error',
    bgVar: 'var(--md-sys-color-error-container, #93000a)',
    accentVar: 'var(--md-sys-color-error, #ffb4ab)',
  },
  {
    value: 'tertiary',
    labelIt: 'Terziario',
    labelEn: 'Tertiary',
    bgVar: 'var(--md-sys-color-tertiary-container, #633b48)',
    accentVar: 'var(--md-sys-color-tertiary, #efb8c8)',
  },
  {
    value: 'primary',
    labelIt: 'Primario',
    labelEn: 'Primary',
    bgVar: 'var(--md-sys-color-primary-container, #364067)',
    accentVar: 'var(--md-sys-color-primary, #b5c4ff)',
  },
  {
    value: 'secondary',
    labelIt: 'Secondario',
    labelEn: 'Secondary',
    bgVar: 'var(--md-sys-color-secondary-container, #424659)',
    accentVar: 'var(--md-sys-color-secondary, #c2c5dd)',
  },
];

@customElement('m3e-alert-mode-editor')
export class M3EAlertModeEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public value?: M3eAlertModeConfig;
  @property({ type: String }) public entityId?: string;

  private get _isIt(): boolean {
    return String(this.hass?.language ?? '').toLowerCase().startsWith('it');
  }

  private _emit(next: M3eAlertModeConfig): void {
    const clean: M3eAlertModeConfig = { ...next };
    if (!clean.entity) delete clean.entity;
    if (clean.value === '') delete clean.value;
    this.value = clean;
    this.dispatchEvent(
      new CustomEvent<{ value: M3eAlertModeConfig }>('m3e-alert-changed', {
        detail: { value: clean },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          enabled: 'Attiva Alert Mode',
          operator: 'Operatore',
          value: 'Stato / Valore target',
          entity: 'Entità monitorata (vuoto = entità principale)',
          pulse: 'Pulsazione (Pulse)',
        }
      : {
          enabled: 'Enable Alert Mode',
          operator: 'Operator',
          value: 'Target state / value',
          entity: 'Monitored entity (empty = primary entity)',
          pulse: 'Pulse animation',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3eAlertModeConfig> }>): void => {
    e.stopPropagation();
    const cur = this.value ?? {};
    const v = e.detail.value ?? {};
    this._emit({
      ...cur,
      ...v,
    });
  };

  protected override render() {
    const it = this._isIt;
    const cfg = this.value ?? {};
    const enabled = Boolean(cfg.enabled);
    const tone: M3eAlertTone =
      cfg.tone === 'tertiary' || cfg.tone === 'primary' || cfg.tone === 'secondary'
        ? cfg.tone
        : 'error';

    const schema: unknown[] = [
      { name: 'enabled', selector: { boolean: {} } },
    ];

    if (enabled) {
      schema.push(
        {
          type: 'grid',
          name: '',
          schema: [
            {
              name: 'operator',
              selector: {
                select: {
                  mode: 'dropdown',
                  options: OPERATOR_OPTIONS.map((o) => ({
                    value: o.value,
                    label: it ? o.labelIt : o.labelEn,
                  })),
                },
              },
            },
            { name: 'value', selector: { text: {} } },
          ],
        },
        { name: 'entity', selector: { entity: {} } },
        { name: 'pulse', selector: { boolean: {} } },
      );
    }

    const data: M3eAlertModeConfig = {
      enabled,
      operator: cfg.operator ?? '==',
      value: cfg.value ?? '',
      entity: cfg.entity ?? '',
      tone,
      pulse: Boolean(cfg.pulse),
    };

    return html`
      <ha-expansion-panel
        outlined
        .header=${it ? 'Alert Mode' : 'Alert Mode'}
        @value-changed=${(e: Event) => e.stopPropagation()}
      >
        <ha-icon slot="leading-icon" icon="mdi:alert-circle-outline"></ha-icon>
        <div class="panel-body">
          <ha-form
            .hass=${this.hass}
            .data=${data}
            .schema=${schema}
            .computeLabel=${this._computeLabel}
            @value-changed=${this._onFormChanged}
          ></ha-form>

          ${enabled
            ? html`
                <div class="tone-section">
                  <span class="section-label">${it ? 'Colore Material' : 'Material color'}</span>
                  <div class="tone-row" role="radiogroup" aria-label=${it ? 'Colore Material' : 'Material color'}>
                    ${TONE_OPTIONS.map(
                      (opt) => html`
                        <button
                          type="button"
                          class="tone-chip ${tone === opt.value ? 'is-selected' : ''}"
                          role="radio"
                          aria-checked=${String(tone === opt.value)}
                          data-tone=${opt.value}
                          @click=${() => this._emit({ ...cfg, enabled: true, tone: opt.value })}
                        >
                          <span
                            class="tone-dot"
                            style="background: ${opt.bgVar}; box-shadow: inset 0 0 0 2px ${opt.accentVar};"
                          ></span>
                          <span>${it ? opt.labelIt : opt.labelEn}</span>
                        </button>
                      `,
                    )}
                  </div>
                </div>
              `
            : nothing}
        </div>
      </ha-expansion-panel>
    `;
  }

  static override styles = css`
    :host {
      display: block;
    }

    .panel-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .tone-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 4px;
      border-top: 1px solid var(--divider-color, rgba(255, 255, 255, 0.12));
    }

    .section-label {
      font-size: 13px;
      font-weight: 500;
      color: var(--secondary-text-color);
    }

    .tone-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .tone-chip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 14px;
      border: 1px solid var(--outline-color, rgba(255, 255, 255, 0.16));
      background: transparent;
      color: var(--primary-text-color);
      font: inherit;
      font-size: 13px;
      cursor: pointer;
    }

    .tone-chip.is-selected {
      border-color: var(--primary-color, #8ab4f8);
      background: rgba(var(--rgb-primary-color, 138, 180, 248), 0.12);
      font-weight: 600;
    }

    .tone-dot {
      width: 16px;
      height: 16px;
      border-radius: 50%;
      flex: 0 0 16px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-alert-mode-editor': M3EAlertModeEditor;
  }
}
