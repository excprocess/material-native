import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

let server: ViteDevServer;
let baseUrl: string;
const harnessPath = path.resolve(process.cwd(), 'checkbox-todo-bridge-test.html');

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
        --md-sys-color-secondary-container: #3e4759;
        --md-sys-color-on-secondary-container: #dae2f9;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-on-error: #690005;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343b;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-outline: #8e9099;
        --md-sys-color-outline-variant: #44474e;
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
        max-width: 460px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/components/m3e-checkbox.ts';
      import '/src/cards/m3e-todo-card.ts';
      import '/src/cards/m3e-calendar-card.ts';
      import '/src/editors/m3e-todo-card-editor.ts';
      import '/src/editors/m3e-calendar-card-editor.ts';
      window.__CB_TODO_READY__ = true;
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

test('m3e-checkbox: official M3 geometry (18x18, 2px radius, 2px outline, 40x40 state layer, 18x18 two-mark SVG) & states', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto(`${baseUrl}/checkbox-todo-bridge-test.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __CB_TODO_READY__?: boolean }).__CB_TODO_READY__));

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const cb = document.createElement('m3e-checkbox') as any;
    cb.label = 'Test M3 Checkbox';
    mount.appendChild(cb);
    await cb.updateComplete;

    const sr = cb.shadowRoot!;
    const container = sr.querySelector('.container') as HTMLElement;
    const outline = sr.querySelector('.outline') as HTMLElement;
    const stateLayer = sr.querySelector('.state-layer') as HTMLElement;
    const svg = sr.querySelector('svg.icon') as SVGSVGElement;
    const input = sr.querySelector('input.native-input') as HTMLInputElement;

    const cRect = container.getBoundingClientRect();
    const slRect = stateLayer.getBoundingClientRect();
    const outStyle = getComputedStyle(outline);
    const cStyle = getComputedStyle(container);
    const slStyle = getComputedStyle(stateLayer);

    // Toggle checked via native input click
    let emitted = 0;
    cb.addEventListener('m3e-change', () => {
      emitted++;
    });
    input.click();
    await cb.updateComplete;
    const checkedState = {
      checked: cb.checked,
      hasCheckedClass: container.classList.contains('checked'),
      ariaChecked: input.getAttribute('aria-checked'),
      emitted,
    };

    // Indeterminate
    cb.indeterminate = true;
    await cb.updateComplete;
    const indetState = {
      hasIndetClass: container.classList.contains('indeterminate'),
      ariaChecked: input.getAttribute('aria-checked'),
    };

    // Error
    cb.indeterminate = false;
    cb.checked = false;
    cb.error = true;
    await cb.updateComplete;
    const errorState = {
      hasErrorClass: container.classList.contains('error'),
      ariaInvalid: input.getAttribute('aria-invalid'),
    };

    // Disabled
    cb.error = false;
    cb.disabled = true;
    await cb.updateComplete;
    const disabledState = {
      hasDisabledClass: container.classList.contains('disabled'),
      inputDisabled: input.disabled,
      outlineOpacity: parseFloat(getComputedStyle(outline).opacity),
    };

    return {
      containerW: Math.round(cRect.width),
      containerH: Math.round(cRect.height),
      borderRadius: cStyle.borderTopLeftRadius,
      outlineWidth: outStyle.borderTopWidth,
      stateLayerW: Math.round(slRect.width),
      stateLayerH: Math.round(slRect.height),
      stateLayerRadius: slStyle.borderTopLeftRadius,
      svgViewBox: svg.getAttribute('viewBox'),
      hasShortMark: Boolean(svg.querySelector('.mark.short')),
      hasLongMark: Boolean(svg.querySelector('.mark.long')),
      checkedState,
      indetState,
      errorState,
      disabledState,
    };
  });

  expect(res.containerW).toBe(18);
  expect(res.containerH).toBe(18);
  expect(res.borderRadius).toBe('2px');
  expect(res.outlineWidth).toBe('2px');
  expect(res.stateLayerW).toBe(40);
  expect(res.stateLayerH).toBe(40);
  expect(res.stateLayerRadius).toBe('50%');
  expect(res.svgViewBox).toBe('0 0 18 18');
  expect(res.hasShortMark).toBe(true);
  expect(res.hasLongMark).toBe(true);
  expect(res.checkedState).toEqual({ checked: true, hasCheckedClass: true, ariaChecked: 'true', emitted: 1 });
  expect(res.indetState).toEqual({ hasIndetClass: true, ariaChecked: 'mixed' });
  expect(res.errorState).toEqual({ hasErrorClass: true, ariaInvalid: 'true' });
  expect(res.disabledState.hasDisabledClass).toBe(true);
  expect(res.disabledState.inputDisabled).toBe(true);
  expect(res.disabledState.outlineOpacity).toBeCloseTo(0.38, 1);
});

test('m3e-todo-card: multi-list native M3E filter chips, due/description metadata, sort_order, Clear Completed confirm & single-list no chips', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto(`${baseUrl}/checkbox-todo-bridge-test.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __CB_TODO_READY__?: boolean }).__CB_TODO_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const calls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    const now = new Date();
    const fmt = (delta: number) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + delta);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    const hass: any = {
      language: 'it',
      callService: async (domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ domain, service, data });
      },
      callWS: async (msg: { type: string; entity_id?: string }) => {
        if (msg.type === 'todo/item/list') {
          if (msg.entity_id === 'todo.spesa') {
            return {
              items: [
                { uid: 's1', summary: 'Pane', status: 'needs_action' },
                { uid: 's2', summary: 'Latte fresco', status: 'needs_action', due: fmt(-1), description: 'Intero 1L' },
                { uid: 's3', summary: 'Frutta', status: 'needs_action', due: fmt(0) },
                { uid: 's4', summary: 'Pasta', status: 'completed' },
              ],
            };
          }
          if (msg.entity_id === 'todo.casa') {
            return {
              items: [
                { uid: 'c1', summary: 'Bolletta luce', status: 'needs_action', due: fmt(1), description: 'Controllare IBAN' },
              ],
            };
          }
        }
        return {};
      },
      states: {
        'todo.spesa': { entity_id: 'todo.spesa', state: '3', attributes: { friendly_name: 'Spesa', supported_features: 127 } },
        'todo.casa': { entity_id: 'todo.casa', state: '1', attributes: { friendly_name: 'Casa', supported_features: 127 } },
      },
    };

    const card = document.createElement('m3e-todo-card') as any;
    card.setConfig({
      type: 'custom:m3e-todo-card',
      entities: ['todo.spesa', 'todo.casa'],
      sort_order: 'due_date',
    });
    card.hass = hass;
    mount.appendChild(card);
    await card.updateComplete;
    await wait(120);

    const sr = card.shadowRoot!;
    const chips = Array.from(sr.querySelectorAll('.todo-filter-chips .m3e-filter-chip')) as HTMLElement[];
    const chipTexts = chips.map((c) => c.textContent?.trim() ?? '');

    // Check due_date sort in todo.spesa: Latte fresco (overdue) -> Frutta (today) -> Pane (undated)
    const spesaGroup = sr.querySelector('.todo-group[data-list-id="todo.spesa"]') as HTMLElement;
    const spesaOrder = Array.from(spesaGroup.querySelectorAll('.row-title')).map((el) => el.textContent?.trim());
    const hasOverdueClass = Boolean(spesaGroup.querySelector('.row-due.is-overdue'));
    const hasDescText = (spesaGroup.textContent || '').includes('Intero 1L');

    // Filter to Casa only
    const casaChip = chips.find((c) => c.textContent?.includes('Casa'))!;
    casaChip.click();
    await card.updateComplete;
    const groupsWhenFiltered = sr.querySelectorAll('.todo-group').length;

    // Back to Tutte
    chips[0].click();
    await card.updateComplete;

    // Test Clear Completed -> opens <m3e-confirm-dialog> -> confirms -> calls todo.remove_completed_items
    const clearBtn = sr.querySelector('.clear-completed-btn') as HTMLElement;
    clearBtn.click();
    await card.updateComplete;
    const confirmDlg = sr.querySelector('m3e-confirm-dialog') as any;
    const confirmOpened = Boolean(confirmDlg?.open);
    confirmDlg.dispatchEvent(new CustomEvent('m3e-confirm', { bubbles: true, composed: true }));
    await wait(80);
    const calledClear = calls.some((c) => c.domain === 'todo' && c.service === 'remove_completed_items' && c.data.entity_id === 'todo.spesa');

    // Test Quick Due chips ("Oggi" / "Domani") in Add Task dialog
    (sr.querySelector('.add-fab-btn') as HTMLElement).click();
    await card.updateComplete;
    await wait(120);
    const quickChips = Array.from(sr.querySelectorAll('.due-quick-chips .m3e-filter-chip')).map((c) => c.textContent?.trim());

    // Test Single-list card -> zero filter chips
    const singleCard = document.createElement('m3e-todo-card') as any;
    singleCard.setConfig({ type: 'custom:m3e-todo-card', entity: 'todo.casa' });
    singleCard.hass = hass;
    mount.appendChild(singleCard);
    await singleCard.updateComplete;
    await wait(80);
    const singleChipCount = singleCard.shadowRoot!.querySelectorAll('.todo-filter-chips .m3e-filter-chip').length;

    return {
      chipTexts,
      spesaOrder,
      hasOverdueClass,
      hasDescText,
      groupsWhenFiltered,
      confirmOpened,
      calledClear,
      quickChips,
      singleChipCount,
    };
  });

  expect(res.chipTexts[0]).toBe('Tutte');
  expect(res.chipTexts.length).toBe(3);
  expect(res.spesaOrder.slice(0, 3)).toEqual(['Latte fresco', 'Frutta', 'Pane']);
  expect(res.hasOverdueClass).toBe(true);
  expect(res.hasDescText).toBe(true);
  expect(res.groupsWhenFiltered).toBe(1);
  expect(res.confirmOpened).toBe(true);
  expect(res.calledClear).toBe(true);
  expect(res.quickChips).toEqual(['Oggi', 'Domani']);
  expect(res.singleChipCount).toBe(0);
});

