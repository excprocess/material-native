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
      const directEditorOpen = Boolean(card.shadowRoot!.querySelector('m3e-dialog.cal-edit-dialog[open]'));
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
      const editorOpenWhenClickingRow = Boolean(card.shadowRoot!.querySelector('m3e-dialog.cal-edit-dialog[open]'));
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
      const transitionedToEditor = Boolean(card.shadowRoot!.querySelector('m3e-dialog.cal-edit-dialog[open]'));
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

test('m3e-calendar-card upgrades: Edit X symmetry, circular Event View buttons, smooth chevron/grid morph, full outside-month grid + continuous range, todo + Alexa multi-reminder + template sensor', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/__cal_test__`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => (window as unknown as { __CAL_READY__?: boolean }).__CAL_READY__ === true,
  );

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const todoCalls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    const alexaSortedActive = JSON.stringify([
      [
        'rem-1',
        {
          id: 'rem-1',
          reminderLabel: 'Prendere vitamine',
          alarmTime: new Date(2026, 11, 30, 8, 30, 0).getTime(),
          status: 'ON',
          recurringPattern: 'FREQ=DAILY',
        },
      ],
      [
        'rem-2',
        {
          id: 'rem-2',
          reminderLabel: 'Chiamare dentista',
          alarmTime: new Date(2026, 11, 31, 15, 0, 0).getTime(),
          status: 'ON',
        },
      ],
      [
        'rem-3',
        {
          id: 'rem-3',
          reminderLabel: 'Ritirare pacco',
          originalDate: '2027-01-02',
          originalTime: '11:15:00.000',
          status: 'ON',
        },
      ],
    ]);

    const hass: any = {
      language: 'it',
      themes: { darkMode: true },
      callService: async (domain: string, service: string, data: Record<string, unknown>) => {
        todoCalls.push({ domain, service, data });
      },
      callWS: async () => ({}),
      callApi: async (_m: string, path: string) => {
        if (path.includes('calendar.personale')) {
          return [
            {
              summary: 'Cena di Capodanno',
              uid: 'ev-nye-1',
              location: 'Casa',
              start: { dateTime: '2026-12-31T20:00:00' },
              end: { dateTime: '2026-12-31T23:30:00' },
            },
          ];
        }
        return [];
      },
      connection: {
        subscribeMessage: async (cb: (ev: unknown) => void, msg: { type: string; entity_id?: string }) => {
          if (msg.type === 'todo/item/subscribe' && msg.entity_id === 'todo.casa') {
            cb({
              items: [
                { uid: 'td-1', summary: 'Pagare bolletta', status: 'needs_action', due: '2026-12-30' },
                { uid: 'td-2', summary: 'Spesa cenone', status: 'needs_action', due: '2026-12-31T10:30:00' },
                { uid: 'td-done', summary: 'Già fatto', status: 'completed', due: '2026-12-30' },
              ],
            });
          }
          return () => {};
        },
      },
      states: {
        'calendar.personale': {
          entity_id: 'calendar.personale',
          state: 'on',
          attributes: { friendly_name: 'Personale', supported_features: 7 },
        },
        'todo.casa': {
          entity_id: 'todo.casa',
          state: '2',
          attributes: { friendly_name: 'Casa' },
        },
        'sensor.echo_dot_next_reminder': {
          entity_id: 'sensor.echo_dot_next_reminder',
          state: new Date(2026, 11, 30, 8, 30, 0).toISOString(),
          attributes: {
            friendly_name: 'Echo Dot next reminder',
            device_class: 'timestamp',
            sorted_active: alexaSortedActive,
          },
        },
        'sensor.scadenza_bollo': {
          entity_id: 'sensor.scadenza_bollo',
          state: new Date(2027, 0, 1, 9, 0, 0).toISOString(),
          attributes: {
            friendly_name: 'Scadenza bollo auto',
            device_class: 'timestamp',
          },
        },
      },
    };

    const card = document.createElement('m3e-calendar-card') as any;
    card.setConfig({
      type: 'custom:m3e-calendar-card',
      entities: ['calendar.personale'],
      todo_entities: ['todo.casa'],
      sensor_entities: ['sensor.echo_dot_next_reminder', 'sensor.scadenza_bollo'],
      date_picker_mode: 'full',
      default_view: 'chronological',
    });
    card.hass = hass;
    mount.appendChild(card);
    await card.updateComplete;
    await wait(120);

    // Force Dec 2026 view to test full 7-col grid + outside-month Jan 1,2,3 + cross-month range 30 Dec -> 2 Jan
    card._viewYear = 2026;
    card._viewMonth = 11;
    card._rangeStart = '2026-12-30';
    card._rangeEnd = '2027-01-02';
    card._pickingEnd = false;
    await card._ensureEventsFetched(true);
    await card.updateComplete;
    await wait(80);

    const sr = card.shadowRoot!;
    const allCells = Array.from(sr.querySelectorAll('.cal-days-grid .day-cell')) as HTMLElement[];
    const jan1Cell = sr.querySelector('.day-cell[data-date="2027-01-01"]') as HTMLElement | null;
    const jan2Cell = sr.querySelector('.day-cell[data-date="2027-01-02"]') as HTMLElement | null;
    const jan3Cell = sr.querySelector('.day-cell[data-date="2027-01-03"]') as HTMLElement | null;
    const dec30Cell = sr.querySelector('.day-cell[data-date="2026-12-30"]') as HTMLElement | null;
    const dec31Cell = sr.querySelector('.day-cell[data-date="2026-12-31"]') as HTMLElement | null;

    const rangeContinuous = {
      totalCells: allCells.length,
      divisibleBy7: allCells.length % 7 === 0,
      hasJan123: Boolean(jan1Cell && jan2Cell && jan3Cell),
      jan1Outside: Boolean(jan1Cell?.classList.contains('outside-month')),
      dec30Band: Boolean(dec30Cell?.querySelector('.range-band.band-start')),
      dec31Band: Boolean(dec31Cell?.querySelector('.range-band.band-mid')),
      jan1Band: Boolean(jan1Cell?.querySelector('.range-band.band-mid')),
      jan2Band: Boolean(jan2Cell?.querySelector('.range-band.band-end')),
      jan2Selected: Boolean(jan2Cell?.querySelector('.day-btn.selected')),
    };

    // Check rendered titles in range 2026-12-30..2027-01-02
    const rowTitles = Array.from(sr.querySelectorAll('.event-title')).map((el) => el.textContent?.trim() ?? '');
    const todoCheckboxes = sr.querySelectorAll('m3e-checkbox.event-todo-check').length;

    // 1. Open editable event -> verify circular Edit & Delete buttons in Event View header
    const editableRow = Array.from(sr.querySelectorAll('.event-row')).find((el) =>
      el.textContent?.includes('Cena di Capodanno'),
    ) as HTMLElement;
    editableRow.click();
    await card.updateComplete;
    await wait(240);

    const detailHdr = sr.querySelector('m3e-dialog.event-detail-dialog m3e-popup-header') as HTMLElement;
    const detailBtns = Array.from(detailHdr.shadowRoot!.querySelectorAll('.m3e-ph-actions .m3e-ph-btn')) as HTMLElement[];
    const detailBtnShapes = detailBtns.map((btn) => {
      const r = btn.getBoundingClientRect();
      const br = parseFloat(getComputedStyle(btn).borderTopLeftRadius);
      return { w: Math.round(r.width), h: Math.round(r.height), br: Math.round(br) };
    });

    // Click Edit button -> transition to Edit event popup -> verify X equidistant from top & left
    detailBtns[0].click();
    await card.updateComplete;
    await wait(320);

    const editDlg = sr.querySelector('m3e-dialog.cal-edit-dialog') as HTMLElement;
    const editSurface = editDlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const editHdr = editDlg.querySelector('m3e-popup-header') as HTMLElement;
    const editCloseBtn = editHdr.shadowRoot!.querySelector('.m3e-ph-lead-btn') as HTMLElement;
    const sRect = editSurface.getBoundingClientRect();
    const cRect = editCloseBtn.getBoundingClientRect();
    const editXInsets = {
      top: Math.round(cRect.top - sRect.top),
      left: Math.round(cRect.left - sRect.left),
      diff: Math.abs(cRect.top - sRect.top - (cRect.left - sRect.left)),
    };

    // Close edit popup
    editCloseBtn.click();
    await card.updateComplete;
    await wait(320);

    // 2. Open an Alexa reminder in Event View -> verify read-only (0 Edit/Delete header buttons)
    const reminderRow = Array.from(sr.querySelectorAll('.event-row')).find((el) =>
      el.textContent?.includes('Prendere vitamine'),
    ) as HTMLElement;
    reminderRow.click();
    await card.updateComplete;
    await wait(240);
    const remHdr = sr.querySelector('m3e-dialog.event-detail-dialog m3e-popup-header') as HTMLElement;
    const remActionCount = remHdr.shadowRoot!.querySelectorAll('.m3e-ph-actions .m3e-ph-btn').length;
    const remDetailText = sr.querySelector('m3e-dialog.event-detail-dialog')?.textContent || '';
    (remHdr.shadowRoot!.querySelector('.m3e-ph-lead-btn') as HTMLElement).click();
    await wait(320);

    // 3. Compact mode: symmetrical SVG chevron + animated week <-> month expansion with intermediate frame
    card.setConfig({
      type: 'custom:m3e-calendar-card',
      entities: ['calendar.personale'],
      todo_entities: ['todo.casa'],
      sensor_entities: ['sensor.echo_dot_next_reminder', 'sensor.scadenza_bollo'],
      date_picker_mode: 'compact',
    });
    await card.updateComplete;
    await wait(80);
    const expandBtn = sr.querySelector('.compact-expand-btn') as HTMLElement;
    const hasSvgChevron = Boolean(expandBtn.querySelector('svg.compact-chevron-svg path'));
    const compactBody = sr.querySelector('.cal-compact-body') as HTMLElement;
    const hWeek = Math.round(compactBody.getBoundingClientRect().height);
    expandBtn.click();
    await card.updateComplete;
    await wait(60);
    const hMid = Math.round(compactBody.getBoundingClientRect().height);
    await wait(260);
    const hMonth = Math.round(compactBody.getBoundingClientRect().height);

    return {
      rangeContinuous,
      rowTitles,
      todoCheckboxes,
      detailBtnShapes,
      editXInsets,
      remActionCount,
      remDetailText,
      hasSvgChevron,
      hWeek,
      hMid,
      hMonth,
      todoCallsCount: todoCalls.length,
    };
  });

  // 1. Edit event X symmetry
  expect(res.editXInsets.diff).toBeLessThanOrEqual(2);

  // 2. Event View circular buttons
  expect(res.detailBtnShapes.length).toBe(2);
  for (const s of res.detailBtnShapes) {
    expect(Math.abs(s.w - s.h)).toBeLessThanOrEqual(1);
    expect(s.br).toBeGreaterThanOrEqual(Math.floor(s.w / 2) - 1);
  }

  // 3. Symmetrical SVG chevron + smooth intermediate frame on expand
  expect(res.hasSvgChevron).toBe(true);
  expect(res.hMonth).toBeGreaterThan(res.hWeek + 100);
  expect(res.hMid).toBeGreaterThan(res.hWeek);
  expect(res.hMid).toBeLessThan(res.hMonth);

  // 4. Full 7-col month grid + continuous cross-month range band
  expect(res.rangeContinuous.divisibleBy7).toBe(true);
  expect(res.rangeContinuous.hasJan123).toBe(true);
  expect(res.rangeContinuous.jan1Outside).toBe(true);
  expect(res.rangeContinuous.dec30Band).toBe(true);
  expect(res.rangeContinuous.dec31Band).toBe(true);
  expect(res.rangeContinuous.jan1Band).toBe(true);
  expect(res.rangeContinuous.jan2Band).toBe(true);
  expect(res.rangeContinuous.jan2Selected).toBe(true);

  // 5. Extra sources: todo.casa (2 active tasks), Alexa sorted_active (all 3 reminders), template timestamp sensor
  expect(res.todoCheckboxes).toBe(2);
  expect(res.rowTitles).toContain('Pagare bolletta');
  expect(res.rowTitles).toContain('Spesa cenone');
  expect(res.rowTitles).not.toContain('Già fatto');
  expect(res.rowTitles).toContain('Prendere vitamine');
  expect(res.rowTitles).toContain('Chiamare dentista');
  expect(res.rowTitles).toContain('Ritirare pacco');
  expect(res.rowTitles).toContain('Scadenza bollo auto');
  expect(res.remActionCount).toBe(0);
  expect(res.remDetailText).toContain('Echo Dot');

  expect(pageErrors).toEqual([]);
});

test('m3e-calendar-card: Mealie mealplan auto-detect, delete_mealplan (Event View + swipe + confirm), update_mealplan -> plan-dialog, Open recipe -> recipe-dialog, non-Mealie read-only guard', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 1280, height: 800 });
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

    const serviceCalls: Array<{ domain: string; service: string; data: any }> = [];
    let mealDeleted = false;

    const hass: any = {
      language: 'it',
      themes: { darkMode: true },
      entities: {
        'calendar.mealie_dinner': { platform: 'mealie' },
        'calendar.festivita_italia': { platform: 'holiday' },
      },
      services: {
        mealie: {
          get_mealplan: {},
          delete_mealplan: {},
          update_mealplan: {},
          get_recipe: {},
        },
      },
      callWS: async (msg: any) => {
        if (msg?.type === 'config_entries/get' && msg?.domain === 'mealie') {
          return [{ entry_id: 'cfg-mealie-99', state: 'loaded' }];
        }
        return [];
      },
      callService: async (domain: string, service: string, data: any) => {
        serviceCalls.push({ domain, service, data });
        if (domain === 'mealie' && service === 'get_mealplan') {
          if (mealDeleted) return { response: { mealplan: [] } };
          return {
            response: {
              mealplan: [
                {
                  entry_id: 4242,
                  entry_date: todayKey,
                  entry_type: 'dinner',
                  recipe: {
                    recipe_id: 'rec-pasta',
                    slug: 'pasta-al-ragu',
                    name: 'Pasta al Ragù',
                    recipe_servings: 4,
                    ingredients: [{ quantity: 320, unit: 'g', food: { name: 'rigatoni' } }],
                    instructions: [{ text: 'Cuoci la pasta e condisci.' }],
                  },
                },
              ],
            },
          };
        }
        if (domain === 'mealie' && service === 'delete_mealplan') {
          mealDeleted = true;
          return {};
        }
        if (domain === 'mealie' && service === 'get_recipe') {
          return {
            response: {
              recipe: {
                recipe_id: 'rec-pasta',
                slug: 'pasta-al-ragu',
                name: 'Pasta al Ragù',
                recipe_servings: 4,
                ingredients: [{ quantity: 320, unit: 'g', food: { name: 'rigatoni' } }],
                instructions: [{ text: 'Cuoci la pasta e condisci.' }],
              },
            },
          };
        }
        return {};
      },
      callApi: async (_method: string, path: string) => {
        if (path.includes('calendar.mealie_dinner')) {
          if (mealDeleted) return [];
          return [
            {
              summary: 'Pasta al Ragù',
              start: { date: todayKey },
              end: { date: tomKey },
            },
          ];
        }
        if (path.includes('calendar.festivita_italia')) {
          return [
            {
              summary: 'Capodanno',
              uid: 'hol-1',
              start: { date: todayKey },
              end: { date: tomKey },
            },
          ];
        }
        return [];
      },
      states: {
        'calendar.mealie_dinner': {
          entity_id: 'calendar.mealie_dinner',
          state: 'on',
          attributes: { friendly_name: 'Mealie Dinner', supported_features: 0 },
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
      entities: ['calendar.mealie_dinner', 'calendar.festivita_italia'],
    });
    card.hass = hass;
    mount.appendChild(card);
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 200));

    const rows = Array.from(card.shadowRoot!.querySelectorAll('.swipe-li')) as HTMLElement[];
    const mealieLi = rows.find((li) => (li.textContent ?? '').includes('Pasta al Ragù'))!;
    const holidayLi = rows.find((li) => (li.textContent ?? '').includes('Capodanno'))!;

    const mealieSwipeHasDelete = Boolean(mealieLi.querySelector('.swipe-action-btn.delete'));
    const mealieSwipeHasEdit = Boolean(mealieLi.querySelector('.swipe-action-btn.edit'));
    const holidaySwipeActions = holidayLi.querySelectorAll('.swipe-action-btn').length;

    // 1. Open Holiday Event View -> zero Edit/Delete actions
    (holidayLi.querySelector('.event-row') as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 200));
    const holHdr = card.shadowRoot!.querySelector('.event-detail-dialog m3e-popup-header') as any;
    const holidayDetailActionCount = (holHdr?.defaultActions ?? []).length;
    (holHdr?.shadowRoot?.querySelector('button') as HTMLButtonElement | null)?.click();
    await new Promise((r) => setTimeout(r, 360));

    // 2. Open Mealie Event View -> has Edit + Delete circular buttons + Open recipe button
    (mealieLi.querySelector('.event-row') as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 220));
    const mealHdr = card.shadowRoot!.querySelector('.event-detail-dialog m3e-popup-header') as any;
    const mealDetailActionIds = (mealHdr?.defaultActions ?? []).map((a: any) => a.id);
    const openRecipeBtn = card.shadowRoot!.querySelector('.mealie-open-recipe-btn') as HTMLButtonElement | null;
    const hasOpenRecipeBtn = Boolean(openRecipeBtn);

    // 3. Click Open recipe -> mounts <m3e-mealie-recipe-dialog>
    openRecipeBtn?.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 220));
    const recipeDlg = card.shadowRoot!.querySelector('m3e-mealie-recipe-dialog') as any;
    const openedRecipeDialog = Boolean(recipeDlg?.open);
    recipeDlg?.dispatchEvent(new CustomEvent('m3e-close'));
    await new Promise((r) => setTimeout(r, 360));

    // 4. Click swipe Edit on Mealie row -> opens <m3e-mealie-plan-dialog> (NOT generic edit form)
    (mealieLi.querySelector('.swipe-action-btn.edit') as HTMLButtonElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 220));
    const planDlg = card.shadowRoot!.querySelector('m3e-mealie-plan-dialog') as any;
    const openedPlanDialog = Boolean(planDlg?.open);
    const openedGenericEditForm = Boolean(card.shadowRoot!.querySelector('.event-popup-dialog'));
    planDlg?.dispatchEvent(new CustomEvent('m3e-close'));
    await new Promise((r) => setTimeout(r, 360));

    // 5. Click swipe Delete -> opens <m3e-confirm-dialog> -> confirm calls mealie.delete_mealplan with exact { config_entry_id, entry_id } and removes event
    (mealieLi.querySelector('.swipe-action-btn.delete') as HTMLButtonElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 150));
    const confirmDlg = card.shadowRoot!.querySelector('m3e-confirm-dialog.mealie-swipe-confirm-dialog') as any;
    const confirmOpened = Boolean(confirmDlg?.open);
    confirmDlg?.dispatchEvent(new CustomEvent('m3e-confirm'));
    await new Promise((r) => setTimeout(r, 260));

    const remainingTitles = Array.from(card.shadowRoot!.querySelectorAll('.event-row')).map((r) =>
      (r.textContent ?? '').trim(),
    );
    const deleteCall = serviceCalls.find((c) => c.domain === 'mealie' && c.service === 'delete_mealplan');

    card.remove();
    return {
      mealieSwipeHasDelete,
      mealieSwipeHasEdit,
      holidaySwipeActions,
      holidayDetailActionCount,
      mealDetailActionIds,
      hasOpenRecipeBtn,
      openedRecipeDialog,
      openedPlanDialog,
      openedGenericEditForm,
      confirmOpened,
      deleteCall,
      remainingTitles,
    };
  });

  expect(res.mealieSwipeHasDelete).toBe(true);
  expect(res.mealieSwipeHasEdit).toBe(true);
  expect(res.holidaySwipeActions).toBe(0);
  expect(res.holidayDetailActionCount).toBe(0);
  expect(res.mealDetailActionIds).toEqual(['edit', 'delete']);
  expect(res.hasOpenRecipeBtn).toBe(true);
  expect(res.openedRecipeDialog).toBe(true);
  expect(res.openedPlanDialog).toBe(true);
  expect(res.openedGenericEditForm).toBe(false);
  expect(res.confirmOpened).toBe(true);
  expect(res.deleteCall).toEqual({
    domain: 'mealie',
    service: 'delete_mealplan',
    data: { config_entry_id: 'cfg-mealie-99', entry_id: 4242 },
  });
  expect(res.remainingTitles.some((t) => t.includes('Pasta al Ragù'))).toBe(false);
  expect(res.remainingTitles.some((t) => t.includes('Capodanno'))).toBe(true);
  expect(pageErrors).toEqual([]);
});
