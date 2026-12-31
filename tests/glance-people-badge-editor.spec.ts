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
      ha-form {
        display: block;
        min-height: 28px;
      }
      ha-expansion-panel {
        display: block;
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 12px;
        padding: 10px 16px;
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
        // Real HA 2026 <ha-map> API stub (MapLibre GL + Leaflet fallback via private MapEngine):
        // - NO public leafletMap or Leaflet
        // - Defaults to Home [41.9500, 12.5500] until setView([lat, lon], zoom) or editableLocations fits
        // - Renders editableLocations with { id, location: [lat, lon], radius, element, elementSize }
        class HaMap2026Stub extends HTMLElement {
          constructor() {
            super();
            this._center = [41.95, 12.55]; // Home default
            this._zoom = 14;
            this._panX = 0;
            this._panY = 0;
            this._entities = [];
            this._editableLocations = [];
          }
          set entities(v) {
            this._entities = Array.isArray(v) ? v : [];
            if (this._nativeLayer) {
              this._nativeLayer.innerHTML = this._entities
                .map(() => '<ha-entity-marker style="position:absolute;left:70%;top:50%;width:32px;height:32px;background:#000;border-radius:50%"></ha-entity-marker>')
                .join('');
            }
          }
          get entities() { return this._entities; }
          set editableLocations(v) {
            this._editableLocations = Array.isArray(v) ? v : [];
            this._renderEditables();
          }
          get editableLocations() { return this._editableLocations; }
          setView(center, zoom) {
            if (Array.isArray(center) && center.length === 2) {
              this._center = [Number(center[0]), Number(center[1])];
              if (typeof zoom === 'number') this._zoom = zoom;
              this._panX = 0;
              this._panY = 0;
              this._applyPan();
            }
          }
          getView() { return { center: [...this._center], zoom: this._zoom }; }
          fitMap() {
            const first = this._editableLocations[0];
            if (first && Array.isArray(first.location)) {
              this.setView(first.location, this.zoom || 16);
            }
          }
          simulateUserPan(dx, dy) {
            this._panX += dx;
            this._panY += dy;
            this._center = [this._center[0] + dy * 0.0001, this._center[1] + dx * 0.0001];
            this._applyPan();
          }
          _applyPan() {
            if (this._pane) {
              this._pane.style.transform = 'translate3d(' + this._panX + 'px,' + this._panY + 'px,0)';
            }
          }
          _renderEditables() {
            if (!this._pane) return;
            this._pane.innerHTML = '';
            for (const loc of this._editableLocations) {
              if (!Array.isArray(loc.location) || loc.location.length !== 2) continue;
              if (loc.radius) {
                const circle = document.createElement('div');
                circle.className = 'ha-map-accuracy-circle';
                circle.dataset.radius = String(loc.radius);
                circle.style.cssText = 'position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;background:rgba(168,199,250,0.18);border:1.5px solid rgba(168,199,250,0.45);pointer-events:none;';
                this._pane.appendChild(circle);
              }
              if (loc.element) {
                const wrap = document.createElement('div');
                wrap.className = 'ha-map-editable-marker';
                wrap.dataset.lat = String(loc.location[0]);
                wrap.dataset.lon = String(loc.location[1]);
                wrap.style.cssText = 'position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;display:grid;place-items:center;';
                wrap.appendChild(loc.element);
                this._pane.appendChild(wrap);
              }
            }
          }
          connectedCallback() {
            if (!this.shadowRoot) {
              const sr = this.attachShadow({ mode: 'open' });
              sr.innerHTML =
                '<div class="maplibregl-canvas" style="position:relative;width:100%;height:100%;overflow:hidden;background:radial-gradient(circle at 50% 50%, #2a3140, #191d26)">' +
                  '<div class="map-engine-pane" style="position:absolute;inset:0;"></div>' +
                  '<div class="native-entity-pane" style="position:absolute;inset:0;pointer-events:none;"></div>' +
                '</div>';
              this._pane = sr.querySelector('.map-engine-pane');
              this._nativeLayer = sr.querySelector('.native-entity-pane');
              this._renderEditables();
            }
          }
        }
        customElements.define('ha-map', HaMap2026Stub);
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

test('m3e-glance-card & editor: non-transparent inset, zero left fade, single Popup Header accordion, uniform gap & padding', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/gp-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __READY__?: boolean }).__READY__));

  const res = await page.evaluate(async () => {
    const hass = {
      language: 'en',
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

    (card.shadowRoot!.querySelector('.glance-item') as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const popupHost = card.shadowRoot!.querySelector('m3e-status-card') as HTMLElement & {
      _config?: Record<string, unknown>;
      _popupOpen?: boolean;
    };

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

    const itemBody = editor.shadowRoot!.querySelector('.item-body') as HTMLElement;
    const itemForm = itemBody.querySelector(':scope > ha-form') as HTMLElement;
    const optEd = itemBody.querySelector('m3e-optional-settings-editor') as HTMLElement;
    const hdrGroup = itemBody.querySelector('.popup-header-controls') as HTMLElement;
    const fsForm = hdrGroup.querySelector(':scope > ha-form') as HTMLElement;
    const hdrEd = hdrGroup.querySelector('m3e-popup-header-editor') as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await hdrEd.updateComplete;

    // Count nested Popup Header accordions: item-body must NOT wrap m3e-popup-header-editor in an outer ha-expansion-panel
    const outerSubPanels = Array.from(itemBody.children).filter(
      (el) => el.tagName === 'HA-EXPANSION-PANEL',
    ).length;
    const innerHdrPanels = Array.from(hdrEd.shadowRoot!.children).filter(
      (el) => el.tagName === 'HA-EXPANSION-PANEL',
    ).length;

    const gapFormToOpt = Math.round(optEd.getBoundingClientRect().top - itemForm.getBoundingClientRect().bottom);
    const gapOptToHdr = Math.round(hdrGroup.getBoundingClientRect().top - optEd.getBoundingClientRect().bottom);
    const fsLeftPad = parseFloat(getComputedStyle(fsForm).paddingLeft);

    return {
      leftInset: Math.round(iconRect.left - cardRect.left),
      fadeLeftAttr: strip.hasAttribute('data-fade-left'),
      fadeLeftVar: strip.style.getPropertyValue('--_m3e-fade-l'),
      delegatedPopupOpen: Boolean(popupHost?._popupOpen),
      delegatedShowSelectors: Boolean(popupHost?._config?.show_device_selectors),
      delegatedShowBattery: Boolean(popupHost?._config?.show_battery_chart),
      outerSubPanels,
      innerHdrPanels,
      gapFormToOpt,
      gapOptToHdr,
      fsLeftPad,
    };
  });

  expect(res.leftInset).toBeGreaterThanOrEqual(16);
  expect(res.fadeLeftAttr).toBe(false);
  expect(Number(res.fadeLeftVar || '0')).toBe(0);
  expect(res.delegatedPopupOpen).toBe(true);
  expect(res.delegatedShowSelectors).toBe(true);
  expect(res.delegatedShowBattery).toBe(true);
  expect(res.outerSubPanels).toBe(0);
  expect(res.innerHdrPanels).toBe(1);
  expect(res.gapFormToOpt).toBeGreaterThanOrEqual(8);
  expect(res.gapOptToHdr).toBeGreaterThanOrEqual(8);
  expect(res.fsLeftPad).toBeGreaterThanOrEqual(12);
});

