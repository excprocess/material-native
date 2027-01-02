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
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-on-secondary-container: #d7e3f7;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-outline-variant: #44474e;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
      }
      html, body {
        margin: 0;
        padding: 16px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
    </style>
  </head>
  <body>
    <div id="mount" style="max-width: 520px;"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        class HaIconStub extends HTMLElement {
          set icon(v) { this.setAttribute('icon', v || ''); }
          get icon() { return this.getAttribute('icon') || ''; }
        }
        customElements.define('ha-icon', HaIconStub);
      }
      if (!customElements.get('ha-map')) {
        class HaMap2026Stub extends HTMLElement {
          constructor() {
            super();
            this._center = [41.95, 12.55];
            this._zoom = 14;
            this._editableLocations = [];
          }
          set editableLocations(v) {
            this._editableLocations = Array.isArray(v) ? v : [];
            if (this._pane) {
              this._pane.innerHTML = '';
              for (const loc of this._editableLocations) {
                if (loc.element) this._pane.appendChild(loc.element);
              }
            }
          }
          get editableLocations() { return this._editableLocations; }
          setView(center, zoom) {
            if (Array.isArray(center)) this._center = [...center];
            if (typeof zoom === 'number') this._zoom = zoom;
          }
          getView() { return { center: [...this._center], zoom: this._zoom }; }
          fitBounds() {}
          fitMap() {}
          connectedCallback() {
            if (!this.shadowRoot) {
              const sr = this.attachShadow({ mode: 'open' });
              sr.innerHTML = '<div class="maplibregl-canvas" style="position:relative;width:100%;height:100%;background:#1e2430"><div class="pane" style="position:absolute;inset:0;display:grid;place-items:center;"></div></div>';
              this._pane = sr.querySelector('.pane');
              if (this._editableLocations.length) this.editableLocations = this._editableLocations;
            }
          }
        }
        customElements.define('ha-map', HaMap2026Stub);
      }
      import '/src/components/m3e-date-nav.ts';
      import '/src/cards/m3e-people-card.ts';
      import '/src/cards/m3e-find-card.ts';
      import '/src/cards/m3e-camera-card.ts';
      window.__PKG_READY__ = true;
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
        name: 'pkg-sandbox',
        configureServer(server) {
          server.middlewares.use('/pkg-sandbox.html', (_req, res) => {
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

test('m3e-date-nav: 3-segment M3E connected group, prev/next shift, inline calendar picker selection', async ({
  page,
}) => {
  await page.goto(`${baseUrl}/pkg-sandbox.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __PKG_READY__?: boolean }).__PKG_READY__));

  const res = await page.evaluate(async () => {
    const events: string[] = [];
    const nav = document.createElement('m3e-date-nav') as HTMLElement & {
      value: string;
      maxDate: string;
      locale: 'it' | 'en';
      updateComplete: Promise<boolean>;
    };
    nav.value = '2026-12-29';
    nav.maxDate = '2026-12-29';
    nav.locale = 'en';
    nav.addEventListener('m3e-date-change', (e: Event) => {
      events.push((e as CustomEvent<{ value: string }>).detail.value);
    });
    const container = document.getElementById('mount')!;
    container.style.width = '360px';
    container.appendChild(nav);
    await nav.updateComplete;

    const stepper = nav.shadowRoot!.querySelector('m3e-connected-stepper') as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await stepper.updateComplete;
    const segs = Array.from(stepper.shadowRoot!.querySelectorAll('.cs-btn')) as HTMLButtonElement[];
    const groupGap = parseFloat(getComputedStyle(stepper.shadowRoot!.querySelector('.cs-group')!).gap);
    const nextDisabledAtMax = segs[2].disabled;

    // Verify full-width & zero horizontal shift of < and > across 3 consecutive prev clicks (Dec 29 -> 28 -> 27 -> 26)
    const navW = nav.getBoundingClientRect().width;
    const containerW = container.getBoundingClientRect().width;
    const leftBefore = segs[0].getBoundingClientRect().left;
    const rightBefore = segs[2].getBoundingClientRect().left;
    let maxLeftShift = 0;
    let maxRightShift = 0;

    for (let i = 0; i < 3; i++) {
      segs[0].click();
      await nav.updateComplete;
      await stepper.updateComplete;
      maxLeftShift = Math.max(maxLeftShift, Math.abs(segs[0].getBoundingClientRect().left - leftBefore));
      maxRightShift = Math.max(maxRightShift, Math.abs(segs[2].getBoundingClientRect().left - rightBefore));
    }
    const afterPrev = nav.value;
    const nextEnabledAfterPrev = !segs[2].disabled;

    // Open official M3 <m3e-date-picker> modal dialog, verify fixed 328px width, future day disabled, pick day 24 + OK
    segs[1].click();
    await nav.updateComplete;
    await new Promise((r) => setTimeout(r, 200));
    const picker = nav.shadowRoot!.querySelector('m3e-date-picker') as (HTMLElement & {
      open: boolean;
      updateComplete: Promise<boolean>;
    }) | null;
    await picker?.updateComplete;
    const modal = picker?.shadowRoot!.querySelector('dialog.m3e-picker-modal[open]') as HTMLDialogElement | null;
    const surface = picker?.shadowRoot!.querySelector('.picker-surface') as HTMLElement | null;
    const pickerWidth = Math.round(surface?.getBoundingClientRect().width ?? 0);
    const calOpen = Boolean(picker?.open && modal && surface);
    const hasRawDateInput = Boolean(picker?.shadowRoot!.querySelector('input[type="date"]'));
    const day30 = picker?.shadowRoot!.querySelector('.dp-day[data-date="2026-12-30"]') as HTMLButtonElement | null;
    const futureDayDisabled = Boolean(day30?.disabled);
    const day24 = picker?.shadowRoot!.querySelector('.dp-day[data-date="2026-12-24"]') as HTMLButtonElement | null;
    day24?.click();
    await picker?.updateComplete;
    const okBtn = picker?.shadowRoot!.querySelector('.dp-ok-btn') as HTMLButtonElement | null;
    okBtn?.click();
    await nav.updateComplete;

    return {
      usesConnectedStepper: Boolean(stepper),
      segCount: segs.length,
      groupGap,
      navW,
      containerW,
      maxLeftShift,
      maxRightShift,
      nextDisabledAtMax,
      afterPrev,
      nextEnabledAfterPrev,
      calOpen,
      pickerWidth,
      hasRawDateInput,
      futureDayDisabled,
      afterPick: nav.value,
      events,
    };
  });

  expect(res.usesConnectedStepper).toBe(true);
  expect(res.segCount).toBe(3);
  expect(res.groupGap).toBeGreaterThanOrEqual(2);
  expect(res.navW).toBeGreaterThanOrEqual(res.containerW - 4);
  expect(res.maxLeftShift).toBeLessThanOrEqual(0.5);
  expect(res.maxRightShift).toBeLessThanOrEqual(0.5);
  expect(res.nextDisabledAtMax).toBe(true);
  expect(res.afterPrev).toBe('2026-12-26');
  expect(res.nextEnabledAfterPrev).toBe(true);
  expect(res.calOpen).toBe(true);
  expect(res.pickerWidth).toBe(328);
  expect(res.hasRawDateInput).toBe(false);
  expect(res.futureDayDisabled).toBe(true);
  expect(res.afterPick).toBe('2026-12-24');
  expect(res.events).toEqual(['2026-12-28', '2026-12-27', '2026-12-26', '2026-12-24']);
});

test('People Glance: opaque background behind PNG propics (card + map marker) and intact top map curvature', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/pkg-sandbox.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __PKG_READY__?: boolean }).__PKG_READY__));

  const res = await page.evaluate(async () => {
    const card = document.createElement('m3e-people-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    const transparentPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    card.setConfig({ type: 'custom:m3e-people-card', items: [{ entity: 'person.test', tap_action: 'popup' }] });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'person.test': {
          entity_id: 'person.test',
          state: 'home',
          attributes: {
            friendly_name: 'Test',
            entity_picture: transparentPng,
            latitude: 41.8028,
            longitude: 12.4864,
          },
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    const cardAvatarBg = getComputedStyle(card.shadowRoot!.querySelector('.avatar-circle')!).backgroundColor;
    (card.shadowRoot!.querySelector('.person-item') as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 260));

    const haMap = card.shadowRoot!.querySelector('ha-map') as HTMLElement & { shadowRoot: ShadowRoot };
    const markerPin = haMap.shadowRoot.querySelector('.m3e-people-geo-marker') as HTMLElement;
    const markerBg = getComputedStyle(markerPin).backgroundColor;
    const hdr = card.shadowRoot!.querySelector('m3e-popup-header')!.shadowRoot!.querySelector('.m3e-ph-sticky-bar')!;
    const frame = card.shadowRoot!.querySelector('.map-popup-frame')!;
    const gap = Math.round(frame.getBoundingClientRect().top - hdr.getBoundingClientRect().bottom);

    return { cardAvatarBg, markerBg, gap };
  });

  // Solid opaque rgb(...) (never rgba(..., 0) or translucent)
  expect(res.cardAvatarBg).toMatch(/^rgb\(\d+,\s*\d+,\s*\d+\)$/);
  expect(res.markerBg).toMatch(/^rgb\(\d+,\s*\d+,\s*\d+\)$/);
  expect(res.gap).toBeGreaterThanOrEqual(4);
});

test('m3e-find-card: HA 2026 ha-map, crisp solid dock (no scrim/border-top), meta row, circular-progress refresh, M3E morph & timeline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 760 });
  await page.goto(`${baseUrl}/pkg-sandbox.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __PKG_READY__?: boolean }).__PKG_READY__));

  const res = await page.evaluate(async () => {
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const card = document.createElement('m3e-find-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({
      type: 'custom:m3e-find-card',
      mode: 'carousel',
      entities: ['device_tracker.st_phone', 'device_tracker.st_keys'],
    });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      callService: async () => {},
      states: {
        'device_tracker.st_phone': {
          entity_id: 'device_tracker.st_phone',
          state: 'home',
          last_updated: fiveMinAgo,
          attributes: { friendly_name: 'Galaxy S25', latitude: 41.8028, longitude: 12.4864, battery_level: 82 },
        },
        'device_tracker.st_keys': {
          entity_id: 'device_tracker.st_keys',
          state: 'not_home',
          last_updated: fiveMinAgo,
          attributes: { friendly_name: 'Chiavi', latitude: 41.85, longitude: 12.50, battery_level: 14 },
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 80));

    const hasScrim = Boolean(card.shadowRoot!.querySelector('.find-map-scrim'));
    const dock = card.shadowRoot!.querySelector('.find-bottom-dock') as HTMLElement;
    const dockBorderTop = getComputedStyle(dock).borderTopWidth;
    const metaText = card.shadowRoot!.querySelector('.device-meta-row')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

    const haMap = card.shadowRoot!.querySelector('ha-map') as HTMLElement & {
      getView: () => { center: [number, number] };
      editableLocations?: Array<{ location: [number, number] }>;
    };
    const center1 = haMap.getView().center;

    // Switch device -> active pill morphs to 50%, low battery gets .is-low
    const pills = Array.from(card.shadowRoot!.querySelectorAll('.device-pill')) as HTMLElement[];
    pills[1].click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 360));
    const activeRadius = getComputedStyle(pills[1]).borderTopLeftRadius;
    const inactiveRadius = getComputedStyle(pills[0]).borderTopLeftRadius;
    const hasLowBat = Boolean(card.shadowRoot!.querySelector('.device-battery.is-low'));

    // Click refresh -> mounts <m3e-circular-progress indeterminate>
    (card.shadowRoot!.querySelector('.refresh-btn') as HTMLButtonElement).click();
    await card.updateComplete;
    const hasCircularSpinner = Boolean(card.shadowRoot!.querySelector('.refresh-btn m3e-circular-progress[indeterminate]'));

    return {
      hasScrim,
      dockBorderTop,
      metaText,
      center1,
      editableCount: haMap.editableLocations?.length ?? 0,
      activeRadius,
      inactiveRadius,
      hasLowBat,
      hasCircularSpinner,
    };
  });

  expect(res.hasScrim).toBe(false);
  expect(res.dockBorderTop).toBe('0px');
  expect(res.metaText).toContain('82%');
  expect(res.center1[0]).toBeCloseTo(41.8028, 3);
  expect(res.editableCount).toBe(1);
  expect(res.activeRadius).toBe('50%');
  expect(res.inactiveRadius).toBe('16px');
  expect(res.hasLowBat).toBe(true);
  expect(res.hasCircularSpinner).toBe(true);
});

