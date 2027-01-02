import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HomeAssistant } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3ePrimitivesStyles } from '../styles/m3e-primitives';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { m3eCollapsibleStyles } from '../utils/m3e-collapsible';
import {
  extractStepDurations,
  formatCookCountdown,
  formatIngredientText,
  getRecipeBaseServings,
  playSoftTimerChime,
  type MealieRecipe,
} from '../utils/mealie-core';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-dynamic-icon';
import './m3e-linear-progress';
import './m3e-circular-progress';
import './m3e-checkbox';
import './m3e-connected-stepper';

const PLAY_LEFT_D = 'M 8 5.2 L 13.5 8.6 L 13.5 15.4 L 8 18.8 Z';
const PLAY_RIGHT_D = 'M 13.5 8.6 L 19 12 L 19 12 L 13.5 15.4 Z';
const PAUSE_LEFT_D = 'M 6.5 5.5 L 10.2 5.5 L 10.2 18.5 L 6.5 18.5 Z';
const PAUSE_RIGHT_D = 'M 13.8 5.5 L 17.5 5.5 L 17.5 18.5 L 13.8 18.5 Z';

@customElement('m3e-mealie-cooking-dialog')
export class M3EMealieCookingDialog extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: Boolean }) public open = false;
  @property({ attribute: false }) public recipe: MealieRecipe | null = null;
  @property({ type: Number }) public servings = 1;
  @property({ attribute: false }) public checkedIngredients: ReadonlySet<number> = new Set();
  @property({ attribute: false }) public initialTimer: {
    initialSec: number;
    remainingSec: number;
    running: boolean;
    label?: string;
  } | null = null;

  @state() private _stepIdx = 0;
  @state() private _timerInitialSec = 0;
  @state() private _timerRemainingSec = 0;
  @state() private _timerProgress = 0;
  @state() private _timerRunning = false;
  @state() private _timerFinished = false;
  @state() private _ingredientsExpanded = false;
  @state() private _wakeLockActive = false;

  private _timerEndMs = 0;
  private _timerRaf: number | null = null;
  private _wakeLockSentinel: { release?: () => Promise<void> } | null = null;
  private _swipeStart: { x: number; y: number } | null = null;

  private get _locale(): 'it' | 'en' {
    return getLocale(this.hass);
  }

  private get _steps() {
    return this.recipe?.instructions ?? [];
  }

  private get _ingredients() {
    return this.recipe?.ingredients ?? [];
  }

  public connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    this._stopTimerInterval();
    void this._releaseWakeLock();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open')) {
      if (this.open) {
        this._stepIdx = 0;
        this._timerFinished = false;
        if (this.initialTimer && this.initialTimer.initialSec > 0) {
          this._stopTimerInterval();
          this._timerInitialSec = this.initialTimer.initialSec;
          this._timerRemainingSec = this.initialTimer.remainingSec;
          this._timerProgress =
            this._timerInitialSec > 0
              ? Math.max(0, Math.min(100, (this._timerRemainingSec / this._timerInitialSec) * 100))
              : 0;
          if (this.initialTimer.running && this._timerRemainingSec > 0) {
            this._startTimerLoop();
          }
        } else {
          this._prefillStepTimer(0);
        }
        void this._acquireWakeLock();
      } else {
        this._stopTimerInterval();
        void this._releaseWakeLock();
      }
    }
  }

  private async _acquireWakeLock(): Promise<void> {
    try {
      const wl = (
        navigator as unknown as {
          wakeLock?: { request: (t: 'screen') => Promise<{ release?: () => Promise<void> }> };
        }
      ).wakeLock;
      if (!wl || this._wakeLockSentinel) return;
      this._wakeLockSentinel = await wl.request('screen');
      this._wakeLockActive = true;
    } catch {
      this._wakeLockActive = false;
    }
  }

  private async _releaseWakeLock(): Promise<void> {
    if (!this._wakeLockSentinel) {
      this._wakeLockActive = false;
      return;
    }
    try {
      await this._wakeLockSentinel.release?.();
    } catch {
      // Ignore release errors
    } finally {
      this._wakeLockSentinel = null;
      this._wakeLockActive = false;
    }
  }

  private _onVisibilityChange = (): void => {
    if (this.open && document.visibilityState === 'visible') {
      void this._acquireWakeLock();
    }
  };

  private _onKeyDown = (e: KeyboardEvent): void => {
    if (!this.open) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      this._goToStep(this._stepIdx + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this._goToStep(this._stepIdx - 1);
    }
  };

  private _goToStep(idx: number): void {
    const max = Math.max(0, this._steps.length - 1);
    const next = Math.max(0, Math.min(idx, max));
    if (next === this._stepIdx) return;
    this._stepIdx = next;
    if (!this._timerRunning) {
      this._prefillStepTimer(next);
    }
  }

  private _prefillStepTimer(stepIndex: number): void {
    const step = this._steps[stepIndex];
    const detected = extractStepDurations(step?.text);
    if (detected.length > 0 && this._timerRemainingSec === 0) {
      this._timerInitialSec = detected[0].seconds;
      this._timerRemainingSec = detected[0].seconds;
      this._timerProgress = 100;
      this._timerFinished = false;
    }
  }

  private _setTimerSeconds(secs: number): void {
    const clamped = Math.max(0, Math.min(24 * 3600, Math.round(secs)));
    this._stopTimerInterval();
    this._timerInitialSec = clamped;
    this._timerRemainingSec = clamped;
    this._timerProgress = clamped > 0 ? 100 : 0;
    this._timerFinished = false;
  }

  private _adjustTimer(deltaSec: number): void {
    const next = Math.max(0, Math.min(24 * 3600, this._timerRemainingSec + deltaSec));
    this._timerRemainingSec = next;
    if (next > this._timerInitialSec || this._timerInitialSec === 0) {
      this._timerInitialSec = next;
    }
    this._timerProgress =
      this._timerInitialSec > 0 ? Math.max(0, Math.min(100, (next / this._timerInitialSec) * 100)) : 0;
    this._timerFinished = false;
    if (this._timerRunning) {
      this._timerEndMs = performance.now() + next * 1000;
    }
    if (next === 0) this._stopTimerInterval();
  }

  private _startTimerLoop(): void {
    this._timerFinished = false;
    this._timerRunning = true;
    this._timerEndMs = performance.now() + this._timerRemainingSec * 1000;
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
      this._timerInitialSec > 0
        ? Math.max(0, Math.min(100, (remMs / (this._timerInitialSec * 1000)) * 100))
        : 0;
    if (remMs <= 0) {
      this._timerRemainingSec = 0;
      this._timerProgress = 0;
      this._stopTimerInterval();
      this._timerFinished = true;
      playSoftTimerChime();
      return;
    }
    this._timerRaf = window.requestAnimationFrame(this._tickTimer);
  };

  private _toggleTimer(): void {
    if (this._timerRunning) {
      this._stopTimerInterval();
      return;
    }
    if (this._timerRemainingSec <= 0) {
      this._timerInitialSec = 60;
      this._timerRemainingSec = 60;
      this._timerProgress = 100;
    }
    this._startTimerLoop();
  }

  private _resetTimer(): void {
    this._stopTimerInterval();
    this._timerRemainingSec = this._timerInitialSec;
    this._timerProgress = this._timerInitialSec > 0 ? 100 : 0;
    this._timerFinished = false;
  }

  private _clearTimer(): void {
    this._stopTimerInterval();
    this._timerInitialSec = 0;
    this._timerRemainingSec = 0;
    this._timerProgress = 0;
    this._timerFinished = false;
  }

  private _stopTimerInterval(): void {
    this._timerRunning = false;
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

  private _requestClose(): void {
    this.dispatchEvent(new CustomEvent('m3e-close', { bubbles: true, composed: true }));
  }

  private _onClosed(): void {
    this._stopTimerInterval();
    void this._releaseWakeLock();
    this.dispatchEvent(new CustomEvent('m3e-closed', { bubbles: true, composed: true }));
  }

  private _onPointerDown = (e: PointerEvent): void => {
    this._swipeStart = { x: e.clientX, y: e.clientY };
  };

  private _onPointerUp = (e: PointerEvent): void => {
    if (!this._swipeStart) return;
    const dx = e.clientX - this._swipeStart.x;
    const dy = e.clientY - this._swipeStart.y;
    this._swipeStart = null;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) this._goToStep(this._stepIdx + 1);
      else this._goToStep(this._stepIdx - 1);
    }
  };

  protected override render() {
    const it = this._locale === 'it';
    const lang = this.hass?.language || (it ? 'it-IT' : 'en-US');
    const recipe = this.recipe;
    const steps = this._steps;
    const totalSteps = Math.max(1, steps.length);
    const step = steps[this._stepIdx];
    const progressPct = Math.round(((this._stepIdx + 1) / totalSteps) * 100);
    const detectedDurations = extractStepDurations(step?.text);
    const baseServings = getRecipeBaseServings(recipe);
    const scale = baseServings > 0 ? this.servings / baseServings : 1;
    const ingredients = this._ingredients;
    const checkedCount = this.checkedIngredients.size;
    const timerLevel =
      this._timerInitialSec > 0
        ? Math.max(0, Math.min(1, this._timerRemainingSec / this._timerInitialSec))
        : 0;
    const isLastStep = this._stepIdx >= totalSteps - 1;

    // Step-linked ingredients (from Mealie ingredient_references)
    const refSet = new Set(step?.ingredient_references ?? []);
    const linkedIndices =
      refSet.size > 0
        ? ingredients
            .map((ing, i) => (ing.reference_id && refSet.has(ing.reference_id) ? i : -1))
            .filter((i) => i >= 0)
        : [];

    return html`
      <m3e-dialog
        class="cooking-fullscreen-dialog"
        .open=${this.open}
        archetype="fullscreen"
        mobileMode="fullscreen"
        .draggable=${false}
        @m3e-close=${this._requestClose}
        @m3e-closed=${this._onClosed}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .defaultTitle=${recipe?.name || (it ? 'Modalità cucina' : 'Cooking mode')}
          .subtitle=${this._wakeLockActive
            ? it
              ? 'Schermo attivo'
              : 'Screen awake'
            : it
              ? 'Modalità cucina'
              : 'Cooking mode'}
          @m3e-close=${this._requestClose}
        ></m3e-popup-header>

        <div
          slot="primary"
          class="cook-layout"
          @pointerdown=${this._onPointerDown}
          @pointerup=${this._onPointerUp}
        >
          <div class="cook-main-col">
            <!-- Step Progress -->
            <div class="cook-progress-head">
              <span class="cook-step-eyebrow">
                ${it
                  ? `PASSO ${this._stepIdx + 1} / ${totalSteps}`
                  : `STEP ${this._stepIdx + 1} / ${totalSteps}`}
              </span>
              ${step?.title
                ? html`<span class="cook-step-section">${step.title}</span>`
                : nothing}
            </div>
            <m3e-linear-progress
              class="cook-progress-bar"
              variant="flat"
              .value=${progressPct}
              .max=${100}
              .showStopIndicator=${true}
            ></m3e-linear-progress>

            <!-- Step Text -->
            <div class="cook-step-body">
              ${step?.text ||
              (it ? 'Nessuna istruzione disponibile per questa ricetta.' : 'No instructions available.')}
            </div>

            <!-- Step Navigation Bar (M3E Connected Button Group with state layers & morph) -->
            <div class="cook-step-nav" role="group" aria-label=${it ? 'Navigazione passi' : 'Step navigation'}>
              <button
                type="button"
                class="cook-nav-btn is-prev"
                ?disabled=${this._stepIdx <= 0}
                @pointerdown=${m3ePress}
                @click=${() => this._goToStep(this._stepIdx - 1)}
              >
                <span class="cook-nav-inner">
                  <ha-icon icon="mdi:arrow-left"></ha-icon>
                  <span>${it ? 'Precedente' : 'Previous'}</span>
                </span>
              </button>
              <button
                type="button"
                class="cook-nav-btn is-next ${isLastStep ? 'is-finish' : ''}"
                @pointerdown=${m3ePress}
                @click=${() => {
                  if (isLastStep) this._requestClose();
                  else this._goToStep(this._stepIdx + 1);
                }}
              >
                <span class="cook-nav-inner" data-state=${isLastStep ? 'finish' : 'next'}>
                  <span>
                    ${isLastStep
                      ? it
                        ? 'Termina'
                        : 'Finish'
                      : it
                        ? 'Successivo'
                        : 'Next'}
                  </span>
                  <ha-icon icon=${isLastStep ? 'mdi:check' : 'mdi:arrow-right'}></ha-icon>
                </span>
              </button>
            </div>

            ${linkedIndices.length > 0
              ? html`
                  <div class="cook-linked-ings">
                    <span class="cook-sub-label">
                      ${it ? 'Ingredienti di questo passo' : 'Ingredients for this step'}
                    </span>
                    <div class="cook-linked-chips">
                      ${linkedIndices.map((idx) => {
                        const ing = ingredients[idx];
                        const isChecked = this.checkedIngredients.has(idx);
                        return html`
                          <button
                            type="button"
                            class="cook-ing-chip ${isChecked ? 'is-checked' : ''}"
                            @click=${() => this._emitToggleIngredient(idx)}
                          >
                            ${formatIngredientText(ing, scale, true, lang)}
                          </button>
                        `;
                      })}
                    </div>
                  </div>
                `
              : nothing}

            <!-- Integrated Step Timer with Native M3E <m3e-circular-progress> & Play/Pause Morph -->
            <section class="cook-timer-section ${this._timerFinished ? 'is-finished' : ''}">
              <div class="cook-timer-main">
                <div class="cook-timer-ring-wrap">
                  <m3e-circular-progress
                    class="cook-timer-ring"
                    .value=${this._timerProgress}
                    .max=${100}
                    .size=${64}
                    .strokeWidth=${5}
                    .continuous=${this._timerRunning}
                  ></m3e-circular-progress>
                  <m3e-dynamic-icon
                    class="cook-timer-dyn"
                    icon="timer"
                    .level=${timerLevel}
                  ></m3e-dynamic-icon>
                </div>

                <div class="cook-timer-meta">
                  <span class="cook-timer-label">
                    ${this._timerFinished
                      ? it
                        ? 'Timer terminato!'
                        : 'Timer finished!'
                      : this.initialTimer?.label || 'Timer'}
                  </span>
                  <span class="cook-timer-display">
                    ${formatCookCountdown(this._timerRemainingSec)}
                  </span>
                </div>

                <button
                  type="button"
                  class="cook-play-morph ${this._timerRunning ? 'is-running' : 'is-paused'}"
                  aria-label=${this._timerRunning
                    ? it
                      ? 'Pausa timer'
                      : 'Pause timer'
                    : it
                      ? 'Avvia timer'
                      : 'Start timer'}
                  aria-pressed=${String(this._timerRunning)}
                  @pointerdown=${m3ePress}
                  @click=${() => this._toggleTimer()}
                >
                  <svg
                    class="play-pause-svg ${this._timerRunning ? 'is-playing' : 'is-paused'}"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      class="pp-half is-left"
                      d=${this._timerRunning ? PAUSE_LEFT_D : PLAY_LEFT_D}
                    ></path>
                    <path
                      class="pp-half is-right"
                      d=${this._timerRunning ? PAUSE_RIGHT_D : PLAY_RIGHT_D}
                    ></path>
                  </svg>
                </button>
              </div>

              <div class="cook-timer-controls m3e-connected-group">
                ${detectedDurations.length > 0
                  ? (() => {
                      const d = detectedDurations[0];
                      const mins = Math.max(1, Math.round(d.seconds / 60));
                      const compactLbl = d.seconds >= 3600 ? `${Math.floor(mins / 60)}h${mins % 60 ? `${mins % 60}m` : ''}` : `${mins}m`;
                      return html`
                        <button
                          type="button"
                          class="cook-conn-btn m3e-connected-btn is-suggested"
                          title=${d.label}
                          aria-label=${d.label}
                          @pointerdown=${m3ePress}
                          @click=${() => this._setTimerSeconds(d.seconds)}
                        >
                          <ha-icon icon="mdi:timer-plus-outline"></ha-icon>
                          <span>${compactLbl}</span>
                        </button>
                      `;
                    })()
                  : nothing}
                <button
                  type="button"
                  class="cook-conn-btn m3e-connected-btn"
                  @pointerdown=${m3ePress}
                  @click=${() => this._adjustTimer(-60)}
                >
                  -1m
                </button>
                <button
                  type="button"
                  class="cook-conn-btn m3e-connected-btn"
                  @pointerdown=${m3ePress}
                  @click=${() => this._adjustTimer(60)}
                >
                  +1m
                </button>
                <button
                  type="button"
                  class="cook-conn-btn m3e-connected-btn is-reset"
                  aria-label="Reset"
                  @pointerdown=${m3ePress}
                  @click=${() => this._resetTimer()}
                >
                  <ha-icon icon="mdi:restart"></ha-icon>
                </button>
                <button
                  type="button"
                  class="cook-conn-btn m3e-connected-btn is-clear"
                  aria-label=${it ? 'Azzera timer' : 'Clear timer'}
                  ?disabled=${this._timerRemainingSec === 0 && this._timerInitialSec === 0}
                  @pointerdown=${m3ePress}
                  @click=${() => this._clearTimer()}
                >
                  <ha-icon icon="mdi:close"></ha-icon>
                </button>
              </div>
            </section>
          </div>

          <!-- Side / Below Column: <m3e-connected-stepper> Servings + Expandable All Ingredients Checklist -->
          <div class="cook-side-col">
            <m3e-connected-stepper
              class="cook-servings-stepper"
              .groupLabel=${it ? 'Porzioni' : 'Servings'}
              leftIcon="mdi:minus"
              .leftLabel=${it ? 'Riduci porzioni' : 'Decrease servings'}
              .leftDisabled=${this.servings <= 1}
              .centerLabel=${`${this.servings} ${it ? (this.servings === 1 ? 'porzione' : 'porzioni') : this.servings === 1 ? 'serving' : 'servings'}`}
              .centerIcon=${this.servings !== baseServings ? 'mdi:restore' : ''}
              .centerAriaLabel=${it ? 'Ripristina porzioni originali' : 'Reset servings'}
              .centerClickable=${true}
              .centerActive=${this.servings !== baseServings}
              rightIcon="mdi:plus"
              .rightLabel=${it ? 'Aumenta porzioni' : 'Increase servings'}
              @m3e-left=${() => this._emitServings(this.servings - 1)}
              @m3e-center=${() => this._emitServings(baseServings)}
              @m3e-right=${() => this._emitServings(this.servings + 1)}
            ></m3e-connected-stepper>

            ${ingredients.length > 0
              ? html`
                  <div class="cook-checklist-wrap">
                    <button
                      type="button"
                      class="cook-checklist-toggle"
                      aria-expanded=${String(this._ingredientsExpanded)}
                      @pointerdown=${m3ePress}
                      @click=${() => {
                        this._ingredientsExpanded = !this._ingredientsExpanded;
                      }}
                    >
                      <span>
                        ${it
                          ? `Tutti gli ingredienti (${checkedCount} / ${ingredients.length})`
                          : `All ingredients (${checkedCount} / ${ingredients.length})`}
                      </span>
                      <ha-icon
                        class="m3e-collapsible-chevron ${this._ingredientsExpanded ? 'is-open' : ''}"
                        icon="mdi:chevron-down"
                      ></ha-icon>
                    </button>

                    <div class="m3e-collapsible ${this._ingredientsExpanded ? 'is-open' : ''}">
                      <div class="m3e-collapsible-inner">
                        <div class="cook-ing-list">
                          ${ingredients.map((ing, idx) => {
                            const isChecked = this.checkedIngredients.has(idx);
                            const text = formatIngredientText(ing, scale, true, lang);
                            const segClass =
                              ingredients.length === 1
                                ? 'is-single'
                                : idx === 0
                                  ? 'is-first'
                                  : idx === ingredients.length - 1
                                    ? 'is-last'
                                    : 'is-mid';
                            return html`
                              ${ing.title
                                ? html`<div class="cook-ing-section">${ing.title}</div>`
                                : nothing}
                              <div
                                class="cook-ing-row ${segClass} ${isChecked ? 'is-checked' : ''}"
                                @click=${() => this._emitToggleIngredient(idx)}
                              >
                                <m3e-checkbox
                                  .checked=${isChecked}
                                  .label=${text}
                                  @click=${(e: MouseEvent) => e.stopPropagation()}
                                  @m3e-change=${() => this._emitToggleIngredient(idx)}
                                ></m3e-checkbox>
                                <span class="cook-ing-text">${text}</span>
                              </div>
                            `;
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                `
              : nothing}
          </div>
        </div>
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

      .cook-layout {
        display: flex;
        flex-direction: column;
        gap: 20px;
        width: 100%;
        max-width: 1040px;
        margin: 0 auto;
        padding-bottom: 12px;
      }

      .cook-main-col,
      .cook-side-col {
        display: flex;
        flex-direction: column;
        gap: 14px;
        min-width: 0;
      }

      .cook-progress-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .cook-step-eyebrow {
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.08em;
        color: var(--md-sys-color-primary, #a8c7fa);
        font-variant-numeric: tabular-nums;
      }

      .cook-step-section {
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .cook-progress-track {
        width: 100%;
        height: 8px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest, #34343c);
        overflow: hidden;
      }

      .cook-progress-fill {
        height: 100%;
        border-radius: 9999px;
        background: var(--md-sys-color-primary, #a8c7fa);
        transition: width 320ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cook-step-body {
        font-size: 20px;
        line-height: 30px;
        font-weight: 400;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .cook-linked-ings {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .cook-sub-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .cook-linked-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .cook-ing-chip {
        appearance: none;
        border: 0;
        padding: 6px 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        font: inherit;
        font-size: 13px;
        cursor: pointer;
      }

      .cook-ing-chip.is-checked {
        opacity: 0.55;
        text-decoration: line-through;
      }

      /* Integrated Timer — flat on surface with subtle divider (zero card-in-card box) */
      .cook-timer-section {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 16px 0 4px;
        border-top: 1px solid var(--md-sys-color-outline-variant, #44474e);
        background: transparent;
        border-radius: 0;
      }

      .cook-timer-section.is-finished {
        padding: 14px 16px;
        border-top-color: transparent;
        border-radius: 18px;
        background: var(--md-sys-color-tertiary-container, #5a3d5a);
      }

      .cook-timer-main {
        display: flex;
        align-items: center;
        gap: 14px;
      }

      .cook-timer-ring-wrap {
        position: relative;
        width: 64px;
        height: 64px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-primary, #a8c7fa);
      }

      .cook-timer-dyn {
        position: absolute;
        width: 24px;
        height: 24px;
        --mdc-icon-size: 24px;
        pointer-events: none;
      }

      .cook-timer-meta {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .cook-timer-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .cook-timer-display {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 26px;
        line-height: 30px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      /* Classic M3E Play/Pause Morph FAB: Paused = Circle (50%), Running = Squircle (16px) */
      .cook-play-morph {
        appearance: none;
        border: 0;
        width: 56px;
        height: 56px;
        flex-shrink: 0;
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

      .cook-play-morph.is-running {
        border-radius: 16px;
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .play-pause-svg {
        width: 24px;
        height: 24px;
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

      .cook-detected-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .cook-detect-chip {
        appearance: none;
        border: 1px solid var(--md-sys-color-outline-variant, #44474e);
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-primary, #a8c7fa);
        height: 30px;
        padding: 0 12px;
        border-radius: 9999px;
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        cursor: pointer;
        --mdc-icon-size: 15px;
      }

      .cook-timer-controls {
        width: 100%;
      }

      .cook-conn-btn {
        appearance: none;
        border: 0;
        flex: 1 1 0;
        min-height: 44px;
        padding: 0 12px;
        --m3e-connected-outer-radius: 22px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .cook-step-nav {
        display: flex;
        align-items: stretch;
        gap: 2px;
        width: 100%;
        padding-top: 4px;
      }

      .cook-nav-btn {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 0;
        flex: 1 1 0;
        min-width: 0;
        height: 48px;
        padding: 0 18px;
        border-radius: 8px;
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        --mdc-icon-size: 18px;
        transition:
          border-radius 240ms cubic-bezier(0.2, 0, 0, 1),
          background-color 200ms cubic-bezier(0.2, 0, 0, 1),
          color 200ms cubic-bezier(0.2, 0, 0, 1),
          opacity 200ms cubic-bezier(0.2, 0, 0, 1),
          flex-grow 240ms cubic-bezier(0.2, 0, 0, 1),
          transform 200ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cook-nav-btn::before {
        content: '';
        position: absolute;
        inset: 0;
        background: currentColor;
        opacity: 0;
        pointer-events: none;
        transition: opacity 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .cook-nav-btn:hover:not(:disabled)::before {
        opacity: 0.08;
      }

      .cook-nav-btn:active:not(:disabled)::before {
        opacity: 0.14;
      }

      .cook-nav-btn:first-of-type {
        border-radius: 24px 8px 8px 24px;
      }

      .cook-nav-btn:last-of-type {
        border-radius: 8px 24px 24px 8px;
      }

      .cook-nav-btn:not(:disabled):active {
        border-radius: 14px;
        flex-grow: 1.08;
        transform: scale(0.985);
      }

      .cook-nav-inner {
        position: relative;
        z-index: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        animation: cook-nav-swap 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      @keyframes cook-nav-swap {
        from {
          opacity: 0.35;
          transform: translateX(4px);
        }
        to {
          opacity: 1;
          transform: translateX(0);
        }
      }

      .cook-nav-btn.is-prev {
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .cook-nav-btn.is-prev:disabled {
        opacity: 0.38;
        cursor: default;
      }

      .cook-nav-btn.is-next {
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
      }

      .cook-nav-btn.is-next.is-finish {
        background: var(--md-sys-color-primary-container, #38497e);
        color: var(--md-sys-color-on-primary-container, #dbe1ff);
      }

      .cook-conn-btn.is-suggested {
        flex: 1.25 1 0;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
      }

      .cook-conn-btn.is-reset,
      .cook-conn-btn.is-clear {
        flex: 0 0 46px;
        padding: 0;
      }

      .cook-conn-btn:disabled {
        opacity: 0.38;
        cursor: default;
      }

      /* Servings Connected Stepper */
      .cook-servings-group {
        display: flex;
        align-items: center;
        gap: 2px;
        width: 100%;
      }

      .srv-btn {
        appearance: none;
        border: 0;
        width: 44px;
        height: 44px;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        display: grid;
        place-items: center;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }

      .srv-btn.is-left {
        border-radius: 9999px 6px 6px 9999px;
      }

      .srv-btn.is-right {
        border-radius: 6px 9999px 9999px 6px;
      }

      .srv-btn:disabled {
        opacity: 0.4;
        cursor: default;
      }

      .srv-value {
        flex: 1 1 auto;
        height: 44px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--md-sys-color-secondary-container, #3a485b);
        color: var(--md-sys-color-on-secondary-container, #d7e3f7);
        border-radius: 6px;
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }

      /* Expandable All Ingredients */
      .cook-checklist-wrap {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .cook-checklist-toggle {
        appearance: none;
        border: 0;
        width: 100%;
        min-height: 44px;
        padding: 0 14px;
        border-radius: 16px;
        background: var(--md-sys-color-surface-container, #1f1f24);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        --mdc-icon-size: 20px;
      }

      .cook-ing-list {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .cook-ing-section {
        font-size: 12px;
        font-weight: 600;
        color: var(--md-sys-color-primary, #a8c7fa);
        padding: 8px 4px 4px;
      }

      .cook-ing-row {
        appearance: none;
        border: 0;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 14px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        font: inherit;
        font-size: 14px;
        text-align: left;
        cursor: pointer;
        border-radius: 4px;
      }

      .cook-ing-row.is-first {
        border-radius: 20px 20px 4px 4px;
      }

      .cook-ing-row.is-last {
        border-radius: 4px 4px 20px 20px;
      }

      .cook-ing-row.is-single {
        border-radius: 20px;
      }

      .cook-ing-row.is-checked .cook-ing-text {
        text-decoration: line-through;
        opacity: 0.55;
      }

      .cook-checkbox {
        flex-shrink: 0;
        width: 20px;
        height: 20px;
        border-radius: 6px;
        border: 2px solid var(--md-sys-color-outline, #8e9099);
        display: grid;
        place-items: center;
        --mdc-icon-size: 14px;
      }

      .cook-checkbox.is-checked {
        background: var(--md-sys-color-primary, #a8c7fa);
        border-color: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
      }

      /* Sticky Footer Connected Group */
      .cook-footer-nav {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 2px;
        width: 100%;
        max-width: 1040px;
        margin: 0 auto;
      }

      .cook-nav-btn {
        appearance: none;
        border: 0;
        min-height: 48px;
        padding: 0 18px;
        font: inherit;
        font-size: 14px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        cursor: pointer;
        --mdc-icon-size: 18px;
      }

      .cook-nav-btn.is-prev {
        border-radius: 9999px 6px 6px 9999px;
        background: var(--md-sys-color-surface-container-high, #29292f);
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .cook-nav-btn.is-prev:disabled {
        opacity: 0.38;
        cursor: default;
      }

      .cook-nav-btn.is-next {
        border-radius: 6px 9999px 9999px 6px;
        background: var(--md-sys-color-primary, #a8c7fa);
        color: var(--md-sys-color-on-primary, #062e6f);
      }

      @media (min-width: 840px) {
        .cook-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
          gap: 28px;
          align-items: start;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .cook-progress-fill,
        .cook-play-morph,
        .play-pause-svg .pp-half {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-mealie-cooking-dialog': M3EMealieCookingDialog;
  }
}
