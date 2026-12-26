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
        --md-sys-color-outline-variant: #44474e;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        class HaIconStub extends HTMLElement {
          static get observedAttributes() { return ['icon']; }
          set icon(v) { this._icon = v; this.setAttribute('icon', v || ''); }
          get icon() { return this._icon || this.getAttribute('icon') || ''; }
        }
        customElements.define('ha-icon', HaIconStub);
      }
      import '/src/components/m3e-circular-progress.ts';
      import '/src/components/m3e-alarmo-popup.ts';
      import '/src/components/m3e-media-popup.ts';
      import '/src/cards/m3e-thermostat-card.ts';
      import '/src/cards/m3e-status-card.ts';
      window.__FLUIDITY_READY__ = true;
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
        name: 'fluidity-sandbox',
        configureServer(server) {
          server.middlewares.use('/fluidity-sandbox.html', (_req, res) => {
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

test('Fix 1: <m3e-circular-progress> Alarmo arming countdown progresses continuously at 60fps with M3 gap and clean rAF stop', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/fluidity-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __FLUIDITY_READY__?: boolean }).__FLUIDITY_READY__));

  const res = await page.evaluate(async () => {
    const popup = document.createElement('m3e-alarmo-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      open: () => void;
      close: () => void;
      updateComplete: Promise<boolean>;
      _countdownRafId: number | null;
    };
    const startedAt = new Date(Date.now() - 2000).toISOString();
    popup.hass = {
      language: 'it',
      services: { alarmo: { arm: {}, disarm: {} } },
      states: {
        'alarm_control_panel.casa': {
          entity_id: 'alarm_control_panel.casa',
          state: 'arming',
          last_changed: startedAt,
          attributes: {
            friendly_name: 'Casa',
            delay: 15,
            next_state: 'armed_away',
          },
        },
      },
    };
    popup.entityId = 'alarm_control_panel.casa';
    document.getElementById('mount')!.appendChild(popup);
    await popup.updateComplete;
    popup.open();
    await popup.updateComplete;
    await new Promise((r) => setTimeout(r, 60));

    const readArc = () => {
      const ring = popup.shadowRoot!.querySelector('m3e-circular-progress.countdown-ring') as HTMLElement | null;
      const activeCircle = ring?.shadowRoot?.querySelector('circle.active-arc') as SVGCircleElement | null;
      const trackCircle = ring?.shadowRoot?.querySelector('circle.track-arc') as SVGCircleElement | null;
      const dash = activeCircle?.getAttribute('stroke-dasharray') || '0 0';
      const activeLen = parseFloat(dash.split(/\s+/)[0] || '0');
      const trackDash = trackCircle?.getAttribute('stroke-dasharray') || '0 0';
      const trackLen = parseFloat(trackDash.split(/\s+/)[0] || '0');
      return {
        continuous: Boolean(ring?.hasAttribute('continuous')),
        usesCircle: activeCircle?.tagName.toLowerCase() === 'circle',
        activeLen,
        trackLen,
        rafActive: popup._countdownRafId !== null,
      };
    };

    const s0 = readArc();
    await new Promise((r) => setTimeout(r, 200));
    const s1 = readArc();
    await new Promise((r) => setTimeout(r, 200));
    const s2 = readArc();
    await new Promise((r) => setTimeout(r, 250));
    const s3 = readArc();

    popup.close();
    await new Promise((r) => setTimeout(r, 380));
    const rafAfterClose = popup._countdownRafId;
    popup.remove();

    return { s0, s1, s2, s3, rafAfterClose };
  });

  expect(res.s0.continuous).toBe(true);
  expect(res.s0.usesCircle).toBe(true);
  expect(res.s0.rafActive).toBe(true);
  expect(res.s0.trackLen).toBeGreaterThan(5);
  // Strictly decreasing continuously within the same 650ms window (not stuck at 1Hz!)
  expect(res.s1.activeLen).toBeLessThan(res.s0.activeLen - 1);
  expect(res.s2.activeLen).toBeLessThan(res.s1.activeLen - 1);
  expect(res.s3.activeLen).toBeLessThan(res.s2.activeLen - 1);
  expect(res.rafAfterClose).toBeNull();
  expect(errors).toEqual([]);
});

