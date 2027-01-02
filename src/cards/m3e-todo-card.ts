import { LitElement, css, html, nothing } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import type { HassEntity, HomeAssistant, M3ETodoCardConfig } from '../types/home-assistant';
import { m3eBaseStyles } from '../styles/m3e-tokens';
import { getLocale } from '../utils/i18n';
import { m3ePress } from '../utils/m3e-press';
import { SwipeRowController } from '../utils/swipe-row';
import '../components/m3e-dialog';
import '../components/m3e-popup-header';
import '../components/m3e-checkbox';
import '../components/m3e-confirm-dialog';
import { openM3EDatePicker } from '../utils/datetime-pickers';

// HA TodoEntityFeature bitmask
const TODO_FEATURE_CREATE = 1;
const TODO_FEATURE_DELETE = 2;
const TODO_FEATURE_UPDATE = 4;
const TODO_FEATURE_SET_DUE_DATE = 16;
const TODO_FEATURE_SET_DUE_DATETIME = 32;
const TODO_FEATURE_SET_DESCRIPTION = 64;

const SWIPE_OPEN_X = -108;
const SWIPE_OPEN_SINGLE_X = -56;

interface HaTodoItemRaw {
  uid?: string;
  summary?: string;
  status?: 'needs_action' | 'completed' | string;
  due?: string;
  description?: string;
}

type DueKind = 'overdue' | 'today' | 'tomorrow' | 'future' | '';

interface TodoItem {
  key: string;
  uid?: string;
  entityId: string;
  summary: string;
  description: string;
  dueRaw: string;
  dueDateInput: string;
  dueLabel: string;
  dueKind: DueKind;
  dueSortMs: number;
}

interface TodoListMeta {
  entityId: string;
  name: string;
  icon: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canSetDue: boolean;
  canSetDescription: boolean;
  hasKnownFeatures: boolean;
}

