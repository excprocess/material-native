import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';

export type QATheme = 'dark' | 'light';

export interface QAProfile {
  name: 'desktop' | 'mobile';
  width: number;
  height: number;
  hasTouch: boolean;
  safeTop: number;
}

export const PROFILES: Record<'DESKTOP' | 'MOBILE', QAProfile> = {
  DESKTOP: { name: 'desktop', width: 1280, height: 800, hasTouch: false, safeTop: 0 },
  MOBILE: { name: 'mobile', width: 390, height: 844, hasTouch: true, safeTop: 36 },
};

export interface QATile {
  label: string;
  pngBuffer: Buffer;
  anomaly?: boolean;
}

export interface QAMotionSample {
  t: number;
  phase?: 'open' | 'drag' | 'settle' | 'close' | 'drag-dismiss';
  surfaceOpacity?: number;
  contentOpacity?: number;
  contentMounted?: boolean;
  backdropOpacity?: number;
  sheetTop?: number;
  handleTop?: number;
  circleWidth?: number;
  circleHeight?: number;
  scrollY?: number;
}

export interface QAAnomaly {
  ruleId: string;
  t: number;
  message: string;
}

export interface QAMonotonicityOpts {
  expectedScrollY?: number;
  mobileSafeTop?: number;
}

/**
 * Automatic motion anomaly detector (runs on rAF / frame telemetry samples).
 */
export function checkMonotonicity(
  samples: QAMotionSample[],
  opts: QAMonotonicityOpts = {},
): QAAnomaly[] {
  const anomalies: QAAnomaly[] = [];
  let prevBackdrop: number | null = null;
  let prevDragTop: number | null = null;

  for (const s of samples) {
    // 1. Backdrop opacity reversal during close / drag-dismiss
    if ((s.phase === 'close' || s.phase === 'drag-dismiss') && typeof s.backdropOpacity === 'number') {
      if (prevBackdrop !== null && s.backdropOpacity > prevBackdrop + 0.04) {
        anomalies.push({
          ruleId: 'R2.2',
          t: s.t,
          message: `Backdrop flash: opacity rose ${prevBackdrop.toFixed(2)} -> ${s.backdropOpacity.toFixed(2)}`,
        });
      }
      prevBackdrop = s.backdropOpacity;
    } else if (s.phase !== 'close' && s.phase !== 'drag-dismiss') {
      prevBackdrop = null;
    }

    // 2. Empty box on close
    if (
      s.phase === 'close' &&
      typeof s.surfaceOpacity === 'number' &&
      s.surfaceOpacity > 0.15 &&
      ((typeof s.contentOpacity === 'number' && s.contentOpacity < 0.85) ||
        s.contentMounted === false)
    ) {
      anomalies.push({
        ruleId: 'R2.1',
        t: s.t,
        message: `Empty box on close: surfaceOp=${s.surfaceOpacity.toFixed(2)}, contentOp=${s.contentOpacity ?? 'n/a'}, mounted=${s.contentMounted}`,
      });
    }

    // 3. Sudden jump (> 18px) during continuous drag
    if (s.phase === 'drag' && typeof s.sheetTop === 'number') {
      if (prevDragTop !== null && Math.abs(s.sheetTop - prevDragTop) > 18) {
        anomalies.push({
          ruleId: 'R6.1',
          t: s.t,
          message: `Drag discontinuity: sheetTop jumped ${prevDragTop.toFixed(1)} -> ${s.sheetTop.toFixed(1)}`,
        });
      }
      prevDragTop = s.sheetTop;
    } else {
      prevDragTop = null;
    }

    // 4. Oval distortion on circular dials/rings
    if (
      typeof s.circleWidth === 'number' &&
      typeof s.circleHeight === 'number' &&
      s.circleWidth > 10 &&
      Math.abs(s.circleWidth - s.circleHeight) > 2
    ) {
      anomalies.push({
        ruleId: 'R2.3',
        t: s.t,
        message: `Oval distortion: ${s.circleWidth.toFixed(1)}x${s.circleHeight.toFixed(1)}`,
      });
    }

    // 5. Status bar invasion on mobile
    if (
      typeof opts.mobileSafeTop === 'number' &&
      opts.mobileSafeTop > 0 &&
      typeof s.handleTop === 'number' &&
      s.handleTop < opts.mobileSafeTop - 1
    ) {
      anomalies.push({
        ruleId: 'R6.1',
        t: s.t,
        message: `Status bar invasion: handleTop=${s.handleTop.toFixed(1)} < safeTop=${opts.mobileSafeTop}`,
      });
    }

    // 6. Unexpected page scroll reset
    if (
      typeof opts.expectedScrollY === 'number' &&
      typeof s.scrollY === 'number' &&
      Math.abs(s.scrollY - opts.expectedScrollY) > 2
    ) {
      anomalies.push({
        ruleId: 'R2.5',
        t: s.t,
        message: `Page scroll jump: scrollY=${s.scrollY} (expected ${opts.expectedScrollY})`,
      });
    }
  }

  return anomalies;
}

