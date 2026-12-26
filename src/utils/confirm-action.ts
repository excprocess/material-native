import { LitElement, css, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eCollapsibleStyles } from './m3e-collapsible';
import { m3eEditorStyles } from '../styles/m3e-editor-styles';

export type M3eConfirmMode = 'never' | 'always' | 'turn_off' | 'turn_on';

export interface M3eConfirmConfig {
  mode?: M3eConfirmMode;
  title?: string;
  message?: string;
}

export const CONFIRMABLE_TOGGLE_DOMAINS = new Set([
  'switch',
  'input_boolean',
  'light',
  'fan',
  'lock',
  'automation',
  'valve',
  'script',
  'scene',
  'button',
  'cover',
]);

export const STATELESS_CONFIRM_DOMAINS = new Set(['scene', 'script', 'button']);

export function isStatelessConfirmEntity(entityId: string | undefined): boolean {
  if (!entityId) return false;
  const domain = entityId.split('.')[0]?.toLowerCase() ?? '';
  return STATELESS_CONFIRM_DOMAINS.has(domain);
}

export function supportsConfirmToggle(entityId: string | undefined): boolean {
  if (!entityId) return false;
  const domain = entityId.split('.')[0]?.toLowerCase() ?? '';
  return CONFIRMABLE_TOGGLE_DOMAINS.has(domain);
}

/**
 * Determines whether a toggle action on a binary entity requires a confirmation dialog.
 * - `'never'` or undefined -> `false`
 * - `'always'` -> `true`
 * - `'turn_off'` -> `true` only when `isCurrentlyOn === true`
 * - `'turn_on'` -> `true` only when `isCurrentlyOn === false`
 */
export function shouldConfirmToggle(
  confirmConfig: M3eConfirmConfig | undefined,
  isCurrentlyOn: boolean,
): boolean {
  const mode = confirmConfig?.mode ?? 'never';
  if (mode === 'always') return true;
  if (mode === 'turn_off') return isCurrentlyOn;
  if (mode === 'turn_on') return !isCurrentlyOn;
  return false;
}

export function buildToggleConfirmCopy(
  isIt: boolean,
  entityName: string,
  isCurrentlyOn: boolean,
  confirmConfig?: M3eConfirmConfig,
  entityId?: string,
): { title: string; message: string; tone: 'default' | 'destructive' } {
  const domain = entityId?.split('.')[0]?.toLowerCase() ?? '';
  let defaultTitle: string;
  let defaultTone: 'default' | 'destructive' = isCurrentlyOn ? 'destructive' : 'default';

  if (domain === 'scene') {
    defaultTitle = isIt ? `Attivare ${entityName}?` : `Activate ${entityName}?`;
    defaultTone = 'default';
  } else if (domain === 'script') {
    defaultTitle = isIt ? `Avviare ${entityName}?` : `Run ${entityName}?`;
    defaultTone = 'default';
  } else if (domain === 'button') {
    defaultTitle = isIt ? `Premere ${entityName}?` : `Press ${entityName}?`;
    defaultTone = 'default';
  } else {
    defaultTitle = isCurrentlyOn
      ? isIt
        ? `Spegnere ${entityName}?`
        : `Turn off ${entityName}?`
      : isIt
        ? `Accendere ${entityName}?`
        : `Turn on ${entityName}?`;
  }
  return {
    title: confirmConfig?.title?.trim() || defaultTitle,
    message: confirmConfig?.message?.trim() || '',
    tone: defaultTone,
  };
}

/**
 * Reusable compact collapsible sub-editor for anti-accidental tap confirmation (`confirm_toggle`).
 * Collapsed to a single clean toggle row when `mode === 'never'`; expands smoothly via
 * `m3eCollapsibleStyles` when enabled.
 */
