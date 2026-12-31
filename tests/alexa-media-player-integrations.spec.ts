import { test, expect } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import path from 'node:path';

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
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container: #1f1f24;
        --md-sys-color-surface-container-high: #29292f;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-error-container: #93000a;
        --md-sys-color-on-error-container: #ffdad6;
      }
      html, body {
        margin: 0;
        padding: 16px;
        background: #131316;
        color: #e3e2e6;
        font-family: system-ui, -apple-system, sans-serif;
      }
    </style>
  </head>
  <body>
    <div id="mount" style="max-width: 640px;"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        class HaIconStub extends HTMLElement {
          set icon(v) { this.setAttribute('icon', v || ''); }
          get icon() { return this.getAttribute('icon') || ''; }
        }
        customElements.define('ha-icon', HaIconStub);
      }
      import '/src/cards/m3e-timer-card.ts';
      import '/src/cards/m3e-alarm-card.ts';
      window.__AMP_READY__ = true;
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
        name: 'amp-sandbox',
        configureServer(server) {
          server.middlewares.use('/amp-sandbox.html', (_req, res) => {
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

test('m3e-timer-card: Alexa multi-timer delete_timer via <m3e-confirm-dialog>, feature detection & remainingTime guard (#3820, #3940)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto(`${baseUrl}/amp-sandbox.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __AMP_READY__?: boolean }).__AMP_READY__));

  const res = await page.evaluate(async () => {
    const calls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    const now = Date.now();
    const baseStates = {
      'media_player.echo_cucina': {
        entity_id: 'media_player.echo_cucina',
        state: 'standby',
        attributes: { friendly_name: 'Echo Cucina' },
      },
      'sensor.echo_cucina_next_timer': {
        entity_id: 'sensor.echo_cucina_next_timer',
        state: new Date(now + 180_000).toISOString(),
        attributes: {
          friendly_name: 'Echo Cucina Next Timer',
          sorted_active: JSON.stringify([
            [
              'timer-pasta',
              {
                status: 'ON',
                timerLabel: 'Pasta',
                originalDurationInMillis: 600_000,
                triggerTime: now + 300_000,
                remainingTime: false, // malformed boolean (#3940)
              },
            ],
            [
              'timer-tea',
              {
                status: 'PAUSED',
                timerLabel: 'Tè',
                originalDurationInMillis: 240_000,
                remainingTime: -5, // malformed negative (#3940)
              },
            ],
          ]),
        },
      },
    };
    const entities = {
      'sensor.echo_cucina_next_timer': { entity_id: 'sensor.echo_cucina_next_timer', device_id: 'dev_echo_1' },
      'media_player.echo_cucina': { entity_id: 'media_player.echo_cucina', device_id: 'dev_echo_1' },
    };

    // 1. With alexa_media.delete_timer available
    const card = document.createElement('m3e-timer-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({ type: 'custom:m3e-timer-card', entity: 'sensor.echo_cucina_next_timer', size: 'large' });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      entities,
      services: { alexa_media: { delete_timer: { fields: { entity_id: {}, timer_id: {} } } } },
      states: baseStates,
      callService: async (domain: string, service: string, data: Record<string, unknown>) => {
        calls.push({ domain, service, data });
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    // Verify zero false ringing and paused timer falls back to origDuration (4:00, not 0:00)
    const tiles = Array.from(card.shadowRoot!.querySelectorAll('.timer-root'));
    const ringingCount = tiles.filter((t) => t.classList.contains('is-ringing')).length;
    const pausedTimeText = tiles[1]?.querySelector('.time-value')?.textContent?.trim() ?? '';

    // Open popup on 2nd timer ('Tè' -> timer-tea) and click Delete timer -> opens <m3e-confirm-dialog>
    (tiles[1] as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 220));
    await card.updateComplete;
    const popupDeleteBtn = card.shadowRoot!.querySelector('.alexa-delete-btn') as HTMLButtonElement | null;
    const hasHaPlayPauseInAlexaPopup = Boolean(card.shadowRoot!.querySelector('.transport-row'));
    popupDeleteBtn?.click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 220));
    await card.updateComplete;

    const confirmDlg = card.shadowRoot!.querySelector('m3e-confirm-dialog') as HTMLElement & {
      open: boolean;
      shadowRoot: ShadowRoot;
    };
    const callsBeforeConfirm = calls.length;
    const confirmOpen = Boolean(confirmDlg?.open);
    const confirmBtn = confirmDlg.shadowRoot.querySelector('.confirm-btn') as HTMLButtonElement | null;
    confirmBtn?.click();
    await new Promise((r) => setTimeout(r, 100));

    // 2. Without alexa_media.delete_timer -> no delete button rendered
    const cardOld = document.createElement('m3e-timer-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    cardOld.setConfig({ type: 'custom:m3e-timer-card', entity: 'sensor.echo_cucina_next_timer', size: 'large' });
    cardOld.hass = {
      language: 'it',
      themes: { darkMode: true },
      entities,
      services: { alexa_media: {} },
      states: baseStates,
      callService: async () => {},
    };
    document.getElementById('mount')!.appendChild(cardOld);
    await cardOld.updateComplete;
    const oldHasDeleteIcon = Array.from(cardOld.shadowRoot!.querySelectorAll('ha-icon')).some(
      (i) => i.getAttribute('icon') === 'mdi:delete-outline',
    );

    return {
      ringingCount,
      pausedTimeText,
      hasHaPlayPauseInAlexaPopup,
      confirmOpen,
      callsBeforeConfirm,
      calls,
      oldHasDeleteIcon,
    };
  });

  expect(res.ringingCount).toBe(0);
  expect(res.pausedTimeText).toBe('4:00');
  expect(res.hasHaPlayPauseInAlexaPopup).toBe(false);
  expect(res.confirmOpen).toBe(true);
  expect(res.callsBeforeConfirm).toBe(0);
  expect(res.calls).toHaveLength(1);
  expect(res.calls[0]).toEqual({
    domain: 'alexa_media',
    service: 'delete_timer',
    data: { entity_id: 'media_player.echo_cucina', timer_id: 'timer-tea' },
  });
  expect(res.oldHasDeleteIcon).toBe(false);
});

test('m3e-alarm-card: per-alarm sound_id (#3917), disabled alarm edit + >5min guard (#3918), monthly block & error banner (#3942)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 760 });
  await page.goto(`${baseUrl}/amp-sandbox.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean((window as unknown as { __AMP_READY__?: boolean }).__AMP_READY__));

  const res = await page.evaluate(async () => {
    const calls: Array<{ domain: string; service: string; data: Record<string, unknown> }> = [];
    let failNextUpdate = false;

    const now = new Date();
    const soon = new Date(now.getTime() + 2 * 60 * 1000); // +2 min (invalid for disabled alarm)
    const later = new Date(now.getTime() + 20 * 60 * 1000); // +20 min (valid for disabled alarm)
    const pad = (n: number) => String(n).padStart(2, '0');
    const soonStr = `${pad(soon.getHours())}:${pad(soon.getMinutes())}:00.000`;

    const card = document.createElement('m3e-alarm-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _createHour: number;
      _createMinute: number;
    };
    card.setConfig({ type: 'custom:m3e-alarm-card', entity: 'sensor.echo_camera_next_alarm' });
    card.hass = {
      language: 'it',
      themes: { darkMode: true },
      entities: {
        'sensor.echo_camera_next_alarm': {
          entity_id: 'sensor.echo_camera_next_alarm',
          device_id: 'dev_cam',
          platform: 'alexa_media',
        },
        'media_player.echo_camera': {
          entity_id: 'media_player.echo_camera',
          device_id: 'dev_cam',
          platform: 'alexa_media',
        },
      },
      services: {
        alexa_media: {
          create_alarm: { fields: { entity_id: {}, time: {}, sound_id: {} } },
          update_alarm: { fields: { entity_id: {}, alarm_id: {}, time: {}, sound_id: {} } },
        },
      },
      states: {
        'media_player.echo_camera': {
          entity_id: 'media_player.echo_camera',
          state: 'standby',
          attributes: { friendly_name: 'Echo Camera' },
        },
        'select.echo_camera_alarm_sound': {
          entity_id: 'select.echo_camera_alarm_sound',
          state: 'Simple Alarm',
          attributes: {
            options: ['Simple Alarm', 'Adrift', 'Radio Deejay'],
            sound_ids: {
              'system_alerts_melodic_01': 'Simple Alarm',
              'system_alerts_melodic_02': 'Adrift',
              'MUSIC-abc-123': 'Radio Deejay',
            },
          },
        },
        'sensor.echo_camera_next_alarm': {
          entity_id: 'sensor.echo_camera_next_alarm',
          state: 'unavailable',
          attributes: {
            friendly_name: 'Echo Camera Next Alarm',
            sorted_all: JSON.stringify([
              ['alarm-off-1', { status: 'OFF', type: 'Alarm', originalTime: soonStr, recurringPattern: 'P1D' }],
              ['alarm-monthly-1', { status: 'ON', type: 'Alarm', originalTime: '08:00:00.000', recurringPattern: 'XXXX-XX-01' }],
            ]),
          },
        },
      },
      callService: async (domain: string, service: string, data: Record<string, unknown>) => {
        if (service === 'update_alarm' && failNextUpdate) {
          failNextUpdate = false;
          throw new Error('Refresh in progress (notifications_pending)');
        }
        calls.push({ domain, service, data });
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;

    // 1. Check monthly alarm (enabled -> sorted first) has NO Edit button
    const tiles = Array.from(card.shadowRoot!.querySelectorAll('.alarm-tile'));
    (tiles[0] as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    const monthlyHasEdit = Array.from(card.shadowRoot!.querySelectorAll('.detail-actions button')).some(
      (b) => b.textContent?.includes('Modifica'),
    );
    (card.shadowRoot!.querySelector('m3e-popup-header')?.shadowRoot?.querySelector('.m3e-ph-lead-btn') as HTMLElement)?.click();
    await new Promise((r) => setTimeout(r, 260));

    // 2. Open disabled alarm ('alarm-off-1') -> Edit button MUST be available
    (tiles[1] as HTMLElement).click();
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 80));
    const editBtn = Array.from(card.shadowRoot!.querySelectorAll('.detail-actions button')).find(
      (b) => b.textContent?.includes('Modifica'),
    ) as HTMLButtonElement | undefined;
    const disabledHasEdit = Boolean(editBtn);
    editBtn?.click();
    await card.updateComplete;

    // With time = +2 min -> warning visible & Save button disabled
    const warningAt2Min = Boolean(card.shadowRoot!.querySelector('.alarm-form-warning'));
    const saveBtnAt2Min = card.shadowRoot!.querySelector('.m3-pill-btn.is-primary') as HTMLButtonElement;
    const saveDisabledAt2Min = saveBtnAt2Min.disabled;

    // Move time to +20 min -> warning clears & Save enabled
    card._createHour = later.getHours();
    card._createMinute = later.getMinutes();
    await card.updateComplete;
    const warningAt20Min = Boolean(card.shadowRoot!.querySelector('.alarm-form-warning'));
    const saveDisabledAt20Min = (card.shadowRoot!.querySelector('.m3-pill-btn.is-primary') as HTMLButtonElement).disabled;

    // Open sound picker and pick 'MUSIC-abc-123' (Radio Deejay) -> NO global select.select_option call!
    (card.shadowRoot!.querySelector('.amp-sound-picker') as HTMLButtonElement).click();
    await card.updateComplete;
    const optSel = card.shadowRoot!.querySelector('m3e-option-selector') as HTMLElement;
    optSel.dispatchEvent(new CustomEvent('m3e-select', { detail: { value: 'MUSIC-abc-123' }, bubbles: true, composed: true }));
    await card.updateComplete;

    // Trigger simulated error on update_alarm (#3942) -> error banner shown, button not stuck disabled
    failNextUpdate = true;
    (card.shadowRoot!.querySelector('.m3-pill-btn.is-primary') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 80));
    await card.updateComplete;
    const errorBannerText = card.shadowRoot!.querySelector('.alarm-form-error')?.textContent?.trim() ?? '';
    const saveStillEnabledAfterError = !(card.shadowRoot!.querySelector('.m3-pill-btn.is-primary') as HTMLButtonElement).disabled;

    // Retry save -> succeeds with sound_id in payload!
    (card.shadowRoot!.querySelector('.m3-pill-btn.is-primary') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 120));

    return {
      monthlyHasEdit,
      disabledHasEdit,
      warningAt2Min,
      saveDisabledAt2Min,
      warningAt20Min,
      saveDisabledAt20Min,
      errorBannerText,
      saveStillEnabledAfterError,
      calls,
    };
  });

  expect(res.monthlyHasEdit).toBe(false);
  expect(res.disabledHasEdit).toBe(true);
  expect(res.warningAt2Min).toBe(true);
  expect(res.saveDisabledAt2Min).toBe(true);
  expect(res.warningAt20Min).toBe(false);
  expect(res.saveDisabledAt20Min).toBe(false);
  expect(res.errorBannerText).toContain('notifications_pending');
  expect(res.saveStillEnabledAfterError).toBe(true);
  expect(res.calls).toHaveLength(1);
  expect(res.calls[0].domain).toBe('alexa_media');
  expect(res.calls[0].service).toBe('update_alarm');
  expect(res.calls[0].data.alarm_id).toBe('alarm-off-1');
  expect(res.calls[0].data.sound_id).toBe('MUSIC-abc-123');
});
