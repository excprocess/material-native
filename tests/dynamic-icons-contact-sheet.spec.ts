import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

let viteServer: ViteDevServer;
let baseUrl = '';

const SANDBOX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      :root {
        --md-sys-color-primary: #D0BCFF;
        --md-sys-color-on-surface: #E6E0E9;
        --md-sys-color-on-surface-variant: #CAC4D0;
        --md-sys-color-surface: #141218;
        --md-sys-color-surface-container-low: #1D1B20;
        --md-sys-color-surface-container-high: #2B2930;
        --md-sys-color-outline-variant: #49454F;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 24px;
        background: #141218;
        color: #E6E0E9;
        font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      }
      .sheet-title {
        font-size: 18px;
        font-weight: 600;
        margin: 0 0 4px;
        letter-spacing: -0.01em;
      }
      .sheet-sub {
        font-size: 12px;
        color: #CAC4D0;
        margin: 0 0 18px;
      }
      .grid-table {
        display: grid;
        grid-template-columns: 230px repeat(6, 1fr);
        gap: 6px;
        align-items: center;
      }
      .hdr {
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: #CAC4D0;
        text-align: center;
        padding: 6px 4px;
        border-bottom: 1px solid #49454F;
      }
      .hdr.left { text-align: left; }
      .row-label {
        background: #1D1B20;
        border-radius: 12px;
        padding: 10px 12px;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .row-name { font-size: 13px; font-weight: 600; color: #E6E0E9; }
      .row-sym { font-size: 10.5px; color: #CAC4D0; font-family: ui-monospace, monospace; }
      .cell {
        background: #1D1B20;
        border-radius: 12px;
        padding: 10px 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 14px;
        color: #E6E0E9;
      }
      .cell.is-accent { color: #D0BCFF; }
      .strip-title {
        font-size: 13px;
        font-weight: 600;
        color: #CAC4D0;
        margin: 22px 0 10px;
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }
      .parity-row {
        display: flex;
        gap: 14px;
        flex-wrap: wrap;
      }
      .parity-card {
        display: flex;
        align-items: center;
        gap: 14px;
        padding: 14px 18px;
        border-radius: 22px;
        min-width: 270px;
      }
      .parity-card.warm-dark {
        background: #4A3818;
        color: #FFD98A;
      }
      .parity-card.rgb-dark {
        background: #3B224C;
        color: #F2B8FF;
      }
      .parity-card.light-mode {
        background: #FEF7FF;
        color: #1D1B20;
        border: 1px solid #CAC4D0;
      }
      .parity-meta {
        display: flex;
        flex-direction: column;
        gap: 2px;
        font-size: 12px;
      }
      .parity-meta strong { font-size: 13px; }
      .light-strip {
        margin-top: 14px;
        background: #FEF7FF;
        color: #1D1B20;
        border-radius: 18px;
        padding: 14px 18px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .light-item {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 6px;
        font-size: 10px;
        color: #49454F;
      }
      .light-item m3e-dynamic-icon { color: #1D1B20; }
    </style>
  </head>
  <body>
    <div id="root"></div>
    <script type="module">
      import '/src/components/m3e-dynamic-icon.ts';
      import { DYNAMIC_ICON_CATALOG, DYNAMIC_ICON_IDS } from '/src/utils/dynamic-icon-paths.ts';
      window.__DI_CATALOG__ = DYNAMIC_ICON_CATALOG;
      window.__DI_IDS__ = DYNAMIC_ICON_IDS;
      window.__DI_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-di',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-di-contact-sheet',
        configureServer(server) {
          server.middlewares.use('/__di_sheet__', (_req, res) => {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(SANDBOX_HTML);
          });
        },
      },
    ],
  });
  await viteServer.listen();
  const addr = viteServer.httpServer?.address();
  const port = typeof addr === 'object' && addr ? addr.port : 5173;
  baseUrl = `http://127.0.0.1:${port}`;
});

test.afterAll(async () => {
  await viteServer?.close();
});

