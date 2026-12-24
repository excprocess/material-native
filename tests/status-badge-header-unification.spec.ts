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
      import '/src/cards/m3e-status-badge.ts';
      import '/src/cards/m3e-status-card.ts';
      import '/src/cards/m3e-toggle-card.ts';
      import '/src/cards/m3e-light-card.ts';
      import '/src/editors/m3e-status-badge-editor.ts';
      import '/src/editors/m3e-status-card-editor.ts';
      import '/src/editors/m3e-popup-header-editor.ts';
      window.__UNIF_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-unif',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-unification-sandbox',
        configureServer(server) {
          server.middlewares.use('/__unif_test__', (_req, res) => {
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

test('Status Badge editor/runtime parity with Status Card & zero redundant Power header button on switch popups', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/__unif_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __UNIF_READY__?: boolean }).__UNIF_READY__ === true,
  );

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const hass: any = {
      language: 'en',
      themes: { darkMode: true },
      callService: async () => {},
      callWS: async () => [],
      entities: {
        'switch.desk_plug': { entity_id: 'switch.desk_plug', device_id: 'dev-plug' },
        'sensor.desk_power': { entity_id: 'sensor.desk_power', device_id: 'dev-plug' },
      },
      states: {
        'switch.desk_plug': {
          entity_id: 'switch.desk_plug',
          state: 'on',
          attributes: { friendly_name: 'Desk Plug' },
          last_changed: new Date().toISOString(),
        },
        'sensor.desk_power': {
          entity_id: 'sensor.desk_power',
          state: '42',
          attributes: { friendly_name: 'Desk Power', unit_of_measurement: 'W' },
        },
        'input_boolean.guest_mode': {
          entity_id: 'input_boolean.guest_mode',
          state: 'off',
          attributes: { friendly_name: 'Guest Mode' },
          last_changed: new Date().toISOString(),
        },
        'light.toggle_only': {
          entity_id: 'light.toggle_only',
          state: 'on',
          attributes: { friendly_name: 'Closet Light', supported_color_modes: ['onoff'] },
          last_changed: new Date().toISOString(),
        },
        'light.dimmer': {
          entity_id: 'light.dimmer',
          state: 'on',
          attributes: {
            friendly_name: 'Living Lamp',
            supported_color_modes: ['brightness'],
            brightness: 180,
          },
          last_changed: new Date().toISOString(),
        },
      },
    };

    const inspectHeader = (hdr: HTMLElement | null) => {
      const sr = hdr?.shadowRoot;
      const btns = Array.from(sr?.querySelectorAll('button') ?? []) as HTMLButtonElement[];
      const hasPower = btns.some(
        (b) =>
          b.classList.contains('is-power') ||
          b.getAttribute('aria-label')?.toLowerCase() === 'power' ||
          Boolean(b.querySelector('ha-icon[icon="mdi:power"]')),
      );
      const hasHistory = btns.some(
        (b) =>
          b.getAttribute('aria-label')?.toLowerCase() === 'history' ||
          b.getAttribute('aria-label')?.toLowerCase() === 'cronologia' ||
          Boolean(b.querySelector('ha-icon[icon="mdi:history"]')),
      );
      const titleText =
        sr?.querySelector('.m3e-ph-title, .m3e-ph-compact-title')?.textContent?.trim() ?? '';
      return { hasPower, hasHistory, titleText };
    };

    // 1. Status Badge Editor parity check
    const BadgeCtor = customElements.get('m3e-status-badge') as any;
    const badgeEditor = (await BadgeCtor.getConfigElement()) as any;
    badgeEditor.hass = hass;
    badgeEditor.setConfig({
      type: 'custom:m3e-status-badge',
      entity: 'switch.desk_plug',
      tap_action: 'popup',
    });
    mount.appendChild(badgeEditor);
    await badgeEditor.updateComplete;

    const badgeEditorTag = badgeEditor.tagName.toLowerCase();
    const hasHeaderEditor = Boolean(badgeEditor.shadowRoot?.querySelector('m3e-popup-header-editor'));
    const hasOptionalEditor = Boolean(badgeEditor.shadowRoot?.querySelector('m3e-optional-settings-editor'));
    const hasDynIconEditor = Boolean(badgeEditor.shadowRoot?.querySelector('m3e-dynamic-icon-editor'));
    const entityForm = badgeEditor.shadowRoot?.querySelector('ha-form') as any;
    const hasPopupTypeField = Boolean(
      Array.isArray(entityForm?.schema) && entityForm.schema.some((s: any) => s.name === 'popup_type'),
    );

    // Verify m3e-popup-header-editor default preview for switch.desk_plug has NO power button
    const hdrEd = badgeEditor.shadowRoot?.querySelector('m3e-popup-header-editor') as any;
    await hdrEd?.updateComplete;
    const editorDefaultIds: string[] = (hdrEd?._actions ?? []).map((a: any) => a.id ?? '');
    badgeEditor.remove();

    // 2. Status Badge runtime parity: popup_header + Optional (show_history_bar, show_device_entities) + switch has NO power button
    const badge = document.createElement('m3e-status-badge') as any;
    badge.hass = hass;
    badge.setConfig({
      type: 'custom:m3e-status-badge',
      entity: 'switch.desk_plug',
      tap_action: 'popup',
      popup_header: { title: 'Custom Badge Header' },
      show_history_bar: true,
      show_device_entities: true,
    });
    mount.appendChild(badge);
    await badge.updateComplete;
    (badge.shadowRoot?.querySelector('.m3e-badge') as HTMLElement)?.click();
    await new Promise((r) => setTimeout(r, 350));

    const delegatedHost = badge.shadowRoot?.querySelector('m3e-status-card') as any;
    const badgeHdr = inspectHeader(delegatedHost?.shadowRoot?.querySelector('m3e-popup-header'));
    const badgeHasTimeline = Boolean(delegatedHost?.shadowRoot?.querySelector('m3e-timeline-track'));
    const badgeHasToggleBody = Boolean(
      delegatedHost?.shadowRoot?.querySelector('m3e-toggle-control, .switch-track, .m3e-toggle'),
    );
    delegatedHost?.closePopup?.();
    await new Promise((r) => setTimeout(r, 350));
    badge.remove();

    // 3. Status Card with input_boolean.guest_mode: NO power button in header, History stays
    const statusCard = document.createElement('m3e-status-card') as any;
    statusCard.hass = hass;
    statusCard.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'input_boolean.guest_mode',
    });
    mount.appendChild(statusCard);
    await statusCard.updateComplete;
    await statusCard.openPopup();
    await new Promise((r) => setTimeout(r, 350));
    const statusBoolHdr = inspectHeader(statusCard.shadowRoot?.querySelector('m3e-popup-header'));
    statusCard.closePopup();
    await new Promise((r) => setTimeout(r, 350));
    statusCard.remove();

    // 4. Toggle Card with switch.desk_plug AND with dimmable light.dimmer: NEVER shows Power in header
    const toggleCard = document.createElement('m3e-toggle-card') as any;
    toggleCard.hass = hass;
    toggleCard.setConfig({
      type: 'custom:m3e-toggle-card',
      entity: 'light.dimmer',
    });
    mount.appendChild(toggleCard);
    await toggleCard.updateComplete;
    await toggleCard.openPopup?.();
    await new Promise((r) => setTimeout(r, 350));
    const toggleCardHdr = inspectHeader(toggleCard.shadowRoot?.querySelector('m3e-popup-header'));
    const toggleCardHasSwitch = Boolean(toggleCard.shadowRoot?.querySelector('m3e-toggle-control'));
    toggleCard.closePopup?.();
    await new Promise((r) => setTimeout(r, 350));
    toggleCard.remove();

    // 5. Light Card: dimmable light KEEPS Power in header; toggle-only light (`['onoff']`) omits Power
    const lightDim = document.createElement('m3e-light-card') as any;
    lightDim.hass = hass;
    lightDim.setConfig({ type: 'custom:m3e-light-card', entity: 'light.dimmer' });
    mount.appendChild(lightDim);
    await lightDim.updateComplete;
    await lightDim.openPopup?.();
    await new Promise((r) => setTimeout(r, 350));
    const dimLightHdr = inspectHeader(lightDim.shadowRoot?.querySelector('m3e-popup-header'));
    lightDim.closePopup?.();
    await new Promise((r) => setTimeout(r, 350));
    lightDim.remove();

    const lightOnOff = document.createElement('m3e-light-card') as any;
    lightOnOff.hass = hass;
    lightOnOff.setConfig({ type: 'custom:m3e-light-card', entity: 'light.toggle_only' });
    mount.appendChild(lightOnOff);
    await lightOnOff.updateComplete;
    await lightOnOff.openPopup?.();
    await new Promise((r) => setTimeout(r, 350));
    const onOffLightHdr = inspectHeader(lightOnOff.shadowRoot?.querySelector('m3e-popup-header'));
    lightOnOff.closePopup?.();
    await new Promise((r) => setTimeout(r, 350));
    lightOnOff.remove();

    return {
      badgeEditorTag,
      hasHeaderEditor,
      hasOptionalEditor,
      hasDynIconEditor,
      hasPopupTypeField,
      editorDefaultIds,
      badgeHdr,
      badgeHasTimeline,
      badgeHasToggleBody,
      statusBoolHdr,
      toggleCardHdr,
      toggleCardHasSwitch,
      dimLightHdr,
      onOffLightHdr,
    };
  });

  // Editor parity assertions
  expect(res.badgeEditorTag).toBe('m3e-status-badge-editor');
  expect(res.hasHeaderEditor).toBe(true);
  expect(res.hasOptionalEditor).toBe(true);
  expect(res.hasDynIconEditor).toBe(true);
  expect(res.hasPopupTypeField).toBe(true);
  expect(res.editorDefaultIds).not.toContain('power');
  expect(res.editorDefaultIds).toContain('history');

  // Badge runtime parity + switch header power removal
  expect(res.badgeHdr.titleText).toBe('Custom Badge Header');
  expect(res.badgeHdr.hasPower).toBe(false);
  expect(res.badgeHdr.hasHistory).toBe(true);
  expect(res.badgeHasTimeline).toBe(true);
  expect(res.badgeHasToggleBody).toBe(true);

  // Status Card input_boolean: no power, keeps history
  expect(res.statusBoolHdr.hasPower).toBe(false);
  expect(res.statusBoolHdr.hasHistory).toBe(true);

  // Toggle Card (even with dimmable light): no power, keeps switch in body
  expect(res.toggleCardHdr.hasPower).toBe(false);
  expect(res.toggleCardHasSwitch).toBe(true);

  // Light Card: dimmable keeps power, toggle-only omits power
  expect(res.dimLightHdr.hasPower).toBe(true);
  expect(res.onOffLightHdr.hasPower).toBe(false);

  expect(pageErrors).toEqual([]);
});
