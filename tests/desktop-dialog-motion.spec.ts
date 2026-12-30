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
        --md-sys-color-primary-container: #004a77;
        --md-sys-color-on-primary-container: #c2e7ff;
        --md-sys-color-secondary: #bec6dc;
        --md-sys-color-secondary-container: #3e4759;
        --md-sys-color-on-secondary-container: #dae2f9;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #343438;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-outline-variant: #44474f;
        --md-sys-color-scrim: #000000;
      }
      html, body {
        margin: 0;
        padding: 24px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, sans-serif;
      }
      #mount {
        display: flex;
        flex-direction: column;
        gap: 16px;
        max-width: 420px;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-thermostat-card.ts';
      import '/src/cards/m3e-toggle-card.ts';
      import '/src/cards/m3e-status-card.ts';
      import '/src/cards/m3e-transit-card.ts';
      import '/src/cards/m3e-train-card.ts';
      import '/src/components/m3e-media-popup.ts';
      import '/src/components/m3e-dialog.ts';
      import '/src/components/m3e-popup-header.ts';
      window.__MOTION_READY__ = true;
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
        name: 'desktop-dialog-motion-sandbox',
        configureServer(server) {
          server.middlewares.use('/desktop-dialog-motion.html', (_req, res) => {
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

function buildMockHass() {
  const now = new Date().toISOString();
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    language: 'it',
    callService: async () => {},
    callWS: async () => ({
      'input_boolean.modalita_vacanza': [
        { s: 'off', lu: nowSec - 7200 },
        { s: 'on', lu: nowSec - 3600 },
        { s: 'off', lu: nowSec - 600 },
      ],
    }),
    states: {
      'climate.salone': {
        entity_id: 'climate.salone',
        state: 'heat',
        attributes: {
          friendly_name: 'Clima Salone',
          current_temperature: 21.5,
          temperature: 22,
          min_temp: 16,
          max_temp: 30,
          hvac_modes: ['off', 'heat', 'cool', 'auto'],
          preset_mode: 'none',
          preset_modes: ['none', 'eco', 'comfort', 'boost'],
          swing_mode: 'off',
          swing_modes: ['off', 'vertical', 'horizontal', 'both'],
          supported_features: 1 | 16 | 32,
        },
        last_changed: now,
        last_updated: now,
      },
      'input_boolean.modalita_vacanza': {
        entity_id: 'input_boolean.modalita_vacanza',
        state: 'off',
        attributes: { friendly_name: 'Modalità vacanza' },
        last_changed: now,
        last_updated: now,
      },
      'media_player.echo_spot': {
        entity_id: 'media_player.echo_spot',
        state: 'playing',
        attributes: {
          friendly_name: 'Echo spot',
          media_title: 'Shahmaran',
          media_artist: 'Sevdaliza',
          volume_level: 0.45,
          is_volume_muted: false,
          source: 'Echo spot',
          source_list: ['Echo spot', 'Soggiorno', 'Cucina'],
          supported_features: 1 | 4 | 8 | 16 | 32 | 128 | 256 | 2048 | 4096 | 16384,
        },
        last_changed: now,
        last_updated: now,
      },
    },
  };
}

test('1. Zero oval squashing on Thermostat open (1280x800) at t=20, 60, 120, 260ms', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  const samples = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const card = document.createElement('m3e-thermostat-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      openPopup: () => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    card.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.salone' });
    card.hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'climate.salone': {
          entity_id: 'climate.salone',
          state: 'heat',
          attributes: {
            friendly_name: 'Clima Salone',
            current_temperature: 21.5,
            temperature: 22,
            min_temp: 16,
            max_temp: 30,
            hvac_modes: ['off', 'heat', 'cool', 'auto'],
            preset_mode: 'none',
            preset_modes: ['none', 'eco', 'comfort', 'boost'],
            swing_mode: 'off',
            swing_modes: ['off', 'vertical', 'horizontal', 'both'],
            supported_features: 1 | 16 | 32,
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;

    // Trigger popup open by clicking the wide flat card tile
    (card.shadowRoot!.querySelector('.thermostat-card, ha-card') as HTMLElement).click();
    await card.updateComplete;
    const statusHost = card.shadowRoot!.querySelector('m3e-status-card') as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await statusHost.updateComplete;

    const times = [20, 60, 120, 260];
    const out: Array<{ t: number; width: number; height: number; diff: number }> = [];
    let elapsed = 0;
    for (const targetT of times) {
      await new Promise((r) => setTimeout(r, targetT - elapsed));
      elapsed = targetT;
      const dial = statusHost.shadowRoot!.querySelector('m3e-climate-dial') as HTMLElement | null;
      const svg = (dial?.shadowRoot?.querySelector('svg') ?? dial) as HTMLElement | null;
      const r = svg?.getBoundingClientRect();
      const w = r?.width ?? 0;
      const h = r?.height ?? 0;
      out.push({ t: targetT, width: w, height: h, diff: Math.abs(w - h) });
    }
    return out;
  });

  console.log('[Motion#1] Thermostat dial samples:', JSON.stringify(samples));
  for (const s of samples) {
    expect(s.width).toBeGreaterThan(150);
    expect(s.height).toBeGreaterThan(150);
    expect(s.diff, `dial squashed at t=${s.t}ms (${s.width}x${s.height})`).toBeLessThanOrEqual(2);
  }
});

test('2. Real smooth side-pane expansion (not 1-frame) on History & Thermostat Preset, zero primary/dial bounce', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  // A. Toggle card ("Modalità vacanza") -> History side-pane
  const historyRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const card = document.createElement('m3e-toggle-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      openPopup: () => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    const nowSec = Math.floor(Date.now() / 1000);
    card.setConfig({ type: 'custom:m3e-toggle-card', entity: 'input_boolean.modalita_vacanza' });
    card.hass = {
      language: 'it',
      callService: async () => {},
      callWS: async () => ({
        'input_boolean.modalita_vacanza': [
          { s: 'off', lu: nowSec - 7200 },
          { s: 'on', lu: nowSec - 3600 },
        ],
      }),
      states: {
        'input_boolean.modalita_vacanza': {
          entity_id: 'input_boolean.modalita_vacanza',
          state: 'off',
          attributes: { friendly_name: 'Modalità vacanza' },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;
    card.openPopup();
    await new Promise((r) => setTimeout(r, 280));

    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const slot = dlg.shadowRoot!.querySelector('.m3e-dialog-side-slot') as HTMLElement;
    const hdr = card.shadowRoot!.querySelector('m3e-popup-header')!;
    const beforeW = surface.getBoundingClientRect().width;
    const beforeTop = surface.getBoundingClientRect().top;

    // Click History button in header
    const histBtn = hdr.shadowRoot!.querySelector('button[aria-label="Cronologia"], button[aria-label="History"]') as HTMLElement;
    histBtn.click();

    const times = [40, 100, 180, 360];
    const samples: Array<{ t: number; slotW: number; surfaceW: number; surfaceTop: number }> = [];
    let elapsed = 0;
    for (const targetT of times) {
      await new Promise((r) => setTimeout(r, targetT - elapsed));
      elapsed = targetT;
      samples.push({
        t: targetT,
        slotW: slot.getBoundingClientRect().width,
        surfaceW: surface.getBoundingClientRect().width,
        surfaceTop: surface.getBoundingClientRect().top,
      });
    }
    card.remove();
    return { beforeW, beforeTop, samples };
  });

  console.log('[Motion#2A] History side-slot samples:', JSON.stringify(historyRes));
  const histFinal = historyRes.samples[historyRes.samples.length - 1].slotW;
  expect(histFinal).toBeGreaterThanOrEqual(320);
  expect(historyRes.samples.some((s) => s.slotW > 20 && s.slotW < histFinal - 20)).toBe(true);
  for (const s of historyRes.samples) {
    expect(Math.abs(s.surfaceW - historyRes.beforeW)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.surfaceTop - historyRes.beforeTop)).toBeLessThanOrEqual(2);
  }

  // B. Thermostat -> Preset side-pane
  const presetRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const card = document.createElement('m3e-thermostat-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      openPopup: () => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    card.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.salone' });
    card.hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'climate.salone': {
          entity_id: 'climate.salone',
          state: 'heat',
          attributes: {
            friendly_name: 'Clima Salone',
            current_temperature: 21.5,
            temperature: 22,
            min_temp: 16,
            max_temp: 30,
            hvac_modes: ['off', 'heat', 'cool', 'auto'],
            preset_mode: 'none',
            preset_modes: ['none', 'eco', 'comfort', 'boost'],
            swing_mode: 'off',
            swing_modes: ['off', 'vertical', 'horizontal', 'both'],
            supported_features: 1 | 16 | 32,
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;
    (card.shadowRoot!.querySelector('.thermostat-card, ha-card') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 280));

    const statusHost = card.shadowRoot!.querySelector('m3e-status-card')!;
    const dlg = statusHost.shadowRoot!.querySelector('m3e-dialog')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const slot = dlg.shadowRoot!.querySelector('.m3e-dialog-side-slot') as HTMLElement;
    const dialHost = statusHost.shadowRoot!.querySelector('m3e-climate-dial') as HTMLElement;
    const dial = (dialHost.shadowRoot?.querySelector('svg') ?? dialHost) as HTMLElement;
    const beforeW = surface.getBoundingClientRect().width;
    const beforeTop = surface.getBoundingClientRect().top;
    const beforeDialH = dial.getBoundingClientRect().height;

    // Click Preset selector trigger
    const triggers = Array.from(statusHost.shadowRoot!.querySelectorAll('.m3e-selector-trigger, button')) as HTMLElement[];
    const presetBtn = triggers.find((b) => /preset/i.test(b.textContent ?? ''))!;
    presetBtn.click();

    const times = [40, 100, 180, 360];
    const samples: Array<{ t: number; slotW: number; surfaceW: number; surfaceTop: number; dialH: number }> = [];
    let elapsed = 0;
    for (const targetT of times) {
      await new Promise((r) => setTimeout(r, targetT - elapsed));
      elapsed = targetT;
      samples.push({
        t: targetT,
        slotW: slot.getBoundingClientRect().width,
        surfaceW: surface.getBoundingClientRect().width,
        surfaceTop: surface.getBoundingClientRect().top,
        dialH: dial.getBoundingClientRect().height,
      });
    }
    card.remove();
    return { beforeW, beforeTop, beforeDialH, samples };
  });

  console.log('[Motion#2B] Thermostat Preset side-slot samples:', JSON.stringify(presetRes));
  const presetFinal = presetRes.samples[presetRes.samples.length - 1].slotW;
  expect(presetFinal).toBeGreaterThanOrEqual(320);
  expect(presetRes.samples.some((s) => s.slotW > 20 && s.slotW < presetFinal - 20)).toBe(true);
  for (const s of presetRes.samples) {
    expect(Math.abs(s.surfaceW - presetRes.beforeW)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.dialH - presetRes.beforeDialH)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(s.surfaceTop - presetRes.beforeTop)).toBeLessThanOrEqual(2);
  }
});

