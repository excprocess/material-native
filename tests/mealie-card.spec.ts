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
        states: {
          'todo.lista_spesa': {
            entity_id: 'todo.lista_spesa',
            state: '0',
            attributes: { friendly_name: 'Lista spesa' },
          },
        },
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

      // 1. Zero horizontal overflow on card + Import URL opens M3 <m3e-dialog> (NO inline panel)
      const haCard = card.shadowRoot!.querySelector('ha-card.m3e-mealie-card') as HTMLElement;
      const overflowClosed = haCard.scrollWidth - haCard.clientWidth;

      const hasInlineImportBefore = Boolean(card.shadowRoot!.querySelector('.import-panel'));
      (card.shadowRoot!.querySelector('.conn-btn.is-import') as HTMLButtonElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 220));
      const hasInlineImportAfter = Boolean(card.shadowRoot!.querySelector('.import-panel'));
      const importDlg = card.shadowRoot!.querySelector('m3e-dialog.mealie-import-dialog') as any;
      const importDlgOpen = Boolean(importDlg?.open);
      const importDlgArchetype = importDlg?.archetype;
      const importDlgHasHeader = Boolean(importDlg?.querySelector('m3e-popup-header'));
      const importDlgHasOutlinedField = Boolean(importDlg?.querySelector('.m3-outlined-field'));
      const overflowImportOpen = haCard.scrollWidth - haCard.clientWidth;

      // Test Import from URL inside dialog
      const importInput = importDlg.querySelector('.import-input') as HTMLInputElement;
      importInput.value = 'https://example.com/pesto';
      importInput.dispatchEvent(new InputEvent('input', { bubbles: true }));
      await card.updateComplete;
      (importDlg.querySelector('.import-submit-btn') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 260));
      const importFeedback = card.shadowRoot!.querySelector('.swipe-toast')?.textContent?.trim() ?? '';

      // 1b. Swipe actions on recipe row: full-bleed wrapper, 3 circular actions, snap-back
      const firstWrap = card.shadowRoot!.querySelector('.recipe-swipe-wrap') as HTMLElement;
      const swipeActionsCount = firstWrap.querySelectorAll('.swipe-circle-btn').length;
      const swipeActionsBg = getComputedStyle(firstWrap.querySelector('.recipe-swipe-actions')!).backgroundColor;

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

      // 3. Recipe Detail Dialog checks (Vertical layout, Times+Instructions always open, Portainer 3-btn stepper, Add to list)
      const recDlg = card.shadowRoot!.querySelector('m3e-mealie-recipe-dialog') as any;
      const rsr = recDlg.shadowRoot!;
      const recInnerDlg = rsr.querySelector('m3e-dialog') as any;
      const recArchetype = recInnerDlg?.archetype;
      const recHdr = rsr.querySelector('m3e-popup-header') as HTMLElement;
      const recHdrTop = Math.round(recHdr.getBoundingClientRect().top);

      // Times & Instructions have NO collapse toggle
      const timesHasCollapse = Boolean(rsr.querySelector('.recipe-times-section .section-toggle'));
      const instructionsHasCollapse = Boolean(rsr.querySelector('.recipe-instructions-section .section-toggle'));

      // Vertical layout: Ingredients strictly BELOW Times (never to the right)
      const timesRect = rsr.querySelector('.recipe-times-section')!.getBoundingClientRect();
      const ingSecRect = rsr.querySelector('.recipe-ingredients-section')!.getBoundingClientRect();
      const ingredientsBelowTimes = ingSecRect.top >= timesRect.bottom - 2;

      // Click a time tile ("Prep") -> launches native timer with <m3e-circular-progress>
      (rsr.querySelector('.time-tile[data-time-key="prep"]') as HTMLButtonElement).click();
      await recDlg.updateComplete;
      const recipeTimerActive = Boolean(rsr.querySelector('.active-timer-bar m3e-circular-progress'));

      // Portainer 3-button stepper gap >= 10px to first ingredient row, compact row <= 56px
      const stepperEl = rsr.querySelector('.servings-stepper') as HTMLElement;
      const firstIngRow = rsr.querySelector('.seg-row.is-checkable') as HTMLElement;
      const stepperToIngGap = Math.round(firstIngRow.getBoundingClientRect().top - stepperEl.getBoundingClientRect().bottom);
      const firstIngHeight = Math.round(firstIngRow.getBoundingClientRect().height);
      const firstIngBefore = rsr.querySelector('.seg-row.is-checkable .ing-text')?.textContent?.trim() ?? '';

      // Double servings: 4 -> 8 (4 clicks on +), then verify Add to list sends scaled quantities, then Reset restores 4
      const plusBtn = rsr.querySelector('.stepper-btn.is-right') as HTMLButtonElement;
      for (let i = 0; i < 4; i++) plusBtn.click();
      await recDlg.updateComplete;
      const firstIngAfterScale = rsr.querySelector('.seg-row.is-checkable .ing-text')?.textContent?.trim() ?? '';

      // Click Add to list -> calls todo.add_item with scaled quantities
      (rsr.querySelector('.add-to-list-btn') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 80));
      const todoItemsAdded = serviceCalls
        .filter((c) => c.domain === 'todo' && c.service === 'add_item')
        .map((c) => String(c.data?.item ?? ''));

      // Click Reset button -> restores 4 servings, then scale back to 8 for Cooking Mode persistence check
      (rsr.querySelector('.stepper-btn.is-reset') as HTMLButtonElement).click();
      await recDlg.updateComplete;
      const firstIngAfterReset = rsr.querySelector('.seg-row.is-checkable .ing-text')?.textContent?.trim() ?? '';
      for (let i = 0; i < 4; i++) plusBtn.click();
      await recDlg.updateComplete;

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
      const cookHeader = csr.querySelector('m3e-popup-header') as any;
      const cookHeaderActionCount = (cookHeader?.defaultActions ?? []).length;
      const cookHasLinearProgress = Boolean(csr.querySelector('m3e-linear-progress.cook-progress-bar'));
      const cookHasCircularTimer = Boolean(csr.querySelector('m3e-circular-progress.cook-timer-ring'));
      const cookPlayBtn = csr.querySelector('.cook-play-morph') as HTMLButtonElement;
      const cookHasPlayMorph = Boolean(cookPlayBtn);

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
        hasInlineImportBefore,
        hasInlineImportAfter,
        importDlgOpen,
        importDlgArchetype,
        importDlgHasHeader,
        importDlgHasOutlinedField,
        importCalled: serviceCalls.some((c) => c.domain === 'mealie' && c.service === 'import_recipe'),
        importFeedback,
        swipeActionsCount,
        swipeActionsBg,
        filteredCount,
        singleRowRadius,
        recArchetype,
        recHdrTop,
        timesHasCollapse,
        instructionsHasCollapse,
        ingredientsBelowTimes,
        recipeTimerActive,
        stepperToIngGap,
        firstIngHeight,
        firstIngBefore,
        firstIngAfterScale,
        firstIngAfterReset,
        todoItemsAdded,
        cookArchetype,
        cookHeaderActionCount,
        cookHasLinearProgress,
        cookHasCircularTimer,
        cookHasPlayMorph,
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
    expect(res.hasInlineImportBefore).toBe(false);
    expect(res.hasInlineImportAfter).toBe(false);
    expect(res.importDlgOpen).toBe(true);
    expect(res.importDlgArchetype).toBe('single');
    expect(res.importDlgHasHeader).toBe(true);
    expect(res.importDlgHasOutlinedField).toBe(true);
    expect(res.importCalled).toBe(true);
    expect(res.importFeedback).toContain('Pasta al Pesto');
    expect(res.swipeActionsCount).toBe(3);
    expect(res.swipeActionsBg).toBe('rgba(0, 0, 0, 0)');
    expect(res.filteredCount).toBe(1);
    expect(res.singleRowRadius).toBe('20px');

    expect(res.recArchetype).toBe('single');
    expect(res.recHdrTop).toBeGreaterThanOrEqual(0);
    expect(res.timesHasCollapse).toBe(false);
    expect(res.instructionsHasCollapse).toBe(false);
    expect(res.ingredientsBelowTimes).toBe(true);
    expect(res.recipeTimerActive).toBe(true);
    expect(res.stepperToIngGap).toBeGreaterThanOrEqual(10);
    expect(res.firstIngHeight).toBeLessThanOrEqual(56);
    expect(res.firstIngBefore).toContain('200');
    expect(res.firstIngAfterScale).toContain('400');
    expect(res.firstIngAfterReset).toContain('200');
    expect(res.todoItemsAdded.length).toBe(3);
    expect(res.todoItemsAdded[0]).toContain('400');

    expect(res.cookArchetype).toBe('fullscreen');
    expect(res.cookHeaderActionCount).toBe(0);
    expect(res.cookHasLinearProgress).toBe(true);
    expect(res.cookHasCircularTimer).toBe(true);
    expect(res.cookHasPlayMorph).toBe(true);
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
