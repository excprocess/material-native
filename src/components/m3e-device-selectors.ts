import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3eSelectorStyles } from '../styles/m3e-primitives';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import './m3e-single-selector';
import './m3e-dialog';
import './m3e-popup-header';
import './m3e-option-selector';

export interface DeviceSelectEntry {
  entityId: string;
  label: string;
  current: string;
  options: string[];
}

function cleanDeviceLabel(rawName: string, deviceName: string): string {
  const trimmed = rawName.trim();
  const dev = deviceName.trim();
  if (!dev || !trimmed) return trimmed;
  const lower = trimmed.toLowerCase();
  const devLower = dev.toLowerCase();
  if (lower.startsWith(devLower)) {
    const rest = trimmed.slice(dev.length).replace(/^[\s\-_:·]+/, '').trim();
    if (rest) return rest;
  }
  return trimmed;
}

/**
 * Discovers non-diagnostic, enabled, visible `select.*` entities belonging
 * to the same Home Assistant device as `entityId`.
 */
export function getDeviceSelectEntities(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  excludeIds?: Iterable<string>,
): DeviceSelectEntry[] {
  if (!hass || !entityId) return [];
  const entities = hass.entities;
  if (!entities) return [];
  const sourceEntry = entities[entityId];
  const deviceId = sourceEntry?.device_id;
  if (!deviceId) return [];

  const excludeSet = new Set<string>(excludeIds ?? []);
  excludeSet.add(entityId);

  const deviceObj = hass.devices?.[deviceId];
  const deviceName = String(deviceObj?.name_by_user || deviceObj?.name || '').trim();

  const results: DeviceSelectEntry[] = [];
  for (const [eid, reg] of Object.entries(entities)) {
    if (!eid.startsWith('select.')) continue;
    if (excludeSet.has(eid)) continue;
    if (reg.device_id !== deviceId) continue;
    if (reg.disabled_by) continue;
    if (reg.hidden_by) continue;
    if (reg.entity_category === 'diagnostic') continue;

    const stateObj: HassEntity | undefined = hass.states?.[eid];
    if (!stateObj) continue;

    const rawOptions = stateObj.attributes?.options;
    const options = Array.isArray(rawOptions) ? rawOptions.map(String) : [];
    const friendly = String(stateObj.attributes?.friendly_name || eid);
    const label = cleanDeviceLabel(friendly, deviceName) || friendly;
    const rawState = stateObj.state;
    const current =
      rawState && rawState !== 'unknown' && rawState !== 'unavailable' ? String(rawState) : '—';

    results.push({ entityId: eid, label, current, options });
  }

  results.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
  return results;
}

@customElement('m3e-device-selectors')
export class M3EDeviceSelectors extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @property({ type: String }) public entityId?: string;
  @property({ attribute: false }) public excludeIds?: string[];
  @property({ type: Boolean }) public showEmptyState = false;

  @state() private _sheetOpen = false;
  @state() private _activeEntityId: string | null = null;

  private _openSheet(item: DeviceSelectEntry): void {
    const req = {
      title: item.label,
      options: item.options,
      current: item.current === '—' ? '' : item.current,
      entityId: item.entityId,
      onSelect: (value: string) => {
        if (value && this.hass) {
          void this.hass.callService('select', 'select_option', {
            entity_id: item.entityId,
            option: value,
          });
        }
      },
    };
    const ev = new CustomEvent('m3e-open-selector', {
      detail: req,
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    this.dispatchEvent(ev);
    if (ev.defaultPrevented) {
      return;
    }
    this._activeEntityId = item.entityId;
    this._sheetOpen = true;
  }

  private _closeSheet(): void {
    this._sheetOpen = false;
  }

  protected override render() {
    const items = getDeviceSelectEntities(this.hass, this.entityId, this.excludeIds);
    if (items.length === 0) {
      if (!this.showEmptyState) return nothing;
      const isIt = String(this.hass?.language ?? 'it').toLowerCase().startsWith('it');
      return html`
        <div class="m3e-devsel-empty">
          <ha-icon icon="mdi:tune-variant"></ha-icon>
          <span>${isIt ? 'Nessun selettore disponibile per questo dispositivo.' : 'No device selectors available for this device.'}</span>
        </div>
      `;
    }

    const active = this._activeEntityId
      ? items.find((item) => item.entityId === this._activeEntityId)
      : undefined;

    return html`
      ${items.length === 1
        ? html`
            <m3e-single-selector
              .label=${items[0].label}
              .value=${items[0].current}
              ?disabled=${items[0].options.length === 0}
              @m3e-open=${() => this._openSheet(items[0])}
            ></m3e-single-selector>
          `
        : html`
            <div class="m3e-selector-grid">
              ${items.map(
                (item) => html`
                  <m3e-single-selector
                    .label=${item.label}
                    .value=${item.current}
                    ?disabled=${item.options.length === 0}
                    @m3e-open=${() => this._openSheet(item)}
                  ></m3e-single-selector>
                `,
              )}
            </div>
          `}

      <m3e-dialog
        .open=${this._sheetOpen && Boolean(active)}
        archetype="single"
        mobile-mode="sheet"
        .draggable=${true}
        @m3e-close=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._closeSheet();
        }}
        @m3e-closed=${(e: Event) => {
          if (e.target !== e.currentTarget) return;
          this._sheetOpen = false;
          this._activeEntityId = null;
        }}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .fullscreen=${false}
          .defaultTitle=${active?.label ?? ''}
          @m3e-close=${() => this._closeSheet()}
        ></m3e-popup-header>
        ${active
          ? html`
              <m3e-option-selector
                slot="primary"
                .headless=${true}
                .showHandle=${false}
                .options=${active.options.map((opt) => ({ value: opt, label: opt }))}
                .value=${active.current === '—' ? '' : active.current}
                @m3e-select=${(e: CustomEvent<{ value: string }>) => {
                  const value = e.detail?.value;
                  if (value && this.hass) {
                    void this.hass.callService('select', 'select_option', {
                      entity_id: active.entityId,
                      option: value,
                    });
                  }
                  this._closeSheet();
                }}
              ></m3e-option-selector>
            `
          : nothing}
      </m3e-dialog>
    `;
  }

  static override styles = [
    m3eBaseStyles,
    m3eSelectorStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }
      :host:empty {
        display: none;
      }
      .m3e-devsel-empty {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 28px 16px;
        text-align: center;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-size: 14px;
      }
      .m3e-devsel-empty ha-icon {
        --mdc-icon-size: 28px;
        opacity: 0.7;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-device-selectors': M3EDeviceSelectors;
  }
}
