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
        --md-sys-color-primary-container: #38497e;
        --md-sys-color-on-primary-container: #dbe1ff;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-error: #ffb4ab;
      }
      html, body {
        margin: 0;
        padding: 16px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
      ha-card {
        display: block;
        background: var(--md-sys-color-surface-container);
        border-radius: 28px;
      }
    </style>
  </head>
  <body>
    <div id="mount" style="max-width: 420px;"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        class HaIconStub extends HTMLElement {
          set icon(v) { this.setAttribute('icon', v || ''); }
          get icon() { return this.getAttribute('icon') || ''; }
        }
        customElements.define('ha-icon', HaIconStub);
      }
      if (!customElements.get('ha-map')) {
        class HaMapStub extends HTMLElement {
          connectedCallback() {
            if (!this.shadowRoot) {
              const sr = this.attachShadow({ mode: 'open' });
              sr.innerHTML = '<div class="leaflet-tile-loaded" style="width:100%;height:100%;background:radial-gradient(circle at 50% 50%, #2a3140, #191d26)"></div>';
            }
          }
          fitMap() { window.__FIT_MAP_CALLS__ = (window.__FIT_MAP_CALLS__ || 0) + 1; }
        }
        customElements.define('ha-map', HaMapStub);
      }
      import '/src/cards/m3e-glance-card.ts';
      import '/src/cards/m3e-people-card.ts';
      import '/src/editors/m3e-glance-card-editor.ts';
      import '/src/editors/m3e-people-card-editor.ts';
      import '/src/editors/m3e-badge-config-editor.ts';
      window.__READY__ = true;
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
        name: 'glance-people-sandbox',
        configureServer(server) {
          server.middlewares.use('/gp-sandbox.html', (_req, res) => {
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

test('m3e-badge-config-editor: zero raw HTML <select>/<input>/<textarea> across all modes & rules', async ({
  page,
}) => {
  await page.goto(`${baseUrl}/gp-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __READY__?: boolean }).__READY__));

  const res = await page.evaluate(async () => {
    const ed = document.createElement('m3e-badge-config-editor') as HTMLElement & {
      hass: unknown;
      context: string;
      value: unknown;
      updateComplete: Promise<boolean>;
    };
    ed.hass = { language: 'it', states: {} };
    ed.context = 'people';
    document.getElementById('mount')!.appendChild(ed);

    const modes = [
      { mode: 'none' },
      { mode: 'zone_icon', show_when_away: true },
      { mode: 'dot', condition: { operator: 'below', value: '20' } },
      {
        mode: 'attribute',
        prefix: '~',
        max_count: 99,
        rules: [{ condition: { operator: 'above', value: '5' }, tone: 'error', variant: 'text' }],
      },
      { mode: 'template', template: '{{ 1 }}' },
    ];

    const checks: Array<{ mode: string; rawInputs: number; haForms: number }> = [];
    for (const val of modes) {
      ed.value = val;
      await ed.updateComplete;
      checks.push({
        mode: val.mode,
        rawInputs: ed.shadowRoot!.querySelectorAll('select, input, textarea').length,
        haForms: ed.shadowRoot!.querySelectorAll('ha-form').length,
      });
    }
    return checks;
  });

  for (const row of res) {
    expect(row.rawInputs).toBe(0);
    expect(row.haForms).toBeGreaterThanOrEqual(1);
  }
});

test('m3e-glance-card: non-transparent inset (no clipping), zero left fade at scrollLeft=0, popup & Optional delegation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/gp-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __READY__?: boolean }).__READY__));

  const res = await page.evaluate(async () => {
    const hass = {
      language: 'it',
      themes: { darkMode: true },
      callService: () => {},
      callWS: async () => ({}),
      entities: {
        'sensor.temp': { entity_id: 'sensor.temp', device_id: 'dev_1' },
        'select.temp_mode': { entity_id: 'select.temp_mode', device_id: 'dev_1' },
        'sensor.temp_battery': { entity_id: 'sensor.temp_battery', device_id: 'dev_1' },
      },
      states: {
        'sensor.temp': {
          entity_id: 'sensor.temp',
          state: '21.5',
          attributes: { friendly_name: 'Salotto', unit_of_measurement: '°C', device_class: 'temperature' },
        },
        'select.temp_mode': {
          entity_id: 'select.temp_mode',
          state: 'Auto',
          attributes: { friendly_name: 'Modalità', options: ['Auto', 'Eco'] },
        },
        'sensor.temp_battery': {
          entity_id: 'sensor.temp_battery',
          state: '82',
          attributes: { friendly_name: 'Batteria', device_class: 'battery', unit_of_measurement: '%' },
        },
        'sensor.hum': {
          entity_id: 'sensor.hum',
          state: '48',
          attributes: { friendly_name: 'Umidità', unit_of_measurement: '%', device_class: 'humidity' },
        },
        'sensor.aqi': {
          entity_id: 'sensor.aqi',
          state: '24',
          attributes: { friendly_name: 'Qualità aria' },
        },
        'sensor.power': {
          entity_id: 'sensor.power',
          state: '420',
          attributes: { friendly_name: 'Consumo', unit_of_measurement: 'W' },
        },
      },
    };

    const card = document.createElement('m3e-glance-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({
      type: 'custom:m3e-glance-card',
      transparent: false,
      items: [
        {
          entity: 'sensor.temp',
          tap_action: 'popup',
          popup_type: 'sensor',
          show_device_selectors: true,
          show_battery_chart: true,
        },
        { entity: 'sensor.hum' },
        { entity: 'sensor.aqi' },
        { entity: 'sensor.power' },
      ],
    });
    card.hass = hass;
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 80));

    const haCard = card.shadowRoot!.querySelector('ha-card') as HTMLElement;
    const strip = card.shadowRoot!.querySelector('.glance-strip') as HTMLElement;
    const firstIcon = card.shadowRoot!.querySelector('.icon-circle') as HTMLElement;
    const cardRect = haCard.getBoundingClientRect();
    const iconRect = firstIcon.getBoundingClientRect();

    // Tap first item -> opens delegated <m3e-status-card .popupOnly=${true}> with forwarded Optional flags
    (card.shadowRoot!.querySelector('.glance-item') as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const popupHost = card.shadowRoot!.querySelector('m3e-status-card') as HTMLElement & {
      _config?: Record<string, unknown>;
      _popupOpen?: boolean;
    };

    // Check glance editor mounts <m3e-optional-settings-editor> and popup_type when tap_action='popup'
    const editor = document.createElement('m3e-glance-card-editor') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    editor.hass = hass;
    editor.setConfig({
      type: 'custom:m3e-glance-card',
      items: [{ entity: 'sensor.temp', tap_action: 'popup', show_device_selectors: true }],
    });
    document.getElementById('mount')!.appendChild(editor);
    await editor.updateComplete;

    return {
      leftInset: Math.round(iconRect.left - cardRect.left),
      fadeLeftAttr: strip.hasAttribute('data-fade-left'),
      fadeLeftVar: strip.style.getPropertyValue('--_m3e-fade-l'),
      delegatedPopupOpen: Boolean(popupHost?._popupOpen),
      delegatedShowSelectors: Boolean(popupHost?._config?.show_device_selectors),
      delegatedShowBattery: Boolean(popupHost?._config?.show_battery_chart),
      editorHasOptional: Boolean(editor.shadowRoot!.querySelector('m3e-optional-settings-editor')),
      editorHasHeader: Boolean(editor.shadowRoot!.querySelector('m3e-popup-header-editor')),
    };
  });

  expect(res.leftInset).toBeGreaterThanOrEqual(16);
  expect(res.fadeLeftAttr).toBe(false);
  expect(Number(res.fadeLeftVar || '0')).toBe(0);
  expect(res.delegatedPopupOpen).toBe(true);
  expect(res.delegatedShowSelectors).toBe(true);
  expect(res.delegatedShowBattery).toBe(true);
  expect(res.editorHasOptional).toBe(true);
  expect(res.editorHasHeader).toBe(true);
});

test('m3e-people-card: 1:1 M3E map popup inside <m3e-dialog>, status-only pill, symmetric X/i, avatar marker & micro-footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/gp-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __READY__?: boolean }).__READY__));

  const res = await page.evaluate(async () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const card = document.createElement('m3e-people-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({
      type: 'custom:m3e-people-card',
      items: [{ entity: 'person.gianluca', tap_action: 'popup' }],
    });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'person.gianluca': {
          entity_id: 'person.gianluca',
          state: 'not_home',
          last_updated: fiveMinAgo,
          attributes: {
            friendly_name: 'Gianluca',
            latitude: 41.9028,
            longitude: 12.4964,
            gps_accuracy: 18,
            battery_level: 16,
          },
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    (card.shadowRoot!.querySelector('.person-item') as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 320));

    const m3eDialog = card.shadowRoot!.querySelector('m3e-dialog');
    const rawDialog = card.shadowRoot!.querySelector('dialog');
    const frame = card.shadowRoot!.querySelector('.map-popup-frame') as HTMLElement;
    const frameRect = frame.getBoundingClientRect();
    const closeBtn = card.shadowRoot!.querySelector('.close-btn') as HTMLElement;
    const infoBtn = card.shadowRoot!.querySelector('.info-btn') as HTMLElement;
    const closeRect = closeBtn.getBoundingClientRect();
    const infoRect = infoBtn.getBoundingClientRect();
    const statusPill = card.shadowRoot!.querySelector('.map-status-pill') as HTMLElement;
    const avatarPin = card.shadowRoot!.querySelector('.map-avatar-pin') as HTMLElement;
    const accuracyRing = card.shadowRoot!.querySelector('.map-accuracy-ring') as HTMLElement;
    const metaPill = card.shadowRoot!.querySelector('.map-meta-pill') as HTMLElement;
    const lowBattery = card.shadowRoot!.querySelector('.map-meta-battery.is-low');
    const recenterBtn = card.shadowRoot!.querySelector('.recenter-btn') as HTMLElement;
    const directionsBtn = card.shadowRoot!.querySelector('.directions-btn') as HTMLAnchorElement;

    recenterBtn.click();

    return {
      usesM3eDialog: Boolean(m3eDialog),
      hasRawDialog: Boolean(rawDialog),
      frameW: Math.round(frameRect.width),
      frameH: Math.round(frameRect.height),
      aspectDiff: Math.abs(frameRect.width - frameRect.height),
      insetLeft: Math.round(closeRect.left - frameRect.left),
      insetRight: Math.round(frameRect.right - infoRect.right),
      insetTopDiff: Math.abs(closeRect.top - infoRect.top),
      statusText: statusPill.textContent?.trim() ?? '',
      hasAvatarPin: Boolean(avatarPin),
      hasAccuracyRing: Boolean(accuracyRing),
      metaText: metaPill.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      hasLowBatteryTint: Boolean(lowBattery),
      hasDirectionsHref: Boolean(directionsBtn?.href.includes('google.com/maps')),
      fitMapCalls: (window as unknown as { __FIT_MAP_CALLS__?: number }).__FIT_MAP_CALLS__ ?? 0,
    };
  });

  expect(res.usesM3eDialog).toBe(true);
  expect(res.hasRawDialog).toBe(false);
  expect(res.frameW).toBeGreaterThanOrEqual(300);
  expect(res.aspectDiff).toBeLessThanOrEqual(4);
  expect(Math.abs(res.insetLeft - res.insetRight)).toBeLessThanOrEqual(2);
  expect(res.insetTopDiff).toBeLessThanOrEqual(2);
  expect(res.statusText).toBe('Fuori casa');
  expect(res.statusText).not.toContain('Gianluca');
  expect(res.hasAvatarPin).toBe(true);
  expect(res.hasAccuracyRing).toBe(true);
  expect(res.metaText).toContain('5 min fa');
  expect(res.metaText).toContain('16%');
  expect(res.hasLowBatteryTint).toBe(true);
  expect(res.hasDirectionsHref).toBe(true);
  expect(res.fitMapCalls).toBeGreaterThanOrEqual(1);
});
