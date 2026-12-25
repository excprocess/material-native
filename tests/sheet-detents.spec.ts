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
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-scrim: #000000;
        --app-safe-area-inset-top: 36px;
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
      window.__DETENT_READY__ = true;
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
        name: 'detent-sandbox',
        configureServer(server) {
          server.middlewares.use('/detent-sandbox.html', (_req, res) => {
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

async function dragPointer(
  page: import('@playwright/test').Page,
  x: number,
  fromY: number,
  toY: number,
  steps = 12,
  release = true,
): Promise<void> {
  await page.mouse.move(x, fromY);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const y = fromY + ((toY - fromY) * i) / steps;
    await page.mouse.move(x, y);
    await page.waitForTimeout(12);
  }
  if (release) {
    await page.mouse.up();
  }
}

test('m3e-sub-sheet: resting <-> expanded reversible detents, progressive corner morph, body scroll handoff & dismiss', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __DETENT_READY__?: boolean }).__DETENT_READY__));

  // Mount m3e-sub-sheet with a long scrollable list (24 items)
  await page.evaluate(() => {
    const mount = document.getElementById('mount')!;
    const sheet = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
    };
    sheet.id = 'test-sub';
    sheet.sheetTitle = 'Sources & Devices';
    let html = '';
    for (let i = 1; i <= 24; i++) {
      html += `<div class="row">Option ${i}</div>`;
    }
    sheet.innerHTML = html;
    const events: string[] = [];
    (window as unknown as { __subEvents: string[] }).__subEvents = events;
    sheet.addEventListener('m3e-close', () => {
      events.push('m3e-close');
      sheet.open = false;
    });
    sheet.addEventListener('m3e-sub-closed', () => {
      events.push('m3e-sub-closed');
    });
    mount.appendChild(sheet);
    sheet.open = true;
  });

  await page.waitForTimeout(450);

  // 1. Initial resting state: rounded corners >= 24px, height <= 78dvh (~658px)
  const initial = await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const sheet = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    const handle = host.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const cs = getComputedStyle(sheet);
    const rect = sheet.getBoundingClientRect();
    const hRect = handle.getBoundingClientRect();
    return {
      radius: parseFloat(cs.borderTopLeftRadius),
      height: rect.height,
      top: rect.top,
      handleX: hRect.left + hRect.width / 2,
      handleY: hRect.top + hRect.height / 2,
      detent: sheet.getAttribute('data-detent'),
    };
  });
  expect(initial.radius).toBeGreaterThanOrEqual(24);
  expect(initial.height).toBeLessThanOrEqual(Math.round(844 * 0.78) + 2);
  expect(initial.detent).toBe('resting');

  // 2. Drag handle UP -> expands to fullscreen (height ~844, top <= 1, radius 0px, handle in safe area)
  await dragPointer(page, initial.handleX, initial.handleY, 30, 12, true);
  await page.waitForTimeout(550);

  const expanded = await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const sheet = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    const handlePill = host.shadowRoot!.querySelector('.m3e-sheet-handle') as HTMLElement;
    const handleZone = host.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const cs = getComputedStyle(sheet);
    const rect = sheet.getBoundingClientRect();
    const hpRect = handlePill.getBoundingClientRect();
    const hzRect = handleZone.getBoundingClientRect();
    return {
      radius: parseFloat(cs.borderTopLeftRadius),
      height: rect.height,
      top: rect.top,
      handleTop: hpRect.top,
      handleX: hzRect.left + hzRect.width / 2,
      handleY: hzRect.top + hzRect.height / 2,
      detent: sheet.getAttribute('data-detent'),
      ariaExpanded: handleZone.getAttribute('aria-expanded'),
    };
  });
  expect(expanded.top).toBeLessThanOrEqual(1);
  expect(expanded.height).toBeGreaterThanOrEqual(840);
  expect(expanded.radius).toBe(0);
  expect(expanded.handleTop).toBeGreaterThanOrEqual(40);
  expect(expanded.detent).toBe('expanded');
  expect(expanded.ariaExpanded).toBe('true');

  // 3. Scroll list inside expanded sheet: when scrollTop > 0, dragging down on body must NOT collapse
  await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const body = host.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement;
    body.scrollTop = 180;
  });
  await dragPointer(page, 195, 360, 560, 8, true);
  await page.waitForTimeout(250);
  const afterScrolledDrag = await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const sheet = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return {
      detent: sheet.getAttribute('data-detent'),
      height: sheet.getBoundingClientRect().height,
    };
  });
  expect(afterScrolledDrag.detent).toBe('expanded');
  expect(afterScrolledDrag.height).toBeGreaterThanOrEqual(840);

  // 4. Drag handle DOWN from expanded -> verify progressive corner rounding MID-DESCENT before release
  await dragPointer(page, expanded.handleX, expanded.handleY, expanded.handleY + 95, 10, false);
  await page.waitForTimeout(40);

  const midDescent = await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const sheet = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return {
      radius: parseFloat(getComputedStyle(sheet).borderTopLeftRadius),
      height: sheet.getBoundingClientRect().height,
      active: sheet.classList.contains('is-detent-active'),
    };
  });
  expect(midDescent.active).toBe(true);
  expect(midDescent.radius).toBeGreaterThan(0);
  expect(midDescent.height).toBeLessThan(835);

  // Release -> settles back to rounded resting (does NOT close!)
  await page.mouse.up();
  await page.waitForTimeout(550);

  const collapsed = await page.evaluate(() => {
    const host = document.getElementById('test-sub') as HTMLElement & { open: boolean };
    const sheet = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    const rect = sheet.getBoundingClientRect();
    return {
      open: host.open,
      isConnected: sheet.isConnected,
      radius: parseFloat(getComputedStyle(sheet).borderTopLeftRadius),
      height: rect.height,
      detent: sheet.getAttribute('data-detent'),
    };
  });
  expect(collapsed.open).toBe(true);
  expect(collapsed.isConnected).toBe(true);
  expect(collapsed.detent).toBe('resting');
  expect(collapsed.radius).toBeGreaterThanOrEqual(24);
  expect(collapsed.height).toBeLessThanOrEqual(Math.round(844 * 0.78) + 2);

  // 5. Re-expand via handle tap (accessible toggle) and collapse via BODY drag when scrollTop === 0
  await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const body = host.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement;
    body.scrollTop = 0;
  });
  const handleCenter = await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const hz = host.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const r = hz.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(handleCenter.x, handleCenter.y);
  await page.waitForTimeout(550);
  expect(
    await page.evaluate(
      () => document.getElementById('test-sub')!.shadowRoot!.querySelector('.sheet')!.getAttribute('data-detent'),
    ),
  ).toBe('expanded');

  // Drag body down with scrollTop === 0 -> collapses to resting
  await dragPointer(page, 195, 280, 440, 10, true);
  await page.waitForTimeout(550);
  const collapsedFromBody = await page.evaluate(() => {
    const host = document.getElementById('test-sub') as HTMLElement & { open: boolean };
    const sheet = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return {
      open: host.open,
      detent: sheet.getAttribute('data-detent'),
      radius: parseFloat(getComputedStyle(sheet).borderTopLeftRadius),
    };
  });
  expect(collapsedFromBody.open).toBe(true);
  expect(collapsedFromBody.detent).toBe('resting');
  expect(collapsedFromBody.radius).toBeGreaterThanOrEqual(24);

  // 6. Second downward drag from resting -> dismisses cleanly (Two-Phase Close Lifecycle)
  const restHandle = await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const hz = host.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const r = hz.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await dragPointer(page, restHandle.x, restHandle.y, restHandle.y + 240, 10, true);
  await page.waitForTimeout(450);

  const afterDismiss = await page.evaluate(() => {
    const host = document.getElementById('test-sub') as HTMLElement & { open: boolean };
    return {
      open: host.open,
      hasSheet: Boolean(host.shadowRoot!.querySelector('.sheet')),
      events: (window as unknown as { __subEvents: string[] }).__subEvents,
    };
  });
  expect(afterDismiss.open).toBe(false);
  expect(afterDismiss.hasSheet).toBe(false);
  expect(afterDismiss.events).toEqual(['m3e-close', 'm3e-sub-closed']);

  // 7. Reopen resets cleanly to resting rounded shape
  await page.evaluate(() => {
    const host = document.getElementById('test-sub') as HTMLElement & { open: boolean };
    host.open = true;
  });
  await page.waitForTimeout(400);
  const reopened = await page.evaluate(() => {
    const host = document.getElementById('test-sub')!;
    const sheet = host.shadowRoot!.querySelector('.sheet') as HTMLElement;
    return {
      detent: sheet.getAttribute('data-detent'),
      radius: parseFloat(getComputedStyle(sheet).borderTopLeftRadius),
      height: sheet.getBoundingClientRect().height,
    };
  });
  expect(reopened.detent).toBe('resting');
  expect(reopened.radius).toBeGreaterThanOrEqual(24);
  expect(reopened.height).toBeLessThanOrEqual(Math.round(844 * 0.78) + 2);
  expect(consoleErrors).toEqual([]);
});

