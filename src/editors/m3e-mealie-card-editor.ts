import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EMealieCardConfig } from '../types/home-assistant';
import { getLocale } from '../utils/i18n';
import './m3e-popup-header-editor';

@customElement('m3e-mealie-card-editor')
export class M3EMealieCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3EMealieCardConfig;

  public setConfig(config: M3EMealieCardConfig): void {
    this._config = {
      initial_visible: 8,
      sort_by: 'name',
      show_search: true,
      show_import: true,
      show_random: true,
      show_images: true,
      show_times: true,
      show_category_filters: false,
      ...config,
      type: 'custom:m3e-mealie-card',
    };
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _emit(next: M3EMealieCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3EMealieCardConfig> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    const next: M3EMealieCardConfig = {
      ...this._config,
      ...e.detail.value,
      type: 'custom:m3e-mealie-card',
    };
    if (!next.config_entry_id) delete next.config_entry_id;
    if (!next.url) delete next.url;
    if (!next.image_url) delete next.image_url;
    if (!next.shopping_list_entity) delete next.shopping_list_entity;
    this._emit(next);
  };

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          config_entry_id: 'Config Entry ID Mealie (vuoto = auto)',
          url: 'URL istanza Mealie (opzionale)',
          image_url: 'URL base immagini Mealie (opzionale)',
          shopping_list_entity: 'Lista della spesa (todo.* opzionale)',
          initial_visible: 'Ricette visibili inizialmente',
          sort_by: 'Ordinamento ricette',
          show_search: 'Mostra barra di ricerca',
          show_import: 'Mostra pulsante Importa da URL',
          show_random: 'Mostra pulsante Ricetta casuale',
          show_images: 'Mostra anteprime immagini',
          show_times: 'Mostra tempi di preparazione',
          show_category_filters: 'Mostra filtri categorie',
        }
      : {
          config_entry_id: 'Mealie Config Entry ID (empty = auto)',
          url: 'Mealie instance URL (optional)',
          image_url: 'Mealie image base URL (optional)',
          shopping_list_entity: 'Shopping list (optional todo.*)',
          initial_visible: 'Initial visible recipes',
          sort_by: 'Recipe sort order',
          show_search: 'Show search bar',
          show_import: 'Show Import from URL button',
          show_random: 'Show Random recipe button',
          show_images: 'Show recipe thumbnails',
          show_times: 'Show prep/cook times',
          show_category_filters: 'Show category filter chips',
        };
    return labels[schema.name] ?? schema.name;
  };

  protected override render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;

    const schema = [
      { name: 'config_entry_id', selector: { text: {} } },
      { name: 'url', selector: { text: {} } },
      { name: 'image_url', selector: { text: {} } },
      { name: 'shopping_list_entity', selector: { entity: { domain: ['todo'] } } },
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'initial_visible',
            selector: { number: { min: 1, max: 50, step: 1, mode: 'box' } },
          },
          {
            name: 'sort_by',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'name', label: it ? 'Nome (A–Z)' : 'Name (A–Z)' },
                  { value: 'rating', label: it ? 'Valutazione' : 'Rating' },
                  { value: 'random', label: it ? 'Casuale' : 'Random' },
                  { value: 'none', label: it ? 'Predefinito' : 'Default' },
                ],
              },
            },
          },
        ],
      },
      { name: 'show_search', selector: { boolean: {} } },
      { name: 'show_import', selector: { boolean: {} } },
      { name: 'show_random', selector: { boolean: {} } },
      { name: 'show_images', selector: { boolean: {} } },
      { name: 'show_times', selector: { boolean: {} } },
      { name: 'show_category_filters', selector: { boolean: {} } },
    ];

    return html`
      <div class="editor-root">
        <ha-form
          .hass=${this.hass}
          .data=${this._config}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          @value-changed=${this._onFormChanged}
        ></ha-form>

        <m3e-popup-header-editor
          .hass=${this.hass}
          .value=${this._config.popup_header}
          @m3e-header-changed=${(e: CustomEvent<{ value: M3EMealieCardConfig['popup_header'] }>) => {
            e.stopPropagation();
            if (!this._config) return;
            this._emit({ ...this._config, popup_header: e.detail.value });
          }}
        ></m3e-popup-header-editor>
      </div>
    `;
  }

  static override styles = css`
    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-mealie-card-editor': M3EMealieCardEditor;
  }
}
