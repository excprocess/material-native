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
        --md-sys-color-primary-container: #38497e;
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1e1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { max-width: 400px; margin: 0 auto; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      // Stub <ha-map> before card imports so HA 2026.10+ API is exercised cleanly
      if (!customElements.get('ha-map')) {
        class StubHaMap extends HTMLElement {
          constructor() {
            super();
            this.attachShadow({ mode: 'open' });
            this._entities = [];
            this._paths = [];
            this._editableLocations = [];
            this.fitMapCalls = 0;
            this.fitBoundsCalls = 0;
          }
          set entities(v) { this._entities = v; }
          get entities() { return this._entities; }
          set paths(v) { this._paths = v; }
          get paths() { return this._paths; }
          set editableLocations(v) {
            this._editableLocations = v || [];
            this.shadowRoot.innerHTML = '';
            const wrap = document.createElement('div');
            wrap.className = 'stub-markers';
            for (const loc of this._editableLocations) {
              if (loc.element) wrap.appendChild(loc.element);
            }
            this.shadowRoot.appendChild(wrap);
          }
          get editableLocations() { return this._editableLocations; }
          fitMap() { this.fitMapCalls++; }
          fitBounds() { this.fitBoundsCalls++; }
        }
        customElements.define('ha-map', StubHaMap);
      }

      import '/src/cards/m3e-find-card.ts';
      import '/src/editors/m3e-find-card-editor.ts';
      window.__FIND_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-find',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-find-sandbox',
        configureServer(server) {
          server.middlewares.use('/__find_test__', (_req, res) => {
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
  test(`m3e-find-card (${vp.name} ${vp.width}x${vp.height}): single, carousel, history dialog, editor, zero One UI`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${baseUrl}/__find_test__`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => (window as unknown as { __FIND_READY__?: boolean }).__FIND_READY__ === true,
    );

    const res = await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';

      const serviceCalls: Array<{ domain: string; service: string; data: any }> = [];
      const now = Date.now();
      const isoAgo = (mins: number) => new Date(now - mins * 60000).toISOString();

      let historyMode: 'many' | 'two' = 'many';

      const makeHass = (ringOn = false): any => ({
        language: 'it',
        themes: { darkMode: true },
        entities: {
          'device_tracker.galaxy_s24': { entity_id: 'device_tracker.galaxy_s24', device_id: 'dev-s24', platform: 'smartthings_find' },
          'button.galaxy_s24_update_location': { entity_id: 'button.galaxy_s24_update_location', device_id: 'dev-s24', platform: 'smartthings_find' },
          'switch.galaxy_s24_ring': { entity_id: 'switch.galaxy_s24_ring', device_id: 'dev-s24', platform: 'smartthings_find' },
          'sensor.galaxy_s24_battery': { entity_id: 'sensor.galaxy_s24_battery', device_id: 'dev-s24', platform: 'smartthings_find' },
          'sensor.galaxy_s24_direction': { entity_id: 'sensor.galaxy_s24_direction', device_id: 'dev-s24', platform: 'smartthings_find' },
          'sensor.galaxy_s24_connection': { entity_id: 'sensor.galaxy_s24_connection', device_id: 'dev-s24', platform: 'smartthings_find' },

          'device_tracker.galaxy_buds': { entity_id: 'device_tracker.galaxy_buds', device_id: 'dev-buds', platform: 'smartthings_find' },
          'sensor.galaxy_buds_left_battery': { entity_id: 'sensor.galaxy_buds_left_battery', device_id: 'dev-buds', platform: 'smartthings_find' },
          'sensor.galaxy_buds_right_battery': { entity_id: 'sensor.galaxy_buds_right_battery', device_id: 'dev-buds', platform: 'smartthings_find' },

          'device_tracker.smarttag_keys': { entity_id: 'device_tracker.smarttag_keys', device_id: 'dev-tag', platform: 'smartthings_find' },
          'switch.smarttag_keys_ring': { entity_id: 'switch.smarttag_keys_ring', device_id: 'dev-tag', platform: 'smartthings_find' },
        },
        states: {
          'device_tracker.galaxy_s24': {
            entity_id: 'device_tracker.galaxy_s24',
            state: 'home',
            attributes: { friendly_name: 'Galaxy S24', latitude: 41.9028, longitude: 12.4964, last_seen_local: isoAgo(3) },
          },
          'button.galaxy_s24_update_location': { entity_id: 'button.galaxy_s24_update_location', state: 'unknown', attributes: {} },
          'switch.galaxy_s24_ring': { entity_id: 'switch.galaxy_s24_ring', state: ringOn ? 'on' : 'off', attributes: {} },
          'sensor.galaxy_s24_battery': { entity_id: 'sensor.galaxy_s24_battery', state: '82', attributes: {} },
          'sensor.galaxy_s24_direction': { entity_id: 'sensor.galaxy_s24_direction', state: 'N', attributes: {} },
          'sensor.galaxy_s24_connection': { entity_id: 'sensor.galaxy_s24_connection', state: 'online', attributes: {} },

          'device_tracker.galaxy_buds': {
            entity_id: 'device_tracker.galaxy_buds',
            state: 'not_home',
            attributes: { friendly_name: 'Galaxy Buds', latitude: 41.91, longitude: 12.50, last_seen_local: isoAgo(12) },
          },
          'sensor.galaxy_buds_left_battery': { entity_id: 'sensor.galaxy_buds_left_battery', state: '80', attributes: {} },
          'sensor.galaxy_buds_right_battery': { entity_id: 'sensor.galaxy_buds_right_battery', state: '75', attributes: {} },

          'device_tracker.smarttag_keys': {
            entity_id: 'device_tracker.smarttag_keys',
            state: 'home',
            attributes: { friendly_name: 'Chiavi', latitude: 41.903, longitude: 12.497, last_seen_local: isoAgo(1) },
          },
          'switch.smarttag_keys_ring': { entity_id: 'switch.smarttag_keys_ring', state: 'off', attributes: {} },
        },
        callService: async (domain: string, service: string, data: any) => {
          serviceCalls.push({ domain, service, data });
        },
        callApi: async () => {
          if (historyMode === 'two') {
            return [[
              { state: 'home', last_changed: isoAgo(60), attributes: { latitude: 41.9028, longitude: 12.4964 } },
              { state: 'not_home', last_changed: isoAgo(10), attributes: { latitude: 41.9060, longitude: 12.5010 } },
            ]];
          }
          // 5 raw points -> 2 points within 30m at home (clustered into stop 0), 2 points at office (stop 1), 1 point at park (stop 2)
          return [[
            { state: 'home', last_changed: isoAgo(180), attributes: { latitude: 41.9028, longitude: 12.4964 } },
            { state: 'home', last_changed: isoAgo(150), attributes: { latitude: 41.9029, longitude: 12.4965 } },
            { state: 'Ufficio', last_changed: isoAgo(120), attributes: { latitude: 41.9150, longitude: 12.5100 } },
            { state: 'Ufficio', last_changed: isoAgo(60), attributes: { latitude: 41.9152, longitude: 12.5101 } },
            { state: 'Parco', last_changed: isoAgo(20), attributes: { latitude: 41.9250, longitude: 12.5200 } },
          ]];
        },
      });

      // 1. Single mode with Ring, Refresh, battery dynamic icon
      const card = document.createElement('m3e-find-card') as any;
      card.setConfig({ type: 'custom:m3e-find-card', mode: 'single', entity: 'device_tracker.galaxy_s24' });
      card.hass = makeHass(false);
      mount.appendChild(card);
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 80));

      const singleHasInfoCard = Boolean(card.shadowRoot!.querySelector('.find-bottom-dock.is-single-dock'));
      const singleHasDynBat = Boolean(card.shadowRoot!.querySelector('m3e-dynamic-icon[icon="battery"]'));
      const ringFab = card.shadowRoot!.querySelector('.ring-fab') as HTMLButtonElement | null;
      const singleHasRing = Boolean(ringFab);
      ringFab?.click();
      await new Promise((r) => setTimeout(r, 40));

      // Ringing state updates icon to mdi:stop and calls turn_off
      card.hass = makeHass(true);
      await card.updateComplete;
      const ringActiveIcon = card.shadowRoot!.querySelector('.ring-fab ha-icon')?.getAttribute('icon');
      (card.shadowRoot!.querySelector('.ring-fab') as HTMLButtonElement)?.click();
      await new Promise((r) => setTimeout(r, 40));

      // Refresh button calls button.press on update_location
      const refreshBtn = card.shadowRoot!.querySelector('button[aria-label="Aggiorna posizione"]') as HTMLButtonElement;
      refreshBtn?.click();
      await new Promise((r) => setTimeout(r, 40));

      // Single mode WITHOUT ringSwitch hides Ring FAB
      card.setConfig({ type: 'custom:m3e-find-card', mode: 'single', entity: 'device_tracker.galaxy_buds' });
      await card.updateComplete;
      const budsSingleHasRing = Boolean(card.shadowRoot!.querySelector('.ring-fab'));
      const budsBadgeText = card.shadowRoot!.querySelector('.find-badges')?.textContent ?? '';

      // 2. Carousel mode (auto-discover 3 devices)
      card.setConfig({ type: 'custom:m3e-find-card', mode: 'auto' });
      card.hass = makeHass(false);
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 80));

      const pills = Array.from(card.shadowRoot!.querySelectorAll('.device-pill')) as HTMLButtonElement[];
      const carouselPillCount = pills.length;
      const stripHasScrollFade = Boolean(card.shadowRoot!.querySelector('.device-strip.m3e-scroll-fade'));
      const s24Index = pills.findIndex((p) => p.getAttribute('aria-label') === 'Galaxy S24');
      const budsIndex = pills.findIndex((p) => p.getAttribute('aria-label') === 'Galaxy Buds');

      pills[budsIndex]?.click();
      await card.updateComplete;
      const budsCarouselHasRing = Boolean(card.shadowRoot!.querySelector('.ring-inline-btn'));
      const mapAfterBuds = (card.shadowRoot!.querySelector('ha-map') as any)?.editableLocations?.[0]?.id;

      pills[s24Index]?.click();
      await card.updateComplete;
      const s24CarouselHasRing = Boolean(card.shadowRoot!.querySelector('.ring-inline-btn'));
      const scrollYAfterSwitch = window.scrollY;

      // 3. Location History Dialog (3 stops, gradualOpacity: 0.6)
      const histBtn = card.shadowRoot!.querySelector('button[aria-label="Cronologia posizioni"]') as HTMLButtonElement;
      histBtn.click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 250));

      const histDlgHost = card.shadowRoot!.querySelector('m3e-find-history-dialog') as any;
      const histInnerDlg = histDlgHost?.shadowRoot?.querySelector('m3e-dialog') as any;
      const histOpen = Boolean(histInnerDlg?.open);
      const histHdr = histDlgHost?.shadowRoot?.querySelector('m3e-popup-header') as HTMLElement;
      const hdrTopBefore = Math.round(histHdr.getBoundingClientRect().top);
      const histMap = histDlgHost?.shadowRoot?.querySelector('ha-map') as any;
      const stopRows = Array.from(histDlgHost?.shadowRoot?.querySelectorAll('.timeline-row') ?? []) as HTMLElement[];
      const manyStopsCount = stopRows.length;
      const manyGradualOpacity = histMap?.paths?.[0]?.gradualOpacity;

      // Click stop 0 then stop 2 -> sliding spring indicator moves with active transition & updates active card
      stopRows[0]?.click();
      await histDlgHost.updateComplete;
      await new Promise((r) => setTimeout(r, 60));
      const indEl = histDlgHost?.shadowRoot?.querySelector('.timeline-active-indicator') as HTMLElement | null;
      const indTransform0 = indEl?.style.transform ?? '';
      const indTransition = indEl ? getComputedStyle(indEl).transitionDuration : '';

      // Click marker 2 on map -> updates active stop without shifting header & slides indicator down
      const marker2 = histMap?.shadowRoot?.querySelectorAll('.m3e-find-marker')?.[2] as HTMLElement | undefined;
      marker2?.click();
      await histDlgHost.updateComplete;
      await new Promise((r) => setTimeout(r, 80));
      const indTransform2 = indEl?.style.transform ?? '';
      const activeStopAfterMarker = histDlgHost._selectedStopIdx;
      const hdrTopAfter = Math.round(histHdr.getBoundingClientRect().top);

      // Test 2-point trail omits gradualOpacity
      historyMode = 'two';
      const dateNav = histDlgHost?.shadowRoot?.querySelector('m3e-date-nav') as HTMLElement | null;
      const dateStepper = dateNav?.shadowRoot?.querySelector('m3e-connected-stepper') as HTMLElement | null;
      const prevDayBtn = dateStepper?.shadowRoot?.querySelector('button[aria-label="Giorno precedente"]') as HTMLButtonElement;
      prevDayBtn?.click();
      await new Promise((r) => setTimeout(r, 150));
      const twoPointGradualOpacity = histMap?.paths?.[0]?.gradualOpacity;

      // Close via header X button (Two-Phase Close Lifecycle)
      const closeBtn = histHdr?.shadowRoot?.querySelector('button.close-btn, button') as HTMLButtonElement | null;
      closeBtn?.click();
      await new Promise((r) => setTimeout(r, 450));
      const histUnmountedAfterClose = !card.shadowRoot!.querySelector('m3e-find-history-dialog');

      // 4. Zero One UI classes & Editor has NO 'design' option
      const hasOneUiClass = Boolean(card.shadowRoot!.querySelector('.design-one_ui'));
      const editor = document.createElement('m3e-find-card-editor') as any;
      editor.hass = makeHass(false);
      editor.setConfig({ type: 'custom:m3e-find-card' });
      mount.appendChild(editor);
      await editor.updateComplete;
      const schemaNames = (editor.shadowRoot!.querySelector('ha-form') as any)?.schema?.map((s: any) => s.name) ?? [];

      card.remove();
      editor.remove();

      return {
        singleHasInfoCard,
        singleHasDynBat,
        singleHasRing,
        ringActiveIcon,
        budsSingleHasRing,
        budsBadgeText,
        serviceCalls,
        carouselPillCount,
        stripHasScrollFade,
        budsCarouselHasRing,
        mapAfterBuds,
        s24CarouselHasRing,
        scrollYAfterSwitch,
        histOpen,
        hdrTopBefore,
        hdrTopAfter,
        manyStopsCount,
        manyGradualOpacity,
        indTransform0,
        indTransform2,
        indTransition,
        activeStopAfterMarker,
        twoPointGradualOpacity,
        histUnmountedAfterClose,
        hasOneUiClass,
        editorHasDesign: schemaNames.includes('design'),
        editorHasMode: schemaNames.includes('mode'),
      };
    });

    // 1. Single view assertions
    expect(res.singleHasInfoCard).toBe(true);
    expect(res.singleHasDynBat).toBe(true);
    expect(res.singleHasRing).toBe(true);
    expect(res.ringActiveIcon).toBe('mdi:stop');
    expect(res.budsSingleHasRing).toBe(false);
    expect(res.budsBadgeText).toContain('L 80%');
    expect(res.budsBadgeText).toContain('R 75%');
    expect(res.serviceCalls).toEqual(
      expect.arrayContaining([
        { domain: 'switch', service: 'turn_on', data: { entity_id: 'switch.galaxy_s24_ring' } },
        { domain: 'switch', service: 'turn_off', data: { entity_id: 'switch.galaxy_s24_ring' } },
        { domain: 'button', service: 'press', data: { entity_id: 'button.galaxy_s24_update_location' } },
      ]),
    );

    // 2. Carousel view assertions
    expect(res.carouselPillCount).toBe(3);
    expect(res.stripHasScrollFade).toBe(true);
    expect(res.budsCarouselHasRing).toBe(false);
    expect(res.mapAfterBuds).toBe('device_tracker.galaxy_buds');
    expect(res.s24CarouselHasRing).toBe(true);
    expect(res.scrollYAfterSwitch).toBe(0);

    // 3. Location History dialog assertions
    expect(res.histOpen).toBe(true);
    expect(res.hdrTopBefore).toBeGreaterThanOrEqual(0);
    expect(res.hdrTopAfter).toBe(res.hdrTopBefore);
    expect(res.manyStopsCount).toBe(3);
    expect(res.manyGradualOpacity).toBe(0.6);
    expect(res.indTransform0).not.toBe('');
    expect(res.indTransform2).not.toBe(res.indTransform0);
    expect(res.indTransition).toContain('0.34s');
    expect(res.activeStopAfterMarker).toBe(2);
    expect(res.twoPointGradualOpacity).toBeUndefined();
    expect(res.histUnmountedAfterClose).toBe(true);

    // 4. Zero One UI
    expect(res.hasOneUiClass).toBe(false);
    expect(res.editorHasDesign).toBe(false);
    expect(res.editorHasMode).toBe(true);

    expect(pageErrors).toEqual([]);
  });
}
