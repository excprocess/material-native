import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePrimitivesStyles } from '../styles/m3e-primitives';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import {
  deleteMealieMealplan,
  fetchMealieMealplan,
  getMealieMealplanEntryId,
  hasMealieService,
  setMealieMealplan,
  updateMealieMealplan,
  type MealieEntryType,
  type MealieMealplanEntry,
  type MealieRecipe,
} from '../utils/mealie-core';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-circular-progress';
import './m3e-confirm-dialog';
import './m3e-date-nav';
import './m3e-text-field';

const pad2 = (n: number): string => String(n).padStart(2, '0');
const toDateKey = (d: Date): string =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const MEAL_TYPE_OPTIONS: readonly { value: MealieEntryType; it: string; en: string; icon: string }[] = [
  { value: 'breakfast', it: 'Colazione', en: 'Breakfast', icon: 'mdi:coffee-outline' },
  { value: 'lunch', it: 'Pranzo', en: 'Lunch', icon: 'mdi:white-balance-sunny' },
  { value: 'dinner', it: 'Cena', en: 'Dinner', icon: 'mdi:weather-night' },
  { value: 'side', it: 'Contorno', en: 'Side', icon: 'mdi:bowl-mix-outline' },
];

/**
 * M3E Meal Plan Dialog (`<m3e-mealie-plan-dialog>`).
 * Uses native M3E primitives: `.m3e-filter-chip`, `<m3e-date-nav>`, expressive spring-morph
 * meal toggle buttons, `<m3e-text-field multiline>`, and `<m3e-confirm-dialog>`.
 */
