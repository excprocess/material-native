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
        --md-sys-color-tertiary-container: #523c73;
        --md-sys-color-on-tertiary-container: #eedbff;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-inverse-surface: #e3e2e6;
        --md-sys-color-inverse-on-surface: #1a1b20;
        --ha-card-box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .trapped-tab {
        transform: translate3d(0, 60px, 0);
        contain: layout paint;
        padding: 16px;
        height: 400px;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        class HaIconStub extends HTMLElement {
          static get observedAttributes() { return ['icon']; }
          set icon(v) { this._icon = v; this.setAttribute('icon', v || ''); }
          get icon() { return this._icon || this.getAttribute('icon') || ''; }
        }
        customElements.define('ha-icon', HaIconStub);
      }
      if (!customElements.get('ha-map')) {
        class HaMapStub extends HTMLElement {
          set hass(v) { this._hass = v; }
          get hass() { return this._hass; }
          set entities(v) { this._entities = v; }
          get entities() { return this._entities; }
          set paths(v) { this._paths = v; }
          get paths() { return this._paths; }
          set editableLocations(v) { this._editableLocations = v; }
          get editableLocations() { return this._editableLocations; }
          get updateComplete() { return Promise.resolve(true); }
        }
        customElements.define('ha-map', HaMapStub);
      }
      import '/src/components/m3e-dialog.ts';
      import '/src/components/m3e-sub-sheet.ts';
      import '/src/components/m3e-linear-progress.ts';
      import '/src/components/m3e-plant-popup.ts';
      import '/src/components/m3e-alarmo-popup.ts';
      import '/src/components/m3e-find-history-dialog.ts';
      import '/src/cards/m3e-gallery-card.ts';
      import '/src/cards/m3e-people-card.ts';
      import '/src/cards/m3e-alarm-card.ts';
      import '/src/cards/m3e-find-card.ts';
      import { entitySupportsHeaderPower } from '/src/utils/header-defaults.ts';
      window.__entitySupportsHeaderPower = entitySupportsHeaderPower;
      window.__BATCH1_READY__ = true;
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
        name: 'batch1-sandbox',
        configureServer(server) {
          server.middlewares.use('/batch1-sandbox.html', (_req, res) => {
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

test('Batch 1 (#1, #2, #3, #4, #5a, #5b, #8, #10, #12) structural & UI bugfixes on mobile 390x844', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/batch1-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __BATCH1_READY__?: boolean }).__BATCH1_READY__));

  // #1 Gallery lightbox fullscreen on mobile even inside transform/contain parent
  const galleryRes = await page.evaluate(async () => {
    const trap = document.createElement('div');
    trap.className = 'trapped-tab';
    const gal = document.createElement('m3e-gallery-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _images: Array<{ url: string; title: string; media_content_id: string }>;
      _openPreview: (idx: number) => Promise<void>;
    };
    gal.setConfig({ type: 'custom:m3e-gallery-card', media_source: 'media-source://media_source/local', action_label: 'Cast' });
    gal.hass = { language: 'it', states: {} };
    trap.appendChild(gal);
    document.getElementById('mount')!.appendChild(trap);
    await gal.updateComplete;
    gal._images = [{ url: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', name: 'Art 1', title: 'Art 1', media_content_id: '1', media_content_type: 'image/gif' } as never];
    await gal.updateComplete;
    await gal._openPreview(0);
    await gal.updateComplete;
    await new Promise((r) => setTimeout(r, 420));
    const dlg = gal.shadowRoot!.querySelector('dialog.gallery-dialog') as HTMLDialogElement;
    const surf = gal.shadowRoot!.querySelector('.gallery-dialog-surface') as HTMLElement;
    const r = surf.getBoundingClientRect();
    dlg.close();
    trap.remove();
    return { top: Math.round(r.top), height: Math.round(r.height) };
  });
  expect(galleryRes.top).toBeLessThanOrEqual(1);
  expect(galleryRes.height).toBeGreaterThanOrEqual(840);

  // #2 Dialog + Sub-sheet inside transform/contain expands to top === 0
  const tabSubRes = await page.evaluate(async () => {
    const trap = document.createElement('div');
    trap.className = 'trapped-tab';
    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      draggable: boolean;
      updateComplete: Promise<boolean>;
    };
    dlg.draggable = true;
    dlg.innerHTML = `<m3e-sub-sheet id="inner-sub" slot="side-pane" sheet-title="Sources"><div style="height:900px">List</div></m3e-sub-sheet>`;
    trap.appendChild(dlg);
    document.getElementById('mount')!.appendChild(trap);
    dlg.open = true;
    await dlg.updateComplete;
    const sub = dlg.querySelector('#inner-sub') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<boolean>;
      _detents: { setDetent: (d: string, imm: boolean) => void };
    };
    sub.open = true;
    await sub.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    sub._detents.setDetent('expanded', true);
    const sheet = sub.shadowRoot!.querySelector('.sheet') as HTMLElement;
    const r = sheet.getBoundingClientRect();
    trap.remove();
    return { top: Math.round(r.top), height: Math.round(r.height) };
  });
  expect(tabSubRes.top).toBeLessThanOrEqual(1);
  expect(tabSubRes.height).toBeGreaterThanOrEqual(840);

  // #4 People Glance popup opens visibly on mobile (surface height > 120, opacity === 1)
  const peopleRes = await page.evaluate(async () => {
    const card = document.createElement('m3e-people-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({ type: 'custom:m3e-people-card', items: [{ entity: 'person.marco', tap_action: 'popup' }] });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'person.marco': {
          entity_id: 'person.marco',
          state: 'home',
          attributes: { friendly_name: 'Marco', latitude: 41.9, longitude: 12.5 },
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;
    (card.shadowRoot!.querySelector('.person-item') as HTMLButtonElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 320));
    const dlg = card.shadowRoot!.querySelector('m3e-dialog') as HTMLElement | null;
    const surf = (dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') ??
      card.shadowRoot!.querySelector('.map-popup-frame')) as HTMLElement | null;
    const rect = surf?.getBoundingClientRect();
    const opacity = surf ? getComputedStyle(surf).opacity : '0';
    card.remove();
    return { height: rect?.height ?? 0, opacity };
  });
  expect(peopleRes.height).toBeGreaterThan(120);
  expect(peopleRes.opacity).toBe('1');

  // #3 Plant Popup Thresholds: zero duplicate range text & zero Min/Now/Max chips
  const plantRes = await page.evaluate(async () => {
    const popup = document.createElement('m3e-plant-popup') as HTMLElement & {
      hass: unknown;
      plantConfig: unknown;
      open: () => Promise<void>;
      _openSubSheet: (k: string) => void;
      updateComplete: Promise<boolean>;
    };
    popup.hass = {
      language: 'en',
      entities: {
        'plant.monstera': { entity_id: 'plant.monstera', device_id: 'd1' },
        'sensor.m_moist': { entity_id: 'sensor.m_moist', device_id: 'd1' },
        'number.m_min_moisture': { entity_id: 'number.m_min_moisture', device_id: 'd1' },
        'number.m_max_moisture': { entity_id: 'number.m_max_moisture', device_id: 'd1' },
      },
      states: {
        'plant.monstera': { entity_id: 'plant.monstera', state: 'ok', attributes: { friendly_name: 'Monstera' } },
        'sensor.m_moist': { entity_id: 'sensor.m_moist', state: '32', attributes: { unit_of_measurement: '%', device_class: 'moisture' } },
        'number.m_min_moisture': { entity_id: 'number.m_min_moisture', state: '22', attributes: { min: 0, max: 100, step: 1, unit_of_measurement: '%' } },
        'number.m_max_moisture': { entity_id: 'number.m_max_moisture', state: '80', attributes: { min: 0, max: 100, step: 1, unit_of_measurement: '%' } },
      },
    };
    popup.plantConfig = { entity: 'plant.monstera', moisture_entity: 'sensor.m_moist' };
    document.getElementById('mount')!.appendChild(popup);
    await popup.open();
    popup._openSubSheet('moisture');
    await popup.updateComplete;
    const block = popup.shadowRoot!.querySelector('.slider-block.is-range')!;
    const hasChips = Boolean(block.querySelector('.range-chips-row'));
    const hasStrongRange = Boolean(block.querySelector('.slider-label-row strong'));
    const labelRect = block.querySelector('.slider-label-row')!.getBoundingClientRect();
    const sliderRect = block.querySelector('m3e-slider')!.getBoundingClientRect();
    popup.remove();
    return { hasChips, hasStrongRange, gapAboveSlider: sliderRect.top - labelRect.bottom };
  });
  expect(plantRes.hasChips).toBe(false);
  expect(plantRes.hasStrongRange).toBe(false);
  expect(plantRes.gapAboveSlider).toBeGreaterThanOrEqual(32);

  // #5a Alarmo Confirm title = "Arm" (no duplicate mode) + #5b Media Power removed + LinearProgress thumb visible & no stop dot
  const uiRes = await page.evaluate(async () => {
    const fn = (window as unknown as { __entitySupportsHeaderPower: (h: unknown, id: string) => boolean })
      .__entitySupportsHeaderPower;
    const mpPower = fn(
      { states: { 'media_player.tv': { entity_id: 'media_player.tv', state: 'playing', attributes: { supported_features: 384 } } } },
      'media_player.tv',
    );

    const alarmo = document.createElement('m3e-alarmo-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      open: () => void;
      _pendingAction: string;
      _subSheetKind: string;
      _subSheetRendered: boolean;
      _subSheetOpen: boolean;
      updateComplete: Promise<boolean>;
    };
    alarmo.entityId = 'alarm_control_panel.alarmo';
    alarmo.hass = {
      language: 'en',
      states: {
        'alarm_control_panel.alarmo': {
          entity_id: 'alarm_control_panel.alarmo',
          state: 'disarmed',
          attributes: { friendly_name: 'Alarmo', supported_features: 15 },
        },
      },
    };
    document.getElementById('mount')!.appendChild(alarmo);
    alarmo.open();
    alarmo._pendingAction = 'armed_night';
    alarmo._subSheetKind = 'confirm';
    alarmo._subSheetRendered = true;
    alarmo._subSheetOpen = true;
    await alarmo.updateComplete;
    const subTitle = alarmo.shadowRoot!.querySelector('m3e-sub-sheet')?.getAttribute('sheet-title');
    alarmo.remove();

    const checkLin = async (variant: 'wavy' | 'flat') => {
      const lp = document.createElement('m3e-linear-progress') as HTMLElement & {
        variant: string;
        interactive: boolean;
        animated: boolean;
        value: number;
        max: number;
        updateComplete: Promise<boolean>;
      };
      lp.variant = variant;
      lp.interactive = true;
      lp.animated = false; // paused!
      lp.value = 40;
      lp.max = 100;
      document.getElementById('mount')!.appendChild(lp);
      await lp.updateComplete;
      const hasThumb = Boolean(lp.shadowRoot!.querySelector('.lin-thumb'));
      const hasStop = Boolean(lp.shadowRoot!.querySelector('.lin-stop-dot'));
      lp.remove();
      return { hasThumb, hasStop };
    };

    const wavy = await checkLin('wavy');
    const flat = await checkLin('flat');
    return { mpPower, subTitle, wavy, flat };
  });
  expect(uiRes.mpPower).toBe(false);
  expect(uiRes.subTitle).toBe('Arm');
  expect(uiRes.wavy).toEqual({ hasThumb: true, hasStop: false });
  expect(uiRes.flat).toEqual({ hasThumb: true, hasStop: false });

  // #10 Alarm card shadow bleed on left side
  const alarmRes = await page.evaluate(async () => {
    const card = document.createElement('m3e-alarm-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({ type: 'custom:m3e-alarm-card', entity: 'sensor.echo_next_alarm' });
    card.hass = {
      language: 'en',
      states: {
        'sensor.echo_next_alarm': {
          entity_id: 'sensor.echo_next_alarm',
          state: new Date(Date.now() + 3600000).toISOString(),
          attributes: { friendly_name: 'Echo Alarm' },
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;
    const carousel = card.shadowRoot!.querySelector('.alarm-carousel') as HTMLElement | null;
    const padLeft = carousel ? parseFloat(getComputedStyle(carousel).paddingLeft) : 0;
    const marginLeft = carousel ? parseFloat(getComputedStyle(carousel).marginLeft) : 0;
    card.remove();
    return { padLeft, marginLeft };
  });
  expect(alarmRes.padLeft).toBeGreaterThanOrEqual(6);
  expect(alarmRes.marginLeft).toBeLessThanOrEqual(-6);

  // #12 Find Card & History: ha-map entities, hex path color, no position on marker wrapper
  const findRes = await page.evaluate(async () => {
    const hist = document.createElement('m3e-find-history-dialog') as HTMLElement & {
      hass: unknown;
      entityId: string;
      open: boolean;
      _stops: unknown[];
      _trailPoints: unknown[];
      _mountMapElement: () => void;
      _syncMapData: () => void;
      updateComplete: Promise<boolean>;
    };
    hist.entityId = 'device_tracker.keys';
    hist.hass = { language: 'it', themes: { darkMode: true }, states: {} };
    hist.open = true;
    document.getElementById('mount')!.appendChild(hist);
    await hist.updateComplete;
    hist._stops = [{ id: 's1', lat: 41.9, lon: 12.5, zone: 'Casa', startMs: 1, endMs: 2 }];
    hist._trailPoints = [
      { latitude: 41.9, longitude: 12.5 },
      { latitude: 41.91, longitude: 12.51 },
    ];
    hist._mountMapElement();
    hist._syncMapData();
    const map = hist.shadowRoot!.querySelector('ha-map') as HTMLElement & {
      paths?: Array<{ color?: string }>;
      editableLocations?: Array<{ element?: HTMLElement }>;
    };
    const pathColor = map?.paths?.[0]?.color ?? '';
    const markerPos = map?.editableLocations?.[0]?.element?.style.position ?? '';
    hist.remove();
    return { pathColor, markerPos };
  });
  expect(findRes.pathColor).toMatch(/^#[0-9a-fA-F]{6}$/);
  expect(findRes.markerPos).toBe('');
  expect(errors).toEqual([]);
});

test('Generate composite visual check tests/artifacts/bugfix-batch1-verify.png', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 960, height: 640 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/batch1-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __BATCH1_READY__?: boolean }).__BATCH1_READY__));

  await page.evaluate(async () => {
    document.getElementById('mount')!.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:24px;background:#131316;">
        <div style="background:#1f1f24;border-radius:24px;padding:20px;display:flex;flex-direction:column;gap:18px;">
          <div style="font-size:13px;color:#c4c6d0;font-weight:600;">#5b Media Seekbar (Paused · Wavy & Flat · No Stop Dot)</div>
          <m3e-linear-progress id="v-wavy" variant="wavy" interactive value="45" max="100"></m3e-linear-progress>
          <m3e-linear-progress id="v-flat" variant="flat" interactive value="62" max="100"></m3e-linear-progress>
        </div>
        <div style="background:#1f1f24;border-radius:24px;padding:20px;display:flex;flex-direction:column;gap:14px;">
          <div style="font-size:13px;color:#c4c6d0;font-weight:600;">#3 Plant Thresholds (Clean · Bubble Only on Drag)</div>
          <div style="font-size:13px;color:#c4c6d0;margin-bottom:34px;">Optimal range</div>
          <m3e-slider id="v-plant" mode="range" value-start="22" value-end="80" reference-value="48" unit="%"></m3e-slider>
        </div>
      </div>
    `;
    const w = document.getElementById('v-wavy') as HTMLElement & { animated: boolean };
    w.animated = false;
    const f = document.getElementById('v-flat') as HTMLElement & { animated: boolean };
    f.animated = false;
  });
  await page.waitForTimeout(200);
  await page.evaluate(() => {
    const p = document.getElementById('v-plant')!;
    p.shadowRoot!.querySelector('.m3e-value-indicator')?.classList.add('is-visible');
  });
  await page.waitForTimeout(120);

  const outDir = path.resolve(process.cwd(), 'tests/artifacts');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'bugfix-batch1-verify.png');
  await page.screenshot({ path: outPath, fullPage: true });
  expect(fs.existsSync(outPath)).toBe(true);
  await context.close();
});
