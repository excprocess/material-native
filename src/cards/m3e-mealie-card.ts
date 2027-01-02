import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HomeAssistant, M3EMealieCardConfig } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePrimitivesStyles } from '../styles/m3e-primitives';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { ScrollFadeController } from '../utils/scroll-fade';
import { SwipeRowController } from '../utils/swipe-row';
import {
  buildMealieImageUrl,
  fetchMealieRecipeDetail,
  fetchMealieRecipes,
  formatMealieDuration,
  getRecipeBaseServings,
  importMealieRecipeUrl,
  type MealieRecipe,
} from '../utils/mealie-core';
import '../components/m3e-dialog';
import '../components/m3e-popup-header';
import '../components/m3e-circular-progress';
import '../components/m3e-text-field';
import '../components/m3e-confirm-dialog';
import '../components/m3e-mealie-recipe-dialog';
import '../components/m3e-mealie-cooking-dialog';
import '../components/m3e-mealie-plan-dialog';

const MEALIE_SWIPE_OPEN_2 = -116;
const MEALIE_SWIPE_OPEN_3 = -168;

@customElement('m3e-mealie-card')
export class M3EMealieCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: M3EMealieCardConfig;
  @state() private _recipes: MealieRecipe[] = [];
  @state() private _loading = false;
  @state() private _error = '';
  @state() private _search = '';
  @state() private _selectedCategory = '';
  @state() private _visibleCount = 8;

  // Import URL dialog state (Two-Phase Close Lifecycle)
  @state() private _importDialogMounted = false;
  @state() private _importDialogOpen = false;
  @state() private _importUrl = '';
  @state() private _importing = false;
  @state() private _importError = '';

  // Image error tracking
  @state() private _failedImgs = new Set<string>();

  // Recipe detail + Cooking Mode shared state (Two-Phase Close Lifecycle)
  @state() private _activeRecipe: MealieRecipe | null = null;
  @state() private _loadingDetail = false;
  @state() private _recipeDialogMounted = false;
  @state() private _recipeDialogOpen = false;
  @state() private _cookingMounted = false;
  @state() private _cookingOpen = false;
  @state() private _servings = 1;
  @state() private _checkedIngredients = new Set<number>();
  @state() private _sharedTimer: { initialSec: number; remainingSec: number; running: boolean; label?: string } | null = null;

  // Meal plan dialog state (Two-Phase Close Lifecycle)
  @state() private _planRecipe: MealieRecipe | null = null;
  @state() private _planMounted = false;
  @state() private _planOpen = false;
  @state() private _pendingDeleteRecipe: MealieRecipe | null = null;
  @state() private _swipeToast = '';

  @query('.cat-strip') private _catStripEl?: HTMLElement;

  private _swipe = new SwipeRowController(this);
  private _fetchToken = 0;
  private _hasFetched = false;
  private readonly _scrollFade = new ScrollFadeController(this);

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-mealie-card-editor');
    return document.createElement('m3e-mealie-card-editor');
  }

  public static getStubConfig(): M3EMealieCardConfig {
    return {
      type: 'custom:m3e-mealie-card',
      initial_visible: 8,
      sort_by: 'name',
      show_search: true,
      show_import: true,
      show_random: true,
      show_images: true,
      show_times: true,
      show_category_filters: false,
    };
  }

  public setConfig(config: M3EMealieCardConfig): void {
    if (!config) throw new Error('m3e-mealie-card: invalid config');
    const vis = Math.max(1, Math.min(50, Number(config.initial_visible ?? 8)));
    this._config = {
      initial_visible: vis,
      result_limit: 250,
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
    this._visibleCount = vis;
    this._hasFetched = false;
  }

  public getCardSize(): number {
    return 6;
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto' as const,
      min_rows: 4,
    };
  }

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if ((changed.has('hass') || changed.has('_config')) && this.hass && this._config && !this._hasFetched) {
      this._hasFetched = true;
      void this._loadRecipes();
    }
    if (this._catStripEl) {
      this._scrollFade.attach(this._catStripEl);
    }
  }

  private async _loadRecipes(): Promise<void> {
    if (!this.hass || !this._config) return;
    const token = ++this._fetchToken;
    this._loading = true;
    this._error = '';
    try {
      const items = await fetchMealieRecipes(this.hass, {
        configEntryId: this._config.config_entry_id,
        resultLimit: this._config.result_limit ?? 250,
      });
      if (token !== this._fetchToken) return;
      this._recipes = this._sortRecipes(items);
    } catch (err: unknown) {
      if (token !== this._fetchToken) return;
      this._recipes = [];
      this._error =
        err instanceof Error && err.message
          ? err.message
          : this._locale === 'it'
            ? 'Impossibile caricare le ricette Mealie'
            : 'Unable to load Mealie recipes';
    } finally {
      if (token === this._fetchToken) this._loading = false;
    }
  }

  private _sortRecipes(list: MealieRecipe[]): MealieRecipe[] {
    const sort = this._config?.sort_by ?? 'name';
    const copy = [...list];
    if (sort === 'name') {
      copy.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    } else if (sort === 'rating') {
      copy.sort((a, b) => Number(b.rating ?? 0) - Number(a.rating ?? 0));
    } else if (sort === 'random') {
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
    }
    return copy;
  }

  private _getFilteredRecipes(): MealieRecipe[] {
    const q = this._search.trim().toLowerCase();
    const cat = this._selectedCategory;
    return this._recipes.filter((r) => {
      if (cat && !(r.categories ?? []).some((c) => c.slug === cat || c.name === cat)) {
        return false;
      }
      if (!q) return true;
      const hay = [
        r.name,
        r.description,
        ...(r.categories ?? []).map((c) => c.name),
        ...(r.tags ?? []).map((t) => t.name),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  private _getAllCategories(): Array<{ slug: string; name: string }> {
    const map = new Map<string, string>();
    for (const r of this._recipes) {
      for (const c of r.categories ?? []) {
        if (c.slug && c.name && !map.has(c.slug)) map.set(c.slug, c.name);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }

  private async _openRecipe(recipe: MealieRecipe, startCookingDirectly = false): Promise<void> {
    this._activeRecipe = recipe;
    this._servings = getRecipeBaseServings(recipe);
    this._checkedIngredients = new Set();

    if (startCookingDirectly) {
      this._cookingMounted = true;
      this._cookingOpen = true;
    } else {
      this._recipeDialogMounted = true;
      this._recipeDialogOpen = true;
    }

    // Load full detail if ingredients/instructions aren't populated in list payload
    const needsDetail =
      !Array.isArray(recipe.ingredients) ||
      recipe.ingredients.length === 0 ||
      !Array.isArray(recipe.instructions) ||
      recipe.instructions.length === 0;
    if (needsDetail && this.hass && (recipe.slug || recipe.recipe_id)) {
      this._loadingDetail = true;
      try {
        const full = await fetchMealieRecipeDetail(
          this.hass,
          recipe.slug || recipe.recipe_id!,
          this._config?.config_entry_id,
        );
        if (full) {
          this._activeRecipe = { ...recipe, ...full };
          this._servings = getRecipeBaseServings(this._activeRecipe);
        }
      } catch {
        // Keep partial summary recipe
      } finally {
        this._loadingDetail = false;
      }
    }
  }

  private _openRandomRecipe(): void {
    const pool = this._getFilteredRecipes();
    if (pool.length === 0) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    void this._openRecipe(picked, false);
  }

  private _openImportDialog(): void {
    this._importError = '';
    this._importDialogMounted = true;
    this._importDialogOpen = true;
  }

  private _closeImportDialog(): void {
    this._importDialogOpen = false;
  }

  private async _submitImport(): Promise<void> {
    if (!this.hass || this._importing) return;
    const url = this._importUrl.trim();
    const it = this._locale === 'it';
    if (!url || !/^https?:\/\/\S+/i.test(url)) {
      this._importError = it
        ? 'Inserisci un URL valido (http:// o https://)'
        : 'Enter a valid URL (http:// or https://)';
      return;
    }
    this._importing = true;
    this._importError = '';
    try {
      const imported = await importMealieRecipeUrl(
        this.hass,
        url,
        this._config?.config_entry_id,
      );
      this._importUrl = '';
      this._importDialogOpen = false;
      this._swipeToast = imported?.name
        ? it
          ? `Importata: ${imported.name}`
          : `Imported: ${imported.name}`
        : it
          ? 'Ricetta importata'
          : 'Recipe imported';
      window.setTimeout(() => {
        this._swipeToast = '';
      }, 2800);
      await this._loadRecipes();
    } catch (err: unknown) {
      this._importError =
        err instanceof Error && err.message
          ? err.message
          : it
            ? 'Errore durante l’importazione'
            : 'Import failed';
    } finally {
      this._importing = false;
    }
  }

  private get _canDeleteRecipe(): boolean {
    const services = (this.hass as unknown as { services?: Record<string, Record<string, unknown>> })
      ?.services;
    return Boolean(services?.mealie?.delete_recipe);
  }

  private async _confirmDeleteRecipe(recipe: MealieRecipe): Promise<void> {
    if (!this.hass) return;
    const it = this._locale === 'it';
    const rid = recipe.recipe_id || recipe.id || recipe.slug;
    if (!rid) return;
    try {
      await this.hass.callService('mealie', 'delete_recipe', {
        recipe_id: rid,
        ...(this._config?.config_entry_id ? { config_entry_id: this._config.config_entry_id } : {}),
      });
      this._swipeToast = it ? 'Ricetta eliminata' : 'Recipe deleted';
      window.setTimeout(() => {
        this._swipeToast = '';
      }, 2600);
      await this._loadRecipes();
    } catch {
      this._swipeToast = it ? 'Errore eliminazione ricetta' : 'Recipe delete failed';
      window.setTimeout(() => {
        this._swipeToast = '';
      }, 2600);
    } finally {
      this._pendingDeleteRecipe = null;
    }
  }

  private _openPlanDialog(recipe: MealieRecipe): void {
    this._swipe.close();
    this._planRecipe = recipe;
    this._planMounted = true;
    this._planOpen = true;
  }

  private _toggleIngredientCheck(index: number): void {
    const next = new Set(this._checkedIngredients);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    this._checkedIngredients = next;
  }

  private _buildMetaLine(r: MealieRecipe): string {
    const it = this._locale === 'it';
    const parts: string[] = [];
    if (this._config?.show_times !== false) {
      const prep = formatMealieDuration(r.prep_time_seconds, r.prep_time, true);
      const cook = formatMealieDuration(r.perform_time_seconds, r.perform_time, true);
      if (prep) parts.push(`${it ? 'Prep' : 'Prep'} ${prep}`);
      if (cook) parts.push(`${it ? 'Cottura' : 'Cook'} ${cook}`);
    }
    const srv = getRecipeBaseServings(r);
    if (srv > 0 && (r.recipe_servings || r.recipe_yield_quantity || r.recipe_yield)) {
      parts.push(it ? `${srv} porz.` : `${srv} serv.`);
    }
    return parts.join(' • ');
  }

  protected override render() {
    if (!this._config) return nothing;
    const it = this._locale === 'it';
    const showSearch = this._config.show_search !== false;
    const showImport = this._config.show_import !== false;
    const showRandom = this._config.show_random !== false;
    const showImages = this._config.show_images !== false;
    const showTimes = this._config.show_times !== false;
    const bothActions = showImport && showRandom;

    const filtered = this._getFilteredRecipes();
    const visible = filtered.slice(0, this._visibleCount);
    const hasMore = filtered.length > visible.length;
    const categories = this._config.show_category_filters ? this._getAllCategories() : [];

    return html`
      <ha-card class="m3e-mealie-card">
        <div class="mealie-shell">
          ${showSearch || showImport || showRandom
            ? html`
                <div class="top-bar">
                  ${showSearch
                    ? html`
                        <div class="search-pill">
                          <ha-icon class="search-ico" icon="mdi:magnify"></ha-icon>
                          <input
                            type="search"
                            class="search-input"
                            .value=${this._search}
                            placeholder=${it ? 'Cerca ricette…' : 'Search recipes…'}
                            aria-label=${it ? 'Cerca ricette' : 'Search recipes'}
                            @input=${(e: InputEvent) => {
                              this._search = (e.target as HTMLInputElement).value;
                            }}
                          />
                          ${this._search
                            ? html`
                                <button
                                  type="button"
                                  class="search-clear"
                                  aria-label=${it ? 'Pulisci ricerca' : 'Clear search'}
                                  @click=${() => {
                                    this._search = '';
                                  }}
                                >
                                  <ha-icon icon="mdi:close"></ha-icon>
                                </button>
                              `
                            : nothing}
                        </div>
                      `
                    : html`<div class="top-spacer"></div>`}

                  ${showImport || showRandom
                    ? html`
                        <div class="action-conn-group">
                          ${showImport
                            ? html`
                                <button
                                  type="button"
                                  class="conn-btn is-import ${bothActions ? 'is-left' : 'is-solo'} ${this._importDialogOpen ? 'is-active' : ''}"
                                  aria-label=${it ? 'Importa da URL' : 'Import from URL'}
                                  aria-haspopup="dialog"
                                  @pointerdown=${m3ePress}
                                  @click=${() => this._openImportDialog()}
                                >
                                  <ha-icon icon="mdi:cloud-download-outline"></ha-icon>
                                </button>
                              `
                            : nothing}
                          ${showRandom
                            ? html`
                                <button
                                  type="button"
                                  class="conn-btn is-random ${bothActions ? 'is-right' : 'is-solo'}"
                                  aria-label=${it ? 'Ricetta casuale' : 'Random recipe'}
                                  ?disabled=${filtered.length === 0}
                                  @pointerdown=${m3ePress}
                                  @click=${() => this._openRandomRecipe()}
                                >
                                  <ha-icon icon="mdi:dice-5-outline"></ha-icon>
                                </button>
                              `
                            : nothing}
                        </div>
                      `
                    : nothing}
                </div>
              `
            : nothing}

          ${categories.length > 0
            ? html`
                <div
                  class="m3e-chips-row cat-strip m3e-scroll-fade"
                  role="group"
                  aria-label=${it ? 'Filtra per categoria' : 'Filter by category'}
                >
                  <button
                    type="button"
                    class="m3e-filter-chip ${!this._selectedCategory ? 'selected' : ''}"
                    aria-pressed=${String(!this._selectedCategory)}
                    @pointerdown=${m3ePress}
                    @click=${() => {
                      this._selectedCategory = '';
                    }}
                  >
                    <span class="m3e-chip-check-wrap ${!this._selectedCategory ? 'is-shown' : ''}">
                      <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                    </span>
                    <span>${it ? 'Tutte' : 'All'}</span>
                  </button>
                  ${categories.map((c) => {
                    const selected = this._selectedCategory === c.slug;
                    return html`
                      <button
                        type="button"
                        class="m3e-filter-chip ${selected ? 'selected' : ''}"
                        aria-pressed=${String(selected)}
                        @pointerdown=${m3ePress}
                        @click=${() => {
                          this._selectedCategory = selected ? '' : c.slug;
                        }}
                      >
                        <span class="m3e-chip-check-wrap ${selected ? 'is-shown' : ''}">
                          <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                        </span>
                        <span>${c.name}</span>
                      </button>
                    `;
                  })}
                </div>
              `
            : nothing}

          ${this._loading && this._recipes.length === 0
            ? html`
                <div class="recipe-skeletons" aria-busy="true">
                  <div class="skel-row is-first"></div>
                  <div class="skel-row is-mid"></div>
                  <div class="skel-row is-last"></div>
                </div>
              `
            : this._error
              ? html`<div class="mealie-empty is-err">
                  <ha-icon icon="mdi:alert-circle-outline"></ha-icon>
                  <span>${this._error}</span>
                </div>`
              : visible.length === 0
                ? html`<div class="mealie-empty">
                    <ha-icon icon="mdi:silverware-fork-knife"></ha-icon>
                    <span>
                      ${this._search
                        ? it
                          ? 'Nessuna ricetta trovata'
                          : 'No recipes found'
                        : it
                          ? 'Nessuna ricetta disponibile'
                          : 'No recipes available'}
                    </span>
                  </div>`
                : html`
                    <div class="recipe-list">
                      ${visible.map((r, idx) => {
                        const segCls =
                          visible.length === 1
                            ? 'is-single'
                            : idx === 0
                              ? 'is-first'
                              : idx === visible.length - 1
                                ? 'is-last'
                                : 'is-mid';
                        const key = r.recipe_id || r.slug || String(idx);
                        const imgUrl =
                          showImages && !this._failedImgs.has(key)
                            ? buildMealieImageUrl(r, this._config, 'min')
                            : null;
                        const totalTime = showTimes
                          ? formatMealieDuration(r.total_time_seconds, r.total_time, true)
                          : '';
                        const metaLine = this._buildMetaLine(r);
                        const isSwiped = this._swipe.openKey === key;
                        const canDelete = this._canDeleteRecipe;
                        const swipeOpenX = canDelete ? MEALIE_SWIPE_OPEN_3 : MEALIE_SWIPE_OPEN_2;

                        return html`
                          <div
                            class="recipe-swipe-wrap"
                            style="--swipe-progress: ${isSwiped ? 1 : 0}"
                          >
                            <div class="recipe-swipe-actions" aria-hidden=${String(!isSwiped)}>
                              <button
                                type="button"
                                class="swipe-circle-btn is-cook"
                                aria-label=${it ? 'Modalità cucina' : 'Cooking mode'}
                                title=${it ? 'Modalità cucina' : 'Cooking mode'}
                                @pointerdown=${(e: PointerEvent) => {
                                  e.stopPropagation();
                                  m3ePress(e);
                                }}
                                @click=${(e: MouseEvent) => {
                                  e.stopPropagation();
                                  this._swipe.close();
                                  void this._openRecipe(r, true);
                                }}
                              >
                                <ha-icon icon="mdi:pot-steam-outline"></ha-icon>
                              </button>
                              <button
                                type="button"
                                class="swipe-circle-btn is-plan"
                                aria-label=${it ? 'Piano pasti' : 'Meal plan'}
                                title=${it ? 'Piano pasti' : 'Meal plan'}
                                @pointerdown=${(e: PointerEvent) => {
                                  e.stopPropagation();
                                  m3ePress(e);
                                }}
                                @click=${(e: MouseEvent) => {
                                  e.stopPropagation();
                                  this._openPlanDialog(r);
                                }}
                              >
                                <ha-icon icon="mdi:calendar-plus"></ha-icon>
                              </button>
                              ${canDelete
                                ? html`
                                    <button
                                      type="button"
                                      class="swipe-circle-btn is-delete"
                                      aria-label=${it ? 'Elimina ricetta' : 'Delete recipe'}
                                      title=${it ? 'Elimina ricetta' : 'Delete recipe'}
                                      @pointerdown=${(e: PointerEvent) => {
                                        e.stopPropagation();
                                        m3ePress(e);
                                      }}
                                      @click=${(e: MouseEvent) => {
                                        e.stopPropagation();
                                        this._swipe.close();
                                        this._pendingDeleteRecipe = r;
                                      }}
                                    >
                                      <ha-icon icon="mdi:delete-outline"></ha-icon>
                                    </button>
                                  `
                                : nothing}
                            </div>

                            <div
                              class="recipe-row ${segCls}"
                              style="transform: translate3d(${isSwiped ? swipeOpenX : 0}px, 0, 0)"
                              role="button"
                              tabindex="0"
                              @pointerdown=${(e: PointerEvent) =>
                                this._swipe.onPointerDown(e, key, swipeOpenX)}
                              @pointermove=${(e: PointerEvent) => this._swipe.onPointerMove(e)}
                              @pointerup=${() => this._swipe.onPointerUp()}
                              @pointercancel=${() => this._swipe.onPointerCancel()}
                              @click=${() => {
                                if (this._swipe.consumeSuppressedClick()) return;
                                if (this._swipe.openKey === key) {
                                  this._swipe.close();
                                  return;
                                }
                                void this._openRecipe(r, false);
                              }}
                              @keydown=${(e: KeyboardEvent) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  void this._openRecipe(r, false);
                                }
                              }}
                            >
                              ${showImages
                                ? html`
                                    <div class="recipe-thumb">
                                      ${imgUrl
                                        ? html`<img
                                            src=${imgUrl}
                                            alt=${r.name}
                                            loading="lazy"
                                            @error=${() => {
                                              const next = new Set(this._failedImgs);
                                              next.add(key);
                                              this._failedImgs = next;
                                            }}
                                          />`
                                        : html`<ha-icon icon="mdi:silverware-fork-knife"></ha-icon>`}
                                    </div>
                                  `
                                : nothing}

                              <div class="recipe-info">
                                <span class="recipe-title">${r.name}</span>
                                ${metaLine
                                  ? html`<span class="recipe-meta">${metaLine}</span>`
                                  : nothing}
                              </div>

                              ${totalTime
                                ? html`
                                    <div class="recipe-trail">
                                      <span class="recipe-total">${totalTime}</span>
                                    </div>
                                  `
                                : nothing}
                            </div>
                          </div>
                        `;
                      })}
                    </div>

                    ${hasMore
                      ? html`
                          <button
                            type="button"
                            class="show-more-btn"
                            @pointerdown=${m3ePress}
                            @click=${() => {
                              this._visibleCount += this._config?.initial_visible ?? 8;
                            }}
                          >
                            ${it
                              ? `Mostra altre (${filtered.length - visible.length})`
                              : `Show more (${filtered.length - visible.length})`}
                          </button>
                        `
                      : nothing}
                  `}
        </div>
      </ha-card>

      <!-- Import URL Dialog (M3 Dialog archetype="single", Two-Phase Close Lifecycle) -->
      ${this._importDialogMounted
        ? html`
            <m3e-dialog
              class="mealie-import-dialog"
              archetype="single"
              .open=${this._importDialogOpen}
              @m3e-close=${() => this._closeImportDialog()}
              @m3e-closed=${() => {
                this._importDialogMounted = false;
                this._importError = '';
              }}
            >
              <m3e-popup-header
                slot="header"
                .hass=${this.hass}
                .defaultTitle=${it ? 'Importa ricetta' : 'Import recipe'}
                @m3e-close=${() => this._closeImportDialog()}
              ></m3e-popup-header>

              <div slot="primary" class="import-dialog-body">
                <m3e-text-field
                  class="import-url-field"
                  type="url"
                  clearable
                  .label=${it ? 'URL ricetta' : 'Recipe URL'}
                  placeholder="https://..."
                  .value=${this._importUrl}
                  .errorText=${this._importError}
                  .clearLabel=${it ? 'Pulisci URL' : 'Clear URL'}
                  ?disabled=${this._importing}
                  @m3e-input=${(e: CustomEvent<{ value: string }>) => {
                    this._importUrl = e.detail.value;
                    if (this._importError) this._importError = '';
                  }}
                  @m3e-submit=${() => void this._submitImport()}
                ></m3e-text-field>

                <div class="import-dialog-actions">
                  <button
                    type="button"
                    class="import-cancel-btn"
                    ?disabled=${this._importing}
                    @pointerdown=${m3ePress}
                    @click=${() => this._closeImportDialog()}
                  >
                    ${it ? 'Annulla' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    class="import-submit-btn"
                    ?disabled=${this._importing || !this._importUrl.trim()}
                    @pointerdown=${m3ePress}
                    @click=${() => void this._submitImport()}
                  >
                    ${this._importing
                      ? html`<m3e-circular-progress
                          indeterminate
                          .size=${18}
                          thickness="thin"
                        ></m3e-circular-progress>`
                      : nothing}
                    <span>${it ? 'Importa' : 'Import'}</span>
                  </button>
                </div>
              </div>
            </m3e-dialog>
          `
        : nothing}

      <!-- Recipe Detail Dialog -->
      ${this._recipeDialogMounted
        ? html`
            <m3e-mealie-recipe-dialog
              .hass=${this.hass}
              .config=${this._config}
              .open=${this._recipeDialogOpen}
              .recipe=${this._activeRecipe}
              .loading=${this._loadingDetail}
              .servings=${this._servings}
              .checkedIngredients=${this._checkedIngredients}
              @m3e-servings-changed=${(e: CustomEvent<{ servings: number }>) => {
                this._servings = e.detail.servings;
              }}
              @m3e-ingredient-toggled=${(e: CustomEvent<{ index: number }>) => {
                this._toggleIngredientCheck(e.detail.index);
              }}
              @m3e-timer-sync=${(e: CustomEvent<{ initialSec: number; remainingSec: number; running: boolean; label?: string } | null>) => {
                this._sharedTimer = e.detail;
              }}
              @m3e-start-cooking=${() => {
                this._recipeDialogOpen = false;
                this._cookingMounted = true;
                this._cookingOpen = true;
              }}
              @m3e-close=${() => {
                this._recipeDialogOpen = false;
              }}
              @m3e-closed=${() => {
                this._recipeDialogMounted = false;
              }}
            ></m3e-mealie-recipe-dialog>
          `
        : nothing}

      <!-- Fullscreen Cooking Mode Dialog -->
      ${this._cookingMounted
        ? html`
            <m3e-mealie-cooking-dialog
              .hass=${this.hass}
              .open=${this._cookingOpen}
              .recipe=${this._activeRecipe}
              .servings=${this._servings}
              .checkedIngredients=${this._checkedIngredients}
              .initialTimer=${this._sharedTimer}
              @m3e-servings-changed=${(e: CustomEvent<{ servings: number }>) => {
                this._servings = e.detail.servings;
              }}
              @m3e-ingredient-toggled=${(e: CustomEvent<{ index: number }>) => {
                this._toggleIngredientCheck(e.detail.index);
              }}
              @m3e-close=${() => {
                this._cookingOpen = false;
              }}
              @m3e-closed=${() => {
                this._cookingMounted = false;
              }}
            ></m3e-mealie-cooking-dialog>
          `
        : nothing}

      ${this._swipeToast
        ? html`<div class="swipe-toast" role="status">${this._swipeToast}</div>`
        : nothing}

      <!-- Meal Plan Dialog -->
      ${this._planMounted && this._planRecipe
        ? html`
            <m3e-mealie-plan-dialog
              .hass=${this.hass}
              .open=${this._planOpen}
              .recipe=${this._planRecipe}
              .configEntryId=${this._config?.config_entry_id}
              @m3e-close=${() => {
                this._planOpen = false;
              }}
              @m3e-closed=${() => {
                this._planMounted = false;
                this._planRecipe = null;
              }}
            ></m3e-mealie-plan-dialog>
          `
        : nothing}
      <!-- Confirm Delete Recipe Dialog (only when mealie.delete_recipe exists) -->
      <m3e-confirm-dialog
        .hass=${this.hass}
        .open=${Boolean(this._pendingDeleteRecipe)}
        .headerTitle=${it ? 'Elimina ricetta' : 'Delete recipe'}
        .title=${this._pendingDeleteRecipe?.name || ''}
        .message=${it ? 'Questa azione rimuoverà la ricetta da Mealie.' : 'This will delete the recipe from Mealie.'}
        icon="mdi:delete-outline"
        tone="danger"
        @m3e-confirm=${() => {
          if (this._pendingDeleteRecipe) void this._confirmDeleteRecipe(this._pendingDeleteRecipe);
        }}
        @m3e-cancel=${() => {
          this._pendingDeleteRecipe = null;
        }}
      ></m3e-confirm-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    m3ePrimitivesStyles,
    css`
      :host {
        display: block;
        width: 100%;
        min-width: 0;
      }

      ha-card.m3e-mealie-card {
        background: var(--md-sys-color-surface-container-low, #1b1b1f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: var(--md-sys-shape-corner-extra-large, 28px);
        overflow: hidden;
        container-type: inline-size;
        box-sizing: border-box;
        width: 100%;
        border: var(--ha-card-border-width, 0px) solid var(--ha-card-border-color, transparent);
        box-shadow: var(--ha-card-box-shadow, none);
      }

      .mealie-shell {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px;
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
      }

      @container (min-width: 440px) {
        .mealie-shell {
          padding: 20px;
        }
      }

      /* Top Bar: zero horizontal overflow even at 320px */
      .top-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        min-width: 0;
      }

      .top-spacer {
        flex: 1 1 auto;
        min-width: 0;
      }

      .search-pill {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: 48px;
        padding: 0 12px 0 14px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest, #34343c);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        box-sizing: border-box;
      }

      .search-ico {
        flex-shrink: 0;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        --mdc-icon-size: 20px;
      }

      .search-input {
        flex: 1 1 auto;
        min-width: 0;
        width: 100%;
        border: 0;
        outline: 0;
        background: transparent;
        color: inherit;
        font: inherit;
        font-size: 14px;
      }

      .search-input::placeholder {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .search-clear {
        appearance: none;
        border: 0;
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        --mdc-icon-size: 16px;
      }

      /* M3E Connected Button Group */
      .action-conn-group {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      .conn-btn {
        appearance: none;
        border: 0;
        width: 48px;
        height: 48px;
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        --mdc-icon-size: 20px;
      }

      .conn-btn.is-import {
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .conn-btn.is-random {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .conn-btn.is-left {
        border-radius: 9999px 8px 8px 9999px;
      }

      .conn-btn.is-right {
        border-radius: 8px 9999px 9999px 8px;
      }

      .conn-btn.is-solo {
        border-radius: 9999px;
      }

      .conn-btn:disabled {
        opacity: 0.4;
        cursor: default;
      }

      /* Import URL M3 Dialog Body */
      .import-dialog-body {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 4px 8px 4px;
        box-sizing: border-box;
      }

      .m3-outlined-field {
        position: relative;
        display: flex;
        flex-direction: column;
        border: 1px solid var(--md-sys-color-outline, #8e9099);
        border-radius: 8px;
        padding: 8px 12px 10px;
        background: transparent;
        transition:
          border-color 160ms cubic-bezier(0.2, 0, 0, 1),
          box-shadow 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-outlined-field:focus-within {
        border-color: var(--md-sys-color-primary, #a8c7fa);
        box-shadow: inset 0 0 0 1px var(--md-sys-color-primary, #a8c7fa);
      }

      .m3-outlined-field.is-error {
        border-color: var(--md-sys-color-error, #ffb4ab);
        box-shadow: inset 0 0 0 1px var(--md-sys-color-error, #ffb4ab);
      }

      .m3-field-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        margin-bottom: 4px;
      }

      .m3-outlined-field:focus-within .m3-field-label {
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .m3-outlined-field.is-error .m3-field-label {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .m3-field-input-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }

      .import-input {
        flex: 1 1 auto;
        min-width: 0;
        width: 100%;
        min-height: 28px;
        border: 0;
        outline: 0;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 15px;
      }

      .import-input::placeholder {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.65;
      }

      .m3-field-clear {
        appearance: none;
        border: 0;
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        --mdc-icon-size: 18px;
      }

      .import-dialog-actions {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        padding-top: 4px;
      }

      .import-cancel-btn {
        appearance: none;
        border: 0;
        min-height: 40px;
        padding: 0 16px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-primary, #a8c7fa);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }

      .import-submit-btn {
        appearance: none;
        border: 0;
        flex-shrink: 0;
        min-height: 40px;
        padding: 0 20px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
      }

      .import-submit-btn:disabled,
      .import-cancel-btn:disabled {
        opacity: 0.45;
        cursor: default;
      }

      .import-msg {
        font-size: 12.5px;
        font-weight: 500;
      }

      .import-msg.is-err {
        color: var(--md-sys-color-error, #ffb4ab);
      }

      /* Category Chips (native .m3e-chips-row + .m3e-filter-chip from m3ePrimitivesStyles) */
      .cat-strip {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
        width: 100%;
        min-width: 0;
        touch-action: pan-x;
      }

      .cat-strip::-webkit-scrollbar {
        display: none;
      }

      .cat-strip .m3e-filter-chip {
        flex-shrink: 0;
      }

      /* Segmented Recipe List — full-bleed swipe wrapper identical to m3e-todo-card / m3e-calendar-card */
      .recipe-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin-inline: -16px;
        width: calc(100% + 32px);
        min-width: 0;
      }

      .recipe-skeletons {
        display: flex;
        flex-direction: column;
        gap: 2px;
        width: 100%;
        min-width: 0;
      }

      .recipe-swipe-wrap {
        position: relative;
        overflow: hidden;
        width: 100%;
        padding-inline: 16px;
        box-sizing: border-box;
        user-select: none;
        --swipe-progress: 0;
      }

      .recipe-swipe-actions {
        position: absolute;
        top: 0;
        bottom: 0;
        right: 16px;
        display: flex;
        align-items: center;
        gap: 6px;
        padding-left: 8px;
        background: transparent;
      }

      @container (min-width: 440px) {
        .recipe-list {
          margin-inline: -20px;
          width: calc(100% + 40px);
        }
        .recipe-swipe-wrap {
          padding-inline: 20px;
        }
        .recipe-swipe-actions {
          right: 20px;
        }
      }

      .swipe-circle-btn {
        appearance: none;
        border: 0;
        width: 46px;
        height: 46px;
        border-radius: 9999px;
        display: grid;
        place-items: center;
        cursor: pointer;
        text-decoration: none;
        flex-shrink: 0;
        --mdc-icon-size: 20px;
        opacity: var(--swipe-progress, 0);
        transform: scale(calc(0.65 + 0.35 * var(--swipe-progress, 0)));
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1)),
          opacity 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .swipe-circle-btn.is-cook {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .swipe-circle-btn.is-plan {
        background: var(--md-sys-color-secondary-container, #3e4759);
        color: var(--md-sys-color-on-secondary-container, #dae2f9);
      }

      .swipe-circle-btn.is-delete {
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
      }

      .recipe-row {
        position: relative;
        z-index: 1;
        touch-action: pan-y;
        transition:
          transform 280ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 14px 10px 10px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 4px;
        cursor: pointer;
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
      }

      .recipe-row:hover {
        background: var(--md-sys-color-surface-container-highest, #34343c);
      }

      @media (prefers-reduced-motion: reduce) {
        .recipe-row,
        .swipe-circle-btn {
          transition: none;
        }
      }

      .swipe-toast {
        margin-top: 8px;
        padding: 8px 14px;
        border-radius: 9999px;
        background: var(--md-sys-color-inverse-surface, #e3e2e6);
        color: var(--md-sys-color-inverse-on-surface, #1a1b1f);
        font-size: 12.5px;
        font-weight: 500;
        text-align: center;
      }

      .recipe-row.is-first,
      .skel-row.is-first {
        border-radius: 20px 20px 4px 4px;
      }

      .recipe-row.is-last,
      .skel-row.is-last {
        border-radius: 4px 4px 20px 20px;
      }

      .recipe-row.is-single {
        border-radius: 20px;
      }

      .skel-row {
        height: 76px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        border-radius: 4px;
        opacity: 0.6;
      }

      .recipe-thumb {
        flex: 0 0 56px;
        width: 56px;
        height: 56px;
        border-radius: 12px;
        overflow: hidden;
        background: var(--md-sys-color-surface-container-highest, #34343c);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        --mdc-icon-size: 24px;
      }

      .recipe-thumb img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .recipe-info {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .recipe-title {
        font-size: 15px;
        font-weight: 600;
        line-height: 20px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .recipe-meta {
        font-size: 12px;
        line-height: 16px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .recipe-trail {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      .recipe-total {
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-primary, #a8c7fa);
        white-space: nowrap;
      }

      .row-more-btn {
        appearance: none;
        border: 0;
        width: 36px;
        height: 36px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .show-more-btn {
        appearance: none;
        border: 0;
        align-self: center;
        min-height: 38px;
        padding: 0 18px;
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }

      .mealie-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 28px 16px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-size: 14px;
        text-align: center;
        --mdc-icon-size: 28px;
      }

      .mealie-empty.is-err {
        color: var(--md-sys-color-error, #ffb4ab);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-mealie-card': M3EMealieCard;
  }
}