test('Fix 2: Desktop (1280x800) Thermostat dialog has zero primary compression and zero vertical bounce on Mode / Preset side-pane transitions', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/fluidity-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __FLUIDITY_READY__?: boolean }).__FLUIDITY_READY__));

  const res = await page.evaluate(async () => {
    const card = document.createElement('m3e-thermostat-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _openPopup: () => void;
      _popupHost?: HTMLElement & { updateComplete: Promise<boolean> };
    };
    card.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.salone' });
    card.hass = {
      language: 'it',
      states: {
        'climate.salone': {
          entity_id: 'climate.salone',
          state: 'heat',
          attributes: {
            friendly_name: 'Salone Termostato',
            current_temperature: 20.5,
            temperature: 21.5,
            min_temp: 10,
            max_temp: 30,
            hvac_modes: ['off', 'heat', 'cool', 'auto'],
            preset_modes: ['none', 'eco', 'away', 'boost'],
            preset_mode: 'none',
          },
        },
      },
      callService: async () => ({}),
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;
    card._openPopup();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 380));

    const host = card._popupHost!;
    await host.updateComplete;
    const dlg = host.shadowRoot!.querySelector('m3e-dialog') as HTMLElement;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const dial = host.shadowRoot!.querySelector('.dial-wrap, .thermostat-dial, svg.dial-svg') as HTMLElement;

    const snap = () => ({
      w: surface.getBoundingClientRect().width,
      top: surface.getBoundingClientRect().top,
      dialH: dial ? dial.getBoundingClientRect().height : 0,
    });

    const base = snap();

    const sampleFor350ms = async () => {
      let maxW = 0;
      let maxDial = 0;
      let maxTop = 0;
      for (let i = 0; i < 14; i++) {
        await new Promise((r) => setTimeout(r, 25));
        const cur = snap();
        maxW = Math.max(maxW, Math.abs(cur.w - base.w));
        maxDial = Math.max(maxDial, Math.abs(cur.dialH - base.dialH));
        maxTop = Math.max(maxTop, Math.abs(cur.top - base.top));
      }
      return {
        maxW: Number(maxW.toFixed(2)),
        maxDial: Number(maxDial.toFixed(2)),
        maxTop: Number(maxTop.toFixed(2)),
      };
    };

    // Find Mode and Preset buttons inside climate popup
    const buttons = Array.from(host.shadowRoot!.querySelectorAll('button')) as HTMLButtonElement[];
    const modeBtn = buttons.find((b) => /modalit|mode/i.test(b.textContent || ''));
    const presetBtn = buttons.find((b) => /preset/i.test(b.textContent || ''));

    // 1. Open Mode
    modeBtn!.click();
    const openMode = await sampleFor350ms();

    // 2. Switch Mode -> Preset
    presetBtn!.click();
    const switchPreset = await sampleFor350ms();

    // 3. Close Preset via sub-sheet close button
    const subSheet = host.shadowRoot!.querySelector('m3e-sub-sheet') as HTMLElement | null;
    const subClose = subSheet?.shadowRoot?.querySelector('button.close-btn, button') as HTMLButtonElement | null;
    subClose?.click();
    const closePreset = await sampleFor350ms();

    // 4. Reopen Preset
    presetBtn!.click();
    const reopenPreset = await sampleFor350ms();

    card.remove();
    return { base, openMode, switchPreset, closePreset, reopenPreset };
  });

  for (const phase of [res.openMode, res.switchPreset, res.closePreset, res.reopenPreset]) {
    expect(phase.maxW).toBeLessThanOrEqual(1);
    expect(phase.maxDial).toBeLessThanOrEqual(1);
    expect(phase.maxTop).toBeLessThanOrEqual(2);
  }
  expect(errors).toEqual([]);
});

