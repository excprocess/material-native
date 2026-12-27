import path from 'node:path';
import type { Browser } from '@playwright/test';
import {
  buildSandboxHtml,
  captureMotionSequence,
  composeContactSheet,
  createQAContext,
  PROFILES,
  type QAAnomaly,
  type QATile,
} from '../composer.ts';

export interface QASheetMeta {
  file: string;
  width: number;
  height: number;
  bytes: number;
}

export interface QAScenarioResult {
  target: string;
  durationMs: number;
  sheets: QASheetMeta[];
  videos: string[];
  metrics: Record<string, unknown>;
  autoAnomalies: QAAnomaly[];
}

export interface QAScenario {
  id: string;
  description: string;
  run: (ctx: {
    browser: Browser;
    baseUrl: string;
    outDir: string;
    registerRoute: (routePath: string, html: string) => void;
  }) => Promise<Omit<QAScenarioResult, 'target' | 'durationMs'>>;
}

const CORE_IMPORTS = [
  '/src/components/m3e-dialog.ts',
  '/src/components/m3e-sub-sheet.ts',
  '/src/components/m3e-popup-header.ts',
  '/src/components/m3e-option-selector.ts',
  '/src/cards/m3e-status-card.ts',
  '/src/cards/m3e-transit-card.ts',
  '/src/cards/m3e-thermostat-card.ts',
];

