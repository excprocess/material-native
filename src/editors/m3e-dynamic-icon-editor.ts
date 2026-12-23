import { LitElement, css, html, nothing, svg } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import {
  DYNAMIC_ICON_CATALOG,
  DYNAMIC_ICON_IDS,
  detectDynamicIcon,
  isDynamicIconId,
  type DynamicIconId,
  type M3eDynamicIconConfig,
} from '../utils/dynamic-icon-paths';
import { clampHistoryDays, DEFAULT_HISTORY_DAYS, MAX_HISTORY_DAYS } from '../utils/dynamic-icon-stats';

@customElement('m3e-dynamic-icon-editor')
export class M3EDynamicIconEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public value?: M3eDynamicIconConfig;
  @property({ type: String }) public entityId?: string;
  @property({ attribute: false }) public entityIds?: string[];

  private get _isIt(): boolean {
    return String(this.hass?.language ?? '').toLowerCase().startsWith('it');
  }

  private _emit(next: M3eDynamicIconConfig): void {
    const clean: M3eDynamicIconConfig = { ...next };
    if (clean.min === undefined || Number.isNaN(clean.min)) delete clean.min;
    if (clean.max === undefined || Number.isNaN(clean.max)) delete clean.max;
    if (clean.history_days !== undefined) {
      clean.history_days = clampHistoryDays(clean.history_days);
    }
    if (!clean.auto_history) {
      delete clean.auto_history;
      delete clean.history_days;
    }
    this.value = clean;
    this.dispatchEvent(
      new CustomEvent<{ value: M3eDynamicIconConfig }>('m3e-dynamic-icon-changed', {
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
          enabled: 'Icona dinamica',
          icon: 'Tipo icona',
          min: 'Min manuale',
          max: 'Max manuale',
          auto_history: 'Calibra da storico (Min–Max)',
          history_days: 'Giorni di storico (1–30)',
        }
      : {
          enabled: 'Dynamic icon',
          icon: 'Icon type',
          min: 'Manual min',
          max: 'Manual max',
          auto_history: 'Calibrate from history (Min–Max)',
          history_days: 'History days (1–30)',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _onFormChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    e.stopPropagation();
    const cur = this.value ?? {};
    const v = e.detail.value ?? {};
    const next: M3eDynamicIconConfig = {
      ...cur,
      enabled: v.enabled !== undefined ? Boolean(v.enabled) : Boolean(cur.enabled),
    };
    if (v.icon !== undefined) {
      next.icon = v.icon === 'auto' || isDynamicIconId(v.icon) ? (v.icon as 'auto' | DynamicIconId) : 'auto';
    }
    if (v.auto_history !== undefined) {
      next.auto_history = Boolean(v.auto_history);
    }
    if (v.history_days !== undefined) {
      next.history_days = clampHistoryDays(Number(v.history_days));
    }
    if ('min' in v) {
      const n = v.min === '' || v.min === null || v.min === undefined ? undefined : Number(v.min);
      next.min = n !== undefined && Number.isFinite(n) ? n : undefined;
    }
    if ('max' in v) {
      const n = v.max === '' || v.max === null || v.max === undefined ? undefined : Number(v.max);
      next.max = n !== undefined && Number.isFinite(n) ? n : undefined;
    }
    this._emit(next);
  };

  protected override render() {
    const it = this._isIt;
    const cfg = this.value ?? {};
    const enabled = Boolean(cfg.enabled);
    const detected = detectDynamicIcon(this.hass, this.entityId, this.entityIds);
    const selectedIcon: 'auto' | DynamicIconId =
      cfg.icon && cfg.icon !== 'auto' && isDynamicIconId(cfg.icon) ? cfg.icon : 'auto';
    const effectiveId: DynamicIconId | null = selectedIcon === 'auto' ? detected : selectedIcon;
    const def = effectiveId ? DYNAMIC_ICON_CATALOG[effectiveId] : null;
    const autoHistory = Boolean(cfg.auto_history);
    const historyDays = clampHistoryDays(cfg.history_days);

    const detectedLabel = detected
      ? it
        ? DYNAMIC_ICON_CATALOG[detected].labelIt
        : DYNAMIC_ICON_CATALOG[detected].labelEn
      : it
        ? 'nessuna'
        : 'none';

    const iconOptions = [
      {
        value: 'auto',
        label: it ? `Automatica (${detectedLabel})` : `Auto (${detectedLabel})`,
      },
      ...DYNAMIC_ICON_IDS.map((id) => ({
        value: id,
        label: it ? DYNAMIC_ICON_CATALOG[id].labelIt : DYNAMIC_ICON_CATALOG[id].labelEn,
      })),
    ];

    const topSchema: unknown[] = [{ name: 'enabled', selector: { boolean: {} } }];
    if (enabled) {
      topSchema.push({
        name: 'icon',
        selector: {
          select: {
            mode: 'dropdown',
            options: iconOptions,
          },
        },
      });
    }

    const scaleSchema: unknown[] = [];
    if (enabled) {
      if (!autoHistory) {
        scaleSchema.push({
          type: 'grid',
          name: '',
          schema: [
            { name: 'min', selector: { number: { step: 'any', mode: 'box' } } },
            { name: 'max', selector: { number: { step: 'any', mode: 'box' } } },
          ],
        });
      }
      scaleSchema.push({ name: 'auto_history', selector: { boolean: {} } });
      if (autoHistory) {
        scaleSchema.push({
          name: 'history_days',
          selector: { number: { min: 1, max: MAX_HISTORY_DAYS, step: 1, mode: 'slider' } },
        });
      }
    }

    const formData: Record<string, unknown> = {
      enabled,
      icon: selectedIcon,
      min: cfg.min ?? '',
      max: cfg.max ?? '',
      auto_history: autoHistory,
      history_days: historyDays ?? DEFAULT_HISTORY_DAYS,
    };

    const statusBadge = enabled
      ? def
        ? it
          ? def.labelIt
          : def.labelEn
        : it
          ? 'Auto'
          : 'Auto'
      : it
        ? 'Disattivata'
        : 'Off';

    return html`
      <ha-expansion-panel outlined .expanded=${enabled}>
        <ha-icon slot="leading-icon" icon="mdi:water-percent"></ha-icon>
        <span slot="header" class="panel-header">
          <span>${it ? 'Icona dinamica' : 'Dynamic icon'}</span>
          <span class="panel-sub">${statusBadge}</span>
        </span>
        <div class="panel-body">
          <ha-form
            .hass=${this.hass}
            .data=${formData}
            .schema=${topSchema}
            .computeLabel=${this._computeLabel}
            @value-changed=${this._onFormChanged}
          ></ha-form>

          ${enabled && def
            ? html`
                <div class="preview-row">
                  <svg class="preview-svg" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                    ${svg`<path d=${def.basePath} fill="currentColor" opacity="0.28" />`}
                    ${svg`<path d=${def.fillPath} fill="currentColor" />`}
                  </svg>
                  <div class="preview-meta">
                    <span class="preview-title">${it ? def.labelIt : def.labelEn}</span>
                    <span class="preview-sub">
                      ${it ? 'Default scala:' : 'Default range:'} ${def.defaultMin} – ${def.defaultMax}
                    </span>
                  </div>
                </div>
              `
            : nothing}

          ${enabled
            ? html`
                <div class="scale-section">
                  <span class="section-label">${it ? 'Scala Min / Max' : 'Min / Max Scale'}</span>
                  <ha-form
                    .hass=${this.hass}
                    .data=${formData}
                    .schema=${scaleSchema}
                    .computeLabel=${this._computeLabel}
                    @value-changed=${this._onFormChanged}
                  ></ha-form>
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

    ha-expansion-panel {
      display: block;
      --expansion-panel-content-padding: 0;
    }

    .panel-header {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .panel-sub {
      font-size: 12px;
      font-weight: 400;
      color: var(--secondary-text-color);
    }

    .panel-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .preview-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--secondary-background-color);
      color: var(--primary-color);
    }

    .preview-svg {
      flex-shrink: 0;
    }

    .preview-meta {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .preview-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--primary-text-color);
    }

    .preview-sub {
      font-size: 11.5px;
      color: var(--secondary-text-color);
    }

    .scale-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 4px;
      border-top: 1px solid var(--divider-color, rgba(255, 255, 255, 0.1));
    }

    .section-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--secondary-text-color);
      letter-spacing: 0.02em;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-dynamic-icon-editor': M3EDynamicIconEditor;
  }
}
