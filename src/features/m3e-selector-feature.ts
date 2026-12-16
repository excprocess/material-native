import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3EOptionIconConfig,
  M3ESelectorFeatureConfig,
} from '../types/home-assistant';
import {
  closeModalDialog,
  forceCloseDialog,
  openModalDialog,
} from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { getLocale } from '../utils/i18n';
import '../components/m3e-option-selector';

export interface LovelaceCardFeatureContext {
  entity_id?: string;
  area_id?: string;
}

interface ResolvedSelectorSource {
  options: string[];
  current: string;
  serviceDomain: string;
  serviceName: string;
  payloadKey: string;
}

export function resolveOptionIcon(
  optionIcons: M3EOptionIconConfig[] | undefined,
  option: string,
): string | undefined {
  if (!Array.isArray(optionIcons) || optionIcons.length === 0) return undefined;
  const norm = option.trim().toLowerCase();
  const hit = optionIcons.find((item) => item.option?.trim().toLowerCase() === norm);
  return hit?.icon?.trim() || undefined;
}

function resolveSelectorSource(entity: HassEntity | undefined): ResolvedSelectorSource | null {
  if (!entity) return null;
  const eid = entity.entity_id;
  const domain = eid.split('.')[0] ?? '';
  const attrs = entity.attributes as Record<string, unknown>;

  if (domain === 'select' || domain === 'input_select') {
    const opts = Array.isArray(attrs.options) ? attrs.options.map(String) : [];
    return {
      options: opts,
      current: String(entity.state ?? ''),
      serviceDomain: domain,
      serviceName: 'select_option',
      payloadKey: 'option',
    };
  }
  if (domain === 'climate') {
    if (Array.isArray(attrs.hvac_modes)) {
      return {
        options: attrs.hvac_modes.map(String),
        current: String(entity.state ?? ''),
        serviceDomain: 'climate',
        serviceName: 'set_hvac_mode',
        payloadKey: 'hvac_mode',
      };
    }
    if (Array.isArray(attrs.preset_modes)) {
      return {
        options: attrs.preset_modes.map(String),
        current: String(attrs.preset_mode ?? ''),
        serviceDomain: 'climate',
        serviceName: 'set_preset_mode',
        payloadKey: 'preset_mode',
      };
    }
  }
  if (domain === 'media_player' && Array.isArray(attrs.source_list)) {
    return {
      options: attrs.source_list.map(String),
      current: String(attrs.source ?? ''),
      serviceDomain: 'media_player',
      serviceName: 'select_source',
      payloadKey: 'source',
    };
  }
  if (domain === 'fan' && Array.isArray(attrs.preset_modes)) {
    return {
      options: attrs.preset_modes.map(String),
      current: String(attrs.preset_mode ?? ''),
      serviceDomain: 'fan',
      serviceName: 'set_preset_mode',
      payloadKey: 'preset_mode',
    };
  }
  if (domain === 'light' && Array.isArray(attrs.effect_list)) {
    return {
      options: attrs.effect_list.map(String),
      current: String(attrs.effect ?? ''),
      serviceDomain: 'light',
      serviceName: 'turn_on',
      payloadKey: 'effect',
    };
  }
  if (domain === 'humidifier' && Array.isArray(attrs.available_modes)) {
    return {
      options: attrs.available_modes.map(String),
      current: String(attrs.mode ?? ''),
      serviceDomain: 'humidifier',
      serviceName: 'set_mode',
      payloadKey: 'mode',
    };
  }
  if (domain === 'water_heater' && Array.isArray(attrs.operation_list)) {
    return {
      options: attrs.operation_list.map(String),
      current: String(attrs.operation_mode ?? ''),
      serviceDomain: 'water_heater',
      serviceName: 'set_operation_mode',
      payloadKey: 'operation_mode',
    };
  }
  if (Array.isArray(attrs.options)) {
    return {
      options: attrs.options.map(String),
      current: String(entity.state ?? ''),
      serviceDomain: domain,
      serviceName: 'select_option',
      payloadKey: 'option',
    };
  }
  return null;
}

