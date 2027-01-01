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
  formatCookCountdown,
  formatIngredientText,
  formatMealieDuration,
  getRecipeBaseServings,
  parseMealieDurationSeconds,
  playSoftTimerChime,
  resolveDefaultShoppingListEntity,
  type MealieRecipe,
} from '../utils/mealie-core';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-checkbox';
import './m3e-circular-progress';

const PLAY_LEFT_D = 'M 8 5.2 L 13.5 8.6 L 13.5 15.4 L 8 18.8 Z';
const PLAY_RIGHT_D = 'M 13.5 8.6 L 19 12 L 19 12 L 13.5 15.4 Z';
const PAUSE_LEFT_D = 'M 6.5 5.5 L 10.2 5.5 L 10.2 18.5 L 6.5 18.5 Z';
const PAUSE_RIGHT_D = 'M 13.8 5.5 L 17.5 5.5 L 17.5 18.5 L 13.8 18.5 Z';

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

  // Native active timer state (launched directly from Times tiles, syncs into Cooking Mode)
  @state() private _timerLabel = '';
  @state() private _timerInitialSec = 0;
  @state() private _timerRemainingSec = 0;
  @state() private _timerRunning = false;
  @state() private _timerFinished = false;
  @state() private _timerProgress = 0;

  private _timerEndMs = 0;
  private _timerRaf: number | null = null;

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  public override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stopTimerLoop();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('recipe')) {
      this._imgFailed = false;
      this._shoppingAddedCount = null;
    }
    if (changed.has('open') && !this.open) {
      this._stopTimerLoop();
    }
  }

  private _emitTimerSync(): void {
    const detail =
      this._timerInitialSec > 0
        ? {
            initialSec: this._timerInitialSec,
            remainingSec: this._timerRemainingSec,
            running: this._timerRunning,
            label: this._timerLabel,
          }
        : null;
    this.dispatchEvent(
      new CustomEvent('m3e-timer-sync', { detail, bubbles: true, composed: true }),
    );
  }

  private _startNativeTimer(seconds: number, label: string): void {
    if (seconds <= 0) return;
    this._stopTimerLoop();
    this._timerLabel = label;
    this._timerInitialSec = seconds;
    this._timerRemainingSec = seconds;
    this._timerProgress = 100;
    this._timerFinished = false;
    this._timerRunning = true;
    this._timerEndMs = performance.now() + seconds * 1000;
    this._emitTimerSync();
    this._tickTimer();
  }

  private _tickTimer = (): void => {
    if (!this._timerRunning) return;
    const remMs = Math.max(0, this._timerEndMs - performance.now());
    const remSec = Math.ceil(remMs / 1000);
    if (remSec !== this._timerRemainingSec) {
      this._timerRemainingSec = remSec;
    }
    this._timerProgress =
      this._timerInitialSec > 0 ? Math.max(0, Math.min(100, (remMs / (this._timerInitialSec * 1000)) * 100)) : 0;

    if (remMs <= 0) {
      this._timerRemainingSec = 0;
      this._timerProgress = 0;
      this._timerRunning = false;
      this._timerFinished = true;
      this._stopTimerLoop();
      this._emitTimerSync();
      playSoftTimerChime();
      return;
    }
    this._timerRaf = window.requestAnimationFrame(this._tickTimer);
  };

  private _toggleNativeTimer(): void {
    if (this._timerRunning) {
      this._stopTimerLoop();
      this._timerRunning = false;
      this._emitTimerSync();
      return;
    }
    if (this._timerRemainingSec <= 0 && this._timerInitialSec > 0) {
      this._timerRemainingSec = this._timerInitialSec;
    }
    if (this._timerRemainingSec <= 0) return;
    this._timerFinished = false;
    this._timerRunning = true;
    this._timerEndMs = performance.now() + this._timerRemainingSec * 1000;
    this._emitTimerSync();
    this._tickTimer();
  }

  private _resetNativeTimer(): void {
    this._stopTimerLoop();
    this._timerRunning = false;
    this._timerFinished = false;
    this._timerRemainingSec = this._timerInitialSec;
    this._timerProgress = this._timerInitialSec > 0 ? 100 : 0;
    this._emitTimerSync();
  }

  private _dismissNativeTimer(): void {
    this._stopTimerLoop();
    this._timerRunning = false;
    this._timerFinished = false;
    this._timerInitialSec = 0;
    this._timerRemainingSec = 0;
    this._timerProgress = 0;
    this._timerLabel = '';
    this._emitTimerSync();
  }

  private _stopTimerLoop(): void {
    if (this._timerRaf !== null) {
      window.cancelAnimationFrame(this._timerRaf);
      this._timerRaf = null;
    }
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
    this._emitTimerSync();
    this.dispatchEvent(new CustomEvent('m3e-start-cooking', { bubbles: true, composed: true }));
  }

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onClosed(): void {
    this._stopTimerLoop();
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

    const prepSec = parseMealieDurationSeconds(recipe?.prep_time_seconds, recipe?.prep_time);
    const cookSec = parseMealieDurationSeconds(recipe?.perform_time_seconds, recipe?.perform_time);
    const totalSec = parseMealieDurationSeconds(recipe?.total_time_seconds, recipe?.total_time);
    const prepStr = formatMealieDuration(recipe?.prep_time_seconds, recipe?.prep_time, false);
    const cookStr = formatMealieDuration(recipe?.perform_time_seconds, recipe?.perform_time, false);
    const totalStr = formatMealieDuration(recipe?.total_time_seconds, recipe?.total_time, false);
    const timeTiles = [
      ...(prepStr ? [{ key: 'prep', label: it ? 'Prep' : 'Prep', value: prepStr, seconds: prepSec }] : []),
      ...(cookStr ? [{ key: 'cook', label: it ? 'Cottura' : 'Cook', value: cookStr, seconds: cookSec }] : []),
      ...(totalStr ? [{ key: 'total', label: it ? 'Totale' : 'Total', value: totalStr, seconds: totalSec }] : []),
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

        <!-- Single Vertical Flow: Hero -> Meta -> Times -> Active Timer -> Ingredients -> Instructions -> Notes -->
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
                    <span>
                      ${this.servings}
                      ${it
                        ? this.servings === 1
                          ? 'porzione'
                          : 'porzioni'
                        : this.servings === 1
                          ? 'serving'
                          : 'servings'}
                    </span>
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

                <!-- 1. Times — ALWAYS visible (NO accordion) + click to start native timer -->
                ${timeTiles.length > 0
                  ? html`
                      <section class="recipe-section recipe-times-section">
                        <div class="section-heading">
                          <span>${it ? 'Tempi' : 'Times'}</span>
                          <span class="section-hint">
                            ${it ? 'Tocca per avviare timer' : 'Tap to start timer'}
                          </span>
                        </div>
                        <div
                          class="times-grid"
                          style="grid-template-columns: repeat(${timeTiles.length}, minmax(0, 1fr))"
                        >
                          ${timeTiles.map(
                            (t) => html`
                              <button
                                type="button"
                                class="time-tile ${this._timerInitialSec > 0 && this._timerLabel === t.label ? 'is-active' : ''}"
                                data-time-key=${t.key}
                                aria-label=${`${t.label}: ${t.value}`}
                                ?disabled=${t.seconds <= 0}
                                @pointerdown=${m3ePress}
                                @click=${() => this._startNativeTimer(t.seconds, t.label)}
                              >
                                <span class="time-tile-top">
                                  <span class="time-tile-label">${t.label}</span>
                                  <ha-icon class="time-tile-ico" icon="mdi:timer-play-outline"></ha-icon>
                                </span>
                                <span class="time-tile-val">${t.value}</span>
                              </button>
                            `,
                          )}
                        </div>
                      </section>
                    `
                  : nothing}

                <!-- Active Native Timer Bar (shown when started from Times) -->
                ${this._timerInitialSec > 0
                  ? html`
                      <div class="active-timer-bar ${this._timerFinished ? 'is-finished' : ''}">
                        <div class="active-timer-ring">
                          <m3e-circular-progress
                            .value=${this._timerProgress}
                            .max=${100}
                            .size=${46}
                            .strokeWidth=${4}
                            .continuous=${this._timerRunning}
                          ></m3e-circular-progress>
                          <ha-icon class="active-timer-ico" icon="mdi:timer-outline"></ha-icon>
                        </div>
                        <div class="active-timer-info">
                          <span class="active-timer-label">
                            ${this._timerFinished
                              ? it
                                ? `${this._timerLabel} · Terminato!`
                                : `${this._timerLabel} · Finished!`
                              : this._timerLabel}
                          </span>
                          <span class="active-timer-clock">
                            ${formatCookCountdown(this._timerRemainingSec)}
                          </span>
                        </div>
                        <div class="active-timer-controls">
                          <button
                            type="button"
                            class="timer-play-morph ${this._timerRunning ? 'is-running' : 'is-paused'}"
                            aria-label=${this._timerRunning ? (it ? 'Pausa' : 'Pause') : it ? 'Avvia' : 'Start'}
                            aria-pressed=${String(this._timerRunning)}
                            @pointerdown=${m3ePress}
                            @click=${() => this._toggleNativeTimer()}
                          >
                            <svg
                              class="play-pause-svg ${this._timerRunning ? 'is-playing' : 'is-paused'}"
                              viewBox="0 0 24 24"
                              aria-hidden="true"
                            >
                              <path class="pp-half is-left" d=${this._timerRunning ? PAUSE_LEFT_D : PLAY_LEFT_D}></path>
                              <path class="pp-half is-right" d=${this._timerRunning ? PAUSE_RIGHT_D : PLAY_RIGHT_D}></path>
                            </svg>
                          </button>
                          <button
                            type="button"
                            class="timer-mini-btn"
                            aria-label="Reset"
                            @pointerdown=${m3ePress}
                            @click=${() => this._resetNativeTimer()}
                          >
                            <ha-icon icon="mdi:restart"></ha-icon>
                          </button>
                          <button
                            type="button"
                            class="timer-mini-btn"
                            aria-label=${it ? 'Chiudi timer' : 'Dismiss timer'}
                            @pointerdown=${m3ePress}
                            @click=${() => this._dismissNativeTimer()}
                          >
                            <ha-icon icon="mdi:close"></ha-icon>
                          </button>
                        </div>
                      </div>
                    `
                  : nothing}

                <!-- 2. Ingredients — vertically below Times, Portainer 3-button stepper + Add to list -->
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

                        <!-- Portainer / Counter style 3-button connected servings stepper -->
                        <div
                          class="servings-stepper m3e-connected-group"
                          role="group"
                          aria-label=${it ? 'Porzioni' : 'Servings'}
                        >
                          <button
                            type="button"
                            class="stepper-btn m3e-connected-btn is-secondary is-left"
                            aria-label=${it ? 'Riduci porzioni' : 'Decrease servings'}
                            ?disabled=${this.servings <= 1}
                            @pointerdown=${m3ePress}
                            @click=${() => this._emitServings(this.servings - 1)}
                          >
                            <ha-icon icon="mdi:minus"></ha-icon>
                          </button>
                          <button
                            type="button"
                            class="stepper-btn m3e-connected-btn is-neutral is-reset ${isScaled ? 'is-scaled' : ''}"
                            aria-label=${it ? 'Ripristina porzioni originali' : 'Reset servings'}
                            title=${it
                              ? `Originale: ${baseServings}`
                              : `Original: ${baseServings}`}
                            @pointerdown=${m3ePress}
                            @click=${() => this._emitServings(baseServings)}
                          >
                            ${isScaled
                              ? html`<ha-icon class="reset-ico" icon="mdi:restore"></ha-icon>`
                              : nothing}
                            <span>
                              ${this.servings}
                              ${it
                                ? this.servings === 1
                                  ? 'porzione'
                                  : 'porzioni'
                                : this.servings === 1
                                  ? 'serving'
                                  : 'servings'}
                            </span>
                          </button>
                          <button
                            type="button"
                            class="stepper-btn m3e-connected-btn is-primary is-right"
                            aria-label=${it ? 'Aumenta porzioni' : 'Increase servings'}
                            @pointerdown=${m3ePress}
                            @click=${() => this._emitServings(this.servings + 1)}
                          >
                            <ha-icon icon="mdi:plus"></ha-icon>
                          </button>
                        </div>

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

                <!-- 3. Instructions — ALWAYS visible (NO accordion) -->
                ${instructions.length > 0
                  ? html`
                      <section class="recipe-section recipe-instructions-section">
                        <div class="section-heading">
                          <span>
                            ${it
                              ? `Istruzioni (${instructions.length} passi)`
                              : `Instructions (${instructions.length} steps)`}
                          </span>
                        </div>
                        <div class="seg-stack">
                          ${instructions.map(
                            (st, idx) => html`
                              <div class="seg-row is-step ${segCls(idx, instructions.length)}">
                                <span class="step-badge">
                                  ${it ? `Passo ${idx + 1}` : `Step ${idx + 1}`}
                                  ${st.title ? ` · ${st.title}` : ''}
                                </span>
                                <span class="step-text">${st.text || ''}</span>
                              </div>
                            `,
                          )}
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
                                  <div class="seg-row is-step ${segCls(idx, notes.length)}">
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

      .section-hint {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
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

      /* 1. Compact M3 Times Row (Always Visible + Native Timer Trigger) */
      .times-grid {
        display: grid;
        gap: 6px;
        width: 100%;
      }

      .time-tile {
        appearance: none;
        border: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
        padding: 10px 12px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        text-align: left;
        cursor: pointer;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .time-tile.is-active {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .time-tile:disabled {
        opacity: 0.55;
        cursor: default;
      }

      .time-tile-top {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
      }

      .time-tile-label {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .time-tile.is-active .time-tile-label {
        color: inherit;
        opacity: 0.85;
      }

      .time-tile-ico {
        --mdc-icon-size: 16px;
        color: var(--md-sys-color-primary, #a8c7fa);
        flex-shrink: 0;
      }

      .time-tile.is-active .time-tile-ico {
        color: inherit;
      }

      .time-tile-val {
        font-size: 15px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      /* Active Native Timer Widget */
      .active-timer-bar {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 12px;
        border-radius: 22px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .active-timer-bar.is-finished {
        background: var(--md-sys-color-tertiary-container, #5a3d5a);
        color: var(--md-sys-color-on-tertiary-container, #ffd7f7);
      }

      .active-timer-ring {
        position: relative;
        width: 46px;
        height: 46px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
      }

      .active-timer-ico {
        position: absolute;
        --mdc-icon-size: 18px;
        color: var(--md-sys-color-primary, #a8c7fa);
        pointer-events: none;
      }

      .active-timer-info {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }

      .active-timer-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .active-timer-clock {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 19px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .active-timer-controls {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }

      .timer-play-morph {
        appearance: none;
        border: 0;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        display: grid;
        place-items: center;
        cursor: pointer;
        transition:
          border-radius 320ms cubic-bezier(0.34, 1.56, 0.64, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .timer-play-morph.is-running {
        border-radius: 12px;
      }

      .play-pause-svg {
        width: 20px;
        height: 20px;
        fill: currentColor;
      }

      .play-pause-svg .pp-half {
        transition: d 260ms cubic-bezier(0.2, 0, 0, 1);
      }

      .play-pause-svg.is-playing .pp-half.is-left {
        d: path('M 6.5 5.5 L 10.2 5.5 L 10.2 18.5 L 6.5 18.5 Z');
      }

      .play-pause-svg.is-playing .pp-half.is-right {
        d: path('M 13.8 5.5 L 17.5 5.5 L 17.5 18.5 L 13.8 18.5 Z');
      }

      .timer-mini-btn {
        appearance: none;
        border: 0;
        width: 36px;
        height: 36px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest, #34343c);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      /* 2. Portainer / Counter 3-Button Connected Servings Stepper */
      .servings-stepper {
        width: 100%;
        margin-bottom: 4px;
      }

      .ingredients-stack {
        margin-top: 2px;
      }

      .stepper-btn {
        flex: 1 1 0;
        min-width: 0;
        height: 48px;
        --m3e-connected-outer-radius: 24px;
        padding: 0 12px;
        border: 0;
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .stepper-btn.is-reset {
        flex: 1.6 1 0;
      }

      .stepper-btn.is-primary {
        background: var(--md-sys-color-primary-container, #2e4379);
        color: var(--md-sys-color-on-primary-container, #dae2ff);
      }

      .stepper-btn.is-secondary {
        background: var(--md-sys-color-secondary-container, #3e4659);
        color: var(--md-sys-color-on-secondary-container, #dce2f9);
      }

      .stepper-btn.is-neutral {
        background: var(--md-sys-color-surface-container-highest, #33353b);
        color: var(--md-sys-color-on-surface, #e2e2e9);
      }

      .stepper-btn.is-neutral.is-scaled {
        background: var(--md-sys-color-tertiary-container, #5a3d58);
        color: var(--md-sys-color-on-tertiary-container, #ffd7f7);
      }

      .stepper-btn:disabled {
        opacity: 0.38;
        cursor: default;
      }

      .reset-ico {
        --mdc-icon-size: 16px;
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

      /* 3. Compact Ingredient Rows & Steps */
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
        flex-direction: column;
        align-items: flex-start;
        gap: 4px;
      }

      .step-badge {
        font-size: 12px;
        font-weight: 700;
        color: var(--md-sys-color-primary, #a8c7fa);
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
        .time-tile,
        .timer-play-morph,
        .play-pause-svg .pp-half {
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
