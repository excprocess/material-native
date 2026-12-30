import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3ETodoCardConfig } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';

@customElement('m3e-todo-card-editor')
export class M3ETodoCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETodoCardConfig;

  public setConfig(config: M3ETodoCardConfig): void {
    const normalizedEntities =
      Array.isArray(config.entities) && config.entities.length > 0
        ? config.entities
        : config.entity
          ? [config.entity]
          : undefined;
    this._config = {
      sort_order: 'default',
      show_due: true,
      show_description: true,
      show_add_button: true,
      ...config,
      ...(normalizedEntities ? { entities: normalizedEntities } : {}),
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
          title: 'Titolo card',
          entities: 'Liste attività',
          sort_order: 'Ordinamento attività',
          show_due: 'Mostra scadenze',
          show_description: 'Mostra descrizioni',
          show_add_button: 'Mostra pulsante aggiungi attività',
        }
      : {
          title: 'Card title',
          entities: 'To-do lists',
          sort_order: 'Task sort order',
          show_due: 'Show due dates',
          show_description: 'Show descriptions',
          show_add_button: 'Show add task button',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const isIt = this._isIt;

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
        name: 'sort_order',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'default', label: isIt ? 'Ordine Home Assistant' : 'Home Assistant order' },
              { value: 'due_date', label: isIt ? 'Per scadenza' : 'By due date' },
              { value: 'alphabetical', label: isIt ? 'Alfabetico' : 'Alphabetical' },
            ],
          },
        },
      },
      {
        name: 'show_due',
        selector: { boolean: {} },
      },
      {
        name: 'show_description',
        selector: { boolean: {} },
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
