import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';

let viteServer: ViteDevServer;
let baseUrl = '';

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
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-on-secondary-container: #d7e3f7;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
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
      }
      body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { max-width: 960px; margin: 0 auto; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/components/m3e-circular-progress.ts';
      import '/src/components/m3e-linear-progress.ts';
      import '/src/components/m3e-alarmo-popup.ts';
      import '/src/cards/m3e-media-player-card.ts';
      import '/src/cards/m3e-status-card.ts';
      import '/src/cards/m3e-status-badge.ts';
      import '/src/editors/m3e-status-card-editor.ts';
      window.__PROG_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-progress',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-progress-sandbox',
        configureServer(server) {
          server.middlewares.use('/__progress_test__', (_req, res) => {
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

test('m3e-circular-progress, m3e-linear-progress, Alarmo arming ring, and Media Player specular progress_style propagation', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/__progress_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __PROG_READY__?: boolean }).__PROG_READY__ === true,
  );

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    // 1. <m3e-circular-progress> checks
    const circ50 = document.createElement('m3e-circular-progress') as any;
    circ50.value = 50;
    circ50.thickness = 'medium';
    const circ0 = document.createElement('m3e-circular-progress') as any;
    circ0.value = 0;
    const circ100 = document.createElement('m3e-circular-progress') as any;
    circ100.value = 100;
    const circInd = document.createElement('m3e-circular-progress') as any;
    circInd.indeterminate = true;
    mount.append(circ50, circ0, circ100, circInd);
    await Promise.all([circ50.updateComplete, circ0.updateComplete, circ100.updateComplete, circInd.updateComplete]);

    const c50Active = circ50.shadowRoot!.querySelector('.active-arc') as SVGCircleElement;
    const c50Track = circ50.shadowRoot!.querySelector('.track-arc') as SVGCircleElement;
    const c50ActiveDash = parseFloat((c50Active.getAttribute('stroke-dasharray') ?? '0').split(' ')[0]);
    const c50TrackDash = parseFloat((c50Track.getAttribute('stroke-dasharray') ?? '0').split(' ')[0]);
    const c50Radius = parseFloat(c50Active.getAttribute('r') ?? '20');
    const c50FullCirc = 2 * Math.PI * c50Radius;
    const circ50HasGap = c50ActiveDash + c50TrackDash < c50FullCirc - 10;
    const circ0OnlyTrack = !circ0.shadowRoot!.querySelector('.active-arc') && Boolean(circ0.shadowRoot!.querySelector('.track-arc'));
    const circ100OnlyActive = Boolean(circ100.shadowRoot!.querySelector('.active-arc')) && !circ100.shadowRoot!.querySelector('.track-arc');
    const circIndNoAriaVal = !circInd.shadowRoot!.querySelector('[role="progressbar"]')?.hasAttribute('aria-valuenow');

    // 2. <m3e-linear-progress> flat + wavy + interactive scrub
    const linFlat = document.createElement('m3e-linear-progress') as any;
    linFlat.variant = 'flat';
    linFlat.value = 50;
    linFlat.style.width = '300px';

    const linWavy = document.createElement('m3e-linear-progress') as any;
    linWavy.variant = 'wavy';
    linWavy.value = 50;
    linWavy.interactive = true;
    linWavy.style.width = '300px';

    const linFull = document.createElement('m3e-linear-progress') as any;
    linFull.variant = 'flat';
    linFull.value = 100;
    linFull.style.width = '300px';

    let inputEvents = 0;
    let changeVal = -1;
    linWavy.addEventListener('m3e-progress-input', () => inputEvents++);
    linWavy.addEventListener('m3e-progress-change', (ev: CustomEvent) => {
      changeVal = Math.round(ev.detail.value);
    });

    mount.append(linFlat, linWavy, linFull);
    await Promise.all([linFlat.updateComplete, linWavy.updateComplete, linFull.updateComplete]);
    await new Promise((r) => setTimeout(r, 60));

    const flatHasLine = Boolean(linFlat.shadowRoot!.querySelector('line.lin-active.is-flat'));
    const flatHasStop50 = Boolean(linFlat.shadowRoot!.querySelector('.lin-stop-dot'));
    const fullHidesStop = !linFull.shadowRoot!.querySelector('.lin-stop-dot');
    const wavyHasSinePath = Boolean(linWavy.shadowRoot!.querySelector('path.lin-active.is-wavy')?.getAttribute('d')?.includes('L '));

    // Interactive scrub on linWavy
    const linRoot = linWavy.shadowRoot!.querySelector('.lin-root') as HTMLElement;
    const rect = linRoot.getBoundingClientRect();
    linRoot.dispatchEvent(new PointerEvent('pointerdown', { clientX: rect.left + rect.width * 0.75, pointerId: 1, bubbles: true }));
    linRoot.dispatchEvent(new PointerEvent('pointerup', { clientX: rect.left + rect.width * 0.75, pointerId: 1, bubbles: true }));

    // 3. Alarmo arming ring uses <m3e-circular-progress>
    const alarmo = document.createElement('m3e-alarmo-popup') as any;
    alarmo.entityId = 'alarm_control_panel.alarmo_casa';
    alarmo.hass = {
      language: 'it',
      themes: { darkMode: true },
      services: { alarmo: { arm: {}, disarm: {} } },
      callWS: async () => ({}),
      states: {
        'alarm_control_panel.alarmo_casa': {
          entity_id: 'alarm_control_panel.alarmo_casa',
          state: 'arming',
          attributes: { friendly_name: 'Alarmo Casa', supported_features: 39, delay: 30, next_state: 'armed_away' },
        },
      },
    };
    mount.appendChild(alarmo);
    alarmo.open();
    await alarmo.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const alarmoUsesCircProgress = Boolean(alarmo.shadowRoot!.querySelector('m3e-circular-progress.countdown-ring'));
    alarmo.close();

    // 4. Media Player specular propagation (card -> popup -> dialog data-progress-style) + Editor
    const mediaHass: any = {
      language: 'it',
      themes: { darkMode: true },
      callService: async () => ({}),
      states: {
        'media_player.salotto': {
          entity_id: 'media_player.salotto',
          state: 'playing',
          attributes: {
            friendly_name: 'Salotto',
            media_title: 'Bohemian Rhapsody',
            media_artist: 'Queen',
            media_duration: 354,
            media_position: 120,
            media_position_updated_at: new Date().toISOString(),
            supported_features: 65535,
          },
        },
      },
    };

    const mpCard = document.createElement('m3e-media-player-card') as any;
    mpCard.setConfig({
      type: 'custom:m3e-media-player-card',
      entity: 'media_player.salotto',
      progress_style: 'flat',
    });
    mpCard.hass = mediaHass;
    mount.appendChild(mpCard);
    await mpCard.updateComplete;
    const cardProgFlat = (mpCard.shadowRoot!.querySelector('m3e-linear-progress') as any)?.variant;
    const popupEl = mpCard.shadowRoot!.querySelector('m3e-media-popup') as any;
    const popupPropFlat = popupEl?.progressStyle;
    popupEl.open();
    await popupEl.updateComplete;
    const popupInnerProgFlat = (popupEl.shadowRoot!.querySelector('m3e-linear-progress') as any)?.variant;
    const popupDialogAttrFlat = popupEl.shadowRoot!.querySelector('m3e-dialog')?.getAttribute('data-progress-style');

    // Switch to 'wavy' -> propagates everywhere
    mpCard.setConfig({
      type: 'custom:m3e-media-player-card',
      entity: 'media_player.salotto',
      progress_style: 'wavy',
    });
    await mpCard.updateComplete;
    await popupEl.updateComplete;
    const cardProgWavy = (mpCard.shadowRoot!.querySelector('m3e-linear-progress') as any)?.variant;
    const popupInnerProgWavy = (popupEl.shadowRoot!.querySelector('m3e-linear-progress') as any)?.variant;
    const popupDialogAttrWavy = popupEl.shadowRoot!.querySelector('m3e-dialog')?.getAttribute('data-progress-style');
    popupEl.close();

    // Status Card Editor exposes progress_style for media_player.*
    const stEditor = document.createElement('m3e-status-card-editor') as any;
    stEditor.hass = mediaHass;
    stEditor.setConfig({ type: 'custom:m3e-status-card', entity: 'media_player.salotto' });
    mount.appendChild(stEditor);
    await stEditor.updateComplete;
    const entityFormSchema = (stEditor.shadowRoot!.querySelector('ha-form') as any)?.schema ?? [];
    const editorHasProgressStyle = entityFormSchema.some((s: any) => s.name === 'progress_style');

    return {
      circ50HasGap,
      circ0OnlyTrack,
      circ100OnlyActive,
      circIndNoAriaVal,
      flatHasLine,
      flatHasStop50,
      fullHidesStop,
      wavyHasSinePath,
      inputEvents,
      changeVal,
      alarmoUsesCircProgress,
      cardProgFlat,
      popupPropFlat,
      popupInnerProgFlat,
      popupDialogAttrFlat,
      cardProgWavy,
      popupInnerProgWavy,
      popupDialogAttrWavy,
      editorHasProgressStyle,
    };
  });

  expect(res.circ50HasGap).toBe(true);
  expect(res.circ0OnlyTrack).toBe(true);
  expect(res.circ100OnlyActive).toBe(true);
  expect(res.circIndNoAriaVal).toBe(true);

  expect(res.flatHasLine).toBe(true);
  expect(res.flatHasStop50).toBe(true);
  expect(res.fullHidesStop).toBe(true);
  expect(res.wavyHasSinePath).toBe(true);
  expect(res.inputEvents).toBeGreaterThanOrEqual(1);
  expect(res.changeVal).toBeGreaterThanOrEqual(70);
  expect(res.changeVal).toBeLessThanOrEqual(80);

  expect(res.alarmoUsesCircProgress).toBe(true);

  expect(res.cardProgFlat).toBe('flat');
  expect(res.popupPropFlat).toBe('flat');
  expect(res.popupInnerProgFlat).toBe('flat');
  expect(res.popupDialogAttrFlat).toBe('flat');
  expect(res.cardProgWavy).toBe('wavy');
  expect(res.popupInnerProgWavy).toBe('wavy');
  expect(res.popupDialogAttrWavy).toBe('wavy');
  expect(res.editorHasProgressStyle).toBe(true);

  expect(pageErrors).toEqual([]);
});

