import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';

let viteServer: ViteDevServer;
let baseUrl = '';

const SANDBOX_HTML = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-secondary: #bec6dc;
        --md-sys-color-tertiary: #debcdf;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline-variant: #44474f;
        --md-sys-color-scrim: #000000;
        --app-safe-area-inset-top: 36px;
        --m3e-safe-top: 36px;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, sans-serif;
        height: 100%;
      }
      .row {
        height: 56px;
        display: flex;
        align-items: center;
        padding: 0 16px;
        margin-bottom: 8px;
        border-radius: 16px;
        background: #29292f;
        flex: 0 0 auto;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/components/m3e-dialog.ts';
      import '/src/components/m3e-sub-sheet.ts';
      import '/src/components/m3e-popup-header.ts';
      import '/src/components/m3e-multistate-popup.ts';
      import '/src/components/m3e-option-selector.ts';
      window.__STRESS_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    root: path.resolve(process.cwd()),
    server: { port: 0, strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'detent-stress-sandbox',
        configureServer(server) {
          server.middlewares.use('/detent-stress-sandbox.html', (_req, res) => {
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

async function dispatchTouchDrag(
  page: import('@playwright/test').Page,
  opts: {
    targetSelector: 'handle' | 'body';
    hostTag: 'm3e-sub-sheet' | 'm3e-dialog' | 'm3e-multistate-popup';
    deltaY: number;
    steps?: number;
    endType?: 'touchend' | 'touchcancel';
    holdBeforeEnd?: boolean;
  },
): Promise<{ samples: Array<{ step: number; top: number; height: number; dragging: string | null }> }> {
  return page.evaluate(async (cfg) => {
    const host = document.querySelector(cfg.hostTag) as HTMLElement | null;
    if (!host) throw new Error(`Missing host ${cfg.hostTag}`);
    let root: ShadowRoot | null = host.shadowRoot;
    if (cfg.hostTag === 'm3e-multistate-popup') {
      const dlg = root?.querySelector('m3e-dialog') as HTMLElement | null;
      root = dlg?.shadowRoot ?? null;
    }
    if (!root) throw new Error('Missing shadowRoot');
    const surface = (root.querySelector('.m3e-dialog-surface') ??
      root.querySelector('.sheet')) as HTMLElement;
    const handle = root.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const body = (root.querySelector('.m3e-dialog-body') ??
      root.querySelector('.sub-sheet-body')) as HTMLElement;
    const target = cfg.targetSelector === 'handle' ? handle : body;
    const rect = target.getBoundingClientRect();
    const startX = rect.left + rect.width / 2;
    const startY =
      cfg.targetSelector === 'handle'
        ? rect.top + rect.height / 2
        : Math.min(rect.bottom - 24, rect.top + 80);

    const makeTouch = (y: number) =>
      new Touch({
        identifier: 1,
        target,
        clientX: startX,
        clientY: y,
        pageX: startX,
        pageY: y,
        screenX: startX,
        screenY: y,
        radiusX: 10,
        radiusY: 10,
        force: 1,
      });

    const t0 = makeTouch(startY);
    target.dispatchEvent(
      new TouchEvent('touchstart', {
        bubbles: true,
        composed: true,
        cancelable: true,
        touches: [t0],
        targetTouches: [t0],
        changedTouches: [t0],
      }),
    );

    const steps = cfg.steps ?? 10;
    const samples: Array<{ step: number; top: number; height: number; dragging: string | null }> = [];
    for (let i = 1; i <= steps; i++) {
      const y = startY + (cfg.deltaY * i) / steps;
      const ti = makeTouch(y);
      window.dispatchEvent(
        new TouchEvent('touchmove', {
          bubbles: true,
          composed: true,
          cancelable: true,
          touches: [ti],
          targetTouches: [ti],
          changedTouches: [ti],
        }),
      );
      await new Promise((r) => setTimeout(r, 12));
      const r = surface.getBoundingClientRect();
      samples.push({
        step: i,
        top: r.top,
        height: r.height,
        dragging: surface.getAttribute('data-dragging'),
      });
    }

    if (!cfg.holdBeforeEnd) {
      const endTouch = makeTouch(startY + cfg.deltaY);
      window.dispatchEvent(
        new TouchEvent(cfg.endType ?? 'touchend', {
          bubbles: true,
          composed: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [endTouch],
        }),
      );
    }

    return { samples };
  }, opts);
}

test('1. Dynamic content growth (Today 1 row -> 7 days 5 rows) never collapses sheet on upward drag (handle & body)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  // Mount m3e-sub-sheet with 1 row ("Today")
  await page.evaluate(() => {
    const mount = document.getElementById('mount')!;
    const sheet = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
    };
    sheet.sheetTitle = 'Activity';
    sheet.open = true;
    const list = document.createElement('div');
    list.id = 'dynamic-list';
    list.innerHTML = `<div class="row">Today event 1</div>`;
    sheet.appendChild(list);
    mount.appendChild(sheet);
  });

  await page.waitForTimeout(320);

  // Measure initial 1-row resting top
  const top1Row = await page.evaluate(() => {
    const sheet = document.querySelector('m3e-sub-sheet')!;
    return sheet.shadowRoot!.querySelector('.sheet')!.getBoundingClientRect().top;
  });

  // Switch to "7 days" -> append 4 more rows dynamically while open in resting
  await page.evaluate(() => {
    const list = document.getElementById('dynamic-list')!;
    for (let i = 2; i <= 5; i++) {
      const d = document.createElement('div');
      d.className = 'row';
      d.textContent = `7 days event ${i}`;
      list.appendChild(d);
    }
  });

  await page.waitForTimeout(160);

  const sheetTopBeforeHandle = await page.evaluate(() => {
    const sheet = document.querySelector('m3e-sub-sheet')!;
    return sheet.shadowRoot!.querySelector('.sheet')!.getBoundingClientRect().top;
  });
  expect(sheetTopBeforeHandle).toBeLessThan(top1Row - 120);

  // Drag UP from handle by 100px: top must NEVER drop below sheetTopBeforeHandle + 2
  const handleDrag = await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: -100,
    steps: 8,
  });
  for (const s of handleDrag.samples) {
    expect(s.top).toBeLessThanOrEqual(sheetTopBeforeHandle + 2);
  }

  await page.waitForTimeout(320);

  // Pull back to resting and verify body upward drag also never collapses
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: 260,
    steps: 8,
  });
  await page.waitForTimeout(320);

  const sheetTopBeforeBody = await page.evaluate(() => {
    const sheet = document.querySelector('m3e-sub-sheet')!;
    return sheet.shadowRoot!.querySelector('.sheet')!.getBoundingClientRect().top;
  });

  const bodyDrag = await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'body',
    deltaY: -100,
    steps: 8,
  });
  for (const s of bodyDrag.samples) {
    expect(s.top).toBeLessThanOrEqual(sheetTopBeforeBody + 2);
  }
});

