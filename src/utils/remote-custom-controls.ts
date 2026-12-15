import { css, html, nothing, TemplateResult } from 'lit';
import { triggerHaptic } from './haptics';
import type {
  HomeAssistant,
  M3ERemoteButtonsConfig,
  M3ERemoteCustomControl,
} from '../types/home-assistant';
import {
  executeCustomRemoteAction,
  findSiblingEntityId,
  isCustomRemoteItemActive,
} from './remote-commands';
import { onM3EGhSegPointerDown, pulseM3EGhSeg } from './m3e-press';

export interface RemoteSelectorRequest {
  title: string;
  options: string[];
  current: string;
  onSelect: (option: string) => void;
}

const CHEVRON_DOWN_SVG = html`
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41Z" />
  </svg>
`;

function dedupStrings(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.map((v) => String(v ?? '').trim()).filter(Boolean)));
}

export function resolveCustomSelector(
  hass: HomeAssistant,
  primaryEntityId: string,
  ctrl: M3ERemoteCustomControl,
): { title: string; current: string; request: RemoteSelectorRequest | null; entityId?: string } {
  const targetId =
    ctrl.entity?.trim() ||
    findSiblingEntityId(hass, primaryEntityId, 'media_player') ||
    primaryEntityId;
  const ent = targetId ? hass.states[targetId] : undefined;
  const domain = targetId.split('.')[0];
  const title =
    ctrl.label?.trim() ||
    String(ent?.attributes.friendly_name ?? '').trim() ||
    targetId;

  if (!ent) {
    return { title, current: '', request: null, entityId: targetId };
  }

  const mode = ctrl.selector_attribute || 'auto';

  if (mode === 'options' || (mode === 'auto' && (domain === 'input_select' || domain === 'select'))) {
    const options = dedupStrings(ent.attributes.options);
    const current = String(ent.state ?? '').trim();
    return {
      title,
      current,
      entityId: targetId,
      request:
        options.length > 0
          ? {
              title,
              options,
              current,
              onSelect: (option: string) => {
                hass.callService(domain === 'select' ? 'select' : 'input_select', 'select_option', {
                  entity_id: targetId,
                  option,
                });
              },
            }
          : null,
    };
  }

  if (mode === 'sound_mode_list') {
    const options = dedupStrings(ent.attributes.sound_mode_list);
    const current = String(ent.attributes.sound_mode ?? '').trim();
    return {
      title,
      current,
      entityId: targetId,
      request:
        options.length > 0
          ? {
              title,
              options,
              current,
              onSelect: (option: string) => {
                hass.callService('media_player', 'select_sound_mode', {
                  entity_id: targetId,
                  sound_mode: option,
                });
              },
            }
          : null,
    };
  }

  // Default for media_player / source_list
  const sourceOptions = dedupStrings(ent.attributes.source_list);
  if (sourceOptions.length > 0) {
    const current = String(ent.attributes.source ?? '').trim();
    return {
      title,
      current,
      entityId: targetId,
      request: {
        title,
        options: sourceOptions,
        current,
        onSelect: (option: string) => {
          hass.callService('media_player', 'select_source', {
            entity_id: targetId,
            source: option,
          });
        },
      },
    };
  }

  // Fallback to sound_mode_list if present
  const soundOptions = dedupStrings(ent.attributes.sound_mode_list);
  if (soundOptions.length > 0) {
    const current = String(ent.attributes.sound_mode ?? '').trim();
    return {
      title,
      current,
      entityId: targetId,
      request: {
        title,
        options: soundOptions,
        current,
        onSelect: (option: string) => {
          hass.callService('media_player', 'select_sound_mode', {
            entity_id: targetId,
            sound_mode: option,
          });
        },
      },
    };
  }

  return { title, current: String(ent.state ?? ''), request: null, entityId: targetId };
}