test('m3e-calendar-card + bridge (Event vs Task) & editors have zero header settings (IT & EN)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 850 });
  await page.goto(`${baseUrl}/checkbox-todo-bridge-test.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __CB_TODO_READY__?: boolean }).__CB_TODO_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const calls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    const makeHass = (lang: string) => ({
      language: lang,
      callService: async (domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ domain, service, data });
      },
      callWS: async () => ({}),
      callApi: async () => [],
      states: {
        'calendar.personale': { entity_id: 'calendar.personale', state: 'on', attributes: { friendly_name: 'Personale', supported_features: 7 } },
        'todo.casa': { entity_id: 'todo.casa', state: '1', attributes: { friendly_name: 'Casa', supported_features: 127 } },
      },
    });

    // 1. Calendar WITH todo_entities -> '+' shows Evento | Attività switcher, pre-fills due, saves via todo.add_item
    const calWithTodo = document.createElement('m3e-calendar-card') as any;
    calWithTodo.setConfig({
      type: 'custom:m3e-calendar-card',
      entities: ['calendar.personale'],
      todo_entities: ['todo.casa'],
    });
    calWithTodo.hass = makeHass('it');
    mount.appendChild(calWithTodo);
    await calWithTodo.updateComplete;
    calWithTodo._rangeStart = '2026-12-31';
    calWithTodo._rangeEnd = '2026-12-31';
    await calWithTodo.updateComplete;

    (calWithTodo.shadowRoot!.querySelector('.add-fab-btn') as HTMLElement).click();
    await calWithTodo.updateComplete;
    await wait(120);

    const switcherBtns = Array.from(
      calWithTodo.shadowRoot!.querySelectorAll('.cal-create-seg .m3e-seg-option'),
    ) as HTMLElement[];
    const switcherLabels = switcherBtns.map((b) => b.textContent?.trim());

    // Switch to Attività
    switcherBtns[1].click();
    await calWithTodo.updateComplete;
    const dueInput = calWithTodo.shadowRoot!.querySelector('input[type="date"]') as HTMLInputElement;
    const prefilledDue = dueInput.value;
    const titleInput = calWithTodo.shadowRoot!.querySelector('.cal-edit-body input[type="text"]') as HTMLInputElement;
    titleInput.value = 'Comprare spumante';
    titleInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await calWithTodo.updateComplete;

    // Click Save in header
    const hdr = calWithTodo.shadowRoot!.querySelector('m3e-dialog.cal-edit-dialog m3e-popup-header') as HTMLElement;
    hdr.dispatchEvent(new CustomEvent('m3e-header-card-action', { detail: { action: 'save' }, bubbles: true, composed: true }));
    await wait(120);

    const todoAddCall = calls.find((c) => c.domain === 'todo' && c.service === 'add_item');

    // 2. Calendar WITHOUT todo_entities -> '+' opens Event directly, NO switcher
    const calOnly = document.createElement('m3e-calendar-card') as any;
    calOnly.setConfig({ type: 'custom:m3e-calendar-card', entities: ['calendar.personale'] });
    calOnly.hass = makeHass('it');
    mount.appendChild(calOnly);
    await calOnly.updateComplete;
    (calOnly.shadowRoot!.querySelector('.add-fab-btn') as HTMLElement).click();
    await calOnly.updateComplete;
    await wait(80);
    const switcherCountWithoutTodo = calOnly.shadowRoot!.querySelectorAll('.cal-create-seg').length;

    // 3. Editors (IT & EN): zero m3e-popup-header-editor and zero "Pulsanti header" / "Header buttons"
    const editorChecks: Array<{ tag: string; lang: string; hasHeaderEditor: boolean; hasHeaderText: boolean }> = [];
    for (const tag of ['m3e-todo-card-editor', 'm3e-calendar-card-editor']) {
      for (const lang of ['it', 'en']) {
        const ed = document.createElement(tag) as any;
        ed.hass = makeHass(lang);
        ed.setConfig({ type: `custom:${tag.replace('-editor', '')}` });
        mount.appendChild(ed);
        await ed.updateComplete;
        const sr = ed.shadowRoot!;
        const txt = sr.textContent || '';
        editorChecks.push({
          tag,
          lang,
          hasHeaderEditor: Boolean(sr.querySelector('m3e-popup-header-editor')),
          hasHeaderText: /pulsanti header|header buttons/i.test(txt),
        });
      }
    }

    return {
      switcherLabels,
      prefilledDue,
      todoAddCall,
      switcherCountWithoutTodo,
      editorChecks,
    };
  });

  expect(res.switcherLabels).toEqual(['Evento', 'Attività']);
  expect(res.prefilledDue).toBe('2026-12-31');
  expect(res.todoAddCall?.data).toMatchObject({
    entity_id: 'todo.casa',
    item: 'Comprare spumante',
    due_date: '2026-12-31',
  });
  expect(res.switcherCountWithoutTodo).toBe(0);
  for (const check of res.editorChecks) {
    expect(check.hasHeaderEditor, `${check.tag} (${check.lang}) must not mount m3e-popup-header-editor`).toBe(false);
    expect(check.hasHeaderText, `${check.tag} (${check.lang}) must not mention header buttons`).toBe(false);
  }
});