test('3 & 4. Zero overlap during Swing & Cast close + rapid Echo spot Cast open -> close -> reopen cycle', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  // Part A: Thermostat Swing close -> zero overlap with primary surface across 0..320ms
  const swingClose = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const card = document.createElement('m3e-thermostat-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      openPopup: () => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    card.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.salone' });
    card.hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'climate.salone': {
          entity_id: 'climate.salone',
          state: 'heat',
          attributes: {
            friendly_name: 'Clima Salone',
            current_temperature: 21.5,
            temperature: 22,
            min_temp: 16,
            max_temp: 30,
            hvac_modes: ['off', 'heat', 'cool', 'auto'],
            swing_mode: 'off',
            swing_modes: ['off', 'vertical', 'horizontal', 'both'],
            supported_features: 1 | 32,
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;
    (card.shadowRoot!.querySelector('.thermostat-card, ha-card') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 280));

    const statusHost = card.shadowRoot!.querySelector('m3e-status-card')!;
    const triggers = Array.from(statusHost.shadowRoot!.querySelectorAll('.m3e-selector-trigger, button')) as HTMLElement[];
    const swingBtn = triggers.find((b) => /oscill|swing/i.test(b.textContent ?? ''))!;
    swingBtn.click();
    await new Promise((r) => setTimeout(r, 340));

    const dlg = statusHost.shadowRoot!.querySelector('m3e-dialog')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const slot = dlg.shadowRoot!.querySelector('.m3e-dialog-side-slot') as HTMLElement;
    const sub = statusHost.shadowRoot!.querySelector('m3e-sub-sheet')!;
    const closeBtn = sub.shadowRoot!.querySelector('.close-btn') as HTMLElement;
    closeBtn.click();

    const samples: Array<{ t: number; primaryRight: number; slotLeft: number; slotW: number }> = [];
    for (let t = 30; t <= 330; t += 30) {
      await new Promise((r) => setTimeout(r, 30));
      const pR = surface.getBoundingClientRect().right;
      const sRect = slot.getBoundingClientRect();
      samples.push({ t, primaryRight: pR, slotLeft: sRect.left, slotW: sRect.width });
    }
    card.remove();
    return samples;
  });

  console.log('[Motion#3A] Swing close samples:', JSON.stringify(swingClose));
  for (const s of swingClose) {
    expect(s.slotLeft, `Swing overlapped primary at t=${s.t}ms`).toBeGreaterThanOrEqual(s.primaryRight - 2);
  }

  // Part B: Media Player Cast close (zero overlap) + rapid Echo spot reopen (during close AND after 500ms)
  const castRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const mp = document.createElement('m3e-media-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      open: (originRect?: DOMRect, openCastSheet?: boolean) => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    mp.entityId = 'media_player.echo_spot';
    mp.hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'media_player.echo_spot': {
          entity_id: 'media_player.echo_spot',
          state: 'playing',
          attributes: {
            friendly_name: 'Echo spot',
            media_title: 'Shahmaran',
            media_artist: 'Sevdaliza',
            volume_level: 0.45,
            is_volume_muted: false,
            source: 'Echo spot',
            source_list: ['Echo spot', 'Soggiorno', 'Cucina'],
            supported_features: 1 | 4 | 8 | 16 | 32 | 128 | 256 | 2048 | 4096 | 16384,
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(mp);
    await mp.updateComplete;
    mp.open(undefined, true);
    await new Promise((r) => setTimeout(r, 340));

    const dlg = mp.shadowRoot!.querySelector('m3e-dialog')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const slot = dlg.shadowRoot!.querySelector('.m3e-dialog-side-slot') as HTMLElement;
    const sub = mp.shadowRoot!.querySelector('m3e-sub-sheet')!;
    const pillBtn = mp.shadowRoot!.querySelector('.cast-pill-btn') as HTMLElement;

    // 1. Close Cast and sample overlap every 30ms
    (sub.shadowRoot!.querySelector('.close-btn') as HTMLElement).click();
    const closeSamples: Array<{ t: number; primaryRight: number; slotLeft: number; slotW: number }> = [];
    for (let t = 30; t <= 330; t += 30) {
      await new Promise((r) => setTimeout(r, 30));
      const pR = surface.getBoundingClientRect().right;
      const sRect = slot.getBoundingClientRect();
      closeSamples.push({ t, primaryRight: pR, slotLeft: sRect.left, slotW: sRect.width });
    }

    // 2. Reopen after 500ms via Echo spot pill
    await new Promise((r) => setTimeout(r, 200));
    pillBtn.click();
    await new Promise((r) => setTimeout(r, 360));
    const afterReopenSlow = {
      width: slot.getBoundingClientRect().width,
      opacity: getComputedStyle(slot).opacity,
      subRendered: sub.hasAttribute('data-rendered'),
    };

    // 3. Close Cast, then RAPIDLY click Echo spot mid-close (80ms later!)
    (sub.shadowRoot!.querySelector('.close-btn') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 80));
    pillBtn.click();
    await new Promise((r) => setTimeout(r, 380));
    const afterReopenRapid = {
      width: slot.getBoundingClientRect().width,
      opacity: getComputedStyle(slot).opacity,
      subRendered: sub.hasAttribute('data-rendered'),
      slotLeft: slot.getBoundingClientRect().left,
      primaryRight: surface.getBoundingClientRect().right,
    };

    mp.remove();
    return { closeSamples, afterReopenSlow, afterReopenRapid };
  });

  console.log('[Motion#3B/#4] Cast close & reopen:', JSON.stringify(castRes));
  for (const s of castRes.closeSamples) {
    expect(s.slotLeft, `Cast overlapped player at t=${s.t}ms`).toBeGreaterThanOrEqual(s.primaryRight - 2);
  }
  expect(castRes.afterReopenSlow.width).toBeGreaterThanOrEqual(280);
  expect(castRes.afterReopenSlow.opacity).toBe('1');
  expect(castRes.afterReopenSlow.subRendered).toBe(true);

  expect(castRes.afterReopenRapid.width).toBeGreaterThanOrEqual(280);
  expect(castRes.afterReopenRapid.opacity).toBe('1');
  expect(castRes.afterReopenRapid.subRendered).toBe(true);
  expect(castRes.afterReopenRapid.slotLeft).toBeGreaterThanOrEqual(castRes.afterReopenRapid.primaryRight - 2);
});

