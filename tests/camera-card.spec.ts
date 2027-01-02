import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';

let viteServer: ViteDevServer;
let baseUrl = '';

// Clean inline SVG camera scene (data URI) for crisp deterministic snapshot & preview rendering
const SAMPLE_CAM_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="65%" stop-color="#334155"/>
          <stop offset="100%" stop-color="#1f2937"/>
        </linearGradient>
      </defs>
      <rect width="640" height="360" fill="url(#sky)"/>
      <rect x="0" y="230" width="640" height="130" fill="#273142"/>
      <polygon points="220,230 420,230 520,360 120,360" fill="#3b485e"/>
      <rect x="60" y="100" width="160" height="130" rx="6" fill="#2b3648"/>
      <rect x="105" y="135" width="70" height="95" rx="4" fill="#475569"/>
      <circle cx="490" cy="175" r="42" fill="#234e44"/>
      <circle cx="535" cy="195" r="34" fill="#1d4038"/>
      <rect x="486" y="205" width="8" height="32" fill="#4b3a2e"/>
    </svg>`,
  );

const SANDBOX_HTML = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #38497e;
        --md-sys-color-on-primary-container: #dbe1ff;
        --md-sys-color-secondary: #bec6dc;
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-on-secondary-container: #d7e3f7;
        --md-sys-color-tertiary: #debcdf;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-scrim: #000000;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container-lowest: #0e0e11;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      .light-theme {
        --md-sys-color-primary: #3b5ba9;
        --md-sys-color-on-primary: #ffffff;
        --md-sys-color-primary-container: #dae2ff;
        --md-sys-color-on-primary-container: #001848;
        --md-sys-color-secondary: #585e71;
        --md-sys-color-secondary-container: #dce2f9;
        --md-sys-color-on-secondary-container: #151b2c;
        --md-sys-color-tertiary: #735572;
        --md-sys-color-error: #ba1a1a;
        --md-sys-color-error-container: #ffdad6;
        --md-sys-color-on-error-container: #410002;
        --md-sys-color-outline: #757780;
        --md-sys-color-scrim: #000000;
        --md-sys-color-surface: #faf8ff;
        --md-sys-color-surface-container-lowest: #ffffff;
        --md-sys-color-surface-container-low: #f3f3fa;
        --md-sys-color-surface-container: #ededf4;
        --md-sys-color-surface-container-high: #e7e7ee;
        --md-sys-color-on-surface: #1a1b20;
        --md-sys-color-on-surface-variant: #44464f;
      }
      body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { max-width: 420px; margin: 0 auto; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      if (!customElements.get('ha-camera-stream')) {
        class StubHaCameraStream extends HTMLElement {
          connectedCallback() {
            this.style.display = 'block';
            this.style.width = '100%';
            this.style.height = '100%';
          }
        }
        customElements.define('ha-camera-stream', StubHaCameraStream);
      }
      import '/src/cards/m3e-camera-card.ts';
      import '/src/editors/m3e-camera-card-editor.ts';
      import '/src/cards/m3e-status-card.ts';
      window.__CAM_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-camera',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-camera-sandbox',
        configureServer(server) {
          server.middlewares.use('/__camera_test__', (_req, res) => {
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

for (const vp of [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]) {
  test(`m3e-camera-card (${vp.name} ${vp.width}x${vp.height}): card states, shared popup, 3 viewport states, timeline filter/pill, editor`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${baseUrl}/__camera_test__`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => (window as unknown as { __CAM_READY__?: boolean }).__CAM_READY__ === true,
    );

    const res = await page.evaluate(async (sampleImg) => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';

      const now = Date.now();
      const isoAgo = (mins: number) => new Date(now - mins * 60000).toISOString();

      const makeHass = (camState = 'idle'): any => ({
        language: 'it',
        themes: { darkMode: true },
        entities: {
          'camera.ingresso': { entity_id: 'camera.ingresso', device_id: 'dev-cam-1' },
          'binary_sensor.ingresso_motion': { entity_id: 'binary_sensor.ingresso_motion', device_id: 'dev-cam-1' },
          'binary_sensor.ingresso_person': { entity_id: 'binary_sensor.ingresso_person', device_id: 'dev-cam-1' },
          'binary_sensor.ingresso_vehicle': { entity_id: 'binary_sensor.ingresso_vehicle', device_id: 'dev-cam-1' },
        },
        states: {
          'camera.ingresso': {
            entity_id: 'camera.ingresso',
            state: camState,
            last_updated: isoAgo(5),
            attributes: { friendly_name: 'Ingresso', entity_picture: sampleImg },
          },
          'binary_sensor.ingresso_motion': {
            entity_id: 'binary_sensor.ingresso_motion',
            state: 'off',
            attributes: { friendly_name: 'Movimento Ingresso', device_class: 'motion' },
          },
          'binary_sensor.ingresso_person': {
            entity_id: 'binary_sensor.ingresso_person',
            state: 'off',
            attributes: { friendly_name: 'Persona Ingresso', device_class: 'occupancy' },
          },
          'binary_sensor.ingresso_vehicle': {
            entity_id: 'binary_sensor.ingresso_vehicle',
            state: 'off',
            attributes: { friendly_name: 'Veicolo Ingresso' },
          },
        },
        callApi: async () => [
          [
            { entity_id: 'camera.ingresso', state: 'idle', last_changed: isoAgo(180) },
            { entity_id: 'camera.ingresso', state: 'recording', last_changed: isoAgo(40) },
            { entity_id: 'camera.ingresso', state: 'idle', last_changed: isoAgo(30) },
          ],
          [
            { entity_id: 'binary_sensor.ingresso_person', state: 'on', last_changed: isoAgo(38) },
            { entity_id: 'binary_sensor.ingresso_person', state: 'off', last_changed: isoAgo(35) },
          ],
          [
            { entity_id: 'binary_sensor.ingresso_motion', state: 'on', last_changed: isoAgo(15) },
            { entity_id: 'binary_sensor.ingresso_motion', state: 'off', last_changed: isoAgo(12) },
          ],
        ],
      });

      // 1. Dashboard Card checks
      const card = document.createElement('m3e-camera-card') as any;
      card.setConfig({ type: 'custom:m3e-camera-card', entity: 'camera.ingresso' });
      card.hass = makeHass('idle');
      mount.appendChild(card);
      await card.updateComplete;

      const stage = card.shadowRoot!.querySelector('.media-stage') as HTMLElement;
      const stageRect = stage.getBoundingClientRect();
      const aspectRatioActual = stageRect.width / Math.max(1, stageRect.height);
      const hasDemoSimula = (card.shadowRoot!.textContent ?? '').includes('Simula Live');
      const staleHasSpinner = Boolean(card.shadowRoot!.querySelector('.stale-spinner'));

      card.hass = makeHass('streaming');
      await card.updateComplete;
      const liveHasDot = Boolean(card.shadowRoot!.querySelector('.live-dot'));

      card.hass = makeHass('unavailable');
      await card.updateComplete;
      const unavailHasIcon = Boolean(card.shadowRoot!.querySelector('.media-unavail'));

      // Restore idle & open popup via expand button
      card.hass = makeHass('idle');
      await card.updateComplete;
      (card.shadowRoot!.querySelector('.expand-btn') as HTMLButtonElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 380));

      const popup = card.shadowRoot!.querySelector('m3e-camera-popup') as any;
      const psr = popup.shadowRoot!;
      const hdr = psr.querySelector('m3e-popup-header') as HTMLElement;
      const hdrTop = Math.round(hdr.getBoundingClientRect().top);
      const closeBtn = hdr.shadowRoot?.querySelector('button.close-btn, button') as HTMLElement | null;
      const closeRect = closeBtn?.getBoundingClientRect();
      const hdrRect = hdr.getBoundingClientRect();
      const closeLeftInset = closeRect ? Math.round(closeRect.left - hdrRect.left) : -1;

      // Live state check
      const liveBadgeVisible = Boolean(psr.querySelector('.cam-live-badge'));

      // State B: Loading (M3E circular progress inside contrast pill)
      popup.streamState = 'loading';
      await popup.updateComplete;
      const loadingHasPetal = Boolean(psr.querySelector('.cam-loading-pill m3e-circular-progress'));

      // State C: Unavailable -> Retry transitions back
      popup.streamState = 'unavailable';
      await popup.updateComplete;
      const retryBtn = psr.querySelector('.cam-retry-btn') as HTMLButtonElement | null;
      const unavailHasRetry = Boolean(retryBtn);
      retryBtn?.click();
      await popup.updateComplete;
      const streamStateAfterRetry = popup.streamState;

      // Timeline checks: continuous vertical line, X-axis alignment, zero black box, m3e-collapsible expansion
      const tlRows = Array.from(psr.querySelectorAll('.cam-tl-row')) as HTMLButtonElement[];
      const allRowsBefore = tlRows.length;
      const firstRow = tlRows[0];
      const railBgBefore = getComputedStyle(firstRow.querySelector('.cam-tl-rail')!).backgroundColor;
      const firstHasTopLine = Boolean(firstRow.querySelector('.cam-tl-line.is-top'));
      const lastHasBottomLine = Boolean(tlRows[tlRows.length - 1].querySelector('.cam-tl-line.is-bottom'));

      const measureLineGapsAndAxis = () => {
        const nodes = tlRows.map((r) => r.querySelector('.cam-tl-node')!.getBoundingClientRect());
        const baseCx = nodes[0].left + nodes[0].width / 2;
        const maxAxisDrift = Math.max(
          ...nodes.map((n) => Math.abs(n.left + n.width / 2 - baseCx)),
        );
        let maxLineGap = 0;
        for (let i = 0; i < tlRows.length - 1; i++) {
          const bot = tlRows[i].querySelector('.cam-tl-line.is-bottom')!.getBoundingClientRect();
          const top = tlRows[i + 1].querySelector('.cam-tl-line.is-top')!.getBoundingClientRect();
          maxLineGap = Math.max(maxLineGap, Math.abs(top.top - bot.bottom));
        }
        return { maxAxisDrift, maxLineGap };
      };
      const beforeMetrics = measureLineGapsAndAxis();

      firstRow.click();
      await popup.updateComplete;
      await new Promise((r) => setTimeout(r, 320));
      const railBgAfter = getComputedStyle(firstRow.querySelector('.cam-tl-rail')!).backgroundColor;
      const expandedCollapsible = Boolean(firstRow.querySelector('.m3e-collapsible.is-open'));
      const selectedNodeHasClass = Boolean(firstRow.querySelector('.cam-tl-node.is-selected'));
      const afterMetrics = measureLineGapsAndAxis();

      // Filter: Solo rilevamenti removes idle/camera states
      const detBtn = psr.querySelector('button[aria-label="Solo rilevamenti"]') as HTMLButtonElement;
      detBtn.click();
      await popup.updateComplete;
      const detRowsAfter = psr.querySelectorAll('.cam-tl-row').length;
      const hdrTopAfterTimeline = Math.round(hdr.getBoundingClientRect().top);

      // Single-column collapse when showTimeline = false
      popup.showTimeline = false;
      await popup.updateComplete;
      const collapsedArchetype = (psr.querySelector('m3e-dialog') as any)?.archetype;

      // Editor checks
      const editor = document.createElement('m3e-camera-card-editor') as any;
      editor.hass = makeHass('idle');
      editor.setConfig({ type: 'custom:m3e-camera-card', entity: 'camera.ingresso' });
      mount.appendChild(editor);
      await editor.updateComplete;
      const editorHasHeader = Boolean(editor.shadowRoot!.querySelector('m3e-popup-header-editor'));
      const editorHasOptional = Boolean(editor.shadowRoot!.querySelector('m3e-optional-settings-editor'));

      card.remove();
      editor.remove();

      return {
        aspectRatioActual,
        hasDemoSimula,
        staleHasSpinner,
        liveHasDot,
        unavailHasIcon,
        hdrTop,
        hdrTopAfterTimeline,
        closeW: Math.round(closeRect?.width ?? 0),
        closeH: Math.round(closeRect?.height ?? 0),
        closeLeftInset,
        liveBadgeVisible,
        loadingHasPetal,
        unavailHasRetry,
        streamStateAfterRetry,
        allRowsBefore,
        railBgBefore,
        railBgAfter,
        firstHasTopLine,
        lastHasBottomLine,
        beforeAxisDrift: beforeMetrics.maxAxisDrift,
        beforeLineGap: beforeMetrics.maxLineGap,
        afterAxisDrift: afterMetrics.maxAxisDrift,
        afterLineGap: afterMetrics.maxLineGap,
        expandedCollapsible,
        selectedNodeHasClass,
        detRowsAfter,
        collapsedArchetype,
        editorHasHeader,
        editorHasOptional,
      };
    }, SAMPLE_CAM_SVG);

    expect(res.aspectRatioActual).toBeGreaterThan(1.25);
    expect(res.aspectRatioActual).toBeLessThan(1.42);
    expect(res.hasDemoSimula).toBe(false);
    expect(res.staleHasSpinner).toBe(false);
    expect(res.liveHasDot).toBe(true);
    expect(res.unavailHasIcon).toBe(true);

    expect(res.hdrTop).toBeGreaterThanOrEqual(0);
    expect(res.hdrTopAfterTimeline).toBe(res.hdrTop);
    expect(res.closeW).toBe(40);
    expect(res.closeH).toBe(40);
    expect(res.liveBadgeVisible).toBe(true);
    expect(res.loadingHasPetal).toBe(true);
    expect(res.unavailHasRetry).toBe(true);
    expect(res.streamStateAfterRetry).toBe('auto');

    expect(res.allRowsBefore).toBe(5);
    expect(res.detRowsAfter).toBe(2);
    expect(res.railBgBefore).toBe('rgba(0, 0, 0, 0)');
    expect(res.railBgAfter).toBe('rgba(0, 0, 0, 0)');
    expect(res.firstHasTopLine).toBe(false);
    expect(res.lastHasBottomLine).toBe(false);
    expect(res.beforeAxisDrift).toBeLessThanOrEqual(1);
    expect(res.beforeLineGap).toBeLessThanOrEqual(1);
    expect(res.afterAxisDrift).toBeLessThanOrEqual(1);
    expect(res.afterLineGap).toBeLessThanOrEqual(1);
    expect(res.expandedCollapsible).toBe(true);
    expect(res.selectedNodeHasClass).toBe(true);
    expect(res.collapsedArchetype).toBe('single');

    expect(res.editorHasHeader).toBe(true);
    expect(res.editorHasOptional).toBe(true);
    expect(pageErrors).toEqual([]);
  });
}

