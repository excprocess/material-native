import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';
import fs from 'node:fs';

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
        --md-sys-color-tertiary: #d7bafa;
        --md-sys-color-on-tertiary: #3b255a;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-on-error: #690005;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      .light-theme {
        --md-sys-color-primary: #3b5ba9;
        --md-sys-color-on-primary: #ffffff;
        --md-sys-color-primary-container: #dae2ff;
        --md-sys-color-on-primary-container: #001848;
        --md-sys-color-secondary-container: #dce2f9;
        --md-sys-color-on-secondary-container: #151b2c;
        --md-sys-color-tertiary: #715573;
        --md-sys-color-on-tertiary: #ffffff;
        --md-sys-color-error: #ba1a1a;
        --md-sys-color-on-error: #ffffff;
        --md-sys-color-surface: #faf8ff;
        --md-sys-color-surface-container: #ededf4;
        --md-sys-color-surface-container-low: #f3f3fa;
        --md-sys-color-surface-container-high: #e7e7ee;
        --md-sys-color-surface-container-highest: #e1e2e9;
        --md-sys-color-on-surface: #1a1b20;
        --md-sys-color-on-surface-variant: #44464f;
      }
      html, body {
        margin: 0;
        padding: 16px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
      .showcase-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 20px;
        max-width: 1120px;
        margin: 0 auto;
      }
      .theme-panel {
        background: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
        border-radius: 28px;
        padding: 24px;
        display: flex;
        flex-direction: column;
        gap: 24px;
      }
      .panel-title {
        font-size: 16px;
        font-weight: 600;
        margin: 0;
      }
      .sub-title {
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        color: var(--md-sys-color-on-surface-variant);
        margin: 0 0 10px 0;
      }
      .variants-row {
        display: flex;
        align-items: center;
        gap: 28px;
        padding: 12px 16px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container);
      }
      .demo-icon-box {
        width: 24px;
        height: 24px;
        border-radius: 8px;
        background: color-mix(in srgb, var(--md-sys-color-on-surface) 14%, transparent);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .demo-avatar {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: var(--md-sys-color-primary-container);
        color: var(--md-sys-color-on-primary-container);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 600;
      }
      .card-box {
        background: var(--md-sys-color-surface-container-low);
        border-radius: 20px;
        padding: 12px 16px;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      // Minimal ha-icon stub for standalone Playwright rendering
      if (!customElements.get('ha-icon')) {
        const PATHS = {
          'mdi:home': 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
          'mdi:briefcase': 'M10 4h4a2 2 0 0 1 2 2v2h4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h4V6a2 2 0 0 1 2-2Zm0 4h4V6h-4v2Z',
          'mdi:map-marker-off-outline': 'M12 2a7 7 0 0 1 7 7c0 5.25-7 13-7 13S5 14.25 5 9a7 7 0 0 1 7-7Z',
          'mdi:bell': 'M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2Zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4a1.5 1.5 0 0 0-3 0v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2Z',
        };
        class HaIconStub extends HTMLElement {
          static get observedAttributes() { return ['icon']; }
          set icon(v) { this._icon = v; this.setAttribute('icon', v || ''); this._draw(); }
          get icon() { return this._icon || this.getAttribute('icon') || ''; }
          connectedCallback() { this._draw(); }
          attributeChangedCallback() { this._draw(); }
          _draw() {
            if (!this.isConnected) return;
            const d = PATHS[this.icon] || 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z';
            this.innerHTML = '<svg viewBox="0 0 24 24" style="width:100%;height:100%;display:block;fill:currentColor"><path d="' + d + '"/></svg>';
          }
        }
        customElements.define('ha-icon', HaIconStub);
      }

      import '/src/components/m3e-badge.ts';
      import '/src/cards/m3e-people-card.ts';
      import '/src/cards/m3e-glance-card.ts';
      import '/src/editors/m3e-people-card-editor.ts';
      import '/src/editors/m3e-glance-card-editor.ts';
      window.__BADGE_READY__ = true;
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
        name: 'badge-sandbox',
        configureServer(server) {
          server.middlewares.use('/badge-sandbox.html', (_req, res) => {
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

test('m3e-badge: exact M3 geometry (dot 6x6, 1-char 16x16, multi-char pill, icon 16/18px with cutout)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/badge-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __BADGE_READY__?: boolean }).__BADGE_READY__));

  await page.evaluate(() => {
    document.getElementById('mount')!.innerHTML = `
      <div style="display:flex;gap:32px;padding:24px;">
        <m3e-badge id="b-dot" variant="dot" anchor="icon" tone="error" visible><span class="demo-icon-box"></span></m3e-badge>
        <m3e-badge id="b-one" variant="text" anchor="icon" tone="error" text="3" visible><span class="demo-icon-box"></span></m3e-badge>
        <m3e-badge id="b-multi" variant="text" anchor="icon" tone="error" text="999+" visible><span class="demo-icon-box"></span></m3e-badge>
        <m3e-badge id="b-icon" variant="icon" anchor="icon" tone="primary" icon="mdi:home" visible><span class="demo-icon-box"></span></m3e-badge>
        <m3e-badge id="b-avatar" variant="icon" anchor="avatar" tone="primary" icon="mdi:home" cutout visible><span class="demo-avatar">M</span></m3e-badge>
      </div>
    `;
  });
  await page.waitForTimeout(280);

  const m = await page.evaluate(() => {
    const measure = (id: string) => {
      const pill = document.getElementById(id)!.shadowRoot!.querySelector('.badge-pill') as HTMLElement;
      const r = pill.getBoundingClientRect();
      const cs = getComputedStyle(pill);
      return {
        w: Math.round(r.width),
        h: Math.round(r.height),
        padL: cs.paddingLeft,
        padR: cs.paddingRight,
        radius: parseFloat(cs.borderTopLeftRadius),
        boxShadow: cs.boxShadow,
      };
    };
    return {
      dot: measure('b-dot'),
      one: measure('b-one'),
      multi: measure('b-multi'),
      icon: measure('b-icon'),
      avatar: measure('b-avatar'),
    };
  });

  expect(m.dot.w).toBe(6);
  expect(m.dot.h).toBe(6);
  expect(m.one.w).toBe(16);
  expect(m.one.h).toBe(16);
  expect(m.one.radius).toBeGreaterThanOrEqual(8);
  expect(m.multi.h).toBe(16);
  expect(m.multi.w).toBeGreaterThan(16);
  expect(m.multi.padL).toBe('4px');
  expect(m.multi.padR).toBe('4px');
  expect(m.icon.w).toBe(16);
  expect(m.icon.h).toBe(16);
  expect(m.avatar.w).toBe(18);
  expect(m.avatar.h).toBe(18);
  expect(m.avatar.boxShadow).not.toBe('none');
});

test('People Glance (zone_icon, conditional dot, multi-rule) & At a Glance Strip (attribute, template unsubscribe, zero clipping) + shared editor', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/badge-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __BADGE_READY__?: boolean }).__BADGE_READY__));

  // 1. People Glance: zone_icon + secondary-entity dot + multi-rule
  const peopleRes = await page.evaluate(async () => {
    const card = document.createElement('m3e-people-card') as HTMLElement & {
      hass: Record<string, unknown>;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    const makeHass = (
      marcoState: string,
      battState: string,
      elenaVal: string,
    ) => ({
      language: 'it',
      themes: { darkMode: true },
      states: {
        'zone.home': { entity_id: 'zone.home', state: 'zoning', attributes: { friendly_name: 'Casa', icon: 'mdi:home' } },
        'zone.ufficio': { entity_id: 'zone.ufficio', state: 'zoning', attributes: { friendly_name: 'Ufficio', icon: 'mdi:briefcase' } },
        'person.marco': { entity_id: 'person.marco', state: marcoState, attributes: { friendly_name: 'Marco' } },
        'person.giulia': { entity_id: 'person.giulia', state: 'home', attributes: { friendly_name: 'Giulia' } },
        'person.elena': { entity_id: 'person.elena', state: 'home', attributes: { friendly_name: 'Elena' } },
        'sensor.giulia_battery': { entity_id: 'sensor.giulia_battery', state: battState, attributes: {} },
        'sensor.elena_alert': { entity_id: 'sensor.elena_alert', state: elenaVal, attributes: {} },
      },
    });

    card.setConfig({
      type: 'custom:m3e-people-card',
      badge: { mode: 'zone_icon', show_when_away: false },
      items: [
        { entity: 'person.marco' },
        {
          entity: 'person.giulia',
          badge: {
            mode: 'dot',
            tone: 'error',
            condition: { entity: 'sensor.giulia_battery', operator: 'below', value: 20 },
          },
        },
        {
          entity: 'person.elena',
          badge: {
            mode: 'dot',
            rules: [
              { condition: { entity: 'sensor.elena_alert', operator: 'equals', value: 'critical' }, tone: 'error', variant: 'dot' },
              { condition: { entity: 'sensor.elena_alert', operator: 'equals', value: 'warn' }, tone: 'warning', variant: 'dot' },
            ],
          },
        },
      ],
    });
    card.hass = makeHass('home', '45', 'warn');
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    const readBadges = () =>
      Array.from(card.shadowRoot!.querySelectorAll('m3e-badge')).map((b) => ({
        visible: (b as HTMLElement & { visible: boolean }).visible,
        variant: (b as HTMLElement & { variant: string }).variant,
        icon: (b as HTMLElement & { icon: string }).icon,
        tone: (b as HTMLElement & { tone: string }).tone,
      }));

    const snap1 = readBadges();

    // Move Marco to Ufficio, drop Giulia battery to 15, escalate Elena to critical
    card.hass = makeHass('Ufficio', '15', 'critical');
    await card.updateComplete;
    const snap2 = readBadges();

    // Move Marco to not_home with show_when_away: false -> hidden
    card.hass = makeHass('not_home', '15', 'critical');
    await card.updateComplete;
    const snap3 = readBadges();

    return { snap1, snap2, snap3 };
  });

  expect(peopleRes.snap1[0]).toMatchObject({ visible: true, variant: 'icon', icon: 'mdi:home' });
  expect(peopleRes.snap1[1].visible).toBe(false);
  expect(peopleRes.snap1[2]).toMatchObject({ visible: true, tone: 'warning' });

  expect(peopleRes.snap2[0]).toMatchObject({ visible: true, variant: 'icon', icon: 'mdi:briefcase' });
  expect(peopleRes.snap2[1]).toMatchObject({ visible: true, variant: 'dot', tone: 'error' });
  expect(peopleRes.snap2[2]).toMatchObject({ visible: true, tone: 'error' });

  expect(peopleRes.snap3[0].visible).toBe(false);

  // 2. At a Glance Strip: attribute max_count + template subscription + unsubscribe + zero vertical clipping
  const glanceRes = await page.evaluate(async () => {
    let tplCallback: ((m: { result: unknown }) => void) | null = null;
    let unsubCount = 0;

    const card = document.createElement('m3e-glance-card') as HTMLElement & {
      hass: Record<string, unknown>;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    const makeHass = (countVal: string) => ({
      language: 'it',
      themes: { darkMode: true },
      connection: {
        subscribeMessage: (cb: (m: { result: unknown }) => void, msg: { type: string }) => {
          if (msg.type === 'render_template') tplCallback = cb;
          return Promise.resolve(() => {
            unsubCount += 1;
          });
        },
      },
      states: {
        'sensor.alerts': { entity_id: 'sensor.alerts', state: countVal, attributes: { friendly_name: 'Avvisi' } },
        'sensor.lights': { entity_id: 'sensor.lights', state: 'on', attributes: { friendly_name: 'Luci' } },
      },
    });

    card.setConfig({
      type: 'custom:m3e-glance-card',
      transparent: true,
      items: [
        {
          entity: 'sensor.alerts',
          badge: {
            mode: 'attribute',
            tone: 'error',
            max_count: 999,
            condition: { operator: 'above', value: 0 },
          },
        },
        {
          entity: 'sensor.lights',
          badge: {
            mode: 'template',
            tone: 'primary',
            template: "{{ states('sensor.lights_on') }}",
          },
        },
      ],
    });
    card.hass = makeHass('0');
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;
    const atZero = (card.shadowRoot!.querySelectorAll('m3e-badge')[0] as HTMLElement & { visible: boolean }).visible;

    card.hass = makeHass('3');
    await card.updateComplete;
    const atThree = (card.shadowRoot!.querySelectorAll('m3e-badge')[0] as HTMLElement & { text: string }).text;

    card.hass = makeHass('1200');
    await card.updateComplete;
    const atBig = (card.shadowRoot!.querySelectorAll('m3e-badge')[0] as HTMLElement & { text: string }).text;

    // Push live template value
    tplCallback?.({ result: '4' });
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 250));
    const tplBadge = card.shadowRoot!.querySelectorAll('m3e-badge')[1] as HTMLElement & {
      visible: boolean;
      text: string;
    };
    const tplText = tplBadge.text;

    // Zero vertical clipping check
    const stripRect = card.shadowRoot!.querySelector('.glance-strip')!.getBoundingClientRect();
    const pillRect = tplBadge.shadowRoot!.querySelector('.badge-pill')!.getBoundingClientRect();

    // Disconnect card -> must invoke unsubscribe (zero leak!)
    card.remove();
    await new Promise((r) => setTimeout(r, 30));

    return {
      atZero,
      atThree,
      atBig,
      tplText,
      notClippedTop: pillRect.top >= stripRect.top - 0.5,
      notClippedBottom: pillRect.bottom <= stripRect.bottom + 0.5,
      unsubCount,
    };
  });

  expect(glanceRes.atZero).toBe(false);
  expect(glanceRes.atThree).toBe('3');
  expect(glanceRes.atBig).toBe('999+');
  expect(glanceRes.tplText).toBe('4');
  expect(glanceRes.notClippedTop).toBe(true);
  expect(glanceRes.notClippedBottom).toBe(true);
  expect(glanceRes.unsubCount).toBe(1);

  // 3. Shared editor <m3e-badge-config-editor> in both editors with context-filtered modes
  const edRes = await page.evaluate(async () => {
    const pEd = document.createElement('m3e-people-card-editor') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    pEd.hass = { language: 'it', states: {} };
    pEd.setConfig({ type: 'custom:m3e-people-card', items: [{ entity: 'person.marco' }] });
    document.getElementById('mount')!.appendChild(pEd);
    await pEd.updateComplete;
    const pBadgeEd = pEd.shadowRoot!.querySelector('m3e-badge-config-editor') as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await pBadgeEd.updateComplete;
    const pForm = pBadgeEd.shadowRoot!.querySelector('ha-form[data-badge-form="main"]') as HTMLElement & {
      schema?: Array<{ name?: string; selector?: { select?: { options?: Array<{ value: string }> } } }>;
    };
    const pModes = (pForm?.schema?.find((s) => s.name === 'mode')?.selector?.select?.options ?? []).map(
      (o) => o.value,
    );
    const pRawSelects = pBadgeEd.shadowRoot!.querySelectorAll('select, input, textarea').length;

    const gEd = document.createElement('m3e-glance-card-editor') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    gEd.hass = { language: 'it', states: {} };
    gEd.setConfig({ type: 'custom:m3e-glance-card', items: [{ entity: 'sensor.alerts' }] });
    document.getElementById('mount')!.appendChild(gEd);
    await gEd.updateComplete;
    const gBadgeEd = gEd.shadowRoot!.querySelector('m3e-badge-config-editor') as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await gBadgeEd.updateComplete;
    const gForm = gBadgeEd.shadowRoot!.querySelector('ha-form[data-badge-form="main"]') as HTMLElement & {
      schema?: Array<{ name?: string; selector?: { select?: { options?: Array<{ value: string }> } } }>;
    };
    const gModes = (gForm?.schema?.find((s) => s.name === 'mode')?.selector?.select?.options ?? []).map(
      (o) => o.value,
    );
    const gRawSelects = gBadgeEd.shadowRoot!.querySelectorAll('select, input, textarea').length;

    return { pModes, gModes, pRawSelects, gRawSelects };
  });

  expect(edRes.pModes).toContain('zone_icon');
  expect(edRes.gModes).not.toContain('zone_icon');
  expect(edRes.gModes).toContain('template');
  expect(edRes.pRawSelects).toBe(0);
  expect(edRes.gRawSelects).toBe(0);
  expect(errors).toEqual([]);
});

