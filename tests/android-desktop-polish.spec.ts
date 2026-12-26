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
        --md-sys-color-secondary-container: #384359;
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
        --app-safe-area-inset-top: 36px;
        --m3e-safe-top: 36px;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, sans-serif;
        height: 100%;
      }
      .row {
        height: 56px;
        display: flex;
        align-items: center;
        padding: 0 16px;
        margin-bottom: 8px;
        border-radius: 16px;
        background: #29292f;
        flex: 0 0 auto;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/components/m3e-dialog.ts';
      import '/src/components/m3e-sub-sheet.ts';
      import '/src/components/m3e-confirm-dialog.ts';
      import '/src/components/m3e-popup-header.ts';
      import '/src/cards/m3e-alarm-card.ts';
      import '/src/cards/m3e-light-group-card.ts';
      import '/src/cards/m3e-toggle-card.ts';
      import '/src/editors/m3e-toggle-card-editor.ts';
      window.__POLISH_READY__ = true;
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
        name: 'android-desktop-polish-sandbox',
        configureServer(server) {
          server.middlewares.use('/polish-sandbox.html', (_req, res) => {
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

test('1. Mobile (390x844): no handle focus ring, expanded sheet top <= 1, Cast drag down 450px stops at resting, confirm-dialog non-expandable, Edit alarm clean', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/polish-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __POLISH_READY__?: boolean }).__POLISH_READY__));

  // A. Sub-sheet (Cast / REPORT): no full-width focus outline, expanded top <= 1, long downward drag (450px) stops at resting & never closes
  const sheetRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const sheet = document.createElement('m3e-sub-sheet') as HTMLElement & {
      open: boolean;
      sheetTitle: string;
      updateComplete: Promise<boolean>;
    };
    sheet.sheetTitle = 'Cast';
    sheet.open = true;
    for (let i = 1; i <= 18; i++) {
      const r = document.createElement('div');
      r.className = 'row';
      r.textContent = `Device ${i}`;
      sheet.appendChild(r);
    }
    mount.appendChild(sheet);
    await sheet.updateComplete;
    await new Promise((r) => setTimeout(r, 300));

    const zone = sheet.shadowRoot!.querySelector('.m3e-sheet-handle-zone') as HTMLElement;
    const handle = sheet.shadowRoot!.querySelector('.m3e-sheet-handle') as HTMLElement;
    const surface = sheet.shadowRoot!.querySelector('.sheet') as HTMLElement;
    zone.focus();
    const handleZoneOutline = getComputedStyle(zone).outlineStyle;

    const dragTouch = async (deltaY: number, steps = 8) => {
      const r = zone.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const startY = r.top + r.height / 2;
      const mk = (y: number) => new Touch({ identifier: 7, target: zone, clientX: x, clientY: y });
      zone.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, composed: true, cancelable: true, touches: [mk(startY)], targetTouches: [mk(startY)], changedTouches: [mk(startY)] }));
      for (let i = 1; i <= steps; i++) {
        const y = startY + (deltaY * i) / steps;
        window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, composed: true, cancelable: true, touches: [mk(y)], targetTouches: [mk(y)], changedTouches: [mk(y)] }));
        await new Promise((res) => setTimeout(res, 10));
      }
      const endT = mk(startY + deltaY);
      window.dispatchEvent(new TouchEvent('touchend', { bubbles: true, composed: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [endT] }));
    };

    // Expand to fullscreen
    await dragTouch(-220);
    await new Promise((r) => setTimeout(r, 380));
    const expandedTop = surface.getBoundingClientRect().top;
    const handleVisibleInExpanded = handle.getBoundingClientRect().height >= 3;

    // Extreme downward drag (450px!) from expanded -> MUST stop at resting, NEVER dismiss!
    await dragTouch(450, 6);
    await new Promise((r) => setTimeout(r, 380));
    const afterLongPull = {
      open: sheet.open,
      isExpanded: surface.classList.contains('is-detent-expanded'),
      radius: parseFloat(getComputedStyle(surface).borderTopLeftRadius),
    };

    sheet.remove();
    return { handleZoneOutline, expandedTop, handleVisibleInExpanded, afterLongPull };
  });

  expect(sheetRes.handleZoneOutline).toBe('none');
  expect(sheetRes.expandedTop).toBeLessThanOrEqual(1);
  expect(sheetRes.handleVisibleInExpanded).toBe(true);
  expect(sheetRes.afterLongPull.open).toBe(true);
  expect(sheetRes.afterLongPull.isExpanded).toBe(false);
  expect(sheetRes.afterLongPull.radius).toBeGreaterThanOrEqual(24);

  // B. <m3e-confirm-dialog> (Arm) has expandable === false
  const confirmRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const cd = document.createElement('m3e-confirm-dialog') as HTMLElement & {
      open: boolean;
      title: string;
      updateComplete: Promise<boolean>;
    };
    cd.title = 'Arm Home?';
    cd.open = true;
    mount.appendChild(cd);
    await cd.updateComplete;
    const innerDlg = cd.shadowRoot!.querySelector('m3e-dialog') as HTMLElement & { expandable: boolean };
    const expandable = innerDlg.expandable;
    cd.remove();
    return { expandable };
  });
  expect(confirmRes.expandable).toBe(false);

  // C. Edit alarm opens with zero superfluous header actions (no History button)
  const alarmRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const card = document.createElement('m3e-alarm-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _openPopup: (mode: 'detail' | 'create' | 'edit', alarm?: unknown) => void;
    };
    const now = new Date().toISOString();
    card.setConfig({ type: 'custom:m3e-alarm-card', entity: 'sensor.echo_next_alarm' });
    card.hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'sensor.echo_next_alarm': {
          entity_id: 'sensor.echo_next_alarm',
          state: now,
          attributes: { friendly_name: 'Echo Alarm', sorted_all: '[]' },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(card);
    await card.updateComplete;
    card._openPopup('edit', {
      id: 'a1',
      label: 'Sveglia',
      deviceName: 'Echo',
      time: '07:30',
      hour: 7,
      minute: 30,
      days: ['MO'],
      enabled: true,
      sensorEntityId: 'sensor.echo_next_alarm',
    });
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 200));
    const hdr = card.shadowRoot!.querySelector('m3e-popup-header');
    const actionCount = hdr?.shadowRoot?.querySelectorAll('.m3e-ph-actions > button').length ?? 0;
    const dlgOpen = Boolean((card.shadowRoot!.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null)?.open);
    card.remove();
    return { dlgOpen, actionCount };
  });
  expect(alarmRes.dlgOpen).toBe(true);
  expect(alarmRes.actionCount).toBe(0);
});

