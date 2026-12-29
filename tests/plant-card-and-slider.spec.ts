import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

let server: ViteDevServer;
let baseUrl: string;
const harnessPath = path.resolve(process.cwd(), 'plant-card-slider-test.html');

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
        --md-sys-color-tertiary: #a6d39c;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container-low: #1b1b1f;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-surface-container-highest: #34343b;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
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
        width: 100%;
        max-width: 780px;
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
      import '/src/components/m3e-slider.ts';
      import '/src/components/m3e-plant-popup.ts';
      import '/src/cards/m3e-plant-card.ts';
      import '/src/cards/m3e-status-card.ts';
      import '/src/editors/m3e-plant-card-editor.ts';
      window.__PLANT_TEST_READY__ = true;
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

test('m3e-slider mode=range: bubble stays at released start handle value during fade-out (never jumps to 0%)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 600 });
  await page.goto(`${baseUrl}/plant-card-slider-test.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __PLANT_TEST_READY__?: boolean }).__PLANT_TEST_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const slider = document.createElement('m3e-slider') as HTMLElement & {
      mode: 'range';
      min: number;
      max: number;
      step: number;
      value: number;
      valueStart: number;
      valueEnd: number;
      unit: string;
      showValueLabel: boolean;
      updateComplete: Promise<unknown>;
    };
    slider.style.width = '360px';
    slider.mode = 'range';
    slider.min = 0;
    slider.max = 100;
    slider.step = 1;
    slider.value = 0;
    slider.valueStart = 20;
    slider.valueEnd = 80;
    slider.unit = '%';
    slider.showValueLabel = true;
    slider.addEventListener('m3e-slider-commit', (e: Event) => {
      const d = (e as CustomEvent<{ valueStart?: number; valueEnd?: number }>).detail;
      if (typeof d.valueStart === 'number') slider.valueStart = d.valueStart;
      if (typeof d.valueEnd === 'number') slider.valueEnd = d.valueEnd;
    });
    mount.appendChild(slider);
    await slider.updateComplete;

    const track = slider.shadowRoot!.querySelector('.slider-track-root') as HTMLElement;
    const rect = track.getBoundingClientRect();
    const startX = rect.left + rect.width * 0.2;
    const targetX = rect.left + rect.width * 0.3;
    const midY = rect.top + rect.height / 2;

    track.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, pointerId: 1, clientX: startX, clientY: midY, button: 0,
    }));
    await slider.updateComplete;
    track.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, composed: true, pointerId: 1, clientX: targetX, clientY: midY,
    }));
    await slider.updateComplete;

    const readBubble = () => {
      const bubble = slider.shadowRoot!.querySelector('.m3e-value-indicator') as HTMLElement | null;
      return {
        text: bubble?.textContent?.trim() ?? '',
        left: bubble?.style.left ?? '',
        visible: bubble?.classList.contains('is-visible') ?? false,
      };
    };

    const duringDrag = readBubble();

    track.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, composed: true, pointerId: 1, clientX: targetX, clientY: midY,
    }));
    await slider.updateComplete;

    const samples: Array<{ text: string; left: string; visible: boolean }> = [];
    for (let i = 0; i < 6; i++) {
      samples.push(readBubble());
      await wait(30);
    }

    return { duringDrag, samples, valueStart: slider.valueStart };
  });

  expect(res.duringDrag.visible).toBe(true);
  expect(res.valueStart).toBeGreaterThanOrEqual(28);
  expect(res.valueStart).toBeLessThanOrEqual(32);
  expect(res.duringDrag.text).toMatch(/^(2[89]|3[012])%$/);

  // Every sample during fade-out must stay at ~30%, never 0%
  for (const s of res.samples) {
    expect(s.visible).toBe(false);
    expect(s.text).toBe(res.duringDrag.text);
    expect(s.text).not.toBe('0%');
    expect(s.left).toBe(res.duringDrag.left);
    expect(s.left).not.toContain('0.00%');
  }
});

test('m3e-plant-popup: shared by m3e-plant-card & m3e-status-card without pill banner, checkmark badge, or Olen footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(`${baseUrl}/plant-card-slider-test.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __PLANT_TEST_READY__?: boolean }).__PLANT_TEST_READY__));

  const res = await page.evaluate(async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const mount = document.getElementById('mount')!;
    mount.innerHTML = '';

    const mockHass = {
      language: 'it',
      callService: async () => {},
      callWS: async (msg: { type: string }) => {
        if (msg.type === 'plant/get_info') {
          return {
            result: {
              species: 'Epipremnum aureum',
              moisture: { current: 48, min: 30, max: 80, unit_of_measurement: '%', entity_id: 'sensor.pothos_moisture', sensor: 'sensor.pothos_moisture' },
              temperature: { current: 21.5, min: 14, max: 32, unit_of_measurement: '°C', entity_id: 'sensor.pothos_temp', sensor: 'sensor.pothos_temp' },
            },
          };
        }
        return {};
      },
      states: {
        'plant.pothos': {
          entity_id: 'plant.pothos',
          state: 'ok',
          attributes: {
            friendly_name: 'Pothos',
            species: 'Epipremnum aureum',
            moisture_status: 'ok',
            temperature_status: 'ok',
            moisture: 48,
            temperature: 21.5,
          },
        },
        'sensor.pothos_moisture': {
          entity_id: 'sensor.pothos_moisture',
          state: '48',
          attributes: { unit_of_measurement: '%', friendly_name: 'Pothos Umidità' },
        },
        'sensor.pothos_temp': {
          entity_id: 'sensor.pothos_temp',
          state: '21.5',
          attributes: { unit_of_measurement: '°C', friendly_name: 'Pothos Temperatura' },
        },
        'number.pothos_min_moisture': { entity_id: 'number.pothos_min_moisture', state: '30', attributes: { min: 0, max: 100, step: 1 } },
        'number.pothos_max_moisture': { entity_id: 'number.pothos_max_moisture', state: '80', attributes: { min: 0, max: 100, step: 1 } },
      },
    };

    const inspectPopup = async (popup: HTMLElement & { updateComplete: Promise<unknown> }) => {
      await wait(240);
      const sr = popup.shadowRoot!;
      const dlg = sr.querySelector('m3e-dialog');
      const header = sr.querySelector('m3e-popup-header');
      const banner = sr.querySelector('.plant-banner') as HTMLElement | null;
      const badge = sr.querySelector('.banner-badge');
      const bannerStyle = banner ? getComputedStyle(banner) : null;
      const fullText = sr.textContent || '';
      return {
        hasM3eDialog: Boolean(dlg),
        hasPopupHeader: Boolean(header),
        hasBanner: Boolean(banner),
        bannerBg: bannerStyle?.backgroundColor ?? '',
        bannerPadLeft: bannerStyle?.paddingLeft ?? '',
        hasBadgeCheckmark: Boolean(badge),
        hasOlenFooter: /olen plant monitor/i.test(fullText),
      };
    };

    // 1. Open from m3e-plant-card
    const plantCard = document.createElement('m3e-plant-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: Record<string, unknown>) => void;
      updateComplete: Promise<unknown>;
    };
    plantCard.setConfig({ type: 'custom:m3e-plant-card', entity: 'plant.pothos', mode: 'single' });
    plantCard.hass = mockHass;
    mount.appendChild(plantCard);
    await plantCard.updateComplete;
    await wait(80);
    (plantCard.shadowRoot!.querySelector('.pg-top') as HTMLElement).click();
    await plantCard.updateComplete;
    const plantPopup = plantCard.shadowRoot!.querySelector('m3e-plant-popup') as HTMLElement & { updateComplete: Promise<unknown> };
    const fromPlantCard = await inspectPopup(plantPopup);

    // Close first popup
    (plantPopup.shadowRoot!.querySelector('m3e-popup-header') as HTMLElement)?.dispatchEvent(
      new CustomEvent('m3e-close', { bubbles: true, composed: true }),
    );
    await wait(320);

    // 2. Open from m3e-status-card
    const statusCard = document.createElement('m3e-status-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: Record<string, unknown>) => void;
      openPopup: () => void;
      updateComplete: Promise<unknown>;
    };
    statusCard.setConfig({ type: 'custom:m3e-status-card', entity: 'plant.pothos' });
    statusCard.hass = mockHass;
    mount.appendChild(statusCard);
    await statusCard.updateComplete;
    statusCard.openPopup();
    await statusCard.updateComplete;
    const statusPopup = statusCard.shadowRoot!.querySelector('m3e-plant-popup') as HTMLElement & { updateComplete: Promise<unknown> };
    const fromStatusCard = await inspectPopup(statusPopup);

    return { fromPlantCard, fromStatusCard };
  });

  for (const r of [res.fromPlantCard, res.fromStatusCard]) {
    expect(r.hasM3eDialog).toBe(true);
    expect(r.hasPopupHeader).toBe(true);
    expect(r.hasBanner).toBe(true);
    expect(r.bannerBg).toBe('rgba(0, 0, 0, 0)');
    expect(r.bannerPadLeft).toBe('0px');
    expect(r.hasBadgeCheckmark).toBe(false);
    expect(r.hasOlenFooter).toBe(false);
  }
});

