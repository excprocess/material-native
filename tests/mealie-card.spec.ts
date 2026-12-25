import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';

let viteServer: ViteDevServer;
let baseUrl = '';

const SAMPLE_FOOD_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#451a03"/>
          <stop offset="100%" stop-color="#9a3412"/>
        </linearGradient>
      </defs>
      <rect width="320" height="240" fill="url(#bg)"/>
      <circle cx="160" cy="120" r="78" fill="#fef3c7"/>
      <circle cx="160" cy="120" r="62" fill="#dc2626"/>
      <circle cx="135" cy="105" r="14" fill="#fde68a"/>
      <circle cx="182" cy="110" r="12" fill="#fde68a"/>
      <circle cx="156" cy="142" r="15" fill="#fde68a"/>
      <ellipse cx="168" cy="95" rx="9" ry="5" fill="#16a34a" transform="rotate(-20 168 95)"/>
      <ellipse cx="142" cy="132" rx="9" ry="5" fill="#16a34a" transform="rotate(25 142 132)"/>
    </svg>`,
  );

const SANDBOX_HTML = `<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <style>
      :root {
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-on-primary: #062e6f;
        --md-sys-color-primary-container: #38497e;
        --md-sys-color-on-primary-container: #dbe1ff;
        --md-sys-color-secondary: #bec6dc;
        --md-sys-color-secondary-container: #3a485b;
        --md-sys-color-on-secondary-container: #d7e3f7;
        --md-sys-color-tertiary: #debcdf;
        --md-sys-color-tertiary-container: #5a3d5a;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-outline-variant: #44474e;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container-lowest: #0e0e11;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container: #1f1f24;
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
        --md-sys-color-outline: #757780;
        --md-sys-color-outline-variant: #c5c6d0;
        --md-sys-color-surface: #faf8ff;
        --md-sys-color-surface-container-lowest: #ffffff;
        --md-sys-color-surface-container-low: #f3f3fa;
        --md-sys-color-surface-container: #ededf4;
        --md-sys-color-surface-container-high: #e7e7ee;
        --md-sys-color-surface-container-highest: #e1e2e9;
        --md-sys-color-on-surface: #1a1b20;
        --md-sys-color-on-surface-variant: #44464f;
      }
      body { margin: 0; padding: 12px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { width: 100%; max-width: 390px; margin: 0 auto; box-sizing: border-box; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-mealie-card.ts';
      import '/src/editors/m3e-mealie-card-editor.ts';
      window.__MEALIE_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-mealie',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-mealie-sandbox',
        configureServer(server) {
          server.middlewares.use('/__mealie_test__', (_req, res) => {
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

for (const vp of [
  { name: 'narrow-mobile', width: 320, height: 668 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]) {
  test(`m3e-mealie-card (${vp.name} ${vp.width}x${vp.height}): zero overflow, search/import/random, recipe dialog, fullscreen cooking mode, editor`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${baseUrl}/__mealie_test__`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => (window as unknown as { __MEALIE_READY__?: boolean }).__MEALIE_READY__ === true,
    );

    const res = await page.evaluate(async (foodImg) => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';

      const serviceCalls: Array<{ domain: string; service: string; data: any }> = [];
      const recipes = [
        {
          recipe_id: 'rec-lasagna',
          slug: 'lasagna-alla-bolognese-tradizionale-della-nonna-con-besciamella',
          name: 'Lasagna alla Bolognese Tradizionale della Nonna con Besciamella',
          image: foodImg,
          recipe_servings: 4,
          prep_time: 'PT45M',
          perform_time: 'PT35M',
          total_time: 'PT1H20M',
          original_url: 'https://example.com/lasagna',
          categories: [{ slug: 'primi', name: 'Primi' }],
          ingredients: [
            { reference_id: 'i1', quantity: 200, unit: { name: 'g', abbreviation: 'g', use_abbreviation: true }, food: { name: 'sfoglia all’uovo' } },
            { reference_id: 'i2', quantity: 500, unit: { name: 'g', abbreviation: 'g', use_abbreviation: true }, food: { name: 'ragù bolognese' } },
            { reference_id: 'i3', quantity: 0.5, unit: { name: 'l', abbreviation: 'l', use_abbreviation: true }, food: { name: 'besciamella' } },
          ],
          instructions: [
            { title: 'Assemblaggio', text: 'Alterna strati di sfoglia, ragù e besciamella nella teglia.', ingredient_references: ['i1', 'i2'] },
            { title: 'Cottura in forno', text: 'Cuoci in forno preriscaldato a 180°C per 30 minuti fino a doratura.' },
            { title: 'Riposo', text: 'Lascia riposare 10 minuti prima di servire.' },
          ],
        },
        {
          recipe_id: 'rec-tiramisu',
          slug: 'tiramisu-classico',
          name: 'Tiramisù Classico',
          image: foodImg,
          recipe_servings: 6,
          prep_time: 'PT25M',
          total_time: 'PT25M',
          categories: [{ slug: 'dolci', name: 'Dolci' }],
          ingredients: [{ quantity: 500, unit: 'g', food: { name: 'mascarpone' } }],
          instructions: [{ text: 'Monta tuorli e zucchero, incorpora mascarpone.' }],
        },
      ];

      const hass: any = {
        language: 'it',
        themes: { darkMode: true },
        states: {},
        services: { mealie: { get_recipes: {}, get_recipe: {}, import_recipe: {} } },
        callWS: async (msg: any) => {
          if (msg?.type === 'config_entries/get' && msg?.domain === 'mealie') {
            return [{ entry_id: 'entry-mealie-1', state: 'loaded' }];
          }
          return [];
        },
        callService: async (domain: string, service: string, data: any) => {
          serviceCalls.push({ domain, service, data });
          if (domain === 'mealie' && service === 'get_recipes') {
            return { response: { recipes: { items: recipes } } };
          }
          if (domain === 'mealie' && service === 'get_recipe') {
            const found = recipes.find((r) => r.slug === data?.recipe_id || r.recipe_id === data?.recipe_id);
            return { response: { recipe: found ?? recipes[0] } };
          }
          if (domain === 'mealie' && service === 'import_recipe') {
            return { response: { recipe: { recipe_id: 'rec-new', slug: 'pasta-al-pesto', name: 'Pasta al Pesto' } } };
          }
          return {};
        },
      };

      const card = document.createElement('m3e-mealie-card') as any;
      card.setConfig({ type: 'custom:m3e-mealie-card', show_category_filters: true });
      card.hass = hass;
      mount.appendChild(card);
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 120));

      // 1. Zero horizontal overflow on card (even with long title + import panel open)
      const haCard = card.shadowRoot!.querySelector('ha-card.m3e-mealie-card') as HTMLElement;
      const overflowClosed = haCard.scrollWidth - haCard.clientWidth;

      (card.shadowRoot!.querySelector('.conn-btn.is-import') as HTMLButtonElement).click();
      await card.updateComplete;
      const overflowImportOpen = haCard.scrollWidth - haCard.clientWidth;

      // Test Import from URL
      const importInput = card.shadowRoot!.querySelector('.import-input') as HTMLInputElement;
      importInput.value = 'https://example.com/pesto';
      importInput.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await card.updateComplete;
      (card.shadowRoot!.querySelector('.import-submit-btn') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 120));
      const importFeedback = card.shadowRoot!.querySelector('.import-msg.is-ok')?.textContent?.trim() ?? '';

      // 2. Live search recalculates segmented border-radius -> single row gets 20px
      const searchInput = card.shadowRoot!.querySelector('.search-input') as HTMLInputElement;
      searchInput.value = 'Tiramisù';
      searchInput.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await card.updateComplete;
      const filteredCount = card.shadowRoot!.querySelectorAll('.recipe-row').length;
      const singleRowRadius = getComputedStyle(
        card.shadowRoot!.querySelector('.recipe-row') as HTMLElement,
      ).borderBottomLeftRadius;

      // Clear search & open Lasagna recipe detail dialog
      (card.shadowRoot!.querySelector('.search-clear') as HTMLButtonElement).click();
      await card.updateComplete;
      const lasagnaRow = Array.from(card.shadowRoot!.querySelectorAll('.recipe-row')).find((r) =>
        (r.textContent ?? '').includes('Lasagna'),
      ) as HTMLElement;
      lasagnaRow.click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 250));

      // 3. Recipe Detail Dialog checks
      const recDlg = card.shadowRoot!.querySelector('m3e-mealie-recipe-dialog') as any;
      const rsr = recDlg.shadowRoot!;
      const recHdr = rsr.querySelector('m3e-popup-header') as HTMLElement;
      const recHdrTop = Math.round(recHdr.getBoundingClientRect().top);
      const firstIngBefore = rsr.querySelector('.seg-row.is-checkable .ing-text')?.textContent?.trim() ?? '';

      // Double servings: 4 -> 8 (4 clicks on +)
      const plusBtn = rsr.querySelector('.stepper-btn.is-right') as HTMLButtonElement;
      for (let i = 0; i < 4; i++) plusBtn.click();
      await recDlg.updateComplete;
      const firstIngAfterScale = rsr.querySelector('.seg-row.is-checkable .ing-text')?.textContent?.trim() ?? '';

      // Check first ingredient -> persists into Cooking Mode
      (rsr.querySelector('.seg-row.is-checkable') as HTMLButtonElement).click();
      await recDlg.updateComplete;

      // Launch Fullscreen Cooking Mode
      (rsr.querySelector('.start-cooking-cta') as HTMLButtonElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 280));

      // 4. Fullscreen Cooking Mode checks
      const cookDlg = card.shadowRoot!.querySelector('m3e-mealie-cooking-dialog') as any;
      const csr = cookDlg.shadowRoot!;
      const cookInner = csr.querySelector('m3e-dialog') as any;
      const cookArchetype = cookInner?.archetype;

      // Go to step 2 ("30 minuti") -> detects duration & updates progress
      (csr.querySelector('.cook-nav-btn.is-next') as HTMLButtonElement).click();
      await cookDlg.updateComplete;
      const step2Eyebrow = csr.querySelector('.cook-step-eyebrow')?.textContent?.trim() ?? '';
      const detectedChipText = csr.querySelector('.cook-detect-chip')?.textContent?.trim() ?? '';
      (csr.querySelector('.cook-detect-chip') as HTMLButtonElement)?.click();
      await cookDlg.updateComplete;
      const timerAfterDetect = csr.querySelector('.cook-timer-display')?.textContent?.trim() ?? '';

      // +1 min -> 00:31:00
      const timerBtns = Array.from(csr.querySelectorAll('.cook-conn-btn')) as HTMLButtonElement[];
      timerBtns[1]?.click(); // +1 min
      await cookDlg.updateComplete;
      const timerAfterPlus = csr.querySelector('.cook-timer-display')?.textContent?.trim() ?? '';
      const hasTimerDynIcon = Boolean(csr.querySelector('m3e-dynamic-icon[icon="timer"]'));

      // Expand checklist -> persisted checked count (1 / 3) & scaled quantity (400 g)
      (csr.querySelector('.cook-checklist-toggle') as HTMLButtonElement).click();
      await cookDlg.updateComplete;
      const checklistLabel = csr.querySelector('.cook-checklist-toggle')?.textContent?.trim() ?? '';
      const cookFirstIng = csr.querySelector('.cook-ing-row .cook-ing-text')?.textContent?.trim() ?? '';

      // Close Cooking Mode via X (Two-Phase Close Lifecycle)
      const cookClose = csr
        .querySelector('m3e-popup-header')
        ?.shadowRoot?.querySelector('button.close-btn, button') as HTMLButtonElement | null;
      cookClose?.click();
      await new Promise((r) => setTimeout(r, 420));
      const cookUnmounted = !card.shadowRoot!.querySelector('m3e-mealie-cooking-dialog');

      // 5. Editor checks
      const editor = document.createElement('m3e-mealie-card-editor') as any;
      editor.hass = hass;
      editor.setConfig({ type: 'custom:m3e-mealie-card' });
      mount.appendChild(editor);
      await editor.updateComplete;
      const editorHasHeader = Boolean(editor.shadowRoot!.querySelector('m3e-popup-header-editor'));

      card.remove();
      editor.remove();

      return {
        overflowClosed,
        overflowImportOpen,
        importCalled: serviceCalls.some((c) => c.domain === 'mealie' && c.service === 'import_recipe'),
        importFeedback,
        filteredCount,
        singleRowRadius,
        recHdrTop,
        firstIngBefore,
        firstIngAfterScale,
        cookArchetype,
        step2Eyebrow,
        detectedChipText,
        timerAfterDetect,
        timerAfterPlus,
        hasTimerDynIcon,
        checklistLabel,
        cookFirstIng,
        cookUnmounted,
        editorHasHeader,
      };
    }, SAMPLE_FOOD_SVG);

    expect(res.overflowClosed).toBeLessThanOrEqual(0);
    expect(res.overflowImportOpen).toBeLessThanOrEqual(0);
    expect(res.importCalled).toBe(true);
    expect(res.importFeedback).toContain('Pasta al Pesto');
    expect(res.filteredCount).toBe(1);
    expect(res.singleRowRadius).toBe('20px');
    expect(res.recHdrTop).toBeGreaterThanOrEqual(0);
    expect(res.firstIngBefore).toContain('200');
    expect(res.firstIngAfterScale).toContain('400');

    expect(res.cookArchetype).toBe('fullscreen');
    expect(res.step2Eyebrow).toContain('2 / 3');
    expect(res.detectedChipText).toContain('30 minuti');
    expect(res.timerAfterDetect).toBe('00:30:00');
    expect(res.timerAfterPlus).toBe('00:31:00');
    expect(res.hasTimerDynIcon).toBe(true);
    expect(res.checklistLabel).toContain('1 / 3');
    expect(res.cookFirstIng).toContain('400');
    expect(res.cookUnmounted).toBe(true);
    expect(res.editorHasHeader).toBe(true);

    expect(pageErrors).toEqual([]);
  });
}

test('generate visual verification screenshot tests/artifacts/mealie-card-preview.png', async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    viewport: { width: 900, height: 860 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  await page.goto(`${baseUrl}/__mealie_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __MEALIE_READY__?: boolean }).__MEALIE_READY__ === true,
  );

  await page.evaluate(async (foodImg) => {
    document.body.style.padding = '24px';
    document.body.style.background = '#111115';
    const mount = document.getElementById('mount')!;
    mount.style.maxWidth = '852px';
    mount.innerHTML = `
      <h2 style="margin:0 0 12px;font-size:15px;font-weight:600;color:#e3e2e6">M3E Mealie Card — Dark Mode (390px) & Light Mode (390px)</h2>
      <div style="display:grid;grid-template-columns:390px 390px;gap:20px;align-items:start">
        <div id="col-dark"></div>
        <div id="col-light" class="light-theme" style="padding:12px;border-radius:32px;background:#faf8ff"></div>
      </div>
    `;

    const recipes = [
      {
        recipe_id: 'r1',
        slug: 'lasagna-bolognese',
        name: 'Lasagna alla Bolognese',
        image: foodImg,
        recipe_servings: 4,
        prep_time: 'PT45M',
        perform_time: 'PT35M',
        total_time: 'PT1H20M',
      },
      {
        recipe_id: 'r2',
        slug: 'risotto-funghi',
        name: 'Risotto ai Funghi Porcini',
        image: foodImg,
        recipe_servings: 4,
        prep_time: 'PT15M',
        perform_time: 'PT25M',
        total_time: 'PT40M',
      },
      {
        recipe_id: 'r3',
        slug: 'tiramisu',
        name: 'Tiramisù Classico',
        recipe_servings: 6,
        prep_time: 'PT25M',
        total_time: 'PT25M',
      },
    ];

    const makeHass = (darkMode: boolean): any => ({
      language: 'it',
      themes: { darkMode },
      states: {},
      services: { mealie: { get_recipes: {} } },
      callWS: async () => [{ entry_id: 'e1', state: 'loaded' }],
      callService: async () => ({ response: { recipes: { items: recipes } } }),
    });

    const add = (parent: HTMLElement, dark: boolean) => {
      const c = document.createElement('m3e-mealie-card') as any;
      c.setConfig({ type: 'custom:m3e-mealie-card' });
      c.hass = makeHass(dark);
      parent.appendChild(c);
      return c;
    };

    const cards = [
      add(document.getElementById('col-dark')!, true),
      add(document.getElementById('col-light')!, false),
    ];
    await Promise.all(cards.map((c) => c.updateComplete));
    await new Promise((r) => setTimeout(r, 180));
  }, SAMPLE_FOOD_SVG);

  const outPath = path.resolve(process.cwd(), 'tests/artifacts/mealie-card-preview.png');
  await page.screenshot({ path: outPath, fullPage: true });
  await ctx.close();
});