test('generate visual verification screenshot tests/artifacts/camera-card-preview.png', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 1200, height: 960 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/__camera_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __CAM_READY__?: boolean }).__CAM_READY__ === true,
  );

  await page.evaluate(async (sampleImg) => {
    document.body.style.padding = '24px';
    document.body.style.background = '#111115';
    const mount = document.getElementById('mount')!;
    mount.style.maxWidth = '1152px';
    mount.innerHTML = `
      <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#e3e2e6">M3E Camera Card — Dark Mode (Stale / Live / Unavailable)</h2>
      <div id="row-dark" style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:24px"></div>
      <h2 style="margin:0 0 12px;font-size:16px;font-weight:600;color:#e3e2e6">M3E Camera Card — Light Mode (Live / Stale)</h2>
      <div id="row-light" class="light-theme" style="display:grid;grid-template-columns:repeat(2,1fr);gap:16px;padding:16px;border-radius:24px;background:#faf8ff;margin-bottom:24px"></div>
    `;

    const now = Date.now();
    const isoAgo = (mins: number) => new Date(now - mins * 60000).toISOString();
    const makeHass = (state: string, darkMode: boolean): any => ({
      language: 'it',
      themes: { darkMode },
      entities: {},
      states: {
        'camera.ingresso': {
          entity_id: 'camera.ingresso',
          state,
          last_updated: isoAgo(5),
          attributes: { friendly_name: 'Ingresso Principale', entity_picture: sampleImg },
        },
      },
    });

    const addCard = (parent: HTMLElement, state: string, darkMode: boolean, view: string) => {
      const c = document.createElement('m3e-camera-card') as any;
      c.setConfig({ type: 'custom:m3e-camera-card', entity: 'camera.ingresso', camera_view: view });
      c.hass = makeHass(state, darkMode);
      parent.appendChild(c);
      return c;
    };

    const rowDark = document.getElementById('row-dark')!;
    const rowLight = document.getElementById('row-light')!;
    const cards = [
      addCard(rowDark, 'idle', true, 'auto'),
      addCard(rowDark, 'streaming', true, 'live'),
      addCard(rowDark, 'unavailable', true, 'auto'),
      addCard(rowLight, 'streaming', false, 'live'),
      addCard(rowLight, 'idle', false, 'auto'),
    ];
    await Promise.all(cards.map((c) => c.updateComplete));
    await new Promise((r) => setTimeout(r, 120));
  }, SAMPLE_CAM_SVG);

  const outPath = path.resolve(process.cwd(), 'tests/artifacts/camera-card-preview.png');
  await page.screenshot({ path: outPath, fullPage: true });
  await ctx.close();
});