test('Regression guard: <m3e-dialog> plays entrance animation (desktop 1280x800 & mobile 390x844), centers cleanly, and freezes header subtitle during close', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  for (const vp of [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${baseUrl}/fluidity-sandbox.html`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean((window as unknown as { __FLUIDITY_READY__?: boolean }).__FLUIDITY_READY__));

    const res = await page.evaluate(async (isDesktop) => {
      const card = document.createElement('m3e-status-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: unknown) => void;
        openPopup: () => Promise<void>;
        closePopup: () => void;
        updateComplete: Promise<boolean>;
      };
      const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
      card.setConfig({ type: 'custom:m3e-status-card', entity: 'switch.lampada', popup_type: 'toggle' });
      card.hass = {
        language: 'it',
        states: {
          'switch.lampada': {
            entity_id: 'switch.lampada',
            state: 'on',
            last_changed: twoHoursAgo,
            attributes: { friendly_name: 'Lampada Salotto' },
          },
        },
        callService: async () => ({}),
      };
      document.getElementById('mount')!.appendChild(card);
      await card.updateComplete;

      // Trigger open and sample during entrance (~35ms)
      void card.openPopup();
      await new Promise((r) => setTimeout(r, 35));
      const dlg = card.shadowRoot!.querySelector('m3e-dialog') as HTMLElement;
      const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
      const animsEarly = surface.getAnimations().length;
      const csEarly = getComputedStyle(surface);
      const earlyAnimated = animsEarly > 0 || parseFloat(csEarly.opacity) < 0.99 || csEarly.transform !== 'none';

      // Wait for entrance to settle
      await new Promise((r) => setTimeout(r, 340));
      const settledOpacity = getComputedStyle(surface).opacity;
      const rect = surface.getBoundingClientRect();
      const hdr = card.shadowRoot!.querySelector('m3e-popup-header') as HTMLElement;
      const closeBtn = hdr.shadowRoot!.querySelector('button.m3e-close-btn, button') as HTMLElement;
      const closeRect = closeBtn.getBoundingClientRect();
      const subEl = hdr.shadowRoot!.querySelector('.m3e-ph-subtitle') as HTMLElement | null;
      const subtitleOpen = subEl?.textContent?.trim() || '';

      // Trigger close and sample mid-exit (~60ms) -> subtitle must stay frozen!
      card.closePopup();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 60));
      const subElClosing = hdr.shadowRoot!.querySelector('.m3e-ph-subtitle') as HTMLElement | null;
      const subtitleClosing = subElClosing?.textContent?.trim() || '';

      await new Promise((r) => setTimeout(r, 260));
      card.remove();

      return {
        isDesktop,
        earlyAnimated,
        animsEarly,
        settledOpacity,
        centerOffsetX: Math.abs((rect.left + rect.right) / 2 - window.innerWidth / 2),
        left: rect.left,
        closeLeft: closeRect.left,
        closeWidth: closeRect.width,
        subtitleOpen,
        subtitleClosing,
      };
    }, vp.name === 'desktop');

    expect(res.earlyAnimated).toBe(true);
    expect(res.settledOpacity).toBe('1');
    expect(res.closeLeft).toBeGreaterThanOrEqual(0);
    expect(res.closeWidth).toBeGreaterThanOrEqual(36);
    if (res.isDesktop) {
      expect(res.left).toBeGreaterThan(0);
      expect(res.centerOffsetX).toBeLessThanOrEqual(2);
    }
    expect(res.subtitleOpen.length).toBeGreaterThan(0);
    expect(res.subtitleClosing).toBe(res.subtitleOpen);
  }

  expect(errors).toEqual([]);
});

test('Desktop FLIP Morph: Media Player Cast open/close morphs height & width smoothly with zero teleport', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/fluidity-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __FLUIDITY_READY__?: boolean }).__FLUIDITY_READY__));

  const res = await page.evaluate(async () => {
    const popup = document.createElement('m3e-media-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      entities: string[];
      open: () => void;
      updateComplete: Promise<boolean>;
      _openCastSheet: () => void;
      _closeCastSheet: () => void;
    };
    popup.hass = {
      language: 'it',
      states: {
        'media_player.spotify': {
          entity_id: 'media_player.spotify',
          state: 'playing',
          attributes: {
            friendly_name: 'Spotify',
            media_title: 'Shahmaran',
            media_artist: 'Sevdaliza',
            volume_level: 0.45,
            source_list: ['Salotto', 'Chromecast'],
            source: 'Salotto',
          },
        },
        'media_player.salotto': {
          entity_id: 'media_player.salotto',
          state: 'idle',
          attributes: { friendly_name: 'Salotto Speaker', volume_level: 0.3 },
        },
      },
      callService: async () => ({}),
    };
    popup.entityId = 'media_player.spotify';
    popup.entities = ['media_player.spotify', 'media_player.salotto'];
    document.getElementById('mount')!.appendChild(popup);
    await popup.updateComplete;
    popup.open();
    await popup.updateComplete;
    await new Promise((r) => setTimeout(r, 340));

    const m3eDlg = popup.shadowRoot!.querySelector('m3e-dialog') as HTMLElement;
    const dlg = m3eDlg.shadowRoot!.querySelector('dialog.m3e-dialog') as HTMLDialogElement;
    const surface = m3eDlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const slot = m3eDlg.shadowRoot!.querySelector('.m3e-dialog-side-slot') as HTMLElement;
    const readRect = () => {
      const r = dlg.getBoundingClientRect();
      const s = slot.getBoundingClientRect();
      const p = surface.getBoundingClientRect();
      return {
        w: Math.round(r.width),
        h: Math.round(r.height),
        slotW: Math.round(s.width),
        slotLeft: Math.round(s.left),
        primaryRight: Math.round(p.right),
      };
    };

    const beforeOpen = readRect();

    // Open Cast -> sample during 280ms CSS flex side-slot expansion
    popup._openCastSheet();
    await popup.updateComplete;
    await new Promise((r) => setTimeout(r, 60));
    const open60 = readRect();
    await new Promise((r) => setTimeout(r, 80));
    const open140 = readRect();
    await new Promise((r) => setTimeout(r, 240));
    const afterOpen = readRect();

    // Close Cast -> sample during 280ms CSS flex side-slot collapse (zero overlap!)
    popup._closeCastSheet();
    await popup.updateComplete;
    await new Promise((r) => setTimeout(r, 60));
    const close60 = readRect();
    await new Promise((r) => setTimeout(r, 80));
    const close140 = readRect();
    await new Promise((r) => setTimeout(r, 240));
    const afterClose = readRect();

    popup.remove();
    return { beforeOpen, open60, open140, afterOpen, close60, close140, afterClose };
  });

  // Verify real CSS side-slot expansion (not 1-frame snap) and zero overlap
  expect(res.beforeOpen.slotW).toBe(0);
  expect(res.afterOpen.slotW).toBeGreaterThanOrEqual(320);
  expect(
    (res.open60.slotW > 10 && res.open60.slotW < res.afterOpen.slotW - 10) ||
      (res.open140.slotW > 10 && res.open140.slotW < res.afterOpen.slotW - 10),
  ).toBe(true);
  expect(res.open60.slotLeft).toBeGreaterThanOrEqual(res.open60.primaryRight - 2);
  expect(res.open140.slotLeft).toBeGreaterThanOrEqual(res.open140.primaryRight - 2);

  // Verify smooth close collapse with zero overlap and exact return to baseline
  expect(
    (res.close60.slotW > 10 && res.close60.slotW < res.afterOpen.slotW - 10) ||
      (res.close140.slotW > 10 && res.close140.slotW < res.afterOpen.slotW - 10),
  ).toBe(true);
  expect(res.close60.slotLeft).toBeGreaterThanOrEqual(res.close60.primaryRight - 2);
  expect(res.close140.slotLeft).toBeGreaterThanOrEqual(res.close140.primaryRight - 2);
  expect(res.afterClose.slotW).toBe(0);
  expect(Math.abs(res.afterClose.h - res.beforeOpen.h)).toBeLessThanOrEqual(2);
  expect(Math.abs(res.afterClose.w - res.beforeOpen.w)).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});
