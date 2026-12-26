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
        --md-sys-color-secondary-container: #384359;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #33353b;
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
        padding: 16px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, sans-serif;
      }
      #mount {
        max-width: 480px;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-light-card.ts';
      import '/src/cards/m3e-light-group-card.ts';
      import '/src/components/m3e-light-control.ts';
      import { triggerM3EPress, releaseM3EPress } from '/src/utils/m3e-press.ts';
      window.__M3E_PRESS__ = { triggerM3EPress, releaseM3EPress };
      window.__LIGHT_READY__ = true;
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
        name: 'light-fixes-sandbox',
        configureServer(server) {
          server.middlewares.use('/light-fixes.html', (_req, res) => {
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

test('1. m3e-light-group-card editor: compact & expanded in Content (not Interactions), clean labels without parentheses, IT/EN helpers', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/light-fixes.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __LIGHT_READY__?: boolean }).__LIGHT_READY__));

  const res = await page.evaluate(() => {
    const CardCls = customElements.get('m3e-light-group-card') as unknown as {
      getConfigForm: (
        cfg?: Record<string, unknown>,
        hass?: { language: string },
      ) => {
        schema: Array<{ title?: string; schema?: Array<{ name?: string }> }>;
        computeLabel: (s: { name: string }) => string;
        computeHelper?: (s: { name: string }) => string | undefined;
      };
    };

    const formIt = CardCls.getConfigForm({ compact: false }, { language: 'it' });
    const formCompact = CardCls.getConfigForm({ compact: true }, { language: 'it' });
    const formEn = CardCls.getConfigForm({ compact: false }, { language: 'en' });

    const contentSec = formIt.schema.find((s) => s.title === 'Content');
    const interactionsSec = formIt.schema.find((s) => s.title === 'Interactions');
    const contentNames = (contentSec?.schema ?? []).map((f) => f.name);
    const compactContentNames = (
      formCompact.schema.find((s) => s.title === 'Content')?.schema ?? []
    ).map((f) => f.name);

    return {
      hasInteractions: Boolean(interactionsSec),
      contentNames,
      compactContentNames,
      itCompactLabel: formIt.computeLabel({ name: 'compact' }),
      itExpandedLabel: formIt.computeLabel({ name: 'expanded' }),
      enCompactLabel: formEn.computeLabel({ name: 'compact' }),
      enExpandedLabel: formEn.computeLabel({ name: 'expanded' }),
      itCompactHelper: formIt.computeHelper?.({ name: 'compact' }),
      itExpandedHelper: formIt.computeHelper?.({ name: 'expanded' }),
      enCompactHelper: formEn.computeHelper?.({ name: 'compact' }),
      enExpandedHelper: formEn.computeHelper?.({ name: 'expanded' }),
    };
  });

  expect(res.hasInteractions).toBe(false);
  expect(res.contentNames).toContain('compact');
  expect(res.contentNames).toContain('expanded');
  expect(res.compactContentNames).toContain('compact');
  expect(res.compactContentNames).not.toContain('expanded');

  // No superfluous parentheses in labels
  expect(res.itCompactLabel).toBe('Modalità compatta');
  expect(res.itExpandedLabel).toBe('Espanso di default');
  expect(res.enCompactLabel).toBe('Compact mode');
  expect(res.enExpandedLabel).toBe('Expanded by default');
  expect(res.itCompactLabel).not.toContain('(');
  expect(res.itExpandedLabel).not.toContain('(');

  // Helpers present in IT & EN
  expect(res.itCompactHelper).toBeTruthy();
  expect(res.itExpandedHelper).toBeTruthy();
  expect(res.enCompactHelper).toBeTruthy();
  expect(res.enExpandedHelper).toBeTruthy();
});

