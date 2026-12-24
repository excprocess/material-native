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
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-status-card.ts';
      import '/src/cards/m3e-status-badge.ts';
      import '/src/editors/m3e-popup-header-editor.ts';
      import '/src/editors/m3e-status-badge-editor.ts';
      import '/src/utils/history-style.ts';
      window.__HSUB_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-hsub',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-header-sub-actions-sandbox',
        configureServer(server) {
          server.middlewares.use('/__hsub_test__', (_req, res) => {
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
  test(`Header sub-popup actions & history styles (${vp.name} ${vp.width}x${vp.height})`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${baseUrl}/__hsub_test__`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => (window as unknown as { __HSUB_READY__?: boolean }).__HSUB_READY__ === true,
    );

    const res = await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';

      const hass: any = {
        language: 'en',
        themes: { darkMode: true },
        callService: async () => {},
        callWS: async () => ({}),
        entities: {
          'sensor.room_temp': { entity_id: 'sensor.room_temp', device_id: 'dev-1' },
          'select.room_mode': { entity_id: 'select.room_mode', device_id: 'dev-1' },
          'switch.desk_plug': { entity_id: 'switch.desk_plug', device_id: 'dev-2' },
          'media_player.living': { entity_id: 'media_player.living', device_id: 'dev-3' },
          'remote.living_tv': { entity_id: 'remote.living_tv', device_id: 'dev-3' },
        },
        devices: {
          'dev-1': { id: 'dev-1', name: 'Room Sensor' },
        },
        states: {
          'sensor.room_temp': {
            entity_id: 'sensor.room_temp',
            state: '22.4',
            attributes: { friendly_name: 'Room Temp', device_class: 'temperature', unit_of_measurement: '°C' },
          },
          'sensor.phone_battery': {
            entity_id: 'sensor.phone_battery',
            state: '76',
            attributes: { friendly_name: 'Phone Battery', device_class: 'battery', unit_of_measurement: '%' },
          },
          'sensor.home_energy': {
            entity_id: 'sensor.home_energy',
            state: '14.2',
            attributes: {
              friendly_name: 'Home Energy',
              device_class: 'energy',
              state_class: 'total_increasing',
              unit_of_measurement: 'kWh',
            },
          },
          'binary_sensor.front_door': {
            entity_id: 'binary_sensor.front_door',
            state: 'off',
            attributes: { friendly_name: 'Front Door', device_class: 'door' },
          },
          'select.room_mode': {
            entity_id: 'select.room_mode',
            state: 'Eco',
            attributes: { friendly_name: 'Room Mode', options: ['Eco', 'Comfort', 'Boost'] },
          },
          'switch.desk_plug': {
            entity_id: 'switch.desk_plug',
            state: 'on',
            attributes: { friendly_name: 'Desk Plug' },
          },
          'media_player.living': {
            entity_id: 'media_player.living',
            state: 'playing',
            attributes: {
              friendly_name: 'Living Speaker',
              source: 'Spotify',
              source_list: ['Spotify', 'TV', 'Bluetooth'],
              volume_level: 0.4,
              supported_features: 128 | 256 | 2048,
            },
          },
          'remote.living_tv': {
            entity_id: 'remote.living_tv',
            state: 'on',
            attributes: { friendly_name: 'Living TV Remote' },
          },
        },
      };

      // 1. Editor checks: action list + dynamic Auto history_style detection for 4 entity types (Tap & Hold)
      const ed = document.createElement('m3e-popup-header-editor') as any;
      ed.hass = hass;
      ed.entityId = 'sensor.room_temp';
      mount.appendChild(ed);
      await ed.updateComplete;

      const buildSchema = (entityId: string, holdEntityId?: string) => {
        const row = {
          shape: 'icon_transparent',
          icon: 'mdi:history',
          label: '',
          aria_label: '',
          state_entity: '',
          tap_action_type: 'm3e-history',
          tap_entity: entityId,
          tap_history_style: 'auto',
          tap_navigation_path: '',
          tap_url_path: '',
          tap_service: '',
          tap_service_entity: '',
          tap_card_action: '',
          hold_action_type: holdEntityId ? 'm3e-history' : 'none',
          hold_entity: holdEntityId ?? '',
          hold_history_style: 'auto',
          hold_navigation_path: '',
          hold_url_path: '',
          hold_service: '',
          hold_service_entity: '',
          hold_card_action: '',
        };
        return ed._buildActionSchema(row) as Array<any>;
      };

      const tempSchema = buildSchema('sensor.room_temp', 'sensor.phone_battery');
      const tapActionOpts: string[] =
        tempSchema.find((f) => f.name === 'tap_action_type')?.selector?.select?.options?.map((o: any) => o.value) ?? [];
      const autoTempLabel =
        tempSchema.find((f) => f.name === 'tap_history_style')?.selector?.select?.options?.[0]?.label ?? '';
      const autoHoldBattLabel =
        tempSchema.find((f) => f.name === 'hold_history_style')?.selector?.select?.options?.[0]?.label ?? '';
      const autoEnergyLabel =
        buildSchema('sensor.home_energy').find((f) => f.name === 'tap_history_style')?.selector?.select?.options?.[0]?.label ?? '';
      const autoDoorLabel =
        buildSchema('binary_sensor.front_door').find((f) => f.name === 'tap_history_style')?.selector?.select?.options?.[0]?.label ?? '';
      ed.remove();

      // 2. Runtime sub-sheets via <m3e-status-card> with custom header buttons
      const card = document.createElement('m3e-status-card') as any;
      card.hass = hass;
      card.setConfig({
        type: 'custom:m3e-status-card',
        entity: 'sensor.room_temp',
        show_device_selectors: false,
        header: {
          actions: [
            { id: 'h-auto', shape: 'icon_transparent', icon: 'mdi:history', tap_action: { action: 'm3e-history' } },
            { id: 'h-cap', shape: 'icon_transparent', icon: 'mdi:chart-bar', tap_action: { action: 'm3e-history', entity: 'sensor.home_energy', history_style: 'capsule' } },
            { id: 'h-bat', shape: 'icon_transparent', icon: 'mdi:battery', tap_action: { action: 'm3e-history', entity: 'sensor.phone_battery', history_style: 'battery' } },
            { id: 'h-ms', shape: 'icon_transparent', icon: 'mdi:timeline', tap_action: { action: 'm3e-history', entity: 'binary_sensor.front_door', history_style: 'multistate' } },
            { id: 'dev-sel', shape: 'icon_transparent', icon: 'mdi:tune', tap_action: { action: 'm3e-device-selectors' } },
            { id: 'ent-pop', shape: 'icon_transparent', icon: 'mdi:power-socket-eu', tap_action: { action: 'm3e-entity-popup', entity: 'switch.desk_plug' } },
            { id: 'rem', shape: 'icon_transparent', icon: 'mdi:remote', tap_action: { action: 'm3e-remote', entity: 'remote.living_tv' } },
            { id: 'cast', shape: 'icon_transparent', icon: 'mdi:cast', tap_action: { action: 'm3e-cast', entity: 'media_player.living' } },
          ],
        },
      });
      mount.appendChild(card);
      await card.updateComplete;
      await card.openPopup();
      await new Promise((r) => setTimeout(r, 350));

      const dlg = card.shadowRoot!.querySelector('m3e-dialog') as any;
      const hdr = card.shadowRoot!.querySelector('m3e-popup-header') as any;
      const actionBtns = Array.from(
        hdr.shadowRoot!.querySelectorAll('.m3e-ph-actions button'),
      ) as HTMLButtonElement[];

      const clickAndInspect = async (idx: number, selector: string) => {
        actionBtns[idx].click();
        await new Promise((r) => setTimeout(r, 350));
        const host = dlg.shadowRoot!.querySelector('m3e-header-action-sheet') as any;
        const subSheet = host?.shadowRoot?.querySelector('m3e-sub-sheet') as any;
        const found = Boolean(host?.shadowRoot?.querySelector(selector));
        const isOpen = Boolean(subSheet?.open);
        return { found, isOpen, host, subSheet };
      };

      const hAuto = await clickAndInspect(0, 'm3e-history-chart');
      const hCap = await clickAndInspect(1, 'm3e-history-card');
      const hBat = await clickAndInspect(2, 'm3e-battery-chart');
      const hMs = await clickAndInspect(3, 'm3e-multistate-popup');
      const devSel = await clickAndInspect(4, 'm3e-device-selectors');
      const devSelCount =
        devSel.host?.shadowRoot
          ?.querySelector('m3e-device-selectors')
          ?.shadowRoot?.querySelectorAll('m3e-single-selector').length ?? 0;

      const entPop = await clickAndInspect(5, 'm3e-status-card');
      // Close sub-sheet via its back/close button and verify parent dialog stays open!
      const closeBtn = entPop.subSheet?.shadowRoot?.querySelector('.close-btn') as HTMLElement | null;
      closeBtn?.click();
      await new Promise((r) => setTimeout(r, 400));
      const parentStillOpenAfterSubClose = Boolean(dlg.open);

      const rem = await clickAndInspect(6, 'm3e-remote-card');
      const cast = await clickAndInspect(7, 'm3e-media-popup');

      card.closePopup();
      await new Promise((r) => setTimeout(r, 350));
      card.remove();

      return {
        tapActionOpts,
        autoTempLabel,
        autoHoldBattLabel,
        autoEnergyLabel,
        autoDoorLabel,
        hAuto: hAuto.found && hAuto.isOpen,
        hCap: hCap.found && hCap.isOpen,
        hBat: hBat.found && hBat.isOpen,
        hMs: hMs.found && hMs.isOpen,
        devSel: devSel.found && devSel.isOpen,
        devSelCount,
        entPop: entPop.found && entPop.isOpen,
        parentStillOpenAfterSubClose,
        rem: rem.found && rem.isOpen,
        cast: cast.found && cast.isOpen,
      };
    });

    // Editor assertions
    expect(res.tapActionOpts).toContain('m3e-history');
    expect(res.tapActionOpts).toContain('m3e-device-selectors');
    expect(res.tapActionOpts).toContain('m3e-entity-popup');
    expect(res.tapActionOpts).toContain('m3e-remote');
    expect(res.tapActionOpts).toContain('m3e-cast');
    expect(res.tapActionOpts).not.toContain('m3e-device-entities');
    expect(res.autoTempLabel).toContain('Line & Dots');
    expect(res.autoHoldBattLabel).toContain('Battery Discharge');
    expect(res.autoEnergyLabel).toContain('Capsule Bars');
    expect(res.autoDoorLabel).toContain('Multistate Timeline');

    // Runtime assertions
    expect(res.hAuto).toBe(true);
    expect(res.hCap).toBe(true);
    expect(res.hBat).toBe(true);
    expect(res.hMs).toBe(true);
    expect(res.devSel).toBe(true);
    expect(res.devSelCount).toBe(1);
    expect(res.entPop).toBe(true);
    expect(res.parentStillOpenAfterSubClose).toBe(true);
    expect(res.rem).toBe(true);
    expect(res.cast).toBe(true);
    expect(pageErrors).toEqual([]);
  });
}
