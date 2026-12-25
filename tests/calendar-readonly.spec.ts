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
        --md-sys-color-primary: #a8c7fa;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1e1f24;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { max-width: 420px; margin: 0 auto; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-calendar-card.ts';
      import '/src/editors/m3e-calendar-card-editor.ts';
      window.__CAL_READY__ = true;
    </script>
  </body>
</html>`;

test.beforeAll(async () => {
  viteServer = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-test-cal',
    root: process.cwd(),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
    plugins: [
      {
        name: 'm3e-calendar-readonly-sandbox',
        configureServer(server) {
          server.middlewares.use('/__cal_test__', (_req, res) => {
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
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
]) {
  test(`m3e-calendar-card (${vp.name} ${vp.width}x${vp.height}): edit pencil (features 3 & 7), read-only guard, event detail sub-popup, and date_picker_mode`, async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto(`${baseUrl}/__cal_test__`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => (window as unknown as { __CAL_READY__?: boolean }).__CAL_READY__ === true,
    );

    const res = await page.evaluate(async () => {
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';

      const today = new Date();
      const y = today.getFullYear();
      const m = String(today.getMonth() + 1).padStart(2, '0');
      const d = String(today.getDate()).padStart(2, '0');
      const todayKey = `${y}-${m}-${d}`;
      const tomorrow = new Date(y, today.getMonth(), today.getDate() + 1);
      const tomKey = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;

      const hass: any = {
        language: 'it',
        themes: { darkMode: true },
        callService: async () => {},
        callWS: async () => {},
        callApi: async (_method: string, path: string) => {
          if (path.includes('calendar.tv')) {
            return [
              {
                summary: 'Serie TV',
                uid: 'ev-tv-1',
                location: 'Salotto',
                description: 'Episodio finale stagione 2',
                rrule: 'FREQ=WEEKLY',
                start: { dateTime: `${todayKey}T20:30:00` },
                end: { dateTime: `${todayKey}T22:30:00` },
              },
            ];
          }
          if (path.includes('calendar.personale')) {
            return [
              {
                summary: 'Riunione Editabile',
                uid: 'ev-writable-1',
                start: { dateTime: `${todayKey}T10:00:00` },
                end: { dateTime: `${todayKey}T11:00:00` },
              },
              {
                summary: 'Evento Senza UID',
                start: { dateTime: `${todayKey}T12:00:00` },
                end: { dateTime: `${todayKey}T13:00:00` },
              },
            ];
          }
          if (path.includes('calendar.festivita_italia')) {
            return [
              {
                summary: 'Natale',
                uid: 'hol-25',
                start: { date: todayKey },
                end: { date: tomKey },
              },
              {
                summary: 'Santo Stefano',
                uid: 'hol-26',
                start: { date: todayKey },
                end: { date: tomKey },
              },
            ];
          }
          return [];
        },
        states: {
          'calendar.tv': {
            entity_id: 'calendar.tv',
            state: 'on',
            attributes: { friendly_name: 'Tv', supported_features: 3 },
          },
          'calendar.personale': {
            entity_id: 'calendar.personale',
            state: 'on',
            attributes: { friendly_name: 'Personale', supported_features: 7 },
          },
          'calendar.festivita_italia': {
            entity_id: 'calendar.festivita_italia',
            state: 'on',
            attributes: { friendly_name: 'Festività in Italia', supported_features: 0 },
          },
        },
      };

      const card = document.createElement('m3e-calendar-card') as any;
      card.setConfig({
        type: 'custom:m3e-calendar-card',
        entities: ['calendar.tv', 'calendar.personale', 'calendar.festivita_italia'],
      });
      card.hass = hass;
      mount.appendChild(card);
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 350));

      const rows = Array.from(card.shadowRoot!.querySelectorAll('.swipe-li')) as HTMLElement[];
      const findRow = (title: string) =>
        rows.find((li) => li.querySelector('.event-title')?.textContent?.trim() === title)!;

      const tvLi = findRow('Serie TV');
      const editableLi = findRow('Riunione Editabile');
      const noUidLi = findRow('Evento Senza UID');
      const santoLi = findRow('Santo Stefano');

      const inspectLi = (li: HTMLElement) => ({
        hasEditBtn: Boolean(li.querySelector('.swipe-action-btn.edit')),
        hasDeleteBtn: Boolean(li.querySelector('.swipe-action-btn.delete')),
        hasActionsWrap: Boolean(li.querySelector('.swipe-actions')),
        liOverflow: getComputedStyle(li).overflow,
      });

      const tvInfo = inspectLi(tvLi);
      const editInfo = inspectLi(editableLi);
      const noUidInfo = inspectLi(noUidLi);
      const santoInfo = inspectLi(santoLi);

      // 1. Read-only swipe attempt stays at 0px
      const santoRow = santoLi.querySelector('.event-row') as HTMLElement;
      const santoBeforeX = santoRow.getBoundingClientRect().left;
      santoRow.dispatchEvent(new PointerEvent('pointerdown', { clientX: 280, clientY: 20, pointerId: 1, bubbles: true }));
      santoRow.dispatchEvent(new PointerEvent('pointermove', { clientX: 160, clientY: 20, pointerId: 1, bubbles: true }));
      santoRow.dispatchEvent(new PointerEvent('pointerup', { clientX: 160, clientY: 20, pointerId: 1, bubbles: true }));
      await card.updateComplete;
      const santoDeltaX = Math.round(santoRow.getBoundingClientRect().left - santoBeforeX);

      // 2. Click pencil directly on features=3 event -> opens Editor directly
      (tvLi.querySelector('.swipe-action-btn.edit') as HTMLButtonElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 200));
      const directEditorOpen = Boolean(card.shadowRoot!.querySelector('dialog.m3e-dialog[open]'));
      const directEditorTitle =
        (card.shadowRoot!.querySelector('.m3-filled-field input') as HTMLInputElement | null)?.value ?? '';
      card._closePopup();
      await new Promise((r) => setTimeout(r, 320));

      // 3. Click editable event row -> opens NEW Event Detail sub-popup (NOT editor)
      (tvLi.querySelector('.event-row') as HTMLElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 200));
      const detailDlg = card.shadowRoot!.querySelector('m3e-dialog.event-detail-dialog') as any;
      const detailOpenForEditable = Boolean(detailDlg?.open);
      const editorOpenWhenClickingRow = Boolean(card.shadowRoot!.querySelector('dialog.m3e-dialog[open]'));
      const detailText = card.shadowRoot!.querySelector('.event-detail-body')?.textContent ?? '';
      const detailHdrForEdit = card.shadowRoot!.querySelector(
        'm3e-dialog.event-detail-dialog m3e-popup-header',
      ) as HTMLElement | null;
      const editActionBtn = detailHdrForEdit?.shadowRoot?.querySelector(
        'button[aria-label="Modifica"], button[aria-label="Edit"]',
      ) as HTMLButtonElement | null;
      const deleteActionBtn = detailHdrForEdit?.shadowRoot?.querySelector(
        'button[aria-label="Elimina"], button[aria-label="Delete"]',
      ) as HTMLButtonElement | null;
      const detailHasEdit = Boolean(editActionBtn);
      const detailHasDelete = Boolean(deleteActionBtn);

      // Click 'Modifica' inside detail sub-popup header -> transitions to pre-filled editor
      editActionBtn!.click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 200));
      const transitionedToEditor = Boolean(card.shadowRoot!.querySelector('dialog.m3e-dialog[open]'));
      const transitionedTitle =
        (card.shadowRoot!.querySelector('.m3-filled-field input') as HTMLInputElement | null)?.value ?? '';
      card._closePopup();
      await new Promise((r) => setTimeout(r, 320));

      // 4. Switch to Timeline view & click read-only 'Santo Stefano' -> opens Detail sub-popup with ZERO Edit/Delete buttons
      const segBtns = Array.from(card.shadowRoot!.querySelectorAll('.m3e-seg-option')) as HTMLButtonElement[];
      segBtns[1]?.click();
      await card.updateComplete;
      const timelineRows = Array.from(card.shadowRoot!.querySelectorAll('.swipe-li')) as HTMLElement[];
      const santoTimeline = timelineRows.find(
        (li) => li.querySelector('.event-title')?.textContent?.trim() === 'Santo Stefano',
      )!;
      (santoTimeline.querySelector('.event-row') as HTMLElement).click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 200));
      const detailOpenForReadonly = Boolean(
        (card.shadowRoot!.querySelector('m3e-dialog.event-detail-dialog') as any)?.open,
      );
      const detailHdrRo = card.shadowRoot!.querySelector('m3e-dialog.event-detail-dialog m3e-popup-header') as HTMLElement | null;
      const readonlyDetailHasActions = Boolean(
        detailHdrRo?.shadowRoot?.querySelector(
          'button[aria-label="Modifica"], button[aria-label="Edit"], button[aria-label="Elimina"], button[aria-label="Delete"]',
        ),
      );
      // Close via header X button
      const detailHdr = card.shadowRoot!.querySelector('m3e-dialog.event-detail-dialog m3e-popup-header') as any;
      const closeBtn = detailHdr?.shadowRoot?.querySelector('button.close-btn, button') as HTMLButtonElement | null;
      closeBtn?.click();
      await new Promise((r) => setTimeout(r, 450));
      const detailClosedAfterX = !card.shadowRoot!.querySelector('m3e-dialog.event-detail-dialog');

      // 5. date_picker_mode: full vs compact vs hidden (compare in same 'Calendars' view)
      segBtns[0]?.click();
      await card.updateComplete;
      const fullDayCount = card.shadowRoot!.querySelectorAll('.cal-days-grid .day-btn').length;
      const fullHeight = Math.round(card.getBoundingClientRect().height);

      card.setConfig({
        type: 'custom:m3e-calendar-card',
        entities: ['calendar.tv', 'calendar.personale', 'calendar.festivita_italia'],
        date_picker_mode: 'compact',
      });
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 200));
      const compactDayCount = card.shadowRoot!.querySelectorAll('.cal-week-strip .day-btn').length;
      const compactHeight = Math.round(card.getBoundingClientRect().height);

      // Navigate week next -> Today chip appears
      const nextWeekBtn = card.shadowRoot!.querySelector(
        '.cal-compact-header button[aria-label*="Settimana successiva"]',
      ) as HTMLButtonElement;
      nextWeekBtn?.click();
      await card.updateComplete;
      const hasTodayChipAfterShift = Boolean(card.shadowRoot!.querySelector('.compact-today-chip'));
      // Jump back to today
      (card.shadowRoot!.querySelector('.compact-today-chip') as HTMLButtonElement)?.click();
      await card.updateComplete;

      // Expand month temporarily on-demand
      const expandBtn = card.shadowRoot!.querySelector('.compact-expand-btn') as HTMLButtonElement;
      expandBtn?.click();
      await card.updateComplete;
      const expandedMonthDays = card.shadowRoot!.querySelectorAll('.cal-days-grid .day-btn').length;
      expandBtn?.click();
      await card.updateComplete;
      const collapsedWeekDays = card.shadowRoot!.querySelectorAll('.cal-week-strip .day-btn').length;

      // Hidden mode
      card.setConfig({
        type: 'custom:m3e-calendar-card',
        entities: ['calendar.tv', 'calendar.personale', 'calendar.festivita_italia'],
        date_picker_mode: 'hidden',
      });
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 200));
      const hiddenHasHeader = Boolean(card.shadowRoot!.querySelector('.cal-header'));
      const hiddenHasGrid = Boolean(card.shadowRoot!.querySelector('.cal-grid-wrap'));
      const hiddenHasCompact = Boolean(card.shadowRoot!.querySelector('.cal-compact-wrap'));
      const hiddenEventCount = card.shadowRoot!.querySelectorAll('.swipe-li').length;
      // Clicking an event in hidden mode still opens detail sub-popup
      (card.shadowRoot!.querySelector('.swipe-li .event-row') as HTMLElement)?.click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 150));
      const hiddenClickOpensDetail = Boolean(
        (card.shadowRoot!.querySelector('m3e-dialog.event-detail-dialog') as any)?.open,
      );

      // 6. Editor exposes date_picker_mode with 3 options and emits config-changed
      const editor = document.createElement('m3e-calendar-card-editor') as any;
      editor.hass = hass;
      editor.setConfig({ type: 'custom:m3e-calendar-card' });
      mount.appendChild(editor);
      await editor.updateComplete;
      const haForm = editor.shadowRoot!.querySelector('ha-form') as any;
      const pickerField = (haForm?.schema ?? []).find((s: any) => s.name === 'date_picker_mode');
      const pickerOptions = (pickerField?.selector?.select?.options ?? []).map((o: any) => o.value);
      let emittedMode = '';
      editor.addEventListener('config-changed', (ev: CustomEvent) => {
        emittedMode = ev.detail?.config?.date_picker_mode ?? '';
      });
      haForm.dispatchEvent(
        new CustomEvent('value-changed', {
          detail: { value: { ...editor._config, date_picker_mode: 'compact' } },
          bubbles: true,
        }),
      );

      card.remove();
      editor.remove();

      return {
        tvInfo,
        editInfo,
        noUidInfo,
        santoInfo,
        santoDeltaX,
        directEditorOpen,
        directEditorTitle,
        detailOpenForEditable,
        editorOpenWhenClickingRow,
        detailText,
        detailHasEdit,
        detailHasDelete,
        transitionedToEditor,
        transitionedTitle,
        detailOpenForReadonly,
        readonlyDetailHasActions,
        detailClosedAfterX,
        fullDayCount,
        fullHeight,
        compactDayCount,
        compactHeight,
        hasTodayChipAfterShift,
        expandedMonthDays,
        collapsedWeekDays,
        hiddenHasHeader,
        hiddenHasGrid,
        hiddenHasCompact,
        hiddenEventCount,
        hiddenClickOpensDetail,
        pickerOptions,
        emittedMode,
      };
    });

    // 1. Features 3 & 7 show BOTH edit & delete; no-uid & read-only hide both
    expect(res.tvInfo.hasEditBtn).toBe(true);
    expect(res.tvInfo.hasDeleteBtn).toBe(true);
    expect(res.editInfo.hasEditBtn).toBe(true);
    expect(res.editInfo.hasDeleteBtn).toBe(true);
    expect(res.editInfo.liOverflow).toBe('hidden');
    expect(res.noUidInfo.hasEditBtn).toBe(false);
    expect(res.noUidInfo.hasDeleteBtn).toBe(false);
    expect(res.noUidInfo.hasActionsWrap).toBe(false);
    expect(res.santoInfo.hasEditBtn).toBe(false);
    expect(res.santoInfo.hasDeleteBtn).toBe(false);
    expect(res.santoInfo.hasActionsWrap).toBe(false);
    expect(res.santoDeltaX).toBe(0);

    // Direct pencil swipe action opens editor
    expect(res.directEditorOpen).toBe(true);
    expect(res.directEditorTitle).toBe('Serie TV');

    // 2. Event detail sub-popup (editable + transition to edit + read-only in Timeline)
    expect(res.detailOpenForEditable).toBe(true);
    expect(res.editorOpenWhenClickingRow).toBe(false);
    expect(res.detailText).toContain('Tv');
    expect(res.detailText).toContain('Salotto');
    expect(res.detailText).toContain('Episodio finale stagione 2');
    expect(res.detailText).toContain('Ogni settimana');
    expect(res.detailText).toContain('2h');
    expect(res.detailHasEdit).toBe(true);
    expect(res.detailHasDelete).toBe(true);
    expect(res.transitionedToEditor).toBe(true);
    expect(res.transitionedTitle).toBe('Serie TV');

    expect(res.detailOpenForReadonly).toBe(true);
    expect(res.readonlyDetailHasActions).toBe(false);
    expect(res.detailClosedAfterX).toBe(true);

    // 3. Date picker modes + editor
    expect(res.fullDayCount).toBeGreaterThanOrEqual(28);
    expect(res.compactDayCount).toBe(7);
    expect(res.compactHeight).toBeLessThan(res.fullHeight - 100);
    expect(res.hasTodayChipAfterShift).toBe(true);
    expect(res.expandedMonthDays).toBeGreaterThanOrEqual(28);
    expect(res.collapsedWeekDays).toBe(7);

    expect(res.hiddenHasHeader).toBe(false);
    expect(res.hiddenHasGrid).toBe(false);
    expect(res.hiddenHasCompact).toBe(false);
    expect(res.hiddenEventCount).toBe(5);
    expect(res.hiddenClickOpensDetail).toBe(true);

    expect(res.pickerOptions).toEqual(['full', 'compact', 'hidden']);
    expect(res.emittedMode).toBe('compact');

    expect(pageErrors).toEqual([]);
  });
}