test('m3e-dialog: compact bottom sheet preserves resting spacing, expands & collapses reversibly, desktop untouched', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/detent-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __DETENT_READY__?: boolean }).__DETENT_READY__));

  await page.evaluate(() => {
    const mount = document.getElementById('mount')!;
    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      draggable: boolean;
    };
    dlg.id = 'test-dlg';
    dlg.draggable = true;
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="Compact Sheet"></m3e-popup-header>
      <div slot="primary">
        <div class="row">Item 1</div>
        <div class="row">Item 2</div>
        <div class="row">Item 3</div>
      </div>
    `;
    dlg.addEventListener('m3e-close', () => {
      dlg.open = false;
    });
    mount.appendChild(dlg);
    dlg.open = true;
  });

  await page.waitForTimeout(450);

  // Verify compact resting invariants (handleTopGap <= 20px, bottomDiff <= 1px, rounded)
  const compact = await page.evaluate(() => {
    const host = document.getElementById('test-dlg')!;
    const surf = host.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const pill = host.shadowRoot!.querySelector('.m3e-sheet-handle') as HTMLElement;
    const zone = host.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const sRect = surf.getBoundingClientRect();
    const pRect = pill.getBoundingClientRect();
    const zRect = zone.getBoundingClientRect();
    return {
      handleTopGap: pRect.top - sRect.top,
      bottomDiff: Math.abs(window.innerHeight - sRect.bottom),
      radius: parseFloat(getComputedStyle(surf).borderTopLeftRadius),
      height: sRect.height,
      handleX: zRect.left + zRect.width / 2,
      handleY: zRect.top + zRect.height / 2,
    };
  });
  expect(compact.handleTopGap).toBeLessThanOrEqual(20);
  expect(compact.bottomDiff).toBeLessThanOrEqual(1);
  expect(compact.radius).toBeGreaterThanOrEqual(24);
  expect(compact.height).toBeLessThan(500);

  // Drag up -> expands to fullscreen with safe-area padding & 0px corners
  await dragPointer(page, compact.handleX, compact.handleY, 30, 12, true);
  await page.waitForTimeout(550);

  const expanded = await page.evaluate(() => {
    const host = document.getElementById('test-dlg')!;
    const surf = host.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const pill = host.shadowRoot!.querySelector('.m3e-sheet-handle') as HTMLElement;
    const zone = host.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const sRect = surf.getBoundingClientRect();
    const pRect = pill.getBoundingClientRect();
    const zRect = zone.getBoundingClientRect();
    return {
      top: sRect.top,
      height: sRect.height,
      radius: parseFloat(getComputedStyle(surf).borderTopLeftRadius),
      fullHandleTop: pRect.top,
      detent: surf.getAttribute('data-detent'),
      handleX: zRect.left + zRect.width / 2,
      handleY: zRect.top + zRect.height / 2,
    };
  });
  expect(expanded.top).toBeLessThanOrEqual(1);
  expect(expanded.height).toBeGreaterThanOrEqual(840);
  expect(expanded.radius).toBe(0);
  expect(expanded.fullHandleTop).toBeGreaterThanOrEqual(40);
  expect(expanded.detent).toBe('expanded');

  // Drag down -> returns to compact resting (stays open!)
  await dragPointer(page, expanded.handleX, expanded.handleY, expanded.handleY + 260, 12, true);
  await page.waitForTimeout(550);

  const backToCompact = await page.evaluate(() => {
    const host = document.getElementById('test-dlg') as HTMLElement & { open: boolean };
    const surf = host.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const sRect = surf.getBoundingClientRect();
    return {
      open: host.open,
      detent: surf.getAttribute('data-detent'),
      radius: parseFloat(getComputedStyle(surf).borderTopLeftRadius),
      height: sRect.height,
    };
  });
  expect(backToCompact.open).toBe(true);
  expect(backToCompact.detent).toBe('resting');
  expect(backToCompact.radius).toBeGreaterThanOrEqual(24);
  expect(backToCompact.height).toBeLessThan(500);

  // Desktop viewport (> 600px): detent controller inactive, handle hidden
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(100);
  const desktopHandleDisplay = await page.evaluate(() => {
    const host = document.getElementById('test-dlg')!;
    const zone = host.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    return getComputedStyle(zone).display;
  });
  expect(desktopHandleDisplay).toBe('none');
  expect(consoleErrors).toEqual([]);
});
