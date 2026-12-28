import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';
import fs from 'node:fs';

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
        --md-sys-color-primary-container: #38497e;
        --md-sys-color-on-primary-container: #dbe1ff;
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-on-secondary-container: #d7e3f7;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-inverse-surface: #e3e2e6;
        --md-sys-color-inverse-on-surface: #1a1b20;
      }
      .light-theme {
        --md-sys-color-primary: #3b5ba9;
        --md-sys-color-on-primary: #ffffff;
        --md-sys-color-primary-container: #dae2ff;
        --md-sys-color-on-primary-container: #001848;
        --md-sys-color-secondary-container: #dce2f9;
        --md-sys-color-on-secondary-container: #151b2c;
        --md-sys-color-surface: #faf8ff;
        --md-sys-color-surface-container: #ededf4;
        --md-sys-color-surface-container-low: #f3f3fa;
        --md-sys-color-surface-container-high: #e7e7ee;
        --md-sys-color-surface-container-highest: #e1e2e9;
        --md-sys-color-on-surface: #1a1b20;
        --md-sys-color-on-surface-variant: #44464f;
        --md-sys-color-inverse-surface: #2f3036;
        --md-sys-color-inverse-on-surface: #f1f0f7;
      }
      html, body {
        margin: 0;
        padding: 16px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .showcase-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 20px;
        max-width: 1080px;
        margin: 0 auto;
      }
      .theme-panel {
        background: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
        border-radius: 28px;
        padding: 24px;
        display: flex;
        flex-direction: column;
        gap: 22px;
      }
      .panel-title {
        font-size: 16px;
        font-weight: 600;
        margin: 0;
      }
      .demo-block {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .demo-label {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant);
        display: flex;
        justify-content: space-between;
      }
      .plant-preview-card {
        background: var(--md-sys-color-surface-container);
        border-radius: 24px;
        padding: 18px 20px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .chips-row {
        display: flex;
        justify-content: space-between;
        font-size: 11px;
        font-variant-numeric: tabular-nums;
      }
      .chip {
        padding: 3px 9px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-high);
        color: var(--md-sys-color-on-surface-variant);
      }
      .chip.now {
        background: var(--md-sys-color-secondary-container);
        color: var(--md-sys-color-on-secondary-container);
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/components/m3e-slider.ts';
      import '/src/components/m3e-dynamic-icon.ts';
      import '/src/components/m3e-plant-popup.ts';
      import '/src/components/m3e-media-popup.ts';
      import '/src/cards/m3e-status-card.ts';
      import '/src/cards/m3e-light-card.ts';
      import '/src/editors/m3e-status-card-editor.ts';
      window.__SLIDER_READY__ = true;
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
        name: 'slider-sandbox',
        configureServer(server) {
          server.middlewares.use('/slider-sandbox.html', (_req, res) => {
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

test('m3e-slider: standard, centered, range, expressive + dynamic icon, ticks & value indicator overlay', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/slider-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __SLIDER_READY__?: boolean }).__SLIDER_READY__));

  await page.evaluate(() => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:56px;padding:48px 16px;">
        <m3e-slider id="s-std" mode="standard" min="0" max="100" step="1" value="30" unit="%"></m3e-slider>
        <m3e-slider id="s-ctr" mode="centered" min="-10" max="10" step="1" origin="0" value="4"></m3e-slider>
        <m3e-slider id="s-rng" mode="range" min="0" max="100" step="5" value-start="20" value-end="70" unit="%"></m3e-slider>
        <m3e-slider id="s-exp" size="expressive" min="0" max="100" step="1" value="40" unit="%">
          <m3e-dynamic-icon id="dyn-spk" slot="icon" icon="speaker" level="0.4" size="22"></m3e-dynamic-icon>
        </m3e-slider>
        <m3e-slider id="s-ticks" min="0" max="10" step="1" value="5"></m3e-slider>
        <m3e-slider id="s-noticks" min="0" max="10" step="1" value="5"></m3e-slider>
      </div>
    `;
    const sTicks = document.getElementById('s-ticks') as HTMLElement & { ticks: string };
    sTicks.ticks = 'always';
    const sNoTicks = document.getElementById('s-noticks') as HTMLElement & { ticks: string };
    sNoTicks.ticks = 'never';

    const sExp = document.getElementById('s-exp')!;
    const dynSpk = document.getElementById('dyn-spk') as HTMLElement & { level: number };
    sExp.addEventListener('m3e-slider-input', ((e: CustomEvent<{ value: number }>) => {
      dynSpk.level = e.detail.value / 100;
    }) as EventListener);

    const log: Array<{ id: string; type: string; detail: unknown }> = [];
    (window as unknown as { __sliderLog: typeof log }).__sliderLog = log;
    for (const id of ['s-std', 's-rng']) {
      const el = document.getElementById(id)!;
      el.addEventListener('m3e-slider-input', ((e: CustomEvent) =>
        log.push({ id, type: 'input', detail: e.detail })) as EventListener);
      el.addEventListener('m3e-slider-change', ((e: CustomEvent) =>
        log.push({ id, type: 'change', detail: e.detail })) as EventListener);
    }
  });

  await page.waitForTimeout(100);

  // 1. Ticks rendered with 'always' and hidden with 'never'
  const tickCounts = await page.evaluate(() => ({
    always: document.getElementById('s-ticks')!.shadowRoot!.querySelectorAll('.m3e-tick').length,
    never: document.getElementById('s-noticks')!.shadowRoot!.querySelectorAll('.m3e-tick').length,
    centeredTrack: Boolean(
      document.getElementById('s-ctr')!.shadowRoot!.querySelector('.track-active.is-center-right'),
    ),
    touchAction: getComputedStyle(
      document.getElementById('s-std')!.shadowRoot!.querySelector('.slider-track-root')!,
    ).touchAction,
  }));
  expect(tickCounts.always).toBeGreaterThanOrEqual(6);
  expect(tickCounts.never).toBe(0);
  expect(tickCounts.centeredTrack).toBe(true);
  expect(tickCounts.touchAction).toContain('pan-y');

  // 2. Standard drag: value indicator hidden at rest, visible & handle=2px during drag, hidden on pointerup
  const stdBox = await page.evaluate(() => {
    const el = document.getElementById('s-std')!;
    const root = el.shadowRoot!.querySelector('.slider-track-root') as HTMLElement;
    const bubble = el.shadowRoot!.querySelector('.m3e-value-indicator') as HTMLElement;
    const r = root.getBoundingClientRect();
    return {
      left: r.left,
      width: r.width,
      cy: r.top + r.height / 2,
      bubbleVisibleAtRest: bubble.classList.contains('is-visible'),
    };
  });
  expect(stdBox.bubbleVisibleAtRest).toBe(false);

  await page.mouse.move(stdBox.left + stdBox.width * 0.5, stdBox.cy);
  await page.mouse.down();
  await page.mouse.move(stdBox.left + stdBox.width * 0.75, stdBox.cy, { steps: 6 });
  await page.waitForTimeout(50);

  const midDrag = await page.evaluate(() => {
    const el = document.getElementById('s-std')!;
    const bubble = el.shadowRoot!.querySelector('.m3e-value-indicator') as HTMLElement;
    const handle = el.shadowRoot!.querySelector('.m3e-handle') as HTMLElement;
    return {
      bubbleVisible: bubble.classList.contains('is-visible'),
      bubbleText: bubble.textContent?.trim(),
      handleActive: handle.classList.contains('is-active'),
    };
  });
  expect(midDrag.bubbleVisible).toBe(true);
  expect(midDrag.bubbleText).toContain('%');
  expect(midDrag.handleActive).toBe(true);

  await page.mouse.up();
  await page.waitForTimeout(50);
  expect(
    await page.evaluate(() =>
      document
        .getElementById('s-std')!
        .shadowRoot!.querySelector('.m3e-value-indicator')!
        .classList.contains('is-visible'),
    ),
  ).toBe(false);

  // 3. Range slider: drag start handle past end -> clamped below end; drag end handle independently
  const rngBox = await page.evaluate(() => {
    const r = document
      .getElementById('s-rng')!
      .shadowRoot!.querySelector('.slider-track-root')!
      .getBoundingClientRect();
    return { left: r.left, width: r.width, cy: r.top + r.height / 2 };
  });
  await page.mouse.move(rngBox.left + rngBox.width * 0.2, rngBox.cy);
  await page.mouse.down();
  await page.mouse.move(rngBox.left + rngBox.width * 0.9, rngBox.cy, { steps: 6 });
  await page.mouse.up();

  const rangeAfterStart = await page.evaluate(() => {
    const log = (
      window as unknown as {
        __sliderLog: Array<{ id: string; type: string; detail: { valueStart: number; valueEnd: number; changed: string } }>;
      }
    ).__sliderLog;
    return log.filter((x) => x.id === 's-rng' && x.type === 'change').pop()?.detail;
  });
  expect(rangeAfterStart?.changed).toBe('start');
  expect(rangeAfterStart!.valueStart).toBeLessThan(rangeAfterStart!.valueEnd);
  expect(rangeAfterStart!.valueStart).toBe(65); // clamped to valueEnd(70) - step(5)

  // 4. Expressive slider updates slotted <m3e-dynamic-icon> live on input
  const expBox = await page.evaluate(() => {
    const r = document
      .getElementById('s-exp')!
      .shadowRoot!.querySelector('.slider-track-root')!
      .getBoundingClientRect();
    return { left: r.left, width: r.width, cy: r.top + r.height / 2 };
  });
  await page.mouse.move(expBox.left + expBox.width * 0.85, expBox.cy);
  await page.mouse.down();
  await page.mouse.up();
  const spkLevel = await page.evaluate(
    () => (document.getElementById('dyn-spk') as HTMLElement & { level: number }).level,
  );
  expect(spkLevel).toBeGreaterThan(0.75);
  expect(errors).toEqual([]);
});

test('Plant Popup Thresholds uses single range m3e-slider & editor exposes slider settings conditionally', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 420, height: 844 });
  await page.goto(`${baseUrl}/slider-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __SLIDER_READY__?: boolean }).__SLIDER_READY__));

  // 1. Plant Popup Thresholds Range Selector
  await page.evaluate(async () => {
    const calls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    (window as unknown as { __haCalls: typeof calls }).__haCalls = calls;
    const hass = {
      language: 'it',
      entities: {
        'plant.monstera': { entity_id: 'plant.monstera', device_id: 'dev_monstera' },
        'sensor.monstera_soil_moisture': { entity_id: 'sensor.monstera_soil_moisture', device_id: 'dev_monstera' },
        'number.monstera_min_soil_moisture': { entity_id: 'number.monstera_min_soil_moisture', device_id: 'dev_monstera' },
        'number.monstera_max_soil_moisture': { entity_id: 'number.monstera_max_soil_moisture', device_id: 'dev_monstera' },
      },
      states: {
        'plant.monstera': {
          entity_id: 'plant.monstera',
          state: 'ok',
          attributes: {
            friendly_name: 'Monstera',
            species: 'Monstera deliciosa',
            moisture_status: 'ok',
            current_moisture: 32,
          },
        },
        'sensor.monstera_soil_moisture': {
          entity_id: 'sensor.monstera_soil_moisture',
          state: '32',
          attributes: { unit_of_measurement: '%', device_class: 'moisture' },
        },
        'number.monstera_min_soil_moisture': {
          entity_id: 'number.monstera_min_soil_moisture',
          state: '10',
          attributes: { min: 0, max: 100, step: 1, unit_of_measurement: '%' },
        },
        'number.monstera_max_soil_moisture': {
          entity_id: 'number.monstera_max_soil_moisture',
          state: '50',
          attributes: { min: 0, max: 100, step: 1, unit_of_measurement: '%' },
        },
      },
      callService(domain: string, service: string, data: Record<string, unknown>) {
        calls.push({ domain, service, data });
        return Promise.resolve();
      },
    };
    const popup = document.createElement('m3e-plant-popup') as HTMLElement & {
      hass: unknown;
      plantConfig: unknown;
      open: () => Promise<void>;
    };
    popup.id = 'plant-pop';
    popup.hass = hass;
    popup.plantConfig = {
      entity: 'plant.monstera',
      moisture_entity: 'sensor.monstera_soil_moisture',
      min_moisture_entity: 'number.monstera_min_soil_moisture',
      max_moisture_entity: 'number.monstera_max_soil_moisture',
    };
    document.getElementById('mount')!.appendChild(popup);
    await popup.open();
  });

  await page.waitForTimeout(350);

  // Open Thresholds sub-sheet for Moisture
  await page.evaluate(() => {
    const popup = document.getElementById('plant-pop')!;
    const btn = popup.shadowRoot!.querySelector('.threshold-btn, button[aria-label*="Soglie"], button[aria-label*="Threshold"]') as HTMLButtonElement | null;
    if (btn) {
      btn.click();
    } else {
      (popup as unknown as { _openSubSheet: (k: string) => void })._openSubSheet('moisture');
    }
  });
  await page.waitForTimeout(250);

  const plantCheck = await page.evaluate(() => {
    const popup = document.getElementById('plant-pop')!;
    const sliders = Array.from(popup.shadowRoot!.querySelectorAll('m3e-sub-sheet m3e-slider, .sub-sheet m3e-slider'));
    const first = sliders[0] as (HTMLElement & {
      mode: string;
      valueStart: number;
      valueEnd: number;
      referenceValue?: number;
    }) | undefined;
    const r = first?.shadowRoot?.querySelector('.slider-track-root')?.getBoundingClientRect();
    return {
      sliderCount: sliders.length,
      mode: first?.mode,
      valueStart: first?.valueStart,
      valueEnd: first?.valueEnd,
      referenceValue: first?.referenceValue,
      hasRefMarker: Boolean(first?.shadowRoot?.querySelector('.m3e-ref-marker')),
      box: r ? { left: r.left, width: r.width, cy: r.top + r.height / 2 } : null,
    };
  });

  expect(plantCheck.sliderCount).toBe(1);
  expect(plantCheck.mode).toBe('range');
  expect(plantCheck.valueStart).toBe(10);
  expect(plantCheck.valueEnd).toBe(50);
  expect(plantCheck.referenceValue).toBe(32);
  expect(plantCheck.hasRefMarker).toBe(true);

  // Drag max handle to ~70% -> calls number.set_value ONLY on max entity
  await page.mouse.move(plantCheck.box!.left + plantCheck.box!.width * 0.5, plantCheck.box!.cy);
  await page.mouse.down();
  await page.mouse.move(plantCheck.box!.left + plantCheck.box!.width * 0.7, plantCheck.box!.cy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(80);

  const haCalls = await page.evaluate(
    () =>
      (window as unknown as {
        __haCalls: Array<{ domain: string; service: string; data: { entity_id: string; value: number } }>;
      }).__haCalls,
  );
  expect(haCalls.length).toBe(1);
  expect(haCalls[0].data.entity_id).toBe('number.monstera_max_soil_moisture');
  expect(haCalls[0].data.value).toBeGreaterThanOrEqual(65);

  // 2. Editor conditional visibility (shown for number.*, hidden for media_player/fan/cover/binary_sensor)
  const editorVisibility = await page.evaluate(async () => {
    const ed = document.createElement('m3e-status-card-editor') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    ed.hass = { language: 'it', states: {} };
    document.getElementById('mount')!.appendChild(ed);
    const checkEntity = async (entity: string) => {
      ed.setConfig({ type: 'custom:m3e-status-card', entity });
      await ed.updateComplete;
      return Boolean(ed.shadowRoot!.querySelector('[data-slider-settings-panel]'));
    };
    return {
      forNumber: await checkEntity('number.target_temp'),
      forMedia: await checkEntity('media_player.living_room'),
      forFan: await checkEntity('fan.bedroom'),
      forCover: await checkEntity('cover.blinds'),
      forBinary: await checkEntity('binary_sensor.front_door'),
    };
  });
  expect(editorVisibility.forNumber).toBe(true);
  expect(editorVisibility.forMedia).toBe(false);
  expect(editorVisibility.forFan).toBe(false);
  expect(editorVisibility.forCover).toBe(false);
  expect(editorVisibility.forBinary).toBe(false);

  // 3. Restored Google Home custom sliders for Volume (Status Card & Media Popup), Fan & Cover
  const ghRestoreCheck = await page.evaluate(async () => {
    const volCalls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    const hass = {
      language: 'it',
      states: {
        'media_player.speaker': {
          entity_id: 'media_player.speaker',
          state: 'playing',
          attributes: {
            friendly_name: 'Speaker',
            volume_level: 0.4,
            supported_features: 4,
            media_duration: 180,
            media_position: 45,
          },
        },
        'cover.living_blinds': {
          entity_id: 'cover.living_blinds',
          state: 'open',
          attributes: { friendly_name: 'Tapparella', current_position: 50, supported_features: 4 },
        },
        'fan.bedroom_fan': {
          entity_id: 'fan.bedroom_fan',
          state: 'on',
          attributes: { friendly_name: 'Ventilatore', percentage: 60, supported_features: 1 },
        },
      },
      callService(domain: string, service: string, data: Record<string, unknown>) {
        volCalls.push({ domain, service, data });
        return Promise.resolve();
      },
    };

    // Status Card media popup -> uses .volume-pill (NOT <m3e-slider>) + dynamic speaker icon
    const sc = document.createElement('m3e-status-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      openPopup: () => void;
      updateComplete: Promise<boolean>;
    };
    sc.setConfig({ type: 'custom:m3e-status-card', entity: 'media_player.speaker', popup_type: 'media' });
    sc.hass = hass;
    document.getElementById('mount')!.appendChild(sc);
    await sc.updateComplete;
    sc.openPopup();
    await sc.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const volPill = sc.shadowRoot!.querySelector('.volume-pill[role="slider"]') as HTMLElement | null;
    const statusHasM3eSlider = Boolean(sc.shadowRoot!.querySelector('.modular-stack m3e-slider'));
    const statusHasDynSpeaker = Boolean(volPill?.querySelector('m3e-dynamic-icon[icon="speaker"]'));
    if (volPill) {
      const r = volPill.getBoundingClientRect();
      volPill.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 7, clientX: r.left + r.width * 0.7, clientY: r.top + r.height / 2 }));
      volPill.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 7, clientX: r.left + r.width * 0.7, clientY: r.top + r.height / 2 }));
    }
    sc.remove();

    // Media Popup -> uses variant="pill" Google Home volume + <m3e-linear-progress>
    const mp = document.createElement('m3e-media-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      open: () => void;
      updateComplete: Promise<boolean>;
    };
    mp.entityId = 'media_player.speaker';
    mp.hass = hass;
    document.getElementById('mount')!.appendChild(mp);
    await mp.updateComplete;
    mp.open();
    await mp.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const mpVol = mp.shadowRoot!.querySelector('m3e-slider.gh-vol-pill') as (HTMLElement & { variant: string }) | null;
    const mpHasLinearProg = Boolean(mp.shadowRoot!.querySelector('m3e-linear-progress'));
    mp.remove();

    // Cover & Fan (m3e-light-card) -> custom Google Home tile/capsule slider (NOT <m3e-slider>)
    const coverCard = document.createElement('m3e-light-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    coverCard.setConfig({ type: 'custom:m3e-light-card', entity: 'cover.living_blinds' });
    coverCard.hass = hass;
    document.getElementById('mount')!.appendChild(coverCard);
    await coverCard.updateComplete;
    const coverHasM3eSlider = Boolean(coverCard.shadowRoot!.querySelector('m3e-slider'));
    const coverHasTileSlider = Boolean(coverCard.shadowRoot!.querySelector('ha-card[role="slider"]'));
    coverCard.remove();

    const fanCard = document.createElement('m3e-light-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    fanCard.setConfig({ type: 'custom:m3e-light-card', entity: 'fan.bedroom_fan' });
    fanCard.hass = hass;
    document.getElementById('mount')!.appendChild(fanCard);
    await fanCard.updateComplete;
    const fanHasM3eSlider = Boolean(fanCard.shadowRoot!.querySelector('m3e-slider'));
    const fanHasTileSlider = Boolean(fanCard.shadowRoot!.querySelector('ha-card[role="slider"]'));
    fanCard.remove();

    return {
      hasVolPill: Boolean(volPill),
      statusHasM3eSlider,
      statusHasDynSpeaker,
      volCall: volCalls[0] ?? null,
      mpVolVariant: mpVol?.variant ?? '',
      mpHasLinearProg,
      coverHasM3eSlider,
      coverHasTileSlider,
      fanHasM3eSlider,
      fanHasTileSlider,
    };
  });

  expect(ghRestoreCheck.hasVolPill).toBe(true);
  expect(ghRestoreCheck.statusHasM3eSlider).toBe(false);
  expect(ghRestoreCheck.statusHasDynSpeaker).toBe(true);
  expect(ghRestoreCheck.volCall?.service).toBe('volume_set');
  expect(ghRestoreCheck.mpVolVariant).toBe('pill');
  expect(ghRestoreCheck.mpHasLinearProg).toBe(true);
  expect(ghRestoreCheck.coverHasM3eSlider).toBe(false);
  expect(ghRestoreCheck.coverHasTileSlider).toBe(true);
  expect(ghRestoreCheck.fanHasM3eSlider).toBe(false);
  expect(ghRestoreCheck.fanHasTileSlider).toBe(true);
  expect(errors).toEqual([]);
});

