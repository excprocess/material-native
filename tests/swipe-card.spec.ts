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
        --md-sys-color-primary: #6750A4;
        --md-sys-color-outline-variant: #CAC4D0;
        --md-sys-color-surface: #141218;
        --md-sys-color-surface-container: #211F26;
        --md-sys-color-surface-container-low: #1D1B20;
        --md-sys-color-surface-container-high: #2B2930;
        --md-sys-color-on-surface: #E6E0E9;
        --md-sys-color-on-surface-variant: #CAC4D0;
      }
      body { margin: 0; padding: 16px; background: #141218; color: #E6E0E9; font-family: system-ui, sans-serif; }
      #mount { max-width: 360px; margin: 0 auto; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-swipe-card.ts';
      import '/src/cards/m3e-light-card.ts';
      import '/src/cards/m3e-status-card.ts';
      window.__SWIPE_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-swipe',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-swipe-sandbox',
        configureServer(server) {
          server.middlewares.use('/__swipe_test__', (_req, res) => {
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

async function mountSwipeSandbox(page: import('@playwright/test').Page) {
  await page.goto(`${baseUrl}/__swipe_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { __SWIPE_READY__?: boolean }).__SWIPE_READY__ === true);
}

for (const vp of [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]) {
  test(`m3e-swipe-card (${vp.name} ${vp.width}x${vp.height}): liquid & worm indicators, slider guard, dialog escape, single-card hide`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await mountSwipeSandbox(page);

    const res = await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      const hass: any = {
        language: 'en',
        themes: { darkMode: true },
        states: {
          'light.living': {
            entity_id: 'light.living',
            state: 'on',
            attributes: { friendly_name: 'Living Light', brightness: 180, supported_color_modes: ['brightness'] },
          },
          'sensor.temp': {
            entity_id: 'sensor.temp',
            state: '22.4',
            attributes: { friendly_name: 'Room Temp', device_class: 'temperature', unit_of_measurement: '°C' },
          },
          'sensor.hum': {
            entity_id: 'sensor.hum',
            state: '55',
            attributes: { friendly_name: 'Humidity', device_class: 'humidity', unit_of_measurement: '%' },
          },
        },
        callService: async () => ({}),
        callWS: async () => ({}),
      };

      const cardsCfg = [
        { type: 'custom:m3e-light-card', entity: 'light.living' },
        { type: 'custom:m3e-status-card', entity: 'sensor.temp' },
        { type: 'custom:m3e-status-card', entity: 'sensor.hum' },
      ];

      // 1. Liquid Bubble indicator + 3 real M3E child cards + hass propagation
      const swipe = document.createElement('m3e-swipe-card') as any;
      swipe.setConfig({
        type: 'custom:m3e-swipe-card',
        indicator_style: 'liquid',
        indicator_position: 'bottom',
        transition_style: 'scale',
        card_spacing: 12,
        cards: cardsCfg,
      });
      swipe.hass = hass;
      mount.replaceChildren(swipe);
      await swipe.updateComplete;
      await new Promise((r) => setTimeout(r, 150));

      const slides = Array.from(swipe.shadowRoot?.querySelectorAll('.swipe-slide') ?? []) as HTMLElement[];
      const childLight = slides[0]?.querySelector('m3e-light-card') as any;
      const childStatus = slides[1]?.querySelector('m3e-status-card') as any;
      const hassPropagated = Boolean(childLight?.hass === hass && childStatus?.hass === hass);

      const liquidSvg = swipe.shadowRoot?.querySelector('svg.m3e-liquid-svg') as SVGSVGElement | null;
      const hasBaseLayer = Boolean(liquidSvg?.querySelector('.m3e-ind-base-layer'));
      const hasGooLayer = Boolean(liquidSvg?.querySelector('.m3e-ind-goo-layer'));
      const filterId = liquidSvg?.querySelector('filter')?.getAttribute('id') ?? '';

      const bubble = liquidSvg?.querySelector('.m3e-ind-bubble') as SVGEllipseElement | null;
      const dots = Array.from(liquidSvg?.querySelectorAll('.m3e-ind-base-dot') ?? []) as SVGCircleElement[];
      const cx0 = Number(bubble?.getAttribute('cx') ?? 0);
      const dot1ColorAt0 = dots[1]?.getAttribute('fill') ?? '';

      // Simulate scroll to progress = 0.5 and 1.0
      const ind = swipe.getIndicatorInstance();
      ind?.setProgress(0.5, true);
      const cxHalf = Number(bubble?.getAttribute('cx') ?? 0);
      const dot1ColorAtHalf = dots[1]?.getAttribute('fill') ?? '';

      ind?.setProgress(1.0, true);
      const cx1 = Number(bubble?.getAttribute('cx') ?? 0);
      const dot1ColorAt1 = dots[1]?.getAttribute('fill') ?? '';

      // Click dot 2 -> selects page 2
      const hits = Array.from(liquidSvg?.querySelectorAll('.m3e-ind-hit') ?? []) as SVGCircleElement[];
      hits[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      const activeAfterDotClick = swipe._activeIndex;

      // 2. Resting slide has NO transform & child <m3e-dialog> opens cleanly without clipping
      swipe.goToSlide(1, true);
      await new Promise((r) => setTimeout(r, 60));
      const restingTransform = getComputedStyle(slides[1]).transform;
      childStatus?.openPopup?.();
      await childStatus?.updateComplete;
      await new Promise((r) => setTimeout(r, 150));
      const childDlg = childStatus?.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('dialog') as HTMLDialogElement | null;
      const childDlgOpen = Boolean(childDlg?.open);
      const childDlgRect = childDlg?.getBoundingClientRect();
      childStatus?.closePopup?.();
      await new Promise((r) => setTimeout(r, 120));

      // 3. Slider guard: mouse drag starting on an internal slider must NOT scroll the swipe track
      swipe.goToSlide(0, true);
      const track = swipe.shadowRoot?.querySelector('.swipe-track') as HTMLElement;
      const scrollBeforeSliderDrag = track.scrollLeft;
      const fakeSlider = document.createElement('input');
      fakeSlider.type = 'range';
      slides[0].appendChild(fakeSlider);
      fakeSlider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerType: 'mouse', button: 0, clientX: 200 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: 40 }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', clientX: 40 }));
      const scrollAfterSliderDrag = track.scrollLeft;
      fakeSlider.remove();

      // 4. Elastic Worm indicator: expands during 0 -> 1 transition, returns circular at rest, stops rAF (0% CPU)
      swipe.setConfig({
        type: 'custom:m3e-swipe-card',
        indicator_style: 'worm',
        indicator_position: 'bottom',
        cards: cardsCfg,
      });
      await swipe.updateComplete;
      await new Promise((r) => setTimeout(r, 60));
      const wormInd = swipe.getIndicatorInstance();
      const wormSvg = swipe.shadowRoot?.querySelector('svg.m3e-worm-svg') as SVGSVGElement | null;
      const wormBar = wormSvg?.querySelector('.m3e-worm-bar') as SVGRectElement | null;
      wormInd?.setProgress(0, true);
      wormInd?.goTo(1);
      await new Promise((r) => setTimeout(r, 45)); // mid-flight
      const wormMidW = Number(wormBar?.getAttribute('width') ?? 0);
      const wormMidH = Number(wormBar?.getAttribute('height') ?? 0);
      await new Promise((r) => setTimeout(r, 750)); // settled
      const wormRestW = Number(wormBar?.getAttribute('width') ?? 0);
      const wormRestH = Number(wormBar?.getAttribute('height') ?? 0);
      const wormRunningAtRest = Boolean(wormInd?.isRunning());

      // 5. Single card or indicator_position: 'none' hides indicator
      swipe.setConfig({
        type: 'custom:m3e-swipe-card',
        indicator_style: 'liquid',
        indicator_position: 'bottom',
        cards: [cardsCfg[0]],
      });
      await swipe.updateComplete;
      const hasIndicatorSingleCard = Boolean(swipe.shadowRoot?.querySelector('.indicator-bar'));

      swipe.setConfig({
        type: 'custom:m3e-swipe-card',
        indicator_style: 'liquid',
        indicator_position: 'none',
        cards: cardsCfg,
      });
      await swipe.updateComplete;
      const hasIndicatorPosNone = Boolean(swipe.shadowRoot?.querySelector('.indicator-bar'));

      swipe.remove();

      return {
        slideCount: slides.length,
        hassPropagated,
        hasBaseLayer,
        hasGooLayer,
        filterId,
        cx0,
        cxHalf,
        cx1,
        dot1ColorAt0,
        dot1ColorAtHalf,
        dot1ColorAt1,
        activeAfterDotClick,
        restingTransform,
        childDlgOpen,
        childDlgWidth: childDlgRect?.width ?? 0,
        scrollBeforeSliderDrag,
        scrollAfterSliderDrag,
        wormMidW,
        wormMidH,
        wormRestW,
        wormRestH,
        wormRunningAtRest,
        hasIndicatorSingleCard,
        hasIndicatorPosNone,
      };
    });

    expect(res.slideCount).toBe(3);
    expect(res.hassPropagated).toBe(true);
    expect(res.hasBaseLayer).toBe(true);
    expect(res.hasGooLayer).toBe(true);
    expect(res.filterId).toMatch(/^m3e-liquid-goo-\d+$/);
    expect(res.cxHalf).toBeGreaterThan(res.cx0);
    expect(res.cx1).toBeGreaterThan(res.cxHalf);
    expect(res.dot1ColorAtHalf).not.toBe(res.dot1ColorAt0);
    expect(res.dot1ColorAt1).not.toBe(res.dot1ColorAt0);
    expect(res.activeAfterDotClick).toBe(2);

    expect(res.restingTransform).toBe('none');
    expect(res.childDlgOpen).toBe(true);
    expect(res.childDlgWidth).toBeGreaterThan(200);

    expect(res.scrollAfterSliderDrag).toBe(res.scrollBeforeSliderDrag);

    expect(res.wormMidW).toBeGreaterThan(res.wormMidH);
    expect(Math.abs(res.wormRestW - res.wormRestH)).toBeLessThanOrEqual(0.5);
    expect(res.wormRunningAtRest).toBe(false);

    expect(res.hasIndicatorSingleCard).toBe(false);
    expect(res.hasIndicatorPosNone).toBe(false);

    expect(pageErrors).toEqual([]);
  });
}

test('m3e-swipe-card: shadow/border bleed, z-index under navbar (dialog above), and optional auto-hide', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 390, height: 844 });
  await mountSwipeSandbox(page);

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    const hass: any = {
      language: 'en',
      themes: { darkMode: true },
      states: {
        'sensor.temp': {
          entity_id: 'sensor.temp',
          state: '22.4',
          attributes: { friendly_name: 'Room Temp', device_class: 'temperature', unit_of_measurement: '°C' },
        },
        'sensor.hum': {
          entity_id: 'sensor.hum',
          state: '55',
          attributes: { friendly_name: 'Humidity', device_class: 'humidity', unit_of_measurement: '%' },
        },
      },
      callService: async () => ({}),
      callWS: async () => ({}),
    };

    // Register lightweight Elevated & Outlined child cards for bleed test
    if (!customElements.get('test-elevated-card')) {
      class TestElevatedCard extends HTMLElement {
        setConfig() {}
        connectedCallback() {
          this.style.display = 'block';
          this.style.height = '120px';
          this.style.borderRadius = '24px';
          this.style.background = '#211F26';
          this.style.boxShadow = '0 4px 10px 2px rgba(0,0,0,0.45)';
        }
      }
      customElements.define('test-elevated-card', TestElevatedCard);
    }
    if (!customElements.get('test-outlined-card')) {
      class TestOutlinedCard extends HTMLElement {
        setConfig() {}
        connectedCallback() {
          this.style.display = 'block';
          this.style.height = '120px';
          this.style.borderRadius = '24px';
          this.style.background = '#1D1B20';
          this.style.border = '1px solid #CAC4D0';
          this.style.boxSizing = 'border-box';
        }
      }
      customElements.define('test-outlined-card', TestOutlinedCard);
    }

    // 1. Shadow & Border Bleed + exact alignment + stride/progress calibration
    const swipe = document.createElement('m3e-swipe-card') as any;
    swipe.setConfig({
      type: 'custom:m3e-swipe-card',
      indicator_style: 'liquid',
      indicator_position: 'overlay_bottom',
      card_spacing: 12,
      cards: [
        { type: 'custom:test-elevated-card' },
        { type: 'custom:test-outlined-card' },
        { type: 'custom:m3e-status-card', entity: 'sensor.temp' },
      ],
    });
    swipe.hass = hass;
    mount.replaceChildren(swipe);
    await swipe.updateComplete;
    await new Promise((r) => setTimeout(r, 120));

    const track = swipe.shadowRoot!.querySelector('.swipe-track') as HTMLElement;
    const slides = Array.from(swipe.shadowRoot!.querySelectorAll('.swipe-slide')) as HTMLElement[];
    const trackStyle = getComputedStyle(track);
    const bleedPadLeft = parseFloat(trackStyle.paddingLeft);
    const bleedPadTop = parseFloat(trackStyle.paddingTop);
    const bleedPadBottom = parseFloat(trackStyle.paddingBottom);
    const bleedMarginLeft = parseFloat(trackStyle.marginLeft);
    const bleedMarginTop = parseFloat(trackStyle.marginTop);
    const bleedMarginBottom = parseFloat(trackStyle.marginBottom);
    const hostRect = swipe.getBoundingClientRect();
    const trackRect = track.getBoundingClientRect();
    const slide0Rect = slides[0].getBoundingClientRect();

    swipe.goToSlide(0, true);
    const progressAt0 = track.scrollLeft / Math.max(1, swipe._stride);
    swipe.goToSlide(1, true);
    const progressAt1 = track.scrollLeft / Math.max(1, swipe._stride);
    swipe.goToSlide(2, true);
    await new Promise((r) => setTimeout(r, 60));

    // 2. Z-index: overlay pill strictly UNDER external Material You navbar (z-index: 4),
    // while child <m3e-dialog> opens ABOVE the navbar in Top Layer.
    const pill = swipe.shadowRoot!.querySelector('.indicator-bar.is-overlay') as HTMLElement;
    const pillZIndex = getComputedStyle(pill).zIndex;
    const pillRect = pill.getBoundingClientRect();
    const navbar = document.createElement('div');
    navbar.id = 'mock-material-you-navbar';
    navbar.style.position = 'fixed';
    navbar.style.left = '0';
    navbar.style.right = '0';
    navbar.style.top = `${Math.max(0, pillRect.top - 10)}px`;
    navbar.style.height = '80px';
    navbar.style.zIndex = '4';
    navbar.style.background = 'rgba(30, 30, 40, 0.95)';
    document.body.appendChild(navbar);

    const hitAtPill = document.elementFromPoint(
      pillRect.left + pillRect.width / 2,
      pillRect.top + pillRect.height / 2,
    );
    const navbarCoversPill = hitAtPill === navbar;

    // Open child <m3e-dialog> from slide 2 (m3e-status-card)
    const childStatus = slides[2].querySelector('m3e-status-card') as any;
    childStatus?.openPopup?.();
    await childStatus?.updateComplete;
    await new Promise((r) => setTimeout(r, 150));
    const childDlg = childStatus?.shadowRoot
      ?.querySelector('m3e-dialog')
      ?.shadowRoot?.querySelector('dialog') as HTMLDialogElement | null;
    const childSurface = childStatus?.shadowRoot
      ?.querySelector('m3e-dialog')
      ?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const dlgOpen = Boolean(childDlg?.open);
    const surfaceRect = childSurface?.getBoundingClientRect();
    // Probe a point where navbar and dialog overlap (or dialog center)
    const probeX = surfaceRect ? surfaceRect.left + surfaceRect.width / 2 : 195;
    const probeY = surfaceRect ? surfaceRect.top + Math.min(40, surfaceRect.height / 2) : 400;
    const hitDuringDialog = document.elementFromPoint(probeX, probeY);
    const dialogAboveNavbar = hitDuringDialog !== navbar;

    childStatus?.closePopup?.();
    await new Promise((r) => setTimeout(r, 100));
    navbar.remove();

    // 3. Auto-hide indicator: default false stays visible
    await new Promise((r) => setTimeout(r, 1150));
    const defaultOpacity = getComputedStyle(pill).opacity;
    const defaultPointerEvents = getComputedStyle(pill).pointerEvents;

    // Auto-hide enabled with 1s delay -> fades out to opacity 0 & pointer-events: none
    swipe.setConfig({
      type: 'custom:m3e-swipe-card',
      indicator_style: 'liquid',
      indicator_position: 'overlay_bottom',
      auto_hide_indicator: true,
      auto_hide_delay: 1,
      cards: [
        { type: 'custom:test-elevated-card' },
        { type: 'custom:test-outlined-card' },
      ],
    });
    await swipe.updateComplete;
    const pillAuto = swipe.shadowRoot!.querySelector('.indicator-bar.is-overlay') as HTMLElement;
    const initialAutoOpacity = getComputedStyle(pillAuto).opacity;

    await new Promise((r) => setTimeout(r, 1350));
    const hiddenOpacity = getComputedStyle(pillAuto).opacity;
    const hiddenPointerEvents = getComputedStyle(pillAuto).pointerEvents;

    // Wake up on interaction (pointerdown on swipe-shell)
    const shell = swipe.shadowRoot!.querySelector('.swipe-shell') as HTMLElement;
    shell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await swipe.updateComplete;
    await new Promise((r) => setTimeout(r, 200));
    const wokenOpacity = getComputedStyle(pillAuto).opacity;
    const wokenPointerEvents = getComputedStyle(pillAuto).pointerEvents;

    // In editMode, indicator must NEVER auto-hide
    swipe.editMode = true;
    await swipe.updateComplete;
    await new Promise((r) => setTimeout(r, 1350));
    const editModeOpacity = getComputedStyle(pillAuto).opacity;
    const editModePointerEvents = getComputedStyle(pillAuto).pointerEvents;

    swipe.remove();

    return {
      bleedPadLeft,
      bleedPadTop,
      bleedPadBottom,
      bleedMarginLeft,
      bleedMarginTop,
      bleedMarginBottom,
      leftDelta: Math.abs(slide0Rect.left - hostRect.left),
      rightDelta: Math.abs(slide0Rect.right - hostRect.right),
      bottomBleedSpace: trackRect.bottom - slide0Rect.bottom,
      leftBleedSpace: slide0Rect.left - trackRect.left,
      progressAt0,
      progressAt1,
      pillZIndex,
      navbarCoversPill,
      dlgOpen,
      dialogAboveNavbar,
      defaultOpacity,
      defaultPointerEvents,
      initialAutoOpacity,
      hiddenOpacity,
      hiddenPointerEvents,
      wokenOpacity,
      wokenPointerEvents,
      editModeOpacity,
      editModePointerEvents,
    };
  });

  expect(res.bleedPadLeft).toBe(6);
  expect(res.bleedPadTop).toBe(6);
  expect(res.bleedPadBottom).toBe(12);
  expect(res.bleedMarginLeft).toBe(-6);
  expect(res.bleedMarginTop).toBe(-6);
  expect(res.bleedMarginBottom).toBe(-12);
  expect(res.leftDelta).toBeLessThanOrEqual(1);
  expect(res.rightDelta).toBeLessThanOrEqual(1);
  expect(res.bottomBleedSpace).toBeGreaterThanOrEqual(11);
  expect(res.leftBleedSpace).toBeGreaterThanOrEqual(5);
  expect(res.progressAt0).toBe(0);
  expect(res.progressAt1).toBeCloseTo(1, 3);

  expect(res.pillZIndex).toBe('1');
  expect(res.navbarCoversPill).toBe(true);
  expect(res.dlgOpen).toBe(true);
  expect(res.dialogAboveNavbar).toBe(true);

  expect(res.defaultOpacity).toBe('1');
  expect(res.defaultPointerEvents).toBe('auto');
  expect(res.initialAutoOpacity).toBe('1');
  expect(res.hiddenOpacity).toBe('0');
  expect(res.hiddenPointerEvents).toBe('none');
  expect(res.wokenOpacity).toBe('1');
  expect(res.wokenPointerEvents).toBe('auto');
  expect(res.editModeOpacity).toBe('1');
  expect(res.editModePointerEvents).toBe('auto');

  expect(pageErrors).toEqual([]);
});
