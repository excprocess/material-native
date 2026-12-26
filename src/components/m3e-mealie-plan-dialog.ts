import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import {
  deleteMealieMealplan,
  fetchMealieMealplan,
  setMealieMealplan,
  type MealieEntryType,
  type MealieMealplanEntry,
  type MealieRecipe,
} from '../utils/mealie-core';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-circular-progress';
import './m3e-confirm-dialog';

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
 * Queries `mealie.get_mealplan` on open to auto-detect existing planned entries
 * for the selected recipe, allowing the user to add, edit, or remove occurrences.
 */
@customElement('m3e-mealie-plan-dialog')
export class M3EMealiePlanDialog extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public open = false;
  @property({ attribute: false }) public recipe: MealieRecipe | null = null;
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
      this._date = toDateKey(new Date());
      this._entryType = 'dinner';
      this._note = '';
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
    if (!this.hass || !this.recipe || this._saving) return;
    const it = this._locale === 'it';
    const rid = this.recipe.recipe_id || this.recipe.id || this.recipe.slug;
    if (!rid) return;
    this._saving = true;
    this._error = '';
    this._feedback = '';
    try {
      await setMealieMealplan(this.hass, {
        date: this._date,
        entryType: this._entryType,
        recipeId: rid,
        noteText: this._note.trim() || undefined,
        configEntryId: this.configEntryId,
      });
      this._feedback = it ? 'Aggiunta al piano pasti' : 'Added to meal plan';
      this._note = '';
      await this._loadExisting();
    } catch (err) {
      this._error =
        (err as Error)?.message || (it ? 'Errore salvataggio piano pasti' : 'Meal plan save error');
    } finally {
      this._saving = false;
    }
  }

  private async _onRemove(entry: MealieMealplanEntry): Promise<void> {
    const id = entry.mealplan_id ?? entry.id;
    if (!this.hass || id == null || this._removingId !== null) return;
    const it = this._locale === 'it';
    this._removingId = id;
    this._error = '';
    this._feedback = '';
    try {
      await deleteMealieMealplan(this.hass, id, this.configEntryId);
      this._existing = this._existing.filter((e) => (e.mealplan_id ?? e.id) !== id);
      this._feedback = it ? 'Rimossa dal piano pasti' : 'Removed from meal plan';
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
        archetype="compact"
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
                  <m3e-circular-progress indeterminate size="28"></m3e-circular-progress>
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

            <div class="plan-date-row">
              <button
                type="button"
                class="plan-chip ${this._date === todayKey ? 'is-active' : ''}"
                @pointerdown=${m3ePress}
                @click=${() => {
                  this._date = todayKey;
                }}
              >
                ${it ? 'Oggi' : 'Today'}
              </button>
              <button
                type="button"
                class="plan-chip ${this._date === tomorrowKey ? 'is-active' : ''}"
                @pointerdown=${m3ePress}
                @click=${() => {
                  this._date = tomorrowKey;
                }}
              >
                ${it ? 'Domani' : 'Tomorrow'}
              </button>
              <input
                type="date"
                class="plan-date-input"
                aria-label=${it ? 'Data' : 'Date'}
                .value=${this._date}
                @change=${(e: Event) => {
                  const val = (e.target as HTMLInputElement).value;
                  if (val) this._date = val;
                }}
              />
            </div>

            <div class="plan-meal-pills" role="radiogroup" aria-label=${it ? 'Pasto' : 'Meal'}>
              ${MEAL_TYPE_OPTIONS.map(
                (opt) => html`
                  <button
                    type="button"
                    role="radio"
                    aria-checked=${String(this._entryType === opt.value)}
                    class="plan-meal-pill ${this._entryType === opt.value ? 'is-active' : ''}"
                    @pointerdown=${m3ePress}
                    @click=${() => {
                      this._entryType = opt.value;
                    }}
                  >
                    <ha-icon icon=${opt.icon}></ha-icon>
                    <span>${it ? opt.it : opt.en}</span>
                  </button>
                `,
              )}
            </div>

            <label class="plan-note-field">
              <span class="plan-note-label">${it ? 'Nota (opzionale)' : 'Note (optional)'}</span>
              <input
                type="text"
                .value=${this._note}
                placeholder=${it ? 'Es. Ospiti a cena' : 'e.g. Guests for dinner'}
                @input=${(e: InputEvent) => {
                  this._note = (e.target as HTMLInputElement).value;
                }}
              />
            </label>

            ${this._error ? html`<div class="plan-error">${this._error}</div>` : nothing}
            ${this._feedback ? html`<div class="plan-feedback">${this._feedback}</div>` : nothing}

            <button
              type="button"
              class="plan-submit-btn"
              ?disabled=${this._saving}
              @pointerdown=${m3ePress}
              @click=${() => void this._onSave()}
            >
              ${this._saving
                ? html`<m3e-circular-progress indeterminate size="18"></m3e-circular-progress>`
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
        .confirmLabel=${it ? 'Rimuovi' : 'Remove'}
        tone="destructive"
        .busy=${this._removingId !== null}
        @m3e-confirm=${async () => {
          const entry = this._pendingRemoveEntry;
          this._pendingRemoveEntry = null;
          if (entry) await this._onRemove(entry);
        }}
        @m3e-cancel=${() => {
          this._pendingRemoveEntry = null;
        }}
      ></m3e-confirm-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    css`
      :host {
        display: contents;
      }

      .plan-body {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding-bottom: 4px;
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
        letter-spacing: 0.03em;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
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
        padding: 10px 14px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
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
        min-height: 36px;
        padding: 0 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-error-container, #93000a);
        color: var(--md-sys-color-on-error-container, #ffdad6);
        font: inherit;
        font-size: 12.5px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        --mdc-icon-size: 16px;
      }

      .plan-form {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .plan-date-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }

      .plan-chip {
        appearance: none;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        min-height: 38px;
        padding: 0 14px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .plan-chip.is-active {
        background: var(--md-sys-color-secondary-container, #3e4759);
        color: var(--md-sys-color-on-secondary-container, #dae2f9);
        border-color: transparent;
      }

      .plan-date-input {
        flex: 1 1 140px;
        min-height: 38px;
        padding: 6px 12px;
        box-sizing: border-box;
        border-radius: 14px;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        background: var(--md-sys-color-surface-container-highest, #343438);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        outline: none;
      }

      .plan-date-input:focus {
        border-color: var(--md-sys-color-primary, #a8c7fa);
      }

      .plan-meal-pills {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .plan-meal-pill {
        appearance: none;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        min-height: 44px;
        padding: 0 12px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        --mdc-icon-size: 18px;
        transition:
          background-color 180ms cubic-bezier(0.2, 0, 0, 1),
          color 180ms cubic-bezier(0.2, 0, 0, 1),
          border-radius 220ms var(--m3e-spring-spatial-fast, cubic-bezier(0.34, 1.45, 0.64, 1));
      }

      .plan-meal-pill.is-active {
        border-color: transparent;
        border-radius: 9999px;
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .plan-note-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 8px 14px;
        border-radius: 14px;
        background: var(--md-sys-color-surface-container-high, #282a2f);
      }

      .plan-note-label {
        font-size: 11.5px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .plan-note-field input {
        width: 100%;
        background: transparent;
        border: 0;
        outline: none;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14.5px;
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
        font-size: 14.5px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .plan-submit-btn:disabled {
        opacity: 0.6;
        cursor: default;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-mealie-plan-dialog': M3EMealiePlanDialog;
  }
}