test('5. Two-pane desktop (1280x800): zero divider, rounded corners intact after settle, smooth height growth/return for tall History, and reliable reopen after <-', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const card = document.createElement('m3e-toggle-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      openPopup: () => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    const nowSec = Math.floor(Date.now() / 1000);
    // 16 history entries -> tall History side-pane (> primary toggle column height)
    const entries = Array.from({ length: 16 }, (_, i) => ({
      s: i % 2 === 0 ? 'on' : 'off',
      lu: nowSec - (16 - i) * 1800,
    }));
    card.setConfig({
      type: 'custom:m3e-toggle-card',
      entity: 'input_boolean.modalita_vacanza',
    });
    card.hass = {
      language: 'it',
      callService: async () => {},
      callWS: async () => ({ 'input_boolean.modalita_vacanza': entries }),
      states: {
        'input_boolean.modalita_vacanza': {
          entity_id: 'input_boolean.modalita_vacanza',
          state: 'off',
          attributes: { friendly_name: 'Termometro cameretta' },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;
    card.openPopup();
    await new Promise((r) => setTimeout(r, 280));

    const m3eDlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const dialog = m3eDlg.shadowRoot!.querySelector('dialog.m3e-dialog') as HTMLElement;
    const stage = m3eDlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const surface = m3eDlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const slot = m3eDlg.shadowRoot!.querySelector('.m3e-dialog-side-slot') as HTMLElement;
    const hdr = card.shadowRoot!.querySelector('m3e-popup-header')!;
    const histBtn = hdr.shadowRoot!.querySelector(
      'button[aria-label="Cronologia"], button[aria-label="History"]',
    ) as HTMLElement;

    const initialStageH = stage.getBoundingClientRect().height;

    // 1. Open History -> check divider, height growth
    histBtn.click();
    await new Promise((r) => setTimeout(r, 420));

    const borderLeftWhileOpen = getComputedStyle(slot).borderLeftWidth;
    const openStageH = stage.getBoundingClientRect().height;
    const openSlotW = slot.getBoundingClientRect().width;

    // 2. Close History via <- button inside m3e-header-action-sheet -> m3e-sub-sheet
    const actionSheet = m3eDlg.shadowRoot!.querySelector('m3e-header-action-sheet')!;
    const subSheet = actionSheet.shadowRoot!.querySelector('m3e-sub-sheet')!;
    const backBtn = subSheet.shadowRoot!.querySelector('.close-btn') as HTMLElement;
    backBtn.click();

    // Sample intermediate height during close
    await new Promise((r) => setTimeout(r, 100));
    const closeMidH = stage.getBoundingClientRect().height;

    // Wait 500ms after settle and inspect corners + overflow + height return
    await new Promise((r) => setTimeout(r, 420));
    const settledStageH = stage.getBoundingClientRect().height;
    const dlgCs = getComputedStyle(dialog);
    const surfCs = getComputedStyle(surface);
    const settledCorners = {
      dlgTopRight: parseFloat(dlgCs.borderTopRightRadius),
      dlgBottomRight: parseFloat(dlgCs.borderBottomRightRadius),
      surfTopRight: parseFloat(surfCs.borderTopRightRadius),
      surfBottomRight: parseFloat(surfCs.borderBottomRightRadius),
      surfOverflow: surfCs.overflow,
    };

    // 3. Reopen History immediately after settle -> must reopen cleanly!
    histBtn.click();
    await new Promise((r) => setTimeout(r, 420));
    const reopened = {
      width: slot.getBoundingClientRect().width,
      opacity: getComputedStyle(slot).opacity,
      hasDataSideOpen: slot.hasAttribute('data-side-open'),
    };

    card.remove();
    return {
      initialStageH,
      openStageH,
      openSlotW,
      closeMidH,
      settledStageH,
      borderLeftWhileOpen,
      settledCorners,
      reopened,
    };
  });

  // 1. Zero vertical divider
  expect(res.borderLeftWhileOpen).toBe('0px');
  expect(res.openSlotW).toBeGreaterThanOrEqual(320);

  // 2. Rounded corners intact after settle (zero 0px square snap!)
  expect(res.settledCorners.dlgTopRight).toBeGreaterThanOrEqual(24);
  expect(res.settledCorners.dlgBottomRight).toBeGreaterThanOrEqual(24);
  expect(res.settledCorners.surfTopRight).toBeGreaterThanOrEqual(24);
  expect(res.settledCorners.surfBottomRight).toBeGreaterThanOrEqual(24);
  expect(['hidden', 'clip']).toContain(res.settledCorners.surfOverflow);

  // 3. Height adapted smoothly and returned to initial primary height within +-2px
  expect(res.openStageH).toBeGreaterThanOrEqual(res.initialStageH);
  expect(Math.abs(res.settledStageH - res.initialStageH)).toBeLessThanOrEqual(2);

  // 4. Reopen after <- works reliably
  expect(res.reopened.hasDataSideOpen).toBe(true);
  expect(res.reopened.width).toBeGreaterThanOrEqual(280);
  expect(res.reopened.opacity).toBe('1');
});

test('6. Atomic open & close (zero empty box, zero 1-frame snap) across Ciabatta, Illuminance, Finestra & Termostato', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  const results = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const now = new Date().toISOString();
    const hass = {
      language: 'it',
      callService: () => {},
      callWS: async () => ({}),
      entities: {
        'switch.ciabatta_1': { entity_id: 'switch.ciabatta_1', device_id: 'dev_ciabatta' },
        'switch.ciabatta_dac': { entity_id: 'switch.ciabatta_dac', device_id: 'dev_ciabatta' },
      },
      devices: {
        dev_ciabatta: { id: 'dev_ciabatta', name: 'Ciabatta' },
      },
      states: {
        'switch.ciabatta_1': {
          entity_id: 'switch.ciabatta_1',
          state: 'on',
          attributes: { friendly_name: 'Ciabatta' },
          last_changed: now,
          last_updated: now,
        },
        'switch.ciabatta_dac': {
          entity_id: 'switch.ciabatta_dac',
          state: 'on',
          attributes: { friendly_name: 'DAC' },
          last_changed: now,
          last_updated: now,
        },
        'sensor.illuminance': {
          entity_id: 'sensor.illuminance',
          state: '142',
          attributes: { friendly_name: 'Illuminance', device_class: 'illuminance', unit_of_measurement: 'lx' },
          last_changed: now,
          last_updated: now,
        },
        'binary_sensor.finestra': {
          entity_id: 'binary_sensor.finestra',
          state: 'off',
          attributes: { friendly_name: 'Finestra', device_class: 'window' },
          last_changed: now,
          last_updated: now,
        },
        'climate.soggiorno': {
          entity_id: 'climate.soggiorno',
          state: 'heat',
          attributes: {
            friendly_name: 'Termostato',
            current_temperature: 20.5,
            temperature: 21.5,
            min_temp: 15,
            max_temp: 28,
            hvac_modes: ['off', 'heat', 'cool'],
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };

    const mount = document.getElementById('mount')!;
    const out: Record<
      string,
      {
        openMidStageOp: number;
        openMidSurfaceOp: string;
        openDialogBg: string;
        closeSamples: Array<{ t: number; stageOp: number; surfaceOp: string; hasContent: boolean }>;
        closedAfter300: boolean;
      }
    > = {};

    const cases: Array<{ key: string; tag: string; config: Record<string, unknown> }> = [
      { key: 'ciabatta', tag: 'm3e-status-card', config: { type: 'custom:m3e-status-card', entity: 'switch.ciabatta_1' } },
      { key: 'illuminance', tag: 'm3e-status-card', config: { type: 'custom:m3e-status-card', entity: 'sensor.illuminance' } },
      { key: 'finestra', tag: 'm3e-status-card', config: { type: 'custom:m3e-status-card', entity: 'binary_sensor.finestra' } },
      { key: 'termostato', tag: 'm3e-thermostat-card', config: { type: 'custom:m3e-thermostat-card', entity: 'climate.soggiorno' } },
    ];

    for (const c of cases) {
      mount.innerHTML = '';
      const el = document.createElement(c.tag) as HTMLElement & {
        setConfig: (cfg: Record<string, unknown>) => void;
        hass: unknown;
        openPopup?: () => void;
        closePopup?: () => void;
        updateComplete: Promise<unknown>;
      };
      el.setConfig(c.config);
      el.hass = hass;
      mount.appendChild(el);
      await el.updateComplete;

      if (typeof el.openPopup === 'function') {
        el.openPopup();
      } else {
        (el.shadowRoot!.querySelector('.card, .tile-card, .thermostat-card') as HTMLElement)?.click();
      }
      await el.updateComplete;
      await wait(75);

      const findDialog = () =>
        el.shadowRoot!.querySelector('m3e-dialog') ??
        el.shadowRoot!.querySelector('m3e-status-card')?.shadowRoot?.querySelector('m3e-dialog') ??
        el.shadowRoot!.querySelector('m3e-multistate-popup')?.shadowRoot?.querySelector('m3e-dialog') ??
        el.shadowRoot!.querySelector('m3e-history-card')?.shadowRoot?.querySelector('m3e-dialog') ??
        null;
      const dlg = findDialog();
      if (!dlg) throw new Error(`No m3e-dialog found for ${c.key}`);
      const native = dlg.shadowRoot!.querySelector('dialog.m3e-dialog') as HTMLDialogElement;
      const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
      const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;

      const openMidStageOp = parseFloat(getComputedStyle(stage).opacity);
      const openMidSurfaceOp = getComputedStyle(surface).opacity;
      const openDialogBg = getComputedStyle(native).backgroundColor;

      await wait(240);

      // Trigger close via header close button or closePopup
      const statusHost = el.shadowRoot!.querySelector('m3e-status-card') as (HTMLElement & { closePopup?: () => void }) | null;
      if (typeof el.closePopup === 'function') {
        el.closePopup();
      } else if (typeof statusHost?.closePopup === 'function') {
        statusHost.closePopup();
      } else {
        const hdr = el.shadowRoot!.querySelector('m3e-popup-header');
        (hdr?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null)?.click();
      }

      const closeSamples: Array<{ t: number; stageOp: number; surfaceOp: string; hasContent: boolean }> = [];
      let prev = 0;
      for (const t of [40, 90, 140]) {
        await wait(t - prev);
        prev = t;
        const curStage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement | null;
        const curSurf = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement | null;
        const body = dlg.shadowRoot!.querySelector('.m3e-dialog-body') as HTMLElement | null;
        closeSamples.push({
          t,
          stageOp: curStage ? parseFloat(getComputedStyle(curStage).opacity) : 0,
          surfaceOp: curSurf ? getComputedStyle(curSurf).opacity : '0',
          hasContent: Boolean(body && body.getBoundingClientRect().height > 10),
        });
      }

      await wait(180);
      const closedAfter300 = !dlg.shadowRoot!.querySelector('dialog.m3e-dialog[open]');

      out[c.key] = { openMidStageOp, openMidSurfaceOp, openDialogBg, closeSamples, closedAfter300 };
    }
    return out;
  });

  console.log('[Motion#6] Atomic open/close samples:', JSON.stringify(results));

  for (const [key, r] of Object.entries(results)) {
    // 1. Outer <dialog> shell is transparent (never an opaque white/black box)
    expect(r.openDialogBg, `${key} dialog shell must be transparent`).toBe('rgba(0, 0, 0, 0)');
    // 2. Stage animates on open while internal surface stays opacity=1
    expect(r.openMidStageOp, `${key} stage should animate on open`).toBeGreaterThan(0.05);
    expect(r.openMidStageOp, `${key} stage should not snap to 1 instantly at 45ms`).toBeLessThan(0.99);
    expect(r.openMidSurfaceOp, `${key} internal surface must remain opacity=1 during open`).toBe('1');
    // 3. Stage fades smoothly on close (no 1-frame snap) & content stays mounted at opacity=1 while visible
    expect(r.closeSamples[0].stageOp, `${key} stage still fading at 40ms`).toBeGreaterThan(0.15);
    expect(r.closeSamples[2].stageOp, `${key} stage opacity must decrease during close`).toBeLessThan(r.closeSamples[0].stageOp);
    for (const s of r.closeSamples) {
      if (s.stageOp > 0.05) {
        expect(s.surfaceOp, `${key} surface must stay opacity=1 at t=${s.t}ms`).toBe('1');
        expect(s.hasContent, `${key} content must stay mounted at t=${s.t}ms`).toBe(true);
      }
    }
    expect(r.closedAfter300, `${key} dialog must unmount by 300ms`).toBe(true);
  }
});

test('7. Media Player Cast: synchronized direct open, continuous Done morph (no narrow vertical phase), and animated X close', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';
    const mp = document.createElement('m3e-media-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      playerIds: string[];
      open: (origin?: DOMRect, openCast?: boolean) => void;
      close: () => void;
      updateComplete: Promise<unknown>;
    };
    mp.hass = {
      language: 'en',
      callService: () => {},
      states: {
        'media_player.echo_spot': {
          entity_id: 'media_player.echo_spot',
          state: 'playing',
          attributes: {
            friendly_name: 'Echo time',
            media_title: 'Shahmaran',
            media_artist: 'Sevdaliza',
            volume_level: 0.45,
            source: 'Spotify',
            source_list: ['Spotify', 'Bluetooth', 'Radio'],
            supported_features: 152511,
          },
        },
        'media_player.living_room': {
          entity_id: 'media_player.living_room',
          state: 'idle',
          attributes: { friendly_name: 'Living Room', volume_level: 0.3 },
        },
      },
    };
    mp.entityId = 'media_player.echo_spot';
    mp.playerIds = ['media_player.echo_spot', 'media_player.living_room'];
    mount.appendChild(mp);
    await mp.updateComplete;

    // 1. Direct open on Cast -> both columns must have identical opacity=1 inside animating stage
    mp.open(undefined, true);
    await mp.updateComplete;
    await wait(50);

    const dlg = mp.shadowRoot!.querySelector('m3e-dialog')!;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const sideSlot = dlg.shadowRoot!.querySelector('.m3e-dialog-side-slot') as HTMLElement;
    const directOpen = {
      stageOp: parseFloat(getComputedStyle(stage).opacity),
      leftOp: getComputedStyle(surface).opacity,
      rightOp: getComputedStyle(sideSlot).opacity,
      slotW: sideSlot.getBoundingClientRect().width,
    };

    await wait(260);
    const beforeDone = stage.getBoundingClientRect();
    const surfaceOpenRect = surface.getBoundingClientRect();
    const subSheet = mp.shadowRoot!.querySelector('m3e-sub-sheet')!;
    const subBody = subSheet.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement;
    const castFooter = mp.shadowRoot!.querySelector('.cast-sheet-footer') as HTMLElement;
    const sourcesEl = mp.shadowRoot!.querySelector('m3e-option-selector') as HTMLElement;
    const castFooterRect = castFooter.getBoundingClientRect();
    const subBodyRect = subBody.getBoundingClientRect();
    const sourcesRect = sourcesEl.getBoundingClientRect();
    const sourcesVisibleH = Math.max(
      0,
      Math.min(sourcesRect.bottom, subBodyRect.bottom) - Math.max(sourcesRect.top, subBodyRect.top),
    );
    const castLayoutDirect = {
      footerBottom: Math.round(castFooterRect.bottom),
      surfaceBottom: Math.round(surfaceOpenRect.bottom),
      bottomGap: Math.round(Math.abs(castFooterRect.bottom - surfaceOpenRect.bottom)),
      sourcesVisibleH: Math.round(sourcesVisibleH),
      sourcesAboveFooter: sourcesRect.top < castFooterRect.top,
    };

    // 2. Click Done -> continuous morph without narrow vertical intermediate phase
    const doneBtn = mp.shadowRoot!.querySelector('.done-cast-btn, .cast-done-btn, button[aria-label="Done"]') as HTMLElement | null;
    if (doneBtn) {
      doneBtn.click();
    } else {
      (subSheet.shadowRoot!.querySelector('.close-btn') as HTMLElement).click();
    }

    const morphSamples: Array<{ t: number; w: number; h: number; bodyOp: number }> = [];
    const bodyEl = surface.querySelector('.m3e-dialog-body') as HTMLElement;
    let prev = 0;
    for (const t of [20, 40, 50, 90, 150, 200, 340]) {
      await wait(t - prev);
      prev = t;
      const r = surface.getBoundingClientRect();
      morphSamples.push({
        t,
        w: Math.round(r.width),
        h: Math.round(r.height),
        bodyOp: Number(parseFloat(getComputedStyle(bodyEl).opacity).toFixed(3)),
      });
    }
    const afterDone = morphSamples[morphSamples.length - 1];
    const stageCs = getComputedStyle(stage);
    const closedCorners = [
      parseFloat(stageCs.borderTopLeftRadius),
      parseFloat(stageCs.borderTopRightRadius),
      parseFloat(stageCs.borderBottomRightRadius),
      parseFloat(stageCs.borderBottomLeftRadius),
    ];

    // 2b. Reopen Cast from Horizontal -> verify full height & no stale --m3e-primary-height cap
    const castPill = mp.shadowRoot!.querySelector('.cast-pill-btn') as HTMLElement;
    castPill.click();
    await wait(320);
    const reopenSurfaceRect = surface.getBoundingClientRect();
    const reopenFooterRect = castFooter.getBoundingClientRect();
    const castLayoutReopen = {
      footerBottom: Math.round(reopenFooterRect.bottom),
      surfaceBottom: Math.round(reopenSurfaceRect.bottom),
      bottomGap: Math.round(Math.abs(reopenFooterRect.bottom - reopenSurfaceRect.bottom)),
    };

    // 3. Subsequent X close animates smoothly
    mp.close();
    await wait(60);
    const closeMidOp = parseFloat(getComputedStyle(stage).opacity);
    await wait(240);
    const closedFinal = !dlg.shadowRoot!.querySelector('dialog.m3e-dialog[open]');

    return {
      directOpen,
      castLayoutDirect,
      castLayoutReopen,
      beforeDoneW: Math.round(beforeDone.width),
      beforeDoneH: Math.round(surfaceOpenRect.height),
      afterDoneW: afterDone.w,
      afterDoneH: afterDone.h,
      morphSamples,
      closedCorners,
      closeMidOp,
      closedFinal,
    };
  });

  console.log('[Motion#7] Media Cast morph samples:', JSON.stringify(res));

  expect(res.directOpen.leftOp).toBe('1');
  expect(res.directOpen.rightOp).toBe('1');
  expect(res.directOpen.slotW).toBeGreaterThanOrEqual(300);

  // Cast footer anchored to bottom of surface (zero ~100px blank gap) & SOURCES visible
  expect(res.castLayoutDirect.bottomGap).toBeLessThanOrEqual(28);
  expect(res.castLayoutDirect.sourcesAboveFooter).toBe(true);
  expect(res.castLayoutDirect.sourcesVisibleH).toBeGreaterThanOrEqual(48);
  expect(res.castLayoutReopen.bottomGap).toBeLessThanOrEqual(28);

  const minAllowedW = Math.min(res.beforeDoneW, res.afterDoneW) - 10;
  for (const s of res.morphSamples) {
    expect(s.w, `width at t=${s.t}ms must not drop to narrow vertical phase`).toBeGreaterThanOrEqual(minAllowedW);
  }

  // 1. Zero white flash at t=20ms, 50ms: horizontal body opacity must stay >= 0.70 (never 0)
  const s20 = res.morphSamples.find((s) => s.t === 20)!;
  const s50 = res.morphSamples.find((s) => s.t === 50)!;
  expect(s20.bodyOp).toBeGreaterThanOrEqual(0.7);
  expect(s50.bodyOp).toBeGreaterThanOrEqual(0.7);

  // 2. Real continuous height reduction of the white surface (zero 240ms 1-frame snap)
  const hBefore = res.beforeDoneH;
  const hAfter = res.afterDoneH;
  const totalDelta = hBefore - hAfter;
  expect(totalDelta).toBeGreaterThanOrEqual(120);
  const h90 = res.morphSamples.find((s) => s.t === 90)!.h;
  const h150 = res.morphSamples.find((s) => s.t === 150)!.h;
  const h200 = res.morphSamples.find((s) => s.t === 200)!.h;
  expect(h90, `h90=${h90} must drop >25% from hBefore=${hBefore} toward hAfter=${hAfter}`).toBeLessThan(
    hBefore - totalDelta * 0.25,
  );
  expect(h150, `h150=${h150} must be at least 15px lower than h90=${h90}`).toBeLessThan(h90 - 15);
  expect(h200 - hAfter, `no >40% snap between t=200ms (${h200}) and settle (${hAfter})`).toBeLessThanOrEqual(
    totalDelta * 0.4,
  );

  for (const r of res.closedCorners) {
    expect(r).toBeGreaterThanOrEqual(24);
  }
  expect(res.closeMidOp).toBeGreaterThan(0.05);
  expect(res.closeMidOp).toBeLessThan(0.99);
  expect(res.closedFinal).toBe(true);
});

