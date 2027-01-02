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

async function runTimer(ctx: QARunContext): Promise<QARunResult> {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QARunResult['sheets'] = [];
  const videos: string[] = [];
  const metrics: Record<string, unknown> = {};
  const autoAnomalies: MotionAnomaly[] = [];

  const imports = ['/src/cards/m3e-timer-card.ts', '/src/editors/m3e-timer-card-editor.ts'];
  registerRoute('/qa-timer-desk-light.html', buildSandboxHtml('light', imports, 0));
  registerRoute('/qa-timer-desk-dark.html', buildSandboxHtml('dark', imports, 0));
  registerRoute('/qa-timer-mob-light.html', buildSandboxHtml('light', imports, 36));
  registerRoute('/qa-timer-mob-dark.html', buildSandboxHtml('dark', imports, 36));

  // --- Sheet 1: 2x2 Static Matrix (Light/Dark x Desktop/Mobile) ---
  // Shows the 4-timer large strip + paused / idle / unavailable states
  {
    const combos: Array<{ label: string; profile: typeof PROFILES.DESKTOP; theme: 'light' | 'dark'; pageFile: string }> = [
      { label: 'DESKTOP LIGHT (4-timer large strip + states)', profile: PROFILES.DESKTOP, theme: 'light', pageFile: 'qa-timer-desk-light.html' },
      { label: 'DESKTOP DARK (4-timer large strip + states)', profile: PROFILES.DESKTOP, theme: 'dark', pageFile: 'qa-timer-desk-dark.html' },
      { label: 'MOBILE LIGHT (390px large strip + states)', profile: PROFILES.MOBILE, theme: 'light', pageFile: 'qa-timer-mob-light.html' },
      { label: 'MOBILE DARK (390px large strip + states)', profile: PROFILES.MOBILE, theme: 'dark', pageFile: 'qa-timer-mob-dark.html' },
    ];
    const tiles: QATile[] = [];
    const widthsSummary: Record<string, Array<{ title: string; width: number }>> = {};

    for (const c of combos) {
      const { context, page } = await createQAContext(browser, c.profile, c.theme);
      await page.goto(`${baseUrl}/${c.pageFile}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      const measured = await page.evaluate(async () => {
        const now = Date.now();
        const mount = document.getElementById('mount')!;
        const states: Record<string, unknown> = {
          'timer.echo_1': {
            entity_id: 'timer.echo_1',
            state: 'active',
            attributes: {
              friendly_name: 'Echo Dot',
              duration: '0:15:00',
              finishes_at: new Date(now + (9 * 60 + 19) * 1000).toISOString(),
            },
          },
          'timer.echo_2': {
            entity_id: 'timer.echo_2',
            state: 'active',
            attributes: {
              friendly_name: 'Echo Dot',
              duration: '0:20:00',
              finishes_at: new Date(now + (14 * 60 + 12) * 1000).toISOString(),
            },
          },
          'timer.forno': {
            entity_id: 'timer.forno',
            state: 'active',
            attributes: {
              friendly_name: 'Forno ventilato',
              duration: '2:00:00',
              finishes_at: new Date(now + (1 * 3600 + 24 * 60 + 8) * 1000).toISOString(),
            },
          },
          'timer.lavatrice': {
            entity_id: 'timer.lavatrice',
            state: 'active',
            attributes: {
              friendly_name: 'Lavatrice cotone eco 60°',
              duration: '3:00:00',
              finishes_at: new Date(now + (2 * 3600 + 5 * 60 + 40) * 1000).toISOString(),
            },
          },
          'timer.paused_one': {
            entity_id: 'timer.paused_one',
            state: 'paused',
            attributes: { friendly_name: 'Pasta', duration: '0:10:00', remaining: '0:04:30' },
          },
          'timer.idle_one': {
            entity_id: 'timer.idle_one',
            state: 'idle',
            attributes: { friendly_name: 'Tisana', duration: '0:05:00' },
          },
          'timer.offline_one': {
            entity_id: 'timer.offline_one',
            state: 'unavailable',
            attributes: { friendly_name: 'Studio', duration: '0:10:00' },
          },
        };
        const hass = { language: 'en', callService: () => {}, states };

        const strip = document.createElement('m3e-timer-card') as HTMLElement & {
          hass: unknown;
          setConfig: (cfg: Record<string, unknown>) => void;
          updateComplete: Promise<unknown>;
        };
        strip.setConfig({
          type: 'custom:m3e-timer-card',
          size: 'large',
          entities: ['timer.echo_1', 'timer.echo_2', 'timer.forno', 'timer.lavatrice'],
        });
        strip.hass = hass;
        mount.appendChild(strip);

        const statesStrip = document.createElement('m3e-timer-card') as HTMLElement & {
          hass: unknown;
          setConfig: (cfg: Record<string, unknown>) => void;
          updateComplete: Promise<unknown>;
        };
        statesStrip.setConfig({
          type: 'custom:m3e-timer-card',
          size: 'large',
          entities: ['timer.paused_one', 'timer.idle_one', 'timer.offline_one'],
        });
        statesStrip.hass = hass;
        mount.appendChild(statesStrip);

        await strip.updateComplete;
        await statesStrip.updateComplete;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const slides = Array.from(
          strip.shadowRoot!.querySelectorAll('.carousel-slide:not(.is-add-slot)'),
        ) as HTMLElement[];
        return slides.map((s) => ({
          title: (s.querySelector('.title')?.textContent || '').trim(),
          width: Math.round(s.querySelector('ha-card')!.getBoundingClientRect().width),
        }));
      });
      widthsSummary[c.label] = measured;
      await page.waitForTimeout(160);
      tiles.push({ label: c.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }
    metrics.stripWidths = widthsSummary;

    const outFile = path.join(outDir, '01-static-matrix.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 2,
      title: 'timer · 01 Static Matrix (Large 4-Timer Strip + Paused/Idle/Offline)',
    });
    sheets.push({ file: '01-static-matrix.png', ...composed });
  }

  // --- Sheet 2: Popup + Visual Editor (IT Light / EN Dark) ---
  {
    const tiles: QATile[] = [];

    // Mobile popup dark
    {
      const { context, page } = await createQAContext(browser, PROFILES.MOBILE, 'dark');
      await page.goto(`${baseUrl}/qa-timer-mob-dark.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async () => {
        const now = Date.now();
        const mount = document.getElementById('mount')!;
        const card = document.createElement('m3e-timer-card') as HTMLElement & {
          hass: unknown;
          setConfig: (cfg: Record<string, unknown>) => void;
          updateComplete: Promise<unknown>;
        };
        card.setConfig({ type: 'custom:m3e-timer-card', size: 'large', entity: 'timer.forno' });
        card.hass = {
          language: 'it',
          callService: () => {},
          states: {
            'timer.forno': {
              entity_id: 'timer.forno',
              state: 'active',
              attributes: {
                friendly_name: 'Forno ventilato',
                duration: '2:00:00',
                finishes_at: new Date(now + (1 * 3600 + 24 * 60 + 8) * 1000).toISOString(),
              },
            },
          },
        };
        mount.appendChild(card);
        await card.updateComplete;
        (card.shadowRoot!.querySelector('ha-card') as HTMLElement).click();
        await new Promise((r) => setTimeout(r, 380));
      });
      tiles.push({ label: 'MOBILE POPUP DARK', pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    // Visual Editor IT Light + EN Dark
    for (const ed of [
      { label: 'EDITOR IT LIGHT', theme: 'light' as const, pageFile: 'qa-timer-desk-light.html', lang: 'it' },
      { label: 'EDITOR EN DARK', theme: 'dark' as const, pageFile: 'qa-timer-desk-dark.html', lang: 'en' },
    ]) {
      const { context, page } = await createQAContext(browser, { width: 520, height: 760, hasTouch: false }, ed.theme);
      await page.goto(`${baseUrl}/${ed.pageFile}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async (lang) => {
        const mount = document.getElementById('mount')!;
        const editor = document.createElement('m3e-timer-card-editor') as HTMLElement & {
          hass: unknown;
          setConfig: (c: Record<string, unknown>) => void;
        };
        editor.hass = {
          language: lang,
          states: {
            'timer.forno': {
              entity_id: 'timer.forno',
              state: 'active',
              attributes: { friendly_name: 'Forno ventilato', duration: '2:00:00' },
            },
          },
        };
        editor.setConfig({ type: 'custom:m3e-timer-card', size: 'large', entity: 'timer.forno' });
        mount.appendChild(editor);
      }, ed.lang);
      await page.waitForTimeout(220);
      tiles.push({ label: ed.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '02-popup-and-editor.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 3,
      title: 'timer · 02 Mobile Popup & Visual Editor (IT Light / EN Dark)',
    });
    sheets.push({ file: '02-popup-and-editor.png', ...composed });
  }

  return { sheets, videos, metrics, autoAnomalies };
}

const PLANT_IMPORTS = [
  '/src/cards/m3e-plant-card.ts',
  '/src/components/m3e-plant-popup.ts',
  '/src/components/m3e-slider.ts',
  '/src/editors/m3e-plant-card-editor.ts',
];

async function runPlant(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  registerRoute('/qa-plant-desk-dark.html', buildSandboxHtml('dark', PLANT_IMPORTS, 0));
  registerRoute('/qa-plant-desk-light.html', buildSandboxHtml('light', PLANT_IMPORTS, 0));
  registerRoute('/qa-plant-mob-dark.html', buildSandboxHtml('dark', PLANT_IMPORTS, 36));
  registerRoute('/qa-plant-mob-light.html', buildSandboxHtml('light', PLANT_IMPORTS, 36));

  // --- Sheet 1: 2x2 Static Matrix (Desktop 2-col + Mobile 1-col, Dark & Light) ---
  {
    const tiles: QATile[] = [];
    const setups = [
      { label: 'DESKTOP DARK (2-COL)', profile: { width: 820, height: 680, hasTouch: false }, theme: 'dark' as const, pageFile: 'qa-plant-desk-dark.html' },
      { label: 'DESKTOP LIGHT (2-COL)', profile: { width: 820, height: 680, hasTouch: false }, theme: 'light' as const, pageFile: 'qa-plant-desk-light.html' },
      { label: 'MOBILE DARK (390px)', profile: { width: 390, height: 844, hasTouch: true }, theme: 'dark' as const, pageFile: 'qa-plant-mob-dark.html' },
      { label: 'MOBILE LIGHT (390px)', profile: { width: 390, height: 844, hasTouch: true }, theme: 'light' as const, pageFile: 'qa-plant-mob-light.html' },
    ];

    for (const s of setups) {
      const { context, page } = await createQAContext(browser, s.profile, s.theme);
      await page.goto(`${baseUrl}/${s.pageFile}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async () => {
        const mount = document.getElementById('mount')!;
        mount.style.width = '100%';
        const todayIso = new Date().toISOString().slice(0, 10);
        const yestIso = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        const in3Iso = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

        const card = document.createElement('m3e-plant-card') as HTMLElement & {
          hass: unknown;
          setConfig: (c: Record<string, unknown>) => void;
          updateComplete: Promise<unknown>;
        };
        card.setConfig({
          type: 'custom:m3e-plant-card',
          title: 'Cura piante',
          todo_entity: 'todo.plant_care',
          entities: ['plant.monstera', 'plant.pothos', 'plant.ficus'],
        });
        card.hass = {
          language: 'it',
          areas: {
            soggiorno: { area_id: 'soggiorno', name: 'Soggiorno' },
            camera: { area_id: 'camera', name: 'Camera' },
          },
          entities: {
            'plant.monstera': { entity_id: 'plant.monstera', area_id: 'soggiorno' },
            'plant.pothos': { entity_id: 'plant.pothos', area_id: 'soggiorno' },
            'plant.ficus': { entity_id: 'plant.ficus', area_id: 'camera' },
          },
          callService: async () => {},
          callWS: async () => ({ result: {} }),
          connection: {
            subscribeMessage: async (cb: (ev: unknown) => void, msg: { type: string }) => {
              if (msg.type === 'todo/item/subscribe') {
                cb({
                  items: [
                    { uid: 't1', summary: 'Annaffia Monstera', status: 'needs_action', due: yestIso },
                    { uid: 't2', summary: 'Annaffia Pothos', status: 'needs_action', due: todayIso },
                    { uid: 't3', summary: 'Concima Ficus', status: 'needs_action', due: in3Iso },
                  ],
                });
              }
              return () => {};
            },
          },
          states: {
            'plant.monstera': { entity_id: 'plant.monstera', state: 'problem', attributes: { friendly_name: 'Monstera', species: 'Monstera deliciosa', moisture_status: 'Low' } },
            'plant.pothos': { entity_id: 'plant.pothos', state: 'ok', attributes: { friendly_name: 'Pothos', species: 'Epipremnum aureum', moisture_status: 'ok' } },
            'plant.ficus': { entity_id: 'plant.ficus', state: 'ok', attributes: { friendly_name: 'Ficus', species: 'Ficus lyrata', moisture_status: 'ok' } },
            'todo.plant_care': { entity_id: 'todo.plant_care', state: '3', attributes: { friendly_name: 'Plant Care' } },
          },
        };
        mount.appendChild(card);
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 120));
      });
      tiles.push({ label: s.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '01-plant-matrix.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 2,
      title: 'plant · 01 Multi-Plant Agenda (Desktop 2-col / Mobile 390px · Dark & Light)',
    });
    sheets.push({ file: '01-plant-matrix.png', ...composed });
  }

  // --- Sheet 2: Shared <m3e-plant-popup> (Desktop Dark) + Visual Editor (IT Light / EN Dark) ---
  {
    const tiles: QATile[] = [];

    {
      const { context, page } = await createQAContext(browser, PROFILES.DESKTOP, 'dark');
      await page.goto(`${baseUrl}/qa-plant-desk-dark.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async () => {
        const mount = document.getElementById('mount')!;
        const card = document.createElement('m3e-plant-card') as HTMLElement & {
          hass: unknown;
          setConfig: (c: Record<string, unknown>) => void;
          updateComplete: Promise<unknown>;
        };
        card.setConfig({ type: 'custom:m3e-plant-card', entity: 'plant.pothos', mode: 'single' });
        card.hass = {
          language: 'it',
          callService: async () => {},
          callWS: async (msg: { type: string }) => {
            if (msg.type === 'plant/get_info') {
              return {
                result: {
                  species: 'Epipremnum aureum',
                  moisture: { current: 48, min: 30, max: 80, unit_of_measurement: '%', entity_id: 'sensor.pothos_moisture' },
                  temperature: { current: 21.5, min: 14, max: 32, unit_of_measurement: '°C', entity_id: 'sensor.pothos_temp' },
                },
              };
            }
            return {};
          },
          states: {
            'plant.pothos': { entity_id: 'plant.pothos', state: 'ok', attributes: { friendly_name: 'Pothos', species: 'Epipremnum aureum', moisture_status: 'ok', temperature_status: 'ok', moisture: 48, temperature: 21.5 } },
            'sensor.pothos_moisture': { entity_id: 'sensor.pothos_moisture', state: '48', attributes: { unit_of_measurement: '%' } },
            'sensor.pothos_temp': { entity_id: 'sensor.pothos_temp', state: '21.5', attributes: { unit_of_measurement: '°C' } },
          },
        };
        mount.appendChild(card);
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 80));
        (card.shadowRoot!.querySelector('.pg-top') as HTMLElement).click();
        await new Promise((r) => setTimeout(r, 340));
      });
      tiles.push({ label: 'PLANT POPUP DARK (CLEAN BANNER)', pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    for (const ed of [
      { label: 'EDITOR IT LIGHT', theme: 'light' as const, pageFile: 'qa-plant-desk-light.html', lang: 'it' },
      { label: 'EDITOR EN DARK', theme: 'dark' as const, pageFile: 'qa-plant-desk-dark.html', lang: 'en' },
    ]) {
      const { context, page } = await createQAContext(browser, { width: 520, height: 760, hasTouch: false }, ed.theme);
      await page.goto(`${baseUrl}/${ed.pageFile}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async (lang) => {
        const mount = document.getElementById('mount')!;
        const editor = document.createElement('m3e-plant-card-editor') as HTMLElement & {
          hass: unknown;
          setConfig: (c: Record<string, unknown>) => void;
        };
        editor.hass = {
          language: lang,
          states: {
            'plant.pothos': { entity_id: 'plant.pothos', state: 'ok', attributes: { friendly_name: 'Pothos' } },
            'todo.plant_care': { entity_id: 'todo.plant_care', state: '2', attributes: { friendly_name: 'Plant Care' } },
          },
        };
        editor.setConfig({ type: 'custom:m3e-plant-card', entities: ['plant.pothos'], todo_entity: 'todo.plant_care' });
        mount.appendChild(editor);
      }, ed.lang);
      await page.waitForTimeout(220);
      tiles.push({ label: ed.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '02-popup-and-editor.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 3,
      title: 'plant · 02 Shared <m3e-plant-popup> & Visual Editor (IT Light / EN Dark)',
    });
    sheets.push({ file: '02-popup-and-editor.png', ...composed });
  }

  return { sheets, videos, metrics, autoAnomalies };
}

const CALENDAR_IMPORTS = [
  '/src/cards/m3e-calendar-card.ts',
  '/src/editors/m3e-calendar-card-editor.ts',
];

async function runCalendar(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  registerRoute('/qa-cal-desk-dark.html', buildSandboxHtml('dark', CALENDAR_IMPORTS, 0));
  registerRoute('/qa-cal-desk-light.html', buildSandboxHtml('light', CALENDAR_IMPORTS, 0));
  registerRoute('/qa-cal-mob-dark.html', buildSandboxHtml('dark', CALENDAR_IMPORTS, 36));
  registerRoute('/qa-cal-mob-light.html', buildSandboxHtml('light', CALENDAR_IMPORTS, 36));

  // --- Sheet 1: 2x2 Static Matrix (Full Month cross-month range + Compact Strip, Dark & Light) ---
  {
    const tiles: QATile[] = [];
    const setups = [
      { label: 'FULL MONTH DARK (CROSS-MONTH RANGE)', profile: { width: 460, height: 760, hasTouch: false }, theme: 'dark' as const, pageFile: 'qa-cal-desk-dark.html', mode: 'full' },
      { label: 'FULL MONTH LIGHT (CROSS-MONTH RANGE)', profile: { width: 460, height: 760, hasTouch: false }, theme: 'light' as const, pageFile: 'qa-cal-desk-light.html', mode: 'full' },
      { label: 'MOBILE COMPACT DARK (390px)', profile: { width: 390, height: 844, hasTouch: true }, theme: 'dark' as const, pageFile: 'qa-cal-mob-dark.html', mode: 'compact' },
      { label: 'MOBILE COMPACT LIGHT (390px)', profile: { width: 390, height: 844, hasTouch: true }, theme: 'light' as const, pageFile: 'qa-cal-mob-light.html', mode: 'compact' },
    ];

    for (const s of setups) {
      const { context, page } = await createQAContext(browser, s.profile, s.theme);
      await page.goto(`${baseUrl}/${s.pageFile}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async (mode) => {
        const mount = document.getElementById('mount')!;
        mount.style.width = '100%';
        const alexa = JSON.stringify([
          ['r1', { id: 'r1', reminderLabel: 'Prendere vitamine', alarmTime: new Date(2026, 11, 30, 8, 30).getTime(), status: 'ON' }],
          ['r2', { id: 'r2', reminderLabel: 'Chiamare dentista', alarmTime: new Date(2026, 11, 31, 15, 0).getTime(), status: 'ON' }],
          ['r3', { id: 'r3', reminderLabel: 'Ritirare pacco', originalDate: '2027-01-02', originalTime: '11:15:00', status: 'ON' }],
        ]);
        const card = document.createElement('m3e-calendar-card') as any;
        card.setConfig({
          type: 'custom:m3e-calendar-card',
          entities: ['calendar.personale'],
          todo_entities: ['todo.casa'],
          sensor_entities: ['sensor.echo_dot_next_reminder', 'sensor.scadenza_bollo'],
          date_picker_mode: mode,
          default_view: 'chronological',
        });
        card.hass = {
          language: 'it',
          callService: async () => {},
          callWS: async () => ({}),
          callApi: async () => [
            { summary: 'Cena di Capodanno', uid: 'nye-1', location: 'Casa', start: { dateTime: '2026-12-31T20:00:00' }, end: { dateTime: '2026-12-31T23:30:00' } },
          ],
          connection: {
            subscribeMessage: async (cb: (ev: unknown) => void, msg: { type: string }) => {
              if (msg.type === 'todo/item/subscribe') {
                cb({ items: [{ uid: 't1', summary: 'Pagare bolletta', status: 'needs_action', due: '2026-12-30' }] });
              }
              return () => {};
            },
          },
          states: {
            'calendar.personale': { entity_id: 'calendar.personale', state: 'on', attributes: { friendly_name: 'Personale', supported_features: 7 } },
            'todo.casa': { entity_id: 'todo.casa', state: '1', attributes: { friendly_name: 'Casa' } },
            'sensor.echo_dot_next_reminder': { entity_id: 'sensor.echo_dot_next_reminder', state: new Date(2026, 11, 30, 8, 30).toISOString(), attributes: { friendly_name: 'Echo Dot next reminder', device_class: 'timestamp', sorted_active: alexa } },
            'sensor.scadenza_bollo': { entity_id: 'sensor.scadenza_bollo', state: new Date(2027, 0, 1, 9, 0).toISOString(), attributes: { friendly_name: 'Scadenza bollo', device_class: 'timestamp' } },
          },
        };
        mount.appendChild(card);
        await card.updateComplete;
        card._viewYear = 2026;
        card._viewMonth = 11;
        card._weekAnchor = '2026-12-30';
        card._rangeStart = '2026-12-30';
        card._rangeEnd = '2027-01-02';
        await card._ensureEventsFetched(true);
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 120));
      }, s.mode);
      tiles.push({ label: s.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '01-calendar-matrix.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 2,
      title: 'calendar · 01 Full Grid (Outside-Month Range) & Compact Strip · Dark & Light',
    });
    sheets.push({ file: '01-calendar-matrix.png', ...composed });
  }

  // --- Sheet 2: Event View Popup + Edit Event Popup + Visual Editor (IT Light / EN Dark) ---
  {
    const tiles: QATile[] = [];

    {
      const { context, page } = await createQAContext(browser, PROFILES.DESKTOP, 'dark');
      await page.goto(`${baseUrl}/qa-cal-desk-dark.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async () => {
        const mount = document.getElementById('mount')!;
        const card = document.createElement('m3e-calendar-card') as any;
        card.setConfig({ type: 'custom:m3e-calendar-card', entities: ['calendar.personale'], default_view: 'chronological' });
        card.hass = {
          language: 'it',
          callService: async () => {},
          callWS: async () => ({}),
          callApi: async () => [
            { summary: 'Cena di Capodanno', uid: 'nye-1', location: 'Casa', description: 'Menu fisso e brindisi', start: { dateTime: '2026-12-31T20:00:00' }, end: { dateTime: '2026-12-31T23:30:00' } },
          ],
          states: {
            'calendar.personale': { entity_id: 'calendar.personale', state: 'on', attributes: { friendly_name: 'Personale', supported_features: 7 } },
          },
        };
        mount.appendChild(card);
        await card.updateComplete;
        card._viewYear = 2026;
        card._viewMonth = 11;
        card._rangeStart = '2026-12-31';
        card._rangeEnd = '2026-12-31';
        await card._ensureEventsFetched(true);
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 80));
        (card.shadowRoot!.querySelector('.event-row') as HTMLElement).click();
        await new Promise((r) => setTimeout(r, 320));
      });
      tiles.push({ label: 'EVENT VIEW POPUP (CIRCULAR ACTIONS)', pngBuffer: await page.screenshot({ type: 'png' }) });

      await page.evaluate(async () => {
        const card = document.querySelector('m3e-calendar-card') as any;
        const hdr = card.shadowRoot!.querySelector('m3e-dialog.event-detail-dialog m3e-popup-header') as HTMLElement;
        (hdr.shadowRoot!.querySelector('.m3e-ph-actions .m3e-ph-btn') as HTMLElement).click();
        await new Promise((r) => setTimeout(r, 360));
      });
      tiles.push({ label: 'EDIT EVENT POPUP (SYMMETRIC X)', pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    {
      const { context, page } = await createQAContext(browser, { width: 520, height: 760, hasTouch: false }, 'light');
      await page.goto(`${baseUrl}/qa-cal-desk-light.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async () => {
        const mount = document.getElementById('mount')!;
        const editor = document.createElement('m3e-calendar-card-editor') as any;
        editor.hass = {
          language: 'it',
          states: {
            'calendar.personale': { entity_id: 'calendar.personale', state: 'on', attributes: { friendly_name: 'Personale' } },
            'todo.casa': { entity_id: 'todo.casa', state: '1', attributes: { friendly_name: 'Casa' } },
            'sensor.echo_dot_next_reminder': { entity_id: 'sensor.echo_dot_next_reminder', state: '2026-12-30T08:30:00Z', attributes: { friendly_name: 'Echo Dot' } },
          },
        };
        editor.setConfig({
          type: 'custom:m3e-calendar-card',
          entities: ['calendar.personale'],
          todo_entities: ['todo.casa'],
          sensor_entities: ['sensor.echo_dot_next_reminder'],
        });
        mount.appendChild(editor);
      });
      await page.waitForTimeout(220);
      tiles.push({ label: 'EDITOR IT LIGHT (TODO & SENSORS)', pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '02-popups-and-editor.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 3,
      title: 'calendar · 02 Event View, Edit Event & Visual Editor',
    });
    sheets.push({ file: '02-popups-and-editor.png', ...composed });
  }

  return { sheets, videos, metrics, autoAnomalies };
}

const TODO_IMPORTS = [
  '/src/components/m3e-checkbox.ts',
  '/src/cards/m3e-todo-card.ts',
  '/src/editors/m3e-todo-card-editor.ts',
];

async function runTodo(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  registerRoute('/qa-todo-desk-dark.html', buildSandboxHtml('dark', TODO_IMPORTS, 0));
  registerRoute('/qa-todo-desk-light.html', buildSandboxHtml('light', TODO_IMPORTS, 0));
  registerRoute('/qa-todo-mob-dark.html', buildSandboxHtml('dark', TODO_IMPORTS, 36));
  registerRoute('/qa-todo-mob-light.html', buildSandboxHtml('light', TODO_IMPORTS, 36));

  // --- Sheet 1: 2x2 Static Matrix (Multi-list chips, due/description, official M3 checkbox · Dark & Light) ---
  {
    const tiles: QATile[] = [];
    const setups = [
      { label: 'DESKTOP DARK (MULTI-LIST)', profile: { width: 460, height: 680, hasTouch: false }, theme: 'dark' as const, pageFile: 'qa-todo-desk-dark.html' },
      { label: 'DESKTOP LIGHT (MULTI-LIST)', profile: { width: 460, height: 680, hasTouch: false }, theme: 'light' as const, pageFile: 'qa-todo-desk-light.html' },
      { label: 'MOBILE DARK (390px)', profile: { width: 390, height: 844, hasTouch: true }, theme: 'dark' as const, pageFile: 'qa-todo-mob-dark.html' },
      { label: 'MOBILE LIGHT (390px)', profile: { width: 390, height: 844, hasTouch: true }, theme: 'light' as const, pageFile: 'qa-todo-mob-light.html' },
    ];

    for (const s of setups) {
      const { context, page } = await createQAContext(browser, s.profile, s.theme);
      await page.goto(`${baseUrl}/${s.pageFile}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async () => {
        const mount = document.getElementById('mount')!;
        mount.style.width = '100%';
        const now = new Date();
        const fmt = (delta: number) => {
          const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        const card = document.createElement('m3e-todo-card') as any;
        card.setConfig({
          type: 'custom:m3e-todo-card',
          entities: ['todo.spesa', 'todo.casa'],
          sort_order: 'due_date',
        });
        card.hass = {
          language: 'it',
          callService: async () => {},
          callWS: async (msg: { type: string; entity_id?: string }) => {
            if (msg.type === 'todo/item/list') {
              if (msg.entity_id === 'todo.spesa') {
                return {
                  items: [
                    { uid: 's1', summary: 'Latte fresco', status: 'needs_action', due: fmt(-1), description: 'Intero 1L biologico' },
                    { uid: 's2', summary: 'Frutta di stagione', status: 'needs_action', due: fmt(0) },
                    { uid: 's3', summary: 'Pane integrale', status: 'needs_action' },
                    { uid: 's4', summary: 'Pasta', status: 'completed' },
                  ],
                };
              }
              return {
                items: [
                  { uid: 'c1', summary: 'Pagare bolletta luce', status: 'needs_action', due: fmt(1), description: 'Controllare scadenza' },
                ],
              };
            }
            return {};
          },
          states: {
            'todo.spesa': { entity_id: 'todo.spesa', state: '3', attributes: { friendly_name: 'Spesa', supported_features: 127 } },
            'todo.casa': { entity_id: 'todo.casa', state: '1', attributes: { friendly_name: 'Casa', supported_features: 127 } },
          },
        };
        mount.appendChild(card);
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 140));
      });
      tiles.push({ label: s.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '01-todo-matrix.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 2,
      title: 'todo · 01 Multi-List Filter Chips, Metadata & Official M3 Checkbox (Dark & Light)',
    });
    sheets.push({ file: '01-todo-matrix.png', ...composed });
  }

  // --- Sheet 2: Add Task Popup + Visual Editor (IT Light / EN Dark, Zero Header Settings) ---
  {
    const tiles: QATile[] = [];
    {
      const { context, page } = await createQAContext(browser, PROFILES.DESKTOP, 'dark');
      await page.goto(`${baseUrl}/qa-todo-desk-dark.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async () => {
        const mount = document.getElementById('mount')!;
        const card = document.createElement('m3e-todo-card') as any;
        card.setConfig({ type: 'custom:m3e-todo-card', entities: ['todo.spesa', 'todo.casa'] });
        card.hass = {
          language: 'it',
          callService: async () => {},
          callWS: async () => ({ items: [] }),
          states: {
            'todo.spesa': { entity_id: 'todo.spesa', state: '0', attributes: { friendly_name: 'Spesa', supported_features: 127 } },
            'todo.casa': { entity_id: 'todo.casa', state: '0', attributes: { friendly_name: 'Casa', supported_features: 127 } },
          },
        };
        mount.appendChild(card);
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 80));
        (card.shadowRoot!.querySelector('.add-fab-btn') as HTMLElement).click();
        await new Promise((r) => setTimeout(r, 320));
      });
      tiles.push({ label: 'ADD TASK POPUP (QUICK DUE CHIPS)', pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    for (const ed of [
      { label: 'EDITOR IT LIGHT (CLEAN)', theme: 'light' as const, pageFile: 'qa-todo-desk-light.html', lang: 'it' },
      { label: 'EDITOR EN DARK (CLEAN)', theme: 'dark' as const, pageFile: 'qa-todo-desk-dark.html', lang: 'en' },
    ]) {
      const { context, page } = await createQAContext(browser, { width: 520, height: 640, hasTouch: false }, ed.theme);
      await page.goto(`${baseUrl}/${ed.pageFile}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
      await page.evaluate(async (lang) => {
        const mount = document.getElementById('mount')!;
        const editor = document.createElement('m3e-todo-card-editor') as any;
        editor.hass = {
          language: lang,
          states: {
            'todo.spesa': { entity_id: 'todo.spesa', state: '2', attributes: { friendly_name: 'Spesa' } },
          },
        };
        editor.setConfig({ type: 'custom:m3e-todo-card', entities: ['todo.spesa'] });
        mount.appendChild(editor);
      }, ed.lang);
      await page.waitForTimeout(200);
      tiles.push({ label: ed.label, pngBuffer: await page.screenshot({ type: 'png' }) });
      await context.close();
    }

    const outFile = path.join(outDir, '02-popup-and-editor.png');
    const composed = await composeContactSheet(browser, tiles, outFile, {
      cols: 3,
      title: 'todo · 02 Add Task Popup & Clean Editors (Zero Header Settings)',
    });
    sheets.push({ file: '02-popup-and-editor.png', ...composed });
  }

  return { sheets, videos, metrics, autoAnomalies };
}

async function runGlanceStrip(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  const IMPORTS = ['/src/cards/m3e-glance-card.ts', '/src/editors/m3e-glance-card-editor.ts'];
  registerRoute('/qa-glance-dark.html', buildSandboxHtml('dark', IMPORTS, 0));
  registerRoute('/qa-glance-light.html', buildSandboxHtml('light', IMPORTS, 0));

  const tiles: QATile[] = [];
  for (const variant of [
    { label: 'NON-TRANSPARENT DARK', theme: 'dark' as const, pageFile: 'qa-glance-dark.html', transparent: false },
    { label: 'NON-TRANSPARENT LIGHT', theme: 'light' as const, pageFile: 'qa-glance-light.html', transparent: false },
    { label: 'TRANSPARENT DARK', theme: 'dark' as const, pageFile: 'qa-glance-dark.html', transparent: true },
  ]) {
    const { context, page } = await createQAContext(browser, { width: 420, height: 180, hasTouch: false }, variant.theme);
    await page.goto(`${baseUrl}/${variant.pageFile}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    await page.evaluate(async (transparent) => {
      const mount = document.getElementById('mount')!;
      mount.style.padding = '16px';
      const card = document.createElement('m3e-glance-card') as any;
      card.setConfig({
        type: 'custom:m3e-glance-card',
        transparent,
        items: [
          { entity: 'sensor.temp', tap_action: 'popup', show_device_selectors: true },
          { entity: 'sensor.hum', badge: { mode: 'attribute', tone: 'error', condition: { operator: 'above', value: 0 } } },
          { entity: 'sensor.power' },
          { entity: 'sensor.aqi' },
        ],
      });
      card.hass = {
        language: 'it',
        themes: { darkMode: true },
        states: {
          'sensor.temp': { entity_id: 'sensor.temp', state: '21.5', attributes: { friendly_name: 'Salotto', unit_of_measurement: '°C', device_class: 'temperature' } },
          'sensor.hum': { entity_id: 'sensor.hum', state: '48', attributes: { friendly_name: 'Umidità', unit_of_measurement: '%', device_class: 'humidity' } },
          'sensor.power': { entity_id: 'sensor.power', state: '420', attributes: { friendly_name: 'Consumo', unit_of_measurement: 'W' } },
          'sensor.aqi': { entity_id: 'sensor.aqi', state: '18', attributes: { friendly_name: 'Aria' } },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
    }, variant.transparent);
    await page.waitForTimeout(160);
    tiles.push({ label: variant.label, pngBuffer: await page.screenshot({ type: 'png' }) });
    await context.close();
  }

  const outFile = path.join(outDir, '01-glance-strip.png');
  const composed = await composeContactSheet(browser, tiles, outFile, {
    cols: 3,
    title: 'glance-strip · Non-Transparent Inset & Transparent Strip',
  });
  sheets.push({ file: '01-glance-strip.png', ...composed });

  return { sheets, videos, metrics, autoAnomalies };
}

async function runPeopleGlance(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  const IMPORTS = ['/src/cards/m3e-people-card.ts'];
  registerRoute('/qa-people-dark.html', buildSandboxHtml('dark', IMPORTS, 0));
  registerRoute('/qa-people-light.html', buildSandboxHtml('light', IMPORTS, 0));

  const tiles: QATile[] = [];
  for (const variant of [
    { label: 'DESKTOP 1:1 POPUP DARK (AWAY + LOW BATT)', theme: 'dark' as const, pageFile: 'qa-people-dark.html', vp: { width: 640, height: 640, hasTouch: false }, state: 'not_home', batt: 16 },
    { label: 'DESKTOP 1:1 POPUP LIGHT (HOME + BATT)', theme: 'light' as const, pageFile: 'qa-people-light.html', vp: { width: 640, height: 640, hasTouch: false }, state: 'home', batt: 84 },
    { label: 'MOBILE 390px 1:1 POPUP DARK', theme: 'dark' as const, pageFile: 'qa-people-dark.html', vp: { width: 390, height: 844, hasTouch: true }, state: 'not_home', batt: 62 },
  ]) {
    const { context, page } = await createQAContext(browser, variant.vp, variant.theme);
    await page.goto(`${baseUrl}/${variant.pageFile}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    await page.evaluate(async ({ st, batt, dark }) => {
      if (!customElements.get('ha-map')) {
        class HaMapMock extends HTMLElement {
          private _pane!: HTMLElement;
          private _editables: Array<{ location?: [number, number]; radius?: number; element?: HTMLElement }> = [];
          set editableLocations(v: Array<{ location?: [number, number]; radius?: number; element?: HTMLElement }>) {
            this._editables = Array.isArray(v) ? v : [];
            this._draw();
          }
          get editableLocations() { return this._editables; }
          setView() {}
          fitMap() {}
          _draw() {
            if (!this._pane) return;
            this._pane.innerHTML = '';
            for (const loc of this._editables) {
              if (!Array.isArray(loc.location)) continue;
              if (loc.radius) {
                const c = document.createElement('div');
                c.style.cssText = 'position:absolute;left:50%;top:50%;width:92px;height:92px;margin:-46px 0 0 -46px;border-radius:50%;background:rgba(168,199,250,0.18);border:1.5px solid rgba(168,199,250,0.45);';
                this._pane.appendChild(c);
              }
              if (loc.element) {
                const m = document.createElement('div');
                m.style.cssText = 'position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;display:grid;place-items:center;';
                m.appendChild(loc.element);
                this._pane.appendChild(m);
              }
            }
          }
          connectedCallback() {
            if (!this.shadowRoot) {
              const sr = this.attachShadow({ mode: 'open' });
              sr.innerHTML = `<div class="maplibregl-canvas" style="position:relative;width:100%;height:100%;background:${dark ? 'linear-gradient(135deg,#242c3b,#191e28)' : 'linear-gradient(135deg,#dde6f4,#cfd9ea)'}"><div class="pane" style="position:absolute;inset:0;"></div></div>`;
              this._pane = sr.querySelector('.pane') as HTMLElement;
              this._draw();
            }
          }
        }
        customElements.define('ha-map', HaMapMock);
      }
      const mount = document.getElementById('mount')!;
      const card = document.createElement('m3e-people-card') as any;
      card.setConfig({ type: 'custom:m3e-people-card', items: [{ entity: 'person.gianluca', tap_action: 'popup' }] });
      card.hass = {
        language: 'it',
        themes: { darkMode: dark },
        states: {
          'zone.home': { entity_id: 'zone.home', state: 'zoning', attributes: { friendly_name: 'Casa', icon: 'mdi:home' } },
          'person.gianluca': {
            entity_id: 'person.gianluca',
            state: st,
            last_updated: new Date(Date.now() - 4 * 60 * 1000).toISOString(),
            attributes: { friendly_name: 'Gianluca', latitude: 41.9028, longitude: 12.4964, battery_level: batt },
          },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
      (card.shadowRoot!.querySelector('.person-item') as HTMLElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 340));
    }, { st: variant.state, batt: variant.batt, dark: variant.theme === 'dark' });
    tiles.push({ label: variant.label, pngBuffer: await page.screenshot({ type: 'png' }) });
    await context.close();
  }

  const outFile = path.join(outDir, '01-people-map-popup.png');
  const composed = await composeContactSheet(browser, tiles, outFile, {
    cols: 3,
    title: 'people-glance · 1:1 M3E Map Popup (Status-Only Pill, Avatar Marker, Micro-Footer)',
  });
  sheets.push({ file: '01-people-map-popup.png', ...composed });

  return { sheets, videos, metrics, autoAnomalies };
}

async function runFind(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  const IMPORTS = ['/src/cards/m3e-find-card.ts'];
  registerRoute('/qa-find-dark.html', buildSandboxHtml('dark', IMPORTS, 0));
  registerRoute('/qa-find-light.html', buildSandboxHtml('light', IMPORTS, 0));

  const tiles: QATile[] = [];
  for (const variant of [
    { label: 'CAROUSEL DARK', theme: 'dark' as const, pageFile: 'qa-find-dark.html', dark: true },
    { label: 'CAROUSEL LIGHT', theme: 'light' as const, pageFile: 'qa-find-light.html', dark: false },
  ]) {
    const { context, page } = await createQAContext(browser, { width: 440, height: 420, hasTouch: false }, variant.theme);
    await page.goto(`${baseUrl}/${variant.pageFile}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    await page.evaluate(async (dark) => {
      if (!customElements.get('ha-map')) {
        class HaMapMock extends HTMLElement {
          private _pane!: HTMLElement;
          set editableLocations(v: Array<{ element?: HTMLElement }>) {
            if (!this._pane) return;
            this._pane.innerHTML = '';
            for (const loc of v ?? []) if (loc.element) this._pane.appendChild(loc.element);
          }
          setView() {}
          fitMap() {}
          connectedCallback() {
            if (!this.shadowRoot) {
              const sr = this.attachShadow({ mode: 'open' });
              sr.innerHTML = `<div class="maplibregl-canvas" style="position:relative;width:100%;height:100%;background:${dark ? '#1f2532' : '#d8e2f0'}"><div class="pane" style="position:absolute;inset:0;display:grid;place-items:center;"></div></div>`;
              this._pane = sr.querySelector('.pane') as HTMLElement;
            }
          }
        }
        customElements.define('ha-map', HaMapMock);
      }
      const mount = document.getElementById('mount')!;
      mount.style.padding = '12px';
      const card = document.createElement('m3e-find-card') as any;
      card.setConfig({ type: 'custom:m3e-find-card', mode: 'carousel', entities: ['device_tracker.st_s25', 'device_tracker.st_keys'] });
      card.hass = {
        language: 'it',
        themes: { darkMode: dark },
        states: {
          'device_tracker.st_s25': { entity_id: 'device_tracker.st_s25', state: 'home', last_updated: new Date(Date.now() - 4 * 60000).toISOString(), attributes: { friendly_name: 'Galaxy S25', latitude: 41.8, longitude: 12.48, battery_level: 84 } },
          'device_tracker.st_keys': { entity_id: 'device_tracker.st_keys', state: 'not_home', last_updated: new Date(Date.now() - 9 * 60000).toISOString(), attributes: { friendly_name: 'Chiavi', latitude: 41.85, longitude: 12.5, battery_level: 16 } },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
    }, variant.dark);
    await page.waitForTimeout(160);
    tiles.push({ label: variant.label, pngBuffer: await page.screenshot({ type: 'png' }) });
    await context.close();
  }

  const outFile = path.join(outDir, '01-find-card.png');
  const composed = await composeContactSheet(browser, tiles, outFile, {
    cols: 2,
    title: 'find · Solid Dock, Battery/Updated Meta & M3E Device Morph',
  });
  sheets.push({ file: '01-find-card.png', ...composed });
  return { sheets, videos, metrics, autoAnomalies };
}

async function runCamera(ctx: Parameters<QAScenario['run']>[0]) {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QASheetMeta[] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  const IMPORTS = ['/src/cards/m3e-camera-card.ts'];
  registerRoute('/qa-camera-dark.html', buildSandboxHtml('dark', IMPORTS, 0));

  const tiles: QATile[] = [];
  for (const st of [
    { label: 'IDLE (NO FAKE SPINNER)', state: 'idle' },
    { label: 'RECORDING (REC)', state: 'recording' },
    { label: 'OFF (DISTINCT FROM OFFLINE)', state: 'off' },
  ]) {
    const { context, page } = await createQAContext(browser, { width: 420, height: 340, hasTouch: false }, 'dark');
    await page.goto(`${baseUrl}/qa-camera-dark.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    await page.evaluate(async (camState) => {
      const mount = document.getElementById('mount')!;
      mount.style.padding = '12px';
      const card = document.createElement('m3e-camera-card') as any;
      card.setConfig({ type: 'custom:m3e-camera-card', entity: 'camera.ingresso', camera_view: 'auto' });
      card.hass = {
        language: 'it',
        themes: { darkMode: true },
        states: {
          'camera.ingresso': {
            entity_id: 'camera.ingresso',
            state: camState,
            last_updated: new Date(Date.now() - 2 * 60000).toISOString(),
            attributes: { friendly_name: 'Ingresso' },
          },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
    }, st.state);
    await page.waitForTimeout(140);
    tiles.push({ label: st.label, pngBuffer: await page.screenshot({ type: 'png' }) });
    await context.close();
  }

  const outFile = path.join(outDir, '01-camera-states.png');
  const composed = await composeContactSheet(browser, tiles, outFile, {
    cols: 3,
    title: 'camera · Idle, Recording & Off States',
  });
  sheets.push({ file: '01-camera-states.png', ...composed });

  // Sheet 2: Camera Popup Continuous Vertical Timeline (Dark & Light)
  registerRoute('/qa-camera-light.html', buildSandboxHtml('light', IMPORTS, 0));
  const popTiles: QATile[] = [];
  for (const theme of ['dark', 'light'] as const) {
    const { context, page } = await createQAContext(
      browser,
      { width: 880, height: 620, hasTouch: false },
      theme,
    );
    await page.goto(`${baseUrl}/qa-camera-${theme}.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    await page.evaluate(async (isDark) => {
      const mount = document.getElementById('mount')!;
      mount.style.padding = '12px';
      const isoAgo = (m: number) => new Date(Date.now() - m * 60000).toISOString();
      const card = document.createElement('m3e-camera-card') as any;
      card.setConfig({ type: 'custom:m3e-camera-card', entity: 'camera.cucina' });
      card.hass = {
        language: 'it',
        themes: { darkMode: isDark },
        states: {
          'camera.cucina': {
            entity_id: 'camera.cucina',
            state: 'idle',
            last_updated: isoAgo(2),
            attributes: { friendly_name: 'Cucina' },
          },
          'binary_sensor.cucina_motion': {
            entity_id: 'binary_sensor.cucina_motion',
            state: 'off',
            attributes: { friendly_name: 'Cucina motion sensor', device_class: 'motion' },
          },
        },
        callApi: async () => [
          [
            { entity_id: 'camera.cucina', state: 'idle', last_changed: isoAgo(120) },
            { entity_id: 'camera.cucina', state: 'recording', last_changed: isoAgo(45) },
            { entity_id: 'camera.cucina', state: 'idle', last_changed: isoAgo(42) },
          ],
          [
            { entity_id: 'binary_sensor.cucina_motion', state: 'on', last_changed: isoAgo(30) },
            { entity_id: 'binary_sensor.cucina_motion', state: 'off', last_changed: isoAgo(28) },
            { entity_id: 'binary_sensor.cucina_motion', state: 'on', last_changed: isoAgo(12) },
            { entity_id: 'binary_sensor.cucina_motion', state: 'off', last_changed: isoAgo(10) },
          ],
        ],
      };
      mount.appendChild(card);
      await card.updateComplete;
      (card.shadowRoot!.querySelector('.expand-btn') as HTMLButtonElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 340));
      const popup = card.shadowRoot!.querySelector('m3e-camera-popup') as any;
      (popup?.shadowRoot?.querySelector('.cam-tl-row') as HTMLButtonElement | null)?.click();
      await popup?.updateComplete;
      await new Promise((r) => setTimeout(r, 260));
    }, theme === 'dark');
    popTiles.push({ label: `POPUP CONTINUOUS TIMELINE (${theme.toUpperCase()})`, pngBuffer: await page.screenshot({ type: 'png' }) });
    await context.close();
  }
  const outFile2 = path.join(outDir, '02-camera-popup-timeline.png');
  const composed2 = await composeContactSheet(browser, popTiles, outFile2, {
    cols: 2,
    title: 'camera · Continuous Vertical Timeline (Dark & Light, Zero Black Boxes)',
  });
  sheets.push({ file: '02-camera-popup-timeline.png', ...composed2 });
  return { sheets, videos, metrics, autoAnomalies };
}

async function runMealie(ctx: QAScenarioContext): Promise<QAScenarioResult> {
  const { browser, baseUrl, outDir, registerRoute } = ctx;
  const sheets: QAScenarioResult['sheets'] = [];
  const videos: string[] = [];
  const autoAnomalies: QAAnomaly[] = [];
  const metrics: Record<string, unknown> = {};

  const IMPORTS = ['/src/cards/m3e-mealie-card.ts'];
  registerRoute('/qa-mealie-dark.html', buildSandboxHtml('dark', IMPORTS, 0));

  const setupMealiePage = async (
    page: import('@playwright/test').Page,
    mode: 'plan' | 'recipe' | 'cooking',
  ) => {
    await page.goto(`${baseUrl}/qa-mealie-dark.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __QA_READY__?: boolean }).__QA_READY__));
    await page.evaluate(async (viewMode) => {
      const mount = document.getElementById('mount')!;
      mount.style.padding = '12px';
      const recipes = [
        {
          recipe_id: 'r1',
          slug: 'lasagna-bolognese',
          name: 'Lasagna alla Bolognese',
          recipe_servings: 4,
          prep_time: 'PT45M',
          perform_time: 'PT35M',
          total_time: 'PT1H20M',
          categories: [{ slug: 'primi', name: 'Primi' }],
          ingredients: [
            { quantity: 200, unit: { name: 'g', abbreviation: 'g', use_abbreviation: true }, food: { name: 'sfoglia all’uovo' } },
            { quantity: 500, unit: { name: 'g', abbreviation: 'g', use_abbreviation: true }, food: { name: 'ragù bolognese' } },
            { quantity: 0.5, unit: { name: 'l', abbreviation: 'l', use_abbreviation: true }, food: { name: 'besciamella' } },
          ],
          instructions: [
            { title: 'Assemblaggio', text: 'Alterna strati di sfoglia, ragù e besciamella.' },
            { title: 'Forno', text: 'Cuoci a 180°C per 30 minuti.' },
          ],
        },
        {
          recipe_id: 'r2',
          slug: 'tiramisu',
          name: 'Tiramisù Classico',
          recipe_servings: 6,
          prep_time: 'PT25M',
          total_time: 'PT25M',
        },
      ];
      const card = document.createElement('m3e-mealie-card') as any;
      card.setConfig({ type: 'custom:m3e-mealie-card' });
      card.hass = {
        language: 'it',
        themes: { darkMode: true },
        states: {
          'todo.lista_spesa': { entity_id: 'todo.lista_spesa', state: '0', attributes: { friendly_name: 'Lista spesa' } },
        },
        services: { mealie: { get_recipes: {}, get_recipe: {}, import_recipe: {} } },
        callWS: async () => [{ entry_id: 'e1', state: 'loaded' }],
        callService: async (_d: string, s: string) =>
          s === 'get_recipes' ? { response: { recipes: { items: recipes } } } : { response: { recipe: recipes[0] } },
      };
      mount.appendChild(card);
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 140));

      if (viewMode === 'plan') {
        (card.shadowRoot!.querySelector('.swipe-circle-btn.is-plan') as HTMLButtonElement).click();
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 260));
      } else if (viewMode === 'recipe') {
        (card.shadowRoot!.querySelector('.recipe-row') as HTMLElement).click();
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 280));
      } else if (viewMode === 'cooking') {
        (card.shadowRoot!.querySelector('.recipe-row') as HTMLElement).click();
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 260));
        const recDlg = card.shadowRoot!.querySelector('m3e-mealie-recipe-dialog') as any;
        (recDlg?.shadowRoot?.querySelector('.start-cooking-cta') as HTMLButtonElement)?.click();
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 280));
      }
    }, mode);
  };

  const tiles: QATile[] = [];
  for (const m of [
    { label: 'MEAL PLAN DIALOG (CHIPS + DATE-NAV + TEXT-FIELD)', mode: 'plan' as const, vp: { width: 520, height: 680, hasTouch: false } },
    { label: 'RECIPE (READ-ONLY TIMES + STEPPER + TAP-TO-DIM)', mode: 'recipe' as const, vp: { width: 520, height: 760, hasTouch: false } },
    { label: 'COOKING MODE (STEP NAV + INTEGRATED TIMER)', mode: 'cooking' as const, vp: { width: 720, height: 640, hasTouch: false } },
  ]) {
    const { context, page } = await createQAContext(browser, m.vp, 'dark');
    await setupMealiePage(page, m.mode);
    tiles.push({ label: m.label, pngBuffer: await page.screenshot({ type: 'png' }) });
    await context.close();
  }

  const outFile = path.join(outDir, '01-mealie-revamp.png');
  const composed = await composeContactSheet(browser, tiles, outFile, {
    cols: 3,
    title: 'mealie · Import Dialog, Vertical Recipe + Portainer Stepper, Cooking Mode M3E Timer',
  });
  sheets.push({ file: '01-mealie-revamp.png', ...composed });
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
  timer: {
    id: 'timer',
    description: 'm3e-timer-card large 4-timer dynamic strip, states, mobile popup & IT/EN editor',
    run: runTimer,
  },
  plant: {
    id: 'plant',
    description: 'm3e-plant-card multi-plant agenda (desktop 2-col / mobile 390px), shared <m3e-plant-popup> & IT/EN editor',
    run: runPlant,
  },
  calendar: {
    id: 'calendar',
    description: 'm3e-calendar-card full outside-month grid + range, compact strip, Event View, Edit Event & IT/EN editor',
    run: runCalendar,
  },
  todo: {
    id: 'todo',
    description: 'm3e-todo-card multi-list filter chips, due/description metadata, official M3 checkbox & clean editor',
    run: runTodo,
  },
  'glance-strip': {
    id: 'glance-strip',
    description: 'm3e-glance-card non-transparent inset, transparent strip & delegated M3E popup',
    run: runGlanceStrip,
  },
  'people-glance': {
    id: 'people-glance',
    description: 'm3e-people-card 1:1 M3E map popup (status-only pill, avatar marker, micro-footer)',
    run: runPeopleGlance,
  },
  find: {
    id: 'find',
    description: 'm3e-find-card HA 2026 map, solid dock, battery/updated meta & M3E device morph',
    run: runFind,
  },
  camera: {
    id: 'camera',
    description: 'm3e-camera-card idle, recording, and off states',
    run: runCamera,
  },
  mealie: {
    id: 'mealie',
    description: 'm3e-mealie-card Import dialog, vertical recipe popup, Portainer stepper & Cooking Mode M3E timer',
    run: runMealie,
  },
};
