import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

let viteServer: ViteDevServer;
let baseUrl = '';

const SANDBOX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #0842a0;
        --md-sys-color-on-primary-container: #d3e3fd;
        --md-sys-color-secondary-container: #334b4f;
        --md-sys-color-on-secondary-container: #cce8ec;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343b;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline-variant: #44474e;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --safe-area-inset-top: 36px;
      }
      body {
        margin: 0;
        padding: 16px;
        min-height: 2000px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, sans-serif;
      }
      #mount {
        display: flex;
        flex-direction: column;
        gap: 16px;
        max-width: 390px;
        margin: 0 auto;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-train-card.ts';
      import '/src/cards/m3e-transit-card.ts';
      window.__TT_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-tt',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-transit-train-sandbox',
        configureServer(server) {
          server.middlewares.use('/__tt_test__', (_req, res) => {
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

test('m3e-train-card & m3e-transit-card (390x844 mobile): header stays in viewport, touch scroll works, last stop reachable, clean close', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/__tt_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __TT_READY__?: boolean }).__TT_READY__ === true,
  );

  // 1) Mount m3e-train-card with 18 stops and test full mobile lifecycle
  const trainResult = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const future = new Date(Date.now() + 20 * 60_000);
    const depClock = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
    const trainStops = Array.from({ length: 18 }, (_, i) => ({
      stazione: i === 0 ? 'TIVOLI' : i === 17 ? 'ROMA TIBURTINA' : `STAZIONE ${i + 1}`,
      programmata: `${String(18 + Math.floor((i * 4) / 60)).padStart(2, '0')}:${String((i * 4) % 60).padStart(2, '0')}`,
      binario: String((i % 3) + 1),
      arrivato: i <= 6,
    }));

    const card = document.createElement('m3e-train-card') as any;
    card.setConfig({
      type: 'custom:m3e-train-card',
      entity: 'sensor.tivoli_departures',
    });
    card.hass = {
      language: 'en',
      callService: async () => {},
      states: {
        'sensor.tivoli_departures': {
          entity_id: 'sensor.tivoli_departures',
          state: '1',
          attributes: {
            friendly_name: 'Tivoli Departures',
            station_name: 'TIVOLI',
            treni: [
              {
                numero: '12645',
                categoria: 'REG',
                destinazione: 'ROMA TIBURTINA',
                orario: depClock,
                ritardo: 2,
                binario: '3',
                fermate: trainStops,
              },
            ],
          },
        },
        'sensor.mytreno_selected_train': {
          entity_id: 'sensor.mytreno_selected_train',
          state: '12645',
          attributes: {
            train_number: '12645',
            ritardo: 2,
            ultima_stazione: 'STAZIONE 7',
            prossima_stazione: 'STAZIONE 8',
            fermate: trainStops,
          },
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;

    // Click train row to open popup
    const row = card.shadowRoot!.querySelector('.train-item') as HTMLElement | null;
    if (!row) throw new Error('Train row not rendered');
    row.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 600));

    const dialogHost = card.shadowRoot!.querySelector('m3e-dialog') as any;
    const dialogSr = dialogHost?.shadowRoot as ShadowRoot;
    const surface = dialogSr?.querySelector('.m3e-dialog-surface') as HTMLElement;
    const scroller = dialogHost?.getScrollContainer() as HTMLElement;
    const header = card.shadowRoot!.querySelector('.sheet-header') as HTMLElement;
    const closeBtn = card.shadowRoot!.querySelector('.m3e-close-btn') as HTMLElement;
    const stopRows = Array.from(card.shadowRoot!.querySelectorAll('.stop-row')) as HTMLElement[];
    const lastStop = stopRows[stopRows.length - 1];

    const surfRect = surface.getBoundingClientRect();
    const headerBefore = header.getBoundingClientRect();
    const closeRect = closeBtn.getBoundingClientRect();
    const dialogOpenBefore = Boolean(dialogSr?.querySelector('dialog')?.open);
    const scrollHeight = scroller.scrollHeight;
    const clientHeight = scroller.clientHeight;

    // Verify guardDialogTouchMove does NOT preventDefault on touchmove over a stop row
    const tmEv = new Event('touchmove', { bubbles: true, composed: true, cancelable: true });
    stopRows[2].dispatchEvent(tmEv);
    const touchMoveBlocked = tmEv.defaultPrevented;

    // Scroll internal container all the way to the bottom
    const scrollBefore = scroller.scrollTop;
    scroller.scrollTop = scroller.scrollHeight;
    await new Promise((r) => requestAnimationFrame(r));
    const scrollAfter = scroller.scrollTop;
    const headerAfter = header.getBoundingClientRect();
    const lastStopRect = lastStop.getBoundingClientRect();
    const winScrollY = window.scrollY;

    // Close via X button
    closeBtn.click();
    await new Promise((r) => setTimeout(r, 450));
    const stillOpen = Boolean(card.shadowRoot!.querySelector('m3e-dialog'));

    return {
      stopCount: stopRows.length,
      dialogOpen: dialogOpenBefore,
      surfHeight: Math.round(surfRect.height),
      surfTop: Math.round(surfRect.top),
      surfBottom: Math.round(surfRect.bottom),
      headerTopBefore: Math.round(headerBefore.top),
      headerTopAfter: Math.round(headerAfter.top),
      closeTop: Math.round(closeRect.top),
      closeBottom: Math.round(closeRect.bottom),
      scrollHeight,
      clientHeight,
      scrollBefore,
      scrollAfter,
      touchMoveBlocked,
      lastStopBottom: Math.round(lastStopRect.bottom),
      winScrollY,
      stillOpen,
    };
  });

  expect(trainResult.stopCount).toBe(18);
  expect(trainResult.dialogOpen, JSON.stringify(trainResult)).toBe(true);
  expect(trainResult.surfHeight, JSON.stringify(trainResult)).toBeGreaterThan(200);
  expect(trainResult.surfTop).toBeGreaterThanOrEqual(0);
  expect(trainResult.surfBottom).toBeLessThanOrEqual(845);
  expect(trainResult.headerTopBefore).toBeGreaterThanOrEqual(0);
  expect(trainResult.closeTop).toBeGreaterThanOrEqual(0);
  expect(trainResult.closeBottom).toBeLessThanOrEqual(844);
  expect(trainResult.scrollHeight).toBeGreaterThan(trainResult.clientHeight);
  expect(trainResult.touchMoveBlocked).toBe(false);
  expect(trainResult.scrollAfter).toBeGreaterThan(trainResult.scrollBefore);
  expect(Math.abs(trainResult.headerTopAfter - trainResult.headerTopBefore)).toBeLessThanOrEqual(1);
  expect(trainResult.lastStopBottom).toBeLessThanOrEqual(845);
  expect(trainResult.winScrollY).toBe(0);
  expect(trainResult.stillOpen).toBe(false);

  // 2) Mount m3e-transit-card and test BOTH Departure (22 stops + live bus) AND Journey (22 intermediate stops)
  const transitResult = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const card = document.createElement('m3e-transit-card') as any;
    card.setConfig({
      type: 'custom:m3e-transit-card',
      entities: ['sensor.gtfs2_447'],
    });
    card.hass = {
      language: 'en',
      callService: async () => {},
      states: {
        'sensor.gtfs2_447': {
          entity_id: 'sensor.gtfs2_447',
          state: '5',
          attributes: {
            friendly_name: 'Bus 447',
            route_short_name: '447',
            origin_stop_name: 'VERTUNNI/SALCITO',
            destination_stop_name: 'REBIBBIA (MB)',
            next_departures: [],
          },
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;

    // A) Departure popup with 22 stops + live bus marker
    const now = Date.now();
    const depStops = Array.from({ length: 22 }, (_, i) => {
      const t = new Date(now + (i - 10) * 2 * 60_000);
      return {
        name: i === 0 ? 'CAPOLINEA NORD' : i === 21 ? 'REBIBBIA (MB)' : `FERMATA BUS ${i + 1}`,
        time: `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`,
        isUserOrigin: i === 12,
      };
    });
    card._fetchGeoJsonFeeds = async () => {};
    card._liveVehicles = [
      {
        id: 'veh-A717',
        label: 'A717',
        vehicleLabel: 'A717',
        tripId: 'trip-447-1',
        line: '447',
        stopSequence: 10,
        currentStopName: 'FERMATA BUS 10',
        lat: 41.91,
        lon: 12.56,
        updatedAt: now,
      },
    ];
    await card._openSheet('departure', {
      id: 'dep-447-1',
      entityId: 'sensor.gtfs2_447',
      line: '447',
      lineBg: '#90caf9',
      lineFg: '#0d47a1',
      modeIcon: 'mdi:bus',
      destination: 'REBIBBIA (MB)',
      originStop: 'VERTUNNI/SALCITO',
      minutes: 5,
      deltaMin: 0,
      statusKind: 'on_time',
      isRealtime: true,
      tripId: 'trip-447-1',
      vehicleLabel: 'A717',
      stopsCount: 22,
      stops: depStops,
    });
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 600));

    const depDialogHost = card.shadowRoot!.querySelector('m3e-dialog') as any;
    const depSurface = depDialogHost.shadowRoot.querySelector('.m3e-dialog-surface') as HTMLElement;
    const depScroller = depDialogHost.getScrollContainer() as HTMLElement;
    const depHeader = card.shadowRoot!.querySelector('.sheet-header') as HTMLElement;
    const depCloseBtn = card.shadowRoot!.querySelector('.m3e-close-btn') as HTMLElement;
    const depRows = Array.from(card.shadowRoot!.querySelectorAll('.dep-stop-row')) as HTMLElement[];
    const depLastRow = depRows[depRows.length - 1];

    const depSurfRect = depSurface.getBoundingClientRect();
    const depHeaderBefore = depHeader.getBoundingClientRect();
    const depCloseRect = depCloseBtn.getBoundingClientRect();
    const depWinScrollBefore = window.scrollY;
    const depScrollHeight = depScroller.scrollHeight;
    const depClientHeight = depScroller.clientHeight;

    const depTmEv = new Event('touchmove', { bubbles: true, composed: true, cancelable: true });
    depRows[4].dispatchEvent(depTmEv);
    const depTouchBlocked = depTmEv.defaultPrevented;

    depScroller.scrollTop = 0;
    await new Promise((r) => requestAnimationFrame(r));
    const depScrollStart = depScroller.scrollTop;
    depScroller.scrollTop = depScroller.scrollHeight;
    await new Promise((r) => requestAnimationFrame(r));
    const depScrollEnd = depScroller.scrollTop;
    const depHeaderAfter = depHeader.getBoundingClientRect();
    const depLastRect = depLastRow.getBoundingClientRect();

    depCloseBtn.click();
    await new Promise((r) => setTimeout(r, 450));
    const depStillOpen = Boolean(card.shadowRoot!.querySelector('m3e-dialog'));

    // B) Journey popup with 45 stops (43 intermediate) so it overflows 844px viewport
    const journeyStops = Array.from({ length: 45 }, (_, i) => ({
      name: i === 0 ? 'PARTENZA' : i === 44 ? 'ARRIVO FINALE' : `INTERMEDIA ${i}`,
      time: `19:${String(i % 60).padStart(2, '0')}`,
    }));
    await card._openSheet('journey', undefined, {
      id: 'j-1',
      entityId: 'sensor.gtfs2_447',
      totalDurationMin: 46,
      legs: [
        {
          line: '447',
          lineBg: '#90caf9',
          lineFg: '#0d47a1',
          modeIcon: 'mdi:bus',
          fromStop: 'PARTENZA',
          toStop: 'ARRIVO FINALE',
          departClock: '19:00',
          arriveClock: '19:46',
          isRealtime: true,
          stopsCount: 24,
          stops: journeyStops,
        },
      ],
    });
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 600));

    const jDialogHost = card.shadowRoot!.querySelector('m3e-dialog') as any;
    const jSurface = jDialogHost.shadowRoot.querySelector('.m3e-dialog-surface') as HTMLElement;
    const jScroller = jDialogHost.getScrollContainer() as HTMLElement;
    const jHeader = card.shadowRoot!.querySelector('.sheet-header') as HTMLElement;
    const jCloseBtn = card.shadowRoot!.querySelector('.m3e-close-btn') as HTMLElement;
    const interRows = Array.from(card.shadowRoot!.querySelectorAll('.inter-stop-row')) as HTMLElement[];

    const jSurfRect = jSurface.getBoundingClientRect();
    const jHeaderBefore = jHeader.getBoundingClientRect();
    const jCloseRect = jCloseBtn.getBoundingClientRect();
    const jScrollHeight = jScroller.scrollHeight;
    const jClientHeight = jScroller.clientHeight;

    const jTmEv = new Event('touchmove', { bubbles: true, composed: true, cancelable: true });
    interRows[2].dispatchEvent(jTmEv);
    const jTouchBlocked = jTmEv.defaultPrevented;

    jScroller.scrollTop = jScroller.scrollHeight;
    await new Promise((r) => requestAnimationFrame(r));
    const jScrollEnd = jScroller.scrollTop;
    const jHeaderAfter = jHeader.getBoundingClientRect();

    jCloseBtn.click();
    await new Promise((r) => setTimeout(r, 450));
    const jStillOpen = Boolean(card.shadowRoot!.querySelector('m3e-dialog'));

    return {
      dep: {
        stopCount: depRows.length,
        surfTop: Math.round(depSurfRect.top),
        surfBottom: Math.round(depSurfRect.bottom),
        headerTopBefore: Math.round(depHeaderBefore.top),
        headerTopAfter: Math.round(depHeaderAfter.top),
        closeTop: Math.round(depCloseRect.top),
        closeBottom: Math.round(depCloseRect.bottom),
        scrollHeight: depScrollHeight,
        clientHeight: depClientHeight,
        scrollStart: depScrollStart,
        scrollEnd: depScrollEnd,
        touchBlocked: depTouchBlocked,
        lastBottom: Math.round(depLastRect.bottom),
        winScrollY: depWinScrollBefore,
        stillOpen: depStillOpen,
      },
      journey: {
        interCount: interRows.length,
        surfTop: Math.round(jSurfRect.top),
        surfBottom: Math.round(jSurfRect.bottom),
        headerTopBefore: Math.round(jHeaderBefore.top),
        headerTopAfter: Math.round(jHeaderAfter.top),
        closeTop: Math.round(jCloseRect.top),
        closeBottom: Math.round(jCloseRect.bottom),
        scrollHeight: jScrollHeight,
        clientHeight: jClientHeight,
        scrollEnd: jScrollEnd,
        touchBlocked: jTouchBlocked,
        stillOpen: jStillOpen,
      },
    };
  });

  // Departure assertions
  expect(transitResult.dep.stopCount).toBe(22);
  expect(transitResult.dep.surfTop).toBeGreaterThanOrEqual(0);
  expect(transitResult.dep.surfBottom).toBeLessThanOrEqual(845);
  expect(transitResult.dep.headerTopBefore).toBeGreaterThanOrEqual(0);
  expect(transitResult.dep.closeTop).toBeGreaterThanOrEqual(0);
  expect(transitResult.dep.closeBottom).toBeLessThanOrEqual(844);
  expect(transitResult.dep.scrollHeight).toBeGreaterThan(transitResult.dep.clientHeight);
  expect(transitResult.dep.touchBlocked).toBe(false);
  expect(transitResult.dep.scrollEnd).toBeGreaterThan(transitResult.dep.scrollStart);
  expect(Math.abs(transitResult.dep.headerTopAfter - transitResult.dep.headerTopBefore)).toBeLessThanOrEqual(1);
  expect(transitResult.dep.lastBottom).toBeLessThanOrEqual(845);
  expect(transitResult.dep.winScrollY).toBe(0);
  expect(transitResult.dep.stillOpen).toBe(false);

  // Journey assertions
  expect(transitResult.journey.interCount).toBe(43);
  expect(transitResult.journey.surfTop).toBeGreaterThanOrEqual(0);
  expect(transitResult.journey.surfBottom).toBeLessThanOrEqual(845);
  expect(transitResult.journey.headerTopBefore).toBeGreaterThanOrEqual(0);
  expect(transitResult.journey.closeTop).toBeGreaterThanOrEqual(0);
  expect(transitResult.journey.closeBottom).toBeLessThanOrEqual(844);
  expect(transitResult.journey.scrollHeight).toBeGreaterThan(transitResult.journey.clientHeight);
  expect(transitResult.journey.touchBlocked).toBe(false);
  expect(transitResult.journey.scrollEnd).toBeGreaterThan(0);
  expect(Math.abs(transitResult.journey.headerTopAfter - transitResult.journey.headerTopBefore)).toBeLessThanOrEqual(1);
  expect(transitResult.journey.stillOpen).toBe(false);

  expect(pageErrors).toEqual([]);
});