test('8. Transit popup (447 REBIBBIA): 4 rounded corners >= 24px on desktop and flush bottom=844 on mobile resting', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  const setupTransit = async () => {
    await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';
      const card = document.createElement('m3e-transit-card') as HTMLElement & {
        setConfig: (c: Record<string, unknown>) => void;
        hass: unknown;
        updateComplete: Promise<unknown>;
      };
      card.setConfig({
        type: 'custom:m3e-transit-card',
        entities: ['sensor.gtfs2_447'],
      });
      card.hass = {
        language: 'it',
        callService: async () => {},
        callWS: async () => ({}),
        states: {
          'sensor.gtfs2_447': {
            entity_id: 'sensor.gtfs2_447',
            state: '5',
            attributes: {
              friendly_name: 'Bus 447',
              route_short_name: '447',
              origin_stop_name: 'VERTUNNI/SALCITO',
              destination_stop_name: 'REBIBBIA (MB)',
              next_departures: [
                {
                  route: '447',
                  headsign: 'REBIBBIA (MB)',
                  departure_time: new Date(Date.now() + 5 * 60000).toISOString(),
                },
              ],
            },
          },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
      (card as any)._fetchGeoJsonFeeds = async () => {};
      await (card as any)._openSheet('departure', {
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
        stops: [
          { name: 'VERTUNNI/SALCITO', time: '12:05', isUserOrigin: true },
          { name: 'REBIBBIA (MB)', time: '12:25', isUserOrigin: false },
        ],
      });
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 340));
    });
  };

  // Desktop 1280x800
  await setupTransit();
  const desktopCorners = await page.evaluate(() => {
    const card = document.querySelector('m3e-transit-card')!;
    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement | null;
    if (!stage) return null;
    const cs = getComputedStyle(stage);
    return {
      tl: parseFloat(cs.borderTopLeftRadius),
      tr: parseFloat(cs.borderTopRightRadius),
      bl: parseFloat(cs.borderBottomLeftRadius),
      br: parseFloat(cs.borderBottomRightRadius),
      overflow: cs.overflow,
    };
  });
  expect(desktopCorners).not.toBeNull();
  expect(desktopCorners!.tl).toBeGreaterThanOrEqual(24);
  expect(desktopCorners!.tr).toBeGreaterThanOrEqual(24);
  expect(desktopCorners!.bl).toBeGreaterThanOrEqual(24);
  expect(desktopCorners!.br).toBeGreaterThanOrEqual(24);
  expect(['hidden', 'clip']).toContain(desktopCorners!.overflow);

  // Mobile 390x844
  await page.setViewportSize({ width: 390, height: 844 });
  await setupTransit();
  const mobileBottom = await page.evaluate(() => {
    const card = document.querySelector('m3e-transit-card')!;
    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    if (!surface) return null;
    const r = surface.getBoundingClientRect();
    return { bottom: Math.round(r.bottom), vh: window.innerHeight };
  });
  expect(mobileBottom).not.toBeNull();
  expect(Math.abs(mobileBottom!.bottom - mobileBottom!.vh)).toBeLessThanOrEqual(1);
});