test('Generate visual verification screenshot tests/artifacts/m3e-slider-primitives.png', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1120, height: 920 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/slider-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __SLIDER_READY__?: boolean }).__SLIDER_READY__));

  await page.evaluate(() => {
    const buildColumn = (themeClass: string, title: string, prefix: string) => `
      <section class="theme-panel ${themeClass}">
        <h2 class="panel-title">${title}</h2>
        <div class="demo-block">
          <div class="demo-label"><span>Standard</span><span>64%</span></div>
          <m3e-slider id="${prefix}-std" mode="standard" value="64" unit="%"></m3e-slider>
        </div>
        <div class="demo-block">
          <div class="demo-label"><span>Centered (-10 .. +10)</span><span>+4</span></div>
          <m3e-slider id="${prefix}-ctr" mode="centered" min="-10" max="10" origin="0" value="4"></m3e-slider>
        </div>
        <div class="demo-block">
          <div class="demo-label"><span>Range (Dual Handle)</span><span>20% – 75%</span></div>
          <m3e-slider id="${prefix}-rng" mode="range" value-start="20" value-end="75" unit="%"></m3e-slider>
        </div>
        <div class="demo-block">
          <div class="demo-label"><span>Expressive Thick + Dynamic Speaker Icon</span><span>68%</span></div>
          <m3e-slider id="${prefix}-exp" size="expressive" value="68" unit="%" value-label="68%">
            <m3e-dynamic-icon slot="icon" icon="speaker" level="0.68" size="22"></m3e-dynamic-icon>
          </m3e-slider>
        </div>
        <div class="demo-block">
          <div class="demo-label"><span>Discrete Ticks</span><span>6 / 10</span></div>
          <m3e-slider id="${prefix}-tck" min="0" max="10" step="1" value="6"></m3e-slider>
        </div>
        <div class="demo-block" style="padding-top:26px;">
          <div class="demo-label"><span>Active Drag (Value Bubble + 2px Handle)</span><span>50</span></div>
          <m3e-slider id="${prefix}-act" min="0" max="100" value="50"></m3e-slider>
        </div>
        <div class="plant-preview-card">
          <div class="demo-label"><span>Plant Thresholds · Moisture (Optimal range)</span><strong>10% – 50%</strong></div>
          <m3e-slider id="${prefix}-plant" mode="range" min="0" max="100" value-start="10" value-end="50" reference-value="32" unit="%"></m3e-slider>
          <div class="chips-row">
            <span class="chip">Min 10%</span>
            <span class="chip now">Attuale 32%</span>
            <span class="chip">Max 50%</span>
          </div>
        </div>
      </section>
    `;

    document.getElementById('mount')!.innerHTML = `
      <div class="showcase-grid">
        ${buildColumn('', 'M3E Slider · Dark Theme', 'dark')}
        ${buildColumn('light-theme', 'M3E Slider · Light Theme', 'light')}
      </div>
    `;

    for (const p of ['dark', 'light']) {
      const tck = document.getElementById(`${p}-tck`) as HTMLElement & { ticks: string };
      tck.ticks = 'always';
    }
  });

  await page.waitForTimeout(200);

  // Trigger active drag state visually on the "Active Drag" sliders so the 50 bubble + 2px handle are captured
  await page.evaluate(() => {
    for (const id of ['dark-act', 'light-act']) {
      const el = document.getElementById(id)!;
      const bubble = el.shadowRoot!.querySelector('.m3e-value-indicator') as HTMLElement;
      const handle = el.shadowRoot!.querySelector('.m3e-handle') as HTMLElement;
      bubble.classList.add('is-visible');
      handle.classList.add('is-active');
    }
  });
  await page.waitForTimeout(180);

  const outDir = path.resolve(process.cwd(), 'tests/artifacts');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'm3e-slider-primitives.png');
  await page.screenshot({ path: outPath, fullPage: true });
  expect(fs.existsSync(outPath)).toBe(true);
  await context.close();
});