@customElement('m3e-mealie-plan-dialog')
export class M3EMealiePlanDialog extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public open = false;
  @property({ attribute: false }) public recipe: MealieRecipe | null = null;
  @property({ attribute: false }) public editEntry: MealieMealplanEntry | null = null;
  @property({ type: String }) public configEntryId?: string;

  @state() private _loading = false;
  @state() private _saving = false;
  @state() private _removingId: string | number | null = null;
  @state() private _pendingRemoveEntry: MealieMealplanEntry | null = null;
  @state() private _existing: MealieMealplanEntry[] = [];
  @state() private _date = toDateKey(new Date());
  @state() private _entryType: MealieEntryType = 'dinner';
  @state() private _note = '';
  @state() private _error = '';
  @state() private _feedback = '';

  private _loadToken = 0;

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open') && this.open) {
      const edit = this.editEntry;
      const editDate = (edit?.entry_date || edit?.date || '').slice(0, 10);
      const editType = edit?.entry_type as MealieEntryType | undefined;
      this._date = editDate || toDateKey(new Date());
      this._entryType =
        editType && MEAL_TYPE_OPTIONS.some((o) => o.value === editType) ? editType : 'dinner';
      this._note = (edit?.description || edit?.title || '').trim();
      this._error = '';
      this._feedback = '';
      void this._loadExisting();
    }
  }

  private _matchesRecipe(entry: MealieMealplanEntry): boolean {
    const r = this.recipe;
    if (!r) return false;
    const targetIds = new Set(
      [r.recipe_id, r.id, r.slug].filter((v): v is string => Boolean(v && v.trim())),
    );
    const candIds = [
      entry.recipe_id,
      entry.recipe?.recipe_id,
      entry.recipe?.id,
      entry.recipe?.slug,
    ].filter((v): v is string => Boolean(v && v.trim()));
    return candIds.some((id) => targetIds.has(id));
  }

  private async _loadExisting(): Promise<void> {
    if (!this.hass || !this.recipe) return;
    const token = ++this._loadToken;
    this._loading = true;
    this._error = '';
    const start = new Date();
    start.setDate(start.getDate() - 1);
    const end = new Date();
    end.setDate(end.getDate() + 30);
    try {
      const all = await fetchMealieMealplan(this.hass, {
        startDate: toDateKey(start),
        endDate: toDateKey(end),
        configEntryId: this.configEntryId,
      });
      if (token !== this._loadToken) return;
      const matches = all.filter((e) => this._matchesRecipe(e));
      this._existing = matches;
      if (matches.length > 0) {
        const first = matches[0];
        const firstDate = first.entry_date || first.date;
        if (firstDate) this._date = firstDate.slice(0, 10);
        const et = first.entry_type as MealieEntryType | undefined;
        if (et && MEAL_TYPE_OPTIONS.some((o) => o.value === et)) {
          this._entryType = et;
        }
      }
    } catch {
      if (token !== this._loadToken) return;
      this._existing = [];
    } finally {
      if (token === this._loadToken) this._loading = false;
    }
  }

  private async _onSave(): Promise<void> {
    if (!this.hass || this._saving) return;
    const it = this._locale === 'it';
    const editId = getMealieMealplanEntryId(this.editEntry);
    const rid =
      this.recipe?.recipe_id ||
      this.recipe?.id ||
      this.recipe?.slug ||
      this.editEntry?.recipe_id ||
      this.editEntry?.recipe?.recipe_id ||
      this.editEntry?.recipe?.slug ||
      undefined;
    if (!rid && editId == null) return;
    this._saving = true;
    this._error = '';
    this._feedback = '';
    try {
      if (editId != null && hasMealieService(this.hass, 'update_mealplan')) {
        await updateMealieMealplan(this.hass, {
          entryId: editId,
          date: this._date,
          entryType: this._entryType,
          recipeId: rid,
          noteText: this._note.trim() || undefined,
          configEntryId: this.configEntryId,
        });
        this._feedback = it ? 'Piano pasti aggiornato' : 'Meal plan updated';
      } else {
        await setMealieMealplan(this.hass, {
          date: this._date,
          entryType: this._entryType,
          recipeId: rid,
          noteText: this._note.trim() || undefined,
          configEntryId: this.configEntryId,
        });
        this._feedback = it ? 'Aggiunta al piano pasti' : 'Added to meal plan';
      }
      this._note = '';
      this.dispatchEvent(new CustomEvent('m3e-plan-changed', { bubbles: true, composed: true }));
      await this._loadExisting();
    } catch (err) {
      this._error =
        (err as Error)?.message || (it ? 'Errore salvataggio piano pasti' : 'Meal plan save error');
    } finally {
      this._saving = false;
    }
  }

  private async _onRemove(entry: MealieMealplanEntry): Promise<void> {
    const id = getMealieMealplanEntryId(entry);
    if (!this.hass || id == null || this._removingId !== null) return;
    const it = this._locale === 'it';
    this._removingId = id;
    this._error = '';
    this._feedback = '';
    try {
      await deleteMealieMealplan(this.hass, id, this.configEntryId);
      this._existing = this._existing.filter((e) => getMealieMealplanEntryId(e) !== id);
      this._feedback = it ? 'Rimossa dal piano pasti' : 'Removed from meal plan';
      this.dispatchEvent(new CustomEvent('m3e-plan-changed', { bubbles: true, composed: true }));
    } catch (err) {
      this._error =
        (err as Error)?.message ||
        (it ? 'Impossibile rimuovere dal piano pasti' : 'Unable to remove from meal plan');
    } finally {
      this._removingId = null;
    }
  }

  private _formatEntryDate(raw?: string): string {
    if (!raw) return '';
    const key = raw.slice(0, 10);
    const it = this._locale === 'it';
    const today = toDateKey(new Date());
    if (key === today) return it ? 'Oggi' : 'Today';
    const tom = new Date();
    tom.setDate(tom.getDate() + 1);
    if (key === toDateKey(tom)) return it ? 'Domani' : 'Tomorrow';
    const [y, m, d] = key.split('-').map(Number);
    try {
      return new Intl.DateTimeFormat(it ? 'it-IT' : 'en-US', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      }).format(new Date(y, (m || 1) - 1, d || 1));
    } catch {
      return key;
    }
  }

  private _formatMealType(type?: string): string {
    const it = this._locale === 'it';
    const found = MEAL_TYPE_OPTIONS.find((o) => o.value === type);
    if (found) return it ? found.it : found.en;
    return type || '';
  }

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onClosed(): void {
    this._loadToken++;
    this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
  }

  protected override render() {
    const it = this._locale === 'it';
    const r = this.recipe;
    const todayKey = toDateKey(new Date());
    const tom = new Date();
    tom.setDate(tom.getDate() + 1);
    const tomorrowKey = toDateKey(tom);
    const hasExisting = this._existing.length > 0;

    return html`
      <m3e-dialog
        class="mealie-plan-dialog"
        .open=${this.open}
        archetype="single"
        .draggable=${true}
        @m3e-close=${this._requestClose}
        @m3e-closed=${this._onClosed}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .defaultTitle=${hasExisting
            ? it
              ? 'Piano pasti'
              : 'Meal plan'
            : it
              ? 'Aggiungi al piano pasti'
              : 'Add to meal plan'}
          .subtitle=${r?.name || ''}
          @m3e-close=${this._requestClose}
        ></m3e-popup-header>

        <div slot="primary" class="plan-body">
          ${this._loading
            ? html`
                <div class="plan-loading">
                  <m3e-circular-progress indeterminate .size=${28}></m3e-circular-progress>
                  <span>${it ? 'Verifica piano pasti…' : 'Checking meal plan…'}</span>
                </div>
              `
            : nothing}

          ${!this._loading && hasExisting
            ? html`
                <section class="plan-existing">
                  <span class="plan-section-label">
                    ${it ? 'Già pianificata' : 'Already planned'}
                  </span>
                  <div class="plan-existing-list">
                    ${this._existing.map((entry) => {
                      const entryId = entry.mealplan_id ?? entry.id;
                      const isRemoving = entryId != null && this._removingId === entryId;
                      return html`
                        <div class="plan-existing-row">
                          <div class="plan-existing-info">
                            <span class="plan-existing-date">
                              ${this._formatEntryDate(entry.entry_date || entry.date)}
                            </span>
                            <span class="plan-existing-type">
                              ${this._formatMealType(entry.entry_type)}
                            </span>
                          </div>
                          ${entryId != null
                            ? html`
                                <button
                                  type="button"
                                  class="plan-remove-btn"
                                  ?disabled=${isRemoving}
                                  aria-label=${it ? 'Rimuovi dal piano pasti' : 'Remove from meal plan'}
                                  @pointerdown=${m3ePress}
                                  @click=${() => {
                                    this._pendingRemoveEntry = entry;
                                  }}
                                >
                                  <ha-icon icon="mdi:delete-outline"></ha-icon>
                                  <span>${it ? 'Rimuovi' : 'Remove'}</span>
                                </button>
                              `
                            : nothing}
                        </div>
                      `;
                    })}
                  </div>
                </section>
              `
            : nothing}

          <section class="plan-form">
            ${hasExisting
              ? html`<span class="plan-section-label">
                  ${it ? 'Aggiungi un’altra data' : 'Add another date'}
                </span>`
              : nothing}

            <!-- 1. Native M3E Date Quick Filter Chips + Shared M3E Calendar Picker (ZERO raw <input type="date">) -->
            <div class="plan-date-block">
              <div
                class="m3e-chips-row plan-quick-chips"
                role="group"
                aria-label=${it ? 'Scorciatoie data' : 'Quick dates'}
              >
                <button
                  type="button"
                  class="m3e-filter-chip ${this._date === todayKey ? 'selected' : ''}"
                  aria-pressed=${String(this._date === todayKey)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._date = todayKey;
                  }}
                >
                  <span class="m3e-chip-check-wrap ${this._date === todayKey ? 'is-shown' : ''}">
                    <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                  </span>
                  <span>${it ? 'Oggi' : 'Today'}</span>
                </button>
                <button
                  type="button"
                  class="m3e-filter-chip ${this._date === tomorrowKey ? 'selected' : ''}"
                  aria-pressed=${String(this._date === tomorrowKey)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._date = tomorrowKey;
                  }}
                >
                  <span class="m3e-chip-check-wrap ${this._date === tomorrowKey ? 'is-shown' : ''}">
                    <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                  </span>
                  <span>${it ? 'Domani' : 'Tomorrow'}</span>
                </button>
              </div>

              <m3e-date-nav
                class="plan-date-nav"
                .value=${this._date}
                max-date=""
                .locale=${this._locale}
                @m3e-date-change=${(e: CustomEvent<{ value: string }>) => {
                  if (e.detail.value) this._date = e.detail.value;
                }}
              ></m3e-date-nav>
            </div>

            <!-- 2. M3 Expressive Toggle Buttons (Squircle 14px <-> Pill 9999px spring morph) -->
            <div class="plan-meal-pills" role="radiogroup" aria-label=${it ? 'Pasto' : 'Meal'}>
              ${MEAL_TYPE_OPTIONS.map((opt) => {
                const active = this._entryType === opt.value;
                return html`
                  <button
                    type="button"
                    role="radio"
                    aria-checked=${String(active)}
                    class="plan-meal-toggle ${active ? 'is-active' : ''}"
                    @pointerdown=${m3ePress}
                    @click=${() => {
                      this._entryType = opt.value;
                    }}
                  >
                    <ha-icon icon=${active ? 'mdi:check' : opt.icon}></ha-icon>
                    <span>${it ? opt.it : opt.en}</span>
                  </button>
                `;
              })}
            </div>

            <!-- 3. Native M3 Outlined Text Field (<m3e-text-field>) -->
            <m3e-text-field
              class="plan-note-field"
              multiline
              .rows=${2}
              clearable
              .label=${it ? 'Nota (opzionale)' : 'Note (optional)'}
              .placeholder=${it ? 'Es. Ospiti a cena' : 'e.g. Guests for dinner'}
              .value=${this._note}
              .clearLabel=${it ? 'Pulisci nota' : 'Clear note'}
              @m3e-input=${(e: CustomEvent<{ value: string }>) => {
                this._note = e.detail.value;
              }}
            ></m3e-text-field>

            ${this._error ? html`<div class="plan-error" role="alert">${this._error}</div>` : nothing}
            ${this._feedback ? html`<div class="plan-feedback" role="status">${this._feedback}</div>` : nothing}

            <button
              type="button"
              class="plan-submit-btn"
              ?disabled=${this._saving}
              @pointerdown=${m3ePress}
              @click=${() => void this._onSave()}
            >
              ${this._saving
                ? html`<m3e-circular-progress indeterminate .size=${18} thickness="thin"></m3e-circular-progress>`
                : html`<ha-icon icon="mdi:calendar-plus"></ha-icon>`}
              <span>
                ${this._saving
                  ? it
                    ? 'Salvataggio…'
                    : 'Saving…'
                  : it
                    ? 'Aggiungi al piano'
                    : 'Add to meal plan'}
              </span>
            </button>
          </section>
        </div>
      </m3e-dialog>

      <m3e-confirm-dialog
        .hass=${this.hass}
        .open=${Boolean(this._pendingRemoveEntry)}
        .headerTitle=${it ? 'Rimuovi dal piano' : 'Remove from plan'}
        .title=${r?.name || ''}
        .message=${this._pendingRemoveEntry
          ? `${this._formatEntryDate(this._pendingRemoveEntry.entry_date || this._pendingRemoveEntry.date)} · ${this._formatMealType(this._pendingRemoveEntry.entry_type)}`
          : ''}
        icon="mdi:calendar-remove-outline"
        tone="danger"
        @m3e-confirm=${() => {
          const entry = this._pendingRemoveEntry;
          this._pendingRemoveEntry = null;
          if (entry) void this._onRemove(entry);
        }}
        @m3e-cancel=${() => {
          this._pendingRemoveEntry = null;
        }}
      ></m3e-confirm-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    m3ePrimitivesStyles,
    css`
      :host {
        display: contents;
      }

      .plan-body {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
      }

      .plan-loading {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 12px 0;
        font-size: 13px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .plan-section-label {
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.04em;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        text-transform: uppercase;
      }

      .plan-existing {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .plan-existing-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .plan-existing-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high, #29292f);
      }

      .plan-existing-info {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .plan-existing-date {
        font-size: 14px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .plan-existing-type {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .plan-remove-btn {
        appearance: none;
        border: 0;
        height: 34px;
        padding: 0 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
        font: inherit;
        font-size: 12.5px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        cursor: pointer;
        --mdc-icon-size: 16px;
      }

      .plan-form {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .plan-date-block {
        display: flex;
        flex-direction: column;
        gap: 10px;
      }

      .plan-date-nav {
        width: 100%;
      }

      /* M3 Expressive Meal Type Toggle Buttons: Squircle (14px) <-> Exact Pill (24px = height/2), zero overshoot */
      .plan-meal-pills {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .plan-meal-toggle {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        height: 48px;
        padding: 0 14px;
        border-radius: 14px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        --mdc-icon-size: 18px;
        transition:
          border-radius 240ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .plan-meal-toggle.is-active {
        border-radius: 24px;
        border-color: transparent;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .plan-error {
        font-size: 13px;
        color: var(--md-sys-color-error, #ffb4ab);
      }

      .plan-feedback {
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .plan-submit-btn {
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

      .plan-submit-btn:disabled {
        opacity: 0.5;
        cursor: default;
      }

      @media (prefers-reduced-motion: reduce) {
        .plan-meal-toggle {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-mealie-plan-dialog': M3EMealiePlanDialog;
  }
}