export const remoteCustomControlStyles = css`
  .custom-controls-stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .custom-btn-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .custom-btn-grid.is-single {
    grid-template-columns: 1fr;
  }

  .custom-remote-btn {
    height: 52px;
    padding: 0 16px;
    border: 0;
    border-radius: 20px;
    background: var(--md-sys-color-surface-container-high, #282930);
    color: var(--md-sys-color-on-surface, #e3e2e6);
    font: inherit;
    font-size: 14px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    cursor: pointer;
    overflow: hidden;
    transition:
      transform var(--m3e-spring-spatial-fast, 200ms cubic-bezier(0.2, 0, 0, 1)),
      border-radius var(--m3e-spring-bouncy, 420ms cubic-bezier(0.34, 1.4, 0.64, 1)),
      background-color var(--m3e-spring-effects-fast, 160ms ease),
      color var(--m3e-spring-effects-fast, 160ms ease);
    -webkit-tap-highlight-color: transparent;
  }

  .custom-remote-btn.is-active {
    border-radius: var(--m3e-corner-full, 9999px);
    background: var(--md-sys-color-primary-container, #364067);
    color: var(--md-sys-color-on-primary-container, #dce2ff);
    font-weight: 600;
  }

  .custom-remote-btn:hover:not(.is-active) {
    background: color-mix(
      in srgb,
      var(--md-sys-color-on-surface, #e3e2e6) 7%,
      var(--md-sys-color-surface-container-high, #282930)
    );
  }

  .custom-remote-btn:active {
    transform: scale(0.96);
  }

  .custom-remote-btn ha-icon {
    --mdc-icon-size: 20px;
    flex: 0 0 auto;
    display: inline-flex;
  }

  .custom-remote-btn-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Custom Native Selector Pill */
  .custom-selector-card {
    height: 54px;
    width: 100%;
    padding: 0 18px;
    border: 0;
    border-radius: 20px;
    background: var(--md-sys-color-surface-container-high, #282930);
    color: var(--md-sys-color-on-surface, #e3e2e6);
    font: inherit;
    font-size: 14.5px;
    font-weight: 500;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    cursor: pointer;
    transition:
      transform var(--m3e-spring-spatial-fast, 200ms cubic-bezier(0.2, 0, 0, 1)),
      border-radius var(--m3e-spring-bouncy, 420ms cubic-bezier(0.34, 1.4, 0.64, 1)),
      background-color var(--m3e-spring-effects-fast, 160ms ease);
    -webkit-tap-highlight-color: transparent;
  }

  .custom-selector-card:hover {
    background: color-mix(
      in srgb,
      var(--md-sys-color-on-surface, #e3e2e6) 7%,
      var(--md-sys-color-surface-container-high, #282930)
    );
  }

  .custom-selector-card:active {
    transform: scale(0.97);
    border-radius: 16px;
  }

  .custom-selector-left {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .custom-selector-left ha-icon {
    --mdc-icon-size: 20px;
    flex: 0 0 auto;
    color: var(--md-sys-color-on-surface-variant, #c4c6d0);
  }

  .custom-selector-text {
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1.2;
  }

  .custom-selector-title {
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .custom-selector-val {
    font-size: 12px;
    color: var(--md-sys-color-on-surface-variant, #c4c6d0);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .custom-selector-chevron {
    flex: 0 0 20px;
    width: 20px;
    height: 20px;
    display: grid;
    place-items: center;
    color: var(--md-sys-color-on-surface-variant, #c4c6d0);
  }

  .custom-selector-chevron svg {
    width: 20px;
    height: 20px;
  }

  /* Custom Segmented Google Home Split Pill (uses .m3e-gh-segmented primitive) */
  .custom-seg-gh {
    --m3e-gh-seg-height: 52px;
  }

  .custom-seg-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

export function renderRemoteCustomControls(
  hass: HomeAssistant | undefined,
  primaryEntityId: string,
  controls: M3ERemoteCustomControl[] | undefined,
  manualButtons?: M3ERemoteButtonsConfig,
  defaultRemoteDevice?: string,
  onOpenSelector?: (req: RemoteSelectorRequest) => void,
  onFallbackMoreInfo?: (entityId: string) => void,
  defaultRemoteEntity?: string,
): TemplateResult | typeof nothing {
  if (!hass || !controls || controls.length === 0) return nothing;

  const blocks: Array<
    | { kind: 'buttons'; items: M3ERemoteCustomControl[] }
    | { kind: 'segmented'; item: M3ERemoteCustomControl }
    | { kind: 'selector'; item: M3ERemoteCustomControl }
  > = [];

  for (const ctrl of controls) {
    if (ctrl.type === 'segmented') {
      blocks.push({ kind: 'segmented', item: ctrl });
    } else if (ctrl.type === 'selector') {
      blocks.push({ kind: 'selector', item: ctrl });
    } else {
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'buttons') {
        last.items.push(ctrl);
      } else {
        blocks.push({ kind: 'buttons', items: [ctrl] });
      }
    }
  }

  return html`
    <div class="custom-controls-stack">
      ${blocks.map((block) => {
        if (block.kind === 'buttons') {
          return html`
            <div class="custom-btn-grid ${block.items.length === 1 ? 'is-single' : ''}">
              ${block.items.map((btn) => {
                const active = isCustomRemoteItemActive(hass, primaryEntityId, btn, btn.state_entity);
                const label = btn.label?.trim() || btn.command || btn.player_action || btn.value || 'Button';
                return html`
                  <button
                    type="button"
                    class="custom-remote-btn ${active ? 'is-active' : ''}"
                    aria-pressed=${String(active)}
                    @click=${() => {
                      triggerHaptic('light');
                      executeCustomRemoteAction(
                        hass,
                        primaryEntityId,
                        btn,
                        manualButtons,
                        defaultRemoteDevice,
                        defaultRemoteEntity,
                      );
                    }}
                  >
                    ${btn.icon ? html`<ha-icon .icon=${btn.icon}></ha-icon>` : nothing}
                    <span class="custom-remote-btn-label">${label}</span>
                  </button>
                `;
              })}
            </div>
          `;
        }

        if (block.kind === 'selector') {
          const resolved = resolveCustomSelector(hass, primaryEntityId, block.item);
          return html`
            <button
              type="button"
              class="custom-selector-card"
              @click=${() => {
                triggerHaptic('light');
                if (resolved.request && onOpenSelector) {
                  onOpenSelector(resolved.request);
                } else if (resolved.entityId && onFallbackMoreInfo) {
                  onFallbackMoreInfo(resolved.entityId);
                }
              }}
            >
              <span class="custom-selector-left">
                ${block.item.icon ? html`<ha-icon .icon=${block.item.icon}></ha-icon>` : nothing}
                <span class="custom-selector-text">
                  <span class="custom-selector-title">${resolved.title}</span>
                  ${resolved.current
                    ? html`<span class="custom-selector-val">${resolved.current}</span>`
                    : nothing}
                </span>
              </span>
              <span class="custom-selector-chevron">${CHEVRON_DOWN_SVG}</span>
            </button>
          `;
        }

        const segs = (block.item.segments ?? []).slice(0, 4);
        if (segs.length === 0) return nothing;
        const activeIdx = segs.findIndex((seg) =>
          isCustomRemoteItemActive(hass, primaryEntityId, seg, block.item.state_entity),
        );
        const hasActive = activeIdx >= 0;

        return html`
          <div class="m3e-gh-segmented custom-seg-gh" role="group">
            ${segs.map((seg, idx) => {
              const selected = idx === activeIdx;
              const label = seg.label?.trim() || seg.value || seg.command || seg.player_action || `Option ${idx + 1}`;
              return html`
                <button
                  type="button"
                  class="m3e-gh-seg-btn ${selected ? 'is-selected' : ''}"
                  aria-pressed=${String(selected)}
                  @pointerdown=${onM3EGhSegPointerDown}
                  @click=${(e: MouseEvent) => {
                    triggerHaptic('light');
                    if (!hasActive) {
                      pulseM3EGhSeg(e.currentTarget as HTMLElement, 650);
                    }
                    executeCustomRemoteAction(
                      hass,
                      primaryEntityId,
                      seg,
                      manualButtons,
                      defaultRemoteDevice,
                      defaultRemoteEntity,
                    );
                  }}
                >
                  ${seg.icon ? html`<ha-icon .icon=${seg.icon}></ha-icon>` : nothing}
                  <span class="custom-seg-label">${label}</span>
                </button>
              `;
            })}
          </div>
        `;
      })}
    </div>
  `;
}