test('9. Fullscreen <m3e-dialog fullscreen> (1280x800): 100% viewport coverage, 0px radius, working wheel scroll with pinned header', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';
    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      fullscreen: boolean;
      updateComplete: Promise<unknown>;
    };
    dlg.id = 'fs-test-dlg';
    dlg.fullscreen = true;
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="Next Alarm" default-subtitle="Fullscreen"></m3e-popup-header>
      <div slot="primary" style="display:flex;flex-direction:column;gap:12px;">
        <div id="fs-tall-content" style="height:1400px;background:linear-gradient(#2a2c38,#1b1d26);border-radius:16px;padding:16px;">Top</div>
        <div id="fs-bottom-marker" style="height:48px;">Bottom Marker</div>
      </div>
    `;
    mount.appendChild(dlg);
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 280));
  });

  const before = await page.evaluate(() => {
    const dlg = document.getElementById('fs-test-dlg')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const header = dlg.querySelector('m3e-popup-header') as HTMLElement;
    const body = dlg.shadowRoot!.querySelector('.m3e-dialog-body') as HTMLElement;
    const r = surface.getBoundingClientRect();
    const hr = header.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
      borderRadius: getComputedStyle(surface).borderRadius,
      headerTop: hr.top,
      scrollHeight: body.scrollHeight,
      clientHeight: body.clientHeight,
    };
  });

  expect(Math.abs(before.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.width - 1280)).toBeLessThanOrEqual(1);
  expect(Math.abs(before.height - 800)).toBeLessThanOrEqual(1);
  expect(before.borderRadius).toBe('0px');
  expect(before.scrollHeight).toBeGreaterThan(before.clientHeight + 200);

  // Scroll via real mouse wheel on body
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(120);

  const afterScroll = await page.evaluate(() => {
    const dlg = document.getElementById('fs-test-dlg')!;
    const header = dlg.querySelector('m3e-popup-header') as HTMLElement;
    const body = dlg.shadowRoot!.querySelector('.m3e-dialog-body') as HTMLElement;
    return {
      scrollTop: body.scrollTop,
      headerTop: header.getBoundingClientRect().top,
    };
  });

  expect(afterScroll.scrollTop).toBeGreaterThan(150);
  expect(Math.abs(afterScroll.headerTop - before.headerTop)).toBeLessThanOrEqual(1);
});

test('10. Synced backdrop fade on close (no 1-frame snap) & Train/Transit centered desktop + wheel scroll-lock', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  // A. Backdrop fade synchronization on close
  const backdropRes = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';
    const card = document.createElement('m3e-status-card') as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      hass: unknown;
      openPopup: () => void;
      closePopup: () => void;
      updateComplete: Promise<unknown>;
    };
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
    card.openPopup();
    await card.updateComplete;
    await wait(280);

    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const native = dlg.shadowRoot!.querySelector('dialog.m3e-dialog') as HTMLDialogElement;
    const backdrop = dlg.shadowRoot!.querySelector('.m3e-dialog-backdrop') as HTMLElement;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;

    card.closePopup();
    const samples: Array<{ t: number; stageOp: number; backdropOp: number }> = [];
    let prev = 0;
    for (const t of [40, 90, 140]) {
      await wait(t - prev);
      prev = t;
      samples.push({
        t,
        stageOp: parseFloat(getComputedStyle(stage).opacity),
        backdropOp: parseFloat(getComputedStyle(backdrop).opacity),
      });
    }
    await wait(180);
    const closedAt300 = !native.open;
    return { samples, closedAt300 };
  });

  console.log('[Motion#10A] Backdrop close sync:', JSON.stringify(backdropRes));
  for (const s of backdropRes.samples) {
    if (s.stageOp > 0.25) {
      expect(s.backdropOp, `backdrop must remain visible (>0.05) while stage opacity=${s.stageOp} at t=${s.t}ms`).toBeGreaterThan(0.05);
    }
  }
  expect(backdropRes.closedAt300).toBe(true);

  // B. Train popup centered on desktop, 4 rounded corners >= 24px, wheel scrolls stops (not background page), zero translateX on close
  await page.evaluate(async () => {
    document.body.style.height = '2400px';
    window.scrollTo(0, 0);
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';
    const card = document.createElement('m3e-train-card') as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      hass: unknown;
      updateComplete: Promise<unknown>;
    };
    card.setConfig({ type: 'custom:m3e-train-card', entity: 'sensor.tivoli_departures' });
    const future = new Date(Date.now() + 20 * 60_000);
    const depClock = `${String(future.getHours()).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;
    const trainStops = Array.from({ length: 18 }, (_, i) => ({
      stazione: i === 0 ? 'TIVOLI' : i === 17 ? 'ROMA TIBURTINA' : `STAZIONE ${i + 1}`,
      programmata: `${String(18 + Math.floor((i * 4) / 60)).padStart(2, '0')}:${String((i * 4) % 60).padStart(2, '0')}`,
      binario: String((i % 3) + 1),
      arrivato: i <= 6,
    }));
    card.hass = {
      language: 'it',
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
    await new Promise((r) => setTimeout(r, 80));
    const btn = card.shadowRoot!.querySelector('.train-item') as HTMLElement | null;
    btn?.click();
    await new Promise((r) => setTimeout(r, 320));
  });

  const trainGeom = await page.evaluate(() => {
    const card = document.querySelector('m3e-train-card')!;
    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const body = dlg.shadowRoot!.querySelector('.m3e-dialog-body') as HTMLElement;
    const header = card.shadowRoot!.querySelector('.sheet-header') as HTMLElement;
    const r = stage.getBoundingClientRect();
    const cs = getComputedStyle(stage);
    return {
      left: r.left,
      right: r.right,
      centerX: (r.left + r.right) / 2,
      bottom: r.bottom,
      tl: parseFloat(cs.borderTopLeftRadius),
      tr: parseFloat(cs.borderTopRightRadius),
      bl: parseFloat(cs.borderBottomLeftRadius),
      br: parseFloat(cs.borderBottomRightRadius),
      headerTop: header.getBoundingClientRect().top,
      bodyCenterX: body.getBoundingClientRect().left + body.getBoundingClientRect().width / 2,
      bodyCenterY: body.getBoundingClientRect().top + body.getBoundingClientRect().height / 2,
    };
  });

  expect(Math.abs(trainGeom.centerX - 640)).toBeLessThanOrEqual(4);
  expect(trainGeom.bottom).toBeLessThanOrEqual(784);
  expect(trainGeom.tl).toBeGreaterThanOrEqual(24);
  expect(trainGeom.tr).toBeGreaterThanOrEqual(24);
  expect(trainGeom.bl).toBeGreaterThanOrEqual(24);
  expect(trainGeom.br).toBeGreaterThanOrEqual(24);

  // Wheel over stops list -> scrolls stops list, header stays fixed
  await page.mouse.move(trainGeom.bodyCenterX, trainGeom.bodyCenterY);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(120);

  // Wheel over external backdrop -> background page scrollY MUST stay 0!
  await page.mouse.move(40, 400);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(120);

  const afterWheel = await page.evaluate(() => {
    const card = document.querySelector('m3e-train-card')!;
    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const body = dlg.shadowRoot!.querySelector('.m3e-dialog-body') as HTMLElement;
    const header = card.shadowRoot!.querySelector('.sheet-header') as HTMLElement;
    return {
      bodyScrollTop: body.scrollTop,
      headerTop: header.getBoundingClientRect().top,
      pageScrollY: window.scrollY,
    };
  });

  expect(afterWheel.bodyScrollTop).toBeGreaterThan(100);
  expect(Math.abs(afterWheel.headerTop - trainGeom.headerTop)).toBeLessThanOrEqual(1);
  expect(afterWheel.pageScrollY).toBe(0);

  // Close Train -> zero horizontal translateX shift
  const closeShift = await page.evaluate(async () => {
    const card = document.querySelector('m3e-train-card')!;
    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const leftBefore = stage.getBoundingClientRect().left;
    (card.shadowRoot!.querySelector('.m3e-close-btn') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 90));
    const leftMid = stage.getBoundingClientRect().left;
    await new Promise((r) => setTimeout(r, 200));
    return { leftBefore, leftMid, delta: Math.abs(leftMid - leftBefore) };
  });

  expect(closeShift.delta).toBeLessThanOrEqual(14);
});

