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
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
      #mount { max-width: 390px; margin: 0 auto; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      import '/src/cards/m3e-calendar-card.ts';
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

test('m3e-calendar-card: read-only & no-uid events hide edit icon, disable swipe, and swiped editable row clips cleanly', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 390, height: 844 });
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

    const card = document.createElement('m3e-calendar-card') as any;
    card.setConfig({
      type: 'custom:m3e-calendar-card',
      entities: ['calendar.personale', 'calendar.festivita_italia'],
    });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      callService: async () => {},
      callApi: async (_method: string, path: string) => {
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
    mount.appendChild(card);
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const rows = Array.from(card.shadowRoot!.querySelectorAll('.swipe-li')) as HTMLElement[];
    const findRow = (title: string) =>
      rows.find((li) => li.querySelector('.event-title')?.textContent?.trim() === title);

    const editableLi = findRow('Riunione Editabile')!;
    const noUidLi = findRow('Evento Senza UID')!;
    const nataleLi = findRow('Natale')!;
    const santoLi = findRow('Santo Stefano')!;

    const inspectLi = (li: HTMLElement) => ({
      hasEditBtn: Boolean(li.querySelector('.swipe-action-btn.edit')),
      hasDeleteBtn: Boolean(li.querySelector('.swipe-action-btn.delete')),
      hasActionsWrap: Boolean(li.querySelector('.swipe-actions')),
      liOverflow: getComputedStyle(li).overflow,
      liLeft: Math.round(li.getBoundingClientRect().left),
    });

    // Attempt horizontal left swipe on read-only 'Santo Stefano'
    const santoRow = santoLi.querySelector('.event-row') as HTMLElement;
    const santoBeforeX = santoRow.getBoundingClientRect().left;
    santoRow.dispatchEvent(new PointerEvent('pointerdown', { clientX: 280, clientY: 20, pointerId: 1, bubbles: true }));
    santoRow.dispatchEvent(new PointerEvent('pointermove', { clientX: 160, clientY: 20, pointerId: 1, bubbles: true }));
    santoRow.dispatchEvent(new PointerEvent('pointerup', { clientX: 160, clientY: 20, pointerId: 1, bubbles: true }));
    await card.updateComplete;
    const santoAfterX = santoRow.getBoundingClientRect().left;

    // Click 'Santo Stefano' to inspect detail popup -> must NOT have Save button, inputs readonly
    santoRow.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 250));
    const popupHdr = card.shadowRoot!.querySelector('m3e-popup-header') as any;
    const popupHasSave = Boolean(
      popupHdr?.shadowRoot?.querySelector('button')?.textContent?.toLowerCase().includes('salv') ||
        Array.from(popupHdr?.shadowRoot?.querySelectorAll('button') ?? []).some((b: any) =>
          /salv|save/i.test(b.textContent ?? ''),
        ),
    );
    const titleInputReadonly = Boolean(
      (card.shadowRoot!.querySelector('.m3-filled-field input') as HTMLInputElement | null)?.readOnly,
    );
    card._closePopup();
    await new Promise((r) => setTimeout(r, 350));

    // Verify editable row swipe opens cleanly & its .swipe-li clips strictly at the same left edge as Natale
    const editInfo = inspectLi(editableLi);
    const noUidInfo = inspectLi(noUidLi);
    const nataleInfo = inspectLi(nataleLi);
    const santoInfo = inspectLi(santoLi);

    return {
      rowCount: rows.length,
      editInfo,
      noUidInfo,
      nataleInfo,
      santoInfo,
      santoDeltaX: Math.round(santoAfterX - santoBeforeX),
      popupHasSave,
      titleInputReadonly,
    };
  });

  expect(res.rowCount).toBe(4);
  // Editable event with uid + UPDATE_EVENT + DELETE_EVENT
  expect(res.editInfo.hasEditBtn).toBe(true);
  expect(res.editInfo.hasDeleteBtn).toBe(true);
  expect(res.editInfo.liOverflow).toBe('hidden');
  expect(Math.abs(res.editInfo.liLeft - res.nataleInfo.liLeft)).toBeLessThanOrEqual(1);

  // Writable calendar event WITHOUT uid -> not editable / not deletable
  expect(res.noUidInfo.hasEditBtn).toBe(false);
  expect(res.noUidInfo.hasDeleteBtn).toBe(false);
  expect(res.noUidInfo.hasActionsWrap).toBe(false);

  // Read-only calendar events (Natale / Santo Stefano) -> no edit, no delete, no swipe movement, read-only detail popup
  expect(res.nataleInfo.hasEditBtn).toBe(false);
  expect(res.santoInfo.hasEditBtn).toBe(false);
  expect(res.santoInfo.hasDeleteBtn).toBe(false);
  expect(res.santoInfo.hasActionsWrap).toBe(false);
  expect(res.santoDeltaX).toBe(0);
  expect(res.popupHasSave).toBe(false);
  expect(res.titleInputReadonly).toBe(true);
  expect(pageErrors).toEqual([]);
});
