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
      import '/src/cards/m3e-status-card.ts';
      import '/src/editors/m3e-status-card-editor.ts';
      import '/src/editors/m3e-optional-settings-editor.ts';
      import {
        computeOptionalCapabilities,
        normalizeCardStyle,
        supportsBinaryOnOffIcons,
      } from '/src/utils/status-popup-shared.ts';
      window.__helpers = { computeOptionalCapabilities, normalizeCardStyle, supportsBinaryOnOffIcons };
      window.__EDITOR_READY__ = true;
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
        name: 'editor-sandbox',
        configureServer(server) {
          server.middlewares.use('/editor-sandbox.html', (_req, res) => {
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

test('Status Card Editor: clean labels, unified design, template subtitle, conditional binary icons, capability-driven Optional (IT)', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(`${baseUrl}/editor-sandbox.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean((window as unknown as { __EDITOR_READY__?: boolean }).__EDITOR_READY__));

  const res = await page.evaluate(async () => {
    const hassTempDevice = {
      language: 'it',
      locale: { language: 'it' },
      entities: {
        'sensor.temperatura': { device_id: 'dev-1' },
        'sensor.illuminanza': { device_id: 'dev-1' },
        'sensor.batteria': { device_id: 'dev-1' },
        'switch.luce': { device_id: 'dev-2' },
        'select.modalita': { device_id: 'dev-3' },
        'sensor.solo_numero': { device_id: null },
      },
      states: {
        'sensor.temperatura': {
          entity_id: 'sensor.temperatura',
          state: '21.4',
          attributes: { friendly_name: 'Temperatura', device_class: 'temperature', unit_of_measurement: '°C' },
        },
        'sensor.illuminanza': {
          entity_id: 'sensor.illuminanza',
          state: '120',
          attributes: { friendly_name: 'Illuminanza', device_class: 'illuminance', unit_of_measurement: 'lx' },
        },
        'sensor.batteria': {
          entity_id: 'sensor.batteria',
          state: '87',
          attributes: { friendly_name: 'Batteria', device_class: 'battery', unit_of_measurement: '%' },
        },
        'switch.luce': {
          entity_id: 'switch.luce',
          state: 'on',
          attributes: { friendly_name: 'Luce' },
        },
        'select.modalita': {
          entity_id: 'select.modalita',
          state: 'Eco',
          attributes: { friendly_name: 'Modalità', options: ['Eco', 'Turbo'] },
        },
        'sensor.solo_numero': {
          entity_id: 'sensor.solo_numero',
          state: '42',
          attributes: { friendly_name: 'Conteggio', unit_of_measurement: 'W' },
        },
      },
    };

    const flattenSchemaNames = (schema: Array<{ name?: string; schema?: unknown[] }>): string[] => {
      const out: string[] = [];
      for (const item of schema) {
        if (item.name) out.push(item.name);
        if (Array.isArray(item.schema)) {
          out.push(...flattenSchemaNames(item.schema as Array<{ name?: string; schema?: unknown[] }>));
        }
      }
      return out;
    };

    const editor = document.createElement('m3e-status-card-editor') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    editor.hass = hassTempDevice;
    editor.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'sensor.temperatura',
      card_style: 'morph',
    });
    document.getElementById('mount')!.appendChild(editor);
    await editor.updateComplete;

    const forms = Array.from(editor.shadowRoot!.querySelectorAll('ha-form')) as Array<
      HTMLElement & {
        schema: Array<{ type?: string; name?: string; title?: string; selector?: Record<string, unknown>; schema?: unknown[] }>;
        data: Record<string, unknown>;
        computeLabel: (s: { name: string }) => string;
      }
    >;
    const contentForm = forms[1];
    const contentSchema = contentForm.schema;
    const contentNames = flattenSchemaNames(contentSchema);

    // 1. Check labels have no superfluous (...) and toggles are not in a 2-col grid
    const checkedLabels = [
      'card_style',
      'use_entity_icon',
      'show_entity_picture',
      'icon',
      'icon_active',
      'icon_inactive',
    ].map((name) => contentForm.computeLabel({ name }));
    const anyParenthetical = checkedLabels.some((lbl) => /\([^)]+\)/.test(lbl));
    const hasSquishedBooleanGrid = contentSchema.some(
      (item) =>
        item.type === 'grid' &&
        Array.isArray(item.schema) &&
        (item.schema as Array<{ name?: string }>).some((c) => c.name === 'use_entity_icon'),
    );

    // 2. Unified card_style: no 'morph', legacy 'morph' normalized to 'default'
    const styleField = contentSchema.find((s) => s.name === 'card_style') as {
      selector?: { select?: { options?: Array<{ value: string; label: string }> } };
    };
    const styleValues = (styleField?.selector?.select?.options ?? []).map((o) => o.value);
    const normalizedFormStyle = contentForm.data.card_style;

    // 3. Template subtitle present, legacy subtitle fields & duplicate Timeline Track removed
    const hasSubtitleTextarea = Boolean(editor.shadowRoot!.querySelector('#m3e-subtitle-tpl'));
    const hasLegacySubtitleFields = contentNames.some((n) =>
      ['subtitle_entity', 'subtitle_attribute', 'subtitle_prefix', 'subtitle_suffix'].includes(n),
    );
    const hasDuplicateTimelineInContent = contentNames.includes('timeline_hours');

    // 4. Conditional icons on sensor.temperatura (non-binary) -> single 'icon', no 'icon_active'/'icon_inactive'
    const tempHasSingleIcon = contentNames.includes('icon');
    const tempHasBinaryIcons = contentNames.includes('icon_active') || contentNames.includes('icon_inactive');

    // 5. Optional capabilities on sensor.temperatura (device with illuminance + battery, no select/number)
    const optEditor = editor.shadowRoot!.querySelector('m3e-optional-settings-editor') as HTMLElement & {
      options: string[];
      updateComplete: Promise<boolean>;
    };
    await optEditor?.updateComplete;
    const optKeys = optEditor?.options ?? [];
    const optForm = optEditor?.shadowRoot?.querySelector('ha-form') as HTMLElement & {
      computeLabel: (s: { name: string }) => string;
    };
    const optLabelsIt = optKeys.map((k) => optForm.computeLabel({ name: k }));

    // Switch to binary entity switch.luce -> must show icon_active & icon_inactive
    editor.setConfig({ type: 'custom:m3e-status-card', entity: 'switch.luce' });
    await editor.updateComplete;
    const switchForms = Array.from(editor.shadowRoot!.querySelectorAll('ha-form')) as Array<
      HTMLElement & { schema: Array<{ name?: string; schema?: unknown[] }> }
    >;
    const switchNames = flattenSchemaNames(switchForms[1].schema);
    const switchHasBinaryIcons =
      switchNames.includes('icon_active') && switchNames.includes('icon_inactive');

    // Switch to standalone numeric sensor -> Optional accordion completely hidden
    editor.setConfig({ type: 'custom:m3e-status-card', entity: 'sensor.solo_numero' });
    await editor.updateComplete;
    const soloHasOptional = Boolean(editor.shadowRoot!.querySelector('m3e-optional-settings-editor'));

    editor.remove();

    // 6. Runtime subtitle_template via M3eTemplateSubscription + clean unsubscribe + legacy card_style: 'morph'
    let unsubCalled = false;
    let templateCallback: ((msg: { result: string }) => void) | null = null;
    const card = document.createElement('m3e-status-card') as HTMLElement & {
      hass: unknown;
      setConfig: (c: unknown) => void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({
      type: 'custom:m3e-status-card',
      entity: 'sensor.temperatura',
      card_style: 'morph',
      subtitle_template: "{{ states('sensor.temperatura') }}°C • OK",
    });
    card.hass = {
      ...hassTempDevice,
      connection: {
        subscribeMessage: (cb: (msg: { result: string }) => void) => {
          templateCallback = cb;
          cb({ result: '21.4°C • OK' });
          return Promise.resolve(() => {
            unsubCalled = true;
          });
        },
      },
    };
    document.getElementById('mount')!.appendChild(card);
    await card.updateComplete;
    await new Promise((r) => setTimeout(r, 40));

    const tileHasDefaultStyle = Boolean(card.shadowRoot!.querySelector('.status-tile.style-default'));
    const liveSubtitle1 = card.shadowRoot!.querySelector('.tile-subtitle')?.textContent?.trim() || '';
    templateCallback?.({ result: '22.0°C • LIVE' });
    await card.updateComplete;
    const liveSubtitle2 = card.shadowRoot!.querySelector('.tile-subtitle')?.textContent?.trim() || '';
    card.remove();
    await new Promise((r) => setTimeout(r, 20));

    return {
      anyParenthetical,
      hasSquishedBooleanGrid,
      styleValues,
      normalizedFormStyle,
      hasSubtitleTextarea,
      hasLegacySubtitleFields,
      hasDuplicateTimelineInContent,
      tempHasSingleIcon,
      tempHasBinaryIcons,
      optKeys,
      optLabelsIt,
      switchHasBinaryIcons,
      soloHasOptional,
      tileHasDefaultStyle,
      liveSubtitle1,
      liveSubtitle2,
      unsubCalled,
    };
  });

  expect(res.anyParenthetical).toBe(false);
  expect(res.hasSquishedBooleanGrid).toBe(false);
  expect(res.styleValues).not.toContain('morph');
  expect(res.styleValues).toContain('default');
  expect(res.normalizedFormStyle).toBe('default');
  expect(res.hasSubtitleTextarea).toBe(true);
  expect(res.hasLegacySubtitleFields).toBe(false);
  expect(res.hasDuplicateTimelineInContent).toBe(false);
  expect(res.tempHasSingleIcon).toBe(true);
  expect(res.tempHasBinaryIcons).toBe(false);
  expect(res.optKeys).toEqual(['show_device_entities', 'show_env_charts', 'show_battery_chart']);
  expect(res.optLabelsIt).toEqual([
    'Entità del dispositivo',
    'Grafici Temp / Umidità / Suolo',
    'Sezione batteria',
  ]);
  expect(res.switchHasBinaryIcons).toBe(true);
  expect(res.soloHasOptional).toBe(false);
  expect(res.tileHasDefaultStyle).toBe(true);
  expect(res.liveSubtitle1).toBe('21.4°C • OK');
  expect(res.liveSubtitle2).toBe('22.0°C • LIVE');
  expect(res.unsubCalled).toBe(true);
  expect(errors).toEqual([]);
});