@customElement('m3e-confirm-action-editor')
export class M3EConfirmActionEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId?: string;
  @property({ attribute: false }) public value?: M3eConfirmConfig;

  private get _isIt(): boolean {
    const lang =
      (this.hass as unknown as { locale?: { language?: string } })?.locale?.language ??
      this.hass?.language ??
      'it';
    return String(lang).toLowerCase().startsWith('it');
  }

  private _emit(next: M3eConfirmConfig | undefined): void {
    this.value = next;
    this.dispatchEvent(
      new CustomEvent<{ value: M3eConfirmConfig | undefined }>('m3e-confirm-changed', {
        detail: { value: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  protected override render() {
    const it = this._isIt;
    const isStateless = isStatelessConfirmEntity(this.entityId);
    const mode: M3eConfirmMode = this.value?.mode ?? 'never';
    const enabled = mode !== 'never';

    const modeOptions: Array<{ value: Exclude<M3eConfirmMode, 'never'>; label: string }> = [
      { value: 'always', label: it ? 'Sempre' : 'Always' },
      { value: 'turn_off', label: it ? 'Solo allo spegnimento' : 'Only when turning off' },
      { value: 'turn_on', label: it ? "Solo all'accensione" : 'Only when turning on' },
    ];

    return html`
      <div class="confirm-editor-wrap">
        <label class="m3e-editor-toggle-row">
          <span class="m3e-editor-field-label">
            ${it ? 'Conferma anti-tocco' : 'Tap confirmation'}
          </span>
          <input
            type="checkbox"
            class="confirm-switch-input"
            .checked=${enabled}
            aria-label=${it ? 'Conferma anti-tocco' : 'Tap confirmation'}
            @change=${(e: Event) => {
              const on = (e.target as HTMLInputElement).checked;
              if (!on) {
                this._emit(undefined);
              } else {
                this._emit({
                  ...(this.value ?? {}),
                  mode: isStateless ? 'always' : 'turn_off',
                });
              }
            }}
          />
        </label>

        <div class="m3e-collapsible ${enabled ? 'is-open' : ''}">
          <div class="m3e-collapsible-inner">
            <div class="confirm-sub-fields">
              ${isStateless
                ? ''
                : html`
                    <label class="confirm-field">
                      <span class="confirm-sub-label">
                        ${it ? 'Quando richiedere conferma' : 'When to confirm'}
                      </span>
                      <select
                        class="confirm-select"
                        .value=${enabled ? mode : 'turn_off'}
                        @change=${(e: Event) => {
                          const nextMode = (e.target as HTMLSelectElement).value as M3eConfirmMode;
                          this._emit({ ...(this.value ?? {}), mode: nextMode });
                        }}
                      >
                        ${modeOptions.map(
                          (o) => html`
                            <option value=${o.value} ?selected=${mode === o.value}>${o.label}</option>
                          `,
                        )}
                      </select>
                    </label>
                  `}

              <label class="confirm-field">
                <span class="confirm-sub-label">
                  ${it ? 'Messaggio personalizzato' : 'Custom message'}
                </span>
                <input
                  type="text"
                  class="confirm-text-input"
                  .value=${this.value?.message ?? ''}
                  placeholder=${it ? 'Opzionale' : 'Optional'}
                  @input=${(e: InputEvent) => {
                    const msg = (e.target as HTMLInputElement).value;
                    const next: M3eConfirmConfig = {
                      ...(this.value ?? {}),
                      mode: enabled ? mode : 'turn_off',
                    };
                    if (msg.trim()) next.message = msg;
                    else delete next.message;
                    this._emit(next);
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  static override styles = [
    m3eEditorStyles,
    m3eCollapsibleStyles,
    css`
      .confirm-editor-wrap {
        display: flex;
        flex-direction: column;
        gap: 4px;
        border-top: 1px solid var(--divider-color, rgba(255, 255, 255, 0.08));
        padding-top: 6px;
        margin-top: 4px;
      }

      .confirm-switch-input {
        width: 20px;
        height: 20px;
        accent-color: var(--primary-color, var(--md-sys-color-primary, #a8c7fa));
        cursor: pointer;
      }

      .confirm-sub-fields {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 4px 0 6px;
      }

      .confirm-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .confirm-sub-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--secondary-text-color, var(--md-sys-color-on-surface-variant, #c4c6d0));
      }

      .confirm-select,
      .confirm-text-input {
        width: 100%;
        min-height: 40px;
        padding: 8px 12px;
        box-sizing: border-box;
        border-radius: 10px;
        border: 1px solid var(--divider-color, var(--md-sys-color-outline-variant, #44474e));
        background: var(--secondary-background-color, var(--md-sys-color-surface-container-high, #29292f));
        color: var(--primary-text-color, var(--md-sys-color-on-surface, #e3e2e6));
        font: inherit;
        font-size: 13.5px;
        outline: none;
      }

      .confirm-select:focus,
      .confirm-text-input:focus {
        border-color: var(--primary-color, var(--md-sys-color-primary, #a8c7fa));
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-confirm-action-editor': M3EConfirmActionEditor;
  }
}