test('m3e-people-card: HA 2026 <ha-map> centers on person (not Home), single editableLocations avatar+radius marker, header subtitle & actions, zero micro-footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/gp-sandbox.html`, { waitUntil: 'domcontentloaded' });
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
        'zone.home': {
          entity_id: 'zone.home',
          state: 'zoning',
          attributes: { friendly_name: 'Casa', latitude: 41.95, longitude: 12.55, radius: 100 },
        },
        'device_tracker.gianluca_phone': {
          entity_id: 'device_tracker.gianluca_phone',
          state: 'Tor Pagnotta',
          last_updated: fiveMinAgo,
          attributes: {
            latitude: 41.8028,
            longitude: 12.4864,
            gps_accuracy: 22,
            battery_level: 78,
          },
        },
        'person.gianluca': {
          entity_id: 'person.gianluca',
          state: 'Tor Pagnotta',
          last_updated: fiveMinAgo,
          attributes: {
            friendly_name: 'Gianluca',
            source: 'device_tracker.gianluca_phone',
          },
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    (card.shadowRoot!.querySelector('.person-item') as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 340));

    const m3eDialog = card.shadowRoot!.querySelector('m3e-dialog');
    const popupHeader = card.shadowRoot!.querySelector('m3e-popup-header') as HTMLElement;
    const headerBar = popupHeader.shadowRoot!.querySelector('.m3e-ph-sticky-bar') as HTMLElement;
    const headerTitle = popupHeader.shadowRoot!.querySelector('.m3e-ph-title') as HTMLElement;
    const headerSub = popupHeader.shadowRoot!.querySelector('.m3e-ph-subtitle') as HTMLElement;
    const headerActionIcons = Array.from(
      popupHeader.shadowRoot!.querySelectorAll('.m3e-ph-actions button ha-icon'),
    ).map((i) => i.getAttribute('icon'));
    const frame = card.shadowRoot!.querySelector('.map-popup-frame') as HTMLElement;
    const headerRect = headerBar.getBoundingClientRect();
    const frameRect = frame.getBoundingClientRect();

    // Zero micro-footer & zero fixed overlay
    const hasMicroFooter = Boolean(card.shadowRoot!.querySelector('.map-micro-footer'));
    const hasFixedOverlay = Boolean(card.shadowRoot!.querySelector('.map-avatar-marker'));

    // Inspect real HA 2026 <ha-map>: centered on Tor Pagnotta (NOT Home 41.95/12.55), 1 editableLocation marker, 0 native markers
    const haMap = card.shadowRoot!.querySelector('ha-map') as HTMLElement & {
      entities?: unknown[];
      editableLocations?: Array<{ location: [number, number]; radius?: number }>;
      getView: () => { center: [number, number]; zoom: number };
      simulateUserPan: (dx: number, dy: number) => void;
      shadowRoot: ShadowRoot;
    };
    const initialView = haMap.getView();
    const geoMarkers = haMap.shadowRoot.querySelectorAll('.ha-map-editable-marker');
    const accuracyCircles = haMap.shadowRoot.querySelectorAll('.ha-map-accuracy-circle');
    const nativeMarkers = haMap.shadowRoot.querySelectorAll('ha-entity-marker');
    const markerEl = geoMarkers[0] as HTMLElement;
    const beforePan = markerEl.getBoundingClientRect();

    // Simulate user pan -> marker moves in lockstep with map!
    haMap.simulateUserPan(60, -40);
    const afterPan = markerEl.getBoundingClientRect();

    // Click Recenter GPS button in header -> snaps view & marker back to Tor Pagnotta
    const recenterHeaderBtn = Array.from(
      popupHeader.shadowRoot!.querySelectorAll('.m3e-ph-actions button'),
    ).find((b) => b.querySelector('ha-icon')?.getAttribute('icon') === 'mdi:crosshairs-gps') as HTMLButtonElement;
    recenterHeaderBtn.click();
    const afterRecenter = markerEl.getBoundingClientRect();
    const recenteredView = haMap.getView();

    return {
      usesM3eDialog: Boolean(m3eDialog),
      headerToMapGap: Math.round(frameRect.top - headerRect.bottom),
      titleText: headerTitle.textContent?.trim() ?? '',
      subtitleText: headerSub.textContent?.trim() ?? '',
      headerActionIcons,
      frameW: Math.round(frameRect.width),
      frameH: Math.round(frameRect.height),
      aspectDiff: Math.abs(frameRect.width - frameRect.height),
      hasMicroFooter,
      hasFixedOverlay,
      haMapEntitiesCount: haMap.entities?.length ?? -1,
      initialCenter: initialView.center,
      recenteredCenter: recenteredView.center,
      geoMarkerCount: geoMarkers.length,
      accuracyCircleCount: accuracyCircles.length,
      nativeMarkerCount: nativeMarkers.length,
      panDeltaX: Math.round(afterPan.left - beforePan.left),
      panDeltaY: Math.round(afterPan.top - beforePan.top),
      recenteredDeltaX: Math.round(afterRecenter.left - beforePan.left),
      recenteredDeltaY: Math.round(afterRecenter.top - beforePan.top),
    };
  });

  expect(res.usesM3eDialog).toBe(true);
  expect(res.headerToMapGap).toBeGreaterThanOrEqual(0);
  expect(res.headerToMapGap).toBeLessThanOrEqual(14);
  expect(res.titleText).toBe('Tor Pagnotta');
  expect(res.titleText).not.toContain('Gianluca');
  expect(res.subtitleText).toContain('5 min fa');
  expect(res.subtitleText).toContain('78%');
  expect(res.headerActionIcons).toEqual(['mdi:crosshairs-gps', 'mdi:directions', 'mdi:information-outline']);
  expect(res.frameW).toBeGreaterThanOrEqual(300);
  expect(res.aspectDiff).toBeLessThanOrEqual(4);
  expect(res.hasMicroFooter).toBe(false);
  expect(res.hasFixedOverlay).toBe(false);
  expect(res.haMapEntitiesCount).toBe(0);
  expect(res.initialCenter[0]).toBeCloseTo(41.8028, 3);
  expect(res.initialCenter[1]).toBeCloseTo(12.4864, 3);
  expect(res.geoMarkerCount).toBe(1);
  expect(res.accuracyCircleCount).toBe(1);
  expect(res.nativeMarkerCount).toBe(0);
  expect(res.panDeltaX).toBe(60);
  expect(res.panDeltaY).toBe(-40);
  expect(res.recenteredDeltaX).toBe(0);
  expect(res.recenteredDeltaY).toBe(0);
  expect(res.recenteredCenter[0]).toBeCloseTo(41.8028, 3);
  expect(res.recenteredCenter[1]).toBeCloseTo(12.4864, 3);
});