async function runDialogsCore(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const videoDir = path.join(outDir, 'videos');
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  registerRoute('/qa-desktop-dark.html', buildSandboxHtml('dark', CORE_IMPORTS, 0));
  registerRoute('/qa-mobile-dark.html', buildSandboxHtml('dark', CORE_IMPORTS, 36));

  // --- Sheet 1: Desktop Open from off-center card (scrollY=600) + Close with backdrop + Transit 4 corners ---
  {
    const { context, page } = await createQAContext(browser, PROFILES.DESKTOP, 'dark', videoDir);
    await page.goto(`${baseUrl}/qa-desktop-dark.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));

    await page.evaluate(async () => {
      document.body.style.height = '2400px';
      window.scrollTo(0, 600);
      const mount = document.getElementById('mount')!;
      const card = document.createElement('m3e-status-card') as HTMLElement & {
        setConfig: (c: Record<string, unknown>) => void;
        hass: unknown;
        updateComplete: Promise<unknown>;
      };
      card.id = 'qa-illum';
      card.style.cssText = 'position:absolute;left:820px;top:1160px;width:280px;';
      card.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.illuminance' });
      card.hass = {
        language: 'it',
        callService: () => {},
        callWS: async () => ({}),
        states: {
          'sensor.illuminance': {
            entity_id: 'sensor.illuminance',
            state: '142',
            attributes: { friendly_name: 'Illuminance', device_class: 'illuminance', unit_of_measurement: 'lx' },
            last_changed: new Date().toISOString(),
            last_updated: new Date().toISOString(),
          },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
    });

    const readDialog = () =>
      page.evaluate(() => {
        const card = document.getElementById('qa-illum')!;
        const dlg = card.shadowRoot!.querySelector('m3e-dialog');
        const stage = dlg?.shadowRoot?.querySelector('.m3e-dialog-stage') as HTMLElement | null;
        const surface = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
        const backdrop = dlg?.shadowRoot?.querySelector('.m3e-dialog-backdrop') as HTMLElement | null;
        const body = dlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
        return {
          surfaceOpacity: stage ? parseFloat(getComputedStyle(stage).opacity) : 0,
          contentOpacity: surface ? parseFloat(getComputedStyle(surface).opacity) : 0,
          contentMounted: Boolean(body && body.getBoundingClientRect().height > 10),
          backdropOpacity: backdrop ? parseFloat(getComputedStyle(backdrop).opacity) : 0,
          scrollY: window.scrollY,
        };
      });

    await page.evaluate(() => {
      const card = document.getElementById('qa-illum') as HTMLElement & { openPopup: (r?: DOMRect) => void };
      card.openPopup(new DOMRect(820, 560, 280, 120));
    });

    const openSeq = await captureMotionSequence(
      page,
      [
        { label: 'OPEN +30ms (from card)', phase: 'open', delayMs: 30, measure: readDialog },
        { label: 'OPEN +90ms', phase: 'open', delayMs: 60, measure: readDialog },
        { label: 'OPEN SETTLED', phase: 'settle', delayMs: 220, measure: readDialog },
      ],
      { expectedScrollY: 600 },
    );

    await page.evaluate(() => {
      const card = document.getElementById('qa-illum') as HTMLElement & { closePopup: () => void };
      card.closePopup();
    });

    const closeSeq = await captureMotionSequence(
      page,
      [
        { label: 'CLOSE +45ms', phase: 'close', delayMs: 45, measure: readDialog },
        { label: 'CLOSE +115ms', phase: 'close', delayMs: 70, measure: readDialog },
        { label: 'CLOSE +260ms (unmounted)', phase: 'settle', delayMs: 150, measure: readDialog },
      ],
      { expectedScrollY: 600 },
    );

    // Transit 4 rounded corners
    await page.evaluate(async () => {
      window.scrollTo(0, 0);
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';
      const transit = document.createElement('m3e-transit-card') as HTMLElement & {
        setConfig: (c: Record<string, unknown>) => void;
        hass: unknown;
        updateComplete: Promise<unknown>;
      };
      transit.setConfig({ type: 'custom:m3e-transit-card', entities: ['sensor.gtfs2_447'] });
      transit.hass = {
        language: 'it',
        callService: async () => {},
        states: {
          'sensor.gtfs2_447': {
            entity_id: 'sensor.gtfs2_447',
            state: '5',
            attributes: { friendly_name: 'Bus 447', route_short_name: '447', origin_stop_name: 'VERTUNNI', destination_stop_name: 'REBIBBIA (MB)', next_departures: [] },
          },
        },
      };
      mount.appendChild(transit);
      await transit.updateComplete;
      (transit as unknown as { _fetchGeoJsonFeeds: () => Promise<void> })._fetchGeoJsonFeeds = async () => {};
      await (transit as unknown as { _openSheet: (m: string, d: unknown) => Promise<void> })._openSheet('departure', {
        id: 'dep-447',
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
        stops: Array.from({ length: 12 }, (_, i) => ({ name: `Fermata ${i + 1}`, time: `12:${String(10 + i * 2).padStart(2, '0')}`, isUserOrigin: i === 2 })),
      });
      await transit.updateComplete;
      await new Promise((r) => setTimeout(r, 320));
    });
    const transitPng = await page.screenshot({ type: 'png' });

    const tiles: QATile[] = [
      ...openSeq.tiles,
      ...closeSeq.tiles,
      { label: 'TRANSIT 447 (4 rounded corners)', pngBuffer: transitPng },
    ];
    autoAnomalies.push(...openSeq.anomalies, ...closeSeq.anomalies);
    metrics.desktopOpenClose = { openSamples: openSeq.samples, closeSamples: closeSeq.samples };

    const videoPath = await page.video()?.path();
    await context.close();
    if (videoPath) videos.push(path.relative(outDir, videoPath));

    const outFile = path.join(outDir, '01-desktop-open-close.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 4,
      title: 'dialogs-core · 01 Desktop Open/Close (scrollY=600) + Transit',
    });
    sheets.push({ file: '01-desktop-open-close.png', ...composed });
  }

  // --- Sheet 2: Desktop Dual-Pane (a letto -> History, Ciabatta -> Presa) + Fullscreen Collapsing Header ---
  {
    const { context, page } = await createQAContext(browser, PROFILES.DESKTOP, 'dark');
    await page.goto(`${baseUrl}/qa-desktop-dark.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    const tiles: QATile[] = [];

    // 1. Compact primary (a letto) + History
    await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';
      const dlg = document.createElement('m3e-dialog') as HTMLElement & {
        open: boolean;
        hasSidePane: boolean;
        updateComplete: Promise<unknown>;
      };
      dlg.innerHTML = `
        <m3e-popup-header slot="header" default-title="a letto" default-subtitle="Off"></m3e-popup-header>
        <div slot="primary" style="height:64px;display:flex;align-items:center;padding:0 16px;border-radius:16px;background:#29292f;">Non rilevato</div>
      `;
      const sub = document.createElement('m3e-sub-sheet') as HTMLElement & { open: boolean; sheetTitle: string; bodyMode: 'list' };
      sub.slot = 'side-pane';
      sub.sheetTitle = 'History';
      sub.bodyMode = 'list';
      sub.innerHTML = Array.from({ length: 10 }, (_, i) =>
        `<div style="height:48px;flex:0 0 auto;margin-bottom:8px;border-radius:12px;background:#29292f;padding:0 12px;display:flex;align-items:center;">Evento ${i + 1}</div>`,
      ).join('');
      dlg.appendChild(sub);
      mount.appendChild(dlg);
      await dlg.updateComplete;
      dlg.open = true;
      sub.open = true;
      dlg.hasSidePane = true;
      await dlg.updateComplete;
      await new Promise((r) => setTimeout(r, 340));
    });
    tiles.push({ label: 'DUAL-PANE: a letto -> History', pngBuffer: await page.screenshot({ type: 'png' }) });

    // 2. Ciabatta -> Presa
    await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';
      const now = new Date().toISOString();
      const card = document.createElement('m3e-status-card') as HTMLElement & {
        setConfig: (c: Record<string, unknown>) => void;
        hass: unknown;
        openPopup: () => void;
        updateComplete: Promise<unknown>;
      };
      card.setConfig({ type: 'custom:m3e-status-card', entity: 'switch.ciabatta_1' });
      card.hass = {
        language: 'it',
        callService: () => {},
        callWS: async () => ({}),
        entities: {
          'switch.ciabatta_1': { entity_id: 'switch.ciabatta_1', device_id: 'dev_c' },
          'switch.ciabatta_presa': { entity_id: 'switch.ciabatta_presa', device_id: 'dev_c' },
        },
        devices: { dev_c: { id: 'dev_c', name: 'Ciabatta' } },
        states: {
          'switch.ciabatta_1': { entity_id: 'switch.ciabatta_1', state: 'on', attributes: { friendly_name: 'Ciabatta Presa 1' }, last_changed: now, last_updated: now },
          'switch.ciabatta_presa': { entity_id: 'switch.ciabatta_presa', state: 'on', attributes: { friendly_name: 'Ciabatta Presa' }, last_changed: now, last_updated: now },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
      card.openPopup();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 280));
      (card as unknown as { _inspectedSocketId: string })._inspectedSocketId = 'switch.ciabatta_presa';
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 340));
    });
    tiles.push({ label: 'DUAL-PANE: Ciabatta -> Presa', pngBuffer: await page.screenshot({ type: 'png' }) });

    // 3 & 4. Fullscreen Collapsing Large Header (scrollTop=0 vs scrollTop=350)
    await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';
      const dlg = document.createElement('m3e-dialog') as HTMLElement & {
        open: boolean;
        fullscreen: boolean;
        updateComplete: Promise<unknown>;
      };
      dlg.id = 'qa-fs';
      dlg.fullscreen = true;
      const hdr = document.createElement('m3e-popup-header') as HTMLElement & {
        config: Record<string, unknown>;
        fullscreen: boolean;
        defaultTitle: string;
        defaultSubtitle: string;
      };
      hdr.slot = 'header';
      hdr.fullscreen = true;
      hdr.config = { format: 'large' };
      hdr.defaultTitle = 'Next Alarm';
      hdr.defaultSubtitle = 'Unknown';
      dlg.appendChild(hdr);
      const body = document.createElement('div');
      body.slot = 'primary';
      body.innerHTML = Array.from({ length: 12 }, (_, i) =>
        `<div style="height:110px;margin-bottom:12px;border-radius:20px;background:#1f1f24;padding:16px;">Alarm Card ${i + 1}</div>`,
      ).join('');
      dlg.appendChild(body);
      mount.appendChild(dlg);
      await dlg.updateComplete;
      dlg.open = true;
      await dlg.updateComplete;
      await new Promise((r) => setTimeout(r, 300));
    });
    tiles.push({ label: 'FULLSCREEN COLLAPSING (scrollTop=0)', pngBuffer: await page.screenshot({ type: 'png' }) });

    await page.evaluate(async () => {
      const dlg = document.getElementById('qa-fs')!;
      const surf = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
      surf.scrollTop = 350;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    });
    tiles.push({ label: 'FULLSCREEN COLLAPSING (scrollTop=350)', pngBuffer: await page.screenshot({ type: 'png' }) });

    await context.close();
    const outFile = path.join(outDir, '02-desktop-dualpane-fullscreen.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 2,
      title: 'dialogs-core · 02 Desktop Dual-Pane & Fullscreen Collapsing Header',
    });
    sheets.push({ file: '02-desktop-dualpane-fullscreen.png', ...composed });
  }

  // --- Sheet 3: Mobile Detents (390x844 + 36px status bar overlay) ---
  {
    const { context, page } = await createQAContext(browser, PROFILES.MOBILE, 'dark', videoDir);
    await page.goto(`${baseUrl}/qa-mobile-dark.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));

    await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      const dlg = document.createElement('m3e-dialog') as HTMLElement & {
        open: boolean;
        draggable: boolean;
        mobileMode: 'auto' | 'fullscreen' | 'sheet';
        updateComplete: Promise<unknown>;
      };
      dlg.id = 'qa-mob-dlg';
      dlg.draggable = true;
      dlg.mobileMode = 'auto';
      dlg.innerHTML = `
        <m3e-popup-header slot="header" default-title="REPORT" default-subtitle="Oggi · 14:00 - 15:00"></m3e-popup-header>
        <div slot="primary" style="display:flex;flex-direction:column;gap:10px;padding-bottom:16px;">
          <div style="height:56px;border-radius:16px;background:#29292f;padding:0 16px;display:flex;align-items:center;">Calendario: Lavoro</div>
          <div style="height:56px;border-radius:16px;background:#29292f;padding:0 16px;display:flex;align-items:center;">Luogo: Ufficio</div>
        </div>
      `;
      mount.appendChild(dlg);
      await dlg.updateComplete;
      dlg.open = true;
      await dlg.updateComplete;
      await new Promise((r) => setTimeout(r, 360));
    });

    const tiles: QATile[] = [];
    tiles.push({ label: 'MOBILE RESTING (bottom=0)', pngBuffer: await page.screenshot({ type: 'png' }) });

    // Drag up into 36px status bar zone & capture mid-overlap + expanded
    await page.evaluate(async () => {
      const dlg = document.getElementById('qa-mob-dlg')!;
      const surf = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
      const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
      const zr = zone.getBoundingClientRect();
      const x = zr.left + zr.width / 2;
      const y0 = zr.top + zr.height / 2;
      const mk = (y: number) => new Touch({ identifier: 91, target: zone, clientX: x, clientY: y });
      zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(y0)], targetTouches: [mk(y0)], changedTouches: [mk(y0)] }));
      const targetY = y0 - (surf.getBoundingClientRect().top - 16) - 6;
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(targetY)], targetTouches: [mk(targetY)], changedTouches: [mk(targetY)] }));
      await new Promise((r) => requestAnimationFrame(r));
    });
    tiles.push({ label: 'DRAG OVERLAP (sheetTop~16px)', pngBuffer: await page.screenshot({ type: 'png' }) });

    await page.evaluate(async () => {
      const dlg = document.getElementById('qa-mob-dlg')!;
      const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
      const zr = zone.getBoundingClientRect();
      const x = zr.left + zr.width / 2;
      const mk = (y: number) => new Touch({ identifier: 91, target: zone, clientX: x, clientY: y });
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(0)], targetTouches: [mk(0)], changedTouches: [mk(0)] }));
      window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(0)] }));
      await new Promise((r) => setTimeout(r, 220));
    });
    tiles.push({ label: 'EXPANDED SETTLED (top=0)', pngBuffer: await page.screenshot({ type: 'png' }) });

    // Pull down back to resting
    await page.evaluate(async () => {
      const dlg = document.getElementById('qa-mob-dlg')!;
      const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
      const zr = zone.getBoundingClientRect();
      const x = zr.left + zr.width / 2;
      const y0 = zr.top + zr.height / 2;
      const mk = (y: number) => new Touch({ identifier: 92, target: zone, clientX: x, clientY: y });
      zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(y0)], targetTouches: [mk(y0)], changedTouches: [mk(y0)] }));
      window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(y0 + 180)], targetTouches: [mk(y0 + 180)], changedTouches: [mk(y0 + 180)] }));
      window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(y0 + 180)] }));
      await new Promise((r) => setTimeout(r, 420));
    });
    tiles.push({ label: 'PULL-DOWN -> RESTING (open)', pngBuffer: await page.screenshot({ type: 'png' }) });

    // Drag-to-dismiss + anti-flash verification
    const dismissTelemetry = await page.evaluate(async () => {
      const dlg = document.getElementById('qa-mob-dlg')!;
      const surf = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
      const backdrop = dlg.shadowRoot!.querySelector('.m3e-dialog-backdrop') as HTMLElement;
      const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
      const restH = surf.getBoundingClientRect().height;
      const zr = zone.getBoundingClientRect();
      const x = zr.left + zr.width / 2;
      const y0 = zr.top + zr.height / 2;
      const mk = (y: number) => new Touch({ identifier: 93, target: zone, clientX: x, clientY: y });
      zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(y0)], targetTouches: [mk(y0)], changedTouches: [mk(y0)] }));
      const dist = Math.round(restH * 0.80) + 10;
      for (let i = 1; i <= 8; i++) {
        window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(y0 + (dist * i) / 8)], targetTouches: [mk(y0 + (dist * i) / 8)], changedTouches: [mk(y0 + (dist * i) / 8)] }));
        await new Promise((r) => setTimeout(r, 12));
      }
      const opAtRelease = parseFloat(getComputedStyle(backdrop).opacity);
      return { opAtRelease, endY: y0 + dist, x };
    });
    tiles.push({ label: `DRAG-DISMISS (op=${dismissTelemetry.opAtRelease.toFixed(2)})`, pngBuffer: await page.screenshot({ type: 'png' }) });

    await page.evaluate(({ x, endY }) => {
      const dlg = document.getElementById('qa-mob-dlg')!;
      const zone = dlg.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
      const mk = (y: number) => new Touch({ identifier: 93, target: zone, clientX: x, clientY: y });
      window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [mk(endY)] }));
    }, dismissTelemetry);

    const postDismissSeq = await captureMotionSequence(page, [
      {
        label: 'POST-RELEASE +32ms',
        phase: 'drag-dismiss',
        delayMs: 32,
        measure: () =>
          page.evaluate(() => {
            const b = document.getElementById('qa-mob-dlg')?.shadowRoot?.querySelector('.m3e-dialog-backdrop') as HTMLElement | null;
            return { backdropOpacity: b ? parseFloat(getComputedStyle(b).opacity) : 0 };
          }),
      },
      {
        label: 'POST-RELEASE +180ms (closed)',
        phase: 'drag-dismiss',
        delayMs: 148,
        measure: () =>
          page.evaluate(() => {
            const b = document.getElementById('qa-mob-dlg')?.shadowRoot?.querySelector('.m3e-dialog-backdrop') as HTMLElement | null;
            return { backdropOpacity: b ? parseFloat(getComputedStyle(b).opacity) : 0 };
          }),
      },
    ]);

    tiles.push(...postDismissSeq.tiles);
    autoAnomalies.push(...postDismissSeq.anomalies);
    metrics.mobileDetents = {
      opacityAtRelease: dismissTelemetry.opAtRelease,
      postDismissSamples: postDismissSeq.samples,
    };

    const videoPath = await page.video()?.path();
    await context.close();
    if (videoPath) videos.push(path.relative(outDir, videoPath));

    const outFile = path.join(outDir, '03-mobile-detents.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 4,
      title: 'dialogs-core · 03 Mobile Detents (390x844 + 36px safe-area)',
    });
    sheets.push({ file: '03-mobile-detents.png', ...composed });
  }

  return { sheets, videos, metrics, autoAnomalies };
}

async function runThermostat(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const videoDir = path.join(outDir, 'videos');
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  registerRoute('/qa-th-desk-light.html', buildSandboxHtml('light', CORE_IMPORTS, 0));
  registerRoute('/qa-th-desk-dark.html', buildSandboxHtml('dark', CORE_IMPORTS, 0));
  registerRoute('/qa-th-mob-light.html', buildSandboxHtml('light', CORE_IMPORTS, 36));
  registerRoute('/qa-th-mob-dark.html', buildSandboxHtml('dark', CORE_IMPORTS, 36));

  const mountThermostatStates = () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';
    mount.style.maxWidth = '380px';
    const now = new Date().toISOString();
    const hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'climate.heating': {
          entity_id: 'climate.heating',
          state: 'heat',
          attributes: { friendly_name: 'Soggiorno', current_temperature: 20.5, temperature: 22, min_temp: 15, max_temp: 28, hvac_action: 'heating', hvac_modes: ['off', 'heat', 'cool', 'auto'], preset_mode: 'comfort', preset_modes: ['none', 'eco', 'comfort', 'boost'] },
          last_changed: now,
          last_updated: now,
        },
        'climate.off': {
          entity_id: 'climate.off',
          state: 'off',
          attributes: { friendly_name: 'Camera', current_temperature: 19.0, temperature: 20, min_temp: 15, max_temp: 28, hvac_modes: ['off', 'heat'] },
          last_changed: now,
          last_updated: now,
        },
        'climate.unavail': {
          entity_id: 'climate.unavail',
          state: 'unavailable',
          attributes: { friendly_name: 'Studio' },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    for (const eid of ['climate.heating', 'climate.off', 'climate.unavail']) {
      const c = document.createElement('m3e-thermostat-card') as HTMLElement & {
        setConfig: (cfg: Record<string, unknown>) => void;
        hass: unknown;
      };
      c.setConfig({ type: 'custom:m3e-thermostat-card', entity: eid });
      c.hass = hass;
      mount.appendChild(c);
    }
  };

  // --- Sheet 1: 2x2 Static Matrix (Desktop Light/Dark, Mobile Light/Dark) ---
  {
    const tiles: QATile[] = [];
    const combos = [
      { label: 'DESKTOP LIGHT', profile: PROFILES.DESKTOP, theme: 'light' as const, url: '/qa-th-desk-light.html' },
      { label: 'DESKTOP DARK', profile: PROFILES.DESKTOP, theme: 'dark' as const, url: '/qa-th-desk-dark.html' },
      { label: 'MOBILE LIGHT', profile: PROFILES.MOBILE, theme: 'light' as const, url: '/qa-th-mob-light.html' },
      { label: 'MOBILE DARK', profile: PROFILES.MOBILE, theme: 'dark' as const, url: '/qa-th-mob-dark.html' },
    ];
    for (const combo of combos) {
      const { context, page } = await createQAContext(browser, combo.profile, combo.theme);
      await page.goto(`${baseUrl}${combo.url}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(mountThermostatStates);
      await page.waitForTimeout(160);
      tiles.push({ label: combo.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }
    const outFile = path.join(outDir, '01-static-matrix.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 2,
      title: 'thermostat · 01 Static Matrix (heating / off / unavailable)',
    });
    sheets.push({ file: '01-static-matrix.png', ...composed });
  }

  // --- Sheet 2: Desktop Motion (Open dial 1:1, Dual-Pane Mode/Preset, Atomic Close) ---
  {
    const { context, page } = await createQAContext(browser, PROFILES.DESKTOP, 'dark', videoDir);
    await page.goto(`${baseUrl}/qa-th-desk-dark.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    await page.evaluate(mountThermostatStates);
    await page.waitForTimeout(120);

    const readThermo = () =>
      page.evaluate(() => {
        const card = document.querySelector('m3e-thermostat-card')!;
        const st = card.shadowRoot!.querySelector('m3e-status-card')!;
        const dlg = st.shadowRoot!.querySelector('m3e-dialog');
        const stage = dlg?.shadowRoot?.querySelector('.m3e-dialog-stage') as HTMLElement | null;
        const surf = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
        const backdrop = dlg?.shadowRoot?.querySelector('.m3e-dialog-backdrop') as HTMLElement | null;
        const dial = st.shadowRoot!.querySelector('m3e-climate-dial') as HTMLElement | null;
        const svg = (dial?.shadowRoot?.querySelector('svg') ?? dial) as HTMLElement | null;
        const dr = svg?.getBoundingClientRect();
        return {
          surfaceOpacity: stage ? parseFloat(getComputedStyle(stage).opacity) : 0,
          contentOpacity: surf ? parseFloat(getComputedStyle(surf).opacity) : 0,
          contentMounted: Boolean(dial),
          backdropOpacity: backdrop ? parseFloat(getComputedStyle(backdrop).opacity) : 0,
          circleWidth: dr?.width ?? 0,
          circleHeight: dr?.height ?? 0,
        };
      });

    await page.evaluate(() => {
      const card = document.querySelector('m3e-thermostat-card')!;
      (card.shadowRoot!.querySelector('.thermostat-card, ha-card') as HTMLElement).click();
    });

    const openSeq = await captureMotionSequence(page, [
      { label: 'OPEN +35ms (dial 1:1)', phase: 'open', delayMs: 35, measure: readThermo },
      { label: 'OPEN SETTLED', phase: 'settle', delayMs: 260, measure: readThermo },
    ]);

    // Open Mode side-pane
    await page.evaluate(() => {
      const card = document.querySelector('m3e-thermostat-card')!;
      const st = card.shadowRoot!.querySelector('m3e-status-card')!;
      const btn = st.shadowRoot!.querySelector('.trait-card, .mode-btn, .climate-chip') as HTMLElement | null;
      btn?.click();
    });
    const modeSeq = await captureMotionSequence(page, [
      { label: 'DUAL-PANE MODE +100ms', phase: 'settle', delayMs: 100, measure: readThermo },
      { label: 'DUAL-PANE MODE SETTLED', phase: 'settle', delayMs: 240, measure: readThermo },
    ]);

    // Close entire popup atomically
    await page.evaluate(() => {
      const card = document.querySelector('m3e-thermostat-card')!;
      const st = card.shadowRoot!.querySelector('m3e-status-card') as HTMLElement & { closePopup: () => void };
      st.closePopup();
    });
    const closeSeq = await captureMotionSequence(page, [
      { label: 'CLOSE +70ms', phase: 'close', delayMs: 70, measure: readThermo },
      { label: 'CLOSE +240ms (closed)', phase: 'settle', delayMs: 180, measure: readThermo },
    ]);

    autoAnomalies.push(...openSeq.anomalies, ...modeSeq.anomalies, ...closeSeq.anomalies);
    metrics.desktopMotion = {
      openSamples: openSeq.samples,
      modeSamples: modeSeq.samples,
      closeSamples: closeSeq.samples,
    };

    const videoPath = await page.video()?.path();
    await context.close();
    if (videoPath) videos.push(path.relative(outDir, videoPath));

    const outFile = path.join(outDir, '02-motion-desktop.png');
    const composed = await composeContactSheet(
      browser,
      [...openSeq.tiles, ...modeSeq.tiles, ...closeSeq.tiles],
      outFile,
      { cols: 3, title: 'thermostat · 02 Desktop Motion (Open / Mode Dual-Pane / Atomic Close)' },
    );
    sheets.push({ file: '02-motion-desktop.png', ...composed });
  }

  // --- Sheet 3: Mobile Popup + Visual Editor (IT Light & EN Dark) ---
  {
    const tiles: QATile[] = [];
    // Mobile popup
    {
      const { context, page } = await createQAContext(browser, PROFILES.MOBILE, 'dark');
      await page.goto(`${baseUrl}/qa-th-mob-dark.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(mountThermostatStates);
      await page.waitForTimeout(120);
      await page.evaluate(() => {
        const card = document.querySelector('m3e-thermostat-card')!;
        (card.shadowRoot!.querySelector('.thermostat-card, ha-card') as HTMLElement).click();
      });
      await page.waitForTimeout(360);
      tiles.push({ label: 'MOBILE POPUP DARK', pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    // Visual Editor IT Light & EN Dark
    for (const ed of [
      { label: 'EDITOR IT LIGHT', theme: 'light' as const, lang: 'it', url: '/qa-th-desk-light.html' },
      { label: 'EDITOR EN DARK', theme: 'dark' as const, lang: 'en', url: '/qa-th-desk-dark.html' },
    ]) {
      const { context, page } = await createQAContext(browser, { ...PROFILES.DESKTOP, width: 520, height: 800 }, ed.theme);
      await page.goto(`${baseUrl}${ed.url}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async (lang) => {
        const mount = document.getElementById('mount')!;
        mount.innerHTML = '';
        const CardCls = customElements.get('m3e-thermostat-card') as unknown as {
          getConfigElement?: () => Promise<HTMLElement>;
        };
        const editor = (await CardCls?.getConfigElement?.()) as (HTMLElement & {
          setConfig: (c: Record<string, unknown>) => void;
          hass: unknown;
        }) | null;
        if (editor) {
          editor.hass = {
            language: lang,
            states: {
              'climate.heating': {
                entity_id: 'climate.heating',
                state: 'heat',
                attributes: { friendly_name: 'Soggiorno', hvac_modes: ['off', 'heat', 'cool'] },
              },
            },
          };
          editor.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.heating' });
          mount.appendChild(editor);
        }
      }, ed.lang);
      await page.waitForTimeout(220);
      tiles.push({ label: ed.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '03-mobile-and-editor.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 3,
      title: 'thermostat · 03 Mobile Popup & Visual Editor (IT Light / EN Dark)',
    });
    sheets.push({ file: '03-mobile-and-editor.png', ...composed });
  }

  return { sheets, videos, metrics, autoAnomalies };
}

export const QA_SCENARIOS: Record<string, QAScenario> = {
  'dialogs-core': {
    id: 'dialogs-core',
    description: 'Core <m3e-dialog> open/close, scroll preservation, dual-pane, fullscreen collapsing header & mobile detents',
    run: runDialogsCore,
  },
  thermostat: {
    id: 'thermostat',
    description: 'm3e-thermostat-card 2x2 static matrix, desktop dial/dual-pane motion, mobile popup & IT/EN editor',
    run: runThermostat,
  },
};