export function buildSandboxHtml(theme: QATheme, imports: string[], safeTop = 0): string {
  const tokens =
    theme === 'light'
      ? `
        --md-sys-color-primary: #1a56c4;
        --md-sys-color-on-primary: #ffffff;
        --md-sys-color-primary-container: #d8e2ff;
        --md-sys-color-on-primary-container: #001a41;
        --md-sys-color-secondary-container: #dbe2f9;
        --md-sys-color-on-secondary-container: #131b2c;
        --md-sys-color-surface: #f9f9ff;
        --md-sys-color-surface-container: #ededf4;
        --md-sys-color-surface-container-low: #f3f3fa;
        --md-sys-color-surface-container-high: #e7e8ee;
        --md-sys-color-surface-container-highest: #e2e2e9;
        --md-sys-color-on-surface: #1a1b20;
        --md-sys-color-on-surface-variant: #44474f;
        --md-sys-color-outline: #74777f;
        --md-sys-color-outline-variant: #c4c6d0;
        --md-sys-color-scrim: #000000;
        --ha-card-background: #ededf4;
        --primary-text-color: #1a1b20;
        --secondary-text-color: #44474f;
      `
      : `
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #2e4379;
        --md-sys-color-on-primary-container: #dae2ff;
        --md-sys-color-secondary-container: #384359;
        --md-sys-color-on-secondary-container: #dce2f9;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #33353b;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-outline-variant: #44474f;
        --md-sys-color-scrim: #000000;
        --ha-card-background: #1f1f24;
        --primary-text-color: #e3e2e6;
        --secondary-text-color: #c4c6d0;
      `;

  const bg = theme === 'light' ? '#eef0f6' : '#0d0e11';
  const fg = theme === 'light' ? '#1a1b20' : '#e3e2e6';
  const statusOverlay =
    safeTop > 0
      ? `<div id="qa-status-bar" style="position:fixed;top:0;left:0;right:0;height:${safeTop}px;z-index:2147483647;pointer-events:none;background:rgba(255,60,120,0.14);border-bottom:1px dashed rgba(255,60,120,0.65);display:flex;align-items:center;justify-content:space-between;padding:0 16px;font:600 12px/1 system-ui,sans-serif;color:${fg};box-sizing:border-box;"><span>19:20</span><span>5G · 94%</span></div>`
      : '';

  return `<!doctype html>
<html lang="it" style="color-scheme:${theme};">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      :root {
        ${tokens}
        --app-safe-area-inset-top: ${safeTop}px;
        --m3e-safe-top: ${safeTop}px;
      }
      html, body {
        margin: 0;
        padding: 16px;
        background: ${bg};
        color: ${fg};
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
      }
      #mount {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
    </style>
  </head>
  <body>
    ${statusOverlay}
    <div id="mount"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        class QAHaIconStub extends HTMLElement {
          static get observedAttributes() { return ['icon']; }
          connectedCallback() { this._render(); }
          attributeChangedCallback() { this._render(); }
          set icon(v) { this.setAttribute('icon', v || ''); }
          get icon() { return this.getAttribute('icon') || ''; }
          _render() {
            const raw = (this.getAttribute('icon') || '').replace(/^mdi:/, '');
            const short = raw ? raw.slice(0, 2).toUpperCase() : '•';
            this.style.display = 'inline-flex';
            this.style.alignItems = 'center';
            this.style.justifyContent = 'center';
            this.style.width = 'var(--mdc-icon-size, 20px)';
            this.style.height = 'var(--mdc-icon-size, 20px)';
            this.style.borderRadius = '6px';
            this.style.border = '1px solid currentColor';
            this.style.opacity = '0.85';
            this.style.fontSize = '9px';
            this.style.fontWeight = '700';
            this.style.lineHeight = '1';
            this.style.boxSizing = 'border-box';
            this.title = raw;
            this.textContent = short;
          }
        }
        customElements.define('ha-icon', QAHaIconStub);
      }

      if (!customElements.get('ha-form')) {
        class QAHaFormStub extends HTMLElement {
          constructor() {
            super();
            this._schema = [];
            this._data = {};
            this._computeLabel = null;
            this._computeHelper = null;
          }
          set schema(v) { this._schema = Array.isArray(v) ? v : []; this._render(); }
          get schema() { return this._schema; }
          set data(v) { this._data = v || {}; this._render(); }
          get data() { return this._data; }
          set computeLabel(fn) { this._computeLabel = fn; this._render(); }
          set computeHelper(fn) { this._computeHelper = fn; this._render(); }
          connectedCallback() { this._render(); }
          _renderItem(item) {
            if (!item) return '';
            if (item.type === 'grid' && Array.isArray(item.schema)) {
              return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;">' +
                item.schema.map((s) => this._renderItem(s)).join('') + '</div>';
            }
            if (item.type === 'expandable' && Array.isArray(item.schema)) {
              const title = item.title || item.name || 'Section';
              return '<div style="border:1px solid var(--md-sys-color-outline-variant,#44474f);border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;">' +
                '<div style="font-size:12px;font-weight:600;opacity:0.9;">' + title + '</div>' +
                item.schema.map((s) => this._renderItem(s)).join('') + '</div>';
            }
            const name = item.name || '';
            const label = (typeof this._computeLabel === 'function' ? this._computeLabel(item) : '') || item.label || name;
            const helper = typeof this._computeHelper === 'function' ? this._computeHelper(item) : '';
            const val = this._data ? this._data[name] : undefined;
            const sel = item.selector || {};
            const isBool = 'boolean' in sel || item.type === 'boolean';
            const control = isBool
              ? '<span style="display:inline-flex;align-items:center;width:34px;height:20px;border-radius:999px;padding:2px;box-sizing:border-box;background:' +
                  (val ? 'var(--md-sys-color-primary,#1a56c4)' : 'var(--md-sys-color-surface-container-highest,#33353b)') +
                  ';justify-content:' + (val ? 'flex-end' : 'flex-start') +
                  ';"><span style="width:16px;height:16px;border-radius:50%;background:var(--md-sys-color-on-primary,#fff);"></span></span>'
              : '<span style="font-size:12px;padding:4px 8px;border-radius:8px;border:1px solid var(--md-sys-color-outline-variant,#44474f);background:var(--md-sys-color-surface-container-high,#29292f);max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                  (val !== undefined && val !== '' ? String(val) : ('select' in sel ? 'Select…' : 'entity' in sel ? 'Entity…' : '—')) + '</span>';
            return '<div style="display:flex;flex-direction:column;gap:2px;padding:6px 8px;border-radius:10px;background:var(--md-sys-color-surface-container-low,#1b1b1f);">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:24px;">' +
              '<span style="font-size:12.5px;font-weight:500;line-height:1.25;">' + label + '</span>' + control + '</div>' +
              (helper ? '<div style="font-size:11px;opacity:0.72;line-height:1.25;">' + helper + '</div>' : '') +
              '</div>';
          }
          _render() {
            this.style.display = 'flex';
            this.style.flexDirection = 'column';
            this.style.gap = '6px';
            this.style.width = '100%';
            this.innerHTML = this._schema.map((item) => this._renderItem(item)).join('');
          }
        }
        customElements.define('ha-form', QAHaFormStub);
      }

      ${imports.map((imp) => `import '${imp}';`).join('\n      ')}
      window.__QA_READY__ = true;
    </script>
  </body>
</html>`;
}