test('Generate visual verification screenshot tests/artifacts/m3e-badge-primitives.png', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1160, height: 760 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(`${baseUrl}/badge-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __BADGE_READY__?: boolean }).__BADGE_READY__));

  await page.evaluate(async () => {
    const buildColumn = (themeClass: string, title: string, prefix: string) => `
      <section class="theme-panel ${themeClass}">
        <h2 class="panel-title">${title}</h2>

        <div>
          <p class="sub-title">Primitive &lt;m3e-badge&gt; Variants</p>
          <div class="variants-row">
            <m3e-badge variant="dot" anchor="icon" tone="error" visible><span class="demo-icon-box"></span></m3e-badge>
            <m3e-badge variant="text" anchor="icon" tone="error" text="1" visible><span class="demo-icon-box"></span></m3e-badge>
            <m3e-badge variant="text" anchor="icon" tone="error" text="32" visible><span class="demo-icon-box"></span></m3e-badge>
            <m3e-badge variant="text" anchor="icon" tone="error" text="999+" visible><span class="demo-icon-box"></span></m3e-badge>
            <m3e-badge variant="icon" anchor="icon" tone="primary" icon="mdi:home" visible><span class="demo-icon-box"></span></m3e-badge>
            <m3e-badge variant="icon" anchor="avatar" tone="tertiary" icon="mdi:briefcase" cutout visible><span class="demo-avatar">M</span></m3e-badge>
          </div>
        </div>

        <div>
          <p class="sub-title">People Glance · Zone Icons &amp; Conditional Dot</p>
          <div class="card-box" id="${prefix}-people-slot"></div>
        </div>

        <div>
          <p class="sub-title">At a Glance Strip · Template, Attribute &amp; Dot</p>
          <div class="card-box" id="${prefix}-glance-slot"></div>
        </div>
      </section>
    `;

    document.getElementById('mount')!.innerHTML = `
      <div class="showcase-grid">
        ${buildColumn('', 'M3 Badges · Dark Theme', 'dark')}
        ${buildColumn('light-theme', 'M3 Badges · Light Theme', 'light')}
      </div>
    `;

    const mountPair = async (prefix: string, darkMode: boolean) => {
      const hass = {
        language: 'it',
        themes: { darkMode },
        connection: {
          subscribeMessage: (cb: (m: { result: string }) => void) => {
            cb({ result: '21°' });
            return Promise.resolve(() => {});
          },
        },
        states: {
          'zone.home': { entity_id: 'zone.home', state: 'zoning', attributes: { friendly_name: 'Casa', icon: 'mdi:home' } },
          'zone.ufficio': { entity_id: 'zone.ufficio', state: 'zoning', attributes: { friendly_name: 'Ufficio', icon: 'mdi:briefcase' } },
          'person.marco': { entity_id: 'person.marco', state: 'home', attributes: { friendly_name: 'Marco' } },
          'person.anna': { entity_id: 'person.anna', state: 'Ufficio', attributes: { friendly_name: 'Anna' } },
          'person.luca': { entity_id: 'person.luca', state: 'home', attributes: { friendly_name: 'Luca' } },
          'sensor.luca_battery': { entity_id: 'sensor.luca_battery', state: '14', attributes: {} },
          'sensor.temp': { entity_id: 'sensor.temp', state: '21', attributes: { friendly_name: 'Salotto', unit_of_measurement: '°' } },
          'sensor.notif': { entity_id: 'sensor.notif', state: '3', attributes: { friendly_name: 'Avvisi' } },
          'sensor.events': { entity_id: 'sensor.events', state: '1240', attributes: { friendly_name: 'Log' } },
          'binary_sensor.door': { entity_id: 'binary_sensor.door', state: 'on', attributes: { friendly_name: 'Porta' } },
        },
      };

      const people = document.createElement('m3e-people-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: unknown) => void;
        updateComplete: Promise<boolean>;
      };
      people.setConfig({
        type: 'custom:m3e-people-card',
        transparent: true,
        badge: { mode: 'zone_icon' },
        items: [
          { entity: 'person.marco' },
          { entity: 'person.anna' },
          {
            entity: 'person.luca',
            badge: {
              mode: 'dot',
              tone: 'error',
              condition: { entity: 'sensor.luca_battery', operator: 'below', value: 20 },
            },
          },
        ],
      });
      people.hass = hass;
      document.getElementById(`${prefix}-people-slot`)!.appendChild(people);

      const glance = document.createElement('m3e-glance-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: unknown) => void;
        updateComplete: Promise<boolean>;
      };
      glance.setConfig({
        type: 'custom:m3e-glance-card',
        transparent: true,
        items: [
          { entity: 'sensor.temp', badge: { mode: 'template', tone: 'primary', template: '{{ 21 }}°' } },
          { entity: 'sensor.notif', badge: { mode: 'attribute', tone: 'error', condition: { operator: 'above', value: 0 } } },
          { entity: 'sensor.events', badge: { mode: 'attribute', tone: 'error', max_count: 999 } },
          { entity: 'binary_sensor.door', badge: { mode: 'dot', tone: 'warning', condition: { operator: 'equals', value: 'on' } } },
        ],
      });
      glance.hass = hass;
      document.getElementById(`${prefix}-glance-slot`)!.appendChild(glance);

      await Promise.all([people.updateComplete, glance.updateComplete]);
    };

    await mountPair('dark', true);
    await mountPair('light', false);
  });

  await page.waitForTimeout(350);

  const outDir = path.resolve(process.cwd(), 'tests/artifacts');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'm3e-badge-primitives.png');
  await page.screenshot({ path: outPath, fullPage: true });
  expect(fs.existsSync(outPath)).toBe(true);
  await context.close();
});