test('2. M3E History fullscreen: header & filter chips stay pinned during 300px scroll and surface.scrollTop === 0', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const popup = document.createElement('m3e-multistate-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      open: (origin?: DOMRect | null) => void;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    const states = ['on', 'off'];
    const entries = Array.from({ length: 30 }, (_, i) => ({
      s: states[i % 2],
      lu: nowSec - (30 - i) * 1800,
    }));
    popup.hass = {
      language: 'en',
      states: {
        'binary_sensor.front_door': {
          entity_id: 'binary_sensor.front_door',
          state: 'on',
          attributes: { friendly_name: 'Front Door', device_class: 'door' },
          last_changed: new Date().toISOString(),
          last_updated: new Date().toISOString(),
        },
      },
      callWS: async () => ({ 'binary_sensor.front_door': entries }),
    };
    popup.entityId = 'binary_sensor.front_door';
    mount.appendChild(popup);
    await (popup as unknown as { updateComplete: Promise<boolean> }).updateComplete;
    popup.open(null);
  });

  await page.waitForTimeout(450);

  // Measure before scroll, after scrolling down 300px, and after scrolling back to 0
  const metrics = await page.evaluate(async () => {
    const popup = document.querySelector('m3e-multistate-popup')!;
    const dlg = popup.shadowRoot!.querySelector('m3e-dialog')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const body = dlg.shadowRoot!.querySelector('.m3e-dialog-body') as HTMLElement;
    const headerHost = popup.shadowRoot!.querySelector('m3e-popup-header') as HTMLElement;
    const header = (headerHost.shadowRoot?.querySelector('.m3e-ph-sticky-bar') ??
      dlg.shadowRoot!.querySelector('.m3e-dialog-header-slot')) as HTMLElement;
    const chips = popup.shadowRoot!.querySelector('.activity-filters') as HTMLElement;

    const snap = () => ({
      surfaceScrollTop: surface.scrollTop,
      bodyScrollTop: body.scrollTop,
      bodyScrollHeight: body.scrollHeight,
      bodyClientHeight: body.clientHeight,
      headerTop: header.getBoundingClientRect().top,
      headerBottom: header.getBoundingClientRect().bottom,
      chipsTop: chips.getBoundingClientRect().top,
      chipsBottom: chips.getBoundingClientRect().bottom,
    });

    const atStart = snap();
    body.scrollTop = 300;
    await new Promise((r) => setTimeout(r, 60));
    const at300 = snap();
    body.scrollTop = 0;
    await new Promise((r) => setTimeout(r, 60));
    const backAt0 = snap();
    return { atStart, at300, backAt0 };
  });

  for (const m of [metrics.atStart, metrics.at300, metrics.backAt0]) {
    expect(m.surfaceScrollTop).toBe(0);
    expect(m.headerTop).toBeGreaterThanOrEqual(24);
    expect(m.headerBottom).toBeLessThanOrEqual(150);
    expect(m.chipsTop).toBeGreaterThanOrEqual(m.headerBottom - 2);
  }
  expect(metrics.at300.bodyScrollTop).toBeGreaterThan(150);
  // Chips stayed pinned at the same vertical position while body scrolled 300px
  expect(Math.abs(metrics.at300.chipsTop - metrics.atStart.chipsTop)).toBeLessThanOrEqual(2);
});

test('3. Touch pull-down from fullscreen (handle & body at scrollTop=0) collapses to resting; body at scrollTop=180 does not collapse; touchcancel past threshold completes collapse', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  await page.evaluate(() => {
    const mount = document.getElementById('mount')!;
    const sheet = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
    };
    sheet.sheetTitle = 'Touch Arbitration';
    sheet.open = true;
    for (let i = 1; i <= 24; i++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.textContent = `Item ${i}`;
      sheet.appendChild(row);
    }
    mount.appendChild(sheet);
  });

  await page.waitForTimeout(320);

  // Expand to fullscreen via touch drag UP on handle
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: -220,
    steps: 8,
  });
  await page.waitForTimeout(350);

  const expandedState = await page.evaluate(() => {
    const s = document.querySelector('m3e-sub-sheet')!.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return {
      isExpanded: s.classList.contains('is-detent-expanded'),
      height: s.getBoundingClientRect().height,
    };
  });
  expect(expandedState.isExpanded).toBe(true);
  expect(expandedState.height).toBeGreaterThanOrEqual(840);

  // Case A: body scrollTop = 180 -> touch pull-down on body must NOT collapse sheet
  await page.evaluate(() => {
    const body = document.querySelector('m3e-sub-sheet')!.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement;
    body.scrollTop = 180;
  });
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'body',
    deltaY: 220,
    steps: 8,
  });
  await page.waitForTimeout(320);

  const afterScrolledPull = await page.evaluate(() => {
    const s = document.querySelector('m3e-sub-sheet')!.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return s.classList.contains('is-detent-expanded');
  });
  expect(afterScrolledPull).toBe(true);

  // Case B: body scrollTop = 0 -> touch pull-down on body collapses to resting & stays open
  await page.evaluate(() => {
    const body = document.querySelector('m3e-sub-sheet')!.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement;
    body.scrollTop = 0;
  });
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'body',
    deltaY: 220,
    steps: 8,
  });
  await page.waitForTimeout(350);

  const afterBodyCollapse = await page.evaluate(() => {
    const host = document.querySelector('m3e-sub-sheet') as HTMLElement & { open: boolean };
    const s = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return {
      open: host.open,
      isExpanded: s.classList.contains('is-detent-expanded'),
      radius: parseFloat(getComputedStyle(s).borderTopLeftRadius),
      height: s.getBoundingClientRect().height,
    };
  });
  expect(afterBodyCollapse.open).toBe(true);
  expect(afterBodyCollapse.isExpanded).toBe(false);
  expect(afterBodyCollapse.radius).toBeGreaterThanOrEqual(24);
  expect(afterBodyCollapse.height).toBeLessThanOrEqual(844 * 0.78 + 2);

  // Expand again, then test handle pull-down with touchcancel past threshold (p <= 0.75)
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: -220,
    steps: 8,
  });
  await page.waitForTimeout(350);

  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: 180,
    steps: 8,
    endType: 'touchcancel',
  });
  await page.waitForTimeout(350);

  const afterCancelCollapse = await page.evaluate(() => {
    const host = document.querySelector('m3e-sub-sheet') as HTMLElement & { open: boolean };
    const s = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return {
      open: host.open,
      isExpanded: s.classList.contains('is-detent-expanded'),
      radius: parseFloat(getComputedStyle(s).borderTopLeftRadius),
    };
  });
  expect(afterCancelCollapse.open).toBe(true);
  expect(afterCancelCollapse.isExpanded).toBe(false);
  expect(afterCancelCollapse.radius).toBeGreaterThanOrEqual(24);
});