@customElement('m3e-selector-feature-editor')
export class M3ESelectorFeatureEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ESelectorFeatureConfig;

  public setConfig(config: M3ESelectorFeatureConfig): void {
    this._config = {
      ...config,
      type: 'custom:m3e-selector-feature',
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3ESelectorFeatureConfig): void {
    const cleaned: M3ESelectorFeatureConfig = {
      ...next,
      type: 'custom:m3e-selector-feature',
    };
    if (!cleaned.entity) delete cleaned.entity;
    if (!cleaned.name) delete cleaned.name;
    if (!cleaned.icon) delete cleaned.icon;
    if (Array.isArray(cleaned.option_icons)) {
      const valid = cleaned.option_icons.filter(
        (item) => item && (item.option?.trim() || item.icon?.trim()),
      );
      if (valid.length > 0) cleaned.option_icons = valid;
      else delete cleaned.option_icons;
    }
    this._config = cleaned;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: cleaned },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onFormChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    this._emit({
      ...this._config,
      ...(e.detail.value as Partial<M3ESelectorFeatureConfig>),
    });
  };

  private _computeLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    const labels: Record<string, string> = isIt
      ? {
          entity: 'Entità alternativa (opzionale, default = card)',
          name: 'Etichetta personalizzata (opzionale)',
          icon: 'Icona predefinita (opzionale)',
        }
      : {
          entity: 'Override entity (optional, defaults to card entity)',
          name: 'Custom label (optional)',
          icon: 'Default icon (optional)',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _addOptionIcon(): void {
    if (!this._config) return;
    const list = [...(this._config.option_icons ?? []), { option: '', icon: '' }];
    this._emit({ ...this._config, option_icons: list });
  }

  private _removeOptionIcon(idx: number): void {
    if (!this._config) return;
    const list = [...(this._config.option_icons ?? [])];
    list.splice(idx, 1);
    this._emit({ ...this._config, option_icons: list });
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const isIt = this._isIt;
    const schema = [
      { name: 'entity', selector: { entity: {} } },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'name', selector: { text: {} } },
          { name: 'icon', selector: { icon: {} } },
        ],
      },
    ];
    const data = {
      entity: this._config.entity ?? '',
      name: this._config.name ?? '',
      icon: this._config.icon ?? '',
    };
    const optionIcons = this._config.option_icons ?? [];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${data}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onFormChanged}
        ></ha-form>

        <div class="opt-icons-section">
          <div class="opt-icons-head">
            <span>${isIt ? 'Icone per opzioni specifiche' : 'Custom option icons'}</span>
            <button type="button" class="add-btn" @click=${() => this._addOptionIcon()}>
              + ${isIt ? 'Aggiungi' : 'Add'}
            </button>
          </div>
          ${optionIcons.map(
            (item, idx) => html`
              <div class="opt-icon-row">
                <ha-form
                  .hass=${this.hass}
                  .data=${{
                    option: item.option ?? '',
                    icon: item.icon ?? '',
                  }}
                  .schema=${[
                    {
                      type: 'grid',
                      name: '',
                      schema: [
                        { name: 'option', selector: { text: {} } },
                        { name: 'icon', selector: { icon: {} } },
                      ],
                    },
                  ]}
                  .computeLabel=${(s: { name: string }) =>
                    s.name === 'option'
                      ? isIt
                        ? 'Opzione'
                        : 'Option'
                      : isIt
                        ? 'Icona'
                        : 'Icon'}
                  @value-changed=${(e: CustomEvent<{ value: Record<string, unknown> }>) => {
                    if (!this._config) return;
                    const list = [...(this._config.option_icons ?? [])];
                    const cur = list[idx] ?? { option: '', icon: '' };
                    list[idx] = {
                      option: String(e.detail.value.option ?? cur.option ?? ''),
                      icon: String(e.detail.value.icon ?? cur.icon ?? ''),
                    };
                    this._emit({ ...this._config, option_icons: list });
                  }}
                ></ha-form>
                <button
                  type="button"
                  class="del-btn"
                  aria-label=${isIt ? 'Rimuovi' : 'Remove'}
                  @click=${() => this._removeOptionIcon(idx)}
                >
                  ×
                </button>
              </div>
            `,
          )}
        </div>
      </div>
    `;
  }

  static styles = css`
    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .opt-icons-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 4px;
    }

    .opt-icons-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 500;
      color: var(--secondary-text-color);
    }

    .add-btn {
      border: 0;
      border-radius: 9999px;
      padding: 6px 12px;
      background: var(--primary-color);
      color: var(--text-primary-color, #fff);
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .opt-icon-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 36px;
      gap: 8px;
      align-items: center;
    }

    .del-btn {
      width: 36px;
      height: 36px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--secondary-text-color);
      font-size: 20px;
      cursor: pointer;
      display: grid;
      place-items: center;
    }

    .del-btn:hover {
      background: color-mix(in srgb, currentColor 10%, transparent);
    }
  `;
}

@customElement('m3e-selector-feature')
export class M3ESelectorFeature extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public context?: LovelaceCardFeatureContext;
  @property({ attribute: false }) public stateObj?: HassEntity;
  @state() private _config?: M3ESelectorFeatureConfig;
  @state() private _popupOpen = false;
  @state() private _pendingValue = '';

  @query('dialog.selector-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.selector-dialog-surface') private _surfaceEl?: HTMLElement;
  @query('.selector-pill') private _pillEl?: HTMLElement;

  public static getStubConfig(): M3ESelectorFeatureConfig {
    return {
      type: 'custom:m3e-selector-feature',
    };
  }

  public static getConfigElement(): HTMLElement {
    return document.createElement('m3e-selector-feature-editor');
  }

  public setConfig(config: M3ESelectorFeatureConfig): void {
    this._config = {
      ...config,
      type: 'custom:m3e-selector-feature',
    };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    forceCloseDialog(this._dialogEl, this._surfaceEl, () => {
      this._popupOpen = false;
      this._pendingValue = '';
    });
  }

  private async _openPopup(): Promise<void> {
    if (this._popupOpen && this._dialogEl?.open) return;
    this._popupOpen = true;
    await this.updateComplete;
    if (!this._dialogEl) {
      this._popupOpen = false;
      return;
    }
    openModalDialog(this._dialogEl, this._surfaceEl, {
      originRect: this._pillEl?.getBoundingClientRect() ?? null,
      onRequestClose: () => this._closePopup(),
      onForceReset: () => {
        this._popupOpen = false;
        this._pendingValue = '';
      },
    });
  }

  private _closePopup(): void {
    closeModalDialog(this._dialogEl, this._surfaceEl, () => {
      this._popupOpen = false;
      this._pendingValue = '';
    });
  }

  private async _selectOption(
    entityId: string,
    src: ResolvedSelectorSource,
    value: string,
  ): Promise<void> {
    if (!this.hass) return;
    this._pendingValue = value;
    try {
      await this.hass.callService(src.serviceDomain, src.serviceName, {
        entity_id: entityId,
        [src.payloadKey]: value,
      });
    } finally {
      this._pendingValue = '';
      this._closePopup();
    }
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const entityId =
      this._config.entity?.trim() || this.context?.entity_id || this.stateObj?.entity_id || '';
    if (!entityId) return nothing;
    const ent = this.hass.states[entityId] ?? this.stateObj;
    const src = resolveSelectorSource(ent);
    if (!src || src.options.length === 0) return nothing;

    const isIt = getLocale(this.hass) === 'it';
    const current = src.current || src.options[0] || '';
    const activeIcon =
      resolveOptionIcon(this._config.option_icons, current) || this._config.icon?.trim();
    const title =
      this._config.name?.trim() ||
      String(ent?.attributes.friendly_name || (isIt ? 'Seleziona' : 'Select'));

    return html`
      <div class="feature-shell">
        <button
          type="button"
          class="selector-pill"
          aria-haspopup="dialog"
          @click=${(e: Event) => {
            e.stopPropagation();
            void this._openPopup();
          }}
        >
          <span class="pill-icon">
            ${activeIcon
              ? html`<ha-icon .icon=${activeIcon}></ha-icon>`
              : ent
                ? html`<ha-state-icon .hass=${this.hass} .stateObj=${ent}></ha-state-icon>`
                : html`<ha-icon icon="mdi:format-list-bulleted"></ha-icon>`}
          </span>
          <span class="pill-label">
            ${this._config.name?.trim()
              ? html`<span class="pill-prefix">${this._config.name.trim()} · </span>`
              : nothing}
            <span class="pill-value">${current}</span>
          </span>
          <svg viewBox="0 0 24 24" class="pill-chev" aria-hidden="true">
            <path
              fill="currentColor"
              d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41Z"
            />
          </svg>
        </button>
      </div>

      <dialog
        class="m3e-dialog selector-dialog"
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closePopup();
        }}
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closePopup();
        }}
        @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
      >
        ${this._popupOpen
          ? html`
              <div class="m3e-dialog-surface selector-dialog-surface">
                <m3e-option-selector
                  variant="standard"
                  .headless=${false}
                  .sheetTitle=${title}
                  .caseInsensitive=${false}
                  .options=${src.options.map((opt) => {
                    const optIcon = resolveOptionIcon(this._config?.option_icons, opt);
                    return {
                      value: opt,
                      label: opt,
                      icon: optIcon ? html`<ha-icon .icon=${optIcon}></ha-icon>` : nothing,
                    };
                  })}
                  .selectedValue=${current}
                  .pendingValue=${this._pendingValue}
                  @m3e-select=${(e: CustomEvent<{ value: string }>) =>
                    void this._selectOption(entityId, src, e.detail.value)}
                  @m3e-close=${() => this._closePopup()}
                ></m3e-option-selector>
              </div>
            `
          : nothing}
      </dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .feature-shell {
        display: flex;
        align-items: center;
        min-height: var(--feature-height, 44px);
        padding: 2px 0;
        box-sizing: border-box;
      }

      .selector-pill {
        width: 100%;
        height: 44px;
        padding: 0 14px;
        border: 0;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #282930);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14px;
        font-weight: 500;
        display: flex;
        align-items: center;
        gap: 10px;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      .selector-pill:hover {
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-surface, #e3e2e6) 8%,
          var(--md-sys-color-surface-container-high, #282930)
        );
      }

      .selector-pill:active {
        transform: scale(0.98);
      }

      .pill-icon {
        width: 20px;
        height: 20px;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-primary, #a8c7fa);
        flex-shrink: 0;
      }

      .pill-icon ha-icon,
      .pill-icon ha-state-icon {
        --mdc-icon-size: 20px;
        width: 20px;
        height: 20px;
      }

      .pill-label {
        flex: 1 1 auto;
        min-width: 0;
        text-align: left;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .pill-prefix {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-weight: 400;
      }

      .pill-chev {
        width: 20px;
        height: 20px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        flex-shrink: 0;
      }

      .selector-dialog-surface {
        max-height: 85dvh;
        overflow: hidden;
        padding: 14px 18px calc(22px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
      }

      .selector-dialog-surface m3e-option-selector {
        flex: 1 1 auto;
        min-height: 0;
        max-height: 100%;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-selector-feature': M3ESelectorFeature;
    'm3e-selector-feature-editor': M3ESelectorFeatureEditor;
  }
}
