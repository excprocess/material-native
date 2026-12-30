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
 * Built 100% with native Home Assistant `<ha-form>` selectors (zero raw `<select>`/`<input>`).
 * Mounted by both `m3e-people-card-editor` and `m3e-glance-card-editor`.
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
    if (next.max_count === undefined || next.max_count === null || !Number.isFinite(Number(next.max_count))) {
      delete next.max_count;
    } else {
      next.max_count = Number(next.max_count);
    }
    this._emit(next);
  }

  private _getModeOptions(): Array<{ value: M3eBadgeMode; label: string }> {
    const it = this._isIt;
    if (this.context === 'people') {
      return [
        { value: 'none', label: it ? 'Nessuno' : 'None' },
        { value: 'zone_icon', label: it ? 'Icona luogo' : 'Zone icon' },
        { value: 'dot', label: it ? 'Pallino condizionale' : 'Conditional dot' },
        { value: 'attribute', label: it ? 'Attributo o stato' : 'Attribute or state' },
        { value: 'template', label: it ? 'Template' : 'Template' },
      ];
    }
    return [
      { value: 'none', label: it ? 'Nessuno' : 'None' },
      { value: 'dot', label: it ? 'Pallino condizionale' : 'Conditional dot' },
      { value: 'attribute', label: it ? 'Attributo o stato' : 'Attribute or state' },
      { value: 'template', label: it ? 'Template personalizzato' : 'Custom template' },
    ];
  }

  private _getToneOptions(): Array<{ value: M3eBadgeTone; label: string }> {
    const it = this._isIt;
    return [
      { value: 'error', label: it ? 'Errore' : 'Error' },
      { value: 'primary', label: it ? 'Primario' : 'Primary' },
      { value: 'secondary', label: it ? 'Secondario' : 'Secondary' },
      { value: 'tertiary', label: it ? 'Terziario' : 'Tertiary' },
      { value: 'surface', label: it ? 'Superficie neutra' : 'Neutral surface' },
      { value: 'success', label: it ? 'Successo' : 'Success' },
      { value: 'warning', label: it ? 'Avviso' : 'Warning' },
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
      { value: 'always', label: it ? 'Sempre visibile' : 'Always visible' },
      { value: 'equals', label: it ? 'Uguale a' : 'Equals' },
      { value: 'not_equals', label: it ? 'Diverso da' : 'Not equals' },
      { value: 'above', label: it ? 'Maggiore di' : 'Above' },
      { value: 'below', label: it ? 'Minore di' : 'Below' },
      { value: 'contains', label: it ? 'Contiene' : 'Contains' },
      { value: 'not_empty', label: it ? 'Non vuoto' : 'Not empty' },
    ];
  }

  private _getVariantOptions(): Array<{ value: M3eBadgeVariant; label: string }> {
    const it = this._isIt;
    return [
      { value: 'dot', label: it ? 'Pallino' : 'Dot' },
      { value: 'text', label: it ? 'Testo' : 'Text' },
      { value: 'icon', label: it ? 'Icona' : 'Icon' },
    ];
  }

  private _buildMainSchema(cfg: M3eBadgeConfig): unknown[] {
    const mode = cfg.mode ?? 'none';
    const schema: unknown[] = [
      {
        name: 'mode',
        selector: {
          select: {
            mode: 'dropdown',
            options: this._getModeOptions(),
          },
        },
      },
    ];

    if (mode === 'none') return schema;

    schema.push({
      type: 'grid',
      name: '',
      schema: [
        {
          name: 'tone',
          selector: {
            select: {
              mode: 'dropdown',
              options: this._getToneOptions(),
            },
          },
        },
        {
          name: 'placement',
          selector: {
            select: {
              mode: 'dropdown',
              options: this._getPlacementOptions(),
            },
          },
        },
      ],
    });

    if (mode === 'zone_icon') {
      schema.push({ name: 'show_when_away', selector: { boolean: {} } });
      if (cfg.show_when_away) {
        schema.push({ name: 'away_icon', selector: { icon: {} } });
      }
      return schema;
    }

    if (mode === 'template') {
      schema.push({ name: 'template', selector: { template: {} } });
      return schema;
    }

    // dot | attribute
    const targetEntity = cfg.entity || this.defaultEntity || '';
    schema.push(
      { name: 'entity', selector: { entity: {} } },
      targetEntity
        ? { name: 'attribute', selector: { attribute: { entity_id: targetEntity } } }
        : { name: 'attribute', selector: { text: {} } },
    );

    if (mode === 'attribute') {
      schema.push({
        type: 'grid',
        name: '',
        schema: [
          { name: 'prefix', selector: { text: {} } },
          { name: 'suffix', selector: { text: {} } },
        ],
      });
      schema.push({
        name: 'max_count',
        selector: { number: { min: 1, mode: 'box' } },
      });
    }

    const rules = cfg.rules ?? [];
    if (rules.length === 0) {
      const condOp = cfg.condition?.operator ?? 'always';
      schema.push({
        name: 'cond_operator',
        selector: {
          select: {
            mode: 'dropdown',
            options: this._getOperatorOptions(),
          },
        },
      });
      if (condOp !== 'always' && condOp !== 'not_empty') {
        schema.push({ name: 'cond_value', selector: { text: {} } });
      }
    }

    return schema;
  }

  private _buildMainData(cfg: M3eBadgeConfig): Record<string, unknown> {
    const mode = cfg.mode ?? 'none';
    const data: Record<string, unknown> = {
      mode,
      tone: cfg.tone ?? (mode === 'zone_icon' ? 'primary' : 'error'),
      placement: cfg.placement ?? (this.context === 'people' ? 'bottom-right' : 'top-right'),
      show_when_away: Boolean(cfg.show_when_away),
      away_icon: cfg.away_icon ?? 'mdi:map-marker-off-outline',
      template: cfg.template ?? '',
      entity: cfg.entity ?? '',
      attribute: cfg.attribute ?? '',
      prefix: cfg.prefix ?? '',
      suffix: cfg.suffix ?? '',
      cond_operator: cfg.condition?.operator ?? 'always',
      cond_value: cfg.condition?.value !== undefined ? String(cfg.condition.value) : '',
    };
    if (cfg.max_count !== undefined && Number.isFinite(cfg.max_count)) {
      data.max_count = cfg.max_count;
    }
    return data;
  }

  private _onMainFormChanged = (ev: CustomEvent<{ value: Record<string, unknown> }>): void => {
    ev.stopPropagation();
    const val = ev.detail.value ?? {};
    const prev = this._cfg;
    const nextMode = (val.mode as M3eBadgeMode) ?? 'none';
    if (nextMode === 'none') {
      this._emit(undefined);
      return;
    }

    const patch: Partial<M3eBadgeConfig> = {
      mode: nextMode,
    };

    if (nextMode !== prev.mode) {
      patch.tone = (val.tone as M3eBadgeTone) ?? (nextMode === 'zone_icon' ? 'primary' : 'error');
      patch.placement =
        (val.placement as M3eBadgePlacement) ??
        (this.context === 'people' ? 'bottom-right' : 'top-right');
    } else {
      patch.tone = val.tone as M3eBadgeTone | undefined;
      patch.placement = val.placement as M3eBadgePlacement | undefined;
      if (nextMode === 'zone_icon') {
        patch.show_when_away = Boolean(val.show_when_away);
        patch.away_icon = typeof val.away_icon === 'string' && val.away_icon.trim() ? val.away_icon.trim() : undefined;
      } else if (nextMode === 'template') {
        patch.template = typeof val.template === 'string' ? val.template : '';
      } else {
        patch.entity = typeof val.entity === 'string' && val.entity.trim() ? val.entity.trim() : undefined;
        patch.attribute =
          typeof val.attribute === 'string' && val.attribute.trim() ? val.attribute.trim() : undefined;
        if (nextMode === 'attribute') {
          patch.prefix = typeof val.prefix === 'string' ? val.prefix : undefined;
          patch.suffix = typeof val.suffix === 'string' ? val.suffix : undefined;
          patch.max_count =
            val.max_count !== undefined && val.max_count !== '' && val.max_count !== null
              ? Number(val.max_count)
              : undefined;
        }
        if ((prev.rules ?? []).length === 0) {
          const op = (val.cond_operator as M3eBadgeOperator) ?? 'always';
          patch.condition = {
            ...(prev.condition ?? {}),
            operator: op,
            value:
              op !== 'always' && op !== 'not_empty' && val.cond_value !== undefined
                ? String(val.cond_value)
                : undefined,
          };
        }
      }
    }

    this._patch(patch);
  };

  private _computeMainLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          mode: 'Modalità badge',
          tone: 'Colore',
          placement: 'Posizione',
          show_when_away: 'Mostra icona quando fuori casa',
          away_icon: 'Icona fuori casa',
          template: 'Template Jinja',
          variant: 'Variante',
          entity: 'Entità monitorata',
          attribute: 'Attributo',
          prefix: 'Prefisso',
          suffix: 'Suffisso',
          max_count: 'Valore massimo',
          cond_operator: 'Condizione',
          cond_value: 'Valore soglia',
        }
      : {
          mode: 'Badge mode',
          tone: 'Tone',
          placement: 'Placement',
          show_when_away: 'Show icon when away',
          away_icon: 'Away icon',
          template: 'Jinja template',
          variant: 'Variant',
          entity: 'Monitored entity',
          attribute: 'Attribute',
          prefix: 'Prefix',
          suffix: 'Suffix',
          max_count: 'Max count',
          cond_operator: 'Condition',
          cond_value: 'Threshold value',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _computeMainHelper = (schema: { name: string }): string | undefined => {
    const it = this._isIt;
    if (schema.name === 'entity') {
      return it
        ? 'Lascia vuoto per usare l’entità corrente'
        : 'Leave empty to use the current entity';
    }
    if (schema.name === 'attribute') {
      return it
        ? 'Lascia vuoto per leggere lo stato principale'
        : 'Leave empty to read the primary state';
    }
    if (schema.name === 'max_count') {
      return it ? 'Mostra ad esempio 99+ oltre la soglia' : 'Displays e.g. 99+ above the threshold';
    }
    return undefined;
  };

  private _buildRuleSchema(rule: M3eBadgeRule): unknown[] {
    const op = rule.condition?.operator ?? 'equals';
    const condFields: unknown[] = [
      {
        name: 'operator',
        selector: {
          select: {
            mode: 'dropdown',
            options: this._getOperatorOptions(),
          },
        },
      },
    ];
    if (op !== 'always' && op !== 'not_empty') {
      condFields.push({ name: 'value', selector: { text: {} } });
    }
    return [
      condFields.length > 1
        ? { type: 'grid', name: '', schema: condFields }
        : condFields[0],
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'tone',
            selector: {
              select: {
                mode: 'dropdown',
                options: this._getToneOptions(),
              },
            },
          },
          {
            name: 'variant',
            selector: {
              select: {
                mode: 'dropdown',
                options: this._getVariantOptions(),
              },
            },
          },
        ],
      },
    ];
  }

  private _computeRuleLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          operator: 'Operatore',
          value: 'Valore',
          tone: 'Colore',
          variant: 'Variante',
        }
      : {
          operator: 'Operator',
          value: 'Value',
          tone: 'Tone',
          variant: 'Variant',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _addRule(): void {
    const cur = this._cfg;
    const rules: M3eBadgeRule[] = [...(cur.rules ?? [])];
    rules.push({
      condition: { operator: 'equals', value: '' },
      tone: 'error',
      variant: cur.mode === 'dot' ? 'dot' : 'text',
    });
    this._patch({ rules });
  }

  private _removeRule(idx: number): void {
    const cur = this._cfg;
    const rules = [...(cur.rules ?? [])];
    rules.splice(idx, 1);
    this._patch({ rules: rules.length > 0 ? rules : undefined });
  }

  private _updateRuleFromForm(idx: number, val: Record<string, unknown>): void {
    const cur = this._cfg;
    const rules = [...(cur.rules ?? [])];
    const prev = rules[idx];
    if (!prev) return;
    const op = (val.operator as M3eBadgeOperator) ?? prev.condition.operator;
    rules[idx] = {
      ...prev,
      tone: (val.tone as M3eBadgeTone) ?? prev.tone,
      variant: (val.variant as M3eBadgeVariant) ?? prev.variant,
      condition: {
        ...prev.condition,
        operator: op,
        value: op !== 'always' && op !== 'not_empty' ? String(val.value ?? '') : undefined,
      },
    };
    this._patch({ rules });
  }

  protected render() {
    const it = this._isIt;
    const cfg = this._cfg;
    const mode = cfg.mode ?? 'none';
    const rules = cfg.rules ?? [];
    const title = this.sectionTitle || (it ? 'Badge condizionale M3' : 'Conditional M3 badge');

    return html`
      <div class="badge-editor">
        <div class="badge-editor-title">
          <ha-icon icon="mdi:decagram-outline"></ha-icon>
          <span>${title}</span>
        </div>

        <ha-form
          data-badge-form="main"
          .hass=${this.hass}
          .data=${this._buildMainData(cfg)}
          .schema=${this._buildMainSchema(cfg)}
          .computeLabel=${this._computeMainLabel}
          .computeHelper=${this._computeMainHelper}
          @value-changed=${this._onMainFormChanged}
        ></ha-form>

        ${mode === 'dot' || mode === 'attribute'
          ? html`
              ${rules.length > 0
                ? html`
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
                            <ha-form
                              data-badge-form="rule"
                              .hass=${this.hass}
                              .data=${{
                                operator: rule.condition.operator,
                                value: rule.condition.value !== undefined ? String(rule.condition.value) : '',
                                tone: rule.tone ?? 'error',
                                variant: rule.variant ?? 'dot',
                              }}
                              .schema=${this._buildRuleSchema(rule)}
                              .computeLabel=${this._computeRuleLabel}
                              @value-changed=${(ev: CustomEvent<{ value: Record<string, unknown> }>) => {
                                ev.stopPropagation();
                                this._updateRuleFromForm(idx, ev.detail.value ?? {});
                              }}
                            ></ha-form>
                          </div>
                        `,
                      )}
                    </div>
                  `
                : nothing}

              <button type="button" class="add-rule-btn" @click=${() => this._addRule()}>
                <ha-icon icon="mdi:plus"></ha-icon>
                <span>${it ? 'Aggiungi condizione' : 'Add condition'}</span>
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
      gap: 12px;
      padding: 14px;
      border-radius: 16px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.24));
      background: var(--secondary-background-color, rgba(128, 128, 128, 0.06));
    }

    .badge-editor-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
      color: var(--primary-text-color);
      --mdc-icon-size: 18px;
    }

    .rules-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rule-card {
      padding: 12px;
      border-radius: 12px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.22));
      background: var(--card-background-color, rgba(128, 128, 128, 0.04));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rule-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
      color: var(--primary-text-color);
    }

    .rule-del {
      border: none;
      background: transparent;
      color: var(--error-color, #b3261e);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 8px;
      border-radius: 8px;
    }

    .rule-del:hover {
      background: color-mix(in srgb, var(--error-color, #b3261e) 12%, transparent);
    }

    .add-rule-btn {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--divider-color, rgba(128, 128, 128, 0.28));
      background: transparent;
      color: var(--primary-color, var(--md-sys-color-primary, #3b5ba9));
      font-size: 12px;
      font-weight: 600;
      padding: 7px 14px;
      border-radius: 999px;
      cursor: pointer;
      --mdc-icon-size: 16px;
    }

    .add-rule-btn:hover {
      background: color-mix(in srgb, var(--primary-color, #3b5ba9) 10%, transparent);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-badge-config-editor': M3EBadgeConfigEditor;
  }
}
