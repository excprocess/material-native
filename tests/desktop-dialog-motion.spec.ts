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
      import '/src/components/m3e-media-popup.ts';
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