test('4. Zero safe-area jump & deterministic cycles (resting -> expand #1 -> touch handle -> resting -> expand #2)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  await page.evaluate(() => {
    const mount = document.getElementById('mount')!;
    const sheet = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
    };
    sheet.sheetTitle = 'Deterministic Safe-Area';
    sheet.open = true;
    for (let i = 1; i <= 20; i++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.textContent = `Row ${i}`;
      sheet.appendChild(row);
    }
    mount.appendChild(sheet);
  });

  await page.waitForTimeout(320);

  // Expand #1
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: -220,
    steps: 8,
  });
  await page.waitForTimeout(360);

  const measureGeometry = () =>
    page.evaluate(() => {
      const root = document.querySelector('m3e-sub-sheet')!.shadowRoot!;
      const handle = root.querySelector('.m3e-sheet-handle') as HTMLElement;
      const header = root.querySelector('.sheet-header') as HTMLElement;
      return {
        handleTop: handle.getBoundingClientRect().top,
        headerTop: header.getBoundingClientRect().top,
      };
    });

  const expand1 = await measureGeometry();

  // Touch handle without moving (touchstart only) and measure immediately
  const onTouch = await page.evaluate(() => {
    const root = document.querySelector('m3e-sub-sheet')!.shadowRoot!;
    const zone = root.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const handle = root.querySelector('.m3e-sheet-handle') as HTMLElement;
    const header = root.querySelector('.sheet-header') as HTMLElement;
    const r = zone.getBoundingClientRect();
    const t = new Touch({
      identifier: 2,
      target: zone,
      clientX: r.left + r.width / 2,
      clientY: r.top + r.height / 2,
    });
    zone.dispatchEvent(
      new TouchEvent('touchstart', {
        bubbles: true,
        composed: true,
        cancelable: true,
        touches: [t],
        targetTouches: [t],
        changedTouches: [t],
      }),
    );
    const res = {
      handleTop: handle.getBoundingClientRect().top,
      headerTop: header.getBoundingClientRect().top,
    };
    window.dispatchEvent(
      new TouchEvent('touchcancel', {
        bubbles: true,
        composed: true,
        cancelable: true,
        touches: [],
        targetTouches: [],
        changedTouches: [t],
      }),
    );
    return res;
  });

  await page.waitForTimeout(200);

  // Pull down to resting
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: 220,
    steps: 8,
  });
  await page.waitForTimeout(360);

  // Expand #2
  await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: -220,
    steps: 8,
  });
  await page.waitForTimeout(360);

  const expand2 = await measureGeometry();

  const dTouch = Math.abs(onTouch.handleTop - expand1.handleTop);
  const dHandleCycle = Math.abs(expand2.handleTop - expand1.handleTop);
  const dHeaderCycle = Math.abs(expand2.headerTop - expand1.headerTop);
  console.log(
    `[Stress#4] expand1.handleTop=${expand1.handleTop.toFixed(2)} onTouch.handleTop=${onTouch.handleTop.toFixed(2)} expand2.handleTop=${expand2.handleTop.toFixed(2)} | expand1.headerTop=${expand1.headerTop.toFixed(2)} expand2.headerTop=${expand2.headerTop.toFixed(2)} | deltas: touch=${dTouch.toFixed(2)}px handleCycle=${dHandleCycle.toFixed(2)}px headerCycle=${dHeaderCycle.toFixed(2)}px`,
  );

  expect(dTouch).toBeLessThanOrEqual(1);
  expect(dHandleCycle).toBeLessThanOrEqual(1);
  expect(dHeaderCycle).toBeLessThanOrEqual(1);
});

