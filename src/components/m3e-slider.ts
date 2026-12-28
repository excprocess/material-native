import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { triggerHaptic } from '../utils/haptics';
import { OptimisticStateController } from '../controllers/optimistic-state-controller';

export type M3ESliderMode = 'standard' | 'centered' | 'range';
export type M3ESliderSize = 'standard' | 'expressive';
export type M3ESliderVariant = 'segmented' | 'pill';
export type M3ESliderTicks = boolean | 'auto' | 'always' | 'never';

export interface M3ESliderEventDetail {
  value: number;
  valueStart?: number;
  valueEnd?: number;
  changed?: 'start' | 'end';
}

/**
 * Universal Material 3 Expressive Slider primitive (`<m3e-slider>`).
 *
 * Supports:
 * - Modes: `standard`, `centered` (bidirectional around `origin`), `range` (dual handle)
 * - Sizes: `standard` (16px track / 44px handle) and `expressive` (40px thick track / 52px handle + leading icon slot)
 * - Discrete ticks (`auto` / `always` / `never` / boolean) and end stop indicators
 * - Value Indicator overlay bubble during active drag or keyboard focus (clamped inside bounds)
 * - Optional `referenceValue` marker (e.g. current sensor reading on a range threshold slider)
 * - Mobile vertical scroll cooperation (`touch-action: pan-y` with axis-locked horizontal drag capture)
 */
@customElement('m3e-slider')
export class M3ESlider extends LitElement {
  @property({ type: String, reflect: true }) public mode: M3ESliderMode = 'standard';
  @property({ type: String, reflect: true }) public size: M3ESliderSize = 'standard';
  @property({ type: String }) public variant: M3ESliderVariant = 'segmented';

  @property({ type: Number }) public min = 0;
  @property({ type: Number }) public max = 100;
  @property({ type: Number }) public step = 1;
  @property({ type: Number }) public origin?: number;

  @property({ type: Number }) public value = 0;
  @property({ type: Number, attribute: 'value-start' }) public valueStart = 0;
  @property({ type: Number, attribute: 'value-end' }) public valueEnd = 100;
  @property({ type: Number, attribute: 'min-range' }) public minRange?: number;

  @property({ attribute: false }) public ticks: M3ESliderTicks = false;
  @property({ type: Number, attribute: 'tick-count' }) public tickCount?: number;
  @property({ type: Boolean, attribute: 'show-value-label' }) public showValueLabel = true;
  @property({ type: String }) public unit = '';
  @property({ attribute: false }) public formatValue?: (v: number) => string;
  @property({ type: Number, attribute: 'reference-value' }) public referenceValue?: number;

  @property({ type: Boolean }) public disabled = false;
  @property({ type: String }) public icon?: string;
  @property({ type: String }) public label = '';
  @property({ type: String, attribute: 'label-start' }) public labelStart = 'Min';
  @property({ type: String, attribute: 'label-end' }) public labelEnd = 'Max';
  @property({ type: String }) public valueLabel?: string;
  @property({ type: Number }) public holdMs = 10000;

  @state() private _dragging = false;
  @state() private _activeThumb: 'single' | 'start' | 'end' | null = null;
  @state() private _focusedThumb: 'single' | 'start' | 'end' | null = null;
  @state() private _keyboardFocus = false;

  private _pointerId: number | null = null;
  private _pointerStartX = 0;
  private _pointerStartY = 0;
  private _pointerType = 'mouse';
  private _gestureDecided = false;
  private _gestureAborted = false;
  private _lastEdgeHit: 'min' | 'max' | null = null;
  private _lastBubbleThumb: 'single' | 'start' | 'end' = 'single';

  private readonly _optimistic = new OptimisticStateController<number>(this);
  private readonly _optimisticStart = new OptimisticStateController<number>(this);
  private readonly _optimisticEnd = new OptimisticStateController<number>(this);

  protected updated(changedProps: PropertyValues): void {
    if (changedProps.has('value')) {
      this._optimistic.syncFromHass(this._clamp(this.value));
    }
    if (changedProps.has('valueStart')) {
      this._optimisticStart.syncFromHass(this._clamp(this.valueStart));
    }
    if (changedProps.has('valueEnd')) {
      this._optimisticEnd.syncFromHass(this._clamp(this.valueEnd));
    }
  }

  private get _safeMin(): number {
    return Number.isFinite(this.min) ? this.min : 0;
  }

  private get _safeMax(): number {
    const lo = this._safeMin;
    return Number.isFinite(this.max) && this.max > lo ? this.max : lo + 100;
  }

  private get _safeStep(): number {
    return Number.isFinite(this.step) && this.step > 0 ? this.step : 1;
  }

