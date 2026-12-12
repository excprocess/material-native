import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant, M3ETodoCardConfig } from '../types/home-assistant';
import { m3eBaseStyles, m3eDialogStyles } from '../styles/m3e-tokens';
import { openModalDialog, closeModalDialog, forceCloseDialog } from '../utils/dialog-motion';
import { guardDialogTouchMove } from '../utils/scroll-lock';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';

// HA TodoEntityFeature bitmask
const TODO_FEATURE_CREATE = 1;
const TODO_FEATURE_DELETE = 2;
const TODO_FEATURE_UPDATE = 4;

const SWIPE_OPEN_X = -108;
const SWIPE_OPEN_SINGLE_X = -56;

interface HaTodoItemRaw {
  uid?: string;
  summary?: string;
  status?: 'needs_action' | 'completed' | string;
  due?: string;
  description?: string;
}

interface TodoItem {
  key: string;
  uid?: string;
  entityId: string;
  summary: string;
  dueLabel: string;
}

interface TodoListMeta {
  entityId: string;
  name: string;
  icon: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

interface TodoDraft {
  mode: 'create' | 'edit';
  entityId: string;
  uid?: string;
  originalSummary?: string;
  summary: string;
}

function inferListIcon(entityId: string, name: string, attrIcon?: string): string {
  if (attrIcon) return attrIcon;
  const text = `${entityId} ${name}`.toLowerCase();
  if (/spesa|shop|grocer|market|supermercat/.test(text)) return 'mdi:cart-outline';
  if (/casa|home|house/.test(text)) return 'mdi:home-outline';
  if (/lavoro|work|office|ufficio/.test(text)) return 'mdi:briefcase-outline';
  return 'mdi:format-list-checks';
}

@customElement('m3e-todo-card')
export class M3ETodoCard extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;
  @state() private _config?: M3ETodoCardConfig;

  @state() private _itemsByList: Record<string, TodoItem[]> = {};
  @state() private _completedByList: Record<string, TodoItem[]> = {};
  @state() private _expandedLists: Record<string, boolean> = {};
  @state() private _expandedCompleted: Record<string, boolean> = {};
  @state() private _openSwipeKey: string | null = null;
  @state() private _togglingKey: string | null = null;
  @state() private _loading = false;

  @state() private _popupOpen = false;
  @state() private _isClosing = false;
  @state() private _draft: TodoDraft | null = null;
  @state() private _saving = false;
  @state() private _popupError = '';

  @query('dialog.m3e-dialog') private _dialogEl?: HTMLDialogElement;
  @query('.m3e-dialog-surface') private _surfaceEl?: HTMLElement;
  @query('#todo-name-input') private _nameInputEl?: HTMLInputElement;

  private _lastStateSignature = '';
  private _fetchInFlight = false;
  private _completeTimer: number | null = null;
  private _suppressNextClick = false;
  private _swipeDrag: {
    key: string;
    openX: number;
    startX: number;
    baseX: number;
    currentX: number;
    moved: boolean;
    lastX: number;
    lastTime: number;
    velocityX: number;
    rowEl: HTMLElement;
    liEl: HTMLElement;
  } | null = null;

