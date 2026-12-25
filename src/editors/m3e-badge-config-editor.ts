import { LitElement, css, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import type { M3eBadgePlacement, M3eBadgeTone, M3eBadgeVariant } from '../components/m3e-badge';
import type {
  M3eBadgeConfig,
  M3eBadgeMode,
  M3eBadgeOperator,
  M3eBadgeRule,
} from '../utils/badge-engine';
import { getLocale } from '../utils/i18n';

export type M3eBadgeEditorContext = 'people' | 'glance';

/**
 * Shared sub-editor (`<m3e-badge-config-editor>`) for conditional Material 3 badges.
 * Mounted by both `m3e-people-card-editor` and `m3e-glance-card-editor` with zero duplicated inputs.
 */
@customElement('m3e-badge-config-editor')
export class M3EBadgeConfigEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public context: M3eBadgeEditorContext = 'glance';
  @property({ attribute: false }) public value?: M3eBadgeConfig;
  @property({ type: String }) public defaultEntity?: string;
  @property({ type: String }) public sectionTitle = '';

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private get _cfg(): M3eBadgeConfig {
    return this.value ?? { mode: 'none' };
  }

  private _emit(next: M3eBadgeConfig | undefined): void {
    const cleaned = next && next.mode !== 'none' ? next : undefined;
    this.dispatchEvent(
      new CustomEvent<{ value: M3eBadgeConfig | undefined }>('m3e-badge-changed', {
        detail: { value: cleaned },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _patch(partial: Partial<M3eBadgeConfig>): void {
    const base = this._cfg;
    const next: M3eBadgeConfig = { ...base, ...partial };
    if (next.mode === 'none') {
      this._emit(undefined);
      return;
    }
    if (!next.entity) delete next.entity;
    if (!next.attribute) delete next.attribute;
    if (!next.prefix) delete next.prefix;
    if (!next.suffix) delete next.suffix;
    if (!next.template) delete next.template;
    if (!next.away_icon) delete next.away_icon;
    if (next.max_count === undefined || !Number.isFinite(next.max_count)) delete next.max_count;
    this._emit(next);
  }

  private _getModeOptions(): Array<{ value: M3eBadgeMode; label: string }> {
    const it = this._isIt;
    if (this.context === 'people') {
      return [
        { value: 'none', label: it ? 'Nessuno (default)' : 'None (default)' },
        { value: 'zone_icon', label: it ? 'Icona luogo (auto)' : 'Zone icon (auto)' },
        { value: 'dot', label: it ? 'Pallino condizionale' : 'Conditional dot' },
        { value: 'attribute', label: it ? 'Attributo / Stato' : 'Attribute / State' },
        { value: 'template', label: it ? 'Template' : 'Template' },
      ];
    }
    return [
      { value: 'none', label: it ? 'Nessuno' : 'None' },
      { value: 'dot', label: it ? 'Pallino condizionale' : 'Conditional dot' },
      { value: 'attribute', label: it ? 'Attributo / Stato' : 'Attribute / State' },
      { value: 'template', label: it ? 'Template personalizzato' : 'Custom template' },
    ];
  }

  private _getToneOptions(): Array<{ value: M3eBadgeTone; label: string }> {
    const it = this._isIt;
    return [
      { value: 'error', label: it ? 'Errore (rosso M3)' : 'Error (M3 red)' },
      { value: 'primary', label: it ? 'Primario' : 'Primary' },
      { value: 'secondary', label: it ? 'Secondario' : 'Secondary' },
      { value: 'tertiary', label: it ? 'Terziario' : 'Tertiary' },
      { value: 'surface', label: it ? 'Superficie neutra' : 'Neutral surface' },
      { value: 'success', label: it ? 'Successo (verde)' : 'Success (green)' },
      { value: 'warning', label: it ? 'Avviso (ambra)' : 'Warning (amber)' },
    ];
  }

  private _getPlacementOptions(): Array<{ value: M3eBadgePlacement; label: string }> {
    const it = this._isIt;
    return [
      { value: 'top-right', label: it ? 'In alto a destra' : 'Top right' },
      { value: 'bottom-right', label: it ? 'In basso a destra' : 'Bottom right' },
      { value: 'top-left', label: it ? 'In alto a sinistra' : 'Top left' },
      { value: 'bottom-left', label: it ? 'In basso a sinistra' : 'Bottom left' },
    ];
  }

  private _getOperatorOptions(): Array<{ value: M3eBadgeOperator; label: string }> {
    const it = this._isIt;
    return [
      { value: 'always', label: it ? 'Sempre' : 'Always' },
      { value: 'equals', label: it ? 'Uguale a' : 'Equals' },
      { value: 'not_equals', label: it ? 'Diverso da' : 'Not equals' },
      { value: 'above', label: it ? 'Maggiore di (>)' : 'Above (>)' },
      { value: 'below', label: it ? 'Minore di (<)' : 'Below (<)' },
      { value: 'contains', label: it ? 'Contiene' : 'Contains' },
      { value: 'not_empty', label: it ? 'Non vuoto' : 'Not empty' },
    ];
  }

  private _addRule(): void {
    const rules = [...(this._cfg.rules ?? [])];
    rules.push({
      condition: {
        entity: this._cfg.entity || this.defaultEntity || '',
        operator: 'equals',
        value: 'on',
      },
      variant: this._cfg.mode === 'dot' ? 'dot' : 'text',
      tone: 'error',
    });
    this._patch({ rules });
  }

  private _updateRule(index: number, patch: Partial<M3eBadgeRule>): void {
    const rules = [...(this._cfg.rules ?? [])];
    rules[index] = { ...rules[index], ...patch };
    this._patch({ rules });
  }

  private _removeRule(index: number): void {
    const rules = [...(this._cfg.rules ?? [])];
    rules.splice(index, 1);
    this._patch({ rules: rules.length > 0 ? rules : undefined });
  }

  protected render() {
    const it = this._isIt;
    const cfg = this._cfg;
    const mode = cfg.mode ?? 'none';
    const modes = this._getModeOptions();
    const tones = this._getToneOptions();
    const placements = this._getPlacementOptions();
    const operators = this._getOperatorOptions();
    const defaultPlacement: M3eBadgePlacement =
      this.context === 'people' ? 'bottom-right' : 'top-right';
    const cond = cfg.condition ?? { operator: 'always' as M3eBadgeOperator };
    const rules = cfg.rules ?? [];

    return html`
      <div class="badge-editor" data-badge-context=${this.context}>
        <div class="badge-editor-title">
          <ha-icon icon="mdi:circle-small"></ha-icon>
          <span>${this.sectionTitle || (it ? 'Badge M3' : 'M3 Badge')}</span>
        </div>

        <div class="field-row">
          <label class="field">
            <span>${it ? 'Modalità badge' : 'Badge mode'}</span>
            <select
              data-badge-field="mode"
              .value=${mode}
              @change=${(e: Event) => {
                const nextMode = (e.target as HTMLSelectElement).value as M3eBadgeMode;
                if (nextMode === 'none') {
                  this._emit(undefined);
                } else {
                  this._patch({
                    mode: nextMode,
                    placement: cfg.placement ?? defaultPlacement,
                    tone: cfg.tone ?? (nextMode === 'zone_icon' ? 'primary' : 'error'),
                  });
                }
              }}
            >
              ${modes.map(
                (m) => html`<option value=${m.value} ?selected=${m.value === mode}>${m.label}</option>`,
              )}
            </select>
          </label>
        </div>

        ${mode !== 'none'
          ? html`
              <div class="field-grid">
                <label class="field">
                  <span>${it ? 'Colore (Tono M3)' : 'Tone (M3 color)'}</span>
                  <select
                    data-badge-field="tone"
                    .value=${cfg.tone ?? (mode === 'zone_icon' ? 'primary' : 'error')}
                    @change=${(e: Event) =>
                      this._patch({ tone: (e.target as HTMLSelectElement).value as M3eBadgeTone })}
                  >
                    ${tones.map(
                      (t) =>
                        html`<option
                          value=${t.value}
                          ?selected=${t.value === (cfg.tone ?? (mode === 'zone_icon' ? 'primary' : 'error'))}
                        >
                          ${t.label}
                        </option>`,
                    )}
                  </select>
                </label>

                <label class="field">
                  <span>${it ? 'Posizione' : 'Placement'}</span>
                  <select
                    data-badge-field="placement"
                    .value=${cfg.placement ?? defaultPlacement}
                    @change=${(e: Event) =>
                      this._patch({
                        placement: (e.target as HTMLSelectElement).value as M3eBadgePlacement,
                      })}
                  >
                    ${placements.map(
                      (p) =>
                        html`<option
                          value=${p.value}
                          ?selected=${p.value === (cfg.placement ?? defaultPlacement)}
                        >
                          ${p.label}
                        </option>`,
                    )}
                  </select>
                </label>
              </div>
            `
          : nothing}

        ${mode === 'zone_icon'
          ? html`
              <div class="field-grid">
                <label class="check-field">
                  <input
                    type="checkbox"
                    .checked=${cfg.show_when_away !== false}
                    @change=${(e: Event) =>
                      this._patch({ show_when_away: (e.target as HTMLInputElement).checked })}
                  />
                  <span>${it ? 'Mostra icona fuori casa' : 'Show away icon'}</span>
                </label>
                <label class="field">
                  <span>${it ? 'Icona fuori casa' : 'Away icon'}</span>
                  <input
                    type="text"
                    placeholder="mdi:map-marker-off-outline"
                    .value=${cfg.away_icon ?? ''}
                    @change=${(e: Event) =>
                      this._patch({ away_icon: (e.target as HTMLInputElement).value.trim() })}
                  />
                </label>
              </div>
            `
          : nothing}

        ${mode === 'template'
          ? html`
              <label class="field">
                <span>${it ? 'Template Jinja Home Assistant' : 'Home Assistant Jinja template'}</span>
                <textarea
                  rows="2"
                  data-badge-field="template"
                  placeholder="{{ states('sensor.lights_on') }}"
                  .value=${cfg.template ?? ''}
                  @change=${(e: Event) =>
                    this._patch({ template: (e.target as HTMLTextAreaElement).value })}
                ></textarea>
              </label>
              <label class="check-field">
                <input
                  type="checkbox"
                  .checked=${Boolean(cfg.template_as_dot)}
                  @change=${(e: Event) =>
                    this._patch({ template_as_dot: (e.target as HTMLInputElement).checked })}
                />
                <span>${it ? 'Mostra come pallino (6×6)' : 'Show as dot (6×6)'}</span>
              </label>
            `
          : nothing}

        ${mode === 'dot' || mode === 'attribute'
          ? html`
              <div class="field-grid">
                <label class="field">
                  <span>${it ? 'Entità sorgente (opzionale)' : 'Source entity (optional)'}</span>
                  <input
                    type="text"
                    placeholder=${this.defaultEntity || 'sensor.example'}
                    .value=${cfg.entity ?? ''}
                    @change=${(e: Event) =>
                      this._patch({ entity: (e.target as HTMLInputElement).value.trim() })}
                  />
                </label>
                ${mode === 'attribute'
                  ? html`
                      <label class="field">
                        <span>${it ? 'Attributo (vuoto = stato)' : 'Attribute (empty = state)'}</span>
                        <input
                          type="text"
                          placeholder="battery_level"
                          .value=${cfg.attribute ?? ''}
                          @change=${(e: Event) =>
                            this._patch({ attribute: (e.target as HTMLInputElement).value.trim() })}
                        />
                      </label>
                    `
                  : nothing}
              </div>

              ${mode === 'attribute'
                ? html`
                    <div class="field-grid-3">
                      <label class="field">
                        <span>${it ? 'Prefisso' : 'Prefix'}</span>
                        <input
                          type="text"
                          .value=${cfg.prefix ?? ''}
                          @change=${(e: Event) =>
                            this._patch({ prefix: (e.target as HTMLInputElement).value })}
                        />
                      </label>
                      <label class="field">
                        <span>${it ? 'Suffisso' : 'Suffix'}</span>
                        <input
                          type="text"
                          placeholder="°"
                          .value=${cfg.suffix ?? ''}
                          @change=${(e: Event) =>
                            this._patch({ suffix: (e.target as HTMLInputElement).value })}
                        />
                      </label>
                      <label class="field">
                        <span>${it ? 'Max (es. 99)' : 'Max (e.g. 99)'}</span>
                        <input
                          type="number"
                          min="1"
                          placeholder="999"
                          .value=${cfg.max_count !== undefined ? String(cfg.max_count) : ''}
                          @change=${(e: Event) => {
                            const raw = (e.target as HTMLInputElement).value.trim();
                            this._patch({ max_count: raw ? Number(raw) : undefined });
                          }}
                        />
                      </label>
                    </div>
                  `
                : nothing}

              ${rules.length === 0
                ? html`
                    <div class="cond-box">
                      <div class="field-grid">
                        <label class="field">
                          <span>${it ? 'Condizione' : 'Condition'}</span>
                          <select
                            .value=${cond.operator ?? 'always'}
                            @change=${(e: Event) =>
                              this._patch({
                                condition: {
                                  ...cond,
                                  operator: (e.target as HTMLSelectElement).value as M3eBadgeOperator,
                                },
                              })}
                          >
                            ${operators.map(
                              (op) =>
                                html`<option value=${op.value} ?selected=${op.value === (cond.operator ?? 'always')}>
                                  ${op.label}
                                </option>`,
                            )}
                          </select>
                        </label>

                        ${cond.operator && cond.operator !== 'always' && cond.operator !== 'not_empty'
                          ? html`
                              <label class="field">
                                <span>${it ? 'Valore soglia' : 'Value'}</span>
                                <input
                                  type="text"
                                  .value=${cond.value !== undefined ? String(cond.value) : ''}
                                  @change=${(e: Event) =>
                                    this._patch({
                                      condition: {
                                        ...cond,
                                        value: (e.target as HTMLInputElement).value,
                                      },
                                    })}
                                />
                              </label>
                            `
                          : nothing}
                      </div>
                    </div>
                  `
                : html`
                    <div class="rules-list">
                      ${rules.map(
                        (rule, idx) => html`
                          <div class="rule-card">
                            <div class="rule-head">
                              <span>${it ? `Regola #${idx + 1}` : `Rule #${idx + 1}`}</span>
                              <button
                                type="button"
                                class="rule-del"
                                @click=${() => this._removeRule(idx)}
                              >
                                ${it ? 'Rimuovi' : 'Remove'}
                              </button>
                            </div>
                            <div class="field-grid">
                              <label class="field">
                                <span>${it ? 'Operatore' : 'Operator'}</span>
                                <select
                                  .value=${rule.condition.operator}
                                  @change=${(e: Event) =>
                                    this._updateRule(idx, {
                                      condition: {
                                        ...rule.condition,
                                        operator: (e.target as HTMLSelectElement).value as M3eBadgeOperator,
                                      },
                                    })}
                                >
                                  ${operators.map(
                                    (op) =>
                                      html`<option value=${op.value} ?selected=${op.value === rule.condition.operator}>
                                        ${op.label}
                                      </option>`,
                                  )}
                                </select>
                              </label>
                              <label class="field">
                                <span>${it ? 'Valore' : 'Value'}</span>
                                <input
                                  type="text"
                                  .value=${rule.condition.value !== undefined ? String(rule.condition.value) : ''}
                                  @change=${(e: Event) =>
                                    this._updateRule(idx, {
                                      condition: {
                                        ...rule.condition,
                                        value: (e.target as HTMLInputElement).value,
                                      },
                                    })}
                                />
                              </label>
                            </div>
                            <div class="field-grid">
                              <label class="field">
                                <span>${it ? 'Tono' : 'Tone'}</span>
                                <select
                                  .value=${rule.tone ?? 'error'}
                                  @change=${(e: Event) =>
                                    this._updateRule(idx, {
                                      tone: (e.target as HTMLSelectElement).value as M3eBadgeTone,
                                    })}
                                >
                                  ${tones.map(
                                    (t) =>
                                      html`<option value=${t.value} ?selected=${t.value === (rule.tone ?? 'error')}>
                                        ${t.label}
                                      </option>`,
                                  )}
                                </select>
                              </label>
                              <label class="field">
                                <span>${it ? 'Variante' : 'Variant'}</span>
                                <select
                                  .value=${rule.variant ?? 'dot'}
                                  @change=${(e: Event) =>
                                    this._updateRule(idx, {
                                      variant: (e.target as HTMLSelectElement).value as M3eBadgeVariant,
                                    })}
                                >
                                  <option value="dot">${it ? 'Pallino' : 'Dot'}</option>
                                  <option value="text">${it ? 'Testo' : 'Text'}</option>
                                  <option value="icon">${it ? 'Icona' : 'Icon'}</option>
                                </select>
                              </label>
                            </div>
                          </div>
                        `,
                      )}
                    </div>
                  `}

              <button type="button" class="add-rule-btn" @click=${() => this._addRule()}>
                + ${it ? 'Aggiungi condizione' : 'Add condition'}
              </button>
            `
          : nothing}
      </div>
    `;
  }

  static styles = css`
    :host {
      display: block;
      margin-top: 12px;
    }

    .badge-editor {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px;
      border-radius: 14px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.24));
      background: var(--secondary-background-color, rgba(128, 128, 128, 0.06));
    }

    .badge-editor-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 600;
      color: var(--primary-text-color);
    }

    .field-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .field-grid-3 {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 8px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      color: var(--secondary-text-color);
    }

    .field select,
    .field input,
    .field textarea {
      width: 100%;
      box-sizing: border-box;
      padding: 7px 9px;
      border-radius: 10px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.3));
      background: var(--card-background-color, transparent);
      color: var(--primary-text-color);
      font-family: inherit;
      font-size: 13px;
    }

    .check-field {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--primary-text-color);
      cursor: pointer;
    }

    .rules-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rule-card {
      padding: 10px;
      border-radius: 12px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.24));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rule-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
    }

    .rule-del {
      border: 0;
      background: transparent;
      color: var(--error-color, #db4437);
      font-size: 12px;
      cursor: pointer;
    }

    .add-rule-btn {
      align-self: flex-start;
      padding: 6px 12px;
      border-radius: 9999px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.35));
      background: transparent;
      color: var(--primary-color, #3b5ba9);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-badge-config-editor': M3EBadgeConfigEditor;
  }
}
