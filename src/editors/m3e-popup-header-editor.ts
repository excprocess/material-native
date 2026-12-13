import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import {
  STATEFUL_HEADER_ACTION_SHAPES,
  WIDE_HEADER_ACTION_SHAPES,
  type M3ECardInternalAction,
  type M3EHeaderActionConfig,
  type M3EHeaderActionShape,
  type M3EHeaderCardActionOption,
  type M3EHeaderFormat,
  type M3EPopupHeaderConfig,
} from '../types/popup-header';

const SHAPE_OPTIONS: Array<{ value: M3EHeaderActionShape; labelIt: string; labelEn: string }> = [
  { value: 'icon_transparent', labelIt: 'Icona trasparente', labelEn: 'Transparent icon' },
  { value: 'power_circle', labelIt: 'Cerchio Power (On/Off)', labelEn: 'Power circle (On/Off)' },
  { value: 'morph_toggle', labelIt: 'Toggle morphing', labelEn: 'Morphing toggle' },
  { value: 'switch', labelIt: 'Switch M3', labelEn: 'M3 Switch' },
  { value: 'filled_circle', labelIt: 'Cerchio pieno', labelEn: 'Filled circle' },
  { value: 'outlined_circle', labelIt: 'Cerchio con bordo', labelEn: 'Outlined circle' },
  { value: 'pill_text', labelIt: 'Pillola testo', labelEn: 'Text pill' },
  { value: 'extended_pill', labelIt: 'Pillola icona + testo', labelEn: 'Extended pill' },
];

const ACTION_TYPES = [
  { value: 'toggle', labelIt: 'Attiva/Disattiva (toggle)', labelEn: 'Toggle' },
  { value: 'more-info', labelIt: 'Dettagli (more-info)', labelEn: 'More info' },
  { value: 'navigate', labelIt: 'Naviga (navigate)', labelEn: 'Navigate' },
  { value: 'url', labelIt: 'Apri URL', labelEn: 'Open URL' },
  { value: 'perform-action', labelIt: 'Esegui azione / servizio', labelEn: 'Perform action' },
  { value: 'assist', labelIt: 'Assist', labelEn: 'Assist' },
  { value: 'card-action', labelIt: 'Azione interna card', labelEn: 'Card action' },
  { value: 'none', labelIt: 'Nessuna', labelEn: 'None' },
];