export async function createQAContext(
  browser: Browser,
  profile: QAProfile,
  theme: QATheme,
  videoDir?: string,
): Promise<{ context: BrowserContext; page: Page }> {
  if (videoDir) fs.mkdirSync(videoDir, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: profile.width, height: profile.height },
    hasTouch: profile.hasTouch,
    colorScheme: theme,
    ...(videoDir
      ? {
          recordVideo: {
            dir: videoDir,
            size: { width: profile.width, height: profile.height },
          },
        }
      : {}),
  });
  const page = await context.newPage();
  return { context, page };
}

export interface MotionCaptureStep {
  label: string;
  phase: QAMotionSample['phase'];
  delayMs: number;
  measure?: () => Promise<Partial<QAMotionSample>>;
}

/**
 * Captures labeled motion frames + telemetry and flags any detected anomalies
 * directly on the resulting tile labels (`[ANOMALY +XXms]`).
 */
export async function captureMotionSequence(
  page: Page,
  steps: MotionCaptureStep[],
  opts: QAMonotonicityOpts = {},
): Promise<{ tiles: QATile[]; samples: QAMotionSample[]; anomalies: QAAnomaly[] }> {
  const tiles: QATile[] = [];
  const samples: QAMotionSample[] = [];
  const t0 = Date.now();

  for (const step of steps) {
    if (step.delayMs > 0) {
      await page.waitForTimeout(step.delayMs);
    }
    const elapsed = Date.now() - t0;
    const measured = step.measure ? await step.measure() : {};
    const sample: QAMotionSample = { t: elapsed, phase: step.phase, ...measured };
    samples.push(sample);
    const pngBuffer = await page.screenshot({ type: 'png' });
    tiles.push({ label: step.label, pngBuffer });
  }

  const anomalies = checkMonotonicity(samples, opts);
  const anomalyTimes = new Set(anomalies.map((a) => a.t));
  for (let i = 0; i < tiles.length; i++) {
    const s = samples[i];
    if (anomalyTimes.has(s.t)) {
      tiles[i].anomaly = true;
      tiles[i].label = `[ANOMALY +${s.t}ms] ${tiles[i].label}`;
    }
  }

  return { tiles, samples, anomalies };
}

