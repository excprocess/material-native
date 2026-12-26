import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

let viteServer: ViteDevServer;
let baseUrl = '';

const SANDBOX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      :root {
        --md-sys-color-primary: #6750A4;
        --md-sys-color-outline-variant: #CAC4D0;
        --md-sys-color-surface: #141218;
        --md-sys-color-surface-container: #211F26;
        --md-sys-color-surface-container-low: #1D1B20;
        --md-sys-color-surface-container-high: #2B2930;
        --md-sys-color-on-surface: #E6E0E9;
        --md-sys-color-on-surface-variant: #CAC4D0;
      }
      body { margin: 0; padding: 16px; background: #141218; color: #E6E0E9; font-family: system-ui, sans-serif; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-status-card.ts';
      import '/src/editors/m3e-optional-settings-editor.ts';
      window.__OPT_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-opt',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-opt-sandbox',
        configureServer(server) {
          server.middlewares.use('/__opt_test__', (_req, res) => {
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

test('Optional positive opt-in (default false) & Desktop dynamic single vs 2-pane width', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/__opt_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { __OPT_READY__?: boolean }).__OPT_READY__ === true);

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const hass: any = {
      language: 'en',
      themes: { darkMode: true },
      devices: { dev_env: { id: 'dev_env', name: 'Climate Sensor' } },
      entities: {
        'sensor.room_hum': { entity_id: 'sensor.room_hum', device_id: 'dev_env' },
        'sensor.room_temp': { entity_id: 'sensor.room_temp', device_id: 'dev_env' },
        'sensor.room_energy': { entity_id: 'sensor.room_energy', device_id: 'dev_env' },
        'sensor.room_batt': { entity_id: 'sensor.room_batt', device_id: 'dev_env' },
        'select.room_mode': { entity_id: 'select.room_mode', device_id: 'dev_env' },
      },
      states: {
        'sensor.room_hum': { entity_id: 'sensor.room_hum', state: '54', attributes: { friendly_name: 'Humidity', device_class: 'humidity', unit_of_measurement: '%' } },
        'sensor.room_temp': { entity_id: 'sensor.room_temp', state: '16.4', attributes: { friendly_name: 'Temperature', device_class: 'temperature', unit_of_measurement: '°C' } },
        'sensor.room_energy': { entity_id: 'sensor.room_energy', state: '12.5', attributes: { friendly_name: 'Energy', device_class: 'energy', unit_of_measurement: 'kWh' } },
        'sensor.room_batt': { entity_id: 'sensor.room_batt', state: '88', attributes: { friendly_name: 'Battery', device_class: 'battery', unit_of_measurement: '%' } },
        'select.room_mode': { entity_id: 'select.room_mode', state: 'Eco', attributes: { friendly_name: 'Mode', options: ['Eco', 'Turbo'] } },
      },
      callService: async () => ({}),
      callWS: async () => ({}),
    };

    // 1. Verify Optional editor labels are all positive ("Show ..."), zero "Disable ...", and include show_device_entities
    const optEd = document.createElement('m3e-optional-settings-editor') as any;
    optEd.hass = hass;
    optEd.options = [
      'show_device_selectors',
      'show_device_entities',
      'show_env_charts',
      'show_battery_chart',
      'show_history_bar',
    ];
    mount.replaceChildren(optEd);
    await optEd.updateComplete;
    const labels = optEd.options.map((k: string) => optEd._computeLabel({ name: k }));

    // 2. Humidity sensor with default config (all Optional flags false)
    const card = document.createElement('m3e-status-card') as any;
    card.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.room_hum' });
    card.hass = hass;
    mount.replaceChildren(card);
    await card.updateComplete;
    card.openPopup?.();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 150));

    const getPopupMetrics = () => {
      const dlg = card.shadowRoot?.querySelector('m3e-dialog') as any;
      const surface = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
      const hero = card.shadowRoot?.querySelector('.sensor-hero, .sensor-ring') as HTMLElement | null;
      const sRect = surface?.getBoundingClientRect();
      const hRect = hero?.getBoundingClientRect();
      const surfaceCenterX = sRect ? sRect.left + sRect.width / 2 : 0;
      const heroCenterX = hRect ? hRect.left + hRect.width / 2 : 0;
      return {
        surfaceWidth: sRect?.width ?? 0,
        centerDelta: Math.abs(heroCenterX - surfaceCenterX),
        hasEnvChart: Boolean(card.shadowRoot?.querySelector('m3e-history-chart')),
        hasTimeline: Boolean(card.shadowRoot?.querySelector('m3e-timeline-track')),
        hasDeviceSelectors: Boolean(card.shadowRoot?.querySelector('m3e-device-selectors')),
        siblingCount: card.shadowRoot?.querySelectorAll('.modular-stack .sibling-row, .modular-stack button').length ?? 0,
        siblingText: card.shadowRoot?.querySelector('.modular-stack')?.textContent ?? '',
      };
    };

    const mDefault = getPopupMetrics();

    // 3. Enable show_device_entities -> Temperature & Energy appear, Battery still hidden
    card.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.room_hum', show_device_entities: true });
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    const mEntities = getPopupMetrics();

    // 4. Enable show_battery_chart -> Battery appears
    card.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.room_hum', show_battery_chart: true });
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    const mBattery = getPopupMetrics();

    // 5. Enable show_env_charts -> 2-column desktop split-pane (width > 580)
    card.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.room_hum', show_env_charts: true });
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const mEnvChart = getPopupMetrics();

    card.remove();
    return { labels, mDefault, mEntities, mBattery, mEnvChart };
  });

  // Positive concise labels check (no negative "Disable" / "Hide" wording)
  expect(res.labels.length).toBeGreaterThanOrEqual(4);
  expect(res.labels.some((l: string) => /Disable|Hide/i.test(l))).toBe(false);
  expect(res.labels.some((l: string) => /device entities/i.test(l))).toBe(true);

  // Default: compact single column centered, zero optional extras
  expect(res.mDefault.hasEnvChart).toBe(false);
  expect(res.mDefault.hasTimeline).toBe(false);
  expect(res.mDefault.hasDeviceSelectors).toBe(false);
  expect(res.mDefault.siblingCount).toBe(0);
  expect(res.mDefault.surfaceWidth).toBeGreaterThan(280);
  expect(res.mDefault.surfaceWidth).toBeLessThanOrEqual(480);
  expect(res.mDefault.centerDelta).toBeLessThanOrEqual(16);

  // show_device_entities: true -> shows Temperature/Energy, NOT Battery
  expect(res.mEntities.siblingText).toContain('Temperature');
  expect(res.mEntities.siblingText).not.toContain('Battery');

  // show_battery_chart: true -> shows Battery, NOT Temperature
  expect(res.mBattery.siblingText).toContain('Battery');
  expect(res.mBattery.siblingText).not.toContain('Temperature');

  // show_env_charts: true -> transitions cleanly to 2-column desktop split-pane
  expect(res.mEnvChart.hasEnvChart).toBe(true);
  expect(res.mEnvChart.surfaceWidth).toBeGreaterThan(580);

  expect(pageErrors).toEqual([]);
});