test('11. Desktop Fullscreen (1280x800) with Collapsing Large Top App Bar: 100% coverage, header collapses on scroll & reverts at top, HA scrollbar locked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  await page.evaluate(async () => {
    document.body.style.height = '2600px';
    window.scrollTo(0, 0);
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const dlg = document.createElement('m3e-dialog') as HTMLElement & {
      open: boolean;
      fullscreen: boolean;
      updateComplete: Promise<unknown>;
    };
    dlg.id = 'fs-collapse-dlg';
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
    body.innerHTML = `<div style="height:1400px;background:linear-gradient(#262834,#181922);border-radius:20px;padding:24px;">Alarm Cards</div>`;
    dlg.appendChild(body);

    mount.appendChild(dlg);
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 300));
  });

  const atTop = await page.evaluate(() => {
    const dlg = document.getElementById('fs-collapse-dlg')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const hdr = dlg.querySelector('m3e-popup-header')!;
    const compactTitle = hdr.shadowRoot!.querySelector('.m3e-ph-compact-title') as HTMLElement;
    const largeBlock = hdr.shadowRoot!.querySelector('.m3e-ph-large-block') as HTMLElement;
    const r = surface.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
      docOverflow: document.documentElement.style.overflow,
      compactOp: parseFloat(getComputedStyle(compactTitle).opacity),
      largeOp: parseFloat(getComputedStyle(largeBlock).opacity),
      scrollHeight: surface.scrollHeight,
      clientHeight: surface.clientHeight,
    };
  });

  expect(Math.abs(atTop.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(atTop.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(atTop.width - 1280)).toBeLessThanOrEqual(1);
  expect(Math.abs(atTop.height - 800)).toBeLessThanOrEqual(1);
  expect(atTop.compactOp).toBeLessThanOrEqual(0.05);
  expect(atTop.largeOp).toBeGreaterThanOrEqual(0.95);
  expect(atTop.scrollHeight).toBeGreaterThan(atTop.clientHeight + 200);

  // Scroll down via mouse wheel -> compact title appears, top bar stays pinned at top=0, HA page scrollY=0
  await page.mouse.move(640, 420);
  await page.mouse.wheel(0, 350);
  await page.waitForTimeout(160);

  const scrolled = await page.evaluate(() => {
    const dlg = document.getElementById('fs-collapse-dlg')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const hdr = dlg.querySelector('m3e-popup-header')!;
    const topBar = hdr.shadowRoot!.querySelector('.m3e-ph-sticky-bar') as HTMLElement;
    const compactTitle = hdr.shadowRoot!.querySelector('.m3e-ph-compact-title') as HTMLElement;
    return {
      scrollTop: surface.scrollTop,
      compactOp: parseFloat(getComputedStyle(compactTitle).opacity),
      topBarTop: topBar.getBoundingClientRect().top,
      pageScrollY: window.scrollY,
    };
  });

  expect(scrolled.scrollTop).toBeGreaterThan(150);
  expect(scrolled.compactOp).toBeGreaterThanOrEqual(0.95);
  expect(Math.abs(scrolled.topBarTop)).toBeLessThanOrEqual(2);
  expect(scrolled.pageScrollY).toBe(0);

  // Scroll back to 0 -> compact title hides again
  await page.evaluate(async () => {
    const dlg = document.getElementById('fs-collapse-dlg')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    surface.scrollTop = 0;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

  const backTopOp = await page.evaluate(() => {
    const dlg = document.getElementById('fs-collapse-dlg')!;
    const hdr = dlg.querySelector('m3e-popup-header')!;
    const compactTitle = hdr.shadowRoot!.querySelector('.m3e-ph-compact-title') as HTMLElement;
    return parseFloat(getComputedStyle(compactTitle).opacity);
  });
  expect(backTopOp).toBeLessThanOrEqual(0.05);
});

test('12. Desktop scroll preservation (zero reset to 0) + uniform spatial originRect motion from bottom-right card (zero Thermostat oval)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  // A. Scroll preservation on window (scrollY = 600) & HA container (scrollTop = 600) across standard & fullscreen dialogs
  await page.evaluate(async () => {
    document.body.style.height = '2600px';
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';
    mount.style.maxWidth = 'none';

    const haScroller = document.createElement('div');
    haScroller.id = 'ha-scroller';
    haScroller.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:300px;overflow-y:auto;';
    haScroller.innerHTML = '<div style="height:1800px;">HA Scroller</div>';
    mount.appendChild(haScroller);
    haScroller.scrollTop = 600;
    window.scrollTo(0, 600);

    const card = document.createElement('m3e-status-card') as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      hass: unknown;
      openPopup: (origin?: DOMRect) => void;
      closePopup: () => void;
      updateComplete: Promise<unknown>;
    };
    card.id = 'scroll-card';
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

  // Open standard popup from bottom-right card (viewport center ~960, 620) & measure early spatial position
  const spatialRes = await page.evaluate(async () => {
    const card = document.getElementById('scroll-card') as HTMLElement & {
      openPopup: (origin?: DOMRect) => void;
      closePopup: () => void;
      updateComplete: Promise<unknown>;
    };
    const originRect = new DOMRect(820, 560, 280, 120); // center = (960, 620)
    card.openPopup(originRect);
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 25));

    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const earlyR = stage.getBoundingClientRect();
    const scrollAfterOpen = {
      winY: window.scrollY,
      haTop: (document.getElementById('ha-scroller') as HTMLElement).scrollTop,
    };

    await new Promise((r) => setTimeout(r, 280));
    const settledR = stage.getBoundingClientRect();
    return {
      earlyCenterX: earlyR.left + earlyR.width / 2,
      earlyCenterY: earlyR.top + earlyR.height / 2,
      settledCenterX: settledR.left + settledR.width / 2,
      settledCenterY: settledR.top + settledR.height / 2,
      scrollAfterOpen,
    };
  });

  console.log('[Motion#12A] Spatial origin & scroll:', JSON.stringify(spatialRes));
  expect(Math.abs(spatialRes.scrollAfterOpen.winY - 600)).toBeLessThanOrEqual(1);
  expect(Math.abs(spatialRes.scrollAfterOpen.haTop - 600)).toBeLessThanOrEqual(1);
  expect(spatialRes.earlyCenterX).toBeGreaterThan(spatialRes.settledCenterX + 20);
  expect(spatialRes.earlyCenterY).toBeGreaterThan(spatialRes.settledCenterY + 15);

  // Wheel on external backdrop -> background scroll stays locked at 600
  await page.mouse.move(40, 400);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(100);

  const afterWheelAndClose = await page.evaluate(async () => {
    const winDuringWheel = window.scrollY;
    const card = document.getElementById('scroll-card') as HTMLElement & { closePopup: () => void };
    card.closePopup();
    await new Promise((r) => setTimeout(r, 280));
    return {
      winDuringWheel,
      winAfterClose: window.scrollY,
      haAfterClose: (document.getElementById('ha-scroller') as HTMLElement).scrollTop,
    };
  });

  expect(Math.abs(afterWheelAndClose.winDuringWheel - 600)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterWheelAndClose.winAfterClose - 600)).toBeLessThanOrEqual(1);
  expect(Math.abs(afterWheelAndClose.haAfterClose - 600)).toBeLessThanOrEqual(1);

  // B. Thermostat opened from bottom-right card -> uniform scale (dialWidth === dialHeight in every frame!)
  const thermoDial = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const card = document.createElement('m3e-thermostat-card') as HTMLElement & {
      setConfig: (c: Record<string, unknown>) => void;
      hass: unknown;
      updateComplete: Promise<unknown>;
    };
    const now = new Date().toISOString();
    card.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.salone' });
    card.hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'climate.salone': {
          entity_id: 'climate.salone',
          state: 'heat',
          attributes: {
            friendly_name: 'Clima Salone',
            current_temperature: 21.5,
            temperature: 22,
            min_temp: 16,
            max_temp: 30,
            hvac_modes: ['off', 'heat', 'cool'],
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;

    const statusHost = card.shadowRoot!.querySelector('m3e-status-card') as HTMLElement & {
      openPopup: (origin?: DOMRect) => void;
      updateComplete: Promise<unknown>;
    };
    statusHost.openPopup(new DOMRect(820, 560, 280, 120));
    await statusHost.updateComplete;

    const diffs: number[] = [];
    for (const ms of [25, 65, 120, 260]) {
      await new Promise((r) => setTimeout(r, ms === 25 ? 25 : 45));
      const dial = statusHost.shadowRoot!.querySelector('m3e-climate-dial') as HTMLElement | null;
      const svg = (dial?.shadowRoot?.querySelector('svg') ?? dial) as HTMLElement | null;
      if (svg) {
        const r = svg.getBoundingClientRect();
        diffs.push(Math.abs(r.width - r.height));
      }
    }
    return { diffs, winScrollY: window.scrollY };
  });

  expect(thermoDial.diffs.length).toBeGreaterThanOrEqual(3);
  for (const d of thermoDial.diffs) {
    expect(d).toBeLessThanOrEqual(2);
  }
  expect(Math.abs(thermoDial.winScrollY - 600)).toBeLessThanOrEqual(1);
});

