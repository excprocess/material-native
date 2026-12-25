import { LitElement, css, html, nothing, svg } from 'lit';
import { customElement, property } from 'lit/decorators.js';

export type M3ECircularThickness = 'thin' | 'medium' | 'thick';

const THICKNESS_PX: Record<M3ECircularThickness, number> = {
  thin: 4,
  medium: 6,
  thick: 8,
};

@customElement('m3e-circular-progress')
export class M3ECircularProgress extends LitElement {
  @property({ type: Number }) public value = 0;
  @property({ type: Number }) public max = 100;
  @property({ type: Boolean, reflect: true }) public indeterminate = false;
  @property({ type: Number }) public size = 48;
  @property({ type: String }) public thickness: M3ECircularThickness = 'medium';
  /** Optional explicit stroke width in px (useful for large rings e.g. 148px Alarmo countdown). */
  @property({ type: Number }) public strokeWidth?: number;
  /** Optional visual gap in px between active and inactive rounded caps (default 4px, auto-scaled for large rings). */
  @property({ type: Number }) public gapPx?: number;
  /** Disable CSS transitions when driven continuously at 60fps via requestAnimationFrame. */
  @property({ type: Boolean, reflect: true }) public continuous = false;

  protected override render() {
    const size = Math.max(12, Number(this.size) || 48);
    const baseSw =
      typeof this.strokeWidth === 'number' && this.strokeWidth > 0
        ? this.strokeWidth
        : THICKNESS_PX[this.thickness] ?? THICKNESS_PX.medium;
    const sw = Math.min(baseSw, size * 0.28);
    const r = Math.max(2, (size - sw) / 2);
    const cx = size / 2;
    const cy = size / 2;
    const C = 2 * Math.PI * r;

    const maxVal = this.max > 0 ? this.max : 100;
    const p = this.indeterminate ? 0 : Math.max(0, Math.min(1, (Number(this.value) || 0) / maxVal));

    // Gap math: with stroke-linecap="round", each cap extends sw/2 beyond the centerline endpoint.
    // Total centerline arc separation = visualGap + sw at both ends of the active arc.
    const visualGap =
      typeof this.gapPx === 'number' && this.gapPx >= 0
        ? this.gapPx
        : size >= 96
          ? Math.max(4, Math.round(sw * 0.75))
          : 4;
    const gapArcLen = visualGap + sw;

    let activeArc = nothing as unknown;
    let inactiveArc = nothing as unknown;

    if (this.indeterminate) {
      const dashLen = C * 0.28;
      inactiveArc = svg`
        <circle
          class="track-arc"
          cx=${cx}
          cy=${cy}
          r=${r}
          stroke-width=${sw}
        ></circle>
      `;
      activeArc = svg`
        <circle
          class="active-arc is-indeterminate"
          cx=${cx}
          cy=${cy}
          r=${r}
          stroke-width=${sw}
          stroke-dasharray="${dashLen.toFixed(2)} ${(C - dashLen).toFixed(2)}"
        ></circle>
      `;
    } else if (p <= 0.001) {
      inactiveArc = svg`
        <circle
          class="track-arc"
          cx=${cx}
          cy=${cy}
          r=${r}
          stroke-width=${sw}
        ></circle>
      `;
    } else if (p >= 0.999) {
      activeArc = svg`
        <circle
          class="active-arc"
          cx=${cx}
          cy=${cy}
          r=${r}
          stroke-width=${sw}
        ></circle>
      `;
    } else {
      const activeStart = gapArcLen / 2;
      const activeLen = Math.max(0.01, p * C - gapArcLen);
      const inactiveStart = p * C + gapArcLen / 2;
      const inactiveLen = (1 - p) * C - gapArcLen;

      activeArc = svg`
        <circle
          class="active-arc"
          cx=${cx}
          cy=${cy}
          r=${r}
          stroke-width=${sw}
          stroke-dasharray="${activeLen.toFixed(2)} ${C.toFixed(2)}"
          stroke-dashoffset=${(-activeStart).toFixed(2)}
        ></circle>
      `;

      if (inactiveLen > 0.5) {
        inactiveArc = svg`
          <circle
            class="track-arc"
            cx=${cx}
            cy=${cy}
            r=${r}
            stroke-width=${sw}
            stroke-dasharray="${inactiveLen.toFixed(2)} ${C.toFixed(2)}"
            stroke-dashoffset=${(-inactiveStart).toFixed(2)}
          ></circle>
        `;
      }
    }

    return html`
      <div
        class="circ-root ${this.continuous ? 'is-continuous' : ''}"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax=${String(maxVal)}
        aria-valuenow=${this.indeterminate ? nothing : String(Math.round(p * maxVal))}
        style="width: var(--m3e-circular-progress-size, ${size}px); height: var(--m3e-circular-progress-size, ${size}px);"
      >
        <svg
          class="circ-svg ${this.indeterminate ? 'is-indeterminate' : ''}"
          viewBox="0 0 ${size} ${size}"
          aria-hidden="true"
        >
          ${inactiveArc}
          ${activeArc}
        </svg>
        <div class="circ-slot"><slot></slot></div>
      </div>
    `;
  }

  static override styles = css`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      vertical-align: middle;
      flex-shrink: 0;
    }

    .circ-root {
      position: relative;
      display: inline-grid;
      place-items: center;
    }

    .circ-svg {
      display: block;
      width: 100%;
      height: 100%;
      transform: rotate(-90deg);
    }

    .circ-svg.is-indeterminate {
      animation: m3e-circ-rotate 1.4s linear infinite;
    }

    .track-arc {
      fill: none;
      stroke: var(
        --m3e-circular-progress-track,
        var(--md-sys-color-secondary-container, var(--md-sys-color-surface-container-highest, #34343c))
      );
      stroke-linecap: round;
      transition:
        stroke-dasharray 260ms var(--m3e-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        stroke-dashoffset 260ms var(--m3e-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        transform 260ms var(--m3e-ease-standard, cubic-bezier(0.2, 0, 0, 1));
    }

    .active-arc {
      fill: none;
      stroke: var(--m3e-circular-progress-color, var(--md-sys-color-primary, #a8c7fa));
      stroke-linecap: round;
      transition:
        stroke-dasharray 260ms var(--m3e-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        stroke-dashoffset 260ms var(--m3e-ease-standard, cubic-bezier(0.2, 0, 0, 1)),
        transform 260ms var(--m3e-ease-standard, cubic-bezier(0.2, 0, 0, 1));
    }

    .active-arc.is-indeterminate,
    .circ-root.is-continuous .active-arc,
    .circ-root.is-continuous .track-arc {
      transition: none;
    }

    .circ-slot {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      pointer-events: none;
    }

    .circ-slot ::slotted(*) {
      pointer-events: auto;
    }

    @keyframes m3e-circ-rotate {
      from {
        transform: rotate(-90deg);
      }
      to {
        transform: rotate(270deg);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .circ-svg.is-indeterminate {
        animation: none;
      }
      .active-arc,
      .track-arc {
        transition: none;
      }
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-circular-progress': M3ECircularProgress;
  }
}
