import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { m3eSelectorStyles } from '../styles/m3e-primitives';
import type { HassEntity, HomeAssistant } from '../types/home-assistant';
import './m3e-single-selector';
import './m3e-sub-sheet';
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

  @state() private _sheetOpen = false;
  @state() private _activeEntityId: string | null = null;

  private _openSheet(eid: string): void {
    this._activeEntityId = eid;
    this._sheetOpen = true;
  }

  private _closeSheet(): void {
    this._sheetOpen = false;
  }

  protected override render() {
    const items = getDeviceSelectEntities(this.hass, this.entityId, this.excludeIds);
    if (items.length === 0) return nothing;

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
              @m3e-open=${() => this._openSheet(items[0].entityId)}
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
                    @m3e-open=${() => this._openSheet(item.entityId)}
                  ></m3e-single-selector>
                `,
              )}
            </div>
          `}

      <m3e-sub-sheet
        .open=${this._sheetOpen && Boolean(active)}
        .title=${active?.label ?? ''}
        bodyMode="list"
        @m3e-close=${() => this._closeSheet()}
        @m3e-sub-closed=${() => {
          this._sheetOpen = false;
          this._activeEntityId = null;
        }}
      >
        ${active
          ? html`
              <m3e-option-selector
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
      </m3e-sub-sheet>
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
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-device-selectors': M3EDeviceSelectors;
  }
}