@customElement('m3e-popup-header-editor')
export class M3EPopupHeaderEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public value?: M3EPopupHeaderConfig;
  @property({ type: Boolean }) public fullscreen = false;
  @property({ attribute: false }) public defaultActions: M3EHeaderActionConfig[] = [];
  @property({ attribute: false }) public cardActionOptions: M3EHeaderCardActionOption[] = [];

  @state() private _open = false;
  @state() private _expandedIdx: number | null = null;

  private get _isIt(): boolean {
    return String(this.hass?.language ?? '').toLowerCase().startsWith('it');
  }

  private get _actions(): M3EHeaderActionConfig[] {
    if (this.value?.actions !== undefined) return this.value.actions;
    return this.defaultActions ?? [];
  }

  private _emit(next: M3EPopupHeaderConfig): void {
    const clean: M3EPopupHeaderConfig = { ...next };
    if (clean.title === '') delete clean.title;
    if (clean.subtitle === '') delete clean.subtitle;
    if (!clean.hide_subtitle) delete clean.hide_subtitle;
    this.dispatchEvent(
      new CustomEvent<{ value: M3EPopupHeaderConfig }>('value-changed', {
        detail: { value: clean },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _updateField<K extends keyof M3EPopupHeaderConfig>(
    key: K,
    val: M3EPopupHeaderConfig[K],
  ): void {
    this._emit({ ...(this.value ?? {}), [key]: val });
  }

  private _updateActions(next: M3EHeaderActionConfig[]): void {
    this._emit({ ...(this.value ?? {}), actions: next });
  }

  private _cloneActions(): M3EHeaderActionConfig[] {
    return this._actions.map((a) => ({
      ...a,
      tap_action: a.tap_action ? { ...a.tap_action } : { action: 'none' },
      hold_action: a.hold_action ? { ...a.hold_action } : undefined,
    }));
  }

  private _addAction(): void {
    const list = this._cloneActions();
    list.push({
      shape: 'icon_transparent',
      icon: 'mdi:star-outline',
      tap_action: { action: 'toggle' },
    });
    this._expandedIdx = list.length - 1;
    this._updateActions(list);
  }

  private _removeAction(idx: number): void {
    const list = this._cloneActions();
    list.splice(idx, 1);
    if (this._expandedIdx === idx) this._expandedIdx = null;
    else if (this._expandedIdx !== null && this._expandedIdx > idx) this._expandedIdx -= 1;
    this._updateActions(list);
  }

  private _moveAction(idx: number, dir: -1 | 1): void {
    const list = this._cloneActions();
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    [list[idx], list[target]] = [list[target], list[idx]];
    this._expandedIdx = target;
    this._updateActions(list);
  }

  private _resetDefaults(): void {
    const next = { ...(this.value ?? {}) };
    delete next.actions;
    this._expandedIdx = null;
    this._emit(next);
  }

  private _patchAction(idx: number, patch: Partial<M3EHeaderActionConfig>): void {
    const list = this._cloneActions();
    list[idx] = { ...list[idx], ...patch };
    this._updateActions(list);
  }

  private _renderActionTargetFields(
    actionObj: Record<string, unknown>,
    onChange: (next: Record<string, unknown>) => void,
    isIt: boolean,
  ) {
    const type = String(actionObj.action ?? 'none');
    if (type === 'none' || type === 'assist') return nothing;

    if (type === 'card-action') {
      const current = String(actionObj.card_action ?? '');
      if (this.cardActionOptions.length > 0) {
        return html`
          <label class="field">
            <span>${isIt ? 'Azione interna' : 'Card action'}</span>
            <select
              .value=${current}
              @change=${(e: Event) =>
                onChange({ action: 'card-action', card_action: (e.target as HTMLSelectElement).value })}
            >
              <option value="">${isIt ? 'Seleziona…' : 'Select…'}</option>
              ${this.cardActionOptions.map(
                (opt) => html`<option value=${opt.value} ?selected=${current === opt.value}>${opt.label}</option>`,
              )}
            </select>
          </label>
        `;
      }
      return html`
        <label class="field">
          <span>${isIt ? 'ID azione card' : 'Card action ID'}</span>
          <input
            type="text"
            .value=${current}
            @change=${(e: Event) =>
              onChange({ action: 'card-action', card_action: (e.target as HTMLInputElement).value })}
          />
        </label>
      `;
    }

    if (type === 'navigate') {
      return html`
        <label class="field">
          <span>${isIt ? 'Percorso / #hash' : 'Path / #hash'}</span>
          <input
            type="text"
            placeholder="/lovelace/home"
            .value=${String(actionObj.navigation_path ?? '')}
            @change=${(e: Event) =>
              onChange({ ...actionObj, navigation_path: (e.target as HTMLInputElement).value })}
          />
        </label>
      `;
    }

    if (type === 'url') {
      return html`
        <label class="field">
          <span>URL</span>
          <input
            type="url"
            placeholder="https://..."
            .value=${String(actionObj.url_path ?? '')}
            @change=${(e: Event) =>
              onChange({ ...actionObj, url_path: (e.target as HTMLInputElement).value })}
          />
        </label>
      `;
    }

    if (type === 'perform-action' || type === 'call-service') {
      const target = (actionObj.target as Record<string, unknown> | undefined) ?? {};
      return html`
        <label class="field">
          <span>${isIt ? 'Servizio (dominio.azione)' : 'Service (domain.action)'}</span>
          <input
            type="text"
            placeholder="light.toggle"
            .value=${String(actionObj.perform_action ?? actionObj.service ?? '')}
            @change=${(e: Event) =>
              onChange({
                ...actionObj,
                action: 'perform-action',
                perform_action: (e.target as HTMLInputElement).value,
              })}
          />
        </label>
        <div class="field">
          <span>${isIt ? 'Entità target (opzionale)' : 'Target entity (optional)'}</span>
          <ha-entity-picker
            .hass=${this.hass}
            .value=${typeof target.entity_id === 'string' ? target.entity_id : ''}
            allow-custom-entity
            @value-changed=${(e: CustomEvent<{ value?: string }>) =>
              onChange({
                ...actionObj,
                target: e.detail.value ? { ...target, entity_id: e.detail.value } : undefined,
              })}
          ></ha-entity-picker>
        </div>
      `;
    }

    // toggle / more-info
    return html`
      <div class="field">
        <span>${isIt ? 'Entità (opzionale, default card)' : 'Entity (optional, defaults to card)'}</span>
        <ha-entity-picker
          .hass=${this.hass}
          .value=${String(actionObj.entity ?? '')}
          allow-custom-entity
          @value-changed=${(e: CustomEvent<{ value?: string }>) =>
            onChange({ ...actionObj, entity: e.detail.value || undefined })}
        ></ha-entity-picker>
      </div>
    `;
  }

  private _renderActionEditor(action: M3EHeaderActionConfig, idx: number) {
    const it = this._isIt;
    const expanded = this._expandedIdx === idx;
    const isStateful = STATEFUL_HEADER_ACTION_SHAPES.has(action.shape);
    const shapeLabel =
      SHAPE_OPTIONS.find((s) => s.value === action.shape)?.[it ? 'labelIt' : 'labelEn'] ??
      action.shape;
    const tapObj = (action.tap_action ?? { action: 'none' }) as Record<string, unknown>;
    const holdObj = (action.hold_action ?? { action: 'none' }) as Record<string, unknown>;

    return html`
      <div class="action-item">
        <div class="action-summary" @click=${() => (this._expandedIdx = expanded ? null : idx)}>
          <ha-icon class="sum-icon" .icon=${action.icon || 'mdi:circle-outline'}></ha-icon>
          <div class="sum-text">
            <span class="sum-title">${action.label || shapeLabel}</span>
            <span class="sum-sub">${shapeLabel} · ${String(tapObj.action ?? 'none')}</span>
          </div>
          <button
            type="button"
            class="mini-btn"
            aria-label="Up"
            ?disabled=${idx === 0}
            @click=${(e: Event) => {
              e.stopPropagation();
              this._moveAction(idx, -1);
            }}
          >
            <ha-icon icon="mdi:chevron-up"></ha-icon>
          </button>
          <button
            type="button"
            class="mini-btn"
            aria-label="Down"
            ?disabled=${idx === this._actions.length - 1}
            @click=${(e: Event) => {
              e.stopPropagation();
              this._moveAction(idx, 1);
            }}
          >
            <ha-icon icon="mdi:chevron-down"></ha-icon>
          </button>
          <button
            type="button"
            class="mini-btn danger"
            aria-label="Delete"
            @click=${(e: Event) => {
              e.stopPropagation();
              this._removeAction(idx);
            }}
          >
            <ha-icon icon="mdi:delete-outline"></ha-icon>
          </button>
        </div>

        ${expanded
          ? html`
              <div class="action-body">
                <label class="field">
                  <span>${it ? 'Forma pulsante' : 'Button shape'}</span>
                  <select
                    .value=${action.shape}
                    @change=${(e: Event) =>
                      this._patchAction(idx, {
                        shape: (e.target as HTMLSelectElement).value as M3EHeaderActionShape,
                      })}
                  >
                    ${SHAPE_OPTIONS.map(
                      (s) =>
                        html`<option value=${s.value} ?selected=${action.shape === s.value}>
                          ${it ? s.labelIt : s.labelEn}
                        </option>`,
                    )}
                  </select>
                </label>

                <div class="row-2">
                  <div class="field">
                    <span>${it ? 'Icona' : 'Icon'}</span>
                    <ha-icon-picker
                      .hass=${this.hass}
                      .value=${action.icon ?? ''}
                      @value-changed=${(e: CustomEvent<{ value?: string }>) =>
                        this._patchAction(idx, { icon: e.detail.value || undefined })}
                    ></ha-icon-picker>
                  </div>
                  <label class="field">
                    <span>${it ? 'Etichetta' : 'Label'}</span>
                    <input
                      type="text"
                      .value=${action.label ?? ''}
                      @change=${(e: Event) =>
                        this._patchAction(idx, {
                          label: (e.target as HTMLInputElement).value || undefined,
                        })}
                    />
                  </label>
                </div>

                ${isStateful
                  ? html`
                      <div class="field">
                        <span>${it ? 'Entità stato (opzionale)' : 'State entity (optional)'}</span>
                        <ha-entity-picker
                          .hass=${this.hass}
                          .value=${action.state_entity ?? ''}
                          allow-custom-entity
                          @value-changed=${(e: CustomEvent<{ value?: string }>) =>
                            this._patchAction(idx, { state_entity: e.detail.value || undefined })}
                        ></ha-entity-picker>
                      </div>
                    `
                  : nothing}

                <label class="field">
                  <span>${it ? 'Azione al tocco' : 'Tap action'}</span>
                  <select
                    .value=${String(tapObj.action ?? 'none')}
                    @change=${(e: Event) => {
                      const nextType = (e.target as HTMLSelectElement).value;
                      this._patchAction(idx, {
                        tap_action:
                          nextType === 'card-action'
                            ? ({ action: 'card-action', card_action: '' } as M3ECardInternalAction)
                            : { action: nextType },
                      });
                    }}
                  >
                    ${ACTION_TYPES.map(
                      (a) =>
                        html`<option
                          value=${a.value}
                          ?selected=${String(tapObj.action ?? 'none') === a.value}
                        >
                          ${it ? a.labelIt : a.labelEn}
                        </option>`,
                    )}
                  </select>
                </label>
                ${this._renderActionTargetFields(
                  tapObj,
                  (next) => this._patchAction(idx, { tap_action: next }),
                  it,
                )}

                <label class="field">
                  <span>${it ? 'Azione pressione lunga' : 'Hold action'}</span>
                  <select
                    .value=${String(holdObj.action ?? 'none')}
                    @change=${(e: Event) => {
                      const nextType = (e.target as HTMLSelectElement).value;
                      this._patchAction(idx, {
                        hold_action:
                          nextType === 'none'
                            ? undefined
                            : nextType === 'card-action'
                              ? ({ action: 'card-action', card_action: '' } as M3ECardInternalAction)
                              : { action: nextType },
                      });
                    }}
                  >
                    ${ACTION_TYPES.map(
                      (a) =>
                        html`<option
                          value=${a.value}
                          ?selected=${String(holdObj.action ?? 'none') === a.value}
                        >
                          ${it ? a.labelIt : a.labelEn}
                        </option>`,
                    )}
                  </select>
                </label>
                ${this._renderActionTargetFields(
                  holdObj,
                  (next) => this._patchAction(idx, { hold_action: next }),
                  it,
                )}
              </div>
            `
          : nothing}
      </div>
    `;
  }

  protected override render() {
    const it = this._isIt;
    const savedFormat: M3EHeaderFormat = this.value?.format ?? 'small';
    const effectiveFormat: M3EHeaderFormat = this.fullscreen ? savedFormat : 'small';
    const isCustomActions = this.value?.actions !== undefined;
    const actions = this._actions;
    const wideCount = actions.filter((a) => WIDE_HEADER_ACTION_SHAPES.has(a.shape)).length;
    const budgetWarning =
      effectiveFormat === 'small'
        ? actions.length > 3 || wideCount > 2 || (wideCount > 0 && actions.length > 2)
        : actions.length > 3;

    return html`
      <div class="section">
        <button type="button" class="section-toggle" @click=${() => (this._open = !this._open)}>
          <ha-icon icon="mdi:page-layout-header"></ha-icon>
          <span class="section-title">${it ? 'Header popup' : 'Popup header'}</span>
          <ha-icon .icon=${this._open ? 'mdi:chevron-up' : 'mdi:chevron-down'}></ha-icon>
        </button>

        ${this._open
          ? html`
              <div class="section-body">
                <label class="field">
                  <span>${it ? 'Formato header' : 'Header format'}</span>
                  <select
                    .value=${savedFormat}
                    @change=${(e: Event) =>
                      this._updateField(
                        'format',
                        (e.target as HTMLSelectElement).value as M3EHeaderFormat,
                      )}
                  >
                    <option value="small" ?selected=${savedFormat === 'small'}>
                      Small (64px)
                    </option>
                    <option value="large" ?selected=${savedFormat === 'large'}>
                      Large (152px · Fullscreen)
                    </option>
                    <option value="fullscreen_tonal" ?selected=${savedFormat === 'fullscreen_tonal'}>
                      Fullscreen Tonal (← + Collapse)
                    </option>
                  </select>
                </label>

                ${!this.fullscreen && savedFormat !== 'small'
                  ? html`
                      <div class="banner info">
                        ${it
                          ? 'Fullscreen disattivo: verrà mostrato temporaneamente Small (× a sinistra). Il valore salvato resta conservato.'
                          : 'Fullscreen is off: visually falling back to Small (× left). Your saved format is preserved.'}
                      </div>
                    `
                  : nothing}

                <div class="row-2">
                  <label class="field">
                    <span>${it ? 'Titolo personalizzato' : 'Custom title'}</span>
                    <input
                      type="text"
                      placeholder=${it ? 'Automatico' : 'Auto'}
                      .value=${this.value?.title ?? ''}
                      @change=${(e: Event) =>
                        this._updateField('title', (e.target as HTMLInputElement).value)}
                    />
                  </label>
                  <label class="field">
                    <span>${it ? 'Sottotitolo personalizzato' : 'Custom subtitle'}</span>
                    <input
                      type="text"
                      placeholder=${it ? 'Automatico' : 'Auto'}
                      .value=${this.value?.subtitle ?? ''}
                      @change=${(e: Event) =>
                        this._updateField('subtitle', (e.target as HTMLInputElement).value)}
                    />
                  </label>
                </div>

                <label class="toggle-row">
                  <span>${it ? 'Nascondi sottotitolo' : 'Hide subtitle'}</span>
                  <input
                    type="checkbox"
                    .checked=${Boolean(this.value?.hide_subtitle)}
                    @change=${(e: Event) =>
                      this._updateField('hide_subtitle', (e.target as HTMLInputElement).checked)}
                  />
                </label>

                <div class="actions-header">
                  <span>
                    ${it ? 'Pulsanti header' : 'Header buttons'}
                    ${!isCustomActions
                      ? html`<em class="default-tag">${it ? '(predefiniti)' : '(defaults)'}</em>`
                      : nothing}
                  </span>
                  ${isCustomActions
                    ? html`
                        <button type="button" class="link-btn" @click=${() => this._resetDefaults()}>
                          ${it ? 'Ripristina' : 'Reset'}
                        </button>
                      `
                    : nothing}
                </div>

                ${budgetWarning
                  ? html`
                      <div class="banner warn">
                        ${effectiveFormat === 'small'
                          ? it
                            ? 'Spazio ridotto su Small: consigliati max 3 pulsanti compatti o max 2 pulsanti larghi.'
                            : 'Tight space on Small: recommend max 3 compact buttons or max 2 wide buttons.'
                          : it
                            ? 'Consigliati max 3 pulsanti nell’header.'
                            : 'Recommend max 3 buttons in the header.'}
                      </div>
                    `
                  : nothing}

                <div class="actions-list">
                  ${actions.map((a, i) => this._renderActionEditor(a, i))}
                </div>

                <button type="button" class="add-btn" @click=${() => this._addAction()}>
                  <ha-icon icon="mdi:plus"></ha-icon>
                  <span>${it ? 'Aggiungi pulsante' : 'Add button'}</span>
                </button>
              </div>
            `
          : nothing}
      </div>
    `;
  }

  static override styles = css`
    :host {
      display: block;
      margin-top: 12px;
    }

    .section {
      border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.14));
      border-radius: 16px;
      overflow: hidden;
      background: var(--card-background-color, transparent);
    }

    .section-toggle {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border: 0;
      background: transparent;
      color: var(--primary-text-color, #e3e2e6);
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
    }

    .section-title {
      flex: 1 1 auto;
    }

    .section-body {
      padding: 0 14px 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .row-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      color: var(--secondary-text-color, #b0b3be);
    }

    .field input,
    .field select {
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.18));
      background: var(--input-fill-color, rgba(255, 255, 255, 0.05));
      color: var(--primary-text-color, #e3e2e6);
      font-size: 13px;
      font-family: inherit;
    }

    .toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      color: var(--primary-text-color, #e3e2e6);
    }

    .banner {
      padding: 8px 10px;
      border-radius: 10px;
      font-size: 12px;
      line-height: 16px;
    }
    .banner.info {
      background: color-mix(in srgb, var(--primary-color, #6b8cff) 14%, transparent);
      color: var(--primary-text-color, #e3e2e6);
    }
    .banner.warn {
      background: color-mix(in srgb, var(--warning-color, #ffb300) 18%, transparent);
      color: var(--primary-text-color, #e3e2e6);
    }

    .actions-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--primary-text-color, #e3e2e6);
    }

    .default-tag {
      font-style: normal;
      font-weight: 400;
      color: var(--secondary-text-color, #b0b3be);
      margin-left: 4px;
    }

    .link-btn {
      border: 0;
      background: transparent;
      color: var(--primary-color, #6b8cff);
      font-size: 12px;
      cursor: pointer;
    }

    .actions-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .action-item {
      border: 1px solid var(--divider-color, rgba(255, 255, 255, 0.12));
      border-radius: 12px;
      overflow: hidden;
    }

    .action-summary {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      cursor: pointer;
    }

    .sum-icon {
      --mdc-icon-size: 20px;
      color: var(--secondary-text-color, #b0b3be);
    }

    .sum-text {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }

    .sum-title {
      font-size: 13px;
      font-weight: 500;
      color: var(--primary-text-color, #e3e2e6);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .sum-sub {
      font-size: 11px;
      color: var(--secondary-text-color, #b0b3be);
    }

    .mini-btn {
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--secondary-text-color, #b0b3be);
      display: grid;
      place-items: center;
      cursor: pointer;
    }
    .mini-btn:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .mini-btn.danger {
      color: var(--error-color, #ff6b6b);
    }
    .mini-btn ha-icon {
      --mdc-icon-size: 18px;
    }

    .action-body {
      padding: 10px;
      border-top: 1px solid var(--divider-color, rgba(255, 255, 255, 0.1));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .add-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 9999px;
      border: 1px dashed var(--divider-color, rgba(255, 255, 255, 0.28));
      background: transparent;
      color: var(--primary-text-color, #e3e2e6);
      font-size: 13px;
      cursor: pointer;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-popup-header-editor': M3EPopupHeaderEditor;
  }
}
