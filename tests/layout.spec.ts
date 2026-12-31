import { test, expect, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'desktop-mid', width: 900, height: 700 },
  { name: 'desktop-wide', width: 1280, height: 800 },
];

const POPUP_CARDS = [
  'card-light',
  'card-light-group',
  'card-climate',
  'card-media',
  'card-power-strip',
  'card-select',
  'card-multistate',
];

async function waitHarnessReady(page: Page): Promise<void> {
  await page.goto('/tests/harness.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __m3eHarnessReady?: boolean }).__m3eHarnessReady));
  await page.waitForTimeout(150);
}

async function openCardPopup(page: Page, testId: string): Promise<void> {
  await page.evaluate((id) => {
    const card = document.querySelector(`[data-testid="${id}"]`) as (HTMLElement & {
      openPopup?: () => void;
      shadowRoot: ShadowRoot | null;
    }) | null;
    if (!card) throw new Error(`Card not found: ${id}`);
    if (typeof card.openPopup === 'function') {
      card.openPopup();
      return;
    }
    const trigger = card.shadowRoot?.querySelector('ha-card, button, .tile, .card, .media-card') as HTMLElement | null;
    trigger?.click();
  }, testId);
  await page.waitForTimeout(350);
}

async function closeAllDialogs(page: Page): Promise<void> {
  await page.evaluate(() => {
    const visit = (root: Document | ShadowRoot) => {
      for (const el of Array.from(root.querySelectorAll('m3e-dialog'))) {
        const d = el as HTMLElement & { open?: boolean; forceClose?: () => void };
        if (d.open) {
          d.open = false;
          d.forceClose?.();
        }
      }
      for (const el of Array.from(root.querySelectorAll('*'))) {
        if (el.shadowRoot) visit(el.shadowRoot);
      }
    };
    visit(document);
  });
  await page.waitForTimeout(150);
}

async function inspectOpenDialogs(page: Page) {
  return page.evaluate(() => {
    const results: Array<{
      kind: 'dialog' | 'sub-sheet';
      hostTag: string;
      overflowX: boolean;
      scrollWidth: number;
      clientWidth: number;
      headerTop: number | null;
      headerOverlapBody: boolean;
      bodyOverlapFooter: boolean;
    }> = [];

    const checkRectOverlap = (a: DOMRect | null, b: DOMRect | null): boolean => {
      if (!a || !b || a.width === 0 || a.height === 0 || b.width === 0 || b.height === 0) return false;
      const verticalOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const horizontalOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      return verticalOverlap > 2 && horizontalOverlap > 2;
    };

    const visit = (root: Document | ShadowRoot, hostTag: string) => {
      for (const dlg of Array.from(root.querySelectorAll('m3e-dialog'))) {
        const d = dlg as HTMLElement & { open?: boolean; shadowRoot: ShadowRoot | null };
        if (!d.open || !d.shadowRoot) continue;
        const surface = d.shadowRoot.querySelector('.m3e-dialog-surface') as HTMLElement | null;
        if (!surface) continue;
        const header = d.shadowRoot.querySelector('.m3e-dialog-header-slot') as HTMLElement | null;
        const body = d.shadowRoot.querySelector('.m3e-dialog-body') as HTMLElement | null;
        const hRect = header?.getBoundingClientRect() ?? null;
        const bRect = body?.getBoundingClientRect() ?? null;
        results.push({
          kind: 'dialog',
          hostTag,
          overflowX: surface.scrollWidth > surface.clientWidth + 2,
          scrollWidth: surface.scrollWidth,
          clientWidth: surface.clientWidth,
          headerTop: hRect ? hRect.top : null,
          headerOverlapBody: checkRectOverlap(hRect, bRect),
          bodyOverlapFooter: false,
        });
      }

      for (const sub of Array.from(root.querySelectorAll('m3e-sub-sheet'))) {
        const s = sub as HTMLElement & { open?: boolean; shadowRoot: ShadowRoot | null };
        if (!s.open || !s.shadowRoot) continue;
        const sheet = s.shadowRoot.querySelector('.sheet') as HTMLElement | null;
        if (!sheet) continue;
        const header = s.shadowRoot.querySelector('.sheet-header') as HTMLElement | null;
        const body = s.shadowRoot.querySelector('.sub-sheet-body') as HTMLElement | null;
        const footer = s.shadowRoot.querySelector('.sheet-footer') as HTMLElement | null;
        const hRect = header?.getBoundingClientRect() ?? null;
        const bRect = body?.getBoundingClientRect() ?? null;
        const fRect = footer?.getBoundingClientRect() ?? null;
        results.push({
          kind: 'sub-sheet',
          hostTag,
          overflowX: sheet.scrollWidth > sheet.clientWidth + 2,
          scrollWidth: sheet.scrollWidth,
          clientWidth: sheet.clientWidth,
          headerTop: hRect ? hRect.top : null,
          headerOverlapBody: checkRectOverlap(hRect, bRect),
          bodyOverlapFooter: checkRectOverlap(bRect, fRect),
        });
      }

      for (const el of Array.from(root.querySelectorAll('*'))) {
        if (el.shadowRoot) visit(el.shadowRoot, el.tagName.toLowerCase());
      }
    };

    visit(document, 'document');
    return results;
  });
}

for (const vp of VIEWPORTS) {
  test.describe(`viewport ${vp.name} (${vp.width}x${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('open/close popups: zero runtime errors, zero overflow, valid header & no overlaps', async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(String(err)));

      await waitHarnessReady(page);

      for (const id of POPUP_CARDS) {
        await openCardPopup(page, id);
        const dialogs = await inspectOpenDialogs(page);
        for (const d of dialogs) {
          expect(d.overflowX, `${id} (${d.kind}) horizontal overflow ${d.scrollWidth}>${d.clientWidth}`).toBe(false);
          if (d.headerTop !== null) {
            expect(d.headerTop, `${id} (${d.kind}) header clipped above viewport`).toBeGreaterThanOrEqual(-1);
          }
          expect(d.headerOverlapBody, `${id} (${d.kind}) header overlaps body`).toBe(false);
          expect(d.bodyOverlapFooter, `${id} (${d.kind}) body overlaps footer`).toBe(false);
        }
        await closeAllDialogs(page);
      }

      expect(pageErrors, `pageerror events: ${pageErrors.join('\n')}`).toEqual([]);
    });

    test('long lists scroll & sub-sheet close isolation on light + climate', async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(String(err)));

      await waitHarnessReady(page);

      // Light card -> open scenes sub-sheet -> check scroll + Escape isolation
      await openCardPopup(page, 'card-light');
      const openedScenes = await page.evaluate(() => {
        const card = document.querySelector('[data-testid="card-light"]');
        const ctrl = card?.shadowRoot?.querySelector('m3e-light-control');
        const btn = ctrl?.shadowRoot?.querySelector('.picker-btn, .palette-btn, button') as HTMLElement | null;
        if (!btn) return false;
        btn.click();
        return true;
      });
      if (openedScenes) {
        await page.waitForTimeout(350);
        const lightCheck = await page.evaluate(() => {
          const card = document.querySelector('[data-testid="card-light"]');
          const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet') as (HTMLElement & {
            open?: boolean;
            shadowRoot: ShadowRoot | null;
          }) | null;
          const body = sub?.shadowRoot?.querySelector('.sub-sheet-body') as HTMLElement | null;
          let scrolled = false;
          if (body && body.scrollHeight > body.clientHeight) {
            body.scrollTop = 120;
            scrolled = body.scrollTop > 0;
          }
          return { subOpen: Boolean(sub?.open), scrollable: Boolean(body && body.scrollHeight > body.clientHeight), scrolled };
        });
        if (lightCheck.subOpen && lightCheck.scrollable) {
          expect(lightCheck.scrolled, 'light scenes sub-sheet did not scroll').toBe(true);
        }

        // Press Escape: sub-sheet closes, parent dialog stays open
        if (lightCheck.subOpen) {
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
          const afterEsc = await page.evaluate(() => {
            const card = document.querySelector('[data-testid="card-light"]');
            const dlg = card?.shadowRoot?.querySelector('m3e-dialog') as (HTMLElement & { open?: boolean }) | null;
            const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet') as (HTMLElement & { open?: boolean }) | null;
            return { dialogOpen: Boolean(dlg?.open), subOpen: Boolean(sub?.open) };
          });
          expect(afterEsc.subOpen, 'Escape should close sub-sheet').toBe(false);
          expect(afterEsc.dialogOpen, 'Escape on sub-sheet must NOT close parent dialog').toBe(true);
        }
      }
      await closeAllDialogs(page);

      // Climate card -> open selector sub-sheet -> verify unique option-selector & handle visibility
      await openCardPopup(page, 'card-climate');
      const openedClimateSheet = await page.evaluate(() => {
        const card = document.querySelector('[data-testid="card-climate"]');
        const tile = card?.shadowRoot?.querySelector('.climate-tile, [data-sheet="preset"], button.trait-tile') as HTMLElement | null;
        if (!tile) return false;
        tile.click();
        return true;
      });
      if (openedClimateSheet) {
        await page.waitForTimeout(350);
        const climateState = await page.evaluate(() => {
          const card = document.querySelector('[data-testid="card-climate"]');
          const selectors = card?.shadowRoot?.querySelectorAll('m3e-option-selector') ?? [];
          const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet') as (HTMLElement & {
            open?: boolean;
            shadowRoot: ShadowRoot | null;
          }) | null;
          const handle = sub?.shadowRoot?.querySelector('.m3e-sheet-handle') as HTMLElement | null;
          const handleDisplay = handle ? getComputedStyle(handle).display : 'none';
          const closeBtn = sub?.shadowRoot?.querySelector('.close-btn') as HTMLElement | null;
          return {
            selectorCount: selectors.length,
            subOpen: Boolean(sub?.open),
            handleVisible: handleDisplay !== 'none',
            hasCloseBtn: Boolean(closeBtn),
          };
        });
        if (climateState.subOpen) {
          expect(climateState.selectorCount, 'exactly 1 option-selector on climate').toBe(1);
          if (vp.width < 768) {
            expect(climateState.handleVisible, 'drag handle visible on mobile').toBe(true);
          } else {
            expect(climateState.handleVisible, 'drag handle hidden on desktop').toBe(false);
          }
          if (climateState.hasCloseBtn) {
            await page.evaluate(() => {
              const card = document.querySelector('[data-testid="card-climate"]');
              const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet');
              (sub?.shadowRoot?.querySelector('.close-btn') as HTMLElement | null)?.click();
            });
            await page.waitForTimeout(300);
            const afterClose = await page.evaluate(() => {
              const card = document.querySelector('[data-testid="card-climate"]');
              const dlg = card?.shadowRoot?.querySelector('m3e-dialog') as (HTMLElement & { open?: boolean }) | null;
              const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet') as (HTMLElement & { open?: boolean }) | null;
              return { dialogOpen: Boolean(dlg?.open), subOpen: Boolean(sub?.open) };
            });
            expect(afterClose.subOpen).toBe(false);
            expect(afterClose.dialogOpen, 'closing climate sub-sheet must NOT close parent dialog').toBe(true);
          }
        }
      }
      await closeAllDialogs(page);

      expect(pageErrors, `pageerror events: ${pageErrors.join('\n')}`).toEqual([]);
    });
  });
}

test('sub-editor integrity: m3e-popup-header-editor isolates value-changed and preserves actions', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  const result = await page.evaluate(async () => {
    const win = window as unknown as {
      __m3eHass: unknown;
      __loadHeaderEditor: () => Promise<unknown>;
    };
    await win.__loadHeaderEditor();
    const editor = document.createElement('m3e-popup-header-editor') as HTMLElement & {
      hass: unknown;
      value: { format: string; actions: Array<Record<string, unknown>> };
      updateComplete: Promise<boolean>;
    };
    editor.hass = win.__m3eHass;
    editor.value = { format: 'small', actions: [] };

    let leakedValueChanged = 0;
    const emitted: Array<{ format?: string; actions?: Array<Record<string, unknown>> }> = [];
    document.body.addEventListener('value-changed', () => {
      leakedValueChanged++;
    });
    editor.addEventListener('m3e-header-changed', (ev: Event) => {
      const detail = (ev as CustomEvent<{ value: { format?: string; actions?: Array<Record<string, unknown>> } }>).detail;
      emitted.push(detail.value);
      editor.value = detail.value as typeof editor.value;
    });

    document.body.appendChild(editor);
    await editor.updateComplete;

    const addBtn = Array.from(editor.shadowRoot?.querySelectorAll('ha-button') ?? []).find((b) =>
      b.textContent?.toLowerCase().includes('add'),
    ) as HTMLElement | undefined;
    addBtn?.click();
    await editor.updateComplete;

    const countAfterAdd = editor.value.actions?.length ?? 0;

    // Dispatch a nested ha-form value-changed event changing shape + tap_entity
    const forms = Array.from(editor.shadowRoot?.querySelectorAll('ha-form') ?? []);
    const actionForm = forms[forms.length - 1];
    if (actionForm) {
      actionForm.dispatchEvent(
        new CustomEvent('value-changed', {
          bubbles: true,
          composed: true,
          detail: {
            value: {
              shape: 'pill_text',
              icon: 'mdi:lightbulb',
              label: 'Light',
              aria_label: '',
              state_entity: '',
              tap_action_type: 'toggle',
              tap_entity: 'light.bedroom',
              tap_navigation_path: '',
              tap_url_path: '',
              tap_service: '',
              tap_service_entity: '',
              tap_card_action: '',
              hold_action_type: 'none',
              hold_entity: '',
              hold_navigation_path: '',
              hold_url_path: '',
              hold_service: '',
              hold_service_entity: '',
              hold_card_action: '',
            },
          },
        }),
      );
      await editor.updateComplete;
    }

    const finalAction = editor.value.actions?.[0] as
      | { shape?: string; tap_action?: { entity?: string } }
      | undefined;

    return {
      leakedValueChanged,
      countAfterAdd,
      finalCount: editor.value.actions?.length ?? 0,
      finalShape: finalAction?.shape ?? null,
      finalTapEntity: finalAction?.tap_action?.entity ?? null,
      emittedCount: emitted.length,
    };
  });

  expect(result.leakedValueChanged, 'nested value-changed must never leak outside m3e-popup-header-editor').toBe(0);
  expect(result.countAfterAdd).toBe(1);
  expect(result.finalCount, 'editing action must preserve header.actions').toBe(1);
  expect(result.finalShape).toBe('pill_text');
  expect(result.finalTapEntity).toBe('light.bedroom');
  expect(pageErrors).toEqual([]);
});

test('m3e-popup-card renders multi-pane on 1280px desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-popup-2pane');
  await page.waitForTimeout(300);

  const paneCheck = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-popup-2pane"]');
    const panes = Array.from(card?.shadowRoot?.querySelectorAll('.popup-pane') ?? []);
    if (panes.length < 2) return { count: panes.length, sideBySide: false };
    const r0 = panes[0].getBoundingClientRect();
    const r1 = panes[1].getBoundingClientRect();
    return { count: panes.length, sideBySide: r1.left > r0.left + 100 };
  });

  expect(paneCheck.count).toBeGreaterThanOrEqual(2);
  expect(paneCheck.sideBySide, 'm3e-popup-card panes must sit side-by-side at 1280px').toBe(true);
  expect(pageErrors).toEqual([]);
});

test('collapsing header keeps tonal back button visible after scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-popup-collapsing');
  await page.waitForTimeout(350);

  const state = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-popup-collapsing"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const surface = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const header = card?.shadowRoot?.querySelector('m3e-popup-header') as (HTMLElement & {
      syncScrollListener?: () => void;
      shadowRoot: ShadowRoot | null;
    }) | null;
    header?.syncScrollListener?.();
    if (surface) {
      surface.scrollTop = 220;
      surface.dispatchEvent(new Event('scroll'));
    }
    return new Promise<{ backTop: number; backHeight: number; scrolled: number }>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const backBtn = header?.shadowRoot?.querySelector('.m3e-ph-lead-btn.is-tonal-back') as HTMLElement | null;
          const rect = backBtn?.getBoundingClientRect() ?? null;
          resolve({
            backTop: rect ? rect.top : -1,
            backHeight: rect ? rect.height : 0,
            scrolled: surface?.scrollTop ?? 0,
          });
        });
      });
    });
  });

  expect(state.backHeight, 'tonal back button must exist').toBeGreaterThan(0);
  expect(state.backTop, 'tonal back button must remain inside viewport after scroll').toBeGreaterThanOrEqual(0);
  expect(pageErrors).toEqual([]);
});

test('map popup hides zoom controls and keeps overlay buttons non-overlapping', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-people"]');
    const btn = card?.shadowRoot?.querySelector('.person-item, button') as HTMLElement | null;
    btn?.click();
  });
  await page.waitForTimeout(450);

  const mapCheck = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-people"]');
    const root = card?.shadowRoot;
    const hdr = root?.querySelector('m3e-popup-header');
    const hdrRoot = hdr?.shadowRoot;
    const closeBtn = hdrRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
    const infoBtn = hdrRoot?.querySelector('.m3e-ph-actions button') as HTMLElement | null;
    const pill = hdrRoot?.querySelector('.m3e-ph-title') as HTMLElement | null;
    const haMap = root?.querySelector('ha-map');
    const zoomCtrl = haMap?.shadowRoot?.querySelector('.leaflet-control-zoom') as HTMLElement | null;
    const zoomVisible = zoomCtrl ? getComputedStyle(zoomCtrl).display !== 'none' : false;

    const overlap = (a: DOMRect | undefined, b: DOMRect | undefined): boolean => {
      if (!a || !b) return false;
      return Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2 &&
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2;
    };

    const cr = closeBtn?.getBoundingClientRect();
    const ir = infoBtn?.getBoundingClientRect();
    const pr = pill?.getBoundingClientRect();

    return {
      hasClose: Boolean(closeBtn),
      hasInfo: Boolean(infoBtn),
      hasPill: Boolean(pill),
      zoomVisible,
      closeOverlapsPill: overlap(cr, pr),
      infoOverlapsPill: overlap(ir, pr),
      closeOverlapsInfo: overlap(cr, ir),
    };
  });

  expect(mapCheck.hasClose).toBe(true);
  expect(mapCheck.hasInfo).toBe(true);
  expect(mapCheck.hasPill).toBe(true);
  expect(mapCheck.zoomVisible, 'zoom +/- controls must be hidden or removed').toBe(false);
  expect(mapCheck.closeOverlapsPill).toBe(false);
  expect(mapCheck.infoOverlapsPill).toBe(false);
  expect(mapCheck.closeOverlapsInfo).toBe(false);
  expect(pageErrors).toEqual([]);
});

test('live drag updates climate dial and light control DOM before pointerup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  // 1. Climate dial live drag before release
  await openCardPopup(page, 'card-climate');
  const dialBox = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-climate"]');
    const dial = card?.shadowRoot?.querySelector('m3e-climate-dial');
    const container = dial?.shadowRoot?.querySelector('.dial-container') as HTMLElement | null;
    const before = dial?.shadowRoot?.querySelector('.dial-readout-num')?.textContent?.trim() ?? '';
    const r = container?.getBoundingClientRect();
    return {
      before,
      cx: r ? r.left + r.width / 2 : 0,
      cy: r ? r.top + r.height / 2 : 0,
      rWidth: r ? r.width : 0,
    };
  });
  expect(dialBox.rWidth).toBeGreaterThan(0);
  await page.mouse.move(dialBox.cx - 80, dialBox.cy - 40);
  await page.mouse.down();
  await page.mouse.move(dialBox.cx + 80, dialBox.cy - 40, { steps: 4 });
  await page.waitForTimeout(80);
  const dialDuring = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-climate"]');
    const dial = card?.shadowRoot?.querySelector('m3e-climate-dial');
    return dial?.shadowRoot?.querySelector('.dial-readout-num')?.textContent?.trim() ?? '';
  });
  await page.mouse.up();
  expect(dialDuring, 'climate dial readout must update live during drag').not.toBe(dialBox.before);
  await closeAllDialogs(page);

  // 2. Light capsule live drag before release
  await openCardPopup(page, 'card-light');
  const lightBox = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light"]');
    const ctrl = card?.shadowRoot?.querySelector('m3e-light-control');
    const slider = ctrl?.shadowRoot?.querySelector('.capsule-slider') as HTMLElement | null;
    const before = ctrl?.shadowRoot?.querySelector('.readout-value')?.textContent?.trim() ?? '';
    const r = slider?.getBoundingClientRect();
    return {
      before,
      x: r ? r.left + r.width / 2 : 0,
      topY: r ? r.top + 16 : 0,
      bottomY: r ? r.bottom - 16 : 0,
      height: r ? r.height : 0,
    };
  });
  expect(lightBox.height).toBeGreaterThan(0);
  await page.mouse.move(lightBox.x, lightBox.topY);
  await page.mouse.down();
  await page.mouse.move(lightBox.x, lightBox.bottomY, { steps: 4 });
  await page.waitForTimeout(80);
  const lightDuring = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light"]');
    const ctrl = card?.shadowRoot?.querySelector('m3e-light-control');
    return ctrl?.shadowRoot?.querySelector('.readout-value')?.textContent?.trim() ?? '';
  });
  await page.mouse.up();
  expect(lightDuring, 'light capsule readout must update live during drag').not.toBe(lightBox.before);
  await closeAllDialogs(page);

  expect(pageErrors).toEqual([]);
});

test('light-group child sub-sheet on 390x844 has no X overflow, centered capsule, and intact parent header', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const btn = card?.shadowRoot?.querySelector('.expand-btn') as HTMLElement | null;
    btn?.click();
  });
  await page.waitForTimeout(350);

  const beforeHeaderTop = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const hdr = card?.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-sticky-bar');
    return hdr?.getBoundingClientRect().top ?? -1;
  });
  expect(beforeHeaderTop).toBeGreaterThanOrEqual(0);

  // Trigger child light sub-sheet via m3e-inspect-entity from a child tile
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const child = card?.shadowRoot?.querySelector('.popup-child-item');
    child?.dispatchEvent(
      new CustomEvent('m3e-inspect-entity', {
        detail: { entityId: 'light.lamp_1' },
        bubbles: true,
        composed: true,
      }),
    );
  });
  await page.waitForTimeout(400);

  const check = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const hdr = card?.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-sticky-bar');
    const afterHeaderTop = hdr?.getBoundingClientRect().top ?? -1;

    const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet') as (HTMLElement & {
      open?: boolean;
      shadowRoot: ShadowRoot | null;
    }) | null;
    const sheet = sub?.shadowRoot?.querySelector('.sheet') as HTMLElement | null;
    const body = sub?.shadowRoot?.querySelector('.sub-sheet-body') as HTMLElement | null;
    const ctrl = sub?.querySelector('m3e-light-control');
    const capsule = ctrl?.shadowRoot?.querySelector('.capsule-wrapper') as HTMLElement | null;

    const sRect = sheet?.getBoundingClientRect();
    const cRect = capsule?.getBoundingClientRect();
    const leftGap = sRect && cRect ? cRect.left - sRect.left : -1;
    const rightGap = sRect && cRect ? sRect.right - cRect.right : -1;

    return {
      subOpen: Boolean(sub?.open),
      bodyOverflowX: body ? body.scrollWidth > body.clientWidth + 1 : true,
      leftGap,
      rightGap,
      asymmetry: Math.abs(leftGap - rightGap),
      afterHeaderTop,
    };
  });

  expect(check.subOpen).toBe(true);
  expect(check.bodyOverflowX, 'child sub-sheet body must not scroll horizontally').toBe(false);
  expect(check.asymmetry, `capsule asymmetry ${check.leftGap} vs ${check.rightGap}`).toBeLessThanOrEqual(2);
  expect(check.afterHeaderTop, 'parent header clipped after sub-sheet open').toBeGreaterThanOrEqual(0);
  expect(Math.abs(check.afterHeaderTop - beforeHeaderTop)).toBeLessThanOrEqual(2);
  expect(pageErrors).toEqual([]);
});

test('sensor popup on 390x844 has >= 16px vertical gap between extra pills and history range bar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(async () => {
    const card = document.querySelector('[data-testid="card-sensor-extras"]') as any;
    if (card?._config) {
      card.setConfig({ ...card._config, show_env_charts: true });
      await card.updateComplete;
    }
  });
  await openCardPopup(page, 'card-sensor-extras');
  await page.waitForTimeout(350);

  const gapCheck = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-sensor-extras"]');
    const root = card?.shadowRoot;
    const pills = Array.from(root?.querySelectorAll('.modular-stack > *') ?? []);
    const lastPill = pills[pills.length - 1] as HTMLElement | undefined;
    const chart = root?.querySelector('m3e-history-chart');
    const rangeBar = chart?.shadowRoot?.querySelector('.range-bar') as HTMLElement | null;
    const lastRect = lastPill?.getBoundingClientRect();
    const rangeRect = rangeBar?.getBoundingClientRect();
    return {
      pillCount: pills.length,
      hasRangeBar: Boolean(rangeBar),
      gapPx: lastRect && rangeRect ? rangeRect.top - lastRect.bottom : -1,
    };
  });

  expect(gapCheck.pillCount).toBeGreaterThanOrEqual(2);
  expect(gapCheck.hasRangeBar).toBe(true);
  expect(gapCheck.gapPx, `expected >= 16px gap, got ${gapCheck.gapPx}px`).toBeGreaterThanOrEqual(16);
  expect(pageErrors).toEqual([]);
});

test('selector popup on 390x844 scrolls vertically to last option and does not block upward swipe', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-select');
  await page.waitForTimeout(350);

  const initial = await page.evaluate(async () => {
    const card = document.querySelector('[data-testid="card-select"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const body = dlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const selector = card?.shadowRoot?.querySelector('m3e-option-selector');
    const rows = Array.from(selector?.shadowRoot?.querySelectorAll('.opt-row') ?? []);
    const lastRow = rows[rows.length - 1] as HTMLElement | undefined;
    const style = body ? getComputedStyle(body) : null;

    // Expand sheet to fullscreen detent (select.* opens as 78dvh bottom sheet since v0.1.0-alpha.133)
    const handle = dlg?.shadowRoot?.querySelector('.m3e-sheet-handle-zone') as HTMLElement | null;
    handle?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise((r) => setTimeout(r, 480));

    // Simulate touchstart -> touchmove (upward swipe at scrollTop === 0) on first visible row
    const firstRow = rows[0] as HTMLElement | undefined;
    let movePrevented = false;
    if (firstRow && typeof Touch !== 'undefined' && typeof TouchEvent !== 'undefined') {
      const t1 = new Touch({ identifier: 1, target: firstRow, clientX: 150, clientY: 500 });
      firstRow.dispatchEvent(new TouchEvent('touchstart', { touches: [t1], bubbles: true, composed: true, cancelable: true }));
      const t2 = new Touch({ identifier: 1, target: firstRow, clientX: 150, clientY: 420 });
      const moveEv = new TouchEvent('touchmove', { touches: [t2], bubbles: true, composed: true, cancelable: true });
      firstRow.dispatchEvent(moveEv);
      movePrevented = moveEv.defaultPrevented;
      firstRow.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true, composed: true }));
    }

    if (body) {
      body.scrollTop = body.scrollHeight;
    }

    const lastRect = lastRow?.getBoundingClientRect();
    return {
      rowCount: rows.length,
      overflowY: style?.overflowY ?? '',
      scrollable: Boolean(body && body.scrollHeight > body.clientHeight),
      scrollTopAfter: body?.scrollTop ?? 0,
      movePrevented,
      lastTop: lastRect?.top ?? -1,
      lastBottom: lastRect?.bottom ?? 99999,
      viewportH: window.innerHeight,
    };
  });

  expect(initial.rowCount).toBe(12);
  expect(['auto', 'scroll']).toContain(initial.overflowY);
  expect(initial.scrollable, 'selector popup body must overflow vertically at 390x844').toBe(true);
  expect(initial.movePrevented, 'upward swipe at scrollTop=0 must never be defaultPrevented').toBe(false);
  expect(initial.scrollTopAfter, 'scrollTop must increase when scrolling down').toBeGreaterThan(0);
  expect(initial.lastTop).toBeGreaterThanOrEqual(0);
  expect(initial.lastBottom, 'Option 12 must be reachable in viewport').toBeLessThanOrEqual(initial.viewportH);
  expect(pageErrors).toEqual([]);
});

test('sub-sheet list without footer on 390x844 extends edge-to-edge with hidden footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-light');
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light"]');
    const ctrl = card?.shadowRoot?.querySelector('m3e-light-control');
    const btn = ctrl?.shadowRoot?.querySelector('.picker-btn, .palette-btn, button') as HTMLElement | null;
    btn?.click();
  });
  await page.waitForTimeout(350);

  const check = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light"]');
    const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet') as (HTMLElement & {
      open?: boolean;
      shadowRoot: ShadowRoot | null;
    }) | null;
    const sheet = sub?.shadowRoot?.querySelector('.sheet') as HTMLElement | null;
    const body = sub?.shadowRoot?.querySelector('.sub-sheet-body') as HTMLElement | null;
    const footer = sub?.shadowRoot?.querySelector('.sheet-footer') as HTMLElement | null;
    const sRect = sheet?.getBoundingClientRect();
    const bRect = body?.getBoundingClientRect();
    return {
      subOpen: Boolean(sub?.open),
      footerDisplay: footer ? getComputedStyle(footer).display : '',
      bottomDiff: sRect && bRect ? Math.abs(sRect.bottom - bRect.bottom) : 999,
    };
  });

  expect(check.subOpen).toBe(true);
  expect(check.footerDisplay).toBe('none');
  expect(check.bottomDiff, `expected edge-to-edge scroller bottom, diff=${check.bottomDiff}`).toBeLessThanOrEqual(1);
  expect(pageErrors).toEqual([]);
});

test('media Cast/Sources sub-sheet on 390x844 is scrollable and touchmove is never defaultPrevented', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-media');
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    const castBtn = popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null;
    castBtn?.click();
  });
  await page.waitForTimeout(350);

  const check = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    const sub = popup?.shadowRoot?.querySelector('m3e-sub-sheet') as (HTMLElement & {
      open?: boolean;
      shadowRoot: ShadowRoot | null;
    }) | null;
    const body = sub?.shadowRoot?.querySelector('.sub-sheet-body') as HTMLElement | null;
    let movePrevented = false;
    if (body && typeof Touch !== 'undefined' && typeof TouchEvent !== 'undefined') {
      const t1 = new Touch({ identifier: 0, target: body, clientX: 150, clientY: 500 });
      body.dispatchEvent(new TouchEvent('touchstart', { touches: [t1], bubbles: true, composed: true, cancelable: true }));
      const t2 = new Touch({ identifier: 0, target: body, clientX: 150, clientY: 540 });
      const ev = new TouchEvent('touchmove', { touches: [t2], bubbles: true, composed: true, cancelable: true });
      body.dispatchEvent(ev);
      movePrevented = ev.defaultPrevented;
    }
    return {
      subOpen: Boolean(sub?.open),
      scrollable: Boolean(body && body.scrollHeight > body.clientHeight),
      movePrevented,
    };
  });

  expect(check.subOpen).toBe(true);
  expect(check.scrollable, 'Cast/Sources sub-sheet must overflow vertically').toBe(true);
  expect(check.movePrevented, 'touchmove on scrollable sub-sheet must never be defaultPrevented').toBe(false);
  expect(pageErrors).toEqual([]);
});

test('selector dialog on 390x844 has edge-to-edge bottom and compact handle/header spacing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-select');
  await page.waitForTimeout(350);

  const metrics = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-select"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const nativeDlg = dlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    const surface = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const body = dlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const handle = dlg?.shadowRoot?.querySelector('.m3e-sheet-handle') as HTMLElement | null;
    const header = dlg?.shadowRoot?.querySelector('.m3e-dialog-header-slot') as HTMLElement | null;

    // 1. Partial bottom-sheet (non-fullscreen)
    nativeDlg?.classList.remove('is-fullscreen-sheet', 'is-mobile-fullscreen');
    nativeDlg?.removeAttribute('data-fullscreen-sheet');
    const sRect = surface?.getBoundingClientRect();
    const bRect = body?.getBoundingClientRect();
    const hndRect = handle?.getBoundingClientRect();
    const hdrRect = header?.getBoundingClientRect();

    const partial = {
      hasAll: Boolean(sRect && bRect && hndRect && hdrRect),
      bottomDiff: sRect && bRect ? Math.abs(sRect.bottom - bRect.bottom) : 999,
      handleTopGap: sRect && hndRect ? hndRect.top - sRect.top : 999,
      headerHandleGap: hdrRect && hndRect ? hdrRect.top - hndRect.bottom : 999,
    };

    // 2. Fullscreen-sheet with runtime safe-area inset top (36px)
    if (nativeDlg) {
      nativeDlg.classList.add('is-fullscreen-sheet');
      nativeDlg.style.setProperty('--m3e-runtime-safe-top', '36px');
    }
    const fullHndRect = handle?.getBoundingClientRect();

    return {
      ...partial,
      fullHandleTop: fullHndRect ? fullHndRect.top : -1,
    };
  });

  expect(metrics.hasAll).toBe(true);
  expect(metrics.bottomDiff, `expected edge-to-edge bottom, diff=${metrics.bottomDiff}`).toBeLessThanOrEqual(1);
  expect(metrics.handleTopGap, `expected <= 20px above handle, got ${metrics.handleTopGap}`).toBeLessThanOrEqual(20);
  expect(metrics.headerHandleGap, `expected <= 16px between handle and header, got ${metrics.headerHandleGap}`).toBeLessThanOrEqual(16);
  expect(metrics.fullHandleTop, `expected handleTop >= 40px on fullscreen-sheet, got ${metrics.fullHandleTop}`).toBeGreaterThanOrEqual(40);
  expect(pageErrors).toEqual([]);
});

test('real mouse.wheel scrolls selector dialog and media Cast/Sources sub-sheet without opt-list trap', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  // 1. Selector dialog
  await openCardPopup(page, 'card-select');
  await page.waitForTimeout(350);
  const selPos = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-select"]');
    const opt = card?.shadowRoot?.querySelector('m3e-option-selector');
    const list = opt?.shadowRoot?.querySelector('.opt-list') as HTMLElement | null;
    const row2 = opt?.shadowRoot?.querySelectorAll('.opt-row')[1] as HTMLElement | undefined;
    const r = row2?.getBoundingClientRect();
    const cs = list ? getComputedStyle(list) : null;
    return {
      cx: r ? Math.round(r.left + r.width / 2) : 0,
      cy: r ? Math.round(r.top + r.height / 2) : 0,
      listOverflowY: cs?.overflowY ?? '',
      listOverscroll: cs?.overscrollBehavior ?? '',
    };
  });
  expect(selPos.listOverflowY).toBe('visible');
  expect(selPos.listOverscroll).not.toBe('contain');
  await page.mouse.move(selPos.cx, selPos.cy);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(150);
  const selScrollTop = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-select"]');
    const body = card?.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('.m3e-dialog-body');
    return body?.scrollTop ?? 0;
  });
  expect(selScrollTop, 'mouse.wheel must scroll selector .m3e-dialog-body').toBeGreaterThan(0);
  await closeAllDialogs(page);

  // 2. Media Cast/Sources sub-sheet
  await openCardPopup(page, 'card-media');
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    (popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);
  const castPos = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    const opt = popup?.shadowRoot?.querySelector('m3e-option-selector');
    const list = opt?.shadowRoot?.querySelector('.opt-list') as HTMLElement | null;
    const row = opt?.shadowRoot?.querySelector('.opt-row') as HTMLElement | null;
    const r = row?.getBoundingClientRect();
    const cs = list ? getComputedStyle(list) : null;
    return {
      cx: r ? Math.round(r.left + r.width / 2) : 0,
      cy: r ? Math.round(r.top + r.height / 2) : 0,
      listOverflowY: cs?.overflowY ?? '',
      listOverscroll: cs?.overscrollBehavior ?? '',
    };
  });
  expect(castPos.listOverflowY).toBe('visible');
  expect(castPos.listOverscroll).not.toBe('contain');
  await page.mouse.move(castPos.cx, castPos.cy);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(150);
  const castScrollTop = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    const sub = popup?.shadowRoot?.querySelector('m3e-sub-sheet');
    const body = sub?.shadowRoot?.querySelector('.sub-sheet-body');
    return body?.scrollTop ?? 0;
  });
  expect(castScrollTop, 'mouse.wheel must scroll Cast/Sources .sub-sheet-body').toBeGreaterThan(0);
  await closeAllDialogs(page);

  expect(pageErrors).toEqual([]);
});

test('media player desktop 1280x800 has zero body overflow and Cast/Sources scrolls via wheel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-media');
  await page.waitForTimeout(350);

  const mainOverflow = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    const body = popup?.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('.m3e-dialog-body');
    return body ? body.scrollHeight - body.clientHeight : 999;
  });
  expect(mainOverflow, 'media player body at 1280x800 must fit without vertical overflow').toBeLessThanOrEqual(1);

  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    (popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  const castPos = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    const opt = popup?.shadowRoot?.querySelector('m3e-option-selector');
    const row2 = opt?.shadowRoot?.querySelectorAll('.opt-row')[1] as HTMLElement | undefined;
    const r = row2?.getBoundingClientRect();
    return { cx: r ? Math.round(r.left + r.width / 2) : 0, cy: r ? Math.round(r.top + r.height / 2) : 0 };
  });
  await page.mouse.move(castPos.cx, castPos.cy);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(150);

  const castTop = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]');
    const popup = card?.shadowRoot?.querySelector('m3e-media-popup');
    const sub = popup?.shadowRoot?.querySelector('m3e-sub-sheet');
    return sub?.shadowRoot?.querySelector('.sub-sheet-body')?.scrollTop ?? 0;
  });
  expect(castTop, 'mouse.wheel must scroll Cast/Sources on desktop 1280x800').toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});

test('remote custom selector (_remoteSelectorSheet) scrolls via mouse.wheel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-status-remote');
  await page.waitForTimeout(350);

  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-status-remote"]') as (HTMLElement & {
      _openRemoteSelectorSheet?: (req: {
        title: string;
        options: string[];
        current: string;
        onSelect: () => void;
      }) => void;
    }) | null;
    card?._openRemoteSelectorSheet?.({
      title: 'Inputs',
      options: Array.from({ length: 12 }, (_, i) => `HDMI ${i + 1}`),
      current: 'HDMI 1',
      onSelect: () => {},
    });
  });
  await page.waitForTimeout(350);

  const pos = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-status-remote"]');
    const opt = card?.shadowRoot?.querySelector('m3e-sub-sheet m3e-option-selector');
    const row2 = opt?.shadowRoot?.querySelectorAll('.opt-row')[1] as HTMLElement | undefined;
    const r = row2?.getBoundingClientRect();
    return { cx: r ? Math.round(r.left + r.width / 2) : 0, cy: r ? Math.round(r.top + r.height / 2) : 0 };
  });
  await page.mouse.move(pos.cx, pos.cy);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(150);

  const scrollTop = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-status-remote"]');
    const sub = card?.shadowRoot?.querySelector('m3e-sub-sheet');
    return sub?.shadowRoot?.querySelector('.sub-sheet-body')?.scrollTop ?? 0;
  });
  expect(scrollTop, 'mouse.wheel must scroll _remoteSelectorSheet').toBeGreaterThan(0);
  expect(pageErrors).toEqual([]);
});

test('light-group mobile 390x844 respects safe-top >= 40 and split-scroll keeps capsule fixed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    (card?.shadowRoot?.querySelector('.expand-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(450);

  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-top', '36px');
    const card = document.querySelector('[data-testid="card-light-group"]');
    const nativeDlg = card?.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    nativeDlg?.style.setProperty('--m3e-runtime-safe-top', '36px');
  });
  await page.waitForTimeout(50);

  const before = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const hdr = card?.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-sticky-bar');
    const body = dlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const primary = dlg?.shadowRoot?.querySelector('.m3e-dialog-primary') as HTMLElement | null;
    const secondary = dlg?.shadowRoot?.querySelector('.m3e-dialog-secondary') as HTMLElement | null;
    return {
      headerTop: hdr?.getBoundingClientRect().top ?? -1,
      bodyOverflowY: body ? body.scrollHeight - body.clientHeight : 999,
      beforePrimaryTop: primary?.getBoundingClientRect().top ?? -1,
      secScrollable: Boolean(secondary && secondary.scrollHeight > secondary.clientHeight),
    };
  });

  expect(before.headerTop, `expected headerTop >= 40px, got ${before.headerTop}`).toBeGreaterThanOrEqual(40);
  expect(before.bodyOverflowY, 'split-scroll .m3e-dialog-body must not overflow').toBeLessThanOrEqual(1);
  expect(before.secScrollable, '.m3e-dialog-secondary must scroll with 8 lights').toBe(true);

  const after = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const primary = dlg?.shadowRoot?.querySelector('.m3e-dialog-primary') as HTMLElement | null;
    const secondary = dlg?.shadowRoot?.querySelector('.m3e-dialog-secondary') as HTMLElement | null;
    if (secondary) secondary.scrollTop = 150;
    return {
      secTop: secondary?.scrollTop ?? 0,
      afterPrimaryTop: primary?.getBoundingClientRect().top ?? -1,
    };
  });

  expect(after.secTop).toBeGreaterThan(0);
  expect(Math.abs(after.afterPrimaryTop - before.beforePrimaryTop), 'capsule must stay fixed while tiles scroll').toBeLessThanOrEqual(1);
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-top', '24px');
  });
  expect(pageErrors).toEqual([]);
});

test('media-popup and Cast sub-sheet execute two-phase close animation before unmount on 390x844', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await openCardPopup(page, 'card-media');

  await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    (popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(450);

  await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    const subSheet = popup?.shadowRoot?.querySelector('m3e-sub-sheet');
    (subSheet?.shadowRoot?.querySelector('.close-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(30);

  const duringSubClose = await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    const subSheet = popup?.shadowRoot?.querySelector('m3e-sub-sheet');
    const surface = subSheet?.shadowRoot?.querySelector('.m3e-sub-sheet-surface') as HTMLElement | null;
    return {
      rendered: subSheet?.hasAttribute('data-rendered') ?? false,
      closing: subSheet?.hasAttribute('closing') ?? false,
      surfaceClosing: surface?.classList.contains('is-closing') ?? false,
      animCount: surface?.getAnimations().length ?? 0,
    };
  });
  expect(duringSubClose.rendered, 'sub-sheet must stay rendered during exit animation').toBe(true);
  expect(duringSubClose.closing, 'sub-sheet must set [closing] during exit').toBe(true);
  expect(duringSubClose.surfaceClosing).toBe(true);
  expect(duringSubClose.animCount).toBeGreaterThan(0);

  await page.waitForTimeout(350);
  const afterSubClose = await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    const subSheet = popup?.shadowRoot?.querySelector('m3e-sub-sheet');
    return subSheet?.hasAttribute('data-rendered') ?? false;
  });
  expect(afterSubClose, 'sub-sheet must unmount after exit animation').toBe(false);

  await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    const hdr = popup?.shadowRoot?.querySelector('m3e-popup-header');
    (hdr?.shadowRoot?.querySelector('button') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(30);

  const duringDlgClose = await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    const dlg = popup?.shadowRoot?.querySelector('m3e-dialog');
    const nativeDlg = dlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    return {
      closing: dlg?.hasAttribute('closing') ?? false,
      nativeOpen: nativeDlg?.open ?? false,
    };
  });
  expect(duringDlgClose.closing, 'm3e-dialog must set [closing] during exit').toBe(true);
  expect(duringDlgClose.nativeOpen, 'native dialog must stay open during exit animation').toBe(true);

  await page.waitForTimeout(350);
  const afterDlgClose = await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    const nativeDlg = popup?.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    return nativeDlg?.open ?? false;
  });
  expect(afterDlgClose, 'native dialog must close after exit animation').toBe(false);
  expect(pageErrors).toEqual([]);
});

test('light-group landscape 844x390 falls back to unified scrollable .m3e-dialog-body', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    (card?.shadowRoot?.querySelector('.expand-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(450);

  const metrics = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const body = card?.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    return {
      overflowY: body ? getComputedStyle(body).overflowY : '',
      scrollHeight: body?.scrollHeight ?? 0,
      clientHeight: body?.clientHeight ?? 0,
    };
  });

  expect(metrics.overflowY).toBe('auto');
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight);
  expect(pageErrors).toEqual([]);
});

test('real mouse click on m3e-popup-header close button inside draggable m3e-dialog is not stolen by drag', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-select"]');
    (card?.shadowRoot?.querySelector('ha-card') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(450);

  const btnCenter = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-select"]');
    const hdr = card?.shadowRoot?.querySelector('m3e-popup-header');
    const btn = hdr?.shadowRoot?.querySelector('button') as HTMLElement | null;
    const rect = btn?.getBoundingClientRect();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
  });

  expect(btnCenter).not.toBeNull();
  await page.mouse.click(btnCenter!.x, btnCenter!.y);
  await page.waitForTimeout(400);

  const isOpen = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-select"]');
    const nativeDlg = card?.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    return nativeDlg?.open ?? false;
  });

  expect(isOpen, 'header close button click must close draggable dialog').toBe(false);
  expect(pageErrors).toEqual([]);
});

test('setting-button renders MainSwitchBar anatomy, concentric 28px pressed thumb, and toggles state', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  // Verify initial resting anatomy (OFF)
  const initial = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-setting-button"]') as any;
    const sb = card?.shadowRoot?.querySelector('m3e-setting-button');
    const btn = sb?.shadowRoot?.querySelector('.setting-btn') as HTMLElement | null;
    const sw = sb?.shadowRoot?.querySelector('.setting-switch') as HTMLElement | null;
    const thumb = sb?.shadowRoot?.querySelector('.setting-thumb') as HTMLElement | null;
    const btnRect = btn?.getBoundingClientRect();
    const thumbRect = thumb?.getBoundingClientRect();
    const csBtn = btn ? getComputedStyle(btn) : null;
    return {
      role: btn?.getAttribute('role'),
      ariaChecked: btn?.getAttribute('aria-checked'),
      btnHeight: btnRect?.height ?? 0,
      borderRadius: csBtn ? parseFloat(csBtn.borderRadius) : 0,
      thumbW: thumbRect?.width ?? 0,
      thumbH: thumbRect?.height ?? 0,
      hasSwitch: Boolean(sw),
    };
  });

  expect(initial.role).toBe('switch');
  expect(initial.ariaChecked).toBe('false');
  expect(initial.btnHeight).toBeGreaterThanOrEqual(72);
  expect(initial.borderRadius).toBeGreaterThanOrEqual(36);
  expect(Math.round(initial.thumbW)).toBe(24);
  expect(Math.round(initial.thumbH)).toBe(24);
  expect(initial.hasSwitch).toBe(true);

  // Spy on hass.callService and press the button
  const btnCenter = await page.evaluate(() => {
    const calls: Array<{ domain: string; service: string; entity_id?: string }> = [];
    (window as any).__sbCalls = calls;
    const origCall = (window as any).__m3eHass.callService;
    (window as any).__m3eHass.callService = async (domain: string, service: string, data: any) => {
      calls.push({ domain, service, entity_id: data?.entity_id });
      return origCall(domain, service, data);
    };
    const card = document.querySelector('[data-testid="card-setting-button"]') as HTMLElement | null;
    card?.scrollIntoView({ block: 'center' });
    const btn = card?.shadowRoot?.querySelector('m3e-setting-button')?.shadowRoot?.querySelector('.setting-btn') as HTMLElement | null;
    const r = btn?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });

  expect(btnCenter).not.toBeNull();
  await page.mouse.move(btnCenter!.x, btnCenter!.y);
  await page.mouse.down();
  await page.waitForTimeout(180);

  const duringPress = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-setting-button"]');
    const sb = card?.shadowRoot?.querySelector('m3e-setting-button');
    const btn = sb?.shadowRoot?.querySelector('.setting-btn') as HTMLElement | null;
    const sw = sb?.shadowRoot?.querySelector('.setting-switch') as HTMLElement | null;
    const thumb = sb?.shadowRoot?.querySelector('.setting-thumb') as HTMLElement | null;
    const ripple = btn?.querySelector('.m3e-ripple');
    const swRect = sw?.getBoundingClientRect();
    const thumbRect = thumb?.getBoundingClientRect();
    return {
      isPressed: btn?.classList.contains('is-pressed') ?? false,
      hasRipple: Boolean(ripple),
      thumbW: thumbRect?.width ?? 0,
      thumbH: thumbRect?.height ?? 0,
      insideTrack: Boolean(
        swRect &&
          thumbRect &&
          thumbRect.left >= swRect.left &&
          thumbRect.right <= swRect.right &&
          thumbRect.top >= swRect.top &&
          thumbRect.bottom <= swRect.bottom,
      ),
    };
  });

  expect(duringPress.isPressed).toBe(true);
  expect(duringPress.hasRipple).toBe(true);
  expect(Math.round(duringPress.thumbW)).toBe(28);
  expect(Math.round(duringPress.thumbH)).toBe(28);
  expect(duringPress.insideTrack, 'pressed 28px thumb must stay inside 52x32 track').toBe(true);

  await page.mouse.up();
  await page.waitForTimeout(200);

  const afterClick = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-setting-button"]') as HTMLElement | null;
    card?.scrollIntoView({ block: 'center' });
    const btn = card?.shadowRoot?.querySelector('m3e-setting-button')?.shadowRoot?.querySelector('.setting-btn') as HTMLElement | null;
    return {
      ariaChecked: btn?.getAttribute('aria-checked'),
      isChecked: btn?.classList.contains('is-checked') ?? false,
      calls: (window as any).__sbCalls,
    };
  });

  expect(afterClick.ariaChecked).toBe('true');
  expect(afterClick.isChecked).toBe(true);
  expect(afterClick.calls).toEqual([
    { domain: 'switch', service: 'turn_on', entity_id: 'switch.presa_2' },
  ]);
  expect(pageErrors).toEqual([]);
});

test('media popup hides Cast on single-player status card, uses player friendly_name in Cast, and gates Power by supported_features', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  // 1. Single-player status card (media_player.spotify, no 128/256 bits) -> no Cast pill, no Power button
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-status-media-single"]') as HTMLElement | null;
    card?.scrollIntoView({ block: 'center' });
    (card?.shadowRoot?.querySelector('ha-card') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  const singleCheck = await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-status-media-single"]')
      ?.shadowRoot?.querySelector('m3e-media-popup');
    const hdr = popup?.shadowRoot?.querySelector('m3e-popup-header');
    return {
      hasCastBtn: Boolean(popup?.shadowRoot?.querySelector('.cast-pill-btn')),
      hasPowerBtn: Boolean(hdr?.shadowRoot?.querySelector('[aria-label="Power"]')),
    };
  });
  expect(singleCheck.hasCastBtn, 'single-player status card must hide Cast button').toBe(false);
  expect(singleCheck.hasPowerBtn, 'player without TURN_ON/TURN_OFF bits must hide Power button').toBe(false);

  // Close single-player popup
  await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-status-media-single"]')
      ?.shadowRoot?.querySelector('m3e-media-popup') as any;
    popup?.close?.();
  });
  await page.waitForTimeout(350);

  // 2. Multi-player status card -> Cast button visible; player row shows friendly_name ('Spotify'), not source ('Echo dot')
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-status-media-multi"]') as HTMLElement | null;
    card?.scrollIntoView({ block: 'center' });
    (card?.shadowRoot?.querySelector('ha-card') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-status-media-multi"]')
      ?.shadowRoot?.querySelector('m3e-media-popup');
    (popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  const multiCheck = await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-status-media-multi"]')
      ?.shadowRoot?.querySelector('m3e-media-popup');
    const selectedName =
      popup?.shadowRoot?.querySelector('.cast-row.is-selected .cast-row-name')?.textContent?.trim() ?? '';
    const optSel = popup?.shadowRoot?.querySelector('m3e-option-selector');
    const sourceLabels = Array.from(optSel?.shadowRoot?.querySelectorAll('.opt-label') ?? []).map((el) =>
      el.textContent?.trim(),
    );
    return { selectedName, sourceLabels };
  });
  expect(multiCheck.selectedName).toBe('Spotify');
  expect(multiCheck.sourceLabels).toContain('Echo dot');

  await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-status-media-multi"]')
      ?.shadowRoot?.querySelector('m3e-media-popup') as any;
    popup?.close?.();
  });
  await page.waitForTimeout(350);

  // 3. media_player.salone -> Power button omitted from default header actions (Batch 1 #8)
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-media"]') as HTMLElement | null;
    card?.scrollIntoView({ block: 'center' });
    (card?.shadowRoot?.querySelector('ha-card') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  const salonePower = await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-media"]')
      ?.shadowRoot?.querySelector('m3e-media-popup');
    const hdr = popup?.shadowRoot?.querySelector('m3e-popup-header');
    return Boolean(hdr?.shadowRoot?.querySelector('[aria-label="Power"]'));
  });
  expect(salonePower, 'media_player default header omits Power button').toBe(false);
  expect(pageErrors).toEqual([]);
});

test('multistate-timeline renders single-row header, continuous rail, and morphs selected pill 10px -> 20px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.waitForTimeout(300);

  const initial = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-multistate-timeline"]');
    const sr = card?.shadowRoot;
    const timeline = sr?.querySelector('.v-timeline') as HTMLElement | null;
    const rows = Array.from(sr?.querySelectorAll('.v-row') ?? []) as HTMLElement[];
    const bars = Array.from(sr?.querySelectorAll('.v-bar') ?? []) as HTMLElement[];
    return {
      hasSub: Boolean(sr?.querySelector('.entity-sub')),
      rowCount: rows.length,
      timelineOverscroll: timeline ? getComputedStyle(timeline).overscrollBehavior : '',
      barWidths: bars.map((b) => Math.round(b.getBoundingClientRect().width)),
    };
  });

  expect(initial.hasSub, 'header must not render time subtitle').toBe(false);
  expect(initial.rowCount).toBeGreaterThanOrEqual(3);
  expect(initial.timelineOverscroll).not.toBe('contain');
  for (const w of initial.barWidths) {
    expect(w).toBe(10);
  }

  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-multistate-timeline"]');
    (card?.shadowRoot?.querySelectorAll('.v-row')[1] as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(420);

  const afterSelect = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-multistate-timeline"]');
    const sr = card?.shadowRoot;
    const rows = Array.from(sr?.querySelectorAll('.v-row') ?? []) as HTMLElement[];
    const bars = Array.from(sr?.querySelectorAll('.v-bar') ?? []) as HTMLElement[];
    return {
      ariaSelected: rows.map((r) => r.getAttribute('aria-selected')),
      barWidths: bars.map((b) => Math.round(b.getBoundingClientRect().width)),
    };
  });

  expect(afterSelect.ariaSelected[1]).toBe('true');
  expect(afterSelect.barWidths[1]).toBe(20);
  expect(afterSelect.barWidths[0]).toBe(10);
  expect(pageErrors).toEqual([]);
});

test('alarm-card renders adaptive 196px/184px tiles, 76px + Nuova tile, and toggles switch without opening dialog', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  const layout = await page.evaluate(() => {
    const measure = (testId: string) => {
      const card = document.querySelector(`[data-testid="${testId}"]`);
      const sr = card?.shadowRoot;
      const carousel = sr?.querySelector('.alarm-carousel') as HTMLElement | null;
      const tiles = Array.from(sr?.querySelectorAll('.alarm-tile') ?? []) as HTMLElement[];
      const addTile = sr?.querySelector('.alarm-add-tile') as HTMLElement | null;
      const cs = carousel ? getComputedStyle(carousel) : null;
      return {
        tileWidths: tiles.map((t) => Math.round(t.getBoundingClientRect().width)),
        addWidth: addTile ? Math.round(addTile.getBoundingClientRect().width) : 0,
        overflowX: cs?.overflowX ?? '',
        overscroll: cs?.overscrollBehavior ?? '',
      };
    };
    return {
      one: measure('card-alarm-1'),
      two: measure('card-alarm-2'),
      three: measure('card-alarm-3'),
    };
  });

  expect(layout.one.tileWidths).toEqual([196]);
  expect(layout.two.tileWidths).toEqual([196, 196]);
  expect(layout.three.tileWidths).toEqual([184, 184, 184]);
  expect(layout.three.addWidth).toBe(76);
  expect(layout.three.overflowX).toBe('auto');
  expect(layout.three.overscroll).not.toBe('contain');

  // Toggle switch on card-alarm-1 -> updates aria-checked & data-active without opening dialog
  const before = await page.evaluate(() => {
    const sr = document.querySelector('[data-testid="card-alarm-1"]')?.shadowRoot;
    const tile = sr?.querySelector('.alarm-tile') as HTMLElement | null;
    const sw = sr?.querySelector('.alarm-switch') as HTMLElement | null;
    return {
      active: tile?.getAttribute('data-active'),
      checked: sw?.getAttribute('aria-checked'),
    };
  });
  expect(before.active).toBe('true');
  expect(before.checked).toBe('true');

  await page.evaluate(() => {
    const sr = document.querySelector('[data-testid="card-alarm-1"]')?.shadowRoot;
    (sr?.querySelector('.alarm-switch') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(250);

  const after = await page.evaluate(() => {
    const sr = document.querySelector('[data-testid="card-alarm-1"]')?.shadowRoot;
    const tile = sr?.querySelector('.alarm-tile') as HTMLElement | null;
    const sw = sr?.querySelector('.alarm-switch') as HTMLElement | null;
    const dlg = sr?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    return {
      active: tile?.getAttribute('data-active'),
      checked: sw?.getAttribute('aria-checked'),
      dialogOpen: Boolean(dlg?.open),
    };
  });

  expect(after.active).toBe('false');
  expect(after.checked).toBe('false');
  expect(after.dialogOpen, 'clicking switch must not open edit dialog').toBe(false);
  expect(pageErrors).toEqual([]);
});

test('alarmo-popup renders compact 4-col text-only mode row with 3-state M3E hierarchy, blocks unready WS modes, switches area, and pulses card/badge during arming', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  // Open Alarmo Casa popup (4 modes, PIN required, open sensor, delay: null)
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-alarmo-pin"]') as HTMLElement | null;
    card?.scrollIntoView({ block: 'center' });
    (card?.shadowRoot?.querySelector('ha-card') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  // Check 4-col compact text-only grid, 3-state visual hierarchy, Skip delay chip, & tap blocked mode (armed_away)
  const gridCheck = await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup');
    const sr = popup?.shadowRoot;
    const grid = sr?.querySelector('.modes-grid') as HTMLElement | null;
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length : 0;
    const allBtns = Array.from(sr?.querySelectorAll('.mode-btn') ?? []) as HTMLElement[];
    const hasAnyIcon = allBtns.some((b) => Boolean(b.querySelector('ha-icon')));
    const maxBtnH = Math.max(0, ...allBtns.map((b) => b.getBoundingClientRect().height));
    const homeBtn = sr?.querySelector('.mode-btn[data-mode="armed_home"]') as HTMLElement | null;
    const awayBtn = sr?.querySelector('.mode-btn[data-mode="armed_away"]') as HTMLElement | null;
    const homeRadius = homeBtn ? parseFloat(getComputedStyle(homeBtn).borderRadius) : 0;
    const awayCs = awayBtn ? getComputedStyle(awayBtn) : null;
    const awayRadius = awayCs ? parseFloat(awayCs.borderRadius) : 0;
    const awayBorderStyle = awayCs?.borderTopStyle ?? '';
    const awayBg = awayCs?.backgroundColor ?? '';
    const homeBg = homeBtn ? getComputedStyle(homeBtn).backgroundColor : '';
    const hasSkipChip = Boolean(sr?.querySelector('.ctx-chip.is-skip'));
    awayBtn?.click();
    return { cols, hasAnyIcon, maxBtnH, homeRadius, awayRadius, awayBorderStyle, awayBg, homeBg, hasSkipChip };
  });
  await page.waitForTimeout(100);

  const blockedCheck = await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    const awayBtn = sr?.querySelector('.mode-btn[data-mode="armed_away"]');
    const badgeText = awayBtn?.querySelector('.blocked-badge')?.textContent?.trim() ?? '';
    const sensorsHighlighted = sr?.querySelector('.sensors-section')?.classList.contains('is-highlighted') ?? false;
    const subOpen = Boolean((sr?.querySelector('m3e-sub-sheet') as any)?.open);
    return { badgeText, sensorsHighlighted, subOpen };
  });

  expect(gridCheck.cols).toBe(4);
  expect(gridCheck.hasAnyIcon).toBe(false);
  expect(gridCheck.maxBtnH).toBeGreaterThanOrEqual(40);
  expect(gridCheck.maxBtnH).toBeLessThanOrEqual(48);
  expect(gridCheck.homeRadius).toBe(16);
  expect(gridCheck.awayRadius).toBe(10);
  expect(gridCheck.awayBorderStyle).toBe('dashed');
  expect(gridCheck.awayBg).not.toBe(gridCheck.homeBg);
  expect(gridCheck.hasSkipChip).toBe(true);
  expect(blockedCheck.badgeText).toBe('!');
  expect(blockedCheck.sensorsHighlighted).toBe(true);
  expect(blockedCheck.subOpen).toBe(false);

  // Enable Bypass open (force) and tap armed_away -> opens PIN sub-sheet with dynamic dots & full-width footer Confirm
  await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    (sr?.querySelector('.ctx-chip.is-force') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(80);
  await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    (sr?.querySelector('.mode-btn[data-mode="armed_away"]') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  // Enter 5 digits on keypad (no 4-digit cap)
  const pinCheck = await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    const subOpen = Boolean((sr?.querySelector('m3e-sub-sheet') as any)?.open);
    const keys = Array.from(sr?.querySelectorAll('.keypad-key') ?? []) as HTMLElement[];
    const key1 = keys.find((k) => k.textContent?.trim() === '1');
    for (let i = 0; i < 5; i++) key1?.click();
    const confirmRect = sr?.querySelector('.primary-confirm-btn')?.getBoundingClientRect();
    return {
      subOpen,
      confirmWidth: confirmRect?.width ?? 0,
      confirmHeight: confirmRect?.height ?? 0,
    };
  });
  await page.waitForTimeout(80);

  const dotCount = await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    return sr?.querySelectorAll('.pin-dot').length ?? 0;
  });
  expect(pinCheck.subOpen).toBe(true);
  expect(pinCheck.confirmWidth).toBeGreaterThanOrEqual(200);
  expect(pinCheck.confirmHeight).toBeGreaterThanOrEqual(48);
  expect(dotCount).toBe(5);

  // Close sub-sheet, then switch area via Single Selector at bottom
  await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    const sub = sr?.querySelector('m3e-sub-sheet') as HTMLElement | null;
    sub?.dispatchEvent(new CustomEvent('m3e-close', { bubbles: false, composed: false }));
  });
  await page.waitForTimeout(350);

  await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    const singleSel = sr?.querySelector('m3e-single-selector');
    (singleSel?.shadowRoot?.querySelector('.m3e-selector-trigger, .selector-pill') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(300);

  await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    const optSel = sr?.querySelector('m3e-option-selector');
    const rows = Array.from(optSel?.shadowRoot?.querySelectorAll('.opt-row') ?? []) as HTMLElement[];
    rows[1]?.click();
  });
  await page.waitForTimeout(350);

  const switchedTitle = await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    const hdr = sr?.querySelector('m3e-popup-header') as any;
    return hdr?.defaultTitle ?? '';
  });
  expect(switchedTitle).toBe('Alarmo Garage');

  // Close main popup & test desktop 1280x800 + no-PIN card-alarmo-nopin
  await page.evaluate(() => {
    const popup = document
      .querySelector('[data-testid="card-alarmo-pin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup') as any;
    popup?.close?.();
  });
  await page.waitForTimeout(350);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-alarmo-nopin"]') as HTMLElement | null;
    card?.scrollIntoView({ block: 'center' });
    (card?.shadowRoot?.querySelector('ha-card') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-nopin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    (sr?.querySelector('.mode-btn[data-mode="armed_home"]') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  const noPinCheck = await page.evaluate(() => {
    const sr = document
      .querySelector('[data-testid="card-alarmo-nopin"]')
      ?.shadowRoot?.querySelector('m3e-alarmo-popup')?.shadowRoot;
    const confirmDlg = sr?.querySelector('m3e-confirm-dialog') as HTMLElement | null;
    const confirmSr = confirmDlg?.shadowRoot;
    const confirmRect = confirmSr?.querySelector('.confirm-btn.is-primary')?.getBoundingClientRect();
    const cancelRect = confirmSr?.querySelector('.confirm-btn.is-secondary')?.getBoundingClientRect();
    return {
      subOpen: Boolean((confirmDlg as any)?.open),
      hasKeypad: Boolean(sr?.querySelector('.keypad-grid')),
      confirmWidth: confirmRect?.width ?? 0,
      cancelWidth: cancelRect?.width ?? 0,
    };
  });

  expect(noPinCheck.subOpen).toBe(true);
  expect(noPinCheck.hasKeypad).toBe(false);
  expect(noPinCheck.confirmWidth).toBeGreaterThanOrEqual(200);
  expect(noPinCheck.cancelWidth).toBeGreaterThanOrEqual(200);

  // Verify active pill styling (9999px + primary bg) AND arming pulse on m3e-status-card + m3e-status-badge
  const armingCheck = await page.evaluate(async () => {
    const card = document.querySelector('[data-testid="card-alarmo-nopin"]') as any;
    const entityId = card?._config?.entity || 'alarm_control_panel.alarmo_nopin';
    const baseHass = card.hass;
    const cloneHass = (state: string, nextState?: string) => ({
      ...baseHass,
      states: {
        ...baseHass.states,
        [entityId]: {
          ...baseHass.states[entityId],
          state,
          attributes: {
            ...baseHass.states[entityId]?.attributes,
            ...(nextState ? { next_state: nextState } : { next_state: null }),
          },
        },
      },
    });

    // Mount a matching m3e-status-badge for the same alarm entity
    const badge = document.createElement('m3e-status-badge') as any;
    badge.setConfig({ type: 'custom:m3e-status-badge', entity: entityId });
    document.body.appendChild(badge);

    // State = arming -> next_state = armed_away (supported on card-alarmo-nopin)
    const armingHass = cloneHass('arming', 'armed_away');
    card.hass = armingHass;
    badge.hass = armingHass;
    await card.updateComplete;
    await badge.updateComplete;
    const popup = card.shadowRoot?.querySelector('m3e-alarmo-popup') as any;
    if (popup) {
      popup.hass = armingHass;
      await popup.updateComplete;
    }

    const activeBtn = popup?.shadowRoot?.querySelector('.mode-btn[data-mode="armed_away"]') as HTMLElement | null;
    const idleBtn = popup?.shadowRoot?.querySelector('.mode-btn[data-mode="armed_home"]') as HTMLElement | null;
    const activeRadius = activeBtn ? parseFloat(getComputedStyle(activeBtn).borderRadius) : 0;
    const activeBg = activeBtn ? getComputedStyle(activeBtn).backgroundColor : '';
    const idleBg = idleBtn ? getComputedStyle(idleBtn).backgroundColor : '';

    const cardTile = card.shadowRoot?.querySelector('.status-tile') as HTMLElement | null;
    const badgeBtn = badge.shadowRoot?.querySelector('.m3e-badge') as HTMLElement | null;
    const cardArmingAnim = cardTile ? getComputedStyle(cardTile).animationName : 'none';
    const badgeArmingAnim = badgeBtn ? getComputedStyle(badgeBtn).animationName : 'none';

    // Transition to armed_night -> animation stops
    const armedHass = cloneHass('armed_night');
    card.hass = armedHass;
    badge.hass = armedHass;
    await card.updateComplete;
    await badge.updateComplete;
    const cardArmedAnim = cardTile ? getComputedStyle(cardTile).animationName : '';
    const badgeArmedAnim = badgeBtn ? getComputedStyle(badgeBtn).animationName : '';

    // Transition to disarmed -> animation stays off
    const disarmedHass = cloneHass('disarmed');
    card.hass = disarmedHass;
    badge.hass = disarmedHass;
    await card.updateComplete;
    await badge.updateComplete;
    const cardDisarmedAnim = cardTile ? getComputedStyle(cardTile).animationName : '';
    const badgeDisarmedAnim = badgeBtn ? getComputedStyle(badgeBtn).animationName : '';

    badge.remove();
    return {
      activeRadius,
      activeBg,
      idleBg,
      cardArmingAnim,
      badgeArmingAnim,
      cardArmedAnim,
      badgeArmedAnim,
      cardDisarmedAnim,
      badgeDisarmedAnim,
    };
  });

  expect(armingCheck.activeRadius).toBeGreaterThanOrEqual(20);
  expect(armingCheck.activeBg).not.toBe(armingCheck.idleBg);
  expect(armingCheck.activeBg).not.toBe(gridCheck.awayBg);
  expect(armingCheck.cardArmingAnim).not.toBe('none');
  expect(armingCheck.badgeArmingAnim).not.toBe('none');
  expect(armingCheck.cardArmedAnim).toBe('none');
  expect(armingCheck.badgeArmedAnim).toBe('none');
  expect(armingCheck.cardDisarmedAnim).toBe('none');
  expect(armingCheck.badgeDisarmedAnim).toBe('none');
  expect(pageErrors).toEqual([]);
});

test('closed fullscreen m3e-dialog never renders inline (display: none, height: 0)', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  for (const vp of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(vp);
    await waitHarnessReady(page);

    const check = await page.evaluate(async () => {
      // 1. Standalone closed <m3e-dialog archetype="fullscreen">
      const standalone = document.createElement('m3e-dialog') as any;
      standalone.archetype = 'fullscreen';
      standalone.open = false;
      standalone.innerHTML = '<div style="height: 200px">Hidden</div>';
      document.body.appendChild(standalone);
      await customElements.whenDefined('m3e-dialog');
      await standalone.updateComplete;
      const sDlg = standalone.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
      const standaloneDisplay = sDlg ? getComputedStyle(sDlg).display : '';
      const standaloneHeight = sDlg ? sDlg.getBoundingClientRect().height : -1;
      standalone.remove();

      // 2. Existing closed fullscreen popup card (card-popup-collapsing)
      const card = document.querySelector('[data-testid="card-popup-collapsing"]');
      const cardDlg = card?.shadowRoot
        ?.querySelector('m3e-dialog')
        ?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
      const cardDisplay = cardDlg ? getComputedStyle(cardDlg).display : '';
      const cardHeight = cardDlg ? cardDlg.getBoundingClientRect().height : -1;

      return {
        hasSDlg: Boolean(sDlg),
        hasCardDlg: Boolean(cardDlg),
        standaloneDisplay,
        standaloneHeight,
        cardDisplay,
        cardHeight,
      };
    });

    expect(check).toEqual({
      hasSDlg: true,
      hasCardDlg: true,
      standaloneDisplay: 'none',
      standaloneHeight: 0,
      cardDisplay: 'none',
      cardHeight: 0,
    });
  }

  expect(pageErrors).toEqual([]);
});

test('symmetric close/back button inset (12px, 40x40) across desktop, mobile fullscreen, and mobile bottom sheets', async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  const measureCloseScript = `
    window.__m3eMeasurePopup = (testId, kind = 'dialog') => {
      const card = document.querySelector('[data-testid="' + testId + '"]');
      if (!card || !card.shadowRoot) return null;

      let container = null;
      let btn = null;

      const findInRoot = (root) => {
        if (!root) return;
        const m3eHdr = root.querySelector('m3e-popup-header');
        if (m3eHdr && m3eHdr.shadowRoot) {
          const b = m3eHdr.shadowRoot.querySelector('.m3e-ph-lead-btn');
          if (b) btn = b;
        }
        const directClose = root.querySelector('.m3e-close-btn, .close-btn, .map-overlay-btn');
        if (!btn && directClose) btn = directClose;
      };

      if (kind === 'sub-sheet') {
        const mediaPopup = card.shadowRoot.querySelector('m3e-media-popup');
        const sub = (mediaPopup && mediaPopup.shadowRoot ? mediaPopup.shadowRoot : card.shadowRoot).querySelector('m3e-sub-sheet');
        if (!sub || !sub.shadowRoot) return null;
        container = sub.shadowRoot.querySelector('.m3e-sub-sheet-surface');
        btn = sub.shadowRoot.querySelector('.header-btn');
        const handle = sub.shadowRoot.querySelector('.m3e-sheet-handle');
        if (!container || !btn) return null;
        const cRect = container.getBoundingClientRect();
        const bRect = btn.getBoundingClientRect();
        const hRect = handle ? handle.getBoundingClientRect() : null;
        const bCs = getComputedStyle(btn);
        const iconEl = Array.from(btn.querySelectorAll('svg, ha-icon')).find(
          (el) => el.getBoundingClientRect().width > 0,
        );
        const iRect = iconEl ? iconEl.getBoundingClientRect() : null;
        return {
          insetTop: Math.round(bRect.top - cRect.top),
          insetLeft: Math.round(bRect.left - cRect.left),
          width: Math.round(bRect.width),
          height: Math.round(bRect.height),
          closeTop: Math.round(bRect.top),
          handleBottom: hRect ? Math.round(hRect.bottom) : null,
          overflowX: bCs.overflowX,
          overflowY: bCs.overflowY,
          borderRadius: parseFloat(bCs.borderRadius) || 0,
          bg: bCs.backgroundColor,
          iconW: iRect ? Math.round(iRect.width) : 0,
          iconH: iRect ? Math.round(iRect.height) : 0,
        };
      }

      const nested = card.shadowRoot.querySelector('m3e-media-popup, m3e-alarmo-popup');
      if (nested && nested.shadowRoot) {
        const nDlg = nested.shadowRoot.querySelector('m3e-dialog');
        container = nDlg && nDlg.shadowRoot ? nDlg.shadowRoot.querySelector('.m3e-dialog-surface') : null;
        findInRoot(nested.shadowRoot);
      } else {
        const m3eDlg = card.shadowRoot.querySelector('m3e-dialog');
        if (m3eDlg && m3eDlg.shadowRoot) {
          container = m3eDlg.shadowRoot.querySelector('.m3e-dialog-surface');
          findInRoot(card.shadowRoot);
        } else {
          const rawDlg = card.shadowRoot.querySelector('dialog');
          if (rawDlg) {
            container = rawDlg.querySelector('.m3e-dialog-surface, .dialog-surface, .popup-surface, .map-popup-shell') || rawDlg;
            findInRoot(card.shadowRoot);
          }
        }
      }

      if (!container || !btn) return null;
      const cRect = container.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      const m3eDlg = card.shadowRoot.querySelector('m3e-dialog');
      const handle = m3eDlg && m3eDlg.shadowRoot ? m3eDlg.shadowRoot.querySelector('.m3e-sheet-handle') : null;
      const hRect = handle ? handle.getBoundingClientRect() : null;
      const bCs = getComputedStyle(btn);
      const iconEl = Array.from(btn.querySelectorAll('svg, ha-icon')).find(
        (el) => el.getBoundingClientRect().width > 0,
      );
      const iRect = iconEl ? iconEl.getBoundingClientRect() : null;
      return {
        insetTop: Math.round(bRect.top - cRect.top),
        insetLeft: Math.round(bRect.left - cRect.left),
        width: Math.round(bRect.width),
        height: Math.round(bRect.height),
        closeTop: Math.round(bRect.top),
        handleBottom: hRect ? Math.round(hRect.bottom) : null,
        overflowX: bCs.overflowX,
        overflowY: bCs.overflowY,
        borderRadius: parseFloat(bCs.borderRadius) || 0,
        bg: bCs.backgroundColor,
        iconW: iRect ? Math.round(iRect.width) : 0,
        iconH: iRect ? Math.round(iRect.height) : 0,
      };
    };
  `;

  // 1. Desktop (1280x800): all primary popups + Cast side-pane
  await page.setViewportSize({ width: 1280, height: 800 });
  await waitHarnessReady(page);
  await page.evaluate(measureCloseScript);

  const desktopFixtures = [
    'card-light',
    'card-climate',
    'card-sensor-extras',
    'card-portainer',
    'card-select',
    'card-media',
    'card-alarmo-pin',
    'card-alarm-1',
    'card-people',
  ];

  const desktopInsets: number[] = [];
  for (const fx of desktopFixtures) {
    await openCardPopup(page, fx);
    const m = await page.evaluate((id) => (window as any).__m3eMeasurePopup(id, 'dialog'), fx);
    expect(m, `missing metrics for ${fx}`).not.toBeNull();
    expect(Math.abs(m.insetTop - m.insetLeft), `${fx} desktop asymmetry`).toBeLessThanOrEqual(2);
    expect(Math.abs(m.insetTop - 12), `${fx} desktop insetTop=${m.insetTop}`).toBeLessThanOrEqual(2);
    expect(m.width).toBe(40);
    expect(m.height).toBe(40);
    expect(m.overflowX, `${fx} close overflowX`).toBe('hidden');
    expect(m.overflowY, `${fx} close overflowY`).toBe('hidden');
    expect(m.borderRadius, `${fx} close borderRadius`).toBeGreaterThanOrEqual(20);
    expect(m.iconW, `${fx} close iconW=${m.iconW}`).toBeGreaterThan(0);
    expect(m.iconW, `${fx} close iconW=${m.iconW}`).toBeLessThanOrEqual(22);
    expect(m.iconH, `${fx} close iconH=${m.iconH}`).toBeGreaterThan(0);
    expect(m.iconH, `${fx} close iconH=${m.iconH}`).toBeLessThanOrEqual(22);
    // Style 1 & 2 standard headers use transparent X at rest (including card-people now using <m3e-popup-header>)
    expect(m.bg, `${fx} close bg`).toBe('rgba(0, 0, 0, 0)');
    desktopInsets.push(m.insetTop);

    if (fx === 'card-media') {
      await page.evaluate(() => {
        const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
        (popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null)?.click();
      });
      await page.waitForTimeout(350);
      const subM = await page.evaluate(() => (window as any).__m3eMeasurePopup('card-media', 'sub-sheet'));
      expect(subM).not.toBeNull();
      expect(Math.abs(subM.insetTop - subM.insetLeft)).toBeLessThanOrEqual(2);
      expect(Math.abs(subM.insetTop - 12)).toBeLessThanOrEqual(2);
      expect(subM.width).toBe(40);
      expect(subM.height).toBe(40);
      expect(subM.overflowX).toBe('hidden');
      expect(subM.overflowY).toBe('hidden');
      expect(subM.borderRadius).toBeGreaterThanOrEqual(20);
      expect(subM.iconW).toBeGreaterThan(0);
      expect(subM.iconW).toBeLessThanOrEqual(22);
      expect(subM.iconH).toBeGreaterThan(0);
      expect(subM.iconH).toBeLessThanOrEqual(22);
      expect(subM.bg).toBe('rgba(0, 0, 0, 0)');
    }

    await page.evaluate((id) => {
      const card = document.querySelector(`[data-testid="${id}"]`) as any;
      card?.closePopup?.();
      const nested = card?.shadowRoot?.querySelector('m3e-media-popup, m3e-alarmo-popup') as any;
      nested?.close?.();
      const hdr = card?.shadowRoot?.querySelector('m3e-popup-header') as HTMLElement | null;
      (hdr?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null)?.click();
      const legBtn = card?.shadowRoot?.querySelector('.map-overlay-btn, .close-btn, .m3e-close-btn') as HTMLElement | null;
      legBtn?.click();
    }, fx);
    await page.waitForTimeout(350);
  }

  const maxInset = Math.max(...desktopInsets);
  const minInset = Math.min(...desktopInsets);
  expect(maxInset - minInset, `cross-popup insetTop spread ${minInset}..${maxInset}`).toBeLessThanOrEqual(2);

  // 2. Mobile fullscreen (390x844 with --safe-area-inset-top: 36px)
  await page.setViewportSize({ width: 390, height: 844 });
  await waitHarnessReady(page);
  await page.evaluate(measureCloseScript);
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-top', '36px');
  });
  await openCardPopup(page, 'card-popup-collapsing');
  await page.waitForTimeout(50);

  const fsM = await page.evaluate(() => (window as any).__m3eMeasurePopup('card-popup-collapsing', 'dialog'));
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('--safe-area-inset-top');
  });
  expect(fsM).not.toBeNull();
  expect(fsM.closeTop).toBeGreaterThanOrEqual(36);
  expect(Math.abs(fsM.insetTop - 36 - fsM.insetLeft)).toBeLessThanOrEqual(2);

  await page.evaluate(() => {
    const hdr = document.querySelector('[data-testid="card-popup-collapsing"]')?.shadowRoot?.querySelector('m3e-popup-header');
    (hdr?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  // 3. Mobile bottom sheets with drag handle (card-select draggable sheet + card-media Cast sub-sheet)
  await openCardPopup(page, 'card-select');
  const sheetDlgM = await page.evaluate(() => (window as any).__m3eMeasurePopup('card-select', 'dialog'));
  expect(sheetDlgM).not.toBeNull();
  expect(Math.abs(sheetDlgM.insetLeft - 12)).toBeLessThanOrEqual(2);
  expect(Math.abs(sheetDlgM.insetTop - 28)).toBeLessThanOrEqual(2);
  if (sheetDlgM.handleBottom !== null) {
    expect(sheetDlgM.closeTop).toBeGreaterThanOrEqual(sheetDlgM.handleBottom);
  }

  // Simulate expanded fullscreen detent -> safe-area padding (28px) applies smoothly
  await page.evaluate(() => {
    const dlg = document.querySelector('[data-testid="card-select"]')?.shadowRoot?.querySelector('m3e-dialog');
    const surf = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    surf?.style.setProperty('--m3e-sheet-corner-p', '1');
    surf?.style.setProperty('--m3e-sheet-safe-pad', '28px');
    surf?.classList.add('is-detent-expanded');
  });
  const fullSheetDlgM = await page.evaluate(() => (window as any).__m3eMeasurePopup('card-select', 'dialog'));
  expect(fullSheetDlgM).not.toBeNull();
  expect(Math.abs(fullSheetDlgM.insetTop - (28 + 28))).toBeLessThanOrEqual(2);
  await page.evaluate(() => {
    const dlg = document.querySelector('[data-testid="card-select"]')?.shadowRoot?.querySelector('m3e-dialog');
    const surf = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    surf?.style.removeProperty('--m3e-sheet-corner-p');
    surf?.style.removeProperty('--m3e-sheet-safe-pad');
    surf?.classList.remove('is-detent-expanded');
  });
  expect(sheetDlgM).not.toBeNull();
  expect(Math.abs(sheetDlgM.insetLeft - 12)).toBeLessThanOrEqual(2);
  expect(Math.abs(sheetDlgM.insetTop - 28)).toBeLessThanOrEqual(2);
  if (sheetDlgM.handleBottom !== null) {
    expect(sheetDlgM.closeTop).toBeGreaterThanOrEqual(sheetDlgM.handleBottom);
  }

  await page.evaluate(() => {
    (document.querySelector('[data-testid="card-select"]') as any)?.closePopup?.();
  });
  await page.waitForTimeout(350);

  await openCardPopup(page, 'card-media');
  await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    (popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);
  const sheetSubM = await page.evaluate(() => (window as any).__m3eMeasurePopup('card-media', 'sub-sheet'));
  expect(sheetSubM).not.toBeNull();
  expect(Math.abs(sheetSubM.insetLeft - 12)).toBeLessThanOrEqual(2);
  expect(Math.abs(sheetSubM.insetTop - 28)).toBeLessThanOrEqual(2);
  expect(Math.abs(sheetSubM.insetTop - sheetDlgM.insetTop)).toBeLessThanOrEqual(2);
  if (sheetSubM.handleBottom !== null) {
    expect(sheetSubM.closeTop).toBeGreaterThanOrEqual(sheetSubM.handleBottom);
  }

  expect(pageErrors).toEqual([]);
});

test('desktop 1280x800: long-press on light-group tile opening side-pane does not close dialog on mouseup, drag-out does not close, real backdrop click closes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    (card?.shadowRoot?.querySelector('.expand-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);

  const before = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const nativeDlg = dlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    const childCards = Array.from(card?.shadowRoot?.querySelectorAll('.popup-child-grid m3e-light-card') ?? []);
    const targetTile = childCards[1]?.shadowRoot?.querySelector('.tile-card') as HTMLElement | null;
    const r = targetTile?.getBoundingClientRect();
    return {
      open: Boolean(nativeDlg?.open),
      left: r?.left ?? 0,
      cx: r ? r.left + r.width / 2 : 0,
      cy: r ? r.top + r.height / 2 : 0,
    };
  });

  expect(before.open).toBe(true);
  expect(before.cx).toBeGreaterThan(0);

  await page.mouse.move(before.cx, before.cy);
  await page.mouse.down();

  await page.waitForFunction(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const nativeDlg = dlg?.shadowRoot?.querySelector('dialog.m3e-dialog');
    const subSheet = card?.shadowRoot?.querySelector('m3e-sub-sheet');
    return Boolean(nativeDlg?.classList.contains('has-side-pane') && subSheet?.hasAttribute('open'));
  }, null, { timeout: 1500 });

  // Wait for smooth 280ms side-pane expansion to shift the centered dialog left
  await page.waitForTimeout(320);

  const shiftedLeft = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const childCards = Array.from(card?.shadowRoot?.querySelectorAll('.popup-child-grid m3e-light-card') ?? []);
    const targetTile = childCards[1]?.shadowRoot?.querySelector('.tile-card') as HTMLElement | null;
    return targetTile?.getBoundingClientRect().left ?? 0;
  });
  expect(Math.abs(shiftedLeft - before.left)).toBeGreaterThan(20);

  await page.mouse.up();
  await page.waitForTimeout(300);

  const afterUp = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const nativeDlg = dlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    const subSheet = card?.shadowRoot?.querySelector('m3e-sub-sheet');
    const surface = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const sRect = surface?.getBoundingClientRect();
    return {
      dialogOpen: Boolean(nativeDlg?.open),
      hasSidePane: Boolean(nativeDlg?.classList.contains('has-side-pane')),
      subSheetOpen: Boolean(subSheet?.hasAttribute('open')),
      surfaceCx: sRect ? sRect.left + sRect.width / 2 : 0,
      surfaceCy: sRect ? sRect.top + sRect.height / 2 : 0,
    };
  });

  expect(afterUp.dialogOpen).toBe(true);
  expect(afterUp.hasSidePane).toBe(true);
  expect(afterUp.subSheetOpen).toBe(true);

  // Drag-out protection: pointerdown inside surface -> move to outer backdrop (10,10) -> pointerup
  await page.mouse.move(afterUp.surfaceCx, afterUp.surfaceCy);
  await page.mouse.down();
  await page.mouse.move(10, 10);
  await page.mouse.up();
  await page.waitForTimeout(300);

  const afterDragOut = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const nativeDlg = card?.shadowRoot
      ?.querySelector('m3e-dialog')
      ?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    return Boolean(nativeDlg?.open);
  });
  expect(afterDragOut).toBe(true);

  // Legitimate backdrop click: pointerdown + pointerup outside both panes at (10, 10) closes dialog
  await page.mouse.move(10, 10);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);

  const afterBackdropClick = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card-light-group"]');
    const nativeDlg = card?.shadowRoot
      ?.querySelector('m3e-dialog')
      ?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLDialogElement | null;
    return Boolean(nativeDlg?.open);
  });
  expect(afterBackdropClick).toBe(false);
  expect(pageErrors).toEqual([]);
});

test('full-bleed scrollers/swipes and dynamic scroll edge-fade on 390x844', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  // 1. Full-bleed + dynamic fade on .swatch-bar inside card-light <m3e-dialog>
  await openCardPopup(page, 'card-light');
  await page.waitForTimeout(350);

  const lightCheck = await page.evaluate(async () => {
    const card = document.querySelector('[data-testid="card-light"]') as any;
    const dlg = card?.shadowRoot?.querySelector('m3e-dialog');
    const surface = dlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const body = dlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const lc = card?.shadowRoot?.querySelector('m3e-light-control') as HTMLElement | null;
    const swatch = lc?.shadowRoot?.querySelector('.swatch-bar') as HTMLElement | null;
    if (!surface || !body || !swatch) return null;

    const sRect = surface.getBoundingClientRect();
    const swRect = swatch.getBoundingClientRect();

    // Ensure overflow exists if needed for fade verification
    const waitRaf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const maxScroll = swatch.scrollWidth - swatch.clientWidth;
    swatch.scrollLeft = 0;
    swatch.dispatchEvent(new Event('scroll'));
    await waitRaf();
    const atStart = {
      fadeLeft: swatch.hasAttribute('data-fade-left'),
      fadeRight: swatch.hasAttribute('data-fade-right'),
      mask: getComputedStyle(swatch).maskImage || getComputedStyle(swatch).webkitMaskImage,
    };

    let atMid = { fadeLeft: false, fadeRight: false };
    let atEnd = { fadeLeft: false, fadeRight: false };
    if (maxScroll > 12) {
      swatch.scrollLeft = Math.floor(maxScroll / 2);
      swatch.dispatchEvent(new Event('scroll'));
      await waitRaf();
      atMid = {
        fadeLeft: swatch.hasAttribute('data-fade-left'),
        fadeRight: swatch.hasAttribute('data-fade-right'),
      };
      swatch.scrollLeft = maxScroll;
      swatch.dispatchEvent(new Event('scroll'));
      await waitRaf();
      atEnd = {
        fadeLeft: swatch.hasAttribute('data-fade-left'),
        fadeRight: swatch.hasAttribute('data-fade-right'),
      };
    }

    return {
      leftDiff: Math.abs(swRect.left - sRect.left),
      rightDiff: Math.abs(swRect.right - sRect.right),
      bodyOverflowX: body.scrollWidth - body.clientWidth,
      maxScroll,
      atStart,
      atMid,
      atEnd,
    };
  });

  expect(lightCheck).not.toBeNull();
  expect(lightCheck!.leftDiff).toBeLessThanOrEqual(1);
  expect(lightCheck!.rightDiff).toBeLessThanOrEqual(1);
  expect(lightCheck!.bodyOverflowX).toBeLessThanOrEqual(1);
  if (lightCheck!.maxScroll > 12) {
    expect(lightCheck!.atStart.fadeLeft).toBe(false);
    expect(lightCheck!.atStart.fadeRight).toBe(true);
    expect(lightCheck!.atStart.mask).not.toBe('none');
    expect(lightCheck!.atMid.fadeLeft).toBe(true);
    expect(lightCheck!.atMid.fadeRight).toBe(true);
    expect(lightCheck!.atEnd.fadeLeft).toBe(true);
    expect(lightCheck!.atEnd.fadeRight).toBe(false);
  }

  await page.evaluate(() => {
    (document.querySelector('[data-testid="card-light"]') as any)?.closePopup?.();
  });
  await page.waitForTimeout(350);

  // 2. Full-bleed .swipe-li on m3e-todo-card & m3e-calendar-card (row rests at +20px)
  const swipeCheck = await page.evaluate(async () => {
    const baseHass = (document.querySelector('[data-testid="card-people"]') as any)?.hass;
    const grid = document.querySelector('#grid')!;
    const today = new Date().toISOString().slice(0, 10);

    const todo = document.createElement('m3e-todo-card') as any;
    todo.setConfig({ type: 'custom:m3e-todo-card', entities: ['todo.spesa'] });
    todo.hass = {
      ...baseHass,
      states: {
        ...baseHass.states,
        'todo.spesa': { entity_id: 'todo.spesa', state: '1', attributes: { friendly_name: 'Spesa', supported_features: 15 } },
      },
      callWS: async () => ({
        items: [{ uid: '1', summary: 'Latte', status: 'needs_action' }],
      }),
    };
    grid.appendChild(todo);
    await todo.updateComplete;
    await new Promise((r) => setTimeout(r, 120));

    const todoCard = todo.shadowRoot?.querySelector('ha-card.m3e-card') as HTMLElement | null;
    const todoLi = todo.shadowRoot?.querySelector('.swipe-li') as HTMLElement | null;
    const todoRow = todo.shadowRoot?.querySelector('.swipe-row') as HTMLElement | null;

    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const localToday = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

    const cal = document.createElement('m3e-calendar-card') as any;
    cal.setConfig({ type: 'custom:m3e-calendar-card', entities: ['calendar.casa'], default_view: 'chronological' });
    cal.hass = {
      ...baseHass,
      states: {
        ...baseHass.states,
        'calendar.casa': { entity_id: 'calendar.casa', state: 'on', attributes: { friendly_name: 'Casa', supported_features: 7 } },
      },
      callApi: async () => [
        { uid: 'e1', summary: 'Evento test', start: { dateTime: `${localToday}T10:00:00` }, end: { dateTime: `${localToday}T11:00:00` } },
      ],
    };
    grid.appendChild(cal);
    await cal.updateComplete;
    await new Promise((r) => setTimeout(r, 120));

    const calCard = cal.shadowRoot?.querySelector('ha-card.m3e-card') as HTMLElement | null;
    const calLi = cal.shadowRoot?.querySelector('.swipe-li') as HTMLElement | null;
    const calRow = cal.shadowRoot?.querySelector('.event-row') as HTMLElement | null;

    const measure = (card: HTMLElement | null, li: HTMLElement | null, row: HTMLElement | null) => {
      if (!card || !li || !row) return null;
      const cr = card.getBoundingClientRect();
      const lr = li.getBoundingClientRect();
      const rr = row.getBoundingClientRect();
      return {
        leftDiff: Math.abs(lr.left - cr.left),
        rightDiff: Math.abs(lr.right - cr.right),
        rowIndentDiff: Math.abs(rr.left - (cr.left + 20)),
      };
    };

    const res = {
      todo: measure(todoCard, todoLi, todoRow),
      cal: measure(calCard, calLi, calRow),
    };
    todo.remove();
    cal.remove();
    return res;
  });

  expect(swipeCheck.todo).not.toBeNull();
  expect(swipeCheck.todo!.leftDiff).toBeLessThanOrEqual(1);
  expect(swipeCheck.todo!.rightDiff).toBeLessThanOrEqual(1);
  expect(swipeCheck.todo!.rowIndentDiff).toBeLessThanOrEqual(1);

  expect(swipeCheck.cal).not.toBeNull();
  expect(swipeCheck.cal!.leftDiff).toBeLessThanOrEqual(1);
  expect(swipeCheck.cal!.rightDiff).toBeLessThanOrEqual(1);
  expect(swipeCheck.cal!.rowIndentDiff).toBeLessThanOrEqual(1);

  // 3. Dynamic edge-fade on m3e-people-card (5 items) & m3e-alarm-card (card-alarm-3)
  const fadeCheck = await page.evaluate(async () => {
    const baseCard = document.querySelector('[data-testid="card-people"]') as any;
    const grid = document.querySelector('#grid')!;
    const p = document.createElement('m3e-people-card') as any;
    p.setConfig({
      type: 'custom:m3e-people-card',
      layout: 'scroll',
      transparent: true,
      items: Array.from({ length: 5 }, (_, i) => ({ entity: 'person.emiliano', name: `Persona ${i + 1}` })),
    });
    p.hass = baseCard.hass;
    grid.appendChild(p);
    await p.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const testFade = async (el: HTMLElement | null) => {
      if (!el) return null;
      const waitRaf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const maxScroll = el.scrollWidth - el.clientWidth;
      el.scrollTo({ left: 0, behavior: 'instant' as ScrollBehavior });
      el.scrollLeft = 0;
      el.dispatchEvent(new Event('scroll'));
      await waitRaf();
      const start = {
        left: el.hasAttribute('data-fade-left'),
        right: el.hasAttribute('data-fade-right'),
        mask: getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage,
      };
      el.scrollLeft = Math.floor(maxScroll / 2);
      el.dispatchEvent(new Event('scroll'));
      await waitRaf();
      const mid = {
        left: el.hasAttribute('data-fade-left'),
        right: el.hasAttribute('data-fade-right'),
      };
      el.scrollLeft = maxScroll;
      el.dispatchEvent(new Event('scroll'));
      await waitRaf();
      const end = {
        left: el.hasAttribute('data-fade-left'),
        right: el.hasAttribute('data-fade-right'),
      };
      return { maxScroll, start, mid, end };
    };

    const peopleEl = p.shadowRoot?.querySelector('.people-container') as HTMLElement | null;
    const alarmEl = document.querySelector('[data-testid="card-alarm-3"]')?.shadowRoot?.querySelector('.alarm-carousel') as HTMLElement | null;
    const out = {
      people: await testFade(peopleEl),
      alarm: await testFade(alarmEl),
    };
    p.remove();
    return out;
  });

  for (const key of ['people', 'alarm'] as const) {
    const r = fadeCheck[key];
    expect(r, `missing fade check for ${key}`).not.toBeNull();
    expect(r!.maxScroll, `${key} should overflow horizontally on 390px`).toBeGreaterThan(6);
    expect(r!.start.left).toBe(false);
    expect(r!.start.right).toBe(true);
    expect(r!.start.mask).not.toBe('none');
    expect(r!.mid.left).toBe(true);
    expect(r!.mid.right).toBe(true);
    expect(r!.end.left).toBe(true);
    expect(r!.end.right).toBe(false);
  }

  expect(pageErrors).toEqual([]);
});

test('mobile sheets & sub-sheets stay 100% opaque during drag, have box-shadow: none, and use symmetric X close button', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  const probeDrag = async (target: 'select' | 'sub-sheet') => {
    return page.evaluate((kind) => {
      const card = document.querySelector(
        kind === 'select' ? '[data-testid="card-select"]' : '[data-testid="card-media"]',
      );
      if (!card || !card.shadowRoot) return null;

      let root: ShadowRoot | null = null;
      let surface: HTMLElement | null = null;
      let handleZone: HTMLElement | null = null;
      let closeBtn: HTMLElement | null = null;

      if (kind === 'select') {
        const dlg = card.shadowRoot.querySelector('m3e-dialog');
        root = dlg?.shadowRoot ?? null;
        surface = root?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
        handleZone = root?.querySelector('.m3e-sheet-handle-zone') as HTMLElement | null;
        const hdr = card.shadowRoot.querySelector('m3e-popup-header');
        closeBtn = hdr?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
      } else {
        const mediaPopup = card.shadowRoot.querySelector('m3e-media-popup');
        const sub = mediaPopup?.shadowRoot?.querySelector('m3e-sub-sheet');
        root = sub?.shadowRoot ?? null;
        surface = root?.querySelector('.m3e-sub-sheet-surface') as HTMLElement | null;
        handleZone = root?.querySelector('.m3e-sheet-handle-zone') as HTMLElement | null;
        closeBtn = root?.querySelector('.header-btn') as HTMLElement | null;
      }

      if (!surface || !handleZone || !closeBtn || !root) return null;

      const boxShadow = getComputedStyle(surface).boxShadow;
      const sRect = surface.getBoundingClientRect();
      const bRect = closeBtn.getBoundingClientRect();
      const closeOverflow = getComputedStyle(closeBtn).overflow;
      const insetLeft = Math.round(bRect.left - sRect.left);

      const hRect = handleZone.getBoundingClientRect();
      const cy = hRect.top + hRect.height / 2;
      handleZone.dispatchEvent(
        new PointerEvent('pointerdown', {
          pointerId: 1,
          pointerType: 'touch',
          clientX: hRect.left + hRect.width / 2,
          clientY: cy,
          bubbles: true,
          composed: true,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerId: 1,
          pointerType: 'touch',
          clientX: hRect.left + hRect.width / 2,
          clientY: cy + 120,
          bubbles: true,
        }),
      );

      const surfaceOpacity = parseFloat(getComputedStyle(surface).opacity);
      let minAncestorOpacity = 1;
      let cur: Node | null = surface.parentNode;
      while (cur && cur !== root) {
        if (cur instanceof HTMLElement) {
          const op = parseFloat(getComputedStyle(cur).opacity);
          if (Number.isFinite(op) && op < minAncestorOpacity) minAncestorOpacity = op;
        }
        cur = cur.parentNode;
      }
      const tf = getComputedStyle(surface).transform;
      const mat = tf && tf !== 'none' ? new DOMMatrix(tf) : new DOMMatrix();
      const draggedTop = surface.getBoundingClientRect().top;

      window.dispatchEvent(
        new PointerEvent('pointercancel', {
          pointerId: 1,
          pointerType: 'touch',
          bubbles: true,
        }),
      );

      return {
        boxShadow,
        surfaceOpacity,
        minAncestorOpacity,
        m42: Math.max(mat.m42, draggedTop),
        m11: mat.m11,
        m22: mat.m22,
        closeOverflow,
        insetLeft,
      };
    }, target);
  };

  // 1. m3e-status-card selector popup
  await openCardPopup(page, 'card-select');
  await page.waitForTimeout(350);
  const selRes = await probeDrag('select');
  expect(selRes).not.toBeNull();
  expect(selRes!.boxShadow).toBe('none');
  expect(selRes!.surfaceOpacity).toBe(1);
  expect(selRes!.minAncestorOpacity).toBe(1);
  expect(selRes!.m42).toBeGreaterThanOrEqual(100);
  expect(selRes!.m11).toBe(1);
  expect(selRes!.m22).toBe(1);
  expect(selRes!.closeOverflow).toBe('hidden');
  expect(Math.abs(selRes!.insetLeft - 12)).toBeLessThanOrEqual(2);

  await page.evaluate(() => {
    (document.querySelector('[data-testid="card-select"]') as any)?.closePopup?.();
  });
  await page.waitForTimeout(350);

  // 2. <m3e-sub-sheet> (Cast sheet inside card-media)
  await openCardPopup(page, 'card-media');
  await page.evaluate(() => {
    const popup = document.querySelector('[data-testid="card-media"]')?.shadowRoot?.querySelector('m3e-media-popup');
    (popup?.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null)?.click();
  });
  await page.waitForTimeout(350);
  const subRes = await probeDrag('sub-sheet');
  expect(subRes).not.toBeNull();
  expect(subRes!.boxShadow).toBe('none');
  expect(subRes!.surfaceOpacity).toBe(1);
  expect(subRes!.minAncestorOpacity).toBe(1);
  expect(subRes!.m42).toBeGreaterThanOrEqual(100);
  expect(subRes!.m11).toBe(1);
  expect(subRes!.m22).toBe(1);
  expect(subRes!.closeOverflow).toBe('hidden');
  expect(Math.abs(subRes!.insetLeft - 12)).toBeLessThanOrEqual(2);
  expect(Math.abs(subRes!.insetLeft - selRes!.insetLeft)).toBeLessThanOrEqual(2);

  expect(pageErrors).toEqual([]);
});

test('popup header & editor: default buttons, copy-on-write, empty array, and reset', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const result = await page.evaluate(async () => {
    const hass = {
      language: 'it',
      states: {
        'light.test_lamp': {
          entity_id: 'light.test_lamp',
          state: 'on',
          attributes: {
            friendly_name: 'Test Lamp',
            brightness: 200,
            supported_color_modes: ['brightness'],
          },
        },
      },
      callService: () => Promise.resolve(),
    };

    // 1. <m3e-popup-header-editor> with config={} and dimmable light (Power + History defaults)
    const editor = document.createElement('m3e-popup-header-editor') as any;
    editor.hass = hass;
    editor.entityId = 'light.test_lamp';
    editor.value = {};
    const emitted: any[] = [];
    editor.addEventListener('m3e-header-changed', (e: any) => {
      emitted.push(e.detail.value);
      editor.value = e.detail.value;
    });
    document.body.appendChild(editor);
    await editor.updateComplete;

    const initialSectionLabel = editor.shadowRoot?.querySelector('.section-label')?.textContent?.trim() ?? '';
    const initialBadge = editor.shadowRoot?.querySelector('.default-badge')?.textContent?.trim() ?? '';
    const initialRows = editor.shadowRoot?.querySelectorAll('.actions-list > ha-expansion-panel').length ?? 0;

    // 2. Delete 1st default -> copy-on-write saves remaining 1 button
    const removeBtn1 = editor.shadowRoot?.querySelector('.actions-list ha-expansion-panel ha-icon-button:last-of-type') as HTMLElement | null;
    removeBtn1?.click();
    await editor.updateComplete;
    const afterOneDelete = emitted[emitted.length - 1];

    // Delete 2nd default -> saves explicit actions: []
    const removeBtn2 = editor.shadowRoot?.querySelector('.actions-list ha-expansion-panel ha-icon-button:last-of-type') as HTMLElement | null;
    removeBtn2?.click();
    await editor.updateComplete;
    const afterAllDelete = emitted[emitted.length - 1];

    // Click "Ripristina predefiniti" -> removes actions (undefined)
    const resetBtn = editor.shadowRoot?.querySelector('.reset-defaults-btn') as HTMLElement | null;
    resetBtn?.click();
    await editor.updateComplete;
    const afterReset = emitted[emitted.length - 1];

    // 3. <m3e-popup-header> with actions: [] -> 0 buttons; with actions: undefined -> 2 default buttons
    const header = document.createElement('m3e-popup-header') as any;
    header.hass = hass;
    header.entityId = 'light.test_lamp';
    header.config = { actions: [] };
    document.body.appendChild(header);
    await header.updateComplete;
    const emptyHeaderBtns = header.shadowRoot?.querySelectorAll('.m3e-ph-actions > button').length ?? 0;

    header.config = {};
    await header.updateComplete;
    const defaultHeaderBtns = header.shadowRoot?.querySelectorAll('.m3e-ph-actions > button').length ?? 0;

    editor.remove();
    header.remove();

    return {
      initialSectionLabel,
      initialBadge,
      initialRows,
      afterOneDeleteCount: afterOneDelete?.actions?.length,
      afterAllDeleteActions: afterAllDelete?.actions,
      afterResetHasActions: afterReset ? 'actions' in afterReset : null,
      emptyHeaderBtns,
      defaultHeaderBtns,
    };
  });

  expect(result.initialRows).toBe(2);
  expect(result.initialBadge).toBe('Default');
  expect(result.initialSectionLabel).toContain('2');
  expect(result.afterOneDeleteCount).toBe(1);
  expect(result.afterAllDeleteActions).toEqual([]);
  expect(result.afterResetHasActions).toBe(false);
  expect(result.emptyHeaderBtns).toBe(0);
  expect(result.defaultHeaderBtns).toBe(2);
  expect(pageErrors).toEqual([]);
});

test('selector primitives: Single/Multi geometry parity & m3e-device-selectors auto-discovery', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const makeBtnMetrics = (el: Element | null) => {
      const btn = el?.shadowRoot?.querySelector('button.m3e-selector-trigger') as HTMLElement | null;
      if (!btn) return null;
      const cs = getComputedStyle(btn);
      const rect = btn.getBoundingClientRect();
      return {
        height: rect.height,
        borderRadius: cs.borderRadius,
        background: cs.backgroundColor,
        hasTitle: Boolean(el?.shadowRoot?.querySelector('.m3e-selector-title')),
        hasValue: Boolean(el?.shadowRoot?.querySelector('.m3e-selector-value')),
        hasLeftIcon: Boolean(el?.shadowRoot?.querySelector('.m3e-selector-icon')),
      };
    };

    // 1. Compare standalone <m3e-single-selector> (no icon) geometry
    const wrap = document.createElement('div');
    wrap.style.width = '350px';
    const single = document.createElement('m3e-single-selector') as any;
    single.label = 'Source';
    single.value = 'HDMI 1';
    wrap.appendChild(single);
    document.body.appendChild(wrap);
    await single.updateComplete;
    const singleMetrics = makeBtnMetrics(single);

    // 2. Test <m3e-device-selectors> with 0, 1, and 3 (+ 1 diagnostic) select.* entities
    const devSel = document.createElement('m3e-device-selectors') as any;
    const makeHass = (selectEntries: Array<{ id: string; name: string; state: string; category?: string }>) => {
      const entities: Record<string, any> = {
        'switch.plug': { entity_id: 'switch.plug', device_id: 'dev_1' },
      };
      const states: Record<string, any> = {
        'switch.plug': { entity_id: 'switch.plug', state: 'on', attributes: { friendly_name: 'Smart Plug' } },
      };
      for (const s of selectEntries) {
        entities[s.id] = {
          entity_id: s.id,
          device_id: 'dev_1',
          entity_category: s.category,
        };
        states[s.id] = {
          entity_id: s.id,
          state: s.state,
          attributes: { friendly_name: s.name, options: ['A', 'B', 'C'] },
        };
      }
      return {
        language: 'it',
        devices: { dev_1: { id: 'dev_1', name: 'Smart Plug' } },
        entities,
        states,
        callService: () => Promise.resolve(),
      };
    };

    devSel.entityId = 'switch.plug';
    devSel.hass = makeHass([]);
    wrap.appendChild(devSel);
    await devSel.updateComplete;
    const count0 = devSel.shadowRoot?.querySelectorAll('m3e-single-selector').length ?? 0;

    devSel.hass = makeHass([
      { id: 'select.plug_mode', name: 'Smart Plug Mode', state: 'A' },
    ]);
    await devSel.updateComplete;
    const count1 = devSel.shadowRoot?.querySelectorAll('m3e-single-selector').length ?? 0;
    const hasGridFor1 = Boolean(devSel.shadowRoot?.querySelector('.m3e-selector-grid'));
    const oneItemMetrics = makeBtnMetrics(devSel.shadowRoot?.querySelector('m3e-single-selector') ?? null);

    devSel.hass = makeHass([
      { id: 'select.plug_a', name: 'Smart Plug Alpha', state: 'A' },
      { id: 'select.plug_b', name: 'Smart Plug Beta', state: 'B' },
      { id: 'select.plug_c', name: 'Smart Plug Gamma', state: 'C' },
      { id: 'select.plug_diag', name: 'Smart Plug Diag', state: 'A', category: 'diagnostic' },
    ]);
    await devSel.updateComplete;
    const count3 = devSel.shadowRoot?.querySelectorAll('m3e-single-selector').length ?? 0;
    const grid = devSel.shadowRoot?.querySelector('.m3e-selector-grid') as HTMLElement | null;
    const gridCols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;

    // Tap first selector -> opens fallback <m3e-dialog> when standalone (never inline)
    const firstBtn = devSel.shadowRoot?.querySelector('m3e-single-selector')?.shadowRoot?.querySelector('button') as HTMLElement | null;
    firstBtn?.click();
    await devSel.updateComplete;
    const subSheet = devSel.shadowRoot?.querySelector('m3e-dialog') as any;
    const subSheetOpened = Boolean(subSheet?.open);

    wrap.remove();

    // 3. Verify m3e-light-card does NOT mount <m3e-device-selectors>
    const lightCard = document.querySelector('[data-testid="card-light"]') as any;
    const lightHasDeviceSelectors = Boolean(lightCard?.shadowRoot?.querySelector('m3e-device-selectors'));

    return {
      singleMetrics,
      oneItemMetrics,
      count0,
      count1,
      hasGridFor1,
      count3,
      gridCols,
      subSheetOpened,
      lightHasDeviceSelectors,
    };
  });

  expect(res.singleMetrics?.hasTitle).toBe(true);
  expect(res.singleMetrics?.hasValue).toBe(true);
  expect(res.singleMetrics?.hasLeftIcon).toBe(false);
  expect(res.singleMetrics?.borderRadius).toBe('20px');
  expect(Math.abs((res.singleMetrics?.height ?? 0) - (res.oneItemMetrics?.height ?? 0))).toBeLessThanOrEqual(2);
  expect(res.singleMetrics?.background).toBe(res.oneItemMetrics?.background);
  expect(res.count0).toBe(0);
  expect(res.count1).toBe(1);
  expect(res.hasGridFor1).toBe(false);
  expect(res.count3).toBe(3); // diagnostic filtered out
  expect(res.gridCols).toBe(2);
  expect(res.subSheetOpened).toBe(true);
  expect(res.lightHasDeviceSelectors).toBe(false);
  expect(pageErrors).toEqual([]);
});

test('status card: show_chevron false reclaims width, Alert Mode tonal colors & pulse, and alert editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const makeHass = (doorState: string, tempState: string) => ({
      language: 'it',
      themes: { darkMode: true },
      states: {
        'binary_sensor.test_door': {
          entity_id: 'binary_sensor.test_door',
          state: doorState,
          attributes: { friendly_name: 'Porta Ingresso Molto Lunga Per Test Mobile' },
        },
        'sensor.test_temp': {
          entity_id: 'sensor.test_temp',
          state: tempState,
          attributes: { friendly_name: 'Temperatura Caldaia', unit_of_measurement: '°C' },
        },
      },
      callService: () => Promise.resolve(),
    });

    const wrap = document.createElement('div');
    wrap.style.width = '180px';
    const card = document.createElement('m3e-status-card') as any;
    card.hass = makeHass('off', '40');
    card.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'binary_sensor.test_door',
      show_chevron: true,
    });
    wrap.appendChild(card);
    document.body.appendChild(wrap);
    await card.updateComplete;

    const chevronWith = Boolean(card.shadowRoot?.querySelector('.tile-chevron'));
    const titleWidthWith = (card.shadowRoot?.querySelector('.tile-title') as HTMLElement | null)?.getBoundingClientRect().width ?? 0;

    card.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'binary_sensor.test_door',
      show_chevron: false,
    });
    await card.updateComplete;

    const chevronWithout = Boolean(card.shadowRoot?.querySelector('.tile-chevron'));
    const titleWidthWithout = (card.shadowRoot?.querySelector('.tile-title') as HTMLElement | null)?.getBoundingClientRect().width ?? 0;
    const defaultBg = getComputedStyle(card.shadowRoot?.querySelector('ha-card.status-tile') as HTMLElement).backgroundColor;

    // 2A. Textual Alert Mode (inactive vs active without pulse vs active with pulse)
    card.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'binary_sensor.test_door',
      alert: { enabled: true, operator: '==', value: 'on, problem', tone: 'error', pulse: false },
    });
    await card.updateComplete;
    const inactiveAlert = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-active') ?? false;

    card.hass = makeHass('on', '40');
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const textAlertActive = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-active') ?? false;
    const textAlertTone = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-tone-error') ?? false;
    const textAlertPulseOff = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-pulse') ?? false;
    const textAlertBg = getComputedStyle(card.shadowRoot?.querySelector('ha-card.status-tile') as HTMLElement).backgroundColor;

    // 2B. Numeric threshold Alert Mode with pulse: true & tertiary tone
    card.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'sensor.test_temp',
      alert: { enabled: true, operator: '>', value: 50, tone: 'tertiary', pulse: true },
    });
    card.hass = makeHass('off', '55');
    await card.updateComplete;
    const numAlertActive = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-active') ?? false;
    const numAlertTone = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-tone-tertiary') ?? false;
    const numAlertPulseOn = card.shadowRoot?.querySelector('ha-card.status-tile')?.classList.contains('m3e-alert-pulse') ?? false;

    // 3. <m3e-alert-mode-editor> interaction
    const editor = document.createElement('m3e-alert-mode-editor') as any;
    editor.hass = makeHass('on', '55');
    editor.value = { enabled: true, operator: '==', value: 'on', tone: 'error', pulse: false };
    const emitted: any[] = [];
    editor.addEventListener('m3e-alert-changed', (e: any) => {
      emitted.push(e.detail.value);
      editor.value = e.detail.value;
    });
    wrap.appendChild(editor);
    await editor.updateComplete;

    const primaryChip = editor.shadowRoot?.querySelector('button.tone-chip[data-tone="primary"]') as HTMLElement | null;
    primaryChip?.click();
    await editor.updateComplete;
    const afterTone = emitted[emitted.length - 1];

    wrap.remove();

    return {
      chevronWith,
      chevronWithout,
      titleWidthWith,
      titleWidthWithout,
      defaultBg,
      inactiveAlert,
      textAlertActive,
      textAlertTone,
      textAlertPulseOff,
      textAlertBg,
      numAlertActive,
      numAlertTone,
      numAlertPulseOn,
      afterTone,
    };
  });

  expect(res.chevronWith).toBe(true);
  expect(res.chevronWithout).toBe(false);
  expect(res.titleWidthWithout).toBeGreaterThan(res.titleWidthWith);
  expect(res.inactiveAlert).toBe(false);
  expect(res.textAlertActive).toBe(true);
  expect(res.textAlertTone).toBe(true);
  expect(res.textAlertPulseOff).toBe(false);
  expect(res.textAlertBg).not.toBe(res.defaultBg);
  expect(res.numAlertActive).toBe(true);
  expect(res.numAlertTone).toBe(true);
  expect(res.numAlertPulseOn).toBe(true);
  expect(res.afterTone?.tone).toBe('primary');
  expect(res.afterTone?.enabled).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('safe-area stays invariant on m3e-status-card custom fullscreen when opening/closing nested sub-sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'switch.tv': {
          entity_id: 'switch.tv',
          state: 'on',
          attributes: { friendly_name: 'TV Salone' },
        },
        'select.tv_input': {
          entity_id: 'select.tv_input',
          state: 'HDMI 1',
          attributes: { friendly_name: 'Ingresso TV', options: ['HDMI 1', 'HDMI 2', 'HDMI 3', 'Netflix', 'YouTube'] },
        },
      },
      callService: () => Promise.resolve(),
    };

    const card = document.createElement('m3e-status-card') as any;
    card.hass = hass;
    card.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'switch.tv',
      popup_type: 'custom',
      popup_fullscreen: true,
      custom_popup: {
        show_single_selector: true,
        single_selector_mode: 'entity',
        single_selector_entity: 'select.tv_input',
        single_selector_name: 'Ingresso',
      },
    });
    document.body.appendChild(card);
    await card.updateComplete;

    card.openPopup();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const dialogEl = card.shadowRoot?.querySelector('m3e-dialog') as any;
    const nativeDialog = dialogEl?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement | null;
    if (nativeDialog) {
      nativeDialog.style.setProperty('--m3e-runtime-safe-top', '36px');
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const header = card.shadowRoot?.querySelector('m3e-popup-header');
    const closeBtn = header?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
    const headerTopBefore = closeBtn?.getBoundingClientRect().top ?? 0;

    // Open child <m3e-sub-sheet> via <m3e-single-selector>
    const customPopup = card.shadowRoot?.querySelector('m3e-custom-popup');
    const singleSel = customPopup?.shadowRoot?.querySelector('m3e-single-selector');
    const triggerBtn = singleSel?.shadowRoot?.querySelector('button.m3e-selector-trigger') as HTMLElement | null;
    triggerBtn?.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const subSheet = card.shadowRoot?.querySelector('m3e-sub-sheet') as any;
    const subOpened = Boolean(subSheet?.open);
    const headerTopWithSub = closeBtn?.getBoundingClientRect().top ?? 0;

    // Close child <m3e-sub-sheet>
    const subCloseBtn = subSheet?.shadowRoot?.querySelector('button.close-btn, .m3e-ph-lead-btn') as HTMLElement | null;
    subCloseBtn?.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 400));

    const headerTopAfterSub = closeBtn?.getBoundingClientRect().top ?? 0;
    const hasFullscreenAttr = nativeDialog?.hasAttribute('data-fullscreen-sheet') ?? false;
    const hasFullscreenClass = nativeDialog?.classList.contains('is-fullscreen-sheet') ?? false;

    card.remove();
    return {
      headerTopBefore,
      subOpened,
      headerTopWithSub,
      headerTopAfterSub,
      hasFullscreenAttr,
      hasFullscreenClass,
    };
  });

  expect(res.headerTopBefore).toBeGreaterThanOrEqual(36);
  expect(res.subOpened).toBe(true);
  expect(Math.abs(res.headerTopWithSub - res.headerTopBefore)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.headerTopAfterSub - res.headerTopBefore)).toBeLessThanOrEqual(1);
  expect(res.hasFullscreenAttr || res.hasFullscreenClass).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('two-phase close keeps height, options, and opacity=1 mid-exit on remote Sources & light Scenes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const probe = await page.evaluate(async () => {
    const readTranslateY = (el: Element | null) => {
      if (!el) return 0;
      const t = getComputedStyle(el).transform;
      if (!t || t === 'none') return 0;
      try {
        return new DOMMatrix(t).m42;
      } catch {
        return 0;
      }
    };

    const hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'media_player.test_tv': {
          entity_id: 'media_player.test_tv',
          state: 'on',
          attributes: {
            friendly_name: 'TV Test',
            source: 'HDMI 1',
            source_list: ['HDMI 1', 'HDMI 2', 'HDMI 3', 'Netflix', 'YouTube', 'Spotify'],
            supported_features: 2048 | 128 | 256,
          },
        },
        'light.test_neon': {
          entity_id: 'light.test_neon',
          state: 'on',
          attributes: {
            friendly_name: 'Neon Test',
            brightness: 200,
            effect: 'Rainbow',
            effect_list: ['Rainbow', 'Ocean', 'Sunset', 'Aurora', 'Fire', 'Night'],
            supported_color_modes: ['rgb'],
          },
        },
      },
      callService: () => Promise.resolve(),
    };

    // 1. m3e-remote-card -> Sources
    const remote = document.createElement('m3e-remote-card') as any;
    remote.hass = hass;
    remote.setConfig({
      type: 'custom:m3e-remote-card',
      entity: 'media_player.test_tv',
      media_player_entity: 'media_player.test_tv',
      show_source: true,
    });
    document.body.appendChild(remote);
    await remote.updateComplete;

    const srcTrigger = remote.shadowRoot?.querySelector('m3e-single-selector')?.shadowRoot?.querySelector('button.m3e-selector-trigger') as HTMLElement | null;
    srcTrigger?.click();
    await remote.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const remoteDlg = remote.shadowRoot?.querySelector('m3e-dialog') as any;
    const remoteSurface = remoteDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const remoteOpt = remote.shadowRoot?.querySelector('m3e-option-selector');
    const remoteHeightBefore = remoteSurface?.getBoundingClientRect().height ?? 0;
    const remoteOptsBefore = remoteOpt?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;

    const remoteCloseBtn = remote.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
    remoteCloseBtn?.click();
    await new Promise((r) => setTimeout(r, 60));

    const remoteMidHeight = remoteSurface?.getBoundingClientRect().height ?? 0;
    const remoteMidY = readTranslateY(remoteSurface);
    const remoteMidOpacity = remoteSurface ? parseFloat(getComputedStyle(remoteSurface).opacity) : 0;
    const remoteMidOpts = remote.shadowRoot?.querySelector('m3e-option-selector')?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;

    await new Promise((r) => setTimeout(r, 350));
    const remoteClosedOpen = Boolean(remoteDlg?.open);
    remote.remove();

    // 2. m3e-light-card -> Scenes
    const light = document.createElement('m3e-light-card') as any;
    light.hass = hass;
    light.setConfig({
      type: 'custom:m3e-light-card',
      entity: 'light.test_neon',
    });
    document.body.appendChild(light);
    await light.updateComplete;

    light.openPopup();
    await light.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const lightCtrl = light.shadowRoot?.querySelector('m3e-light-control');
    const pickerBtn = lightCtrl?.shadowRoot?.querySelector('button.swatch-picker-btn, button.picker-btn, button[aria-label*="Scene"], button[aria-label*="scene"], button[aria-label*="Effett"], button[aria-label*="effect"]') as HTMLElement | null;
    pickerBtn?.click();
    await light.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const lightSub = light.shadowRoot?.querySelector('m3e-sub-sheet') as any;
    const lightSurface = lightSub?.shadowRoot?.querySelector('.sub-sheet, .m3e-sub-sheet-surface') as HTMLElement | null;
    const lightOpt = lightSub?.querySelector('m3e-option-selector');
    const lightHeightBefore = lightSurface?.getBoundingClientRect().height ?? 0;
    const lightOptsBefore = lightOpt?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;

    const lightCloseBtn = lightSub?.shadowRoot?.querySelector('button.close-btn, .m3e-ph-lead-btn') as HTMLElement | null;
    lightCloseBtn?.click();
    await new Promise((r) => setTimeout(r, 60));

    const lightMidSurface = light.shadowRoot?.querySelector('m3e-sub-sheet')?.shadowRoot?.querySelector('.sub-sheet, .m3e-sub-sheet-surface') as HTMLElement | null;
    const lightMidHeight = lightMidSurface?.getBoundingClientRect().height ?? 0;
    const lightMidY = readTranslateY(lightMidSurface);
    const lightMidOpacity = lightMidSurface ? parseFloat(getComputedStyle(lightMidSurface).opacity) : 0;
    const lightMidOpts = light.shadowRoot?.querySelector('m3e-sub-sheet m3e-option-selector')?.shadowRoot?.querySelectorAll('.opt-row, button').length ?? 0;

    await new Promise((r) => setTimeout(r, 350));
    const lightClosedStillMounted = Boolean(light.shadowRoot?.querySelector('m3e-sub-sheet'));
    light.remove();

    return {
      remoteHeightBefore,
      remoteOptsBefore,
      remoteMidHeight,
      remoteMidY,
      remoteMidOpacity,
      remoteMidOpts,
      remoteClosedOpen,
      lightHeightBefore,
      lightOptsBefore,
      lightMidHeight,
      lightMidY,
      lightMidOpacity,
      lightMidOpts,
      lightClosedStillMounted,
    };
  });

  // Remote Sources assertions
  expect(probe.remoteHeightBefore).toBeGreaterThan(180);
  expect(probe.remoteOptsBefore).toBeGreaterThan(0);
  expect(Math.abs(probe.remoteMidHeight - probe.remoteHeightBefore)).toBeLessThanOrEqual(4);
  expect(probe.remoteMidY).toBeGreaterThan(0);
  expect(probe.remoteMidOpacity).toBe(1);
  expect(probe.remoteMidOpts).toBeGreaterThan(0);
  expect(probe.remoteClosedOpen).toBe(false);

  // Light Scenes assertions
  expect(probe.lightHeightBefore).toBeGreaterThan(180);
  expect(probe.lightOptsBefore).toBeGreaterThan(0);
  expect(Math.abs(probe.lightMidHeight - probe.lightHeightBefore)).toBeLessThanOrEqual(4);
  expect(probe.lightMidY).toBeGreaterThan(0);
  expect(probe.lightMidOpacity).toBe(1);
  expect(probe.lightMidOpts).toBeGreaterThan(0);
  expect(probe.lightClosedStillMounted).toBe(false);

  expect(pageErrors).toEqual([]);
});

test('all m3e-status-badge variants share unified 48px height and unclipped thick circular progress ring', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'sensor.battery': {
          entity_id: 'sensor.battery',
          state: '65',
          attributes: { friendly_name: 'Batteria', unit_of_measurement: '%' },
        },
        'binary_sensor.door': {
          entity_id: 'binary_sensor.door',
          state: 'on',
          attributes: { friendly_name: 'Porta' },
        },
      },
      callService: () => Promise.resolve(),
    };

    const wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '8px';
    document.body.appendChild(wrap);

    const makeBadge = (cfg: Record<string, unknown>) => {
      const el = document.createElement('m3e-status-badge') as any;
      el.hass = hass;
      el.setConfig({ type: 'custom:m3e-status-badge', ...cfg });
      wrap.appendChild(el);
      return el;
    };

    const bSplit = makeBadge({
      entity: 'sensor.battery',
      badge_style: 'split',
      progress_enabled: true,
      progress_start_value: '0',
      progress_end_value: '100',
    });
    const bDot = makeBadge({
      entity: 'binary_sensor.door',
      badge_style: 'dot',
    });
    const bIcon = makeBadge({
      entity: 'binary_sensor.door',
      badge_style: 'glance_icon',
    });
    const bRing = makeBadge({
      entity: 'sensor.battery',
      badge_style: 'glance',
      progress_enabled: true,
      progress_start_value: '0',
      progress_end_value: '100',
    });

    await Promise.all([
      bSplit.updateComplete,
      bDot.updateComplete,
      bIcon.updateComplete,
      bRing.updateComplete,
    ]);

    const btnRect = (el: Element) =>
      (el.shadowRoot?.querySelector('button.m3e-badge') as HTMLElement).getBoundingClientRect();

    const rSplit = btnRect(bSplit);
    const rDot = btnRect(bDot);
    const rIcon = btnRect(bIcon);
    const rRing = btnRect(bRing);

    const ringCircleContainer = (
      bRing.shadowRoot?.querySelector('.g-circle') as HTMLElement
    ).getBoundingClientRect();
    const circPrim = bRing.shadowRoot?.querySelector('m3e-circular-progress') as HTMLElement | null;
    const ringSvg = (
      circPrim?.shadowRoot?.querySelector('svg.circ-svg') ??
      bRing.shadowRoot?.querySelector('svg.g-ring')
    ) as SVGSVGElement;
    const vbParts = (ringSvg.getAttribute('viewBox') || '0 0 0 0').split(/\s+/).map(Number);
    const viewBoxSize = vbParts[2] || 0;
    const ringFill = (
      ringSvg.querySelector('circle.active-arc') ??
      ringSvg.querySelector('circle.g-ring-fill') ??
      ringSvg.querySelector('circle:last-of-type')
    ) as SVGCircleElement;
    const ringR = Number(ringFill.getAttribute('r') || 0);
    const strokeWidth = parseFloat(
      ringFill.getAttribute('stroke-width') || getComputedStyle(ringFill).strokeWidth,
    );

    wrap.remove();

    return {
      heights: {
        split: rSplit.height,
        dot: rDot.height,
        icon: rIcon.height,
        ring: rRing.height,
      },
      iconWidth: rIcon.width,
      ringCircleWidth: ringCircleContainer.width,
      ringCircleHeight: ringCircleContainer.height,
      viewBoxSize,
      ringR,
      strokeWidth,
    };
  });

  const vals = Object.values(res.heights);
  for (let i = 0; i < vals.length; i++) {
    expect(Math.abs(vals[i] - 48)).toBeLessThanOrEqual(1);
    for (let j = i + 1; j < vals.length; j++) {
      expect(Math.abs(vals[i] - vals[j])).toBeLessThanOrEqual(1);
    }
  }
  expect(Math.abs(res.iconWidth - res.heights.icon)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.ringCircleWidth - res.ringCircleHeight)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.ringCircleHeight - res.heights.ring)).toBeLessThanOrEqual(1);
  expect(res.viewBoxSize).toBe(48);
  expect(res.strokeWidth).toBeGreaterThanOrEqual(5);
  expect(res.ringR + res.strokeWidth / 2).toBeLessThanOrEqual(res.viewBoxSize / 2);
  expect(pageErrors).toEqual([]);
});

test('6 upgrades: Activity history, thermostat dial >= 300px, gradual edge-fade, media shadow, sensor fullscreen stability, builtin history overlay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const now = Date.now();
    const hass = {
      language: 'it',
      themes: { darkMode: true },
      areas: { kitchen: { area_id: 'kitchen', name: 'Cucina' } },
      entities: {
        'light.kitchen': { entity_id: 'light.kitchen', area_id: 'kitchen' },
        'sensor.temp_salon': { entity_id: 'sensor.temp_salon', area_id: 'kitchen' },
      },
      states: {
        'light.kitchen': {
          entity_id: 'light.kitchen',
          state: 'on',
          attributes: { friendly_name: 'Lampada cucina', brightness: 180 },
        },
        'sensor.temp_salon': {
          entity_id: 'sensor.temp_salon',
          state: '21.4',
          attributes: { friendly_name: 'Temperatura Salone', unit_of_measurement: '°C', device_class: 'temperature' },
        },
        'climate.home': {
          entity_id: 'climate.home',
          state: 'heat',
          attributes: { friendly_name: 'Termostato', temperature: 21, current_temperature: 19.5, hvac_modes: ['off', 'heat'] },
        },
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: {
            friendly_name: 'Speaker',
            media_title: 'Song',
            entity_picture: '',
            supported_features: 128 | 256,
          },
        },
      },
      callWS: async (msg: any) => {
        if (msg?.type === 'history/history_during_period') {
          return {
            'light.kitchen': [
              { s: 'off', lu: (now - 3600_000 * 3) / 1000 },
              { s: 'on', lu: (now - 3600_000) / 1000 },
            ],
          };
        }
        return {};
      },
      callService: () => Promise.resolve(),
    };

    // 1. Multi-State History Activity cards
    const ms = document.createElement('m3e-multistate-popup') as any;
    ms.hass = hass;
    ms.entityId = 'light.kitchen';
    document.body.appendChild(ms);
    ms.open();
    await ms.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const dayHeader = Boolean(ms.shadowRoot?.querySelector('.activity-day-header'));
    const cardEl = ms.shadowRoot?.querySelector('.activity-card') as HTMLElement | null;
    const cardCS = cardEl ? getComputedStyle(cardEl) : null;
    const cardRadius = cardCS ? parseFloat(cardCS.borderTopLeftRadius) : 0;
    const cardMinHeight = cardCS ? parseFloat(cardCS.minHeight) : 0;
    const iconEl = ms.shadowRoot?.querySelector('.activity-icon') as HTMLElement | null;
    const iconBg = iconEl ? getComputedStyle(iconEl).backgroundColor : '';
    const hasTitle = Boolean(ms.shadowRoot?.querySelector('.activity-title'));
    const hasMeta = Boolean(ms.shadowRoot?.querySelector('.activity-meta'));
    ms.remove();

    // 2. Thermostat dial diameter >= 300px on 390px viewport
    const dial = document.createElement('m3e-climate-dial') as any;
    dial.hass = hass;
    dial.entity = hass.states['climate.home'];
    document.body.appendChild(dial);
    await dial.updateComplete;
    const dialRect = (dial.shadowRoot?.querySelector('.dial-container') as HTMLElement).getBoundingClientRect();
    dial.remove();

    // 3. Gradual edge-fade
    const scroller = document.createElement('div');
    scroller.className = 'm3e-scroll-fade';
    scroller.style.cssText = 'width: 200px; overflow-x: auto; display: flex; --m3e-scroll-fade-size: 14px;';
    const inner = document.createElement('div');
    inner.style.cssText = 'width: 600px; height: 20px; flex: 0 0 auto;';
    scroller.appendChild(inner);
    document.body.appendChild(scroller);
    const fadeVals: number[] = [];
    const lightEl = document.createElement('m3e-glance-card') as any;
    lightEl.style.width = '200px';
    lightEl.style.display = 'block';
    lightEl.hass = hass;
    lightEl.setConfig({
      type: 'custom:m3e-glance-card',
      items: Array.from({ length: 10 }, (_, i) => ({ entity: 'light.kitchen', name: `Glance Item ${i}` })),
    });
    document.body.appendChild(lightEl);
    await lightEl.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const strip = lightEl.shadowRoot?.querySelector('.glance-strip') as HTMLElement;
    strip.style.scrollSnapType = 'none';
    const readFade = async (left: number) => {
      strip.scrollLeft = left;
      strip.dispatchEvent(new Event('scroll'));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return parseFloat(strip.style.getPropertyValue('--_m3e-fade-l') || '0');
    };
    fadeVals.push(await readFade(0), await readFade(10), await readFade(40));
    const maxFadeSize = parseFloat(getComputedStyle(strip).getPropertyValue('--m3e-scroll-fade-size') || '14');
    scroller.remove();
    lightEl.remove();

    // 4. Media Player artwork shadow clearance
    const media = document.createElement('m3e-media-popup') as any;
    media.hass = hass;
    media.entityId = 'media_player.salon';
    document.body.appendChild(media);
    await media.updateComplete;
    media.open();
    await media.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const mediaDlg = media.shadowRoot?.querySelector('m3e-dialog');
    const mediaBody = mediaDlg?.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const artwork = media.shadowRoot?.querySelector('.artwork-frame') as HTMLElement | null;
    const artworkTopGap =
      artwork && mediaBody ? artwork.getBoundingClientRect().top - mediaBody.getBoundingClientRect().top : -1;
    media.remove();

    // 5. Sensor temperature popup mobile fullscreen stability across D/W/M/3M
    const sensor = document.createElement('m3e-status-card') as any;
    sensor.hass = hass;
    sensor.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.temp_salon' });
    document.body.appendChild(sensor);
    await sensor.updateComplete;
    sensor.openPopup();
    await sensor.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const sDlg = sensor.shadowRoot?.querySelector('m3e-dialog');
    const sNative = sDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement | null;
    sNative?.style.setProperty('--m3e-runtime-safe-top', '36px');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const sSurface = sDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const sClose = sensor.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
    const heights: number[] = [];
    const tops: number[] = [];
    const hChart = sensor.shadowRoot?.querySelector('m3e-history-chart');
    const rangeBtns = Array.from(hChart?.shadowRoot?.querySelectorAll('button') ?? []).slice(0, 4) as HTMLElement[];
    heights.push(sSurface?.getBoundingClientRect().height ?? 0);
    tops.push(sClose?.getBoundingClientRect().top ?? 0);
    for (const btn of rangeBtns) {
      btn.click();
      await new Promise((r) => setTimeout(r, 80));
      heights.push(sSurface?.getBoundingClientRect().height ?? 0);
      tops.push(sClose?.getBoundingClientRect().top ?? 0);
    }

    // 6. Builtin history header button on binary_sensor opens M3 overlay (NOT hass-more-info)
    const doorCard = document.createElement('m3e-status-card') as any;
    doorCard.hass = {
      ...hass,
      states: {
        ...hass.states,
        'binary_sensor.door_test': {
          entity_id: 'binary_sensor.door_test',
          state: 'off',
          attributes: { friendly_name: 'Porta', device_class: 'door' },
        },
      },
    };
    doorCard.setConfig({ type: 'custom:m3e-status-card', entity: 'binary_sensor.door_test' });
    document.body.appendChild(doorCard);
    await doorCard.updateComplete;
    doorCard.openPopup();
    await doorCard.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const dDlg = doorCard.shadowRoot?.querySelector('m3e-dialog');
    const dClose = doorCard.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
    let moreInfoFired = false;
    const onMoreInfo = () => { moreInfoFired = true; };
    window.addEventListener('hass-more-info', onMoreInfo, true);
    const parentTopBefore = dClose?.getBoundingClientRect().top ?? 0;
    const historyBtn = doorCard.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-actions button') as HTMLElement | null;
    historyBtn?.click();
    await new Promise((r) => setTimeout(r, 300));
    const headerSheet = dDlg?.shadowRoot?.querySelector('m3e-header-action-sheet') as any;
    const overlay = document.querySelector('m3e-multistate-popup[data-m3e-history-overlay="1"]') as any;
    const overlayOpened = Boolean(
      headerSheet?.shadowRoot?.querySelector('m3e-sub-sheet[open]') ||
      overlay?.shadowRoot?.querySelector('m3e-dialog')?.hasAttribute('open'),
    );
    if (headerSheet) {
      headerSheet.open = false;
    }
    overlay?.close?.();
    await new Promise((r) => setTimeout(r, 350));
    const parentStillOpen = Boolean(dDlg?.hasAttribute('open'));
    const parentTopAfter = dClose?.getBoundingClientRect().top ?? 0;
    window.removeEventListener('hass-more-info', onMoreInfo, true);
    doorCard.remove();
    sensor.remove();
    overlay?.remove();

    return {
      dayHeader,
      cardRadius,
      cardMinHeight,
      iconBg,
      hasTitle,
      hasMeta,
      dialWidth: dialRect.width,
      dialRight: dialRect.right,
      fadeVals,
      maxFadeSize,
      artworkTopGap,
      heights,
      tops,
      moreInfoFired,
      overlayOpened,
      parentStillOpen,
      parentTopBefore,
      parentTopAfter,
    };
  });

  // 1. Multi-State History Activity
  expect(res.dayHeader).toBe(true);
  expect(res.cardRadius).toBeGreaterThanOrEqual(18);
  expect(res.cardMinHeight).toBeGreaterThanOrEqual(70);
  expect(res.iconBg).toBe('rgba(0, 0, 0, 0)');
  expect(res.hasTitle).toBe(true);
  expect(res.hasMeta).toBe(true);

  // 2. Thermostat dial
  expect(res.dialWidth).toBeGreaterThanOrEqual(300);
  expect(res.dialRight).toBeLessThanOrEqual(390);

  // 3. Gradual edge-fade
  expect(res.fadeVals[0]).toBe(0);
  expect(res.fadeVals[1]).toBeGreaterThan(0);
  expect(res.fadeVals[2]).toBeGreaterThan(res.fadeVals[1]);
  expect(res.maxFadeSize).toBeLessThanOrEqual(14);

  // 4. Media artwork shadow clearance
  expect(res.artworkTopGap).toBeGreaterThanOrEqual(18);

  // 5. Sensor fullscreen stability
  for (const h of res.heights) {
    expect(Math.abs(h - res.heights[0])).toBeLessThanOrEqual(1);
  }
  for (const t of res.tops) {
    expect(t).toBeGreaterThanOrEqual(36);
  }

  // 6. Builtin history button -> M3 overlay
  expect(res.moreInfoFired).toBe(false);
  expect(res.overlayOpened).toBe(true);
  expect(res.parentStillOpen).toBe(true);
  expect(Math.abs(res.parentTopAfter - res.parentTopBefore)).toBeLessThanOrEqual(1);
  expect(pageErrors).toEqual([]);
});

test('mobile taxonomy: media player fullscreen (long title + Cast safe-area), auto-promotion, and sub-sheet 78dvh cap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: {
            friendly_name: 'Speaker Salone',
            media_title: 'Un Titolo Veramente Molto Lungo Che Occupa Almeno Tre O Quattro Righe Sul Telefono Mobile',
            media_artist: 'Artista Molto Lungo Di Prova Con Feature Multipli',
            source: 'Spotify',
            source_list: Array.from({ length: 15 }, (_, i) => `Source ${i + 1}`),
            supported_features: 128 | 256 | 2048,
          },
        },
        'media_player.kitchen': {
          entity_id: 'media_player.kitchen',
          state: 'idle',
          attributes: { friendly_name: 'Cucina', supported_features: 128 | 256 },
        },
      },
      callService: () => Promise.resolve(),
    };

    // 1. Media Player fullscreen with long title + Cast sub-sheet safe-area stability
    const media = document.createElement('m3e-media-popup') as any;
    media.hass = hass;
    media.entityId = 'media_player.salon';
    media.players = ['media_player.salon', 'media_player.kitchen'];
    document.body.appendChild(media);
    await media.updateComplete;
    media.open();
    await media.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const mDlg = media.shadowRoot?.querySelector('m3e-dialog') as any;
    const mNative = mDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement | null;
    mNative?.style.setProperty('--m3e-runtime-safe-top', '36px');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const mSurface = mDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
    const mRect = mSurface.getBoundingClientRect();
    const mRadius = getComputedStyle(mSurface).borderTopLeftRadius;
    const mClose = media.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement;
    const mCloseTopBefore = mClose.getBoundingClientRect().top;

    // Open Cast sub-sheet (15 sources) & verify cap + safe-area
    const castBtn = media.shadowRoot?.querySelector('.cast-pill-btn') as HTMLElement | null;
    castBtn?.click();
    await media.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const castSub = media.shadowRoot?.querySelector('m3e-sub-sheet') as any;
    const castSurface = castSub?.shadowRoot?.querySelector('.sheet') as HTMLElement | null;
    const castTop = castSurface ? castSurface.getBoundingClientRect().top : 0;
    const mCloseTopWithCast = mClose.getBoundingClientRect().top;

    // Close Cast sub-sheet & verify safe-area unchanged
    const castClose = castSub?.shadowRoot?.querySelector('button.close-btn') as HTMLElement | null;
    castClose?.click();
    await media.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const mCloseTopAfterCast = mClose.getBoundingClientRect().top;
    media.remove();

    // 2. Auto-promotion on <m3e-dialog mobile-mode="auto">
    const tallDlg = document.createElement('m3e-dialog') as any;
    const tallBody = document.createElement('div');
    tallBody.slot = 'primary';
    tallBody.style.height = '840px';
    tallDlg.appendChild(tallBody);
    document.body.appendChild(tallDlg);
    tallDlg.open = true;
    await tallDlg.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 420));
    const tallNative = tallDlg.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
    const tallSurface = tallDlg.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
    const tallTop = tallSurface.getBoundingClientRect().top;
    const tallPromoted = tallNative.classList.contains('is-mobile-fullscreen');
    tallDlg.remove();

    // Short dialog stays bottom sheet with rounded corners
    const shortDlg = document.createElement('m3e-dialog') as any;
    const shortBody = document.createElement('div');
    shortBody.slot = 'primary';
    shortBody.style.height = '180px';
    shortDlg.appendChild(shortBody);
    document.body.appendChild(shortDlg);
    shortDlg.open = true;
    await shortDlg.updateComplete;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => setTimeout(r, 200));
    const shortNative = shortDlg.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
    const shortSurface = shortDlg.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
    const shortPromoted = shortNative.classList.contains('is-mobile-fullscreen');
    const shortRadius = parseFloat(getComputedStyle(shortSurface).borderTopLeftRadius);
    shortDlg.remove();

    return {
      mTop: mRect.top,
      mHeight: mRect.height,
      mRadius,
      mCloseTopBefore,
      mCloseTopWithCast,
      mCloseTopAfterCast,
      castTop,
      tallTop,
      tallPromoted,
      shortPromoted,
      shortRadius,
    };
  });

  // 1. Media Player content-driven sizing (never overflows top, Cast keeps parent header stable)
  expect(res.mTop).toBeGreaterThanOrEqual(0);
  expect(res.mHeight).toBeLessThanOrEqual(845);
  expect(res.mCloseTopBefore).toBeGreaterThanOrEqual(36);
  expect(Math.abs(res.mCloseTopWithCast - res.mCloseTopBefore)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.mCloseTopAfterCast - res.mCloseTopBefore)).toBeLessThanOrEqual(1);

  // 2. Sub-sheet cap (distinct gap below status bar)
  if (res.castTop > 0) {
    expect(res.castTop).toBeGreaterThanOrEqual(36 + 48);
  }

  // 3. Auto-promotion one-way
  expect(res.tallPromoted).toBe(true);
  expect(res.tallTop).toBeLessThanOrEqual(1);
  expect(res.shortPromoted).toBe(false);
  expect(res.shortRadius).toBeGreaterThanOrEqual(20);
  expect(pageErrors).toEqual([]);
});

test('auto mobileMode keeps Alarmo & binary_sensor compact sheets, Media fullscreen, and resets after fullscreen close', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const hass = {
      language: 'it',
      themes: { darkMode: true },
      states: {
        'alarm_control_panel.home': {
          entity_id: 'alarm_control_panel.home',
          state: 'disarmed',
          attributes: { friendly_name: 'Alarmo', code_format: null, supported_features: 1 | 2 | 4 },
        },
        'binary_sensor.door': {
          entity_id: 'binary_sensor.door',
          state: 'off',
          attributes: { friendly_name: 'Porta', device_class: 'door' },
        },
        'sensor.temp_chart': {
          entity_id: 'sensor.temp_chart',
          state: '21.5',
          attributes: { friendly_name: 'Temperatura', unit_of_measurement: '°C', device_class: 'temperature' },
        },
        'media_player.salon': {
          entity_id: 'media_player.salon',
          state: 'playing',
          attributes: { friendly_name: 'Speaker', media_title: 'Song', supported_features: 128 | 256 },
        },
      },
      services: { alarmo: { arm: {} } },
      callService: () => Promise.resolve(),
    };

    // 1. Alarmo compact sheet (NOT fullscreen)
    const alarmo = document.createElement('m3e-alarmo-popup') as any;
    alarmo.hass = hass;
    alarmo.entityId = 'alarm_control_panel.home';
    document.body.appendChild(alarmo);
    await alarmo.updateComplete;
    alarmo.open();
    await alarmo.updateComplete;
    await new Promise((r) => setTimeout(r, 420));
    const aDlg = alarmo.shadowRoot?.querySelector('m3e-dialog');
    const aNative = aDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
    const aSurface = aDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
    const aRect = aSurface.getBoundingClientRect();
    const aRadius = getComputedStyle(aSurface).borderTopLeftRadius;
    const aIsFull = aNative.classList.contains('is-mobile-fullscreen') || aNative.classList.contains('is-fullscreen');
    alarmo.remove();

    // 2. Binary sensor (door) compact sheet (NOT fullscreen)
    const door = document.createElement('m3e-status-card') as any;
    door.hass = hass;
    door.setConfig({ type: 'custom:m3e-status-card', entity: 'binary_sensor.door' });
    document.body.appendChild(door);
    await door.updateComplete;
    door.openPopup();
    await door.updateComplete;
    await new Promise((r) => setTimeout(r, 420));
    const dDlg = door.shadowRoot?.querySelector('m3e-dialog');
    const dNative = dDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
    const dSurface = dDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement;
    const dRect = dSurface.getBoundingClientRect();
    const dRadius = getComputedStyle(dSurface).borderTopLeftRadius;
    const dIsFull = dNative.classList.contains('is-mobile-fullscreen') || dNative.classList.contains('is-fullscreen');
    door.remove();

    // 3. Reused m3e-status-card: open auto-promoted overflowing selector -> close -> switch to binary_sensor -> NOT fullscreen
    const reused = document.createElement('m3e-status-card') as any;
    reused.hass = {
      ...hass,
      states: {
        ...hass.states,
        'select.long_scenes': {
          entity_id: 'select.long_scenes',
          state: 'Scene 1',
          attributes: {
            friendly_name: 'Long Scenes',
            options: Array.from({ length: 16 }, (_, i) => `Scene ${i + 1}`),
          },
        },
      },
    };
    reused.setConfig({ type: 'custom:m3e-status-card', entity: 'select.long_scenes', popup_fullscreen: true });
    document.body.appendChild(reused);
    await reused.updateComplete;
    reused.openPopup();
    await reused.updateComplete;
    await new Promise((r) => setTimeout(r, 420));
    const rDlg1 = reused.shadowRoot?.querySelector('m3e-dialog');
    const rNative1 = rDlg1?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
    const rFirstWasFull =
      rNative1.classList.contains('is-mobile-fullscreen') || rNative1.classList.contains('is-fullscreen');
    reused.closePopup();
    await reused.updateComplete;
    await new Promise((r) => setTimeout(r, 400));

    reused.setConfig({ type: 'custom:m3e-status-card', entity: 'binary_sensor.door', popup_fullscreen: false });
    await reused.updateComplete;
    reused.openPopup();
    await reused.updateComplete;
    await new Promise((r) => setTimeout(r, 420));
    const rDlg2 = reused.shadowRoot?.querySelector('m3e-dialog');
    const rNative2 = rDlg2?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
    const rSecondIsFull = rNative2.classList.contains('is-mobile-fullscreen') || rNative2.classList.contains('is-fullscreen');
    reused.remove();

    // 4. Media player stays fullscreen
    const media = document.createElement('m3e-media-popup') as any;
    media.hass = hass;
    media.entityId = 'media_player.salon';
    document.body.appendChild(media);
    await media.updateComplete;
    media.open();
    await media.updateComplete;
    await new Promise((r) => setTimeout(r, 420));
    const mDlg = media.shadowRoot?.querySelector('m3e-dialog');
    const mNative = mDlg?.shadowRoot?.querySelector('dialog.m3e-dialog') as HTMLElement;
    mNative.style.setProperty('--m3e-runtime-safe-top', '36px');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const mRect = (mDlg?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement).getBoundingClientRect();
    const mCloseTop = (media.shadowRoot?.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement).getBoundingClientRect().top;
    media.remove();

    return {
      aHeight: aRect.height,
      aTop: aRect.top,
      aRadius,
      aIsFull,
      dHeight: dRect.height,
      dTop: dRect.top,
      dRadius,
      dIsFull,
      rFirstWasFull,
      rSecondIsFull,
      mTop: mRect.top,
      mHeight: mRect.height,
      mCloseTop,
    };
  });

  // Alarmo compact
  expect(res.aIsFull).toBe(false);
  expect(res.aHeight).toBeLessThan(660);
  expect(res.aTop).toBeGreaterThan(150);
  expect(res.aRadius).not.toBe('0px');

  // Binary sensor compact
  expect(res.dIsFull).toBe(false);
  expect(res.dHeight).toBeLessThan(660);
  expect(res.dTop).toBeGreaterThan(100);
  expect(res.dRadius).not.toBe('0px');

  // Reused status card resets fullscreen
  expect(res.rFirstWasFull).toBe(true);
  expect(res.rSecondIsFull).toBe(false);

  // Media player with short title stays compact bottom sheet (auto mode)
  expect(res.mTop).toBeGreaterThan(100);
  expect(res.mHeight).toBeLessThan(680);
  expect(res.mCloseTop).toBeGreaterThanOrEqual(36);
  expect(pageErrors).toEqual([]);
});

test('header default history matrix & Activity single-entity cleanup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/tests/harness.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(200);

  const res = await page.evaluate(async () => {
    const now = Date.now();
    const hass = {
      language: 'en',
      themes: { darkMode: true },
      areas: { living: { area_id: 'living', name: 'Living Room' } },
      entities: {
        'light.lamp': { entity_id: 'light.lamp', area_id: 'living' },
      },
      states: {
        'alarm_control_panel.home': { entity_id: 'alarm_control_panel.home', state: 'disarmed', attributes: {} },
        'lock.front': { entity_id: 'lock.front', state: 'locked', attributes: {} },
        'switch.plug': { entity_id: 'switch.plug', state: 'on', attributes: {} },
        'climate.home': { entity_id: 'climate.home', state: 'heat', attributes: { hvac_modes: ['off', 'heat'] } },
        'binary_sensor.door': { entity_id: 'binary_sensor.door', state: 'off', attributes: { device_class: 'door' } },
        'sensor.mode_text': { entity_id: 'sensor.mode_text', state: 'eco', attributes: {} },
        'light.lamp': { entity_id: 'light.lamp', state: 'on', attributes: { friendly_name: 'Kitchen Lamp' } },
        'media_player.salon': { entity_id: 'media_player.salon', state: 'playing', attributes: { supported_features: 128 | 256 } },
        'plant.ficus': { entity_id: 'plant.ficus', state: 'ok', attributes: {} },
        'sensor.temp': { entity_id: 'sensor.temp', state: '21.4', attributes: { unit_of_measurement: '°C', state_class: 'measurement' } },
        'light.group_all': { entity_id: 'light.group_all', state: 'on', attributes: { entity_id: ['light.lamp', 'light.b'] } },
        'remote.tv': { entity_id: 'remote.tv', state: 'on', attributes: {} },
        'select.scene': { entity_id: 'select.scene', state: 'Day', attributes: { options: ['Day', 'Night'] } },
        'calendar.work': { entity_id: 'calendar.work', state: 'off', attributes: {} },
        'todo.list': { entity_id: 'todo.list', state: '2', attributes: {} },
        'timer.cook': { entity_id: 'timer.cook', state: 'idle', attributes: {} },
      },
      callWS: async (msg: any) => {
        if (msg?.type === 'history/history_during_period') {
          return {
            'light.lamp': [
              { s: 'off', lu: (now - 3600_000 * 3) / 1000 },
              { s: 'on', lu: (now - 3600_000) / 1000 },
            ],
          };
        }
        return {};
      },
    };

    const hasHistoryBtn = async (entityId: string) => {
      const h = document.createElement('m3e-popup-header') as any;
      h.hass = hass;
      h.entityId = entityId;
      h.config = {};
      document.body.appendChild(h);
      await h.updateComplete;
      const buttons = Array.from(h.shadowRoot?.querySelectorAll('.m3e-ph-actions button') ?? []);
      const found = buttons.some((b) => (b.getAttribute('aria-label') || '').toLowerCase().includes('history'));
      h.remove();
      return found;
    };

    const included = {
      alarmo: await hasHistoryBtn('alarm_control_panel.home'),
      lock: await hasHistoryBtn('lock.front'),
      switch: await hasHistoryBtn('switch.plug'),
      climate: await hasHistoryBtn('climate.home'),
      binary_sensor: await hasHistoryBtn('binary_sensor.door'),
      sensor_text: await hasHistoryBtn('sensor.mode_text'),
      light_single: await hasHistoryBtn('light.lamp'),
      media_player: await hasHistoryBtn('media_player.salon'),
    };
    const excluded = {
      plant: await hasHistoryBtn('plant.ficus'),
      sensor_num: await hasHistoryBtn('sensor.temp'),
      light_group: await hasHistoryBtn('light.group_all'),
      remote: await hasHistoryBtn('remote.tv'),
      select: await hasHistoryBtn('select.scene'),
      calendar: await hasHistoryBtn('calendar.work'),
      todo: await hasHistoryBtn('todo.list'),
      timer: await hasHistoryBtn('timer.cook'),
    };

    // Binary sensor timeline track has NO duplicate jump-to-present clock button
    const track = document.createElement('m3e-timeline-track') as any;
    track.hass = hass;
    track.entityId = 'binary_sensor.door';
    document.body.appendChild(track);
    await track.updateComplete;
    const trackHasClockBtn = Boolean(
      track.shadowRoot?.querySelector('button[aria-label*="present"], button[aria-label*="presente"]'),
    );
    track.remove();

    // Activity popup single-entity cleanup
    const ms = document.createElement('m3e-multistate-popup') as any;
    ms.hass = hass;
    ms.entityId = 'light.lamp';
    document.body.appendChild(ms);
    ms.open();
    await ms.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const hasHeroState = Boolean(ms.shadowRoot?.querySelector('.ms-hero-state'));
    const chipsWithIcons = Array.from(ms.shadowRoot?.querySelectorAll('.filter-chip') ?? []).filter(
      (c) => c.querySelector('ha-icon, svg'),
    ).length;
    const titles = Array.from(ms.shadowRoot?.querySelectorAll('.activity-title') ?? []).map((el) => el.textContent?.trim() ?? '');
    const metas = Array.from(ms.shadowRoot?.querySelectorAll('.activity-meta') ?? []).map((el) => el.textContent?.trim() ?? '');
    ms.remove();

    return { included, excluded, trackHasClockBtn, hasHeroState, chipsWithIcons, titles, metas };
  });

  for (const [k, v] of Object.entries(res.included)) {
    expect(v, `expected history default ON for ${k}`).toBe(true);
  }
  for (const [k, v] of Object.entries(res.excluded)) {
    expect(v, `expected history default OFF for ${k}`).toBe(false);
  }
  expect(res.trackHasClockBtn).toBe(false);
  expect(res.hasHeroState).toBe(false);
  expect(res.chipsWithIcons).toBe(0);
  expect(res.titles.length).toBeGreaterThan(0);
  for (const t of res.titles) {
    expect(t).not.toContain('Kitchen Lamp');
    expect(t).not.toContain(' - ');
  }
  for (const m of res.metas) {
    expect(m).not.toContain('Living Room');
  }
  expect(pageErrors).toEqual([]);
});

test('content-driven mobile dialog sizing: tight bottom sheet when fitting, auto-fullscreen on overflow, safe-area invariant', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--m3e-runtime-safe-top', '36px');
  });

  // 1. Short/medium <m3e-dialog> stays tight bottom sheet with zero internal scroll
  const shortRes = await page.evaluate(async () => {
    const dlg = document.createElement('m3e-dialog') as any;
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="Compact Sheet"></m3e-popup-header>
      <div slot="primary" style="height: 220px; background: var(--md-sys-color-surface-container);"></div>
    `;
    document.body.appendChild(dlg);
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 400));

    const surface = dlg.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const body = dlg.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const sRect = surface?.getBoundingClientRect();
    const sStyle = surface ? getComputedStyle(surface) : null;
    const res = {
      height: sRect?.height ?? 0,
      radius: sStyle?.borderTopLeftRadius ?? '',
      bodyScrollOverflow: body ? body.scrollHeight - body.clientHeight : 999,
      bottomGap: sRect && body ? Math.abs(sRect.bottom - body.getBoundingClientRect().bottom) : 999,
    };
    dlg.remove();
    return res;
  });

  expect(shortRes.height).toBeLessThan(820);
  expect(shortRes.radius).not.toBe('0px');
  expect(shortRes.bodyScrollOverflow).toBeLessThanOrEqual(2);
  expect(shortRes.bottomGap).toBeLessThanOrEqual(48);

  // 2. Overflowing <m3e-dialog> (> 844 - 36 - 24 = 784px) promotes to fullscreen and scrolls cleanly
  const tallRes = await page.evaluate(async () => {
    const dlg = document.createElement('m3e-dialog') as any;
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="Tall Overflow Sheet"></m3e-popup-header>
      <div slot="primary" style="height: 1100px; background: var(--md-sys-color-surface-container);"></div>
    `;
    document.body.appendChild(dlg);
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 400));

    const surface = dlg.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null;
    const body = dlg.shadowRoot?.querySelector('.m3e-dialog-body') as HTMLElement | null;
    const hdr = dlg.querySelector('m3e-popup-header') as HTMLElement | null;
    const closeBtn = hdr?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
    const sRect = surface?.getBoundingClientRect();
    const sStyle = surface ? getComputedStyle(surface) : null;
    const res = {
      top: sRect?.top ?? 999,
      height: sRect?.height ?? 0,
      radius: sStyle?.borderTopLeftRadius ?? '',
      closeTop: closeBtn?.getBoundingClientRect().top ?? 0,
      bodyScrollOverflow: body ? body.scrollHeight - body.clientHeight : 0,
    };
    dlg.remove();
    return res;
  });

  expect(tallRes.top).toBeLessThanOrEqual(1);
  expect(tallRes.height).toBeGreaterThanOrEqual(840);
  expect(tallRes.radius).toBe('0px');
  expect(tallRes.closeTop).toBeGreaterThanOrEqual(36);
  expect(tallRes.bodyScrollOverflow).toBeGreaterThan(0);

  // 3. Nested <m3e-sub-sheet> leaves parent dialog safe-area closeBtnRect.top invariant (<= 1px)
  const subSafeRes = await page.evaluate(async () => {
    const dlg = document.createElement('m3e-dialog') as any;
    dlg.innerHTML = `
      <m3e-popup-header slot="header" default-title="Parent"></m3e-popup-header>
      <div slot="primary" style="height: 1100px;"></div>
      <m3e-sub-sheet slot="side-pane" title="Nested">
        <div style="height: 200px;"></div>
      </m3e-sub-sheet>
    `;
    document.body.appendChild(dlg);
    dlg.open = true;
    await dlg.updateComplete;
    await new Promise((r) => setTimeout(r, 350));

    const hdr = dlg.querySelector('m3e-popup-header') as HTMLElement | null;
    const closeBtn = hdr?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement | null;
    const before = closeBtn?.getBoundingClientRect().top ?? -1;

    const sub = dlg.querySelector('m3e-sub-sheet') as any;
    sub.open = true;
    await sub.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const during = closeBtn?.getBoundingClientRect().top ?? -1;

    sub.open = false;
    await sub.updateComplete;
    await new Promise((r) => setTimeout(r, 350));
    const after = closeBtn?.getBoundingClientRect().top ?? -1;

    dlg.remove();
    return { before, during, after };
  });

  expect(Math.abs(subSafeRes.during - subSafeRes.before)).toBeLessThanOrEqual(1);
  expect(Math.abs(subSafeRes.after - subSafeRes.before)).toBeLessThanOrEqual(1);

  expect(pageErrors).toEqual([]);
});

test('m3e-collapse primitive renders styled flex header & grid collapse on both m3e-todo-card and m3e-transit-card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  const res = await page.evaluate(async () => {
    const hass: any = {
      language: 'it',
      locale: { language: 'it' },
      themes: { darkMode: true },
      states: {
        'sensor.gtfs_stop_1': {
          entity_id: 'sensor.gtfs_stop_1',
          state: '2026-12-23T19:52:00+01:00',
          attributes: {
            friendly_name: 'VERTUNNI/SALCITO',
            device_tracker_id: 'person.test',
            next_departures_lines: [
              {
                route_short_name: '447',
                headsign: 'REBIBBIA (MB)',
                departure_datetime: new Date(Date.now() + 60000).toISOString(),
              },
            ],
          },
        },
        'todo.shopping': {
          entity_id: 'todo.shopping',
          state: '1',
          attributes: { friendly_name: 'Lista della spesa' },
        },
      },
      callWS: async () => ({ items: [{ uid: '1', summary: 'Latte', status: 'needs_action' }] }),
      callService: async () => ({}),
    };

    const transit = document.createElement('m3e-transit-card') as any;
    transit.setConfig({ type: 'custom:m3e-transit-card', stops: [{ entity: 'sensor.gtfs_stop_1' }] });
    transit.hass = hass;
    document.body.appendChild(transit);
    await transit.updateComplete;
    await new Promise((r) => setTimeout(r, 150));

    const tHdr = transit.shadowRoot?.querySelector('.m3e-collapse-header') as HTMLElement | null;
    const tCol = transit.shadowRoot?.querySelector('.m3e-collapse') as HTMLElement | null;
    const tStyle = tHdr ? getComputedStyle(tHdr) : null;
    const tColStyle = tCol ? getComputedStyle(tCol) : null;

    const todo = document.createElement('m3e-todo-card') as any;
    todo.setConfig({ type: 'custom:m3e-todo-card', entities: ['todo.shopping'] });
    todo.hass = hass;
    document.body.appendChild(todo);
    await todo.updateComplete;
    await new Promise((r) => setTimeout(r, 150));

    const dHdr = todo.shadowRoot?.querySelector('.m3e-collapse-header') as HTMLElement | null;
    const dCol = todo.shadowRoot?.querySelector('.m3e-collapse') as HTMLElement | null;
    const dStyle = dHdr ? getComputedStyle(dHdr) : null;
    const dColStyle = dCol ? getComputedStyle(dCol) : null;

    const out = {
      transit: {
        found: Boolean(tHdr),
        display: tStyle?.display,
        borderTopWidth: tStyle?.borderTopWidth,
        minHeight: tStyle?.minHeight,
        borderTopLeftRadius: tStyle?.borderTopLeftRadius,
        collapseDisplay: tColStyle?.display,
      },
      todo: {
        found: Boolean(dHdr),
        display: dStyle?.display,
        borderTopWidth: dStyle?.borderTopWidth,
        minHeight: dStyle?.minHeight,
        borderTopLeftRadius: dStyle?.borderTopLeftRadius,
        collapseDisplay: dColStyle?.display,
      },
    };
    transit.remove();
    todo.remove();
    return out;
  });

  console.log('COLLAPSE_CHECK:', JSON.stringify(res));
  expect(res.transit.found).toBe(true);
  expect(res.transit.display).toBe('flex');
  expect(res.transit.borderTopWidth).toBe('0px');
  expect(res.transit.borderTopLeftRadius).toBe('20px');
  expect(res.transit.collapseDisplay).toBe('grid');

  expect(res.todo.found).toBe(true);
  expect(res.todo.display).toBe('flex');
  expect(res.todo.borderTopWidth).toBe('0px');
  expect(res.todo.borderTopLeftRadius).toBe('20px');
  expect(res.todo.collapseDisplay).toBe('grid');
  expect(pageErrors).toEqual([]);
});

test('m3e-dynamic-icon: 20 SVG icons, unique clipPath IDs, normalization, WS min-max (<=30d), editor & badge height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  const res = await page.evaluate(async () => {
    const ALL_13 = [
      'thermometer', 'water_drop', 'lightbulb', 'light_group', 'battery',
      'blinds', 'speaker', 'wifi', 'bolt', 'soil_moisture',
      'flame', 'sun', 'timer',
    ];

    const wsCalls: any[] = [];
    let resolveStats!: (val: any) => void;
    const statsPromise = new Promise((r) => { resolveStats = r; });

    const hass: any = {
      language: 'it',
      locale: { language: 'it' },
      themes: { darkMode: true },
      states: {
        'sensor.temp_manual': { entity_id: 'sensor.temp_manual', state: '20', attributes: { device_class: 'temperature', unit_of_measurement: '°C' } },
        'sensor.temp_hist': { entity_id: 'sensor.temp_hist', state: '25', attributes: { device_class: 'temperature', unit_of_measurement: '°C' } },
        'light.desk': { entity_id: 'light.desk', state: 'off', attributes: {} },
        'light.group_living': { entity_id: 'light.group_living', state: 'on', attributes: { brightness: 176 } }, // ~69%
        'sensor.humidity_room': { entity_id: 'sensor.humidity_room', state: '78', attributes: { device_class: 'humidity', unit_of_measurement: '%' } },
        'sensor.lux_room': { entity_id: 'sensor.lux_room', state: '50', attributes: { device_class: 'illuminance', unit_of_measurement: '%' } },
        'sensor.phone_batt': { entity_id: 'sensor.phone_batt', state: '75', attributes: { device_class: 'battery', unit_of_measurement: '%' } },
      },
      callWS: async (msg: any) => {
        wsCalls.push(msg);
        if (msg?.type === 'recorder/statistics_during_period') {
          return await statsPromise;
        }
        return {};
      },
      callService: async () => ({}),
    };

    // 1. All 13 curated wght 500 icons render official Material Symbols viewBox="0 -960 960 960" at full base contrast (opacity === 1)
    const renderedIds: string[] = [];
    const wrongViewBoxIds: string[] = [];
    const fadedBaseIds: string[] = [];
    for (const id of ALL_13) {
      const el = document.createElement('m3e-dynamic-icon') as any;
      el.hass = hass;
      el.entityId = 'light.desk'; // off => level 0
      el.config = { enabled: true, icon: id };
      document.body.appendChild(el);
      await el.updateComplete;
      const svgEl = el.shadowRoot?.querySelector('svg');
      const base = el.shadowRoot?.querySelector('.base-layer') as SVGElement | null;
      if (svgEl) renderedIds.push(id);
      if (svgEl?.getAttribute('viewBox') !== '0 -960 960 960') wrongViewBoxIds.push(id);
      if (!base || Number(getComputedStyle(base).opacity) < 0.99) fadedBaseIds.push(id);
      el.remove();
    }

    const dup1 = document.createElement('m3e-dynamic-icon') as any;
    const dup2 = document.createElement('m3e-dynamic-icon') as any;
    dup1.hass = hass; dup1.entityId = 'sensor.phone_batt'; dup1.config = { enabled: true, icon: 'battery' };
    dup2.hass = hass; dup2.entityId = 'sensor.phone_batt'; dup2.config = { enabled: true, icon: 'battery' };
    document.body.append(dup1, dup2);
    await Promise.all([dup1.updateComplete, dup2.updateComplete]);
    const clip1 = dup1.shadowRoot?.querySelector('clipPath')?.id ?? '';
    const clip2 = dup2.shadowRoot?.querySelector('clipPath')?.id ?? '';
    dup1.remove(); dup2.remove();

    // 2. Calibration checks:
    // - thermometer: static lower bulb always present, monotonic stem y2 (-420 -> -595.5 -> -771)
    const thermo = document.createElement('m3e-dynamic-icon') as any;
    thermo.hass = hass;
    thermo.entityId = 'sensor.temp_manual';
    thermo.config = { enabled: true, icon: 'thermometer', min: 10, max: 30 };
    document.body.appendChild(thermo);
    await thermo.updateComplete;
    const t20 = thermo.getAttribute('data-fill-level');
    const stemY2_50 = Number(thermo.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? NaN);
    const bulbStaticExists = Boolean(thermo.shadowRoot?.querySelector('.base-layer'));
    thermo.hass = { ...hass, states: { ...hass.states, 'sensor.temp_manual': { ...hass.states['sensor.temp_manual'], state: '10' } } };
    await thermo.updateComplete;
    const t10 = thermo.getAttribute('data-fill-level');
    const stemY2_0 = Number(thermo.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? NaN);
    thermo.hass = { ...hass, states: { ...hass.states, 'sensor.temp_manual': { ...hass.states['sensor.temp_manual'], state: '30' } } };
    await thermo.updateComplete;
    const t30 = thermo.getAttribute('data-fill-level');
    const stemY2_100 = Number(thermo.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? NaN);
    thermo.remove();

    // - light_group at 69%: calibrated clipPath rect strictly intermediate (0 < h < 560)
    const lg = document.createElement('m3e-dynamic-icon') as any;
    lg.hass = hass;
    lg.entityId = 'light.group_living';
    lg.config = { enabled: true, icon: 'light_group' };
    document.body.appendChild(lg);
    await lg.updateComplete;
    const lgClipH = Number(lg.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? NaN);
    lg.remove();

    // - water_drop at 78%: calibrated clipPath rect strictly intermediate (0 < h < 660)
    const wd = document.createElement('m3e-dynamic-icon') as any;
    wd.hass = hass;
    wd.entityId = 'sensor.humidity_room';
    wd.config = { enabled: true, icon: 'water_drop' };
    document.body.appendChild(wd);
    await wd.updateComplete;
    const wdClipH = Number(wd.shadowRoot?.querySelector('clipPath rect')?.getAttribute('height') ?? NaN);
    wd.remove();

    // - sun: discrete 3-stage brightness_5/6/7 (no horizontal clipPath rect)
    const sun = document.createElement('m3e-dynamic-icon') as any;
    sun.hass = { ...hass, states: { ...hass.states, 'sensor.lux_room': { entity_id: 'sensor.lux_room', state: '0', attributes: { unit_of_measurement: '%' } } } };
    sun.entityId = 'sensor.lux_room';
    sun.config = { enabled: true, icon: 'sun' };
    document.body.appendChild(sun);
    await sun.updateComplete;
    const sunHasFlatClip = Boolean(sun.shadowRoot?.querySelector('clipPath rect'));
    const sunD0 = sun.shadowRoot?.querySelector('.base-layer')?.getAttribute('d') ?? '';
    sun.hass = { ...hass, states: { ...hass.states, 'sensor.lux_room': { entity_id: 'sensor.lux_room', state: '50', attributes: { unit_of_measurement: '%' } } } };
    await sun.updateComplete;
    const sunD50 = sun.shadowRoot?.querySelector('.base-layer')?.getAttribute('d') ?? '';
    sun.hass = { ...hass, states: { ...hass.states, 'sensor.lux_room': { entity_id: 'sensor.lux_room', state: '100', attributes: { unit_of_measurement: '%' } } } };
    await sun.updateComplete;
    const sunD100 = sun.shadowRoot?.querySelector('.base-layer')?.getAttribute('d') ?? '';
    sun.remove();

    const bulb = document.createElement('m3e-dynamic-icon') as any;
    bulb.hass = hass;
    bulb.entityId = 'light.desk';
    bulb.config = { enabled: true, icon: 'auto' };
    document.body.appendChild(bulb);
    await bulb.updateComplete;
    const bulbOff = bulb.getAttribute('data-fill-level');
    bulb.hass = { ...hass, states: { ...hass.states, 'light.desk': { entity_id: 'light.desk', state: 'on', attributes: { brightness: 128 } } } };
    await bulb.updateComplete;
    const bulbHalf = bulb.getAttribute('data-fill-level');
    bulb.remove();

    const batt = document.createElement('m3e-dynamic-icon') as any;
    batt.hass = hass;
    batt.entityId = 'sensor.phone_batt';
    batt.config = { enabled: true, icon: 'auto' };
    document.body.appendChild(batt);
    await batt.updateComplete;
    const batt75 = batt.getAttribute('data-fill-level');
    batt.remove();

    const wsCallsBeforeAutoHistory = wsCalls.length;

    // 3. Long-Term Statistics (auto_history: true, history_days: 90 -> clamped to 30)
    const histIcon = document.createElement('m3e-dynamic-icon') as any;
    histIcon.hass = hass;
    histIcon.entityId = 'sensor.temp_hist';
    histIcon.config = { enabled: true, icon: 'thermometer', min: 15, max: 35, auto_history: true, history_days: 90 };
    document.body.appendChild(histIcon);
    await histIcon.updateComplete;
    // Before WS resolves: immediate fallback (25 in [15,35] => 0.50)
    const levelBeforeWs = histIcon.getAttribute('data-fill-level');
    await new Promise((r) => setTimeout(r, 90)); // let 50ms micro-batch flush

    // Resolve WS with [20, 30] -> 25 becomes 0.50, or [20, 25] -> 25 becomes 1.00!
    resolveStats({
      'sensor.temp_hist': [{ min: 20, max: 25 }],
    });
    await new Promise((r) => setTimeout(r, 60));
    await histIcon.updateComplete;
    const levelAfterWs = histIcon.getAttribute('data-fill-level');
    histIcon.remove();

    const wsMsg = wsCalls.find((c) => c.type === 'recorder/statistics_during_period');
    const spanDays = wsMsg
      ? Math.round((new Date(wsMsg.end_time).getTime() - new Date(wsMsg.start_time).getTime()) / 86400000)
      : -1;

    // 4. Editor ordering in status-card-editor (m3e-dynamic-icon-editor right below m3e-popup-header-editor)
    const StatusCardCls = customElements.get('m3e-status-card') as any;
    const editorEl = StatusCardCls?.getConfigElement ? await StatusCardCls.getConfigElement() : null;
    let editorOrderOk = false;
    let clampedDays = -1;
    if (editorEl) {
      editorEl.hass = hass;
      editorEl.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.temp_manual' });
      document.body.appendChild(editorEl);
      await editorEl.updateComplete;
      const children = Array.from(editorEl.shadowRoot?.querySelectorAll('m3e-popup-header-editor, m3e-dynamic-icon-editor') ?? []);
      editorOrderOk =
        children.length === 2 &&
        children[0].tagName === 'M3E-POPUP-HEADER-EDITOR' &&
        children[1].tagName === 'M3E-DYNAMIC-ICON-EDITOR';

      const dynEd = children[1] as any;
      let emitted: any = null;
      dynEd.addEventListener('m3e-dynamic-icon-changed', (e: CustomEvent) => { emitted = e.detail.value; });
      dynEd._onFormChanged(new CustomEvent('value-changed', { detail: { value: { enabled: true, auto_history: true, history_days: 99 } } }));
      clampedDays = emitted?.history_days ?? -1;
      editorEl.remove();
    }

    // 5. Badge height invariance (48px) with dynamic_icon enabled
    const badge = document.createElement('m3e-status-badge') as any;
    badge.setConfig({
      type: 'custom:m3e-status-badge',
      entity: 'sensor.phone_batt',
      dynamic_icon: { enabled: true, icon: 'battery' },
    });
    badge.hass = hass;
    document.body.appendChild(badge);
    await badge.updateComplete;
    const badgeRect = (badge.shadowRoot?.querySelector('.badge-pill, button, .badge') as HTMLElement | null)?.getBoundingClientRect();
    const badgeHeight = Math.round(badgeRect?.height ?? 0);
    badge.remove();

    return {
      renderedCount: renderedIds.length,
      wrongViewBoxIds,
      fadedBaseIds,
      bulbStaticExists,
      stemY2_0,
      stemY2_50,
      stemY2_100,
      lgClipH,
      wdClipH,
      sunHasFlatClip,
      sunD0,
      sunD50,
      sunD100,
      clip1,
      clip2,
      t10,
      t20,
      t30,
      bulbOff,
      bulbHalf,
      batt75,
      wsCallsBeforeAutoHistory,
      wsTypes: wsMsg?.types ?? [],
      spanDays,
      levelBeforeWs,
      levelAfterWs,
      editorOrderOk,
      clampedDays,
      badgeHeight,
    };
  });

  expect(res.renderedCount).toBe(13);
  expect(res.wrongViewBoxIds).toEqual([]);
  expect(res.fadedBaseIds).toEqual([]);
  expect(res.stemY2_0).toBeLessThan(res.stemY2_50);
  expect(res.stemY2_50).toBeLessThan(res.stemY2_100);
  expect(res.lgClipH).toBeGreaterThan(0);
  expect(res.lgClipH).toBeLessThan(480);
  expect(res.wdClipH).toBeGreaterThan(0);
  expect(res.wdClipH).toBeLessThan(660);
  expect(res.sunHasFlatClip).toBe(false);
  expect(res.sunD0).not.toBe(res.sunD50);
  expect(res.sunD50).not.toBe(res.sunD100);
  expect(res.clip1).toBeTruthy();
  expect(res.clip2).toBeTruthy();
  expect(res.clip1).not.toBe(res.clip2);
  expect(res.t10).toBe('0.00');
  expect(res.t20).toBe('0.50');
  expect(res.t30).toBe('1.00');
  expect(res.bulbOff).toBe('0.00');
  expect(Number(res.bulbHalf)).toBeCloseTo(0.5, 1);
  expect(res.batt75).toBe('0.75');
  expect(res.wsCallsBeforeAutoHistory).toBe(0);
  expect(res.wsTypes).toEqual(['min', 'max']);
  expect(res.spanDays).toBeLessThanOrEqual(30);
  expect(res.spanDays).toBeGreaterThanOrEqual(29);
  expect(res.levelBeforeWs).toBe('0.50');
  expect(res.levelAfterWs).toBe('1.00');
  expect(res.editorOrderOk).toBe(true);
  expect(res.clampedDays).toBe(30);
  expect(res.badgeHeight).toBe(48);
  expect(pageErrors).toEqual([]);
});

test('status-card media popup: Google Home layout (no Media & Controls, Open remote, smart Cast, Open Integration)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await waitHarnessReady(page);

  // Helper to open a status-card media popup with custom hass & return action buttons
  const inspectMediaPopup = async (
    entityId: string,
    state: string,
    platform: string,
    hasRemote: boolean,
    androidUa: boolean,
  ) => {
    return await page.evaluate(
      async ({ entityId, state, platform, hasRemote, androidUa }) => {
        const origUa = navigator.userAgent;
        Object.defineProperty(navigator, 'userAgent', {
          configurable: true,
          value: androidUa
            ? 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36'
            : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
        });

        const localizeMap: Record<string, string> = {
          'component.cast.title': 'Google Cast',
          'component.alexa_media.title': 'Alexa Media Player',
        };
        const hass: any = {
          language: 'en',
          locale: { language: 'en' },
          themes: { darkMode: true },
          localize: (k: string) => localizeMap[k] ?? '',
          entities: {
            [entityId]: { entity_id: entityId, device_id: 'dev_1', platform },
            ...(hasRemote
              ? { 'remote.living_tv': { entity_id: 'remote.living_tv', device_id: 'dev_1', platform } }
              : {}),
          },
          states: {
            [entityId]: {
              entity_id: entityId,
              state,
              attributes: {
                friendly_name: 'Living Room',
                volume_level: 0.4,
                supported_features: 256,
              },
            },
            ...(hasRemote
              ? { 'remote.living_tv': { entity_id: 'remote.living_tv', state: 'on', attributes: { friendly_name: 'TV Remote' } } }
              : {}),
          },
          callService: async () => ({}),
        };

        const card = document.createElement('m3e-status-card') as any;
        card.setConfig({ type: 'custom:m3e-status-card', entity: entityId, popup_type: 'media' });
        card.hass = hass;
        document.body.appendChild(card);
        await card.updateComplete;
        card.openPopup?.();
        await card.updateComplete;
        await new Promise((r) => setTimeout(r, 350));

        const stack = card.shadowRoot?.querySelector('.modular-stack');
        const textAll = stack?.textContent ?? '';
        const children = Array.from(stack?.children ?? []).map((el) => ({
          action: el.getAttribute('data-media-action') || el.getAttribute('role') || el.tagName.toLowerCase(),
          text: el.textContent?.trim() ?? '',
          icon: el.querySelector('ha-icon')?.getAttribute('icon') ?? '',
          radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
        }));

        // Test clicking open-integration on non-cast case
        let navPathAfterClick = '';
        let locationChangedFired = false;
        if (platform === 'alexa_media') {
          const origPath = window.location.pathname;
          const onLoc = () => { locationChangedFired = true; };
          window.addEventListener('location-changed', onLoc, { once: true });
          const btn = stack?.querySelector('[data-media-action="open-integration"]') as HTMLElement | null;
          btn?.click();
          await new Promise((r) => setTimeout(r, 420));
          navPathAfterClick = window.location.pathname;
          window.history.replaceState(null, '', origPath);
        }

        card.remove();
        Object.defineProperty(navigator, 'userAgent', { configurable: true, value: origUa });
        return {
          hasMediaControls: /Media & Controls/i.test(textAll),
          children,
          navPathAfterClick,
          locationChangedFired,
        };
      },
      { entityId, state, platform, hasRemote, androidUa },
    );
  };

  // 1. Cast TV with associated remote.* (playing)
  const tvCast = await inspectMediaPopup('media_player.living_tv', 'playing', 'cast', true, false);
  expect(tvCast.hasMediaControls).toBe(false);
  expect(tvCast.children.map((c) => c.action)).toEqual([
    'slider',
    'open-remote',
    'stop-casting',
    'open-integration',
  ]);
  expect(tvCast.children[1].icon).toBe('mdi:remote');
  expect(tvCast.children[2].icon).toBe('mdi:cast-connected');
  expect(tvCast.children[2].radius).toBeGreaterThanOrEqual(999);
  expect(tvCast.children[3].icon).toBe('mdi:open-in-new');
  expect(tvCast.children[3].text).toContain('Open Google Cast');

  // 2. Cast Speaker without remote (idle) on Android -> Cast my audio shown
  const spkAndroid = await inspectMediaPopup('media_player.nest_mini', 'idle', 'cast', false, true);
  expect(spkAndroid.children.map((c) => c.action)).toEqual([
    'slider',
    'cast-my-audio',
    'open-integration',
  ]);
  expect(spkAndroid.children[1].icon).toBe('mdi:cast');

  // 3. Cast Speaker without remote (idle) on Desktop -> Cast my audio hidden
  const spkDesktop = await inspectMediaPopup('media_player.nest_mini', 'idle', 'cast', false, false);
  expect(spkDesktop.children.map((c) => c.action)).toEqual(['slider', 'open-integration']);

  // 4. Non-Cast device (alexa_media) -> no Cast button; Open Alexa Media Player navigates in-app
  const alexa = await inspectMediaPopup('media_player.echo_dot', 'playing', 'alexa_media', false, true);
  expect(alexa.children.map((c) => c.action)).toEqual(['slider', 'open-integration']);
  expect(alexa.children[1].text).toContain('Open Alexa Media Player');
  expect(alexa.locationChangedFired).toBe(true);
  expect(alexa.navPathAfterClick).toBe('/config/integrations/integration/alexa_media');

  expect(pageErrors).toEqual([]);
});

test('stabilization batch: Todo Completed alignment, Device Selectors desktop pane & Optional editor, Alarmo fixes, Cast idle dedup, Open Integration ripple stability', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.setViewportSize({ width: 1280, height: 800 });
  await waitHarnessReady(page);

  const res = await page.evaluate(async () => {
    // 1. Todo Completed alignment
    const todo = document.createElement('m3e-todo-card') as any;
    todo.setConfig({ type: 'custom:m3e-todo-card', entities: ['todo.shopping'] });
    todo.hass = {
      language: 'en',
      states: {
        'todo.shopping': {
          entity_id: 'todo.shopping',
          state: '1',
          attributes: { friendly_name: 'Shopping', supported_features: 15 },
        },
      },
      callWS: async (msg: any) => {
        if (msg?.type === 'todo/item/list') {
          return {
            items: [
              { uid: 'a1', summary: 'Buy organic milk', status: 'needs_action' },
              { uid: 'c1', summary: 'Long completed task title that should cleanly ellipsis without overflowing card edges', status: 'completed' },
            ],
          };
        }
        return {};
      },
      callService: async () => ({}),
    };
    todo.style.width = '360px';
    document.body.appendChild(todo);
    await todo.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    await todo.updateComplete;
    const compHeader = todo.shadowRoot?.querySelector('.completed-header-bar, .completed-header') as HTMLElement | null;
    const compBtn = (compHeader?.querySelector('button') ?? compHeader) as HTMLButtonElement | null;
    compBtn?.click();
    await todo.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const activeRow = todo.shadowRoot?.querySelector('.swipe-row:not(.is-completed-item)') as HTMLElement | null;
    const completedRow = todo.shadowRoot?.querySelector('.swipe-row.is-completed-item') as HTMLElement | null;
    const activeRect = activeRow?.getBoundingClientRect();
    const completedRect = completedRow?.getBoundingClientRect();
    const compHeaderRect = compHeader?.getBoundingClientRect();
    todo.remove();

    // 2. Device Selectors opt-in + desktop side-pane + Optional editor flags
    const devHass: any = {
      language: 'en',
      devices: { dev_lamp: { id: 'dev_lamp', name: 'Desk Lamp' } },
      entities: {
        'sensor.desk_temp': { entity_id: 'sensor.desk_temp', device_id: 'dev_lamp' },
        'select.desk_mode': { entity_id: 'select.desk_mode', device_id: 'dev_lamp' },
        'sensor.desk_batt': { entity_id: 'sensor.desk_batt', device_id: 'dev_lamp' },
      },
      states: {
        'sensor.desk_temp': { entity_id: 'sensor.desk_temp', state: '22.5', attributes: { friendly_name: 'Desk Temp', device_class: 'temperature', unit_of_measurement: '°C' } },
        'select.desk_mode': { entity_id: 'select.desk_mode', state: 'Eco', attributes: { friendly_name: 'Desk Lamp Mode', options: ['Eco', 'Normal', 'Boost'] } },
        'sensor.desk_batt': { entity_id: 'sensor.desk_batt', state: '85', attributes: { friendly_name: 'Desk Lamp Battery', device_class: 'battery', unit_of_measurement: '%' } },
        'binary_sensor.front_door': { entity_id: 'binary_sensor.front_door', state: 'off', attributes: { friendly_name: 'Front Door', device_class: 'door' } },
      },
      callService: async () => ({}),
      callWS: async () => ({}),
    };

    // Default: all Optional flags false -> no device selectors, no env chart, no sibling entities, compact desktop single column
    const cardDefault = document.createElement('m3e-status-card') as any;
    cardDefault.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.desk_temp' });
    cardDefault.hass = devHass;
    document.body.appendChild(cardDefault);
    await cardDefault.updateComplete;
    cardDefault.openPopup?.();
    await cardDefault.updateComplete;
    await new Promise((r) => setTimeout(r, 150));
    const hasDevSelectorsDefault = Boolean(cardDefault.shadowRoot?.querySelector('m3e-device-selectors'));
    const hasEnvChartDefault = Boolean(cardDefault.shadowRoot?.querySelector('m3e-history-chart'));
    const defaultSurfaceRect = (cardDefault.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null)?.getBoundingClientRect();
    cardDefault.remove();

    // Enabled: show_device_selectors + show_env_charts: true -> desktop 2-pane + side-pane on parent m3e-dialog (not inline)
    const cardAuto = document.createElement('m3e-status-card') as any;
    cardAuto.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'sensor.desk_temp',
      show_device_selectors: true,
      show_env_charts: true,
      show_battery_chart: true,
    });
    cardAuto.hass = devHass;
    document.body.appendChild(cardAuto);
    await cardAuto.updateComplete;
    cardAuto.openPopup?.();
    await cardAuto.updateComplete;
    await new Promise((r) => setTimeout(r, 150));
    const devSelEl = cardAuto.shadowRoot?.querySelector('m3e-device-selectors') as HTMLElement | null;
    const hasEnvChartEnabled = Boolean(cardAuto.shadowRoot?.querySelector('m3e-history-chart'));
    const twoPaneSurfaceRect = (cardAuto.shadowRoot?.querySelector('m3e-dialog')?.shadowRoot?.querySelector('.m3e-dialog-surface') as HTMLElement | null)?.getBoundingClientRect();
    const singleSel = devSelEl?.shadowRoot?.querySelector('m3e-single-selector') as HTMLElement | null;
    const triggerBtn = singleSel?.shadowRoot?.querySelector('button') as HTMLButtonElement | null;
    triggerBtn?.click();
    await cardAuto.updateComplete;
    await new Promise((r) => setTimeout(r, 150));
    const parentDialog = cardAuto.shadowRoot?.querySelector('m3e-dialog') as any;
    const sidePaneSubSheet = cardAuto.shadowRoot?.querySelector('m3e-sub-sheet[slot="side-pane"]') as any;
    const devSelOpenedInSidePane = Boolean(parentDialog?.hasSidePane && sidePaneSubSheet?.open);
    const devSelInlineDialogOpen = Boolean(devSelEl?.shadowRoot?.querySelector('m3e-dialog[open]'));
    cardAuto.remove();

    // show_history_bar default false on binary_sensor -> hidden
    const cardDoor = document.createElement('m3e-status-card') as any;
    cardDoor.setConfig({ type: 'custom:m3e-status-card', entity: 'binary_sensor.front_door' });
    cardDoor.hass = devHass;
    document.body.appendChild(cardDoor);
    await cardDoor.updateComplete;
    cardDoor.openPopup?.();
    await cardDoor.updateComplete;
    await new Promise((r) => setTimeout(r, 120));
    const hasTimelineWhenHidden = Boolean(cardDoor.shadowRoot?.querySelector('m3e-timeline-track'));
    cardDoor.remove();

    // Optional editor present right below Alert Mode in status-card-editor
    const StatusCls = customElements.get('m3e-status-card') as any;
    const statusEd = StatusCls?.getConfigElement ? await StatusCls.getConfigElement() : null;
    let optionalAfterAlert = false;
    if (statusEd) {
      statusEd.hass = devHass;
      statusEd.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.desk_temp' });
      document.body.appendChild(statusEd);
      await statusEd.updateComplete;
      const eds = Array.from(statusEd.shadowRoot?.querySelectorAll('m3e-alert-mode-editor, m3e-optional-settings-editor') ?? []);
      optionalAfterAlert =
        eds.length === 2 &&
        eds[0].tagName === 'M3E-ALERT-MODE-EDITOR' &&
        eds[1].tagName === 'M3E-OPTIONAL-SETTINGS-EDITOR';
      statusEd.remove();
    }

    // 3. Alarmo: clean arming headline (no "• Night", no raw underscore), zero ring clipping, no open toggle animation
    const alarmo = document.createElement('m3e-alarmo-popup') as any;
    alarmo.entityId = 'alarm_control_panel.alarmo';
    alarmo.hass = {
      language: 'en',
      services: { alarmo: { arm: {}, disarm: {} } },
      localize: (k: string) => (k.endsWith('.arming') ? 'Arming' : ''),
      states: {
        'alarm_control_panel.alarmo': {
          entity_id: 'alarm_control_panel.alarmo',
          state: 'arming',
          last_changed: new Date().toISOString(),
          attributes: {
            friendly_name: 'Alarmo',
            supported_features: 1 | 2 | 4 | 32,
            delay: 30,
            next_state: 'armed_night',
            open_sensors: null,
          },
        },
      },
      callWS: async () => null,
      callService: async () => ({}),
    };
    document.body.appendChild(alarmo);
    await alarmo.updateComplete;
    alarmo.open();
    await alarmo.updateComplete;
    const alarmoHeadline = alarmo.shadowRoot?.querySelector('.hero-headline')?.textContent?.trim() ?? '';
    const alarmoBodyHasNoAnim = Boolean(alarmo.shadowRoot?.querySelector('.alarmo-body.no-toggle-anim'));
    const modeBtnEl = alarmo.shadowRoot?.querySelector('.mode-btn') as HTMLElement | null;
    const modeBtnTransDur = modeBtnEl ? getComputedStyle(modeBtnEl).transitionDuration : '';
    const alarmoCirc = alarmo.shadowRoot?.querySelector('m3e-circular-progress') as HTMLElement | null;
    const cdSvg = (
      alarmoCirc?.shadowRoot?.querySelector('svg.circ-svg') ??
      alarmo.shadowRoot?.querySelector('.countdown-svg')
    ) as SVGSVGElement | null;
    const cdArc = (
      cdSvg?.querySelector('circle.active-arc') ??
      cdSvg?.querySelector('circle:last-of-type') ??
      alarmo.shadowRoot?.querySelector('.cd-arc')
    ) as SVGCircleElement | null;
    const vbParts = (cdSvg?.getAttribute('viewBox') ?? '0 0 0 0').split(/\s+/).map(Number);
    const vbSize = vbParts[2] || 0;
    const cdR = Number(cdArc?.getAttribute('r') ?? 0);
    const cdStroke = Number(cdArc?.getAttribute('stroke-width') ?? 0);
    alarmo.remove();

    // 4. Cast header deduplication (Spotify idle vs playing)
    const mp = document.createElement('m3e-media-popup') as any;
    mp.entityId = 'media_player.spotify';
    mp.playerIds = ['media_player.spotify', 'media_player.echo_dot'];
    mp.hass = {
      language: 'en',
      states: {
        'media_player.spotify': {
          entity_id: 'media_player.spotify',
          state: 'idle',
          attributes: { friendly_name: 'Spotify', app_name: 'Spotify', volume_level: 0.4, source_list: ['Echo Dot'] },
        },
        'media_player.echo_dot': {
          entity_id: 'media_player.echo_dot',
          state: 'idle',
          attributes: { friendly_name: 'Echo Dot', volume_level: 0.5 },
        },
      },
      callService: async () => ({}),
    };
    document.body.appendChild(mp);
    await mp.updateComplete;
    mp.open();
    await mp.updateComplete;
    mp._castSheetRendered = true;
    mp._castSheetOpen = true;
    await mp.updateComplete;
    const castIdleText = mp.shadowRoot?.querySelector('.cast-now-preview')?.textContent?.trim() ?? '';
    mp.hass = {
      ...mp.hass,
      states: {
        ...mp.hass.states,
        'media_player.spotify': {
          entity_id: 'media_player.spotify',
          state: 'playing',
          attributes: {
            friendly_name: 'Spotify',
            app_name: 'Spotify',
            media_title: 'Shahmaran',
            media_artist: 'Sevdaliza',
            volume_level: 0.4,
            source_list: ['Echo Dot'],
          },
        },
      },
    };
    await mp.updateComplete;
    const castPlayingTitle = mp.shadowRoot?.querySelector('.cast-mini-title')?.textContent?.trim() ?? '';
    const castPlayingArtist = mp.shadowRoot?.querySelector('.cast-mini-artist')?.textContent?.trim() ?? '';
    mp.remove();

    // 5. Open [Integration] ripple click height stability
    const mediaCard = document.createElement('m3e-status-card') as any;
    mediaCard.setConfig({ type: 'custom:m3e-status-card', entity: 'media_player.echo_dot', popup_type: 'media' });
    mediaCard.hass = {
      language: 'en',
      entities: {
        'media_player.echo_dot': { entity_id: 'media_player.echo_dot', platform: 'alexa_media' },
      },
      states: {
        'media_player.echo_dot': {
          entity_id: 'media_player.echo_dot',
          state: 'playing',
          attributes: { friendly_name: 'Echo Dot', volume_level: 0.4, supported_features: 256 },
        },
      },
      callService: async () => ({}),
    };
    document.body.appendChild(mediaCard);
    await mediaCard.updateComplete;
    mediaCard.openPopup?.();
    await mediaCard.updateComplete;
    await new Promise((r) => setTimeout(r, 200));
    const openIntBtn = mediaCard.shadowRoot?.querySelector('[data-media-action="open-integration"]') as HTMLElement | null;
    const hBefore = openIntBtn?.getBoundingClientRect().height ?? 0;
    if (openIntBtn) {
      const r = openIntBtn.getBoundingClientRect();
      openIntBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    }
    const hAfter = openIntBtn?.getBoundingClientRect().height ?? 0;
    const rippleEl = openIntBtn?.querySelector('.m3e-ripple') as HTMLElement | null;
    const ripplePos = rippleEl ? getComputedStyle(rippleEl).position : 'none';
    mediaCard.remove();

    return {
      activeRect: activeRect ? { left: activeRect.left, width: activeRect.width } : null,
      completedRect: completedRect ? { left: completedRect.left, width: completedRect.width } : null,
      compHeaderRect: compHeaderRect ? { left: compHeaderRect.left, width: compHeaderRect.width } : null,
      hasDevSelectorsDefault,
      hasEnvChartDefault,
      hasEnvChartEnabled,
      defaultSurfaceWidth: defaultSurfaceRect?.width ?? 0,
      twoPaneSurfaceWidth: twoPaneSurfaceRect?.width ?? 0,
      devSelOpenedInSidePane,
      devSelInlineDialogOpen,
      hasTimelineWhenHidden,
      optionalAfterAlert,
      alarmoHeadline,
      alarmoBodyHasNoAnim,
      modeBtnTransDur,
      vbSize,
      cdR,
      cdStroke,
      castIdleText,
      castPlayingTitle,
      castPlayingArtist,
      hBefore,
      hAfter,
      ripplePos,
    };
  });

  // 1. Todo Completed alignment
  expect(res.activeRect).not.toBeNull();
  expect(res.completedRect).not.toBeNull();
  expect(res.compHeaderRect).not.toBeNull();
  expect(Math.abs(res.activeRect!.left - res.completedRect!.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.activeRect!.width - res.completedRect!.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.activeRect!.left - res.compHeaderRect!.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(res.activeRect!.width - res.compHeaderRect!.width)).toBeLessThanOrEqual(1);

  // 2. Device Selectors & Optional (positive opt-in, default false)
  expect(res.hasDevSelectorsDefault).toBe(false);
  expect(res.hasEnvChartDefault).toBe(false);
  expect(res.hasEnvChartEnabled).toBe(true);
  expect(res.defaultSurfaceWidth).toBeLessThanOrEqual(480);
  expect(res.twoPaneSurfaceWidth).toBeGreaterThan(580);
  expect(res.devSelOpenedInSidePane).toBe(true);
  expect(res.devSelInlineDialogOpen).toBe(false);
  expect(res.hasTimelineWhenHidden).toBe(false);
  expect(res.optionalAfterAlert).toBe(true);

  // 3. Alarmo
  expect(res.alarmoHeadline).not.toContain('•');
  expect(res.alarmoHeadline).not.toContain('Night');
  expect(res.alarmoHeadline).not.toContain('_');
  expect(res.vbSize).toBeGreaterThanOrEqual(120);
  expect(res.cdR + res.cdStroke / 2).toBeLessThanOrEqual(res.vbSize / 2);
  expect(res.alarmoBodyHasNoAnim).toBe(true);
  expect(res.modeBtnTransDur).toBe('0s');

  // 4. Cast header dedup
  expect(res.castIdleText).not.toContain('Spotify');
  expect(res.castIdleText).toContain('Idle');
  expect(res.castPlayingTitle).toBe('Shahmaran');
  expect(res.castPlayingArtist).toBe('Sevdaliza');

  // 5. Open Integration ripple stability
  expect(res.hBefore).toBeGreaterThanOrEqual(60);
  expect(res.hAfter).toBeLessThanOrEqual(72);
  expect(Math.abs(res.hAfter - res.hBefore)).toBeLessThanOrEqual(2);
  expect(res.ripplePos).toBe('absolute');

  expect(pageErrors).toEqual([]);
});