test('m3e-plant-card: multi-plant agenda, 2-col/1-col responsive, area filter, collapse, snooze, bulk confirm, IT localization & single mode', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 960 });
  await page.goto(`${baseUrl}/plant-card-slider-test.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __PLANT_TEST_READY__?: boolean }).__PLANT_TEST_READY__));

  const setupCard = async () =>
    page.evaluate(async () => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const mount = document.getElementById('mount')!;
      mount.innerHTML = '';

      const serviceCalls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
      const todayIso = new Date().toISOString().slice(0, 10);
      const yestIso = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const nextWeekIso = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
      const laterIso = new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10);

      const card = document.createElement('m3e-plant-card') as HTMLElement & {
        hass: unknown;
        setConfig: (c: Record<string, unknown>) => void;
        updateComplete: Promise<unknown>;
      };
      card.id = 'agenda-card';
      card.setConfig({
        type: 'custom:m3e-plant-card',
        title: 'Cura piante',
        todo_entity: 'todo.plant_care',
        entities: ['plant.monstera', 'plant.pothos', 'plant.ficus'],
      });
      card.hass = {
        language: 'it',
        areas: {
          soggiorno: { area_id: 'soggiorno', name: 'Soggiorno' },
          camera: { area_id: 'camera', name: 'Camera' },
        },
        entities: {
          'plant.monstera': { entity_id: 'plant.monstera', area_id: 'soggiorno' },
          'plant.pothos': { entity_id: 'plant.pothos', area_id: 'soggiorno' },
          'plant.ficus': { entity_id: 'plant.ficus', area_id: 'camera' },
        },
        callService: async (domain: string, service: string, data: Record<string, unknown>) => {
          serviceCalls.push({ domain, service, data });
        },
        callWS: async (msg: { type: string }) => {
          if (msg.type === 'plant/get_info') return { result: {} };
          return {};
        },
        connection: {
          subscribeMessage: async (cb: (ev: unknown) => void, msg: { type: string }) => {
            if (msg.type === 'todo/item/subscribe') {
              cb({
                items: [
                  { uid: 't1', summary: 'Annaffia Monstera', status: 'needs_action', due: yestIso },
                  { uid: 't2', summary: 'Annaffia Pothos', status: 'needs_action', due: todayIso },
                  { uid: 't3', summary: 'Concima Ficus', status: 'needs_action', due: nextWeekIso },
                  { uid: 't4', summary: 'Rinvasa Ficus', status: 'needs_action', due: laterIso },
                ],
              });
            }
            return () => {};
          },
        },
        states: {
          'plant.monstera': {
            entity_id: 'plant.monstera',
            state: 'problem',
            attributes: { friendly_name: 'Monstera', species: 'Monstera deliciosa', moisture_status: 'Low' },
          },
          'plant.pothos': {
            entity_id: 'plant.pothos',
            state: 'ok',
            attributes: { friendly_name: 'Pothos', species: 'Epipremnum aureum', moisture_status: 'ok' },
          },
          'plant.ficus': {
            entity_id: 'plant.ficus',
            state: 'ok',
            attributes: { friendly_name: 'Ficus', species: 'Ficus lyrata', moisture_status: 'ok' },
          },
          'todo.plant_care': {
            entity_id: 'todo.plant_care',
            state: '3',
            attributes: { friendly_name: 'Plant Care' },
          },
        },
      };
      (window as unknown as { __SERVICE_CALLS__?: unknown }).__SERVICE_CALLS__ = serviceCalls;
      mount.appendChild(card);
      await card.updateComplete;
      await wait(120);

      const sr = card.shadowRoot!;
      const grid = sr.querySelector('.plants-grid') as HTMLElement;
      const gridCols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const text = sr.textContent || '';
      const hasMoistureBar = Boolean(sr.querySelector('.metric-bar, .range-row'));
      const plantCardsCount = sr.querySelectorAll('.plant-block').length;
      const waterAllText = sr.querySelector('.batch-btn')?.textContent?.trim() ?? '';
      const hasWaterAll = Boolean(sr.querySelector('.batch-btn'));
      const tasksPerPlant = Array.from(sr.querySelectorAll('.plant-block')).map(
        (el) => el.querySelectorAll('.care-row').length,
      );

      // Native M3E filter chips
      const chipEls = Array.from(sr.querySelectorAll('.m3e-filter-chip')) as HTMLElement[];
      const chipLabels = chipEls.map((el) => el.textContent?.trim());
      const chipRadius = chipEls[0] ? getComputedStyle(chipEls[0]).borderRadius : '';
      const hasChipCheckWrap = Boolean(chipEls[0]?.querySelector('.m3e-chip-check-wrap'));

      // Expanded care row must NOT have a red banner background (same clean bg as normal care-row)
      const overdueRow = sr.querySelector('.care-row.is-overdue') as HTMLElement;
      const normalRow = sr.querySelector('.care-row:not(.is-overdue)') as HTMLElement;
      const overdueRowBg = overdueRow ? getComputedStyle(overdueRow).backgroundColor : '';
      const normalRowBg = normalRow ? getComputedStyle(normalRow).backgroundColor : '';

      // Small red pill next to chevron must stay visible even when plant is expanded
      const firstCard = sr.querySelector('.plant-block') as HTMLElement;
      const badgeWhenExpanded = Boolean(firstCard.querySelector('.pg-right-badge.is-overdue'));

      // Test area filter: click "Camera"
      const cameraChip = chipEls.find((el) => el.textContent?.includes('Camera')) as HTMLElement;
      cameraChip?.click();
      await card.updateComplete;
      const cameraCount = sr.querySelectorAll('.plant-block').length;
      const cameraSelected = cameraChip.classList.contains('selected');

      // Toggle off "Camera" to show all again
      cameraChip?.click();
      await card.updateComplete;

      // Test m3e-collapsible smooth collapse/expand on first plant card
      const collapsible = firstCard.querySelector('.plant-care-collapsible') as HTMLElement;
      const openH = collapsible.getBoundingClientRect().height;
      (firstCard.querySelector('.pg-expand-btn') as HTMLElement).click();
      await card.updateComplete;
      await wait(80);
      const midCollapseH = collapsible.getBoundingClientRect().height;
      await wait(240);
      const closedH = collapsible.getBoundingClientRect().height;
      const isClosedClass = !collapsible.classList.contains('is-open');
      (firstCard.querySelector('.pg-expand-btn') as HTMLElement).click();
      await card.updateComplete;
      await wait(280);

      // Test Upcoming ("1 altre più avanti") m3e-collapsible + persistent left label
      const upcomingToggle = sr.querySelector('.footer-section .footer-toggle') as HTMLElement;
      const upcomingLabelBefore = upcomingToggle.querySelector('.footer-toggle-label')?.textContent?.trim() ?? '';
      const upcomingCollapsible = sr.querySelector('.footer-section .footer-collapsible') as HTMLElement;
      upcomingToggle.click();
      await card.updateComplete;
      await wait(80);
      const upcomingMidH = upcomingCollapsible.getBoundingClientRect().height;
      await wait(240);
      const upcomingOpenH = upcomingCollapsible.getBoundingClientRect().height;
      const upcomingLabelAfter = upcomingToggle.querySelector('.footer-toggle-label')?.textContent?.trim() ?? '';
      const upcomingLabelVisible = (upcomingToggle.querySelector('.footer-toggle-label') as HTMLElement).getBoundingClientRect().width > 20;

      // Test Snooze inline bar
      const snoozeBtn = sr.querySelector('.snooze-btn') as HTMLElement;
      snoozeBtn.click();
      await card.updateComplete;
      const snoozeBarOpen = Boolean(sr.querySelector('.snooze-bar'));
      const snoozePlus1 = sr.querySelector('.snooze-bar button') as HTMLElement;
      snoozePlus1.click();
      await card.updateComplete;

      // Test bulk "Annaffia tutte" opens <m3e-confirm-dialog>
      (sr.querySelector('.batch-btn') as HTMLElement).click();
      await card.updateComplete;
      const confirmDlg = sr.querySelector('m3e-confirm-dialog') as HTMLElement & { open: boolean };
      const confirmOpened = Boolean(confirmDlg?.open);
      confirmDlg.dispatchEvent(new CustomEvent('m3e-confirm', { bubbles: true, composed: true }));
      await card.updateComplete;
      await wait(80);
      const doneFooterVisible = Boolean(sr.querySelector('.card-footers .footer-toggle'));

      return {
        gridCols,
        text,
        hasMoistureBar,
        plantCardsCount,
        hasWaterAll,
        waterAllText,
        tasksPerPlant,
        chipLabels,
        chipRadius,
        hasChipCheckWrap,
        cameraSelected,
        overdueRowBg,
        normalRowBg,
        badgeWhenExpanded,
        cameraCount,
        openH,
        midCollapseH,
        closedH,
        isClosedClass,
        upcomingLabelBefore,
        upcomingLabelAfter,
        upcomingLabelVisible,
        upcomingMidH,
        upcomingOpenH,
        snoozeBarOpen,
        confirmOpened,
        doneFooterVisible,
        serviceCallCount: serviceCalls.length,
      };
    });

  const desktop = await setupCard();
  expect(desktop.gridCols).toBe(2);
  expect(desktop.hasMoistureBar).toBe(false);
  expect(desktop.plantCardsCount).toBe(3);
  expect(desktop.hasWaterAll).toBe(true);
  expect(desktop.waterAllText).toContain('(2)');
  expect(desktop.tasksPerPlant).toEqual([1, 1, 1]);
  expect(desktop.chipLabels).toEqual(['Soggiorno', 'Camera']);
  expect(desktop.chipRadius).toBe('8px');
  expect(desktop.hasChipCheckWrap).toBe(true);
  expect(desktop.cameraSelected).toBe(true);
  expect(desktop.cameraCount).toBe(1);
  // Zero red banner on overdue row; pill stays visible when expanded
  expect(desktop.overdueRowBg).toBe(desktop.normalRowBg);
  expect(desktop.badgeWhenExpanded).toBe(true);
  // Smooth m3e-collapsible animation on plant chevron (intermediate height > 0 and < openH)
  expect(desktop.openH).toBeGreaterThan(40);
  expect(desktop.midCollapseH).toBeGreaterThan(0);
  expect(desktop.midCollapseH).toBeLessThan(desktop.openH);
  expect(desktop.closedH).toBeLessThanOrEqual(1);
  expect(desktop.isClosedClass).toBe(true);
  // Smooth m3e-collapsible animation on upcoming footer + persistent left label
  expect(desktop.upcomingLabelBefore).toContain('1 altre');
  expect(desktop.upcomingLabelAfter).toBe(desktop.upcomingLabelBefore);
  expect(desktop.upcomingLabelVisible).toBe(true);
  expect(desktop.upcomingOpenH).toBeGreaterThan(40);
  expect(desktop.upcomingMidH).toBeGreaterThan(0);
  expect(desktop.upcomingMidH).toBeLessThanOrEqual(desktop.upcomingOpenH);
  expect(desktop.snoozeBarOpen).toBe(true);
  expect(desktop.confirmOpened).toBe(true);
  expect(desktop.doneFooterVisible).toBe(true);
  expect(desktop.serviceCallCount).toBeGreaterThanOrEqual(2);

  // IT localization check: zero stray English UI strings
  expect(desktop.text).not.toMatch(/\b(Optimal|Next watering|Water all|Done today|More later|Snooze)\b/);

  // Mobile 390px: 1-column grid, zero horizontal overflow
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(120);
  const mobile = await page.evaluate(() => {
    const card = document.getElementById('agenda-card')!;
    const sr = card.shadowRoot!;
    const grid = sr.querySelector('.plants-grid') as HTMLElement;
    const haCard = sr.querySelector('ha-card') as HTMLElement;
    return {
      gridCols: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      overflow: haCard.scrollWidth - haCard.clientWidth,
    };
  });
  expect(mobile.gridCols).toBe(1);
  expect(mobile.overflow).toBeLessThanOrEqual(1);
});