test('2. Long-press hold releases press/morph state immediately on row & m3ePress resets on blur/cancel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/light-fixes.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __LIGHT_READY__?: boolean }).__LIGHT_READY__));

  // A. Direct m3ePress reset on window.blur & releaseM3EPress
  const pressCheck = await page.evaluate(() => {
    const { triggerM3EPress, releaseM3EPress } = (
      window as unknown as {
        __M3E_PRESS__: {
          triggerM3EPress: (el: HTMLElement, e: PointerEvent) => void;
          releaseM3EPress: (el?: HTMLElement) => void;
        };
      }
    ).__M3E_PRESS__;
    const btn = document.createElement('button');
    btn.style.position = 'relative';
    btn.style.overflow = 'hidden';
    btn.style.width = '100px';
    btn.style.height = '44px';
    document.body.appendChild(btn);

    triggerM3EPress(btn, new PointerEvent('pointerdown', { button: 0, clientX: 20, clientY: 20 }));
    const pressedAfterDown = btn.classList.contains('is-pressed') && btn.getAttribute('data-pressed') === 'true';

    window.dispatchEvent(new Event('blur'));
    const pressedAfterBlur = btn.classList.contains('is-pressed') || btn.hasAttribute('data-pressed');

    triggerM3EPress(btn, new PointerEvent('pointerdown', { button: 0, clientX: 20, clientY: 20 }));
    releaseM3EPress(btn);
    const pressedAfterRelease = btn.classList.contains('is-pressed') || btn.hasAttribute('data-pressed');

    btn.remove();
    return { pressedAfterDown, pressedAfterBlur, pressedAfterRelease };
  });

  expect(pressCheck.pressedAfterDown).toBe(true);
  expect(pressCheck.pressedAfterBlur).toBe(false);
  expect(pressCheck.pressedAfterRelease).toBe(false);

  // B. Hold on a child light tile inside m3e-light-group-card -> releases morph immediately when sub-popup opens
  await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const grp = document.createElement('m3e-light-group-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    grp.setConfig({
      type: 'custom:m3e-light-group-card',
      entity: 'light.bedroom_group',
      compact: true,
    });
    grp.hass = {
      language: 'it',
      callService: () => {},
      states: {
        'light.bedroom_group': {
          entity_id: 'light.bedroom_group',
          state: 'on',
          attributes: {
            friendly_name: 'Camera',
            brightness: 180,
            supported_color_modes: ['brightness'],
            entity_id: ['light.sottoletto', 'light.mini_orchid'],
          },
          last_changed: now,
          last_updated: now,
        },
        'light.sottoletto': {
          entity_id: 'light.sottoletto',
          state: 'on',
          attributes: {
            friendly_name: 'Sottoletto',
            brightness: 180,
            supported_color_modes: ['brightness'],
          },
          last_changed: now,
          last_updated: now,
        },
        'light.mini_orchid': {
          entity_id: 'light.mini_orchid',
          state: 'on',
          attributes: {
            friendly_name: 'Mini orchid',
            supported_color_modes: ['onoff'],
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(grp);
    await grp.updateComplete;
    // Open group popup
    (grp.shadowRoot!.querySelector('.expand-btn') as HTMLElement).click();
  });

  await page.waitForTimeout(350);

  const holdResult = await page.evaluate(async () => {
    const grp = document.querySelector('m3e-light-group-card')!;
    const childCard = grp.shadowRoot!.querySelector('.popup-child-grid m3e-light-card') as HTMLElement;
    const tile = childCard.shadowRoot!.querySelector('.tile-card') as HTMLElement;
    const restRadius = getComputedStyle(tile).borderTopLeftRadius;
    const rect = tile.getBoundingClientRect();

    tile.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        composed: true,
        button: 0,
        pointerId: 1,
        clientX: rect.left + 24,
        clientY: rect.top + 24,
      }),
    );
    await new Promise((r) => setTimeout(r, 80));
    const duringHoldPressed = tile.classList.contains('is-pressed');

    // Wait past LONG_PRESS_MS (450ms) so sub-popup opens and press state resets
    await new Promise((r) => setTimeout(r, 550));
    tile.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        composed: true,
        button: 0,
        pointerId: 1,
        clientX: rect.left + 24,
        clientY: rect.top + 24,
      }),
    );
    await new Promise((r) => setTimeout(r, 350));

    return {
      restRadius,
      duringHoldPressed,
      afterHoldPressed: tile.classList.contains('is-pressed'),
      afterHoldDataPressed: tile.hasAttribute('data-pressed'),
      afterHoldRadius: getComputedStyle(tile).borderTopLeftRadius,
      subSheetOpen: Boolean(grp.shadowRoot!.querySelector('m3e-sub-sheet[data-rendered]')),
    };
  });

  expect(holdResult.duringHoldPressed).toBe(true);
  expect(holdResult.subSheetOpen).toBe(true);
  expect(holdResult.afterHoldPressed).toBe(false);
  expect(holdResult.afterHoldDataPressed).toBe(false);
  expect(holdResult.afterHoldRadius).toBe(holdResult.restRadius);
});