  public static getConfigElement(): HTMLElement {
    void import('../editors/m3e-todo-card-editor');
    return document.createElement('m3e-todo-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3ETodoCardConfig {
    const todos = hass
      ? Object.keys(hass.states).filter((id) => id.startsWith('todo.')).slice(0, 3)
      : [];
    return {
      type: 'custom:m3e-todo-card',
      entities: todos,
      show_add_button: true,
    };
  }

  public setConfig(config: M3ETodoCardConfig): void {
    this._config = {
      show_add_button: true,
      ...config,
    };
    this._lastStateSignature = '';
  }

  public getCardSize(): number {
    return 5;
  }

  public getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto',
    };
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    if (this._completeTimer !== null) {
      window.clearTimeout(this._completeTimer);
      this._completeTimer = null;
    }
    forceCloseDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
      this._isClosing = false;
    });
  }

  protected updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('hass') || changed.has('_config')) {
      this._maybeRefreshLists();
    }
  }

  private get _isIt(): boolean {
    return getLocale(this.hass) === 'it';
  }

  private _getListMetas(): TodoListMeta[] {
    if (!this.hass) return [];
    const configured = [
      ...(Array.isArray(this._config?.entities) ? this._config!.entities : []),
      ...(this._config?.entity ? [this._config.entity] : []),
    ].filter((id) => Boolean(id) && id.startsWith('todo.'));

    const ids =
      configured.length > 0
        ? Array.from(new Set(configured))
        : Object.keys(this.hass.states)
            .filter((id) => id.startsWith('todo.'))
            .sort();

    return ids.map((entityId) => {
      const st: HassEntity | undefined = this.hass?.states[entityId];
      const features = Number(st?.attributes?.supported_features ?? 0);
      const name = String(st?.attributes?.friendly_name || entityId.replace(/^todo\./, ''));
      const attrIcon = st?.attributes?.icon as string | undefined;
      return {
        entityId,
        name,
        icon: inferListIcon(entityId, name, attrIcon),
        canCreate: (features & TODO_FEATURE_CREATE) !== 0,
        canUpdate: (features & TODO_FEATURE_UPDATE) !== 0,
        canDelete: (features & TODO_FEATURE_DELETE) !== 0,
      };
    });
  }

  private _computeStateSignature(metas: TodoListMeta[]): string {
    return metas
      .map((m) => {
        const st = this.hass?.states[m.entityId];
        return `${m.entityId}:${st?.state ?? ''}:${st?.last_updated ?? ''}`;
      })
      .join('|');
  }

  private async _maybeRefreshLists(force = false): Promise<void> {
    if (!this.hass || typeof this.hass.callWS !== 'function') return;
    const metas = this._getListMetas();
    if (metas.length === 0) {
      this._itemsByList = {};
      return;
    }

    const sig = this._computeStateSignature(metas);
    if (!force && sig === this._lastStateSignature) return;
    if (this._fetchInFlight && !force) return;

    this._lastStateSignature = sig;
    this._fetchInFlight = true;
    this._loading = true;

    try {
      const results = await Promise.all(
        metas.map(async (meta) => {
          try {
            const res = await this.hass!.callWS!<{ items?: HaTodoItemRaw[] }>({
              type: 'todo/item/list',
              entity_id: meta.entityId,
            });
            const rawItems = Array.isArray(res?.items) ? res.items : [];
            const active: TodoItem[] = [];
            const completed: TodoItem[] = [];
            rawItems.forEach((raw, idx) => {
              const summary = String(raw.summary ?? '').trim();
              const item: TodoItem = {
                key: `${meta.entityId}::${raw.uid || idx}::${summary}`,
                uid: raw.uid,
                entityId: meta.entityId,
                summary,
                dueLabel: this._formatDue(raw.due),
              };
              if (raw.status === 'completed') completed.push(item);
              else active.push(item);
            });
            return { entityId: meta.entityId, active, completed };
          } catch {
            return { entityId: meta.entityId, active: [] as TodoItem[], completed: [] as TodoItem[] };
          }
        }),
      );

      const nextActive: Record<string, TodoItem[]> = {};
      const nextCompleted: Record<string, TodoItem[]> = {};
      for (const { entityId, active, completed } of results) {
        nextActive[entityId] = active;
        nextCompleted[entityId] = completed;
      }
      this._itemsByList = nextActive;
      this._completedByList = nextCompleted;
    } finally {
      this._loading = false;
      this._fetchInFlight = false;
    }
  }

  private _formatDue(due?: string): string {
    if (!due) return '';
    const d = new Date(due);
    if (Number.isNaN(d.getTime())) return due;
    const it = this._isIt;
    const today = new Date();
    const sameDay =
      d.getFullYear() === today.getFullYear() &&
      d.getMonth() === today.getMonth() &&
      d.getDate() === today.getDate();
    if (sameDay) return it ? 'Oggi' : 'Today';

    const hasTime = due.includes('T');
    const months = it
      ? ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const datePart = `${d.getDate()} ${months[d.getMonth()]}`;
    if (!hasTime) return datePart;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${datePart} ${hh}:${mm}`;
  }

  private _toggleGroup(entityId: string): void {
    const current = this._expandedLists[entityId] !== false;
    this._expandedLists = {
      ...this._expandedLists,
      [entityId]: !current,
    };
  }

  private _toggleCompletedGroup(entityId: string): void {
    const current = Boolean(this._expandedCompleted[entityId]);
    this._expandedCompleted = {
      ...this._expandedCompleted,
      [entityId]: !current,
    };
  }

  // --- Complete / Restore / Delete / Save ---

  private _toggleItemStatus(item: TodoItem, toCompleted: boolean): void {
    if (!this.hass || this._togglingKey) return;
    this._togglingKey = item.key;
    this._openSwipeKey = null;

    this._completeTimer = window.setTimeout(async () => {
      this._completeTimer = null;
      try {
        await this.hass!.callService('todo', 'update_item', {
          entity_id: item.entityId,
          item: item.uid || item.summary,
          status: toCompleted ? 'completed' : 'needs_action',
        });
        await this._maybeRefreshLists(true);
      } finally {
        this._togglingKey = null;
      }
    }, 300);
  }

  private async _deleteItem(item: TodoItem): Promise<void> {
    if (!this.hass) return;
    this._openSwipeKey = null;
    await this.hass.callService('todo', 'remove_item', {
      entity_id: item.entityId,
      item: item.uid || item.summary,
    });
    await this._maybeRefreshLists(true);
  }

  private async _saveDraft(): Promise<void> {
    if (!this.hass || !this._draft || this._saving) return;
    const it = this._isIt;
    const summary = this._draft.summary.trim();
    if (!summary) {
      this._popupError = it ? 'Inserisci il nome dell’attività' : 'Enter a task name';
      this._nameInputEl?.focus();
      return;
    }

    this._saving = true;
    this._popupError = '';

    try {
      if (this._draft.mode === 'create') {
        await this.hass.callService('todo', 'add_item', {
          entity_id: this._draft.entityId,
          item: summary,
        });
      } else {
        await this.hass.callService('todo', 'update_item', {
          entity_id: this._draft.entityId,
          item: this._draft.uid || this._draft.originalSummary || summary,
          rename: summary,
        });
      }
      await this._maybeRefreshLists(true);
      this._closePopup();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      this._popupError = msg || (it ? 'Errore durante il salvataggio' : 'Failed to save task');
    } finally {
      this._saving = false;
    }
  }

  // --- Swipe Quick Actions (60fps direct transform + spring release) ---

  private _onRowPointerDown(e: PointerEvent, rowKey: string, openX: number): void {
    if (e.button !== 0) return;
    const rowEl = e.currentTarget as HTMLElement;
    const liEl = rowEl.parentElement as HTMLElement | null;
    if (!liEl) return;

    const isOpen = this._openSwipeKey === rowKey;
    const baseX = isOpen ? openX : 0;
    rowEl.style.transition = 'none';
    rowEl.setPointerCapture(e.pointerId);

    this._swipeDrag = {
      key: rowKey,
      openX,
      startX: e.clientX,
      baseX,
      currentX: baseX,
      moved: false,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      rowEl,
      liEl,
    };
  }

  private _onRowPointerMove(e: PointerEvent): void {
    const drag = this._swipeDrag;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 6) drag.moved = true;

    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    let nextX = drag.baseX + dx;
    if (nextX > 0) {
      nextX = nextX * 0.15;
    } else if (nextX < drag.openX) {
      const overshot = nextX - drag.openX;
      nextX = drag.openX + overshot * 0.25;
    }

    drag.currentX = nextX;
    drag.rowEl.style.transform = `translate3d(${nextX.toFixed(1)}px, 0, 0)`;
    const progress = Math.max(0, Math.min(1, -nextX / Math.abs(drag.openX)));
    drag.liEl.style.setProperty('--swipe-progress', progress.toFixed(3));
  }

  private _onRowPointerUp(_e: PointerEvent): void {
    const drag = this._swipeDrag;
    if (!drag) return;
    this._swipeDrag = null;
    drag.rowEl.style.transition = '';

    const wasOpen = this._openSwipeKey === drag.key;
    if (!drag.moved) {
      if (wasOpen) {
        this._openSwipeKey = null;
        this._suppressNextClick = true;
      }
      return;
    }

    this._suppressNextClick = true;
    const shouldOpen = drag.currentX < drag.openX * 0.45 || drag.velocityX < -0.35;
    this._openSwipeKey = shouldOpen ? drag.key : null;
    const targetX = shouldOpen ? drag.openX : 0;
    drag.rowEl.style.transform = `translate3d(${targetX}px, 0, 0)`;
    drag.liEl.style.setProperty('--swipe-progress', shouldOpen ? '1' : '0');
  }

  private _onRowPointerCancel(): void {
    const drag = this._swipeDrag;
    if (!drag) return;
    this._swipeDrag = null;
    drag.rowEl.style.transition = '';
    const isOpen = this._openSwipeKey === drag.key;
    drag.rowEl.style.transform = `translate3d(${isOpen ? drag.openX : 0}px, 0, 0)`;
    drag.liEl.style.setProperty('--swipe-progress', isOpen ? '1' : '0');
  }

  // --- Popup Open / Close ---

  private async _openEditPopup(item: TodoItem, originRect?: DOMRect): Promise<void> {
    this._draft = {
      mode: 'edit',
      entityId: item.entityId,
      uid: item.uid,
      originalSummary: item.summary,
      summary: item.summary,
    };
    this._popupError = '';
    await this._showDialog(originRect);
  }

  private async _openCreatePopup(originRect?: DOMRect): Promise<void> {
    const metas = this._getListMetas();
    const writable = metas.find((m) => m.canCreate) ?? metas[0];
    if (!writable) return;

    this._draft = {
      mode: 'create',
      entityId: writable.entityId,
      summary: '',
    };
    this._popupError = '';
    await this._showDialog(originRect);
  }

  private async _showDialog(originRect?: DOMRect): Promise<void> {
    this._popupOpen = true;
    this._isClosing = false;
    await this.updateComplete;
    if (this._dialogEl && this._surfaceEl) {
      openModalDialog(this._dialogEl, this._surfaceEl, {
        originRect,
        onRequestClose: () => this._closePopup(),
        onForceReset: () => {
          this._popupOpen = false;
          this._isClosing = false;
        },
      });
    }
    this._nameInputEl?.focus();
  }

  private _closePopup(): void {
    if (!this._dialogEl || this._isClosing) return;
    this._isClosing = true;
    closeModalDialog(this._dialogEl, this._surfaceEl ?? null, () => {
      this._popupOpen = false;
      this._isClosing = false;
      this._draft = null;
    });
  }

  // --- Rendering ---

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;
    const metas = this._getListMetas();
    const nonEmpty = metas.filter(
      (m) =>
        (this._itemsByList[m.entityId]?.length ?? 0) +
          (this._completedByList[m.entityId]?.length ?? 0) >
        0,
    );
    const totalCount = nonEmpty.reduce(
      (sum, m) => sum + (this._itemsByList[m.entityId]?.length ?? 0),
      0,
    );

    const cardTitle = this._config.title?.trim() || (it ? 'Attività' : 'To-do');
    const subtitle = this._loading
      ? '...'
      : totalCount === 0
        ? it
          ? 'Tutte completate'
          : 'All completed'
        : totalCount === 1
          ? it
            ? '1 da completare'
            : '1 remaining'
          : it
            ? `${totalCount} da completare`
            : `${totalCount} remaining`;

    const canAnyCreate =
      this._config.show_add_button !== false && metas.some((m) => m.canCreate);

    return html`
      <ha-card class="m3e-card">
        <header class="todo-header">
          <div class="todo-header-text">
            <h2 class="todo-title">${cardTitle}</h2>
            <p class="todo-subtitle">${subtitle}</p>
          </div>

          ${canAnyCreate
            ? html`
                <button
                  type="button"
                  class="add-fab-btn"
                  aria-label=${it ? 'Aggiungi attività' : 'Add task'}
                  @pointerdown=${m3ePress}
                  @click=${(e: MouseEvent) =>
                    this._openCreatePopup((e.currentTarget as HTMLElement).getBoundingClientRect())}
                >
                  <ha-icon icon="mdi:plus"></ha-icon>
                </button>
              `
            : nothing}
        </header>

        <section class="todo-groups" aria-label=${it ? 'Liste attività' : 'To-do lists'}>
          ${nonEmpty.length === 0
            ? html`
                <div class="empty-state">
                  <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                  <span>${it ? 'Nessuna attività in sospeso' : 'No pending tasks'}</span>
                </div>
              `
            : nonEmpty.map((meta) => this._renderListGroup(meta))}
        </section>
      </ha-card>

      ${this._renderPopup(metas)}
    `;
  }

  private _renderListGroup(meta: TodoListMeta) {
    const it = this._isIt;
    const items = this._itemsByList[meta.entityId] || [];
    const completed = this._completedByList[meta.entityId] || [];
    const isExpanded = this._expandedLists[meta.entityId] !== false;
    const isCompletedOpen = Boolean(this._expandedCompleted[meta.entityId]);
    const hasCompleted = completed.length > 0;

    return html`
      <div class="todo-group">
        <button
          type="button"
          class="todo-group-header ${isExpanded ? 'expanded' : 'collapsed'}"
          aria-expanded=${String(isExpanded)}
          @click=${() => this._toggleGroup(meta.entityId)}
        >
          <span class="todo-group-title-wrap">
            <ha-icon class="todo-group-icon" icon=${meta.icon}></ha-icon>
            <span class="todo-group-name">${meta.name}</span>
            <span class="todo-group-count">(${items.length})</span>
          </span>
          <span class="todo-group-chevron-pill">
            <ha-icon class="todo-chevron ${isExpanded ? 'rotated' : ''}" icon="mdi:chevron-down"></ha-icon>
          </span>
        </button>

        <div class="todo-group-collapse ${isExpanded ? 'expanded' : ''}">
          <div class="todo-group-collapse-inner">
            ${items.length > 0
              ? html`
                  <ul class="todo-items-ul">
                    ${items.map((item, idx) =>
                      this._renderTodoRow(
                        meta,
                        item,
                        !hasCompleted && idx === items.length - 1 ? 'radius-bottom' : 'radius-mid',
                        false,
                      ),
                    )}
                  </ul>
                `
              : nothing}
            ${hasCompleted
              ? html`
                  <div class="completed-sub">
                    <button
                      type="button"
                      class="completed-header ${isCompletedOpen ? 'radius-mid' : 'radius-bottom'}"
                      aria-expanded=${String(isCompletedOpen)}
                      @click=${() => this._toggleCompletedGroup(meta.entityId)}
                    >
                      <span class="completed-header-label">
                        <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                        <span>${it ? 'Completate' : 'Completed'}</span>
                        <span class="todo-group-count">(${completed.length})</span>
                      </span>
                      <ha-icon
                        class="todo-chevron ${isCompletedOpen ? 'rotated' : ''}"
                        icon="mdi:chevron-down"
                      ></ha-icon>
                    </button>
                    <div class="todo-group-collapse ${isCompletedOpen ? 'expanded' : ''}">
                      <div class="todo-group-collapse-inner">
                        <ul class="todo-items-ul">
                          ${completed.map((item, idx) =>
                            this._renderTodoRow(
                              meta,
                              item,
                              idx === completed.length - 1 ? 'radius-bottom' : 'radius-mid',
                              true,
                            ),
                          )}
                        </ul>
                      </div>
                    </div>
                  </div>
                `
              : nothing}
          </div>
        </div>
      </div>
    `;
  }

  private _renderTodoRow(
    meta: TodoListMeta,
    item: TodoItem,
    radiusClass: string,
    isCompletedRow: boolean,
  ) {
    const it = this._isIt;
    const isSwiped = this._openSwipeKey === item.key;
    const isToggling = this._togglingKey === item.key;
    const isChecked = isCompletedRow ? !isToggling : isToggling;
    const openX = meta.canDelete ? SWIPE_OPEN_X : SWIPE_OPEN_SINGLE_X;

    return html`
      <li
        class="swipe-li ${isSwiped ? 'is-swiped' : ''}"
        style="--swipe-progress: ${isSwiped ? 1 : 0}"
      >
        <div class="swipe-actions">
          <button
            type="button"
            class="swipe-action-btn edit"
            aria-label=${it ? `Modifica ${item.summary}` : `Edit ${item.summary}`}
            @click=${(e: MouseEvent) => {
              e.stopPropagation();
              this._openSwipeKey = null;
              this._openEditPopup(item, (e.currentTarget as HTMLElement).getBoundingClientRect());
            }}
          >
            <ha-icon icon="mdi:pencil"></ha-icon>
          </button>
          ${meta.canDelete
            ? html`
                <button
                  type="button"
                  class="swipe-action-btn delete"
                  aria-label=${it ? `Elimina ${item.summary}` : `Delete ${item.summary}`}
                  @click=${(e: MouseEvent) => {
                    e.stopPropagation();
                    this._deleteItem(item);
                  }}
                >
                  <ha-icon icon="mdi:delete-outline"></ha-icon>
                </button>
              `
            : nothing}
        </div>

        <div
          class="swipe-row ${radiusClass} ${isChecked ? 'is-checked-row' : ''} ${isCompletedRow ? 'is-completed-item' : ''}"
          style="transform: translate3d(${isSwiped ? openX : 0}px, 0, 0)"
          @pointerdown=${(e: PointerEvent) => this._onRowPointerDown(e, item.key, openX)}
          @pointermove=${(e: PointerEvent) => this._onRowPointerMove(e)}
          @pointerup=${(e: PointerEvent) => this._onRowPointerUp(e)}
          @pointercancel=${() => this._onRowPointerCancel()}
          @click=${(e: MouseEvent) => {
            if (this._suppressNextClick) {
              this._suppressNextClick = false;
              return;
            }
            if (this._openSwipeKey === item.key) {
              this._openSwipeKey = null;
              return;
            }
            this._openEditPopup(item, (e.currentTarget as HTMLElement).getBoundingClientRect());
          }}
        >
          <div class="row-text-col">
            <span class="row-title ${isChecked ? 'line-through' : ''}">${item.summary}</span>
            ${item.dueLabel ? html`<span class="row-meta">${item.dueLabel}</span>` : nothing}
          </div>

          <button
            type="button"
            role="checkbox"
            class="m3e-check-btn ${isChecked ? 'is-checked' : ''}"
            aria-checked=${String(isChecked)}
            aria-label=${isCompletedRow
              ? it
                ? `Ripristina ${item.summary}`
                : `Restore ${item.summary}`
              : it
                ? `Completa ${item.summary}`
                : `Complete ${item.summary}`}
            @pointerdown=${(e: PointerEvent) => e.stopPropagation()}
            @click=${(e: MouseEvent) => {
              e.stopPropagation();
              this._toggleItemStatus(item, !isCompletedRow);
            }}
          >
            <span class="m3e-check-state-layer" aria-hidden="true"></span>
            <span class="m3e-check-box">
              <svg class="m3e-check-svg" viewBox="0 0 18 18" aria-hidden="true">
                <path class="m3e-check-path" d="M3.8 9.2L7.3 12.7L14.2 5.5" />
              </svg>
            </span>
          </button>
        </div>
      </li>
    `;
  }

  private _renderPopup(metas: TodoListMeta[]) {
    if (!this._popupOpen || !this._draft) return nothing;
    const it = this._isIt;
    const draft = this._draft;
    const sourceMeta = metas.find((m) => m.entityId === draft.entityId);
    const writableMetas = metas.filter((m) => m.canCreate);

    return html`
      <dialog
        class="m3e-dialog"
        @cancel=${(e: Event) => {
          e.preventDefault();
          this._closePopup();
        }}
        @click=${(e: MouseEvent) => {
          if (e.target === this._dialogEl) this._closePopup();
        }}
      >
        <div
          class="m3e-dialog-surface todo-dialog-surface"
          @touchmove=${(e: TouchEvent) => guardDialogTouchMove(e, this._dialogEl)}
        >
          <header class="popup-header">
            <div class="popup-header-left">
              <button
                type="button"
                class="m3e-close-btn popup-close-btn"
                aria-label=${it ? 'Chiudi' : 'Close'}
                @click=${() => this._closePopup()}
              >
                <ha-icon icon="mdi:close"></ha-icon>
              </button>
              <h2 class="popup-title">
                ${draft.mode === 'create'
                  ? it
                    ? 'Nuova attività'
                    : 'New task'
                  : it
                    ? 'Modifica attività'
                    : 'Edit task'}
              </h2>
            </div>

            <button
              type="button"
              class="popup-save-btn"
              ?disabled=${this._saving}
              @click=${() => this._saveDraft()}
            >
              ${this._saving
                ? it
                  ? 'Salvo...'
                  : 'Saving...'
                : it
                  ? 'Salva'
                  : 'Save'}
            </button>
          </header>

          ${draft.mode === 'create' && writableMetas.length > 1
            ? html`
                <div class="list-pills-row">
                  ${writableMetas.map(
                    (m) => html`
                      <button
                        type="button"
                        class="list-select-pill ${draft.entityId === m.entityId ? 'active' : ''}"
                        @click=${() => {
                          this._draft = { ...draft, entityId: m.entityId };
                        }}
                      >
                        <ha-icon icon=${m.icon}></ha-icon>
                        <span>${m.name}</span>
                      </button>
                    `,
                  )}
                </div>
              `
            : nothing}

          <label class="field-group">
            <div class="m3-filled-field">
              <span class="m3-field-label">${it ? 'Nome attività' : 'Task name'}</span>
              <input
                id="todo-name-input"
                type="text"
                .value=${draft.summary}
                placeholder=${it ? 'Inserisci nome' : 'Enter name'}
                @input=${(e: InputEvent) => {
                  this._draft = { ...draft, summary: (e.target as HTMLInputElement).value };
                }}
                @keydown=${(e: KeyboardEvent) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    this._saveDraft();
                  }
                }}
              />
            </div>
            ${sourceMeta
              ? html`<span class="field-hint">${sourceMeta.name}</span>`
              : nothing}
          </label>

          ${this._popupError
            ? html`<div class="popup-error">${this._popupError}</div>`
            : nothing}
        </div>
      </dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    m3eDialogStyles,
    css`
      ha-card.m3e-card {
        background: var(--ha-card-background, var(--md-sys-color-surface, #131317));
        color: var(--md-sys-color-on-surface, #e4e2e7);
        border-radius: var(--m3e-corner-xl, 28px);
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 16px;
        box-shadow: var(--ha-card-box-shadow, none);
        border: var(--ha-card-border-width, 0px) solid var(--ha-card-border-color, transparent);
      }

      /* Header */
      .todo-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .todo-header-text {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .todo-title {
        margin: 0;
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        color: var(--md-sys-color-on-surface, #e4e2e7);
      }

      .todo-subtitle {
        margin: 2px 0 0;
        font-size: 14px;
        line-height: 20px;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .add-fab-btn {
        position: relative;
        overflow: hidden;
        user-select: none;
        appearance: none;
        width: 68px;
        height: 48px;
        border: 0;
        padding: 0;
        border-radius: 24px;
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
        display: grid;
        place-items: center;
        flex-shrink: 0;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition:
          transform var(--m3e-spring-spatial-fast),
          border-radius 160ms cubic-bezier(0.2, 0, 0, 1),
          background-color var(--m3e-spring-effects-default),
          color var(--m3e-spring-effects-default);
      }

      .add-fab-btn:hover {
        background: color-mix(
          in srgb,
          var(--md-sys-color-on-primary-container, #ced7ff) 8%,
          var(--md-sys-color-primary-container, #4c5c92)
        );
      }

      .add-fab-btn.is-pressed,
      .add-fab-btn:active {
        transform: scale(0.92);
        border-radius: 16px;
      }

      .add-fab-btn ha-icon {
        position: relative;
        z-index: 1;
        --mdc-icon-size: 26px;
        pointer-events: none;
      }

      /* Groups */
      .todo-groups {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .todo-group {
        display: flex;
        flex-direction: column;
      }

      .todo-group-header {
        appearance: none;
        border: none;
        width: 100%;
        min-height: 54px;
        padding: 8px 16px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        cursor: pointer;
        transition:
          border-radius 320ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .todo-group-header:hover {
        background: var(--md-sys-color-surface-container-highest, #343438);
      }

      .todo-group-header.expanded {
        border-radius: 20px 20px 4px 4px;
      }

      .todo-group-header.collapsed {
        border-radius: 20px;
      }

      .todo-group-title-wrap {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .todo-group-icon {
        --mdc-icon-size: 20px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        flex-shrink: 0;
      }

      .todo-group-name {
        font-size: 14.5px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .todo-group-count {
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .todo-group-chevron-pill {
        width: 32px;
        height: 32px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container, #1f1f23);
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .todo-chevron {
        --mdc-icon-size: 20px;
        transition: transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1));
      }

      .todo-chevron.rotated {
        transform: rotate(180deg);
      }

      .todo-group-collapse {
        display: grid;
        grid-template-rows: 0fr;
        opacity: 0;
        transition:
          grid-template-rows 340ms cubic-bezier(0.2, 0, 0, 1),
          opacity 240ms cubic-bezier(0.2, 0, 0, 1),
          margin-top 340ms cubic-bezier(0.2, 0, 0, 1);
      }

      .todo-group-collapse.expanded {
        grid-template-rows: 1fr;
        opacity: 1;
        margin-top: 2px;
      }

      .todo-group-collapse-inner {
        overflow: hidden;
      }

      .todo-items-ul {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      /* Swipe Row + Quick Actions */
      .swipe-li {
        position: relative;
        overflow: hidden;
        user-select: none;
        --swipe-progress: 0;
      }

      .swipe-actions {
        position: absolute;
        top: 0;
        bottom: 0;
        right: 0;
        display: flex;
        align-items: center;
        gap: 6px;
        padding-left: 8px;
      }

      .swipe-action-btn {
        appearance: none;
        border: none;
        width: 48px;
        height: 48px;
        border-radius: 9999px;
        display: grid;
        place-items: center;
        cursor: pointer;
        opacity: var(--swipe-progress, 0);
        transform: scale(calc(0.65 + 0.35 * var(--swipe-progress, 0)));
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1)),
          opacity 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .swipe-action-btn.edit {
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #afb4ce);
      }

      .swipe-action-btn.delete {
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
      }

      .swipe-row {
        position: relative;
        z-index: 1;
        min-height: 54px;
        padding: 8px 8px 8px 16px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface, #e4e2e7);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        touch-action: pan-y;
        cursor: pointer;
        transition:
          transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1)),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .swipe-row:hover {
        background: var(--md-sys-color-surface-container-highest, #343438);
      }

      .swipe-row.is-checked-row {
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #afb4ce);
      }

      .swipe-row.is-completed-item {
        background: var(--md-sys-color-surface-container, #1f1f23);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .swipe-row.is-completed-item:hover {
        background: var(--md-sys-color-surface-container-high, #292a2e);
      }

      .completed-sub {
        display: flex;
        flex-direction: column;
        margin-top: 2px;
      }

      .completed-header {
        appearance: none;
        border: none;
        width: 100%;
        min-height: 44px;
        padding: 6px 16px;
        background: var(--md-sys-color-surface-container, #1f1f23);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        cursor: pointer;
        font-size: 13px;
        font-weight: 500;
        transition:
          border-radius 320ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .completed-header:hover {
        background: var(--md-sys-color-surface-container-high, #292a2e);
      }

      .completed-header-label {
        display: flex;
        align-items: center;
        gap: 10px;
        --mdc-icon-size: 18px;
      }

      .radius-mid {
        border-radius: 4px;
      }
      .radius-bottom {
        border-radius: 4px 4px 20px 20px;
      }

      .row-text-col {
        display: flex;
        flex-direction: column;
        flex: 1;
        min-width: 0;
      }

      .row-title {
        font-size: 14.5px;
        font-weight: 600;
        line-height: 18px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .row-title.line-through {
        text-decoration: line-through;
      }

      .row-meta {
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .empty-state {
        min-height: 56px;
        padding: 12px 16px;
        border-radius: 20px;
        background: var(--md-sys-color-surface-container-low, #1b1b1f);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 14px;
      }

      /* Edit / Create To-do Popup */
      .todo-dialog-surface {
        padding: 20px 20px 24px;
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      .popup-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .popup-header-left {
        display: flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }

      .popup-close-btn {
        margin-left: -8px;
      }

      .popup-title {
        margin: 0;
        font-size: 20px;
        font-weight: 500;
        line-height: 24px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .popup-save-btn {
        appearance: none;
        border: none;
        min-height: 40px;
        padding: 0 18px;
        border-radius: 9999px;
        background: var(--md-sys-color-primary-container, #4c5c92);
        color: var(--md-sys-color-on-primary-container, #ced7ff);
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        transition: transform var(--m3e-spring-spatial-fast, 350ms cubic-bezier(0.34, 1.45, 0.64, 1));
      }

      .popup-save-btn:active:not(:disabled) {
        transform: scale(0.95);
      }

      .list-pills-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .list-select-pill {
        appearance: none;
        border: none;
        min-height: 36px;
        padding: 0 12px;
        border-radius: 12px;
        background: var(--md-sys-color-surface-container-high, #292a2e);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        font-size: 12.5px;
        font-weight: 500;
        display: flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        --mdc-icon-size: 16px;
      }

      .list-select-pill.active {
        border-radius: 9999px;
        background: var(--md-sys-color-secondary-container, #40465c);
        color: var(--md-sys-color-on-secondary-container, #afb4ce);
      }

      .field-group {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .m3-filled-field {
        background: var(--md-sys-color-surface-container-highest, #343438);
        border-radius: 4px 4px 0 0;
        border-bottom: 1px solid var(--md-sys-color-on-surface-variant, #c5c6d1);
        padding: 8px 16px 6px;
        min-height: 56px;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }

      .m3-filled-field:focus-within {
        border-bottom: 2px solid var(--md-sys-color-primary, #b5c4ff);
      }

      .m3-field-label {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .m3-filled-field:focus-within .m3-field-label {
        color: var(--md-sys-color-primary, #b5c4ff);
      }

      .m3-filled-field input {
        width: 100%;
        background: transparent;
        border: 0;
        outline: none;
        padding: 2px 0 0;
        font-size: 16px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        font-family: inherit;
      }

      .field-hint {
        font-size: 12px;
        font-weight: 500;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        padding: 0 16px;
      }

      .popup-error {
        font-size: 13px;
        color: var(--md-sys-color-error, #ffb4ab);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'm3e-todo-card': M3ETodoCard;
  }
}