test('13 curated Material Symbols Rounded (wght 500) dynamic icons: calibration, legacy fallback, parity & contact sheet PNG', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1220, height: 1480 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.goto(`${baseUrl}/__di_sheet__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { __DI_READY__?: boolean }).__DI_READY__ === true);

  const metrics = await page.evaluate(async () => {
    const catalog = (window as any).__DI_CATALOG__;
    const ids: string[] = Array.from((window as any).__DI_IDS__);
    const root = document.getElementById('root')!;

    // Build visual contact sheet
    const title = document.createElement('h1');
    title.className = 'sheet-title';
    title.textContent = 'M3E Dynamic Icons — 13 Curated Material Symbols Rounded (weight 500)';
    const sub = document.createElement('p');
    sub.className = 'sheet-sub';
    sub.textContent = 'Each cell shows 24px (real dashboard size) + 48px (2x inspection zoom) · Dark M3 (#141218 / #1D1B20) + Color Parity + Light Mode';

    const grid = document.createElement('div');
    grid.className = 'grid-table';

    const cols = ['Icon / Symbol (wght 500)', 'Static M3', '0%', '25%', '50%', '75%', '100%'];
    cols.forEach((c, idx) => {
      const h = document.createElement('div');
      h.className = idx === 0 ? 'hdr left' : 'hdr';
      h.textContent = c;
      grid.appendChild(h);
    });

    const levels = [0, 25, 50, 75, 100];
    const makeHass = (pct: number) => ({
      language: 'en',
      themes: { darkMode: true },
      states: {
        'sensor.demo_pct': {
          entity_id: 'sensor.demo_pct',
          state: String(pct),
          attributes: { unit_of_measurement: '%' },
        },
      },
    });

    const makeIcon = (id: string, pct: number, size: number) => {
      const el = document.createElement('m3e-dynamic-icon') as any;
      el.hass = makeHass(pct);
      el.entityId = 'sensor.demo_pct';
      el.config = { enabled: true, icon: id, min: 0, max: 100 };
      el.style.setProperty('--mdc-icon-size', `${size}px`);
      return el;
    };

    const makeStaticSvg = (def: any, size: number) => {
      const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 -960 960 960');
      s.setAttribute('width', String(size));
      s.setAttribute('height', String(size));
      if (def.fillMode === 'dual-group' && def.dualGroup) {
        const el = makeIcon(def.id, 0, size);
        iconElements.push(el);
        return el;
      }
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      p.setAttribute('d', def.basePath);
      p.setAttribute('fill', 'currentColor');
      if (def.svgTransform) {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('transform', def.svgTransform);
        g.appendChild(p);
        s.appendChild(g);
      } else {
        s.appendChild(p);
      }
      return s;
    };

    const iconElements: any[] = [];
    for (const id of ids) {
      const def = catalog[id];
      const lbl = document.createElement('div');
      lbl.className = 'row-label';
      lbl.innerHTML = `<span class="row-name">${id}</span><span class="row-sym">${def.symbol}</span>`;
      grid.appendChild(lbl);

      // Static reference cell (FILL=0 official wght 500)
      const staticCell = document.createElement('div');
      staticCell.className = 'cell';
      staticCell.append(makeStaticSvg(def, 24), makeStaticSvg(def, 48));
      grid.appendChild(staticCell);

      for (const pct of levels) {
        const cell = document.createElement('div');
        cell.className = pct === 100 ? 'cell is-accent' : 'cell';
        const i24 = makeIcon(id, pct, 24);
        const i48 = makeIcon(id, pct, 48);
        iconElements.push(i24, i48);
        cell.append(i24, i48);
        grid.appendChild(cell);
      }
    }

    // Color parity strip (Warm amber & RGB active light cards + Light mode)
    const stripTitle = document.createElement('div');
    stripTitle.className = 'strip-title';
    stripTitle.textContent = 'Color & Stroke Parity (Warm Amber / RGB Active Light + Light Theme #FEF7FF)';

    const parityRow = document.createElement('div');
    parityRow.className = 'parity-row';

    const warmCard = document.createElement('div');
    warmCard.className = 'parity-card warm-dark';
    const warmStatic = makeStaticSvg(catalog.lightbulb, 24);
    const warmDyn = makeIcon('lightbulb', 65, 24);
    iconElements.push(warmDyn);
    warmCard.append(warmStatic, warmDyn);
    const warmMeta = document.createElement('div');
    warmMeta.className = 'parity-meta';
    warmMeta.innerHTML = '<strong>Lightbulb (Warm Amber · 65%)</strong><span>Left: Static M3 wght 500 · Right: Dynamic</span>';
    warmCard.appendChild(warmMeta);

    const rgbCard = document.createElement('div');
    rgbCard.className = 'parity-card rgb-dark';
    const rgbStatic = makeStaticSvg(catalog.light_group, 24);
    const rgbDyn = makeIcon('light_group', 50, 24);
    iconElements.push(rgbDyn);
    rgbCard.append(rgbStatic, rgbDyn);
    const rgbMeta = document.createElement('div');
    rgbMeta.className = 'parity-meta';
    rgbMeta.innerHTML = '<strong>Light Group (RGB · 50%)</strong><span>Overlapping twin bulbs · currentColor</span>';
    rgbCard.appendChild(rgbMeta);

    const lightCard = document.createElement('div');
    lightCard.className = 'parity-card light-mode';
    const ltStatic = makeStaticSvg(catalog.thermometer, 24);
    const ltDyn = makeIcon('thermometer', 60, 24);
    iconElements.push(ltDyn);
    lightCard.append(ltStatic, ltDyn);
    const ltMeta = document.createElement('div');
    ltMeta.className = 'parity-meta';
    ltMeta.innerHTML = '<strong>Light Mode (#FEF7FF)</strong><span>Full contrast opacity: 1 · Zero halo</span>';
    lightCard.appendChild(ltMeta);

    parityRow.append(warmCard, rgbCard, lightCard);

    // Light mode full 13-icon synthetic strip at 60%
    const lightStrip = document.createElement('div');
    lightStrip.className = 'light-strip';
    for (const id of ids) {
      const wrap = document.createElement('div');
      wrap.className = 'light-item';
      const ic = makeIcon(id, 60, 24);
      iconElements.push(ic);
      const sp = document.createElement('span');
      sp.textContent = id.replace('_', ' ');
      wrap.append(ic, sp);
      lightStrip.appendChild(wrap);
    }

    root.append(title, sub, grid, stripTitle, parityRow, lightStrip);
    await Promise.all(iconElements.map((el) => el.updateComplete));

    // Verify all 13 icons + specific invariants + removed legacy fallback
    const wrongViewBox: string[] = [];
    const fadedBase: string[] = [];
    for (const el of iconElements) {
      const svgEl = el.shadowRoot?.querySelector('svg');
      const base = el.shadowRoot?.querySelector('.base-layer');
      if (svgEl?.getAttribute('viewBox') !== '0 -960 960 960') wrongViewBox.push(el.config?.icon);
      if (!base || Number(getComputedStyle(base).opacity) < 0.99) fadedBase.push(el.config?.icon);
    }

    // Light group: overlapping dual-group with 2 fill layers, full optical height, and 0% < 50% < 100% clip height
    const lg0 = makeIcon('light_group', 0, 48);
    const lg50 = makeIcon('light_group', 50, 48);
    const lg100 = makeIcon('light_group', 100, 48);
    document.body.append(lg0, lg50, lg100);
    await Promise.all([lg0.updateComplete, lg50.updateComplete, lg100.updateComplete]);
    const lgFillLayers = lg50.shadowRoot?.querySelectorAll('.fill-layer').length ?? 0;
    const lgMaskId0 = lg0.shadowRoot?.querySelector('mask')?.getAttribute('id') ?? '';
    const lgMaskId50 = lg50.shadowRoot?.querySelector('mask')?.getAttribute('id') ?? '';
    const lgHasMask = Boolean(lgMaskId50 && lg50.shadowRoot?.querySelector(`g[mask="url(#${lgMaskId50})"]`));
    const lgMaskIdsUnique = Boolean(lgMaskId0 && lgMaskId50 && lgMaskId0 !== lgMaskId50 && /^m3e-di-lg-mask-/.test(lgMaskId50));
    const lgClipH0 = Number(lg0.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? -1);
    const lgClipH50 = Number(lg50.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? -1);
    const lgClipH100 = Number(lg100.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? -1);
    const lgBox = (lg50.shadowRoot?.querySelector('.base-layer') as SVGGraphicsElement | null)?.getBoundingClientRect();
    lg0.remove(); lg50.remove(); lg100.remove();

    // Battery: vertical orientation (rotated -90 -> rendered height > width) + horizontal-right clip growing
    const bt50 = makeIcon('battery', 50, 48);
    document.body.appendChild(bt50);
    await bt50.updateComplete;
    const battClipW50 = Number(bt50.shadowRoot?.querySelector('clipPath rect')?.getAttribute('width') ?? 0);
    const battBox = (bt50.shadowRoot?.querySelector('.icon-transform') as SVGGraphicsElement | null)?.getBoundingClientRect();
    bt50.remove();

    // Lightbulb: attached solid base (single continuous outer silhouette) + full bulb fill at 100%
    const lb100 = makeIcon('lightbulb', 100, 48);
    document.body.appendChild(lb100);
    await lb100.updateComplete;
    const lbClipH100 = Number(lb100.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? 0);
    lb100.remove();

    // Timer uses pie wedge (no hourglass)
    const tm50 = makeIcon('timer', 50, 24);
    document.body.appendChild(tm50);
    await tm50.updateComplete;
    const timerHasPie = Boolean(tm50.shadowRoot?.querySelector('.pie-wedge'));
    tm50.remove();

    // 6-icon specific invariants:
    // - thermometer: solid continuous vertical-up clipPath (no hollow gap holes inside filled zone)
    const th50 = makeIcon('thermometer', 50, 24);
    document.body.appendChild(th50);
    await th50.updateComplete;
    const thermoClipH50 = Number(th50.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? 0);
    th50.remove();

    // - water_drop: reflection subpath stripped (unchanged approved icon)
    const wdBaseHasReflection = String(catalog.water_drop.basePath).includes('M480-480.96Z');

    // - flame: inner flame subpath removed (zero M480-372.17 inner flame)
    const flameHasInner = String(catalog.flame.basePath).includes('M480-372.17');

    // - blinds: official roller_shades top-down clip height strictly grows 0% < 50% < 100% + HA cover semantics inverted (100=open->0, 0=closed->1)
    const bl0 = makeIcon('blinds', 0, 24);
    const bl50 = makeIcon('blinds', 50, 24);
    const bl100 = makeIcon('blinds', 100, 24);
    document.body.append(bl0, bl50, bl100);
    await Promise.all([bl0.updateComplete, bl50.updateComplete, bl100.updateComplete]);
    const blindsH0 = Number(bl0.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? -1);
    const blindsH50 = Number(bl50.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? -1);
    const blindsH100 = Number(bl100.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? -1);
    bl0.remove(); bl50.remove(); bl100.remove();

    const covOpen = document.createElement('m3e-dynamic-icon') as any;
    covOpen.hass = { states: { 'cover.living': { entity_id: 'cover.living', state: 'open', attributes: { current_position: 100 } } } };
    covOpen.entityId = 'cover.living';
    covOpen.config = { enabled: true, icon: 'blinds' };
    const covClosed = document.createElement('m3e-dynamic-icon') as any;
    covClosed.hass = { states: { 'cover.living': { entity_id: 'cover.living', state: 'closed', attributes: { current_position: 0 } } } };
    covClosed.entityId = 'cover.living';
    covClosed.config = { enabled: true, icon: 'blinds' };
    document.body.append(covOpen, covClosed);
    await Promise.all([covOpen.updateComplete, covClosed.updateComplete]);
    const coverOpenFill = covOpen.getAttribute('data-fill-level');
    const coverClosedFill = covClosed.getAttribute('data-fill-level');
    covOpen.remove(); covClosed.remove();

    // Legacy removed ID ('cpu') falls back cleanly to <ha-icon> without error
    const legacy = document.createElement('m3e-dynamic-icon') as any;
    legacy.hass = makeHass(50);
    legacy.entityId = 'sensor.demo_pct';
    legacy.fallbackIcon = 'mdi:cpu-64-bit';
    legacy.config = { enabled: true, icon: 'cpu' };
    document.body.appendChild(legacy);
    await legacy.updateComplete;
    const legacyFallbackIcon = legacy.shadowRoot?.querySelector('ha-icon')?.icon ?? '';
    legacy.remove();

    // Size parity check: --mdc-icon-size: 28px -> 28x28
    const sized = makeIcon('battery', 50, 28);
    document.body.appendChild(sized);
    await sized.updateComplete;
    const sizedRect = sized.getBoundingClientRect();
    sized.remove();

    return {
      count: ids.length,
      wrongViewBox,
      fadedBase,
      lgFillLayers,
      lgHasMask,
      lgMaskIdsUnique,
      lgClipH0,
      lgClipH50,
      lgClipH100,
      lgHeightPx: lgBox?.height ?? 0,
      battHeightPx: battBox?.height ?? 0,
      battWidthPx: battBox?.width ?? 0,
      lbClipH100,
      timerHasPie,
      thermoClipH50,
      wdBaseHasReflection,
      battClipW50,
      battSym: catalog.battery.symbol,
      flameHasInner,
      blindsSym: catalog.blinds.symbol,
      blindsH0,
      blindsH50,
      blindsH100,
      coverOpenFill,
      coverClosedFill,
      lightbulbSym: catalog.lightbulb.symbol,
      soilSym: catalog.soil_moisture.symbol,
      legacyFallbackIcon,
      sizedW: Math.round(sizedRect.width),
      sizedH: Math.round(sizedRect.height),
    };
  });

  const artifactsDir = path.resolve(process.cwd(), 'tests', 'artifacts');
  fs.mkdirSync(artifactsDir, { recursive: true });
  const outPath = path.join(artifactsDir, 'dynamic-icons-contact-sheet.png');
  await page.screenshot({ path: outPath, fullPage: true });
  await context.close();

  expect(metrics.count).toBe(13);
  expect(metrics.wrongViewBox).toEqual([]);
  expect(metrics.fadedBase).toEqual([]);
  expect(metrics.lgFillLayers).toBe(2);
  expect(metrics.lgHasMask).toBe(true);
  expect(metrics.lgMaskIdsUnique).toBe(true);
  expect(metrics.lgClipH0).toBe(0);
  expect(metrics.lgClipH50).toBeGreaterThan(200);
  expect(metrics.lgClipH100).toBeGreaterThan(450);
  expect(metrics.lgHeightPx).toBeGreaterThan(32);
  expect(metrics.battHeightPx).toBeGreaterThan(metrics.battWidthPx);
  expect(metrics.lbClipH100).toBeGreaterThan(450);
  expect(metrics.timerHasPie).toBe(true);
  expect(metrics.thermoClipH50).toBeGreaterThan(200);
  expect(metrics.wdBaseHasReflection).toBe(false);
  expect(metrics.lightbulbSym).toContain('mdi:lightbulb');
  expect(metrics.soilSym).toContain('nest_eco_leaf');
  expect(metrics.battSym).toContain('battery_android');
  expect(metrics.battClipW50).toBeGreaterThan(200);
  expect(metrics.flameHasInner).toBe(false);
  expect(metrics.blindsSym).toContain('roller_shades');
  expect(metrics.blindsH0).toBe(0);
  expect(metrics.blindsH50).toBeGreaterThan(0);
  expect(metrics.blindsH100).toBeGreaterThan(metrics.blindsH50);
  expect(metrics.coverOpenFill).toBe('0.00');
  expect(metrics.coverClosedFill).toBe('1.00');
  expect(metrics.legacyFallbackIcon).toBe('mdi:cpu-64-bit');
  expect(metrics.sizedW).toBe(28);
  expect(metrics.sizedH).toBe(28);
  expect(fs.existsSync(outPath)).toBe(true);
  expect(pageErrors).toEqual([]);
});
