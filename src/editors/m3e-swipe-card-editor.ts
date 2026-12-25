import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type {
  HomeAssistant,
  LovelaceCardConfig,
  M3ESwipeCardConfig,
} from '../types/home-assistant';
import {
  expandEditDialogPreviewPane,
  openOfficialHAContainerCardDialog,
} from '../utils/ha-native-card-dialog';

@customElement('m3e-swipe-card-editor')
export class M3ESwipeCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ESwipeCardConfig;

  public connectedCallback(): void {
    super.connectedCallback();
    requestAnimationFrame(() => expandEditDialogPreviewPane());
  }

  public setConfig(config: M3ESwipeCardConfig): void {
    this._config = {
      indicator_style: 'liquid',
      indicator_position: 'bottom',
      transition_style: 'none',
      card_spacing: 12,
      peek: 0,
      start_card: 1,
      auto_height: false,
      reset_after: 0,
      enable_mouse_drag: true,
      auto_hide_indicator: false,
      auto_hide_delay: 3,
      ...config,
      cards: Array.isArray(config.cards) ? config.cards : [],
    };
  }

  private get _isIt(): boolean {
    return String(this.hass?.language ?? '').toLowerCase().startsWith('it');
  }

  private _emit(next: M3ESwipeCardConfig): void {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        bubbles: true,
        composed: true,
        detail: { config: next },
      }),
    );
  }

  private _updateCards(cards: LovelaceCardConfig[]): void {
    if (!this._config) return;
    this._emit({ ...this._config, cards });
  }

  private async _openAddCard(): Promise<void> {
    if (!this.hass || !this._config) return;
    await openOfficialHAContainerCardDialog({
      hass: this.hass,
      parentConfig: this._config,
      cards: this._config.cards ?? [],
      applyCards: (parent, nextCards) => ({ ...parent, cards: nextCards }),
      mode: 'add',
      onCardsUpdated: (cards) => this._updateCards(cards),
    });
  }

  private async _openEditCard(idx: number): Promise<void> {
    if (!this.hass || !this._config) return;
    await openOfficialHAContainerCardDialog({
      hass: this.hass,
      parentConfig: this._config,
      cards: this._config.cards ?? [],
      applyCards: (parent, nextCards) => ({ ...parent, cards: nextCards }),
      mode: 'edit',
      index: idx,
      onCardsUpdated: (cards) => this._updateCards(cards),
    });
  }

  private _moveCard(idx: number, delta: number): void {
    if (!this._config) return;
    const cards = [...(this._config.cards ?? [])];
    const target = idx + delta;
    if (target < 0 || target >= cards.length) return;
    const [item] = cards.splice(idx, 1);
    cards.splice(target, 0, item);
    this._updateCards(cards);
  }

  private _removeCard(idx: number): void {
    if (!this._config) return;
    const cards = (this._config.cards ?? []).filter((_, i) => i !== idx);
    this._updateCards(cards);
  }

  private _cardLabel(card: LovelaceCardConfig, idx: number): string {
    const rawType = String(card.type ?? 'card').replace(/^custom:/, '');
    const title = String((card as { title?: unknown; name?: unknown }).title ?? (card as { name?: unknown }).name ?? '').trim();
    const entity = String((card as { entity?: unknown }).entity ?? '').trim();
    const detail = title || entity;
    return detail ? `${idx + 1}. ${rawType} · ${detail}` : `${idx + 1}. ${rawType}`;
  }

  private _computeLabel = (schema: { name: string }): string => {
    const it = this._isIt;
    const labels: Record<string, string> = it
      ? {
          indicator_style: 'Stile indicatore M3E',
          indicator_position: 'Posizione indicatore',
          auto_hide_indicator: 'Nascondi indicatore dopo inattività',
          auto_hide_delay: 'Ritardo scomparsa (sec)',
          transition_style: 'Transizione tra slide',
          card_spacing: 'Spaziatura tra card (px)',
          peek: 'Anteprima laterale / Peek (px)',
          start_card: 'Card iniziale (1 = prima)',
          auto_height: 'Altezza automatica per slide',
          reset_after: 'Ritorna alla card iniziale dopo (sec, 0 = off)',
          enable_mouse_drag: 'Trascinamento con mouse (desktop)',
          state_entity: 'Entità sincronizzata (input_number / input_select)',
        }
      : {
          indicator_style: 'M3E indicator style',
          indicator_position: 'Indicator position',
          auto_hide_indicator: 'Auto-hide indicator after inactivity',
          auto_hide_delay: 'Hide delay (sec)',
          transition_style: 'Slide transition',
          card_spacing: 'Card spacing (px)',
          peek: 'Side peek (px)',
          start_card: 'Start card (1 = first)',
          auto_height: 'Auto height per slide',
          reset_after: 'Reset to start card after (sec, 0 = off)',
          enable_mouse_drag: 'Desktop mouse drag-to-swipe',
          state_entity: 'Synced state entity (input_number / input_select)',
        };
    return labels[schema.name] ?? schema.name;
  };

  private _onFormChanged = (e: CustomEvent<{ value: Partial<M3ESwipeCardConfig> }>): void => {
    e.stopPropagation();
    if (!this._config) return;
    const next: M3ESwipeCardConfig = {
      ...this._config,
      ...e.detail.value,
      cards: this._config.cards,
    };
    if (!next.state_entity) delete next.state_entity;
    this._emit(next);
  };

  protected override render() {
    if (!this._config) return nothing;
    const it = this._isIt;
    const cards = this._config.cards ?? [];

    const showIndicatorOpts = (this._config.indicator_position ?? 'bottom') !== 'none';
    const appearanceSchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'indicator_style',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'liquid', label: it ? 'Bolla Liquida (M3E)' : 'Liquid Bubble (M3E)' },
                  { value: 'worm', label: it ? 'Worm Elastico (M3E)' : 'Elastic Worm (M3E)' },
                ],
              },
            },
          },
          {
            name: 'indicator_position',
            selector: {
              select: {
                mode: 'dropdown',
                options: [
                  { value: 'bottom', label: it ? 'Sotto' : 'Bottom' },
                  { value: 'top', label: it ? 'Sopra' : 'Top' },
                  { value: 'overlay_bottom', label: it ? 'Overlay in basso' : 'Overlay bottom' },
                  { value: 'none', label: it ? 'Nascosto' : 'Hidden' },
                ],
              },
            },
          },
        ],
      },
      ...(showIndicatorOpts
        ? [
            { name: 'auto_hide_indicator', selector: { boolean: {} } },
            ...(this._config.auto_hide_indicator
              ? [
                  {
                    name: 'auto_hide_delay',
                    selector: { number: { min: 1, max: 30, step: 1, mode: 'box' } },
                  },
                ]
              : []),
          ]
        : []),
      {
        name: 'transition_style',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'none', label: it ? 'Nessuna (solo scroll)' : 'None (scroll only)' },
              { value: 'scale', label: it ? 'Scala leggera (M3E)' : 'Subtle scale (M3E)' },
              { value: 'depth', label: it ? 'Profondità (M3E)' : 'Depth (M3E)' },
            ],
          },
        },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'card_spacing', selector: { number: { min: 0, max: 48, step: 2, mode: 'box' } } },
          { name: 'peek', selector: { number: { min: 0, max: 80, step: 4, mode: 'box' } } },
        ],
      },
    ];

    const behaviorSchema = [
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'start_card',
            selector: { number: { min: 1, max: Math.max(1, cards.length), step: 1, mode: 'box' } },
          },
          { name: 'reset_after', selector: { number: { min: 0, max: 3600, step: 5, mode: 'box' } } },
        ],
      },
      { name: 'auto_height', selector: { boolean: {} } },
      { name: 'enable_mouse_drag', selector: { boolean: {} } },
      {
        name: 'state_entity',
        selector: { entity: { domain: ['input_number', 'input_select'] } },
      },
    ];

    return html`
      <div class="editor-root">
        <!-- Child Cards Management -->
        <ha-expansion-panel
          outlined
          expanded
          .header=${it ? `Card interne (${cards.length})` : `Child cards (${cards.length})`}
        >
          <ha-icon slot="leading-icon" icon="mdi:cards-outline"></ha-icon>
          <div class="panel-body">
            ${cards.length === 0
              ? html`<div class="empty-hint">
                  ${it
                    ? 'Nessuna card aggiunta. Tocca "Aggiungi card" per iniziare.'
                    : 'No cards yet. Click "Add card" to get started.'}
                </div>`
              : html`
                  <div class="card-list">
                    ${cards.map(
                      (c, idx) => html`
                        <div class="card-row">
                          <span class="card-row-title">${this._cardLabel(c, idx)}</span>
                          <div class="card-row-actions">
                            <button
                              type="button"
                              class="icon-btn"
                              aria-label=${it ? 'Sposta su' : 'Move up'}
                              ?disabled=${idx === 0}
                              @click=${() => this._moveCard(idx, -1)}
                            >
                              <ha-icon icon="mdi:arrow-up"></ha-icon>
                            </button>
                            <button
                              type="button"
                              class="icon-btn"
                              aria-label=${it ? 'Sposta giù' : 'Move down'}
                              ?disabled=${idx === cards.length - 1}
                              @click=${() => this._moveCard(idx, 1)}
                            >
                              <ha-icon icon="mdi:arrow-down"></ha-icon>
                            </button>
                            <button
                              type="button"
                              class="icon-btn"
                              aria-label=${it ? 'Modifica card' : 'Edit card'}
                              @click=${() => void this._openEditCard(idx)}
                            >
                              <ha-icon icon="mdi:pencil-outline"></ha-icon>
                            </button>
                            <button
                              type="button"
                              class="icon-btn is-danger"
                              aria-label=${it ? 'Elimina card' : 'Delete card'}
                              @click=${() => this._removeCard(idx)}
                            >
                              <ha-icon icon="mdi:delete-outline"></ha-icon>
                            </button>
                          </div>
                        </div>
                      `,
                    )}
                  </div>
                `}
            <button type="button" class="add-card-btn" @click=${() => void this._openAddCard()}>
              <ha-icon icon="mdi:plus"></ha-icon>
              <span>${it ? 'Aggiungi card' : 'Add card'}</span>
            </button>
          </div>
        </ha-expansion-panel>

        <!-- M3E Appearance & Animation -->
        <ha-expansion-panel
          outlined
          expanded
          .header=${it ? 'Aspetto & Animazione M3E' : 'M3E Appearance & Animation'}
        >
          <ha-icon slot="leading-icon" icon="mdi:palette-outline"></ha-icon>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${appearanceSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>

        <!-- Behavior -->
        <ha-expansion-panel outlined .header=${it ? 'Comportamento' : 'Behavior'}>
          <ha-icon slot="leading-icon" icon="mdi:tune-variant"></ha-icon>
          <div class="panel-body">
            <ha-form
              .hass=${this.hass}
              .data=${this._config}
              .schema=${behaviorSchema}
              .computeLabel=${this._computeLabel}
              @value-changed=${this._onFormChanged}
            ></ha-form>
          </div>
        </ha-expansion-panel>
      </div>
    `;
  }

  static override styles = css`
    :host {
      display: block;
    }

    .editor-root {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .panel-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .empty-hint {
      font-size: 13px;
      color: var(--secondary-text-color);
      padding: 6px 0;
    }

    .card-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .card-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px 8px 14px;
      border-radius: 14px;
      background: var(--secondary-background-color, rgba(255, 255, 255, 0.06));
    }

    .card-row-title {
      flex: 1;
      min-width: 0;
      font-size: 13px;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .card-row-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }

    .icon-btn {
      appearance: none;
      border: 0;
      width: 32px;
      height: 32px;
      border-radius: 9999px;
      background: transparent;
      color: var(--primary-text-color);
      display: grid;
      place-items: center;
      cursor: pointer;
      --mdc-icon-size: 18px;
    }

    .icon-btn:disabled {
      opacity: 0.3;
      cursor: default;
    }

    .icon-btn.is-danger {
      color: var(--error-color, #ff6b6b);
    }

    .add-card-btn {
      appearance: none;
      border: 1px dashed var(--outline-color, rgba(255, 255, 255, 0.24));
      border-radius: 9999px;
      min-height: 40px;
      padding: 0 16px;
      background: transparent;
      color: var(--primary-color, #8ab4f8);
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      --mdc-icon-size: 18px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-swipe-card-editor': M3ESwipeCardEditor;
  }
}
