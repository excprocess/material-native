import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3ETodoCardConfig } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';

@customElement('m3e-todo-card-editor')
export class M3ETodoCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETodoCardConfig;

  public setConfig(config: M3ETodoCardConfig): void {
    this._config = {
      show_add_button: true,
      ...config,
      type: 'custom:m3e-todo-card',
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _onChanged = (e: CustomEvent<{ value: Record<string, unknown> }>): void => {
    if (!this._config) return;
    const next: M3ETodoCardConfig = {
      ...this._config,
      ...(e.detail.value as Partial<M3ETodoCardConfig>),
      type: 'custom:m3e-todo-card',
    };
    if (!next.title) delete next.title;
    if (!next.entities || next.entities.length === 0) delete next.entities;
    if (!next.entity) delete next.entity;
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  };

  private _computeLabel = (schema: { name: string }): string => {
    const isIt = this._isIt;
    const labels: Record<string, string> = isIt
      ? {
          title: 'Titolo card (opzionale)',
          entities: 'Liste To-do (lascia vuoto per rilevamento automatico)',
          show_add_button: 'Mostra pulsante "+" per nuova attività',
        }
      : {
          title: 'Card title (optional)',
          entities: 'To-do lists (leave empty for auto-detection)',
          show_add_button: 'Show "+" button to add task',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;

    const schema = [
      {
        name: 'title',
        selector: { text: {} },
      },
      {
        name: 'entities',
        selector: { entity: { domain: ['todo'], multiple: true } },
      },
      {
        name: 'show_add_button',
        selector: { boolean: {} },
      },
    ];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onChanged}
        ></ha-form>
        <m3e-popup-header-editor
          .hass=${this.hass}
          .entityId=${this._config.entity || this._config.entities?.[0]}
          .value=${this._config.header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3ETodoCardConfig['header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            const next: M3ETodoCardConfig = { ...this._config, header: e.detail.value };
            this._config = next;
            this.dispatchEvent(
              new CustomEvent('config-changed', {
                detail: { config: next },
                bubbles: true,
                composed: true,
              }),
            );
          }}
        ></m3e-popup-header-editor>
      </div>
    `;
  }

  static styles = css`
    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-todo-card-editor': M3ETodoCardEditor;
  }
}
