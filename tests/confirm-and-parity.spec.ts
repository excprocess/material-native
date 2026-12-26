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
        --md-sys-color-error: #ffb4ab;
        --md-sys-color-on-error: #690005;
        --md-sys-color-surface: #131316;
        --md-sys-color-surface-container-highest: #34343c;
        --md-sys-color-on-surface: #e3e2e6;
        --md-sys-color-on-surface-variant: #c4c6d0;
      }
      html, body { margin: 0; padding: 16px; background: #131316; color: #e3e2e6; font-family: system-ui, sans-serif; }
    </style>
  </head>
  <body>
    <div id="mount"></div>
    <script type="module">
      if (!customElements.get('ha-icon')) {
        class HaIconStub extends HTMLElement {
          set icon(v) { this._icon = v; this.setAttribute('icon', v || ''); }
          get icon() { return this._icon || ''; }
        }
        customElements.define('ha-icon', HaIconStub);
      }
      if (!customElements.get('ha-expansion-panel')) {
        class HaExpansionPanelStub extends HTMLElement {}
        customElements.define('ha-expansion-panel', HaExpansionPanelStub);
      }
      if (!customElements.get('ha-form')) {
        class HaFormStub extends HTMLElement {
          set schema(v) { this._schema = v; }
          get schema() { return this._schema || []; }
          set data(v) { this._data = v; }
          get data() { return this._data || {}; }
          set computeLabel(fn) { this._computeLabel = fn; }
          get computeLabel() { return this._computeLabel; }
        }
        customElements.define('ha-form', HaFormStub);
      }
      import '/src/components/m3e-confirm-dialog.ts';
      import '/src/components/m3e-alarmo-popup.ts';
      import '/src/cards/m3e-toggle-card.ts';
      import '/src/cards/m3e-status-card.ts';
      import '/src/editors/m3e-toggle-card-editor.ts';
      import '/src/editors/m3e-optional-settings-editor.ts';
      import '/src/utils/confirm-action.ts';
      window.__CONFIRM_READY__ = true;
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
        name: 'confirm-sandbox',
        configureServer(server) {
          server.middlewares.use('/confirm-sandbox.html', (_req, res) => {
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

test('Confirm dialog primitive, anti-accidental tap confirmation (all modes), and Optional parity', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${baseUrl}/confirm-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __CONFIRM_READY__?: boolean }).__CONFIRM_READY__));

  const res = await page.evaluate(async () => {
    const mount = document.getElementById('mount')!;

    // 1. Standalone <m3e-confirm-dialog> geometry & cancel/confirm events
    const cd = document.createElement('m3e-confirm-dialog') as HTMLElement & {
      hass: unknown;
      open: boolean;
      headerTitle: string;
      title: string;
      message: string;
      tone: string;
      updateComplete: Promise<boolean>;
    };
    cd.hass = { language: 'it' };
    cd.headerTitle = 'Conferma';
    cd.title = 'Spegnere Server Homelab?';
    cd.message = 'Tutti i container verranno arrestati.';
    cd.tone = 'destructive';
    cd.open = true;
    let cancelled = false;
    cd.addEventListener('m3e-cancel', () => {
      cancelled = true;
      cd.open = false;
    });
    mount.appendChild(cd);
    await cd.updateComplete;
    await new Promise((r) => setTimeout(r, 80));

    const innerDlg = cd.shadowRoot!.querySelector('m3e-dialog') as HTMLElement;
    const surface = innerDlg.shadowRoot!.querySelector('.m3e-dialog-surface') as HTMLElement;
    const primaryBtn = cd.shadowRoot!.querySelector('.confirm-btn.is-primary') as HTMLButtonElement;
    const secondaryBtn = cd.shadowRoot!.querySelector('.confirm-btn.is-secondary') as HTMLButtonElement;
    const surfW = surface.getBoundingClientRect().width;
    const btnW = primaryBtn.getBoundingClientRect().width;
    secondaryBtn.click();
    await cd.updateComplete;
    await new Promise((r) => setTimeout(r, 240));
    cd.remove();

    // 2. Alarmo popup uses <m3e-confirm-dialog> when code_arm_required is false
    const alarmo = document.createElement('m3e-alarmo-popup') as HTMLElement & {
      hass: unknown;
      entityId: string;
      open: () => void;
      close: () => void;
      updateComplete: Promise<boolean>;
    };
    alarmo.hass = {
      language: 'it',
      services: { alarmo: { arm: {}, disarm: {} } },
      states: {
        'alarm_control_panel.casa': {
          entity_id: 'alarm_control_panel.casa',
          state: 'disarmed',
          attributes: { friendly_name: 'Casa', code_arm_required: false, supported_features: 15 },
        },
      },
      callService: async () => ({}),
    };
    alarmo.entityId = 'alarm_control_panel.casa';
    mount.appendChild(alarmo);
    await alarmo.updateComplete;
    alarmo.open();
    await alarmo.updateComplete;
    await new Promise((r) => setTimeout(r, 60));
    const modeBtn = alarmo.shadowRoot!.querySelector('.mode-btn') as HTMLButtonElement | null;
    modeBtn?.click();
    await alarmo.updateComplete;
    const alarmoConfirmDlg = alarmo.shadowRoot!.querySelector('m3e-confirm-dialog') as HTMLElement & {
      open: boolean;
    };
    const alarmoUsesConfirmDialog = Boolean(alarmoConfirmDlg?.open);
    alarmo.close();
    alarmo.remove();

    // 3. m3e-toggle-card confirm_toggle modes: never, turn_off, turn_on, always
    const calls: Array<{ domain: string; service: string }> = [];
    const makeHass = (state: string) => ({
      language: 'it',
      locale: { language: 'it' },
      entities: { 'switch.server': { device_id: null } },
      states: {
        'switch.server': {
          entity_id: 'switch.server',
          state,
          attributes: { friendly_name: 'Server Homelab' },
        },
      },
      callService: (domain: string, service: string) => {
        calls.push({ domain, service });
        return Promise.resolve();
      },
    });

    const toggleCard = document.createElement('m3e-toggle-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
      _toggle: () => void;
    };
    mount.appendChild(toggleCard);

    // 3a. mode: 'never' -> immediate service call
    toggleCard.setConfig({
      type: 'custom:m3e-toggle-card',
      entity: 'switch.server',
      confirm_toggle: { mode: 'never' },
    });
    toggleCard.hass = makeHass('on');
    await toggleCard.updateComplete;
    toggleCard._toggle();
    const callsAfterNever = calls.length;

    // 3b. mode: 'turn_off' while OFF -> immediate turn_on without dialog
    calls.length = 0;
    toggleCard.setConfig({
      type: 'custom:m3e-toggle-card',
      entity: 'switch.server',
      confirm_toggle: { mode: 'turn_off' },
    });
    toggleCard.hass = makeHass('off');
    await toggleCard.updateComplete;
    toggleCard._toggle();
    const callsTurnOffWhenOff = calls.length;

    // 3c. mode: 'turn_off' while ON -> opens <m3e-confirm-dialog>, Cancel = 0 calls, Confirm = turn_off
    calls.length = 0;
    toggleCard.hass = makeHass('on');
    await toggleCard.updateComplete;
    toggleCard._toggle();
    await toggleCard.updateComplete;
    const tDlg = toggleCard.shadowRoot!.querySelector('m3e-confirm-dialog') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<boolean>;
    };
    const openedOnTurnOff = Boolean(tDlg?.open);
    const callsBeforeChoice = calls.length;
    await tDlg.updateComplete;
    (tDlg.shadowRoot!.querySelector('.confirm-btn.is-secondary') as HTMLButtonElement).click();
    await toggleCard.updateComplete;
    const callsAfterCancel = calls.length;

    // Re-trigger and click Confirm
    toggleCard._toggle();
    await toggleCard.updateComplete;
    await tDlg.updateComplete;
    (tDlg.shadowRoot!.querySelector('.confirm-btn.is-primary') as HTMLButtonElement).click();
    await toggleCard.updateComplete;
    const callsAfterConfirm = calls.map((c) => `${c.domain}.${c.service}`);

    // 3d. mode: 'turn_on' while OFF -> opens dialog
    calls.length = 0;
    toggleCard.setConfig({
      type: 'custom:m3e-toggle-card',
      entity: 'switch.server',
      confirm_toggle: { mode: 'turn_on' },
    });
    toggleCard.hass = makeHass('off');
    await toggleCard.updateComplete;
    toggleCard._toggle();
    await toggleCard.updateComplete;
    const openedOnTurnOn = Boolean(tDlg?.open);
    toggleCard.remove();

    // 4. <m3e-confirm-action-editor> collapsed by default, expands on enable
    const cEditor = document.createElement('m3e-confirm-action-editor') as HTMLElement & {
      hass: unknown;
      updateComplete: Promise<boolean>;
    };
    cEditor.hass = makeHass('on');
    mount.appendChild(cEditor);
    await cEditor.updateComplete;
    const collapsible = cEditor.shadowRoot!.querySelector('.m3e-collapsible') as HTMLElement;
    const collapsedAtRest = !collapsible.classList.contains('is-open');
    const cb = cEditor.shadowRoot!.querySelector('input[type="checkbox"]') as HTMLInputElement;
    cb.click();
    await cEditor.updateComplete;
    const expandedAfterEnable = collapsible.classList.contains('is-open');
    cEditor.remove();

    // 5. <m3e-optional-settings-editor> hides completely when standalone entity has no compatible capabilities
    const optSolo = document.createElement('m3e-optional-settings-editor') as HTMLElement & {
      hass: unknown;
      entityId: string;
      options: string[];
      updateComplete: Promise<boolean>;
    };
    optSolo.hass = makeHass('on');
    optSolo.entityId = 'switch.server';
    optSolo.options = ['show_device_selectors', 'show_device_entities'];
    mount.appendChild(optSolo);
    await optSolo.updateComplete;
    const soloOptHidden = !optSolo.shadowRoot!.querySelector('ha-expansion-panel');
    optSolo.remove();

    return {
      surfW,
      btnW,
      cancelled,
      alarmoUsesConfirmDialog,
      callsAfterNever,
      callsTurnOffWhenOff,
      openedOnTurnOff,
      callsBeforeChoice,
      callsAfterCancel,
      callsAfterConfirm,
      openedOnTurnOn,
      collapsedAtRest,
      expandedAfterEnable,
      soloOptHidden,
    };
  });

  expect(res.btnW).toBeGreaterThanOrEqual(res.surfW - 48);
  expect(res.cancelled).toBe(true);
  expect(res.alarmoUsesConfirmDialog).toBe(true);
  expect(res.callsAfterNever).toBe(1);
  expect(res.callsTurnOffWhenOff).toBe(1);
  expect(res.openedOnTurnOff).toBe(true);
  expect(res.callsBeforeChoice).toBe(0);
  expect(res.callsAfterCancel).toBe(0);
  expect(res.callsAfterConfirm).toEqual(['switch.turn_off']);
  expect(res.openedOnTurnOn).toBe(true);
  expect(res.collapsedAtRest).toBe(true);
  expect(res.expandedAfterEnable).toBe(true);
  expect(res.soloOptHidden).toBe(true);
  expect(errors).toEqual([]);
});
