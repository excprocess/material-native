import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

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
        --md-sys-color-primary-container: #0842a0;
        --md-sys-color-on-primary-container: #d3e3fd;
        --md-sys-color-secondary-container: #334b4f;
        --md-sys-color-on-secondary-container: #cce8ec;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343b;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline-variant: #44474e;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --primary-background-color: #131316;
        --card-background-color: #1b1b1f;
        --primary-text-color: #e3e2e6;
        --secondary-text-color: #c4c6d0;
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 24px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
      h1 { margin: 0 0 6px; font-size: 20px; font-weight: 600; }
      p.sub { margin: 0 0 20px; font-size: 13px; color: #c4c6d0; }
      .section-title {
        margin: 18px 0 10px;
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: #a8c7fa;
      }
      .row3 {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
      }
      .row2 {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
      }
      .cell {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .cell-label {
        font-size: 11px;
        color: #c4c6d0;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-light-card.ts';
      import '/src/cards/m3e-light-group-card.ts';
      import '/src/cards/m3e-timer-card.ts';
      import '/src/cards/m3e-thermostat-card.ts';
      import '/src/cards/m3e-status-card.ts';
      import '/src/components/m3e-media-popup.ts';
      import '/src/components/m3e-dynamic-icon.ts';
      import '/src/components/m3e-slider.ts';
      if (!customElements.get('ha-icon')) {
        class MockHaIcon extends HTMLElement {
          set icon(v) { this.setAttribute('icon', String(v || '')); }
          get icon() { return this.getAttribute('icon') || ''; }
        }
        customElements.define('ha-icon', MockHaIcon);
      }
      window.__DIC_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-dic',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-dic-sandbox',
        configureServer(server) {
          server.middlewares.use('/__dic_test__', (_req, res) => {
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

test('Dynamic icons in volume, light, cover, timer, and thermostat components + visual verification PNG', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 980, height: 1120 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.goto(`${baseUrl}/__dic_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __DIC_READY__?: boolean }).__DIC_READY__ === true,
  );

  const metrics = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const now = Date.now();
    const finishesAt = new Date(now + 13 * 60_000).toISOString();

    const hass: any = {
      language: 'en',
      themes: { darkMode: true },
      callService: async () => {},
      states: {
        'light.desk_0': {
          entity_id: 'light.desk_0',
          state: 'off',
          attributes: { friendly_name: 'Desk 0%', supported_color_modes: ['brightness'] },
        },
        'light.desk_50': {
          entity_id: 'light.desk_50',
          state: 'on',
          attributes: {
            friendly_name: 'Desk 50% (Amber)',
            brightness: 128,
            rgb_color: [255, 196, 108],
            supported_color_modes: ['rgb'],
          },
        },
        'light.desk_100': {
          entity_id: 'light.desk_100',
          state: 'on',
          attributes: {
            friendly_name: 'Desk 100% (RGB)',
            brightness: 255,
            rgb_color: [186, 148, 255],
            supported_color_modes: ['rgb'],
          },
        },
        'light.group_0': {
          entity_id: 'light.group_0',
          state: 'off',
          attributes: { friendly_name: 'Living Group 0%', entity_id: ['light.desk_0'] },
        },
        'light.group_50': {
          entity_id: 'light.group_50',
          state: 'on',
          attributes: {
            friendly_name: 'Living Group 50%',
            brightness: 128,
            rgb_color: [255, 196, 108],
            entity_id: ['light.desk_50'],
          },
        },
        'light.group_100': {
          entity_id: 'light.group_100',
          state: 'on',
          attributes: {
            friendly_name: 'Living Group 100%',
            brightness: 255,
            rgb_color: [186, 148, 255],
            entity_id: ['light.desk_100'],
          },
        },
        'cover.living_100': {
          entity_id: 'cover.living_100',
          state: 'open',
          attributes: { friendly_name: 'Blinds Open (100%)', current_position: 100 },
        },
        'cover.living_50': {
          entity_id: 'cover.living_50',
          state: 'open',
          attributes: { friendly_name: 'Blinds Half (50%)', current_position: 50 },
        },
        'cover.living_0': {
          entity_id: 'cover.living_0',
          state: 'closed',
          attributes: { friendly_name: 'Blinds Closed (0%)', current_position: 0 },
        },
        'timer.pasta': {
          entity_id: 'timer.pasta',
          state: 'active',
          attributes: {
            friendly_name: 'Pasta Timer',
            duration: '0:20:00',
            remaining: '0:13:00',
            finishes_at: finishesAt,
          },
        },
        'climate.living_idle': {
          entity_id: 'climate.living_idle',
          state: 'heat',
          attributes: {
            friendly_name: 'Living (Idle)',
            hvac_action: 'idle',
            current_temperature: 21.5,
            temperature: 21.0,
            min_temp: 10,
            max_temp: 30,
          },
        },
        'climate.living_heat': {
          entity_id: 'climate.living_heat',
          state: 'heat',
          attributes: {
            friendly_name: 'Living (Heating)',
            hvac_action: 'heating',
            current_temperature: 19.0,
            temperature: 22.5,
            min_temp: 10,
            max_temp: 30,
          },
        },
        'media_player.speaker_0': {
          entity_id: 'media_player.speaker_0',
          state: 'playing',
          attributes: { friendly_name: 'Speaker 0%', volume_level: 0, is_volume_muted: true, supported_features: 4 | 8 },
        },
        'media_player.speaker_40': {
          entity_id: 'media_player.speaker_40',
          state: 'playing',
          attributes: { friendly_name: 'Speaker 40%', volume_level: 0.4, is_volume_muted: false, supported_features: 4 | 8 },
        },
        'media_player.speaker_90': {
          entity_id: 'media_player.speaker_90',
          state: 'playing',
          attributes: { friendly_name: 'Speaker 90%', volume_level: 0.9, is_volume_muted: false, supported_features: 4 | 8 },
        },
      },
    };

    const heading = document.createElement('h1');
    heading.textContent = 'M3E Dynamic Icons — Interactive Components Verification';
    const sub = document.createElement('p');
    sub.className = 'sub';
    sub.textContent = 'Volume (0/40/90%), Single Light & Group (0/50/100% Amber/RGB), Cover (inverted), Timer Countdown, Thermostat (Idle + Heating)';
    mount.append(heading, sub);

    const addSection = (title: string, colsClass: 'row3' | 'row2') => {
      const h = document.createElement('div');
      h.className = 'section-title';
      h.textContent = title;
      const g = document.createElement('div');
      g.className = colsClass;
      mount.append(h, g);
      return g;
    };

    // 1. Volume sliders (0% muted / 40% / 90%) via m3e-slider + m3e-dynamic-icon & live media-popup drag check
    const volRow = addSection('1. Volume Sliders (0% Muted / 40% / 90%)', 'row3');
    for (const [label, pct, muted] of [
      ['Muted / 0%', 0, true],
      ['40% Volume', 40, false],
      ['90% Volume', 90, false],
    ] as const) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const lbl = document.createElement('div');
      lbl.className = 'cell-label';
      lbl.textContent = label;
      const sl = document.createElement('m3e-slider') as any;
      sl.variant = 'pill';
      sl.min = 0;
      sl.max = 100;
      sl.value = pct;
      sl.valueLabel = muted ? 'Muted' : `${pct}%`;
      const di = document.createElement('m3e-dynamic-icon') as any;
      di.slot = 'leading';
      di.icon = 'speaker';
      di.level = muted ? 0 : pct / 100;
      di.size = 22;
      di.style.color = muted ? '#ffb4ab' : 'inherit';
      sl.appendChild(di);
      cell.append(lbl, sl);
      volRow.appendChild(cell);
    }

    // Verify live drag inside real <m3e-media-popup>
    const mp = document.createElement('m3e-media-popup') as any;
    mp.hass = hass;
    mp.entityId = 'media_player.speaker_40';
    mp.players = ['media_player.speaker_40', 'media_player.speaker_90'];
    document.body.appendChild(mp);
    await mp.updateComplete;
    mp.open();
    await mp.updateComplete;
    await new Promise((r) => setTimeout(r, 250));
    const mpSlider = mp.shadowRoot?.querySelector('m3e-slider.gh-vol-pill') as any;
    const mpVolIcon = mp.shadowRoot?.querySelector('.gh-vol-mute-btn m3e-dynamic-icon') as any;
    const mpLvlInit = mpVolIcon?.getAttribute('data-fill-level');
    mpSlider?.dispatchEvent(new CustomEvent('m3e-slider-input', { detail: { value: 85 } }));
    await mp.updateComplete;
    await mpVolIcon?.updateComplete;
    const mpLvlDrag85 = mpVolIcon?.getAttribute('data-fill-level');
    mpSlider?.dispatchEvent(new CustomEvent('m3e-slider-input', { detail: { value: 0 } }));
    await mp.updateComplete;
    await mpVolIcon?.updateComplete;
    const mpLvlDrag0 = mpVolIcon?.getAttribute('data-fill-level');
    mp.remove();

    // 2. Single Light Sliders (0% / 50% Amber / 100% RGB)
    const lightRow = addSection('2. Single Light Sliders (0% / 50% Amber / 100% RGB)', 'row3');
    const lightCards: any[] = [];
    for (const eid of ['light.desk_0', 'light.desk_50', 'light.desk_100']) {
      const c = document.createElement('m3e-light-card') as any;
      c.setConfig({ type: 'custom:m3e-light-card', entity: eid });
      c.hass = hass;
      lightRow.appendChild(c);
      lightCards.push(c);
    }

    // Custom icon override check (must keep <ha-icon>)
    const customLight = document.createElement('m3e-light-card') as any;
    customLight.setConfig({ type: 'custom:m3e-light-card', entity: 'light.desk_50', icon: 'mdi:desk-lamp' });
    customLight.hass = hass;
    document.body.appendChild(customLight);
    await customLight.updateComplete;
    const customLightUsesHaIcon = Boolean(customLight.shadowRoot?.querySelector('.bulb-icon ha-icon'));
    const customLightHasDyn = Boolean(customLight.shadowRoot?.querySelector('.bulb-icon m3e-dynamic-icon'));
    customLight.remove();

    // 3. Light Group Sliders (0% / 50% / 100%)
    const grpRow = addSection('3. Light Group Sliders (0% / 50% / 100%)', 'row3');
    const grpCards: any[] = [];
    for (const eid of ['light.group_0', 'light.group_50', 'light.group_100']) {
      const c = document.createElement('m3e-light-group-card') as any;
      c.setConfig({ type: 'custom:m3e-light-group-card', entity: eid });
      c.hass = hass;
      grpRow.appendChild(c);
      grpCards.push(c);
    }

    // 4. Cover Sliders (Inverted: 100% Open -> 0, 50% -> 0.5, 0% Closed -> 1)
    const covRow = addSection('4. Cover Sliders (Inverted HA Semantics: Open=0, Half=0.5, Closed=1)', 'row3');
    const covCards: any[] = [];
    for (const eid of ['cover.living_100', 'cover.living_50', 'cover.living_0']) {
      const c = document.createElement('m3e-light-card') as any;
      c.setConfig({ type: 'custom:m3e-light-card', entity: eid });
      c.hass = hass;
      covRow.appendChild(c);
      covCards.push(c);
    }

    // 5. Timer Countdown + Thermostat (Idle Thermometer + Heating Flame)
    const ttRow = addSection('5. Timer Countdown & Thermostat (Idle Thermometer / Active Heating Flame)', 'row3');
    const timerCard = document.createElement('m3e-timer-card') as any;
    timerCard.setConfig({ type: 'custom:m3e-timer-card', entities: ['timer.pasta'] });
    timerCard.hass = hass;
    const thermoIdle = document.createElement('m3e-thermostat-card') as any;
    thermoIdle.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.living_idle' });
    thermoIdle.hass = hass;
    const thermoHeat = document.createElement('m3e-thermostat-card') as any;
    thermoHeat.setConfig({ type: 'custom:m3e-thermostat-card', entity: 'climate.living_heat' });
    thermoHeat.hass = hass;
    ttRow.append(timerCard, thermoIdle, thermoHeat);

    await Promise.all([
      ...lightCards.map((c) => c.updateComplete),
      ...grpCards.map((c) => c.updateComplete),
      ...covCards.map((c) => c.updateComplete),
      timerCard.updateComplete,
      thermoIdle.updateComplete,
      thermoHeat.updateComplete,
    ]);
    await new Promise((r) => setTimeout(r, 250));

    const light50Dyn = lightCards[1].shadowRoot?.querySelector('.bulb-icon m3e-dynamic-icon') as any;
    const light50Rect = light50Dyn?.getBoundingClientRect();
    const grp50Dyn = grpCards[1].shadowRoot?.querySelector('.group-icon m3e-dynamic-icon') as any;
    const covOpenDyn = covCards[0].shadowRoot?.querySelector('.bulb-icon m3e-dynamic-icon') as any;
    const covClosedDyn = covCards[2].shadowRoot?.querySelector('.bulb-icon m3e-dynamic-icon') as any;
    const timerDyn = timerCard.shadowRoot?.querySelector('.leading-icon') as any;
    const thermoIdleDyn = thermoIdle.shadowRoot?.querySelector('.header-icon m3e-dynamic-icon') as any;
    const thermoHeatDyn = thermoHeat.shadowRoot?.querySelector('.header-icon m3e-dynamic-icon') as any;

    return {
      mpLvlInit,
      mpLvlDrag85,
      mpLvlDrag0,
      light50Icon: light50Dyn?.getAttribute('data-dynamic-icon'),
      light50Level: light50Dyn?.getAttribute('data-fill-level'),
      light50SizeW: Math.round(light50Rect?.width ?? 0),
      customLightUsesHaIcon,
      customLightHasDyn,
      grp50Icon: grp50Dyn?.getAttribute('data-dynamic-icon'),
      grp50Level: grp50Dyn?.getAttribute('data-fill-level'),
      covOpenLevel: covOpenDyn?.getAttribute('data-fill-level'),
      covClosedLevel: covClosedDyn?.getAttribute('data-fill-level'),
      timerTag: timerDyn?.tagName?.toLowerCase(),
      timerIcon: timerDyn?.getAttribute('data-dynamic-icon'),
      timerLevel: Number(timerDyn?.getAttribute('data-fill-level') ?? -1),
      thermoIdleIcon: thermoIdleDyn?.getAttribute('data-dynamic-icon'),
      thermoIdleLevel: Number(thermoIdleDyn?.getAttribute('data-fill-level') ?? -1),
      thermoHeatIcon: thermoHeatDyn?.getAttribute('data-dynamic-icon'),
      thermoHeatLevel: Number(thermoHeatDyn?.getAttribute('data-fill-level') ?? -1),
    };
  });

  const artifactsDir = path.resolve(process.cwd(), 'tests', 'artifacts');
  fs.mkdirSync(artifactsDir, { recursive: true });
  const outPath = path.join(artifactsDir, 'dynamic-icons-in-components.png');
  await page.screenshot({ path: outPath, fullPage: true });
  await context.close();

  // Volume live drag
  expect(metrics.mpLvlInit).toBe('0.40');
  expect(metrics.mpLvlDrag85).toBe('0.85');
  expect(metrics.mpLvlDrag0).toBe('0.00');

  // Light & Group + custom icon override
  expect(metrics.light50Icon).toBe('lightbulb');
  expect(Number(metrics.light50Level)).toBeCloseTo(0.5, 1);
  expect(metrics.light50SizeW).toBe(24);
  expect(metrics.customLightUsesHaIcon).toBe(true);
  expect(metrics.customLightHasDyn).toBe(false);
  expect(metrics.grp50Icon).toBe('light_group');
  expect(Number(metrics.grp50Level)).toBeCloseTo(0.5, 1);

  // Cover inverted semantics
  expect(metrics.covOpenLevel).toBe('0.00');
  expect(metrics.covClosedLevel).toBe('1.00');

  // Timer countdown
  expect(metrics.timerTag).toBe('m3e-dynamic-icon');
  expect(metrics.timerIcon).toBe('timer');
  expect(metrics.timerLevel).toBeGreaterThan(0.5);
  expect(metrics.timerLevel).toBeLessThan(0.8);

  // Thermostat idle thermometer + heating flame
  expect(metrics.thermoIdleIcon).toBe('thermometer');
  expect(metrics.thermoIdleLevel).toBeGreaterThan(0.4);
  expect(metrics.thermoHeatIcon).toBe('flame');
  expect(metrics.thermoHeatLevel).toBeGreaterThan(0.7);

  expect(fs.existsSync(outPath)).toBe(true);
  expect(pageErrors).toEqual([]);
});