test('m3e-camera-card: recognizes idle state cleanly (no fake spinner), distinguishes off/recording, refreshes snapshot cache-buster', async ({
  page,
}) => {
  await page.goto(`${baseUrl}/pkg-sandbox.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __PKG_READY__?: boolean }).__PKG_READY__));

  const res = await page.evaluate(async () => {
    const card = document.createElement('m3e-camera-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _cacheBust: number;
    };
    card.setConfig({ type: 'custom:m3e-camera-card', entity: 'camera.ingresso', camera_view: 'auto' });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'camera.ingresso': {
          entity_id: 'camera.ingresso',
          state: 'idle',
          last_updated: new Date().toISOString(),
          attributes: { friendly_name: 'Ingresso', entity_picture: '/api/camera_proxy/camera.ingresso?token=abc' },
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    const idleStateAttr = card.shadowRoot!.querySelector('ha-card')?.getAttribute('data-camera-state');
    const idlePillText = card.shadowRoot!.querySelector('.status-pill')?.textContent?.trim() ?? '';
    const idleHasFakeSpinner = Boolean(card.shadowRoot!.querySelector('.status-pill m3e-circular-progress'));
    const idleSubtitle = card.shadowRoot!.querySelector('.cam-subtitle')?.textContent?.trim() ?? '';

    // Simulate ticker cache-buster -> img src updates with _m3e_cb
    card._cacheBust = 123456;
    await card.updateComplete;
    const bustedSrc = card.shadowRoot!.querySelector('.media-img')?.getAttribute('src') ?? '';

    // Switch to 'off' -> distinct from 'unavailable'
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'camera.ingresso': {
          entity_id: 'camera.ingresso',
          state: 'off',
          attributes: { friendly_name: 'Ingresso' },
        },
      },
    };
    await card.updateComplete;
    const offPillText = card.shadowRoot!.querySelector('.status-pill')?.textContent?.trim() ?? '';

    // Switch to 'recording' -> REC pill
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'camera.ingresso': {
          entity_id: 'camera.ingresso',
          state: 'recording',
          attributes: { friendly_name: 'Ingresso', entity_picture: '/api/camera_proxy/camera.ingresso?token=abc' },
        },
      },
    };
    await card.updateComplete;
    const recPillText = card.shadowRoot!.querySelector('.status-pill')?.textContent?.trim() ?? '';

    return {
      idleStateAttr,
      idlePillText,
      idleHasFakeSpinner,
      idleSubtitle,
      bustedSrc,
      offPillText,
      recPillText,
    };
  });

  expect(res.idleStateAttr).toBe('idle');
  expect(res.idlePillText).toBe('Inattiva');
  expect(res.idleHasFakeSpinner).toBe(false);
  expect(res.idleSubtitle).toContain('Inattiva');
  expect(res.bustedSrc).toContain('_m3e_cb=123456');
  expect(res.offPillText).toBe('Spenta');
  expect(res.recPillText).toBe('REC');
});