  private get _safeMinRange(): number {
    if (typeof this.minRange === 'number' && Number.isFinite(this.minRange) && this.minRange >= 0) {
      return this.minRange;
    }
    return this._safeStep;
  }

  private get _effectiveOrigin(): number {
    const lo = this._safeMin;
    const hi = this._safeMax;
    if (typeof this.origin === 'number' && Number.isFinite(this.origin)) {
      return Math.max(lo, Math.min(hi, this.origin));
    }
    if (lo < 0 && hi > 0) return 0;
    return (lo + hi) / 2;
  }

  private get _effectiveValue(): number {
    return this._optimistic.resolve(this._clamp(this.value));
  }

  private get _effectiveStart(): number {
    const raw = this._optimisticStart.resolve(this._clamp(this.valueStart));
    const end = this._optimisticEnd.resolve(this._clamp(this.valueEnd));
    return Math.min(raw, Math.max(this._safeMin, end - this._safeMinRange));
  }

  private get _effectiveEnd(): number {
    const raw = this._optimisticEnd.resolve(this._clamp(this.valueEnd));
    const start = this._optimisticStart.resolve(this._clamp(this.valueStart));
    return Math.max(raw, Math.min(this._safeMax, start + this._safeMinRange));
  }

  private _clamp(raw: number): number {
    const lo = this._safeMin;
    const hi = this._safeMax;
    const step = this._safeStep;
    const clamped = Math.max(lo, Math.min(hi, Number.isFinite(raw) ? raw : lo));
    const snapped = Math.round((clamped - lo) / step) * step + lo;
    const decimals = (step.toString().split('.')[1] || '').length;
    return Number(Math.max(lo, Math.min(hi, snapped)).toFixed(decimals));
  }

  private _toPct(val: number): number {
    const span = Math.max(0.0001, this._safeMax - this._safeMin);
    return Math.max(0, Math.min(100, ((val - this._safeMin) / span) * 100));
  }

  private _valueFromClientX(clientX: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return this._effectiveValue;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return this._clamp(this._safeMin + ratio * (this._safeMax - this._safeMin));
  }

  private _formatDisplay(val: number): string {
    if (this.formatValue) return this.formatValue(val);
    if (!this.unit) return String(val);
    return this.unit === '%' || this.unit.startsWith('°')
      ? `${val}${this.unit}`
      : `${val} ${this.unit}`;
  }

  private _resolveTickPositions(): number[] {
    if (this.ticks === false || this.ticks === 'never') return [];
    const span = this._safeMax - this._safeMin;
    const step = this._safeStep;
    const naturalSteps = Math.round(span / step);
    if (this.ticks === 'auto') {
      if (naturalSteps < 2 || naturalSteps > 20) return [];
    }
    let count: number;
    if (typeof this.tickCount === 'number' && this.tickCount >= 2) {
      count = Math.min(25, Math.round(this.tickCount));
    } else if (naturalSteps >= 2 && naturalSteps <= 20) {
      count = naturalSteps + 1;
    } else {
      count = 11;
    }
    const positions: number[] = [];
    for (let i = 0; i < count; i++) {
      positions.push((i / (count - 1)) * 100);
    }
    return positions;
  }

