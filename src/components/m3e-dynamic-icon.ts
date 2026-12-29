import { LitElement, css, html, svg, PropertyValues } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import {
  DYNAMIC_ICON_CATALOG,
  detectDynamicIcon,
  isDynamicIconId,
  type DynamicIconDef,
  type DynamicIconId,
  type M3eDynamicIconConfig,
} from '../utils/dynamic-icon-paths';
import {
  applyMinSpan,
  clampHistoryDays,
  dynamicIconStats,
  type MinMaxRange,
} from '../utils/dynamic-icon-stats';

let clipUidCounter = 0;

function parseDurationSecs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const parts = raw.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts.length === 1 ? parts[0] : null;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

@customElement('m3e-dynamic-icon')
export class M3EDynamicIcon extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String, attribute: 'entity-id' }) public entityId?: string;
  @property({ attribute: false }) public entityIds?: string[];
  @property({ attribute: false }) public config?: M3eDynamicIconConfig;
  @property({ type: String }) public icon?: DynamicIconId;
  @property({ type: Number }) public level?: number;
  @property({ type: String, attribute: 'fallback-icon' }) public fallbackIcon?: string;
  @property({ type: Number }) public size = 24;

  @state() private _statsRange: MinMaxRange | null = null;

  private readonly _clipId = `m3e-di-clip-${++clipUidCounter}`;
  private _lastStatsSig = '';

  protected override updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (
      changedProps.has('hass') ||
      changedProps.has('entityId') ||
      changedProps.has('config')
    ) {
      this._syncHistoryStats();
    }
    this._syncHostDataAttrs();
  }

  private _resolveIconId(): DynamicIconId | null {
    if (this.icon && isDynamicIconId(this.icon)) return this.icon;
    if (!this.config?.enabled) return null;
    const explicit = this.config.icon;
    if (explicit && explicit !== 'auto') {
      return isDynamicIconId(explicit) ? explicit : null;
    }
    return detectDynamicIcon(this.hass, this.entityId, this.entityIds);
  }

  private _syncHistoryStats(): void {
    if (!this.config?.enabled || !this.config.auto_history || !this.entityId || !this.hass) {
      if (this._statsRange !== null) this._statsRange = null;
      this._lastStatsSig = '';
      return;
    }
    const days = clampHistoryDays(this.config.history_days);
    const sig = `${this.entityId}::${days}`;
    if (sig === this._lastStatsSig) return;
    this._lastStatsSig = sig;

    const cached = dynamicIconStats.getCachedMinMax(this.entityId, days);
    if (cached) {
      this._statsRange = cached;
      return;
    }
    const targetId = this.entityId;
    void dynamicIconStats.requestMinMax(this.hass, targetId, days).then((range) => {
      if (this.entityId === targetId && this.config?.auto_history) {
        this._statsRange = range;
      }
    });
  }

  private _resolveRange(def: DynamicIconDef, stateObj?: HassEntity): MinMaxRange {
    const cfg = this.config ?? {};
    const hasManualMin = typeof cfg.min === 'number' && Number.isFinite(cfg.min);
    const hasManualMax = typeof cfg.max === 'number' && Number.isFinite(cfg.max);

    if (cfg.auto_history && this._statsRange) {
      return applyMinSpan(this._statsRange.min, this._statsRange.max, def.minSpan);
    }

    const unit = String(stateObj?.attributes?.unit_of_measurement ?? '').trim();
    const fallbackMin = unit === '%' && def.scaleMode !== 'open' ? 0 : def.defaultMin;
    const fallbackMax = unit === '%' && def.scaleMode !== 'open' ? 100 : def.defaultMax;
    const min = hasManualMin ? (cfg.min as number) : fallbackMin;
    const max = hasManualMax ? (cfg.max as number) : fallbackMax;
    return max > min ? { min, max } : { min, max: min + Math.max(1, def.minSpan) };
  }

  private _computeLevel(iconId: DynamicIconId): number {
    if (typeof this.level === 'number' && Number.isFinite(this.level)) {
      return clamp01(this.level);
    }
    const def = DYNAMIC_ICON_CATALOG[iconId];
    const stateObj = this.entityId ? this.hass?.states?.[this.entityId] : undefined;

    // Light group (multiple entityIds or group attributes.entity_id)
    if (iconId === 'light_group') {
      const members =
        Array.isArray(this.entityIds) && this.entityIds.length > 0
          ? this.entityIds
          : Array.isArray(stateObj?.attributes?.entity_id)
            ? (stateObj!.attributes.entity_id as string[])
            : this.entityId && this.entityId.startsWith('light.')
              ? [this.entityId]
              : [];
      if (members.length > 0) {
        let sum = 0;
        for (const mid of members) {
          const st = this.hass?.states?.[mid];
          if (!st || st.state !== 'on') continue;
          const b = Number(st.attributes?.brightness);
          sum += Number.isFinite(b) ? clamp01(b / 255) : 1;
        }
        return clamp01(sum / members.length);
      }
    }

    if (!stateObj) return 0;
    const rawState = String(stateObj.state ?? '').toLowerCase();
    if (rawState === 'unavailable' || rawState === 'unknown') return 0;

    const domain = this.entityId?.split('.')[0] ?? '';
    const attrs = (stateObj.attributes ?? {}) as Record<string, unknown>;

    if (domain === 'light') {
      if (rawState !== 'on') return 0;
      const b = Number(attrs.brightness);
      return Number.isFinite(b) ? clamp01(b / 255) : 1;
    }

    if (domain === 'cover') {
      const pos = Number(attrs.current_position);
      // Cover semantics: position 100 = fully open (blinds up -> fill 0), position 0 = closed (blinds down -> fill 1)
      if (Number.isFinite(pos)) return clamp01(1 - pos / 100);
      return rawState === 'closed' ? 1 : 0;
    }

    if (domain === 'fan') {
      if (rawState !== 'on') return 0;
      const pct = Number(attrs.percentage);
      return Number.isFinite(pct) ? clamp01(pct / 100) : 1;
    }

    if (domain === 'media_player') {
      if (rawState === 'off' || rawState === 'standby' || attrs.is_volume_muted === true) return 0;
      const vol = Number(attrs.volume_level);
      return Number.isFinite(vol) ? clamp01(vol) : 0;
    }

    if (domain === 'timer') {
      if (rawState === 'idle' || rawState === 'off') return 0;
      const dur = parseDurationSecs(attrs.duration);
      let rem: number | null = null;
      if (rawState === 'active' && typeof attrs.finishes_at === 'string') {
        const endMs = Date.parse(attrs.finishes_at);
        if (Number.isFinite(endMs)) {
          rem = Math.max(0, (endMs - Date.now()) / 1000);
        }
      }
      if (rem === null) rem = parseDurationSecs(attrs.remaining);
      if (dur && dur > 0 && rem !== null) return clamp01(rem / dur);
      return rawState === 'active' ? 1 : 0;
    }

    if (domain === 'climate') {
      if (rawState === 'off') return 0;
      if (iconId === 'flame') {
        const action = String(attrs.hvac_action ?? '').toLowerCase();
        if (action === 'heating') {
          const cur = Number(attrs.current_temperature);
          const target = Number(attrs.temperature);
          if (Number.isFinite(cur) && Number.isFinite(target) && target > cur) {
            return clamp01(0.35 + ((target - cur) / 5) * 0.65);
          }
          return 1;
        }
        return action === 'idle' ? 0.15 : 0;
      }
      const curTemp = Number(attrs.current_temperature ?? attrs.temperature);
      if (Number.isFinite(curTemp)) {
        const { min, max } = this._resolveRange(def, stateObj);
        return clamp01((curTemp - min) / (max - min));
      }
      return 0;
    }

    if (domain === 'plant') {
      const m = Number(attrs.moisture ?? attrs.current_moisture ?? stateObj.state);
      if (Number.isFinite(m)) {
        const { min, max } = this._resolveRange(def, stateObj);
        return clamp01((m - min) / (max - min));
      }
      return rawState === 'ok' ? 0.75 : 0.25;
    }

    if (rawState === 'off') return 0;
    if (rawState === 'on') return 1;

    const num = Number(stateObj.state);
    if (!Number.isFinite(num)) return 0;

    // Native 0..100 percentage sensors (unless overridden by manual min/max or auto_history)
    const unit = String(attrs.unit_of_measurement ?? '').trim();
    const hasManualBounds =
      (typeof this.config?.min === 'number' && Number.isFinite(this.config.min)) ||
      (typeof this.config?.max === 'number' && Number.isFinite(this.config.max));
    if (
      (def.scaleMode === 'percent' || unit === '%') &&
      !hasManualBounds &&
      !this.config?.auto_history
    ) {
      return clamp01(num / 100);
    }

    const { min, max } = this._resolveRange(def, stateObj);
    return clamp01((num - min) / (max - min));
  }

  private _syncHostDataAttrs(): void {
    const iconId = this._resolveIconId();
    if (!iconId) {
      this.removeAttribute('data-dynamic-icon');
      this.removeAttribute('data-fill-level');
      return;
    }
    const level = this._computeLevel(iconId);
    this.setAttribute('data-dynamic-icon', iconId);
    this.setAttribute('data-fill-level', level.toFixed(2));
  }

  protected override render() {
    const iconId = this._resolveIconId();
    if (!iconId) {
      return html`
        <ha-icon
          class="fallback-icon"
          .icon=${this.fallbackIcon || 'mdi:help-circle-outline'}
          style="--mdc-icon-size:${this.size}px;"
        ></ha-icon>
      `;
    }

    const def = DYNAMIC_ICON_CATALOG[iconId];
    const level = this._computeLevel(iconId);
    const { fillBottom, fillTop } = def.bounds;
    const cavityH = Math.max(0, fillBottom - fillTop);

    let clipDefs: unknown = '';
    let baseLayer: unknown = svg`<path class="base-layer" d=${def.basePath} fill="currentColor" />`;
    let dynamicLayer: unknown = '';

    if (def.fillMode === 'vertical-up' || def.fillMode === 'vertical-down') {
      const rh = cavityH * level;
      const ry = def.fillMode === 'vertical-up' ? fillBottom - rh : fillTop;
      clipDefs = svg`
        <defs>
          <clipPath id=${this._clipId}>
            <rect class="clip-rect" x="0" y=${ry.toFixed(1)} width="960" height=${rh.toFixed(1)} />
          </clipPath>
        </defs>
      `;
      dynamicLayer = svg`<path class="fill-layer" d=${def.fillPath} fill="currentColor" clip-path="url(#${this._clipId})" />`;
    } else if (def.fillMode === 'horizontal-right' && def.horizBounds) {
      const { fillLeft, fillRight } = def.horizBounds;
      const span = Math.max(0, fillRight - fillLeft);
      const rw = span * level;
      clipDefs = svg`
        <defs>
          <clipPath id=${this._clipId}>
            <rect class="clip-rect" x=${fillLeft.toFixed(1)} y="-960" width=${rw.toFixed(1)} height="960" />
          </clipPath>
        </defs>
      `;
      dynamicLayer = svg`<path class="fill-layer" d=${def.fillPath} fill="currentColor" clip-path="url(#${this._clipId})" />`;
    } else if (def.fillMode === 'dual-group' && def.dualGroup) {
      const { frontTransform, backTransform, knockoutStroke } = def.dualGroup;
      const rh = cavityH * level;
      const ry = fillBottom - rh;
      const maskId = `m3e-di-lg-mask-${this._clipId}`;
      clipDefs = svg`
        <defs>
          <clipPath id=${this._clipId}>
            <rect class="clip-rect" x="0" y=${ry.toFixed(1)} width="960" height=${rh.toFixed(1)} />
          </clipPath>
          <mask id=${maskId} maskUnits="userSpaceOnUse" x="0" y="-960" width="960" height="960">
            <rect x="0" y="-960" width="960" height="960" fill="white" />
            <g transform=${frontTransform}>
              <path d=${def.fillPath} fill="black" stroke="black" stroke-width=${knockoutStroke} stroke-linejoin="round" />
            </g>
          </mask>
        </defs>
      `;
      baseLayer = svg`
        <g class="base-layer">
          <g mask="url(#${maskId})">
            <g transform=${backTransform}>
              <path d=${def.basePath} fill="currentColor" />
              <path class="fill-layer" d=${def.fillPath} fill="currentColor" clip-path="url(#${this._clipId})" />
            </g>
          </g>
          <g transform=${frontTransform}>
            <path d=${def.basePath} fill="currentColor" />
            <path class="fill-layer" d=${def.fillPath} fill="currentColor" clip-path="url(#${this._clipId})" />
          </g>
        </g>
      `;
      dynamicLayer = '';
    } else if (def.fillMode === 'multi-vertical-up' && def.clipRegions) {
      clipDefs = svg`
        <defs>
          <clipPath id=${this._clipId}>
            ${def.clipRegions.map((reg) => {
              const span = Math.max(0, reg.fillBottom - reg.fillTop);
              const rh = span * level;
              const ry = reg.fillBottom - rh;
              return svg`<rect class="clip-rect" x=${reg.x} y=${ry.toFixed(1)} width=${reg.width} height=${rh.toFixed(1)} />`;
            })}
          </clipPath>
        </defs>
      `;
      dynamicLayer = svg`<path class="fill-layer" d=${def.fillPath} fill="currentColor" clip-path="url(#${this._clipId})" />`;
    } else if (def.fillMode === 'bar-up' && def.barRect) {
      const { x, width, fillBottom: fb, fillTop: ft, rx } = def.barRect;
      const span = Math.max(0, fb - ft);
      const rh = span * level;
      const ry = fb - rh;
      const effRx = Math.min(rx, rh / 2);
      dynamicLayer =
        rh > 1
          ? svg`<rect class="bar-fill" x=${x} y=${ry.toFixed(1)} width=${width} height=${rh.toFixed(1)} rx=${effRx.toFixed(1)} ry=${effRx.toFixed(1)} fill="currentColor" />`
          : '';
    } else if (def.fillMode === 'stem' && def.stemLine) {
      const { x, bottomY, topY, width } = def.stemLine;
      const currentY = bottomY - (bottomY - topY) * level;
      dynamicLayer = svg`
        <line
          class="stem-bar"
          x1=${x}
          y1=${bottomY.toFixed(1)}
          x2=${x}
          y2=${currentY.toFixed(1)}
          stroke="currentColor"
          stroke-width=${width}
          stroke-linecap="round"
          style="opacity:${level > 0.005 ? 1 : 0};"
        />
      `;
    } else if (def.fillMode === 'steps' && def.steps) {
      dynamicLayer = def.steps.map((st) => {
        const active = level >= st.threshold;
        const op = active ? 1 : (st.inactiveOpacity ?? 0.22);
        return svg`<path class="step-layer" d=${st.path} fill="currentColor" style="opacity:${op};" />`;
      });
    } else if (def.fillMode === 'stages' && def.stages) {
      const chosen = def.stages.find((s) => level <= s.maxLevel) ?? def.stages[def.stages.length - 1];
      baseLayer = svg`<path class="base-layer" d=${chosen.path} fill="currentColor" />`;
    } else if (def.fillMode === 'pie' && def.pieDial) {
      const { cx, cy, r } = def.pieDial;
      if (level >= 0.995) {
        dynamicLayer = svg`<circle class="pie-wedge" cx=${cx} cy=${cy} r=${r} fill="currentColor" />`;
      } else if (level > 0.005) {
        const angleRad = level * Math.PI * 2;
        const startX = cx;
        const startY = cy - r;
        const endX = cx + r * Math.sin(angleRad);
        const endY = cy - r * Math.cos(angleRad);
        const largeArc = level > 0.5 ? 1 : 0;
        const pieD = `M ${cx} ${cy} L ${startX.toFixed(1)} ${startY.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${endX.toFixed(1)} ${endY.toFixed(1)} Z`;
        dynamicLayer = svg`<path class="pie-wedge" d=${pieD} fill="currentColor" />`;
      }
    }

    const sizeStyle = this.size !== 24 ? `width:${this.size}px;height:${this.size}px;` : '';

    const bodyContent = svg`
      ${baseLayer}
      ${def.staticFillPath
        ? svg`<path class="static-fill-layer" d=${def.staticFillPath} fill="currentColor" />`
        : ''}
      ${dynamicLayer}
    `;

    return html`
      <svg
        class="dyn-svg"
        style=${sizeStyle}
        viewBox="0 -960 960 960"
        aria-hidden="true"
      >
        ${clipDefs}
        ${def.svgTransform
          ? svg`<g class="icon-transform" transform=${def.svgTransform}>${bodyContent}</g>`
          : bodyContent}
      </svg>
    `;
  }

  static override styles = css`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--mdc-icon-size, 24px);
      height: var(--mdc-icon-size, 24px);
      line-height: 0;
      color: inherit;
      flex-shrink: 0;
    }

    .fallback-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
      color: inherit;
    }

    .dyn-svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .base-layer {
      opacity: 1;
    }

    .clip-rect,
    .bar-fill,
    .stem-bar,
    .step-layer {
      transition:
        y 320ms cubic-bezier(0.2, 0, 0, 1),
        y2 320ms cubic-bezier(0.2, 0, 0, 1),
        height 320ms cubic-bezier(0.2, 0, 0, 1),
        opacity 320ms cubic-bezier(0.2, 0, 0, 1);
    }

    @media (prefers-reduced-motion: reduce) {
      .clip-rect,
      .bar-fill,
      .stem-bar,
      .step-layer {
        transition: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-dynamic-icon': M3EDynamicIcon;
  }
}
