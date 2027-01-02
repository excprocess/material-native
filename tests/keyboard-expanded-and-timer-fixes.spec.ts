import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

let viteServer: ViteDevServer;
let baseUrl = '';

const SANDBOX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #38497e;
        --md-sys-color-on-primary-container: #dbe1ff;
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-on-secondary-container: #d7e3f7;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-outline-variant: #44474e;
      }
      html, body { margin: 0; padding: 0; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { padding: 12px; box-sizing: border-box; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/components/m3e-dialog.ts';
      import '/src/components/m3e-popup-header.ts';
      import '/src/cards/m3e-timer-card.ts';
      window.__FIX_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-kbd-timer',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-kbd-timer-sandbox',
        configureServer(server) {
          server.middlewares.use('/__kbd_timer__', (_req, res) => {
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

test('mobile keyboard shrink on expanded <m3e-dialog> keeps header >= 0, clamps surface height, and restores cleanly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/__kbd_timer__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __FIX_READY__?: boolean }).__FIX_READY__));

  await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const dlg = document.createElement('m3e-dialog') as any;
    dlg.archetype = 'single';
    dlg.mobileMode = 'sheet';
    dlg.draggable = true;
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="Edit item"></m3e-popup-header>
      <div slot="primary" style="display:flex;flex-direction:column;gap:12px;">
        <input id="test-input" type="text" value="Hello" style="height:44px;padding:0 12px;border-radius:8px;border:1px solid #8e9099;background:#1b1b1f;color:#e3e2e6;" />
        <div style="height:520px;background:#29292f;border-radius:16px;"></div>
      </div>
    `;
    mount.appendChild(dlg);
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 260));
    // Promote sheet to expanded detent
    dlg._detents.setDetent('expanded', true);
    await new Promise((r) => setTimeout(r, 60));
    const input = document.getElementById('test-input') as HTMLInputElement;
    input.focus({ preventScroll: true });
    (window as unknown as { __TEST_DLG__?: any }).__TEST_DLG__ = dlg;
  });

  // Simulate Android/iOS virtual keyboard shrinking viewport from 844 -> 420
  await page.setViewportSize({ width: 390, height: 420 });
  await page.waitForTimeout(100);

  const shrunk = await page.evaluate(() => {
    const dlg = (window as unknown as { __TEST_DLG__?: any }).__TEST_DLG__;
    const surface = dlg.shadowRoot.querySelector('.m3e-dialog-surface') as HTMLElement;
    const hdr = dlg.querySelector('m3e-popup-header') as HTMLElement;
    const input = document.getElementById('test-input') as HTMLInputElement;
    const sRect = surface.getBoundingClientRect();
    const hRect = hdr.getBoundingClientRect();
    const iRect = input.getBoundingClientRect();
    return {
      detent: surface.getAttribute('data-detent'),
      surfaceTop: Math.round(sRect.top),
      surfaceHeight: Math.round(sRect.height),
      headerTop: Math.round(hRect.top),
      inputTop: Math.round(iRect.top),
      inputBottom: Math.round(iRect.bottom),
    };
  });

  expect(shrunk.detent).toBe('expanded');
  expect(shrunk.headerTop).toBeGreaterThanOrEqual(0);
  expect(shrunk.surfaceHeight).toBeLessThanOrEqual(425);
  expect(shrunk.inputTop).toBeGreaterThanOrEqual(0);
  expect(shrunk.inputBottom).toBeLessThanOrEqual(420);

  // Restore viewport (keyboard dismissed) -> returns cleanly to full expanded height
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);

  const restored = await page.evaluate(() => {
    const dlg = (window as unknown as { __TEST_DLG__?: any }).__TEST_DLG__;
    const surface = dlg.shadowRoot.querySelector('.m3e-dialog-surface') as HTMLElement;
    const sRect = surface.getBoundingClientRect();
    return {
      detent: surface.getAttribute('data-detent'),
      surfaceTop: Math.round(sRect.top),
      surfaceHeight: Math.round(sRect.height),
    };
  });

  expect(restored.detent).toBe('expanded');
  expect(restored.surfaceTop).toBeGreaterThanOrEqual(0);
  expect(restored.surfaceHeight).toBeGreaterThanOrEqual(830);
});

test('m3e-timer-card: live popup countdown + Large ring >= 66px + concentric delete button + no device prefix on custom label', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/__kbd_timer__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __FIX_READY__?: boolean }).__FIX_READY__));

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const now = Date.now();
    const finishesAt = now + 240 * 1000; // 4:00 remaining
    const sortedActive = JSON.stringify([
      [
        'alexa-timer-1',
        {
          id: 'alexa-timer-1',
          type: 'TIMER',
          status: 'ON',
          timerLabel: 'grattoni',
          originalDurationInMillis: 300000,
          remainingTime: 240000,
          triggerTime: finishesAt,
        },
      ],
    ]);

    const makeHass = () => ({
      language: 'en',
      themes: { darkMode: true },
      services: { alexa_media: { delete_timer: {} } },
      callService: async () => {},
      states: {
        'media_player.echo_dot': {
          entity_id: 'media_player.echo_dot',
          state: 'standby',
          attributes: { friendly_name: 'Echo dot' },
        },
        'sensor.echo_dot_next_timer': {
          entity_id: 'sensor.echo_dot_next_timer',
          state: new Date(finishesAt).toISOString(),
          attributes: {
            friendly_name: 'Echo dot Next Timer',
            sorted_active: sortedActive,
          },
        },
      },
    });

    const measureCard = async (style: 'wavy' | 'flat') => {
      const card = document.createElement('m3e-timer-card') as any;
      card.setConfig({
        type: 'custom:m3e-timer-card',
        size: 'large',
        progress_style: style,
        entity: 'sensor.echo_dot_next_timer',
      });
      card.hass = makeHass();
      mount.appendChild(card);
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 80));

      const ringEl = card.shadowRoot!.querySelector(
        style === 'wavy' ? '.large-wavy-ring' : 'm3e-circular-progress.large-ring-progress',
      ) as HTMLElement;
      const btnEl = card.shadowRoot!.querySelector('.ring-center-btn') as HTMLElement;
      const footerEl = card.shadowRoot!.querySelector('.footer') as HTMLElement;
      const ringRect = ringEl.getBoundingClientRect();
      const btnRect = btnEl.getBoundingClientRect();
      const ringCx = ringRect.left + ringRect.width / 2;
      const ringCy = ringRect.top + ringRect.height / 2;
      const btnCx = btnRect.left + btnRect.width / 2;
      const btnCy = btnRect.top + btnRect.height / 2;

      return {
        card,
        ringWidth: Math.round(ringRect.width),
        dx: Math.abs(btnCx - ringCx),
        dy: Math.abs(btnCy - ringCy),
        footerText: footerEl?.textContent?.trim() ?? '',
      };
    };

    const wavy = await measureCard('wavy');
    const flat = await measureCard('flat');

    // Open popup on wavy card and verify live countdown advances after 2.2s
    (wavy.card.shadowRoot!.querySelector('ha-card.timer-root') as HTMLElement).click();
    await wavy.card.updateComplete;
    await new Promise((r) => setTimeout(r, 120));

    const timeBefore = wavy.card.shadowRoot!.querySelector('.popup-time')?.textContent?.trim() ?? '';
    const ringEl = wavy.card.shadowRoot!.querySelector('m3e-circular-progress.popup-ring-progress') as any;
    const valBefore = Number(ringEl?.value ?? 0);

    await new Promise((r) => setTimeout(r, 2200));
    const timeAfter = wavy.card.shadowRoot!.querySelector('.popup-time')?.textContent?.trim() ?? '';
    const valAfter = Number(ringEl?.value ?? 0);

    wavy.card.remove();
    flat.card.remove();

    return {
      wavyRingW: wavy.ringWidth,
      wavyDx: wavy.dx,
      wavyDy: wavy.dy,
      wavyFooter: wavy.footerText,
      flatRingW: flat.ringWidth,
      flatDx: flat.dx,
      flatDy: flat.dy,
      flatFooter: flat.footerText,
      timeBefore,
      timeAfter,
      valBefore,
      valAfter,
    };
  });

  // Large ring >= 66px & concentric delete button (<= 1.5px offset) in both wavy & flat
  expect(res.wavyRingW).toBeGreaterThanOrEqual(66);
  expect(res.wavyDx).toBeLessThanOrEqual(1.5);
  expect(res.wavyDy).toBeLessThanOrEqual(1.5);
  expect(res.flatRingW).toBeGreaterThanOrEqual(66);
  expect(res.flatDx).toBeLessThanOrEqual(1.5);
  expect(res.flatDy).toBeLessThanOrEqual(1.5);

  // Footer on Large omits "Echo dot · " prefix when timer has custom label "grattoni"
  expect(res.wavyFooter).toContain('Ends');
  expect(res.wavyFooter).not.toContain('Echo dot');
  expect(res.flatFooter).toContain('Ends');
  expect(res.flatFooter).not.toContain('Echo dot');

  // Live popup countdown decrements and ring progress updates (never frozen)
  expect(res.timeBefore).not.toBe(res.timeAfter);
  expect(res.valAfter).toBeLessThan(res.valBefore - 1);
});