test('5. 1:1 drag tracking (6 steps x 20px upward = 120px, error <= 6px, zero CSS transition during drag)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  // Enable opt-in debug hook to verify zero errors when toggled on
  await page.evaluate(() => {
    (window as unknown as { __M3E_SHEET_DEBUG__?: boolean }).__M3E_SHEET_DEBUG__ = true;
    const mount = document.getElementById('mount')!;
    const sheet = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
    };
    sheet.sheetTitle = '1:1 Tracking';
    sheet.open = true;
    for (let i = 1; i <= 6; i++) {
      const row = document.createElement('div');
      row.className = 'row';
      row.textContent = `Row ${i}`;
      sheet.appendChild(row);
    }
    mount.appendChild(sheet);
  });

  await page.waitForTimeout(320);

  const initialTop = await page.evaluate(() => {
    const s = document.querySelector('m3e-sub-sheet')!.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return s.getBoundingClientRect().top;
  });

  const dragResult = await dispatchTouchDrag(page, {
    hostTag: 'm3e-sub-sheet',
    targetSelector: 'handle',
    deltaY: -120,
    steps: 6,
    holdBeforeEnd: true,
  });

  const transitionDuration = await page.evaluate(() => {
    const s = document.querySelector('m3e-sub-sheet')!.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return getComputedStyle(s).transitionDuration;
  });

  expect(transitionDuration).toBe('0s');
  let maxErr = 0;
  for (const s of dragResult.samples) {
    expect(s.dragging).toBe('true');
    const expectedDelta = s.step * 20;
    const actualDelta = initialTop - s.top;
    const err = Math.abs(actualDelta - expectedDelta);
    if (err > maxErr) maxErr = err;
    expect(err).toBeLessThanOrEqual(6);
  }
  console.log(`[Stress#5] 1:1 tracking maxErr=${maxErr.toFixed(2)}px across 6x20px steps (limit <= 6px)`);
});

test('6. Android Companion discrepancy (portalHeight > innerHeight by +36px): 0px pre-settle vs post-settle delta on normal/flick expand & smooth 15px pull-down detach', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  // Simulate Android Companion App where window.innerHeight is 36px shorter than the fixed;inset:0 portal (844px)
  const result = await page.evaluate(async () => {
    const originalInnerH = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => originalInnerH - 36, // 808px vs 844px real portal overlay
    });

    const mount = document.getElementById('mount')!;
    const sheet = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
      updateComplete: Promise<boolean>;
    };
    sheet.sheetTitle = 'Android Portal';
    sheet.open = true;
    for (let i = 1; i <= 18; i++) {
      const r = document.createElement('div');
      r.className = 'row';
      r.textContent = `Row ${i}`;
      sheet.appendChild(r);
    }
    mount.appendChild(sheet);
    await sheet.updateComplete;
    await new Promise((r) => setTimeout(r, 260));

    const root = sheet.shadowRoot!;
    const surface = root.querySelector('.sheet') as HTMLElement;
    const zone = root.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const handle = root.querySelector('.m3e-sheet-handle') as HTMLElement;
    const header = root.querySelector('.sheet-header') as HTMLElement;

    const readGeom = () => ({
      sheetTop: surface.getBoundingClientRect().top,
      handleTop: handle.getBoundingClientRect().top,
      headerTop: header.getBoundingClientRect().top,
      detent: surface.getAttribute('data-detent'),
      isExpanded: surface.classList.contains('is-detent-expanded'),
    });

    // Fast upward flick (resting -> expanded), sampling pre-settle right before settle & post-settle 50ms after
    const r = zone.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const startY = r.top + r.height / 2;
    const mk = (y: number) => new Touch({ identifier: 9, target: zone, clientX: x, clientY: y });
    zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(startY)], targetTouches: [mk(startY)], changedTouches: [mk(startY)] }));
    for (let i = 1; i <= 4; i++) {
      const y = startY - i * 28; // fast 112px upward flick (spring travels remaining ~74px to 844px)
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(y)], targetTouches: [mk(y)], changedTouches: [mk(y)] }));
      await new Promise((res) => setTimeout(res, 8));
    }
    const endT = mk(startY - 112);
    window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [endT] }));

    // Observe rAF frames until settle to capture last pre-settle apex frame
    let preSettle = readGeom();
    const t0 = performance.now();
    while (!surface.classList.contains('is-detent-expanded') && performance.now() - t0 < 800) {
      const cur = readGeom();
      if (cur.sheetTop <= preSettle.sheetTop) preSettle = cur;
      await new Promise((res) => requestAnimationFrame(res));
    }
    await new Promise((res) => setTimeout(res, 60));
    const postSettle = readGeom();

    // Pull-down from expanded by dy = 15px -> sheetTop must move ~15px (no +36px jump!)
    const z2 = zone.getBoundingClientRect();
    const startY2 = z2.top + z2.height / 2;
    const mk2 = (y: number) => new Touch({ identifier: 10, target: zone, clientX: x, clientY: y });
    zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk2(startY2)], targetTouches: [mk2(startY2)], changedTouches: [mk2(startY2)] }));
    window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk2(startY2 + 15)], targetTouches: [mk2(startY2 + 15)], changedTouches: [mk2(startY2 + 15)] }));
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const pullDownTop = surface.getBoundingClientRect().top;
    window.dispatchEvent(new TouchEvent('touchcancel', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk2(startY2 + 15)] }));

    sheet.remove();
    return { preSettle, postSettle, pullDownTop };
  });

  const dSheet = Math.abs(result.postSettle.sheetTop - result.preSettle.sheetTop);
  const dHandle = Math.abs(result.postSettle.handleTop - result.preSettle.handleTop);
  const dHeader = Math.abs(result.postSettle.headerTop - result.preSettle.headerTop);
  console.log(
    `[Stress#6 Android] pre=${JSON.stringify(result.preSettle)} post=${JSON.stringify(result.postSettle)} | deltas: sheet=${dSheet.toFixed(2)}px handle=${dHandle.toFixed(2)}px header=${dHeader.toFixed(2)}px | pullDown15px.top=${result.pullDownTop.toFixed(2)}px`,
  );

  expect(result.preSettle.sheetTop).toBeLessThanOrEqual(1);
  expect(result.postSettle.isExpanded).toBe(true);
  expect(dSheet).toBeLessThanOrEqual(1);
  expect(dHandle).toBeLessThanOrEqual(1);
  expect(dHeader).toBeLessThanOrEqual(1);
  // First 15px pull-down moves top ~15px (between 10px and 21px — never a +36px jump to ~51px!)
  expect(result.pullDownTop).toBeGreaterThanOrEqual(6);
  expect(result.pullDownTop).toBeLessThanOrEqual(21);
});

