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
        class HaMapStub extends HTMLElement {
          constructor() {
            super();
            this._panX = 0;
            this._panY = 0;
            this._layers = [];
            this._entities = [];
            const self = this;
            this.Leaflet = {
              divIcon(opts) { return opts; },
              circle(latlng, opts) {
                const el = document.createElement('div');
                el.className = 'leaflet-circle-mock';
                el.style.cssText = 'position:absolute;left:50%;top:50%;width:84px;height:84px;margin:-42px 0 0 -42px;border-radius:50%;background:rgba(168,199,250,0.18);border:1.5px solid rgba(168,199,250,0.45);pointer-events:none;';
                return {
                  addTo() {
                    self._pane.appendChild(el);
                    self._layers.push(el);
                    return { remove: () => el.remove() };
                  },
                };
              },
              marker(latlng, opts) {
                const el = document.createElement('div');
                el.className = opts?.icon?.className || 'leaflet-marker-icon';
                el.innerHTML = opts?.icon?.html || '';
                el.style.cssText = 'position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;display:grid;place-items:center;';
                return {
                  addTo() {
                    self._pane.appendChild(el);
                    self._layers.push(el);
                    return { remove: () => el.remove() };
                  },
                };
              },
            };
            this.leafletMap = {
              invalidateSize() {},
              setView(coords, zoom) {
                window.__SET_VIEW_CALLS__ = (window.__SET_VIEW_CALLS__ || 0) + 1;
                self._panX = 0;
                self._panY = 0;
                self._applyPan();
              },
              panBy(dx, dy) {
                self._panX += dx;
                self._panY += dy;
                self._applyPan();
              },
            };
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
          _applyPan() {
            if (this._pane) {
              this._pane.style.transform = 'translate3d(' + this._panX + 'px,' + this._panY + 'px,0)';
            }
          }
          connectedCallback() {
            if (!this.shadowRoot) {
              const sr = this.attachShadow({ mode: 'open' });
              sr.innerHTML =
                '<div class="leaflet-tile-loaded" style="position:relative;width:100%;height:100%;overflow:hidden;background:radial-gradient(circle at 50% 50%, #2a3140, #191d26)">' +
                  '<div class="leaflet-map-pane" style="position:absolute;inset:0;"></div>' +
                  '<div class="native-entity-pane" style="position:absolute;inset:0;pointer-events:none;"></div>' +
                  '<div class="leaflet-bottom leaflet-right" style="position:absolute;right:0;bottom:0;"><div class="leaflet-control-attribution">© OSM</div></div>' +
                '</div>';
              this._pane = sr.querySelector('.leaflet-map-pane');
              this._nativeLayer = sr.querySelector('.native-entity-pane');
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

test('m3e-people-card: solid <m3e-popup-header> above 1:1 map, single geographically-anchored Leaflet marker (moves on pan), zero attribution collision', async ({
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
          state: 'Tor Pagnotta',
          last_updated: fiveMinAgo,
          attributes: {
            friendly_name: 'Gianluca',
            latitude: 41.8028,
            longitude: 12.4864,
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
    await new Promise((r) => setTimeout(r, 340));

    const m3eDialog = card.shadowRoot!.querySelector('m3e-dialog');
    const popupHeader = card.shadowRoot!.querySelector('m3e-popup-header') as HTMLElement;
    const headerBar = popupHeader.shadowRoot!.querySelector('.m3e-ph-sticky-bar') as HTMLElement;
    const headerTitle = popupHeader.shadowRoot!.querySelector('.m3e-ph-title') as HTMLElement;
    const frame = card.shadowRoot!.querySelector('.map-popup-frame') as HTMLElement;
    const headerRect = headerBar.getBoundingClientRect();
    const frameRect = frame.getBoundingClientRect();

    // No fixed-center HTML overlay in m3e-people-card shadowRoot
    const hasFixedOverlay = Boolean(card.shadowRoot!.querySelector('.map-avatar-marker'));

    // Inspect ha-map shadowRoot: exactly 1 geographic marker, 0 native ha-entity-marker
    const haMap = card.shadowRoot!.querySelector('ha-map') as HTMLElement & {
      entities?: unknown[];
      leafletMap?: { panBy: (dx: number, dy: number) => void };
      shadowRoot: ShadowRoot;
    };
    const geoMarkers = haMap.shadowRoot.querySelectorAll('.m3e-people-geo-marker');
    const nativeMarkers = haMap.shadowRoot.querySelectorAll('ha-entity-marker');
    const markerEl = geoMarkers[0] as HTMLElement;
    const beforePan = markerEl.getBoundingClientRect();

    // Simulate real map pan -> geographic marker MUST move in lockstep!
    haMap.leafletMap!.panBy(60, -40);
    const afterPan = markerEl.getBoundingClientRect();

    // Check attribution does NOT overlap recenter button
    const recenterBtn = card.shadowRoot!.querySelector('.recenter-btn') as HTMLElement;
    const attribEl = haMap.shadowRoot.querySelector('.leaflet-bottom.leaflet-right') as HTMLElement;
    const recRect = recenterBtn.getBoundingClientRect();
    const attrRect = attribEl.getBoundingClientRect();
    const overlapsRecenter =
      !(attrRect.right < recRect.left || attrRect.left > recRect.right || attrRect.bottom < recRect.top || attrRect.top > recRect.bottom);

    // Click recenter -> restores marker back to center
    recenterBtn.click();
    const afterRecenter = markerEl.getBoundingClientRect();

    const metaPill = card.shadowRoot!.querySelector('.map-meta-pill') as HTMLElement;
    const lowBattery = card.shadowRoot!.querySelector('.map-meta-battery.is-low');

    return {
      usesM3eDialog: Boolean(m3eDialog),
      headerAboveMap: headerRect.bottom <= frameRect.top + 2,
      titleText: headerTitle.textContent?.trim() ?? '',
      frameW: Math.round(frameRect.width),
      frameH: Math.round(frameRect.height),
      aspectDiff: Math.abs(frameRect.width - frameRect.height),
      hasFixedOverlay,
      haMapEntitiesCount: haMap.entities?.length ?? -1,
      geoMarkerCount: geoMarkers.length,
      nativeMarkerCount: nativeMarkers.length,
      panDeltaX: Math.round(afterPan.left - beforePan.left),
      panDeltaY: Math.round(afterPan.top - beforePan.top),
      recenteredDeltaX: Math.round(afterRecenter.left - beforePan.left),
      recenteredDeltaY: Math.round(afterRecenter.top - beforePan.top),
      overlapsRecenter,
      metaText: metaPill.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      hasLowBatteryTint: Boolean(lowBattery),
    };
  });

  expect(res.usesM3eDialog).toBe(true);
  expect(res.headerAboveMap).toBe(true);
  expect(res.titleText).toBe('Tor Pagnotta');
  expect(res.titleText).not.toContain('Gianluca');
  expect(res.frameW).toBeGreaterThanOrEqual(300);
  expect(res.aspectDiff).toBeLessThanOrEqual(4);
  expect(res.hasFixedOverlay).toBe(false);
  expect(res.haMapEntitiesCount).toBe(0);
  expect(res.geoMarkerCount).toBe(1);
  expect(res.nativeMarkerCount).toBe(0);
  expect(res.panDeltaX).toBe(60);
  expect(res.panDeltaY).toBe(-40);
  expect(res.recenteredDeltaX).toBe(0);
  expect(res.recenteredDeltaY).toBe(0);
  expect(res.overlapsRecenter).toBe(false);
  expect(res.metaText).toContain('5 min fa');
  expect(res.metaText).toContain('16%');
  expect(res.hasLowBatteryTint).toBe(true);
});
