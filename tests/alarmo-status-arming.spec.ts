import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

let viteServer: ViteDevServer;
let baseUrl = '';

const SANDBOX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #38497e;
        --md-sys-color-on-primary-container: #dbe1ff;
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-on-error: #690005;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1e1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { max-width: 390px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-status-card.ts';
      import '/src/cards/m3e-status-badge.ts';
      window.__ALARMO_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-alarmo',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-alarmo-sandbox',
        configureServer(server) {
          server.middlewares.use('/__alarmo_test__', (_req, res) => {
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

test('alarmo-popup compact text-only 3-state mode hierarchy + status card & badge arming pulse (live src)', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/__alarmo_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __ALARMO_READY__?: boolean }).__ALARMO_READY__ === true,
  );

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const makeHass = (state: string, nextState: string | null = null): any => ({
      language: 'it',
      themes: { darkMode: true },
      services: { alarmo: { arm: {}, disarm: {} } },
      callService: async () => ({}),
      callWS: async (msg: any) => {
        if (msg?.type === 'alarmo/entities') {
          return [{ entity_id: 'alarm_control_panel.alarmo_casa', area_id: 'casa' }];
        }
        if (msg?.type === 'alarmo/ready_to_arm_modes') {
          return { modes: ['armed_home', 'armed_night', 'armed_vacation'] };
        }
        if (msg?.type === 'alarmo/countdown' || msg?.type === 'alarmo/config') {
          return {};
        }
        return {};
      },
      connection: {
        subscribeMessage: async (cb: (ev: any) => void) => {
          cb({
            entity_id: 'alarm_control_panel.alarmo_casa',
            ready_to_arm_modes: ['armed_home', 'armed_night', 'armed_vacation'],
          });
          return () => {};
        },
      },
      states: {
        'alarm_control_panel.alarmo_casa': {
          entity_id: 'alarm_control_panel.alarmo_casa',
          state,
          attributes: {
            friendly_name: 'Alarmo Casa',
            supported_features: 39,
            code_arm_required: false,
            open_sensors: { 'binary_sensor.porta': 'open' },
            next_state: nextState,
          },
        },
        'binary_sensor.porta': {
          entity_id: 'binary_sensor.porta',
          state: 'on',
          attributes: { friendly_name: 'Porta Ingresso' },
        },
      },
    });

    const card = document.createElement('m3e-status-card') as any;
    card.setConfig({ type: 'custom:m3e-status-card', entity: 'alarm_control_panel.alarmo_casa' });
    card.hass = makeHass('arming', 'armed_night');

    const badge = document.createElement('m3e-status-badge') as any;
    badge.setConfig({ type: 'custom:m3e-status-badge', entity: 'alarm_control_panel.alarmo_casa' });
    badge.hass = makeHass('arming', 'armed_night');

    mount.append(card, badge);
    await card.updateComplete;
    await badge.updateComplete;

    // 1. Check arming pulse on both status card and status badge
    const cardTile = card.shadowRoot!.querySelector('.status-tile') as HTMLElement;
    const badgeBtn = badge.shadowRoot!.querySelector('.m3e-badge') as HTMLElement;
    const cardArmingAnim = getComputedStyle(cardTile).animationName;
    const badgeArmingAnim = getComputedStyle(badgeBtn).animationName;

    // 2. Open Alarmo popup and inspect 3-state visual hierarchy & compact text-only buttons
    cardTile.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 300));

    const popup = card.shadowRoot!.querySelector('m3e-alarmo-popup') as any;
    const sr = popup.shadowRoot!;
    const grid = sr.querySelector('.modes-grid') as HTMLElement;
    const cols = getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
    const btns = Array.from(sr.querySelectorAll('.mode-btn')) as HTMLElement[];
    const hasAnyIcon = btns.some((b) => Boolean(b.querySelector('ha-icon')));
    const maxBtnH = Math.max(...btns.map((b) => b.getBoundingClientRect().height));

    const homeBtn = sr.querySelector('.mode-btn[data-mode="armed_home"]') as HTMLElement;
    const nightBtn = sr.querySelector('.mode-btn[data-mode="armed_night"]') as HTMLElement;
    const awayBtn = sr.querySelector('.mode-btn[data-mode="armed_away"]') as HTMLElement;

    const idleRadius = parseFloat(getComputedStyle(homeBtn).borderRadius);
    const idleBg = getComputedStyle(homeBtn).backgroundColor;

    const activeRadius = parseFloat(getComputedStyle(nightBtn).borderRadius);
    const activeBg = getComputedStyle(nightBtn).backgroundColor;

    const unreadyCs = getComputedStyle(awayBtn);
    const unreadyRadius = parseFloat(unreadyCs.borderRadius);
    const unreadyBorderStyle = unreadyCs.borderTopStyle;
    const unreadyBg = unreadyCs.backgroundColor;

    // Clicking unready mode still triggers blocked feedback (!) without opening confirm sheet
    awayBtn.click();
    await popup.updateComplete;
    const blockedBadge = awayBtn.querySelector('.blocked-badge')?.textContent?.trim() ?? '';
    const subOpenOnBlocked = Boolean((sr.querySelector('m3e-sub-sheet') as any)?.open);

    // 3. Transition to armed_night & disarmed -> arming pulse stops on both card & badge
    const armedHass = makeHass('armed_night', null);
    card.hass = armedHass;
    badge.hass = armedHass;
    await card.updateComplete;
    await badge.updateComplete;
    const cardArmedAnim = getComputedStyle(cardTile).animationName;
    const badgeArmedAnim = getComputedStyle(badgeBtn).animationName;

    const disarmedHass = makeHass('disarmed', null);
    card.hass = disarmedHass;
    badge.hass = disarmedHass;
    await card.updateComplete;
    await badge.updateComplete;
    const cardDisarmedAnim = getComputedStyle(cardTile).animationName;
    const badgeDisarmedAnim = getComputedStyle(badgeBtn).animationName;

    popup?.close?.();
    card.remove();
    badge.remove();

    return {
      cols,
      hasAnyIcon,
      maxBtnH,
      idleRadius,
      idleBg,
      activeRadius,
      activeBg,
      unreadyRadius,
      unreadyBorderStyle,
      unreadyBg,
      blockedBadge,
      subOpenOnBlocked,
      cardArmingAnim,
      badgeArmingAnim,
      cardArmedAnim,
      badgeArmedAnim,
      cardDisarmedAnim,
      badgeDisarmedAnim,
    };
  });

  expect(res.cols).toBe(4);
  expect(res.hasAnyIcon).toBe(false);
  expect(res.maxBtnH).toBeGreaterThanOrEqual(40);
  expect(res.maxBtnH).toBeLessThanOrEqual(48);

  expect(res.idleRadius).toBe(16);
  expect(res.activeRadius).toBeGreaterThanOrEqual(20);
  expect(res.unreadyRadius).toBe(10);
  expect(res.unreadyBorderStyle).toBe('dashed');
  expect(res.activeBg).not.toBe(res.idleBg);
  expect(res.activeBg).not.toBe(res.unreadyBg);
  expect(res.unreadyBg).not.toBe(res.idleBg);

  expect(res.blockedBadge).toBe('!');
  expect(res.subOpenOnBlocked).toBe(false);

  expect(res.cardArmingAnim).not.toBe('none');
  expect(res.badgeArmingAnim).not.toBe('none');
  expect(res.cardArmedAnim).toBe('none');
  expect(res.badgeArmedAnim).toBe('none');
  expect(res.cardDisarmedAnim).toBe('none');
  expect(res.badgeDisarmedAnim).toBe('none');

  expect(pageErrors).toEqual([]);
});