test('7. <m3e-dialog> Calendar Event View (REPORT short body): zero 36px ceiling pre-settle, 0px header settle delta, smooth 1:1 pull-down from empty body', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  const res = await page.evaluate(async () => {
    const originalInnerH = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => originalInnerH - 36, // Android WebView innerHeight 36px shorter than real 844px portal
    });

    const mount = document.getElementById('mount')!;
    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      draggable: boolean;
      expandable: boolean;
      mobileMode: string;
      updateComplete: Promise<boolean>;
    };
    dlg.draggable = true;
    dlg.expandable = true;
    dlg.mobileMode = 'sheet';
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="REPORT" default-subtitle="Oggi · 10:00 - 11:00"></m3e-popup-header>
      <div slot="primary" style="padding: 8px 0;">
        <div class="row">Dettaglio evento breve</div>
        <div class="row">Calendario lavoro</div>
      </div>
    `;
    dlg.open = true;
    mount.appendChild(dlg);
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 280));

    const root = dlg.shadowRoot!;
    const surface = root.querySelector('.m3e-dialog-surface') as HTMLElement;
    const zone = root.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const body = root.querySelector('.m3e-dialog-body') as HTMLElement;
    const headerSlot = root.querySelector('.m3e-dialog-header-slot') as HTMLElement;

    const readGeom = () => ({
      sheetTop: surface.getBoundingClientRect().top,
      headerTop: headerSlot.getBoundingClientRect().top,
      isExpanded: surface.classList.contains('is-detent-expanded'),
    });

    // Flick UP from handle to expand to fullscreen
    const zr = zone.getBoundingClientRect();
    const x = zr.left + zr.width / 2;
    const startY = zr.top + zr.height / 2;
    const mk = (target: Element, y: number, id = 21) =>
      new Touch({ identifier: id, target, clientX: x, clientY: y });
    zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(zone, startY)], targetTouches: [mk(zone, startY)], changedTouches: [mk(zone, startY)] }));
    for (let i = 1; i <= 5; i++) {
      const y = startY - i * 44;
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(zone, y)], targetTouches: [mk(zone, y)], changedTouches: [mk(zone, y)] }));
      await new Promise((r) => setTimeout(r, 10));
    }
    window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(zone, startY - 220)] }));

    let preSettle = readGeom();
    const t0 = performance.now();
    while (!surface.classList.contains('is-detent-expanded') && performance.now() - t0 < 800) {
      const cur = readGeom();
      if (cur.sheetTop <= preSettle.sheetTop) preSettle = cur;
      await new Promise((r) => requestAnimationFrame(r));
    }
    await new Promise((r) => setTimeout(r, 60));
    const postSettle = readGeom();

    // Smooth 1:1 pull-down on short non-scrollable body (4 steps x 10px = 40px, then further to resting)
    const br = body.getBoundingClientRect();
    const bx = br.left + br.width / 2;
    const by0 = br.top + 40;
    const mkB = (y: number) => new Touch({ identifier: 22, target: body, clientX: bx, clientY: y });
    body.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mkB(by0)], targetTouches: [mkB(by0)], changedTouches: [mkB(by0)] }));
    const pullTops: number[] = [];
    for (let i = 1; i <= 4; i++) {
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mkB(by0 + i * 10)], targetTouches: [mkB(by0 + i * 10)], changedTouches: [mkB(by0 + i * 10)] }));
      await new Promise((r) => requestAnimationFrame(r));
      pullTops.push(surface.getBoundingClientRect().top);
    }
    // Pull further to 130px and release -> lands on resting, stays open
    window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mkB(by0 + 130)], targetTouches: [mkB(by0 + 130)], changedTouches: [mkB(by0 + 130)] }));
    await new Promise((r) => setTimeout(r, 10));
    window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mkB(by0 + 130)] }));
    await new Promise((r) => setTimeout(r, 500));

    const afterPull = {
      open: dlg.open,
      isExpanded: surface.classList.contains('is-detent-expanded'),
      radius: parseFloat(getComputedStyle(surface).borderTopLeftRadius),
    };

    dlg.remove();
    return { preSettle, postSettle, pullTops, afterPull };
  });

  expect(res.preSettle.sheetTop).toBeLessThanOrEqual(1);
  expect(res.postSettle.isExpanded).toBe(true);
  expect(Math.abs(res.postSettle.sheetTop - res.preSettle.sheetTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.postSettle.headerTop - res.preSettle.headerTop)).toBeLessThanOrEqual(1);
  // First step (10px) must NOT jump > 15px (deadzone subtracted cleanly)
  expect(res.pullTops[0]).toBeLessThanOrEqual(15);
  expect(res.pullTops[3]).toBeGreaterThan(res.pullTops[0]);
  expect(res.afterPull.open).toBe(true);
  expect(res.afterPull.isExpanded).toBe(false);
  expect(res.afterPull.radius).toBeGreaterThanOrEqual(24);
});

test('8. <m3e-dialog> Multi-Option Selector (Scena luci, 10 options): clean resting open, drag-up cancels option press, pull-down from handle/header-subtitle/first-option always lands on resting, 2nd drag dismisses', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      draggable: boolean;
      expandable: boolean;
      mobileMode: string;
      updateComplete: Promise<boolean>;
    };
    dlg.draggable = true;
    dlg.expandable = true;
    dlg.mobileMode = 'sheet';
    let dismissed = false;
    dlg.addEventListener('m3e-close', () => {
      dismissed = true;
      dlg.open = false;
    });

    const hdr = document.createElement('m3e-popup-header') as HTMLElement & {
      defaultTitle: string;
      defaultSubtitle: string;
    };
    hdr.slot = 'header';
    hdr.defaultTitle = 'Scena luci';
    hdr.defaultSubtitle = '32 minuti fa';

    const optSel = document.createElement('m3e-option-selector') as HTMLElement & {
      options: Array<{ value: string; label: string }>;
      selectedValue: string;
      updateComplete: Promise<boolean>;
    };
    optSel.slot = 'primary';
    optSel.options = [
      'none', 'luce naturale', 'relax', 'lettura', 'concentrazione',
      'energizzante', 'tramonto', 'maltempo', 'notte', 'festa',
    ].map((o) => ({ value: o, label: o }));
    optSel.selectedValue = 'none';

    dlg.appendChild(hdr);
    dlg.appendChild(optSel);
    dlg.open = true;
    mount.appendChild(dlg);
    await dlg.updateComplete;
    await optSel.updateComplete;
    await new Promise((r) => setTimeout(r, 320));

    const root = dlg.shadowRoot!;
    const surface = root.querySelector('.m3e-dialog-surface') as HTMLElement;
    const zone = root.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const headerSlot = root.querySelector('.m3e-dialog-header-slot') as HTMLElement;

    const openSnap = {
      height: surface.getBoundingClientRect().height,
      radius: parseFloat(getComputedStyle(surface).borderTopLeftRadius),
      isExpanded: surface.classList.contains('is-detent-expanded'),
    };

    const doTouchDrag = async (target: Element, deltaY: number, steps = 6, id = 30) => {
      const r = target.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y0 = r.top + Math.min(r.height / 2, 24);
      const mk = (y: number) => new Touch({ identifier: id, target, clientX: x, clientY: y });
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(y0)], targetTouches: [mk(y0)], changedTouches: [mk(y0)] }));
      let midTop = surface.getBoundingClientRect().top;
      for (let i = 1; i <= steps; i++) {
        const y = y0 + (deltaY * i) / steps;
        window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(y)], targetTouches: [mk(y)], changedTouches: [mk(y)] }));
        await new Promise((res2) => setTimeout(res2, 12));
        midTop = surface.getBoundingClientRect().top;
      }
      window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(y0 + deltaY)] }));
      await new Promise((res2) => setTimeout(res2, 360));
      return {
        midTop,
        open: dlg.open,
        dismissed,
        isExpanded: surface.classList.contains('is-detent-expanded'),
        radius: parseFloat(getComputedStyle(surface).borderTopLeftRadius),
        height: surface.getBoundingClientRect().height,
      };
    };

    const firstRow = optSel.shadowRoot!.querySelector('.opt-row') as HTMLElement;

    // 1. Drag UP from option list -> expands to fullscreen & zero stuck pressed state on options
    const expandRes = await doTouchDrag(firstRow, -220, 6, 31);
    const anyPressedAfterDrag = Boolean(optSel.shadowRoot!.querySelector('.is-pressed, [data-pressed]'));

    // 2. Pull down from HEADER subtitle zone (120px) -> lands on resting, never closes
    const headerPull = await doTouchDrag(headerSlot, 120, 6, 32);

    // Re-expand, then pull down with FAST FLICK (450px) from FIRST OPTION ("none", scrollTop=0) -> lands on resting, NEVER dismisses
    await doTouchDrag(zone, -220, 6, 33);
    const firstOptPull = await doTouchDrag(firstRow, 450, 6, 34);

    // 3. Second drag down from resting -> dismisses cleanly!
    const dismissRes = await doTouchDrag(zone, 280, 6, 35);

    dlg.remove();
    return { openSnap, expandRes, anyPressedAfterDrag, headerPull, firstOptPull, dismissRes };
  });

  // Opens cleanly in resting (<= 78dvh, rounded) without fullscreen flash
  expect(res.openSnap.isExpanded).toBe(false);
  expect(res.openSnap.radius).toBeGreaterThanOrEqual(24);
  expect(res.openSnap.height).toBeLessThanOrEqual(844 * 0.78 + 4);

  // Expands cleanly with zero stuck press/ripple
  expect(res.expandRes.isExpanded).toBe(true);
  expect(res.anyPressedAfterDrag).toBe(false);

  // Pull-down from header subtitle (120px) -> responds & lands on resting, stays open
  expect(res.headerPull.midTop).toBeGreaterThan(40);
  expect(res.headerPull.open).toBe(true);
  expect(res.headerPull.isExpanded).toBe(false);
  expect(res.headerPull.radius).toBeGreaterThanOrEqual(24);

  // Fast 450px pull-down from first option ("none") -> responds & lands on resting, NEVER dismisses
  expect(res.firstOptPull.midTop).toBeGreaterThan(40);
  expect(res.firstOptPull.open).toBe(true);
  expect(res.firstOptPull.isExpanded).toBe(false);
  expect(res.firstOptPull.radius).toBeGreaterThanOrEqual(24);

  // 2nd drag down from resting -> dismisses cleanly
  expect(res.dismissRes.dismissed).toBe(true);
  expect(res.dismissRes.open).toBe(false);
});

test('9. Mobile render continuity (390x844, Android portal 36px status bar): zero 36px step, zero list jump, continuous drag handle, zero ghost ripple on drag', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      draggable: boolean;
      mobileMode: 'auto' | 'fullscreen' | 'sheet';
      updateComplete: Promise<unknown>;
    };
    dlg.draggable = true;
    dlg.mobileMode = 'sheet';
    dlg.innerHTML = `<m3e-popup-header slot="header" default-title="Scena luci" default-subtitle="Soggiorno"></m3e-popup-header>`;

    const optSel = document.createElement('m3e-option-selector') as HTMLElement & {
      variant: string;
      headless: boolean;
      options: Array<{ value: string; label: string }>;
      selectedValue: string;
    };
    optSel.slot = 'primary';
    optSel.variant = 'standard';
    optSel.headless = true;
    optSel.options = ['none', 'lettura', 'relax', 'cinema', 'cena', 'notte', 'aurora', 'oceano', 'tramonto', 'festa'].map((s) => ({
      value: s,
      label: s,
    }));
    optSel.selectedValue = 'none';
    dlg.appendChild(optSel);

    mount.appendChild(dlg);
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 380));

    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const pill = dlg.shadowRoot!.querySelector('.m3e-sheet-handle') as HTMLElement;
    const rows = Array.from(optSel.shadowRoot!.querySelectorAll('.opt-row')) as HTMLElement[];
    const firstRow = rows[0];
    const secondRow = rows[1]; // "lettura"

    // A. Start vertical touch drag (-30px in 40ms) over "lettura" -> must NOT trigger .is-pressed or .m3e-ripple
    const r2 = secondRow.getBoundingClientRect();
    const rx = r2.left + r2.width / 2;
    const ry = r2.top + r2.height / 2;
    secondRow.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        composed: true,
        button: 0,
        pointerId: 51,
        pointerType: 'touch',
        clientX: rx,
        clientY: ry,
      }),
    );
    await new Promise((r) => setTimeout(r, 20));
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        composed: true,
        pointerId: 51,
        pointerType: 'touch',
        clientX: rx,
        clientY: ry - 15,
      }),
    );
    await new Promise((r) => setTimeout(r, 20));
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        composed: true,
        pointerId: 51,
        pointerType: 'touch',
        clientX: rx,
        clientY: ry - 30,
      }),
    );
    const ghostPressed = secondRow.classList.contains('is-pressed') || secondRow.hasAttribute('data-pressed');
    const ghostRipple = Boolean(secondRow.querySelector('.m3e-ripple'));
    window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, composed: true, pointerId: 51, pointerType: 'touch' }));
    await new Promise((r) => setTimeout(r, 120));

    // B. Drag up from handle to expand -> sample handle visibility & pre-settle vs post-settle geometry
    const zr = zone.getBoundingClientRect();
    const x = zr.left + zr.width / 2;
    const startY = zr.top + zr.height / 2;
    const mk = (y: number) => new Touch({ identifier: 61, target: zone, clientX: x, clientY: y });
    zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(startY)], targetTouches: [mk(startY)], changedTouches: [mk(startY)] }));

    const handleSamples: Array<{ op: string; h: number; top: number }> = [];
    const sampleHandle = () => {
      const pr = pill.getBoundingClientRect();
      handleSamples.push({
        op: getComputedStyle(pill).opacity,
        h: pr.height,
        top: pr.top,
      });
    };

    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const y = startY - (startY * i) / steps;
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(y)], targetTouches: [mk(y)], changedTouches: [mk(y)] }));
      await new Promise((r) => requestAnimationFrame(r));
      sampleHandle();
    }

    const preSettle = {
      sheetTop: surface.getBoundingClientRect().top,
      firstRowTop: firstRow.getBoundingClientRect().top,
    };

    window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(0)] }));

    // Sample handle continuously for 400ms after release/settle
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 34));
      sampleHandle();
    }

    const postSettle = {
      isExpanded: surface.classList.contains('is-detent-expanded'),
      sheetTop: surface.getBoundingClientRect().top,
      firstRowTop: firstRow.getBoundingClientRect().top,
    };

    dlg.remove();
    return { ghostPressed, ghostRipple, preSettle, postSettle, handleSamples };
  });

  // 1. Zero ghost ripple on touch drag start over option row
  expect(res.ghostPressed).toBe(false);
  expect(res.ghostRipple).toBe(false);

  // 2. Zero 36px step & zero list jump between p=0.99 pre-settle and settled expanded state
  expect(res.preSettle.sheetTop).toBeLessThanOrEqual(1);
  expect(res.postSettle.isExpanded).toBe(true);
  expect(res.postSettle.sheetTop).toBeLessThanOrEqual(1);
  expect(Math.abs(res.postSettle.firstRowTop - res.preSettle.firstRowTop)).toBeLessThanOrEqual(2);

  // 3. Drag handle continuously visible in EVERY frame (no disappear / 300ms pop-in)
  for (const h of res.handleSamples) {
    expect(h.op).toBe('1');
    expect(h.h).toBeGreaterThan(0);
    expect(h.top).toBeGreaterThanOrEqual(0);
  }
});

test('10. Mobile continuous safe-area overlap (390x844, --m3e-safe-top: 36px): zero 36px double jump in [36px -> 0px] ascent & [0px -> 60px] descent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  const res = await page.evaluate(async () => {
    document.documentElement.style.setProperty('--m3e-safe-top', '36px');
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      draggable: boolean;
      mobileMode: 'auto' | 'fullscreen' | 'sheet';
      updateComplete: Promise<unknown>;
    };
    dlg.draggable = true;
    dlg.mobileMode = 'auto';
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="REPORT" default-subtitle="Oggi · 14:00 - 15:00"></m3e-popup-header>
      <div slot="primary" style="display:flex;flex-direction:column;gap:12px;padding-bottom:16px;">
        <div class="row">Calendario: Lavoro</div>
        <div class="row">Luogo: Ufficio</div>
      </div>
    `;
    mount.appendChild(dlg);
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 380));

    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const pill = dlg.shadowRoot!.querySelector('.m3e-sheet-handle') as HTMLElement;
    const headerSlot = dlg.shadowRoot!.querySelector('.m3e-dialog-header-slot') as HTMLElement;

    const readGeom = () => ({
      sheetTop: Number(surface.getBoundingClientRect().top.toFixed(2)),
      handleTop: Number(pill.getBoundingClientRect().top.toFixed(2)),
      headerTop: Number(headerSlot.getBoundingClientRect().top.toFixed(2)),
    });

    // Ascent: drag UP in fine 6px steps through the [36px -> 0px] status bar zone
    const zr = zone.getBoundingClientRect();
    const x = zr.left + zr.width / 2;
    const startY = zr.top + zr.height / 2;
    const mk = (id: number, y: number) => new Touch({ identifier: id, target: zone, clientX: x, clientY: y });
    zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(71, startY)], targetTouches: [mk(71, startY)], changedTouches: [mk(71, startY)] }));

    // First move quickly near sheetTop = 48px, then step 6px at a time to sheetTop = 0px
    const restTop = surface.getBoundingClientRect().top;
    const fastDelta = Math.max(0, restTop - 48);
    let curY = startY - fastDelta - 6; // +6px deadzone
    window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(71, curY)], targetTouches: [mk(71, curY)], changedTouches: [mk(71, curY)] }));
    await new Promise((r) => requestAnimationFrame(r));

    const ascentSamples: Array<{ sheetTop: number; handleTop: number; headerTop: number }> = [];
    for (let i = 0; i < 10; i++) {
      curY -= 6;
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(71, curY)], targetTouches: [mk(71, curY)], changedTouches: [mk(71, curY)] }));
      await new Promise((r) => requestAnimationFrame(r));
      ascentSamples.push(readGeom());
    }

    window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(71, curY)] }));
    await new Promise((r) => setTimeout(r, 150));
    const postSettle = readGeom();

    // Descent: drag DOWN from expanded through [0px -> 12px -> 24px -> 36px -> 60px]
    const zr2 = zone.getBoundingClientRect();
    const y2 = zr2.top + zr2.height / 2;
    zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(72, y2)], targetTouches: [mk(72, y2)], changedTouches: [mk(72, y2)] }));
    const descentSamples: Array<{ sheetTop: number; handleTop: number; headerTop: number }> = [];
    for (const d of [12, 24, 36, 60]) {
      const targetY = y2 + 6 + d;
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(72, targetY)], targetTouches: [mk(72, targetY)], changedTouches: [mk(72, targetY)] }));
      await new Promise((r) => requestAnimationFrame(r));
      descentSamples.push(readGeom());
    }
    window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(72, y2 + 66)] }));

    dlg.remove();
    return { ascentSamples, postSettle, descentSamples };
  });

  console.log('[Stress#10 SafeArea]', JSON.stringify(res));

  // 1. Ascent reaches sheetTop <= 1 without stopping at 36px or jumping > 12px
  const lastAscent = res.ascentSamples[res.ascentSamples.length - 1];
  expect(lastAscent.sheetTop).toBeLessThanOrEqual(1);
  expect(res.postSettle.sheetTop).toBeLessThanOrEqual(1);
  for (let i = 1; i < res.ascentSamples.length; i++) {
    expect(Math.abs(res.ascentSamples[i].sheetTop - res.ascentSamples[i - 1].sheetTop)).toBeLessThanOrEqual(12);
  }

  // 2. Inside the status bar zone (sheetTop <= 36) AND post-settle: handle & header stay locked (0px jump!)
  const lockedHandleTop = res.postSettle.handleTop;
  const lockedHeaderTop = res.postSettle.headerTop;
  expect(lockedHandleTop).toBeGreaterThanOrEqual(36);
  for (const s of res.ascentSamples) {
    expect(s.handleTop).toBeGreaterThanOrEqual(36);
    if (s.sheetTop <= 36) {
      expect(Math.abs(s.handleTop - lockedHandleTop)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(s.headerTop - lockedHeaderTop)).toBeLessThanOrEqual(1.5);
    }
  }

  // 3. Descent: for sheetTop in [0, 36], handle stays locked >= 36; past 36px, descends 1:1
  for (const s of res.descentSamples) {
    expect(s.handleTop).toBeGreaterThanOrEqual(36);
    if (s.sheetTop <= 36) {
      expect(Math.abs(s.handleTop - lockedHandleTop)).toBeLessThanOrEqual(1.5);
    }
  }
  const at60 = res.descentSamples[res.descentSamples.length - 1];
  expect(at60.sheetTop).toBeGreaterThanOrEqual(55);
  expect(at60.handleTop).toBeGreaterThan(lockedHandleTop + 18);
});