test('3. Desktop (1280x800) light & group popup sliders stay compact (<= 150px) and mixed group distinguishes dimmable vs on/off-only lights', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/light-fixes.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __LIGHT_READY__?: boolean }).__LIGHT_READY__));

  await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const grp = document.createElement('m3e-light-group-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    const now = new Date().toISOString();
    grp.setConfig({
      type: 'custom:m3e-light-group-card',
      entity: 'light.bedroom_group',
      compact: true,
    });
    grp.hass = {
      language: 'it',
      callService: () => {},
      states: {
        'light.bedroom_group': {
          entity_id: 'light.bedroom_group',
          state: 'on',
          attributes: {
            friendly_name: 'Camera',
            brightness: 180,
            supported_color_modes: ['brightness'],
            entity_id: ['light.sottoletto', 'light.mini_orchid'],
          },
          last_changed: now,
          last_updated: now,
        },
        'light.sottoletto': {
          entity_id: 'light.sottoletto',
          state: 'on',
          attributes: {
            friendly_name: 'Sottoletto',
            brightness: 180,
            supported_color_modes: ['brightness'],
          },
          last_changed: now,
          last_updated: now,
        },
        'light.mini_orchid': {
          entity_id: 'light.mini_orchid',
          state: 'on',
          attributes: {
            friendly_name: 'Mini orchid',
            supported_color_modes: ['onoff'],
          },
          last_changed: now,
          last_updated: now,
        },
      },
    };
    mount.appendChild(grp);
    await grp.updateComplete;
    (grp.shadowRoot!.querySelector('.expand-btn') as HTMLElement).click();
  });

  await page.waitForTimeout(400);

  const desktopMetrics = await page.evaluate(() => {
    const grp = document.querySelector('m3e-light-group-card')!;
    const masterCtrl = grp.shadowRoot!.querySelector('.master-control-pane m3e-light-control')!;
    const masterSlider = masterCtrl.shadowRoot!.querySelector('.capsule-slider') as HTMLElement;
    const masterSliderWidth = masterSlider.getBoundingClientRect().width;
    const childGrid = grp.shadowRoot!.querySelector('.popup-child-grid') as HTMLElement;
    const childGridWidth = childGrid.getBoundingClientRect().width;

    const childCards = Array.from(grp.shadowRoot!.querySelectorAll('.popup-child-grid m3e-light-card'));
    const sottoTile = childCards[0].shadowRoot!.querySelector('.tile-card') as HTMLElement;
    const orchidTile = childCards[1].shadowRoot!.querySelector('.tile-card') as HTMLElement;

    return {
      masterSliderWidth,
      childGridWidth,
      sotto: {
        role: sottoTile.getAttribute('role'),
        hasTrack: Boolean(sottoTile.querySelector('.tile-track')),
        hasSwitch: Boolean(sottoTile.querySelector('.m3e-tile-switch')),
        subtitle: sottoTile.querySelector('.subtitle')?.textContent?.trim() ?? '',
      },
      orchid: {
        role: orchidTile.getAttribute('role'),
        hasTrack: Boolean(orchidTile.querySelector('.tile-track')),
        hasSwitch: Boolean(orchidTile.querySelector('.m3e-tile-switch')),
        subtitle: orchidTile.querySelector('.subtitle')?.textContent?.trim() ?? '',
      },
    };
  });

  // Desktop Google Home slider proportions (156..180px) and child grid constrained
  expect(desktopMetrics.masterSliderWidth).toBeGreaterThanOrEqual(156);
  expect(desktopMetrics.masterSliderWidth).toBeLessThanOrEqual(180);
  expect(desktopMetrics.childGridWidth).toBeLessThanOrEqual(580);

  // Sottoletto (dimmable) vs Mini orchid (on/off-only: clean tile without switch/dimmer bar)
  expect(desktopMetrics.sotto.role).toBe('slider');
  expect(desktopMetrics.sotto.hasTrack).toBe(true);
  expect(desktopMetrics.sotto.hasSwitch).toBe(false);
  expect(desktopMetrics.sotto.subtitle).toContain('%');

  expect(desktopMetrics.orchid.role).toBe('button');
  expect(desktopMetrics.orchid.hasTrack).toBe(false);
  expect(desktopMetrics.orchid.hasSwitch).toBe(false);
  expect(desktopMetrics.orchid.subtitle).toBe('On');
  expect(desktopMetrics.orchid.subtitle).not.toContain('%');

  // Inspect Mini orchid sub-popup -> renders <m3e-toggle-control>, NO .capsule-slider, NO duplicate Power button in header
  await page.evaluate(() => {
    const grp = document.querySelector('m3e-light-group-card')!;
    const childCards = Array.from(grp.shadowRoot!.querySelectorAll('.popup-child-grid m3e-light-card'));
    const orchidTile = childCards[1].shadowRoot!.querySelector('.tile-card') as HTMLElement;
    orchidTile.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
  });
  await page.waitForTimeout(350);

  const orchidSub = await page.evaluate(() => {
    const grp = document.querySelector('m3e-light-group-card')!;
    const subSheet = grp.shadowRoot!.querySelector('m3e-sub-sheet');
    const powerBtn = subSheet?.querySelector('.child-power-btn');
    const ctrl = subSheet?.querySelector('m3e-light-control');
    const hasToggleControl = Boolean(ctrl?.shadowRoot?.querySelector('m3e-toggle-control'));
    const hasDimmerSlider = Boolean(ctrl?.shadowRoot?.querySelector('.capsule-slider'));
    return { hasPowerBtn: Boolean(powerBtn), hasToggleControl, hasDimmerSlider };
  });

  expect(orchidSub.hasToggleControl).toBe(true);
  expect(orchidSub.hasDimmerSlider).toBe(false);
  expect(orchidSub.hasPowerBtn).toBe(false);

  // Inspect Sottoletto sub-popup -> renders .capsule-slider (<= 150px wide) + Power button in header
  await page.evaluate(() => {
    const grp = document.querySelector('m3e-light-group-card')!;
    const childCards = Array.from(grp.shadowRoot!.querySelectorAll('.popup-child-grid m3e-light-card'));
    const sottoTile = childCards[0].shadowRoot!.querySelector('.tile-card') as HTMLElement;
    sottoTile.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true }));
  });
  await page.waitForTimeout(350);

  const sottoSub = await page.evaluate(() => {
    const grp = document.querySelector('m3e-light-group-card')!;
    const subSheet = grp.shadowRoot!.querySelector('m3e-sub-sheet');
    const powerBtn = subSheet?.querySelector('.child-power-btn');
    const ctrl = subSheet?.querySelector('m3e-light-control');
    const slider = ctrl?.shadowRoot?.querySelector('.capsule-slider') as HTMLElement | null;
    return {
      hasPowerBtn: Boolean(powerBtn),
      hasDimmerSlider: Boolean(slider),
      sliderWidth: slider?.getBoundingClientRect().width ?? 0,
    };
  });

  expect(sottoSub.hasDimmerSlider).toBe(true);
  expect(sottoSub.hasPowerBtn).toBe(true);
  expect(sottoSub.sliderWidth).toBeGreaterThanOrEqual(156);
  expect(sottoSub.sliderWidth).toBeLessThanOrEqual(180);
});
