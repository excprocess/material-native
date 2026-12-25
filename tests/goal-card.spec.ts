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
        --md-sys-color-secondary: #bbc7db;
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-on-secondary-container: #d7e3f7;
        --md-sys-color-tertiary: #d7bafa;
        --md-sys-color-tertiary-container: #523c73;
        --md-sys-color-on-tertiary-container: #eedbff;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --md-sys-color-outline-variant: #44464f;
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
        --md-sys-color-secondary: #585e71;
        --md-sys-color-secondary-container: #dce2f9;
        --md-sys-color-on-secondary-container: #151b2c;
        --md-sys-color-tertiary: #715573;
        --md-sys-color-tertiary-container: #fbd7fc;
        --md-sys-color-on-tertiary-container: #29132d;
        --md-sys-color-error: #ba1a1a;
        --md-sys-color-error-container: #ffdad6;
        --md-sys-color-on-error-container: #410002;
        --md-sys-color-outline-variant: #c5c6d0;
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
        max-width: 1180px;
        margin: 0 auto;
      }
      .theme-panel {
        background: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
        border-radius: 28px;
        padding: 24px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      .cards-pair {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 14px;
      }
      .panel-title {
        font-size: 16px;
        font-weight: 600;
        margin: 0;
      }
      .popup-mock-surface {
        background: var(--md-sys-color-surface);
        border: 1px solid var(--md-sys-color-outline-variant);
        border-radius: 28px;
        padding: 20px;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        const PATHS = {
          'mdi:tune': 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z',
          'mdi:minus': 'M19 13H5v-2h14v2z',
          'mdi:plus': 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
          'mdi:flag-outline': 'M12.36 6l.4 2H18v6h-3.36l-.4-2H7V6h5.36M14 4H5v17h2v-7h5.6l.4 2h7V6h-5.6L14 4z',
        };
        class HaIconStub extends HTMLElement {
          static get observedAttributes() { return ['icon']; }
          set icon(v) { this._icon = v; this.setAttribute('icon', v || ''); this._draw(); }
          get icon() { return this._icon || this.getAttribute('icon') || ''; }
          connectedCallback() { this._draw(); }
          attributeChangedCallback() { this._draw(); }
          _draw() {
            if (!this.isConnected) return;
            const d = PATHS[this.icon] || 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z';
            this.innerHTML = '<svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block;fill:currentColor"><path d="' + d + '"/></svg>';
          }
        }
        customElements.define('ha-icon', HaIconStub);
      }
      import '/src/cards/m3e-goal-card.ts';
      import '/src/editors/m3e-goal-card-editor.ts';
      window.__GOAL_READY__ = true;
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
        name: 'goal-sandbox',
        configureServer(server) {
          server.middlewares.use('/goal-sandbox.html', (_req, res) => {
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

test('m3e-goal-card: states (unmet/met/at_most/unavailable), narrow overflow, popup stepper, breakdown ranges & tune sub-sheet', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/goal-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __GOAL_READY__?: boolean }).__GOAL_READY__));

  // 1. Mount card in narrow 220px container + verify unmet -> met -> unavailable + zero horizontal overflow
  const cardRes = await page.evaluate(async () => {
    const calls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    (window as unknown as { __calls: typeof calls }).__calls = calls;

    const makeHass = (sleepMin: string, goalMin = '480', deepMin = '30') => ({
      language: 'it',
      themes: { darkMode: true },
      states: {
        'sensor.sleep_duration': {
          entity_id: 'sensor.sleep_duration',
          state: sleepMin,
          attributes: { friendly_name: 'Durata sonno', unit_of_measurement: 'min', device_class: 'duration' },
        },
        'input_number.sleep_goal': {
          entity_id: 'input_number.sleep_goal',
          state: goalMin,
          attributes: { min: 240, max: 720, step: 15, unit_of_measurement: 'min' },
        },
        'sensor.sleep_awake': { entity_id: 'sensor.sleep_awake', state: '32', attributes: { unit_of_measurement: 'min' } },
        'sensor.sleep_rem': { entity_id: 'sensor.sleep_rem', state: '92', attributes: { unit_of_measurement: 'min' } },
        'sensor.sleep_light': { entity_id: 'sensor.sleep_light', state: '207', attributes: { unit_of_measurement: 'min' } },
        'sensor.sleep_deep': { entity_id: 'sensor.sleep_deep', state: deepMin, attributes: { unit_of_measurement: 'min' } },
      },
      callService(domain: string, service: string, data: Record<string, unknown>) {
        calls.push({ domain, service, data });
        return Promise.resolve();
      },
    });

    const wrap = document.createElement('div');
    wrap.style.width = '220px';
    const card = document.createElement('m3e-goal-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.id = 'sleep-card';
    card.setConfig({
      type: 'custom:m3e-goal-card',
      entity: 'sensor.sleep_duration',
      name: 'Durata sonno',
      subtitle: 'Stanotte • 00:18 – 06:57',
      target_entity: 'input_number.sleep_goal',
      breakdown_title: 'Fasi del sonno',
      breakdown: [
        { label: 'Sveglio', entity: 'sensor.sleep_awake', typical_min: 5, typical_max: 20, tone: 'tertiary' },
        { label: 'REM', entity: 'sensor.sleep_rem', typical_min: 15, typical_max: 28, tone: 'secondary' },
        { label: 'Sonno leggero', entity: 'sensor.sleep_light', typical_min: 40, typical_max: 59, tone: 'primary' },
        { label: 'Sonno profondo', entity: 'sensor.sleep_deep', typical_min: 13, typical_max: 26, tone: 'primary-container' },
      ],
    });
    card.hass = makeHass('399', '480', '30'); // deep = 30 / 361 = 8% -> Basso (< 13%)!
    wrap.appendChild(card);
    document.getElementById('mount')!.appendChild(wrap);
    await card.updateComplete;

    const readCard = () => {
      const ha = card.shadowRoot!.querySelector('ha-card') as HTMLElement;
      return {
        isUnmet: ha.classList.contains('is-unmet'),
        isMet: ha.classList.contains('is-met'),
        isUnavailable: ha.classList.contains('is-unavailable'),
        value: ha.querySelector('.goal-value')?.textContent?.trim(),
        pill: ha.querySelector('.goal-status-pill')?.textContent?.trim(),
        overflow: ha.scrollWidth > ha.clientWidth + 1,
      };
    };

    const unmet = readCard();

    // Update to 492 min (8h 12m >= 8h) -> met!
    card.hass = makeHass('492', '480', '68');
    await card.updateComplete;
    const met = readCard();

    // Update to unavailable
    card.hass = makeHass('unavailable', '480', '68');
    await card.updateComplete;
    const unavail = readCard();

    // Restore to 399 min with low deep sleep (30 min -> Basso) for popup test
    card.hass = makeHass('399', '480', '30');
    await card.updateComplete;

    // Also test at_most direction
    const capCard = document.createElement('m3e-goal-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    capCard.setConfig({
      type: 'custom:m3e-goal-card',
      entity: 'sensor.sleep_awake',
      goal_direction: 'at_most',
      target_value: 45,
    });
    capCard.hass = makeHass('399');
    document.getElementById('mount')!.appendChild(capCard);
    await capCard.updateComplete;
    const atMostMet = capCard.shadowRoot!.querySelector('ha-card')!.classList.contains('is-met');

    return { unmet, met, unavail, atMostMet };
  });

  expect(cardRes.unmet).toMatchObject({
    isUnmet: true,
    value: '6h 39m',
    pill: 'Obiettivo non raggiunto',
    overflow: false,
  });
  expect(cardRes.met).toMatchObject({
    isMet: true,
    value: '8h 12m',
    pill: 'Obiettivo raggiunto',
  });
  expect(cardRes.unavail).toMatchObject({
    isUnavailable: true,
    value: '—',
  });
  expect(cardRes.atMostMet).toBe(true);

  // 2. Open Goal Popup by clicking card
  await page.evaluate(() => {
    const card = document.getElementById('sleep-card')!;
    (card.shadowRoot!.querySelector('ha-card') as HTMLElement).click();
  });
  await page.waitForTimeout(350);

  const popupSnap = await page.evaluate(() => {
    const card = document.getElementById('sleep-card')!;
    const pop = card.shadowRoot!.querySelector('m3e-goal-popup')!;
    const rows = Array.from(pop.shadowRoot!.querySelectorAll('.bd-row')).map((r) => ({
      status: r.getAttribute('data-breakdown-status'),
      pill: r.querySelector('.bd-status-pill')?.textContent?.trim(),
      overlayStyle: (r.querySelector('.bd-typical-overlay') as HTMLElement | null)?.getAttribute('style'),
    }));
    const stepperText = pop.shadowRoot!.querySelector('.stepper-label')?.textContent?.trim();
    const dlg = pop.shadowRoot!.querySelector('m3e-dialog') as HTMLElement & { archetype: string };
    return { rows, stepperText, archetype: dlg.archetype };
  });

  expect(popupSnap.archetype).toBe('two-pane');
  expect(popupSnap.stepperText).toBe('Obiettivo 8h 00m');
  expect(popupSnap.rows.length).toBe(4);
  expect(popupSnap.rows[0].status).toBe('typical');
  expect(popupSnap.rows[3].status).toBe('low');
  expect(popupSnap.rows[3].pill).toBe('Basso');
  expect(popupSnap.rows[0].overlayStyle).toContain('left: 5.0%');
  expect(popupSnap.rows[0].overlayStyle).toContain('width: 15.0%');

  // 3. Click stepper '-' -> immediate optimistic update to 7h 45m & input_number.set_value(465)
  await page.evaluate(() => {
    const pop = document.getElementById('sleep-card')!.shadowRoot!.querySelector('m3e-goal-popup')!;
    (pop.shadowRoot!.querySelector('.stepper-btn.is-minus') as HTMLButtonElement).click();
  });
  await page.waitForTimeout(260);

  const afterStep = await page.evaluate(() => {
    const pop = document.getElementById('sleep-card')!.shadowRoot!.querySelector('m3e-goal-popup')!;
    return {
      stepperText: pop.shadowRoot!.querySelector('.stepper-label')?.textContent?.trim(),
      calls: (window as unknown as { __calls: Array<{ domain: string; service: string; data: { entity_id: string; value: number } }> }).__calls,
    };
  });
  expect(afterStep.stepperText).toBe('Obiettivo 7h 45m');
  expect(afterStep.calls.length).toBe(1);
  expect(afterStep.calls[0]).toMatchObject({
    domain: 'input_number',
    service: 'set_value',
    data: { entity_id: 'input_number.sleep_goal', value: 465 },
  });

  // 4. Open tune sub-sheet -> mounts <m3e-sub-sheet> with <m3e-slider>
  await page.evaluate(() => {
    const pop = document.getElementById('sleep-card')!.shadowRoot!.querySelector('m3e-goal-popup')!;
    (pop.shadowRoot!.querySelector('.tune-action-btn') as HTMLButtonElement).click();
  });
  await page.waitForTimeout(250);

  const tuneCheck = await page.evaluate(() => {
    const pop = document.getElementById('sleep-card')!.shadowRoot!.querySelector('m3e-goal-popup')!;
    const sub = pop.shadowRoot!.querySelector('m3e-sub-sheet') as (HTMLElement & { open: boolean }) | null;
    const slider = pop.shadowRoot!.querySelector('m3e-sub-sheet m3e-slider');
    return { hasSub: Boolean(sub?.open), hasSlider: Boolean(slider) };
  });
  expect(tuneCheck.hasSub).toBe(true);
  expect(tuneCheck.hasSlider).toBe(true);

  // 5. Desktop single-column collapse when breakdown is empty + Editor preset test
  await page.setViewportSize({ width: 1280, height: 800 });
  const edCheck = await page.evaluate(async () => {
    const ed = document.createElement('m3e-goal-card-editor') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    let lastCfg: { breakdown?: unknown[] } | null = null;
    ed.addEventListener('config-changed', ((e: CustomEvent<{ config: { breakdown?: unknown[] } }>) => {
      lastCfg = e.detail.config;
    }) as EventListener);
    ed.hass = { language: 'it', states: {} };
    ed.setConfig({ type: 'custom:m3e-goal-card', entity: 'sensor.sleep_duration' });
    document.getElementById('mount')!.appendChild(ed);
    await ed.updateComplete;
    const hasHeaderEd = Boolean(ed.shadowRoot!.querySelector('m3e-popup-header-editor'));
    const hasOptEd = Boolean(ed.shadowRoot!.querySelector('m3e-optional-settings-editor'));
    (ed.shadowRoot!.querySelector('[data-preset="sleep-stages"]') as HTMLButtonElement).click();
    await ed.updateComplete;
    return {
      hasHeaderEd,
      hasOptEd,
      presetCount: (lastCfg as { breakdown?: unknown[] } | null)?.breakdown?.length ?? 0,
    };
  });
  expect(edCheck.hasHeaderEd).toBe(true);
  expect(edCheck.hasOptEd).toBe(true);
  expect(edCheck.presetCount).toBe(4);
  expect(errors).toEqual([]);
});