test('11. Mobile swipe-to-dismiss (390x844, REPORT): monotonic backdrop fade with zero dark flash on release', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-stress-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __STRESS_READY__?: boolean }).__STRESS_READY__));

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      draggable: boolean;
      mobileMode: 'auto' | 'fullscreen' | 'sheet';
      updateComplete: Promise<unknown>;
    };
    dlg.draggable = true;
    dlg.mobileMode = 'auto';
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="REPORT" default-subtitle="Oggi · 14:00 - 15:00"></m3e-popup-header>
      <div slot="primary" style="display:flex;flex-direction:column;gap:12px;padding-bottom:16px;">
        <div class="row">Calendario: Lavoro</div>
        <div class="row">Luogo: Ufficio</div>
      </div>
    `;
    mount.appendChild(dlg);
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 380));

    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const backdrop = dlg.shadowRoot!.querySelector('.m3e-dialog-backdrop') as HTMLElement;
    const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const restH = surface.getBoundingClientRect().height;
    const zr = zone.getBoundingClientRect();
    const x = zr.left + zr.width / 2;
    const startY = zr.top + zr.height / 2;
    const mk = (y: number) => new Touch({ identifier: 81, target: zone, clientX: x, clientY: y });

    zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(startY)], targetTouches: [mk(startY)], changedTouches: [mk(startY)] }));
    // Drag slowly downward until backdrop opacity <= 0.15
    const dragDist = Math.round(restH * 0.80) + 10;
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const y = startY + (dragDist * i) / steps;
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(y)], targetTouches: [mk(y)], changedTouches: [mk(y)] }));
      await new Promise((r) => setTimeout(r, 14));
    }
    await new Promise((r) => requestAnimationFrame(r));

    const opacityAtRelease = parseFloat(getComputedStyle(backdrop).opacity);
    window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(startY + dragDist)] }));

    // Sample backdrop opacity every ~16ms for 250ms post-release
    const postReleaseOpacities: number[] = [];
    for (let i = 0; i < 16; i++) {
      await new Promise((r) => setTimeout(r, 16));
      const b = dlg.shadowRoot?.querySelector('.m3e-dialog-backdrop') as HTMLElement | null;
      if (!b || !b.isConnected) {
        postReleaseOpacities.push(0);
      } else {
        postReleaseOpacities.push(parseFloat(getComputedStyle(b).opacity));
      }
    }

    const nativeOpenAfter = Boolean(dlg.shadowRoot?.querySelector('dialog.m3e-dialog[open]'));
    const backdropConnectedAfter = Boolean(dlg.shadowRoot?.querySelector('.m3e-dialog-backdrop'));
    dlg.remove();

    return {
      opacityAtRelease,
      maxOpacityPostRelease: Math.max(...postReleaseOpacities),
      postReleaseOpacities,
      nativeOpenAfter,
      backdropConnectedAfter,
    };
  });

  console.log('[Stress#11 AntiFlash]', JSON.stringify(res));
  expect(res.opacityAtRelease).toBeLessThanOrEqual(0.15);
  expect(res.maxOpacityPostRelease).toBeLessThanOrEqual(res.opacityAtRelease + 0.02);
  expect(res.nativeOpenAfter).toBe(false);
  expect(res.backdropConnectedAfter).toBe(false);
});
