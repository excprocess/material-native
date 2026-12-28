import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

let server: ViteDevServer;
let baseUrl: string;
const harnessPath = path.resolve(process.cwd(), 'media-player-card-test.html');

const HARNESS_HTML = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #2e4379;
        --md-sys-color-on-primary-container: #dae2ff;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --ha-card-background: #1f1f24;
      }
      html, body {
        margin: 0;
        padding: 16px;
        background: #0d0e11;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
      }
      #mount {
        width: 360px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-media-player-card.ts';
      window.__MP_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  fs.writeFileSync(harnessPath, HARNESS_HTML, 'utf8');
  server = await createServer({
    root: process.cwd(),
    server: { port: 0, strictPort: false },
    logLevel: 'silent',
  });
  await server.listen();
  const addr = server.httpServer?.address();
  const port = typeof addr === 'object' && addr ? addr.port : 5173;
  baseUrl = `http://127.0.0.1:${port}`;
});

test.afterAll(async () => {
  await server?.close();
  if (fs.existsSync(harnessPath)) fs.unlinkSync(harnessPath);
});

test('m3e-media-player-card: multi-player swipe carousel, top-left dots, seekbar isolation, Play/Pause morph & editor without Dynamic Icon', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/media-player-card-test.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __MP_READY__?: boolean }).__MP_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const calls: Array<{ service: string; data: Record<string, unknown> }> = [];
    const makeHass = (s1: string, s2: string) => ({
      language: 'it',
      callService: (_domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ service, data });
      },
      states: {
        'media_player.salotto': {
          entity_id: 'media_player.salotto',
          state: s1,
          attributes: {
            friendly_name: 'Salotto',
            media_title: 'Shahmaran',
            media_artist: 'Sevdaliza',
            media_duration: 240,
            media_position: 60,
            source: 'Spotify',
            supported_features: 152511,
          },
        },
        'media_player.cucina': {
          entity_id: 'media_player.cucina',
          state: s2,
          attributes: {
            friendly_name: 'Cucina',
            media_title: 'Future Coda',
            media_artist: 'Artist B',
            media_duration: 300,
            media_position: 90,
            source: 'Echo Dot',
            supported_features: 152511,
          },
        },
      },
    });

    const card = document.createElement('m3e-media-player-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: Record<string, unknown>) => void;
      updateComplete: Promise<unknown>;
    };
    // Legacy dynamic_icon in YAML must be ignored cleanly
    card.setConfig({
      type: 'custom:m3e-media-player-card',
      entity: 'media_player.salotto',
      entities: ['media_player.cucina'],
      dynamic_icon: { enabled: true, icon: 'speaker' },
    });
    card.hass = makeHass('playing', 'idle');
    mount.appendChild(card);
    await card.updateComplete;
    await wait(60);

    // 1. Single active player -> NO pagination dots
    const singleHasDots = Boolean(card.shadowRoot!.querySelector('.mp-indicator-mount'));

    // 2. Activate 2nd player -> carousel + top-left dots appear
    card.hass = makeHass('playing', 'paused');
    await card.updateComplete;
    await wait(80);

    const shell = card.shadowRoot!.querySelector('.mp-carousel-shell') as HTMLElement;
    const indMount = card.shadowRoot!.querySelector('.mp-indicator-mount') as HTMLElement;
    const indSvg = indMount?.querySelector('svg') as SVGSVGElement | null;
    const firstCard = card.shadowRoot!.querySelector('.mp-swipe-slide[data-entity-id="media_player.salotto"] .media-player-card') as HTMLElement;
    const firstChip = firstCard.querySelector('.device-chip') as HTMLElement;
    const firstTitle = firstCard.querySelector('.track-title') as HTMLElement;

    const shellR = shell.getBoundingClientRect();
    const indR = indMount.getBoundingClientRect();
    const chipR = firstChip.getBoundingClientRect();
    const titleR = firstTitle.getBoundingClientRect();

    const dotPlacement = {
      hasSvg: Boolean(indSvg),
      indLeftOffset: Math.round(indR.left - shellR.left),
      indTopOffset: Math.round(indR.top - shellR.top),
      noOverlapChip: indR.right <= chipR.left - 4,
      noOverlapTitle: indR.bottom <= titleR.top + 2,
    };

    // 3. Click 2nd pagination dot -> switches active slide & popup target to media_player.cucina
    const hitDots = Array.from(indSvg!.querySelectorAll('.m3e-ind-hit-layer circle')) as SVGCircleElement[];
    hitDots[1].dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await wait(360);
    const popup = card.shadowRoot!.querySelector('m3e-media-popup') as HTMLElement & {
      entityId: string;
      playerIds: string[];
    };
    const afterDotClick = {
      popupEntityId: popup.entityId,
      playerIdsCount: popup.playerIds.length,
      trackScrollLeft: Math.round((card.shadowRoot!.querySelector('.mp-swipe-track') as HTMLElement).scrollLeft),
    };

    // 4. Dragging seekbar on slide 2 must NOT change slide, and must call media_seek
    const slide2Prog = card.shadowRoot!.querySelector(
      '.mp-swipe-slide[data-entity-id="media_player.cucina"] m3e-linear-progress',
    ) as HTMLElement;
    const linRoot = slide2Prog.shadowRoot!.querySelector('.lin-root') as HTMLElement;
    const lr = linRoot.getBoundingClientRect();
    linRoot.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        composed: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: lr.left + lr.width * 0.25,
        clientY: lr.top + lr.height / 2,
      }),
    );
    linRoot.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        composed: true,
        pointerId: 1,
        pointerType: 'mouse',
        clientX: lr.left + lr.width * 0.75,
        clientY: lr.top + lr.height / 2,
      }),
    );
    linRoot.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        composed: true,
        pointerId: 1,
        pointerType: 'mouse',
        clientX: lr.left + lr.width * 0.75,
        clientY: lr.top + lr.height / 2,
      }),
    );
    await wait(120);
    const afterSeekPopupId = popup.entityId;
    const seekCalled = calls.some((c) => c.service === 'media_seek' && c.data.entity_id === 'media_player.cucina');

    // 5. Mouse-drag swipe back from slide 2 to slide 1
    const track = card.shadowRoot!.querySelector('.mp-swipe-track') as HTMLElement;
    const tr = track.getBoundingClientRect();
    track.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        composed: true,
        pointerId: 2,
        pointerType: 'mouse',
        button: 0,
        clientX: tr.left + 80,
        clientY: tr.top + 90,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        composed: true,
        pointerId: 2,
        pointerType: 'mouse',
        clientX: tr.left + 320,
        clientY: tr.top + 90,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        composed: true,
        pointerId: 2,
        pointerType: 'mouse',
        clientX: tr.left + 320,
        clientY: tr.top + 90,
      }),
    );
    await wait(360);
    const afterSwipeBackId = popup.entityId;

    // 6. Play/Pause morph check (playing squircle 16px vs paused circle 50% + SVG paths)
    const fabPlaying = firstCard.querySelector('.play-fab') as HTMLElement;
    const svgPlaying = firstCard.querySelector('.play-pause-svg') as SVGSVGElement;
    const playingRadius = parseFloat(getComputedStyle(fabPlaying).borderTopLeftRadius);
    const playingLeftD = svgPlaying.querySelector('.pp-half.is-left')!.getAttribute('d');

    card.hass = makeHass('paused', 'idle');
    await card.updateComplete;
    await wait(340);

    const fabPaused = card.shadowRoot!.querySelector('.play-fab') as HTMLElement;
    const svgPaused = card.shadowRoot!.querySelector('.play-pause-svg') as SVGSVGElement;
    const pausedRadius = parseFloat(getComputedStyle(fabPaused).borderTopLeftRadius);
    const pausedLeftD = svgPaused.querySelector('.pp-half.is-left')!.getAttribute('d');
    const dotsAfterSecondIdle = Boolean(card.shadowRoot!.querySelector('.mp-indicator-mount'));

    // 7. Visual Editor must NOT render <m3e-dynamic-icon-editor>
    const Ctor = customElements.get('m3e-media-player-card') as unknown as {
      getConfigElement: () => HTMLElement;
    };
    const editor = Ctor.getConfigElement() as HTMLElement & {
      hass: unknown;
      setConfig: (c: Record<string, unknown>) => void;
      updateComplete: Promise<unknown>;
    };
    editor.hass = makeHass('playing', 'idle');
    editor.setConfig({ type: 'custom:m3e-media-player-card', entity: 'media_player.salotto' });
    mount.appendChild(editor);
    await editor.updateComplete;
    const editorHasDynamicIcon = Boolean(editor.shadowRoot!.querySelector('m3e-dynamic-icon-editor'));

    return {
      singleHasDots,
      dotPlacement,
      afterDotClick,
      afterSeekPopupId,
      seekCalled,
      afterSwipeBackId,
      playingRadius,
      pausedRadius,
      playingLeftD,
      pausedLeftD,
      dotsAfterSecondIdle,
      editorHasDynamicIcon,
    };
  });

  console.log('[MediaPlayerCard]', JSON.stringify(res));

  expect(res.singleHasDots).toBe(false);
  expect(res.dotPlacement.hasSvg).toBe(true);
  expect(res.dotPlacement.indLeftOffset).toBeLessThan(60);
  expect(res.dotPlacement.indTopOffset).toBeLessThan(40);
  expect(res.dotPlacement.noOverlapChip).toBe(true);
  expect(res.dotPlacement.noOverlapTitle).toBe(true);

  expect(res.afterDotClick.popupEntityId).toBe('media_player.cucina');
  expect(res.afterDotClick.playerIdsCount).toBe(2);
  expect(res.afterDotClick.trackScrollLeft).toBeGreaterThan(200);

  expect(res.afterSeekPopupId).toBe('media_player.cucina');
  expect(res.seekCalled).toBe(true);
  expect(res.afterSwipeBackId).toBe('media_player.salotto');

  expect(res.playingRadius).toBeCloseTo(16, 0);
  expect(res.pausedRadius).toBeGreaterThanOrEqual(28);
  expect(res.playingLeftD).not.toBe(res.pausedLeftD);
  expect(res.dotsAfterSecondIdle).toBe(false);

  expect(res.editorHasDynamicIcon).toBe(false);
});
