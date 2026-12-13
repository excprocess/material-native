import { LitElement, css, html, nothing, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import type {
  HassEntity,
  HomeAssistant,
  M3EHeaderActionConfig,
  M3ELightGroupCardConfig,
} from '../types/home-assistant';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import {
  clearSubSheet,
  closeModalDialog,
  forceCloseDialog,
  handoffToNativeDialog,
  openModalDialog,
  popSubSheet,
  pushSubSheet,
} from '../utils/dialog-motion';
import { startSheetDrag } from '../utils/sheet-drag';
import { resolveEntityName, resolveStateContent } from '../utils/entity-display';
import { PENDING_PROP, PendingActionController } from '../utils/pending-action';
import '../components/m3e-loading-indicator';
import '../components/m3e-popup-header';
import './m3e-light-card';

const DRAG_THRESHOLD_PX = 8;

@customElement('m3e-light-group-card')
export class M3ELightGroupCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ELightGroupCardConfig;
  @state() private _expanded = false;
  @state() private _popupOpen = false;
  @state() private _dragging = false;
  @state() private _pressed = false;
  @state() private _dragPct: number | null = null;
  @state() private _popupDragging = false;
  @state() private _popupDragPct: number | null = null;
  @state() private _optimisticPct: number | null = null;
  @state() private _inspectedChildId: string | null = null;
  @state() private _childPaneClosing = false;
  @state() private _childDragPct: number | null = null;

  @query('dialog.group-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.dialog-surface') private _dialogSurfaceEl?: HTMLElement;
  @query('.group-header') private _headerEl?: HTMLElement;

  private _pointerId: number | null = null;
  private _pointerStartX = 0;
  private _pointerStartY = 0;
  private _hasMoved = false;
  private _prevStates: Record<string, HassEntity | undefined> = {};
  private _optimisticTimer: number | null = null;
  private _childPaneToken: number | null = null;
  private _childCloseTimer: number | null = null;
  private _childDragging = false;
  private readonly _pending = new PendingActionController(this);

  public static getStubConfig(hass?: HomeAssistant): M3ELightGroupCardConfig {
    const firstGroup = hass
      ? Object.values(hass.states).find(
          (e) =>
            e.entity_id.startsWith('light.') &&
            Array.isArray(e.attributes.entity_id) &&
            (e.attributes.entity_id as string[]).length > 0,
        )?.entity_id
      : undefined;
    return {
      type: 'custom:m3e-light-group-card',
      entity: firstGroup ?? 'light.living_room_group',
      expanded: false,
      use_light_color: true,
    };
  }

  public static getConfigForm() {
    return {
      schema: [
        { name: 'entity', required: true, selector: { entity: { domain: 'light' } } },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:text-short',
          title: 'Content',
          schema: [
            {
              name: 'name',
              selector: { entity_name: {} },
              context: { entity: 'entity' },
            },
            { name: 'icon', selector: { icon: {} } },
            {
              name: 'card_style',
              selector: {
                select: {
                  mode: 'dropdown',
                  options: [
                    { value: 'default', label: 'Google Home (Default 28px)' },
                    { value: 'morph', label: 'Google Home Morph (28px ↔ Pillola)' },
                    { value: 'pill', label: 'Pillola piena (M3 Stadium)' },
                    { value: 'expressive', label: 'M3 Expressive Morph (20px ↔ Pillola)' },
                    { value: 'compact', label: 'Compatta (56px / 18px)' },
                  ],
                },
              },
            },
            {
              type: 'grid',
              name: '',
              schema: [
                { name: 'use_entity_icon', selector: { boolean: {} } },
                { name: 'hide_state', selector: { boolean: {} } },
              ],
            },
            {
              name: 'state_content',
              selector: { ui_state_content: { allow_name: false } },
              context: { filter_entity: 'entity' },
            },
            { name: 'use_light_color', selector: { boolean: {} } },
          ],
        },
        {
          type: 'expandable',
          name: '',
          flatten: true,
          icon: 'mdi:gesture-tap',
          title: 'Interactions',
          schema: [
            { name: 'compact', selector: { boolean: {} } },
            { name: 'expanded', selector: { boolean: {} } },
          ],
        },
      ],
      computeLabel: (schema: { name: string }) => {
        const labels: Record<string, string> = {
          entity: 'Gruppo luci (entità light con luci figlie)',
          name: 'Nome',
          icon: 'Icona personalizzata (vuoto = lampade Google Home)',
          use_entity_icon: 'Usa icona entità HA (al posto di Google Home)',
          hide_state: 'Nascondi stato',
          state_content: 'Contenuto stato (stato / attributi)',
          compact: 'Modalità compatta (mezza larghezza con popup)',
          expanded: 'Espanso di default (solo modalità estesa)',
          use_light_color: 'Usa colore reale delle luci',
          card_style: 'Design della pillola (Material 3)',
        };
        return labels[schema.name] ?? schema.name;
      },
    };
  }

  public setConfig(config: M3ELightGroupCardConfig): void {
    if (!config || !config.entity) {
      throw new Error('m3e-light-group-card: you must define a light group entity');
    }
    this._config = {
      compact: false,
      expanded: false,
      use_light_color: true,
      card_style: 'default',
      ...config,
    };
    this._expanded = !this._config.compact && Boolean(this._config.expanded);
  }

  public getCardSize(): number {
    if (this._config?.compact) return 2;
    return this._expanded ? 4 : 2;
  }

  public getGridOptions() {
    const isCompact = Boolean(this._config?.compact);
    return { rows: 'auto' as const, min_rows: 1, columns: isCompact ? 6 : 12, min_columns: 6 };
  }

  private get _groupEntity(): HassEntity | undefined {
    if (!this.hass || !this._config) return undefined;
    return this.hass.states[this._config.entity];
  }

  private get _childEntityIds(): string[] {
    const raw = this._groupEntity?.attributes.entity_id;
    if (!Array.isArray(raw)) return [];
    return raw.filter((id): id is string => typeof id === 'string' && id.startsWith('light.'));
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('hass') && this._config && this.hass) {
      const grp = this.hass.states[this._config.entity];
      this._pending.sync('group', `${grp?.state ?? ''}|${this._aggregateStats.onCount}`);
    }
    if (
      changedProps.has('_config') ||
      changedProps.has('_expanded') ||
      changedProps.has('_popupOpen') ||
      changedProps.has('_dragging') ||
      changedProps.has('_pressed') ||
      changedProps.has('_dragPct') ||
      changedProps.has('_popupDragging') ||
      changedProps.has('_popupDragPct') ||
      changedProps.has('_optimisticPct') ||
      changedProps.has(PENDING_PROP)
    ) {
      return true;
    }

    if (changedProps.has('hass') && this._config && this.hass) {
      const watched = [this._config.entity, ...this._childEntityIds];
      let changed = false;
      for (const id of watched) {
        const next = this.hass.states[id];
        if (next !== this._prevStates[id]) {
          this._prevStates[id] = next;
          changed = true;
        }
      }
      if (changed) {
        this._clearOptimisticHold();
      }
      return changed;
    }
    return false;
  }

  private get _aggregateStats() {
    const group = this._groupEntity;
    const childIds = this._childEntityIds;
    const children = childIds
      .map((id) => this.hass?.states[id])
      .filter((e): e is HassEntity => Boolean(e));

    const onChildren = children.filter((e) => e.state === 'on');
    const onCount =
      children.length > 0 ? onChildren.length : group?.state === 'on' ? 1 : 0;

    let avgPct = 0;
    if (this._popupDragging && this._popupDragPct !== null) {
      avgPct = this._popupDragPct;
    } else if (this._dragging && this._dragPct !== null) {
      avgPct = this._dragPct;
    } else if (this._optimisticPct !== null) {
      avgPct = this._optimisticPct;
    } else if (onChildren.length > 0) {
      const pcts = onChildren.map((e) =>
        typeof e.attributes.brightness === 'number'
          ? Math.max(1, Math.round((e.attributes.brightness / 255) * 100))
          : 100,
      );
      avgPct = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length);
    } else if (group?.state === 'on') {
      const b = group.attributes.brightness;
      avgPct = typeof b === 'number' ? Math.max(1, Math.round((b / 255) * 100)) : 100;
    }

    const isOn =
      this._popupDragging && this._popupDragPct !== null
        ? this._popupDragPct > 0
        : this._dragging && this._dragPct !== null
          ? this._dragPct > 0
          : onCount > 0;
    const isUnavailable =
      !group || group.state === 'unavailable' || group.state === 'unknown';

    return { onCount, totalCount: children.length, avgPct, isOn, isUnavailable };
  }

  private _computeAccentCss(): string {
    if (this._config?.use_light_color === false) {
      return '--m3e-group-accent: var(--md-sys-color-primary, #4c5c92);';
    }
    const rgb = this._groupEntity?.attributes.rgb_color;
    if (Array.isArray(rgb) && rgb.length === 3) {
      const hex =
        '#' +
        rgb
          .map((v) => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, '0'))
          .join('');
      return `--m3e-group-accent: ${hex};`;
    }
    return '--m3e-group-accent: #ffe066;';
  }

  private _computeHorizontalPct(clientX: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100);
  }

  private _clearOptimisticHold(): void {
    if (this._optimisticTimer !== null) {
      window.clearTimeout(this._optimisticTimer);
      this._optimisticTimer = null;
    }
    this._optimisticPct = null;
  }

  private _setOptimisticHold(pct: number): void {
    if (this._optimisticTimer !== null) {
      window.clearTimeout(this._optimisticTimer);
    }
    this._optimisticPct = pct;
    this._optimisticTimer = window.setTimeout(() => {
      this._optimisticTimer = null;
      this._optimisticPct = null;
    }, 10000);
  }

  private _emitGroupBrightness(pct: number): void {
    if (!this.hass || !this._config) return;
    this._setOptimisticHold(pct);
    if (pct <= 0) {
      this.hass.callService('light', 'turn_off', { entity_id: this._config.entity });
    } else {
      this.hass.callService('light', 'turn_on', {
        entity_id: this._config.entity,
        brightness_pct: pct,
      });
    }
  }

  private _onHeaderPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 || this._aggregateStats.isUnavailable) return;
    const el = e.currentTarget as HTMLElement;
    this._pointerId = e.pointerId;
    this._pointerStartX = e.clientX;
    this._pointerStartY = e.clientY;
    this._hasMoved = false;
    this._pressed = true;
    el.setPointerCapture(e.pointerId);
  };

  private _onHeaderPointerMove = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    const dx = Math.abs(e.clientX - this._pointerStartX);
    const dy = Math.abs(e.clientY - this._pointerStartY);

    if (!this._hasMoved) {
      if (dx < DRAG_THRESHOLD_PX && dy < DRAG_THRESHOLD_PX) return;
      if (dy > dx) {
        this._resetPointer(e.currentTarget as HTMLElement);
        return;
      }
      this._hasMoved = true;
      this._dragging = true;
    }

    const pct = this._computeHorizontalPct(e.clientX, e.currentTarget as HTMLElement);
    if (pct !== this._dragPct) {
      this._dragPct = pct;
    }
  };

  private _onHeaderPointerUp = (e: PointerEvent): void => {
    if (this._pointerId !== e.pointerId) return;
    const el = e.currentTarget as HTMLElement;
    if (this._hasMoved && this._dragPct !== null) {
      this._emitGroupBrightness(this._dragPct);
    } else if (this.hass && this._config) {
      this._pending.start('group', `${this._groupEntity?.state ?? ''}|${this._aggregateStats.onCount}`);
      this.hass.callService('light', 'toggle', { entity_id: this._config.entity });
    }
    this._resetPointer(el);
  };

  private _resetPointer(el?: HTMLElement): void {
    if (el && this._pointerId !== null && el.hasPointerCapture(this._pointerId)) {
      el.releasePointerCapture(this._pointerId);
    }
    this._pointerId = null;
    this._dragging = false;
    this._pressed = false;
    this._hasMoved = false;
    this._dragPct = null;
  }

  private _toggleExpand = (e: Event): void => {
    e.stopPropagation();
    if (this._config?.compact) {
      void this._openPopup();
      return;
    }
    this._expanded = !this._expanded;
  };

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._clearOptimisticHold();
    this._resetChildPane();
    const surface =
      this._dialogSurfaceEl ??
      (this.shadowRoot?.querySelector('.dialog-surface') as HTMLElement | null);
    forceCloseDialog(this._dialogEl, surface, () => {
      this._popupOpen = false;
    });
  }

  private async _openPopup(): Promise<void> {
    if (this._popupOpen && this._dialogEl?.open) {
      let isModal = true;
      try {
        isModal = this._dialogEl.matches(':modal');
      } catch {
        // ignore
      }
      if (isModal) return;
      this._popupOpen = false;
    }
    const tileRect = this._headerEl?.getBoundingClientRect() ?? null;
    this._popupOpen = true;
    await this.updateComplete;
    const dialog = this._dialogEl;
    if (!dialog) {
      this._popupOpen = false;
      return;
    }
    const surface =
      this._dialogSurfaceEl ??
      (this.shadowRoot?.querySelector('.dialog-surface') as HTMLElement | null);
    openModalDialog(dialog, surface, {
      originRect: tileRect,
      onRequestClose: () => this._closePopup(),
      onForceReset: () => {
        this._popupOpen = false;
      },
    });
  }

  private _closePopup(): void {
    this._resetChildPane();
    const surface =
      this._dialogSurfaceEl ??
      (this.shadowRoot?.querySelector('.dialog-surface') as HTMLElement | null);
    closeModalDialog(this._dialogEl, surface, () => {
      this._popupOpen = false;
    });
  }

  private _openChildPane(entityId: string): void {
    if (this._childCloseTimer !== null) {
      window.clearTimeout(this._childCloseTimer);
      this._childCloseTimer = null;
    }
    this._childPaneClosing = false;
    this._childDragPct = null;
    this._inspectedChildId = entityId;
    if (this._childPaneToken === null) {
      this._childPaneToken = pushSubSheet(() => this._closeChildPane(true));
    }
  }

  private _closeChildPane(fromBack = false): void {
    if (!this._inspectedChildId || this._childPaneClosing) return;
    this._childPaneClosing = true;
    const tok = this._childPaneToken;
    this._childPaneToken = null;
    if (!fromBack) popSubSheet(tok);
    else clearSubSheet(tok);
    this._childCloseTimer = window.setTimeout(() => {
      this._childCloseTimer = null;
      this._childPaneClosing = false;
      this._inspectedChildId = null;
      this._childDragPct = null;
    }, 180);
  }

  private _resetChildPane(): void {
    if (this._childCloseTimer !== null) {
      window.clearTimeout(this._childCloseTimer);
      this._childCloseTimer = null;
    }
    if (this._childPaneToken !== null) {
      clearSubSheet(this._childPaneToken);
      this._childPaneToken = null;
    }
    this._childPaneClosing = false;
    this._inspectedChildId = null;
    this._childDragPct = null;
  }

  private _renderChildLightPane(): unknown {
    if (!this._inspectedChildId || !this.hass) return nothing;
    const child = this.hass.states[this._inspectedChildId];
    if (!child) return nothing;
    const isOn = child.state === 'on';
    const name = resolveEntityName(this.hass, child, undefined, child.entity_id);
    const rawBr = Number(child.attributes.brightness ?? 0);
    const curPct = isOn ? (rawBr > 0 ? Math.max(1, Math.round((rawBr / 255) * 100)) : 100) : 0;
    const displayPct = this._childDragPct !== null ? this._childDragPct : curPct;
    const sub = isOn ? `${displayPct}%` : 'Off';
    const rgb = child.attributes.rgb_color;
    const childAccent =
      Array.isArray(rgb) && rgb.length === 3
        ? `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`
        : 'var(--m3e-group-accent, #ffe066)';
    const colorModes = Array.isArray(child.attributes.supported_color_modes)
      ? (child.attributes.supported_color_modes as string[])
      : [];
    const supportsColor = colorModes.some((m) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(m));
    const supportsTemp = colorModes.includes('color_temp');
    const swatches = supportsColor
      ? [
          { label: 'Warm', rgb: [255, 198, 130] as [number, number, number], hex: '#ffc682' },
          { label: 'Neutral', rgb: [255, 244, 224] as [number, number, number], hex: '#fff4e0' },
          { label: 'Cool', rgb: [204, 226, 255] as [number, number, number], hex: '#cce2ff' },
          { label: 'Amber', rgb: [255, 179, 71] as [number, number, number], hex: '#ffb347' },
          { label: 'Pink', rgb: [244, 91, 158] as [number, number, number], hex: '#f45b9e' },
          { label: 'Mint', rgb: [102, 224, 163] as [number, number, number], hex: '#66e0a3' },
        ]
      : supportsTemp
        ? [
            { label: '2200K', k: 2200, hex: '#ffad5c' },
            { label: '2700K', k: 2700, hex: '#ffd59e' },
            { label: '4000K', k: 4000, hex: '#f4f6ff' },
            { label: '6500K', k: 6500, hex: '#b8d4ff' },
          ]
        : [];

    return html`
      <div
        class="child-sheet-backdrop m3e-side-pane-backdrop ${this._childPaneClosing ? 'is-closing' : ''}"
        @click=${() => this._closeChildPane()}
      >
        <div
          class="child-sheet m3e-side-pane ${this._childPaneClosing ? 'is-closing' : ''}"
          style="--m3e-child-accent: ${childAccent};"
          @click=${(e: Event) => e.stopPropagation()}
        >
          <div
            class="sheet-handle-zone"
            role="button"
            tabindex="0"
            aria-label="Chiudi"
            @pointerdown=${(e: PointerEvent) => {
              const sheet = (e.currentTarget as HTMLElement).closest('.child-sheet') as HTMLElement | null;
              startSheetDrag(e, sheet, () => this._closeChildPane());
            }}
          >
            <div class="sheet-handle" aria-hidden="true"></div>
          </div>

          <header class="child-pane-header">
            <button
              type="button"
              class="child-icon-btn"
              aria-label="Chiudi"
              @click=${() => this._closeChildPane()}
            >
              <ha-icon class="icon-mobile" icon="mdi:chevron-down"></ha-icon>
              <ha-icon class="icon-desktop" icon="mdi:close"></ha-icon>
            </button>
            <div class="child-pane-titles">
              <span class="child-pane-title">${name}</span>
              <span class="child-pane-sub">${sub}</span>
            </div>
            <button
              type="button"
              class="child-icon-btn"
              aria-label="History"
              @click=${() => {
                const eid = child.entity_id;
                handoffToNativeDialog(
                  this._dialogEl,
                  this._dialogSurfaceEl,
                  () => {
                    this._resetChildPane();
                    this._popupOpen = false;
                  },
                  () => {
                    this.dispatchEvent(
                      new CustomEvent('hass-more-info', {
                        bubbles: true,
                        composed: true,
                        detail: { entityId: eid, view: 'history' },
                      }),
                    );
                  },
                );
              }}
            >
              <ha-icon icon="mdi:history"></ha-icon>
            </button>
            <button
              type="button"
              class="child-power-btn ${isOn ? 'is-on' : ''}"
              aria-label=${isOn ? 'Turn off' : 'Turn on'}
              @click=${() => {
                this.hass?.callService('light', isOn ? 'turn_off' : 'turn_on', {
                  entity_id: child.entity_id,
                });
              }}
            >
              <ha-icon icon="mdi:power"></ha-icon>
            </button>
          </header>

          <div class="child-capsule-stage">
            <div
              class="capsule-wrapper ${isOn ? 'is-on' : 'is-off'} ${this._childDragging ? 'is-dragging' : ''}"
              style="--fill-pct: ${isOn || this._childDragging ? displayPct : 0}%; --m3e-group-accent: ${childAccent};"
            >
              <div
                class="capsule-slider"
                role="slider"
                tabindex="0"
                aria-label="${name} brightness"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow=${displayPct}
                @pointerdown=${(e: PointerEvent) => {
                  e.preventDefault();
                  const el = e.currentTarget as HTMLElement;
                  el.setPointerCapture(e.pointerId);
                  this._childDragging = true;
                  this._childDragPct = this._computeVerticalPct(e.clientY, el);
                }}
                @pointermove=${(e: PointerEvent) => {
                  if (!this._childDragging) return;
                  e.preventDefault();
                  this._childDragPct = this._computeVerticalPct(e.clientY, e.currentTarget as HTMLElement);
                }}
                @pointerup=${(e: PointerEvent) => {
                  if (!this._childDragging) return;
                  const el = e.currentTarget as HTMLElement;
                  if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
                  const finalPct = this._childDragPct ?? curPct;
                  this._childDragging = false;
                  this._childDragPct = null;
                  this.hass?.callService('light', 'turn_on', {
                    entity_id: child.entity_id,
                    brightness_pct: Math.max(1, finalPct),
                  });
                }}
                @pointercancel=${() => {
                  this._childDragging = false;
                  this._childDragPct = null;
                }}
              >
                <div class="capsule-fill"></div>
                <div class="sun-layer sun-base" aria-hidden="true">${this._renderSunIcon()}</div>
                ${isOn || this._childDragging
                  ? html`<div class="sun-layer sun-filled" aria-hidden="true">${this._renderSunIcon()}</div>`
                  : nothing}
              </div>
            </div>
            <div class="readout">
              <span class="readout-value">${isOn || this._childDragging ? `${displayPct}%` : 'Off'}</span>
            </div>
          </div>

          ${swatches.length > 0
            ? html`
                <div class="child-swatch-row">
                  ${swatches.map(
                    (sw) => html`
                      <button
                        type="button"
                        class="child-swatch-btn"
                        style="background: ${sw.hex};"
                        aria-label=${sw.label}
                        @click=${() => {
                          if ('rgb' in sw && sw.rgb) {
                            this.hass?.callService('light', 'turn_on', {
                              entity_id: child.entity_id,
                              rgb_color: sw.rgb,
                            });
                          } else if ('k' in sw && sw.k) {
                            this.hass?.callService('light', 'turn_on', {
                              entity_id: child.entity_id,
                              color_temp_kelvin: sw.k,
                            });
                          }
                        }}
                      ></button>
                    `,
                  )}
                </div>
              `
            : nothing}
        </div>
      </div>
    `;
  }

  private _toggleGroupMaster(turnOn: boolean): void {
    if (!this.hass || !this._config) return;
    this._pending.start('group', `${this._groupEntity?.state ?? ''}|${this._aggregateStats.onCount}`);
    this.hass.callService('light', turnOn ? 'turn_on' : 'turn_off', {
      entity_id: this._config.entity,
    });
  }

  private _computeVerticalPct(clientY: number, el: HTMLElement): number {
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) return 0;
    const raw = (rect.bottom - clientY) / rect.height;
    const pct = Math.round(Math.max(0, Math.min(1, raw)) * 100);
    return Math.max(1, pct);
  }

  private _onCapsulePointerDown = (e: PointerEvent): void => {
    if (this._aggregateStats.isUnavailable || (e.pointerType === 'mouse' && e.button !== 0)) {
      return;
    }
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this._popupDragging = true;
    this._popupDragPct = this._computeVerticalPct(e.clientY, el);
  };

  private _onCapsulePointerMove = (e: PointerEvent): void => {
    if (!this._popupDragging) return;
    e.preventDefault();
    const pct = this._computeVerticalPct(e.clientY, e.currentTarget as HTMLElement);
    if (pct !== this._popupDragPct) {
      this._popupDragPct = pct;
    }
  };

  private _onCapsulePointerUp = (e: PointerEvent): void => {
    if (!this._popupDragging) return;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
    if (this._popupDragPct !== null) {
      this._emitGroupBrightness(this._popupDragPct);
    }
    this._popupDragging = false;
    this._popupDragPct = null;
  };

  private _onCapsuleKeyDown = (e: KeyboardEvent): void => {
    const { isUnavailable, isOn, avgPct } = this._aggregateStats;
    if (isUnavailable) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      this._toggleGroupMaster(!isOn);
    } else {
      const step = e.shiftKey ? 10 : 5;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        this._emitGroupBrightness(Math.min(100, avgPct + step));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        this._emitGroupBrightness(Math.max(0, avgPct - step));
      }
    }
  };

  private _renderSunIcon() {
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm-1-5h2v3h-2V2Zm0 17h2v3h-2v-3ZM2 11h3v2H2v-2Zm17 0h3v2h-3v-2ZM4.93 6.34l1.41-1.41 2.12 2.12-1.41 1.41-2.12-2.12Zm10.61 10.61 1.41-1.41 2.12 2.12-1.41 1.41-2.12-2.12ZM17.66 4.93l1.41 1.41-2.12 2.12-1.41-1.41 2.12-2.12ZM6.34 19.07l-1.41-1.41 2.12-2.12 1.41 1.41-2.12 2.12Z"
        />
      </svg>
    `;
  }

  private _renderGroupIcon(customIcon?: string) {
    if (customIcon && typeof customElements !== 'undefined' && customElements.get('ha-icon')) {
      return html`<ha-icon .icon=${customIcon}></ha-icon>`;
    }
    if (this._config?.use_entity_icon && this._groupEntity && typeof customElements !== 'undefined') {
      if (customElements.get('ha-state-icon')) {
        return html`<ha-state-icon .hass=${this.hass} .stateObj=${this._groupEntity}></ha-state-icon>`;
      }
      const attrIcon = this._groupEntity.attributes.icon;
      if (attrIcon && customElements.get('ha-icon')) {
        return html`<ha-icon .icon=${attrIcon}></ha-icon>`;
      }
    }
    // Google Home multi-light group icon (floor lamp + pendant)
    return html`
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M5 11h4.5l-1.2-5H6.2L5 11Zm2.25 1v6H5v2h6.5v-2H9.25v-6h-2ZM15 4v3.2a3.5 3.5 0 0 0-2.5 3.3h7A3.5 3.5 0 0 0 17 7.2V4h-2Zm-1.2 8a2.2 2.2 0 0 0 4.4 0h-4.4Z"
        />
      </svg>
    `;
  }

  protected render() {
    if (!this._config) return nothing;
    const group = this._groupEntity;
    const name = resolveEntityName(this.hass, group, this._config.name, this._config.entity);
    const customIcon = this._config.icon?.trim() || undefined;
    const childIds = this._childEntityIds;
    const { onCount, totalCount, avgPct, isOn, isUnavailable } = this._aggregateStats;

    const baseSubtitle = isUnavailable
      ? 'Offline'
      : this._dragging
        ? `${avgPct}%`
        : isOn
          ? totalCount > 1
            ? `${onCount} on · ${avgPct}%`
            : `On · ${avgPct}%`
          : 'Off';
    const hideState = Boolean(this._config.hide_state);
    const stateContentVal =
      !hideState && !this._dragging
        ? resolveStateContent(this.hass, group, this._config.state_content, baseSubtitle)
        : null;
    const subtitle = hideState && !this._dragging ? '' : (stateContentVal ?? baseSubtitle);

    const styleClass = `style-${this._config.card_style ?? 'default'}`;
    const accentCss = this._computeAccentCss();
    const isCompact = Boolean(this._config.compact);

    return html`
      <div class="group-wrapper ${isCompact ? 'is-compact' : ''}">
        <ha-card
          class="group-header ${styleClass} ${isCompact ? 'is-compact' : ''} ${isOn ? 'is-on' : 'is-off'} ${this._dragging ? 'is-dragging' : ''} ${this._pressed ? 'is-pressed' : ''} ${isUnavailable ? 'is-unavailable' : ''}"
          style="${accentCss} --fill-pct: ${isOn ? avgPct : 0}%;"
          role="slider"
          tabindex="0"
          aria-label=${name}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${avgPct}
          aria-valuetext=${subtitle}
          @pointerdown=${this._onHeaderPointerDown}
          @pointermove=${this._onHeaderPointerMove}
          @pointerup=${this._onHeaderPointerUp}
          @pointercancel=${(e: PointerEvent) => this._resetPointer(e.currentTarget as HTMLElement)}
        >
          <div class="header-track" aria-hidden="true">
            <div class="header-fill"></div>
          </div>
          <div class="state-layer" aria-hidden="true"></div>

          <div class="header-content">
            <span class="group-icon">
              ${this._pending.isPending('group')
                ? html`<m3e-loading-indicator size="22"></m3e-loading-indicator>`
                : this._renderGroupIcon(customIcon)}
            </span>
            <div class="meta">
              <span class="title">${name}</span>
              ${subtitle ? html`<span class="subtitle">${subtitle}</span>` : nothing}
            </div>

            ${isUnavailable
              ? html`
                  <span class="offline-badge" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path
                        fill="currentColor"
                        d="M4.47 21h15.06c1.54 0 2.5-1.67 1.73-3L13.73 4.99c-.77-1.33-2.69-1.33-3.46 0L2.74 18c-.77 1.33.19 3 1.73 3ZM12 14a1 1 0 0 1-1-1v-2a1 1 0 1 1 2 0v2a1 1 0 0 1-1 1Zm1 4h-2v-2h2v2Z"
                      />
                    </svg>
                  </span>
                `
              : childIds.length > 0
                ? html`
                    <button
                      type="button"
                      class="expand-btn ${isCompact ? 'is-compact-chevron' : ''} ${!isCompact && this._expanded ? 'is-expanded' : ''}"
                      aria-expanded=${isCompact ? String(this._popupOpen) : String(this._expanded)}
                      aria-label=${isCompact
                        ? 'Apri luci del gruppo'
                        : this._expanded
                          ? 'Collapse lights'
                          : 'Expand lights'}
                      @pointerdown=${(e: Event) => e.stopPropagation()}
                      @pointermove=${(e: Event) => e.stopPropagation()}
                      @pointerup=${(e: Event) => e.stopPropagation()}
                      @click=${this._toggleExpand}
                    >
                      ${isCompact
                        ? html`
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path
                                fill="currentColor"
                                d="M9.29 6.71a1 1 0 0 0 0 1.41L13.17 12l-3.88 3.88a1 1 0 1 0 1.41 1.41l4.59-4.59a1 1 0 0 0 0-1.41L10.7 6.7a1 1 0 0 0-1.41.01Z"
                              />
                            </svg>
                          `
                        : html`
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path
                                fill="currentColor"
                                d="M7.41 8.59a1 1 0 0 1 1.41 0L12 11.77l3.18-3.18a1 1 0 1 1 1.41 1.41l-3.88 3.88a1 1 0 0 1-1.42 0L7.41 10a1 1 0 0 1 0-1.41Z"
                              />
                            </svg>
                          `}
                    </button>
                  `
                : nothing}
          </div>
        </ha-card>

        ${!isCompact && childIds.length > 0
          ? html`
              <div class="group-grid-collapse ${this._expanded ? 'is-open' : ''}">
                <div class="group-grid-inner">
                  <div class="child-grid">
                    ${childIds.map(
                      (childId) => html`
                        <m3e-light-card
                          .hass=${this.hass}
                          ${ref(this._attachChildConfig(childId))}
                        ></m3e-light-card>
                      `,
                    )}
                  </div>
                </div>
              </div>
            `
          : nothing}
      </div>

      ${isCompact
        ? html`
            <dialog
              class="m3e-dialog group-dialog is-wide-2pane ${this._config?.popup_fullscreen ? 'is-fullscreen' : ''} ${this._inspectedChildId ? 'has-side-pane' : ''}"
              style=${accentCss}
              @click=${(e: MouseEvent) => {
                if (e.target === this._dialogEl) this._closePopup();
              }}
              @cancel=${(e: Event) => {
                e.preventDefault();
                if (this._inspectedChildId) this._closeChildPane();
                else this._closePopup();
              }}
              @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
            >
              ${this._popupOpen
                ? html`
                    <div class="m3e-dialog-surface dialog-surface">
                      <m3e-popup-header
                        .hass=${this.hass}
                        .config=${this._config?.header}
                        .fullscreen=${Boolean(this._config?.popup_fullscreen)}
                        .defaultTitle=${name}
                        .defaultSubtitle=${subtitle}
                        .entityId=${this._config?.entity}
                        .defaultActions=${([
                          {
                            id: 'toggle_group',
                            shape: 'switch',
                            aria_label: isOn ? 'Spegni tutte le luci' : 'Accendi tutte le luci',
                            state_entity: this._config?.entity,
                            tap_action: { action: 'card-action', card_action: 'toggle_group' },
                          },
                        ] as M3EHeaderActionConfig[])}
                        @m3e-close=${() => this._closePopup()}
                        @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
                          if (e.detail.action === 'toggle_group') this._toggleGroupMaster(!isOn);
                        }}
                      ></m3e-popup-header>

                      <div class="m3e-adaptive-panes">
                        <div class="m3e-pane">
                          <div class="capsule-stage">
                        <div
                          class="capsule-wrapper ${isOn ? 'is-on' : 'is-off'} ${this._popupDragging ? 'is-dragging' : ''}"
                          style="--fill-pct: ${isOn ? avgPct : 0}%;"
                        >
                          <div
                            class="drag-tooltip ${this._popupDragging ? 'visible' : ''}"
                            aria-hidden="true"
                          >
                            ${avgPct}%
                          </div>

                          <div
                            class="capsule-slider"
                            role="slider"
                            tabindex="0"
                            aria-label="${name} brightness"
                            aria-valuemin="0"
                            aria-valuemax="100"
                            aria-valuenow=${avgPct}
                            aria-valuetext=${isOn ? `${avgPct}%` : 'Off'}
                            @pointerdown=${this._onCapsulePointerDown}
                            @pointermove=${this._onCapsulePointerMove}
                            @pointerup=${this._onCapsulePointerUp}
                            @pointercancel=${this._onCapsulePointerUp}
                            @keydown=${this._onCapsuleKeyDown}
                          >
                            <div class="capsule-fill"></div>

                            <div class="sun-layer sun-base" aria-hidden="true">
                              ${this._renderSunIcon()}
                            </div>

                            ${isOn
                              ? html`
                                  <div class="sun-layer sun-filled" aria-hidden="true">
                                    ${this._renderSunIcon()}
                                  </div>
                                `
                              : nothing}
                          </div>
                        </div>

                        <div class="readout">
                          <span class="readout-value">${isOn ? `${avgPct}%` : 'Off'}</span>
                          <span class="readout-label ${isOn ? '' : 'hidden'}">Brightness</span>
                        </div>
                      </div>
                        </div>

                        <div class="m3e-pane">
                          <div
                            class="popup-child-grid"
                            @m3e-light-inspect=${(e: CustomEvent<{ entityId?: string }>) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (e.detail?.entityId) this._openChildPane(e.detail.entityId);
                            }}
                          >
                            ${childIds.map(
                              (childId) => html`
                                <m3e-light-card
                                  .hass=${this.hass}
                                  ${ref(this._attachChildConfig(childId))}
                                ></m3e-light-card>
                              `,
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                    ${this._renderChildLightPane()}
                  `
                : nothing}
            </dialog>
          `
        : nothing}
    `;
  }

  private _attachChildConfig(childId: string) {
    return (el: Element | undefined) => {
      if (!el || !(el instanceof HTMLElement)) return;
      const card = el as HTMLElement & {
        setConfig: (c: unknown) => void;
        _m3eBoundId?: string;
        _m3eBoundStyle?: string;
        _m3eBoundColor?: boolean;
      };
      const style = this._config?.card_style ?? 'default';
      const useColor = this._config?.use_light_color ?? true;
      if (
        card._m3eBoundId !== childId ||
        card._m3eBoundStyle !== style ||
        card._m3eBoundColor !== useColor
      ) {
        card._m3eBoundId = childId;
        card._m3eBoundStyle = style;
        card._m3eBoundColor = useColor;
        card.setConfig({
          type: 'custom:m3e-light-card',
          entity: childId,
          use_light_color: useColor,
          card_style: style,
        });
      }
    };
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      .group-wrapper {
        display: flex;
        flex-direction: column;
      }

      .group-header {
        min-height: 76px;
        cursor: pointer;
        touch-action: pan-y;
        outline: none;
        border-radius: var(--m3e-card-border-radius, 28px);
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-default),
          border-color var(--m3e-spring-effects-default);
      }

      .group-header.is-on {
        background: color-mix(
          in srgb,
          var(--m3e-group-accent) 16%,
          var(--ha-card-background, var(--md-sys-color-surface-container-low, #1f1f24))
        );
      }

      .group-header.is-pressed:not(.is-dragging) {
        transform: scale(var(--m3e-press-scale-card, 0.978));
      }

      .group-header.is-compact.is-pressed:not(.is-dragging) {
        transform: scale(var(--m3e-press-scale-tile, 0.965));
      }

      .header-track {
        position: absolute;
        inset: 0;
        pointer-events: none;
      }

      .header-fill {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        width: var(--fill-pct, 0%);
        background: color-mix(
          in srgb,
          var(--m3e-group-accent) 34%,
          var(--ha-card-background, var(--md-sys-color-surface-container-low, #1f1f24))
        );
        transition:
          width var(--m3e-spring-spatial-default),
          background-color var(--m3e-spring-effects-default);
      }

      .group-header.is-dragging .header-fill {
        transition: background-color var(--m3e-spring-effects-default);
      }

      .state-layer {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: currentColor;
        opacity: 0;
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .group-header:hover .state-layer {
        opacity: 0.05;
      }

      .header-content {
        position: relative;
        z-index: 1;
        min-height: 76px;
        padding: 12px 12px 12px 14px;
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .group-icon {
        flex: 0 0 auto;
        width: 24px;
        height: 24px;
        display: grid;
        place-items: center;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        pointer-events: none;
      }

      .group-header.is-on .group-icon {
        color: color-mix(
          in srgb,
          var(--m3e-group-accent) 65%,
          var(--md-sys-color-on-surface, #ffffff)
        );
      }

      .group-icon ha-icon,
      .group-icon svg {
        width: 24px;
        height: 24px;
        --mdc-icon-size: 24px;
      }

      .meta {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
        pointer-events: none;
      }

      .title {
        font-size: 15px;
        font-weight: 600;
        line-height: 20px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .subtitle {
        font-size: 13px;
        font-weight: 500;
        line-height: 18px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .group-header.is-on .title,
      .group-header.is-on .subtitle {
        color: color-mix(
          in srgb,
          var(--m3e-group-accent) 55%,
          var(--md-sys-color-on-surface, #ffffff)
        );
      }

      .expand-btn {
        position: relative;
        flex: 0 0 36px;
        width: 36px;
        height: 36px;
        border: 0;
        border-radius: var(--m3e-corner-full);
        display: grid;
        place-items: center;
        cursor: pointer;
        background: color-mix(
          in srgb,
          var(--md-sys-color-surface-container-lowest, #ffffff) 78%,
          transparent
        );
        color: var(--md-sys-color-on-surface, #1c1b18);
        transition:
          transform var(--m3e-spring-spatial-fast),
          background-color var(--m3e-spring-effects-fast);
      }

      /* Generous invisible touch hit-zone so tapping near the arrow never toggles the light */
      .expand-btn::before {
        content: '';
        position: absolute;
        inset: -16px -12px -16px -10px;
      }

      .expand-btn svg {
        width: 22px;
        height: 22px;
        transition: transform 320ms cubic-bezier(0.2, 0, 0, 1);
      }

      .expand-btn.is-expanded svg {
        transform: rotate(180deg);
      }

      .expand-btn:active {
        transform: scale(0.9);
      }

      /* Compact half-width tile variant (matches Google Home tile spacing) */
      .group-wrapper.is-compact {
        height: 100%;
      }

      .group-header.is-compact {
        height: 100%;
        min-height: 84px;
      }

      .group-header.is-compact .header-content {
        height: 100%;
        min-height: 84px;
        padding: 12px 10px 12px 14px;
        gap: 8px;
      }

      .group-header.is-compact .title {
        white-space: normal;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        line-height: 18px;
      }

      .expand-btn.is-compact-chevron {
        flex: 0 0 36px;
        width: 36px;
        height: 36px;
      }

      .expand-btn.is-compact-chevron::before {
        inset: -24px -10px -24px -10px;
      }

      .expand-btn.is-compact-chevron svg {
        width: 22px;
        height: 22px;
      }

      /* Smooth Expandable 2-Column Grid (with shadow breathing room at bottom & sides) */
      .group-grid-collapse {
        display: grid;
        grid-template-rows: 0fr;
        opacity: 0;
        transition:
          grid-template-rows 340ms cubic-bezier(0.2, 0, 0, 1),
          opacity 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .group-grid-collapse.is-open {
        grid-template-rows: 1fr;
        opacity: 1;
      }

      .group-grid-inner {
        overflow: hidden;
        margin-inline: -4px;
      }

      .child-grid {
        padding: 10px 4px 10px;
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }

      /* =====================================================================
         COMPACT MODE POPUP DIALOG (Matches M3E Power Strip Popup)
         ===================================================================== */
      dialog.group-dialog {
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        max-width: 100vw;
        max-height: calc(100dvh - 24px);
        width: min(440px, calc(100vw - 24px));
        margin: auto;
        overflow: visible;
        overscroll-behavior: contain;
        touch-action: none;
        color: var(--md-sys-color-on-surface, #e3e2e6);
      }

      dialog.group-dialog::backdrop {
        background: rgba(0, 0, 0, 0.48);
      }

      .dialog-surface {
        position: relative;
        isolation: isolate;
        background: var(--md-sys-color-surface, #131316);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 32px;
        clip-path: inset(0 round 32px);
        padding: 20px 20px 24px;
        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.36);
        max-height: calc(100dvh - 24px);
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior: contain;
        touch-action: pan-y;
        -webkit-overflow-scrolling: touch;
      }

      .dialog-header {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 18px;
      }

      .icon-btn {
        flex: 0 0 40px;
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
        -webkit-tap-highlight-color: transparent;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
      }

      .icon-btn:hover {
        background: color-mix(in srgb, currentColor 10%, transparent);
      }

      .icon-btn svg {
        width: 24px;
        height: 24px;
      }

      .dialog-title-wrap {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .dialog-title {
        font-size: 20px;
        font-weight: 500;
        line-height: 26px;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .dialog-sub {
        font-size: 13px;
        font-weight: 400;
        line-height: 18px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        font-variant-numeric: tabular-nums;
      }

      .m3-header-switch {
        position: relative;
        flex: 0 0 52px;
        width: 52px;
        height: 32px;
        padding: 0;
        border-radius: 9999px;
        border: 2px solid var(--md-sys-color-outline, #8e9099);
        background: var(--md-sys-color-surface-container-highest, #33353b);
        cursor: pointer;
        transition:
          background-color 220ms cubic-bezier(0.2, 0, 0, 1),
          border-color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-header-switch.is-on {
        border-color: var(--md-sys-color-primary, #bac3ff);
        background: var(--md-sys-color-primary, #bac3ff);
      }

      .m3-header-switch-thumb {
        position: absolute;
        top: 50%;
        left: 6px;
        width: 16px;
        height: 16px;
        border-radius: 9999px;
        background: var(--md-sys-color-outline, #8e9099);
        transform: translateY(-50%);
        transition:
          left 260ms var(--m3e-spring-spatial-fast),
          width 220ms cubic-bezier(0.2, 0, 0, 1),
          height 220ms cubic-bezier(0.2, 0, 0, 1),
          background-color 220ms cubic-bezier(0.2, 0, 0, 1);
      }

      .m3-header-switch.is-on .m3-header-switch-thumb {
        left: 22px;
        width: 24px;
        height: 24px;
        background: var(--md-sys-color-on-primary, #1f2b5a);
      }

      /* Vertical Capsule Brightness Slider (identical to m3e-light-card) */
      .capsule-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        padding-block: 4px;
      }

      .capsule-wrapper {
        position: relative;
        width: clamp(148px, 42vw, 176px);
        height: clamp(230px, 38dvh, 320px);
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .drag-tooltip {
        position: absolute;
        right: calc(100% + 14px);
        bottom: clamp(8px, calc(var(--fill-pct, 0%) - 19px), calc(100% - 44px));
        padding: 9px 16px;
        border-radius: var(--m3e-corner-full);
        background: var(--md-sys-color-inverse-surface, #f2f0f4);
        color: var(--md-sys-color-inverse-on-surface, #1b1b1f);
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        line-height: 1;
        pointer-events: none;
        opacity: 0;
        transform: scale(0.75) translateX(6px);
        transition:
          opacity var(--m3e-spring-effects-fast),
          transform var(--m3e-spring-spatial-fast);
      }

      .drag-tooltip.visible {
        opacity: 1;
        transform: scale(1) translateX(0);
      }

      .capsule-slider {
        position: relative;
        width: 100%;
        height: 100%;
        overflow: hidden;
        cursor: ns-resize;
        user-select: none;
        touch-action: none;
        outline: none;
        border-radius: 88px;
        transform: scale(1);
        background: color-mix(
          in srgb,
          var(--m3e-group-accent, #ffe066) 22%,
          var(--md-sys-color-surface-container-highest, #303036)
        );
        transition:
          border-radius var(--m3e-spring-bouncy),
          transform var(--m3e-spring-bouncy),
          background-color var(--m3e-spring-effects-default);
      }

      .capsule-wrapper.is-off .capsule-slider {
        border-radius: 28px;
        transform: scale(0.94, 0.96);
        background: var(--md-sys-color-surface-container-highest, #303036);
        cursor: pointer;
      }

      .capsule-slider:focus-visible {
        outline: 2px solid var(--md-sys-color-primary, #4c5c92);
        outline-offset: 4px;
      }

      .capsule-fill {
        position: absolute;
        inset-inline: 0;
        bottom: 0;
        height: var(--fill-pct, 0%);
        background: var(--m3e-group-accent, #ffe066);
        opacity: 1;
        transition:
          height var(--m3e-spring-spatial-default),
          opacity var(--m3e-spring-effects-fast),
          background-color var(--m3e-spring-effects-default);
      }

      .capsule-wrapper.is-off .capsule-fill {
        opacity: 0;
      }

      .capsule-wrapper.is-dragging .capsule-fill,
      .capsule-wrapper.is-dragging .sun-filled {
        transition: background-color var(--m3e-spring-effects-default);
      }

      .sun-layer {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding-bottom: 24px;
        pointer-events: none;
      }

      .sun-layer svg {
        width: 28px;
        height: 28px;
      }

      .sun-base {
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        opacity: 0.85;
      }

      .sun-filled {
        color: #3d2f00;
        clip-path: inset(calc(100% - var(--fill-pct, 0%)) 0 0 0);
        transition: clip-path var(--m3e-spring-spatial-default);
      }

      .readout {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        min-height: 48px;
      }

      .readout-value {
        font-size: 24px;
        font-weight: 500;
        line-height: 30px;
        font-variant-numeric: tabular-nums;
      }

      .readout-label {
        font-size: 13px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        transition: opacity var(--m3e-spring-effects-fast);
      }

      .readout-label.hidden {
        opacity: 0;
      }

      .popup-child-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px;
        --ha-card-background: var(--md-sys-color-surface-container-high, #24252d);
        --ha-card-box-shadow: none;
        --ha-card-border-width: 0px;
        --m3e-card-border-radius: 24px;
      }

      @media (max-width: 600px) {
        dialog.group-dialog {
          position: fixed;
          inset: auto 0 0 0;
          width: 100vw;
          max-width: 100vw;
          max-height: 100dvh;
          margin: auto 0 0 0;
          border-radius: 0;
          overflow: visible;
        }

        .dialog-surface {
          border-radius: 28px 28px 0 0;
          clip-path: inset(0 round 28px 28px 0 0);
          max-height: 100dvh;
          box-shadow: none;
          --m3e-header-bleed-x: 16px;
          --m3e-header-bleed-top: 18px;
          padding: 18px 16px calc(24px + env(safe-area-inset-bottom, 0px));
        }

        dialog.group-dialog.is-fullscreen-sheet .dialog-surface {
          border-radius: 0;
          clip-path: none;
          --m3e-header-bleed-top: calc(18px + env(safe-area-inset-top, 0px));
          padding-top: var(--m3e-header-bleed-top);
        }
      }

      dialog.group-dialog.is-fullscreen {
        position: fixed;
        inset: 0;
        margin: 0;
        width: 100vw;
        max-width: 100vw;
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
      }

      dialog.group-dialog.is-fullscreen .dialog-surface {
        width: 100%;
        height: 100%;
        max-height: 100dvh;
        border-radius: 0;
        clip-path: none;
        box-shadow: none;
        --m3e-header-bleed-top: calc(18px + env(safe-area-inset-top, 0px));
        padding-top: var(--m3e-header-bleed-top);
      }

      @media (min-width: 768px) {
        dialog.group-dialog.is-wide-2pane {
          --m3e-pane-cols: 280px 1fr;
          --m3e-pane-gap: 28px;
        }

        dialog.group-dialog[open].has-side-pane .child-sheet.m3e-side-pane {
          width: 380px;
          flex: 0 0 380px;
          max-width: 380px;
        }

        .child-icon-btn .icon-mobile {
          display: none;
        }

        .child-icon-btn .icon-desktop {
          display: block;
        }
      }

      .child-sheet-backdrop {
        position: fixed;
        inset: 0;
        z-index: 40;
        background: rgba(0, 0, 0, 0.48);
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }

      .child-sheet {
        width: 100%;
        max-width: 440px;
        max-height: 88dvh;
        background: var(--md-sys-color-surface, #131316);
        color: var(--md-sys-color-on-surface, #e3e2e6);
        border-radius: 28px 28px 0 0;
        padding: 12px 20px calc(24px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        gap: 16px;
        overflow-y: auto;
      }

      .child-pane-header {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .child-icon-btn {
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: var(--md-sys-color-on-surface, #e3e2e6);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
      }

      .child-icon-btn .icon-desktop {
        display: none;
      }

      .child-pane-titles {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }

      .child-pane-title {
        font-size: 18px;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .child-pane-sub {
        font-size: 12px;
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
      }

      .child-power-btn {
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 50%;
        background: var(--md-sys-color-surface-container-highest, #343438);
        color: var(--md-sys-color-on-surface-variant, #c4c6d0);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
      }

      .child-power-btn.is-on {
        background: var(--md-sys-color-primary-container, #3f4f85);
        color: var(--md-sys-color-on-primary-container, #dce1ff);
      }

      .child-capsule-stage {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }

      .child-capsule-stage .capsule-wrapper {
        width: 144px;
        height: 240px;
      }

      .child-swatch-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: 10px;
      }

      .child-swatch-btn {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        border: 2px solid color-mix(in srgb, var(--md-sys-color-outline, #8f909a) 30%, transparent);
        cursor: pointer;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-light-group-card': M3ELightGroupCard;
  }
}