test('13. Desktop side-pane ergonomic height: compact primary (a letto -> History <= 540px), Ciabatta -> Presa unclipped + scrollable at 1280x420', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  // A. Compact primary (<= 220px) + tall History side-pane -> stage grows > 340px & <= 540px, primary stays unstretched, closes back <= 220px
  const compactRes = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
    mount.appendChild(dlg);
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    await wait(300);

    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const primaryBefore = Math.round(surface.getBoundingClientRect().height);
    const stageBefore = Math.round(stage.getBoundingClientRect().height);

    // Mount tall History sub-sheet inside side-pane slot
    const sub = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
      bodyMode: 'list' | 'hero';
      updateComplete: Promise<unknown>;
    };
    sub.slot = 'side-pane';
    sub.sheetTitle = 'History';
    sub.bodyMode = 'list';
    sub.innerHTML = Array.from({ length: 14 }, (_, i) =>
      `<div style="height:48px;flex:0 0 auto;margin-bottom:8px;border-radius:12px;background:#29292f;padding:0 12px;display:flex;align-items:center;">Event ${i + 1}</div>`,
    ).join('');
    dlg.appendChild(sub);
    sub.open = true;
    dlg.hasSidePane = true;
    await dlg.updateComplete;
    await wait(360);

    const stageWithHistory = Math.round(stage.getBoundingClientRect().height);
    const primaryWithHistory = Math.round(surface.getBoundingClientRect().height);
    const subBody = sub.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement;
    const historyScrollable = subBody.scrollHeight > subBody.clientHeight;

    // Close History side-pane -> returns smoothly to compact primary height with rounded corners
    sub.open = false;
    dlg.hasSidePane = false;
    await dlg.updateComplete;
    await wait(360);

    const stageAfterClose = Math.round(stage.getBoundingClientRect().height);
    const cs = getComputedStyle(stage);
    const cornersAfterClose = {
      tr: parseFloat(cs.borderTopRightRadius),
      br: parseFloat(cs.borderBottomRightRadius),
    };
    dlg.remove();
    return {
      primaryBefore,
      stageBefore,
      stageWithHistory,
      primaryWithHistory,
      historyScrollable,
      stageAfterClose,
      cornersAfterClose,
    };
  });

  console.log('[Motion#13A] Compact + History:', JSON.stringify(compactRes));
  expect(compactRes.primaryBefore).toBeLessThanOrEqual(220);
  expect(compactRes.stageWithHistory).toBeGreaterThan(340);
  expect(compactRes.stageWithHistory).toBeLessThanOrEqual(540);
  expect(Math.abs(compactRes.primaryWithHistory - compactRes.primaryBefore)).toBeLessThanOrEqual(2);
  expect(compactRes.historyScrollable).toBe(true);
  expect(compactRes.stageAfterClose).toBeLessThanOrEqual(220);
  expect(compactRes.cornersAfterClose.tr).toBeGreaterThanOrEqual(24);
  expect(compactRes.cornersAfterClose.br).toBeGreaterThanOrEqual(24);

  // B. Multisocket Ciabatta -> Presa switch sub-pane: On label unclipped at 1280x800, scrollable at 1280x420
  const setupCiabattaPresa = async () => {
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
      card.id = 'ciabatta-card';
      card.setConfig({ type: 'custom:m3e-status-card', entity: 'switch.ciabatta_1' });
      card.hass = {
        language: 'it',
        callService: () => {},
        callWS: async () => ({}),
        entities: {
          'switch.ciabatta_1': { entity_id: 'switch.ciabatta_1', device_id: 'dev_ciab' },
          'switch.ciabatta_presa': { entity_id: 'switch.ciabatta_presa', device_id: 'dev_ciab' },
        },
        devices: { dev_ciab: { id: 'dev_ciab', name: 'Ciabatta' } },
        states: {
          'switch.ciabatta_1': {
            entity_id: 'switch.ciabatta_1',
            state: 'on',
            attributes: { friendly_name: 'Ciabatta Presa 1' },
            last_changed: now,
            last_updated: now,
          },
          'switch.ciabatta_presa': {
            entity_id: 'switch.ciabatta_presa',
            state: 'on',
            attributes: { friendly_name: 'Ciabatta Presa' },
            last_changed: now,
            last_updated: now,
          },
        },
      };
      mount.appendChild(card);
      await card.updateComplete;
      card.openPopup();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 300));
      // Open Presa socket sub-pane
      (card as unknown as { _inspectedSocketId: string | null })._inspectedSocketId = 'switch.ciabatta_presa';
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 360));
    });
  };

  await setupCiabattaPresa();
  const ciab800 = await page.evaluate(() => {
    const card = document.getElementById('ciabatta-card')!;
    const dlg = card.shadowRoot!.querySelector('m3e-dialog')!;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const sub = card.shadowRoot!.querySelector('m3e-sub-sheet')!;
    const toggle = sub.querySelector('m3e-toggle-control')!;
    const stateLabel = toggle.shadowRoot!.querySelector('.state-label, .toggle-state, .status-label') as HTMLElement | null;
    const stageR = stage.getBoundingClientRect();
    const toggleR = toggle.getBoundingClientRect();
    const labelR = stateLabel?.getBoundingClientRect() ?? toggleR;
    return {
      stageHeight: Math.round(stageR.height),
      stageBottom: Math.round(stageR.bottom),
      labelBottom: Math.round(labelR.bottom),
      toggleBottom: Math.round(toggleR.bottom),
    };
  });

  console.log('[Motion#13B] Ciabatta -> Presa (1280x800):', JSON.stringify(ciab800));
  expect(ciab800.labelBottom).toBeLessThanOrEqual(ciab800.stageBottom - 8);

  // Short viewport 1280x420 -> sub-sheet body must scroll via wheel so On label stays reachable
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.waitForTimeout(150);
  const subBodyCenter = await page.evaluate(() => {
    const card = document.getElementById('ciabatta-card')!;
    const sub = card.shadowRoot!.querySelector('m3e-sub-sheet')!;
    const body = sub.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement;
    const r = body.getBoundingClientRect();
    return {
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      scrollHeight: body.scrollHeight,
      clientHeight: body.clientHeight,
    };
  });
  expect(subBodyCenter.scrollHeight).toBeGreaterThan(subBodyCenter.clientHeight);
  await page.mouse.move(subBodyCenter.cx, subBodyCenter.cy);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(120);
  const scrolledTop = await page.evaluate(() => {
    const card = document.getElementById('ciabatta-card')!;
    const sub = card.shadowRoot!.querySelector('m3e-sub-sheet')!;
    return (sub.shadowRoot!.querySelector('.sub-sheet-body') as HTMLElement).scrollTop;
  });
  expect(scrolledTop).toBeGreaterThan(0);
});

test('14. Media Player unified morph for History + Cast<->History switch + 100% seekbar width (horizontal & vertical)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const now = Date.now();
    const mp = document.createElement('m3e-media-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      playerIds: string[];
      headerConfig: unknown;
      open: (origin?: DOMRect, openCast?: boolean) => void;
      close: () => void;
      updateComplete: Promise<unknown>;
    };
    mp.hass = {
      language: 'en',
      callService: () => {},
      callApi: async () => [
        [
          { entity_id: 'media_player.echo_spot', state: 'playing', last_changed: new Date(now - 600_000).toISOString() },
          { entity_id: 'media_player.echo_spot', state: 'paused', last_changed: new Date(now - 3_600_000).toISOString() },
          { entity_id: 'media_player.echo_spot', state: 'idle', last_changed: new Date(now - 7_200_000).toISOString() },
        ],
      ],
      states: {
        'media_player.echo_spot': {
          entity_id: 'media_player.echo_spot',
          state: 'playing',
          attributes: {
            friendly_name: 'Echo dot',
            media_title: 'Future Coda',
            media_artist: 'Sevdaliza',
            media_duration: 313,
            media_position: 42,
            media_position_updated_at: new Date(now).toISOString(),
            volume_level: 0.45,
            source: 'Spotify',
            source_list: ['Spotify', 'Bluetooth', 'Radio'],
            supported_features: 152511,
          },
        },
        'media_player.living_room': {
          entity_id: 'media_player.living_room',
          state: 'idle',
          attributes: { friendly_name: 'Living Room', volume_level: 0.3 },
        },
      },
    };
    mp.entityId = 'media_player.echo_spot';
    mp.playerIds = ['media_player.echo_spot', 'media_player.living_room'];
    mp.headerConfig = {
      actions: [
        {
          id: 'm3e_history',
          shape: 'icon_transparent',
          icon: 'mdi:history',
          aria_label: 'History',
          tap_action: { action: 'm3e-history' },
        },
      ],
    };
    mount.appendChild(mp);
    await mp.updateComplete;

    // 1. Open in Horizontal mode & verify 100% seekbar width
    mp.open(undefined, false);
    await mp.updateComplete;
    await wait(340);

    const dlg = mp.shadowRoot!.querySelector('m3e-dialog')!;
    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const bodyEl = surface.querySelector('.m3e-dialog-body') as HTMLElement;

    const measureSeekbar = () => {
      const prog = mp.shadowRoot!.querySelector('m3e-linear-progress') as HTMLElement;
      const svg = prog.shadowRoot!.querySelector('svg.lin-svg') as SVGSVGElement;
      const times = Array.from(mp.shadowRoot!.querySelectorAll('.time-row span')) as HTMLElement[];
      const controls = mp.shadowRoot!.querySelector('.transport-row') as HTMLElement;
      const pr = prog.getBoundingClientRect();
      const sr = svg.getBoundingClientRect();
      const t0 = times[0].getBoundingClientRect();
      const t1 = times[1].getBoundingClientRect();
      const cr = controls.getBoundingClientRect();
      const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      return {
        progW: Math.round(pr.width),
        svgW: Math.round(sr.width),
        vbW: Math.round(vb[2] || 0),
        controlsW: Math.round(cr.width),
        leftDiff: Math.round(Math.abs(pr.left - t0.left)),
        rightDiff: Math.round(Math.abs(pr.right - t1.right)),
      };
    };

    const seekHorizontal = measureSeekbar();

    // 2. Open History from header button -> unified morph (zero narrow vertical phase)
    const header = mp.shadowRoot!.querySelector('m3e-popup-header')!;
    const histBtn = header.shadowRoot!.querySelector('button[aria-label="History"]') as HTMLElement;
    const beforeHistStageW = Math.round(stage.getBoundingClientRect().width);
    histBtn.click();

    const histOpenSamples: Array<{ t: number; w: number; h: number }> = [];
    let prev = 0;
    for (const t of [40, 100, 160, 320]) {
      await wait(t - prev);
      prev = t;
      const r = stage.getBoundingClientRect();
      histOpenSamples.push({ t, w: Math.round(r.width), h: Math.round(r.height) });
    }
    const afterHistOpen = histOpenSamples[histOpenSamples.length - 1];
    const seekVertical = measureSeekbar();

    // 3. Direct switch History -> Cast -> History (stays split without narrow collapse)
    const castPill = mp.shadowRoot!.querySelector('.cast-pill-btn') as HTMLElement;
    castPill.click();
    await wait(80);
    const midSwitchCastW = Math.round(stage.getBoundingClientRect().width);
    await wait(240);
    const afterSwitchCastW = Math.round(stage.getBoundingClientRect().width);

    histBtn.click();
    await wait(320);

    // 4. Close History via <- / close button inside m3e-header-action-sheet
    const beforeCloseStage = stage.getBoundingClientRect();
    const beforeCloseSurface = surface.getBoundingClientRect();
    const actionSheet = dlg.shadowRoot!.querySelector('m3e-header-action-sheet')!;
    const subSheet = actionSheet.shadowRoot!.querySelector('m3e-sub-sheet')!;
    const closeHistBtn = subSheet.shadowRoot!.querySelector('.close-btn') as HTMLElement;
    closeHistBtn.click();

    const histCloseSamples: Array<{ t: number; stageW: number; h: number; bodyOp: number }> = [];
    prev = 0;
    for (const t of [20, 40, 90, 150, 200, 340]) {
      await wait(t - prev);
      prev = t;
      const stR = stage.getBoundingClientRect();
      const sfR = surface.getBoundingClientRect();
      histCloseSamples.push({
        t,
        stageW: Math.round(stR.width),
        h: Math.round(sfR.height),
        bodyOp: Number(parseFloat(getComputedStyle(bodyEl).opacity).toFixed(3)),
      });
    }
    const afterClose = histCloseSamples[histCloseSamples.length - 1];
    const stageCs = getComputedStyle(stage);
    const closedCorners = [
      parseFloat(stageCs.borderTopLeftRadius),
      parseFloat(stageCs.borderTopRightRadius),
      parseFloat(stageCs.borderBottomRightRadius),
      parseFloat(stageCs.borderBottomLeftRadius),
    ];

    mp.close();
    await wait(280);

    return {
      seekHorizontal,
      seekVertical,
      beforeHistStageW,
      afterHistOpen,
      histOpenSamples,
      midSwitchCastW,
      afterSwitchCastW,
      beforeCloseStageW: Math.round(beforeCloseStage.width),
      hBefore: Math.round(beforeCloseSurface.height),
      hAfter: afterClose.h,
      afterCloseStageW: afterClose.stageW,
      histCloseSamples,
      closedCorners,
    };
  });

  console.log('[Motion#14] Media History morph + seekbar:', JSON.stringify(res));

  // Seekbar 100% width in BOTH horizontal and vertical layouts
  for (const [label, s] of [
    ['horizontal', res.seekHorizontal],
    ['vertical', res.seekVertical],
  ] as const) {
    expect(s.leftDiff, `${label} seekbar left aligned with elapsed time`).toBeLessThanOrEqual(4);
    expect(s.rightDiff, `${label} seekbar right aligned with duration time`).toBeLessThanOrEqual(4);
    expect(s.progW, `${label} seekbar >= 92% of controls row`).toBeGreaterThanOrEqual(s.controlsW * 0.92);
    expect(Math.abs(s.vbW - s.progW), `${label} SVG viewBox matches real width (not frozen at 240)`).toBeLessThanOrEqual(4);
  }

  // History open: no narrow vertical phase
  const minOpenW = Math.min(res.beforeHistStageW, res.afterHistOpen.w) - 10;
  for (const s of res.histOpenSamples) {
    expect(s.w, `History open width at t=${s.t}ms must not drop`).toBeGreaterThanOrEqual(minOpenW);
  }

  // Direct switch History -> Cast stays split (no narrow drop)
  expect(res.midSwitchCastW).toBeGreaterThanOrEqual(Math.min(res.afterHistOpen.w, res.afterSwitchCastW) - 10);

  // History close: no narrow vertical phase, zero white flash, continuous height drop, zero snap
  const minCloseW = Math.min(res.beforeCloseStageW, res.afterCloseStageW) - 10;
  for (const s of res.histCloseSamples) {
    expect(s.stageW, `History close width at t=${s.t}ms must not drop`).toBeGreaterThanOrEqual(minCloseW);
    expect(s.bodyOp, `History close bodyOp at t=${s.t}ms must not flash`).toBeGreaterThanOrEqual(0.7);
  }
  const totalDelta = res.hBefore - res.hAfter;
  expect(totalDelta).toBeGreaterThanOrEqual(120);
  const h90 = res.histCloseSamples.find((s) => s.t === 90)!.h;
  const h150 = res.histCloseSamples.find((s) => s.t === 150)!.h;
  const h200 = res.histCloseSamples.find((s) => s.t === 200)!.h;
  expect(h90).toBeLessThan(res.hBefore - totalDelta * 0.25);
  expect(h150).toBeLessThan(h90 - 15);
  expect(h200 - res.hAfter).toBeLessThanOrEqual(totalDelta * 0.4);

  for (const r of res.closedCorners) {
    expect(r).toBeGreaterThanOrEqual(24);
  }
});

