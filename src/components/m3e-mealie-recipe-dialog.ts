import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EMealieCardConfig } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePrimitivesStyles } from '../styles/m3e-primitives';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { m3eCollapsibleStyles } from '../utils/m3e-collapsible';
import {
  addIngredientsToShoppingList,
  buildMealieImageUrl,
  formatIngredientText,
  formatMealieDuration,
  getRecipeBaseServings,
  resolveDefaultShoppingListEntity,
  type MealieRecipe,
} from '../utils/mealie-core';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-checkbox';
import './m3e-connected-stepper';

@customElement('m3e-mealie-recipe-dialog')
export class M3EMealieRecipeDialog extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ attribute: false }) public config?: M3EMealieCardConfig;
  @property({ type: Boolean }) public open = false;
  @property({ attribute: false }) public recipe: MealieRecipe | null = null;
  @property({ type: Boolean }) public loading = false;
  @property({ type: Number }) public servings = 1;
  @property({ attribute: false }) public checkedIngredients: ReadonlySet<number> = new Set();

  @state() private _notesOpen = false;
  @state() private _imgFailed = false;
  @state() private _shoppingBusy = false;
  @state() private _shoppingAddedCount: number | null = null;
  @state() private _doneSteps = new Set<number>();

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('recipe')) {
      this._imgFailed = false;
      this._shoppingAddedCount = null;
      this._doneSteps = new Set();
    }
  }

  private _toggleStepDone(index: number): void {
    const next = new Set(this._doneSteps);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    this._doneSteps = next;
  }

  private _emitServings(next: number): void {
    const clamped = Math.max(1, Math.min(99, Math.round(next)));
    this.servings = clamped;
    this.dispatchEvent(
      new CustomEvent('m3e-servings-changed', {
        detail: { servings: clamped },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _emitToggleIngredient(index: number): void {
    this.dispatchEvent(
      new CustomEvent('m3e-ingredient-toggled', {
        detail: { index },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _emitStartCooking(): void {
    this.dispatchEvent(new CustomEvent('m3e-start-cooking', { bubbles: true, composed: true }));
  }

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onClosed(): void {
    this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
  }

  private async _onAddToShopping(): Promise<void> {
    if (!this.hass || !this.recipe || this._shoppingBusy) return;
    this._shoppingBusy = true;
    try {
      const base = getRecipeBaseServings(this.recipe);
      const scale = base > 0 ? this.servings / base : 1;
      const added = await addIngredientsToShoppingList(this.hass, this.recipe, {
        configEntryId: this.config?.config_entry_id,
        shoppingListId: this.config?.default_shopping_list_id,
        shoppingListEntity: this.config?.shopping_list_entity,
        scale,
        lang: this.hass.language || this._locale,
        checkedIndices: this.checkedIngredients,
      });
      this._shoppingAddedCount = added;
    } finally {
      this._shoppingBusy = false;
    }
  }

  protected override render() {
    const it = this._locale === 'it';
    const lang = this.hass?.language || (it ? 'it-IT' : 'en-US');
    const recipe = this.recipe;
    const baseServings = getRecipeBaseServings(recipe);
    const isScaled = this.servings !== baseServings;
    const scale = baseServings > 0 ? this.servings / baseServings : 1;
    const heroUrl =
      recipe && !this._imgFailed && this.config?.show_images !== false
        ? buildMealieImageUrl(recipe, this.config, 'original')
        : null;
    const orgUrl = (recipe?.original_url || recipe?.orgURL || '').trim();

    const prepStr = formatMealieDuration(recipe?.prep_time_seconds, recipe?.prep_time, false);
    const cookStr = formatMealieDuration(recipe?.perform_time_seconds, recipe?.perform_time, false);
    const totalStr = formatMealieDuration(recipe?.total_time_seconds, recipe?.total_time, false);
    const timeTiles = [
      ...(prepStr ? [{ key: 'prep', label: 'Prep', value: prepStr }] : []),
      ...(cookStr ? [{ key: 'cook', label: it ? 'Cottura' : 'Cook', value: cookStr }] : []),
      ...(totalStr ? [{ key: 'total', label: it ? 'Totale' : 'Total', value: totalStr }] : []),
    ];

    const ingredients = recipe?.ingredients ?? [];
    const instructions = recipe?.instructions ?? [];
    const notes = (recipe?.notes ?? []).filter((n) => Boolean(n?.text?.trim()));
    const resolvedTodo = resolveDefaultShoppingListEntity(
      this.hass,
      this.config?.shopping_list_entity,
    );
    const canAddShopping = Boolean(
      resolvedTodo || this.config?.default_shopping_list_id,
    );

    const servingsText = `${this.servings} ${
      it
        ? this.servings === 1
          ? 'porzione'
          : 'porzioni'
        : this.servings === 1
          ? 'serving'
          : 'servings'
    }`;

    const segCls = (idx: number, len: number) =>
      len === 1 ? 'is-single' : idx === 0 ? 'is-first' : idx === len - 1 ? 'is-last' : 'is-mid';

    return html`
      <m3e-dialog
        class="recipe-detail-dialog"
        .open=${this.open}
        archetype="single"
        @m3e-close=${this._requestClose}
        @m3e-closed=${this._onClosed}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .config=${this.config?.popup_header}
          .defaultTitle=${recipe?.name || (it ? 'Ricetta' : 'Recipe')}
          .defaultActions=${instructions.length > 0
            ? [
                {
                  id: 'start-cooking',
                  icon: 'mdi:pot-steam-outline',
                  label: it ? 'Modalità cucina' : 'Cooking mode',
                  tap_action: { action: 'card-action', card_action: 'start_cooking' },
                },
              ]
            : []}
          @m3e-close=${this._requestClose}
          @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
            if (e.detail.action === 'start_cooking') this._emitStartCooking();
          }}
        ></m3e-popup-header>

        <!-- Single Vertical Flow: Hero -> Meta -> Times (read-only) -> Ingredients -> Instructions -> Notes -->
        <div slot="primary" class="recipe-vertical-body">
          ${this.loading
            ? html`<div class="recipe-loading">
                ${it ? 'Caricamento ricetta…' : 'Loading recipe…'}
              </div>`
            : html`
                ${heroUrl
                  ? html`<img
                      class="recipe-hero"
                      src=${heroUrl}
                      alt=${recipe?.name || ''}
                      @error=${() => {
                        this._imgFailed = true;
                      }}
                    />`
                  : nothing}

                <div class="recipe-meta-pills">
                  <span class="meta-pill">
                    <ha-icon icon="mdi:silverware-fork-knife"></ha-icon>
                    <span>${servingsText}</span>
                  </span>
                  ${orgUrl
                    ? html`<a
                        class="meta-pill is-link"
                        href=${orgUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ha-icon icon="mdi:open-in-new"></ha-icon>
                        <span>${it ? 'Fonte originale' : 'Original source'}</span>
                      </a>`
                    : nothing}
                  ${(recipe?.categories ?? []).slice(0, 3).map(
                    (c) => html`<span class="meta-pill">${c.name}</span>`,
                  )}
                </div>

                <!-- 1. Times — ALWAYS visible, read-only clean tonal tiles (NO timer) -->
                ${timeTiles.length > 0
                  ? html`
                      <section class="recipe-section recipe-times-section">
                        <div class="section-heading">
                          <span>${it ? 'Tempi' : 'Times'}</span>
                        </div>
                        <div
                          class="times-grid"
                          style="grid-template-columns: repeat(${timeTiles.length}, minmax(0, 1fr))"
                        >
                          ${timeTiles.map(
                            (t) => html`
                              <div class="time-tile" data-time-key=${t.key}>
                                <span class="time-tile-label">${t.label}</span>
                                <span class="time-tile-val">${t.value}</span>
                              </div>
                            `,
                          )}
                        </div>
                      </section>
                    `
                  : nothing}

                <!-- 2. Ingredients — vertically below Times, <m3e-connected-stepper> + Add to list -->
                ${ingredients.length > 0
                  ? html`
                      <section class="recipe-section recipe-ingredients-section">
                        <div class="section-heading">
                          <span>
                            ${it
                              ? `Ingredienti (${ingredients.length})`
                              : `Ingredients (${ingredients.length})`}
                          </span>
                          ${canAddShopping
                            ? html`
                                <button
                                  type="button"
                                  class="add-to-list-btn ${this._shoppingAddedCount !== null ? 'is-done' : ''}"
                                  ?disabled=${this._shoppingBusy}
                                  @pointerdown=${m3ePress}
                                  @click=${() => void this._onAddToShopping()}
                                >
                                  <ha-icon
                                    icon=${this._shoppingAddedCount !== null ? 'mdi:check' : 'mdi:playlist-plus'}
                                  ></ha-icon>
                                  <span>
                                    ${this._shoppingAddedCount !== null
                                      ? it
                                        ? `+${this._shoppingAddedCount} aggiunti`
                                        : `+${this._shoppingAddedCount} added`
                                      : it
                                        ? 'Aggiungi alla lista'
                                        : 'Add to list'}
                                  </span>
                                </button>
                              `
                            : nothing}
                        </div>

                        <m3e-connected-stepper
                          class="servings-stepper"
                          .groupLabel=${it ? 'Porzioni' : 'Servings'}
                          leftIcon="mdi:minus"
                          .leftLabel=${it ? 'Riduci porzioni' : 'Decrease servings'}
                          .leftDisabled=${this.servings <= 1}
                          .centerLabel=${servingsText}
                          .centerIcon=${isScaled ? 'mdi:restore' : ''}
                          .centerAriaLabel=${it ? 'Ripristina porzioni originali' : 'Reset servings'}
                          .centerTitle=${it ? `Originale: ${baseServings}` : `Original: ${baseServings}`}
                          .centerClickable=${true}
                          .centerActive=${isScaled}
                          rightIcon="mdi:plus"
                          .rightLabel=${it ? 'Aumenta porzioni' : 'Increase servings'}
                          @m3e-left=${() => this._emitServings(this.servings - 1)}
                          @m3e-center=${() => this._emitServings(baseServings)}
                          @m3e-right=${() => this._emitServings(this.servings + 1)}
                        ></m3e-connected-stepper>

                        <div class="seg-stack ingredients-stack">
                          ${ingredients.map((ing, idx) => {
                            const isChecked = this.checkedIngredients.has(idx);
                            const text = formatIngredientText(ing, scale, true, lang);
                            return html`
                              ${ing.title
                                ? html`<div class="ing-group-title">${ing.title}</div>`
                                : nothing}
                              <div
                                class="seg-row is-checkable ${segCls(idx, ingredients.length)} ${isChecked ? 'is-checked' : ''}"
                                @click=${() => this._emitToggleIngredient(idx)}
                              >
                                <m3e-checkbox
                                  .checked=${isChecked}
                                  .label=${text}
                                  @click=${(e: MouseEvent) => e.stopPropagation()}
                                  @m3e-change=${() => this._emitToggleIngredient(idx)}
                                ></m3e-checkbox>
                                <span class="ing-text">${text}</span>
                              </div>
                            `;
                          })}
                        </div>
                      </section>
                    `
                  : nothing}

                <!-- 3. Instructions — ALWAYS visible, clean title (NO count in parens) + tap-to-dim -->
                ${instructions.length > 0
                  ? html`
                      <section class="recipe-section recipe-instructions-section">
                        <div class="section-heading">
                          <span>${it ? 'Istruzioni' : 'Instructions'}</span>
                        </div>
                        <div class="seg-stack">
                          ${instructions.map((st, idx) => {
                            const isDone = this._doneSteps.has(idx);
                            return html`
                              <button
                                type="button"
                                class="seg-row is-step ${segCls(idx, instructions.length)} ${isDone ? 'is-done' : ''}"
                                aria-pressed=${String(isDone)}
                                @pointerdown=${m3ePress}
                                @click=${() => this._toggleStepDone(idx)}
                              >
                                <span class="step-badge">
                                  ${it ? `Passo ${idx + 1}` : `Step ${idx + 1}`}
                                  ${st.title ? ` · ${st.title}` : ''}
                                </span>
                                <span class="step-text">${st.text || ''}</span>
                              </button>
                            `;
                          })}
                        </div>
                      </section>
                    `
                  : nothing}

                ${notes.length > 0
                  ? html`
                      <section class="recipe-section">
                        <button
                          type="button"
                          class="section-toggle"
                          aria-expanded=${String(this._notesOpen)}
                          @pointerdown=${m3ePress}
                          @click=${() => {
                            this._notesOpen = !this._notesOpen;
                          }}
                        >
                          <span>${it ? 'Note' : 'Notes'}</span>
                          <ha-icon
                            class="m3e-collapsible-chevron ${this._notesOpen ? 'is-open' : ''}"
                            icon="mdi:chevron-down"
                          ></ha-icon>
                        </button>
                        <div class="m3e-collapsible ${this._notesOpen ? 'is-open' : ''}">
                          <div class="m3e-collapsible-inner">
                            <div class="seg-stack">
                              ${notes.map(
                                (n, idx) => html`
                                  <div class="seg-row is-step is-note ${segCls(idx, notes.length)}">
                                    ${n.title ? html`<span class="step-badge">${n.title}</span>` : nothing}
                                    <span class="step-text">${n.text}</span>
                                  </div>
                                `,
                              )}
                            </div>
                          </div>
                        </div>
                      </section>
                    `
                  : nothing}
              `}
        </div>

        ${instructions.length > 0
          ? html`
              <div slot="footer" class="recipe-footer">
                <button
                  type="button"
                  class="start-cooking-cta"
                  @pointerdown=${m3ePress}
                  @click=${() => this._emitStartCooking()}
                >
                  <ha-icon icon="mdi:pot-steam-outline"></ha-icon>
                  <span>${it ? 'Avvia modalità cucina' : 'Start cooking mode'}</span>
                </button>
              </div>
            `
          : nothing}
      </m3e-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    m3ePrimitivesStyles,
    m3eCollapsibleStyles,
    css`
      :host {
        display: contents;
      }

      .recipe-vertical-body {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
      }

      .recipe-loading {
        padding: 28px 12px;
        text-align: center;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-size: 14px;
      }

      .recipe-hero {
        width: 100%;
        height: 196px;
        border-radius: 24px;
        object-fit: cover;
        display: block;
      }

      .recipe-meta-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .meta-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 30px;
        padding: 0 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        text-decoration: none;
        --mdc-icon-size: 15px;
      }

      .meta-pill.is-link {
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .recipe-section {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-top: 12px;
        border-top: 1px solid var(--md-sys-color-outline-variant, #44474e);
      }

      .recipe-section:first-child {
        padding-top: 0;
        border-top: 0;
      }

      .section-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        font-size: 15px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .section-toggle {
        appearance: none;
        border: 0;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        padding: 2px 0;
        font: inherit;
        font-size: 15px;
        font-weight: 600;
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }

      /* 1. Compact M3 Times Row (Always Visible, Read-Only) */
      .times-grid {
        display: grid;
        gap: 6px;
        width: 100%;
      }

      .time-tile {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 10px 12px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .time-tile-label {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .time-tile-val {
        font-size: 15px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      /* 2. Servings Stepper Spacing + Add to list */
      .servings-stepper {
        margin-bottom: 4px;
      }

      .ingredients-stack {
        margin-top: 2px;
      }

      .add-to-list-btn {
        appearance: none;
        border: 0;
        height: 34px;
        padding: 0 14px;
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        font: inherit;
        font-size: 12.5px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        --mdc-icon-size: 16px;
      }

      .add-to-list-btn.is-done {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .add-to-list-btn:disabled {
        opacity: 0.5;
        cursor: default;
      }

      /* 3. Compact Ingredient Rows & Tap-to-Dim Instruction Steps */
      .seg-stack {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .ing-group-title {
        font-size: 12px;
        font-weight: 600;
        color: var(--md-sys-color-primary, #a8c7fa);
        padding: 8px 4px 4px;
      }

      .seg-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 12px 14px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 4px;
        font-size: 14px;
        box-sizing: border-box;
      }

      .seg-row.is-first {
        border-radius: 20px 20px 4px 4px;
      }

      .seg-row.is-last {
        border-radius: 4px 4px 20px 20px;
      }

      .seg-row.is-single {
        border-radius: 20px;
      }

      .seg-row.is-checkable {
        appearance: none;
        border: 0;
        width: 100%;
        min-height: 44px;
        padding: 6px 12px;
        justify-content: flex-start;
        text-align: left;
        font: inherit;
        font-size: 14px;
        line-height: 19px;
        cursor: pointer;
      }

      .seg-row.is-checkable.is-checked .ing-text {
        text-decoration: line-through;
        opacity: 0.55;
      }

      .seg-row.is-step {
        appearance: none;
        border: 0;
        width: 100%;
        text-align: left;
        font: inherit;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        cursor: pointer;
        transition:
          opacity 180ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .seg-row.is-step.is-note {
        cursor: default;
      }

      .seg-row.is-step.is-done {
        opacity: 0.48;
        background: var(--md-sys-color-surface-container, #1f1f24);
      }

      .seg-row.is-step.is-done .step-badge {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .step-badge {
        font-size: 12px;
        font-weight: 700;
        color: var(--md-sys-color-primary, #a8c7fa);
        transition: color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .step-text {
        font-size: 14px;
        line-height: 21px;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .recipe-footer {
        width: 100%;
      }

      .start-cooking-cta {
        appearance: none;
        border: 0;
        width: 100%;
        min-height: 48px;
        padding: 0 20px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font: inherit;
        font-size: 15px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }

      @media (prefers-reduced-motion: reduce) {
        .seg-row.is-step,
        .step-badge {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-mealie-recipe-dialog': M3EMealieRecipeDialog;
  }
}
