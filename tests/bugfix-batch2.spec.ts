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
        --md-sys-color-tertiary-container: #573e5c;
        --md-sys-color-on-tertiary-container: #fbd7fc;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-outline-variant: #44474e;
        --md-sys-color-scrim: #000000;
      }
      .light-theme {
        --md-sys-color-primary: #3b5ba9;
        --md-sys-color-on-primary: #ffffff;
        --md-sys-color-primary-container: #dae2ff;
        --md-sys-color-on-primary-container: #001849;
        --md-sys-color-secondary-container: #dce2f9;
        --md-sys-color-on-secondary-container: #151b2c;
        --md-sys-color-tertiary-container: #fbd7fc;
        --md-sys-color-on-tertiary-container: #29132d;
        --md-sys-color-error-container: #ffdad6;
        --md-sys-color-on-error-container: #410002;
        --md-sys-color-surface: #faf8ff;
        --md-sys-color-surface-container: #efedf4;
        --md-sys-color-surface-container-low: #f4f3fa;
        --md-sys-color-surface-container-high: #e9e7ef;
        --md-sys-color-surface-container-highest: #e3e2e9;
        --md-sys-color-on-surface: #1a1b21;
        --md-sys-color-on-surface-variant: #45464f;
        --md-sys-color-outline: #757780;
        --md-sys-color-outline-variant: #c5c6d0;
        --md-sys-color-scrim: #000000;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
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
      import '/src/components/m3e-checkbox.ts';
      import '/src/components/m3e-date-nav.ts';
      import '/src/cards/m3e-todo-card.ts';
      import '/src/cards/m3e-calendar-card.ts';
      import '/src/components/m3e-camera-popup.ts';
      import '/src/cards/m3e-mealie-card.ts';
      import '/src/components/m3e-mealie-recipe-dialog.ts';
      import '/src/components/m3e-mealie-cooking-dialog.ts';
      import '/src/components/m3e-mealie-plan-dialog.ts';
      import { formatIngredientText, scaleLeadingQuantityText } from '/src/utils/mealie-core.ts';
      window.__formatIngredientText = formatIngredientText;
      window.__scaleLeadingQuantityText = scaleLeadingQuantityText;
      window.__BATCH2_READY__ = true;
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
        name: 'batch2-sandbox',
        configureServer(server) {
          server.middlewares.use('/batch2-sandbox.html', (_req, res) => {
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

test('Batch 2 (#6, #7, #9, #11) primitives, Calendar, Camera, and Mealie fixes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseUrl}/batch2-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __BATCH2_READY__?: boolean }).__BATCH2_READY__));

  // 1. Mealie textual ingredient scaling (#11)
  const scalingRes = await page.evaluate(() => {
    const fmt = (window as unknown as {
      __formatIngredientText: (ing: Record<string, unknown>, scale: number, append: boolean, lang: string) => string;
    }).__formatIngredientText;
    return {
      okara: fmt({ display: '3 cucchiai di okara di soia', quantity: null }, 2, true, 'it'),
      comma: fmt({ display: '1,5 cucchiai di olio', quantity: 0 }, 2, true, 'it'),
      fraction: fmt({ display: '1/2 bicchiere di latte', quantity: null }, 2, true, 'it'),
      attached: fmt({ display: '250g di farina', quantity: null }, 2, true, 'it'),
      unquantified: fmt({ display: 'Tritatutto', quantity: null }, 3, true, 'it'),
      qb: fmt({ display: 'Sale q.b.', quantity: null }, 3, true, 'it'),
    };
  });
  expect(scalingRes.okara).toBe('6 cucchiai di okara di soia');
  expect(scalingRes.comma).toBe('3 cucchiai di olio');
  expect(scalingRes.fraction).toBe('1 bicchiere di latte');
  expect(scalingRes.attached).toBe('500g di farina');
  expect(scalingRes.unquantified).toBe('Tritatutto');
  expect(scalingRes.qb).toBe('Sale q.b.');

  // 2. <m3e-checkbox> primitive
  const cbRes = await page.evaluate(async () => {
    const cb = document.createElement('m3e-checkbox') as HTMLElement & {
      checked: boolean;
      updateComplete: Promise<boolean>;
    };
    cb.checked = false;
    let emitted: boolean | null = null;
    cb.addEventListener('m3e-change', (e: Event) => {
      emitted = (e as CustomEvent<{ checked: boolean }>).detail.checked;
    });
    document.getElementById('mount')!.appendChild(cb);
    await cb.updateComplete;
    const btn = cb.shadowRoot!.querySelector('input[type="checkbox"], button[role="checkbox"]') as HTMLElement;
    const before = btn.getAttribute('aria-checked');
    btn.click();
    await cb.updateComplete;
    const after = btn.getAttribute('aria-checked');
    cb.remove();
    return { before, after, emitted };
  });
  expect(cbRes.before).toBe('false');
  expect(cbRes.after).toBe('true');
  expect(cbRes.emitted).toBe(true);

  // 3. Calendar #6 (Edit Event native time step="60" + collapsible All day) & #7 (Plain Detail View)
  const calRes = await page.evaluate(async () => {
    const cal = document.createElement('m3e-calendar-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _openDetailPopup: (ev: unknown) => void;
      _openCreatePopup: () => void;
      _draft: Record<string, unknown> | null;
      _detailOpen: boolean;
    };
    cal.setConfig({ type: 'custom:m3e-calendar-card', entities: ['calendar.personal'] });
    cal.hass = {
      language: 'it',
      states: {
        'calendar.personal': {
          entity_id: 'calendar.personal',
          state: 'off',
          attributes: { friendly_name: 'Personale', supported_features: 7 },
        },
      },
      callApi: async () => [],
      callService: async () => ({}),
    };
    document.getElementById('mount')!.appendChild(cal);
    await cal.updateComplete;

    // Test #7 Detail popup
    cal._openDetailPopup({
      key: 'ev1',
      uid: 'uid-1',
      entityId: 'calendar.personal',
      title: 'Riunione di progetto',
      location: 'Sala Riunioni 2',
      description: 'Riga 1\nRiga 2 note',
      allDay: false,
      startRaw: '2026-12-25T10:00:00',
      endRaw: '2026-12-25T11:30:00',
      startDateKey: '2026-12-25',
      endDateKey: '2026-12-25',
      timeLabel: '10:00',
      endTimeLabel: '11:30',
    });
    await cal.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    const detailCards = cal.shadowRoot!.querySelectorAll('.event-detail-card').length;
    const detailRows = cal.shadowRoot!.querySelectorAll('.event-detail-row').length;
    const descWhiteSpace = getComputedStyle(
      cal.shadowRoot!.querySelector('.event-detail-desc')!,
    ).whiteSpace;
    cal._detailOpen = false;
    await cal.updateComplete;

    // Test #6 Edit/Create popup
    cal._openCreatePopup();
    await cal.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    const timeInputs = Array.from(
      cal.shadowRoot!.querySelectorAll('input[type="time"]'),
    ) as HTMLInputElement[];
    const timeSteps = timeInputs.map((i) => i.step);
    const timeMinHeights = timeInputs.map((i) => parseFloat(getComputedStyle(i).minHeight));
    const collapsible = cal.shadowRoot!.querySelector('.m3e-collapsible') as HTMLElement;
    const openBefore = collapsible.classList.contains('is-open');
    const allDayBtn = cal.shadowRoot!.querySelector('.m3e-switch') as HTMLButtonElement;
    allDayBtn.click();
    await cal.updateComplete;
    const openAfter = collapsible.classList.contains('is-open');

    cal.remove();
    return { detailCards, detailRows, descWhiteSpace, timeSteps, timeMinHeights, openBefore, openAfter };
  });
  expect(calRes.detailCards).toBe(0);
  expect(calRes.detailRows).toBeGreaterThanOrEqual(3);
  expect(calRes.descWhiteSpace).toBe('pre-wrap');
  expect(calRes.timeSteps).toEqual(['60', '60']);
  expect(calRes.timeMinHeights[0]).toBeGreaterThanOrEqual(44);
  expect(calRes.openBefore).toBe(true);
  expect(calRes.openAfter).toBe(false);

  // 4. Camera Popup #9: <m3e-date-nav>, single refresh, single fullscreen, Light contrast, stable min-height
  const camRes = await page.evaluate(async () => {
    const wrap = document.createElement('div');
    wrap.className = 'light-theme';
    const cam = document.createElement('m3e-camera-popup') as HTMLElement & {
      hass: unknown;
      open: boolean;
      entityId: string;
      streamState: string;
      updateComplete: Promise<boolean>;
    };
    cam.hass = {
      language: 'it',
      states: {
        'camera.ingresso': {
          entity_id: 'camera.ingresso',
          state: 'streaming',
          attributes: {
            friendly_name: 'Ingresso',
            entity_picture: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
          },
        },
      },
      callApi: async () => [],
    };
    cam.entityId = 'camera.ingresso';
    cam.streamState = 'live';
    cam.open = true;
    wrap.appendChild(cam);
    document.getElementById('mount')!.appendChild(wrap);
    await cam.updateComplete;
    await new Promise((r) => setTimeout(r, 100));

    const hasDateNav = Boolean(cam.shadowRoot!.querySelector('m3e-date-nav'));
    const playerBtns = Array.from(cam.shadowRoot!.querySelectorAll('.cam-ctrl-btn ha-icon')).map(
      (i) => i.getAttribute('icon'),
    );
    const tlList = cam.shadowRoot!.querySelector('.cam-timeline-list') as HTMLElement;
    const tlMinHeight = parseFloat(getComputedStyle(tlList).minHeight);

    // Switch to loading in Light mode
    cam.streamState = 'loading';
    await cam.updateComplete;
    const loadingText = cam.shadowRoot!.querySelector('.cam-loading-text') as HTMLElement;
    const loadingColor = getComputedStyle(loadingText).color;
    const viewport = cam.shadowRoot!.querySelector('.cam-viewport') as HTMLElement;
    viewport.classList.add('is-fullscreen');
    const fsBg = getComputedStyle(viewport).backgroundColor;
    const snapFit = getComputedStyle(cam.shadowRoot!.querySelector('.cam-snapshot-layer')!).objectFit;

    cam.open = false;
    await cam.updateComplete;
    wrap.remove();
    return { hasDateNav, playerBtns, tlMinHeight, loadingColor, fsBg, snapFit };
  });
  expect(camRes.hasDateNav).toBe(true);
  expect(camRes.playerBtns).not.toContain('mdi:refresh');
  expect(camRes.playerBtns.filter((i) => i === 'mdi:fullscreen').length).toBe(1);
  expect(camRes.tlMinHeight).toBeGreaterThanOrEqual(200);
  expect(camRes.loadingColor).toBe('rgb(255, 255, 255)');
  expect(camRes.fsBg).toBe('rgb(0, 0, 0)');
  expect(camRes.snapFit).toBe('contain');

  // 5. Mealie #11: Swipe-left 3 actions (no more_vert), Meal Plan Dialog auto-detect, Flat Cooking Timer + <m3e-checkbox>
  const mealieRes = await page.evaluate(async () => {
    const sampleRecipe = {
      recipe_id: 'r-1',
      slug: 'polpette-okara',
      name: 'Polpette di Okara',
      recipe_servings: 2,
      total_time: '30 min',
      ingredients: [
        { display: '3 cucchiai di okara di soia', quantity: null },
        { display: 'Tritatutto', quantity: null },
      ],
      instructions: [{ text: 'Cuoci per 15 minuti in forno.' }],
    };

    const card = document.createElement('m3e-mealie-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _recipes: unknown[];
      _hasFetched: boolean;
    };
    card.setConfig({ type: 'custom:m3e-mealie-card', shopping_list_entity: 'todo.spesa' });
    card.hass = {
      language: 'it',
      states: {},
      callWS: async () => [{ entry_id: 'entry-1', state: 'loaded' }],
      callService: async (_d: string, svc: string) => {
        if (svc === 'get_mealplan') {
          return {
            response: {
              mealplan: [
                {
                  mealplan_id: 42,
                  entry_date: '2026-12-26',
                  entry_type: 'dinner',
                  recipe_id: 'r-1',
                  recipe: sampleRecipe,
                },
              ],
            },
          };
        }
        return { response: { recipes: { items: [sampleRecipe] }, recipe: sampleRecipe } };
      },
    };
    card._hasFetched = true;
    card._recipes = [sampleRecipe];
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    const moreBtnCount = card.shadowRoot!.querySelectorAll('.row-more-btn').length;
    const swipeBtns = card.shadowRoot!.querySelectorAll('.swipe-circle-btn').length;

    // Click Meal Plan swipe action
    const planBtn = card.shadowRoot!.querySelector('.swipe-circle-btn.is-plan') as HTMLButtonElement;
    planBtn.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const planDlg = card.shadowRoot!.querySelector('m3e-mealie-plan-dialog') as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await planDlg?.updateComplete;
    const hasExistingRow = Boolean(planDlg?.shadowRoot?.querySelector('.plan-existing-row'));
    const hasRemoveBtn = Boolean(planDlg?.shadowRoot?.querySelector('.plan-remove-btn'));

    // Cooking dialog flat timer + <m3e-checkbox>
    const cook = document.createElement('m3e-mealie-cooking-dialog') as HTMLElement & {
      hass: unknown;
      open: boolean;
      recipe: unknown;
      servings: number;
      updateComplete: Promise<boolean>;
    };
    cook.hass = card.hass;
    cook.recipe = sampleRecipe;
    cook.servings = 4;
    cook.open = true;
    document.getElementById('mount')!.appendChild(cook);
    await cook.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    const timerEl = cook.shadowRoot!.querySelector('.cook-timer-section') as HTMLElement;
    const timerBg = getComputedStyle(timerEl).backgroundColor;
    const timerRadius = getComputedStyle(timerEl).borderRadius;
    const cookCheckboxes = cook.shadowRoot!.querySelectorAll('m3e-checkbox').length;
    const scaledIngText = cook.shadowRoot!.querySelector('.cook-ing-text')?.textContent?.trim() || '';

    cook.open = false;
    await cook.updateComplete;
    cook.remove();
    card.remove();
    return {
      moreBtnCount,
      swipeBtns,
      hasExistingRow,
      hasRemoveBtn,
      timerBg,
      timerRadius,
      cookCheckboxes,
      scaledIngText,
    };
  });
  expect(mealieRes.moreBtnCount).toBe(0);
  expect(mealieRes.swipeBtns).toBe(2);
  expect(mealieRes.hasExistingRow).toBe(true);
  expect(mealieRes.hasRemoveBtn).toBe(true);
  expect(mealieRes.timerBg).toBe('rgba(0, 0, 0, 0)');
  expect(mealieRes.timerRadius).toBe('0px');
  expect(mealieRes.cookCheckboxes).toBe(2);
  expect(mealieRes.scaledIngText).toBe('6 cucchiai di okara di soia');

  expect(errors).toEqual([]);
});

test('Batch 2 composite verification screenshot (Light + Dark, 2x)', async ({ browser }) => {
  const ctx = await browser.newContext({
    viewport: { width: 1200, height: 860 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/batch2-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __BATCH2_READY__?: boolean }).__BATCH2_READY__));

  await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';
    mount.style.cssText =
      'display:grid;grid-template-columns:1fr 1fr;gap:20px;padding:20px;box-sizing:border-box;background:#0d0e12;';

    const makePanel = (title: string, light = false) => {
      const p = document.createElement('div');
      p.className = light ? 'light-theme' : '';
      p.style.cssText =
        'background:var(--md-sys-color-surface);color:var(--md-sys-color-on-surface);border-radius:24px;padding:16px;display:flex;flex-direction:column;gap:12px;border:1px solid var(--md-sys-color-outline-variant);overflow:hidden;';
      const h = document.createElement('div');
      h.textContent = title;
      h.style.cssText = 'font-size:12px;font-weight:700;opacity:0.75;letter-spacing:0.04em;text-transform:uppercase;';
      p.appendChild(h);
      mount.appendChild(p);
      return p;
    };

    // Panel 1: <m3e-checkbox> + <m3e-date-nav> (Dark)
    const p1 = makePanel('1. Primitives: m3e-checkbox + m3e-date-nav (Dark)', false);
    const row1 = document.createElement('div');
    row1.style.cssText = 'display:flex;align-items:center;gap:16px;flex-wrap:wrap;';
    const cb1 = document.createElement('m3e-checkbox') as HTMLElement & { checked: boolean };
    cb1.checked = false;
    const cb2 = document.createElement('m3e-checkbox') as HTMLElement & { checked: boolean };
    cb2.checked = true;
    const nav1 = document.createElement('m3e-date-nav') as HTMLElement & { value: string; maxDate: string; locale: string };
    nav1.value = '2026-12-25';
    nav1.maxDate = '2026-12-25';
    nav1.locale = 'it';
    row1.append(cb1, cb2, nav1);
    p1.appendChild(row1);

    // Panel 2: Primitives Light Mode
    const p2 = makePanel('2. Primitives: Light Mode Contrast', true);
    const row2 = document.createElement('div');
    row2.style.cssText = 'display:flex;align-items:center;gap:16px;flex-wrap:wrap;';
    const cb3 = document.createElement('m3e-checkbox') as HTMLElement & { checked: boolean };
    cb3.checked = true;
    const nav2 = document.createElement('m3e-date-nav') as HTMLElement & { value: string; maxDate: string; locale: string };
    nav2.value = '2026-12-24';
    nav2.maxDate = '2026-12-25';
    nav2.locale = 'it';
    row2.append(cb3, nav2);
    p2.appendChild(row2);

    // Panel 3: Mealie Card with Swiped Row (3 circular M3E actions, zero more_vert)
    const p3 = makePanel('3. Mealie Card: Swipe-Left 3 Actions (Dark)', false);
    const mealie = document.createElement('m3e-mealie-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _recipes: unknown[];
      _hasFetched: boolean;
      _swipe: { openKey: string | null };
    };
    mealie.setConfig({ type: 'custom:m3e-mealie-card', shopping_list_entity: 'todo.spesa' });
    mealie.hass = { language: 'it', states: {} };
    mealie._hasFetched = true;
    mealie._recipes = [
      { recipe_id: 'r-1', slug: 'polpette', name: 'Polpette di Okara', total_time: '30 min', prep_time: '15 min' },
      { recipe_id: 'r-2', slug: 'lasagna', name: 'Lasagna alla Bolognese', total_time: '1 h 15 min', prep_time: '30 min' },
    ];
    p3.appendChild(mealie);
    await mealie.updateComplete;
    mealie._swipe.openKey = 'r-1';
    mealie.requestUpdate();
    await mealie.updateComplete;

    // Panel 4: Mealie Card Light Mode
    const p4 = makePanel('4. Mealie Card: Swipe-Left 3 Actions (Light)', true);
    const mealieL = document.createElement('m3e-mealie-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _recipes: unknown[];
      _hasFetched: boolean;
      _swipe: { openKey: string | null };
    };
    mealieL.setConfig({ type: 'custom:m3e-mealie-card', shopping_list_entity: 'todo.spesa' });
    mealieL.hass = { language: 'it', states: {} };
    mealieL._hasFetched = true;
    mealieL._recipes = [
      { recipe_id: 'r-1', slug: 'polpette', name: 'Polpette di Okara', total_time: '30 min', prep_time: '15 min' },
      { recipe_id: 'r-2', slug: 'lasagna', name: 'Lasagna alla Bolognese', total_time: '1 h 15 min', prep_time: '30 min' },
    ];
    p4.appendChild(mealieL);
    await mealieL.updateComplete;
    mealieL._swipe.openKey = 'r-1';
    mealieL.requestUpdate();
    await mealieL.updateComplete;

    await new Promise((r) => setTimeout(r, 150));
  });

  const outDir = path.resolve(process.cwd(), 'tests', 'artifacts');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'bugfix-batch2-verify.png');
  await page.screenshot({ path: outPath, fullPage: true });
  await ctx.close();
  expect(fs.existsSync(outPath)).toBe(true);
});
