import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

let server: ViteDevServer;
let baseUrl: string;
const harnessPath = path.resolve(process.cwd(), 'timer-card-layout.html');

const HARNESS_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #2e4379;
        --md-sys-color-on-primary-container: #dae2ff;
        --md-sys-color-tertiary: #d6bee4;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-highest: #33353b;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --ha-card-background: #1f1f24;
      }
      html, body {
        margin: 0;
        padding: 12px;
        background: #0d0e11;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        box-sizing: border-box;
      }
      #mount {
        display: flex;
        flex-direction: column;
        gap: 16px;
        width: 100%;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-timer-card.ts';
      window.__TIMER_READY__ = true;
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

for (const vp of [
  { name: 'Mobile 390x844', width: 390, height: 844, maxAllowedW: 346 },
  { name: 'Desktop 1280x800', width: 1280, height: 800, maxAllowedW: 340 },
]) {
  test(`m3e-timer-card large strip (${vp.name}): zero clipping on countdown/ends/names, dynamic width, 1:1 circular progress`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${baseUrl}/timer-card-layout.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean((window as unknown as { __TIMER_READY__?: boolean }).__TIMER_READY__));

    const metrics = await page.evaluate(async () => {
      const now = Date.now();
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';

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
            friendly_name: 'Lavatrice cotone eco 60° programma intensivo',
            duration: '3:00:00',
            finishes_at: new Date(now + (2 * 3600 + 5 * 60 + 40) * 1000).toISOString(),
          },
        },
      };

      const hass = { language: 'en', callService: () => {}, states };

      // 1. Multi-timer large strip
      const stripCard = document.createElement('m3e-timer-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: Record<string, unknown>) => void;
        updateComplete: Promise<unknown>;
      };
      stripCard.setConfig({
        type: 'custom:m3e-timer-card',
        size: 'large',
        entities: ['timer.echo_1', 'timer.echo_2', 'timer.forno', 'timer.lavatrice'],
      });
      stripCard.hass = hass;
      mount.appendChild(stripCard);

      // 2. Single-card large mode inside standard container
      const singleWrap = document.createElement('div');
      singleWrap.style.width = '100%';
      singleWrap.style.maxWidth = '360px';
      const singleCard = document.createElement('m3e-timer-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: Record<string, unknown>) => void;
        updateComplete: Promise<unknown>;
      };
      singleCard.setConfig({
        type: 'custom:m3e-timer-card',
        size: 'large',
        entity: 'timer.forno',
      });
      singleCard.hass = hass;
      singleWrap.appendChild(singleCard);
      mount.appendChild(singleWrap);

      await stripCard.updateComplete;
      await singleCard.updateComplete;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      const slides = Array.from(
        stripCard.shadowRoot!.querySelectorAll('.carousel-slide:not(.is-add-slot)'),
      ) as HTMLElement[];

      const items = slides.map((slide) => {
        const card = slide.querySelector('ha-card') as HTMLElement;
        const layout = card.querySelector('.large-layout') as HTMLElement;
        const nameEl = card.querySelector('.title') as HTMLElement;
        const timeEl = card.querySelector('.time-value') as HTMLElement;
        const footerEl = card.querySelector('.footer') as HTMLElement;
        const leftCol = card.querySelector('.large-left') as HTMLElement;
        const ringEl = (card.querySelector('.large-wavy-ring') ||
          card.querySelector('m3e-circular-progress')) as HTMLElement;
        const wavyPath = card.querySelector('path.ring-progress-wavy[data-active="1"]') as SVGPathElement | null;
        const dynIcon = card.querySelector('m3e-dynamic-icon') as (HTMLElement & { level?: number }) | null;

        const cardR = card.getBoundingClientRect();
        const layoutR = layout.getBoundingClientRect();
        const leftR = leftCol.getBoundingClientRect();
        const ringR = ringEl.getBoundingClientRect();

        return {
          title: (nameEl.textContent || '').trim(),
          timeText: (timeEl.textContent || '').trim(),
          footerText: (footerEl.textContent || '').trim(),
          cardW: Math.round(cardR.width),
          topGap: Math.round(layoutR.top - cardR.top),
          bottomGap: Math.round(cardR.bottom - layoutR.bottom),
          hasWavyActive: Boolean(wavyPath),
          hasDynIcon: Boolean(dynIcon),
          dynIconLevel: dynIcon?.level ?? -1,
          nameScrollW: Math.round(nameEl.scrollWidth),
          nameClientW: Math.round(nameEl.clientWidth),
          timeScrollW: Math.round(timeEl.scrollWidth),
          timeClientW: Math.round(timeEl.clientWidth),
          footerScrollW: Math.round(footerEl.scrollWidth),
          footerClientW: Math.round(footerEl.clientWidth),
          leftRight: Math.round(leftR.right),
          ringLeft: Math.round(ringR.left),
          ringW: Math.round(ringR.width),
          ringH: Math.round(ringR.height),
        };
      });

      const singleHostW = Math.round(singleWrap.getBoundingClientRect().width);
      const singleCardW = Math.round(singleCard.shadowRoot!.querySelector('ha-card')!.getBoundingClientRect().width);

      return { items, singleHostW, singleCardW };
    });

    console.log(`[TimerLayout ${vp.name}]`, JSON.stringify(metrics));

    expect(metrics.items.length).toBe(4);
    for (const item of metrics.items) {
      // Zero clipping on countdown and Ends HH:MM
      expect(item.timeScrollW, `countdown clipped on "${item.title}" (${item.timeText})`).toBeLessThanOrEqual(
        item.timeClientW + 1,
      );
      expect(item.footerScrollW, `footer clipped on "${item.title}" (${item.footerText})`).toBeLessThanOrEqual(
        item.footerClientW + 1,
      );
      // Zero horizontal overlap with <m3e-circular-progress>
      expect(item.leftRight, `left column overlaps ring on "${item.title}"`).toBeLessThanOrEqual(item.ringLeft - 4);
      // 1:1 circular progress integrity
      expect(Math.abs(item.ringW - item.ringH), `ring not 1:1 on "${item.title}"`).toBeLessThanOrEqual(1);
      // Wavy active in Large mode
      expect(item.hasWavyActive, `wavy ring missing in Large mode on "${item.title}"`).toBe(true);
      // Dynamic timer icon mounted with live progress level
      expect(item.hasDynIcon, `m3e-dynamic-icon missing on "${item.title}"`).toBe(true);
      expect(item.dynIconLevel, `m3e-dynamic-icon level not live on "${item.title}"`).toBeGreaterThan(0);
      expect(item.dynIconLevel, `m3e-dynamic-icon level stuck at 1 on "${item.title}"`).toBeLessThan(1);
      // Symmetrical vertical padding/distribution
      expect(Math.abs(item.topGap - item.bottomGap), `asymmetric vertical gap on "${item.title}" (${item.topGap} vs ${item.bottomGap})`).toBeLessThanOrEqual(4);
      // Respects ergonomic max-width
      expect(item.cardW, `card exceeds maxWidth on "${item.title}"`).toBeLessThanOrEqual(vp.maxAllowedW);
    }

    // Zero clipping on normal names ("Echo Dot" & "Forno ventilato")
    const echo1 = metrics.items[0];
    const echo2 = metrics.items[1];
    const forno = metrics.items[2];
    const lavatrice = metrics.items[3];
    expect(echo1.nameScrollW).toBeLessThanOrEqual(echo1.nameClientW + 1);
    expect(echo2.nameScrollW).toBeLessThanOrEqual(echo2.nameClientW + 1);
    expect(forno.nameScrollW).toBeLessThanOrEqual(forno.nameClientW + 1);

    // True dynamic width: H:MM:SS + Forno ventilato > MM:SS + Echo Dot
    expect(forno.cardW).toBeGreaterThan(echo1.cardW);
    expect(lavatrice.cardW).toBeGreaterThanOrEqual(forno.cardW);

    // Single-card mode adapts cleanly without horizontal overflow
    expect(metrics.singleCardW).toBeLessThanOrEqual(metrics.singleHostW + 1);
  });
}