interface TodoDraft {
  mode: 'create' | 'edit';
  entityId: string;
  uid?: string;
  originalSummary?: string;
  summary: string;
  dueDate: string; // YYYY-MM-DD or ''
  description: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseDueDate(raw?: string): {
  date: Date;
  hasTime: boolean;
  dateKey: string;
} | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-').map(Number);
    return { date: new Date(y, (m || 1) - 1, d || 1), hasTime: false, dateKey: s };
  }
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return null;
  return { date: d, hasTime: true, dateKey: toIsoDateKey(d) };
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
  @state() private _selectedListFilter: string | null = null;
  @state() private _togglingKey: string | null = null;
  @state() private _loading = false;

  @state() private _popupOpen = false;
  @state() private _popupMounted = false;
  @state() private _popupOriginRect: DOMRect | null = null;
  @state() private _draft: TodoDraft | null = null;
  @state() private _saving = false;
  @state() private _popupError = '';

  @state() private _clearConfirmMeta: TodoListMeta | null = null;
  @state() private _clearingCompleted = false;

  @query('#todo-name-input') private _nameInputEl?: HTMLInputElement;

  private _lastStateSignature = '';
  private _fetchInFlight = false;
  private _completeTimer: number | null = null;
  private _todoUnsubs = new Map<string, () => void>();
  private _todoSubSig = '';
  private readonly _swipe = new SwipeRowController(this);

  public static async getConfigElement(): Promise<HTMLElement> {
    await import('../editors/m3e-todo-card-editor');
    return document.createElement('m3e-todo-card-editor');
  }

  public static getStubConfig(hass?: HomeAssistant): M3ETodoCardConfig {
    const todos = hass
      ? Object.keys(hass.states).filter((id) => id.startsWith('todo.')).slice(0, 3)
      : [];
    return {
      type: 'custom:m3e-todo-card',
      entities: todos,
      sort_order: 'default',
      show_due: true,
      show_description: true,
      show_add_button: true,
    };
  }

  public setConfig(config: M3ETodoCardConfig): void {
    this._config = {
      sort_order: 'default',
      show_due: true,
      show_description: true,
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

  public connectedCallback(): void {
    super.connectedCallback();
    this._syncTodoSubscriptions();
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._teardownTodoSubscriptions();
    if (this._completeTimer !== null) {
      window.clearTimeout(this._completeTimer);
      this._completeTimer = null;
    }
    this._popupOpen = false;
    this._popupMounted = false;
    this._clearConfirmMeta = null;
  }

  protected updated(changed: Map<string, unknown>): void {
    super.updated(changed);
    if (changed.has('hass') || changed.has('_config')) {
      this._syncTodoSubscriptions();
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
        canSetDue:
          (features & TODO_FEATURE_SET_DUE_DATE) !== 0 ||
          (features & TODO_FEATURE_SET_DUE_DATETIME) !== 0,
        canSetDescription: (features & TODO_FEATURE_SET_DESCRIPTION) !== 0,
        hasKnownFeatures: features > 0,
      };
    });
  }

  private _teardownTodoSubscriptions(): void {
    for (const unsub of this._todoUnsubs.values()) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    this._todoUnsubs.clear();
    this._todoSubSig = '';
  }

  private _ingestRawItems(entityId: string, rawItems: HaTodoItemRaw[]): void {
    const active: TodoItem[] = [];
    const completed: TodoItem[] = [];
    rawItems.forEach((raw, idx) => {
      const summary = String(raw.summary ?? '').trim();
      const dueInfo = this._formatDueInfo(raw.due);
      const item: TodoItem = {
        key: `${entityId}::${raw.uid || idx}::${summary}`,
        uid: raw.uid,
        entityId,
        summary,
        description: String(raw.description ?? '').trim(),
        dueRaw: String(raw.due ?? '').trim(),
        dueDateInput: dueInfo.dateInput,
        dueLabel: dueInfo.label,
        dueKind: dueInfo.kind,
        dueSortMs: dueInfo.sortMs,
      };
      if (raw.status === 'completed') completed.push(item);
      else active.push(item);
    });
    this._itemsByList = { ...this._itemsByList, [entityId]: active };
    this._completedByList = { ...this._completedByList, [entityId]: completed };
  }

  private _syncTodoSubscriptions(): void {
    if (!this.isConnected || !this.hass) return;
    const metas = this._getListMetas();
    const sig = metas.map((m) => m.entityId).join(',');
    if (sig === this._todoSubSig) return;
    this._teardownTodoSubscriptions();
    this._todoSubSig = sig;
    if (metas.length === 0) return;

    const subFn = this.hass.connection?.subscribeMessage;
    if (typeof subFn !== 'function') return;

    for (const meta of metas) {
      void Promise.resolve(
        subFn.call(
          this.hass.connection,
          (ev: unknown) => {
            const rawItems = Array.isArray((ev as { items?: HaTodoItemRaw[] })?.items)
              ? (ev as { items: HaTodoItemRaw[] }).items
              : [];
            this._ingestRawItems(meta.entityId, rawItems);
          },
          { type: 'todo/item/subscribe', entity_id: meta.entityId },
        ),
      )
        .then((unsub) => {
          if (typeof unsub === 'function') {
            if (this.isConnected && this._todoSubSig === sig) {
              this._todoUnsubs.set(meta.entityId, unsub);
            } else {
              unsub();
            }
          }
        })
        .catch(() => {
          // Fallback to _maybeRefreshLists (todo/item/list)
        });
    }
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
      await Promise.all(
        metas.map(async (meta) => {
          try {
            const res = await this.hass!.callWS!<{ items?: HaTodoItemRaw[] }>({
              type: 'todo/item/list',
              entity_id: meta.entityId,
            });
            if (Array.isArray(res?.items)) {
              this._ingestRawItems(meta.entityId, res.items);
            }
          } catch {
            // Keep subscribed items if callWS list fails
          }
        }),
      );
    } finally {
      this._loading = false;
      this._fetchInFlight = false;
    }
  }

  private _formatDueInfo(due?: string): {
    label: string;
    kind: DueKind;
    sortMs: number;
    dateInput: string;
  } {
    const parsed = parseDueDate(due);
    if (!parsed) {
      return { label: '', kind: '', sortMs: Number.POSITIVE_INFINITY, dateInput: '' };
    }

    const it = this._isIt;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dueDayStart = new Date(
      parsed.date.getFullYear(),
      parsed.date.getMonth(),
      parsed.date.getDate(),
    ).getTime();
    const deltaDays = Math.round((dueDayStart - todayStart) / 86_400_000);
    const timeSuffix = parsed.hasTime
      ? ` ${pad2(parsed.date.getHours())}:${pad2(parsed.date.getMinutes())}`
      : '';

    const months = it
      ? ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const shortDate = `${parsed.date.getDate()} ${months[parsed.date.getMonth()]}`;

    if (deltaDays < 0 || (parsed.hasTime && parsed.date.getTime() < now.getTime())) {
      return {
        label: it ? `Scaduto · ${shortDate}${timeSuffix}` : `Overdue · ${shortDate}${timeSuffix}`,
        kind: 'overdue',
        sortMs: parsed.date.getTime(),
        dateInput: parsed.dateKey,
      };
    }
    if (deltaDays === 0) {
      return {
        label: `${it ? 'Oggi' : 'Today'}${timeSuffix}`,
        kind: 'today',
        sortMs: parsed.date.getTime(),
        dateInput: parsed.dateKey,
      };
    }
    if (deltaDays === 1) {
      return {
        label: `${it ? 'Domani' : 'Tomorrow'}${timeSuffix}`,
        kind: 'tomorrow',
        sortMs: parsed.date.getTime(),
        dateInput: parsed.dateKey,
      };
    }
    return {
      label: `${shortDate}${timeSuffix}`,
      kind: 'future',
      sortMs: parsed.date.getTime(),
      dateInput: parsed.dateKey,
    };
  }

  private _sortActiveItems(items: TodoItem[]): TodoItem[] {
    const mode = this._config?.sort_order ?? 'default';
    if (mode === 'default') return items;
    const copy = [...items];
    if (mode === 'due_date') {
      copy.sort((a, b) => a.dueSortMs - b.dueSortMs);
    } else if (mode === 'alphabetical') {
      const locale = this._isIt ? 'it' : 'en';
      copy.sort((a, b) => a.summary.localeCompare(b.summary, locale, { sensitivity: 'base' }));
    }
    return copy;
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

  // --- Complete / Restore / Delete / Clear Completed / Save ---

  private _toggleItemStatus(item: TodoItem, toCompleted: boolean): void {
    if (!this.hass || this._togglingKey) return;
    this._togglingKey = item.key;
    this._swipe.close();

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
    this._swipe.close();
    await this.hass.callService('todo', 'remove_item', {
      entity_id: item.entityId,
      item: item.uid || item.summary,
    });
    await this._maybeRefreshLists(true);
  }

  private async _executeClearCompleted(meta: TodoListMeta): Promise<void> {
    if (!this.hass || this._clearingCompleted) return;
    const completed = this._completedByList[meta.entityId] || [];
    if (completed.length === 0) {
      this._clearConfirmMeta = null;
      return;
    }
    this._clearingCompleted = true;
    try {
      try {
        await this.hass.callService('todo', 'remove_completed_items', {
          entity_id: meta.entityId,
        });
      } catch {
        for (const item of completed) {
          await this.hass.callService('todo', 'remove_item', {
            entity_id: meta.entityId,
            item: item.uid || item.summary,
          });
        }
      }
      this._completedByList = { ...this._completedByList, [meta.entityId]: [] };
      await this._maybeRefreshLists(true);
    } finally {
      this._clearingCompleted = false;
      this._clearConfirmMeta = null;
    }
  }

  private async _saveDraft(): Promise<void> {
    if (!this.hass || !this._draft || this._saving) return;
    const it = this._isIt;
    const summary = this._draft.summary.trim();
    if (!summary) {
      this._popupError = it ? 'Inserisci il nome dell’attività' : 'Enter a task name';
      this._nameInputEl?.focus({ preventScroll: true });
      return;
    }

    const meta = this._getListMetas().find((m) => m.entityId === this._draft!.entityId);
    const allowDue = !meta?.hasKnownFeatures || meta.canSetDue;
    const allowDesc = !meta?.hasKnownFeatures || meta.canSetDescription;

    this._saving = true;
    this._popupError = '';

    try {
      const payload: Record<string, unknown> = {
        entity_id: this._draft.entityId,
      };
      if (this._draft.mode === 'create') {
        payload.item = summary;
        if (allowDue && this._draft.dueDate) payload.due_date = this._draft.dueDate;
        if (allowDesc && this._draft.description.trim()) {
          payload.description = this._draft.description.trim();
        }
        await this.hass.callService('todo', 'add_item', payload);
      } else {
        payload.item = this._draft.uid || this._draft.originalSummary || summary;
        payload.rename = summary;
        if (allowDue && this._draft.dueDate) payload.due_date = this._draft.dueDate;
        if (allowDesc && this._draft.description.trim()) {
          payload.description = this._draft.description.trim();
        }
        await this.hass.callService('todo', 'update_item', payload);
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

  // --- Popup Open / Close ---

  private async _openEditPopup(item: TodoItem, originRect?: DOMRect): Promise<void> {
    this._draft = {
      mode: 'edit',
      entityId: item.entityId,
      uid: item.uid,
      originalSummary: item.summary,
      summary: item.summary,
      dueDate: item.dueDateInput,
      description: item.description,
    };
    this._popupError = '';
    await this._showDialog(originRect);
  }

  private async _openCreatePopup(originRect?: DOMRect): Promise<void> {
    const metas = this._getListMetas();
    const activeFiltered = this._selectedListFilter
      ? metas.find((m) => m.entityId === this._selectedListFilter && m.canCreate)
      : undefined;
    const writable = activeFiltered ?? metas.find((m) => m.canCreate) ?? metas[0];
    if (!writable) return;

    this._draft = {
      mode: 'create',
      entityId: writable.entityId,
      summary: '',
      dueDate: '',
      description: '',
    };
    this._popupError = '';
    await this._showDialog(originRect);
  }

  private async _showDialog(originRect?: DOMRect): Promise<void> {
    this._popupOriginRect = originRect ?? null;
    this._popupMounted = true;
    this._popupOpen = true;
    await this.updateComplete;
    this._nameInputEl?.focus({ preventScroll: true });
  }

  private _closePopup(): void {
    this._popupOpen = false;
  }

  // --- Rendering ---

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const it = this._isIt;
    const metas = this._getListMetas();
    const isMultiList = metas.length > 1;
    const activeFilter =
      isMultiList && this._selectedListFilter && metas.some((m) => m.entityId === this._selectedListFilter)
        ? this._selectedListFilter
        : null;

    const visibleMetas = activeFilter
      ? metas.filter((m) => m.entityId === activeFilter)
      : metas;

    const nonEmpty = visibleMetas.filter(
      (m) =>
        (this._itemsByList[m.entityId]?.length ?? 0) +
          (this._completedByList[m.entityId]?.length ?? 0) >
        0,
    );
    const totalCount = visibleMetas.reduce(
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

        ${isMultiList
          ? html`
              <div
                class="m3e-chips-row todo-filter-chips"
                role="group"
                aria-label=${it ? 'Filtra liste' : 'Filter lists'}
              >
                <button
                  type="button"
                  class="m3e-filter-chip ${activeFilter === null ? 'selected' : ''}"
                  aria-pressed=${String(activeFilter === null)}
                  @pointerdown=${m3ePress}
                  @click=${() => {
                    this._selectedListFilter = null;
                  }}
                >
                  <span class="m3e-chip-check-wrap ${activeFilter === null ? 'is-shown' : ''}">
                    <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                  </span>
                  <span>${it ? 'Tutte' : 'All'}</span>
                </button>
                ${metas.map((m) => {
                  const selected = activeFilter === m.entityId;
                  const openCount = this._itemsByList[m.entityId]?.length ?? 0;
                  return html`
                    <button
                      type="button"
                      class="m3e-filter-chip ${selected ? 'selected' : ''}"
                      aria-pressed=${String(selected)}
                      @pointerdown=${m3ePress}
                      @click=${() => {
                        this._selectedListFilter = selected ? null : m.entityId;
                      }}
                    >
                      <span class="m3e-chip-check-wrap ${selected ? 'is-shown' : ''}">
                        <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                      </span>
                      <span>${openCount > 0 ? `${m.name} (${openCount})` : m.name}</span>
                    </button>
                  `;
                })}
              </div>
            `
          : nothing}

        <section class="todo-groups" aria-label=${it ? 'Liste attività' : 'To-do lists'}>
          ${nonEmpty.length === 0
            ? html`
                <div class="empty-state">
                  <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                  <span>${it ? 'Nessuna attività in sospeso' : 'No pending tasks'}</span>
                </div>
              `
            : nonEmpty.map((meta) => this._renderListGroup(meta, isMultiList && activeFilter === null))}
        </section>
      </ha-card>

      ${this._renderPopup(metas)}
      ${this._renderClearConfirmDialog()}
    `;
  }

  private _renderListGroup(meta: TodoListMeta, showListBadge: boolean) {
    const it = this._isIt;
    const rawItems = this._itemsByList[meta.entityId] || [];
    const items = this._sortActiveItems(rawItems);
    const completed = this._completedByList[meta.entityId] || [];
    const isExpanded = this._expandedLists[meta.entityId] !== false;
    const isCompletedOpen = Boolean(this._expandedCompleted[meta.entityId]);
    const hasCompleted = completed.length > 0;

    return html`
      <div class="todo-group m3e-collapse-group" data-list-id=${meta.entityId}>
        <button
          type="button"
          class="m3e-collapse-header ${isExpanded ? 'expanded' : 'collapsed'}"
          aria-expanded=${String(isExpanded)}
          @click=${() => this._toggleGroup(meta.entityId)}
        >
          <span class="m3e-collapse-title-wrap">
            <ha-icon class="m3e-collapse-icon" icon=${meta.icon}></ha-icon>
            <span class="todo-group-name">${meta.name}</span>
            <span class="todo-group-count">(${items.length})</span>
          </span>
          <span class="m3e-collapse-chevron-pill">
            <ha-icon class="m3e-collapse-chevron ${isExpanded ? 'rotated' : ''}" icon="mdi:chevron-down"></ha-icon>
          </span>
        </button>

        <div class="m3e-collapse ${isExpanded ? 'expanded' : ''}">
          <div class="todo-group-collapse-inner m3e-collapse-inner">
            ${items.length > 0
              ? html`
                  <ul class="todo-items-ul">
                    ${items.map((item, idx) =>
                      this._renderTodoRow(
                        meta,
                        item,
                        !hasCompleted && idx === items.length - 1 ? 'radius-bottom' : 'radius-mid',
                        false,
                        showListBadge,
                      ),
                    )}
                  </ul>
                `
              : nothing}
            ${hasCompleted
              ? html`
                  <div class="completed-sub">
                    <div class="completed-header-bar ${isCompletedOpen ? 'radius-mid' : 'radius-bottom'}">
                      <button
                        type="button"
                        class="completed-header-toggle"
                        aria-expanded=${String(isCompletedOpen)}
                        @click=${() => this._toggleCompletedGroup(meta.entityId)}
                      >
                        <span class="completed-header-label">
                          <ha-icon icon="mdi:check-circle-outline"></ha-icon>
                          <span>${it ? 'Completate' : 'Completed'}</span>
                          <span class="todo-group-count">(${completed.length})</span>
                        </span>
                        <ha-icon
                          class="m3e-collapse-chevron ${isCompletedOpen ? 'rotated' : ''}"
                          icon="mdi:chevron-down"
                        ></ha-icon>
                      </button>
                      ${meta.canDelete
                        ? html`
                            <button
                              type="button"
                              class="clear-completed-btn"
                              @pointerdown=${m3ePress}
                              @click=${(e: Event) => {
                                e.stopPropagation();
                                this._clearConfirmMeta = meta;
                              }}
                            >
                              ${it ? 'Rimuovi completati' : 'Clear completed'}
                            </button>
                          `
                        : nothing}
                    </div>
                    <div class="m3e-collapse ${isCompletedOpen ? 'expanded' : ''}">
                      <div class="m3e-collapse-inner">
                        <ul class="todo-items-ul">
                          ${completed.map((item, idx) =>
                            this._renderTodoRow(
                              meta,
                              item,
                              idx === completed.length - 1 ? 'radius-bottom' : 'radius-mid',
                              true,
                              false,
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
    showListBadge: boolean,
  ) {
    const it = this._isIt;
    const isSwiped = this._swipe.openKey === item.key;
    const isToggling = this._togglingKey === item.key;
    const isChecked = isCompletedRow ? !isToggling : isToggling;
    const openX = meta.canDelete ? SWIPE_OPEN_X : SWIPE_OPEN_SINGLE_X;
    const showDue = this._config?.show_due !== false && Boolean(item.dueLabel);
    const showDesc = this._config?.show_description !== false && Boolean(item.description);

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
              this._swipe.close();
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
          @pointerdown=${(e: PointerEvent) => this._swipe.onPointerDown(e, item.key, openX)}
          @pointermove=${(e: PointerEvent) => this._swipe.onPointerMove(e)}
          @pointerup=${() => this._swipe.onPointerUp()}
          @pointercancel=${() => this._swipe.onPointerCancel()}
          @click=${(e: MouseEvent) => {
            if (this._swipe.consumeSuppressedClick()) return;
            if (this._swipe.openKey === item.key) {
              this._swipe.close();
              return;
            }
            this._openEditPopup(item, (e.currentTarget as HTMLElement).getBoundingClientRect());
          }}
        >
          <div class="row-text-col">
            <span class="row-title ${isChecked ? 'line-through' : ''}">${item.summary}</span>
            ${showDue || showListBadge
              ? html`
                  <div class="row-meta-line">
                    ${showDue
                      ? html`<span class="row-due ${item.dueKind ? `is-${item.dueKind}` : ''}">${item.dueLabel}</span>`
                      : nothing}
                    ${showListBadge
                      ? html`<span class="row-list-pill">${meta.name}</span>`
                      : nothing}
                  </div>
                `
              : nothing}
            ${showDesc
              ? html`<span class="row-desc">${item.description}</span>`
              : nothing}
          </div>

          <m3e-checkbox
            .checked=${isChecked}
            .label=${isCompletedRow
              ? it
                ? `Ripristina ${item.summary}`
                : `Restore ${item.summary}`
              : it
                ? `Completa ${item.summary}`
                : `Complete ${item.summary}`}
            @pointerdown=${(e: PointerEvent) => e.stopPropagation()}
            @click=${(e: MouseEvent) => e.stopPropagation()}
            @m3e-change=${() => {
              this._toggleItemStatus(item, !isCompletedRow);
            }}
          ></m3e-checkbox>
        </div>
      </li>
    `;
  }

  private _renderPopup(metas: TodoListMeta[]) {
    if (!this._popupMounted || !this._draft) return nothing;
    const it = this._isIt;
    const draft = this._draft;
    const sourceMeta = metas.find((m) => m.entityId === draft.entityId);
    const writableMetas = metas.filter((m) => m.canCreate);
    const showDueField = !sourceMeta?.hasKnownFeatures || sourceMeta.canSetDue;
    const showDescField = !sourceMeta?.hasKnownFeatures || sourceMeta.canSetDescription;

    const todayKey = toIsoDateKey(new Date());
    const tomDate = new Date();
    tomDate.setDate(tomDate.getDate() + 1);
    const tomorrowKey = toIsoDateKey(tomDate);

    return html`
      <m3e-dialog
        class="todo-edit-dialog"
        archetype="single"
        .open=${this._popupOpen}
        .fullscreen=${Boolean(this._config?.popup_fullscreen)}
        .draggable=${!this._config?.popup_fullscreen}
        .originRect=${this._popupOriginRect}
        @m3e-close=${() => this._closePopup()}
        @m3e-closed=${() => {
          this._popupMounted = false;
          this._draft = null;
          this._popupError = '';
        }}
      >
        <m3e-popup-header
          slot="header"
          .hass=${this.hass}
          .config=${this._config?.header}
          .fullscreen=${Boolean(this._config?.popup_fullscreen)}
          .defaultTitle=${draft.mode === 'create'
            ? it
              ? 'Nuova attività'
              : 'New task'
            : it
              ? 'Modifica attività'
              : 'Edit task'}
          .defaultActions=${[
            {
              id: 'save',
              shape: 'pill_text',
              label: this._saving ? (it ? 'Salvo...' : 'Saving...') : it ? 'Salva' : 'Save',
              tap_action: { action: 'card-action', card_action: 'save' },
            },
          ]}
          @m3e-close=${() => this._closePopup()}
          @m3e-header-card-action=${(e: CustomEvent<{ action: string }>) => {
            if (e.detail.action === 'save' && !this._saving) this._saveDraft();
          }}
        ></m3e-popup-header>

        <div slot="primary" class="todo-dialog-body">
          ${draft.mode === 'create' && writableMetas.length > 1
            ? html`
                <div class="list-pills-row">
                  ${writableMetas.map(
                    (m) => html`
                      <button
                        type="button"
                        class="list-select-pill ${draft.entityId === m.entityId ? 'active' : ''}"
                        @pointerdown=${m3ePress}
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

          ${showDueField
            ? html`
                <div class="due-field-block">
                  <div class="m3e-chips-row due-quick-chips">
                    <button
                      type="button"
                      class="m3e-filter-chip ${draft.dueDate === todayKey ? 'selected' : ''}"
                      @pointerdown=${m3ePress}
                      @click=${() => {
                        this._draft = { ...draft, dueDate: draft.dueDate === todayKey ? '' : todayKey };
                      }}
                    >
                      <span class="m3e-chip-check-wrap ${draft.dueDate === todayKey ? 'is-shown' : ''}">
                        <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                      </span>
                      <span>${it ? 'Oggi' : 'Today'}</span>
                    </button>
                    <button
                      type="button"
                      class="m3e-filter-chip ${draft.dueDate === tomorrowKey ? 'selected' : ''}"
                      @pointerdown=${m3ePress}
                      @click=${() => {
                        this._draft = {
                          ...draft,
                          dueDate: draft.dueDate === tomorrowKey ? '' : tomorrowKey,
                        };
                      }}
                    >
                      <span class="m3e-chip-check-wrap ${draft.dueDate === tomorrowKey ? 'is-shown' : ''}">
                        <ha-icon class="m3e-chip-icon" icon="mdi:check"></ha-icon>
                      </span>
                      <span>${it ? 'Domani' : 'Tomorrow'}</span>
                    </button>
                  </div>
                  <div class="due-input-row">
                    <button
                      type="button"
                      class="m3-filled-field due-date-field m3-picker-trigger"
                      aria-label=${it ? 'Scadenza' : 'Due date'}
                      @pointerdown=${m3ePress}
                      @click=${async () => {
                        const picked = await openM3EDatePicker({
                          value: draft.dueDate || undefined,
                          locale: it ? 'it' : 'en',
                        });
                        if (picked) {
                          this._draft = { ...draft, dueDate: picked };
                        }
                      }}
                    >
                      <span class="m3-field-label">${it ? 'Scadenza' : 'Due date'}</span>
                      <span class="m3-picker-value ${draft.dueDate ? '' : 'is-placeholder'}">
                        <span>${draft.dueDate || (it ? 'Seleziona data' : 'Select date')}</span>
                        <ha-icon icon="mdi:calendar-outline"></ha-icon>
                      </span>
                    </button>
                    ${draft.dueDate
                      ? html`
                          <button
                            type="button"
                            class="due-clear-btn"
                            aria-label=${it ? 'Rimuovi scadenza' : 'Clear due date'}
                            @click=${() => {
                              this._draft = { ...draft, dueDate: '' };
                            }}
                          >
                            <ha-icon icon="mdi:close"></ha-icon>
                          </button>
                        `
                      : nothing}
                  </div>
                </div>
              `
            : nothing}

          ${showDescField
            ? html`
                <label class="m3-filled-field">
                  <span class="m3-field-label">${it ? 'Descrizione' : 'Description'}</span>
                  <input
                    type="text"
                    .value=${draft.description}
                    placeholder=${it ? 'Note aggiuntive' : 'Additional notes'}
                    @input=${(e: InputEvent) => {
                      this._draft = { ...draft, description: (e.target as HTMLInputElement).value };
                    }}
                  />
                </label>
              `
            : nothing}

          ${this._popupError
            ? html`<div class="popup-error">${this._popupError}</div>`
            : nothing}
        </div>
      </m3e-dialog>
    `;
  }

  private _renderClearConfirmDialog() {
    const meta = this._clearConfirmMeta;
    const it = this._isIt;
    const count = meta ? (this._completedByList[meta.entityId]?.length ?? 0) : 0;
    return html`
      <m3e-confirm-dialog
        .hass=${this.hass}
        .open=${Boolean(meta)}
        .headerTitle=${it ? 'Rimuovi completati' : 'Clear completed'}
        .title=${meta?.name || (it ? 'Attività completate' : 'Completed tasks')}
        .message=${it
          ? `Verranno eliminati definitivamente ${count} elementi completati.`
          : `${count} completed items will be permanently removed.`}
        icon="mdi:delete-sweep-outline"
        .confirmLabel=${it ? 'Rimuovi' : 'Clear'}
        tone="destructive"
        .busy=${this._clearingCompleted}
        @m3e-confirm=${() => {
          if (meta) void this._executeClearCompleted(meta);
        }}
        @m3e-cancel=${() => {
          this._clearConfirmMeta = null;
        }}
      ></m3e-confirm-dialog>
    `;
  }

  static styles = [
    m3eBaseStyles,
    css`
      ha-card.m3e-card {
        background: var(--ha-card-background, var(--md-sys-color-surface, #131317));
        color: var(--md-sys-color-on-surface, #e4e2e7);
        border-radius: var(--m3e-corner-xl, 28px);
        padding: 20px;
        display: flex;
        flex-direction: column;
        gap: 14px;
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

      .todo-filter-chips {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
      }

      .todo-filter-chips::-webkit-scrollbar {
        display: none;
      }

      .todo-filter-chips .m3e-filter-chip {
        flex-shrink: 0;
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

      .todo-group-collapse-inner {
        width: calc(100% + 40px);
        max-width: none;
        margin-inline: -20px;
        padding-inline: 0;
        box-sizing: border-box;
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
        width: 100%;
        padding-inline: 20px;
        box-sizing: border-box;
        user-select: none;
        --swipe-progress: 0;
      }

      .swipe-actions {
        position: absolute;
        top: 0;
        bottom: 0;
        right: 20px;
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

      .completed-header-bar {
        width: calc(100% - 40px);
        margin-inline: 20px;
        box-sizing: border-box;
        min-height: 44px;
        padding: 4px 10px 4px 16px;
        background: var(--md-sys-color-surface-container, #1f1f23);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        transition:
          border-radius 320ms cubic-bezier(0.2, 0, 0, 1),
          background-color 180ms cubic-bezier(0.2, 0, 0, 1);
      }

      .completed-header-bar:hover {
        background: var(--md-sys-color-surface-container-high, #292a2e);
      }

      .completed-header-toggle {
        appearance: none;
        border: 0;
        background: transparent;
        color: inherit;
        padding: 4px 0;
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        cursor: pointer;
        font: inherit;
        font-size: 13px;
        font-weight: 500;
      }

      .completed-header-label {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        overflow: hidden;
        --mdc-icon-size: 18px;
      }

      .clear-completed-btn {
        position: relative;
        overflow: hidden;
        appearance: none;
        border: 0;
        flex: 0 0 auto;
        height: 30px;
        padding: 0 10px;
        border-radius: 9999px;
        background: transparent;
        color: var(--md-sys-color-error, #ffb4ab);
        font: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 160ms cubic-bezier(0.2, 0, 0, 1);
      }

      .clear-completed-btn:hover {
        background: color-mix(in srgb, var(--md-sys-color-error, #ffb4ab) 12%, transparent);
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
        gap: 2px;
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

      .row-meta-line {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
      }

      .row-due {
        font-size: 12px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .row-due.is-overdue {
        color: var(--md-sys-color-error, #ffb4ab);
        font-weight: 600;
      }

      .row-due.is-today {
        color: var(--md-sys-color-primary, #a8c7fa);
        font-weight: 600;
      }

      .row-list-pill {
        font-size: 11px;
        font-weight: 500;
        padding: 1px 7px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest, #343438);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
      }

      .row-desc {
        font-size: 12px;
        line-height: 16px;
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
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
      .todo-dialog-body {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding-bottom: 4px;
      }

      .list-pills-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .list-select-pill {
        position: relative;
        overflow: hidden;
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

      .field-group,
      .due-field-block {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .due-input-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .due-date-field {
        flex: 1 1 auto;
      }

      .due-clear-btn {
        appearance: none;
        border: 0;
        width: 40px;
        height: 40px;
        border-radius: 9999px;
        background: var(--md-sys-color-surface-container-highest, #343438);
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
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

      .m3-picker-trigger {
        appearance: none;
        border: 0;
        border-bottom: 1px solid var(--md-sys-color-on-surface-variant, #c5c6d1);
        text-align: left;
        cursor: pointer;
        font-family: inherit;
      }

      .m3-picker-value {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-top: 2px;
        font-size: 16px;
        font-weight: 500;
        font-variant-numeric: tabular-nums;
        color: var(--md-sys-color-on-surface, #e4e2e7);
        --mdc-icon-size: 18px;
      }

      .m3-picker-value.is-placeholder {
        color: var(--md-sys-color-on-surface-variant, #c5c6d1);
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