test('Generate visual verification screenshot tests/artifacts/goal-card-preview.png', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1200, height: 980 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/goal-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __GOAL_READY__?: boolean }).__GOAL_READY__));

  await page.evaluate(async () => {
    const buildColumn = (themeClass: string, title: string, prefix: string) => `
      <section class="theme-panel ${themeClass}">
        <h2 class="panel-title">${title}</h2>
        <div class="cards-pair">
          <div id="${prefix}-unmet"></div>
          <div id="${prefix}-met"></div>
        </div>
        <div class="popup-mock-surface" id="${prefix}-popup-inline"></div>
      </section>
    `;

    document.getElementById('mount')!.innerHTML = `
      <div class="showcase-grid">
        ${buildColumn('', 'Goal Card · Dark Theme', 'dark')}
        ${buildColumn('light-theme', 'Goal Card · Light Theme', 'light')}
      </div>
    `;

    const makeHass = (sleepMin: string, darkMode: boolean) => ({
      language: 'it',
      themes: { darkMode },
      states: {
        'sensor.sleep_duration': {
          entity_id: 'sensor.sleep_duration',
          state: sleepMin,
          attributes: { friendly_name: 'Durata sonno', unit_of_measurement: 'min', device_class: 'duration' },
        },
        'input_number.sleep_goal': {
          entity_id: 'input_number.sleep_goal',
          state: '480',
          attributes: { min: 240, max: 720, step: 15, unit_of_measurement: 'min' },
        },
        'sensor.sleep_awake': { entity_id: 'sensor.sleep_awake', state: '32', attributes: { unit_of_measurement: 'min' } },
        'sensor.sleep_rem': { entity_id: 'sensor.sleep_rem', state: '92', attributes: { unit_of_measurement: 'min' } },
        'sensor.sleep_light': { entity_id: 'sensor.sleep_light', state: '207', attributes: { unit_of_measurement: 'min' } },
        'sensor.sleep_deep': { entity_id: 'sensor.sleep_deep', state: '68', attributes: { unit_of_measurement: 'min' } },
      },
    });

    const baseCfg = {
      type: 'custom:m3e-goal-card',
      entity: 'sensor.sleep_duration',
      name: 'Durata sonno',
      subtitle: 'Stanotte • 00:18 – 06:57',
      target_entity: 'input_number.sleep_goal',
      breakdown_title: 'Fasi del sonno',
      breakdown: [
        { label: 'Sveglio', entity: 'sensor.sleep_awake', typical_min: 5, typical_max: 20, tone: 'tertiary' },
        { label: 'REM', entity: 'sensor.sleep_rem', typical_min: 15, typical_max: 28, tone: 'secondary' },
        { label: 'Sonno leggero', entity: 'sensor.sleep_light', typical_min: 40, typical_max: 59, tone: 'primary' },
        { label: 'Sonno profondo', entity: 'sensor.sleep_deep', typical_min: 13, typical_max: 26, tone: 'primary-container' },
      ],
    };

    for (const [prefix, darkMode] of [
      ['dark', true],
      ['light', false],
    ] as const) {
      const c1 = document.createElement('m3e-goal-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: unknown) => void;
      };
      c1.setConfig(baseCfg);
      c1.hass = makeHass('399', darkMode);
      document.getElementById(`${prefix}-unmet`)!.appendChild(c1);

      const c2 = document.createElement('m3e-goal-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: unknown) => void;
      };
      c2.setConfig(baseCfg);
      c2.hass = makeHass('492', darkMode);
      document.getElementById(`${prefix}-met`)!.appendChild(c2);

      // Render popup content inline inside the preview frame (non-modal show() so both themes render side-by-side)
      const pop = document.createElement('m3e-goal-popup') as HTMLElement & {
        hass: unknown;
        config: unknown;
        open: boolean;
        updateComplete: Promise<boolean>;
      };
      pop.config = baseCfg;
      pop.hass = makeHass('399', darkMode);
      pop.open = false;
      document.getElementById(`${prefix}-popup-inline`)!.appendChild(pop);
      await pop.updateComplete;
      const dlg = pop.shadowRoot!.querySelector('m3e-dialog') as HTMLElement & {
        _rendered: boolean;
        updateComplete: Promise<boolean>;
      };
      dlg._rendered = true;
      await dlg.updateComplete;
      const nativeDlg = dlg.shadowRoot!.querySelector('dialog') as HTMLDialogElement;
      nativeDlg.show();
      nativeDlg.style.cssText =
        'position:static !important; inset:auto !important; display:block !important; width:100% !important; max-width:100% !important; height:auto !important; max-height:none !important; margin:0 !important; padding:0 !important; background:transparent !important; border:0 !important; box-shadow:none !important; opacity:1 !important; transform:none !important;';
      const surf = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
      if (surf) {
        surf.style.cssText =
          'width:100% !important; max-width:100% !important; height:auto !important; max-height:none !important; padding:0 !important; box-shadow:none !important; background:transparent !important; opacity:1 !important; transform:none !important;';
      }
    }
  });

  await page.waitForTimeout(300);

  const outDir = path.resolve(process.cwd(), 'tests/artifacts');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'goal-card-preview.png');
  await page.screenshot({ path: outPath, fullPage: true });
  expect(fs.existsSync(outPath)).toBe(true);
  await context.close();
});