test('15. Desktop side-pane async height growth (a letto -> History): smooth intermediate frames during open & after settle, immobile primary, clean close', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/desktop-dialog-motion.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MOTION_READY__?: boolean }).__MOTION_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
    mount.appendChild(dlg);
    await dlg.updateComplete;
    dlg.open = true;
    await dlg.updateComplete;
    await wait(300);

    const stage = dlg.shadowRoot!.querySelector('.m3e-dialog-stage') as HTMLElement;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const primaryInitial = Math.round(surface.getBoundingClientRect().height);

    // Phase A: Open History with initial lightweight loading content (~240px)
    const sub = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
      bodyMode: 'list' | 'hero';
      updateComplete: Promise<unknown>;
    };
    sub.slot = 'side-pane';
    sub.sheetTitle = 'History';
    sub.bodyMode = 'list';
    const makeRow = (label: string) =>
      `<div style="height:44px;flex:0 0 auto;margin-bottom:8px;border-radius:12px;background:#29292f;padding:0 12px;display:flex;align-items:center;">${label}</div>`;
    sub.innerHTML = [makeRow('Loading 1'), makeRow('Loading 2'), makeRow('Loading 3')].join('');
    dlg.appendChild(sub);
    sub.open = true;
    dlg.hasSidePane = true;
    await dlg.updateComplete;

    // 120ms later (mid-open): inject extra rows -> target ~360px
    await wait(120);
    const midOpenBefore = Math.round(stage.getBoundingClientRect().height);
    sub.insertAdjacentHTML('beforeend', [makeRow('Async A'), makeRow('Async B')].join(''));
    await wait(40);
    const midOpen40 = Math.round(stage.getBoundingClientRect().height);
    await wait(60);
    const midOpen100 = Math.round(stage.getBoundingClientRect().height);
    await wait(60);
    const midOpen160 = Math.round(stage.getBoundingClientRect().height);
    await wait(200);
    const midOpenSettled = Math.round(stage.getBoundingClientRect().height);

    // Phase B (at ~500ms, already settled): simulate Today -> 7 days tab switch adding rows -> target ~460px+
    const hBefore = Math.round(stage.getBoundingClientRect().height);
    const primaryBeforeGrow = Math.round(surface.getBoundingClientRect().height);
    sub.insertAdjacentHTML(
      'beforeend',
      [makeRow('7d Row 1'), makeRow('7d Row 2'), makeRow('7d Row 3'), makeRow('7d Row 4')].join(''),
    );
    await wait(40);
    const h40 = Math.round(stage.getBoundingClientRect().height);
    await wait(60);
    const h100 = Math.round(stage.getBoundingClientRect().height);
    await wait(60);
    const h160 = Math.round(stage.getBoundingClientRect().height);
    await wait(160);
    const hAfter = Math.round(stage.getBoundingClientRect().height);
    const primaryAfterGrow = Math.round(surface.getBoundingClientRect().height);

    // Verify zero infinite animations after settle
    await wait(80);
    const activeAnimsAfterSettle = stage.getAnimations().length;

    // Close side-pane -> smoothly returns to compact primary height <= 220px with 4 rounded corners >= 24px
    sub.open = false;
    dlg.hasSidePane = false;
    await dlg.updateComplete;
    await wait(360);

    const stageAfterClose = Math.round(stage.getBoundingClientRect().height);
    const cs = getComputedStyle(stage);
    const closedCorners = [
      parseFloat(cs.borderTopLeftRadius),
      parseFloat(cs.borderTopRightRadius),
      parseFloat(cs.borderBottomLeftRadius),
      parseFloat(cs.borderBottomRightRadius),
    ];

    dlg.remove();
    return {
      primaryInitial,
      primaryBeforeGrow,
      primaryAfterGrow,
      midOpenBefore,
      midOpen40,
      midOpen100,
      midOpen160,
      midOpenSettled,
      hBefore,
      h40,
      h100,
      h160,
      hAfter,
      activeAnimsAfterSettle,
      stageAfterClose,
      closedCorners,
    };
  });

  console.log('[Motion#15] Async side-pane growth:', JSON.stringify(res));

  // Mid-open injection grows smoothly without 1-frame snap
  expect(res.midOpenSettled).toBeGreaterThan(res.midOpenBefore + 40);
  expect(res.midOpen40).toBeLessThan(res.midOpenSettled - 5);

  // Settled tab-switch growth (Today -> 7 days): at least 2 progressive intermediate frames (hBefore < hMid1 < hMid2 <= hAfter)
  expect(res.hAfter).toBeGreaterThan(res.hBefore + 80);
  expect(res.h40).toBeGreaterThan(res.hBefore);
  expect(res.h40).toBeLessThan(res.hAfter - 10);
  expect(res.h100).toBeGreaterThan(res.h40);
  expect(res.h100).toBeLessThan(res.hAfter);
  expect(res.h160).toBeGreaterThanOrEqual(res.h100);
  expect(res.h160).toBeLessThanOrEqual(res.hAfter);

  // Primary pane remains immobile & zero infinite animations after settle
  expect(Math.abs(res.primaryBeforeGrow - res.primaryInitial)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.primaryAfterGrow - res.primaryInitial)).toBeLessThanOrEqual(1);
  expect(res.activeAnimsAfterSettle).toBe(0);

  // Closing side-pane returns cleanly to compact height <= 220px with 4 rounded corners >= 24px
  expect(res.stageAfterClose).toBeLessThanOrEqual(220);
  for (const r of res.closedCorners) {
    expect(r).toBeGreaterThanOrEqual(24);
  }
});