/**
 * Composites PNG tiles into a labeled contact sheet using native Chromium HTML5 <canvas>
 * (zero npm image libraries required). Enforces maxWidth <= 1440px for token efficiency.
 */
export async function composeContactSheet(
  browser: Browser,
  tiles: QATile[],
  outPath: string,
  options: { cols?: number; maxWidth?: number; title?: string } = {},
): Promise<{ width: number; height: number; bytes: number }> {
  const cols = options.cols ?? (tiles.length <= 4 ? 2 : 4);
  const maxWidth = Math.min(options.maxWidth ?? 1440, 1440);
  const ctx = await browser.newContext({ viewport: { width: maxWidth, height: 900 } });
  const page = await ctx.newPage();

  const payload = tiles.map((t) => ({
    label: t.label,
    anomaly: Boolean(t.anomaly),
    dataUrl: `data:image/png;base64,${t.pngBuffer.toString('base64')}`,
  }));

  const result = await page.evaluate(
    async ({ items, colsCount, maxW, sheetTitle }) => {
      const imgs = await Promise.all(
        items.map(
          (it) =>
            new Promise<HTMLImageElement>((resolve, reject) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = reject;
              img.src = it.dataUrl;
            }),
        ),
      );
      if (imgs.length === 0) throw new Error('No tiles to compose');

      const pad = 12;
      const gap = 10;
      const headerH = sheetTitle ? 32 : 0;
      const labelH = 26;
      const rows = Math.ceil(imgs.length / colsCount);

      // Compute uniform tile dimensions preserving first tile aspect ratio
      const refW = imgs[0].naturalWidth || 640;
      const refH = imgs[0].naturalHeight || 400;
      const availW = maxW - pad * 2 - gap * (colsCount - 1);
      const tileW = Math.floor(availW / colsCount);
      const tileH = Math.round((tileW * refH) / refW);

      const canvasW = pad * 2 + colsCount * tileW + (colsCount - 1) * gap;
      const canvasH = pad * 2 + headerH + rows * (tileH + labelH) + (rows - 1) * gap;

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const c = canvas.getContext('2d')!;

      // Neutral dark slate canvas background
      c.fillStyle = '#0e1015';
      c.fillRect(0, 0, canvasW, canvasH);

      if (sheetTitle) {
        c.fillStyle = '#e3e6f0';
        c.font = '600 14px system-ui, -apple-system, sans-serif';
        c.textBaseline = 'middle';
        c.fillText(sheetTitle, pad, pad + headerH / 2 - 2);
      }

      imgs.forEach((img, idx) => {
        const col = idx % colsCount;
        const row = Math.floor(idx / colsCount);
        const x = pad + col * (tileW + gap);
        const y = pad + headerH + row * (tileH + labelH + gap);
        const meta = items[idx];

        // Label bar
        c.fillStyle = meta.anomaly ? '#8c1d18' : '#1d2029';
        c.fillRect(x, y, tileW, labelH);
        c.fillStyle = meta.anomaly ? '#ffdada' : '#e6e8f0';
        c.font = '600 12px system-ui, -apple-system, sans-serif';
        c.textBaseline = 'middle';
        c.fillText(meta.label.slice(0, 52), x + 8, y + labelH / 2);

        // Draw image scaled to fit tile box cleanly
        c.fillStyle = '#131316';
        c.fillRect(x, y + labelH, tileW, tileH);
        const scale = Math.min(tileW / img.naturalWidth, tileH / img.naturalHeight);
        const dw = Math.round(img.naturalWidth * scale);
        const dh = Math.round(img.naturalHeight * scale);
        const dx = x + Math.floor((tileW - dw) / 2);
        const dy = y + labelH + Math.floor((tileH - dh) / 2);
        c.drawImage(img, dx, dy, dw, dh);

        // 1px border
        c.strokeStyle = meta.anomaly ? '#ff5449' : '#3a3f4b';
        c.lineWidth = meta.anomaly ? 2 : 1;
        c.strokeRect(x + 0.5, y + 0.5, tileW - 1, tileH + labelH - 1);
      });

      const dataUrl = canvas.toDataURL('image/png');
      return {
        base64: dataUrl.replace(/^data:image\/png;base64,/, ''),
        width: canvasW,
        height: canvasH,
      };
    },
    { items: payload, colsCount: cols, maxW: maxWidth, sheetTitle: options.title ?? '' },
  );

  await ctx.close();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const buf = Buffer.from(result.base64, 'base64');
  fs.writeFileSync(outPath, buf);
  return { width: result.width, height: result.height, bytes: buf.length };
}