  private _emitInput(detail: M3ESliderEventDetail): void {
    this.dispatchEvent(
      new CustomEvent<M3ESliderEventDetail>('m3e-slider-input', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _emitCommit(detail: M3ESliderEventDetail): void {
    if (this.mode === 'range') {
      if (detail.changed === 'start' && typeof detail.valueStart === 'number') {
        this._optimisticStart.commit(detail.valueStart, this.holdMs, this._clamp(this.valueStart));
      } else if (detail.changed === 'end' && typeof detail.valueEnd === 'number') {
        this._optimisticEnd.commit(detail.valueEnd, this.holdMs, this._clamp(this.valueEnd));
      }
    } else {
      this._optimistic.commit(detail.value, this.holdMs, this._clamp(this.value));
    }
    this.dispatchEvent(
      new CustomEvent<M3ESliderEventDetail>('m3e-slider-change', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
    // Backward-compatible event name used by existing cards
    this.dispatchEvent(
      new CustomEvent<M3ESliderEventDetail>('m3e-slider-commit', {
        detail,
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _pickRangeThumb(rawVal: number, dx = 0): 'start' | 'end' {
    const s = this._effectiveStart;
    const e = this._effectiveEnd;
    const dStart = Math.abs(rawVal - s);
    const dEnd = Math.abs(rawVal - e);
    if (Math.abs(dStart - dEnd) < 0.0001) {
      return dx < 0 ? 'start' : 'end';
    }
    return dStart < dEnd ? 'start' : 'end';
  }

  private _applyDragValue(rawVal: number, thumb: 'single' | 'start' | 'end', isStart: boolean): void {
    if (this.mode === 'range') {
      const gap = this._safeMinRange;
      if (thumb === 'start') {
        const endVal = this._effectiveEnd;
        const nextStart = this._clamp(Math.min(rawVal, endVal - gap));
        const prev = this._optimisticStart.value;
        if (isStart) {
          this._optimisticStart.startDrag(nextStart);
          this._emitInput({
            value: nextStart,
            valueStart: nextStart,
            valueEnd: endVal,
            changed: 'start',
          });
        } else if (nextStart !== prev) {
          this._optimisticStart.updateDrag(nextStart);
          this._fireDragHaptic(nextStart);
          this._emitInput({
            value: nextStart,
            valueStart: nextStart,
            valueEnd: endVal,
            changed: 'start',
          });
        }
      } else {
        const startVal = this._effectiveStart;
        const nextEnd = this._clamp(Math.max(rawVal, startVal + gap));
        const prev = this._optimisticEnd.value;
        if (isStart) {
          this._optimisticEnd.startDrag(nextEnd);
          this._emitInput({
            value: nextEnd,
            valueStart: startVal,
            valueEnd: nextEnd,
            changed: 'end',
          });
        } else if (nextEnd !== prev) {
          this._optimisticEnd.updateDrag(nextEnd);
          this._fireDragHaptic(nextEnd);
          this._emitInput({
            value: nextEnd,
            valueStart: startVal,
            valueEnd: nextEnd,
            changed: 'end',
          });
        }
      }
      return;
    }

    const next = this._clamp(rawVal);
    if (isStart) {
      this._lastEdgeHit = next <= this._safeMin ? 'min' : next >= this._safeMax ? 'max' : null;
      this._optimistic.startDrag(next);
      this._emitInput({ value: next });
    } else if (next !== this._optimistic.value) {
      this._optimistic.updateDrag(next);
      this._fireDragHaptic(next);
      this._emitInput({ value: next });
    }
  }

  private _fireDragHaptic(next: number): void {
    const edge: 'min' | 'max' | null =
      next <= this._safeMin ? 'min' : next >= this._safeMax ? 'max' : null;
    if (edge && edge !== this._lastEdgeHit) {
      this._lastEdgeHit = edge;
      triggerHaptic('medium');
    } else if (!edge) {
      this._lastEdgeHit = null;
      triggerHaptic('selection', { throttleMs: 35 });
    }
  }

  private _engageCapture(el: HTMLElement, pointerId: number, clientX: number, dx = 0): void {
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // ignore synthetic pointer errors
    }
    this._gestureDecided = true;
    this._dragging = true;
    this._keyboardFocus = false;
    const raw = this._valueFromClientX(clientX, el);
    const thumb: 'single' | 'start' | 'end' =
      this.mode === 'range' ? this._pickRangeThumb(raw, dx) : 'single';
    this._activeThumb = thumb;
    this._applyDragValue(raw, thumb, true);
  }

  private _onPointerDown = (e: PointerEvent): void => {
    if (this.disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Preserve interactive buttons slotted into leading/icon (e.g. mute toggle)
    const stopEl = e.currentTarget;
    for (const node of e.composedPath()) {
      if (node === stopEl) break;
      if (node instanceof HTMLElement && node.matches('button, a, ha-icon-button')) {
        return;
      }
    }

    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    this._pointerId = e.pointerId;
    this._pointerType = e.pointerType || 'mouse';
    this._pointerStartX = e.clientX;
    this._pointerStartY = e.clientY;
    this._gestureDecided = false;
    this._gestureAborted = false;

    // On touch, defer horizontal capture by 6px so vertical sheet scrolling works seamlessly
    if (this._pointerType === 'touch') {
      return;
    }

    this._engageCapture(el, e.pointerId, e.clientX, 0);
  };

  private _onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this._pointerId || this._gestureAborted) return;
    const el = e.currentTarget as HTMLElement;

    if (!this._gestureDecided) {
      const dx = e.clientX - this._pointerStartX;
      const dy = e.clientY - this._pointerStartY;
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.2) {
        // Vertical gesture -> yield cleanly to native sheet scrolling
        this._gestureAborted = true;
        this._pointerId = null;
        return;
      }
      this._engageCapture(el, e.pointerId, e.clientX, dx);
      return;
    }

    if (!this._dragging || !this._activeThumb) return;
    e.stopPropagation();
    const next = this._valueFromClientX(e.clientX, el);
    this._applyDragValue(next, this._activeThumb, false);
  };

  private _onPointerUp = (e: PointerEvent, commit: boolean): void => {
    if (e.pointerId !== this._pointerId) return;
    const el = e.currentTarget as HTMLElement;

    // Touch tap (no drag, no vertical scroll) -> jump directly to tapped value
    if (!this._gestureDecided && !this._gestureAborted && commit) {
      this._engageCapture(el, e.pointerId, e.clientX, 0);
    }

    const wasDragging = this._dragging;
    const thumb = this._activeThumb;
    this._pointerId = null;
    this._dragging = false;
    this._gestureDecided = false;
    this._gestureAborted = false;
    this._lastEdgeHit = null;

    try {
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (!wasDragging || !thumb) {
      this._activeThumb = null;
      return;
    }

    e.stopPropagation();

    if (commit) {
      if (this.mode === 'range') {
        const startVal = this._effectiveStart;
        const endVal = this._effectiveEnd;
        const changed = thumb === 'start' ? 'start' : 'end';
        this._emitCommit({
          value: changed === 'start' ? startVal : endVal,
          valueStart: startVal,
          valueEnd: endVal,
          changed,
        });
      } else {
        this._emitCommit({ value: this._effectiveValue });
      }
    } else {
      this._optimistic.cancelDrag();
      this._optimisticStart.cancelDrag();
      this._optimisticEnd.cancelDrag();
    }
    this._activeThumb = null;
  };

  private _onKeyDown = (e: KeyboardEvent, thumb: 'single' | 'start' | 'end' = 'single'): void => {
    if (this.disabled) return;
    const step =
      e.key === 'PageUp' || e.key === 'PageDown'
        ? this._safeStep * 10
        : e.shiftKey
          ? this._safeStep * 5
          : this._safeStep;

    const current =
      thumb === 'start'
        ? this._effectiveStart
        : thumb === 'end'
          ? this._effectiveEnd
          : this._effectiveValue;

    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'PageUp') {
      next = this._clamp(current + step);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'PageDown') {
      next = this._clamp(current - step);
    } else if (e.key === 'Home') {
      next = this._safeMin;
    } else if (e.key === 'End') {
      next = this._safeMax;
    }

    if (next === null) return;
    e.preventDefault();
    this._keyboardFocus = true;
    this._focusedThumb = thumb;

    if (this.mode === 'range') {
      const gap = this._safeMinRange;
      if (thumb === 'start') {
        const endVal = this._effectiveEnd;
        const clamped = this._clamp(Math.min(next, endVal - gap));
        const detail: M3ESliderEventDetail = {
          value: clamped,
          valueStart: clamped,
          valueEnd: endVal,
          changed: 'start',
        };
        this._emitInput(detail);
        this._emitCommit(detail);
      } else {
        const startVal = this._effectiveStart;
        const clamped = this._clamp(Math.max(next, startVal + gap));
        const detail: M3ESliderEventDetail = {
          value: clamped,
          valueStart: startVal,
          valueEnd: clamped,
          changed: 'end',
        };
        this._emitInput(detail);
        this._emitCommit(detail);
      }
    } else {
      this._emitInput({ value: next });
      this._emitCommit({ value: next });
    }
  };

  private _renderTicks(
    activeStartPct: number,
    activeEndPct: number,
    handlePcts: number[],
    stopLeftVisible: boolean,
    stopRightVisible: boolean,
  ) {
    const positions = this._resolveTickPositions();
    if (positions.length === 0) return nothing;
    return html`
      <div class="m3e-ticks-layer" aria-hidden="true">
        ${positions.map((pos) => {
          // Hide ticks covered by any handle gap or end stop indicators
          if (handlePcts.some((hp) => Math.abs(pos - hp) < 4.5)) return nothing;
          if (stopLeftVisible && pos < 2.5) return nothing;
          if (stopRightVisible && pos > 97.5) return nothing;
          const isActive = pos >= activeStartPct && pos <= activeEndPct;
          return html`<span
            class="m3e-tick ${isActive ? 'is-active' : 'is-inactive'}"
            style="left: calc(8px + (100% - 16px) * ${(pos / 100).toFixed(4)});"
          ></span>`;
        })}
      </div>
    `;
  }

  private _renderValueBubble(pct: number, text: string, visible: boolean) {
    if (!this.showValueLabel) return nothing;
    return html`
      <div
        class="m3e-value-indicator ${visible ? 'is-visible' : ''}"
        style="left: clamp(24px, ${pct.toFixed(2)}%, calc(100% - 24px));"
        aria-hidden="true"
      >
        <span class="m3e-value-indicator-text">${text}</span>
      </div>
    `;
  }

  private _renderReferenceMarker() {
    if (typeof this.referenceValue !== 'number' || !Number.isFinite(this.referenceValue)) {
      return nothing;
    }
    const refPct = this._toPct(this.referenceValue);
    return html`
      <span
        class="m3e-ref-marker"
        style="left: clamp(6px, ${refPct.toFixed(2)}%, calc(100% - 6px));"
        aria-hidden="true"
      ></span>
    `;
  }

  protected render() {
    // Legacy Google Home pill variant kept for explicit backward compatibility
    if (this.variant === 'pill' && this.mode === 'standard' && this.size !== 'expressive') {
      const val = this._effectiveValue;
      const pct = this._toPct(val);
      const displayText =
        this.valueLabel !== undefined ? this.valueLabel : this._formatDisplay(val);
      return html`
        <div
          class="slider-pill ${this._dragging ? 'is-dragging' : ''} ${this.disabled ? 'is-disabled' : ''}"
          role="slider"
          tabindex=${this.disabled ? '-1' : '0'}
          aria-label=${this.label}
          aria-valuemin=${this._safeMin}
          aria-valuemax=${this._safeMax}
          aria-valuenow=${val}
          aria-valuetext=${displayText}
          aria-disabled=${String(this.disabled)}
          @pointerdown=${this._onPointerDown}
          @pointermove=${this._onPointerMove}
          @pointerup=${(e: PointerEvent) => this._onPointerUp(e, true)}
          @pointercancel=${(e: PointerEvent) => this._onPointerUp(e, false)}
          @keydown=${(e: KeyboardEvent) => this._onKeyDown(e, 'single')}
        >
          <div class="pill-fill" style="width: ${pct.toFixed(2)}%;"></div>
          <div class="pill-content">
            <div class="pill-leading">
              <slot name="icon"></slot>
              <slot name="leading">
                ${this.icon ? html`<ha-icon .icon=${this.icon}></ha-icon>` : nothing}
              </slot>
            </div>
            <span class="pill-readout">${displayText}</span>
          </div>
        </div>
      `;
    }

    const isExpressive = this.size === 'expressive';
    const isRange = this.mode === 'range';
    const isCentered = this.mode === 'centered';

    const val = this._effectiveValue;
    const startVal = this._effectiveStart;
    const endVal = this._effectiveEnd;

    const p = this._toPct(val);
    const oPct = this._toPct(this._effectiveOrigin);
    const p1 = this._toPct(startVal);
    const p2 = this._toPct(endVal);

    const activeBubbleThumb = this._dragging
      ? this._activeThumb
      : this._keyboardFocus
        ? this._focusedThumb
        : null;
    if (activeBubbleThumb) {
      this._lastBubbleThumb = activeBubbleThumb;
    }
    const bubbleVisible = Boolean(activeBubbleThumb);
    const displayThumb =
      activeBubbleThumb ??
      (isRange
        ? this._lastBubbleThumb === 'start' || this._lastBubbleThumb === 'end'
          ? this._lastBubbleThumb
          : 'start'
        : 'single');
    const bubblePct =
      displayThumb === 'start' ? p1 : displayThumb === 'end' ? p2 : p;
    const bubbleVal =
      displayThumb === 'start'
        ? startVal
        : displayThumb === 'end'
          ? endVal
          : val;
    const bubbleText =
      this.valueLabel !== undefined && !isRange && !this._dragging
        ? this.valueLabel
        : this._formatDisplay(bubbleVal);

    // Compute stop indicators & active range for ticks
    const stopLeftVisible = isRange ? p1 > 4 : isCentered ? p > 4 : false;
    const stopRightVisible = isRange ? p2 < 96 : p < 96;
    const activeLo = isRange ? p1 : isCentered ? Math.min(oPct, p) : 0;
    const activeHi = isRange ? p2 : isCentered ? Math.max(oPct, p) : p;
    const handlePcts = isRange ? [p1, p2] : [p];

    // Leading icon contrast: on-primary when covered by active track, on-surface-variant near 0%
    const iconOnActive = !isRange && !isCentered && p >= 14;

    return html`
      <div
        class="slider-track-root mode-${this.mode} size-${this.size} ${this._dragging ? 'is-dragging' : ''} ${this.disabled ? 'is-disabled' : ''}"
        @pointerdown=${this._onPointerDown}
        @pointermove=${this._onPointerMove}
        @pointerup=${(e: PointerEvent) => this._onPointerUp(e, true)}
        @pointercancel=${(e: PointerEvent) => this._onPointerUp(e, false)}
      >
        ${this._renderValueBubble(bubblePct, bubbleText, bubbleVisible)}

        <div class="m3e-track-stage" aria-hidden="true">
          ${isRange
            ? html`
                <div
                  class="track-seg track-inactive is-left"
                  style="left: 0; width: max(0px, calc(${p1.toFixed(2)}% - 8px));"
                ></div>
                <div
                  class="track-seg track-active is-middle"
                  style="left: calc(${p1.toFixed(2)}% + 8px); width: max(0px, calc(${(p2 - p1).toFixed(2)}% - 16px));"
                ></div>
                <div
                  class="track-seg track-inactive is-right"
                  style="left: calc(${p2.toFixed(2)}% + 8px); right: 0;"
                ></div>
              `
            : isCentered
              ? p >= oPct
                ? html`
                    <div
                      class="track-seg track-inactive is-left-center"
                      style="left: 0; width: ${oPct.toFixed(2)}%;"
                    ></div>
                    <div
                      class="track-seg track-active is-center-right"
                      style="left: ${oPct.toFixed(2)}%; width: max(0px, calc(${(p - oPct).toFixed(2)}% - 8px));"
                    ></div>
                    <div
                      class="track-seg track-inactive is-right"
                      style="left: calc(${p.toFixed(2)}% + 8px); right: 0;"
                    ></div>
                  `
                : html`
                    <div
                      class="track-seg track-inactive is-left"
                      style="left: 0; width: max(0px, calc(${p.toFixed(2)}% - 8px));"
                    ></div>
                    <div
                      class="track-seg track-active is-center-left"
                      style="left: calc(${p.toFixed(2)}% + 8px); width: max(0px, calc(${(oPct - p).toFixed(2)}% - 8px));"
                    ></div>
                    <div
                      class="track-seg track-inactive is-right-center"
                      style="left: ${oPct.toFixed(2)}%; right: 0;"
                    ></div>
                  `
              : html`
                  <div
                    class="track-seg track-active is-standard-left"
                    style="left: 0; width: max(0px, calc(${p.toFixed(2)}% - 8px));"
                  ></div>
                  <div
                    class="track-seg track-inactive is-right"
                    style="left: calc(${p.toFixed(2)}% + 8px); right: 0;"
                  ></div>
                `}

          ${isCentered && Math.abs(p - oPct) > 4
            ? html`<span class="m3e-origin-dot" style="left: ${oPct.toFixed(2)}%;"></span>`
            : nothing}

          ${stopLeftVisible ? html`<span class="m3e-stop-dot is-left"></span>` : nothing}
          ${stopRightVisible ? html`<span class="m3e-stop-dot is-right"></span>` : nothing}

          ${this._renderTicks(activeLo, activeHi, handlePcts, stopLeftVisible, stopRightVisible)}
          ${this._renderReferenceMarker()}
        </div>

        ${isExpressive
          ? html`
              <div class="expressive-leading ${iconOnActive ? 'is-on-active' : 'is-on-inactive'}">
                <slot name="icon"></slot>
                <slot name="leading">
                  ${this.icon ? html`<ha-icon .icon=${this.icon}></ha-icon>` : nothing}
                </slot>
              </div>
              ${this.valueLabel !== undefined
                ? html`<span
                    class="expressive-trailing-readout ${p > 82 ? 'is-on-active' : ''}"
                    aria-hidden="true"
                  >
                    ${this.valueLabel}
                  </span>`
                : nothing}
            `
          : nothing}

        ${isRange
          ? html`
              <div
                class="m3e-handle ${this._dragging && this._activeThumb === 'start' ? 'is-active' : ''}"
                style="left: ${p1.toFixed(2)}%;"
                role="slider"
                tabindex=${this.disabled ? '-1' : '0'}
                aria-label=${`${this.label ? `${this.label} ` : ''}${this.labelStart}`}
                aria-valuemin=${this._safeMin}
                aria-valuemax=${endVal - this._safeMinRange}
                aria-valuenow=${startVal}
                aria-valuetext=${this._formatDisplay(startVal)}
                aria-disabled=${String(this.disabled)}
                @focus=${() => {
                  this._focusedThumb = 'start';
                }}
                @blur=${() => {
                  if (this._focusedThumb === 'start') {
                    this._focusedThumb = null;
                    this._keyboardFocus = false;
                  }
                }}
                @keydown=${(e: KeyboardEvent) => this._onKeyDown(e, 'start')}
              ></div>
              <div
                class="m3e-handle ${this._dragging && this._activeThumb === 'end' ? 'is-active' : ''}"
                style="left: ${p2.toFixed(2)}%;"
                role="slider"
                tabindex=${this.disabled ? '-1' : '0'}
                aria-label=${`${this.label ? `${this.label} ` : ''}${this.labelEnd}`}
                aria-valuemin=${startVal + this._safeMinRange}
                aria-valuemax=${this._safeMax}
                aria-valuenow=${endVal}
                aria-valuetext=${this._formatDisplay(endVal)}
                aria-disabled=${String(this.disabled)}
                @focus=${() => {
                  this._focusedThumb = 'end';
                }}
                @blur=${() => {
                  if (this._focusedThumb === 'end') {
                    this._focusedThumb = null;
                    this._keyboardFocus = false;
                  }
                }}
                @keydown=${(e: KeyboardEvent) => this._onKeyDown(e, 'end')}
              ></div>
            `
          : html`
              <div
                class="m3e-handle ${this._dragging ? 'is-active' : ''}"
                style="left: ${p.toFixed(2)}%;"
                role="slider"
                tabindex=${this.disabled ? '-1' : '0'}
                aria-label=${this.label}
                aria-valuemin=${this._safeMin}
                aria-valuemax=${this._safeMax}
                aria-valuenow=${val}
                aria-valuetext=${this._formatDisplay(val)}
                aria-disabled=${String(this.disabled)}
                @focus=${() => {
                  this._focusedThumb = 'single';
                }}
                @blur=${() => {
                  if (this._focusedThumb === 'single') {
                    this._focusedThumb = null;
                    this._keyboardFocus = false;
                  }
                }}
                @keydown=${(e: KeyboardEvent) => this._onKeyDown(e, 'single')}
              ></div>
            `}
      </div>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      :host {
        display: block;
        width: 100%;
        --_track-h: 16px;
        --_handle-h: 44px;
        --_outer-r: 8px;
        --_inner-r: 2px;
      }

      :host([size='expressive']) {
        --_track-h: var(--m3e-slider-track-height, 40px);
        --_handle-h: var(--m3e-slider-handle-height, 52px);
        --_outer-r: 16px;
        --_inner-r: 2px;
      }

      .slider-track-root {
        position: relative;
        width: 100%;
        height: max(48px, var(--_handle-h));
        display: flex;
        align-items: center;
        touch-action: pan-y;
        cursor: pointer;
        user-select: none;
        -webkit-user-select: none;
        outline: none;
      }

      .slider-track-root.is-disabled,
      .slider-pill.is-disabled {
        opacity: 0.42;
        cursor: default;
        pointer-events: none;
      }

      .m3e-track-stage {
        position: relative;
        width: 100%;
        height: var(--_track-h);
        pointer-events: none;
      }

      .track-seg {
        position: absolute;
        top: 0;
        height: 100%;
        box-sizing: border-box;
        transition:
          left 110ms cubic-bezier(0.2, 0, 0, 1),
          width 110ms cubic-bezier(0.2, 0, 0, 1);
      }

      .slider-track-root.is-dragging .track-seg,
      .slider-track-root.is-dragging .m3e-handle {
        transition: none;
      }

      .track-active {
        background: var(
          --m3e-slider-track-bg,
          var(--m3e-slider-active-color, var(--md-sys-color-primary, #b5c4ff))
        );
      }

      .track-inactive {
        background: var(
          --m3e-slider-inactive-color,
          var(
            --m3e-slider-track-color,
            var(--md-sys-color-secondary-container, var(--md-sys-color-surface-container-highest, #323236))
          )
        );
      }

      /* Outer vs inner corner radii */
      .track-seg.is-standard-left,
      .track-seg.is-left {
        border-radius: var(--_outer-r) var(--_inner-r) var(--_inner-r) var(--_outer-r);
      }

      .track-seg.is-left-center {
        border-radius: var(--_outer-r) 0 0 var(--_outer-r);
      }

      .track-seg.is-right {
        border-radius: var(--_inner-r) var(--_outer-r) var(--_outer-r) var(--_inner-r);
      }

      .track-seg.is-right-center {
        border-radius: 0 var(--_outer-r) var(--_outer-r) 0;
      }

      .track-seg.is-middle,
      .track-seg.is-center-right,
      .track-seg.is-center-left {
        border-radius: var(--_inner-r);
      }

      /* M3E Handle: 4px resting -> 2px active drag */
      .m3e-handle {
        position: absolute;
        top: 50%;
        width: 4px;
        height: var(--_handle-h);
        border-radius: 9999px;
        background: var(
          --m3e-slider-handle-color,
          var(--m3e-slider-active-color, var(--md-sys-color-primary, #b5c4ff))
        );
        transform: translate(-50%, -50%);
        transition:
          left 110ms cubic-bezier(0.2, 0, 0, 1),
          width 140ms cubic-bezier(0.2, 0, 0, 1);
        z-index: 3;
        outline: none;
      }

      .m3e-handle.is-active {
        width: 2px;
      }

      .m3e-handle:focus-visible {
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--md-sys-color-primary, #b5c4ff) 38%, transparent);
      }

      /* Stop indicators (4px) */
      .m3e-stop-dot {
        position: absolute;
        top: 50%;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        transform: translateY(-50%);
        background: var(
          --m3e-slider-handle-color,
          var(--md-sys-color-primary, #b5c4ff)
        );
        z-index: 2;
      }

      .m3e-stop-dot.is-left {
        left: 6px;
      }

      .m3e-stop-dot.is-right {
        right: 6px;
      }

      .m3e-origin-dot {
        position: absolute;
        top: 50%;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--md-sys-color-on-primary, #062e6f);
        opacity: 0.72;
        z-index: 2;
      }

      /* Discrete ticks */
      .m3e-ticks-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 2;
      }

      .m3e-tick {
        position: absolute;
        top: 50%;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
      }

      .m3e-tick.is-active {
        background: var(--md-sys-color-on-primary, #062e6f);
        opacity: 0.72;
      }

      .m3e-tick.is-inactive {
        background: var(--md-sys-color-on-secondary-container, var(--md-sys-color-primary, #b5c4ff));
        opacity: 0.55;
      }

      /* Reference marker (e.g. current sensor reading inside Plant thresholds) */
      .m3e-ref-marker {
        position: absolute;
        top: 50%;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--md-sys-color-on-surface, #e3e2e6);
        box-shadow: 0 0 0 2px var(--md-sys-color-surface, #131316);
        z-index: 3;
      }

      /* Expressive thick leading icon & optional trailing readout */
      .expressive-leading {
        position: absolute;
        left: 10px;
        top: 50%;
        transform: translateY(-50%);
        z-index: 4;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        pointer-events: auto;
        transition: color 140ms cubic-bezier(0.2, 0, 0, 1);
      }

      .expressive-leading.is-on-active {
        color: var(--m3e-slider-on-active-color, var(--md-sys-color-on-primary, #062e6f));
      }

      .expressive-leading.is-on-inactive {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .expressive-leading ha-icon {
        --mdc-icon-size: 20px;
      }

      .expressive-trailing-readout {
        position: absolute;
        right: 14px;
        top: 50%;
        transform: translateY(-50%);
        z-index: 4;
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        pointer-events: none;
        white-space: nowrap;
      }

      .expressive-trailing-readout.is-on-active {
        color: var(--m3e-slider-on-active-color, var(--md-sys-color-on-primary, #062e6f));
      }

      /* Value Indicator Overlay Bubble */
      .m3e-value-indicator {
        position: absolute;
        bottom: calc(100% + 4px);
        transform: translateX(-50%) scale(0.75);
        transform-origin: bottom center;
        min-width: 44px;
        height: 44px;
        padding: 0 12px;
        border-radius: 9999px;
        background: var(--md-sys-color-inverse-surface, #e3e2e6);
        color: var(--md-sys-color-inverse-on-surface, #1a1b20);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        font-size: 13px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        pointer-events: none;
        opacity: 0;
        z-index: 10;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.24);
        transition:
          opacity 140ms cubic-bezier(0.2, 0, 0, 1),
          transform 220ms cubic-bezier(0.05, 0.7, 0.1, 1);
      }

      .m3e-value-indicator.is-visible {
        opacity: 1;
        transform: translateX(-50%) scale(1);
      }

      /* Legacy Google Home Full-Pill Slider (explicit variant="pill") */
      .slider-pill {
        position: relative;
        height: var(--m3e-slider-height, 56px);
        width: 100%;
        border-radius: 9999px;
        background: var(--m3e-slider-track-color, var(--md-sys-color-surface-container-highest, #323236));
        overflow: hidden;
        touch-action: pan-y;
        cursor: ew-resize;
        user-select: none;
        -webkit-user-select: none;
        outline: none;
      }

      .pill-fill {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        background: var(--m3e-slider-active-color, var(--md-sys-color-secondary-container, #3f4f85));
        transition: width 120ms cubic-bezier(0.2, 0, 0, 1);
      }

      .slider-pill.is-dragging .pill-fill {
        transition: none;
      }

      .pill-content {
        position: relative;
        z-index: 1;
        height: 100%;
        padding: 0 18px 0 8px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        pointer-events: none;
      }

      .pill-leading {
        display: inline-flex;
        align-items: center;
        pointer-events: auto;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      .pill-leading ha-icon {
        --mdc-icon-size: 20px;
        margin-inline-start: 10px;
      }

      .pill-readout {
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
      }

      .slider-pill:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 2px;
      }

      @media (prefers-reduced-motion: reduce) {
        .track-seg,
        .m3e-handle,
        .m3e-value-indicator,
        .expressive-leading,
        .pill-fill {
          transition: none;
        }
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-slider': M3ESlider;
  }
}