test('generate visual verification screenshot tests/artifacts/m3e-progress-primitives.png', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 1080, height: 920 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/__progress_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __PROG_READY__?: boolean }).__PROG_READY__ === true,
  );

  await page.evaluate(async () => {
    document.body.style.padding = '24px';
    document.body.style.background = '#111115';
    const mount = document.getElementById('mount')!;
    mount.style.maxWidth = '1032px';

    const buildPanel = (title: string, cls: string, bg: string, fg: string) => `
      <div class="${cls}" style="padding:20px;border-radius:28px;background:${bg};color:${fg};margin-bottom:20px">
        <h2 style="margin:0 0 16px;font-size:15px;font-weight:600">${title}</h2>
        <div style="display:flex;align-items:center;gap:28px;margin-bottom:22px">
          <div style="text-align:center"><m3e-circular-progress value="50" thickness="thin" size="56"></m3e-circular-progress><div style="font-size:11px;margin-top:6px;opacity:.75">Thin 50%</div></div>
          <div style="text-align:center"><m3e-circular-progress value="50" thickness="medium" size="56"></m3e-circular-progress><div style="font-size:11px;margin-top:6px;opacity:.75">Medium 50%</div></div>
          <div style="text-align:center"><m3e-circular-progress value="50" thickness="thick" size="56"></m3e-circular-progress><div style="font-size:11px;margin-top:6px;opacity:.75">Thick 50%</div></div>
          <div style="text-align:center"><m3e-circular-progress indeterminate thickness="medium" size="56"></m3e-circular-progress><div style="font-size:11px;margin-top:6px;opacity:.75">Indeterminate</div></div>
          <div style="text-align:center"><m3e-circular-progress value="68" thickness="thick" size="96" stroke-width="8"><span style="font-size:18px;font-weight:700">20s</span></m3e-circular-progress><div style="font-size:11px;margin-top:6px;opacity:.75">Alarmo Arming</div></div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px">
          <div style="display:flex;flex-direction:column;gap:12px">
            <div style="font-size:12px;font-weight:600;opacity:.8">Linear Flat (35% / 70% / 100%)</div>
            <m3e-linear-progress variant="flat" value="35"></m3e-linear-progress>
            <m3e-linear-progress variant="flat" value="70"></m3e-linear-progress>
            <m3e-linear-progress variant="flat" value="100"></m3e-linear-progress>
          </div>
          <div style="display:flex;flex-direction:column;gap:12px">
            <div style="font-size:12px;font-weight:600;opacity:.8">Linear Wavy M3E (35% / 70% / 100%)</div>
            <m3e-linear-progress variant="wavy" value="35"></m3e-linear-progress>
            <m3e-linear-progress variant="wavy" value="70"></m3e-linear-progress>
            <m3e-linear-progress variant="wavy" value="100"></m3e-linear-progress>
          </div>
        </div>
      </div>
    `;

    mount.innerHTML =
      buildPanel('M3E Progress Primitives — Dark Mode', '', '#1b1b1f', '#e3e2e6') +
      buildPanel('M3E Progress Primitives — Light Mode', 'light-theme', '#f3f3fa', '#1a1b20') +
      `<div id="mp-row" style="display:grid;grid-template-columns:1fr 1fr;gap:16px"></div>`;

    const mediaHass: any = {
      language: 'it',
      themes: { darkMode: true },
      callService: async () => ({}),
      states: {
        'media_player.salotto': {
          entity_id: 'media_player.salotto',
          state: 'playing',
          attributes: {
            friendly_name: 'Salotto',
            media_title: 'Bohemian Rhapsody',
            media_artist: 'Queen',
            media_duration: 354,
            media_position: 145,
            media_position_updated_at: new Date().toISOString(),
            supported_features: 65535,
          },
        },
      },
    };
    const mpRow = document.getElementById('mp-row')!;
    for (const style of ['wavy', 'flat'] as const) {
      const c = document.createElement('m3e-media-player-card') as any;
      c.setConfig({ type: 'custom:m3e-media-player-card', entity: 'media_player.salotto', progress_style: style });
      c.hass = mediaHass;
      mpRow.appendChild(c);
    }
    await new Promise((r) => setTimeout(r, 220));
  });

  const outPath = path.resolve(process.cwd(), 'tests/artifacts/m3e-progress-primitives.png');
  await page.screenshot({ path: outPath, fullPage: true });
  await ctx.close();
});