test('2. Desktop (1280x800): Light Group preserves master slider & tile widths when opening Neon/Mini orchid, no tile switch, GH slider proportions, and Toggle Card scene confirm in Interactions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/polish-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __POLISH_READY__?: boolean }).__POLISH_READY__));

  // A. Light Group desktop 3-pane stability + GH proportions + zero switch on Mini orchid tile
  const lgRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const grp = document.createElement('m3e-light-group-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    grp.setConfig({
      type: 'custom:m3e-light-group-card',
      entity: 'light.decorazioni_tuya',
      compact: true,
    });
    grp.hass = {
      language: 'it',
      callService: async () => {},
      states: {
        'light.decorazioni_tuya': {
          entity_id: 'light.decorazioni_tuya',
          state: 'on',
          attributes: {
            friendly_name: 'Decorazioni tuya',
            brightness: 200,
            supported_color_modes: ['brightness'],
            entity_id: ['light.neon', 'light.mini_orchid'],
          },
          last_changed: now,
          last_updated: now,
        },
        'light.neon': {
          entity_id: 'light.neon',
          state: 'on',
          attributes: { friendly_name: 'Neon', brightness: 180, supported_color_modes: ['rgb'] },
          last_changed: now,
          last_updated: now,
        },
        'light.mini_orchid': {
          entity_id: 'light.mini_orchid',
          state: 'on',
          attributes: { friendly_name: 'Mini orchid', supported_color_modes: ['onoff'] },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(grp);
    await grp.updateComplete;
    (grp.shadowRoot!.querySelector('.expand-btn') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 340));

    const dlg = grp.shadowRoot!.querySelector('m3e-dialog')!;
    const surface = dlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const masterCtrl = grp.shadowRoot!.querySelector('.master-control-pane m3e-light-control')!;
    const childCards = Array.from(grp.shadowRoot!.querySelectorAll('.popup-child-grid m3e-light-card'));
    const neonTile = childCards[0].shadowRoot!.querySelector('.tile-card') as HTMLElement;
    const orchidTile = childCards[1].shadowRoot!.querySelector('.tile-card') as HTMLElement;

    const tileWidthBefore = neonTile.getBoundingClientRect().width;
    const orchidHasSwitch = Boolean(orchidTile.querySelector('ha-switch, .m3e-tile-switch'));

    // Open Neon sub-pane
    neonTile.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 360));
    const surfaceRectNeon = surface.getBoundingClientRect();
    const masterSliderRectNeon = masterCtrl.shadowRoot!.querySelector('.capsule-slider')!.getBoundingClientRect();
    const tileWidthAfterNeon = neonTile.getBoundingClientRect().width;

    // Switch to Mini orchid sub-pane
    orchidTile.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 360));
    const surfaceRectOrchid = surface.getBoundingClientRect();
    const tileWidthAfterOrchid = neonTile.getBoundingClientRect().width;
    const subToggle = grp.shadowRoot!.querySelector('m3e-sub-sheet m3e-light-control')?.shadowRoot?.querySelector('m3e-toggle-control');
    const toggleSwitchRect = subToggle?.shadowRoot?.querySelector('.vertical-switch')?.getBoundingClientRect();

    grp.remove();
    return {
      tileWidthBefore,
      tileWidthAfterNeon,
      tileWidthAfterOrchid,
      orchidHasSwitch,
      surfaceLeftNeon: surfaceRectNeon.left,
      surfaceLeftOrchid: surfaceRectOrchid.left,
      masterSliderW: masterSliderRectNeon.width,
      masterSliderH: masterSliderRectNeon.height,
      masterSliderLeft: masterSliderRectNeon.left,
      toggleSwitchW: toggleSwitchRect?.width ?? 0,
      toggleSwitchH: toggleSwitchRect?.height ?? 0,
    };
  });

  expect(lgRes.orchidHasSwitch).toBe(false);
  expect(lgRes.surfaceLeftNeon).toBeGreaterThanOrEqual(16);
  expect(lgRes.surfaceLeftOrchid).toBeGreaterThanOrEqual(16);
  expect(lgRes.masterSliderLeft).toBeGreaterThanOrEqual(16);
  expect(lgRes.masterSliderW).toBeGreaterThanOrEqual(156);
  expect(lgRes.masterSliderW).toBeLessThanOrEqual(180);
  expect(lgRes.masterSliderH).toBeGreaterThanOrEqual(240);
  expect(lgRes.toggleSwitchW).toBeGreaterThanOrEqual(170);
  expect(lgRes.toggleSwitchH).toBeGreaterThanOrEqual(300);
  expect(Math.abs(lgRes.tileWidthAfterNeon - lgRes.tileWidthBefore)).toBeLessThanOrEqual(4);
  expect(Math.abs(lgRes.tileWidthAfterOrchid - lgRes.tileWidthBefore)).toBeLessThanOrEqual(4);

  // B. m3e-toggle-card with scene.relax: Conferma anti-tocco in Interactions, opens <m3e-confirm-dialog>, calls scene.turn_on ONLY on Confirm
  const sceneRes = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const calls: Array<{ domain: string; service: string; data: unknown }> = [];
    const now = new Date().toISOString();
    const hass = {
      language: 'it',
      callService: async (domain: string, service: string, data: unknown) => {
        calls.push({ domain, service, data });
      },
      states: {
        'scene.relax': {
          entity_id: 'scene.relax',
          state: 'scening',
          attributes: { friendly_name: 'Relax' },
          last_changed: now,
          last_updated: now,
        },
      },
    };

    // 1. Editor check: confirm-action-editor inside Interactions panel, stateless scene hides mode select & defaults to 'always'
    const editor = document.createElement('m3e-toggle-card-editor') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    editor.hass = hass;
    editor.setConfig({ type: 'custom:m3e-toggle-card', entity: 'scene.relax' });
    mount.appendChild(editor);
    await editor.updateComplete;
    const panels = Array.from(editor.shadowRoot!.querySelectorAll('ha-expansion-panel'));
    const interactionsPanel = panels.find((p) => p.textContent?.includes('Interactions'));
    const confirmEd = interactionsPanel?.querySelector('m3e-confirm-action-editor') as HTMLElement | null;
    let emittedMode: string | undefined;
    editor.addEventListener('config-changed', (e: Event) => {
      emittedMode = (e as CustomEvent<{ config: { confirm_toggle?: { mode?: string } } }>).detail?.config?.confirm_toggle?.mode;
    });
    const checkbox = confirmEd?.shadowRoot?.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    checkbox?.click();
    await editor.updateComplete;
    const hasModeSelect = Boolean(confirmEd?.shadowRoot?.querySelector('select.confirm-select'));
    editor.remove();

    // 2. Runtime card check: tap opens <m3e-confirm-dialog>, 0 calls before confirm, scene.turn_on after confirm
    const card = document.createElement('m3e-toggle-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({
      type: 'custom:m3e-toggle-card',
      entity: 'scene.relax',
      confirm_toggle: { mode: 'always' },
    });
    card.hass = hass;
    mount.appendChild(card);
    await card.updateComplete;

    const tile = card.shadowRoot!.querySelector('.toggle-tile') as HTMLElement;
    const rect = tile.getBoundingClientRect();
    (window as unknown as { __SCENE_CALLS__?: unknown[]; __SCENE_CARD__?: unknown }).__SCENE_CALLS__ = calls;
    (window as unknown as { __SCENE_CARD__?: unknown }).__SCENE_CARD__ = card;
    return {
      hasConfirmEditorInInteractions: Boolean(confirmEd),
      emittedMode,
      hasModeSelect,
      tileX: rect.left + rect.width / 2,
      tileY: rect.top + rect.height / 2,
    };
  });

  expect(sceneRes.hasConfirmEditorInInteractions).toBe(true);
  expect(sceneRes.emittedMode).toBe('always');
  expect(sceneRes.hasModeSelect).toBe(false);

  // Real pointer tap on tile -> opens <m3e-confirm-dialog>, 0 calls before confirm, scene.turn_on after confirm
  await page.mouse.click(sceneRes.tileX, sceneRes.tileY);
  await page.waitForTimeout(200);

  const confirmResult = await page.evaluate(async () => {
    const w = window as unknown as {
      __SCENE_CALLS__: Array<{ domain: string; service: string; data: unknown }>;
      __SCENE_CARD__: HTMLElement & { updateComplete: Promise<boolean> };
    };
    const card = w.__SCENE_CARD__;
    const confirmDlg = card.shadowRoot!.querySelector('m3e-confirm-dialog') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<boolean>;
    };
    await confirmDlg.updateComplete;
    const confirmOpen = Boolean(confirmDlg?.open);
    const confirmTitle = confirmDlg?.shadowRoot?.querySelector('.confirm-title')?.textContent?.trim() ?? '';
    const callsBeforeConfirm = w.__SCENE_CALLS__.length;
    (confirmDlg.shadowRoot!.querySelector('.confirm-btn.is-primary') as HTMLElement).click();
    await card.updateComplete;
    const callsAfterConfirm = [...w.__SCENE_CALLS__];
    card.remove();
    return { confirmOpen, confirmTitle, callsBeforeConfirm, callsAfterConfirm };
  });

  expect(confirmResult.confirmOpen).toBe(true);
  expect(confirmResult.confirmTitle).toContain('Attivare Relax');
  expect(confirmResult.callsBeforeConfirm).toBe(0);
  expect(confirmResult.callsAfterConfirm).toEqual([
    { domain: 'scene', service: 'turn_on', data: { entity_id: 'scene.relax' } },
  ]);
});
